import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { emailOtpRequestSchema, emailOtpVerifySchema, newId } from '@rencana/shared';
import type { AppEnv } from '../types';
import { generateOtpCode, randomToken, sha256Hex, timingSafeEqual } from '../lib/crypto';
import { renderOtpEmail, sendEmail } from '../lib/email';
import { checkRateLimit, requireAuth, SESSION_COOKIE } from '../middleware/auth';
import { RencanaService } from '../services/rencana-service';

export const authRoutes = new Hono<AppEnv>();

async function issueSession(c: any, userId: string) {
  const rawSession = randomToken(32);
  const tokenHash = await sha256Hex(rawSession);
  const now = Date.now();
  const expiresAt = now + 30 * 86_400_000;
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(newId('ses'), userId, tokenHash, expiresAt, c.req.header('User-Agent') || 'Browser', now)
    .run();

  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE, rawSession, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    path: '/',
    maxAge: 30 * 86400,
  });
}

function getRpConfig(c: any) {
  const url = new URL(c.req.url);
  return {
    rpName: c.env.APP_NAME || 'Rencana',
    rpID: url.hostname,
    origin: url.origin,
  };
}

authRoutes.get('/me', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ user: null });
  const passkeys = await c.env.DB.prepare('SELECT id, device_name, created_at, last_used_at FROM passkeys WHERE user_id = ?')
    .bind(user.id)
    .all();
  return c.json({ user, passkeys: passkeys.results });
});

authRoutes.patch('/me', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const sets: string[] = [];
  const args: unknown[] = [];
  let nextName = user.name;
  let nextLocale = user.locale;

  if (body.name !== undefined) {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 100) {
      return c.json({ error: 'Name must be between 1 and 100 characters' }, 400);
    }
    sets.push('name = ?');
    args.push(name);
    nextName = name;
  }

  if (body.locale !== undefined) {
    if (body.locale !== 'en' && body.locale !== 'id') {
      return c.json({ error: 'Locale must be "en" or "id"' }, 400);
    }
    sets.push('locale = ?');
    args.push(body.locale);
    nextLocale = body.locale;
  }

  if (!sets.length) {
    return c.json({ error: 'Nothing to update' }, 400);
  }

  await c.env.DB.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).bind(...args, user.id).run();
  return c.json({ user: { ...user, name: nextName, locale: nextLocale } });
});

authRoutes.post('/me/avatar', requireAuth, async (c) => {
  const user = c.get('user')!;
  const form = await c.req.formData();
  const file = form.get('file') as unknown;
  if (!file || typeof file === 'string' || !('arrayBuffer' in (file as File))) {
    return c.json({ error: 'Image file is required' }, 400);
  }
  const uploaded = file as File;
  if (!uploaded.type.startsWith('image/')) {
    return c.json({ error: 'Only image files are allowed' }, 400);
  }
  if (uploaded.size > 5 * 1024 * 1024) {
    return c.json({ error: 'Profile photo must be 5 MB or smaller' }, 413);
  }

  const r2Key = `avatars/${user.id}/${Date.now()}`;
  await c.env.BUCKET.put(r2Key, await uploaded.arrayBuffer(), {
    httpMetadata: { contentType: uploaded.type || 'image/png' },
  });
  await c.env.DB.prepare('UPDATE users SET avatar_key = ? WHERE id = ?').bind(r2Key, user.id).run();
  return c.json({
    ok: true,
    avatarKey: r2Key,
    avatarUrl: `/api/auth/avatar/${user.id}?v=${encodeURIComponent(r2Key)}`,
  });
});

authRoutes.get('/avatar/:userId', requireAuth, async (c) => {
  const row = await c.env.DB.prepare('SELECT avatar_key FROM users WHERE id = ?')
    .bind(c.req.param('userId'))
    .first<{ avatar_key: string | null }>();
  if (!row?.avatar_key) return c.json({ error: 'Avatar not found' }, 404);

  const obj = await c.env.BUCKET.get(row.avatar_key);
  if (!obj) return c.json({ error: 'Avatar file missing' }, 404);

  return new Response(obj.body, {
    headers: {
      'Content-Type': obj.httpMetadata?.contentType || 'image/png',
      'Cache-Control': 'private, max-age=3600',
    },
  });
});

