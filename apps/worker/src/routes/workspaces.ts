import { Hono } from 'hono';
import {
  aiConnectionSchema,
  createAgentSchema,
  createProjectSchema,
  createSavedViewSchema,
  createWebhookSchema,
  createWorkspaceSchema,
  emailSettingsSchema,
  generateDescriptionSchema,
  inviteMemberSchema,
  updateWorkspaceSchema,
} from '@rencana/shared';
import type { AppEnv } from '../types';
import { requireAuth, requireInstanceAdmin, requireWorkspaceRole } from '../middleware/auth';
import { RencanaService } from '../services/rencana-service';
import { loadEmailConfig, maskEmailConfig, renderInviteEmail, saveEmailConfig, sendEmail } from '../lib/email';
import {
  buildWorkItemPrompt,
  callAiApi,
  fetchAvailableModels,
  loadAiConnection,
  maskAiConnection,
  saveAiConnection,
} from '../lib/ai';

export const workspaceRoutes = new Hono<AppEnv>();

// --- Workspaces (Unlimited) ---

workspaceRoutes.get('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  const svc = new RencanaService(c.env);
  const workspaces = await svc.listWorkspacesForUser(user.id, c.get('apiKeyWorkspaceId'));
  return c.json({ workspaces });
});

workspaceRoutes.post('/', requireAuth, async (c) => {
  const user = c.get('user')!;
  if (!user.isInstanceAdmin) {
    const adminRow = await c.env.DB.prepare(
      `SELECT 1 as ok FROM workspace_members WHERE user_id = ? AND status = 'active' AND role IN ('owner', 'admin') LIMIT 1`
    )
      .bind(user.id)
      .first<{ ok: number }>();
    if (!adminRow) {
      return c.json({ error: 'Members and guests cannot create new workspaces' }, 403);
    }
  }
  const body = await c.req.json().catch(() => ({}));
  const parsed = createWorkspaceSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid workspace data', details: parsed.error.flatten() }, 400);

  const svc = new RencanaService(c.env);
  try {
    const workspace = await svc.createWorkspace({
      ...parsed.data,
      ownerId: user.id,
      seedGettingStarted: true,
    });
    return c.json({ workspace }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Slug already exists' }, 409);
  }
});

workspaceRoutes.get('/:wsId', requireWorkspaceRole(), async (c) => {
  const svc = new RencanaService(c.env);
  const workspace = await svc.getWorkspace(c.req.param('wsId'));
  return c.json({ workspace });
});

workspaceRoutes.patch('/:wsId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = updateWorkspaceSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid workspace data', details: parsed.error.flatten() }, 400);

  const svc = new RencanaService(c.env);
  try {
    const workspace = await svc.updateWorkspace(c.req.param('wsId'), parsed.data);
    if (!workspace) return c.json({ error: 'Workspace not found' }, 404);
    return c.json({ workspace });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Workspace slug already exists' }, 409);
  }
});

workspaceRoutes.delete('/:wsId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  const ok = await svc.deleteWorkspace(c.req.param('wsId'));
  if (!ok) return c.json({ error: 'Workspace not found' }, 404);
  return c.json({ ok: true });
});

workspaceRoutes.get('/:wsId/export', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  const data = await svc.exportWorkspaceJson(c.req.param('wsId'));
  return c.json(data);
});

// --- Projects ---

workspaceRoutes.get('/:wsId/projects', requireWorkspaceRole(), async (c) => {
  const svc = new RencanaService(c.env);
  const projects = await svc.listProjects(c.req.param('wsId'), {
    userId: c.get('user')!.id,
    role: c.get('workspaceRole')!,
  });
  return c.json({ projects });
});

workspaceRoutes.post('/:wsId/projects', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid project data', details: parsed.error.flatten() }, 400);

  const svc = new RencanaService(c.env);
  try {
    const project = await svc.createProject({
      workspaceId: c.req.param('wsId'),
      ...parsed.data,
      actorId: user.id,
    });
    return c.json({ project }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Project key already exists' }, 409);
  }
});

