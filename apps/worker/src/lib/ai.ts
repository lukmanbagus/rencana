import type { AiApiPreset, AiConnectionMode, LocalCliPreset } from '@rencana/shared';
import type { Env } from '../types';
import { decryptSecret, encryptSecret } from './crypto';

export interface AiConnectionConfig {
  enabled: boolean;
  mode: AiConnectionMode;
  apiPreset: AiApiPreset;
  baseUrl: string;
  apiKey?: string;
  model: string;
  cliTool: LocalCliPreset;
  bridgeUrl: string;
  bridgeToken?: string;
  cliCommand?: string;
  cliModel?: string;
  defaultPrompt?: string;
}

const DEFAULT_BASE_URLS: Record<AiApiPreset, string> = {
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  openrouter: 'https://openrouter.ai/api/v1',
  ollama: 'http://127.0.0.1:11434/v1',
  custom: '',
};

const DEFAULT_MODELS: Record<AiApiPreset, string> = {
  openai: 'gpt-4o-mini',
  anthropic: 'claude-sonnet-4-20250514',
  gemini: 'gemini-2.5-flash',
  openrouter: 'openai/gpt-4o-mini',
  ollama: 'llama3.2',
  custom: 'gpt-4o-mini',
};

function settingsKeyFor(workspaceId: string) {
  return `ai_connection:${workspaceId}`;
}

function getEncryptionKey(env: Env): string {
  return env.ENCRYPTION_KEY || env.SESSION_SECRET || 'rencana-default-dev-key-change-in-prod';
}

export async function loadAiConnection(env: Env, workspaceId: string): Promise<AiConnectionConfig | null> {
  const row = await env.DB.prepare('SELECT value, is_encrypted FROM settings WHERE key = ?')
    .bind(settingsKeyFor(workspaceId))
    .first<{ value: string; is_encrypted: number }>();

  if (!row) return null;
  try {
    const raw = row.is_encrypted ? await decryptSecret(row.value, getEncryptionKey(env)) : row.value;
    return JSON.parse(raw) as AiConnectionConfig;
  } catch {
    return null;
  }
}

export async function saveAiConnection(
  env: Env,
  workspaceId: string,
  input: AiConnectionConfig,
  updatedBy: string
): Promise<AiConnectionConfig> {
  const existing = await loadAiConnection(env, workspaceId);
  const preset = input.apiPreset || 'openai';
  const merged: AiConnectionConfig = {
    enabled: input.enabled ?? true,
    mode: input.mode || 'api',
    apiPreset: preset,
    baseUrl: (input.baseUrl || DEFAULT_BASE_URLS[preset] || '').replace(/\/+$/, ''),
    apiKey: input.apiKey && !input.apiKey.includes('••••') ? input.apiKey.trim() : existing?.apiKey,
    model: input.model?.trim() || DEFAULT_MODELS[preset] || 'gpt-4o-mini',
    cliTool: input.cliTool || 'claude',
    bridgeUrl: (input.bridgeUrl || 'http://127.0.0.1:8788').replace(/\/+$/, ''),
    bridgeToken:
      input.bridgeToken !== undefined && !input.bridgeToken.includes('••••')
        ? input.bridgeToken.trim()
        : existing?.bridgeToken,
    cliCommand: input.cliCommand?.trim() || '',
    cliModel: input.cliModel?.trim() || '',
    defaultPrompt: input.defaultPrompt?.trim() || '',
  };

  const encrypted = await encryptSecret(JSON.stringify(merged), getEncryptionKey(env));
  await env.DB.prepare(
    `INSERT INTO settings (key, value, is_encrypted, updated_by, updated_at)
     VALUES (?, ?, 1, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, is_encrypted = 1, updated_by = excluded.updated_by, updated_at = excluded.updated_at`
  )
    .bind(settingsKeyFor(workspaceId), encrypted, updatedBy, Date.now())
    .run();

  return merged;
}

