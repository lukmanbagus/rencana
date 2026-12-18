import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PRIORITY_META, type Priority } from '@rencana/shared';
import { ArrowLeft, Paperclip, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import { api, avatarUrlFor, formatShortDate } from '../lib/api';
import { Avatar, Button, Chip, StateDot } from './ui';
import { RichTextEditor, RichTextViewer } from './RichText';
import type { MemberItem, StateItem } from './ProjectViews';

export function IssueDetailView({
  workspaceId,
  projectId,
  issueId,
  states,
  members,
  onBack,
  onDeleted,
}: {
  workspaceId: string;
  projectId: string;
  issueId: string;
  states: StateItem[];
  members: MemberItem[];
  onBack: () => void;
  onDeleted: () => void;
}) {
  const qc = useQueryClient();
  const [tab, setTab] = useState<'comments' | 'activity' | 'runs'>('comments');
  const [commentBody, setCommentBody] = useState('');
  const [subtaskTitle, setSubtaskTitle] = useState('');
  const [uploading, setUploading] = useState(false);

  // Title editing
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');

  // Description editing
  const [editingDesc, setEditingDesc] = useState(false);
  const [descDraft, setDescDraft] = useState('');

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
    return <div className="p-8 text-sm text-[var(--text-secondary)]">Loading issue...</div>;
  }

  const doneSubs = (issue.subtasks || []).filter((s: any) => s.state_category === 'completed').length;
  const currentState = states.find((s) => s.id === issue.state_id);
  const currentPriorityMeta = PRIORITY_META[issue.priority as Priority] || PRIORITY_META.none;

  return (
    <div className="rencana-view-enter flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-2.5 sm:h-16 sm:gap-3 sm:px-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-muted)] active:scale-[0.98] transition cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <span className="hidden truncate text-sm text-[var(--text-secondary)] sm:inline">{issue.project_name} / Work items /</span>
        <span className="font-mono-code shrink-0 text-xs text-[var(--text-secondary)]">{issue.issue_key}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)] transition sm:px-3.5">
            <Paperclip className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{uploading ? 'Uploading...' : 'Attach file'}</span>
            <input type="file" className="hidden" onChange={uploadFile} />
          </label>
          <Button variant="ghost" className="px-2.5 py-2" onClick={handleDelete} aria-label="Delete issue">
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      </div>

      {/* Two-column body */}
      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto px-4 pb-6 sm:px-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-5 sm:px-2">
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
                  className="min-w-0 flex-1 rounded-[14px] border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-3 py-1.5 text-xl font-semibold leading-7 text-[var(--text-primary)] outline-none sm:text-2xl sm:leading-8"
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
              <div className="group flex items-start justify-between gap-2 rounded-[14px] px-2 py-1.5 -mx-2 hover:bg-[var(--bg-subtle)]/50 transition sm:gap-3 sm:px-3 sm:-mx-3">
                <h1
                  onClick={() => {
                    setTitleDraft(issue.title || '');
                    setEditingTitle(true);
                  }}
                  title="Click to edit title"
                  className="min-w-0 flex-1 cursor-pointer text-xl font-semibold leading-7 text-[var(--text-primary)] sm:text-2xl sm:leading-8"
                >
                  {issue.title}
                </h1>
                <button
                  type="button"
                  onClick={() => {
                    setTitleDraft(issue.title || '');
                    setEditingTitle(true);
                  }}
                  className="mt-0.5 inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] opacity-100 hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer md:opacity-0 md:group-hover:opacity-100"
                >
                  <Pencil className="h-3 w-3" /> Edit
                </button>
              </div>
            )}
            <div className="mt-3">
              {editingDesc ? (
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
                        <Button variant="secondary" className="py-1 text-xs" onClick={() => setEditingDesc(false)}>
                          Cancel
                        </Button>
                        <Button variant="primary" className="py-1 text-xs" onClick={saveDescription}>
                          Save description
                        </Button>
                      </div>
                    </>
                  }
                />
              ) : (
                <div className="group flex items-center justify-between gap-3 rounded-[16px] border border-transparent px-3 py-2.5 -mx-3 hover:border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)]/50 transition">
                  <div
                    onClick={() => {
                      if (!issue.description) {
                        setDescDraft('');
                        setEditingDesc(true);
                      }
                    }}
                    className={`min-w-0 flex-1 ${!issue.description ? 'cursor-pointer' : ''}`}
                  >
                    <RichTextViewer
                      content={issue.description}
                      emptyText="No description yet. Click to add rich text or images..."
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDescDraft(issue.description || '');
                      setEditingDesc(true);
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] opacity-100 hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] transition cursor-pointer md:opacity-0 md:group-hover:opacity-100"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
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
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent-primary)] transition"
                  >
                    <Paperclip className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                    {att.filename}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Subtasks */}
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <span>Subtasks</span>
              <span className="font-normal text-[var(--text-secondary)]">
                {doneSubs}/{(issue.subtasks || []).length}
              </span>
            </div>
            <div className="divide-y divide-[var(--border-subtle)]">
              {(issue.subtasks || []).map((sub: any) => {
                const isDone = sub.state_category === 'completed';
                const doneState = states.find((s) => s.category === 'completed');
                const todoState = states.find((s) => s.category === 'unstarted');
                return (
                  <div key={sub.id} className="flex items-center gap-2.5 py-2.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const target = isDone ? todoState?.id : doneState?.id;
                        if (!target) return;
                        await api(`/api/workspaces/${workspaceId}/issues/${sub.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ stateId: target }),
                        });
                        refreshIssue();
                      }}
                      className={`grid h-[18px] w-[18px] place-items-center rounded-[6px] border text-[11px] font-bold transition cursor-pointer ${
                        isDone
                          ? 'border-green-500 bg-green-500 text-white'
                          : 'border-[var(--text-muted)] bg-transparent'
                      }`}
                    >
                      {isDone ? '✓' : ''}
                    </button>
                    <span className="font-mono-code text-xs text-[var(--text-secondary)]">{sub.issue_key}</span>
                    <span className={`text-sm ${isDone ? 'line-through text-[var(--text-secondary)]' : ''}`}>
                      {sub.title}
                    </span>
                  </div>
                );
              })}
            </div>
            <form onSubmit={addSubtask} className="mt-2 flex gap-2">
              <input
                value={subtaskTitle}
                onChange={(e) => setSubtaskTitle(e.target.value)}
                placeholder="Add a subtask..."
                className="flex-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs outline-none focus:border-[var(--accent-primary)]"
              />
              <Button type="submit" variant="secondary" className="py-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" /> Add
              </Button>
            </form>
          </div>

          {/* Activity Tabs */}
          <div className="flex gap-4 overflow-x-auto whitespace-nowrap border-b border-[var(--border-default)] sm:gap-5">
            {[
              ['comments', `Comments ${(issue.comments || []).length}`],
              ['activity', `Activity ${(issue.activity || []).length}`],
              ['runs', `Agent runs ${(issue.agentRuns || []).length}`],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k as any)}
                className={`pb-2.5 text-[13px] transition cursor-pointer ${
                  tab === k
                    ? 'border-b-[3px] border-[var(--accent-vibrant)] font-semibold text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {tab === 'comments' && (
            <div className="space-y-3">
              {(issue.comments || []).map((cm: any) => (
                <div key={cm.id} className="group flex gap-2.5">
                  <Avatar
                    name={cm.author_name}
                    isAgent={Boolean(cm.author_is_agent)}
                    avatarUrl={avatarUrlFor(cm.author_id, cm.author_avatar_key)}
                    size={28}
                  />
                  <div className="flex-1 rounded-[18px] bg-[var(--bg-subtle)] px-4 py-3">
                    <div className="mb-1 flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--text-primary)]">{cm.author_name}</span>
                        {Boolean(cm.author_is_agent) && <Chip dark>AI AGENT</Chip>}
                        <span>· {formatShortDate(cm.created_at)}</span>
                        {cm.edited_at && <span className="italic text-[11px]">(edited)</span>}
                      </div>
                      <div className="flex items-center gap-1 opacity-100 transition md:opacity-0 md:group-hover:opacity-100">
                        <button
                          type="button"
                          title="Edit comment"
                          onClick={() => {
                            setEditingCommentId(cm.id);
                            setCommentDraft(cm.body);
                          }}
                          className="rounded-md p-1 hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Delete comment"
                          onClick={() => deleteComment(cm.id)}
                          className="rounded-md p-1 hover:bg-[var(--bg-canvas)] hover:text-red-500 cursor-pointer"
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
              {(issue.activity || []).map((act: any) => (
                <div key={act.id} className="flex items-center justify-between rounded-xl bg-[var(--bg-subtle)] px-3.5 py-2.5">
                  <span>
                    <b className="text-[var(--text-primary)]">{act.actor_name}</b> · {act.action}
                  </span>
                  <span>{formatShortDate(act.created_at)}</span>
                </div>
              ))}
            </div>
          )}

          {tab === 'runs' && (
            <div className="space-y-2 text-xs">
              {(issue.agentRuns || []).length === 0 ? (
                <p className="text-[var(--text-secondary)]">
                  No agent runs reported yet. Agents can call the <code className="font-mono-code">report_agent_run</code> MCP tool.
                </p>
              ) : (
                issue.agentRuns.map((r: any) => (
                  <div key={r.id} className="rounded-2xl bg-[var(--bg-subtle)] p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[var(--text-primary)]">{r.agent_name}</span>
                      <Chip
                        dotColor={
                          r.status === 'succeeded' ? '#16A34A' : r.status === 'failed' ? '#DC2626' : '#F59E0B'
                        }
                      >
                        {r.status}
                      </Chip>
                    </div>
                    {r.summary && <p className="mt-1.5 text-[var(--text-body)]">{r.summary}</p>}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Right 320px Properties Panel */}
        <aside className="h-fit space-y-3.5 rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:rounded-[24px] sm:p-5">
          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">State</span>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] pl-2.5 pr-3 py-1.5 shadow-2xs focus-within:border-[var(--accent-primary)] hover:border-[var(--text-muted)] transition">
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
            <span className="text-[var(--text-secondary)]">Priority</span>
            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] pl-2.5 pr-3 py-1.5 shadow-2xs focus-within:border-[var(--accent-primary)] hover:border-[var(--text-muted)] transition">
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
            <span className="text-[var(--text-secondary)]">Assignee</span>
            <select
              value={issue.assignee_id || ''}
              onChange={(e) => patchIssue({ assigneeId: e.target.value || null })}
              className="max-w-[170px] rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] transition cursor-pointer"
            >
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">Delegate (AI)</span>
            <select
              value={issue.delegate_id || ''}
              onChange={(e) => patchIssue({ delegateId: e.target.value || null })}
              className="max-w-[170px] rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] transition cursor-pointer"
            >
              <option value="">None</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">Due date</span>
            <input
              type="date"
              value={issue.due_date ? new Date(issue.due_date).toISOString().slice(0, 10) : ''}
              onChange={(e) => patchIssue({ dueDate: e.target.value ? new Date(e.target.value).getTime() : null })}
              className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] transition"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-[13px]">
            <span className="text-[var(--text-secondary)]">Estimate (hrs)</span>
            <input
              type="number"
              min={0}
              step={0.5}
              defaultValue={issue.estimate ?? ''}
              onBlur={(e) => patchIssue({ estimate: e.target.value ? Number(e.target.value) : null })}
              className="w-24 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-right text-xs font-medium text-[var(--text-primary)] shadow-2xs outline-none hover:border-[var(--text-muted)] focus:border-[var(--accent-primary)] transition"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
