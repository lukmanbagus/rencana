import React, { useEffect, useState } from 'react';
import { PRIORITY_META, type Priority } from '@rencana/shared';
import { Calendar as CalendarIcon, ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { avatarUrlFor, formatShortDate } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Avatar, Button, Chip, Modal, StateDot } from './ui';
import { RichTextEditor } from './RichText';
import { AiDescriptionGenerator } from './AiDescriptionGenerator';

export interface StateItem {
  id: string;
  name: string;
  category: string;
  color: string;
}

export interface IssueItem {
  id: string;
  issue_key: string;
  title: string;
  description: string;
  state_id: string;
  state_name: string;
  state_category: string;
  state_color: string;
  priority: Priority;
  type: string;
  assignee_id: string | null;
  assignee_name: string | null;
  assignee_is_agent: number | null;
  assignee_avatar_key?: string | null;
  delegate_id: string | null;
  delegate_name: string | null;
  start_date: number | null;
  due_date: number | null;
  position: number;
  labels: Array<{ id: string; name: string; color: string }>;
}

export interface MemberItem {
  id: string;
  name: string;
  email: string;
  role: string;
  is_agent: number;
  avatar_key?: string | null;
  timezone: string;
  joined_at: number;
}

function isOverdue(dueDate?: number | null, stateCategory?: string): boolean {
  if (!dueDate || stateCategory === 'completed' || stateCategory === 'canceled') return false;
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  return dueDate < startOfToday.getTime();
}

// --- S07 Kanban Board (with HTML5 Drag & Drop + Optimistic Update) ---

