import { Hono } from 'hono';
import { setCookie } from 'hono/cookie';
import { newId, setupAdminSchema } from '@rencana/shared';
import type { AppEnv } from '../types';
import { randomToken, sha256Hex } from '../lib/crypto';
import { SESSION_COOKIE } from '../middleware/auth';
import { RencanaService } from '../services/rencana-service';

export const setupRoutes = new Hono<AppEnv>();

setupRoutes.get('/status', async (c) => {
  const admin = await c.env.DB.prepare('SELECT id FROM users WHERE is_instance_admin = 1 LIMIT 1').first();
  const appNameRow = await c.env.DB.prepare("SELECT value FROM settings WHERE key = 'instance_name'").first<{ value: string }>();
  const emailRow = await c.env.DB.prepare("SELECT key FROM settings WHERE key = 'email_config'").first();
  return c.json({
    initialized: Boolean(admin),
    instanceName: appNameRow?.value || c.env.APP_NAME || 'Rencana',
    emailConfigured: Boolean(emailRow || c.env.EMAIL_API_KEY),
  });
});

setupRoutes.post('/init', async (c) => {
  const existingAdmin = await c.env.DB.prepare('SELECT id FROM users WHERE is_instance_admin = 1 LIMIT 1').first();
  if (existingAdmin) {
    return c.json({ error: 'Instance is already initialized. Setup wizard is locked.' }, 403);
  }

  const body = await c.req.json().catch(() => ({}));
  const parsed = setupAdminSchema.safeParse(body);
  if (!parsed.success) {
    return c.json({ error: 'Invalid input', details: parsed.error.flatten() }, 400);
  }

  const { name, email, instanceName, domain, locale } = parsed.data;
  const userId = newId('usr');
  const now = Date.now();

  await c.env.DB.prepare(
    `INSERT INTO users (id, email, name, locale, is_instance_admin, is_agent, created_at)
     VALUES (?, ?, ?, ?, 1, 0, ?)`
  )
    .bind(userId, email, name, locale, now)
    .run();

  await c.env.DB.prepare(
    `INSERT INTO settings (key, value, is_encrypted, updated_by, updated_at) VALUES ('instance_name', ?, 0, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(instanceName, userId, now)
    .run();

  if (domain) {
    await c.env.DB.prepare(
      `INSERT INTO settings (key, value, is_encrypted, updated_by, updated_at) VALUES ('instance_domain', ?, 0, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
    )
      .bind(domain, userId, now)
      .run();
  }

  // Create initial default workspace with Getting Started project
  const svc = new RencanaService(c.env);
  const slugBase = instanceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
  const workspace = await svc.createWorkspace({
    name: `${instanceName} Workspace`,
    slug: slugBase,
    ownerId: userId,
    seedGettingStarted: true,
  });

  // Create session cookie immediately
  const rawSession = randomToken(32);
  const tokenHash = await sha256Hex(rawSession);
  const expiresAt = now + 30 * 86_400_000;
  await c.env.DB.prepare(
    `INSERT INTO sessions (id, user_id, token_hash, expires_at, user_agent, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(newId('ses'), userId, tokenHash, expiresAt, c.req.header('User-Agent') || 'Setup Wizard', now)
    .run();

  const isHttps = new URL(c.req.url).protocol === 'https:';
  setCookie(c, SESSION_COOKIE, rawSession, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Lax',
    path: '/',
    maxAge: 30 * 86400,
  });

  return c.json({ ok: true, user: { id: userId, email, name, isInstanceAdmin: true }, workspace }, 201);
});
