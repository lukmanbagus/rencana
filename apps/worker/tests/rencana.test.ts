import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../src/index';
import type { Env } from '../src/types';

// Minimal D1-compatible shim over better-sqlite3 for fast, isolated unit/integration tests
function createTestD1(): D1Database {
  const sqlite = new Database(':memory:');
  const migration1 = readFileSync(resolve(__dirname, '../migrations/0001_initial.sql'), 'utf-8');
  const migration2 = readFileSync(resolve(__dirname, '../migrations/0002_invitation_projects.sql'), 'utf-8');
  sqlite.exec(migration1);
  sqlite.exec(migration2);

  const prepare = (sql: string) => {
    let params: unknown[] = [];
    const stmt = {
      bind(...args: unknown[]) {
        params = args;
        return stmt;
      },
      async first<T = unknown>() {
        const s = sqlite.prepare(sql);
        const row = s.get(...params) as T | undefined;
        return row ?? null;
      },
      async all<T = unknown>() {
        const s = sqlite.prepare(sql);
        const results = s.all(...params) as T[];
        return { results, success: true, meta: {} };
      },
      async run() {
        const s = sqlite.prepare(sql);
        const info = s.run(...params);
        return { success: true, meta: { changes: info.changes } };
      },
    };
    return stmt;
  };

  return { prepare } as unknown as D1Database;
}

function createTestR2(): R2Bucket {
  const store = new Map<string, { body: Uint8Array; contentType: string }>();
  return {
    async put(key: string, value: ArrayBuffer | Uint8Array, opts?: { httpMetadata?: { contentType?: string } }) {
      const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
      store.set(key, { body: bytes, contentType: opts?.httpMetadata?.contentType || 'application/octet-stream' });
    },
    async get(key: string) {
      const item = store.get(key);
      if (!item) return null;
      return { body: item.body, httpMetadata: { contentType: item.contentType } };
    },
    async list() {
      return { objects: Array.from(store.keys()).map((key) => ({ key })) };
    },
  } as unknown as R2Bucket;
}

