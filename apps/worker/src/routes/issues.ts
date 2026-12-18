import { Hono } from 'hono';
import {
  bulkUpdateIssuesSchema,
  createCommentSchema,
  createIssueSchema,
  reportAgentRunSchema,
  updateIssueSchema,
} from '@rencana/shared';
import type { AppEnv } from '../types';
import { requireWorkspaceRole } from '../middleware/auth';
import { RencanaService } from '../services/rencana-service';

export const issueRoutes = new Hono<AppEnv>();

// List issues in a project (supports Kanban, Table, Timeline, Calendar filters)
issueRoutes.get('/:wsId/projects/:projId/issues', requireWorkspaceRole(), async (c) => {
  const wsId = c.req.param('wsId');
  const projId = c.req.param('projId');
  const svc = new RencanaService(c.env);
  const allowed = await svc.canAccessProject(wsId, projId, c.get('user')!.id, c.get('workspaceRole')!);
  if (!allowed) return c.json({ error: 'You do not have access to this project' }, 403);
  const q = c.req.query();
  const issues = await svc.listIssues(wsId, projId, {
    stateId: q.stateId || undefined,
    priority: q.priority || undefined,
    assigneeId: q.assigneeId || undefined,
    delegateId: q.delegateId || undefined,
    type: q.type || undefined,
    search: q.q || undefined,
    parentId: q.includeSubtasks === 'true' ? undefined : null,
    limit: q.limit ? Number(q.limit) : 200,
    offset: q.offset ? Number(q.offset) : 0,
  });
  return c.json({ issues });
});

// Create issue
issueRoutes.post('/:wsId/projects/:projId/issues', requireWorkspaceRole(['owner', 'admin', 'member', 'agent']), async (c) => {
  const wsId = c.req.param('wsId');
  const projId = c.req.param('projId');
  const body = await c.req.json().catch(() => ({}));
  const parsed = createIssueSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid issue payload', details: parsed.error.flatten() }, 400);

  const svc = new RencanaService(c.env);
  const allowed = await svc.canAccessProject(wsId, projId, c.get('user')!.id, c.get('workspaceRole')!);
  if (!allowed) return c.json({ error: 'You do not have access to this project' }, 403);
  try {
    const issue = await svc.createIssue({
      workspaceId: wsId,
      projectId: projId,
      ...parsed.data,
      actorId: c.get('user')!.id,
    });
    return c.json({ issue }, 201);
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : 'Failed to create issue' }, 400);
  }
});

// Bulk update issues
issueRoutes.post('/:wsId/projects/:projId/issues/bulk', requireWorkspaceRole(['owner', 'admin', 'member', 'agent']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = bulkUpdateIssuesSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid bulk payload' }, 400);

  const wsId = c.req.param('wsId');
  const actorId = c.get('user')!.id;
  const svc = new RencanaService(c.env);
  const updated = [];
  for (const id of parsed.data.issueIds) {
    const res = await svc.updateIssue(wsId, id, parsed.data.patch, actorId);
    if (res) updated.push(res);
  }
  return c.json({ updated, count: updated.length });
});

