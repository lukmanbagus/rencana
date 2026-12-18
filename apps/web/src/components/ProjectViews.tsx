import React, { useEffect, useState } from 'react';
import { PRIORITY_META, type Priority } from '@rencana/shared';
import { Plus } from 'lucide-react';
import { avatarUrlFor, formatShortDate } from '../lib/api';
import { Avatar, Button, Chip, Modal, StateDot } from './ui';
import { RichTextEditor } from './RichText';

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
    <div className="rencana-view-enter flex flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-3 pb-4 pt-1 sm:gap-3.5 sm:px-6 sm:pb-6 sm:pt-2 md:snap-none">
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
            className={`flex w-[84vw] max-w-[300px] shrink-0 snap-center flex-col gap-2.5 rounded-[22px] bg-[var(--bg-subtle)] p-3 transition sm:w-[292px] sm:rounded-[24px] sm:p-3.5 ${
              isColOver ? 'ring-2 ring-[var(--accent-soft)]' : ''
            }`}
          >
            <div className="flex items-center gap-2 px-1 pb-1">
              <StateDot category={st.category} color={st.color} />
              <span className="font-semibold text-[var(--text-primary)]">{st.name}</span>
              <span className="text-sm text-[var(--text-secondary)]">{colIssues.length}</span>
            </div>

            <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto">
              {colIssues.map((iss) => {
                const pmeta = PRIORITY_META[iss.priority] || PRIORITY_META.none;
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
                      <div className="pointer-events-none absolute -top-1.5 left-1 right-1 z-10 h-0.5 rounded-full bg-[var(--accent-primary)]" />
                    )}
                    <div
                      draggable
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
                      className={`cursor-pointer rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 transition ${
                        isDrag
                          ? 'rencana-drag-shadow opacity-60 rotate-[1.5deg]'
                          : 'rencana-card-shadow hover:border-[var(--border-default)]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono-code text-xs text-[var(--text-secondary)]">{iss.issue_key}</span>
                        <div className="flex items-center gap-1">
                          {iss.delegate_name && <Avatar name={iss.delegate_name} isAgent size={22} />}
                          {iss.assignee_name && (
                            <Avatar
                              name={iss.assignee_name}
                              isAgent={Boolean(iss.assignee_is_agent)}
                              avatarUrl={avatarUrlFor(iss.assignee_id, iss.assignee_avatar_key)}
                              size={24}
                            />
                          )}
                        </div>
                      </div>
                      <div className="mt-2 font-semibold leading-5 text-[var(--text-primary)]">{iss.title}</div>
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {iss.priority !== 'none' && <Chip dotColor={pmeta.color}>{pmeta.label}</Chip>}
                        {iss.labels.slice(0, 2).map((l) => (
                          <Chip key={l.id}>{l.name}</Chip>
                        ))}
                        {iss.due_date && (
                          <span className="ml-auto text-xs text-[var(--text-secondary)]">{formatShortDate(iss.due_date)}</span>
                        )}
                      </div>
                    </div>
                    {showAfter && (
                      <div className="pointer-events-none absolute -bottom-1.5 left-1 right-1 z-10 h-0.5 rounded-full bg-[var(--accent-primary)]" />
                    )}
                  </div>
                );
              })}

              {st.category !== 'completed' && (
                <button
                  type="button"
                  onClick={() => onQuickCreate(st.id)}
                  className="inline-flex items-center gap-1.5 rounded-[12px] px-2 py-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer"
                >
                  <Plus className="h-4 w-4" /> Add work item
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// --- S08 Table Board (with Inline State & Priority Edit) ---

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
  return (
    <div className="flex-1 overflow-auto px-3 pb-4 pt-1 sm:px-6 sm:pb-6 sm:pt-2">
      <div className="min-w-[820px]">
        <div className="grid grid-cols-[90px_1fr_130px_130px_90px_90px_140px] items-center rounded-[12px] bg-[var(--bg-subtle)] px-4 py-2 text-xs font-semibold text-[var(--text-secondary)]">
          <span>ID</span>
          <span>Title</span>
          <span>Priority</span>
          <span>Labels</span>
          <span>Start</span>
          <span>Due</span>
          <span>Assignee</span>
        </div>

        <div className="mt-3 space-y-4">
          {states
            .filter((s) => s.category !== 'canceled')
            .map((st) => {
              const rows = issues.filter((i) => i.state_id === st.id);
              return (
                <div key={st.id}>
                  <div className="mb-1.5 flex items-center gap-2 rounded-[10px] bg-[var(--bg-subtle)]/70 px-3.5 py-2 text-[13px] font-semibold">
                    <StateDot category={st.category} color={st.color} />
                    <span>{st.name}</span>
                    <span className="font-normal text-[var(--text-secondary)]">{rows.length}</span>
                  </div>
                  <div className="space-y-1">
                    {rows.map((iss) => (
                      <div
                        key={iss.id}
                        className="grid grid-cols-[90px_1fr_130px_130px_90px_90px_140px] items-center rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2 hover:bg-[var(--bg-subtle)]/50"
                      >
                        <span className="font-mono-code text-xs text-[var(--text-secondary)]">{iss.issue_key}</span>
                        <button
                          type="button"
                          onClick={() => onSelectIssue(iss.id)}
                          className="truncate pr-4 text-left text-[13px] font-semibold text-[var(--text-primary)] hover:text-[var(--accent-primary)] cursor-pointer"
                        >
                          {iss.title}
                        </button>
                        <div>
                          <select
                            aria-label={`Priority for ${iss.issue_key}`}
                            value={iss.priority}
                            onChange={(e) => onUpdateIssue(iss.id, { priority: e.target.value })}
                            className="rounded-full bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-body)] outline-none cursor-pointer"
                          >
                            {Object.entries(PRIORITY_META).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="flex gap-1 overflow-hidden">
                          {iss.labels.slice(0, 1).map((l) => (
                            <Chip key={l.id}>{l.name}</Chip>
                          ))}
                        </div>
                        <span className="text-xs text-[var(--text-secondary)]">{formatShortDate(iss.start_date)}</span>
                        <span className="text-xs text-[var(--text-secondary)]">{formatShortDate(iss.due_date)}</span>
                        <div className="flex items-center gap-2">
                          {iss.assignee_name ? (
                            <>
                              <Avatar
                                name={iss.assignee_name}
                                isAgent={Boolean(iss.assignee_is_agent)}
                                avatarUrl={avatarUrlFor(iss.assignee_id, iss.assignee_avatar_key)}
                                size={22}
                              />
                              <span className="truncate text-xs text-[var(--text-body)]">{iss.assignee_name}</span>
                            </>
                          ) : (
                            <span className="text-xs text-[var(--text-muted)]">Unassigned</span>
                          )}
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => onQuickCreate(st.id)}
                      className="px-4 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      + Add work item
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      </div>
    </div>
  );
}

// --- S09 Timeline (Gantt) ---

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

  return (
    <div className="flex flex-1 flex-col gap-3 overflow-auto px-3 pb-4 pt-1 sm:px-6 sm:pb-6 sm:pt-2">
      <div className="flex items-center justify-between rounded-[14px] bg-[var(--bg-subtle)] px-4 py-2">
        <span className="text-[13px] font-semibold">
          {new Date(originMs).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
        </span>
        <div className="flex gap-1 rounded-full bg-[var(--bg-canvas)] p-1">
          {(['Week', 'Month', 'Quarter'] as const).map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => setScale(sc)}
              className={`rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                scale === sc ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-primary)] shadow-xs' : 'text-[var(--text-secondary)]'
              }`}
            >
              {sc}
            </button>
          ))}
        </div>
      </div>

      <div className="grid flex-1 grid-cols-1 gap-3 lg:grid-cols-[290px_1fr]">
        <div className="rounded-[20px] bg-[var(--bg-subtle)] p-3">
          <div className="mb-2 px-2 text-xs font-semibold text-[var(--text-secondary)]">Scheduled ({scheduled.length})</div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {scheduled.map((iss) => (
              <button
                key={iss.id}
                type="button"
                onClick={() => onSelectIssue(iss.id)}
                className="flex w-full items-center gap-2 px-2 py-3 text-left hover:bg-[var(--bg-surface)] rounded-lg cursor-pointer"
              >
                <span className="font-mono-code text-[11px] text-[var(--text-secondary)]">{iss.issue_key}</span>
                <span className="truncate text-[13px] font-semibold">{iss.title}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="relative overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          {/* Today marker */}
          <div
            style={{ left: '25%' }}
            className="pointer-events-none absolute bottom-0 top-0 z-10 w-[2px] bg-[var(--accent-primary)]"
          >
            <span className="absolute -left-5 top-2 rounded-full bg-[var(--accent-primary)] px-2 py-0.5 text-[10px] font-semibold text-white">
              Today
            </span>
          </div>

          <div className="mt-7 space-y-3">
            {scheduled.map((iss) => {
              const s = iss.start_date || (iss.due_date ? iss.due_date - 3 * dayMs : now);
              const e = iss.due_date || s + 4 * dayMs;
              const leftPct = Math.max(2, Math.min(82, ((s - originMs) / (spanDays * dayMs)) * 100));
              const widthPct = Math.max(14, Math.min(96 - leftPct, ((Math.max(e, s + dayMs) - s) / (spanDays * dayMs)) * 100));
              return (
                <div key={iss.id} className="relative h-9 border-b border-[var(--border-subtle)]">
                  <button
                    type="button"
                    onClick={() => onSelectIssue(iss.id)}
                    style={{ left: `${leftPct}%`, width: `${widthPct}%`, background: iss.state_color || '#6B7280' }}
                    className="absolute top-0.5 flex h-7 items-center justify-between rounded-full px-3 text-xs font-semibold text-white shadow-xs cursor-pointer"
                  >
                    <span className="h-3 w-[3px] rounded-full bg-white/50" />
                    <span className="truncate px-1.5">
                      {iss.issue_key} · {iss.title}
                    </span>
                    <span className="h-3 w-[3px] rounded-full bg-white/50" />
                  </button>
                </div>
              );
            })}
            {scheduled.length === 0 && (
              <p className="py-10 text-center text-xs text-[var(--text-secondary)]">
                Add start or due dates to issues to visualize them on the timeline.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* No due date tray */}
      <div className="rounded-[20px] bg-[var(--bg-subtle)] p-4">
        <div className="mb-2.5 text-xs font-semibold text-[var(--text-primary)]">No due date ({unscheduled.length})</div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {unscheduled.slice(0, 6).map((iss) => (
            <button
              key={iss.id}
              type="button"
              onClick={() => onSelectIssue(iss.id)}
              className="rencana-card-shadow rounded-[16px] bg-[var(--bg-surface)] p-3 text-left hover:border-[var(--accent-primary)] cursor-pointer"
            >
              <div className="font-mono-code text-[11px] text-[var(--text-secondary)]">{iss.issue_key}</div>
              <div className="mt-1 truncate text-[13px] font-semibold">{iss.title}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- S10 Calendar View ---

export function CalendarView({
  issues,
  onSelectIssue,
}: {
  issues: IssueItem[];
  onSelectIssue: (id: string) => void;
}) {
  const today = new Date();
  const year = today.getFullYear();
  const month = today.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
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
    <div className="grid flex-1 grid-cols-1 gap-4 overflow-auto px-3 pb-4 pt-1 sm:px-6 sm:pb-6 sm:pt-2 lg:grid-cols-[1fr_272px]">
      <div className="overflow-hidden rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 sm:px-5">
          <h3 className="font-semibold">
            {today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
          </h3>
          <span className="rounded-full bg-[var(--bg-canvas)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary)]">
            Month
          </span>
        </div>
        <div className="overflow-x-auto">
          <div className="min-w-[540px]">
            <div className="grid grid-cols-7 border-b border-[var(--border-subtle)] text-xs font-semibold text-[var(--text-secondary)]">
              {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
                <div key={d} className="px-2.5 py-2">
                  {d}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7">
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                const isToday = day === today.getDate();
                const dayIssues = byDay.get(day) || [];
                return (
                  <div
                    key={day}
                    className={`min-h-[92px] border-b border-r border-[var(--border-subtle)] p-2 sm:min-h-[108px] ${
                      isToday ? 'bg-orange-50/70 dark:bg-orange-950/20' : ''
                    }`}
                  >
                    <span
                      className={`inline-grid h-6 w-6 place-items-center rounded-full text-xs ${
                        isToday ? 'bg-[var(--accent-primary)] font-semibold text-white' : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {day}
                    </span>
                    <div className="mt-1.5 space-y-1">
                      {dayIssues.map((iss) => (
                        <button
                          key={iss.id}
                          type="button"
                          onClick={() => onSelectIssue(iss.id)}
                          className="flex w-full items-center gap-1.5 rounded-[8px] bg-[var(--bg-canvas)] px-2 py-1 text-left text-[11px] font-semibold hover:bg-[var(--bg-muted)] cursor-pointer"
                        >
                          <span style={{ background: iss.state_color }} className="h-2 w-2 shrink-0 rounded-full" />
                          <span className="truncate">{iss.issue_key}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-[22px] bg-[var(--bg-subtle)] p-4">
        <div className="mb-3 text-sm font-semibold">No due date ({unscheduled.length})</div>
        <div className="space-y-2.5">
          {unscheduled.map((iss) => (
            <button
              key={iss.id}
              type="button"
              onClick={() => onSelectIssue(iss.id)}
              className="rencana-card-shadow w-full rounded-[16px] bg-[var(--bg-surface)] p-3 text-left cursor-pointer"
            >
              <div className="font-mono-code text-[11px] text-[var(--text-secondary)]">{iss.issue_key}</div>
              <div className="mt-1 text-[13px] font-semibold">{iss.title}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// --- S12 Create Issue Modal ---

export function CreateIssueModal({
  open,
  onClose,
  projectName,
  states,
  members,
  defaultStateId,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  projectName: string;
  states: StateItem[];
  members: MemberItem[];
  defaultStateId?: string;
  onCreate: (payload: Record<string, unknown>, keepOpen: boolean) => Promise<void>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [stateId, setStateId] = useState(defaultStateId || states[1]?.id || states[0]?.id || '');
  const [priority, setPriority] = useState<Priority>('medium');
  const [assigneeId, setAssigneeId] = useState('');
  const [delegateId, setDelegateId] = useState('');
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
          dueDate: dueDateStr ? new Date(dueDateStr).getTime() : null,
        },
        createAnother
      );
      setTitle('');
      setDescription('');
      if (!createAnother) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="New Work Item" subtitle={projectName}>
      <form onSubmit={submit} className="space-y-4">
        <input
          required
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Issue title..."
          className="w-full border-0 bg-transparent text-lg font-semibold text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
        />
        <RichTextEditor
          value={description}
          onChange={setDescription}
          rows={4}
          placeholder="Description (Markdown supported)..."
        />

        <div className="flex flex-wrap gap-2">
          <select
            value={stateId || defaultStateId || ''}
            onChange={(e) => setStateId(e.target.value)}
            className="rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium outline-none"
          >
            {states.map((s) => (
              <option key={s.id} value={s.id}>
                State: {s.name}
              </option>
            ))}
          </select>

          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as Priority)}
            className="rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium outline-none"
          >
            {Object.entries(PRIORITY_META).map(([k, v]) => (
              <option key={k} value={k}>
                Priority: {v.label}
              </option>
            ))}
          </select>

          <select
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
            className="rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium outline-none"
          >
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
              className="rounded-full bg-[var(--avatar-agent-bg)] px-3 py-1.5 text-xs font-medium text-[var(--avatar-agent-fg)] outline-none"
            >
              <option value="">Delegate AI: None</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  Delegate: {a.name}
                </option>
              ))}
            </select>
          )}

          <input
            type="date"
            value={dueDateStr}
            onChange={(e) => setDueDateStr(e.target.value)}
            className="rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium outline-none"
          />
        </div>

        <div className="flex flex-col gap-3 border-t border-[var(--border-subtle)] pt-4 sm:flex-row sm:items-center sm:justify-between">
          <label className="inline-flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer">
            <input
              type="checkbox"
              checked={createAnother}
              onChange={(e) => setCreateAnother(e.target.checked)}
              className="h-4 w-4 rounded accent-[var(--accent-primary)]"
            />
            Create another after saving
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create Task'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
