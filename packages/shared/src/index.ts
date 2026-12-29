import { z } from 'zod';

// --- Constants & Enums ---

export const WORKSPACE_ROLES = ['owner', 'admin', 'member', 'guest', 'agent'] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const PROJECT_ROLES = ['owner', 'contributor', 'reviewer', 'viewer'] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const STATE_CATEGORIES = ['backlog', 'unstarted', 'started', 'completed', 'canceled'] as const;
export type StateCategory = (typeof STATE_CATEGORIES)[number];

export const PRIORITIES = ['urgent', 'high', 'medium', 'low', 'none'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const ISSUE_TYPES = ['feature', 'bug', 'task', 'research'] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const VIEW_TYPES = ['kanban', 'table', 'timeline', 'calendar'] as const;
export type ViewType = (typeof VIEW_TYPES)[number];

export const AGENT_RUN_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export const EMAIL_PROVIDERS = ['resend', 'brevo', 'smtp'] as const;
export type EmailProvider = (typeof EMAIL_PROVIDERS)[number];

export const AI_CONNECTION_MODES = ['api', 'local_cli'] as const;
export type AiConnectionMode = (typeof AI_CONNECTION_MODES)[number];

export const AI_API_PRESETS = ['openai', 'anthropic', 'gemini', 'openrouter', 'ollama', 'custom'] as const;
export type AiApiPreset = (typeof AI_API_PRESETS)[number];

export const LOCAL_CLI_PRESETS = ['claude', 'codex', 'gemini', 'opencode', 'ollama', 'custom'] as const;
export type LocalCliPreset = (typeof LOCAL_CLI_PRESETS)[number];

export const DEFAULT_STATES: Array<{ name: string; category: StateCategory; color: string; position: number }> = [
  { name: 'Backlog', category: 'backlog', color: '#9CA3AF', position: 0 },
  { name: 'Todo', category: 'unstarted', color: '#6B7280', position: 1 },
  { name: 'In Progress', category: 'started', color: '#F59E0B', position: 2 },
  { name: 'In Review', category: 'started', color: '#8B5CF6', position: 3 },
  { name: 'Done', category: 'completed', color: '#22C55E', position: 4 },
  { name: 'Canceled', category: 'canceled', color: '#EF4444', position: 5 },
];

export const DEFAULT_LABELS: Array<{ name: string; color: string }> = [
  { name: 'web-ui', color: '#D14200' },
  { name: 'payment', color: '#E5484D' },
  { name: 'deploy', color: '#F59E0B' },
  { name: 'docs', color: '#3B82F6' },
  { name: 'perf', color: '#8B5CF6' },
  { name: 'email', color: '#16A34A' },
];

export const PRIORITY_META: Record<Priority, { label: string; color: string }> = {
  urgent: { label: 'Urgent', color: '#DC2626' },
  high: { label: 'High', color: '#E5484D' },
  medium: { label: 'Medium', color: '#F5A524' },
  low: { label: 'Low', color: '#3B82F6' },
  none: { label: 'None', color: '#9CA3AF' },
};

// --- ULID-like monotonic sortable ID generator (Web Crypto safe) ---

const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export function newId(prefix?: string): string {
  const now = Date.now();
  let timePart = '';
  let t = now;
  for (let i = 0; i < 10; i++) {
    timePart = CROCKFORD[t % 32] + timePart;
    t = Math.floor(t / 32);
  }
  const bytes = new Uint8Array(10);
  crypto.getRandomValues(bytes);
  let randPart = '';
  for (let i = 0; i < bytes.length; i++) {
    randPart += CROCKFORD[bytes[i] % 32];
  }
  const id = `${timePart}${randPart}`;
  return prefix ? `${prefix}_${id}` : id;
}

// --- Zod Validation Schemas ---

export const setupAdminSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().toLowerCase(),
  instanceName: z.string().trim().min(1).max(80).default('Rencana'),
  domain: z.string().trim().min(1).max(255).optional(),
  locale: z.enum(['en', 'id']).default('en'),
});

export const emailOtpRequestSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const emailOtpVerifySchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  code: z.string().trim().regex(/^\d{6}$/, 'Code must be 6 digits'),
  name: z.string().trim().min(1).max(100).optional(),
});