workspaceRoutes.patch('/:wsId/projects/:projId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const name = typeof body.name === 'string' ? body.name.trim() : undefined;
  if (name !== undefined && (!name || name.length > 80)) {
    return c.json({ error: 'Project name must be 1–80 characters' }, 400);
  }
  const color = typeof body.color === 'string' ? body.color.trim() : undefined;
  if (color !== undefined && !/^#[0-9A-Fa-f]{6}$/.test(color)) {
    return c.json({ error: 'Project color must be a valid 6-digit hex color' }, 400);
  }
  const svc = new RencanaService(c.env);
  const project = await svc.updateProject(c.req.param('wsId'), c.req.param('projId'), {
    name,
    description: typeof body.description === 'string' ? body.description : undefined,
    color,
  });
  if (!project) return c.json({ error: 'Project not found' }, 404);
  return c.json({ project });
});

workspaceRoutes.delete('/:wsId/projects/:projId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  const ok = await svc.deleteProject(c.req.param('wsId'), c.req.param('projId'), c.get('user')!.id);
  if (!ok) return c.json({ error: 'Project not found' }, 404);
  return c.json({ ok: true });
});

workspaceRoutes.get('/:wsId/projects/:projId/meta', requireWorkspaceRole(), async (c) => {
  const wsId = c.req.param('wsId');
  const projId = c.req.param('projId');
  const svc = new RencanaService(c.env);
  const allowed = await svc.canAccessProject(wsId, projId, c.get('user')!.id, c.get('workspaceRole')!);
  if (!allowed) return c.json({ error: 'You do not have access to this project' }, 403);
  const [project, states, labels, members, savedViews] = await Promise.all([
    svc.getProject(wsId, projId),
    svc.listStates(wsId, projId),
    svc.listLabels(wsId, projId),
    svc.listMembers(wsId),
    svc.listSavedViews(wsId, projId, c.get('user')!.id),
  ]);
  if (!project) return c.json({ error: 'Project not found' }, 404);
  return c.json({ project, states, labels, members, savedViews });
});

workspaceRoutes.post('/:wsId/projects/:projId/views', requireWorkspaceRole(['owner', 'admin', 'member']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = createSavedViewSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid view config' }, 400);
  const svc = new RencanaService(c.env);
  const view = await svc.createSavedView({
    workspaceId: c.req.param('wsId'),
    projectId: c.req.param('projId'),
    ownerId: c.get('user')!.id,
    ...parsed.data,
  });
  return c.json({ view }, 201);
});

// --- Members & Invitations ---

workspaceRoutes.get('/:wsId/members', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const wsId = c.req.param('wsId');
  const svc = new RencanaService(c.env);
  const [members, invitations, projects] = await Promise.all([
    svc.listMembers(wsId),
    svc.listInvitations(wsId),
    svc.listProjects(wsId),
  ]);
  return c.json({ members, invitations, projects });
});

workspaceRoutes.post('/:wsId/invitations', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const wsId = c.req.param('wsId');
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const parsed = inviteMemberSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Valid email and role required' }, 400);

  const svc = new RencanaService(c.env);
  const ws = (await svc.getWorkspace(wsId)) as { name: string } | null;
  const inv = await svc.createInvitation(wsId, parsed.data.email, parsed.data.role, user.id, parsed.data.projectIds);

  const origin = new URL(c.req.url).origin;
  const inviteUrl = `${origin}/invite/${inv.token}`;
  const tpl = renderInviteEmail(ws?.name || 'Rencana', user.name, parsed.data.role, inviteUrl, user.locale);
  tpl.to = parsed.data.email;
  await sendEmail(c.env, tpl);

  return c.json({ invitation: inv, inviteUrl }, 201);
});

workspaceRoutes.delete('/:wsId/invitations/:invId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  await svc.cancelInvitation(c.req.param('wsId'), c.req.param('invId'));
  return c.json({ ok: true });
});

workspaceRoutes.post('/invitations/:token/accept', requireAuth, async (c) => {
  const svc = new RencanaService(c.env);
  try {
    const res = await svc.acceptInvitation(c.req.param('token'), c.get('user')!.id);
    return c.json({ ok: true, ...res });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Invalid invitation' }, 400);
  }
});

