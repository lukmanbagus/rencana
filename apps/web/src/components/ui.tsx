import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { initials } from '../lib/api';

export function Avatar({
  name,
  isAgent = false,
  size = 24,
  avatarUrl,
}: {
  name?: string | null;
  isAgent?: boolean;
  size?: number;
  avatarUrl?: string | null;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (avatarUrl && !imgFailed) {
    return (
      <img
        src={avatarUrl}
        alt={name || ''}
        title={isAgent ? `${name || 'Agent'} (AI Agent)` : name || ''}
        onError={() => setImgFailed(true)}
        style={{
          width: size,
          height: size,
          borderRadius: isAgent ? 10 : 999,
        }}
        className="inline-block shrink-0 object-cover ring-1 ring-black/6 dark:ring-white/10 select-none"
      />
    );
  }

  return (
    <span
      title={isAgent ? `${name || 'Agent'} (AI Agent)` : name || ''}
      style={{
        width: size,
        height: size,
        background: isAgent ? 'var(--avatar-agent-bg)' : 'var(--avatar-human-bg)',
        color: isAgent ? 'var(--avatar-agent-fg)' : 'var(--avatar-human-fg)',
        borderRadius: isAgent ? 10 : 999,
        fontSize: size <= 24 ? 10 : 12,
      }}
      className="inline-grid shrink-0 place-items-center font-semibold ring-1 ring-black/5 dark:ring-white/10 select-none"
    >
      {initials(name)}
    </span>
  );
}

export function StateDot({ category, color, size = 14 }: { category: string; color: string; size?: number }) {
  if (category === 'completed') {
    return (
      <span
        style={{ width: size, height: size, background: color }}
        className="inline-grid shrink-0 place-items-center rounded-full text-[9px] font-bold text-white"
      >
        ✓
      </span>
    );
  }
  if (category === 'canceled') {
    return (
      <span
        style={{ width: size, height: size, borderColor: color, color }}
        className="inline-grid shrink-0 place-items-center rounded-full border-2 text-[10px] font-bold leading-none"
      >
        ×
      </span>
    );
  }
  if (category === 'backlog') {
    return (
      <span
        style={{ width: size, height: size, borderColor: color }}
        className="inline-block shrink-0 rounded-full border-2 border-dashed"
      />
    );
  }
  if (category === 'started') {
    return (
      <span
        style={{
          width: size,
          height: size,
          borderColor: color,
          background: `linear-gradient(90deg, ${color} 50%, transparent 50%)`,
        }}
        className="inline-block shrink-0 rounded-full border-2"
      />
    );
  }
  return <span style={{ width: size, height: size, borderColor: color }} className="inline-block shrink-0 rounded-full border-2" />;
}

export function Chip({
  children,
  dotColor,
  dark = false,
  className = '',
}: {
  children: React.ReactNode;
  dotColor?: string;
  dark?: boolean;
  className?: string;
}) {
  return (
    <span
      style={
        dark
          ? { background: 'var(--avatar-agent-bg)', color: 'var(--avatar-agent-fg)' }
          : { background: 'var(--bg-canvas)', color: 'var(--text-body)' }
      }
      className={`tabular-nums inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium leading-5 ${className}`}
    >
      {dotColor && <span style={{ background: dotColor }} className="h-1.5 w-1.5 shrink-0 rounded-full" />}
      {children}
    </span>
  );
}

export function Button({
  children,
  variant = 'secondary',
  className = '',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  const base =
    'rencana-press inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium cursor-pointer select-none disabled:opacity-50 disabled:cursor-not-allowed';
  const styles =
    variant === 'primary'
      ? 'bg-[var(--accent-primary)] text-white font-semibold shadow-xs hover:brightness-[1.06]'
      : variant === 'danger'
        ? 'bg-red-600 text-white font-semibold shadow-xs hover:bg-red-700'
        : variant === 'ghost'
          ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)]'
          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)] hover:border-[var(--text-muted)]/60';
  return (
    <button className={`${base} ${styles} ${className}`} {...props}>
      {children}
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  widthClass = 'max-w-[640px]',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  widthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="rencana-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-2 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className={`rencana-modal-enter max-h-[90dvh] w-full ${widthClass} overflow-y-auto rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-2xl sm:rounded-[24px] sm:p-6`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            {subtitle && (
              <div className="mb-0.5 truncate text-xs font-medium text-[var(--text-secondary)]">{subtitle}</div>
            )}
            <h2 className="text-lg font-semibold tracking-[-0.01em] text-[var(--text-primary)]">{title}</h2>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="rencana-press grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer sm:h-8 sm:w-8"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
