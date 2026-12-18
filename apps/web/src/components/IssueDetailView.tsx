import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PRIORITY_META, type Priority } from '@rencana/shared';
import { ArrowLeft, Paperclip, Plus, Send, Trash2 } from 'lucide-react';
import { api, formatShortDate } from '../lib/api';
import { Avatar, Button, Chip } from './ui';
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

  const { data, isLoading } = useQuery({
    queryKey: ['issue', workspaceId, issueId],
    queryFn: () => api<{ issue: any }>(`/api/workspaces/${workspaceId}/issues/${issueId}`),
  });

  const issue = data?.issue;
  const agents = members.filter((m) => m.is_agent);

  async function patchIssue(patch: Record<string, unknown>) {
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    qc.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
    qc.invalidateQueries({ queryKey: ['issues', workspaceId, projectId] });
  }

  async function postComment(e: React.FormEvent) {
    e.preventDefault();
    if (!commentBody.trim()) return;
    await api(`/api/workspaces/${workspaceId}/issues/${issueId}/comments`, {
      method: 'POST',
      body: JSON.stringify({ body: commentBody.trim() }),
    });
    setCommentBody('');
    qc.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
  }

  async function addSubtask(e: React.FormEvent) {
    e.preventDefault();
    if (!subtaskTitle.trim()) return;
    await api(`/api/workspaces/${workspaceId}/projects/${projectId}/issues`, {
      method: 'POST',
      body: JSON.stringify({ title: subtaskTitle.trim(), parentId: issueId }),
    });
    setSubtaskTitle('');
    qc.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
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
      qc.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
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

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex h-16 items-center gap-3 px-6">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-canvas)] px-3 py-1.5 text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-muted)] cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back
        </button>
        <span className="text-sm text-[var(--text-secondary)]">{issue.project_name} / Work items /</span>
        <span className="font-mono-code text-xs text-[var(--text-secondary)]">{issue.issue_key}</span>
        <div className="ml-auto flex items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]">
            <Paperclip className="h-3.5 w-3.5" />
            {uploading ? 'Uploading...' : 'Attach file'}
            <input type="file" className="hidden" onChange={uploadFile} />
          </label>
          <Button variant="ghost" onClick={handleDelete} aria-label="Delete issue">
            <Trash2 className="h-4 w-4 text-red-500" />
          </Button>
        </div>
      </div>

      {/* Two-column body */}
      <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto px-6 pb-6 lg:grid-cols-[1fr_320px]">
        <div className="flex flex-col gap-5 px-2">
          <div>
            <h1 className="text-2xl font-semibold leading-8 text-[var(--text-primary)]">{issue.title}</h1>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--text-body)]">
              {issue.description || 'No description provided yet.'}
            </p>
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
                    className="inline-flex items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs font-medium hover:border-[var(--accent-primary)]"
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
                        qc.invalidateQueries({ queryKey: ['issue', workspaceId, issueId] });
                      }}
                      className={`grid h-[18px] w-[18px] place-items-center rounded-[6px] border text-[11px] font-bold cursor-pointer ${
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
          <div className="border-b border-[var(--border-default)] flex gap-5">
            {[
              ['comments', `Comments ${(issue.comments || []).length}`],
              ['activity', `Activity ${(issue.activity || []).length}`],
              ['runs', `Agent runs ${(issue.agentRuns || []).length}`],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k as any)}
                className={`pb-2.5 text-[13px] cursor-pointer ${
                  tab === k
                    ? 'border-b-[3px] border-[var(--accent-vibrant)] font-semibold text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {tab === 'comments' && (
            <div className="space-y-3">
              {(issue.comments || []).map((cm: any) => (
                <div key={cm.id} className="flex gap-2.5">
                  <Avatar name={cm.author_name} isAgent={Boolean(cm.author_is_agent)} size={28} />
                  <div className="flex-1 rounded-[18px] bg-[var(--bg-subtle)] px-4 py-3">
                    <div className="mb-1 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="font-semibold text-[var(--text-primary)]">{cm.author_name}</span>
                      {Boolean(cm.author_is_agent) && <Chip dark>AI AGENT</Chip>}
                      <span>· {formatShortDate(cm.created_at)}</span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm leading-5 text-[var(--text-primary)]">{cm.body}</p>
                  </div>
                </div>
              ))}

              <form
                onSubmit={postComment}
                className="flex items-center gap-2 rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2 pl-4"
              >
                <input
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a comment… type @ to mention someone or an agent"
                  className="flex-1 bg-transparent text-sm outline-none"
                />
                <Button type="submit" variant="primary" className="py-1.5">
                  <Send className="h-3.5 w-3.5" /> Send
                </Button>
              </form>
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
        <aside className="h-fit space-y-3.5 rounded-[24px] bg-[var(--bg-subtle)] p-5">
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">State</span>
            <select
              value={issue.state_id}
              onChange={(e) => patchIssue({ stateId: e.target.value })}
              className="rounded-full bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium outline-none cursor-pointer"
            >
              {states.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">Priority</span>
            <select
              value={issue.priority}
              onChange={(e) => patchIssue({ priority: e.target.value as Priority })}
              className="rounded-full bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium outline-none cursor-pointer"
            >
              {Object.entries(PRIORITY_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">Assignee</span>
            <select
              value={issue.assignee_id || ''}
              onChange={(e) => patchIssue({ assigneeId: e.target.value || null })}
              className="max-w-[170px] rounded-full bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium outline-none cursor-pointer"
            >
              <option value="">Unassigned</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">Delegate (AI)</span>
            <select
              value={issue.delegate_id || ''}
              onChange={(e) => patchIssue({ delegateId: e.target.value || null })}
              className="max-w-[170px] rounded-full bg-[var(--avatar-agent-bg)] px-3 py-1 text-xs font-medium text-[var(--avatar-agent-fg)] outline-none cursor-pointer"
            >
              <option value="">None</option>
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">Due date</span>
            <input
              type="date"
              value={issue.due_date ? new Date(issue.due_date).toISOString().slice(0, 10) : ''}
              onChange={(e) => patchIssue({ dueDate: e.target.value ? new Date(e.target.value).getTime() : null })}
              className="rounded-full bg-[var(--bg-canvas)] px-3 py-1 text-xs font-medium outline-none"
            />
          </div>

          <div className="flex items-center justify-between text-[13px]">
            <span className="text-[var(--text-secondary)]">Estimate (hrs)</span>
            <input
              type="number"
              min={0}
              step={0.5}
              defaultValue={issue.estimate ?? ''}
              onBlur={(e) => patchIssue({ estimate: e.target.value ? Number(e.target.value) : null })}
              className="w-20 rounded-full bg-[var(--bg-canvas)] px-3 py-1 text-right text-xs font-medium outline-none"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