export function maskAiConnection(cfg: AiConnectionConfig | null): Record<string, unknown> | null {
  if (!cfg) return null;
  return {
    enabled: cfg.enabled,
    mode: cfg.mode,
    apiPreset: cfg.apiPreset,
    baseUrl: cfg.baseUrl,
    hasApiKey: Boolean(cfg.apiKey),
    apiKeyMasked: cfg.apiKey
      ? cfg.apiKey.length > 8
        ? `${cfg.apiKey.slice(0, 4)}••••••••${cfg.apiKey.slice(-4)}`
        : '••••••••'
      : '',
    model: cfg.model,
    cliTool: cfg.cliTool,
    bridgeUrl: cfg.bridgeUrl,
    hasBridgeToken: Boolean(cfg.bridgeToken),
    bridgeToken: cfg.mode === 'local_cli' ? cfg.bridgeToken || '' : '',
    cliCommand: cfg.cliCommand || '',
    cliModel: cfg.cliModel || '',
    defaultPrompt: cfg.defaultPrompt || '',
  };
}

export function buildWorkItemPrompt(params: {
  title?: string;
  customPrompt?: string;
  projectName?: string;
  priority?: string;
  existingDescription?: string;
  workspaceDefaultPrompt?: string;
}): { systemPrompt: string; userPrompt: string } {
  const systemPrompt = [
    'You are an expert product & engineering assistant inside Rencana (a project management tool).',
    'Generate a clean, well-structured Markdown description for a work item.',
    'STRICT RULE: Always prioritize and follow the user\'s custom prompt instructions (format, language, tone, sections, constraints) above all defaults.',
    'Output ONLY the final Markdown description content ready to paste into the work item — do not wrap the entire answer in triple backticks or add meta-commentary.',
  ].join(' ');

  const parts: string[] = [];
  if (params.projectName) parts.push(`Project: ${params.projectName}`);
  if (params.title) parts.push(`Work item title: ${params.title}`);
  if (params.priority && params.priority !== 'none') parts.push(`Priority: ${params.priority}`);
  if (params.existingDescription?.trim()) {
    parts.push(`Current description:\n${params.existingDescription.trim()}`);
  }

  const directive = params.customPrompt?.trim() || params.workspaceDefaultPrompt?.trim();
  if (directive) {
    parts.push(`User instruction (follow closely):\n${directive}`);
  } else {
    parts.push(
      'User instruction:\nWrite a clear, concise work item description based on the title with Context/Goal, Key Requirements (bullet list), and Acceptance Criteria. Match the language of the title.'
    );
  }

  return {
    systemPrompt,
    userPrompt: parts.join('\n\n'),
  };
}

export async function callAiApi(
  cfg: AiConnectionConfig,
  systemPrompt: string,
  userPrompt: string
): Promise<{ text: string; provider: string; model: string; latencyMs: number }> {
  const started = Date.now();
  const baseUrl = (cfg.baseUrl || DEFAULT_BASE_URLS[cfg.apiPreset] || '').replace(/\/+$/, '');
  const model = cfg.model || DEFAULT_MODELS[cfg.apiPreset] || 'gpt-4o-mini';

  if (!baseUrl) {
    throw new Error('Base URL is required for API Agent mode.');
  }

  const isAnthropic = cfg.apiPreset === 'anthropic' || baseUrl.includes('anthropic.com');

  if (isAnthropic) {
    if (!cfg.apiKey) throw new Error('Anthropic API key is required.');
    const endpoint = baseUrl.endsWith('/messages') ? baseUrl : `${baseUrl}/messages`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': cfg.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 1400,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      throw new Error(data?.error?.message || `Anthropic API failed (${res.status})`);
    }
    const text = Array.isArray(data?.content)
      ? data.content
          .filter((b: any) => b?.type === 'text')
          .map((b: any) => b.text)
          .join('\n')
          .trim()
      : '';
    if (!text) throw new Error('AI returned an empty response.');
    return { text, provider: 'anthropic', model, latencyMs: Date.now() - started };
  }

  // OpenAI-compatible Chat Completions (OpenAI, Gemini OpenAI endpoint, OpenRouter, Ollama, Custom)
  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }
  if (cfg.apiPreset === 'openrouter') {
    headers['HTTP-Referer'] = 'https://rencana.app';
    headers['X-Title'] = 'Rencana';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.4,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    }),
  });

  const data = (await res.json().catch(() => ({}))) as any;
  if (!res.ok) {
    throw new Error(data?.error?.message || data?.message || `AI API failed (${res.status})`);
  }
  const text = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!text) throw new Error('AI returned an empty response.');

  return {
    text,
    provider: cfg.apiPreset,
    model: data?.model || model,
    latencyMs: Date.now() - started,
  };
}

