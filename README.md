<p align="center">
  <img src=".github/assets/rencana-banner.jpg" alt="Rencana — Lightweight Project Management on Cloudflare (Workers + D1 + R2 + MCP AI Agents)" width="100%" />
</p>

# Rencana

**Lightweight, self-hosted project management built natively on Cloudflare (Workers + D1 + R2).**

Rencana is an open-source issue tracker designed for small teams, agencies, solopreneurs, and AI agents—without per-seat pricing, VPS maintenance, or external database servers.

<p>
  <a href="https://deploy.workers.cloudflare.com/?url=https://github.com/lukmanbagus/rencana">
    <img src=".github/assets/deploy-cloudflare.svg" alt="Deploy to Cloudflare" height="36" />
  </a>
  &nbsp;
  <a href="https://lkmnbgs.cv/donation">
    <img src=".github/assets/buy-me-a-coffee.svg" alt="Buy Me a Coffee" height="36" />
  </a>
</p>

---

## Features

- **Single-Worker Architecture:** REST API, Remote MCP Server (`/mcp`), OpenAPI docs (`/docs`), Cron reminders, and React SPA static assets deployed in one Cloudflare Worker.
- **Unlimited Workspaces & Members:** Create as many workspaces, projects, issues, and members as you need, with strict `workspace_id` multi-tenant isolation and RBAC (`owner`, `admin`, `member`, `guest`, `agent`).
- **4 Synchronized Views:** Switch seamlessly between **Kanban** (drag & drop with optimistic updates), **Table** (inline editing), **Timeline** (Gantt), and **Calendar** over the same live data and filters.
- **Passwordless Authentication:** Sign in with 6-digit Email OTP or WebAuthn Passkeys (`@simplewebauthn/server`) backed by HttpOnly session cookies and rate limiting.
- **Flexible Email Delivery:** Configure **Resend API**, **Brevo API**, or **SMTP** (TLS/STARTTLS on ports 465/587) right from **Settings → Email**, with credentials encrypted at rest using AES-GCM. Includes an emergency OTP fallback in Worker Logs for zero-friction initial setup.
- **AI Agents as First-Class Teammates:** Create dedicated agent accounts with scoped API keys, delegate issues (`delegate_id`), `@mention` agents in comments, receive HMAC-signed webhooks, track `report_agent_run` status, and connect via **Remote MCP Server** (`POST /mcp`).
- **Cloudflare R2 Attachments:** Drag-and-drop file uploads stored in R2 with workspace-level access control.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime | Cloudflare Workers (Static Assets + Cron Triggers) |
| Backend | Hono (TypeScript) + Zod |
| Database | Cloudflare D1 (SQLite) with SQL migrations |
| Storage | Cloudflare R2 |
| Frontend | React 19 + Vite + TypeScript + Tailwind CSS + TanStack Query |
| Auth | WebAuthn (`@simplewebauthn/server` & `browser`) + Email OTP |
| AI / API | Streamable HTTP MCP Server (`/mcp`) + OpenAPI 3.1 (`/docs`) |

---

## Project Structure

```text
.
├── apps/
│   ├── web/              # React + Vite + Tailwind SPA
│   └── worker/           # Hono API, MCP Server, D1 migrations & tests
├── packages/
│   └── shared/           # Shared Zod schemas, types & constants
├── wrangler.jsonc        # Cloudflare Workers, D1 & R2 configuration
└── .dev.vars.example     # Local secrets template
```

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+
- pnpm 10+
- A Cloudflare account (for deployment)

### Setup

```bash
# 1. Install dependencies
pnpm install

# 2. Copy local environment variables
cp .dev.vars.example .dev.vars

# 3. Apply D1 migrations locally
pnpm db:migrate:local

# 4. Start both the Worker API and React frontend
pnpm dev
```

Open `http://localhost:5173`. On first run, the **Setup Wizard** will guide you through creating the first instance admin and default workspace, then automatically lock itself.

---

## Deploying to Cloudflare

No `.env` file is needed for production. Run one command to automatically create your D1 database, R2 bucket, secrets (`SESSION_SECRET` & `ENCRYPTION_KEY`), apply migrations, and deploy:

```bash
pnpm install
pnpm deploy:init
```

Once deployed, open your `*.workers.dev` URL (or custom domain) to complete the one-time **Setup Wizard**.

To update an existing deployment later:

```bash
git pull && pnpm deploy
```

---

## Connecting AI Agents via MCP

Rencana ships with a built-in Remote MCP Server (Streamable HTTP JSON-RPC 2.0) at `POST /mcp`, sharing the exact same service layer and permissions as the REST API.

1. Open **Agents** in the sidebar and click **Create agent**.
2. Copy the one-time API key (`rcn_agent_...`).
3. Register the server in Claude Code, Cursor, or any MCP-compatible client:

```bash
claude mcp add --transport http rencana https://your-rencana-domain.com/mcp \
  --header "Authorization: Bearer rcn_agent_YOUR_KEY"
```

### Available MCP Tools
- **Workspaces & Team:** `list_workspaces`, `get_workspace`, `list_members`
- **Projects:** `list_projects`, `get_project`, `list_states`, `list_labels`
- **Issues:** `list_issues`, `get_issue`, `get_issue_by_key`, `create_issue`, `update_issue`, `delete_issue`, `bulk_update_issues`
- **Collaboration:** `add_comment`, `list_comments`, `assign_issue`, `delegate_issue`, `add_subtask`, `link_issues`
- **Files & Views:** `upload_attachment`, `list_attachments`, `get_board`, `list_calendar`, `list_timeline`
- **Agent Execution:** `report_agent_run`

---

## API Documentation & Backups

- **OpenAPI Docs:** Visit `/docs` (or `/docs/openapi.json`) on your running instance.
- **D1 Database Backup:**

```bash
npx wrangler d1 export rencana-db --remote --output=backup-$(date +%F).sql
```

---

## Scripts

| Command | Description |
| --- | --- |
| `pnpm dev` | Run Worker and Vite dev servers in parallel |
| `pnpm typecheck` | Type-check all workspaces (`shared`, `worker`, `web`) |
| `pnpm test` | Run automated Vitest suite (auth, tenant isolation, MCP, crypto) |
| `pnpm build` | Build production frontend bundle |
| `pnpm db:migrate:local` | Apply D1 migrations locally |
| `pnpm deploy:init` | First-time one-command Cloudflare setup & deploy (D1, R2, secrets) |
| `pnpm deploy` | Build, migrate remote D1, and deploy to Cloudflare |
| `pnpm reset:local` | Wipe local `.wrangler` state and re-apply D1 migrations |
| `pnpm reset:remote` | Wipe remote D1 database (with `RESET` confirmation) to restart Setup Wizard |
| `pnpm reinstall` | Wipe remote D1 and run a fresh `deploy:init` from scratch |

---

## Support

If you find Rencana useful for your team or workflow, consider supporting its development:

<a href="https://lkmnbgs.cv/donation">
  <img src=".github/assets/buy-me-a-coffee.svg" alt="Buy Me a Coffee" height="36" />
</a>

## License

MIT
