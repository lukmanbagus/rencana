import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { RencanaService } from '../services/rencana-service';

export const mcpRoutes = new Hono<AppEnv>();

const MCP_TOOLS = [
  {
    name: 'list_workspaces',
    description: 'List all workspaces accessible by the authenticated user or AI agent.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'get_workspace',
    description: 'Get details of a workspace by workspaceId.',
    inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'] },
  },
  {
    name: 'list_members',
    description: 'List human members and AI agents in a workspace.',
    inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'] },
  },
  {
    name: 'list_projects',
    description: 'List all projects inside a workspace.',
    inputSchema: { type: 'object', properties: { workspaceId: { type: 'string' } }, required: ['workspaceId'] },
  },
  {
    name: 'get_project',
    description: 'Get details of a project by workspaceId and projectId.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, projectId: { type: 'string' } },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'list_states',
    description: 'List workflow states (Backlog, Todo, In Progress, Done, etc.) for a project.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, projectId: { type: 'string' } },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'list_labels',
    description: 'List labels available in a project.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, projectId: { type: 'string' } },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'list_issues',
    description: 'List issues in a project with optional filters (stateId, priority, assigneeId, delegateId, search, limit, offset).',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        projectId: { type: 'string' },
        stateId: { type: 'string' },
        priority: { type: 'string' },
        assigneeId: { type: 'string' },
        delegateId: { type: 'string' },
        search: { type: 'string' },
        limit: { type: 'number' },
        offset: { type: 'number' },
      },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'get_issue',
    description: 'Get full issue details (subtasks, comments, attachments, activity, agent runs) by issueId.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' } },
      required: ['workspaceId', 'issueId'],
    },
  },
  {
    name: 'get_issue_by_key',
    description: 'Get full issue details by its human-readable key (e.g. WEB-14 or RCN-1).',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, key: { type: 'string' } },
      required: ['workspaceId', 'key'],
    },
  },
  {
    name: 'create_issue',
    description: 'Create a new issue in a project.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        projectId: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        stateId: { type: 'string' },
        priority: { type: 'string', enum: ['urgent', 'high', 'medium', 'low', 'none'] },
        type: { type: 'string', enum: ['feature', 'bug', 'task', 'research'] },
        assigneeId: { type: 'string' },
        delegateId: { type: 'string' },
        startDate: { type: 'number' },
        dueDate: { type: 'number' },
      },
      required: ['workspaceId', 'projectId', 'title'],
    },
  },
  {
    name: 'update_issue',
    description: 'Update an issue (title, description, stateId, priority, assigneeId, delegateId, dates).',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        issueId: { type: 'string' },
        title: { type: 'string' },
        description: { type: 'string' },
        stateId: { type: 'string' },
        priority: { type: 'string' },
        assigneeId: { type: ['string', 'null'] },
        delegateId: { type: ['string', 'null'] },
        startDate: { type: ['number', 'null'] },
        dueDate: { type: ['number', 'null'] },
      },
      required: ['workspaceId', 'issueId'],
    },
  },
  {
    name: 'delete_issue',
    description: 'Delete an issue by workspaceId and issueId.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' } },
      required: ['workspaceId', 'issueId'],
    },
  },
  {
    name: 'bulk_update_issues',
    description: 'Update state, priority, assignee, or delegate for multiple issues at once.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        issueIds: { type: 'array', items: { type: 'string' } },
        patch: { type: 'object' },
      },
      required: ['workspaceId', 'issueIds', 'patch'],
    },
  },
  {
    name: 'add_comment',
    description: 'Add a comment to an issue (supports @mentions).',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' }, body: { type: 'string' } },
      required: ['workspaceId', 'issueId', 'body'],
    },
  },
  {
    name: 'list_comments',
    description: 'List comments on an issue.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' } },
      required: ['workspaceId', 'issueId'],
    },
  },
  {
    name: 'assign_issue',
    description: 'Assign an issue to a human or agent userId (pass null to unassign).',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' }, assigneeId: { type: ['string', 'null'] } },
      required: ['workspaceId', 'issueId', 'assigneeId'],
    },
  },
  {
    name: 'delegate_issue',
    description: 'Delegate an issue to an AI agent userId (pass null to clear).',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' }, delegateId: { type: ['string', 'null'] } },
      required: ['workspaceId', 'issueId', 'delegateId'],
    },
  },
  {
    name: 'add_subtask',
    description: 'Create a child subtask under an existing parent issue.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        projectId: { type: 'string' },
        parentId: { type: 'string' },
        title: { type: 'string' },
      },
      required: ['workspaceId', 'projectId', 'parentId', 'title'],
    },
  },
  {
    name: 'link_issues',
    description: 'Link two issues (blocks, blocked_by, related, duplicate).',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        issueId: { type: 'string' },
        relatedIssueId: { type: 'string' },
        relationType: { type: 'string', enum: ['blocks', 'blocked_by', 'related', 'duplicate'] },
      },
      required: ['workspaceId', 'issueId', 'relatedIssueId', 'relationType'],
    },
  },
  {
    name: 'upload_attachment',
    description: 'Upload a base64-encoded file attachment to R2 for an issue.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        issueId: { type: 'string' },
        filename: { type: 'string' },
        mime: { type: 'string' },
        contentBase64: { type: 'string' },
      },
      required: ['workspaceId', 'issueId', 'filename', 'contentBase64'],
    },
  },
  {
    name: 'list_attachments',
    description: 'List file attachments on an issue.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, issueId: { type: 'string' } },
      required: ['workspaceId', 'issueId'],
    },
  },
  {
    name: 'get_board',
    description: 'Return project states and issues grouped for Kanban/Table view.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, projectId: { type: 'string' } },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'list_calendar',
    description: 'Return scheduled issues with due/start dates for Calendar view.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, projectId: { type: 'string' } },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'list_timeline',
    description: 'Return issues with start_date and due_date for Timeline/Gantt view.',
    inputSchema: {
      type: 'object',
      properties: { workspaceId: { type: 'string' }, projectId: { type: 'string' } },
      required: ['workspaceId', 'projectId'],
    },
  },
  {
    name: 'report_agent_run',
    description: 'Report execution progress (queued, running, succeeded, failed) for an issue.',
    inputSchema: {
      type: 'object',
      properties: {
        workspaceId: { type: 'string' },
        issueId: { type: 'string' },
        status: { type: 'string', enum: ['queued', 'running', 'succeeded', 'failed'] },
        summary: { type: 'string' },
      },
      required: ['workspaceId', 'issueId', 'status'],
    },
  },
];