// Global search across workspace issues (scoped by project access for member/guest)
issueRoutes.get('/:wsId/search', requireWorkspaceRole(), async (c) => {
  const wsId = c.req.param('wsId');
  const user = c.get('user')!;
  const role = c.get('workspaceRole')!;
  const term = (c.req.query('q') || '').trim();
  if (!term) return c.json({ issues: [] });
  const like = `%${term}%`;

  const isPrivileged = role === 'owner' || role === 'admin';
  let restrictByProject = !isPrivileged;
  if (role === 'agent') {
    const anyAssigned = await c.env.DB.prepare(
      'SELECT 1 as ok FROM project_members WHERE workspace_id = ? AND user_id = ? LIMIT 1'
    )
      .bind(wsId, user.id)
      .first<{ ok: number }>();
    if (!anyAssigned) restrictByProject = false;
  }

  const sql = restrictByProject
    ? `SELECT i.id, i.project_id, i.number, i.title, i.priority, p.key as project_key, s.name as state_name, s.color as state_color
       FROM issues i
       JOIN projects p ON p.id = i.project_id
       JOIN states s ON s.id = i.state_id
       JOIN project_members pm ON pm.project_id = i.project_id AND pm.workspace_id = i.workspace_id AND pm.user_id = ?
       WHERE i.workspace_id = ? AND (i.title LIKE ? OR i.description LIKE ? OR (p.key || '-' || i.number) LIKE ?)
       ORDER BY i.updated_at DESC LIMIT 30`
    : `SELECT i.id, i.project_id, i.number, i.title, i.priority, p.key as project_key, s.name as state_name, s.color as state_color
       FROM issues i
       JOIN projects p ON p.id = i.project_id
       JOIN states s ON s.id = i.state_id
       WHERE i.workspace_id = ? AND (i.title LIKE ? OR i.description LIKE ? OR (p.key || '-' || i.number) LIKE ?)
       ORDER BY i.updated_at DESC LIMIT 30`;

  const stmt = restrictByProject
    ? c.env.DB.prepare(sql).bind(user.id, wsId, like, like, like)
    : c.env.DB.prepare(sql).bind(wsId, like, like, like);
  const { results } = await stmt.all();

  return c.json({
    issues: results.map((r: Record<string, unknown>) => ({ ...r, issue_key: `${r.project_key}-${r.number}` })),
  });
});

// Get single issue by ID
issueRoutes.get('/:wsId/issues/:issueId', requireWorkspaceRole(), async (c) => {
  const wsId = c.req.param('wsId');
  const svc = new RencanaService(c.env);
  const issue = await svc.getIssue(wsId, c.req.param('issueId'));
  if (!issue) return c.json({ error: 'Issue not found' }, 404);
  const allowed = await svc.canAccessProject(
    wsId,
    String((issue as Record<string, unknown>).project_id),
    c.get('user')!.id,
    c.get('workspaceRole')!
  );
  if (!allowed) return c.json({ error: 'You do not have access to this project' }, 403);
  return c.json({ issue });
});

// Update issue
issueRoutes.patch('/:wsId/issues/:issueId', requireWorkspaceRole(['owner', 'admin', 'member', 'agent']), async (c) => {
  const wsId = c.req.param('wsId');
  const issueId = c.req.param('issueId');
  const body = await c.req.json().catch(() => ({}));
  const parsed = updateIssueSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid update payload', details: parsed.error.flatten() }, 400);

  const svc = new RencanaService(c.env);
  const existing = await svc.getIssue(wsId, issueId);
  if (!existing) return c.json({ error: 'Issue not found' }, 404);
  const allowed = await svc.canAccessProject(
    wsId,
    String((existing as Record<string, unknown>).project_id),
    c.get('user')!.id,
    c.get('workspaceRole')!
  );
  if (!allowed) return c.json({ error: 'You do not have access to this project' }, 403);

  const issue = await svc.updateIssue(wsId, issueId, parsed.data, c.get('user')!.id);
  if (!issue) return c.json({ error: 'Issue not found' }, 404);
  return c.json({ issue });
});

// Delete issue
issueRoutes.delete('/:wsId/issues/:issueId', requireWorkspaceRole(['owner', 'admin', 'member']), async (c) => {
  const wsId = c.req.param('wsId');
  const issueId = c.req.param('issueId');
  const svc = new RencanaService(c.env);
  const existing = await svc.getIssue(wsId, issueId);
  if (!existing) return c.json({ error: 'Issue not found' }, 404);
  const allowed = await svc.canAccessProject(
    wsId,
    String((existing as Record<string, unknown>).project_id),
    c.get('user')!.id,
    c.get('workspaceRole')!
  );
  if (!allowed) return c.json({ error: 'You do not have access to this project' }, 403);

  const ok = await svc.deleteIssue(wsId, issueId, c.get('user')!.id);
  if (!ok) return c.json({ error: 'Issue not found' }, 404);
  return c.json({ ok: true });
});

// Comments
issueRoutes.post('/:wsId/issues/:issueId/comments', requireWorkspaceRole(['owner', 'admin', 'member', 'guest', 'agent']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Comment body is required' }, 400);

  const svc = new RencanaService(c.env);
  const comment = await svc.addComment(c.req.param('wsId'), c.req.param('issueId'), c.get('user')!.id, parsed.data.body);
  return c.json({ comment }, 201);
});