workspaceRoutes.patch('/:wsId/members/:userId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  if (!['owner', 'admin', 'member', 'guest', 'agent'].includes(body.role)) {
    return c.json({ error: 'Invalid role' }, 400);
  }
  const svc = new RencanaService(c.env);
  await svc.updateMemberRole(c.req.param('wsId'), c.req.param('userId'), body.role);
  return c.json({ ok: true });
});

workspaceRoutes.put('/:wsId/members/:userId/projects', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const wsId = c.req.param('wsId');
  const userId = c.req.param('userId');
  const body = await c.req.json().catch(() => ({}));
  if (!Array.isArray(body.projectIds) || !body.projectIds.every((id: unknown) => typeof id === 'string')) {
    return c.json({ error: 'projectIds array is required' }, 400);
  }
  const memberRow = await c.env.DB.prepare('SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
    .bind(wsId, userId)
    .first<{ role: string }>();
  if (!memberRow) return c.json({ error: 'Member not found' }, 404);

  const svc = new RencanaService(c.env);
  await svc.setMemberProjects(wsId, userId, body.projectIds, memberRow.role);
  return c.json({ ok: true });
});

workspaceRoutes.delete('/:wsId/members/:userId', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  try {
    await svc.removeMember(c.req.param('wsId'), c.req.param('userId'), c.get('user')!.id);
    return c.json({ ok: true });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to remove member';
    const status = msg === 'Member not found' ? 404 : 400;
    return c.json({ error: msg }, status);
  }
});

// --- AI Agents ---

workspaceRoutes.get('/:wsId/agents', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  const agents = await svc.listAgents(c.req.param('wsId'));
  return c.json({ agents });
});

workspaceRoutes.post('/:wsId/agents', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = createAgentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid agent data', details: parsed.error.flatten() }, 400);

  const svc = new RencanaService(c.env);
  const result = await svc.createAgent({
    workspaceId: c.req.param('wsId'),
    name: parsed.data.name,
    description: parsed.data.description,
    instructions: parsed.data.instructions,
    role: parsed.data.role,
    createdBy: c.get('user')!.id,
  });
  return c.json(result, 201);
});

workspaceRoutes.post('/:wsId/agents/:agentId/rotate-key', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const wsId = c.req.param('wsId');
  const agentId = c.req.param('agentId');
  const agent = await c.env.DB.prepare('SELECT id, name, user_id FROM agents WHERE id = ? AND workspace_id = ?')
    .bind(agentId, wsId)
    .first<{ id: string; name: string; user_id: string }>();
  if (!agent) return c.json({ error: 'Agent not found' }, 404);

  await c.env.DB.prepare('UPDATE api_keys SET revoked_at = ? WHERE agent_id = ? AND revoked_at IS NULL')
    .bind(Date.now(), agentId)
    .run();
  const svc = new RencanaService(c.env);
  const apiKey = await svc.createApiKey({ workspaceId: wsId, userId: agent.user_id, agentId, name: `${agent.name} Key` });
  return c.json({ apiKey });
});

// --- AI Provider & Local CLI Connection + Work Item Description Generator ---

workspaceRoutes.get('/:wsId/ai-connection', requireWorkspaceRole(), async (c) => {
  const cfg = await loadAiConnection(c.env, c.req.param('wsId'));
  return c.json({ config: maskAiConnection(cfg), configured: Boolean(cfg && cfg.enabled) });
});

workspaceRoutes.put('/:wsId/ai-connection', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = aiConnectionSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid AI connection settings', details: parsed.error.flatten() }, 400);
  const saved = await saveAiConnection(c.env, c.req.param('wsId'), parsed.data, c.get('user')!.id);
  return c.json({ ok: true, config: maskAiConnection(saved) });
});