export async function fetchAvailableModels(params: {
  apiPreset: AiApiPreset;
  baseUrl?: string;
  apiKey?: string;
}): Promise<{ models: Array<{ id: string; label?: string }>; latencyMs: number }> {
  const started = Date.now();
  const preset = params.apiPreset || 'openai';
  const rawBase = (params.baseUrl || DEFAULT_BASE_URLS[preset] || '').trim().replace(/\/+$/, '');
  if (!rawBase) {
    throw new Error('Base URL is required to fetch models.');
  }

  // Strip trailing endpoint paths if user pasted full /chat/completions or /messages URL
  const baseUrl = rawBase
    .replace(/\/chat\/completions$/i, '')
    .replace(/\/messages$/i, '')
    .replace(/\/models$/i, '');

  const isAnthropic = preset === 'anthropic' || baseUrl.includes('anthropic.com');

  if (isAnthropic) {
    if (!params.apiKey) {
      throw new Error('Anthropic API key is required to fetch available models.');
    }
    const res = await fetch(`${baseUrl}/models?limit=100`, {
      method: 'GET',
      headers: {
        'x-api-key': params.apiKey,
        'anthropic-version': '2023-06-01',
      },
    });
    const data = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) {
      throw new Error(data?.error?.message || `Anthropic /models failed (${res.status})`);
    }
    const rows = Array.isArray(data?.data) ? data.data : [];
    const models = rows
      .filter((m: any) => typeof m?.id === 'string' && m.id.trim())
      .map((m: any) => ({
        id: String(m.id),
        label: typeof m.display_name === 'string' && m.display_name !== m.id ? m.display_name : undefined,
      }));
    return { models, latencyMs: Date.now() - started };
  }

  // OpenAI-compatible GET /models (OpenAI, Gemini OpenAI endpoint, OpenRouter, Ollama /v1, Custom)
  const headers: Record<string, string> = {};
  if (params.apiKey) {
    headers.Authorization = `Bearer ${params.apiKey}`;
  }
  if (preset === 'openrouter') {
    headers['HTTP-Referer'] = 'https://rencana.app';
    headers['X-Title'] = 'Rencana';
  }

  let res = await fetch(`${baseUrl}/models`, { method: 'GET', headers });
  let data = (await res.json().catch(() => ({}))) as any;

  // Fallback for Ollama native /api/tags if /v1/models fails
  if (!res.ok && preset === 'ollama') {
    const origin = baseUrl.replace(/\/v1$/i, '');
    res = await fetch(`${origin}/api/tags`, { method: 'GET', headers });
    data = (await res.json().catch(() => ({}))) as any;
    if (res.ok && Array.isArray(data?.models)) {
      const models = data.models
        .filter((m: any) => typeof m?.name === 'string')
        .map((m: any) => ({ id: String(m.name) }));
      return { models, latencyMs: Date.now() - started };
    }
  }

  if (!res.ok) {
    throw new Error(data?.error?.message || data?.message || `GET /models failed (${res.status})`);
  }

  const list = Array.isArray(data?.data)
    ? data.data
    : Array.isArray(data?.models)
      ? data.models
      : Array.isArray(data)
        ? data
        : [];

  const seen = new Set<string>();
  const models: Array<{ id: string; label?: string }> = [];
  for (const item of list) {
    const rawId = typeof item === 'string' ? item : item?.id || item?.name;
    if (typeof rawId !== 'string' || !rawId.trim()) continue;
    const cleanId = rawId.replace(/^models\//, '');
    if (seen.has(cleanId)) continue;
    seen.add(cleanId);
    const label =
      typeof item === 'object' && typeof item?.name === 'string' && item.name !== cleanId && item.name !== rawId
        ? item.name
        : undefined;
    models.push({ id: cleanId, label });
  }

  models.sort((a, b) => a.id.localeCompare(b.id));
  return { models, latencyMs: Date.now() - started };
}
