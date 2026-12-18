import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ViewType } from '@rencana/shared';
import {
  Bot,
  Calendar,
  Camera,
  Filter,
  GanttChart,
  Inbox,
  Kanban,
  LogOut,
  Menu,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, avatarUrlFor } from './lib/api';
import { Avatar, Button, Modal } from './components/ui';
import { InviteAcceptScreen, LoginFlow, SetupWizard } from './components/AuthScreens';
import {
  CalendarView,
  CreateIssueModal,
  KanbanView,
  TableView,
  TimelineView,
  type IssueItem,
  type MemberItem,
  type StateItem,
} from './components/ProjectViews';
import { IssueDetailView } from './components/IssueDetailView';
import { AgentsPage, CommandPalette, InboxPage, MembersPage, SettingsPage } from './components/WorkspacePages';

declare const __APP_VERSION__: string;

const PROJECT_COLORS = [
  '#FF6B1A',
  '#D14200',
  '#EF4444',
  '#F59E0B',
  '#22C55E',
  '#14B8A6',
  '#3B82F6',
  '#6366F1',
  '#8B5CF6',
  '#EC4899',
  '#6B7280',
  '#111827',
];

function readInitialInviteToken(): string | null {
  const match = window.location.pathname.match(/^\/invite\/([^/]+)/);
  if (match?.[1]) {
    const token = decodeURIComponent(match[1]);
    sessionStorage.setItem('rencana_invite_token', token);
    return token;
  }
  return sessionStorage.getItem('rencana_invite_token');
}

type NavSection = 'inbox' | 'project' | 'members' | 'agents' | 'settings';

