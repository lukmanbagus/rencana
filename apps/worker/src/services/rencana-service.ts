import {
  DEFAULT_LABELS,
  DEFAULT_STATES,
  newId,
  type AgentRunStatus,
  type IssueType,
  type Priority,
  type ViewType,
  type WorkspaceRole,
} from '@rencana/shared';
import type { Env } from '../types';
import { decryptSecret, encryptSecret, hmacSha256Hex, randomToken, sha256Hex } from '../lib/crypto';

export class RencanaService {
  constructor(private env: Env) {}

  private get db() {
    return this.env.DB;
  }

  private encKey() {
    return this.env.ENCRYPTION_KEY || this.env.SESSION_SECRET || 'rencana-default-dev-key-change-in-prod';
  }

  // --- Activity & Webhooks ---

  async recordActivity(params: {
    workspaceId: string;
    projectId?: string | null;
    issueId?: string | null;
    actorId: string;
    action: string;
    payload?: Record<string, unknown>;
  }) {
    const id = newId('act');
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO activity (id, workspace_id, project_id, issue_id, actor_id, action, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        params.workspaceId,
        params.projectId ?? null,
        params.issueId ?? null,
        params.actorId,
        params.action,
        JSON.stringify(params.payload ?? {}),
        now
      )
      .run();

    // Fire matching webhooks best-effort
    await this.dispatchWebhooks(params.workspaceId, params.action, {
      event: params.action,
      workspaceId: params.workspaceId,
      projectId: params.projectId ?? null,
      issueId: params.issueId ?? null,
      actorId: params.actorId,
      data: params.payload ?? {},
      timestamp: now,
    }).catch(() => {});
  }

  async dispatchWebhooks(workspaceId: string, event: string, body: Record<string, unknown>) {
    const { results } = await this.db
      .prepare('SELECT id, url, secret_enc, events FROM webhooks WHERE workspace_id = ? AND active = 1')
      .bind(workspaceId)
      .all<{ id: string; url: string; secret_enc: string; events: string }>();

    if (!results?.length) return;
    const payloadStr = JSON.stringify(body);

    for (const wh of results) {
      const events: string[] = JSON.parse(wh.events || '[]');
      if (!events.includes('*') && !events.includes(event)) continue;

      let secret = '';
      try {
        secret = await decryptSecret(wh.secret_enc, this.encKey());
      } catch {
        continue;
      }
      const signature = await hmacSha256Hex(secret, payloadStr);

      let status = 0;
      let responseText = '';
      let attempts = 0;
      for (let attempt = 1; attempt <= 3; attempt++) {
        attempts = attempt;
        try {
          const resp = await fetch(wh.url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Rencana-Event': event,
              'X-Rencana-Signature': `sha256=${signature}`,
            },
            body: payloadStr,
          });
          status = resp.status;
          responseText = (await resp.text()).slice(0, 500);
          if (resp.ok) break;
        } catch (err) {
          responseText = err instanceof Error ? err.message : String(err);
        }
      }