export function KanbanView({
  states,
  issues,
  onSelectIssue,
  onMoveIssue,
  onQuickCreate,
}: {
  states: StateItem[];
  issues: IssueItem[];
  onSelectIssue: (id: string) => void;
  onMoveIssue: (
    issueId: string,
    newStateId: string,
    newPosition: number,
    rebalance?: Array<{ id: string; position: number }>
  ) => void;
  onQuickCreate: (stateId: string) => void;
}) {
  const { t } = useI18n();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    stateId: string;
    targetIssueId?: string;
    placement?: 'before' | 'after';
  } | null>(null);

  const visibleStates = states.filter((s) => s.category !== 'canceled');

  function handleDrop(
    dragId: string,
    targetStateId: string,
    targetIssueId?: string,
    placement?: 'before' | 'after'
  ) {
    const dragged = issues.find((i) => i.id === dragId);
    if (!dragged) return;

    const colIssues = issues
      .filter((i) => i.state_id === targetStateId)
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
    const siblings = colIssues.filter((i) => i.id !== dragId);

    let insertIdx = siblings.length;
    if (targetIssueId) {
      const idx = siblings.findIndex((i) => i.id === targetIssueId);
      if (idx !== -1) {
        insertIdx = placement === 'before' ? idx : idx + 1;
      }
    }

    if (dragged.state_id === targetStateId) {
      const oldIdx = colIssues.findIndex((i) => i.id === dragId);
      if (oldIdx === insertIdx) return;
    }

    let newPosition: number;
    let rebalance: Array<{ id: string; position: number }> | undefined;

    if (siblings.length === 0) {
      newPosition = Date.now();
    } else if (insertIdx === 0) {
      newPosition = (siblings[0].position ?? 0) - 1000;
    } else if (insertIdx >= siblings.length) {
      newPosition = (siblings[siblings.length - 1].position ?? 0) + 1000;
    } else {
      const prevPos = siblings[insertIdx - 1].position ?? 0;
      const nextPos = siblings[insertIdx].position ?? 0;
      if (nextPos - prevPos > 1e-6) {
        newPosition = (prevPos + nextPos) / 2;
      } else {
        const ordered = [...siblings.slice(0, insertIdx), dragged, ...siblings.slice(insertIdx)];
        newPosition = (insertIdx + 1) * 1000;
        rebalance = ordered
          .map((item, idx) => ({ id: item.id, position: (idx + 1) * 1000 }))
          .filter((item) => item.id !== dragId);
      }
    }

    onMoveIssue(dragId, targetStateId, newPosition, rebalance);
  }

  return (
    <div className="rencana-view-enter flex flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-4 pt-3 sm:gap-3.5 sm:px-6 sm:pb-6 sm:pt-4 md:snap-none">
      {visibleStates.map((st) => {
        const colIssues = issues
          .filter((i) => i.state_id === st.id)
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
        const isColOver = dropTarget?.stateId === st.id;
        return (
          <div
            key={st.id}
            onDragOver={(e) => {
              e.preventDefault();
              if (!dropTarget || dropTarget.stateId !== st.id) {
                setDropTarget({ stateId: st.id });
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDropTarget((cur) => (cur?.stateId === st.id ? null : cur));
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              const id = e.dataTransfer.getData('text/plain') || draggingId;
              const target = dropTarget?.stateId === st.id ? dropTarget : { stateId: st.id };
              setDraggingId(null);
              setDropTarget(null);
              if (id) handleDrop(id, st.id, target.targetIssueId, target.placement);
            }}
            className={`flex w-[84vw] max-w-[310px] shrink-0 snap-center flex-col gap-2.5 rounded-[22px] bg-[var(--bg-subtle)] p-3 transition-[box-shadow,background-color] duration-150 sm:w-[296px] sm:rounded-[24px] sm:p-3.5 xl:min-w-[276px] xl:flex-1 xl:max-w-[350px] ${
              isColOver ? 'ring-2 ring-[var(--accent-soft)] bg-[var(--accent-primary)]/[0.03]' : 'ring-1 ring-[var(--border-subtle)]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 px-1 pb-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <StateDot category={st.category} color={st.color} />
                <span className="truncate text-[13.5px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  {st.name}
                </span>
                <span className="tabular-nums rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                  {colIssues.length}
                </span>
              </div>
              {st.category !== 'completed' && (
                <button
                  type="button"
                  title={`Add work item to ${st.name}`}
                  aria-label={`Add work item to ${st.name}`}
                  onClick={() => onQuickCreate(st.id)}
                  className="rencana-press grid h-7 w-7 shrink-0 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5">
              {colIssues.length === 0 && (
                <div
                  className={`flex min-h-[76px] items-center justify-center rounded-[16px] border border-dashed text-xs transition-colors duration-150 ${
                    isColOver
                      ? 'border-[var(--accent-primary)]/60 bg-[var(--accent-primary)]/[0.04] text-[var(--accent-primary-dark)]'
                      : 'border-[var(--border-default)] text-[var(--text-muted)]'
                  }`}
                >
                  {isColOver ? t('board.dropToMove') : t('board.noWorkItems')}
                </div>
              )}

              {colIssues.map((iss) => {
                const pmeta = PRIORITY_META[iss.priority] || PRIORITY_META.none;
                const overdue = isOverdue(iss.due_date, iss.state_category);
                const isDrag = draggingId === iss.id;
                const showBefore =
                  dropTarget?.stateId === st.id &&
                  dropTarget.targetIssueId === iss.id &&
                  dropTarget.placement === 'before' &&
                  draggingId !== iss.id;
                const showAfter =
                  dropTarget?.stateId === st.id &&
                  dropTarget.targetIssueId === iss.id &&
                  dropTarget.placement === 'after' &&
                  draggingId !== iss.id;

                return (
                  <div key={iss.id} className="relative">
                    {showBefore && (
                      <div className="pointer-events-none absolute -top-1.5 left-1 right-1 z-10 flex items-center">
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
                        <span className="h-0.5 flex-1 bg-[var(--accent-primary)]" />
                      </div>
                    )}
                    <div
                      draggable
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectIssue(iss.id);
                        }
                      }}
                      onDragStart={(e) => {
                        setDraggingId(iss.id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', iss.id);
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (draggingId === iss.id) return;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const placement: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        setDropTarget((cur) =>
                          cur?.stateId === st.id &&
                          cur.targetIssueId === iss.id &&
                          cur.placement === placement
                            ? cur
                            : { stateId: st.id, targetIssueId: iss.id, placement }
                        );
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const id = e.dataTransfer.getData('text/plain') || draggingId;
                        const rect = e.currentTarget.getBoundingClientRect();
                        const placement: 'before' | 'after' =
                          e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
                        setDraggingId(null);
                        setDropTarget(null);
                        if (id) handleDrop(id, st.id, iss.id, placement);
                      }}
                      onDragEnd={() => {
                        setDraggingId(null);
                        setDropTarget(null);
                      }}
                      onClick={() => onSelectIssue(iss.id)}
                      className={`cursor-pointer rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 ${
                        isDrag
                          ? 'rencana-drag-shadow opacity-60 rotate-[1.2deg]'
                          : 'rencana-card-shadow hover:border-[var(--border-default)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-code text-[11px] font-medium text-[var(--text-secondary)]">
                          {iss.issue_key}
                        </span>
                        <div className="flex items-center gap-1">
                          {iss.delegate_name && <Avatar name={iss.delegate_name} isAgent size={21} />}
                          {iss.assignee_name && (
                            <Avatar
                              name={iss.assignee_name}
                              isAgent={Boolean(iss.assignee_is_agent)}
                              avatarUrl={avatarUrlFor(iss.assignee_id, iss.assignee_avatar_key)}
                              size={23}
                            />
                          )}
                        </div>
                      </div>
                      <div className="mt-2 line-clamp-3 text-[13.5px] font-semibold leading-snug text-[var(--text-primary)]">
                        {iss.title}
                      </div>
                      {(iss.priority !== 'none' || iss.labels.length > 0 || iss.due_date) && (
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {iss.priority !== 'none' && <Chip dotColor={pmeta.color}>{pmeta.label}</Chip>}
                          {iss.labels.slice(0, 2).map((l) => (
                            <Chip key={l.id}>{l.name}</Chip>
                          ))}
                          {iss.due_date && (
                            <span
                              className={`tabular-nums ml-auto text-[11px] ${
                                overdue
                                  ? 'font-semibold text-red-600 dark:text-red-400'
                                  : 'font-medium text-[var(--text-secondary)]'
                              }`}
                            >
                              {formatShortDate(iss.due_date)}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {showAfter && (
                      <div className="pointer-events-none absolute -bottom-1.5 left-1 right-1 z-10 flex items-center">
                        <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)]" />
                        <span className="h-0.5 flex-1 bg-[var(--accent-primary)]" />
                      </div>
                    )}
                  </div>
                );
              })}

              {st.category !== 'completed' && (
                <button
                  type="button"
                  onClick={() => onQuickCreate(st.id)}
                  className="rencana-press inline-flex items-center gap-1.5 rounded-[12px] px-2.5 py-2 text-left text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> {t('board.addWorkItem')}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// --- S08 Table Board (with Sticky Header, Collapsible Groups & Inline Edit) ---

export function TableView({
  states,
  issues,
  onSelectIssue,
  onUpdateIssue,
  onQuickCreate,
}: {
  states: StateItem[];
  issues: IssueItem[];
  onSelectIssue: (id: string) => void;
  onUpdateIssue: (issueId: string, patch: Record<string, unknown>) => void;
  onQuickCreate: (stateId: string) => void;
}) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const visibleStates = states.filter((s) => s.category !== 'canceled');

  return (
    <div className="rencana-view-enter flex-1 overflow-auto px-3 pb-6 pt-3 sm:px-6 sm:pt-4">
      <div className="min-w-[840px]">
        <div className="sticky top-0 z-10 grid grid-cols-[88px_1fr_132px_132px_92px_92px_148px] items-center rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/95 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)] backdrop-blur-xs">
          <span>{t('table.id')}</span>
          <span>{t('table.title')}</span>
          <span>{t('table.priority')}</span>
          <span>{t('table.labels')}</span>
          <span>{t('table.start')}</span>
          <span>{t('table.due')}</span>
          <span>{t('table.assignee')}</span>
        </div>

        <div className="mt-3.5 space-y-4">
          {visibleStates.map((st) => {
            const rows = issues.filter((i) => i.state_id === st.id);
            const isCollapsed = Boolean(collapsed[st.id]);
            return (
              <div
                key={st.id}
                className="overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)]"
              >
                <div className="flex items-center justify-between bg-[var(--bg-subtle)]/80 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => setCollapsed((cur) => ({ ...cur, [st.id]: !cur[st.id] }))}
                    className="rencana-press flex items-center gap-2 text-[13px] font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    <ChevronDown
                      className={`h-3.5 w-3.5 text-[var(--text-secondary)] transition-transform duration-150 ease-[var(--ease-out)] ${
                        isCollapsed ? '-rotate-90' : ''
                      }`}
                    />
                    <StateDot category={st.category} color={st.color} />
                    <span>{st.name}</span>
                    <span className="tabular-nums rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                      {rows.length}
                    </span>
                  </button>
                  {st.category !== 'completed' && (
                    <button
                      type="button"
                      onClick={() => onQuickCreate(st.id)}
                      className="rencana-press inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" /> Add
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {rows.length === 0 ? (
                      <div className="px-4 py-4 text-xs text-[var(--text-muted)]">No work items in {st.name}.</div>
                    ) : (
                      rows.map((iss) => {
                        const pmeta = PRIORITY_META[iss.priority] || PRIORITY_META.none;
                        const overdue = isOverdue(iss.due_date, iss.state_category);
                        return (
                          <div
                            key={iss.id}
                            className="grid grid-cols-[88px_1fr_132px_132px_92px_92px_148px] items-center px-4 py-2.5 transition-colors duration-150 hover:bg-[var(--bg-subtle)]/65"
                          >
                            <span className="font-mono-code text-xs text-[var(--text-secondary)]">{iss.issue_key}</span>
                            <button
                              type="button"
                              onClick={() => onSelectIssue(iss.id)}
                              className="truncate pr-4 text-left text-[13.5px] font-medium text-[var(--text-primary)] transition-colors duration-150 hover:text-[var(--accent-primary)] cursor-pointer"
                            >
                              {iss.title}
                            </button>
                            <div>
                              <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-canvas)] pl-2.5 pr-2 py-0.5">
                                <span
                                  style={{ background: pmeta.color }}
                                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                                />
                                <select
                                  aria-label={`Priority for ${iss.issue_key}`}
                                  value={iss.priority}
                                  onChange={(e) => onUpdateIssue(iss.id, { priority: e.target.value })}
                                  className="bg-transparent text-xs font-medium text-[var(--text-body)] outline-none cursor-pointer"
                                >
                                  {Object.entries(PRIORITY_META).map(([k, v]) => (
                                    <option key={k} value={k}>
                                      {v.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            </div>
                            <div className="flex gap-1 overflow-hidden pr-2">
                              {iss.labels.slice(0, 1).map((l) => (
                                <Chip key={l.id}>{l.name}</Chip>
                              ))}
                            </div>
                            <span className="tabular-nums text-xs text-[var(--text-secondary)]">
                              {formatShortDate(iss.start_date)}
                            </span>
                            <span
                              className={`tabular-nums text-xs ${
                                overdue ? 'font-semibold text-red-600 dark:text-red-400' : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {formatShortDate(iss.due_date)}
                            </span>
                            <div className="flex min-w-0 items-center gap-2">
                              {iss.assignee_name ? (
                                <>
                                  <Avatar
                                    name={iss.assignee_name}
                                    isAgent={Boolean(iss.assignee_is_agent)}
                                    avatarUrl={avatarUrlFor(iss.assignee_id, iss.assignee_avatar_key)}
                                    size={22}
                                  />
                                  <span className="truncate text-xs font-medium text-[var(--text-body)]">
                                    {iss.assignee_name}
                                  </span>
                                </>
                              ) : (
                                <span className="text-xs text-[var(--text-muted)]">Unassigned</span>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// --- S09 Timeline (Synchronized Gantt with Date Axis) ---

export function TimelineView({
  issues,
  onSelectIssue,
}: {
  issues: IssueItem[];
  onSelectIssue: (id: string) => void;
}) {
  const [scale, setScale] = useState<'Week' | 'Month' | 'Quarter'>('Month');
  const scheduled = issues.filter((i) => i.start_date || i.due_date);
  const unscheduled = issues.filter((i) => !i.start_date && !i.due_date);

  const now = Date.now();
  const dayMs = 86_400_000;
  const spanDays = scale === 'Week' ? 14 : scale === 'Month' ? 35 : 90;
  const originMs = now - Math.floor(spanDays * 0.25) * dayMs;
  const totalMs = spanDays * dayMs;
  const todayPct = ((now - originMs) / totalMs) * 100;

  const tickCount = scale === 'Week' ? 7 : scale === 'Month' ? 5 : 6;
  const ticks = Array.from({ length: tickCount }, (_, idx) => {
    const ratio = idx / tickCount;
    const ts = originMs + ratio * totalMs;
    return {
      pct: ratio * 100,
      label: new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    };
  });

  return (
    <div className="rencana-view-enter flex flex-1 flex-col gap-4 overflow-auto px-3 pb-6 pt-3 sm:px-6 sm:pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">
            {new Date(originMs).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </span>
          <span className="tabular-nums rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {scheduled.length} scheduled
          </span>
        </div>
        <div className="flex gap-0.5 rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50">
          {(['Week', 'Month', 'Quarter'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScale(sc)}
              className={`rencana-press rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                scale === sc
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {sc}
            </button>
          ))}
        </div>
      </div>

      {/* Synchronized Split Gantt Table */}
      <div className="overflow-x-auto rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="min-w-[700px]">
          {/* Shared Sticky Header */}
          <div className="grid grid-cols-[230px_1fr] border-b border-[var(--border-default)] bg-[var(--bg-subtle)]/90 sm:grid-cols-[270px_1fr]">
            <div className="border-r border-[var(--border-default)] px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
              Work item
            </div>
            <div className="relative h-9">
              {ticks.map((t, i) => (
                <div
                  key={i}
                  style={{ left: `${t.pct}%` }}
                  className="tabular-nums absolute top-0 bottom-0 flex items-center border-l border-[var(--border-subtle)] pl-2 text-[11px] font-medium text-[var(--text-secondary)]"
                >
                  {t.label}
                </div>
              ))}
              <div
                style={{ left: `${todayPct}%` }}
                className="pointer-events-none absolute top-1.5 z-10 -translate-x-1/2 rounded-full bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-semibold text-white shadow-2xs"
              >
                Today
              </div>
            </div>
          </div>

          {/* Synchronized Issue Rows */}
          {scheduled.length === 0 ? (
            <div className="py-14 text-center text-xs text-[var(--text-secondary)]">
              Add start or due dates to work items to visualize them on the timeline.
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {scheduled.map((iss) => {
                const s = iss.start_date || (iss.due_date ? iss.due_date - 3 * dayMs : now);
                const e = iss.due_date || s + 4 * dayMs;
                const rawLeft = ((s - originMs) / totalMs) * 100;
                const leftPct = Math.max(1, Math.min(86, rawLeft));
                const rawWidth = ((Math.max(e, s + dayMs) - s) / totalMs) * 100;
                const widthPct = Math.max(11, Math.min(98 - leftPct, rawWidth));
                return (
                  <div
                    key={iss.id}
                    className="grid grid-cols-[230px_1fr] items-center transition-colors duration-150 hover:bg-[var(--bg-subtle)]/50 sm:grid-cols-[270px_1fr]"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectIssue(iss.id)}
                      className="flex h-12 min-w-0 items-center gap-2 border-r border-[var(--border-subtle)] px-4 text-left cursor-pointer"
                    >
                      <StateDot category={iss.state_category} color={iss.state_color} size={12} />
                      <span className="font-mono-code shrink-0 text-[11px] text-[var(--text-secondary)]">
                        {iss.issue_key}
                      </span>
                      <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">{iss.title}</span>
                    </button>

                    <div className="relative h-12">
                      {/* Background Grid Ticks */}
                      {ticks.map((t, i) => (
                        <div
                          key={i}
                          style={{ left: `${t.pct}%` }}
                          className="pointer-events-none absolute inset-y-0 border-l border-[var(--border-subtle)]/70"
                        />
                      ))}
                      {/* Today Vertical Line */}
                      <div
                        style={{ left: `${todayPct}%` }}
                        className="pointer-events-none absolute inset-y-0 z-10 w-[1.5px] bg-[var(--accent-primary)]/70"
                      />
                      {/* Gantt Bar */}
                      <button
                        type="button"
                        title={`${iss.issue_key} · ${iss.title} (${formatShortDate(s)} → ${formatShortDate(e)})`}
                        onClick={() => onSelectIssue(iss.id)}
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          background: iss.state_color || '#6B7280',
                        }}
                        className="rencana-press absolute top-2.5 z-10 flex h-7 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-white shadow-xs hover:brightness-105 cursor-pointer"
                      >
                        <span className="truncate">
                          {iss.issue_key} · {iss.title}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* No due date tray */}
      {unscheduled.length > 0 && (
        <div className="rounded-[20px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
            <span>Unscheduled</span>
            <span className="tabular-nums rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
              {unscheduled.length}
            </span>
          </div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {unscheduled.slice(0, 9).map((iss) => (
              <button
                key={iss.id}
                type="button"
                onClick={() => onSelectIssue(iss.id)}
                className="rencana-card-shadow flex items-center gap-2.5 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left hover:border-[var(--border-default)] cursor-pointer"
              >
                <StateDot category={iss.state_category} color={iss.state_color} size={12} />
                <div className="min-w-0 flex-1">
                  <div className="font-mono-code text-[11px] text-[var(--text-secondary)]">{iss.issue_key}</div>
                  <div className="truncate text-[13px] font-semibold text-[var(--text-primary)]">{iss.title}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// --- S10 Calendar View (True Weekday Grid + Month Navigation) ---

export function CalendarView({
  issues,
  onSelectIssue,
}: {
  issues: IssueItem[];
  onSelectIssue: (id: string) => void;
}) {
  const today = new Date();
  const [viewDate, setViewDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1));

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Monday-first offset (Mon=0 ... Sun=6)
  const leadingEmpty = (new Date(year, month, 1).getDay() + 6) % 7;
  const totalCells = Math.ceil((leadingEmpty + daysInMonth) / 7) * 7;
  const trailingEmpty = totalCells - leadingEmpty - daysInMonth;

  const isCurrentMonth = year === today.getFullYear() && month === today.getMonth();
  const unscheduled = issues.filter((i) => !i.due_date && !i.start_date);

  const byDay = new Map<number, IssueItem[]>();
  for (const iss of issues) {
    const dt = iss.due_date || iss.start_date;
    if (!dt) continue;
    const d = new Date(dt);
    if (d.getMonth() === month && d.getFullYear() === year) {
      const list = byDay.get(d.getDate()) || [];
      list.push(iss);
      byDay.set(d.getDate(), list);
    }
  }

  return (
    <div className="rencana-view-enter grid flex-1 grid-cols-1 gap-4 overflow-auto px-3 pb-6 pt-3 sm:px-6 sm:pt-4 lg:grid-cols-[1fr_276px]">
      <div className="flex flex-col overflow-hidden rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-[var(--accent-vibrant)]" />
            <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
              {viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
            </h3>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => setViewDate(new Date(year, month - 1, 1))}
              className="rencana-press grid h-8 w-8 place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewDate(new Date(today.getFullYear(), today.getMonth(), 1))}
              className="rencana-press rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => setViewDate(new Date(year, month + 1, 1))}
              className="rencana-press grid h-8 w-8 place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-x-auto">
          <div className="min-w-[580px]">
            <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="px-2.5 py-2">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: leadingEmpty }, (_, i) => (
                <div
                  key={`lead-${i}`}
                  className="min-h-[96px] border-b border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 sm:min-h-[110px]"
                />
              ))}

              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                const isToday = isCurrentMonth && day === today.getDate();
                const dayIssues = byDay.get(day) || [];
                return (
                  <div
                    key={day}
                    className={`min-h-[96px] border-b border-r border-[var(--border-subtle)] p-2 sm:min-h-[110px] ${
                      isToday ? 'bg-[var(--accent-primary)]/[0.045]' : ''
                    }`}
                  >
                    <span
                      className={`tabular-nums inline-grid h-6 w-6 place-items-center rounded-full text-xs ${
                        isToday
                          ? 'bg-[var(--accent-primary)] font-semibold text-white'
                          : 'font-medium text-[var(--text-secondary)]'
                      }`}
                    >
                      {day}
                    </span>
                    <div className="mt-1.5 space-y-1">
                      {dayIssues.slice(0, 3).map((iss) => (
                        <button
                          key={iss.id}
                          type="button"
                          title={`${iss.issue_key} · ${iss.title}`}
                          onClick={() => onSelectIssue(iss.id)}
                          className="rencana-press flex w-full items-center gap-1.5 rounded-[8px] bg-[var(--bg-canvas)] px-2 py-1 text-left text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-muted)] cursor-pointer"
                        >
                          <span style={{ background: iss.state_color }} className="h-2 w-2 shrink-0 rounded-full" />
                          <span className="truncate">{iss.title}</span>
                        </button>
                      ))}
                      {dayIssues.length > 3 && (
                        <div className="tabular-nums px-1.5 text-[10px] font-medium text-[var(--text-secondary)]">
                          +{dayIssues.length - 3} more
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {Array.from({ length: trailingEmpty }, (_, i) => (
                <div
                  key={`trail-${i}`}
                  className="min-h-[96px] border-b border-r border-[var(--border-subtle)] bg-[var(--bg-subtle)]/35 sm:min-h-[110px]"
                />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="flex h-fit max-h-full flex-col rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-[13.5px] font-semibold text-[var(--text-primary)]">No due date</span>
          <span className="tabular-nums rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            {unscheduled.length}
          </span>
        </div>
        {unscheduled.length === 0 ? (
          <p className="py-6 text-center text-xs text-[var(--text-muted)]">All work items are scheduled.</p>
        ) : (
          <div className="space-y-2 overflow-y-auto pr-0.5">
            {unscheduled.map((iss) => (
              <button
                key={iss.id}
                type="button"
                onClick={() => onSelectIssue(iss.id)}
                className="rencana-card-shadow w-full rounded-[15px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-left hover:border-[var(--border-default)] cursor-pointer"
              >
                <div className="flex items-center gap-1.5">
                  <StateDot category={iss.state_category} color={iss.state_color} size={11} />
                  <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">{iss.issue_key}</span>
                </div>
                <div className="mt-1 line-clamp-2 text-[13px] font-semibold leading-snug text-[var(--text-primary)]">
                  {iss.title}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// --- S12 Create Issue Modal ---

export function CreateIssueModal({
  open,
  onClose,
  workspaceId,
  projectName,
  states,
  members,
  defaultStateId,
  onOpenAgents,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  projectName: string;
  states: StateItem[];
  members: MemberItem[];
  defaultStateId?: string;
  onOpenAgents?: () => void;
  onCreate: (payload: Record<string, unknown>, keepOpen: boolean) => Promise<void>;
}) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stateId, setStateId] = useState(defaultStateId || states[1]?.id || states[0]?.id || '');
  const [priority, setPriority] = useState<Priority>('medium');
  const [assigneeId, setAssigneeId] = useState('');
  const [delegateId, setDelegateId] = useState('');
  const [startDateStr, setStartDateStr] = useState('');
  const [dueDateStr, setDueDateStr] = useState('');
  const [createAnother, setCreateAnother] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setStateId(defaultStateId || states[1]?.id || states[0]?.id || '');
    }
  }, [open, defaultStateId, states]);

  const agents = members.filter((m) => m.is_agent);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    try {
      await onCreate(
        {
          title: title.trim(),
          description,
          stateId: stateId || defaultStateId || states[0]?.id,
          priority,
          assigneeId: assigneeId || null,
          delegateId: delegateId || null,
          startDate: startDateStr ? new Date(startDateStr).getTime() : null,
          dueDate: dueDateStr ? new Date(dueDateStr).getTime() : null,
        },
        createAnother
      );
      setTitle('');
      setDescription('');
      setStartDateStr('');
      setDueDateStr('');
      if (!createAnother) onClose();
    } finally {
      setSaving(false);
    }
  }

  const pillSelect =
    'rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] outline-none transition-colors duration-150 hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] cursor-pointer';

  return (
    <Modal open={open} onClose={onClose} title={t('issue.newTitle')} subtitle={projectName}>
      <form onSubmit={submit} className="space-y-4">
        <input
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={t('issue.titlePlaceholder')}
          className="w-full border-0 bg-transparent text-lg font-semibold tracking-[-0.01em] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
        />
        <div className="space-y-2">
          <AiDescriptionGenerator
            workspaceId={workspaceId}
            title={title}
            projectName={projectName}
            priority={priority}
            currentDescription={description}
            onApply={(next) => setDescription(next)}
            onOpenAgents={onOpenAgents}
            headerLabel={t('issue.description')}
            compactTrigger
          />
          <RichTextEditor
            value={description}
            onChange={setDescription}
            rows={4}
            placeholder={t('issue.descPlaceholder')}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <select value={stateId || defaultStateId || ''} onChange={(e) => setStateId(e.target.value)} className={pillSelect}>
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                State: {s.name}
              </option>
            ))}
          </select>

          <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)} className={pillSelect}>
            {Object.entries(PRIORITY_META).map(([k, v]) => (
              <option key={k} value={k}>
                Priority: {v.label}
              </option>
            ))}
          </select>

          <select value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className={pillSelect}>
            <option value="">Assignee: None</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} {m.is_agent ? '(AI)' : ''}
              </option>
            ))}
          </select>

          {agents.length > 0 && (
            <select
              value={delegateId}
              onChange={(e) => setDelegateId(e.target.value)}
              className="rounded-full bg-[var(--avatar-agent-bg)] px-3 py-1.5 text-xs font-medium text-[var(--avatar-agent-fg)] outline-none cursor-pointer"
            >
              <option value="">Delegate AI: None</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  Delegate: {a.name}
                </option>
              ))}
            </select>
          )}

          <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
            <span>Start</span>
            <input
              type="date"
              aria-label="Start date"
              value={startDateStr}
              onChange={(e) => setStartDateStr(e.target.value)}
              className="bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none"
            />
          </label>

          <label className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)]">
            <span>Due</span>
            <input
              type="date"
              aria-label="Due date"
              value={dueDateStr}
              onChange={(e) => setDueDateStr(e.target.value)}
              className="bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none"
            />
          </label>
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={createAnother}
              onChange={(e) => setCreateAnother(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-primary)]"
            />
            {t('issue.createAnother')}
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? t('issue.creating') : t('issue.createTask')}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