authRoutes.post('/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const hash = await sha256Hex(token);
    await c.env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(hash).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

// --- Email OTP (AUTH-1, AUTH-6, AUTH-8) ---

authRoutes.post('/otp/request', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = emailOtpRequestSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Valid email is required' }, 400);

  const { email } = parsed.data;
  const ip = c.req.header('CF-Connecting-IP') || 'local';
  const ipOk = await checkRateLimit(c.env.DB, `otp:ip:${ip}`, 20, 600_000);
  const emailOk = await checkRateLimit(c.env.DB, `otp:email:${email}`, 5, 600_000);
  if (!ipOk || !emailOk) {
    return c.json({ error: 'Too many login requests. Please wait a few minutes.' }, 429);
  }

  // Security: only registered users or emails with an active pending invitation can request OTP
  const now = Date.now();
  const existingUser = await c.env.DB.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
    .bind(email)
    .first<{ id: string }>();
  const pendingInvite = existingUser
    ? null
    : await c.env.DB.prepare(
        'SELECT id FROM invitations WHERE LOWER(email) = LOWER(?) AND accepted_at IS NULL AND expires_at > ? LIMIT 1'
      )
        .bind(email, now)
        .first<{ id: string }>();

  if (!existingUser && !pendingInvite) {
    return c.json(
      { error: 'This email is not registered or invited. Please contact your workspace administrator.' },
      403
    );
  }

  const code = generateOtpCode();
  const codeHash = await sha256Hex(`${email}:${code}`);
  await c.env.DB.prepare(
    `INSERT INTO login_codes (id, email, code_hash, expires_at, attempts, created_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  )
    .bind(newId('otp'), email, codeHash, now + 10 * 60_000, now)
    .run();

  const tpl = renderOtpEmail(code, c.env.DEFAULT_LOCALE || 'en', c.env.APP_NAME || 'Rencana');
  tpl.to = email;
  const result = await sendEmail(c.env, tpl);

  return c.json({
    ok: true,
    expiresInSeconds: 600,
    emergencyMode: Boolean(result.emergencyLogged),
    // In local dev/emergency console mode only, hint that code is in Worker logs
    ...(result.emergencyLogged ? { note: 'Email provider not configured; OTP printed to Worker logs.' } : {}),
  });
});

authRoutes.post('/otp/verify', async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = emailOtpVerifySchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Email and 6-digit code are required' }, 400);

  const { email, code, name } = parsed.data;
  const otpRow = await c.env.DB.prepare(
    `SELECT * FROM login_codes WHERE email = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1`
  )
    .bind(email)
    .first<{ id: string; code_hash: string; expires_at: number; attempts: number }>();

  if (!otpRow) return c.json({ error: 'No active code found. Request a new code.' }, 400);
  if (otpRow.expires_at < Date.now()) return c.json({ error: 'Code has expired. Request a new code.' }, 400);
  if (otpRow.attempts >= 5) return c.json({ error: 'Too many failed attempts. Request a new code.' }, 429);

  const candidateHash = await sha256Hex(`${email}:${code}`);
  if (!timingSafeEqual(candidateHash, otpRow.code_hash)) {
    await c.env.DB.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').bind(otpRow.id).run();
    return c.json({ error: 'Invalid 6-digit code' }, 400);
  }

  await c.env.DB.prepare('UPDATE login_codes SET used_at = ? WHERE id = ?').bind(Date.now(), otpRow.id).run();

  let user = await c.env.DB.prepare('SELECT id, email, name, is_instance_admin FROM users WHERE LOWER(email) = LOWER(?)')
    .bind(email)
    .first<{ id: string; email: string; name: string; is_instance_admin: number }>();

  if (!user) {
    const pendingInvite = await c.env.DB.prepare(
      'SELECT id FROM invitations WHERE LOWER(email) = LOWER(?) AND accepted_at IS NULL AND expires_at > ? LIMIT 1'
    )
      .bind(email, Date.now())
      .first<{ id: string }>();
    if (!pendingInvite) {
      return c.json({ error: 'This email is not registered or invited.' }, 403);
    }

    const userId = newId('usr');
    const displayName = name || email.split('@')[0];
    const now = Date.now();
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, name, locale, is_instance_admin, is_agent, created_at)
       VALUES (?, ?, ?, 'en', 0, 0, ?)`
    )
      .bind(userId, email, displayName, now)
      .run();
    user = { id: userId, email, name: displayName, is_instance_admin: 0 };
  }

  // Automatically accept any pending non-expired workspace invitations for this email
  const svc = new RencanaService(c.env);
  const acceptedWorkspaces = await svc.acceptPendingInvitationsForEmail(user.email, user.id);

  await issueSession(c, user.id);

  const passkeyCount = await c.env.DB.prepare('SELECT COUNT(*) as cnt FROM passkeys WHERE user_id = ?')
    .bind(user.id)
    .first<{ cnt: number }>();

  return c.json({
    ok: true,
    user: { id: user.id, email: user.email, name: user.name, isInstanceAdmin: Boolean(user.is_instance_admin) },
    acceptedWorkspaces,
    shouldPromptPasskey: (passkeyCount?.cnt ?? 0) === 0,
  });
});

