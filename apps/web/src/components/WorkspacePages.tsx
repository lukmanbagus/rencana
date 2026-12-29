import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { startRegistration } from '@simplewebauthn/browser';
import {
  Bot,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  FolderLock,
  GanttChart,
  Inbox,
  Kanban,
  KeyRound,
  Loader2,
  Mail,
  Moon,
  Plus,
  Search,
  Send,
  Shield,
  Sun,
  Table2,
  Trash2,
} from 'lucide-react';
import type { AiApiPreset, AiConnectionMode, LocalCliPreset } from '@rencana/shared';
import { api, avatarUrlFor, formatShortDate } from '../lib/api';
import { LanguageToggle, useI18n, type Locale } from '../lib/i18n';
import { Avatar, Button, Chip, Modal } from './ui';
import {
  TablerApi,
  TablerBrandCloudflare,
  TablerBucket,
  TablerClock,
  TablerCloudCheck,
  TablerDatabase,
  TablerMailFast,
  TablerPlugConnected,
  TablerRefresh,
  TablerServerBolt,
  TablerSparkles,
  TablerTerminal2,
} from './TablerIcons';

// --- S06 Home & Inbox ---

export function InboxPage({
  workspaceId,
  onSelectIssue,
}: {
  workspaceId: string;
  onSelectIssue: (projectId: string, issueId: string) => void;
}) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const { data } = useQuery({
    queryKey: ['notifications', workspaceId],
    queryFn: () => api<{ notifications: any[] }>(`/api/workspaces/${workspaceId}/notifications`),
  });

  const notifications = data?.notifications || [];
  const unread = notifications.filter((n) => !n.read_at).length;
  const visible = filter === 'unread' ? notifications.filter((n) => !n.read_at) : notifications;

  async function markAllRead() {
    await api(`/api/workspaces/${workspaceId}/notifications/read-all`, { method: 'POST' });
    qc.invalidateQueries({ queryKey: ['notifications', workspaceId] });
  }

  function handleOpenNotification(n: any, issueId?: string | null, projectId?: string | null) {
    if (!n.read_at) {
      api(`/api/workspaces/${workspaceId}/notifications/${n.id}/read`, { method: 'POST' })
        .then(() => qc.invalidateQueries({ queryKey: ['notifications', workspaceId] }))
        .catch(() => {});
    }
    if (issueId) {
      onSelectIssue(projectId || '', issueId);
    }
  }

  return (
    <div className="rencana-view-enter flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[860px]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-semibold tracking-[-0.015em]">{t('inbox.title')}</h1>
            <Chip dotColor={unread > 0 ? '#D14200' : '#9CA3AF'}>
              {unread} {t('common.unread').toLowerCase()}
            </Chip>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-0.5 rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50">
              {([
                ['all', t('common.all')],
                ['unread', t('common.unread')],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilter(k)}
                  className={`rencana-press rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                    filter === k
                      ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <Button variant="secondary" className="py-1.5 text-xs" onClick={markAllRead} disabled={unread === 0}>
              {t('inbox.markAllRead')}
            </Button>
          </div>
        </div>

        <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 sm:p-5">
          <h2 className="mb-3 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
            {t('inbox.recent')}
          </h2>
          {visible.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-14 text-center">
              <div className="mb-3 grid h-11 w-11 place-items-center rounded-2xl bg-[var(--bg-canvas)] text-[var(--text-muted)]">
                <Inbox className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {filter === 'unread' ? t('inbox.emptyUnread') : t('inbox.emptyAll')}
              </p>
              <p className="mt-1 max-w-xs text-xs text-[var(--text-secondary)]">{t('inbox.emptyDesc')}</p>
            </div>
          ) : (
            <div className="space-y-2">
              {visible.map((n) => {
                const p = JSON.parse(n.payload || '{}');
                const issueId = n.issue_id || p.issueId || null;
                const projectId = n.project_id || p.projectId || null;
                const isRead = Boolean(n.read_at);
                return (
                  <button
                    key={n.id}
                    type="button"
                    disabled={!issueId}
                    onClick={() => handleOpenNotification(n, issueId, projectId)}
                    className={`rencana-card-shadow flex w-full items-center justify-between gap-3 rounded-[16px] border px-4 py-3.5 text-left ${
                      isRead
                        ? 'border-transparent bg-[var(--bg-surface)]/75 opacity-80'
                        : 'border-[var(--border-default)]/70 bg-[var(--bg-surface)]'
                    } ${issueId ? 'cursor-pointer hover:border-[var(--accent-primary)]/40' : 'cursor-default'}`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isRead ? 'bg-transparent' : 'bg-[var(--accent-primary)]'
                        }`}
                      />
                      <div className="min-w-0">
                        <div
                          className={`truncate text-sm ${
                            isRead ? 'font-medium text-[var(--text-body)]' : 'font-semibold text-[var(--text-primary)]'
                          }`}
                        >
                          {p.issueKey ? `${p.issueKey} · ${p.title}` : p.title || n.type}
                        </div>
                        {p.preview && <div className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">{p.preview}</div>}
                      </div>
                    </div>
                    <span className="tabular-nums shrink-0 text-xs text-[var(--text-muted)]">
                      {formatShortDate(n.created_at)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// --- S13-S14 Members & Invitations ---

export function MembersPage({
  workspaceId,
  currentUserId,
}: {
  workspaceId: string;
  currentUserId?: string;
}) {
  const qc = useQueryClient();
  const { t } = useI18n();
  const [filter, setFilter] = useState<'all' | 'people' | 'agents'>('all');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member' | 'guest'>('member');
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [initializedInviteProjects, setInitializedInviteProjects] = useState(false);
  const [inviteLink, setInviteLink] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [editingMember, setEditingMember] = useState<{ id: string; name: string; projectIds: string[] } | null>(null);
  const [savingAccess, setSavingAccess] = useState(false);
  const [removingMember, setRemovingMember] = useState<{
    id: string;
    name: string;
    email: string;
    role: string;
    is_agent: number;
    avatar_key?: string | null;
  } | null>(null);
  const [removingBusy, setRemovingBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const [removedNotice, setRemovedNotice] = useState('');

  const { data } = useQuery({
    queryKey: ['members', workspaceId],
    queryFn: () => api<{ members: any[]; invitations: any[]; projects?: any[] }>(`/api/workspaces/${workspaceId}/members`),
  });

  const allMembers = data?.members || [];
  const invitations = data?.invitations || [];
  const workspaceProjects = data?.projects || [];
  const projectMap = new Map(workspaceProjects.map((p: any) => [p.id, p]));

  useEffect(() => {
    setInitializedInviteProjects(false);
  }, [workspaceId]);

  useEffect(() => {
    if (!initializedInviteProjects && workspaceProjects.length > 0) {
      setInviteProjectIds(workspaceProjects.map((p: any) => p.id));
      setInitializedInviteProjects(true);
    }
  }, [initializedInviteProjects, workspaceProjects]);

  const filtered = allMembers.filter((m) =>
    filter === 'all' ? true : filter === 'agents' ? Boolean(m.is_agent) : !m.is_agent
  );

  function toggleInviteProject(pid: string) {
    setInviteProjectIds((cur) => (cur.includes(pid) ? cur.filter((id) => id !== pid) : [...cur, pid]));
  }

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    const res = await api<{ inviteUrl: string }>(`/api/workspaces/${workspaceId}/invitations`, {
      method: 'POST',
      body: JSON.stringify({
        email: inviteEmail.trim(),
        role: inviteRole,
        projectIds: inviteRole === 'admin' ? [] : inviteProjectIds,
      }),
    });
    setInviteEmail('');
    setInviteLink(res.inviteUrl);
    setCopiedInvite(false);
    qc.invalidateQueries({ queryKey: ['members', workspaceId] });
  }

  async function saveMemberProjectAccess() {
    if (!editingMember) return;
    setSavingAccess(true);
    try {
      await api(`/api/workspaces/${workspaceId}/members/${editingMember.id}/projects`, {
        method: 'PUT',
        body: JSON.stringify({ projectIds: editingMember.projectIds }),
      });
      setEditingMember(null);
      qc.invalidateQueries({ queryKey: ['members', workspaceId] });
      qc.invalidateQueries({ queryKey: ['projects', workspaceId] });
    } finally {
      setSavingAccess(false);
    }
  }

  async function confirmRemoveMember() {
    if (!removingMember) return;
    setRemovingBusy(true);
    setRemoveError('');
    try {
      await api(`/api/workspaces/${workspaceId}/members/${removingMember.id}`, {
        method: 'DELETE',
      });
      const removedName = removingMember.name;
      setRemovingMember(null);
      setRemovedNotice(`${removedName} — ${t('members.removedToast')}`);
      setTimeout(() => setRemovedNotice(''), 4500);
      qc.invalidateQueries({ queryKey: ['members', workspaceId] });
      qc.invalidateQueries({ queryKey: ['project-meta'] });
      qc.invalidateQueries({ queryKey: ['agents', workspaceId] });
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : 'Failed to remove member');
    } finally {
      setRemovingBusy(false);
    }
  }

  return (
    <div className="rencana-view-enter flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[1120px]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-[-0.015em]">{t('members.title')}</h1>
          <div className="flex gap-1 rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50">
            {[
              ['all', `All (${allMembers.length})`],
              ['people', `People (${allMembers.filter((m) => !m.is_agent).length})`],
              ['agents', `AI agents (${allMembers.filter((m) => m.is_agent).length})`],
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k as any)}
                className={`rencana-press tabular-nums rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  filter === k
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {removedNotice && (
          <div className="rencana-view-enter rencana-callout-success mb-4 flex items-center justify-between gap-2 rounded-[14px] px-4 py-2.5 text-xs font-medium">
            <span>{removedNotice}</span>
            <button
              type="button"
              onClick={() => setRemovedNotice('')}
              className="rencana-press shrink-0 font-semibold underline-offset-2 hover:underline cursor-pointer"
            >
              {t('common.close')}
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
          <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4">
            <div className="space-y-2">
              {filtered.map((m) => {
                const isFullAccess = m.role === 'owner' || m.role === 'admin';
                const memberProjIds: string[] = m.project_ids || [];
                return (
                  <div
                    key={m.id}
                    className="rencana-card-shadow flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <Avatar
                        name={m.name}
                        isAgent={Boolean(m.is_agent)}
                        avatarUrl={avatarUrlFor(m.id, m.avatar_key)}
                        size={34}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-sm font-semibold">
                          <span className="truncate">{m.name}</span>
                          {Boolean(m.is_agent) && <Chip dark>AI AGENT</Chip>}
                        </div>
                        <div className="truncate text-xs text-[var(--text-secondary)]">{m.email}</div>
                        {!isFullAccess && (
                          <div className="mt-1 flex flex-wrap items-center gap-1">
                            {memberProjIds.length === 0 ? (
                              <span className="text-[11px] text-[var(--text-muted)]">
                                {m.is_agent ? 'All projects (default)' : 'No project access'}
                              </span>
                            ) : (
                              memberProjIds.map((pid) => {
                                const p = projectMap.get(pid);
                                if (!p) return null;
                                return (
                                  <span
                                    key={pid}
                                    className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-body)]"
                                  >
                                    <span style={{ background: p.color || '#FF6B1A' }} className="h-1.5 w-1.5 rounded-full" />
                                    {p.name}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {!isFullAccess && workspaceProjects.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setEditingMember({ id: m.id, name: m.name, projectIds: [...memberProjIds] })}
                          className="rencana-press inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                        >
                          <FolderLock className="h-3 w-3" /> Projects
                        </button>
                      )}
                      <Chip className="capitalize">{m.role}</Chip>
                      {m.role !== 'owner' && m.id !== currentUserId && (
                        <button
                          type="button"
                          title={`${t('members.removeTitle')} (${m.name})`}
                          aria-label={`${t('members.removeTitle')} ${m.name}`}
                          onClick={() => {
                            setRemoveError('');
                            setRemovingMember({
                              id: m.id,
                              name: m.name,
                              email: m.email,
                              role: m.role,
                              is_agent: m.is_agent,
                              avatar_key: m.avatar_key,
                            });
                          }}
                          className="rencana-press grid h-7 w-7 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="h-fit rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-2xs">
            <h2 className="text-base font-semibold">{t('members.inviteTitle')}</h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t('members.inviteDesc')}</p>
            <form onSubmit={sendInvite} className="mt-4 space-y-3">
              <input
                required
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="teammate@domain.com"
                className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/12"
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as any)}
                className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none transition-colors duration-150 focus:border-[var(--accent-primary)] cursor-pointer"
              >
                <option value="member">Member</option>
                <option value="admin">Admin</option>
                <option value="guest">Guest (client access)</option>
              </select>

              {inviteRole === 'admin' ? (
                <p className="rounded-[12px] bg-[var(--bg-subtle)] px-3 py-2 text-[11px] text-[var(--text-secondary)]">
                  Admins automatically have access to all projects in this workspace.
                </p>
              ) : (
                workspaceProjects.length > 0 && (
                  <div className="rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-subtle)]/60 p-3">
                    <div className="mb-2 flex items-center justify-between text-xs font-semibold text-[var(--text-body)]">
                      <span className="tabular-nums">
                        Project Access ({inviteProjectIds.length}/{workspaceProjects.length})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setInviteProjectIds(
                            inviteProjectIds.length === workspaceProjects.length ? [] : workspaceProjects.map((p: any) => p.id)
                          )
                        }
                        className="text-[11px] font-medium text-[var(--accent-primary)] hover:underline cursor-pointer"
                      >
                        {inviteProjectIds.length === workspaceProjects.length ? 'Clear' : 'Select all'}
                      </button>
                    </div>
                    <div className="max-h-36 space-y-1.5 overflow-y-auto">
                      {workspaceProjects.map((p: any) => (
                        <label key={p.id} className="flex items-center gap-2 text-xs text-[var(--text-body)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={inviteProjectIds.includes(p.id)}
                            onChange={() => toggleInviteProject(p.id)}
                            className="h-3.5 w-3.5 rounded accent-[var(--accent-primary)]"
                          />
                          <span style={{ background: p.color || '#FF6B1A' }} className="h-2.5 w-2.5 shrink-0 rounded-[4px]" />
                          <span className="truncate">{p.name}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )
              )}

              <Button type="submit" variant="primary" className="w-full">
                <Send className="h-3.5 w-3.5" /> {t('members.sendInvite')}
              </Button>
            </form>
            {inviteLink && (
              <div className="rencana-callout-success mt-3 rounded-[14px] p-3 text-xs">
                <div className="mb-1.5 flex items-center justify-between gap-2 font-semibold">
                  <span>Invitation created</span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(inviteLink);
                      setCopiedInvite(true);
                      setTimeout(() => setCopiedInvite(false), 1600);
                    }}
                    className="rencana-press inline-flex items-center gap-1 rounded-full bg-current/10 px-2.5 py-0.5 text-[11px] font-semibold hover:bg-current/15 cursor-pointer"
                  >
                    {copiedInvite ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    {copiedInvite ? 'Copied' : 'Copy link'}
                  </button>
                </div>
                <div className="font-mono-code break-all text-[11px] opacity-90">{inviteLink}</div>
              </div>
            )}

            {invitations.length > 0 && (
              <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
                <h3 className="tabular-nums mb-2.5 text-xs font-semibold">Pending Invitations ({invitations.length})</h3>
                <div className="space-y-2">
                  {invitations.map((inv) => {
                    const invProjIds: string[] = inv.project_ids || [];
                    return (
                      <div key={inv.id} className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--bg-subtle)] px-3 py-2.5">
                        <div className="min-w-0">
                          <div className="truncate text-xs font-semibold">{inv.email}</div>
                          <div className="truncate text-[11px] text-[var(--text-secondary)]">
                            {inv.role}
                            {inv.role !== 'admin' && invProjIds.length > 0
                              ? ` · ${invProjIds.map((pid) => projectMap.get(pid)?.name).filter(Boolean).join(', ')}`
                              : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={async () => {
                            await api(`/api/workspaces/${workspaceId}/invitations/${inv.id}`, { method: 'DELETE' });
                            qc.invalidateQueries({ queryKey: ['members', workspaceId] });
                          }}
                          className="rencana-press shrink-0 rounded-md px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title={`Project Access — ${editingMember?.name || ''}`}
        widthClass="max-w-[440px]"
      >
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">
            Select which projects this member can view and work on.
          </p>
          <div className="max-h-60 space-y-1.5 overflow-y-auto rounded-[16px] bg-[var(--bg-subtle)] p-3">
            {workspaceProjects.map((p: any) => {
              const checked = editingMember?.projectIds.includes(p.id) || false;
              return (
                <label key={p.id} className="flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-sm transition-colors duration-150 hover:bg-[var(--bg-surface)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setEditingMember((cur) =>
                        cur
                          ? {
                              ...cur,
                              projectIds: cur.projectIds.includes(p.id)
                                ? cur.projectIds.filter((id) => id !== p.id)
                                : [...cur.projectIds, p.id],
                            }
                          : null
                      )
                    }
                    className="h-4 w-4 rounded accent-[var(--accent-primary)]"
                  />
                  <span style={{ background: p.color || '#FF6B1A' }} className="h-3 w-3 shrink-0 rounded-[4px]" />
                  <span className="truncate font-medium">{p.name}</span>
                </label>
              );
            })}
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setEditingMember(null)}>
              Cancel
            </Button>
            <Button type="button" variant="primary" disabled={savingAccess} onClick={saveMemberProjectAccess}>
              {savingAccess ? 'Saving...' : 'Save Access'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(removingMember)}
        onClose={() => !removingBusy && setRemovingMember(null)}
        title={t('members.removeTitle')}
        widthClass="max-w-[440px]"
      >
        {removingMember && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar
                  name={removingMember.name}
                  isAgent={Boolean(removingMember.is_agent)}
                  avatarUrl={avatarUrlFor(removingMember.id, removingMember.avatar_key)}
                  size={36}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                    <span className="truncate">{removingMember.name}</span>
                    {Boolean(removingMember.is_agent) && <Chip dark>AI AGENT</Chip>}
                  </div>
                  <div className="truncate text-xs text-[var(--text-secondary)]">{removingMember.email}</div>
                </div>
              </div>
              <Chip className="shrink-0 capitalize">{removingMember.role}</Chip>
            </div>

            <div className="rencana-callout-info flex items-start gap-2.5 rounded-[14px] px-3.5 py-3 text-xs leading-5">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 opacity-85" />
              <span>{t('members.removePreserveNote')}</span>
            </div>

            {removeError && (
              <div role="alert" className="rencana-callout-danger rounded-xl px-3 py-2 text-xs font-medium">
                {removeError}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3.5">
              <Button
                type="button"
                variant="secondary"
                disabled={removingBusy}
                onClick={() => setRemovingMember(null)}
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                variant="danger"
                disabled={removingBusy}
                onClick={confirmRemoveMember}
                className="whitespace-nowrap"
              >
                {removingBusy && <Loader2 className="rencana-spin-fast h-3.5 w-3.5" />}
                {removingBusy ? t('members.removing') : t('members.removeBtn')}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

// --- S17 AI Agents, API/Local CLI Connection & MCP Server ---

const API_PRESET_DEFAULTS: Record<AiApiPreset, { label: string; baseUrl: string; model: string; keyHint: string }> = {
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    keyHint: 'sk-proj-••••••••',
  },
  anthropic: {
    label: 'Anthropic',
    baseUrl: 'https://api.anthropic.com/v1',
    model: 'claude-sonnet-4-20250514',
    keyHint: 'sk-ant-••••••••',
  },
  gemini: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    keyHint: 'AIza••••••••',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    keyHint: 'sk-or-v1-••••••••',
  },
  ollama: {
    label: 'Ollama (HTTP)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: 'llama3.2',
    keyHint: 'Optional for local Ollama',
  },
  custom: {
    label: 'Custom API',
    baseUrl: 'https://api.example.com/v1',
    model: 'my-agent-model',
    keyHint: 'Bearer API key',
  },
};

const LOCAL_CLI_OPTIONS: Array<{ id: LocalCliPreset; label: string; cmdPreview: string }> = [
  { id: 'claude', label: 'Claude Code', cmdPreview: 'claude -p "<prompt>"' },
  { id: 'codex', label: 'Codex CLI', cmdPreview: 'codex exec "<prompt>"' },
  { id: 'gemini', label: 'Gemini CLI', cmdPreview: 'gemini -p "<prompt>"' },
  { id: 'opencode', label: 'OpenCode', cmdPreview: 'opencode run "<prompt>"' },
  { id: 'ollama', label: 'Ollama CLI', cmdPreview: 'ollama run <model>' },
  { id: 'custom', label: 'Custom CLI', cmdPreview: 'my-cli --prompt "{{prompt}}"' },
];

export function AgentsPage({ workspaceId }: { workspaceId: string }) {
  const qc = useQueryClient();
  const { t, locale } = useI18n();
  const [agentsTab, setAgentsTab] = useState<'connection' | 'agents'>('connection');
  const [openCreate, setOpenCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [role, setRole] = useState<'member' | 'admin' | 'guest'>('member');
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copiedTarget, setCopiedTarget] = useState<'key' | 'cmd' | 'bridge' | null>(null);
  const [mcpClientTab, setMcpClientTab] = useState<'claude' | 'codex' | 'gemini' | 'cursor'>('claude');

  // AI Provider & Local CLI Connection state
  const [aiEnabled, setAiEnabled] = useState(true);
  const [aiMode, setAiMode] = useState<AiConnectionMode>('api');
  const [apiPreset, setApiPreset] = useState<AiApiPreset>('openai');
  const [baseUrl, setBaseUrl] = useState(API_PRESET_DEFAULTS.openai.baseUrl);
  const [apiKey, setApiKey] = useState('');
  const [apiKeyMasked, setApiKeyMasked] = useState('');
  const [model, setModel] = useState(API_PRESET_DEFAULTS.openai.model);
  const [fetchedModels, setFetchedModels] = useState<Array<{ id: string; label?: string }>>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [modelsError, setModelsError] = useState('');
  const [modelsMeta, setModelsMeta] = useState('');
  const [modelActiveIdx, setModelActiveIdx] = useState(0);
  const modelPickerRef = useRef<HTMLDivElement>(null);
  const [cliTool, setCliTool] = useState<LocalCliPreset>('claude');
  const [bridgeUrl, setBridgeUrl] = useState('http://127.0.0.1:8788');
  const [bridgeToken, setBridgeToken] = useState('');
  const [cliCommand, setCliCommand] = useState('');
  const [cliModel, setCliModel] = useState('');
  const [defaultPrompt, setDefaultPrompt] = useState('');
  const [aiSaving, setAiSaving] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiFeedback, setAiFeedback] = useState<{ ok: boolean; msg: string; clis?: string[] } | null>(null);

  const filteredModels = useMemo(() => {
    const q = model.trim().toLowerCase();
    if (!q || fetchedModels.some((m) => m.id.toLowerCase() === q)) return fetchedModels;
    return fetchedModels.filter(
      (m) => m.id.toLowerCase().includes(q) || (m.label || '').toLowerCase().includes(q)
    );
  }, [fetchedModels, model]);

  useEffect(() => {
    setModelActiveIdx(0);
  }, [model, modelsOpen]);

  useEffect(() => {
    if (!modelsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (modelPickerRef.current && !modelPickerRef.current.contains(e.target as Node)) {
        setModelsOpen(false);
      }
    };
    window.addEventListener('mousedown', onOutside);
    return () => window.removeEventListener('mousedown', onOutside);
  }, [modelsOpen]);

  async function fetchApiModels() {
    setModelsLoading(true);
    setModelsError('');
    setModelsMeta('');
    try {
      const res = await api<{ ok: boolean; models: Array<{ id: string; label?: string }>; count: number; latencyMs: number; error?: string }>(
        `/api/workspaces/${workspaceId}/ai/models`,
        {
          method: 'POST',
          body: JSON.stringify({
            apiPreset,
            baseUrl: baseUrl.trim(),
            apiKey: apiKey.trim() || undefined,
          }),
        }
      );
      const list = res.models || [];
      setFetchedModels(list);
      setModelsMeta(`${list.length} ${t('agents.modelsFound')} · ${res.latencyMs} ms`);
      if (list.length > 0) {
        setModelsOpen(true);
      } else {
        setModelsError('No models returned by this endpoint. You can still type a model ID manually.');
      }
    } catch (err) {
      setModelsError(err instanceof Error ? err.message : 'Failed to fetch models');
    } finally {
      setModelsLoading(false);
    }
  }

  const { data } = useQuery({
    queryKey: ['agents', workspaceId],
    queryFn: () => api<{ agents: any[] }>(`/api/workspaces/${workspaceId}/agents`),
  });

  const aiConnQuery = useQuery({
    queryKey: ['ai-connection', workspaceId],
    queryFn: () => api<{ config: any; configured: boolean }>(`/api/workspaces/${workspaceId}/ai-connection`),
  });

  useEffect(() => {
    const cfg = aiConnQuery.data?.config;
    if (!cfg) return;
    setAiEnabled(cfg.enabled ?? true);
    setAiMode(cfg.mode || 'api');
    setApiPreset(cfg.apiPreset || 'openai');
    setBaseUrl(cfg.baseUrl || API_PRESET_DEFAULTS[(cfg.apiPreset as AiApiPreset) || 'openai'].baseUrl);
    setApiKeyMasked(cfg.apiKeyMasked || '');
    setModel(cfg.model || API_PRESET_DEFAULTS[(cfg.apiPreset as AiApiPreset) || 'openai'].model);
    setCliTool(cfg.cliTool || 'claude');
    setBridgeUrl(cfg.bridgeUrl || 'http://127.0.0.1:8788');
    setBridgeToken(cfg.bridgeToken || '');
    setCliCommand(cfg.cliCommand || '');
    setCliModel(cfg.cliModel || '');
    setDefaultPrompt(cfg.defaultPrompt || '');
  }, [aiConnQuery.data]);

  const agents = data?.agents || [];
  const mcpUrl = `${window.location.origin}/mcp`;
  const keyPlaceholder = createdKey || '<AGENT_API_KEY>';

  const mcpSnippets: Record<'claude' | 'codex' | 'gemini' | 'cursor', string> = {
    claude: `claude mcp add --transport http rencana ${mcpUrl} --header "Authorization: Bearer ${keyPlaceholder}"`,
    codex: `codex mcp add rencana --url ${mcpUrl} --bearer-token-env-var RENCANA_API_KEY`,
    gemini: `gemini mcp add --transport http rencana ${mcpUrl} --header "Authorization: Bearer ${keyPlaceholder}"`,
    cursor: JSON.stringify(
      {
        mcpServers: {
          rencana: {
            url: mcpUrl,
            headers: {
              Authorization: `Bearer ${keyPlaceholder}`,
            },
          },
        },
      },
      null,
      2
    ),
  };

  async function createAgent(e: React.FormEvent) {
    e.preventDefault();
    const res = await api<{ apiKey: { key: string } }>(`/api/workspaces/${workspaceId}/agents`, {
      method: 'POST',
      body: JSON.stringify({ name, description, role }),
    });
    setCreatedKey(res.apiKey.key);
    setName('');
    setDescription('');
    setOpenCreate(false);
    qc.invalidateQueries({ queryKey: ['agents', workspaceId] });
  }

  async function saveAiConnection(e: React.FormEvent) {
    e.preventDefault();
    setAiSaving(true);
    setAiFeedback(null);
    try {
      const res = await api<{ ok: boolean; config: any }>(`/api/workspaces/${workspaceId}/ai-connection`, {
        method: 'PUT',
        body: JSON.stringify({
          enabled: aiEnabled,
          mode: aiMode,
          apiPreset,
          baseUrl,
          apiKey: apiKey || undefined,
          model,
          cliTool,
          bridgeUrl,
          bridgeToken,
          cliCommand,
          cliModel,
          defaultPrompt,
        }),
      });
      setApiKey('');
      if (res.config?.apiKeyMasked) setApiKeyMasked(res.config.apiKeyMasked);
      setAiFeedback({
        ok: true,
        msg:
          aiMode === 'api'
            ? locale === 'id'
              ? `Koneksi API Agent (${API_PRESET_DEFAULTS[apiPreset].label} · ${model}) terenkripsi AES-GCM dan tersimpan.`
              : `API Agent connection (${API_PRESET_DEFAULTS[apiPreset].label} · ${model}) encrypted with AES-GCM and saved.`
            : locale === 'id'
              ? `Koneksi Local Agent CLI (${cliTool}) tersimpan. Siap digunakan untuk generate deskripsi work item.`
              : `Local Agent CLI connection (${cliTool}) saved and ready to generate work item descriptions.`,
      });
      qc.invalidateQueries({ queryKey: ['ai-connection', workspaceId] });
    } catch (err) {
      setAiFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : locale === 'id' ? 'Gagal menyimpan koneksi AI' : 'Failed to save AI connection',
      });
    } finally {
      setAiSaving(false);
    }
  }

  async function testAiConnection() {
    setAiTesting(true);
    setAiFeedback(null);
    try {
      if (aiMode === 'local_cli') {
        const cleanBridge = (bridgeUrl || 'http://127.0.0.1:8788').replace(/\/+$/, '');
        const headers: Record<string, string> = {};
        if (bridgeToken.trim()) headers.Authorization = `Bearer ${bridgeToken.trim()}`;
        const res = await fetch(`${cleanBridge}/health`, { headers });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Bridge responded with ${res.status}`);
        }
        const detected: string[] = Array.isArray(data.availableClis) ? data.availableClis : [];
        const hasChosen = cliTool === 'custom' || detected.includes(cliTool);
        setAiFeedback({
          ok: hasChosen,
          clis: detected,
          msg: hasChosen
            ? locale === 'id'
              ? `Terhubung ke Local Agent Bridge (${cleanBridge}). CLI "${cliTool}" siap digunakan.`
              : `Connected to Local Agent Bridge (${cleanBridge}). CLI "${cliTool}" is ready.`
            : locale === 'id'
              ? `Bridge aktif, tetapi CLI "${cliTool}" tidak ditemukan di PATH. Terdeteksi: ${detected.join(', ') || 'tidak ada'}.`
              : `Bridge is running, but "${cliTool}" was not found in PATH. Detected: ${detected.join(', ') || 'none'}.`,
        });
      } else {
        const res = await api<{ ok: boolean; provider?: string; model?: string; latencyMs?: number; error?: string }>(
          `/api/workspaces/${workspaceId}/ai/test`,
          { method: 'POST' }
        );
        setAiFeedback({
          ok: res.ok,
          msg: res.ok
            ? locale === 'id'
              ? `API Agent terhubung (${res.model || res.provider} · ${res.latencyMs} ms).`
              : `API Agent connected (${res.model || res.provider} · ${res.latencyMs} ms).`
            : res.error || (locale === 'id' ? 'Tes koneksi gagal' : 'Connection test failed'),
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : locale === 'id' ? 'Tes koneksi gagal' : 'Connection test failed';
      setAiFeedback({
        ok: false,
        msg:
          aiMode === 'local_cli' && (msg.includes('Failed to fetch') || msg.includes('NetworkError'))
            ? locale === 'id'
              ? `Local Agent Bridge tidak dapat dijangkau di ${bridgeUrl}. Jalankan "pnpm agent:bridge" di terminal lokal Anda.`
              : `Cannot reach Local Agent Bridge at ${bridgeUrl}. Run "pnpm agent:bridge" in your local terminal.`
            : msg,
      });
    } finally {
      setAiTesting(false);
    }
  }

  function copyText(txt: string, target: 'key' | 'cmd' | 'bridge') {
    navigator.clipboard.writeText(txt);
    setCopiedTarget(target);
    setTimeout(() => setCopiedTarget((cur) => (cur === target ? null : cur)), 1800);
  }

  return (
    <div className="rencana-view-enter flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[1040px] space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-[-0.015em]">{t('agents.title')}</h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t('agents.subtitle')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Agents section"
              className="flex gap-0.5 rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50"
            >
              {([
                ['connection', t('agents.tabConnection')],
                ['agents', `${t('agents.tabAgents')} (${agents.length})`],
              ] as const).map(([id, lbl]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={agentsTab === id}
                  type="button"
                  onClick={() => setAgentsTab(id)}
                  className={`rencana-press tabular-nums rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                    agentsTab === id
                      ? 'bg-[var(--bg-surface)] text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {agentsTab === 'agents' && (
              <Button variant="primary" className="py-1.5 text-xs" onClick={() => setOpenCreate(true)}>
                <Plus className="h-3.5 w-3.5" /> {t('agents.createAgent')}
              </Button>
            )}
          </div>
        </div>

        {/* Tab 1: AI Provider & Local Agent CLI Connection */}
        {agentsTab === 'connection' && (
        <form
          onSubmit={saveAiConnection}
          className="rencana-view-enter rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]">
                <TablerPlugConnected size={20} />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                    {t('agents.providerTitle')}
                  </h2>
                  <Chip dotColor={aiConnQuery.data?.configured ? '#16A34A' : '#9CA3AF'}>
                    {aiConnQuery.data?.configured
                      ? aiConnQuery.data.config?.mode === 'local_cli'
                        ? `Local CLI (${aiConnQuery.data.config?.cliTool})`
                        : `API (${aiConnQuery.data.config?.model})`
                      : 'Not connected'}
                  </Chip>
                </div>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t('agents.providerSubtitle')}</p>
              </div>
            </div>

            <button
              type="button"
              role="switch"
              aria-checked={aiEnabled}
              onClick={() => setAiEnabled((v) => !v)}
              className="rencana-press inline-flex shrink-0 items-center gap-2.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] py-1.5 pl-3 pr-2 text-xs font-medium text-[var(--text-body)] cursor-pointer select-none"
            >
              <span>{aiEnabled ? t('common.active') : t('common.inactive')}</span>
              <span
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors duration-150 ${
                  aiEnabled ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-muted)]'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-2xs transition-transform duration-150 ease-[var(--ease-out)] ${
                    aiEnabled ? 'translate-x-[18px]' : 'translate-x-[3px]'
                  }`}
                />
              </span>
            </button>
          </div>

          {/* Connection Mode Switcher */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {([
              ['api', t('agents.modeApiTitle'), t('agents.modeApiDesc'), TablerApi],
              ['local_cli', t('agents.modeCliTitle'), t('agents.modeCliDesc'), TablerTerminal2],
            ] as const).map(([m, title, desc, Icon]) => {
              const sel = aiMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => {
                    setAiMode(m);
                    setAiFeedback(null);
                  }}
                  className={`rencana-press rounded-[18px] border p-4 text-left cursor-pointer ${
                    sel
                      ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)] ring-2 ring-[var(--accent-primary)]/15 shadow-xs'
                      : 'border-[var(--border-default)] bg-[var(--bg-surface)]/55 hover:bg-[var(--bg-surface)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                      <Icon size={18} className={sel ? 'text-[var(--accent-vibrant)]' : 'text-[var(--text-secondary)]'} />
                      {title}
                    </span>
                    <span
                      className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border transition-colors duration-150 ${
                        sel ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]' : 'border-[var(--text-muted)]'
                      }`}
                    >
                      {sel && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-5 text-[var(--text-secondary)]">{desc}</p>
                </button>
              );
            })}
          </div>

          {aiMode === 'api' ? (
            <div className="mt-4 space-y-4 rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-body)]">{t('agents.providerPreset')}</div>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(API_PRESET_DEFAULTS) as AiApiPreset[]).map((presetKey) => {
                    const p = API_PRESET_DEFAULTS[presetKey];
                    const active = apiPreset === presetKey;
                    return (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() => {
                          setApiPreset(presetKey);
                          setBaseUrl(p.baseUrl);
                          setModel(p.model);
                          setFetchedModels([]);
                          setModelsOpen(false);
                          setModelsMeta('');
                          setModelsError('');
                        }}
                        className={`rencana-press rounded-full px-3 py-1 text-xs font-medium cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-primary)] font-semibold text-white shadow-2xs'
                            : 'bg-[var(--bg-canvas)] text-[var(--text-body)] hover:bg-[var(--bg-muted)]'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-body)]">{t('agents.baseUrl')}</label>
                  <input
                    required
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="https://api.openai.com/v1"
                    className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-body)]">
                    {t('agents.apiKey')}{' '}
                    <span className="font-normal text-[var(--text-secondary)]">({t('agents.encryptedD1')})</span>
                  </label>
                  <input
                    type="password"
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder={
                      apiKeyMasked ? `Saved: ${apiKeyMasked}` : API_PRESET_DEFAULTS[apiPreset].keyHint
                    }
                    className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>

              {/* Model combobox with live API Fetch + manual input */}
              <div ref={modelPickerRef} className="relative">
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[var(--text-body)]">{t('agents.model')}</label>
                  <div className="flex items-center gap-2">
                    {modelsMeta && (
                      <span className="font-mono-code tabular-nums text-[10.5px] font-medium text-green-600 dark:text-green-400">
                        {modelsMeta}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={modelsLoading || !baseUrl.trim()}
                      onClick={fetchApiModels}
                      className="rencana-press inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--text-body)] hover:border-[var(--accent-primary)]/60 hover:text-[var(--accent-primary-dark)] disabled:opacity-50 cursor-pointer"
                    >
                      <TablerRefresh size={12} className={modelsLoading ? 'rencana-spin-fast' : ''} />
                      {modelsLoading ? t('agents.fetchingModels') : t('agents.fetchModels')}
                    </button>
                  </div>
                </div>

                <div className="relative flex items-center">
                  <input
                    required
                    value={model}
                    onFocus={() => {
                      if (fetchedModels.length > 0) setModelsOpen(true);
                    }}
                    onChange={(e) => {
                      setModel(e.target.value);
                      if (fetchedModels.length > 0) setModelsOpen(true);
                    }}
                    onKeyDown={(e) => {
                      if (!modelsOpen || filteredModels.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setModelActiveIdx((i) => (i + 1) % filteredModels.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setModelActiveIdx((i) => (i - 1 + filteredModels.length) % filteredModels.length);
                      } else if (e.key === 'Enter' && filteredModels[modelActiveIdx]) {
                        e.preventDefault();
                        setModel(filteredModels[modelActiveIdx].id);
                        setModelsOpen(false);
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setModelsOpen(false);
                      }
                    }}
                    placeholder={API_PRESET_DEFAULTS[apiPreset].model}
                    className={`rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] py-2 pl-3 text-xs outline-none ${
                      fetchedModels.length > 0 ? 'pr-9' : 'pr-3'
                    }`}
                  />
                  {fetchedModels.length > 0 && (
                    <button
                      type="button"
                      aria-label="Toggle fetched models list"
                      aria-expanded={modelsOpen}
                      onClick={() => setModelsOpen((v) => !v)}
                      className="rencana-press absolute right-1.5 grid h-6 w-6 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-150 ease-[var(--ease-out)] ${
                          modelsOpen ? 'rotate-180' : ''
                        }`}
                      />
                    </button>
                  )}
                </div>

                <p className="mt-1 text-[11px] text-[var(--text-muted)]">{t('agents.modelManualHint')}</p>

                {modelsError && (
                  <div role="alert" className="rencana-callout-danger mt-2 rounded-[12px] px-3 py-2 text-xs">
                    {modelsError}
                  </div>
                )}

                {modelsOpen && fetchedModels.length > 0 && (
                  <div
                    role="listbox"
                    className="rencana-popover-down-left absolute left-0 right-0 z-40 mt-1.5 max-h-60 overflow-y-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
                  >
                    {filteredModels.length === 0 ? (
                      <div className="px-3 py-4 text-center text-xs text-[var(--text-secondary)]">
                        No fetched model matches &ldquo;{model}&rdquo; — press Save to use it manually.
                      </div>
                    ) : (
                      filteredModels.slice(0, 150).map((m, idx) => {
                        const isSelected = m.id === model;
                        const isActive = idx === modelActiveIdx;
                        return (
                          <button
                            key={m.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onMouseEnter={() => setModelActiveIdx(idx)}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setModel(m.id);
                              setModelsOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs transition-colors duration-100 cursor-pointer ${
                              isActive ? 'bg-[var(--bg-subtle)]' : ''
                            } ${isSelected ? 'font-semibold text-[var(--accent-primary-dark)]' : 'text-[var(--text-body)]'}`}
                          >
                            <div className="min-w-0">
                              <div className="font-mono-code truncate">{m.id}</div>
                              {m.label && (
                                <div className="truncate text-[10.5px] text-[var(--text-secondary)]">{m.label}</div>
                              )}
                            </div>
                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-4 space-y-4 rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="rencana-callout-info flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-3.5 py-2.5 text-xs">
                <div className="leading-5">
                  {locale === 'id'
                    ? 'Jalankan bridge lokal sekali di terminal Anda agar browser dapat memanggil CLI secara aman:'
                    : 'Run the local bridge once in your terminal so the browser can safely invoke your local CLI:'}
                  <code className="font-mono-code ml-1.5 rounded bg-current/10 px-1.5 py-0.5 font-semibold">
                    pnpm agent:bridge
                  </code>
                </div>
                <button
                  type="button"
                  onClick={() => copyText('pnpm agent:bridge', 'bridge')}
                  className="rencana-press inline-flex shrink-0 items-center gap-1 rounded-full bg-current/12 px-2.5 py-1 text-[11px] font-semibold hover:bg-current/18 cursor-pointer"
                >
                  {copiedTarget === 'bridge' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedTarget === 'bridge' ? t('common.copied') : t('common.copy')}
                </button>
              </div>

              <div>
                <div className="mb-2 text-xs font-semibold text-[var(--text-body)]">
                  {locale === 'id' ? 'Pilih Local Agent CLI' : 'Select Local Agent CLI'}
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {LOCAL_CLI_OPTIONS.map((opt) => {
                    const active = cliTool === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCliTool(opt.id)}
                        className={`rencana-press rounded-[14px] border px-3 py-2.5 text-left cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]/[0.06]'
                            : 'border-[var(--border-default)] bg-[var(--bg-subtle)]/50 hover:bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <div className="text-xs font-semibold text-[var(--text-primary)]">{opt.label}</div>
                        <div className="font-mono-code mt-0.5 truncate text-[10.5px] text-[var(--text-secondary)]">
                          {opt.cmdPreview}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-body)]">Local Bridge URL</label>
                  <input
                    required
                    value={bridgeUrl}
                    onChange={(e) => setBridgeUrl(e.target.value)}
                    placeholder="http://127.0.0.1:8788"
                    className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-body)]">
                    Model Flag{' '}
                    <span className="font-normal text-[var(--text-secondary)]">
                      ({locale === 'id' ? 'opsional' : 'optional'})
                    </span>
                  </label>
                  <input
                    value={cliModel}
                    onChange={(e) => setCliModel(e.target.value)}
                    placeholder={
                      cliTool === 'ollama'
                        ? 'llama3.2'
                        : locale === 'id'
                          ? 'Kosongkan untuk default CLI'
                          : 'Leave blank for CLI default'
                    }
                    className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                  />
                </div>
              </div>

              {cliTool === 'custom' && (
                <div>
                  <label className="mb-1 block text-xs font-semibold text-[var(--text-body)]">Custom CLI Command</label>
                  <input
                    required
                    value={cliCommand}
                    onChange={(e) => setCliCommand(e.target.value)}
                    placeholder={
                      locale === 'id'
                        ? 'cth. llm -m gpt-4o "{{prompt}}" (atau tanpa {{prompt}} untuk kirim via stdin)'
                        : 'e.g. llm -m gpt-4o "{{prompt}}" (or omit {{prompt}} to pipe via stdin)'
                    }
                    className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-semibold text-[var(--text-body)]">
                  Bridge Token{' '}
                  <span className="font-normal text-[var(--text-secondary)]">
                    ({locale === 'id' ? 'opsional, jika set BRIDGE_TOKEN' : 'optional, if BRIDGE_TOKEN is set'})
                  </span>
                </label>
                <input
                  type="password"
                  value={bridgeToken}
                  onChange={(e) => setBridgeToken(e.target.value)}
                  placeholder={
                    locale === 'id' ? 'Kosongkan jika bridge tanpa token' : 'Leave blank if bridge has no token'
                  }
                  className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs outline-none"
                />
              </div>
            </div>
          )}

          {/* Optional Workspace Default Prompt */}
          <div className="mt-4">
            <label className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-semibold text-[var(--text-body)]">
              <TablerSparkles size={14} className="text-[var(--accent-vibrant)]" />
              <span>{t('agents.defaultPrompt')}</span>
              <span className="font-normal text-[var(--text-secondary)]">({t('agents.defaultPromptHint')})</span>
            </label>
            <textarea
              rows={2}
              value={defaultPrompt}
              onChange={(e) => setDefaultPrompt(e.target.value)}
              placeholder="e.g. Include Context, Key Requirements, and Acceptance Criteria in bullet points."
              className="rencana-input w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs leading-5 outline-none"
            />
          </div>

          {aiFeedback && (
            <div
              className={`rencana-view-enter mt-4 rounded-[14px] px-4 py-3 text-xs leading-5 ${
                aiFeedback.ok ? 'rencana-callout-success' : 'rencana-callout-danger'
              }`}
            >
              <div className="font-semibold">{aiFeedback.msg}</div>
              {aiFeedback.clis && aiFeedback.clis.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] opacity-80">Detected CLIs:</span>
                  {aiFeedback.clis.map((c) => (
                    <span
                      key={c}
                      className="font-mono-code rounded-full bg-current/12 px-2 py-0.5 text-[11px] font-semibold"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)]/60 pt-4">
            <Button type="button" variant="secondary" disabled={aiTesting} onClick={testAiConnection}>
              {aiTesting ? <Loader2 className="rencana-spin-fast h-3.5 w-3.5" /> : <TablerPlugConnected size={15} />}
              {aiTesting ? t('agents.testing') : aiMode === 'local_cli' ? t('agents.testCli') : t('agents.testApi')}
            </Button>
            <Button type="submit" variant="primary" disabled={aiSaving}>
              {aiSaving ? t('common.saving') : t('agents.saveConnection')}
            </Button>
          </div>
        </form>
        )}

        {/* Tab 2: Workspace AI Teammates & Remote MCP Server */}
        {agentsTab === 'agents' && (
        <div className="rencana-view-enter space-y-6">
          <div>
            <h2 className="mb-3 text-sm font-semibold text-[var(--text-primary)]">Workspace AI Agents ({agents.length})</h2>
            {agents.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-[22px] border border-dashed border-[var(--border-default)] bg-[var(--bg-subtle)]/60 py-10 text-center">
                <div className="mb-2.5 grid h-10 w-10 place-items-center rounded-2xl bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                  <Bot className="h-5 w-5" />
                </div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">No AI agents yet</p>
                <p className="mt-1 max-w-sm text-xs text-[var(--text-secondary)]">
                  Create a scoped AI teammate with its own API key to delegate work items via MCP or REST.
                </p>
                <Button variant="primary" className="mt-4 py-1.5 text-xs" onClick={() => setOpenCreate(true)}>
                  <Plus className="h-3.5 w-3.5" /> Create first agent
                </Button>
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {agents.map((ag) => (
                  <div
                    key={ag.id}
                    className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5"
                  >
                    <div className="flex items-center gap-3">
                      <Avatar name={ag.name} isAgent size={42} />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-base font-semibold">
                          <span className="truncate">{ag.name}</span>
                          <Chip dark>AI AGENT</Chip>
                        </div>
                        <div className="text-xs capitalize text-[var(--text-secondary)]">{ag.role} · MCP + REST</div>
                      </div>
                    </div>
                    <p className="mt-3 text-xs leading-5 text-[var(--text-body)]">
                      {ag.description || 'Autonomous AI teammate with scoped API key and MCP tools.'}
                    </p>
                    <div className="mt-4 flex items-center justify-between gap-2">
                      <span className="tabular-nums text-xs font-semibold text-green-600 dark:text-green-400">
                        {ag.last_active_at ? `Active ${formatShortDate(ag.last_active_at)}` : 'Ready for MCP'}
                      </span>
                      <Button
                        variant="secondary"
                        className="py-1.5 text-xs"
                        onClick={async () => {
                          const res = await api<{ apiKey: { key: string } }>(
                            `/api/workspaces/${workspaceId}/agents/${ag.id}/rotate-key`,
                            { method: 'POST' }
                          );
                          setCreatedKey(res.apiKey.key);
                        }}
                      >
                        <KeyRound className="h-3.5 w-3.5" /> Rotate API Key
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Remote MCP Server (Multi-CLI setup snippets) */}
          <div className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-5 sm:p-6 text-[var(--text-primary)]">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold tracking-[-0.01em]">{t('agents.mcpTitle')}</h2>
                <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t('agents.mcpSubtitle')}</p>
              </div>
              <div className="flex gap-1 overflow-x-auto rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50">
                {([
                  ['claude', 'Claude Code'],
                  ['codex', 'Codex CLI'],
                  ['gemini', 'Gemini CLI'],
                  ['cursor', 'Cursor / JSON'],
                ] as const).map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setMcpClientTab(id)}
                    className={`rencana-press shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold cursor-pointer ${
                      mcpClientTab === id
                        ? 'bg-[var(--bg-surface)] text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {createdKey && (
              <div className="mt-4 rounded-[14px] border border-[var(--accent-primary)]/40 bg-[var(--bg-surface)] p-3.5 shadow-xs">
                <div className="mb-1.5 text-xs font-semibold text-[var(--accent-primary-dark)]">
                  New Agent API Key (shown once — save it now!)
                </div>
                <div className="flex items-center justify-between gap-2">
                  <code className="font-mono-code break-all text-xs text-[var(--text-primary)]">{createdKey}</code>
                  <Button variant="primary" className="shrink-0 py-1.5 text-xs" onClick={() => copyText(createdKey, 'key')}>
                    {copiedTarget === 'key' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedTarget === 'key' ? 'Copied' : 'Copy Key'}
                  </Button>
                </div>
              </div>
            )}

            <div className="mt-4 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-start justify-between gap-3">
                <pre className="font-mono-code min-w-0 flex-1 overflow-x-auto whitespace-pre-wrap break-all text-xs leading-5 text-[var(--text-primary)]">
                  {mcpSnippets[mcpClientTab]}
                </pre>
                <Button
                  variant="secondary"
                  className="shrink-0 py-1.5 text-xs"
                  onClick={() => copyText(mcpSnippets[mcpClientTab], 'cmd')}
                >
                  {copiedTarget === 'cmd' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedTarget === 'cmd' ? 'Copied' : 'Copy'}
                </Button>
              </div>
            </div>
          </div>
        </div>
        )}
      </div>

      <Modal open={openCreate} onClose={() => setOpenCreate(false)} title="Create AI Agent" widthClass="max-w-[460px]">
        <form onSubmit={createAgent} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold">Agent Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Coder"
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/12"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Description / Instructions</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Works on delegated issues and reports status via report_agent_run."
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-sm outline-none transition-[border-color,box-shadow] duration-150 focus:border-[var(--accent-primary)] focus:ring-2 focus:ring-[var(--accent-primary)]/12"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Workspace Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none cursor-pointer"
            >
              <option value="member">Member (Contributor)</option>
              <option value="admin">Admin</option>
              <option value="guest">Guest (Read-only)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpenCreate(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create &amp; Generate Key
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

// --- S16 Email Settings & S18 Profile / Security / Health ---

export function SettingsPage({
  user,
  isDark,
  onToggleTheme,
  onChangeLocale,
}: {
  user: any;
  isDark: boolean;
  onToggleTheme: () => void;
  onChangeLocale?: (next: Locale) => void;
}) {
  const qc = useQueryClient();
  const { t, locale } = useI18n();
  const [subTab, setSubTab] = useState<'profile' | 'email' | 'health'>('profile');

  // Email settings state
  const [provider, setProvider] = useState<'resend' | 'brevo' | 'smtp'>('resend');
  const [apiKey, setApiKey] = useState('');
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState(587);
  const [smtpUsername, setSmtpUsername] = useState('');
  const [smtpPassword, setSmtpPassword] = useState('');
  const [fromName, setFromName] = useState('Rencana');
  const [fromEmail, setFromEmail] = useState('');
  const [emailStatus, setEmailStatus] = useState<{ ok: boolean; msg: string } | null>(null);
  const [newPersonalKey, setNewPersonalKey] = useState<string | null>(null);

  const { data: sessionsData } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => api<{ sessions: any[] }>('/api/auth/sessions'),
  });

  const { data: keysData } = useQuery({
    queryKey: ['personal-keys'],
    queryFn: () => api<{ apiKeys: any[] }>('/api/auth/api-keys'),
  });

  const emailQuery = useQuery({
    queryKey: ['admin-email'],
    queryFn: () => api<{ config: any; configured: boolean }>('/api/admin/email'),
    enabled: Boolean(user?.isInstanceAdmin && subTab === 'email'),
  });

  useEffect(() => {
    const cfg = emailQuery.data?.config;
    if (!cfg) return;
    if (cfg.provider) setProvider(cfg.provider);
    if (cfg.smtpHost) setSmtpHost(cfg.smtpHost);
    if (cfg.smtpPort) setSmtpPort(Number(cfg.smtpPort));
    if (cfg.smtpUsername) setSmtpUsername(cfg.smtpUsername);
    if (cfg.fromName) setFromName(cfg.fromName);
    if (cfg.fromEmail) setFromEmail(cfg.fromEmail);
  }, [emailQuery.data]);

  const healthQuery = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => api<any>('/api/admin/health'),
    enabled: Boolean(user?.isInstanceAdmin && subTab === 'health'),
  });
  const healthData = healthQuery.data;

  async function saveEmail(e: React.FormEvent) {
    e.preventDefault();
    setEmailStatus(null);
    try {
      await api('/api/admin/email', {
        method: 'PUT',
        body: JSON.stringify({
          provider,
          apiKey: apiKey || undefined,
          smtpHost: smtpHost || undefined,
          smtpPort: Number(smtpPort),
          smtpUsername: smtpUsername || undefined,
          smtpPassword: smtpPassword || undefined,
          smtpEncryption: Number(smtpPort) === 465 ? 'tls' : 'starttls',
          fromName,
          fromEmail,
        }),
      });
      setEmailStatus({ ok: true, msg: 'Email configuration encrypted (AES-GCM) and saved.' });
    } catch (err) {
      setEmailStatus({ ok: false, msg: err instanceof Error ? err.message : 'Failed to save email settings' });
    }
  }

  async function sendTestEmail() {
    setEmailStatus(null);
    try {
      const res = await api<{ ok: boolean; provider: string; latencyMs: number; error?: string }>('/api/admin/email/test', {
        method: 'POST',
        body: JSON.stringify({ to: user.email }),
      });
      setEmailStatus({
        ok: res.ok,
        msg: res.ok ? `Test email delivered via ${res.provider} (${res.latencyMs} ms).` : res.error || 'Delivery failed',
      });
    } catch (err) {
      setEmailStatus({ ok: false, msg: err instanceof Error ? err.message : 'Test email failed' });
    }
  }

  async function addPasskey() {
    const options = await api('/api/auth/passkey/register/options', { method: 'POST' });
    const att = await startRegistration({ optionsJSON: options });
    await api('/api/auth/passkey/register/verify', {
      method: 'POST',
      body: JSON.stringify({ response: att, deviceName: navigator.platform || 'Browser Passkey' }),
    });
    qc.invalidateQueries({ queryKey: ['me'] });
  }

  return (
    <div className="rencana-view-enter flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mx-auto max-w-[1040px]">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-[-0.015em]">{t('settings.title')}</h1>
          <div className="flex gap-0.5 rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50">
            {[
              ['profile', t('settings.tabProfile')],
              ...(user?.isInstanceAdmin
                ? [
                    ['email', t('settings.tabEmail')],
                    ['health', t('settings.tabHealth')],
                  ]
                : []),
            ].map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSubTab(k as any)}
                className={`rencana-press rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                  subTab === k
                    ? 'bg-[var(--bg-surface)] text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {subTab === 'profile' && (
          <div className="grid gap-5 lg:grid-cols-2">
            <div className="space-y-4 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar name={user.name} avatarUrl={avatarUrlFor(user.id, user.avatarKey)} size={46} />
                  <div className="min-w-0">
                    <div className="truncate font-semibold">{user.name}</div>
                    <div className="truncate text-xs text-[var(--text-secondary)]">{user.email}</div>
                  </div>
                </div>
                <Button variant="secondary" onClick={onToggleTheme}>
                  {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {isDark ? t('settings.themeLight') : t('settings.themeDark')}
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)]/60 pt-4">
                <div>
                  <h2 className="text-sm font-semibold">{t('settings.languageTitle')}</h2>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{t('settings.languageDesc')}</p>
                </div>
                <LanguageToggle size="sm" onChangeLocale={onChangeLocale} />
              </div>

              <div className="flex items-center justify-between border-t border-[var(--border-default)]/60 pt-4">
                <h2 className="text-sm font-semibold">Passkeys (WebAuthn)</h2>
                <Button variant="primary" className="py-1.5 text-xs" onClick={addPasskey}>
                  <KeyRound className="h-3.5 w-3.5" /> Add Passkey
                </Button>
              </div>

              <div className="border-t border-[var(--border-default)]/60 pt-4">
                <div className="mb-2.5 flex items-center justify-between">
                  <h2 className="text-sm font-semibold">Personal API Keys</h2>
                  <Button
                    variant="secondary"
                    className="py-1.5 text-xs"
                    onClick={async () => {
                      const res = await api<{ apiKey: { key: string } }>('/api/auth/api-keys', {
                        method: 'POST',
                        body: JSON.stringify({ name: 'CLI Key' }),
                      });
                      setNewPersonalKey(res.apiKey.key);
                      qc.invalidateQueries({ queryKey: ['personal-keys'] });
                    }}
                  >
                    <Plus className="h-3.5 w-3.5" /> New Key
                  </Button>
                </div>
                {newPersonalKey && (
                  <div className="font-mono-code mb-2.5 break-all rounded-xl bg-[#111827] p-3 text-xs text-orange-200">
                    {newPersonalKey}
                  </div>
                )}
                {(keysData?.apiKeys || []).length === 0 ? (
                  <p className="py-3 text-xs text-[var(--text-muted)]">No personal API keys created yet.</p>
                ) : (
                  <div className="space-y-2">
                    {(keysData?.apiKeys || []).map((k) => (
                      <div
                        key={k.id}
                        className="flex items-center justify-between rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold">{k.name}</div>
                          <div className="font-mono-code text-[var(--text-secondary)]">{k.key_prefix}••••</div>
                        </div>
                        <button
                          type="button"
                          aria-label={`Revoke ${k.name}`}
                          onClick={async () => {
                            await api(`/api/auth/api-keys/${k.id}`, { method: 'DELETE' });
                            qc.invalidateQueries({ queryKey: ['personal-keys'] });
                          }}
                          className="rencana-press rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5">
              <h2 className="mb-3 text-sm font-semibold">Active Sessions (HttpOnly Cookie)</h2>
              {(sessionsData?.sessions || []).length === 0 ? (
                <p className="py-4 text-xs text-[var(--text-muted)]">No active sessions found.</p>
              ) : (
                <div className="space-y-2">
                  {(sessionsData?.sessions || []).map((s) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between gap-3 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{s.user_agent || 'Browser Session'}</div>
                        <div className="tabular-nums text-[var(--text-secondary)]">Created {formatShortDate(s.created_at)}</div>
                      </div>
                      <Button
                        variant="secondary"
                        className="shrink-0 py-1 text-xs"
                        onClick={async () => {
                          await api(`/api/auth/sessions/${s.id}`, { method: 'DELETE' });
                          qc.invalidateQueries({ queryKey: ['sessions'] });
                        }}
                      >
                        Revoke
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {subTab === 'email' && (
          <form onSubmit={saveEmail} className="space-y-5">
            <div className="grid gap-3 md:grid-cols-3">
              {([
                ['resend', 'Resend (API)', 'Recommended for Cloudflare Workers. Fast HTTP API.'],
                ['brevo', 'Brevo (API)', 'Transactional email REST API v3.'],
                ['smtp', 'SMTP', 'TLS/STARTTLS on port 465 or 587 (port 25 blocked).'],
              ] as const).map(([id, title, desc]) => {
                const sel = provider === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setProvider(id)}
                    className={`rencana-press rounded-[20px] border p-4 text-left cursor-pointer ${
                      sel
                        ? 'border-[var(--accent-primary)] bg-[var(--bg-surface)] ring-2 ring-[var(--accent-primary)]/15 shadow-sm'
                        : 'border-[var(--border-default)] bg-[var(--bg-subtle)] hover:bg-[var(--bg-surface)]/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className={`font-semibold ${sel ? 'text-[var(--text-primary)]' : 'text-[var(--text-body)]'}`}>
                        {title}
                      </span>
                      <span
                        className={`grid h-4 w-4 place-items-center rounded-full border transition-colors duration-150 ${
                          sel ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)]' : 'border-[var(--text-muted)]'
                        }`}
                      >
                        {sel && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[var(--text-secondary)]">{desc}</p>
                  </button>
                );
              })}
            </div>

            <div className="space-y-4 rounded-[24px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-6">
              <h2 className="text-sm font-semibold">Credentials (encrypted with AES-GCM in D1)</h2>
              {provider !== 'smtp' ? (
                <div>
                  <label className="mb-1 block text-xs font-semibold">API Key</label>
                  <input
                    value={apiKey}
                    onChange={(e) => setApiKey(e.target.value)}
                    placeholder="re_live_••••••••"
                    className="font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    placeholder="SMTP Host (e.g. smtp.mailgun.org)"
                    className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                  />
                  <input
                    type="number"
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(Number(e.target.value))}
                    placeholder="Port (465 or 587)"
                    className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                  />
                  <input
                    value={smtpUsername}
                    onChange={(e) => setSmtpUsername(e.target.value)}
                    placeholder="SMTP Username"
                    className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                  />
                  <input
                    type="password"
                    value={smtpPassword}
                    onChange={(e) => setSmtpPassword(e.target.value)}
                    placeholder="SMTP Password"
                    className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  required
                  value={fromName}
                  onChange={(e) => setFromName(e.target.value)}
                  placeholder="Sender Name"
                  className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
                />
                <input
                  required
                  type="email"
                  value={fromEmail}
                  onChange={(e) => setFromEmail(e.target.value)}
                  placeholder="From Email (no-reply@yourdomain.com)"
                  className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none focus:border-[var(--accent-primary)]"
                />
              </div>

              {emailStatus && (
                <div
                  className={`flex items-center gap-2 rounded-[14px] px-4 py-3 text-xs font-semibold ${
                    emailStatus.ok ? 'rencana-callout-success' : 'rencana-callout-danger'
                  }`}
                >
                  <Shield className="h-4 w-4 shrink-0" /> {emailStatus.msg}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={sendTestEmail}>
                  <Mail className="h-4 w-4" /> Send test email
                </Button>
                <Button type="submit" variant="primary">
                  Save Settings
                </Button>
              </div>
            </div>
          </form>
        )}

        {subTab === 'health' && (
          <div className="space-y-5">
            {/* Overall Health Banner */}
            <div className="rencana-stagger-1 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-5">
              <div className="flex min-w-0 items-center gap-3.5">
                <div
                  className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${
                    healthQuery.isLoading
                      ? 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                      : healthData?.status === 'degraded'
                        ? 'bg-red-500/12 text-red-600 dark:text-red-400'
                        : 'bg-green-500/12 text-green-600 dark:text-green-400'
                  }`}
                >
                  <TablerCloudCheck size={22} />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                      {healthQuery.isLoading
                        ? t('health.checking')
                        : healthData?.status === 'healthy'
                          ? t('health.operational')
                          : t('health.degraded')}
                    </h2>
                    <Chip
                      dotColor={
                        healthQuery.isLoading
                          ? '#9CA3AF'
                          : healthData?.status === 'degraded'
                            ? '#DC2626'
                            : '#16A34A'
                      }
                    >
                      {healthQuery.isLoading ? 'checking' : healthData?.status || 'unknown'}
                    </Chip>
                  </div>
                  <div className="tabular-nums mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <TablerClock size={13} />
                      {healthData?.timestamp ? `Checked ${new Date(healthData.timestamp).toLocaleTimeString()}` : 'Pending...'}
                    </span>
                    {healthData?.cloudflare?.worker?.environment && (
                      <>
                        <span>·</span>
                        <span>{healthData.cloudflare.worker.environment}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <Button
                variant="secondary"
                className="py-1.5 text-xs"
                disabled={healthQuery.isFetching}
                onClick={() => healthQuery.refetch()}
              >
                <TablerRefresh size={15} className={healthQuery.isFetching ? 'rencana-spin-fast' : ''} />
                {t('common.refresh')}
              </Button>
            </div>

            {/* Active Cloudflare Services */}
            <div>
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                <TablerBrandCloudflare size={16} className="text-[var(--accent-vibrant)]" />
                <span>{t('health.cfServices')}</span>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {/* Workers Runtime */}
                <div className="rencana-stagger-2 flex flex-col justify-between rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-[var(--accent-primary)]/12 text-[var(--accent-primary)]">
                        <TablerServerBolt size={20} />
                      </div>
                      <Chip dotColor={healthQuery.isLoading ? '#9CA3AF' : '#16A34A'}>
                        {healthQuery.isLoading ? 'checking' : healthData?.cloudflare?.worker?.status || 'active'}
                      </Chip>
                    </div>
                    <h3 className="mt-3.5 text-sm font-semibold text-[var(--text-primary)]">Cloudflare Workers</h3>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {healthData?.cloudflare?.worker?.environment || 'Workers Runtime'}
                    </p>
                  </div>
                  <dl className="mt-4 space-y-2 border-t border-[var(--border-default)]/70 pt-3.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Edge / Colo</dt>
                      <dd className="font-mono-code truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.worker?.colo || '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Static Assets</dt>
                      <dd className="truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.worker?.assetsEnabled ? 'Enabled' : 'Dev / API'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Cron Trigger</dt>
                      <dd className="font-mono-code truncate text-right text-[11px] font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.worker?.cronSchedule || '0 8 * * *'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* D1 Database */}
                <div className="rencana-stagger-3 flex flex-col justify-between rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-blue-500/12 text-blue-600 dark:text-blue-400">
                        <TablerDatabase size={20} />
                      </div>
                      <Chip
                        dotColor={
                          healthQuery.isLoading
                            ? '#9CA3AF'
                            : healthData?.cloudflare?.d1?.status === 'error'
                              ? '#DC2626'
                              : '#16A34A'
                        }
                      >
                        {healthQuery.isLoading ? 'checking' : healthData?.cloudflare?.d1?.status || 'unknown'}
                      </Chip>
                    </div>
                    <h3 className="mt-3.5 text-sm font-semibold text-[var(--text-primary)]">Cloudflare D1 (SQLite)</h3>
                    <p className="font-mono-code mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {healthData?.cloudflare?.d1?.databaseName || 'rencana-db'} · {healthData?.cloudflare?.d1?.binding || 'DB'}
                    </p>
                  </div>
                  <dl className="tabular-nums mt-4 space-y-2 border-t border-[var(--border-default)]/70 pt-3.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Query latency</dt>
                      <dd className="font-mono-code truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.d1 ? `${healthData.cloudflare.d1.latencyMs} ms` : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Workspaces / Projects</dt>
                      <dd className="truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.d1?.stats
                          ? `${healthData.cloudflare.d1.stats.workspaces} / ${healthData.cloudflare.d1.stats.projects}`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Work items / Users</dt>
                      <dd className="truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.d1?.stats
                          ? `${healthData.cloudflare.d1.stats.issues} / ${healthData.cloudflare.d1.stats.users}`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* R2 Object Storage */}
                <div className="rencana-stagger-4 flex flex-col justify-between rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5 sm:col-span-2 lg:col-span-1">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-amber-500/12 text-amber-600 dark:text-amber-400">
                        <TablerBucket size={20} />
                      </div>
                      <Chip
                        dotColor={
                          healthQuery.isLoading
                            ? '#9CA3AF'
                            : healthData?.cloudflare?.r2?.status === 'error'
                              ? '#DC2626'
                              : '#16A34A'
                        }
                      >
                        {healthQuery.isLoading ? 'checking' : healthData?.cloudflare?.r2?.status || 'unknown'}
                      </Chip>
                    </div>
                    <h3 className="mt-3.5 text-sm font-semibold text-[var(--text-primary)]">Cloudflare R2 Storage</h3>
                    <p className="font-mono-code mt-0.5 truncate text-xs text-[var(--text-secondary)]">
                      {healthData?.cloudflare?.r2?.bucketName || 'rencana-files'} · {healthData?.cloudflare?.r2?.binding || 'BUCKET'}
                    </p>
                  </div>
                  <dl className="tabular-nums mt-4 space-y-2 border-t border-[var(--border-default)]/70 pt-3.5 text-xs">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">List latency</dt>
                      <dd className="font-mono-code truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.r2 ? `${healthData.cloudflare.r2.latencyMs} ms` : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Attachments stored</dt>
                      <dd className="truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.r2 ? `${healthData.cloudflare.r2.attachmentsCount} files` : '—'}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="shrink-0 text-[var(--text-secondary)]">Used / Limit</dt>
                      <dd className="font-mono-code truncate text-right font-medium text-[var(--text-primary)]">
                        {healthData?.cloudflare?.r2
                          ? `${(Number(healthData.cloudflare.r2.attachmentsBytes || 0) / (1024 * 1024)).toFixed(2)} / ${healthData?.cloudflare?.worker?.maxUploadMb || 25} MB`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </div>

            {/* Email & SMTP Provider Card */}
            <div className="rencana-stagger-4">
              <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
                <TablerMailFast size={16} className="text-[var(--accent-vibrant)]" />
                <span>{t('health.emailProvider')}</span>
              </div>

              <div className="rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="flex min-w-0 items-start gap-3.5">
                    <div
                      className={`grid h-11 w-11 shrink-0 place-items-center rounded-[14px] ${
                        healthQuery.isLoading
                          ? 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
                          : healthData?.email?.status === 'configured'
                            ? 'bg-green-500/12 text-green-600 dark:text-green-400'
                            : 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      <TablerMailFast size={22} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {healthData?.email?.providerLabel || 'Checking email provider...'}
                        </h3>
                        <Chip
                          dotColor={
                            healthQuery.isLoading
                              ? '#9CA3AF'
                              : healthData?.email?.status === 'configured'
                                ? '#16A34A'
                                : '#F59E0B'
                          }
                        >
                          {healthQuery.isLoading
                            ? 'checking'
                            : healthData?.email?.status === 'configured'
                              ? 'Active'
                              : 'Unconfigured'}
                        </Chip>
                      </div>
                      <p className="mt-1 break-words text-xs text-[var(--text-secondary)]">
                        {healthData?.email?.status === 'configured'
                          ? `Sender: ${healthData.email.fromName || 'Rencana'} <${healthData.email.fromEmail}>`
                          : locale === 'id'
                            ? 'Belum ada provider email aktif. Kode OTP akan dicatat ke Cloudflare Worker Logs (Emergency Mode).'
                            : 'No active email provider configured yet. OTP codes will be logged to Cloudflare Worker Logs (Emergency Mode).'}
                      </p>
                    </div>
                  </div>
                  <Button variant="secondary" className="py-1.5 text-xs" onClick={() => setSubTab('email')}>
                    {t('health.configureEmail')}
                  </Button>
                </div>

                <dl
                  className={`mt-4 grid gap-3 border-t border-[var(--border-default)]/70 pt-4 text-xs ${
                    healthData?.email?.provider === 'smtp' ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
                  }`}
                >
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                    <dt className="text-[11px] text-[var(--text-secondary)]">Provider Type</dt>
                    <dd className="mt-0.5 truncate font-semibold capitalize text-[var(--text-primary)]">
                      {healthData?.email?.provider || '—'}
                    </dd>
                  </div>
                  <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                    <dt className="text-[11px] text-[var(--text-secondary)]">Configuration Source</dt>
                    <dd className="mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                      {healthData?.email?.source === 'd1-encrypted'
                        ? 'D1 Settings (AES-GCM)'
                        : healthData?.email?.source === 'cloudflare-env'
                          ? 'Cloudflare Secrets'
                          : 'Not configured'}
                    </dd>
                  </div>
                  {healthData?.email?.provider === 'smtp' ? (
                    <>
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                        <dt className="text-[11px] text-[var(--text-secondary)]">SMTP Host</dt>
                        <dd className="font-mono-code mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                          {healthData.email.smtpHost || '—'}
                        </dd>
                      </div>
                      <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                        <dt className="text-[11px] text-[var(--text-secondary)]">Port &amp; Security</dt>
                        <dd className="font-mono-code mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                          {healthData.email.smtpPort || 587} · {(healthData.email.smtpEncryption || 'starttls').toUpperCase()}
                        </dd>
                      </div>
                    </>
                  ) : (
                    <div className="rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-2.5">
                      <dt className="text-[11px] text-[var(--text-secondary)]">Credentials</dt>
                      <dd className="font-mono-code mt-0.5 truncate font-semibold text-[var(--text-primary)]">
                        {healthData?.email?.hasCredentials ? 'Encrypted & Ready' : 'None'}
                      </dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// --- S20 Command Palette (Cmd+K) ---
// Intentionally zero open/close animation: keyboard-initiated actions run 100+ times/day and must feel instantaneous.

export type QuickActionType = 'new-issue' | 'inbox' | 'kanban' | 'table' | 'timeline' | 'calendar' | 'theme';

export function CommandPalette({
  open,
  onClose,
  workspaceId,
  isDark,
  onSelectIssue,
  onQuickAction,
}: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  isDark?: boolean;
  onSelectIssue: (projectId: string, issueId: string) => void;
  onQuickAction?: (action: QuickActionType) => void;
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const { data } = useQuery({
    queryKey: ['search', workspaceId, query],
    queryFn: () => api<{ issues: any[] }>(`/api/workspaces/${workspaceId}/search?q=${encodeURIComponent(query)}`),
    enabled: open && query.trim().length > 0,
  });

  const quickActions: Array<{ id: QuickActionType; label: string; hint?: string; icon: React.ComponentType<any> }> = [
    { id: 'new-issue', label: 'Create new work item', hint: 'C', icon: Plus },
    { id: 'inbox', label: 'Go to Inbox', icon: Inbox },
    { id: 'kanban', label: 'Switch to Kanban view', icon: Kanban },
    { id: 'table', label: 'Switch to Table view', icon: Table2 },
    { id: 'timeline', label: 'Switch to Timeline view', icon: GanttChart },
    { id: 'calendar', label: 'Switch to Calendar view', icon: Calendar },
    { id: 'theme', label: isDark ? 'Switch to Light mode' : 'Switch to Dark mode', icon: isDark ? Sun : Moon },
  ];

  const isSearching = query.trim().length > 0;
  const issueResults = data?.issues || [];
  const itemCount = isSearching ? issueResults.length : quickActions.length;

  useEffect(() => {
    setActiveIdx(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) setQuery('');
  }, [open]);

  if (!open) return null;

  function runSelected(idx: number) {
    if (isSearching) {
      const iss = issueResults[idx];
      if (iss) {
        onSelectIssue(iss.project_id, iss.id);
        onClose();
      }
    } else {
      const act = quickActions[idx];
      if (act && onQuickAction) {
        onQuickAction(act.id);
        onClose();
      }
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (itemCount > 0) setActiveIdx((i) => (i + 1) % itemCount);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (itemCount > 0) setActiveIdx((i) => (i - 1 + itemCount) % itemCount);
    } else if (e.key === 'Enter' && itemCount > 0) {
      e.preventDefault();
      runSelected(activeIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-3 pt-10 sm:p-4 sm:pt-24"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[560px] overflow-hidden rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('cmd.placeholder')}
            className="flex-1 bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
          />
          <kbd className="font-mono-code rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {!isSearching && onQuickAction && (
            <>
              <div className="px-3 pb-1 pt-1 text-[10.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
                {t('cmd.quickActions')}
              </div>
              {quickActions.map((act, idx) => {
                const Icon = act.icon;
                const active = idx === activeIdx;
                return (
                  <button
                    key={act.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => runSelected(idx)}
                    className={`flex w-full items-center gap-3 rounded-[12px] px-3 py-2 text-left text-[13.5px] cursor-pointer ${
                      active
                        ? 'bg-[var(--bg-subtle)] font-medium text-[var(--text-primary)]'
                        : 'text-[var(--text-body)]'
                    }`}
                  >
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={{ color: active ? 'var(--accent-vibrant)' : 'var(--text-secondary)' }}
                    />
                    <span className="flex-1 truncate">{act.label}</span>
                    {act.hint && (
                      <kbd className="font-mono-code rounded border border-[var(--border-default)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                        {act.hint}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </>
          )}

          {isSearching && (
            <>
              {issueResults.map((iss, idx) => {
                const active = idx === activeIdx;
                return (
                  <button
                    key={iss.id}
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => runSelected(idx)}
                    className={`flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-sm cursor-pointer ${
                      active ? 'bg-[var(--bg-subtle)] text-[var(--text-primary)]' : 'text-[var(--text-body)]'
                    }`}
                  >
                    <span className="font-mono-code shrink-0 text-xs text-[var(--text-secondary)]">{iss.issue_key}</span>
                    <span className="truncate font-medium">{iss.title}</span>
                    <Chip dotColor={iss.state_color} className="ml-auto shrink-0">
                      {iss.state_name}
                    </Chip>
                  </button>
                );
              })}
              {issueResults.length === 0 && (
                <p className="py-8 text-center text-xs text-[var(--text-secondary)]">No matching work items found.</p>
              )}
            </>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60 px-4 py-2 text-[11px] text-[var(--text-muted)]">
          <span>↑↓ Navigate</span>
          <span>↵ Open</span>
          <span>ESC Close</span>
        </div>
      </div>
    </div>
  );
}
