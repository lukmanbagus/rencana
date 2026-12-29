import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Check, Loader2, X } from 'lucide-react';
import { api } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Button } from './ui';
import { RichTextViewer } from './RichText';
import { TablerApi, TablerSparkles, TablerTerminal2 } from './TablerIcons';

const QUICK_PROMPTS: Record<'en' | 'id', Array<{ label: string; prompt: string }>> = {
  en: [
    {
      label: 'User Story & AC',
      prompt:
        'Write a clear work item description with brief background context, a User Story, and measurable Acceptance Criteria.',
    },
    {
      label: 'Technical Spec',
      prompt:
        'Draft a concise technical specification: goal, key implementation steps, affected APIs/schemas, and important edge cases.',
    },
    {
      label: 'Bug Report',
      prompt:
        'Structure a bug report: Problem Summary, Steps to Reproduce, Expected vs Actual Behavior, and Suspected Root Cause.',
    },
    {
      label: 'QA Checklist',
      prompt:
        'Write a brief overview followed by a bullet test checklist covering happy paths, edge cases, and regressions.',
    },
    {
      label: 'Short & Concise',
      prompt: 'Write a short, concise description in 1 paragraph plus up to 4 clear deliverable bullet points.',
    },
  ],
  id: [
    {
      label: 'User Story & AC',
      prompt:
        'Buat deskripsi work item lengkap berisi latar belakang singkat, User Story, dan daftar Acceptance Criteria yang terukur dalam Bahasa Indonesia.',
    },
    {
      label: 'Technical Spec',
      prompt:
        'Susun spesifikasi teknis ringkas: tujuan, langkah implementasi utama, API/schema yang terdampak, dan edge case yang perlu diperhatikan.',
    },
    {
      label: 'Bug Report',
      prompt:
        'Buat struktur bug report: Ringkasan masalah, Langkah Reproduksi, Expected vs Actual Behavior, dan Dugaan Root Cause.',
    },
    {
      label: 'QA Checklist',
      prompt:
        'Buat deskripsi singkat beserta daftar skenario pengujian (happy path, edge case, dan regresi) dalam format bullet checklist.',
    },
    {
      label: 'Ringkas & Padat',
      prompt: 'Tulis deskripsi singkat, padat, dan langsung ke inti dalam 1 paragraf + maksimal 4 poin deliverable.',
    },
  ],
};

function composeLocalCliPrompt(params: {
  title: string;
  customPrompt: string;
  projectName?: string;
  priority?: string;
  existingDescription?: string;
  workspaceDefaultPrompt?: string;
}): string {
  const parts = [
    'You are an expert product and engineering assistant inside Rencana.',
    "Generate a clean Markdown description for a work item. STRICT RULE: Follow the user's custom prompt instructions closely (format, language, tone, sections). Output ONLY the final Markdown description ready to paste, with no extra commentary or outer code fences.",
  ];
  if (params.projectName) parts.push(`Project: ${params.projectName}`);
  if (params.title) parts.push(`Work item title: ${params.title}`);
  if (params.priority && params.priority !== 'none') parts.push(`Priority: ${params.priority}`);
  if (params.existingDescription?.trim()) {
    parts.push(`Current description:\n${params.existingDescription.trim()}`);
  }
  const directive = params.customPrompt.trim() || params.workspaceDefaultPrompt?.trim();
  if (directive) {
    parts.push(`User instruction (follow closely):\n${directive}`);
  } else {
    parts.push(
      'User instruction:\nWrite a clear work item description based on the title with Context, Requirements, and Acceptance Criteria. Match the language of the title.'
    );
  }
  return parts.join('\n\n');
}