export const createWorkspaceSchema = z.object({
  name: z.string().trim().min(1).max(80),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug can only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(60),
  timezone: z.string().trim().max(60).default('UTC'),
});

export const updateWorkspaceSchema = createWorkspaceSchema.partial();

export const createProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  key: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,7}$/, 'Project key must be 2–8 uppercase letters/numbers'),
  description: z.string().max(2000).optional().default(''),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).optional().default('#FF6B1A'),
});

export const createIssueSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().max(50000).optional().default(''),
  stateId: z.string().optional(),
  priority: z.enum(PRIORITIES).optional().default('none'),
  type: z.enum(ISSUE_TYPES).optional().default('task'),
  assigneeId: z.string().nullable().optional(),
  delegateId: z.string().nullable().optional(),
  parentId: z.string().nullable().optional(),
  startDate: z.number().int().nullable().optional(),
  dueDate: z.number().int().nullable().optional(),
  estimate: z.number().min(0).max(1000).nullable().optional(),
  labelIds: z.array(z.string()).optional().default([]),
});

export const updateIssueSchema = createIssueSchema.partial().extend({
  position: z.number().optional(),
});

export const bulkUpdateIssuesSchema = z.object({
  issueIds: z.array(z.string()).min(1).max(100),
  patch: z.object({
    stateId: z.string().optional(),
    priority: z.enum(PRIORITIES).optional(),
    assigneeId: z.string().nullable().optional(),
    delegateId: z.string().nullable().optional(),
  }),
});

export const createCommentSchema = z.object({
  body: z.string().trim().min(1).max(20000),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  role: z.enum(['admin', 'member', 'guest']).default('member'),
  projectIds: z.array(z.string()).optional().default([]),
});

export const createAgentSchema = z.object({
  name: z.string().trim().min(1).max(60),
  description: z.string().max(500).optional().default(''),
  instructions: z.string().max(10000).optional().default(''),
  role: z.enum(['admin', 'member', 'guest']).default('member'),
});

export const emailSettingsSchema = z.object({
  provider: z.enum(EMAIL_PROVIDERS),
  apiKey: z.string().optional(),
  smtpHost: z.string().optional(),
  smtpPort: z.number().int().min(1).max(65535).optional(),
  smtpUsername: z.string().optional(),
  smtpPassword: z.string().optional(),
  smtpEncryption: z.enum(['tls', 'starttls']).optional(),
  fromName: z.string().trim().min(1).max(100),
  fromEmail: z.string().trim().email(),
  replyTo: z.string().trim().email().optional().or(z.literal('')),
});

export const reportAgentRunSchema = z.object({
  status: z.enum(AGENT_RUN_STATUSES),
  summary: z.string().max(5000).optional().default(''),
  metadata: z.record(z.unknown()).optional(),
});

export const createWebhookSchema = z.object({
  url: z.string().url(),
  events: z.array(z.string()).min(1),
});

export const createSavedViewSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(VIEW_TYPES),
  config: z.record(z.unknown()).default({}),
  isShared: z.boolean().default(false),
});

export const aiConnectionSchema = z.object({
  enabled: z.boolean().default(true),
  mode: z.enum(AI_CONNECTION_MODES).default('api'),
  apiPreset: z.enum(AI_API_PRESETS).optional().default('openai'),
  baseUrl: z.string().trim().max(500).optional().default(''),
  apiKey: z.string().max(500).optional().default(''),
  model: z.string().trim().max(120).optional().default(''),
  cliTool: z.enum(LOCAL_CLI_PRESETS).optional().default('claude'),
  bridgeUrl: z.string().trim().max(500).optional().default('http://127.0.0.1:8788'),
  bridgeToken: z.string().max(300).optional().default(''),
  cliCommand: z.string().trim().max(500).optional().default(''),
  cliModel: z.string().trim().max(120).optional().default(''),
  defaultPrompt: z.string().max(4000).optional().default(''),
});

export const generateDescriptionSchema = z.object({
  title: z.string().trim().max(300).optional().default(''),
  customPrompt: z.string().trim().max(4000).optional().default(''),
  projectName: z.string().trim().max(120).optional().default(''),
  priority: z.string().trim().max(30).optional().default(''),
  existingDescription: z.string().max(10000).optional().default(''),
});
