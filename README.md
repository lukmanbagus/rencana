# Rencana — Lightweight Project Management on Cloudflare (D1 + R2)

Open-source, self-hosted project management built to run 100% on **Cloudflare Workers + D1 + R2** with **unlimited workspaces, unlimited members, passwordless auth (Email OTP + Passkey), 4 synchronized views (Kanban, Table, Timeline, Calendar), and a built-in Remote MCP Server** for AI agents.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/your-org/rencana)

## Features
- **Single Worker Deployment:** API, Remote MCP Server (`/mcp`), OpenAPI Docs (`/docs`), and React SPA static assets in one Cloudflare Worker.
- **Unlimited Workspaces & Members:** Strict `workspace_id` multi-tenant isolation with RBAC (`owner`, `admin`, `member`, `guest`, `agent`).
- **4 Synchronized Views:** Kanban (drag & drop with optimistic updates), Table (inline editing), Timeline (Gantt), and Calendar.
- **Passwordless Auth:** 6-digit Email OTP + WebAuthn Passkeys (`@simplewebauthn/server`) + HttpOnly sessions.
- **Email Delivery (Settings → Email):** Resend API, Brevo API, or SMTP (TLS/STARTTLS port 465/587) with AES-GCM encrypted credentials and emergency OTP logging during first-run setup.
- **AI Agents as First-Class Teammates:** Dedicated agent accounts, scoped API keys, issue delegation (`delegate_id`), `@mention` notifications, HMAC-signed webhooks, `report_agent_run`, and **Remote MCP Server** (`POST /mcp`).

## Quick Start (Local Development)

```bash
# 1. Install dependencies
pnpm install

# 2. Copy local environment variables
cp .dev.vars.example .dev.vars

# 3. Apply D1 schema locally
pnpm db:migrate:local

# 4. Run frontend & worker together
pnpm dev
```

Open `http://localhost:5173` — the **Setup Wizard** will guide you through creating the first admin account and default workspace (and locks itself automatically afterwards).

## Deploy to Cloudflare

```bash
# Create D1 database & R2 bucket (once)
npx wrangler d1 create rencana-db
npx wrangler r2 bucket create rencana-files
# Update database_id in wrangler.jsonc

# Set production secrets
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ENCRYPTION_KEY

# Build SPA, run D1 migrations, and deploy
pnpm deploy
```

## Connect an AI Agent via MCP

1. Open **Agents** in the sidebar and click **Create agent**.
2. Copy the one-time API key (`rcn_agent_...`).
3. Connect Claude Code / Cursor:

```bash
claude mcp add --transport http rencana https://your-rencana-domain.com/mcp \
  --header "Authorization: Bearer rcn_agent_YOUR_KEY"
```

## Backup D1 Database

```bash
npx wrangler d1 export rencana-db --remote --output=backup-$(date +%F).sql
```

## Design System
The complete FigCraft design system (Light & Dark tokens, Components, Flows, 20 Desktop screens, 5 Mobile screens) lives in [design/rencana.figcraft](./design/rencana.figcraft).