workspaceRoutes.post('/:wsId/ai/models', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const wsId = c.req.param('wsId');
  const body = await c.req.json().catch(() => ({}));
  const existing = await loadAiConnection(c.env, wsId);

  const apiPreset = (typeof body.apiPreset === 'string' ? body.apiPreset : existing?.apiPreset || 'openai') as any;
  const baseUrl = typeof body.baseUrl === 'string' && body.baseUrl.trim() ? body.baseUrl.trim() : existing?.baseUrl || '';
  const rawKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
  const apiKey = rawKey && !rawKey.includes('••••') ? rawKey : existing?.apiKey;

  try {
    const res = await fetchAvailableModels({ apiPreset, baseUrl, apiKey });
    return c.json({ ok: true, models: res.models, count: res.models.length, latencyMs: res.latencyMs });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : 'Failed to fetch models' }, 502);
  }
});

workspaceRoutes.post('/:wsId/ai/test', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const cfg = await loadAiConnection(c.env, c.req.param('wsId'));
  if (!cfg || !cfg.enabled) {
    return c.json({ ok: false, error: 'AI connection is not configured or disabled.' }, 400);
  }
  if (cfg.mode === 'local_cli') {
    return c.json({
      ok: true,
      mode: 'local_cli',
      message: 'Local Agent CLI runs directly from your browser via the local bridge.',
      bridgeUrl: cfg.bridgeUrl,
      cliTool: cfg.cliTool,
    });
  }
  try {
    const res = await callAiApi(cfg, 'Reply with exactly: OK', 'Connection test');
    return c.json({ ok: true, provider: res.provider, model: res.model, latencyMs: res.latencyMs, reply: res.text.slice(0, 80) });
  } catch (err) {
    return c.json({ ok: false, error: err instanceof Error ? err.message : 'AI connection test failed' }, 502);
  }
});

workspaceRoutes.post('/:wsId/ai/generate-description', requireWorkspaceRole(['owner', 'admin', 'member']), async (c) => {
  const wsId = c.req.param('wsId');
  const body = await c.req.json().catch(() => ({}));
  const parsed = generateDescriptionSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid prompt payload', details: parsed.error.flatten() }, 400);
  if (!parsed.data.title && !parsed.data.customPrompt) {
    return c.json({ error: 'Provide a work item title or a custom prompt.' }, 400);
  }

  const cfg = await loadAiConnection(c.env, wsId);
  if (!cfg || !cfg.enabled) {
    return c.json({ error: 'AI connection is not configured yet. Open Agents to connect an API Agent or Local CLI.' }, 400);
  }
  if (cfg.mode !== 'api') {
    return c.json({ error: 'Workspace is set to Local Agent CLI mode. Use the local bridge directly from the browser.' }, 400);
  }

  try {
    const { systemPrompt, userPrompt } = buildWorkItemPrompt({
      ...parsed.data,
      workspaceDefaultPrompt: cfg.defaultPrompt,
    });
    const res = await callAiApi(cfg, systemPrompt, userPrompt);
    return c.json({
      description: res.text,
      provider: res.provider,
      model: res.model,
      latencyMs: res.latencyMs,
    });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Failed to generate description' }, 502);
  }
});

// --- Webhooks ---

workspaceRoutes.get('/:wsId/webhooks', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const svc = new RencanaService(c.env);
  return c.json({ webhooks: await svc.listWebhooks(c.req.param('wsId')) });
});

workspaceRoutes.post('/:wsId/webhooks', requireWorkspaceRole(['owner', 'admin']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = createWebhookSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid webhook payload' }, 400);
  const svc = new RencanaService(c.env);
  const webhook = await svc.createWebhook(c.req.param('wsId'), parsed.data.url, parsed.data.events);
  return c.json({ webhook }, 201);
});

// --- Notifications & Inbox ---

