import { createMiddleware } from 'hono/factory';
import { getCookie } from 'hono/cookie';
import type { WorkspaceRole } from '@rencana/shared';
import type { AppEnv, AuthUser } from '../types';
import { sha256Hex } from '../lib/crypto';

export const SESSION_COOKIE = 'rencana_session';

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  c.set('user', null);
  c.set('authMethod', null);
  c.set('apiKeyWorkspaceId', null);
  c.set('apiKeyAgentId', null);

  // 1. Check Bearer API Key (used by REST API clients, Agents, and MCP Server)
  const authHeader = c.req.header('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const rawKey = authHeader.slice(7).trim();
    if (rawKey) {
      const keyHash = await sha256Hex(rawKey);
      const row = await c.env.DB.prepare(
        `SELECT k.id as key_id, k.workspace_id, k.agent_id, k.expires_at, k.revoked_at,
                u.id, u.email, u.name, u.avatar_key, u.locale, u.timezone, u.is_instance_admin, u.is_agent
         FROM api_keys k
         JOIN users u ON u.id = k.user_id
         WHERE k.key_hash = ?`
      )
        .bind(keyHash)
        .first<Record<string, unknown>>();

      if (row && !row.revoked_at && (!row.expires_at || Number(row.expires_at) > Date.now())) {
        const user: AuthUser = {
          id: String(row.id),
          email: String(row.email),
          name: String(row.name),
          avatarKey: row.avatar_key ? String(row.avatar_key) : null,
          locale: String(row.locale || 'en'),
          timezone: String(row.timezone || 'UTC'),
          isInstanceAdmin: Boolean(row.is_instance_admin),
          isAgent: Boolean(row.is_agent),
        };
        c.set('user', user);
        c.set('authMethod', 'api_key');
        c.set('apiKeyWorkspaceId', row.workspace_id ? String(row.workspace_id) : null);
        c.set('apiKeyAgentId', row.agent_id ? String(row.agent_id) : null);

        // Update last_used_at asynchronously
        const now = Date.now();
        await c.env.DB.prepare('UPDATE api_keys SET last_used_at = ? WHERE id = ?').bind(now, row.key_id).run();
        if (row.agent_id) {
          await c.env.DB.prepare('UPDATE agents SET last_active_at = ? WHERE id = ?').bind(now, row.agent_id).run();
        }
      }
      await next();
      return;
    }
  }

  // 2. Check HttpOnly session cookie
  const sessionToken = getCookie(c, SESSION_COOKIE);
  if (sessionToken) {
    const tokenHash = await sha256Hex(sessionToken);
    const row = await c.env.DB.prepare(
      `SELECT s.expires_at, u.id, u.email, u.name, u.avatar_key, u.locale, u.timezone, u.is_instance_admin, u.is_agent
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
      .bind(tokenHash)
      .first<Record<string, unknown>>();

    if (row && Number(row.expires_at) > Date.now()) {
      c.set('user', {
        id: String(row.id),
        email: String(row.email),
        name: String(row.name),
        avatarKey: row.avatar_key ? String(row.avatar_key) : null,
        locale: String(row.locale || 'en'),
        timezone: String(row.timezone || 'UTC'),
        isInstanceAdmin: Boolean(row.is_instance_admin),
        isAgent: Boolean(row.is_agent),
      });
      c.set('authMethod', 'session');
    }
  }

  await next();
});

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('user')) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  await next();
});

export const requireInstanceAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const user = c.get('user');
  if (!user) return c.json({ error: 'Authentication required' }, 401);
  if (!user.isInstanceAdmin) return c.json({ error: 'Instance admin privileges required' }, 403);
  await next();
});

export function requireWorkspaceRole(allowed: WorkspaceRole[] = ['owner', 'admin', 'member', 'guest', 'agent']) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user');
    if (!user) return c.json({ error: 'Authentication required' }, 401);

    const wsId = c.req.param('wsId');
    if (!wsId) return c.json({ error: 'Workspace ID required' }, 400);

    // If authenticated with a workspace-scoped API key, enforce exact workspace match
    const scopedWs = c.get('apiKeyWorkspaceId');
    if (scopedWs && scopedWs !== wsId) {
      return c.json({ error: 'API key is not authorized for this workspace' }, 403);
    }

    const membership = await c.env.DB.prepare(
      `SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'active'`
    )
      .bind(wsId, user.id)
      .first<{ role: WorkspaceRole }>();

    if (!membership) {
      return c.json({ error: 'Workspace not found or access denied' }, 403);
    }
    if (!allowed.includes(membership.role)) {
      return c.json({ error: `Role '${membership.role}' cannot perform this action` }, 403);
    }
    c.set('workspaceRole', membership.role);
    await next();
  });
}

export async function checkRateLimit(db: D1Database, key: string, maxRequests: number, windowMs: number): Promise<boolean> {
  const now = Date.now();
  const row = await db.prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?')
    .bind(key)
    .first<{ count: number; reset_at: number }>();

  if (!row || row.reset_at <= now) {
    await db
      .prepare('INSERT INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, reset_at = excluded.reset_at')
      .bind(key, now + windowMs)
      .run();
    return true;
  }

  if (row.count >= maxRequests) return false;

  await db.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return true;
}