async function assertWorkspaceAccess(c: any, workspaceId: string): Promise<void> {
  const user = c.get('user');
  const scopedWs = c.get('apiKeyWorkspaceId');
  if (scopedWs && scopedWs !== workspaceId) {
    throw new Error('API key is restricted to a different workspace');
  }
  const m = await c.env.DB.prepare(
    `SELECT role FROM workspace_members WHERE workspace_id = ? AND user_id = ? AND status = 'active'`
  )
    .bind(workspaceId, user.id)
    .first();
  if (!m) throw new Error('Workspace not found or access denied');
}

mcpRoutes.post('/', async (c) => {
  const user = c.get('user');
  if (!user) {
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'Unauthorized. Pass Authorization: Bearer <API_KEY>.' } },
      401
    );
  }

  const req = await c.req.json().catch(() => null);
  if (!req || req.jsonrpc !== '2.0') {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request' } }, 400);
  }

  const id = req.id ?? null;
  const method = req.method;
  const params = req.params || {};

  if (method === 'initialize') {
    return c.json({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2025-03-26',
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'rencana-mcp', version: '1.0.10' },
      },
    });
  }

  if (method === 'notifications/initialized') {
    return c.json({ jsonrpc: '2.0', id, result: {} });
  }

  if (method === 'tools/list') {
    return c.json({ jsonrpc: '2.0', id, result: { tools: MCP_TOOLS } });
  }

  if (method === 'resources/list') {
    const svc = new RencanaService(c.env);
    const workspaces = (await svc.listWorkspacesForUser(user.id, c.get('apiKeyWorkspaceId'))) as Array<{ id: string; name: string }>;
    const resources = [];
    for (const ws of workspaces) {
      const projs = (await svc.listProjects(ws.id)) as Array<{ key: string; name: string }>;
      for (const p of projs) {
        resources.push({
          uri: `rencana://workspace/${ws.id}/project/${p.key}`,
          name: `${ws.name} / ${p.name} (${p.key})`,
          mimeType: 'application/json',
        });
      }
    }
    return c.json({ jsonrpc: '2.0', id, result: { resources } });
  }

  if (method === 'tools/call') {
    const toolName = String(params.name || '');
    const args = (params.arguments || {}) as Record<string, any>;
    const svc = new RencanaService(c.env);

    try {
      let data: unknown;
      if (toolName === 'list_workspaces') {
        data = await svc.listWorkspacesForUser(user.id, c.get('apiKeyWorkspaceId'));
      } else {
        const wsId = String(args.workspaceId || c.get('apiKeyWorkspaceId') || '');
        if (!wsId) throw new Error('workspaceId is required');
        await assertWorkspaceAccess(c, wsId);

        switch (toolName) {
          case 'get_workspace':
            data = await svc.getWorkspace(wsId);
            break;
          case 'list_members':
            data = await svc.listMembers(wsId);
            break;
          case 'list_projects':
            data = await svc.listProjects(wsId);
            break;
          case 'get_project':
            data = await svc.getProject(wsId, String(args.projectId));
            break;
          case 'list_states':
            data = await svc.listStates(wsId, String(args.projectId));
            break;
          case 'list_labels':
            data = await svc.listLabels(wsId, String(args.projectId));
            break;
          case 'list_issues':
            data = await svc.listIssues(wsId, String(args.projectId), args);
            break;
          case 'get_issue':
            data = await svc.getIssue(wsId, String(args.issueId));
            break;
          case 'get_issue_by_key':
            data = await svc.getIssueByKey(wsId, String(args.key));
            break;
          case 'create_issue':
            data = await svc.createIssue({
              workspaceId: wsId,
              projectId: String(args.projectId),
              title: String(args.title),
              description: args.description,
              stateId: args.stateId,
              priority: args.priority,
              type: args.type,
              assigneeId: args.assigneeId,
              delegateId: args.delegateId,
              startDate: args.startDate,
              dueDate: args.dueDate,
              actorId: user.id,
            });
            break;
          case 'update_issue':
            data = await svc.updateIssue(wsId, String(args.issueId), args, user.id);
            break;
          case 'delete_issue':
            data = { deleted: await svc.deleteIssue(wsId, String(args.issueId), user.id) };
            break;
          case 'bulk_update_issues': {
            const results = [];
            for (const iid of args.issueIds || []) {
              const r = await svc.updateIssue(wsId, String(iid), args.patch || {}, user.id);
              if (r) results.push(r);
            }
            data = { count: results.length, updated: results };
            break;
          }
          case 'add_comment':
            data = await svc.addComment(wsId, String(args.issueId), user.id, String(args.body));
            break;
          case 'list_comments':
            data = await svc.listComments(wsId, String(args.issueId));
            break;
          case 'assign_issue':
            data = await svc.updateIssue(wsId, String(args.issueId), { assigneeId: args.assigneeId ?? null }, user.id);
            break;
          case 'delegate_issue':
            data = await svc.updateIssue(wsId, String(args.issueId), { delegateId: args.delegateId ?? null }, user.id);
            break;
          case 'add_subtask':
            data = await svc.createIssue({
              workspaceId: wsId,
              projectId: String(args.projectId),
              parentId: String(args.parentId),
              title: String(args.title),
              actorId: user.id,
            });
            break;
          case 'link_issues':
            data = await svc.linkIssues(wsId, String(args.issueId), String(args.relatedIssueId), String(args.relationType));
            break;
          case 'upload_attachment': {
            const bytes = Uint8Array.from(atob(String(args.contentBase64)), (ch) => ch.charCodeAt(0));
            data = await svc.uploadAttachment({
              workspaceId: wsId,
              issueId: String(args.issueId),
              filename: String(args.filename),
              mime: String(args.mime || 'application/octet-stream'),
              data: bytes,
              uploadedBy: user.id,
            });
            break;
          }
          case 'list_attachments':
            data = await svc.listAttachments(wsId, String(args.issueId));
            break;
          case 'get_board': {
            const [states, issues] = await Promise.all([
              svc.listStates(wsId, String(args.projectId)),
              svc.listIssues(wsId, String(args.projectId), { parentId: null }),
            ]);
            data = { states, issues };
            break;
          }
          case 'list_calendar':
          case 'list_timeline': {
            const issues = await svc.listIssues(wsId, String(args.projectId), { parentId: null });
            data = {
              scheduled: issues.filter((i: Record<string, unknown>) => i.start_date || i.due_date),
              unscheduled: issues.filter((i: Record<string, unknown>) => !i.start_date && !i.due_date),
            };
            break;
          }
          case 'report_agent_run': {
            const agentId = c.get('apiKeyAgentId') || args.agentId;
            if (!agentId) throw new Error('An agent API key or agentId is required to report agent runs');
            data = await svc.reportAgentRun({
              workspaceId: wsId,
              issueId: String(args.issueId),
              agentId: String(agentId),
              status: args.status,
              summary: args.summary,
            });
            break;
          }
          default:
            return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${toolName}` } }, 404);
        }
      }

      return c.json({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] },
      });
    } catch (err) {
      return c.json({
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
        },
      });
    }
  }

  return c.json({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }, 404);
});