workspaceRoutes.get('/:wsId/notifications', requireWorkspaceRole(), async (c) => {
  const user = c.get('user')!;
  const wsId = c.req.param('wsId');
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM notifications WHERE workspace_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 50'
  )
    .bind(wsId, user.id)
    .all<Record<string, unknown>>();

  // Resolve missing projectId for older notifications that only stored issueId
  const missingIssueIds = new Set<string>();
  const parsedPayloads = results.map((n) => {
    try {
      const p = JSON.parse(String(n.payload || '{}')) as Record<string, unknown>;
      if (typeof p.issueId === 'string' && !p.projectId) {
        missingIssueIds.add(p.issueId);
      }
      return p;
    } catch {
      return {} as Record<string, unknown>;
    }
  });

  const issueProjMap = new Map<string, string>();
  if (missingIssueIds.size > 0) {
    const ids = Array.from(missingIssueIds);
    const placeholders = ids.map(() => '?').join(',');
    const { results: issueRows } = await c.env.DB.prepare(
      `SELECT id, project_id FROM issues WHERE workspace_id = ? AND id IN (${placeholders})`
    )
      .bind(wsId, ...ids)
      .all<{ id: string; project_id: string }>();
    for (const r of issueRows) issueProjMap.set(r.id, r.project_id);
  }

  const notifications = results.map((n, idx) => {
    const p = parsedPayloads[idx];
    const issueId = typeof p.issueId === 'string' ? p.issueId : null;
    const projectId =
      typeof p.projectId === 'string' ? p.projectId : issueId ? issueProjMap.get(issueId) || null : null;
    return {
      ...n,
      issue_id: issueId,
      project_id: projectId,
    };
  });

  return c.json({ notifications });
});

workspaceRoutes.post('/:wsId/notifications/:notifId/read', requireWorkspaceRole(), async (c) => {
  const user = c.get('user')!;
  await c.env.DB.prepare(
    'UPDATE notifications SET read_at = ? WHERE id = ? AND workspace_id = ? AND user_id = ? AND read_at IS NULL'
  )
    .bind(Date.now(), c.req.param('notifId'), c.req.param('wsId'), user.id)
    .run();
  return c.json({ ok: true });
});

workspaceRoutes.post('/:wsId/notifications/read-all', requireWorkspaceRole(), async (c) => {
  const user = c.get('user')!;
  await c.env.DB.prepare('UPDATE notifications SET read_at = ? WHERE workspace_id = ? AND user_id = ? AND read_at IS NULL')
    .bind(Date.now(), c.req.param('wsId'), user.id)
    .run();
  return c.json({ ok: true });
});

// --- Admin Settings (Email + System Health) ---

export const adminRoutes = new Hono<AppEnv>();

adminRoutes.get('/email', requireInstanceAdmin, async (c) => {
  const cfg = await loadEmailConfig(c.env);
  return c.json({ config: maskEmailConfig(cfg), configured: Boolean(cfg) });
});

adminRoutes.put('/email', requireInstanceAdmin, async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = emailSettingsSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid email settings', details: parsed.error.flatten() }, 400);
  await saveEmailConfig(c.env, parsed.data, c.get('user')!.id);
  const saved = await loadEmailConfig(c.env);
  return c.json({ ok: true, config: maskEmailConfig(saved) });
});

adminRoutes.post('/email/test', requireInstanceAdmin, async (c) => {
  const user = c.get('user')!;
  const body = await c.req.json().catch(() => ({}));
  const to = typeof body.to === 'string' && body.to.includes('@') ? body.to : user.email;
  const res = await sendEmail(c.env, {
    to,
    subject: '[Rencana] Test Email Delivery',
    text: 'Your Rencana email provider is configured and delivering messages successfully.',
    html: '<p>Your <b>Rencana</b> email provider is configured and delivering messages successfully.</p>',
  });
  return c.json(res, res.ok ? 200 : 502);
});