issueRoutes.patch('/:wsId/issues/:issueId/comments/:commentId', requireWorkspaceRole(['owner', 'admin', 'member', 'guest', 'agent']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = createCommentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Comment body is required' }, 400);

  const role = c.get('workspaceRole');
  const isAdmin = role === 'owner' || role === 'admin';
  const svc = new RencanaService(c.env);
  try {
    const comment = await svc.updateComment(c.req.param('wsId'), c.req.param('commentId'), c.get('user')!.id, isAdmin, parsed.data.body);
    if (!comment) return c.json({ error: 'Comment not found' }, 404);
    return c.json({ comment });
  } catch {
    return c.json({ error: 'You can only edit your own comments' }, 403);
  }
});

issueRoutes.delete('/:wsId/issues/:issueId/comments/:commentId', requireWorkspaceRole(['owner', 'admin', 'member', 'guest', 'agent']), async (c) => {
  const role = c.get('workspaceRole');
  const isAdmin = role === 'owner' || role === 'admin';
  const svc = new RencanaService(c.env);
  try {
    const ok = await svc.deleteComment(c.req.param('wsId'), c.req.param('commentId'), c.get('user')!.id, isAdmin);
    if (!ok) return c.json({ error: 'Comment not found' }, 404);
    return c.json({ ok: true });
  } catch {
    return c.json({ error: 'You can only delete your own comments' }, 403);
  }
});

// Attachments (R2 upload & download)
issueRoutes.post('/:wsId/issues/:issueId/attachments', requireWorkspaceRole(['owner', 'admin', 'member', 'agent']), async (c) => {
  const wsId = c.req.param('wsId');
  const issueId = c.req.param('issueId');
  const maxBytes = Number(c.env.MAX_UPLOAD_MB || '25') * 1024 * 1024;
  const form = await c.req.formData();
  const file = form.get('file') as unknown;
  if (!file || typeof file === 'string' || !('arrayBuffer' in (file as File))) {
    return c.json({ error: 'File field is required' }, 400);
  }
  const uploaded = file as File;
  if (uploaded.size > maxBytes) return c.json({ error: `File exceeds ${c.env.MAX_UPLOAD_MB || 25} MB limit` }, 413);

  const svc = new RencanaService(c.env);
  const attachment = await svc.uploadAttachment({
    workspaceId: wsId,
    issueId,
    filename: uploaded.name,
    mime: uploaded.type || 'application/octet-stream',
    data: await uploaded.arrayBuffer(),
    uploadedBy: c.get('user')!.id,
  });
  return c.json({ attachment }, 201);
});

issueRoutes.get('/:wsId/attachments/:attId/download', requireWorkspaceRole(), async (c) => {
  const row = await c.env.DB.prepare('SELECT r2_key, filename, mime FROM attachments WHERE id = ? AND workspace_id = ?')
    .bind(c.req.param('attId'), c.req.param('wsId'))
    .first<{ r2_key: string; filename: string; mime: string }>();
  if (!row) return c.json({ error: 'Attachment not found' }, 404);

  const obj = await c.env.BUCKET.get(row.r2_key);
  if (!obj) return c.json({ error: 'File missing in R2' }, 404);

  return new Response(obj.body, {
    headers: {
      'Content-Type': row.mime,
      'Content-Disposition': `inline; filename="${row.filename}"`,
    },
  });
});

// Report Agent Run (AI-6)
issueRoutes.post('/:wsId/issues/:issueId/agent-runs', requireWorkspaceRole(['owner', 'admin', 'member', 'agent']), async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const parsed = reportAgentRunSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: 'Invalid agent run payload' }, 400);

  const wsId = c.req.param('wsId');
  const agentId = c.get('apiKeyAgentId') || body.agentId;
  if (!agentId) return c.json({ error: 'agentId required when not using an agent API key' }, 400);

  const svc = new RencanaService(c.env);
  const run = await svc.reportAgentRun({
    workspaceId: wsId,
    issueId: c.req.param('issueId'),
    agentId,
    status: parsed.data.status,
    summary: parsed.data.summary,
    metadata: parsed.data.metadata,
  });
  return c.json({ run }, 201);
});
