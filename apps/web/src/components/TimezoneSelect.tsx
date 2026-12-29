import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, LocateFixed, Search } from 'lucide-react';
import { detectLocalTimezone, getGlobalTimezones } from '../lib/timezones';
import { useI18n } from '../lib/i18n';

export function TimezoneSelect({
  value,
  onChange,
  id,
}: {
  value: string;
  onChange: (nextTimezone: string) => void;
  id?: string;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const allTimezones = useMemo(() => getGlobalTimezones(), []);
  const localTz = useMemo(() => detectLocalTimezone(), []);

  const selected = useMemo(
    () => allTimezones.find((tz) => tz.id === value) || { id: value || 'UTC', offset: 'UTC+00:00', city: value || 'UTC' },
    [allTimezones, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allTimezones;
    return allTimezones.filter((tz) => tz.searchText.includes(q));
  }, [allTimezones, query]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      popoverRef.current?.scrollIntoView({ block: 'nearest' });
    });
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [open]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (!open) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (filtered.length > 0) setActiveIdx((i) => (i + 1) % filtered.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (filtered.length > 0) setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
    } else if (e.key === 'Enter' && filtered[activeIdx]) {
      e.preventDefault();
      onChange(filtered[activeIdx].id);
      setOpen(false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  }

  return (
    <div ref={containerRef} className="relative" onKeyDown={handleKeyDown}>
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="rencana-input rencana-press flex w-full items-center justify-between gap-2 rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-left text-xs outline-none cursor-pointer"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
          <span className="font-mono-code truncate font-medium text-[var(--text-primary)]">{selected.id}</span>
          <span className="font-mono-code shrink-0 rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)]">
            {selected.offset}
          </span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)] transition-transform duration-150 ease-[var(--ease-out)] ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          ref={popoverRef}
          role="listbox"
          className="rencana-popover-down-left absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xl"
        >
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t('tz.searchPlaceholder')}
              className="min-w-0 flex-1 bg-transparent text-xs text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
            />
            {localTz && (
              <button
                type="button"
                title={localTz}
                onClick={() => {
                  onChange(localTz);
                  setOpen(false);
                }}
                className="rencana-press inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2 py-1 text-[10.5px] font-semibold text-[var(--accent-primary-dark)] hover:bg-[var(--bg-muted)] cursor-pointer"
              >
                <LocateFixed className="h-3 w-3" />
                {t('tz.useLocal')}
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto p-1.5">
            {filtered.length === 0 ? (
              <p className="py-6 text-center text-xs text-[var(--text-secondary)]">{t('tz.noMatch')}</p>
            ) : (
              filtered.slice(0, 120).map((tz, idx) => {
                const isSelected = tz.id === value;
                const isActive = idx === activeIdx;
                return (
                  <button
                    key={tz.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => {
                      onChange(tz.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs transition-colors duration-100 cursor-pointer ${
                      isActive ? 'bg-[var(--bg-subtle)]' : ''
                    } ${isSelected ? 'font-semibold text-[var(--accent-primary-dark)]' : 'text-[var(--text-body)]'}`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="font-mono-code shrink-0 text-[10.5px] text-[var(--text-secondary)]">
                        {tz.offset}
                      </span>
                      <span className="truncate">{tz.id}</span>
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