adminRoutes.get('/health', requireInstanceAdmin, async (c) => {
  let d1Ok = false;
  let d1LatencyMs = 0;
  let stats = { workspaces: 0, projects: 0, issues: 0, users: 0, agents: 0 };
  let attachmentsCount = 0;
  let attachmentsBytes = 0;

  const d1Start = Date.now();
  try {
    const [wsC, prjC, issC, usrC, agC, attC] = await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) as c FROM workspaces WHERE archived_at IS NULL').first<{ c: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as c FROM projects WHERE archived_at IS NULL').first<{ c: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as c FROM issues').first<{ c: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as c FROM users WHERE is_agent = 0').first<{ c: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as c FROM agents').first<{ c: number }>(),
      c.env.DB.prepare('SELECT COUNT(*) as c, COALESCE(SUM(size), 0) as total_bytes FROM attachments').first<{
        c: number;
        total_bytes: number;
      }>(),
    ]);
    d1Ok = true;
    d1LatencyMs = Date.now() - d1Start;
    stats = {
      workspaces: Number(wsC?.c || 0),
      projects: Number(prjC?.c || 0),
      issues: Number(issC?.c || 0),
      users: Number(usrC?.c || 0),
      agents: Number(agC?.c || 0),
    };
    attachmentsCount = Number(attC?.c || 0);
    attachmentsBytes = Number(attC?.total_bytes || 0);
  } catch {
    d1Ok = false;
    d1LatencyMs = Date.now() - d1Start;
  }

  let r2Ok = false;
  let r2LatencyMs = 0;
  const r2Start = Date.now();
  try {
    await c.env.BUCKET.list({ limit: 1 });
    r2Ok = true;
  } catch {
    r2Ok = false;
  }
  r2LatencyMs = Date.now() - r2Start;

  const emailRow = await c.env.DB.prepare('SELECT is_encrypted, updated_at FROM settings WHERE key = ?')
    .bind('email_config')
    .first<{ is_encrypted: number; updated_at: number }>()
    .catch(() => null);
  const emailCfg = await loadEmailConfig(c.env);

  const reqUrl = new URL(c.req.url);
  const isLocal = reqUrl.hostname === 'localhost' || reqUrl.hostname === '127.0.0.1';
  const cfMeta = (c.req.raw as Request & { cf?: { colo?: string; country?: string } }).cf;

  const providerLabels: Record<string, string> = {
    resend: 'Resend (HTTP API)',
    brevo: 'Brevo (REST API v3)',
    smtp: 'Custom SMTP (Cloudflare Sockets)',
  };

  return c.json({
    status: d1Ok && r2Ok ? 'healthy' : 'degraded',
    services: {
      d1: d1Ok ? 'connected' : 'error',
      r2: r2Ok ? 'connected' : 'error',
      email: emailCfg ? emailCfg.provider : 'unconfigured',
    },
    cloudflare: {
      worker: {
        status: 'active',
        name: c.env.APP_NAME || 'Rencana',
        environment: isLocal ? 'Local (Miniflare)' : 'Cloudflare Edge',
        colo: cfMeta?.colo || (isLocal ? 'LOCAL' : 'EDGE'),
        country: cfMeta?.country || null,
        assetsEnabled: Boolean(c.env.ASSETS),
        cronSchedule: '0 8 * * * (Daily UTC)',
        maxUploadMb: Number(c.env.MAX_UPLOAD_MB || 25),
      },
      d1: {
        status: d1Ok ? 'connected' : 'error',
        binding: 'DB',
        databaseName: 'rencana-db',
        latencyMs: d1LatencyMs,
        stats,
      },
      r2: {
        status: r2Ok ? 'connected' : 'error',
        binding: 'BUCKET',
        bucketName: 'rencana-files',
        latencyMs: r2LatencyMs,
        attachmentsCount,
        attachmentsBytes,
      },
    },
    email: {
      status: emailCfg ? 'configured' : 'unconfigured',
      provider: emailCfg ? emailCfg.provider : 'unconfigured',
      providerLabel: emailCfg ? providerLabels[emailCfg.provider] || emailCfg.provider : 'Emergency Console Fallback',
      source: emailRow ? 'd1-encrypted' : emailCfg ? 'cloudflare-env' : 'none',
      encrypted: Boolean(emailRow?.is_encrypted),
      updatedAt: emailRow?.updated_at || null,
      fromName: emailCfg?.fromName || null,
      fromEmail: emailCfg?.fromEmail || null,
      smtpHost: emailCfg?.provider === 'smtp' ? emailCfg.smtpHost || null : null,
      smtpPort: emailCfg?.provider === 'smtp' ? emailCfg.smtpPort || 587 : null,
      smtpEncryption: emailCfg?.provider === 'smtp' ? emailCfg.smtpEncryption || 'starttls' : null,
      hasCredentials: Boolean(emailCfg?.apiKey || emailCfg?.smtpPassword),
    },
    timestamp: Date.now(),
  });
});
