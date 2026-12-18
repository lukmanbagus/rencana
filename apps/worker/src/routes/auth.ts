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

  const code = generateOtpCode();
  const codeHash = await sha256Hex(`${email}:${code}`);
  const now = Date.now();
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

  let user = await c.env.DB.prepare('SELECT id, email, name, is_instance_admin FROM users WHERE email = ?')
    .bind(email)
    .first<{ id: string; email: string; name: string; is_instance_admin: number }>();

  if (!user) {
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

  await issueSession(c, user.id);

  const passkeyCount = await c.env.DB.prepare('SELECT COUNT(*) as cnt FROM passkeys WHERE user_id = ?')
    .bind(user.id)
    .first<{ cnt: number }>();

  return c.json({
    ok: true,
    user: { id: user.id, email: user.email, name: user.name, isInstanceAdmin: Boolean(user.is_instance_admin) },
    shouldPromptPasskey: (passkeyCount?.cnt ?? 0) === 0,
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
