import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ViewType } from '@rencana/shared';
import {
  Bot,
  Calendar,
  Camera,
  ChevronDown,
  Filter,
  GanttChart,
  Inbox,
  Kanban,
  LogOut,
  Menu,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Sun,
  Table2,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { api, avatarUrlFor } from './lib/api';
import { useI18n, type Locale } from './lib/i18n';
import { detectLocalTimezone } from './lib/timezones';
import { Avatar, Button, Modal } from './components/ui';
import { TimezoneSelect } from './components/TimezoneSelect';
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
  const { t } = useI18n();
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

  // New / Edit / Delete Workspace & Project form state
  const [wsName, setWsName] = useState('');
  const [wsSlug, setWsSlug] = useState('');
  const [wsTimezone, setWsTimezone] = useState(() => detectLocalTimezone());
  const [wsMenu, setWsMenu] = useState<{ top: number; left: number } | null>(null);
  const [editWsOpen, setEditWsOpen] = useState(false);
  const [editWsName, setEditWsName] = useState('');
  const [editWsSlug, setEditWsSlug] = useState('');
  const [editWsTimezone, setEditWsTimezone] = useState('UTC');
  const [editWsError, setEditWsError] = useState('');
  const [editWsSaving, setEditWsSaving] = useState(false);
  const [deleteWsOpen, setDeleteWsOpen] = useState(false);
  const [deleteWsConfirm, setDeleteWsConfirm] = useState('');
  const [deleteWsError, setDeleteWsError] = useState('');
  const [deleteWsBusy, setDeleteWsBusy] = useState(false);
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
        setWsMenu(null);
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
    if (!wsMenu && !projMenu && !colorPicker && !userMenu) return;
    const onClick = () => {
      setWsMenu(null);
      setProjMenu(null);
      setColorPicker(null);
      setUserMenu(null);
    };
    window.addEventListener('click', onClick);
    return () => window.removeEventListener('click', onClick);
  }, [wsMenu, projMenu, colorPicker, userMenu]);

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

  const notifQuery = useQuery({
    queryKey: ['notifications', wsId],
    queryFn: () => api<{ notifications: any[] }>(`/api/workspaces/${wsId}/notifications`),
    enabled: Boolean(wsId),
    staleTime: 30_000,
  });
  const unreadCount = (notifQuery.data?.notifications || []).filter((n: any) => !n.read_at).length;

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
      body: JSON.stringify({ name: wsName, slug: wsSlug, timezone: wsTimezone || 'UTC' }),
    });
    setActiveWorkspaceId(res.workspace.id);
    setActiveProjectId('');
    setWsName('');
    setWsSlug('');
    setWsTimezone(detectLocalTimezone());
    setNewWsOpen(false);
    qc.invalidateQueries({ queryKey: ['workspaces'] });
  }

  function handleLocaleChange(next: Locale) {
    if (!user) return;
    api('/api/auth/me', {
      method: 'PATCH',
      body: JSON.stringify({ locale: next }),
    })
      .then(() => qc.invalidateQueries({ queryKey: ['me'] }))
      .catch(() => {});
  }

  async function saveWorkspaceEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!wsId || !editWsName.trim() || !editWsSlug.trim()) return;
    setEditWsError('');
    setEditWsSaving(true);
    try {
      await api(`/api/workspaces/${wsId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editWsName.trim(),
          slug: editWsSlug.trim().toLowerCase(),
          timezone: editWsTimezone.trim() || 'UTC',
        }),
      });
      setEditWsOpen(false);
      qc.invalidateQueries({ queryKey: ['workspaces'] });
    } catch (err) {
      setEditWsError(err instanceof Error ? err.message : 'Failed to update workspace');
    } finally {
      setEditWsSaving(false);
    }
  }

  async function confirmDeleteWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!wsId || !currentWs) return;
    if (deleteWsConfirm.trim() !== currentWs.name) {
      setDeleteWsError(`Type "${currentWs.name}" to confirm deletion.`);
      return;
    }
    setDeleteWsError('');
    setDeleteWsBusy(true);
    try {
      await api(`/api/workspaces/${wsId}`, { method: 'DELETE' });
      const remaining = workspaces.filter((w) => w.id !== wsId);
      const nextWsId = remaining[0]?.id || '';
      setActiveWorkspaceId(nextWsId);
      if (nextWsId) {
        localStorage.setItem('rencana_ws', nextWsId);
      } else {
        localStorage.removeItem('rencana_ws');
      }
      setActiveProjectId('');
      setSelectedIssueId(null);
      setDeleteWsOpen(false);
      setDeleteWsConfirm('');
      qc.invalidateQueries({ queryKey: ['workspaces'] });
    } catch (err) {
      setDeleteWsError(err instanceof Error ? err.message : 'Failed to delete workspace');
    } finally {
      setDeleteWsBusy(false);
    }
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
      <div className="mb-2.5 flex items-center gap-1">
        <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[14px] px-1.5 py-1 transition-colors duration-150 hover:bg-[var(--bg-muted)]/60">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[11px] bg-[var(--accent-primary)] text-sm font-semibold text-white shadow-2xs">
            R
          </span>
          <div className="relative flex min-w-0 flex-1 items-center">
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
              className="w-full appearance-none truncate bg-transparent pr-5 text-sm font-semibold tracking-[-0.01em] text-[var(--text-primary)] outline-none cursor-pointer"
            >
              {workspaces.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
              {canCreateWorkspace && <option value="__new__">{t('nav.newWorkspaceOption')}</option>}
            </select>
            <ChevronDown className="pointer-events-none absolute right-0.5 h-3.5 w-3.5 text-[var(--text-secondary)]" />
          </div>
        </div>
        {canManageWorkspace && currentWs && (
          <button
            type="button"
            title="Workspace options"
            aria-label="Workspace options"
            aria-expanded={Boolean(wsMenu)}
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              setProjMenu(null);
              setColorPicker(null);
              setUserMenu(null);
              setWsMenu((cur) =>
                cur
                  ? null
                  : {
                      top: Math.min(rect.bottom + 6, window.innerHeight - 150),
                      left: Math.max(12, Math.min(rect.right - 168, window.innerWidth - 180)),
                    }
              );
            }}
            className={`rencana-press grid h-9 w-9 shrink-0 place-items-center rounded-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]/75 hover:text-[var(--text-primary)] cursor-pointer ${
              wsMenu ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-default)]' : ''
            }`}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Search trigger */}
      <button
        type="button"
        onClick={() => {
          setCmdOpen(true);
          setMobileMenuOpen(false);
        }}
        className="rencana-press mb-2.5 flex items-center justify-between rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)]/80 px-3 py-2 text-xs text-[var(--text-secondary)] hover:border-[var(--text-muted)]/60 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
      >
        <span className="inline-flex items-center gap-2">
          <Search className="h-3.5 w-3.5" /> {t('nav.searchPlaceholder')}
        </span>
        <kbd className="font-mono-code rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] leading-none text-[var(--text-secondary)]">
          ⌘K
        </kbd>
      </button>

      <nav className="space-y-0.5">
        {[
          ['inbox', t('nav.inbox'), Inbox],
          ['project', t('nav.workItems'), Kanban],
          ...(canManageWorkspace
            ? [
                ['members', t('nav.members'), Users],
                ['agents', t('nav.agents'), Bot],
                ['settings', t('nav.settings'), Settings],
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
              className={`rencana-press flex w-full items-center gap-2.5 rounded-[13px] px-3 py-2 text-[13.5px] cursor-pointer ${
                on
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-default)]/80'
                  : 'text-[var(--text-body)] hover:bg-[var(--bg-muted)]/65 hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon
                className="h-[17px] w-[17px] shrink-0"
                style={{ color: on ? 'var(--accent-vibrant)' : 'var(--text-secondary)' }}
              />
              <span className="truncate">{label}</span>
              {key === 'inbox' && unreadCount > 0 && (
                <span className="tabular-nums ml-auto inline-flex min-w-[20px] items-center justify-center rounded-full bg-[var(--accent-primary)] px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="mt-5 flex items-center justify-between px-3 text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--text-secondary)]">
        <span>{t('nav.projects')}</span>
        {canManageWorkspace && (
          <button
            type="button"
            title="New project"
            aria-label="New project"
            onClick={() => {
              setNewProjOpen(true);
              setMobileMenuOpen(false);
            }}
            className="rencana-press grid h-6 w-6 place-items-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="mt-1 space-y-0.5 overflow-y-auto pr-0.5">
        {projects.map((p) => {
          const on = section === 'project' && projId === p.id;
          const isEditing = renamingProj?.id === p.id && renamingProj?.where === 'sidebar';
          return (
            <div
              key={p.id}
              className={`group flex min-h-[36px] w-full items-center gap-2 rounded-[13px] px-3 py-1.5 text-[13.5px] transition-colors duration-150 ${
                on
                  ? 'bg-[var(--bg-surface)] font-semibold text-[var(--text-primary)] shadow-2xs ring-1 ring-[var(--border-default)]/80'
                  : 'text-[var(--text-body)] hover:bg-[var(--bg-muted)]/65 hover:text-[var(--text-primary)]'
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
                  className="rencana-press h-3.5 w-3.5 shrink-0 rounded-[5px] ring-offset-1 hover:ring-2 hover:ring-[var(--text-muted)] cursor-pointer"
                />
              ) : (
                <span style={{ background: p.color || '#FF6B1A' }} className="h-3.5 w-3.5 shrink-0 rounded-[5px]" />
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
                      className={`rencana-press shrink-0 rounded-md p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer ${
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

      {/* Bottom Version, Theme & User Pill */}
      <div className="mt-auto space-y-2 pt-3">
        <div className="flex items-center justify-between gap-1 px-2 text-[11px] text-[var(--text-muted)]">
          <span className="font-mono-code">v{__APP_VERSION__}</span>
          <button
            type="button"
            title={isDark ? t('settings.themeLight') : t('settings.themeDark')}
            aria-label={isDark ? t('settings.themeLight') : t('settings.themeDark')}
            onClick={() => setIsDark((d) => !d)}
            className="rencana-press inline-flex h-6 items-center gap-1 rounded-full bg-[var(--bg-canvas)] px-2.5 text-[11px] font-medium text-[var(--text-secondary)] ring-1 ring-[var(--border-default)]/70 hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            {isDark ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
            <span>{isDark ? t('nav.light') : t('nav.dark')}</span>
          </button>
        </div>
        <div className="flex items-center justify-between rounded-[14px] bg-[var(--bg-muted)]/75 px-2.5 py-2 ring-1 ring-[var(--border-default)]/60">
          <div className="flex min-w-0 items-center gap-2.5">
            <Avatar name={user.name} avatarUrl={avatarUrlFor(user.id, user.avatarKey)} size={28} />
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-[var(--text-primary)]">{user.name}</div>
              <div className="truncate text-[10px] capitalize text-[var(--text-secondary)]">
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
            className={`rencana-press rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] cursor-pointer ${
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
      <aside className="hidden w-[232px] shrink-0 flex-col gap-1 py-0.5 md:flex">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileMenuOpen && (
        <div
          className="rencana-backdrop-enter fixed inset-0 z-50 flex bg-black/45 backdrop-blur-[1px] md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="rencana-drawer-left flex h-full w-[272px] max-w-[85vw] flex-col gap-1 bg-[var(--bg-canvas)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between px-1">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">Navigation</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="rencana-press grid h-8 w-8 place-items-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Rounded Surface (28px radius matching rencana.figcraft) */}
      <main className="rencana-shell-frame flex min-w-0 flex-1 flex-col overflow-hidden rounded-[22px] bg-[var(--bg-surface)] md:rounded-[28px]">
        {/* Mobile Top Bar */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 md:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileMenuOpen(true)}
            className="rencana-press inline-flex min-h-[40px] min-w-0 items-center gap-2 rounded-xl px-2 text-sm font-semibold text-[var(--text-primary)] active:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Menu className="h-5 w-5 shrink-0" />
            <span className="truncate">{currentWs?.name || 'Rencana'}</span>
          </button>
          <button
            type="button"
            aria-label="Search"
            onClick={() => setCmdOpen(true)}
            className="rencana-press grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[var(--bg-canvas)] text-[var(--text-secondary)] cursor-pointer"
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {inviteBanner && (
          <div className="rencana-callout-warning mx-4 mt-3 flex items-center justify-between rounded-xl px-3.5 py-2 text-xs font-medium">
            <span>{inviteBanner}</span>
            <button type="button" onClick={() => setInviteBanner(null)} className="ml-2 font-semibold underline-offset-2 hover:underline cursor-pointer">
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
        {section === 'members' && wsId && canManageWorkspace && (
          <MembersPage workspaceId={wsId} currentUserId={user.id} />
        )}
        {section === 'agents' && wsId && canManageWorkspace && <AgentsPage workspaceId={wsId} />}
        {section === 'settings' && canManageWorkspace && (
          <SettingsPage
            user={user}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            onChangeLocale={handleLocaleChange}
          />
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
            onOpenAgents={
              canManageWorkspace
                ? () => {
                    setSelectedIssueId(null);
                    setSection('agents');
                  }
                : undefined
            }
          />
        )}

        {section === 'project' && wsId && projId && !selectedIssueId && (
          <>
            {/* Project Header */}
            <header className="flex flex-wrap items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-2.5 sm:min-h-[60px] sm:gap-3 sm:px-6 sm:py-3">
              <div className="flex min-w-0 items-center gap-2 text-sm">
                <span
                  style={{ background: currentProj?.color || '#FF6B1A' }}
                  className="h-2.5 w-2.5 shrink-0 rounded-[4px]"
                />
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
                    className="group inline-flex max-w-[180px] items-center gap-1 text-[var(--text-secondary)] transition-colors duration-150 hover:text-[var(--text-primary)] cursor-pointer"
                  >
                    <span className="truncate">{currentProj?.name}</span>
                    <Pencil className="h-3 w-3 shrink-0 opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
                  </button>
                ) : (
                  <span className="max-w-[180px] truncate text-[var(--text-secondary)]">{currentProj?.name}</span>
                )}
                <span className="text-[var(--text-muted)]">/</span>
                <span className="shrink-0 font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
                  {t('nav.workItems')}
                </span>
                <span className="tabular-nums hidden rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] lg:inline-flex">
                  {issues.length}
                </span>
              </div>

              <div
                role="tablist"
                aria-label="Project view"
                className="flex items-center gap-0.5 rounded-full bg-[var(--bg-canvas)] p-1 ring-1 ring-[var(--border-default)]/50"
              >
                {([
                  ['kanban', t('view.kanban'), Kanban],
                  ['table', t('view.table'), Table2],
                  ['timeline', t('view.timeline'), GanttChart],
                  ['calendar', t('view.calendar'), Calendar],
                ] as const).map(([v, lbl, Icon]) => {
                  const on = activeView === v;
                  return (
                    <button
                      key={v}
                      role="tab"
                      aria-selected={on}
                      type="button"
                      title={lbl}
                      aria-label={lbl}
                      onClick={() => setActiveView(v)}
                      className={`rencana-press inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 text-xs cursor-pointer sm:px-3.5 ${
                        on
                          ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-primary-dark)] shadow-2xs ring-1 ring-[var(--border-default)]/70'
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
                  className={`relative inline-flex h-8 w-8 items-center justify-center rounded-full border bg-[var(--bg-surface)] text-xs transition-colors duration-150 sm:h-auto sm:w-auto sm:gap-1.5 sm:px-3 sm:py-1.5 ${
                    priorityFilter
                      ? 'border-[var(--accent-primary)]/70 bg-[var(--accent-primary)]/5 text-[var(--accent-primary-dark)]'
                      : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--text-muted)]/70'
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
                    <option value="">{t('header.allPriorities')}</option>
                    <option value="urgent">Urgent</option>
                    <option value="high">High</option>
                    <option value="medium">Medium</option>
                    <option value="low">Low</option>
                  </select>
                  {priorityFilter && (
                    <button
                      type="button"
                      aria-label={t('header.clearFilter')}
                      title={t('header.clearFilter')}
                      onClick={(e) => {
                        e.stopPropagation();
                        setPriorityFilter('');
                      }}
                      className="rencana-press hidden h-4 w-4 place-items-center rounded-full hover:bg-[var(--accent-primary)]/15 sm:grid cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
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
                  <span className="hidden sm:inline">{t('header.newWorkItem')}</span>
                  <span className="sm:hidden">{t('header.newShort')}</span>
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
          workspaceId={wsId}
          projectName={currentProj?.name || ''}
          states={states}
          members={members}
          defaultStateId={createDefaultState}
          onOpenAgents={
            canManageWorkspace
              ? () => {
                  setCreateIssueOpen(false);
                  setSection('agents');
                }
              : undefined
          }
          onCreate={async (payload) => {
            await api(`/api/workspaces/${wsId}/projects/${projId}/issues`, {
              method: 'POST',
              body: JSON.stringify(payload),
            });
            qc.invalidateQueries({ queryKey: ['issues', wsId, projId] });
          }}
        />
      )}

      <Modal open={newWsOpen} onClose={() => setNewWsOpen(false)} title={t('ws.createTitle')} widthClass="max-w-[440px]">
        <form onSubmit={createWorkspace} className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)]">{t('ws.createDesc')}</p>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">{t('ws.nameLabel')}</label>
            <input
              required
              value={wsName}
              onChange={(e) => {
                setWsName(e.target.value);
                setWsSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
              }}
              placeholder="Workspace name (e.g. Client Agency)"
              className="rencana-input w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">{t('ws.slugLabel')}</label>
            <input
              required
              value={wsSlug}
              onChange={(e) => setWsSlug(e.target.value)}
              placeholder="workspace-slug"
              className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">{t('ws.timezoneLabel')}</label>
            <TimezoneSelect value={wsTimezone} onChange={setWsTimezone} />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setNewWsOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" variant="primary">
              {t('ws.createBtn')}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={editWsOpen} onClose={() => setEditWsOpen(false)} title={t('ws.editTitle')} widthClass="max-w-[440px]">
        <form onSubmit={saveWorkspaceEdit} className="space-y-4">
          {editWsError && (
            <div role="alert" className="rencana-callout-danger rounded-xl px-3 py-2 text-xs font-medium">
              {editWsError}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">{t('ws.nameLabel')}</label>
            <input
              required
              maxLength={80}
              value={editWsName}
              onChange={(e) => setEditWsName(e.target.value)}
              placeholder="Workspace name"
              className="rencana-input w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">{t('ws.slugLabel')}</label>
            <input
              required
              maxLength={60}
              value={editWsSlug}
              onChange={(e) => setEditWsSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              placeholder="workspace-slug"
              className="rencana-input font-mono-code w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs outline-none"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-[var(--text-body)]">{t('ws.timezoneLabel')}</label>
            <TimezoneSelect value={editWsTimezone} onChange={setEditWsTimezone} />
          </div>
          <div className="flex flex-col-reverse gap-3 border-t border-[var(--border-subtle)] pt-3.5 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              className="justify-center px-2.5 text-xs text-red-600 hover:bg-red-500/10 hover:text-red-600 dark:text-red-400 sm:justify-start"
              onClick={() => {
                setEditWsOpen(false);
                setDeleteWsConfirm('');
                setDeleteWsError('');
                setDeleteWsOpen(true);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" /> {t('nav.deleteWorkspace')}
            </Button>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={() => setEditWsOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button type="submit" variant="primary" disabled={editWsSaving || !editWsName.trim() || !editWsSlug.trim()}>
                {editWsSaving ? t('common.saving') : t('ws.saveChanges')}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      <Modal open={deleteWsOpen} onClose={() => setDeleteWsOpen(false)} title={t('ws.deleteTitle')} widthClass="max-w-[440px]">
        <form onSubmit={confirmDeleteWorkspace} className="space-y-4">
          <div className="rencana-callout-danger rounded-[14px] px-3.5 py-3 text-xs leading-5">
            <strong>{currentWs?.name}</strong> — {t('ws.deleteWarn')}
          </div>
          {deleteWsError && (
            <div role="alert" className="rencana-callout-danger rounded-xl px-3 py-2 text-xs font-medium">
              {deleteWsError}
            </div>
          )}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-[var(--text-body)]">
              {t('ws.typeToConfirm')}:{' '}
              <span className="font-mono-code rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)]">
                {currentWs?.name}
              </span>
            </label>
            <input
              required
              autoFocus
              value={deleteWsConfirm}
              onChange={(e) => setDeleteWsConfirm(e.target.value)}
              placeholder={currentWs?.name || ''}
              className="rencana-input rencana-input-danger w-full rounded-[12px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm outline-none"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setDeleteWsOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={deleteWsBusy || deleteWsConfirm.trim() !== (currentWs?.name || '')}
            >
              {deleteWsBusy ? t('common.deleting') : t('ws.deleteTitle')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Floating Workspace Options Dropdown */}
      {wsMenu && currentWs && (
        <div
          style={{ top: wsMenu.top, left: wsMenu.left }}
          onClick={(e) => e.stopPropagation()}
          className="rencana-popover-down-right fixed z-50 w-44 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setEditWsName(currentWs.name || '');
              setEditWsSlug(currentWs.slug || '');
              setEditWsTimezone(currentWs.timezone || 'UTC');
              setEditWsError('');
              setEditWsOpen(true);
              setWsMenu(null);
              setMobileMenuOpen(false);
            }}
            className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <Pencil className="h-3.5 w-3.5" /> {t('nav.editWorkspace')}
          </button>
          {canCreateWorkspace && (
            <button
              type="button"
              onClick={() => {
                setNewWsOpen(true);
                setWsMenu(null);
                setMobileMenuOpen(false);
              }}
              className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> {t('nav.newWorkspace')}
            </button>
          )}
          <div className="my-1 h-px bg-[var(--border-subtle)]" />
          <button
            type="button"
            onClick={() => {
              setDeleteWsConfirm('');
              setDeleteWsError('');
              setDeleteWsOpen(true);
              setWsMenu(null);
              setMobileMenuOpen(false);
            }}
            className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-500/[0.06] dark:text-red-400 dark:hover:bg-red-500/[0.08] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> {t('nav.deleteWorkspace')}
          </button>
        </div>
      )}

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
          className="rencana-popover-up-right fixed z-50 w-44 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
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
            className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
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
            className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-500/[0.06] dark:text-red-400 dark:hover:bg-red-500/[0.08] cursor-pointer"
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
          className="rencana-popover-down-right fixed z-50 w-38 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              setRenameDraft(projMenu.name);
              setRenamingProj({ id: projMenu.id, where: 'sidebar' });
              setProjMenu(null);
            }}
            className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-[var(--text-body)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] cursor-pointer"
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
            className="rencana-press flex w-full items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs font-medium text-red-600 hover:bg-red-500/[0.06] dark:text-red-400 dark:hover:bg-red-500/[0.08] cursor-pointer"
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
          className="rencana-popover-down-left fixed z-50 w-[196px] rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3 shadow-xl"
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
                className={`rencana-press h-6 w-6 rounded-[7px] hover:scale-110 cursor-pointer ${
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

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3">
            <Button type="button" variant="secondary" className="py-1.5 text-xs" onClick={() => setIsDark((d) => !d)}>
              {isDark ? t('settings.themeLight') : t('settings.themeDark')}
            </Button>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={() => setProfileOpen(false)}>
                {t('common.close')}
              </Button>
              <Button type="submit" variant="primary" disabled={profileSaving || !profileName.trim()}>
                {profileSaving ? t('common.saving') : t('common.save')}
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
          isDark={isDark}
          onSelectIssue={(pid, iid) => {
            setActiveProjectId(pid);
            setSection('project');
            setSelectedIssueId(iid);
          }}
          onQuickAction={(action) => {
            if (action === 'new-issue' && projId) {
              setCreateDefaultState(undefined);
              setCreateIssueOpen(true);
            } else if (action === 'inbox') {
              setSection('inbox');
              setSelectedIssueId(null);
            } else if (action === 'kanban' || action === 'table' || action === 'timeline' || action === 'calendar') {
              setSection('project');
              setSelectedIssueId(null);
              setActiveView(action);
            } else if (action === 'theme') {
              setIsDark((d) => !d);
            }
          }}
        />
      )}
    </div>
  );
}
