import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PRIORITY_META, type Priority } from '@rencana/shared';
import { ArrowLeft, BookOpen, Check, ChevronDown, Copy, Paperclip, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { api, avatarUrlFor, formatShortDate } from '../lib/api';
import { useI18n } from '../lib/i18n';
import { Avatar, Button, Chip, StateDot } from './ui';
import { RichTextEditor, RichTextViewer } from './RichText';
import { AiDescriptionGenerator } from './AiDescriptionGenerator';
import { DescriptionReaderModal } from './DescriptionReaderModal';
import { TablerSparkles } from './TablerIcons';
import type { MemberItem, StateItem } from './ProjectViews';

const DESC_COLLAPSED_HEIGHT = 400;

export function IssueDetailView({
  workspaceId,
  projectId,
  issueId,
  states,
  members,
  onBack,
  onDeleted,
  onOpenAgents,
}: {
  workspaceId: string;
  projectId: string;
  issueId: string;
  states: StateItem[];
  members: MemberItem[];
  onBack: () => void;
  onDeleted: () => void;
  onOpenAgents?: () => void;
}) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const [tab, setTab] = useState<'comments' | 'activity' | 'runs'>('comments');
  const [commentBody, setCommentBody] = useState('');
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [uploading, setUploading] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  // Title editing
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Description editing, show more/less (400px), and reading mode popup
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');
  const [openAiOnEdit, setOpenAiOnEdit] = useState(false);
  const [descExpanded, setDescExpanded] = useState(false);
  const [descOverflows, setDescOverflows] = useState(false);
  const [readerOpen, setReaderOpen] = useState(false);
  const descContentRef = useRef<HTMLDivElement>(null);

  // Comment editing
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['issue', workspaceId, issueId],
    queryFn: () => api<{ issue: any }>(`/api/workspaces/${workspaceId}/issues/${issueId}`),
  });

  const issue = data?.issue;
  const agents = members.filter((m) => m.is_agent);
  const refreshIssue = () => qc.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });

  // Reset collapse state when switching work items
  useEffect(() => {
    setDescExpanded(false);
    setReaderOpen(false);
  }, [issueId]);

  // Measure rendered description height to show "Show more" only when > 400px
  useEffect(() => {
    if (editingDesc || !issue?.description) {
      setDescOverflows(false);
      return;
    }
    const el = descContentRef.current;
    if (!el) return;

    const measure = () => {
      setDescOverflows(el.scrollHeight > DESC_COLLAPSED_HEIGHT + 8);
    };
    measure();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
  }, [issue?.description, editingDesc]);

  async function patchIssue(patch: Record<string, unknown>) {
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    refreshIssue();
    qc.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
  }

  async function saveTitle(e?: React.FormEvent) {
    e?.preventDefault();
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setEditingTitle(false);
      return;
    }
    if (trimmed !== issue?.title) {
      await patchIssue({ title: trimmed });
    }
    setEditingTitle(false);
  }

  async function saveDescription() {
    await patchIssue({ description: descDraft });
    setEditingDesc(false);
  }

  async function postComment() {
    if (!commentBody.trim()) return;
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: commentBody.trim() }),
    });
    setCommentBody('');
    refreshIssue();
  }

  async function saveEditedComment(commentId: string) {
    if (!commentDraft.trim()) return;
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}/comments/${commentId}`, {
      method: 'PATCH',
      body: JSON.stringify({ body: commentDraft.trim() }),
    });
    setEditingCommentId(null);
    setCommentDraft('');
    refreshIssue();
  }

  async function deleteComment(commentId: string) {
    if (!confirm('Delete this comment?')) return;
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}/comments/${commentId}`, { method: 'DELETE' });
    refreshIssue();
  }

  async function addSubtask(e: React.FormEvent) {
    e.preventDefault();
    if (!subtaskTitle.trim()) return;
    await api(`/api/workspaces/${workspaceId}/projects/${projectId}/issues`, {
      method: 'POST',
      body: JSON.stringify({ title: subtaskTitle.trim(), parentId: issueId }),
    });
    setSubtaskTitle('');
    refreshIssue();
  }

  async function uploadFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      await api(`/api/workspaces/${workspaceId}/issues/${issueId}/attachments`, {
        method: 'POST',
        body: form,
      });
      refreshIssue();
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this issue permanently?')) return;
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}`, { method: 'DELETE' });
    qc.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
    onDeleted();
  }

  if (isLoading || !issue) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--text-secondary)]">
        Loading work item...
      </div>
    );
  }

  const subtasks = issue.subtasks || [];
  const doneSubs = subtasks.filter((s: any) => s.state_category === 'completed').length;
  const subProgress = subtasks.length > 0 ? Math.round((doneSubs / subtasks.length) * 100) : 0;
  const currentState = states.find((s) => s.id === issue.state_id);
  const currentPriorityMeta = PRIORITY_META[issue.priority as Priority] || PRIORITY_META.none;
  const currentAssignee = members.find((m) => m.id === issue.assignee_id);
  const currentDelegate = agents.find((a) => a.id === issue.delegate_id);

  function copyKey() {
    navigator.clipboard?.writeText(issue.issue_key);
    setCopiedKey(true);
    setTimeout(() => setCopiedKey(false), 1500);
  }

  return (
    <div className="rencana-view-enter flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex min-h-[56px] items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5 sm:min-h-[60px] sm:gap-3 sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="rencana-press inline-flex min-h-[34px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> {t('issue.back')}
        </button>
        <span className="hidden truncate text-sm text-[var(--text-secondary)] sm:inline">
          {issue.project_name} <span className="mx-1 text-[var(--text-muted)]">/</span> {t('nav.workItems')}{' '}
          <span className="mx-1 text-[var(--text-muted)]">/</span>
        </span>
        <button
          type="button"
          title="Copy issue key"
          onClick={copyKey}
          className="rencana-press font-mono-code inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <span>{issue.issue_key}</span>
          {copiedKey ? (
            <Check className="h-3 w-3 text-green-600 dark:text-green-400" />
          ) : (
            <Copy className="h-3 w-3 opacity-60" />
          )}
        </button>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <label className="rencana-press inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] sm:px-3.5">
            <Paperclip className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{uploading ? t('issue.uploading') : t('issue.attachFile')}</span>
            <input type="file" className="hidden" onChange={uploadFile} />
          </label>
          <Button variant="ghost" className="px-2.5 py-2" onClick={handleDelete} aria-label="Delete issue" title="Delete work item">
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      </div>

      {/* Two-column body */}
      <div className="grid flex-1 grid-cols-1 gap-6 overflow-y-auto px-4 py-5 sm:px-6 lg:grid-cols-[1fr_316px]">
        <div className="flex max-w-[740px] flex-col gap-6 sm:px-1">
          {/* Title & Editable Rich Text Description */}
          <div>
            {editingTitle ? (
              <form onSubmit={saveTitle} className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <input
                  autoFocus
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditingTitle(false);
                  }}
                  maxLength={300}
                  aria-label="Work item title"
                  className="min-w-0 flex-1 rounded-[14px] border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-3 py-1.5 text-xl font-semibold leading-7 tracking-[-0.015em] text-[var(--text-primary)] outline-none ring-2 ring-[var(--accent-primary)]/12 sm:text-2xl sm:leading-8"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" className="py-1.5 text-xs" onClick={() => setEditingTitle(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" variant="primary" className="py-1.5 text-xs" disabled={!titleDraft.trim()}>
                    Save
                  </Button>
                </div>
              </form>
            ) : (
              <div className="group -mx-2 flex items-start justify-between gap-2 rounded-[14px] px-2 py-1.5 transition-colors duration-150 hover:bg-[var(--bg-subtle)]/60 sm:-mx-3 sm:gap-3 sm:px-3">
                <h1
                  onClick={() => {
                    setTitleDraft(issue.title || '');
                    setEditingTitle(true);
                  }}
                  title="Click to edit title"
                  className="min-w-0 flex-1 cursor-pointer text-xl font-semibold leading-7 tracking-[-0.015em] text-[var(--text-primary)] sm:text-2xl sm:leading-8"
                >
                  {issue.title}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(issue.title || '');
                    setEditingTitle(true);
                  }}
                  className="rencana-press mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] opacity-100 hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer md:opacity-0 md:group-hover:opacity-100"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              </div>
            )}
            <div className="mt-3">
              {editingDesc ? (
                <div className="space-y-2.5">
                  <AiDescriptionGenerator
                    workspaceId={workspaceId}
                    title={issue.title || ''}
                    projectName={issue.project_name || ''}
                    priority={issue.priority || ''}
                    currentDescription={descDraft}
                    defaultOpen={openAiOnEdit}
                    onApply={(next) => setDescDraft(next)}
                    onOpenAgents={onOpenAgents}
                    compactTrigger
                  />
                  <RichTextEditor
                    value={descDraft}
                    onChange={setDescDraft}
                    rows={5}
                    workspaceId={workspaceId}
                    issueId={issueId}
                    onImageUploaded={refreshIssue}
                    placeholder="Write description... paste or attach images (stored in R2)"
                    footer={
                      <>
                        <span className="text-[11px] text-[var(--text-secondary)]">Markdown &amp; R2 image paste supported</span>
                        <div className="flex gap-2">
                          <Button
                            variant="secondary"
                            className="py-1 text-xs"
                            onClick={() => {
                              setEditingDesc(false);
                              setOpenAiOnEdit(false);
                            }}
                          >
                            Cancel
                          </Button>
                          <Button
                            variant="primary"
                            className="py-1 text-xs"
                            onClick={async () => {
                              await saveDescription();
                              setOpenAiOnEdit(false);
                            }}
                          >
                            Save description
                          </Button>
                        </div>
                      </>
                    }
                  />
                </div>
              ) : (
                <div className="group -mx-3 rounded-[16px] border border-transparent px-3 py-2.5 transition-colors duration-150 hover:border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/55">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                      {t('issue.description')}
                    </span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {issue.description?.trim() && (
                        <button
                          type="button"
                          onClick={() => setReaderOpen(true)}
                          className="rencana-press inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-body)] hover:border-[var(--accent-primary)]/50 hover:text-[var(--accent-primary-dark)] cursor-pointer"
                        >
                          <BookOpen className="h-3 w-3" /> {t('issue.readMode')}
                        </button>
                      )}
                      <div className="flex items-center gap-1.5 opacity-100 transition-opacity duration-150 md:opacity-0 md:group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            setDescDraft(issue.description || '');
                            setOpenAiOnEdit(true);
                            setEditingDesc(true);
                          }}
                          className="rencana-press inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-primary-dark)] hover:border-[var(--accent-primary)]/60 cursor-pointer"
                        >
                          <TablerSparkles size={12} /> AI
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDescDraft(issue.description || '');
                            setOpenAiOnEdit(false);
                            setEditingDesc(true);
                          }}
                          className="rencana-press inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Pencil className="h-3 w-3" /> {t('common.edit')}
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="relative">
                    <div
                      ref={descContentRef}
                      onClick={() => {
                        if (!issue.description) {
                          setDescDraft('');
                          setOpenAiOnEdit(false);
                          setEditingDesc(true);
                        }
                      }}
                      style={!descExpanded && descOverflows ? { maxHeight: `${DESC_COLLAPSED_HEIGHT}px` } : undefined}
                      className={`min-w-0 ${!issue.description ? 'cursor-pointer' : ''} ${
                        !descExpanded && descOverflows ? 'overflow-hidden' : ''
                      }`}
                    >
                      <RichTextViewer content={issue.description} emptyText={t('issue.noDesc')} />
                    </div>

                    {!descExpanded && descOverflows && (
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[var(--bg-surface)] via-[var(--bg-surface)]/85 to-transparent transition-opacity duration-150 group-hover:from-[var(--bg-subtle)] group-hover:via-[var(--bg-subtle)]/85"
                      />
                    )}
                  </div>

                  {descOverflows && (
                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        aria-expanded={descExpanded}
                        onClick={() => setDescExpanded((v) => !v)}
                        className="rencana-press inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-body)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <ChevronDown
                          className={`h-3.5 w-3.5 text-[var(--text-secondary)] transition-transform duration-180 ease-[var(--ease-out)] ${
                            descExpanded ? 'rotate-180' : ''
                          }`}
                        />
                        <span>{descExpanded ? t('issue.showLess') : t('issue.showMore')}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Attachments */}
          {(issue.attachments || []).length > 0 && (
            <div>
              <div className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                Attachments ({issue.attachments.length})
              </div>
              <div className="flex flex-wrap gap-2">
                {issue.attachments.map((att: any) => (
                  <a
                    key={att.id}
                    href={`/api/workspaces/${workspaceId}/attachments/${att.id}/download`}
                    target="_blank"
                    rel="noreferrer"
                    className="rencana-press inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
                  >
                    <Paperclip className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    <span className="max-w-[220px] truncate">{att.filename}</span>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Subtasks */}
          <div>
            <div className="mb-2.5 flex items-center gap-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                <span>{t('issue.subtasks')}</span>
                <span className="tabular-nums text-xs font-medium text-[var(--text-secondary)]">
                  {doneSubs}/{subtasks.length}
                </span>
              </div>
              {subtasks.length > 0 && (
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                  <div
                    style={{ width: `${subProgress}%` }}
                    className="h-full rounded-full bg-green-500 transition-[width] duration-200 ease-[var(--ease-out)]"
                  />
                </div>
              )}
            </div>
            {subtasks.length > 0 && (
              <div className="divide-y divide-[var(--border-subtle)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/40 px-3">
                {subtasks.map((sub: any) => {
                  const isDone = sub.state_category === 'completed';
                  const doneState = states.find((s) => s.category === 'completed');
                  const todoState = states.find((s) => s.category === 'unstarted');
                  return (
                    <div key={sub.id} className="flex items-center gap-2.5 py-2.5">
                      <button
                        type="button"
                        aria-label={isDone ? `Mark ${sub.title} incomplete` : `Mark ${sub.title} complete`}
                        onClick={async () => {
                          const target = isDone ? todoState?.id : doneState?.id;
                          if (!target) return;
                          await api(`/api/workspaces/${workspaceId}/issues/${sub.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ stateId: target }),
                          });
                          refreshIssue();
                        }}
                        className={`rencana-press grid h-[18px] w-[18px] shrink-0 place-items-center rounded-[6px] border text-[11px] font-bold cursor-pointer ${
                          isDone
                            ? 'border-green-500 bg-green-500 text-white'
                            : 'border-[var(--text-muted)] bg-[var(--bg-surface)] hover:border-[var(--accent-primary)]'
                        }`}
                      >
                        {isDone ? '✓' : ''}
                      </button>
                      <span className="font-mono-code shrink-0 text-xs text-[var(--text-secondary)]">{sub.issue_key}</span>
                      <span className={`min-w-0 flex-1 text-sm ${isDone ? 'line-through text-[var(--text-secondary)]' : 'text-[var(--text-primary)]'}`}>
                        {sub.title}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
            <form onSubmit={addSubtask} className="mt-2.5 flex gap-2">
              <input
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="Add a subtask..."
                className="flex-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/12"
              />
              <Button type="submit" variant="secondary" className="py-1.5 text-xs" disabled={!subtaskTitle.trim()}>
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </form>
          </div>

          {/* Activity Tabs */}
          <div className="flex gap-5 overflow-x-auto whitespace-nowrap border-b border-[var(--border-default)]">
            {([
              ['comments', t('issue.comments'), (issue.comments || []).length],
              ['activity', t('issue.activity'), (issue.activity || []).length],
              ['runs', t('issue.agentRuns'), (issue.agentRuns || []).length],
            ] as const).map(([k, lbl, count]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`inline-flex items-center gap-1.5 border-b-[2.5px] pb-2.5 text-[13px] transition-colors duration-150 cursor-pointer ${
                  tab === k
                    ? 'border-[var(--accent-vibrant)] font-semibold text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span>{lbl}</span>
                <span className="tabular-nums rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10.5px] font-medium text-[var(--text-secondary)]">
                  {count}
                </span>
              </button>
            ))}
          </div>

          {tab === 'comments' && (
            <div className="space-y-3.5">
              {(issue.comments || []).map((cm: any) => (
                <div key={cm.id} className="group flex gap-2.5">
                  <Avatar
                    name={cm.author_name}
                    isAgent={Boolean(cm.author_is_agent)}
                    avatarUrl={avatarUrlFor(cm.author_id, cm.author_avatar_key)}
                    size={28}
                  />
                  <div className="min-w-0 flex-1 rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3">
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">{cm.author_name}</span>
                        {Boolean(cm.author_is_agent) && <Chip dark>AI AGENT</Chip>}
                        <span className="tabular-nums">· {formatShortDate(cm.created_at)}</span>
                        {cm.edited_at && <span className="italic text-[11px]">(edited)</span>}
                      </div>
                      <div className="flex items-center gap-1 opacity-100 transition-opacity duration-150 md:opacity-0 md:group-hover:opacity-100">
                        <button
                          type="button"
                          title="Edit comment"
                          onClick={() => {
                            setEditingCommentId(cm.id);
                            setCommentDraft(cm.body);
                          }}
                          className="rencana-press rounded-md p-1 hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete comment"
                          onClick={() => deleteComment(cm.id)}
                          className="rencana-press rounded-md p-1 hover:bg-[var(--bg-canvas)] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {editingCommentId === cm.id ? (
                      <div className="mt-2">
                        <RichTextEditor
                          value={commentDraft}
                          onChange={setCommentDraft}
                          rows={3}
                          workspaceId={workspaceId}
                          issueId={issueId}
                          onImageUploaded={refreshIssue}
                          mentionables={members}
                          footer={
                            <div className="ml-auto flex gap-2">
                              <Button variant="secondary" className="py-1 text-xs" onClick={() => setEditingCommentId(null)}>
                                Cancel
                              </Button>
                              <Button variant="primary" className="py-1 text-xs" onClick={() => saveEditedComment(cm.id)}>
                                Save
                              </Button>
                            </div>
                          }
                        />
                      </div>
                    ) : (
                      <RichTextViewer content={cm.body} />
                    )}
                  </div>
                </div>
              ))}

              <RichTextEditor
                value={commentBody}
                onChange={setCommentBody}
                rows={3}
                workspaceId={workspaceId}
                issueId={issueId}
                onImageUploaded={refreshIssue}
                mentionables={members}
                placeholder="Write a comment… type @ to mention or paste an image (R2)"
                footer={
                  <>
                    <span className="text-[11px] text-[var(--text-secondary)]">Supports Markdown &amp; R2 images</span>
                    <Button variant="primary" className="py-1.5" onClick={postComment} disabled={!commentBody.trim()}>
                      <Send className="h-3.5 w-3.5" /> Send
                    </Button>
                  </>
                }
              />
            </div>
          )}

          {tab === 'activity' && (
            <div className="space-y-2 text-xs text-[var(--text-secondary)]">
              {(issue.activity || []).length === 0 ? (
                <p className="py-4 text-[var(--text-muted)]">No activity recorded yet.</p>
              ) : (
                (issue.activity || []).map((act: any) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-3.5 py-2.5"
                  >
                    <span>
                      <b className="text-[var(--text-primary)]">{act.actor_name}</b> · {act.action}
                    </span>
                    <span className="tabular-nums shrink-0 text-[var(--text-muted)]">{formatShortDate(act.created_at)}</span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'runs' && (
            <div className="space-y-2.5 text-xs">
              {(issue.agentRuns || []).length === 0 ? (
                <p className="py-4 text-[var(--text-secondary)]">
                  No agent runs reported yet. Agents can call the{' '}
                  <code className="font-mono-code rounded bg-[var(--bg-subtle)] px-1.5 py-0.5">report_agent_run</code> MCP tool.
                </p>
              ) : (
                issue.agentRuns.map((r: any) => (
                  <div key={r.id} className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text-primary)]">{r.agent_name}</span>
                      <Chip
                        dotColor={
                          r.status === 'succeeded' ? '#16A34A' : r.status === 'failed' ? '#DC2626' : '#F59E0B'
                        }
                      >
                        {r.status}
                      </Chip>
                    </div>
                    {r.summary && <p className="mt-1.5 leading-5 text-[var(--text-body)]">{r.summary}</p>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Sticky Right Properties Panel */}
        <aside className="h-fit space-y-3.5 rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:rounded-[24px] sm:p-5 lg:sticky lg:top-0">
          <div className="border-b border-[var(--border-default)]/70 pb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
            {t('issue.properties')}
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">{t('issue.state')}</span>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] py-1.5 pl-2.5 pr-3 shadow-2xs transition-colors duration-150 focus-within:border-[var(--accent-primary)] hover:border-[var(--text-muted)]">
              <StateDot
                category={currentState?.category || issue.state_category || 'unstarted'}
                color={currentState?.color || issue.state_color || '#6B7280'}
              />
              <select
                aria-label="Issue state"
                value={issue.state_id}
                onChange={(e) => patchIssue({ stateId: e.target.value })}
                className="bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none cursor-pointer"
              >
                {states.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">{t('issue.priority')}</span>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] py-1.5 pl-2.5 pr-3 shadow-2xs transition-colors duration-150 focus-within:border-[var(--accent-primary)] hover:border-[var(--text-muted)]">
              <span
                style={{ background: currentPriorityMeta.color }}
                className="h-2.5 w-2.5 shrink-0 rounded-full"
              />
              <select
                aria-label="Issue priority"
                value={issue.priority}
                onChange={(e) => patchIssue({ priority: e.target.value as Priority })}
                className="bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none cursor-pointer"
              >
                {Object.entries(PRIORITY_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">{t('issue.assignee')}</span>
            <div className="inline-flex max-w-[180px] items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] py-1 pl-1.5 pr-2.5 shadow-2xs transition-colors duration-150 focus-within:border-[var(--accent-primary)] hover:border-[var(--text-muted)]">
              {(currentAssignee || issue.assignee_name) && (
                <Avatar
                  name={currentAssignee?.name || issue.assignee_name}
                  isAgent={Boolean(currentAssignee ? currentAssignee.is_agent : issue.assignee_is_agent)}
                  avatarUrl={avatarUrlFor(
                    currentAssignee?.id || issue.assignee_id,
                    currentAssignee?.avatar_key ?? issue.assignee_avatar_key
                  )}
                  size={20}
                />
              )}
              <select
                aria-label="Issue assignee"
                value={issue.assignee_id || ''}
                onChange={(e) => patchIssue({ assigneeId: e.target.value || null })}
                className="min-w-0 truncate bg-transparent py-0.5 text-xs font-medium text-[var(--text-primary)] outline-none cursor-pointer"
              >
                <option value="">{t('common.unassigned')}</option>
                {issue.assignee_id && !currentAssignee && (
                  <option value={issue.assignee_id}>
                    {issue.assignee_name || issue.assignee_id} ({t('members.former')})
                  </option>
                )}
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">{t('issue.delegate')}</span>
            <div className="inline-flex max-w-[180px] items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] py-1 pl-1.5 pr-2.5 shadow-2xs transition-colors duration-150 focus-within:border-[var(--accent-primary)] hover:border-[var(--text-muted)]">
              {(currentDelegate || issue.delegate_name) && (
                <Avatar name={currentDelegate?.name || issue.delegate_name} isAgent size={20} />
              )}
              <select
                aria-label="Issue AI delegate"
                value={issue.delegate_id || ''}
                onChange={(e) => patchIssue({ delegateId: e.target.value || null })}
                className="min-w-0 truncate bg-transparent py-0.5 text-xs font-medium text-[var(--text-primary)] outline-none cursor-pointer"
              >
                <option value="">{t('common.none')}</option>
                {issue.delegate_id && !currentDelegate && (
                  <option value={issue.delegate_id}>
                    {issue.delegate_name || issue.delegate_id} ({t('members.former')})
                  </option>
                )}
                {agents.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="border-t border-[var(--border-default)]/70 pt-3 space-y-3">
            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="text-[var(--text-secondary)]">{t('issue.startDate')}</span>
              <input
                type="date"
                aria-label="Start date"
                value={issue.start_date ? new Date(issue.start_date).toISOString().slice(0, 10) : ''}
                onChange={(e) => patchIssue({ startDate: e.target.value ? new Date(e.target.value).getTime() : null })}
                className="tabular-nums rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none transition-colors duration-150 hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="text-[var(--text-secondary)]">{t('issue.dueDate')}</span>
              <input
                type="date"
                aria-label="Due date"
                value={issue.due_date ? new Date(issue.due_date).toISOString().slice(0, 10) : ''}
                onChange={(e) => patchIssue({ dueDate: e.target.value ? new Date(e.target.value).getTime() : null })}
                className="tabular-nums rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none transition-colors duration-150 hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)]"
              />
            </div>

            <div className="flex items-center justify-between gap-2 text-[13px]">
              <span className="text-[var(--text-secondary)]">{t('issue.estimate')}</span>
              <input
                type="number"
                aria-label="Estimate hours"
                min={0}
                step={0.5}
                defaultValue={issue.estimate ?? ''}
                onBlur={(e) => patchIssue({ estimate: e.target.value ? Number(e.target.value) : null })}
                className="tabular-nums w-24 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-right text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none transition-colors duration-150 hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)]"
              />
            </div>
          </div>

          {(issue.labels || []).length > 0 && (
            <div className="border-t border-[var(--border-default)]/70 pt-3">
              <div className="mb-2 text-xs text-[var(--text-secondary)]">Labels</div>
              <div className="flex flex-wrap gap-1.5">
                {issue.labels.map((l: any) => (
                  <Chip key={l.id} dotColor={l.color}>
                    {l.name}
                  </Chip>
                ))}
              </div>
            </div>
          )}
        </aside>
      </div>
      {issue.description?.trim() && (
        <DescriptionReaderModal
          open={readerOpen}
          onClose={() => setReaderOpen(false)}
          issueKey={issue.issue_key}
          title={issue.title}
          description={issue.description}
        />
      )}
    </div>
  );
}