      await this.db
        .prepare(
          `INSERT INTO webhook_deliveries (id, workspace_id, webhook_id, event, payload, status, response, attempts, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(newId('whd'), workspaceId, wh.id, event, payloadStr, status, responseText, attempts, Date.now())
        .run();
    }
  }

  async notifyUser(workspaceId: string, userId: string, type: string, payload: Record<string, unknown>) {
    await this.db
      .prepare(
        `INSERT INTO notifications (id, workspace_id, user_id, type, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(newId('ntf'), workspaceId, userId, type, JSON.stringify(payload), Date.now())
      .run();
  }

  // --- Workspaces (Unlimited) ---

  async listWorkspacesForUser(userId: string, scopedWorkspaceId?: string | null) {
    if (scopedWorkspaceId) {
      const { results } = await this.db
        .prepare(
          `SELECT w.*, wm.role
           FROM workspaces w
           JOIN workspace_members wm ON wm.workspace_id = w.id
           WHERE wm.user_id = ? AND wm.status = 'active' AND w.archived_at IS NULL AND w.id = ?
           ORDER BY w.created_at ASC`
        )
        .bind(userId, scopedWorkspaceId)
        .all();
      return results;
    }
    const { results } = await this.db
      .prepare(
        `SELECT w.*, wm.role
         FROM workspaces w
         JOIN workspace_members wm ON wm.workspace_id = w.id
         WHERE wm.user_id = ? AND wm.status = 'active' AND w.archived_at IS NULL
         ORDER BY w.created_at ASC`
      )
      .bind(userId)
      .all();
    return results;
  }

  async getWorkspace(workspaceId: string) {
    return this.db
      .prepare('SELECT * FROM workspaces WHERE id = ? AND archived_at IS NULL')
      .bind(workspaceId)
      .first();
  }

  async createWorkspace(params: {
    name: string;
    slug: string;
    timezone?: string;
    ownerId: string;
    seedGettingStarted?: boolean;
  }) {
    const id = newId('ws');
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO workspaces (id, name, slug, timezone, owner_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(id, params.name, params.slug, params.timezone || 'UTC', params.ownerId, now)
      .run();

    await this.db
      .prepare(
        `INSERT INTO workspace_members (workspace_id, user_id, role, status, joined_at)
         VALUES (?, ?, 'owner', 'active', ?)`
      )
      .bind(id, params.ownerId, now)
      .run();

    if (params.seedGettingStarted) {
      const project = await this.createProject({
        workspaceId: id,
        name: 'Getting Started',
        key: 'RCN',
        description: 'Sample project to explore Kanban, Table, Timeline, Calendar, and AI Agent delegation.',
        color: '#FF6B1A',
        actorId: params.ownerId,
      });
      const states = await this.listStates(id, project.id);
      const todoState = states.find((s) => s.name === 'Todo') || states[0];
      const inProgressState = states.find((s) => s.name === 'In Progress') || states[0];
      const doneState = states.find((s) => s.name === 'Done') || states[0];
      const dayMs = 86_400_000;

      await this.createIssue({
        workspaceId: id,
        projectId: project.id,
        title: 'Explore Kanban, Table, Timeline, and Calendar views',
        description: 'Switch between the four views in the header. Every change stays synced across views.',
        stateId: inProgressState.id,
        priority: 'high',
        type: 'task',
        assigneeId: params.ownerId,
        startDate: now,
        dueDate: now + 3 * dayMs,
        actorId: params.ownerId,
      });
      await this.createIssue({
        workspaceId: id,
        projectId: project.id,
        title: 'Connect your first AI Agent via MCP Server',
        description: 'Open **Agents** in the sidebar, create an agent, copy the API key, and run `claude mcp add --transport http rencana <your-url>/mcp`.',
        stateId: todoState.id,
        priority: 'medium',
        type: 'feature',
        assigneeId: params.ownerId,
        startDate: now + dayMs,
        dueDate: now + 5 * dayMs,
        actorId: params.ownerId,
      });
      await this.createIssue({
        workspaceId: id,
        projectId: project.id,
        title: 'Deploy Rencana on Cloudflare Workers + D1 + R2',
        description: 'Your lightweight self-hosted instance is up and running!',
        stateId: doneState.id,
        priority: 'low',
        type: 'task',
        assigneeId: params.ownerId,
        startDate: now - 2 * dayMs,
        dueDate: now,
        actorId: params.ownerId,
      });
    }

    return this.getWorkspace(id);
  }

  async updateWorkspace(
    workspaceId: string,
    patch: { name?: string; slug?: string; timezone?: string }
  ) {
    const sets: string[] = [];
    const args: unknown[] = [];
    if (patch.name !== undefined) {
      sets.push('name = ?');
      args.push(patch.name.trim());
    }
    if (patch.slug !== undefined) {
      sets.push('slug = ?');
      args.push(patch.slug.trim().toLowerCase());
    }
    if (patch.timezone !== undefined) {
      sets.push('timezone = ?');
      args.push(patch.timezone.trim());
    }
    if (!sets.length) return this.getWorkspace(workspaceId);
    await this.db
      .prepare(`UPDATE workspaces SET ${sets.join(', ')} WHERE id = ? AND archived_at IS NULL`)
      .bind(...args, workspaceId)
      .run();
    return this.getWorkspace(workspaceId);
  }

  async deleteWorkspace(workspaceId: string): Promise<boolean> {
    const existing = await this.getWorkspace(workspaceId);
    if (!existing) return false;

    // Best-effort cleanup of R2 attachments belonging to this workspace
    try {
      const { results: atts } = await this.db
        .prepare('SELECT r2_key FROM attachments WHERE workspace_id = ?')
        .bind(workspaceId)
        .all<{ r2_key: string }>();
      if (atts.length > 0) {
        await Promise.all(atts.map((a) => this.env.BUCKET.delete(a.r2_key).catch(() => {})));
      }
    } catch {
      // Ignore R2 cleanup failures so DB deletion still completes
    }

    // Delete issues first because issues.state_id references states(id) without ON DELETE CASCADE
    await this.db.prepare('DELETE FROM issues WHERE workspace_id = ?').bind(workspaceId).run();
    await this.db.prepare('DELETE FROM settings WHERE key = ?').bind(`ai_connection:${workspaceId}`).run();
    await this.db.prepare('DELETE FROM workspaces WHERE id = ?').bind(workspaceId).run();
    return true;
  }

  // --- Members & Invitations ---

  async listMembers(workspaceId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT u.id, u.email, u.name, u.avatar_key, u.timezone, u.is_agent,
                wm.role, wm.status, wm.joined_at,
                a.id as agent_id, a.description as agent_description, a.last_active_at
         FROM workspace_members wm
         JOIN users u ON u.id = wm.user_id
         LEFT JOIN agents a ON a.user_id = u.id AND a.workspace_id = wm.workspace_id
         WHERE wm.workspace_id = ? AND wm.status = 'active'
         ORDER BY wm.joined_at ASC`
      )
      .bind(workspaceId)
      .all<Record<string, unknown>>();

    const { results: pmRows } = await this.db
      .prepare('SELECT user_id, project_id FROM project_members WHERE workspace_id = ?')
      .bind(workspaceId)
      .all<{ user_id: string; project_id: string }>();

    const pmMap = new Map<string, string[]>();
    for (const row of pmRows) {
      const list = pmMap.get(row.user_id) || [];
      list.push(row.project_id);
      pmMap.set(row.user_id, list);
    }

    return results.map((m) => ({
      ...m,
      project_ids: pmMap.get(String(m.id)) || [],
    }));
  }

  async grantProjectAccess(workspaceId: string, userId: string, projectIds: string[], workspaceRole: string) {
    if (!projectIds.length) return;
    const uniqueIds = Array.from(new Set(projectIds));
    const placeholders = uniqueIds.map(() => '?').join(',');
    const { results: validProjects } = await this.db
      .prepare(`SELECT id FROM projects WHERE workspace_id = ? AND archived_at IS NULL AND id IN (${placeholders})`)
      .bind(workspaceId, ...uniqueIds)
      .all<{ id: string }>();

    const projRole = workspaceRole === 'guest' ? 'viewer' : 'contributor';
    for (const p of validProjects) {
      await this.db
        .prepare(
          `INSERT OR IGNORE INTO project_members (project_id, workspace_id, user_id, role)
           VALUES (?, ?, ?, ?)`
        )
        .bind(p.id, workspaceId, userId, projRole)
        .run();
    }
  }

  async setMemberProjects(workspaceId: string, userId: string, projectIds: string[], workspaceRole = 'member') {
    await this.db
      .prepare('DELETE FROM project_members WHERE workspace_id = ? AND user_id = ?')
      .bind(workspaceId, userId)
      .run();
    await this.grantProjectAccess(workspaceId, userId, projectIds, workspaceRole);
  }

  async canAccessProject(workspaceId: string, projectId: string, userId: string, role: WorkspaceRole): Promise<boolean> {
    if (role === 'owner' || role === 'admin') return true;
    if (role === 'agent') {
      const anyAssigned = await this.db
        .prepare('SELECT 1 as ok FROM project_members WHERE workspace_id = ? AND user_id = ? LIMIT 1')
        .bind(workspaceId, userId)
        .first<{ ok: number }>();
      if (!anyAssigned) return true;
    }
    const row = await this.db
      .prepare('SELECT 1 as ok FROM project_members WHERE workspace_id = ? AND project_id = ? AND user_id = ?')
      .bind(workspaceId, projectId, userId)
      .first<{ ok: number }>();
    return Boolean(row);
  }

  async updateMemberRole(workspaceId: string, userId: string, role: WorkspaceRole) {
    await this.db
      .prepare('UPDATE workspace_members SET role = ? WHERE workspace_id = ? AND user_id = ?')
      .bind(role, workspaceId, userId)
      .run();
  }

  async removeMember(workspaceId: string, userId: string, actorId?: string) {
    const member = await this.db
      .prepare(
        `SELECT wm.role, u.name, u.email, u.is_agent
         FROM workspace_members wm
         JOIN users u ON u.id = wm.user_id
         WHERE wm.workspace_id = ? AND wm.user_id = ?`
      )
      .bind(workspaceId, userId)
      .first<{ role: string; name: string; email: string; is_agent: number }>();

    if (!member) {
      throw new Error('Member not found');
    }
    if (member.role === 'owner') {
      throw new Error('Workspace owner cannot be removed');
    }
    if (actorId && actorId === userId) {
      throw new Error('You cannot remove yourself from the workspace');
    }

    // Revoke workspace & project access and workspace-scoped API keys,
    // while keeping the user row, all created/assigned work items, and comments completely intact.
    await this.db
      .prepare('DELETE FROM project_members WHERE workspace_id = ? AND user_id = ?')
      .bind(workspaceId, userId)
      .run();
    await this.db
      .prepare('UPDATE api_keys SET revoked_at = ? WHERE workspace_id = ? AND user_id = ? AND revoked_at IS NULL')
      .bind(Date.now(), workspaceId, userId)
      .run();
    await this.db
      .prepare('DELETE FROM workspace_members WHERE workspace_id = ? AND user_id = ?')
      .bind(workspaceId, userId)
      .run();

    if (actorId) {
      await this.recordActivity({
        workspaceId,
        actorId,
        action: 'member.removed',
        payload: { userId, name: member.name, email: member.email, role: member.role },
      });
    }
    return member;
  }

  async createInvitation(workspaceId: string, email: string, role: string, invitedBy: string, projectIds: string[] = []) {
    const id = newId('inv');
    const rawToken = randomToken(24);
    const tokenHash = await sha256Hex(rawToken);
    const now = Date.now();
    const expiresAt = now + 7 * 86_400_000;
    const cleanProjectIds = Array.from(new Set(projectIds));

    await this.db
      .prepare(
        `INSERT INTO invitations (id, workspace_id, email, role, project_ids, token_hash, invited_by, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, workspaceId, email.toLowerCase(), role, JSON.stringify(cleanProjectIds), tokenHash, invitedBy, expiresAt, now)
      .run();

    return { id, email: email.toLowerCase(), role, projectIds: cleanProjectIds, token: rawToken, expiresAt };
  }

  async listInvitations(workspaceId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT id, workspace_id, email, role, project_ids, invited_by, expires_at, accepted_at, created_at
         FROM invitations
         WHERE workspace_id = ? AND accepted_at IS NULL
         ORDER BY created_at DESC`
      )
      .bind(workspaceId)
      .all<Record<string, unknown>>();
    return results.map((inv) => ({
      ...inv,
      project_ids: (() => {
        try {
          return JSON.parse(String(inv.project_ids || '[]')) as string[];
        } catch {
          return [];
        }
      })(),
    }));
  }

  async getInvitationByToken(rawToken: string) {
    const tokenHash = await sha256Hex(rawToken);
    const inv = await this.db
      .prepare(
        `SELECT i.id, i.workspace_id, i.email, i.role, i.project_ids, i.expires_at, i.accepted_at, w.name as workspace_name
         FROM invitations i
         JOIN workspaces w ON w.id = i.workspace_id
         WHERE i.token_hash = ?`
      )
      .bind(tokenHash)
      .first<{
        id: string;
        workspace_id: string;
        email: string;
        role: string;
        project_ids: string;
        expires_at: number;
        accepted_at: number | null;
        workspace_name: string;
      }>();
    if (!inv) return null;

    let projectIds: string[] = [];
    try {
      projectIds = JSON.parse(inv.project_ids || '[]');
    } catch {
      projectIds = [];
    }

    let projects: Array<{ id: string; name: string; color: string }> = [];
    if (projectIds.length) {
      const placeholders = projectIds.map(() => '?').join(',');
      const { results } = await this.db
        .prepare(`SELECT id, name, color FROM projects WHERE workspace_id = ? AND archived_at IS NULL AND id IN (${placeholders})`)
        .bind(inv.workspace_id, ...projectIds)
        .all<{ id: string; name: string; color: string }>();
      projects = results;
    }

    return {
      ...inv,
      projectIds,
      projects,
    };
  }

  async cancelInvitation(workspaceId: string, invitationId: string) {
    await this.db
      .prepare('DELETE FROM invitations WHERE id = ? AND workspace_id = ?')
      .bind(invitationId, workspaceId)
      .run();
  }

  async acceptInvitation(rawToken: string, userId: string) {
    const tokenHash = await sha256Hex(rawToken);
    const inv = await this.db
      .prepare('SELECT * FROM invitations WHERE token_hash = ?')
      .bind(tokenHash)
      .first<{ id: string; workspace_id: string; email: string; role: string; project_ids: string; expires_at: number; accepted_at: number | null }>();

    if (!inv) throw new Error('Invitation not found');
    if (inv.accepted_at) {
      // Idempotent if this user already accepted (e.g. auto-accepted during OTP login)
      const member = await this.db
        .prepare(`SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'active'`)
        .bind(inv.workspace_id, userId)
        .first<{ role: string }>();
      if (member) return { workspaceId: inv.workspace_id, role: member.role };
      throw new Error('Invitation already used');
    }
    if (inv.expires_at < Date.now()) throw new Error('Invitation has expired');

    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO workspace_members (workspace_id, user_id, role, status, joined_at)
         VALUES (?, ?, ?, 'active', ?)
         ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = excluded.role, status = 'active'`
      )
      .bind(inv.workspace_id, userId, inv.role, now)
      .run();

    let projectIds: string[] = [];
    try {
      projectIds = JSON.parse(inv.project_ids || '[]');
    } catch {
      projectIds = [];
    }
    if (projectIds.length) {
      await this.grantProjectAccess(inv.workspace_id, userId, projectIds, inv.role);
    }

    await this.db.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?').bind(now, inv.id).run();
    return { workspaceId: inv.workspace_id, role: inv.role };
  }

  async acceptPendingInvitationsForEmail(email: string, userId: string) {
    const now = Date.now();
    const { results } = await this.db
      .prepare(
        `SELECT id, workspace_id, role, project_ids
         FROM invitations
         WHERE LOWER(email) = LOWER(?) AND accepted_at IS NULL AND expires_at > ?`
      )
      .bind(email.trim(), now)
      .all<{ id: string; workspace_id: string; role: string; project_ids: string }>();

    const acceptedWorkspaceIds: string[] = [];
    for (const inv of results) {
      await this.db
        .prepare(
          `INSERT INTO workspace_members (workspace_id, user_id, role, status, joined_at)
           VALUES (?, ?, ?, 'active', ?)
           ON CONFLICT(workspace_id, user_id) DO UPDATE SET role = excluded.role, status = 'active'`
        )
        .bind(inv.workspace_id, userId, inv.role, now)
        .run();

      let projectIds: string[] = [];
      try {
        projectIds = JSON.parse(inv.project_ids || '[]');
      } catch {
        projectIds = [];
      }
      if (projectIds.length) {
        await this.grantProjectAccess(inv.workspace_id, userId, projectIds, inv.role);
      }

      await this.db.prepare('UPDATE invitations SET accepted_at = ? WHERE id = ?').bind(now, inv.id).run();
      acceptedWorkspaceIds.push(inv.workspace_id);
    }
    return acceptedWorkspaceIds;
  }

  // --- Projects, States, Labels ---

  async listProjects(
    workspaceId: string,
    viewer?: { userId: string; role: WorkspaceRole }
  ): Promise<Record<string, unknown>[]> {
    if (!viewer || viewer.role === 'owner' || viewer.role === 'admin') {
      const { results } = await this.db
        .prepare(
          `SELECT p.*, (SELECT COUNT(*) FROM issues i WHERE i.project_id = p.id AND i.workspace_id = p.workspace_id) as issue_count
           FROM projects p
           WHERE p.workspace_id = ? AND p.archived_at IS NULL
           ORDER BY p.created_at ASC`
        )
        .bind(workspaceId)
        .all();
      return results;
    }

    if (viewer.role === 'agent') {
      const anyAssigned = await this.db
        .prepare('SELECT 1 as ok FROM project_members WHERE workspace_id = ? AND user_id = ? LIMIT 1')
        .bind(workspaceId, viewer.userId)
        .first<{ ok: number }>();
      if (!anyAssigned) {
        return this.listProjects(workspaceId);
      }
    }

    const { results } = await this.db
      .prepare(
        `SELECT p.*, (SELECT COUNT(*) FROM issues i WHERE i.project_id = p.id AND i.workspace_id = p.workspace_id) as issue_count
         FROM projects p
         JOIN project_members pm ON pm.project_id = p.id AND pm.workspace_id = p.workspace_id AND pm.user_id = ?
         WHERE p.workspace_id = ? AND p.archived_at IS NULL
         ORDER BY p.created_at ASC`
      )
      .bind(viewer.userId, workspaceId)
      .all();
    return results;
  }

  async getProject(workspaceId: string, projectId: string) {
    return this.db
      .prepare('SELECT * FROM projects WHERE id = ? AND workspace_id = ? AND archived_at IS NULL')
      .bind(projectId, workspaceId)
      .first<{ id: string; workspace_id: string; name: string; key: string; description: string; color: string; next_issue_number: number }>();
  }

  async getProjectByKey(workspaceId: string, key: string) {
    return this.db
      .prepare('SELECT * FROM projects WHERE key = ? AND workspace_id = ? AND archived_at IS NULL')
      .bind(key.toUpperCase(), workspaceId)
      .first<{ id: string; workspace_id: string; name: string; key: string; description: string; color: string; next_issue_number: number }>();
  }

  async createProject(params: {
    workspaceId: string;
    name: string;
    key: string;
    description?: string;
    color?: string;
    actorId: string;
  }) {
    const id = newId('prj');
    const now = Date.now();
    const key = params.key.toUpperCase();
    await this.db
      .prepare(
        `INSERT INTO projects (id, workspace_id, name, key, description, color, next_issue_number, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 1, ?)`
      )
      .bind(id, params.workspaceId, params.name, key, params.description ?? '', params.color ?? '#FF6B1A', now)
      .run();

    for (const st of DEFAULT_STATES) {
      await this.db
        .prepare(
          `INSERT INTO states (id, workspace_id, project_id, name, category, position, color)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(newId('st'), params.workspaceId, id, st.name, st.category, st.position, st.color)
        .run();
    }

    for (const lbl of DEFAULT_LABELS) {
      await this.db
        .prepare(
          `INSERT INTO labels (id, workspace_id, project_id, name, color)
           VALUES (?, ?, ?, ?, ?)`
        )
        .bind(newId('lbl'), params.workspaceId, id, lbl.name, lbl.color)
        .run();
    }

    await this.db
      .prepare(
        `INSERT OR IGNORE INTO project_members (project_id, workspace_id, user_id, role)
         VALUES (?, ?, ?, 'owner')`
      )
      .bind(id, params.workspaceId, params.actorId)
      .run();

    await this.recordActivity({
      workspaceId: params.workspaceId,
      projectId: id,
      actorId: params.actorId,
      action: 'project.created',
      payload: { name: params.name, key },
    });

    return (await this.getProject(params.workspaceId, id))!;
  }

  async updateProject(workspaceId: string, projectId: string, patch: { name?: string; description?: string; color?: string }) {
    const sets: string[] = [];
    const args: unknown[] = [];
    if (patch.name !== undefined) {
      sets.push('name = ?');
      args.push(patch.name.trim());
    }
    if (patch.description !== undefined) {
      sets.push('description = ?');
      args.push(patch.description);
    }
    if (patch.color !== undefined) {
      sets.push('color = ?');
      args.push(patch.color);
    }
    if (!sets.length) return this.getProject(workspaceId, projectId);
    await this.db
      .prepare(`UPDATE projects SET ${sets.join(', ')} WHERE id = ? AND workspace_id = ?`)
      .bind(...args, projectId, workspaceId)
      .run();
    return this.getProject(workspaceId, projectId);
  }

  async deleteProject(workspaceId: string, projectId: string, actorId: string) {
    const existing = await this.getProject(workspaceId, projectId);
    if (!existing) return false;

    // Delete issues first because issues.state_id references states(id) without ON DELETE CASCADE
    await this.db.prepare('DELETE FROM issues WHERE project_id = ? AND workspace_id = ?').bind(projectId, workspaceId).run();
    await this.db.prepare('DELETE FROM projects WHERE id = ? AND workspace_id = ?').bind(projectId, workspaceId).run();

    await this.recordActivity({
      workspaceId,
      projectId,
      actorId,
      action: 'project.deleted',
      payload: { name: existing.name, key: existing.key },
    });
    return true;
  }

  async listStates(workspaceId: string, projectId: string) {
    const { results } = await this.db
      .prepare('SELECT * FROM states WHERE workspace_id = ? AND project_id = ? ORDER BY position ASC')
      .bind(workspaceId, projectId)
      .all<{ id: string; name: string; category: string; position: number; color: string }>();
    return results;
  }

  async listLabels(workspaceId: string, projectId: string) {
    const { results } = await this.db
      .prepare('SELECT * FROM labels WHERE workspace_id = ? AND project_id = ? ORDER BY name ASC')
      .bind(workspaceId, projectId)
      .all<{ id: string; name: string; color: string }>();
    return results;
  }

  async createLabel(workspaceId: string, projectId: string, name: string, color = '#6B7280') {
    const id = newId('lbl');
    await this.db
      .prepare('INSERT INTO labels (id, workspace_id, project_id, name, color) VALUES (?, ?, ?, ?, ?)')
      .bind(id, workspaceId, projectId, name, color)
      .run();
    return { id, workspace_id: workspaceId, project_id: projectId, name, color };
  }

  // --- Issues ---

  async listIssues(
    workspaceId: string,
    projectId: string,
    filters?: {
      stateId?: string;
      priority?: string;
      assigneeId?: string;
      delegateId?: string;
      type?: string;
      search?: string;
      parentId?: string | null;
      limit?: number;
      offset?: number;
    }
  ) {
    const where: string[] = ['i.workspace_id = ?', 'i.project_id = ?'];
    const args: unknown[] = [workspaceId, projectId];

    if (filters?.stateId) {
      where.push('i.state_id = ?');
      args.push(filters.stateId);
    }
    if (filters?.priority) {
      where.push('i.priority = ?');
      args.push(filters.priority);
    }
    if (filters?.assigneeId) {
      where.push('i.assignee_id = ?');
      args.push(filters.assigneeId);
    }
    if (filters?.delegateId) {
      where.push('i.delegate_id = ?');
      args.push(filters.delegateId);
    }
    if (filters?.type) {
      where.push('i.type = ?');
      args.push(filters.type);
    }
    if (filters?.parentId !== undefined) {
      if (filters.parentId === null) {
        where.push('i.parent_id IS NULL');
      } else {
        where.push('i.parent_id = ?');
        args.push(filters.parentId);
      }
    }
    if (filters?.search) {
      where.push('(i.title LIKE ? OR i.description LIKE ?)');
      const q = `%${filters.search}%`;
      args.push(q, q);
    }

    const limit = Math.min(filters?.limit ?? 200, 500);
    const offset = filters?.offset ?? 0;

    const sql = `
      SELECT i.*, p.key as project_key,
             s.name as state_name, s.category as state_category, s.color as state_color,
             ua.name as assignee_name, ua.is_agent as assignee_is_agent, ua.avatar_key as assignee_avatar_key,
             ud.name as delegate_name, ud.is_agent as delegate_is_agent,
             (SELECT COUNT(*) FROM issues sub WHERE sub.parent_id = i.id AND sub.workspace_id = i.workspace_id) as subtask_count,
             (SELECT COUNT(*) FROM comments c WHERE c.issue_id = i.id AND c.workspace_id = i.workspace_id) as comment_count
      FROM issues i
      JOIN projects p ON p.id = i.project_id
      JOIN states s ON s.id = i.state_id
      LEFT JOIN users ua ON ua.id = i.assignee_id
      LEFT JOIN users ud ON ud.id = i.delegate_id
      WHERE ${where.join(' AND ')}
      ORDER BY i.position ASC, i.created_at DESC
      LIMIT ? OFFSET ?
    `;

    const { results } = await this.db.prepare(sql).bind(...args, limit, offset).all<Record<string, unknown>>();
    if (!results.length) return [];

    // Attach labels in a single batch query (avoid N+1)
    const issueIds = results.map((r) => String(r.id));
    const placeholders = issueIds.map(() => '?').join(',');
    const { results: labelRows } = await this.db
      .prepare(
        `SELECT il.issue_id, l.id, l.name, l.color
         FROM issue_labels il
         JOIN labels l ON l.id = il.label_id
         WHERE il.workspace_id = ? AND il.issue_id IN (${placeholders})`
      )
      .bind(workspaceId, ...issueIds)
      .all<{ issue_id: string; id: string; name: string; color: string }>();

    const labelMap = new Map<string, Array<{ id: string; name: string; color: string }>>();
    for (const lr of labelRows) {
      const arr = labelMap.get(lr.issue_id) || [];
      arr.push({ id: lr.id, name: lr.name, color: lr.color });
      labelMap.set(lr.issue_id, arr);
    }

    return results.map((r) => ({
      ...r,
      issue_key: `${r.project_key}-${r.number}`,
      labels: labelMap.get(String(r.id)) || [],
    }));
  }

  async getIssue(workspaceId: string, issueId: string) {
    const row = await this.db
      .prepare(
        `SELECT i.*, p.key as project_key, p.name as project_name,
                s.name as state_name, s.category as state_category, s.color as state_color,
                ua.name as assignee_name, ua.is_agent as assignee_is_agent, ua.avatar_key as assignee_avatar_key,
                ud.name as delegate_name, ud.is_agent as delegate_is_agent
         FROM issues i
         JOIN projects p ON p.id = i.project_id
         JOIN states s ON s.id = i.state_id
         LEFT JOIN users ua ON ua.id = i.assignee_id
         LEFT JOIN users ud ON ud.id = i.delegate_id
         WHERE i.id = ? AND i.workspace_id = ?`
      )
      .bind(issueId, workspaceId)
      .first<Record<string, unknown>>();

    if (!row) return null;

    const [labels, subtasks, comments, attachments, activities, agentRuns, relations] = await Promise.all([
      this.db
        .prepare(
          `SELECT l.id, l.name, l.color FROM issue_labels il JOIN labels l ON l.id = il.label_id WHERE il.workspace_id = ? AND il.issue_id = ?`
        )
        .bind(workspaceId, issueId)
        .all(),
      this.db
        .prepare(
          `SELECT i.id, i.number, i.title, i.state_id, s.category as state_category, s.name as state_name, p.key as project_key
           FROM issues i
           JOIN states s ON s.id = i.state_id
           JOIN projects p ON p.id = i.project_id
           WHERE i.workspace_id = ? AND i.parent_id = ?
           ORDER BY i.created_at ASC`
        )
        .bind(workspaceId, issueId)
        .all(),
      this.listComments(workspaceId, issueId),
      this.listAttachments(workspaceId, issueId),
      this.db
        .prepare(
          `SELECT a.*, u.name as actor_name, u.is_agent as actor_is_agent
           FROM activity a JOIN users u ON u.id = a.actor_id
           WHERE a.workspace_id = ? AND a.issue_id = ?
           ORDER BY a.created_at DESC LIMIT 50`
        )
        .bind(workspaceId, issueId)
        .all(),
      this.db
        .prepare(
          `SELECT r.*, ag.name as agent_name
           FROM agent_runs r JOIN agents ag ON ag.id = r.agent_id
           WHERE r.workspace_id = ? AND r.issue_id = ?
           ORDER BY r.created_at DESC LIMIT 30`
        )
        .bind(workspaceId, issueId)
        .all(),
      this.db
        .prepare(
          `SELECT rel.id, rel.relation_type, rel.related_issue_id, i.title, i.number, p.key as project_key
           FROM issue_relations rel
           JOIN issues i ON i.id = rel.related_issue_id
           JOIN projects p ON p.id = i.project_id
           WHERE rel.workspace_id = ? AND rel.issue_id = ?`
        )
        .bind(workspaceId, issueId)
        .all(),
    ]);

    return {
      ...row,
      issue_key: `${row.project_key}-${row.number}`,
      labels: labels.results,
      subtasks: subtasks.results.map((s: Record<string, unknown>) => ({
        ...s,
        issue_key: `${s.project_key}-${s.number}`,
      })),
      comments,
      attachments,
      activity: activities.results,
      agentRuns: agentRuns.results,
      relations: relations.results,
    };
  }

  async getIssueByKey(workspaceId: string, issueKey: string) {
    const match = issueKey.trim().toUpperCase().match(/^([A-Z0-9]+)-(\d+)$/);
    if (!match) return null;
    const [, projKey, numStr] = match;
    const row = await this.db
      .prepare(
        `SELECT i.id FROM issues i
         JOIN projects p ON p.id = i.project_id
         WHERE i.workspace_id = ? AND p.key = ? AND i.number = ?`
      )
      .bind(workspaceId, projKey, Number(numStr))
      .first<{ id: string }>();
    if (!row) return null;
    return this.getIssue(workspaceId, row.id);
  }

  async createIssue(params: {
    workspaceId: string;
    projectId: string;
    title: string;
    description?: string;
    stateId?: string;
    priority?: Priority;
    type?: IssueType;
    assigneeId?: string | null;
    delegateId?: string | null;
    parentId?: string | null;
    startDate?: number | null;
    dueDate?: number | null;
    estimate?: number | null;
    labelIds?: string[];
    actorId: string;
  }) {
    const project = await this.getProject(params.workspaceId, params.projectId);
    if (!project) throw new Error('Project not found in workspace');

    let stateId = params.stateId;
    if (!stateId) {
      const states = await this.listStates(params.workspaceId, params.projectId);
      const defaultState = states.find((s) => s.category === 'unstarted') || states[0];
      if (!defaultState) throw new Error('Project has no states');
      stateId = defaultState.id;
    }

    const updatedProj = await this.db
      .prepare(
        `UPDATE projects SET next_issue_number = next_issue_number + 1
         WHERE id = ? AND workspace_id = ?
         RETURNING next_issue_number`
      )
      .bind(params.projectId, params.workspaceId)
      .first<{ next_issue_number: number }>();

    const issueNumber = (updatedProj?.next_issue_number ?? project.next_issue_number + 1) - 1;
    const id = newId('iss');
    const now = Date.now();

    await this.db
      .prepare(
        `INSERT INTO issues (
          id, workspace_id, project_id, number, title, description, state_id,
          priority, type, assignee_id, delegate_id, parent_id,
          start_date, due_date, estimate, position, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        id,
        params.workspaceId,
        params.projectId,
        issueNumber,
        params.title,
        params.description ?? '',
        stateId,
        params.priority ?? 'none',
        params.type ?? 'task',
        params.assigneeId ?? null,
        params.delegateId ?? null,
        params.parentId ?? null,
        params.startDate ?? null,
        params.dueDate ?? null,
        params.estimate ?? null,
        now,
        params.actorId,
        now,
        now
      )
      .run();

    if (params.labelIds?.length) {
      for (const lblId of params.labelIds) {
        await this.db
          .prepare('INSERT OR IGNORE INTO issue_labels (workspace_id, issue_id, label_id) VALUES (?, ?, ?)')
          .bind(params.workspaceId, id, lblId)
          .run();
      }
    }

    const issueKey = `${project.key}-${issueNumber}`;
    await this.recordActivity({
      workspaceId: params.workspaceId,
      projectId: params.projectId,
      issueId: id,
      actorId: params.actorId,
      action: 'issue.created',
      payload: { issueKey, title: params.title },
    });

    if (params.assigneeId && params.assigneeId !== params.actorId) {
      await this.notifyUser(params.workspaceId, params.assigneeId, 'issue.assigned', {
        issueId: id,
        projectId: params.projectId,
        issueKey,
        title: params.title,
      });
    }
    if (params.delegateId && params.delegateId !== params.actorId) {
      await this.recordActivity({
        workspaceId: params.workspaceId,
        projectId: params.projectId,
        issueId: id,
        actorId: params.actorId,
        action: 'issue.delegated',
        payload: { issueKey, delegateId: params.delegateId },
      });
    }

    return this.getIssue(params.workspaceId, id);
  }

  async updateIssue(
    workspaceId: string,
    issueId: string,
    patch: {
      title?: string;
      description?: string;
      stateId?: string;
      priority?: Priority;
      type?: IssueType;
      assigneeId?: string | null;
      delegateId?: string | null;
      startDate?: number | null;
      dueDate?: number | null;
      estimate?: number | null;
      position?: number;
      labelIds?: string[];
    },
    actorId: string
  ) {
    const existing = await this.db
      .prepare('SELECT * FROM issues WHERE id = ? AND workspace_id = ?')
      .bind(issueId, workspaceId)
      .first<Record<string, unknown>>();
    if (!existing) return null;

    const sets: string[] = [];
    const args: unknown[] = [];
    const mapField = (col: string, val: unknown) => {
      if (val !== undefined) {
        sets.push(`${col} = ?`);
        args.push(val);
      }
    };

    mapField('title', patch.title);
    mapField('description', patch.description);
    mapField('state_id', patch.stateId);
    mapField('priority', patch.priority);
    mapField('type', patch.type);
    mapField('assignee_id', patch.assigneeId);
    mapField('delegate_id', patch.delegateId);
    mapField('start_date', patch.startDate);
    mapField('due_date', patch.dueDate);
    mapField('estimate', patch.estimate);
    mapField('position', patch.position);

    if (sets.length) {
      sets.push('updated_at = ?');
      args.push(Date.now());
      await this.db
        .prepare(`UPDATE issues SET ${sets.join(', ')} WHERE id = ? AND workspace_id = ?`)
        .bind(...args, issueId, workspaceId)
        .run();
    }

    if (patch.labelIds !== undefined) {
      await this.db
        .prepare('DELETE FROM issue_labels WHERE workspace_id = ? AND issue_id = ?')
        .bind(workspaceId, issueId)
        .run();
      for (const lblId of patch.labelIds) {
        await this.db
          .prepare('INSERT OR IGNORE INTO issue_labels (workspace_id, issue_id, label_id) VALUES (?, ?, ?)')
          .bind(workspaceId, issueId, lblId)
          .run();
      }
    }

    const action =
      patch.stateId && patch.stateId !== existing.state_id
        ? 'issue.state_changed'
        : patch.delegateId && patch.delegateId !== existing.delegate_id
          ? 'issue.delegated'
          : 'issue.updated';

    await this.recordActivity({
      workspaceId,
      projectId: String(existing.project_id),
      issueId,
      actorId,
      action,
      payload: patch as Record<string, unknown>,
    });

    return this.getIssue(workspaceId, issueId);
  }

  async deleteIssue(workspaceId: string, issueId: string, actorId: string) {
    const existing = await this.db
      .prepare('SELECT id, project_id, title FROM issues WHERE id = ? AND workspace_id = ?')
      .bind(issueId, workspaceId)
      .first<{ id: string; project_id: string; title: string }>();
    if (!existing) return false;

    await this.db.prepare('DELETE FROM issues WHERE id = ? AND workspace_id = ?').bind(issueId, workspaceId).run();
    await this.recordActivity({
      workspaceId,
      projectId: existing.project_id,
      actorId,
      action: 'issue.deleted',
      payload: { issueId, title: existing.title },
    });
    return true;
  }

  async linkIssues(workspaceId: string, issueId: string, relatedIssueId: string, relationType: string) {
    const id = newId('rel');
    await this.db
      .prepare(
        `INSERT INTO issue_relations (id, workspace_id, issue_id, related_issue_id, relation_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(id, workspaceId, issueId, relatedIssueId, relationType, Date.now())
      .run();
    return { id, issueId, relatedIssueId, relationType };
  }

  // --- Comments ---

  async listComments(workspaceId: string, issueId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT c.*, u.name as author_name, u.is_agent as author_is_agent, u.avatar_key as author_avatar_key
         FROM comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.workspace_id = ? AND c.issue_id = ?
         ORDER BY c.created_at ASC`
      )
      .bind(workspaceId, issueId)
      .all();
    return results;
  }

  async addComment(workspaceId: string, issueId: string, authorId: string, body: string) {
    const issue = await this.db
      .prepare(
        `SELECT i.id, i.project_id, i.number, i.title, p.key as project_key
         FROM issues i
         JOIN projects p ON p.id = i.project_id
         WHERE i.id = ? AND i.workspace_id = ?`
      )
      .bind(issueId, workspaceId)
      .first<{ id: string; project_id: string; number: number; title: string; project_key: string }>();
    if (!issue) throw new Error('Issue not found');
    const issueKey = `${issue.project_key}-${issue.number}`;

    const id = newId('cmt');
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO comments (id, workspace_id, issue_id, author_id, body, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      )
      .bind(id, workspaceId, issueId, authorId, body, now)
      .run();

    await this.recordActivity({
      workspaceId,
      projectId: issue.project_id,
      issueId,
      actorId: authorId,
      action: 'comment.created',
      payload: { commentId: id, preview: body.slice(0, 140) },
    });

    // Check @mentions against workspace members (including AI agents!)
    const mentions = Array.from(body.matchAll(/(?:^|\s)@([a-zA-Z0-9._-]+)/g)).map((m) => m[1].toLowerCase());
    if (mentions.length) {
      const members = await this.listMembers(workspaceId);
      for (const m of members as unknown as Array<{ id: string; name: string; email: string; is_agent: number }>) {
        const compactHandle = m.name.toLowerCase().replace(/\s+/g, '');
        const dotHandle = m.name.toLowerCase().replace(/\s+/g, '.');
        const emailLocal = (m.email || '').split('@')[0].toLowerCase();
        const matched = mentions.some(
          (t) =>
            compactHandle === t ||
            dotHandle === t ||
            emailLocal === t ||
            (t.length >= 2 && compactHandle.includes(t))
        );
        if (matched && m.id !== authorId) {
          await this.notifyUser(workspaceId, m.id, m.is_agent ? 'agent.mentioned' : 'comment.mentioned', {
            issueId,
            projectId: issue.project_id,
            issueKey,
            title: issue.title,
            commentId: id,
            preview: body.slice(0, 140),
          });
        }
      }
    }

    return this.db
      .prepare(
        `SELECT c.*, u.name as author_name, u.is_agent as author_is_agent
         FROM comments c JOIN users u ON u.id = c.author_id
         WHERE c.id = ?`
      )
      .bind(id)
      .first();
  }

  async updateComment(workspaceId: string, commentId: string, actorId: string, isAdmin: boolean, body: string) {
    const existing = await this.db
      .prepare('SELECT id, author_id FROM comments WHERE id = ? AND workspace_id = ?')
      .bind(commentId, workspaceId)
      .first<{ id: string; author_id: string }>();
    if (!existing) return null;
    if (existing.author_id !== actorId && !isAdmin) throw new Error('Forbidden');
    await this.db
      .prepare('UPDATE comments SET body = ?, edited_at = ? WHERE id = ? AND workspace_id = ?')
      .bind(body, Date.now(), commentId, workspaceId)
      .run();
    return this.db
      .prepare(
        `SELECT c.*, u.name as author_name, u.is_agent as author_is_agent
         FROM comments c JOIN users u ON u.id = c.author_id
         WHERE c.id = ?`
      )
      .bind(commentId)
      .first();
  }

  async deleteComment(workspaceId: string, commentId: string, actorId: string, isAdmin: boolean) {
    const existing = await this.db
      .prepare('SELECT id, author_id FROM comments WHERE id = ? AND workspace_id = ?')
      .bind(commentId, workspaceId)
      .first<{ id: string; author_id: string }>();
    if (!existing) return false;
    if (existing.author_id !== actorId && !isAdmin) throw new Error('Forbidden');
    await this.db.prepare('DELETE FROM comments WHERE id = ? AND workspace_id = ?').bind(commentId, workspaceId).run();
    return true;
  }

  // --- Attachments (R2) ---

  async listAttachments(workspaceId: string, issueId: string) {
    const { results } = await this.db
      .prepare('SELECT * FROM attachments WHERE workspace_id = ? AND issue_id = ? ORDER BY created_at DESC')
      .bind(workspaceId, issueId)
      .all();
    return results;
  }

  async uploadAttachment(params: {
    workspaceId: string;
    issueId: string;
    filename: string;
    mime: string;
    data: ArrayBuffer | Uint8Array;
    uploadedBy: string;
  }) {
    const id = newId('att');
    const safeName = params.filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const r2Key = `${params.workspaceId}/${params.issueId}/${id}-${safeName}`;
    const size = params.data.byteLength;

    await this.env.BUCKET.put(r2Key, params.data, {
      httpMetadata: { contentType: params.mime },
    });

    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO attachments (id, workspace_id, issue_id, r2_key, filename, size, mime, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, params.workspaceId, params.issueId, r2Key, params.filename, size, params.mime, params.uploadedBy, now)
      .run();

    return { id, workspace_id: params.workspaceId, issue_id: params.issueId, r2_key: r2Key, filename: params.filename, size, mime: params.mime, created_at: now };
  }

  // --- AI Agents & API Keys ---

  async listAgents(workspaceId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT a.*, wm.role,
                (SELECT COUNT(*) FROM api_keys k WHERE k.agent_id = a.id AND k.revoked_at IS NULL) as active_keys
         FROM agents a
         LEFT JOIN workspace_members wm ON wm.workspace_id = a.workspace_id AND wm.user_id = a.user_id
         WHERE a.workspace_id = ?
         ORDER BY a.created_at DESC`
      )
      .bind(workspaceId)
      .all();
    return results;
  }

  async createAgent(params: {
    workspaceId: string;
    name: string;
    description?: string;
    instructions?: string;
    role: WorkspaceRole;
    createdBy: string;
  }) {
    const userId = newId('usr');
    const agentId = newId('agt');
    const now = Date.now();
    const email = `agent+${agentId.toLowerCase()}@rencana.local`;

    await this.db
      .prepare(
        `INSERT INTO users (id, email, name, is_agent, created_at)
         VALUES (?, ?, ?, 1, ?)`
      )
      .bind(userId, email, params.name, now)
      .run();

    await this.db
      .prepare(
        `INSERT INTO workspace_members (workspace_id, user_id, role, status, joined_at)
         VALUES (?, ?, ?, 'active', ?)`
      )
      .bind(params.workspaceId, userId, params.role, now)
      .run();

    await this.db
      .prepare(
        `INSERT INTO agents (id, workspace_id, name, description, instructions, user_id, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(agentId, params.workspaceId, params.name, params.description ?? '', params.instructions ?? '', userId, params.createdBy, now)
      .run();

    const apiKey = await this.createApiKey({
      workspaceId: params.workspaceId,
      userId,
      agentId,
      name: `${params.name} Default Key`,
    });

    await this.recordActivity({
      workspaceId: params.workspaceId,
      actorId: params.createdBy,
      action: 'agent.created',
      payload: { agentId, name: params.name, role: params.role },
    });

    return {
      agent: {
        id: agentId,
        workspace_id: params.workspaceId,
        name: params.name,
        description: params.description ?? '',
        instructions: params.instructions ?? '',
        user_id: userId,
        role: params.role,
        created_at: now,
      },
      apiKey,
    };
  }

  async createApiKey(params: {
    workspaceId?: string | null;
    userId: string;
    agentId?: string | null;
    name: string;
  }) {
    const id = newId('key');
    const prefix = params.agentId ? 'rcn_agent_' : 'rcn_user_';
    const rawKey = `${prefix}${randomToken(24)}`;
    const keyHash = await sha256Hex(rawKey);
    const now = Date.now();

    await this.db
      .prepare(
        `INSERT INTO api_keys (id, workspace_id, user_id, agent_id, name, key_prefix, key_hash, scopes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, '["*"]', ?)`
      )
      .bind(id, params.workspaceId ?? null, params.userId, params.agentId ?? null, params.name, rawKey.slice(0, 14), keyHash, now)
      .run();

    return { id, name: params.name, key: rawKey, prefix: rawKey.slice(0, 14), createdAt: now };
  }

  async reportAgentRun(params: {
    workspaceId: string;
    issueId: string;
    agentId: string;
    status: AgentRunStatus;
    summary?: string;
    metadata?: Record<string, unknown>;
  }) {
    const id = newId('run');
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO agent_runs (id, workspace_id, issue_id, agent_id, status, summary, metadata, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, params.workspaceId, params.issueId, params.agentId, params.status, params.summary ?? '', JSON.stringify(params.metadata ?? {}), now, now)
      .run();
    return { id, status: params.status, summary: params.summary ?? '', created_at: now };
  }

  // --- Saved Views & Webhooks & Export ---

  async listSavedViews(workspaceId: string, projectId: string, userId: string) {
    const { results } = await this.db
      .prepare(
        `SELECT * FROM saved_views
         WHERE workspace_id = ? AND project_id = ? AND (is_shared = 1 OR owner_id = ?)
         ORDER BY created_at ASC`
      )
      .bind(workspaceId, projectId, userId)
      .all();
    return results;
  }

  async createSavedView(params: {
    workspaceId: string;
    projectId: string;
    ownerId: string;
    name: string;
    type: ViewType;
    config: Record<string, unknown>;
    isShared: boolean;
  }) {
    const id = newId('vw');
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO saved_views (id, workspace_id, project_id, owner_id, type, name, config, is_shared, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(id, params.workspaceId, params.projectId, params.ownerId, params.type, params.name, JSON.stringify(params.config), params.isShared ? 1 : 0, now)
      .run();
    return { id, ...params, created_at: now };
  }

  async createWebhook(workspaceId: string, url: string, events: string[]) {
    const id = newId('wh');
    const secret = `whsec_${randomToken(20)}`;
    const secretEnc = await encryptSecret(secret, this.encKey());
    const now = Date.now();
    await this.db
      .prepare(
        `INSERT INTO webhooks (id, workspace_id, url, secret_enc, events, active, created_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      )
      .bind(id, workspaceId, url, secretEnc, JSON.stringify(events), now)
      .run();
    return { id, url, events, secret, created_at: now };
  }

  async listWebhooks(workspaceId: string) {
    const { results } = await this.db
      .prepare('SELECT id, workspace_id, url, events, active, created_at FROM webhooks WHERE workspace_id = ? ORDER BY created_at DESC')
      .bind(workspaceId)
      .all();
    return results;
  }

  async exportWorkspaceJson(workspaceId: string) {
    const [workspace, members, projects, states, labels, issues, comments, agents] = await Promise.all([
      this.getWorkspace(workspaceId),
      this.listMembers(workspaceId),
      this.listProjects(workspaceId),
      this.db.prepare('SELECT * FROM states WHERE workspace_id = ?').bind(workspaceId).all(),
      this.db.prepare('SELECT * FROM labels WHERE workspace_id = ?').bind(workspaceId).all(),
      this.db.prepare('SELECT * FROM issues WHERE workspace_id = ?').bind(workspaceId).all(),
      this.db.prepare('SELECT * FROM comments WHERE workspace_id = ?').bind(workspaceId).all(),
      this.listAgents(workspaceId),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      workspace,
      members,
      projects,
      states: states.results,
      labels: labels.results,
      issues: issues.results,
      comments: comments.results,
      agents,
    };
  }
}
