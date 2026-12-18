import { Hono } from 'hono';
import type { AppEnv } from '../types';

export const docsRoutes = new Hono<AppEnv>();

const OPENAPI_SPEC = {
  openapi: '3.1.0',
  info: {
    title: 'Rencana REST & MCP API',
    version: '1.0.10',
    description:
      'Lightweight self-hosted project management API on Cloudflare Workers + D1 + R2. Authenticate with session cookie or `Authorization: Bearer <API_KEY>`.',
  },
  paths: {
    '/api/setup/status': { get: { summary: 'Check whether instance setup wizard is completed' } },
    '/api/setup/init': { post: { summary: 'Initialize first instance admin & default workspace' } },
    '/api/auth/otp/request': { post: { summary: 'Request a 6-digit email OTP sign-in code' } },
    '/api/auth/otp/verify': { post: { summary: 'Verify 6-digit OTP and create session cookie' } },
    '/api/auth/passkey/register/options': { post: { summary: 'Start WebAuthn passkey registration' } },
    '/api/auth/passkey/login/options': { post: { summary: 'Start WebAuthn passkey authentication' } },
    '/api/workspaces': { get: { summary: 'List workspaces' }, post: { summary: 'Create unlimited workspace' } },
    '/api/workspaces/{wsId}/projects': { get: { summary: 'List projects' }, post: { summary: 'Create project' } },
    '/api/workspaces/{wsId}/projects/{projId}/issues': {
      get: { summary: 'List issues with filters' },
      post: { summary: 'Create issue' },
    },
    '/api/workspaces/{wsId}/issues/{issueId}': {
      get: { summary: 'Get issue detail' },
      patch: { summary: 'Update issue' },
      delete: { summary: 'Delete issue' },
    },
    '/api/workspaces/{wsId}/issues/{issueId}/comments': { post: { summary: 'Add comment with @mention support' } },
    '/api/workspaces/{wsId}/issues/{issueId}/attachments': { post: { summary: 'Upload attachment to Cloudflare R2' } },
    '/api/workspaces/{wsId}/agents': { get: { summary: 'List AI agents' }, post: { summary: 'Create AI agent + API key' } },
    '/api/admin/email': { get: { summary: 'Get masked email config' }, put: { summary: 'Save Resend/Brevo/SMTP config (AES-GCM)' } },
    '/api/admin/email/test': { post: { summary: 'Send test email' } },
    '/api/admin/health': { get: { summary: 'System health (D1, R2, Email)' } },
    '/mcp': { post: { summary: 'Remote MCP Server (Streamable HTTP JSON-RPC 2.0)' } },
  },
};

docsRoutes.get('/openapi.json', (c) => c.json(OPENAPI_SPEC));

docsRoutes.get('/', (c) => {
  return c.html(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Rencana API Docs</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; background: #F3F1EE; color: #111827; margin: 0; padding: 32px; }
    .wrap { max-width: 920px; margin: 0 auto; background: #fff; border-radius: 24px; padding: 32px; box-shadow: 0 2px 8px rgba(0,0,0,.06); }
    h1 { margin-top: 0; }
    code { font-family: "JetBrains Mono", monospace; background: #F7F6F4; padding: 2px 6px; border-radius: 6px; font-size: 13px; }
    .ep { display: flex; gap: 12px; padding: 10px 0; border-bottom: 1px solid #F0EDE8; align-items: center; }
    .m { font-size: 11px; font-weight: 700; text-transform: uppercase; background: #D14200; color: #fff; padding: 2px 8px; border-radius: 999px; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>Rencana REST &amp; MCP API (v1.0.10)</h1>
    <p>OpenAPI JSON: <a href="/docs/openapi.json"><code>/docs/openapi.json</code></a> · Remote MCP: <code>POST /mcp</code></p>
    ${Object.entries(OPENAPI_SPEC.paths)
      .flatMap(([path, methods]) =>
        Object.entries(methods).map(
          ([m, info]) =>
            `<div class="ep"><span class="m">${m}</span><code>${path}</code><span style="color:#6B7280">${info.summary}</span></div>`
        )
      )
      .join('')}
  </div>
</body>
</html>`);
});