// --- Invite Onboarding with Direct Passkey Creation ---

authRoutes.get('/invite/:token', async (c) => {
  const svc = new RencanaService(c.env);
  const inv = await svc.getInvitationByToken(c.req.param('token'));
  if (!inv) return c.json({ error: 'Invitation not found' }, 404);
  if (inv.accepted_at) return c.json({ error: 'Invitation has already been accepted', alreadyAccepted: true }, 410);
  if (inv.expires_at < Date.now()) return c.json({ error: 'Invitation has expired', expired: true }, 410);

  return c.json({
    invitation: {
      email: inv.email,
      role: inv.role,
      workspaceId: inv.workspace_id,
      workspaceName: inv.workspace_name,
      projects: inv.projects,
      expiresAt: inv.expires_at,
    },
  });
});

authRoutes.post('/invite/:token/passkey/options', async (c) => {
  const svc = new RencanaService(c.env);
  const inv = await svc.getInvitationByToken(c.req.param('token'));
  if (!inv) return c.json({ error: 'Invitation not found' }, 404);
  if (inv.accepted_at) return c.json({ error: 'Invitation has already been accepted' }, 410);
  if (inv.expires_at < Date.now()) return c.json({ error: 'Invitation has expired' }, 410);

  const body = await c.req.json().catch(() => ({}));
  const displayName =
    typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : inv.email.split('@')[0];

  const existingUser = await c.env.DB.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)')
    .bind(inv.email)
    .first<{ id: string }>();
  const existingPasskeys = existingUser
    ? (
        await c.env.DB.prepare('SELECT credential_id FROM passkeys WHERE user_id = ?')
          .bind(existingUser.id)
          .all<{ credential_id: string }>()
      ).results
    : [];

  const { rpName, rpID } = getRpConfig(c);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: inv.email,
    userDisplayName: displayName,
    attestationType: 'none',
    excludeCredentials: existingPasskeys.map((p) => ({ id: p.credential_id })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  });

  await c.env.DB.prepare(
    `INSERT INTO webauthn_challenges (id, user_id, email, challenge, type, expires_at)
     VALUES (?, ?, ?, ?, 'invite_registration', ?)`
  )
    .bind(newId('wch'), existingUser?.id ?? null, inv.email.toLowerCase(), options.challenge, Date.now() + 5 * 60_000)
    .run();

  return c.json(options);
});

