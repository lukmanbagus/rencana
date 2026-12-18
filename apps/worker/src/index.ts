import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv, Env } from './types';
import { authMiddleware } from './middleware/auth';
import { setupRoutes } from './routes/setup';
import { authRoutes } from './routes/auth';
import { adminRoutes, workspaceRoutes } from './routes/workspaces';
import { issueRoutes } from './routes/issues';
import { mcpRoutes } from './routes/mcp';
import { docsRoutes } from './routes/docs';

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => origin || '*',
      credentials: true,
    })
  );

  // Security headers
  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  app.use('/api/*', authMiddleware);
  app.use('/mcp', authMiddleware);

  // Health probe
  app.get('/api/ping', (c) => c.json({ ok: true, app: c.env.APP_NAME || 'Rencana', ts: Date.now() }));

  // Mount API routes
  app.route('/api/setup', setupRoutes);
  app.route('/api/auth', authRoutes);
  app.route('/api/workspaces', workspaceRoutes);
  app.route('/api/workspaces', issueRoutes);
  app.route('/api/admin', adminRoutes);
  app.route('/mcp', mcpRoutes);
  app.route('/docs', docsRoutes);

  // Fallback to Cloudflare Workers Static Assets (React SPA)
  app.all('*', async (c) => {
    if (c.env.ASSETS) {
      return c.env.ASSETS.fetch(c.req.raw);
    }
    return c.json({ error: 'Not found' }, 404);
  });

  app.onError((err, c) => {
    console.error('[Rencana Error]', err);
    return c.json({ error: err.message || 'Internal server error' }, 500);
  });

  return app;
}

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, _ctx: ExecutionContext) {
    // Daily due-date reminder cron (PRD ISS-13)
    const now = Date.now();
    const tomorrow = now + 86_400_000;
    const { results } = await env.DB.prepare(
      `SELECT i.id, i.workspace_id, i.project_id, i.title, i.assignee_id, i.due_date, p.key as project_key, i.number
       FROM issues i
       JOIN projects p ON p.id = i.project_id
       JOIN states s ON s.id = i.state_id
       WHERE i.assignee_id IS NOT NULL
         AND i.due_date BETWEEN ? AND ?
         AND s.category NOT IN ('completed', 'canceled')`
    )
      .bind(now, tomorrow)
      .all<Record<string, unknown>>();

    for (const row of results) {
      const ntfId = `ntf_due_${row.id}_${new Date().toISOString().slice(0, 10)}`;
      await env.DB.prepare(
        `INSERT OR IGNORE INTO notifications (id, workspace_id, user_id, type, payload, created_at)
         VALUES (?, ?, ?, 'issue.due_tomorrow', ?, ?)`
      )
        .bind(
          ntfId,
          row.workspace_id,
          row.assignee_id,
          JSON.stringify({ issueId: row.id, projectId: row.project_id, issueKey: `${row.project_key}-${row.number}`, title: row.title }),
          now
        )
        .run();
    }
  },
};
