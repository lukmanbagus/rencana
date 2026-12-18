import React from 'react';
import { X } from 'lucide-react';
import { initials } from '../lib/api';

export function Avatar({
  name,
  isAgent = false,
  size = 24,
}: {
  name?: string | null;
  isAgent?: boolean;
  size?: number;
}) {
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
      className="inline-grid shrink-0 place-items-center font-semibold select-none"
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
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}
    >
      {dotColor && <span style={{ background: dotColor }} className="h-2 w-2 rounded-full" />}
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
    'inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-medium transition-all duration-150 active:scale-[0.98] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed';
  const styles =
    variant === 'primary'
      ? 'bg-[var(--accent-primary)] text-white font-semibold hover:opacity-95'
      : variant === 'danger'
        ? 'bg-red-600 text-white font-semibold hover:bg-red-700'
        : variant === 'ghost'
          ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
          : 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-default)] hover:bg-[var(--bg-subtle)]';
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
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className={`rencana-modal-enter w-full ${widthClass} rounded-[24px] bg-[var(--bg-surface)] border border-[var(--border-default)] p-6 shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            {subtitle && <div className="text-xs font-semibold text-[var(--text-secondary)]">{subtitle}</div>}
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">{title}</h2>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-full bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