authRoutes.post('/invite/:token/passkey/verify', async (c) => {
  const rawToken = c.req.param('token');
  const svc = new RencanaService(c.env);
  const inv = await svc.getInvitationByToken(rawToken);
  if (!inv) return c.json({ error: 'Invitation not found' }, 404);
  if (inv.accepted_at) return c.json({ error: 'Invitation has already been accepted' }, 410);
  if (inv.expires_at < Date.now()) return c.json({ error: 'Invitation has expired' }, 410);

  const { rpID, origin } = getRpConfig(c);
  const body = await c.req.json().catch(() => ({}));
  const displayName =
    typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 100) : inv.email.split('@')[0];
  const deviceName = typeof body.deviceName === 'string' && body.deviceName.trim() ? body.deviceName.trim() : 'Passkey';

  const chRow = await c.env.DB.prepare(
    `SELECT * FROM webauthn_challenges
     WHERE LOWER(email) = LOWER(?) AND type = 'invite_registration' AND expires_at > ?
     ORDER BY expires_at DESC LIMIT 1`
  )
    .bind(inv.email, Date.now())
    .first<{ id: string; challenge: string }>();

  if (!chRow) return c.json({ error: 'Registration challenge expired. Please try again.' }, 400);

  const verification = await verifyRegistrationResponse({
    response: body.response ?? body,
    expectedChallenge: chRow.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  });

  if (!verification.verified || !verification.registrationInfo) {
    return c.json({ error: 'Passkey verification failed' }, 400);
  }

  let user = await c.env.DB.prepare('SELECT id, email, name, is_instance_admin FROM users WHERE LOWER(email) = LOWER(?)')
    .bind(inv.email)
    .first<{ id: string; email: string; name: string; is_instance_admin: number }>();

  if (!user) {
    const userId = newId('usr');
    await c.env.DB.prepare(
      `INSERT INTO users (id, email, name, locale, is_instance_admin, is_agent, created_at)
       VALUES (?, ?, ?, 'en', 0, 0, ?)`
    )
      .bind(userId, inv.email.toLowerCase(), displayName, Date.now())
      .run();
    user = { id: userId, email: inv.email.toLowerCase(), name: displayName, is_instance_admin: 0 };
  }

  const { credential } = verification.registrationInfo;
  const pubKeyBase64 = btoa(String.fromCharCode(...credential.publicKey));
  await c.env.DB.prepare(
    `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, device_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      newId('pk'),
      user.id,
      credential.id,
      pubKeyBase64,
      credential.counter,
      JSON.stringify(credential.transports || []),
      deviceName,
      Date.now()
    )
    .run();

  await c.env.DB.prepare('DELETE FROM webauthn_challenges WHERE id = ?').bind(chRow.id).run();

  // Accept the invitation -> transitions member from Pending to Active and grants selected project access
  const accepted = await svc.acceptInvitation(rawToken, user.id);
  await issueSession(c, user.id);

  return c.json({
    ok: true,
    workspaceId: accepted.workspaceId,
    role: accepted.role,
    user: { id: user.id, email: user.email, name: user.name, isInstanceAdmin: Boolean(user.is_instance_admin) },
  });
});

// --- WebAuthn Passkeys (AUTH-2, AUTH-3) ---

authRoutes.post('/passkey/register/options', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { rpName, rpID } = getRpConfig(c);
  const existing = await c.env.DB.prepare('SELECT credential_id FROM passkeys WHERE user_id = ?')
    .bind(user.id)
    .all<{ credential_id: string }>();

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email,
    userDisplayName: user.name,
    attestationType: 'none',
    excludeCredentials: existing.results.map((p) => ({ id: p.credential_id })),
    authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
  });

  await c.env.DB.prepare(
    `INSERT INTO webauthn_challenges (id, user_id, email, challenge, type, expires_at)
     VALUES (?, ?, ?, ?, 'registration', ?)`
  )
    .bind(newId('wch'), user.id, user.email, options.challenge, Date.now() + 5 * 60_000)
    .run();

  return c.json(options);
});

authRoutes.post('/passkey/register/verify', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { rpID, origin } = getRpConfig(c);
  const body = await c.req.json();
  const deviceName = typeof body.deviceName === 'string' && body.deviceName.trim() ? body.deviceName.trim() : 'Passkey';

  const chRow = await c.env.DB.prepare(
    `SELECT * FROM webauthn_challenges WHERE user_id = ? AND type = 'registration' AND expires_at > ? ORDER BY expires_at DESC LIMIT 1`
  )
    .bind(user.id, Date.now())
    .first<{ id: string; challenge: string }>();

  if (!chRow) return c.json({ error: 'Registration challenge expired' }, 400);

  const verification = await verifyRegistrationResponse({
    response: body.response ?? body,
    expectedChallenge: chRow.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  });

  if (!verification.verified || !verification.registrationInfo) {
    return c.json({ error: 'Passkey verification failed' }, 400);
  }

  const { credential } = verification.registrationInfo;
  const pubKeyBase64 = btoa(String.fromCharCode(...credential.publicKey));
  await c.env.DB.prepare(
    `INSERT INTO passkeys (id, user_id, credential_id, public_key, counter, transports, device_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      newId('pk'),
      user.id,
      credential.id,
      pubKeyBase64,
      credential.counter,
      JSON.stringify(credential.transports || []),
      deviceName,
      Date.now()
    )
    .run();

  await c.env.DB.prepare('DELETE FROM webauthn_challenges WHERE id = ?').bind(chRow.id).run();
  return c.json({ ok: true });
});

