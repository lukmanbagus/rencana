import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { startRegistration } from '@simplewebauthn/browser';
import { Check, Copy, FolderLock, KeyRound, Mail, Plus, Search, Send, Shield, Trash2 } from 'lucide-react';
import { api, avatarUrlFor, formatShortDate } from '../lib/api';
import { Avatar, Button, Chip, Modal } from './ui';

// --- S06 Home & Inbox ---

export function InboxPage({
  workspaceId,
  onSelectIssue,
}: {
  workspaceId: string;
  onSelectIssue: (projectId: string, issueId: string) => void;
}) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ['notifications', workspaceId],
    queryFn: () => api<{ notifications: any[] }>(`/api/workspaces/${workspaceId}/notifications`),
  });

  const notifications = data?.notifications || [];
  const unread = notifications.filter((n) => !n.read_at).length;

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
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold">Inbox &amp; Overview</h1>
          <Chip dotColor="#D14200">{unread} unread</Chip>
        </div>
        <Button variant="secondary" onClick={markAllRead} disabled={unread === 0}>
          Mark all as read
        </Button>
      </div>

      <div className="rounded-[22px] bg-[var(--bg-subtle)] p-4 sm:p-5">
        <h2 className="mb-3 text-sm font-semibold">Recent Notifications</h2>
        {notifications.length === 0 ? (
          <p className="py-12 text-center text-sm text-[var(--text-secondary)]">
            All caught up! Mentions, assignments, and due-date reminders appear here.
          </p>
        ) : (
          <div className="space-y-2.5">
            {notifications.map((n) => {
              const p = JSON.parse(n.payload || '{}');
              const issueId = n.issue_id || p.issueId || null;
              const projectId = n.project_id || p.projectId || null;
              return (
                <button
                  key={n.id}
                  type="button"
                  disabled={!issueId}
                  onClick={() => handleOpenNotification(n, issueId, projectId)}
                  className={`rencana-card-shadow flex w-full items-center justify-between gap-3 rounded-[16px] border border-transparent bg-[var(--bg-surface)] px-4 py-3.5 text-left transition ${
                    issueId ? 'cursor-pointer hover:border-[var(--accent-primary)]/40' : 'cursor-default'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    {!n.read_at && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" />}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[var(--text-primary)]">
                        {p.issueKey ? `${p.issueKey} · ${p.title}` : p.title || n.type}
                      </div>
                      {p.preview && <div className="truncate text-xs text-[var(--text-secondary)]">{p.preview}</div>}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">{formatShortDate(n.created_at)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// --- S13-S14 Members & Invitations ---

export function MembersPage({ workspaceId }: { workspaceId: string }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'people' | 'agents'>('all');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'admin' | 'member' | 'guest'>('member');
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([]);
  const [initializedInviteProjects, setInitializedInviteProjects] = useState(false);
  const [inviteResult, setInviteResult] = useState('');
  const [editingMember, setEditingMember] = useState<{ id: string; name: string; projectIds: string[] } | null>(null);
  const [savingAccess, setSavingAccess] = useState(false);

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
    setInviteResult(`Invitation sent! Link: ${res.inviteUrl}`);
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

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Members</h1>
        <div className="flex gap-1.5">
          {[
            ['all', `All (${allMembers.length})`],
            ['people', `People (${allMembers.filter((m) => !m.is_agent).length})`],
            ['agents', `AI agents (${allMembers.filter((m) => m.is_agent).length})`],
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setFilter(k as any)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                filter === k
                  ? 'bg-[var(--text-primary)] text-[var(--bg-surface)]'
                  : 'bg-[var(--bg-canvas)] text-[var(--text-secondary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
        <div className="rounded-[22px] bg-[var(--bg-subtle)] p-4">
          <div className="space-y-2">
            {filtered.map((m) => {
              const isFullAccess = m.role === 'owner' || m.role === 'admin';
              const memberProjIds: string[] = m.project_ids || [];
              return (
                <div
                  key={m.id}
                  className="rencana-card-shadow flex flex-wrap items-center justify-between gap-3 rounded-[16px] bg-[var(--bg-surface)] px-4 py-3"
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
                        className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                      >
                        <FolderLock className="h-3 w-3" /> Projects
                      </button>
                    )}
                    <Chip>{m.role}</Chip>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="h-fit rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5">
          <h2 className="text-base font-semibold">Invite Member</h2>
          <p className="mt-0.5 text-xs text-[var(--text-secondary)]">One-time invite link, valid for 7 days.</p>
          <form onSubmit={sendInvite} className="mt-4 space-y-3">
            <input
              required
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@domain.com"
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
            <select
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as any)}
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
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
                    <span>Project Access ({inviteProjectIds.length}/{workspaceProjects.length})</span>
                    <button
                      type="button"
                      onClick={() =>
                        setInviteProjectIds(
                          inviteProjectIds.length === workspaceProjects.length ? [] : workspaceProjects.map((p: any) => p.id)
                        )
                      }
                      className="text-[11px] font-medium text-[var(--accent-primary)] cursor-pointer"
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
              <Send className="h-3.5 w-3.5" /> Send Invitation
            </Button>
          </form>
          {inviteResult && (
            <div className="mt-3 break-all rounded-xl bg-green-50 p-2.5 text-xs text-green-800">{inviteResult}</div>
          )}

          {invitations.length > 0 && (
            <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
              <h3 className="mb-2.5 text-xs font-semibold">Pending Invitations ({invitations.length})</h3>
              <div className="space-y-2">
                {invitations.map((inv) => {
                  const invProjIds: string[] = inv.project_ids || [];
                  return (
                    <div key={inv.id} className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--bg-subtle)] px-3 py-2.5">
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold">{inv.email}</div>
                        <div className="text-[11px] text-[var(--text-secondary)]">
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
                        className="shrink-0 text-xs text-[var(--text-secondary)] hover:text-red-600 cursor-pointer"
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
          <div className="max-h-60 space-y-2 overflow-y-auto rounded-[16px] bg-[var(--bg-subtle)] p-3">
            {workspaceProjects.map((p: any) => {
              const checked = editingMember?.projectIds.includes(p.id) || false;
              return (
                <label key={p.id} className="flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-sm hover:bg-[var(--bg-surface)] cursor-pointer">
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
    </div>
  );
}

// --- S17 AI Agents & MCP Server ---

export function AgentsPage({ workspaceId }: { workspaceId: string }) {
  const qc = useQueryClient();
  const [openCreate, setOpenCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [role, setRole] = useState<'member' | 'admin' | 'guest'>('member');
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const { data } = useQuery({
    queryKey: ['agents', workspaceId],
    queryFn: () => api<{ agents: any[] }>(`/api/workspaces/${workspaceId}/agents`),
  });

  const agents = data?.agents || [];
  const mcpUrl = `${window.location.origin}/mcp`;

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

  function copyText(txt: string) {
    navigator.clipboard.writeText(txt);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">AI Agents &amp; MCP Server</h1>
        <Button variant="primary" onClick={() => setOpenCreate(true)}>
          <Plus className="h-4 w-4" /> Create agent
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {agents.map((ag) => (
          <div key={ag.id} className="rounded-[22px] bg-[var(--bg-subtle)] p-5">
            <div className="flex items-center gap-3">
              <Avatar name={ag.name} isAgent size={42} />
              <div>
                <div className="flex items-center gap-2 text-base font-semibold">
                  {ag.name} <Chip dark>AI AGENT</Chip>
                </div>
                <div className="text-xs text-[var(--text-secondary)]">{ag.role} · MCP + REST</div>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--text-body)]">
              {ag.description || 'Autonomous AI teammate with scoped API key and MCP tools.'}
            </p>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs font-semibold text-green-600">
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

      {/* MCP Connection Panel (theme-adaptive Light & Dark) */}
      <div className="mt-6 rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-subtle)] p-6 text-[var(--text-primary)]">
        <h2 className="text-lg font-semibold">Remote MCP Server (Streamable HTTP)</h2>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">
          Connect Claude Code, Cursor, or any MCP client directly to your Cloudflare Worker endpoint.
        </p>

        {createdKey && (
          <div className="mt-4 rounded-[14px] border border-[var(--accent-primary)]/40 bg-[var(--bg-surface)] p-3.5 shadow-xs">
            <div className="mb-1.5 text-xs font-semibold text-[var(--accent-primary-dark)]">
              New Agent API Key (shown once — save it now!)
            </div>
            <div className="flex items-center justify-between gap-2">
              <code className="font-mono-code break-all text-xs text-[var(--text-primary)]">{createdKey}</code>
              <Button variant="primary" className="shrink-0 py-1.5 text-xs" onClick={() => copyText(createdKey)}>
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} Copy Key
              </Button>
            </div>
          </div>
        )}

        <div className="mt-4 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
          <div className="flex items-center justify-between gap-3">
            <code className="font-mono-code break-all text-xs text-[var(--text-primary)]">
              {`claude mcp add --transport http rencana ${mcpUrl} --header "Authorization: Bearer ${createdKey || '<AGENT_API_KEY>'}"`}
            </code>
            <Button
              variant="secondary"
              className="shrink-0 py-1.5 text-xs"
              onClick={() =>
                copyText(`claude mcp add --transport http rencana ${mcpUrl} --header "Authorization: Bearer ${createdKey || '<AGENT_API_KEY>'}"`)
              }
            >
              <Copy className="h-3.5 w-3.5" /> Copy
            </Button>
          </div>
        </div>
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
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Description / Instructions</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Works on delegated issues and reports status via report_agent_run."
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 text-sm outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold">Workspace Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as any)}
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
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
}: {
  user: any;
  isDark: boolean;
  onToggleTheme: () => void;
}) {
  const qc = useQueryClient();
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

  const { data: healthData } = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => api<any>('/api/admin/health'),
    enabled: Boolean(user?.isInstanceAdmin && subTab === 'health'),
  });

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
    <div className="flex-1 overflow-y-auto p-4 sm:p-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">Settings</h1>
        <div className="flex gap-1.5 rounded-full bg-[var(--bg-canvas)] p-1">
          {[
            ['profile', 'Profile & Security'],
            ...(user?.isInstanceAdmin ? [['email', 'Email Delivery'], ['health', 'System Health']] : []),
          ].map(([k, lbl]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSubTab(k as any)}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                subTab === k ? 'bg-[var(--bg-surface)] text-[var(--accent-primary)] shadow-xs' : 'text-[var(--text-secondary)]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'profile' && (
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-[24px] bg-[var(--bg-subtle)] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <Avatar name={user.name} avatarUrl={avatarUrlFor(user.id, user.avatarKey)} size={46} />
                <div className="min-w-0">
                  <div className="truncate font-semibold">{user.name}</div>
                  <div className="truncate text-xs text-[var(--text-secondary)]">{user.email}</div>
                </div>
              </div>
              <Button variant="secondary" onClick={onToggleTheme}>
                {isDark ? 'Switch to Light' : 'Switch to Dark'}
              </Button>
            </div>

            <div className="flex items-center justify-between pt-2">
              <h2 className="text-sm font-semibold">Passkeys (WebAuthn)</h2>
              <Button variant="primary" className="py-1.5 text-xs" onClick={addPasskey}>
                <KeyRound className="h-3.5 w-3.5" /> Add Passkey
              </Button>
            </div>

            <div className="pt-2">
              <div className="mb-2 flex items-center justify-between">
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
                <div className="font-mono-code mb-2 break-all rounded-xl bg-[#111827] p-3 text-xs text-orange-200">
                  {newPersonalKey}
                </div>
              )}
              <div className="space-y-2">
                {(keysData?.apiKeys || []).map((k) => (
                  <div key={k.id} className="flex items-center justify-between rounded-[14px] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs">
                    <div>
                      <div className="font-semibold">{k.name}</div>
                      <div className="font-mono-code text-[var(--text-secondary)]">{k.key_prefix}••••</div>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/api/auth/api-keys/${k.id}`, { method: 'DELETE' });
                        qc.invalidateQueries({ queryKey: ['personal-keys'] });
                      }}
                      className="text-[var(--text-secondary)] hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-[24px] bg-[var(--bg-subtle)] p-5">
            <h2 className="mb-3 text-sm font-semibold">Active Sessions (HttpOnly Cookie)</h2>
            <div className="space-y-2">
              {(sessionsData?.sessions || []).map((s) => (
                <div key={s.id} className="flex items-center justify-between rounded-[14px] bg-[var(--bg-surface)] px-4 py-3 text-xs">
                  <div>
                    <div className="font-semibold">{s.user_agent || 'Browser Session'}</div>
                    <div className="text-[var(--text-secondary)]">Created {formatShortDate(s.created_at)}</div>
                  </div>
                  <Button
                    variant="secondary"
                    className="py-1 text-xs"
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
                  className={`rounded-[20px] border p-4 text-left transition-all duration-150 active:scale-[0.99] cursor-pointer ${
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
                      className={`grid h-4 w-4 place-items-center rounded-full border transition ${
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

          <div className="space-y-4 rounded-[24px] bg-[var(--bg-subtle)] p-6">
            <h2 className="text-sm font-semibold">Credentials (encrypted with AES-GCM in D1)</h2>
            {provider !== 'smtp' ? (
              <div>
                <label className="mb-1 block text-xs font-semibold">API Key</label>
                <input
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="re_live_••••••••"
                  className="font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
                />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  value={smtpHost}
                  onChange={(e) => setSmtpHost(e.target.value)}
                  placeholder="SMTP Host (e.g. smtp.mailgun.org)"
                  className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
                />
                <input
                  type="number"
                  value={smtpPort}
                  onChange={(e) => setSmtpPort(Number(e.target.value))}
                  placeholder="Port (465 or 587)"
                  className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
                />
                <input
                  value={smtpUsername}
                  onChange={(e) => setSmtpUsername(e.target.value)}
                  placeholder="SMTP Username"
                  className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
                />
                <input
                  type="password"
                  value={smtpPassword}
                  onChange={(e) => setSmtpPassword(e.target.value)}
                  placeholder="SMTP Password"
                  className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
                />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <input
                required
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="Sender Name"
                className="rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
              />
              <input
                required
                type="email"
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="From Email (no-reply@yourdomain.com)"
                className="font-mono-code rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
              />
            </div>

            {emailStatus && (
              <div
                className={`flex items-center gap-2 rounded-[14px] px-4 py-3 text-xs font-semibold ${
                  emailStatus.ok ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                }`}
              >
                <Shield className="h-4 w-4" /> {emailStatus.msg}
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
        <div className="grid gap-4 sm:grid-cols-3">
          {Object.entries(healthData?.services || { d1: 'checking', r2: 'checking', email: 'checking' }).map(([k, v]) => (
            <div key={k} className="rounded-[20px] bg-[var(--bg-subtle)] p-5">
              <div className="text-xs font-semibold uppercase text-[var(--text-secondary)]">{k}</div>
              <div className="mt-2 flex items-center gap-2 text-lg font-semibold">
                <span className={`h-2.5 w-2.5 rounded-full ${v === 'error' ? 'bg-red-500' : 'bg-green-500'}`} />
                {String(v)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// --- S20 Command Palette (Cmd+K) ---

export function CommandPalette({
  open,
  onClose,
  workspaceId,
  onSelectIssue,
}: {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  onSelectIssue: (projectId: string, issueId: string) => void;
}) {
  const [query, setQuery] = useState('');
  const { data } = useQuery({
    queryKey: ['search', workspaceId, query],
    queryFn: () => api<{ issues: any[] }>(`/api/workspaces/${workspaceId}/search?q=${encodeURIComponent(query)}`),
    enabled: open && query.trim().length > 0,
  });

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 p-3 pt-8 sm:p-4 sm:pt-24" onClick={onClose}>
      <div
        className="w-full max-w-[560px] overflow-hidden rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
          <Search className="h-4 w-4 text-[var(--text-secondary)]" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search issues by title or key (e.g. RCN-1)..."
            className="flex-1 bg-transparent text-sm outline-none"
          />
          <kbd className="font-mono-code rounded border border-[var(--border-default)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
            ESC
          </kbd>
        </div>
        <div className="max-h-72 overflow-y-auto p-2">
          {(data?.issues || []).map((iss) => (
            <button
              key={iss.id}
              type="button"
              onClick={() => {
                onSelectIssue(iss.project_id, iss.id);
                onClose();
              }}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <span className="font-mono-code text-xs text-[var(--text-secondary)]">{iss.issue_key}</span>
              <span className="truncate font-medium">{iss.title}</span>
              <Chip dotColor={iss.state_color} className="ml-auto">
                {iss.state_name}
              </Chip>
            </button>
          ))}
          {query && (data?.issues || []).length === 0 && (
            <p className="py-6 text-center text-xs text-[var(--text-secondary)]">No matching issues found.</p>
          )}
        </div>
      </div>
    </div>
  );
}