export function AiDescriptionGenerator({
  workspaceId,
  title,
  projectName,
  priority,
  currentDescription,
  onApply,
  onOpenAgents,
  headerLabel,
  defaultOpen = false,
  compactTrigger = false,
}: {
  workspaceId: string;
  title: string;
  projectName?: string;
  priority?: string;
  currentDescription?: string;
  onApply: (nextDescription: string) => void;
  onOpenAgents?: () => void;
  headerLabel?: string;
  defaultOpen?: boolean;
  compactTrigger?: boolean;
}) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const [customPrompt, setCustomPrompt] = useState('');
  const [includeExisting, setIncludeExisting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ text: string; meta: string } | null>(null);
  const [appliedBadge, setAppliedBadge] = useState(false);

  const aiQuery = useQuery({
    queryKey: ['ai-connection', workspaceId],
    queryFn: () => api<{ config: any; configured: boolean }>(`/api/workspaces/${workspaceId}/ai-connection`),
    enabled: Boolean(workspaceId),
    staleTime: 30_000,
  });

  const cfg = aiQuery.data?.config;
  const configured = Boolean(aiQuery.data?.configured && cfg);

  async function handleGenerate() {
    if (!title.trim() && !customPrompt.trim()) {
      setError(
        locale === 'id'
          ? 'Isi judul work item atau tulis custom prompt terlebih dahulu.'
          : 'Enter a work item title or write a custom prompt first.'
      );
      return;
    }
    if (!configured) {
      setError(t('ai.notConnected'));
      return;
    }

    setError('');
    setGenerating(true);

    try {
      if (cfg.mode === 'local_cli') {
        const bridgeUrl = String(cfg.bridgeUrl || 'http://127.0.0.1:8788').replace(/\/+$/, '');
        const fullPrompt = composeLocalCliPrompt({
          title: title.trim(),
          customPrompt,
          projectName,
          priority,
          existingDescription: includeExisting ? currentDescription : '',
          workspaceDefaultPrompt: cfg.defaultPrompt,
        });
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (cfg.bridgeToken) {
          headers.Authorization = `Bearer ${cfg.bridgeToken}`;
        }
        const res = await fetch(`${bridgeUrl}/generate`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            cliTool: cfg.cliTool || 'claude',
            model: cfg.cliModel || undefined,
            customCommand: cfg.cliCommand || undefined,
            prompt: fullPrompt,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          throw new Error(
            data.error ||
              (locale === 'id'
                ? `Local CLI bridge gagal (${res.status}). Pastikan "pnpm agent:bridge" sedang berjalan.`
                : `Local CLI bridge failed (${res.status}). Make sure "pnpm agent:bridge" is running.`)
          );
        }
        const text = String(data.text || '').trim();
        if (!text) {
          throw new Error(
            locale === 'id' ? 'Local CLI tidak mengembalikan teks.' : 'Local CLI returned an empty response.'
          );
        }
        setResult({
          text,
          meta: `${data.cli || cfg.cliTool} CLI · ${(Number(data.latencyMs || 0) / 1000).toFixed(1)}s`,
        });
      } else {
        const res = await api<{ description: string; provider: string; model: string; latencyMs: number }>(
          `/api/workspaces/${workspaceId}/ai/generate-description`,
          {
            method: 'POST',
            body: JSON.stringify({
              title: title.trim(),
              customPrompt: customPrompt.trim(),
              projectName: projectName || '',
              priority: priority || '',
              existingDescription: includeExisting ? currentDescription || '' : '',
            }),
          }
        );
        setResult({
          text: res.description,
          meta: `${res.model || res.provider} · ${(Number(res.latencyMs || 0) / 1000).toFixed(1)}s`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : locale === 'id' ? 'Gagal generate deskripsi' : 'Failed to generate description';
      if (cfg?.mode === 'local_cli' && (msg.includes('Failed to fetch') || msg.includes('NetworkError'))) {
        setError(
          locale === 'id'
            ? `Tidak dapat menghubungi Local Agent Bridge di ${cfg.bridgeUrl || 'http://127.0.0.1:8788'}. Jalankan "pnpm agent:bridge" di terminal lokal Anda.`
            : `Cannot reach Local Agent Bridge at ${cfg.bridgeUrl || 'http://127.0.0.1:8788'}. Run "pnpm agent:bridge" in your local terminal.`
        );
      } else {
        setError(msg);
      }
    } finally {
      setGenerating(false);
    }
  }

  function applyResult(mode: 'replace' | 'append') {
    if (!result?.text) return;
    if (mode === 'append' && currentDescription?.trim()) {
      onApply(`${currentDescription.trim()}\n\n${result.text}`);
    } else {
      onApply(result.text);
    }
    setOpen(false);
    setAppliedBadge(true);
    setTimeout(() => setAppliedBadge(false), 2200);
  }

  if (!open) {
    const trigger = (
      <div className="inline-flex items-center gap-2">
        {appliedBadge && (
          <span className="rencana-view-enter inline-flex items-center gap-1 text-[11px] font-medium text-green-600 dark:text-green-400">
            <Check className="h-3 w-3" /> {t('ai.pastedBadge')}
          </span>
        )}
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={`rencana-press inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] font-medium text-[var(--text-body)] hover:border-[var(--accent-primary)]/50 hover:bg-[var(--bg-surface)] hover:text-[var(--accent-primary-dark)] cursor-pointer ${
            compactTrigger ? 'px-2.5 py-1 text-[11px]' : 'px-3 py-1.5 text-xs'
          }`}
        >
          <TablerSparkles size={compactTrigger ? 13 : 14} className="text-[var(--accent-vibrant)]" />
          <span>{t('ai.generateWithAi')}</span>
        </button>
      </div>
    );
    if (headerLabel) {
      return (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
            {headerLabel}
          </span>
          {trigger}
        </div>
      );
    }
    return trigger;
  }

  return (
    <div className="rencana-view-enter rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-subtle)]/90 p-3.5 shadow-2xs">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]">
            <TablerSparkles size={14} />
          </span>
          <span className="text-xs font-semibold text-[var(--text-primary)]">AI Description Generator</span>
          {configured && (
            <span className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-full bg-[var(--bg-surface)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)] ring-1 ring-[var(--border-default)]">
              {cfg.mode === 'local_cli' ? <TablerTerminal2 size={12} className="shrink-0" /> : <TablerApi size={12} className="shrink-0" />}
              <span className="truncate">
                {cfg.mode === 'local_cli' ? `${cfg.cliTool} CLI` : cfg.model || cfg.apiPreset}
              </span>
            </span>
          )}
        </div>
        <button
          type="button"
          aria-label="Close AI generator"
          onClick={() => setOpen(false)}
          className="rencana-press grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {!configured && !aiQuery.isLoading && (
        <div className="rencana-callout-warning mb-3 flex flex-wrap items-center justify-between gap-2 rounded-[12px] px-3 py-2 text-xs leading-5">
          <span>{t('ai.notConnected')}</span>
          {onOpenAgents && (
            <button
              type="button"
              onClick={onOpenAgents}
              className="rencana-press inline-flex shrink-0 items-center gap-1 rounded-full bg-current/12 px-2.5 py-1 text-[11px] font-semibold hover:bg-current/18 cursor-pointer"
            >
              {t('ai.connectAi')} <ArrowUpRight className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Quick prompt starters */}
      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">
        {QUICK_PROMPTS[locale].map((qp) => {
          const active = customPrompt.trim() === qp.prompt;
          return (
            <button
              key={qp.label}
              type="button"
              onClick={() => setCustomPrompt(active ? '' : qp.prompt)}
              className={`rencana-press shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium cursor-pointer ${
                active
                  ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/10 text-[var(--accent-primary-dark)] font-semibold'
                  : 'border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              {qp.label}
            </button>
          );
        })}
      </div>

      {/* Custom prompt input */}
      <textarea
        rows={2}
        value={customPrompt}
        onChange={(e) => setCustomPrompt(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            handleGenerate();
          }
        }}
        placeholder={
          title.trim()
            ? locale === 'id'
              ? `Custom prompt untuk "${title.trim()}"... (tulis instruksi bebas, atau kosongkan untuk format default)`
              : `Custom prompt for "${title.trim()}"... (write any instruction, or leave blank for default format)`
            : locale === 'id'
              ? 'Tulis custom prompt Anda di sini (format, bahasa, struktur, detail yang diinginkan)...'
              : 'Write your custom prompt here (format, language, structure, details)...'
        }
        className="rencana-input w-full resize-y rounded-[13px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs leading-5 text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
      />

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          {currentDescription?.trim() ? (
            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeExisting}
                onChange={(e) => setIncludeExisting(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
              />
              {t('ai.includeExisting')}
            </label>
          ) : (
            <span className="text-[11px] text-[var(--text-muted)]">
              {t('ai.hintShortcut')} · <kbd className="font-mono-code text-[10px]">⌘↵</kbd>
            </span>
          )}
        </div>

        <Button
          type="button"
          variant="primary"
          className="py-1.5 text-xs"
          disabled={generating || !configured || (!title.trim() && !customPrompt.trim())}
          onClick={handleGenerate}
        >
          {generating ? <Loader2 className="rencana-spin-fast h-3.5 w-3.5" /> : <TablerSparkles size={14} />}
          {generating ? t('ai.generating') : result ? t('ai.regenerate') : t('ai.generate')}
        </Button>
      </div>

      {error && (
        <div role="alert" className="rencana-callout-danger mt-2.5 rounded-[12px] px-3 py-2 text-xs leading-5">
          {error}
        </div>
      )}

      {result && (
        <div
          className={`mt-3 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5 transition-[opacity,filter] duration-200 ease-[var(--ease-out)] ${
            generating ? 'pointer-events-none opacity-55 blur-[1.5px]' : 'opacity-100 blur-0'
          }`}
        >
          <div className="mb-2 flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2 text-[11px] text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">{t('ai.previewTitle')}</span>
            <span className="font-mono-code tabular-nums text-[10.5px]">{result.meta}</span>
          </div>
          <div className="max-h-52 overflow-y-auto pr-1">
            <RichTextViewer content={result.text} />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-2.5">
            {currentDescription?.trim() && (
              <Button type="button" variant="secondary" className="py-1 text-xs" onClick={() => applyResult('append')}>
                {t('ai.appendBelow')}
              </Button>
            )}
            <Button type="button" variant="primary" className="py-1 text-xs" onClick={() => applyResult('replace')}>
              {t('ai.applyToDesc')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