authRoutes.post('/passkey/login/options', async (c) => {
  const { rpID } = getRpConfig(c);
  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'preferred',
  });
  await c.env.DB.prepare(
    `INSERT INTO webauthn_challenges (id, challenge, type, expires_at) VALUES (?, ?, 'authentication', ?)`
  )
    .bind(newId('wch'), options.challenge, Date.now() + 5 * 60_000)
    .run();
  return c.json(options);
});

authRoutes.post('/passkey/login/verify', async (c) => {
  const { rpID, origin } = getRpConfig(c);
  const body = await c.req.json();
  const credentialId = body.id || body.response?.id;
  if (!credentialId) return c.json({ error: 'Missing credential ID' }, 400);

  const pk = await c.env.DB.prepare('SELECT * FROM passkeys WHERE credential_id = ?')
    .bind(credentialId)
    .first<{ id: string; user_id: string; credential_id: string; public_key: string; counter: number; transports: string }>();
  if (!pk) return c.json({ error: 'Passkey not recognized' }, 404);

  const chRow = await c.env.DB.prepare(
    `SELECT * FROM webauthn_challenges WHERE type = 'authentication' AND expires_at > ? ORDER BY expires_at DESC LIMIT 1`
  )
    .bind(Date.now())
    .first<{ id: string; challenge: string }>();
  if (!chRow) return c.json({ error: 'Authentication challenge expired' }, 400);

  const publicKeyBytes = Uint8Array.from(atob(pk.public_key), (ch) => ch.charCodeAt(0));
  const verification = await verifyAuthenticationResponse({
    response: body,
    expectedChallenge: chRow.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: pk.credential_id,
      publicKey: publicKeyBytes,
      counter: pk.counter,
      transports: JSON.parse(pk.transports || '[]'),
    },
  });

  if (!verification.verified) return c.json({ error: 'Passkey authentication failed' }, 401);

  await c.env.DB.prepare('UPDATE passkeys SET counter = ?, last_used_at = ? WHERE id = ?')
    .bind(verification.authenticationInfo.newCounter, Date.now(), pk.id)
    .run();
  await c.env.DB.prepare('DELETE FROM webauthn_challenges WHERE id = ?').bind(chRow.id).run();

  await issueSession(c, pk.user_id);
  return c.json({ ok: true });
});

authRoutes.delete('/passkeys/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  await c.env.DB.prepare('DELETE FROM passkeys WHERE id = ? AND user_id = ?').bind(c.req.param('id'), user.id).run();
  return c.json({ ok: true });
});

// --- Sessions & Personal API Keys ---

authRoutes.get('/sessions', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { results } = await c.env.DB.prepare(
    'SELECT id, user_agent, created_at, expires_at FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY created_at DESC'
  )
    .bind(user.id, Date.now())
    .all();
  return c.json({ sessions: results });
});

authRoutes.delete('/sessions/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  await c.env.DB.prepare('DELETE FROM sessions WHERE id = ? AND user_id = ?').bind(c.req.param('id'), user.id).run();
  return c.json({ ok: true });
});

authRoutes.get('/api-keys', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { results } = await c.env.DB.prepare(
    'SELECT id, name, key_prefix, last_used_at, created_at FROM api_keys WHERE user_id = ? AND agent_id IS NULL AND revoked_at IS NULL ORDER BY created_at DESC'
  )
    .bind(user.id)
    .all();
  return c.json({ apiKeys: results });
});

authRoutes.post('/api-keys', requireAuth, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim() : 'Personal Key';
  const svc = new RencanaService(c.env);
  const created = await svc.createApiKey({ userId: user.id, name });
  return c.json({ apiKey: created }, 201);
});

authRoutes.delete('/api-keys/:id', requireAuth, async (c) => {
  const user = c.get('user')!;
  await c.env.DB.prepare('UPDATE api_keys SET revoked_at = ? WHERE id = ? AND user_id = ?')
    .bind(Date.now(), c.req.param('id'), user.id)
    .run();
  return c.json({ ok: true });
});
