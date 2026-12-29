import React, { useRef, useState } from 'react';
import { AtSign, Bold, Code, ImagePlus, Italic, Link2, List } from 'lucide-react';
import { api } from '../lib/api';
import { Avatar } from './ui';

export interface MentionMember {
  id: string;
  name: string;
  email?: string;
  is_agent?: number | boolean;
}

export function toMentionHandle(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '');
}

// Minimal safe Markdown -> HTML renderer (escapes HTML first to prevent XSS).
// shortcut: handles bold/italic/code/list/link/image; upgrade to a full parser if tables/nested lists are needed.
function renderSafeMarkdown(raw: string): string {
  const esc = raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  const lines = esc.split('\n');
  let inList = false;
  const out: string[] = [];

  for (const line of lines) {
    const listMatch = line.match(/^\s*[-*]\s+(.*)$/);
    if (listMatch) {
      if (!inList) {
        out.push('<ul class="list-disc pl-5 space-y-1 my-1.5">');
        inList = true;
      }
      out.push(`<li>${inlineFormat(listMatch[1])}</li>`);
    } else {
      if (inList) {
        out.push('</ul>');
        inList = false;
      }
      out.push(line.trim() ? `<p class="my-1">${inlineFormat(line)}</p>` : '<div class="h-2"></div>');
    }
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

function inlineFormat(s: string): string {
  return s
    // Inline R2 / HTTPS images
    .replace(
      /!\[([^\]]*)\]\(((?:https?:\/\/|\/api\/)[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer" class="block my-2"><img src="$2" alt="$1" class="max-h-64 rounded-[14px] border border-[var(--border-default)] object-contain" /></a>'
    )
    // Links
    .replace(
      /\[([^\]]+)\]\(((?:https?:\/\/|\/)[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noreferrer" class="text-[var(--accent-primary-dark)] underline underline-offset-2">$1</a>'
    )
    // Inline code
    .replace(/`([^`]+)`/g, '<code class="font-mono-code rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 text-xs">$1</code>')
    // Bold
    .replace(/\*\*([^*]+)\*\*/g, '<strong class="font-semibold text-[var(--text-primary)]">$1</strong>')
    // Italic
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    // @mentions (must be at start or preceded by whitespace)
    .replace(
      /(^|\s)@([a-zA-Z0-9._-]+)/g,
      '$1<span class="inline-flex items-center rounded-md bg-[var(--accent-primary)]/12 px-1.5 py-0.5 text-xs font-semibold text-[var(--accent-primary-dark)]">@$2</span>'
    );
}

export function RichTextViewer({ content, emptyText }: { content?: string | null; emptyText?: string }) {
  if (!content?.trim()) {
    return <p className="text-sm text-[var(--text-secondary)]">{emptyText || 'No content.'}</p>;
  }
  return (
    <div
      className="text-sm leading-6 text-[var(--text-body)] break-words"
      dangerouslySetInnerHTML={{ __html: renderSafeMarkdown(content) }}
    />
  );
}

export function RichTextEditor({
  value,
  onChange,
  placeholder,
  rows = 3,
  workspaceId,
  issueId,
  onImageUploaded,
  mentionables,
  footer,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  workspaceId?: string;
  issueId?: string;
  onImageUploaded?: () => void;
  mentionables?: MentionMember[];
  footer?: React.ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [uploading, setUploading] = useState(false);
  const [mentionState, setMentionState] = useState<{ start: number; query: string } | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);

  const filteredMentions =
    mentionState && mentionables?.length
      ? mentionables.filter((m) => {
          const q = mentionState.query.toLowerCase();
          if (!q) return true;
          const handle = toMentionHandle(m.name);
          return (
            m.name.toLowerCase().includes(q) ||
            handle.includes(q) ||
            (m.email || '').toLowerCase().includes(q)
          );
        })
      : [];

  function detectMention(text: string, cursorPos: number) {
    if (!mentionables?.length) {
      setMentionState(null);
      return;
    }
    const before = text.slice(0, cursorPos);
    const match = before.match(/(?:^|\s)@([a-zA-Z0-9._-]*)$/);
    if (match) {
      const atOffset = before.lastIndexOf('@');
      setMentionState({ start: atOffset, query: match[1] });
      setMentionIdx(0);
    } else {
      setMentionState(null);
    }
  }

  function insertMention(member: MentionMember) {
    const el = ref.current;
    if (!mentionState || !el) return;
    const handle = toMentionHandle(member.name) || member.name.trim().split(/\s+/)[0].toLowerCase();
    const cursor = el.selectionStart;
    const insertion = `@${handle} `;
    const next = value.slice(0, mentionState.start) + insertion + value.slice(cursor);
    onChange(next);
    setMentionState(null);
    const nextCursor = mentionState.start + insertion.length;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  }

  function triggerMentionButton() {
    const el = ref.current;
    if (!el || !mentionables?.length) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const needsSpace = start > 0 && !/\s/.test(value[start - 1]);
    const prefix = needsSpace ? ' @' : '@';
    const next = value.slice(0, start) + prefix + value.slice(end);
    const nextCursor = start + prefix.length;
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
      detectMention(next, nextCursor);
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (!mentionState || filteredMentions.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setMentionIdx((i) => (i + 1) % filteredMentions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setMentionIdx((i) => (i - 1 + filteredMentions.length) % filteredMentions.length);
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      insertMention(filteredMentions[mentionIdx] || filteredMentions[0]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setMentionState(null);
    }
  }

  function wrap(before: string, after = before, fallback = 'text') {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = value.slice(start, end) || fallback;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    });
  }

  async function uploadImageToR2(file: File) {
    if (!workspaceId || !issueId) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      const res = await api<{ attachment: { id: string; filename: string } }>(
        `/api/workspaces/${workspaceId}/issues/${issueId}/attachments`,
        { method: 'POST', body: form }
      );
      const url = `/api/workspaces/${workspaceId}/attachments/${res.attachment.id}/download`;
      const md = `\n![${res.attachment.filename}](${url})\n`;
      onChange(value + md);
      onImageUploaded?.();
    } finally {
      setUploading(false);
    }
  }

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const imgItem = Array.from(e.clipboardData.items).find((it) => it.type.startsWith('image/'));
    if (imgItem && workspaceId && issueId) {
      e.preventDefault();
      const file = imgItem.getAsFile();
      if (file) uploadImageToR2(file);
    }
  }

  const toolBtn =
    'rencana-press grid h-8 w-8 sm:h-7 sm:w-7 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer';

  return (
    <div className="relative">
      {mentionState && filteredMentions.length > 0 && (
        <div className="rencana-popover-up-left absolute bottom-full left-0 z-40 mb-1.5 max-h-52 w-64 overflow-y-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl">
          <div className="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
            Mention member
          </div>
          {filteredMentions.map((m, idx) => (
            <button
              key={m.id}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                insertMention(m);
              }}
              className={`rencana-press flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                idx === mentionIdx ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)]' : 'text-[var(--text-body)] hover:bg-[var(--bg-subtle)]'
              }`}
            >
              <Avatar name={m.name} isAgent={Boolean(m.is_agent)} size={22} />
              <div className="min-w-0 flex-1">
                <div className="truncate font-semibold">{m.name}</div>
                <div className="font-mono-code truncate text-[10px] text-[var(--text-secondary)]">
                  @{toMentionHandle(m.name)}
                </div>
              </div>
              {Boolean(m.is_agent) && (
                <span className="rounded bg-[var(--avatar-agent-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--avatar-agent-fg)]">
                  AI
                </span>
              )}
            </button>
          ))}
        </div>
      )}

      <div className="overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] transition-[border-color,box-shadow] duration-150 focus-within:border-[var(--accent-primary)] focus-within:ring-2 focus-within:ring-[var(--accent-primary)]/12">
        <div className="flex flex-wrap items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-2.5 py-1.5">
          <button type="button" title="Bold" onClick={() => wrap('**', '**')} className={toolBtn}>
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Italic" onClick={() => wrap('*', '*')} className={toolBtn}>
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Code" onClick={() => wrap('`', '`')} className={toolBtn}>
            <Code className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Bullet list" onClick={() => wrap('\n- ', '', 'item')} className={toolBtn}>
            <List className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Link" onClick={() => wrap('[', '](https://)', 'link')} className={toolBtn}>
            <Link2 className="h-3.5 w-3.5" />
          </button>
          {mentionables && mentionables.length > 0 && (
            <button type="button" title="Mention member (@)" onClick={triggerMentionButton} className={toolBtn}>
              <AtSign className="h-3.5 w-3.5" />
            </button>
          )}
          {workspaceId && issueId && (
            <label title="Attach image (saved to R2)" className={toolBtn}>
              <ImagePlus className="h-3.5 w-3.5" />
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadImageToR2(f);
                  e.target.value = '';
                }}
              />
            </label>
          )}
          {uploading && <span className="ml-2 text-[11px] text-[var(--accent-primary-dark)]">Uploading image to R2...</span>}
        </div>

        <textarea
          ref={ref}
          rows={rows}
          value={value}
          onChange={(e) => {
            onChange(e.target.value);
            detectMention(e.target.value, e.target.selectionStart);
          }}
          onKeyDown={handleKeyDown}
          onClick={(e) => detectMention(value, e.currentTarget.selectionStart)}
          onBlur={() => setTimeout(() => setMentionState(null), 150)}
          onPaste={handlePaste}
          placeholder={placeholder}
          className="w-full resize-y bg-transparent px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
        />

        {footer && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-2">{footer}</div>}
      </div>
    </div>
  );
}