describe('Rencana Worker API, Multi-Tenant Isolation & MCP Server', () => {
  let app: ReturnType<typeof createApp>;
  let env: Env;

  beforeEach(() => {
    app = createApp();
    env = {
      DB: createTestD1(),
      BUCKET: createTestR2(),
      SESSION_SECRET: 'test-session-secret-32-chars-minimum',
      ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
      APP_NAME: 'Rencana Test',
    };
  });

  async function req(path: string, init?: RequestInit) {
    return app.fetch(new Request(`http://localhost:8787${path}`, init), env);
  }

  async function json(res: Response): Promise<any> {
    return res.json();
  }

  function extractCookie(res: Response): string {
    const raw = res.headers.get('set-cookie') || '';
    return raw.split(';')[0];
  }

  it('runs setup wizard once and locks itself afterwards', async () => {
    const st1 = await json(await req('/api/setup/status'));
    expect(st1.initialized).toBe(false);

    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lukman Bagus', email: 'lukman@moncerstudio.com', instanceName: 'Moncer Studio' }),
    });
    expect(initRes.status).toBe(201);
    const cookie = extractCookie(initRes);
    expect(cookie).toContain('rencana_session=');

    // Second setup attempt must be blocked
    const secondRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Attacker', email: 'evil@example.com', instanceName: 'Evil' }),
    });
    expect(secondRes.status).toBe(403);

    // Authenticated session works
    const me = await json(await req('/api/auth/me', { headers: { Cookie: cookie } }));
    expect(me.user.email).toBe('lukman@moncerstudio.com');
    expect(me.user.isInstanceAdmin).toBe(true);
  });

  it('supports unlimited workspaces and enforces strict tenant isolation', async () => {
    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Admin A', email: 'a@example.com', instanceName: 'Alpha' }),
    });
    const cookieA = extractCookie(initRes);
    const { workspace: wsA } = await json(initRes);

    // Create additional workspaces without limit
    const wsA2Res = await req('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ name: 'Client Two', slug: 'client-two' }),
    });
    expect(wsA2Res.status).toBe(201);
    const { workspace: wsA2 } = await json(wsA2Res);

    // Create an AI Agent scoped ONLY to wsA
    const agentRes = await req(`/api/workspaces/${wsA.id}/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookieA },
      body: JSON.stringify({ name: 'Coder', description: 'Coding agent', role: 'member' }),
    });
    expect(agentRes.status).toBe(201);
    const { apiKey } = await json(agentRes);
    expect(apiKey.key).toMatch(/^rcn_agent_/);

    // Agent CAN access wsA projects
    const allowedRes = await req(`/api/workspaces/${wsA.id}/projects`, {
      headers: { Authorization: `Bearer ${apiKey.key}` },
    });
    expect(allowedRes.status).toBe(200);

    // Agent CANNOT access wsA2 (strict workspace isolation)
    const deniedRes = await req(`/api/workspaces/${wsA2.id}/projects`, {
      headers: { Authorization: `Bearer ${apiKey.key}` },
    });
    expect(deniedRes.status).toBe(403);
  });

  it('executes full AI Agent workflow via Remote MCP (/mcp) and records agent identity', async () => {
    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Lukman', email: 'lukman@example.com', instanceName: 'Moncer' }),
    });
    const cookie = extractCookie(initRes);
    const { workspace } = await json(initRes);

    const agentRes = await req(`/api/workspaces/${workspace.id}/agents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Coder', description: 'MCP Agent', role: 'member' }),
    });
    const { agent, apiKey } = await json(agentRes);

    const mcpCall = async (method: string, params: Record<string, unknown> = {}) => {
      const r = await req('/mcp', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey.key}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      expect(r.status).toBe(200);
      return json(r);
    };

    // 1. Initialize & list tools
    const initMcp = await mcpCall('initialize');
    expect(initMcp.result.serverInfo.name).toBe('rencana-mcp');

    const tools = await mcpCall('tools/list');
    expect(tools.result.tools.length).toBeGreaterThanOrEqual(20);

    // 2. List projects via MCP
    const projCall = await mcpCall('tools/call', { name: 'list_projects', arguments: { workspaceId: workspace.id } });
    const projects = JSON.parse(projCall.result.content[0].text);
    expect(projects.length).toBe(1);
    const projectId = projects[0].id;

    // 3. Create issue via MCP
    const createCall = await mcpCall('tools/call', {
      name: 'create_issue',
      arguments: {
        workspaceId: workspace.id,
        projectId,
        title: 'Integrate Xendit checkout payments',
        priority: 'high',
        delegateId: agent.user_id,
      },
    });
    const createdIssue = JSON.parse(createCall.result.content[0].text);
    expect(createdIssue.issue_key).toMatch(/^RCN-\d+$/);
    expect(createdIssue.created_by).toBe(agent.user_id);

    // 4. Add comment & report agent run via MCP
    const cmtCall = await mcpCall('tools/call', {
      name: 'add_comment',
      arguments: { workspaceId: workspace.id, issueId: createdIssue.id, body: 'Scaffold pushed to branch.' },
    });
    const comment = JSON.parse(cmtCall.result.content[0].text);
    expect(comment.author_is_agent).toBe(1);

    const runCall = await mcpCall('tools/call', {
      name: 'report_agent_run',
      arguments: { workspaceId: workspace.id, issueId: createdIssue.id, status: 'succeeded', summary: 'All tests passed' },
    });
    const run = JSON.parse(runCall.result.content[0].text);
    expect(run.status).toBe('succeeded');
  });

  it('encrypts email settings with AES-GCM and never returns raw secrets', async () => {
    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Admin', email: 'admin@example.com', instanceName: 'Rencana' }),
    });
    const cookie = extractCookie(initRes);

    const saveRes = await req('/api/admin/email', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        provider: 'resend',
        apiKey: 're_super_secret_key_1234567890',
        fromName: 'Rencana',
        fromEmail: 'no-reply@example.com',
      }),
    });
    expect(saveRes.status).toBe(200);
    const saved = await json(saveRes);
    expect(saved.config.hasApiKey).toBe(true);
    expect(saved.config.apiKeyMasked).not.toContain('super_secret');
  });

  it('renames projects and edits/deletes comments with proper workspace scoping', async () => {
    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Admin', email: 'admin@example.com', instanceName: 'Rencana' }),
    });
    const cookie = extractCookie(initRes);
    const { workspace } = await json(initRes);
    const { projects } = await json(await req(`/api/workspaces/${workspace.id}/projects`, { headers: { Cookie: cookie } }));
    const projId = projects[0].id;

    // Rename project
    const renameRes = await req(`/api/workspaces/${workspace.id}/projects/${projId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Client Website v2' }),
    });
    expect(renameRes.status).toBe(200);
    expect((await json(renameRes)).project.name).toBe('Client Website v2');

    // Create, edit, and delete comment
    const { issues } = await json(
      await req(`/api/workspaces/${workspace.id}/projects/${projId}/issues`, { headers: { Cookie: cookie } })
    );
    const issueId = issues[0].id;

    const c1 = await json(
      await req(`/api/workspaces/${workspace.id}/issues/${issueId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ body: 'Initial **comment**' }),
      })
    );
    const editRes = await req(`/api/workspaces/${workspace.id}/issues/${issueId}/comments/${c1.comment.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ body: 'Updated **comment**' }),
    });
    expect(editRes.status).toBe(200);
    const edited = await json(editRes);
    expect(edited.comment.body).toBe('Updated **comment**');
    expect(edited.comment.edited_at).toBeTruthy();

    const delRes = await req(`/api/workspaces/${workspace.id}/issues/${issueId}/comments/${c1.comment.id}`, {
      method: 'DELETE',
      headers: { Cookie: cookie },
    });
    expect(delRes.status).toBe(200);
  });

  it('deletes projects, updates project color, auto-accepts invitations on OTP login, and notifies on @mentions', async () => {
    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Admin User', email: 'admin@example.com', instanceName: 'Rencana' }),
    });
    const adminCookie = extractCookie(initRes);
    const { workspace } = await json(initRes);

    // 1. Create a project, change its color, then delete it
    const projRes = await req(`/api/workspaces/${workspace.id}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ name: 'Temp Project', key: 'TMP' }),
    });
    expect(projRes.status).toBe(201);
    const { project: tmpProj } = await json(projRes);

    const colorRes = await req(`/api/workspaces/${workspace.id}/projects/${tmpProj.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ color: '#3B82F6' }),
    });
    expect(colorRes.status).toBe(200);
    expect((await json(colorRes)).project.color).toBe('#3B82F6');

    const delProjRes = await req(`/api/workspaces/${workspace.id}/projects/${tmpProj.id}`, {
      method: 'DELETE',
      headers: { Cookie: adminCookie },
    });
    expect(delProjRes.status).toBe(200);

    // 2. Invite a member -> member signs in with Email OTP -> auto-accepted & no longer pending
    const invRes = await req(`/api/workspaces/${workspace.id}/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ email: 'teammate@example.com', role: 'member' }),
    });
    expect(invRes.status).toBe(201);
    const { invitation } = await json(invRes);

    // Seed a known OTP code for teammate@example.com
    const { sha256Hex } = await import('../src/lib/crypto');
    const codeHash = await sha256Hex('teammate@example.com:123456');
    await env.DB.prepare(
      `INSERT INTO login_codes (id, email, code_hash, expires_at, attempts, created_at)
       VALUES ('otp_test_1', 'teammate@example.com', ?, ?, 0, ?)`
    )
      .bind(codeHash, Date.now() + 600_000, Date.now())
      .run();

    const verifyRes = await req('/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'teammate@example.com', code: '123456', name: 'Budi Santoso' }),
    });
    expect(verifyRes.status).toBe(200);
    const memberCookie = extractCookie(verifyRes);

    // Member immediately sees the workspace on dashboard
    const memberWs = await json(await req('/api/workspaces', { headers: { Cookie: memberCookie } }));
    expect(memberWs.workspaces.some((w: any) => w.id === workspace.id)).toBe(true);

    // Explicit accept endpoint is also idempotent (doesn't fail if already auto-accepted)
    const acceptAgain = await req(`/api/workspaces/invitations/${invitation.token}/accept`, {
      method: 'POST',
      headers: { Cookie: memberCookie },
    });
    expect(acceptAgain.status).toBe(200);

    // Admin's Members page shows teammate as active member and 0 pending invitations
    const membersData = await json(await req(`/api/workspaces/${workspace.id}/members`, { headers: { Cookie: adminCookie } }));
    expect(membersData.invitations.length).toBe(0);
    expect(membersData.members.some((m: any) => m.email === 'teammate@example.com')).toBe(true);

    // 3. @mention in comment triggers notification with issueKey
    const { projects } = await json(await req(`/api/workspaces/${workspace.id}/projects`, { headers: { Cookie: adminCookie } }));
    const { issues } = await json(
      await req(`/api/workspaces/${workspace.id}/projects/${projects[0].id}/issues`, { headers: { Cookie: adminCookie } })
    );
    await req(`/api/workspaces/${workspace.id}/issues/${issues[0].id}/comments`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ body: 'Halo @budisantoso tolong cek ini ya!' }),
    });

    const notifData = await json(
      await req(`/api/workspaces/${workspace.id}/notifications`, { headers: { Cookie: memberCookie } })
    );
    expect(notifData.notifications.length).toBe(1);
    expect(notifData.notifications[0].type).toBe('comment.mentioned');
    const notifPayload = JSON.parse(notifData.notifications[0].payload);
    expect(notifPayload.issueKey).toMatch(/^RCN-\d+$/);
  });

  it('blocks OTP for unregistered/uninvited emails, supports invite passkey options, and enforces project-level access', async () => {
    const initRes = await req('/api/setup/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Admin', email: 'admin@example.com', instanceName: 'Rencana' }),
    });
    const adminCookie = extractCookie(initRes);
    const { workspace } = await json(initRes);

    // 1. Unregistered & uninvited email must NOT receive OTP
    const blockedOtp = await req('/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'stranger@evil.com' }),
    });
    expect(blockedOtp.status).toBe(403);
    const otpCount = await env.DB.prepare('SELECT COUNT(*) as cnt FROM login_codes WHERE email = ?')
      .bind('stranger@evil.com')
      .first<{ cnt: number }>();
    expect(otpCount?.cnt).toBe(0);

    // 2. Create a second project so workspace has 2 projects: Getting Started (proj1) and Secret Project (proj2)
    const { projects: initialProjects } = await json(
      await req(`/api/workspaces/${workspace.id}/projects`, { headers: { Cookie: adminCookie } })
    );
    const proj1 = initialProjects[0];
    const proj2Res = await req(`/api/workspaces/${workspace.id}/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ name: 'Secret Project', key: 'SEC' }),
    });
    const { project: proj2 } = await json(proj2Res);

    // 3. Invite member with access ONLY to proj1
    const invRes = await req(`/api/workspaces/${workspace.id}/invitations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ email: 'scoped@example.com', role: 'member', projectIds: [proj1.id] }),
    });
    expect(invRes.status).toBe(201);
    const { invitation } = await json(invRes);

    // Public invite inspection & passkey registration options work for valid token
    const inspectRes = await req(`/api/auth/invite/${invitation.token}`);
    expect(inspectRes.status).toBe(200);
    const inspected = await json(inspectRes);
    expect(inspected.invitation.email).toBe('scoped@example.com');
    expect(inspected.invitation.projects.map((p: any) => p.id)).toEqual([proj1.id]);

    const pkOptsRes = await req(`/api/auth/invite/${invitation.token}/passkey/options`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Scoped Member' }),
    });
    expect(pkOptsRes.status).toBe(200);
    const pkOpts = await json(pkOptsRes);
    expect(pkOpts.challenge).toBeTruthy();
    expect(pkOpts.user.name).toBe('scoped@example.com');

    // Invited email IS allowed to request OTP
    const allowedOtp = await req('/api/auth/otp/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'scoped@example.com' }),
    });
    expect(allowedOtp.status).toBe(200);

    // Sign in via seeded OTP -> auto-accepts invite with proj1 access only
    const { sha256Hex } = await import('../src/lib/crypto');
    const codeHash = await sha256Hex('scoped@example.com:654321');
    await env.DB.prepare(
      `INSERT INTO login_codes (id, email, code_hash, expires_at, attempts, created_at)
       VALUES ('otp_test_scoped', 'scoped@example.com', ?, ?, 0, ?)`
    )
      .bind(codeHash, Date.now() + 600_000, Date.now() + 1000)
      .run();

    const verifyRes = await req('/api/auth/otp/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'scoped@example.com', code: '654321', name: 'Scoped Member' }),
    });
    expect(verifyRes.status).toBe(200);
    const memberCookie = extractCookie(verifyRes);
    const { user: scopedUser } = await json(verifyRes);

    // Member only sees proj1 in projects list, gets 403 on proj2 issues, and cannot find proj2 issues via search
    const memberProjs = await json(await req(`/api/workspaces/${workspace.id}/projects`, { headers: { Cookie: memberCookie } }));
    expect(memberProjs.projects.map((p: any) => p.id)).toEqual([proj1.id]);

    const deniedProj2 = await req(`/api/workspaces/${workspace.id}/projects/${proj2.id}/issues`, {
      headers: { Cookie: memberCookie },
    });
    expect(deniedProj2.status).toBe(403);

    // Create a secret issue in proj2 as admin and verify member cannot find it via /search or fetch it directly
    const secretIssueRes = await req(`/api/workspaces/${workspace.id}/projects/${proj2.id}/issues`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ title: 'TopSecretRoadmapItem' }),
    });
    const { issue: secretIssue } = await json(secretIssueRes);

    const searchRes = await json(
      await req(`/api/workspaces/${workspace.id}/search?q=TopSecretRoadmapItem`, { headers: { Cookie: memberCookie } })
    );
    expect(searchRes.issues.length).toBe(0);

    const directIssueRes = await req(`/api/workspaces/${workspace.id}/issues/${secretIssue.id}`, {
      headers: { Cookie: memberCookie },
    });
    expect(directIssueRes.status).toBe(403);

    // Any role (including member) can update their own display name and upload profile photo
    const renameMeRes = await req('/api/auth/me', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: memberCookie },
      body: JSON.stringify({ name: 'Scoped Member Updated' }),
    });
    expect(renameMeRes.status).toBe(200);
    expect((await json(renameMeRes)).user.name).toBe('Scoped Member Updated');

    const avatarForm = new FormData();
    avatarForm.append('file', new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', { type: 'image/png' }));
    const avatarRes = await req('/api/auth/me/avatar', {
      method: 'POST',
      headers: { Cookie: memberCookie },
      body: avatarForm,
    });
    expect(avatarRes.status).toBe(200);
    const getAvatarRes = await req(`/api/auth/avatar/${scopedUser.id}`, { headers: { Cookie: memberCookie } });
    expect(getAvatarRes.status).toBe(200);

    // Admin grants proj2 access -> member can now access both projects
    const grantRes = await req(`/api/workspaces/${workspace.id}/members/${scopedUser.id}/projects`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ projectIds: [proj1.id, proj2.id] }),
    });
    expect(grantRes.status).toBe(200);

    const allowedProj2 = await req(`/api/workspaces/${workspace.id}/projects/${proj2.id}/issues`, {
      headers: { Cookie: memberCookie },
    });
    expect(allowedProj2.status).toBe(200);

    // 4. Member role cannot access Members, Agents, create Workspace, or create Project
    expect((await req(`/api/workspaces/${workspace.id}/members`, { headers: { Cookie: memberCookie } })).status).toBe(403);
    expect((await req(`/api/workspaces/${workspace.id}/agents`, { headers: { Cookie: memberCookie } })).status).toBe(403);
    expect(
      (
        await req('/api/workspaces', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: memberCookie },
          body: JSON.stringify({ name: 'Unauthorized WS', slug: 'unauth-ws' }),
        })
      ).status
    ).toBe(403);
    expect(
      (
        await req(`/api/workspaces/${workspace.id}/projects`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: memberCookie },
          body: JSON.stringify({ name: 'Unauthorized Proj', key: 'UNP' }),
        })
      ).status
    ).toBe(403);
  });
});
