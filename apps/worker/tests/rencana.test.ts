import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from '../src/index';
import type { Env } from '../src/types';

// Minimal D1-compatible shim over better-sqlite3 for fast, isolated unit/integration tests
function createTestD1(): D1Database {
  const sqlite = new Database(':memory:');
  const migrationSql = readFileSync(resolve(__dirname, '../migrations/0001_initial.sql'), 'utf-8');
  sqlite.exec(migrationSql);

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
});
