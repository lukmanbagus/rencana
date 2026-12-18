import React, { useRef, useState } from 'react';
import { Bold, Code, ImagePlus, Italic, Link2, List } from 'lucide-react';
import { api } from '../lib/api';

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
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');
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
  footer,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
  rows?: number;
  workspaceId?: string;
  issueId?: string;
  onImageUploaded?: () => void;
  footer?: React.ReactNode;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [uploading, setUploading] = useState(false);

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
    'grid h-7 w-7 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] transition cursor-pointer';

  return (
    <div className="overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] focus-within:border-[var(--accent-primary)] transition">
      <div className="flex items-center gap-1 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-2.5 py-1.5">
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
        onChange={(e) => onChange(e.target.value)}
        onPaste={handlePaste}
        placeholder={placeholder}
        className="w-full resize-y bg-transparent px-3.5 py-2.5 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
      />

      {footer && <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-3 py-2">{footer}</div>}
    </div>
  );
}
