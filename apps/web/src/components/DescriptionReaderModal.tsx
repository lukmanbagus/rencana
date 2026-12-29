import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Minus, Pause, Play, Plus, RotateCcw, X } from 'lucide-react';
import { useI18n } from '../lib/i18n';
import { RichTextViewer } from './RichText';

const BASE_PX_PER_SEC = 48; // 1.0x reading speed
const MIN_SPEED = 0.25;
const MAX_SPEED = 4;
const SPEED_PRESETS = [0.5, 1, 1.5, 2, 3] as const;

export function DescriptionReaderModal({
  open,
  onClose,
  issueKey,
  title,
  description,
}: {
  open: boolean;
  onClose: () => void;
  issueKey: string;
  title: string;
  description: string;
}) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement>(null);
  const floatScrollRef = useRef(0);
  const lastFrameRef = useRef<number | null>(null);
  const userInteractingRef = useRef(false);

  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [fontScale, setFontScale] = useState<'normal' | 'large'>('normal');
  const [progress, setProgress] = useState(0);
  const [atBottom, setAtBottom] = useState(false);
  const [canScroll, setCanScroll] = useState(true);

  const updateProgress = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (maxScroll <= 8) {
      setCanScroll(false);
      setProgress(1);
      setAtBottom(false);
      return;
    }
    setCanScroll(true);
    const pct = Math.min(1, Math.max(0, el.scrollTop / maxScroll));
    setProgress(pct);
    setAtBottom(el.scrollTop >= maxScroll - 2);
  }, []);

  // Re-measure when modal opens, text size changes, or inline images load
  useEffect(() => {
    if (!open) {
      setPlaying(false);
      return;
    }
    setPlaying(false);
    setAtBottom(false);
    setProgress(0);
    floatScrollRef.current = 0;
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el) {
        el.scrollTop = 0;
        updateProgress();
      }
    });
  }, [open, updateProgress]);

  useEffect(() => {
    if (!open) return;
    const el = scrollRef.current;
    if (!el) return;
    updateProgress();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateProgress);
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);
      return () => ro.disconnect();
    }
  }, [open, fontScale, description, updateProgress]);

  // Delta-time rAF smooth auto-slide loop with fractional pixel accumulation
  useEffect(() => {
    if (!open || !playing) {
      lastFrameRef.current = null;
      return;
    }

    let rafId = 0;
    const el = scrollRef.current;
    if (el) {
      floatScrollRef.current = el.scrollTop;
    }

    const tick = (now: number) => {
      const container = scrollRef.current;
      if (!container) return;

      if (lastFrameRef.current === null) {
        lastFrameRef.current = now;
      }
      const dtSec = Math.min(0.1, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      const maxScroll = Math.max(0, container.scrollHeight - container.clientHeight);
      if (maxScroll <= 1) {
        setPlaying(false);
        setAtBottom(true);
        setProgress(1);
        return;
      }

      if (!userInteractingRef.current) {
        floatScrollRef.current += BASE_PX_PER_SEC * speed * dtSec;
        if (floatScrollRef.current >= maxScroll) {
          floatScrollRef.current = maxScroll;
          container.scrollTop = maxScroll;
          setProgress(1);
          setAtBottom(true);
          setPlaying(false);
          return;
        }
        container.scrollTop = floatScrollRef.current;
        setProgress(floatScrollRef.current / maxScroll);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lastFrameRef.current = null;
    };
  }, [open, playing, speed]);

  const togglePlay = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
    if (!playing && maxScroll > 1 && el.scrollTop >= maxScroll - 2) {
      el.scrollTop = 0;
      floatScrollRef.current = 0;
      setAtBottom(false);
      setProgress(0);
    }
    setPlaying((p) => !p);
  }, [playing]);

  const scrollToTop = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setPlaying(false);
    floatScrollRef.current = 0;
    el.scrollTo({ top: 0, behavior: 'smooth' });
    setAtBottom(false);
  }, []);

  const stepSpeed = useCallback((delta: number) => {
    setSpeed((cur) => {
      const next = Math.round((cur + delta) * 4) / 4;
      return Math.min(MAX_SPEED, Math.max(MIN_SPEED, next));
    });
  }, []);

  // Keyboard shortcuts (instant, zero animation)
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.code === 'Space' && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowUp' || e.key === '+' || e.key === '=') {
        if (!(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          stepSpeed(0.25);
        }
      } else if (e.key === 'ArrowDown' || e.key === '-') {
        if (!(e.target instanceof HTMLInputElement)) {
          e.preventDefault();
          stepSpeed(-0.25);
        }
      } else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        scrollToTop();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose, togglePlay, stepSpeed, scrollToTop]);

  if (!open) return null;

  const pxPerSec = Math.round(BASE_PX_PER_SEC * speed);
  const progressPct = Math.round(progress * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${t('reader.title')} — ${title}`}
      className="rencana-backdrop-enter fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-2 backdrop-blur-[2px] sm:items-center sm:p-5"
      onClick={onClose}
    >
      <div
        className="rencana-modal-enter relative flex h-[88dvh] w-full max-w-[780px] flex-col overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl sm:h-[84dvh] sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top composite-only reading progress bar (GPU scaleX, zero layout shift) */}
        <div className="h-[2.5px] w-full bg-[var(--border-subtle)]">
          <div
            style={{ transform: `scaleX(${progress})`, transformOrigin: 'left center' }}
            className="h-full w-full bg-[var(--accent-vibrant)] will-change-transform"
          />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]">
              <BookOpen className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-mono-code text-[11px] font-medium text-[var(--text-secondary)]">{issueKey}</span>
                <span className="text-[11px] text-[var(--text-muted)]">·</span>
                <span className="tabular-nums text-[11px] font-medium text-[var(--text-secondary)]">
                  {atBottom ? t('reader.endReached') : `${progressPct}%`}
                </span>
              </div>
              <h2 className="truncate text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)]">{title}</h2>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {/* Comfortable text scale toggle */}
            <div
              role="group"
              aria-label={t('reader.textSize')}
              className="inline-flex items-center gap-0.5 rounded-full bg-[var(--bg-canvas)] p-0.5 ring-1 ring-[var(--border-default)]/60"
            >
              {([
                ['normal', 'A'],
                ['large', 'A+'],
              ] as const).map(([sz, lbl]) => {
                const active = fontScale === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFontScale(sz)}
                    className={`rencana-press rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-surface)] text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              aria-label="Close reading mode"
              onClick={onClose}
              className="rencana-press grid h-8 w-8 place-items-center rounded-full bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Reader Viewport */}
        <div
          ref={scrollRef}
          onScroll={() => {
            if (scrollRef.current && !playing) {
              floatScrollRef.current = scrollRef.current.scrollTop;
            }
            updateProgress();
          }}
          onWheel={() => {
            // Yield immediately when user manually scrolls with wheel/trackpad
            if (playing) setPlaying(false);
          }}
          onTouchStart={() => {
            userInteractingRef.current = true;
            if (playing) setPlaying(false);
          }}
          onTouchEnd={() => {
            userInteractingRef.current = false;
            if (scrollRef.current) floatScrollRef.current = scrollRef.current.scrollTop;
          }}
          className="flex-1 overflow-y-auto px-5 py-7 sm:px-10 sm:py-9"
        >
          <article
            className={`mx-auto max-w-[65ch] ${
              fontScale === 'large'
                ? '[&>div]:text-[16.5px] [&>div]:leading-8'
                : '[&>div]:text-[15px] [&>div]:leading-7'
            }`}
          >
            <h1 className="mb-5 text-xl font-semibold leading-snug tracking-[-0.015em] text-[var(--text-primary)] sm:text-2xl">
              {title}
            </h1>
            <RichTextViewer content={description} />
            {/* Bottom breathing room so final paragraph glides comfortably into view */}
            <div className="h-24" aria-hidden="true" />
          </article>
        </div>

        {/* Bottom Auto-Slide Control Dock */}
        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/90 px-4 py-3 backdrop-blur-xs sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Play / Pause & Restart */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={!canScroll}
                onClick={togglePlay}
                className="rencana-press inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:brightness-[1.06] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                <span>{playing ? t('reader.pause') : atBottom ? t('reader.restart') : t('reader.play')}</span>
              </button>

              <button
                type="button"
                title={t('reader.backToTop')}
                aria-label={t('reader.backToTop')}
                onClick={scrollToTop}
                className="rencana-press grid h-8 w-8 place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Speed Presets + Fine Slider */}
            <div className="flex flex-1 flex-wrap items-center justify-end gap-2.5 sm:flex-nowrap">
              <div className="flex items-center gap-0.5 rounded-full bg-[var(--bg-canvas)] p-0.5 ring-1 ring-[var(--border-default)]/60">
                {SPEED_PRESETS.map((sp) => {
                  const active = Math.abs(speed - sp) < 0.01;
                  return (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`rencana-press tabular-nums rounded-full px-2 py-1 text-[11px] font-semibold cursor-pointer ${
                        active
                          ? 'bg-[var(--bg-surface)] text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {sp}×
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Decrease speed"
                  onClick={() => stepSpeed(-0.25)}
                  disabled={speed <= MIN_SPEED}
                  className="rencana-press grid h-6 w-6 place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <Minus className="h-3 w-3" />
                </button>
                <input
                  type="range"
                  aria-label={t('reader.speed')}
                  min={MIN_SPEED}
                  max={MAX_SPEED}
                  step={0.25}
                  value={speed}
                  onChange={(e) => setSpeed(Number(e.target.value))}
                  className="h-1.5 w-20 cursor-pointer accent-[var(--accent-primary)] sm:w-24"
                />
                <button
                  type="button"
                  aria-label="Increase speed"
                  onClick={() => stepSpeed(0.25)}
                  disabled={speed >= MAX_SPEED}
                  className="rencana-press grid h-6 w-6 place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
                <span className="font-mono-code tabular-nums w-[74px] text-right text-[11px] font-medium text-[var(--text-secondary)]">
                  {speed.toFixed(2).replace(/\.00$/, '.0')}× · {pxPerSec}px
                </span>
              </div>
            </div>
          </div>

          <div className="mt-2 hidden text-right text-[10.5px] text-[var(--text-muted)] sm:block">
            {t('reader.shortcutHint')}
          </div>
        </div>
      </div>
    </div>
  );
}