export function App() {
  const qc = useQueryClient();
  const [isDark, setIsDark] = useState(() => localStorage.getItem('rencana_theme') === 'dark');
  const [section, setSection] = useState<NavSection>('project');
  const [activeView, setActiveView] = useState<ViewType>('kanban');
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => localStorage.getItem('rencana_ws') || '');
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [selectedIssueId, setSelectedIssueId] = useState<string | null>(null);
  const [createIssueOpen, setCreateIssueOpen] = useState(false);
  const [createDefaultState, setCreateDefaultState] = useState<string | undefined>(undefined);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newProjOpen, setNewProjOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [priorityFilter, setPriorityFilter] = useState('');

  // New Workspace / Project form state
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [projName, setProjName] = useState('');
  const [projKey, setProjKey] = useState('');
  const [renamingProj, setRenamingProj] = useState<{ id: string; where: 'sidebar' | 'header' } | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [projMenu, setProjMenu] = useState<{ id: string; name: string; top: number; left: number } | null>(null);
  const [colorPicker, setColorPicker] = useState<{ id: string; color: string; top: number; left: number } | null>(null);
  const [userMenu, setUserMenu] = useState<{ bottom: number; left: number } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [profileMsg, setProfileMsg] = useState('');
  const [inviteToken, setInviteToken] = useState<string | null>(() => readInitialInviteToken());
  const [inviteFallbackEmail, setInviteFallbackEmail] = useState<string | null>(null);
  const [useOtpForInvite, setUseOtpForInvite] = useState(false);
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [inviteBanner, setInviteBanner] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDark);
    localStorage.setItem('rencana_theme', isDark ? 'dark' : 'light');
  }, [isDark]);

  // Global keyboard shortcuts (Cmd/Ctrl+K, C for new issue)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setProjMenu(null);
        setColorPicker(null);
        setUserMenu(null);
        setMobileMenuOpen(false);
      } else if (
        e.key.toLowerCase() === 'c' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)
      ) {
        if (activeProjectId) setCreateIssueOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeProjectId]);

  const setupQuery = useQuery({
    queryKey: ['setup-status'],
    queryFn: () => api<{ initialized: boolean; instanceName: string }>('/api/setup/status'),
  });

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => api<{ user: any }>('/api/auth/me'),
    enabled: Boolean(setupQuery.data?.initialized),
  });

  const user = meQuery.data?.user;

  // Automatically accept workspace invitation if an /invite/:token link was opened
  useEffect(() => {
    if (!user || !inviteToken) return;
    let cancelled = false;
    setAcceptingInvite(true);
    api<{ ok: boolean; workspaceId: string }>(`/api/workspaces/invitations/${encodeURIComponent(inviteToken)}/accept`, {
      method: 'POST',
    })
      .then((res) => {
        if (cancelled) return;
        sessionStorage.removeItem('rencana_invite_token');
        setInviteToken(null);
        if (window.location.pathname.startsWith('/invite/')) {
          window.history.replaceState({}, '', '/');
        }
        if (res.workspaceId) {
          setActiveWorkspaceId(res.workspaceId);
          setActiveProjectId('');
        }
        qc.invalidateQueries({ queryKey: ['workspaces'] });
        qc.invalidateQueries({ queryKey: ['members'] });
      })
      .catch((err) => {
        if (cancelled) return;
        sessionStorage.removeItem('rencana_invite_token');
        setInviteToken(null);
        if (window.location.pathname.startsWith('/invite/')) {
          window.history.replaceState({}, '', '/');
        }
        setInviteBanner(err instanceof Error ? err.message : 'Invitation could not be accepted');
      })
      .finally(() => {
        if (!cancelled) setAcceptingInvite(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, inviteToken, qc]);

  // Close sidebar popovers on outside click
  useEffect(() => {
    if (!projMenu && !colorPicker && !userMenu) return;
    const onClick = () => {
      setProjMenu(null);
      setColorPicker(null);
      setUserMenu(null);
    };
    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
  }, [projMenu, colorPicker, userMenu]);

  const wsQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api<{ workspaces: any[] }>('/api/workspaces'),
    enabled: Boolean(user),
  });

  const workspaces = wsQuery.data?.workspaces || [];
  const currentWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const wsId = currentWs?.id || '';
  const canManageWorkspace = currentWs?.role === 'owner' || currentWs?.role === 'admin';
  const canCreateWorkspace = Boolean(user?.isInstanceAdmin) || canManageWorkspace;

  useEffect(() => {
    if (wsId) localStorage.setItem('rencana_ws', wsId);
  }, [wsId]);

  // Ensure member/guest cannot stay on restricted sections when switching workspaces
  useEffect(() => {
    if (wsId && !canManageWorkspace && (section === 'members' || section === 'agents' || section === 'settings')) {
      setSection('project');
    }
  }, [wsId, canManageWorkspace, section]);

  const projQuery = useQuery({
    queryKey: ['projects', wsId],
    queryFn: () => api<{ projects: any[] }>(`/api/workspaces/${wsId}/projects`),
    enabled: Boolean(wsId),
  });

  const projects = projQuery.data?.projects || [];
  const currentProj = projects.find((p) => p.id === activeProjectId) || projects[0];
  const projId = currentProj?.id || '';

  const metaQuery = useQuery({
    queryKey: ['project-meta', wsId, projId],
    queryFn: () =>
      api<{ project: any; states: StateItem[]; labels: any[]; members: MemberItem[] }>(
        `/api/workspaces/${wsId}/projects/${projId}/meta`
      ),
    enabled: Boolean(wsId && projId),
  });

  const issuesQuery = useQuery({
    queryKey: ['issues', wsId, projId, priorityFilter],
    queryFn: () =>
      api<{ issues: IssueItem[] }>(
        `/api/workspaces/${wsId}/projects/${projId}/issues${priorityFilter ? `?priority=${priorityFilter}` : ''}`
      ),
    enabled: Boolean(wsId && projId),
  });

  if (setupQuery.isLoading) {
    return <div className="grid min-h-screen place-items-center text-sm text-[var(--text-secondary)]">Loading Rencana...</div>;
  }

  if (!setupQuery.data?.initialized) {
    return (
      <SetupWizard
        onComplete={() => {
          qc.invalidateQueries({ queryKey: ['setup-status'] });
          qc.invalidateQueries({ queryKey: ['me'] });
        }}
      />
    );
  }

  if (meQuery.isLoading) {
    return <div className="grid min-h-screen place-items-center text-sm text-[var(--text-secondary)]">Checking session...</div>;
  }

  if (!user) {
    if (inviteToken && !useOtpForInvite) {
      return (
        <InviteAcceptScreen
          token={inviteToken}
          onAccepted={(acceptedWsId) => {
            sessionStorage.removeItem('rencana_invite_token');
            setInviteToken(null);
            if (window.location.pathname.startsWith('/invite/')) {
              window.history.replaceState({}, '', '/');
            }
            if (acceptedWsId) {
              setActiveWorkspaceId(acceptedWsId);
              setActiveProjectId('');
            }
            qc.invalidateQueries({ queryKey: ['me'] });
            qc.invalidateQueries({ queryKey: ['workspaces'] });
            qc.invalidateQueries({ queryKey: ['members'] });
          }}
          onFallbackLogin={(prefillEmail) => {
            if (!prefillEmail) {
              sessionStorage.removeItem('rencana_invite_token');
              setInviteToken(null);
              if (window.location.pathname.startsWith('/invite/')) {
                window.history.replaceState({}, '', '/');
              }
            } else {
              setInviteFallbackEmail(prefillEmail);
              setUseOtpForInvite(true);
            }
          }}
        />
      );
    }
    return (
      <LoginFlow
        hasInvite={Boolean(inviteToken)}
        defaultEmail={inviteFallbackEmail || undefined}
        onAuthenticated={() => {
          qc.invalidateQueries({ queryKey: ['me'] });
          qc.invalidateQueries({ queryKey: ['workspaces'] });
        }}
      />
    );
  }

  const states = metaQuery.data?.states || [];
  const members = metaQuery.data?.members || [];
  const issues = issuesQuery.data?.issues || [];

  async function moveIssue(
    issueId: string,
    newStateId: string,
    newPosition: number,
    rebalance?: Array<{ id: string; position: number }>
  ) {
    // Optimistic update
    qc.setQueryData(['issues', wsId, projId, priorityFilter], (old: any) => {
      if (!old?.issues) return old;
      const st = states.find((s) => s.id === newStateId);
      const posMap = new Map((rebalance || []).map((r) => [r.id, r.position]));
      const nextIssues = old.issues.map((i: IssueItem) => {
        if (i.id === issueId) {
          return {
            ...i,
            state_id: newStateId,
            state_name: st?.name || i.state_name,
            state_color: st?.color || i.state_color,
            position: newPosition,
          };
        }
        const rebalancedPos = posMap.get(i.id);
        return rebalancedPos !== undefined ? { ...i, position: rebalancedPos } : i;
      });
      nextIssues.sort((a: IssueItem, b: IssueItem) => (a.position ?? 0) - (b.position ?? 0));
      return { issues: nextIssues };
    });

    if (rebalance?.length) {
      await Promise.all([
        api(`/api/workspaces/${wsId}/issues/${issueId}`, {
          method: 'PATCH',
          body: JSON.stringify({ stateId: newStateId, position: newPosition }),
        }),
        ...rebalance.map((r) =>
          api(`/api/workspaces/${wsId}/issues/${r.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ position: r.position }),
          })
        ),
      ]);
    } else {
      await api(`/api/workspaces/${wsId}/issues/${issueId}`, {
        method: 'PATCH',
        body: JSON.stringify({ stateId: newStateId, position: newPosition }),
      });
    }
    qc.invalidateQueries({ queryKey: ['issues', wsId, projId] });
  }

  async function updateIssueInline(issueId: string, patch: Record<string, unknown>) {
    await api(`/api/workspaces/${wsId}/issues/${issueId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    qc.invalidateQueries({ queryKey: ['issues', wsId, projId] });
  }

  async function createWorkspace(e: React.FormEvent) {
    e.preventDefault();
    const res = await api<{ workspace: any }>('/api/workspaces', {
      method: 'POST',
      body: JSON.stringify({ name: wsName, slug: wsSlug }),
    });
    setActiveWorkspaceId(res.workspace.id);
    setActiveProjectId('');
    setWsName('');
    setWsSlug('');
    setNewWsOpen(false);
    qc.invalidateQueries({ queryKey: ['workspaces'] });
  }

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    const res = await api<{ project: any }>(`/api/workspaces/${wsId}/projects`, {
      method: 'POST',
      body: JSON.stringify({ name: projName, key: projKey }),
    });
    setActiveProjectId(res.project.id);
    setProjName('');
    setProjKey('');
    setNewProjOpen(false);
    setSection('project');
    qc.invalidateQueries({ queryKey: ['projects', wsId] });
  }

  async function submitProjectRename(e: React.FormEvent, targetProjId: string) {
    e.preventDefault();
    if (!renameDraft.trim() || !targetProjId) return;
    await api(`/api/workspaces/${wsId}/projects/${targetProjId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name: renameDraft.trim() }),
    });
    setRenamingProj(null);
    qc.invalidateQueries({ queryKey: ['projects', wsId] });
    qc.invalidateQueries({ queryKey: ['project-meta', wsId, targetProjId] });
  }

  async function updateProjectColor(targetProjId: string, color: string) {
    qc.setQueryData(['projects', wsId], (old: any) => {
      if (!old?.projects) return old;
      return {
        projects: old.projects.map((p: any) => (p.id === targetProjId ? { ...p, color } : p)),
      };
    });
    await api(`/api/workspaces/${wsId}/projects/${targetProjId}`, {
      method: 'PATCH',
      body: JSON.stringify({ color }),
    });
    qc.invalidateQueries({ queryKey: ['projects', wsId] });
    qc.invalidateQueries({ queryKey: ['project-meta', wsId, targetProjId] });
  }

  async function deleteProject(targetProjId: string, targetProjName: string) {
    if (!confirm(`Delete project "${targetProjName}" and all its work items? This cannot be undone.`)) return;
    await api(`/api/workspaces/${wsId}/projects/${targetProjId}`, { method: 'DELETE' });
    if (activeProjectId === targetProjId || projId === targetProjId) {
      setActiveProjectId('');
      setSelectedIssueId(null);
    }
    qc.invalidateQueries({ queryKey: ['projects', wsId] });
  }

  async function saveProfileName(e: React.FormEvent) {
    e.preventDefault();
    if (!profileName.trim()) return;
    setProfileSaving(true);
    setProfileMsg('');
    try {
      await api('/api/auth/me', {
        method: 'PATCH',
        body: JSON.stringify({ name: profileName.trim() }),
      });
      setProfileMsg('Profile updated.');
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['members'] });
      qc.invalidateQueries({ queryKey: ['project-meta'] });
      qc.invalidateQueries({ queryKey: ['issues'] });
      qc.invalidateQueries({ queryKey: ['issue'] });
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Failed to update profile');
    } finally {
      setProfileSaving(false);
    }
  }

  async function uploadProfileAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarUploading(true);
    setProfileMsg('');
    try {
      const form = new FormData();
      form.append('file', file);
      await api('/api/auth/me/avatar', { method: 'POST', body: form });
      setProfileMsg('Profile photo updated.');
      qc.invalidateQueries({ queryKey: ['me'] });
      qc.invalidateQueries({ queryKey: ['members'] });
      qc.invalidateQueries({ queryKey: ['project-meta'] });
      qc.invalidateQueries({ queryKey: ['issues'] });
      qc.invalidateQueries({ queryKey: ['issue'] });
    } catch (err) {
      setProfileMsg(err instanceof Error ? err.message : 'Failed to upload photo');
    } finally {
      setAvatarUploading(false);
      e.target.value = '';
    }
  }

  const renderSidebarContent = () => (
    <>
      {/* Workspace Switcher */}
      <div className="mb-3 flex items-center gap-2 px-2">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[12px] bg-[var(--accent-primary)] font-semibold text-white">
          R
        </span>
        <select
          aria-label="Switch workspace"
          value={wsId}
          onChange={(e) => {
            if (e.target.value === '__new__') {
              setNewWsOpen(true);
            } else {
              setActiveWorkspaceId(e.target.value);
              setActiveProjectId('');
              setSelectedIssueId(null);
            }
            setMobileMenuOpen(false);
          }}
          className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold text-[var(--text-primary)] outline-none cursor-pointer"
        >
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
          {canCreateWorkspace && <option value="__new__">+ New Workspace...</option>}
        </select>
      </div>

      {/* Search trigger */}
      <button
        type="button"
        onClick={() => {
          setCmdOpen(true);
          setMobileMenuOpen(false);
        }}
        className="mb-2 flex items-center justify-between rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)]/70 px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <Search className="h-3.5 w-3.5" /> Search...
        </span>
        <kbd className="font-mono-code text-[10px]">⌘K</kbd>
      </button>

      <nav className="space-y-0.5">
        {[
          ['inbox', 'Inbox', Inbox],
          ['project', 'Work items', Kanban],
          ...(canManageWorkspace
            ? [
                ['members', 'Members', Users],
                ['agents', 'Agents', Bot],
                ['settings', 'Settings', Settings],
              ]
            : []),
        ].map(([key, label, Icon]: any) => {
          const on = section === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => {
                setSection(key);
                setSelectedIssueId(null);
                setMobileMenuOpen(false);
              }}
              className={`flex w-full items-center gap-2.5 rounded-[14px] px-3 py-2 text-sm transition cursor-pointer ${
                on
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-xs dark:border dark:border-[var(--border-default)]'
                  : 'text-[var(--text-body)] hover:bg-[var(--bg-muted)]/60'
              }`}
            >
              <Icon
                className="h-[18px] w-[18px]"
                style={{ color: on ? 'var(--accent-vibrant)' : 'var(--text-secondary)' }}
              />
              {label}
            </button>
          );
        })}
      </nav>

      <div className="mt-5 flex items-center justify-between px-3 text-xs font-semibold text-[var(--text-secondary)]">
        <span>Projects</span>
        {canManageWorkspace && (
          <button
            type="button"
            aria-label="New project"
            onClick={() => {
              setNewProjOpen(true);
              setMobileMenuOpen(false);
            }}
            className="rounded-md p-0.5 hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-1 space-y-0.5 overflow-y-auto">
        {projects.map((p) => {
          const on = section === 'project' && projId === p.id;
          const isEditing = renamingProj?.id === p.id && renamingProj?.where === 'sidebar';
          return (
            <div
              key={p.id}
              className={`group flex w-full items-center gap-1.5 rounded-[14px] px-3 py-2 text-sm transition ${
                on ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-xs' : 'text-[var(--text-body)] hover:bg-[var(--bg-muted)]/60'
              }`}
            >
              {canManageWorkspace ? (
                <button
                  type="button"
                  title="Change project color"
                  aria-label={`Change color for ${p.name}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    const rect = e.currentTarget.getBoundingClientRect();
                    setProjMenu(null);
                    setColorPicker((cur) =>
                      cur?.id === p.id
                        ? null
                        : {
                            id: p.id,
                            color: p.color || '#FF6B1A',
                            top: Math.min(rect.bottom + 6, window.innerHeight - 170),
                            left: Math.min(rect.left, window.innerWidth - 210),
                          }
                    );
                  }}
                  style={{ background: p.color || '#FF6B1A' }}
                  className="h-4 w-4 shrink-0 rounded-[6px] ring-offset-1 hover:ring-2 hover:ring-[var(--text-muted)] transition cursor-pointer"
                />
              ) : (
                <span style={{ background: p.color || '#FF6B1A' }} className="h-4 w-4 shrink-0 rounded-[6px]" />
              )}
              {isEditing ? (
                <form onSubmit={(e) => submitProjectRename(e, p.id)} className="min-w-0 flex-1">
                  <input
                    autoFocus
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onKeyDown={(e) => e.key === 'Escape' && setRenamingProj(null)}
                    onBlur={() => setRenamingProj(null)}
                    className="w-full rounded-md border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs font-semibold outline-none"
                  />
                </form>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveProjectId(p.id);
                      setSection('project');
                      setSelectedIssueId(null);
                      setMobileMenuOpen(false);
                    }}
                    title={p.name}
                    className="min-w-0 flex-1 truncate text-left cursor-pointer"
                  >
                    {p.name}
                  </button>
                  {canManageWorkspace && (
                    <button
                      type="button"
                      title="Project options"
                      aria-label={`Options for ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        const rect = e.currentTarget.getBoundingClientRect();
                        setColorPicker(null);
                        setProjMenu((cur) =>
                          cur?.id === p.id
                            ? null
                            : {
                                id: p.id,
                                name: p.name,
                                top: Math.min(rect.bottom + 4, window.innerHeight - 100),
                                left: Math.min(rect.right - 136, window.innerWidth - 148),
                              }
                        );
                      }}
                      className={`shrink-0 rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] transition cursor-pointer ${
                        projMenu?.id === p.id ? 'opacity-100 bg-[var(--bg-canvas)]' : 'opacity-0 group-hover:opacity-100 md:opacity-0 max-md:opacity-100'
                      }`}
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>

      {/* Bottom Version & User Pill */}
      <div className="mt-auto space-y-1.5 pt-2">
        <div className="flex items-center justify-between px-3 text-[11px] text-[var(--text-muted)]">
          <span>Rencana</span>
          <span className="font-mono-code">v{__APP_VERSION__}</span>
        </div>
        <div className="flex items-center justify-between rounded-[14px] bg-[var(--bg-muted)]/70 px-2.5 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <Avatar name={user.name} avatarUrl={avatarUrlFor(user.id, user.avatarKey)} size={28} />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold">{user.name}</div>
              <div className="truncate text-[10px] text-[var(--text-secondary)]">
                {user.isInstanceAdmin ? 'Admin' : currentWs?.role || 'Member'}
              </div>
            </div>
          </div>
          <button
            type="button"
            title="Account menu"
            aria-label="Account menu"
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              setProjMenu(null);
              setColorPicker(null);
              setUserMenu((cur) =>
                cur
                  ? null
                  : {
                      bottom: window.innerHeight - rect.top + 6,
                      left: Math.max(12, Math.min(rect.right - 156, window.innerWidth - 168)),
                    }
              );
            }}
            className={`rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] transition cursor-pointer ${
              userMenu ? 'bg-[var(--bg-canvas)] text-[var(--text-primary)]' : ''
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-[100dvh] w-full gap-3 overflow-hidden bg-[var(--bg-canvas)] p-1.5 sm:p-2 md:p-3">
      {/* Left Sidebar (Desktop) */}
      <aside className="hidden w-[228px] shrink-0 flex-col gap-1 py-1 md:flex">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/45 md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="flex h-full w-[264px] flex-col gap-1 bg-[var(--bg-canvas)] p-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex justify-end">
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-full p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Rounded Surface (28px radius matching rencana.figcraft) */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] bg-[var(--bg-surface)] md:rounded-[28px]">
        {/* Mobile Top Bar */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 md:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex min-h-[40px] min-w-0 items-center gap-2 rounded-xl px-1.5 text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Menu className="h-5 w-5 shrink-0" />
            <span className="truncate">{currentWs?.name || 'Rencana'}</span>
          </button>
          <button
            type="button"
            aria-label="Search"
            onClick={() => setCmdOpen(true)}
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--bg-canvas)] text-[var(--text-secondary)] active:scale-95 transition cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {inviteBanner && (
          <div className="mx-4 mt-3 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900">
            <span>{inviteBanner}</span>
            <button type="button" onClick={() => setInviteBanner(null)} className="ml-2 font-semibold cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {(acceptingInvite || wsQuery.isLoading) && (
          <div className="grid flex-1 place-items-center text-sm text-[var(--text-secondary)]">
            {acceptingInvite ? 'Accepting workspace invitation...' : 'Loading workspace...'}
          </div>
        )}

        {!acceptingInvite && !wsQuery.isLoading && !wsId && (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="max-w-sm space-y-3">
              <h2 className="text-lg font-semibold">No workspace yet</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {canCreateWorkspace
                  ? 'Create a new workspace or open an invitation link from your team admin.'
                  : 'Ask your workspace admin to send you an invitation link.'}
              </p>
              {canCreateWorkspace && (
                <Button variant="primary" onClick={() => setNewWsOpen(true)}>
                  <Plus className="h-4 w-4" /> Create Workspace
                </Button>
              )}
            </div>
          </div>
        )}

        {section === 'inbox' && wsId && (
          <InboxPage
            workspaceId={wsId}
            onSelectIssue={(pid, iid) => {
              if (pid) setActiveProjectId(pid);
              setSection('project');
              setSelectedIssueId(iid);
            }}
          />
        )}
        {section === 'members' && wsId && canManageWorkspace && <MembersPage workspaceId={wsId} />}
        {section === 'agents' && wsId && canManageWorkspace && <AgentsPage workspaceId={wsId} />}
        {section === 'settings' && canManageWorkspace && (
          <SettingsPage user={user} isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
        )}

        {section === 'project' && wsId && !projQuery.isLoading && !projId && (
          <div className="grid flex-1 place-items-center p-6 text-center">
            <div className="max-w-sm space-y-3">
              <h2 className="text-lg font-semibold">No projects yet</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {canManageWorkspace
                  ? 'Create your first project in this workspace to start tracking work items.'
                  : 'You do not have access to any projects yet. Ask your workspace admin to grant project access.'}
              </p>
              {canManageWorkspace && (
                <Button variant="primary" onClick={() => setNewProjOpen(true)}>
                  <Plus className="h-4 w-4" /> Create Project
                </Button>
              )}
            </div>
          </div>
        )}

        {section === 'project' && wsId && projId && selectedIssueId && (
          <IssueDetailView
            workspaceId={wsId}
            projectId={projId}
            issueId={selectedIssueId}
            states={states}
            members={members}
            onBack={() => setSelectedIssueId(null)}
            onDeleted={() => setSelectedIssueId(null)}
          />
        )}

        {section === 'project' && wsId && projId && !selectedIssueId && (
          <>
            {/* Project Header */}
            <header className="flex flex-wrap items-center gap-2.5 px-4 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
              <div className="flex min-w-0 items-center gap-1.5 text-sm">
                {renamingProj?.id === projId && renamingProj?.where === 'header' ? (
                  <form onSubmit={(e) => submitProjectRename(e, projId)} className="flex items-center gap-1.5">
                    <input
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Escape' && setRenamingProj(null)}
                      onBlur={() => setRenamingProj(null)}
                      className="w-44 rounded-lg border border-[var(--accent-primary)] bg-[var(--bg-surface)] px-2 py-0.5 text-sm font-semibold outline-none"
                    />
                  </form>
                ) : canManageWorkspace ? (
                  <button
                    type="button"
                    title={currentProj?.name || 'Rename project'}
                    onClick={() => {
                      setRenameDraft(currentProj?.name || '');
                      setRenamingProj({ id: projId, where: 'header' });
                    }}
                    className="group inline-flex max-w-[200px] items-center gap-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition cursor-pointer"
                  >
                    <span className="truncate">{currentProj?.name}</span>
                    <Pencil className="h-3 w-3 shrink-0 opacity-0 group-hover:opacity-100 transition" />
                  </button>
                ) : (
                  <span className="max-w-[200px] truncate text-[var(--text-secondary)]">{currentProj?.name}</span>
                )}
                <span className="text-[var(--text-secondary)]">/</span>
                <span className="shrink-0 font-semibold">Work items</span>
              </div>

              <div className="flex items-center gap-1 rounded-full bg-[var(--bg-canvas)] p-1">
                {([
                  ['kanban', 'Kanban', Kanban],
                  ['table', 'Table', Table2],
                  ['timeline', 'Timeline', GanttChart],
                  ['calendar', 'Calendar', Calendar],
                ] as const).map(([v, lbl, Icon]) => {
                  const on = activeView === v;
                  return (
                    <button
                      key={v}
                      type="button"
                      title={lbl}
                      aria-label={lbl}
                      onClick={() => setActiveView(v)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs transition cursor-pointer sm:px-3.5 ${
                        on
                          ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-primary-dark)] shadow-xs'
                          : 'text-[var(--text-body)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon
                        className="h-3.5 w-3.5"
                        style={{ color: on ? 'var(--accent-vibrant)' : 'var(--text-secondary)' }}
                      />
                      <span className="hidden sm:inline">{lbl}</span>
                    </button>
                  );
                })}
              </div>

              <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
                <div
                  className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full border bg-[var(--bg-surface)] text-xs transition sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3 sm:py-1.5 ${
                    priorityFilter
                      ? 'border-[var(--accent-primary)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-default)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Filter className="h-3.5 w-3.5 shrink-0" />
                  {priorityFilter && (
                    <span className="pointer-events-none absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-primary)] sm:hidden" />
                  )}
                  <select
                    aria-label="Filter by priority"
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0 outline-none sm:static sm:h-auto sm:w-auto sm:bg-transparent sm:text-[var(--text-primary)] sm:opacity-100"
                  >
                    <option value="">All priorities</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                </div>

                <Button
                  variant="primary"
                  className="h-8 gap-1 px-3 py-0 text-xs sm:h-auto sm:gap-1.5 sm:px-4 sm:py-2 sm:text-[13px]"
                  onClick={() => {
                    setCreateDefaultState(undefined);
                    setCreateIssueOpen(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                  <span className="hidden sm:inline">Work item</span>
                  <span className="sm:hidden">New</span>
                </Button>
              </div>
            </header>

            {activeView === 'kanban' && (
              <KanbanView
                states={states}
                issues={issues}
                onSelectIssue={setSelectedIssueId}
                onMoveIssue={moveIssue}
                onQuickCreate={(stId) => {
                  setCreateDefaultState(stId);
                  setCreateIssueOpen(true);
                }}
              />
            )}
            {activeView === 'table' && (
              <TableView
                states={states}
                issues={issues}
                onSelectIssue={setSelectedIssueId}
                onUpdateIssue={updateIssueInline}
                onQuickCreate={(stId) => {
                  setCreateDefaultState(stId);
                  setCreateIssueOpen(true);
                }}
              />
            )}
            {activeView === 'timeline' && <TimelineView issues={issues} onSelectIssue={setSelectedIssueId} />}
            {activeView === 'calendar' && <CalendarView issues={issues} onSelectIssue={setSelectedIssueId} />}
          </>
        )}
      </main>

      {/* Modals */}
      {wsId && projId && (
        <CreateIssueModal
          open={createIssueOpen}
          onClose={() => setCreateIssueOpen(false)}
          projectName={currentProj?.name || ''}
          states={states}
          members={members}
          defaultStateId={createDefaultState}
          onCreate={async (payload) => {
            await api(`/api/workspaces/${wsId}/projects/${projId}/issues`, {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            qc.invalidateQueries({ queryKey: ['issues', wsId, projId] });
          }}
        />
      )}

      <Modal open={newWsOpen} onClose={() => setNewWsOpen(false)} title="Create New Workspace" widthClass="max-w-[440px]">
        <form onSubmit={createWorkspace} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">Unlimited workspaces, projects, issues, and members.</p>
          <input
            required
            value={wsName}
            onChange={(e) => {
              setWsName(e.target.value);
              setWsSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
            }}
            placeholder="Workspace name (e.g. Client Agency)"
            className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
          />
          <input
            required
            value={wsSlug}
            onChange={(e) => setWsSlug(e.target.value)}
            placeholder="workspace-slug"
            className="font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewWsOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create Workspace
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={newProjOpen} onClose={() => setNewProjOpen(false)} title="Create Project" widthClass="max-w-[440px]">
        <form onSubmit={createProject} className="space-y-4">
          <input
            required
            value={projName}
            onChange={(e) => {
              setProjName(e.target.value);
              if (!projKey) setProjKey(e.target.value.replace(/[^a-zA-Z]/g, '').slice(0, 3).toUpperCase());
            }}
            placeholder="Project name (e.g. Client Website)"
            className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
          />
          <input
            required
            value={projKey}
            onChange={(e) => setProjKey(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))}
            placeholder="Project Key (e.g. WEB)"
            className="font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewProjOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary">
              Create Project
            </Button>
          </div>
        </form>
      </Modal>

      {/* Floating Account Dropdown (Edit Profile / Sign out) */}
      {userMenu && (
        <div
          style={{ bottom: userMenu.bottom, left: userMenu.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-40 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setProfileName(user.name || '');
              setProfileMsg('');
              setProfileOpen(true);
              setUserMenu(null);
              setMobileMenuOpen(false);
            }}
            className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" /> Edit Profile
          </button>
          <button
            type="button"
            onClick={async () => {
              setUserMenu(null);
              setMobileMenuOpen(false);
              await api('/api/auth/logout', { method: 'POST' });
              qc.invalidateQueries({ queryKey: ['me'] });
            }}
            className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-xs font-medium text-red-600 hover:bg-red-500/[0.06] dark:text-red-400 dark:hover:bg-red-500/[0.08] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" /> Sign out
          </button>
        </div>
      )}

      {/* Floating Project Actions Dropdown (Rename / Remove) */}
      {projMenu && (
        <div
          style={{ top: projMenu.top, left: projMenu.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-36 rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setRenameDraft(projMenu.name);
              setRenamingProj({ id: projMenu.id, where: 'sidebar' });
              setProjMenu(null);
            }}
            className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" /> Rename
          </button>
          <button
            type="button"
            onClick={() => {
              const { id, name } = projMenu;
              setProjMenu(null);
              deleteProject(id, name);
            }}
            className="flex w-full items-center gap-2 rounded-[10px] px-2.5 py-1.5 text-left text-xs font-medium text-red-600 hover:bg-red-500/[0.06] dark:text-red-400 dark:hover:bg-red-500/[0.08] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Remove
          </button>
        </div>
      )}

      {/* Floating Project Color Picker Popover */}
      {colorPicker && (
        <div
          style={{ top: colorPicker.top, left: colorPicker.left }}
          onClick={(e) => e.stopPropagation()}
          className="fixed z-50 w-[196px] rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-xl"
        >
          <div className="mb-2 text-[11px] font-semibold text-[var(--text-secondary)]">Project color</div>
          <div className="grid grid-cols-6 gap-1.5">
            {PROJECT_COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Select color ${hex}`}
                onClick={() => {
                  updateProjectColor(colorPicker.id, hex);
                  setColorPicker(null);
                }}
                style={{ background: hex }}
                className={`h-6 w-6 rounded-[7px] transition hover:scale-110 cursor-pointer ${
                  colorPicker.color.toLowerCase() === hex.toLowerCase()
                    ? 'ring-2 ring-[var(--text-primary)] ring-offset-1'
                    : ''
                }`}
              />
            ))}
          </div>
          <label className="mt-2.5 flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2 text-[11px] font-medium text-[var(--text-secondary)] cursor-pointer">
            <span>Custom color</span>
            <input
              type="color"
              value={colorPicker.color}
              onChange={(e) => {
                const next = e.target.value;
                setColorPicker((cur) => (cur ? { ...cur, color: next } : null));
                updateProjectColor(colorPicker.id, next);
              }}
              className="h-6 w-8 cursor-pointer rounded border border-[var(--border-default)] bg-transparent p-0"
            />
          </label>
        </div>
      )}

      <Modal open={profileOpen} onClose={() => setProfileOpen(false)} title="Edit Profile" widthClass="max-w-[420px]">
        <form onSubmit={saveProfileName} className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="relative">
              <Avatar name={profileName || user.name} avatarUrl={avatarUrlFor(user.id, user.avatarKey)} size={56} />
              <label
                title="Upload profile photo"
                className="absolute -bottom-1 -right-1 grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm hover:bg-[var(--bg-subtle)]"
              >
                <Camera className="h-3.5 w-3.5" />
                <input type="file" accept="image/*" className="hidden" onChange={uploadProfileAvatar} disabled={avatarUploading} />
              </label>
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{user.name}</div>
              <div className="truncate text-xs text-[var(--text-secondary)]">{user.email}</div>
              <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                {avatarUploading ? 'Uploading photo...' : 'Tap camera icon to change photo (max 5 MB)'}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">Display Name</label>
            <input
              required
              maxLength={100}
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              placeholder="Your name"
              className="w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none focus:border-[var(--accent-primary)]"
            />
          </div>

          {profileMsg && (
            <div className="rounded-xl bg-[var(--bg-subtle)] px-3 py-2 text-xs font-medium text-[var(--text-body)]">
              {profileMsg}
            </div>
          )}

          <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
            <Button type="button" variant="secondary" className="text-xs" onClick={() => setIsDark((d) => !d)}>
              {isDark ? 'Light Mode' : 'Dark Mode'}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setProfileOpen(false)}>
                Close
              </Button>
              <Button type="submit" variant="primary" disabled={profileSaving || !profileName.trim()}>
                {profileSaving ? 'Saving...' : 'Save'}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {wsId && (
        <CommandPalette
          open={cmdOpen}
          onClose={() => setCmdOpen(false)}
          workspaceId={wsId}
          onSelectIssue={(pid, iid) => {
            setActiveProjectId(pid);
            setSection('project');
            setSelectedIssueId(iid);
          }}
        />
      )}
    </div>
  );
}
