import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { ViewType } from '@rencana/shared';
import {
  Bot,
  Calendar,
  Filter,
  GanttChart,
  Inbox,
  Kanban,
  LogOut,
  Pencil,
  Plus,
  Search,
  Settings,
  Table2,
  Users,
} from 'lucide-react';
import { api } from './lib/api';
import { Avatar, Button, Modal } from './components/ui';
import { LoginFlow, SetupWizard } from './components/AuthScreens';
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

  const wsQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api<{ workspaces: any[] }>('/api/workspaces'),
    enabled: Boolean(user),
  });

  const workspaces = wsQuery.data?.workspaces || [];
  const currentWs = workspaces.find((w) => w.id === activeWorkspaceId) || workspaces[0];
  const wsId = currentWs?.id || '';

  useEffect(() => {
    if (wsId) localStorage.setItem('rencana_ws', wsId);
  }, [wsId]);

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
    return <LoginFlow onAuthenticated={() => qc.invalidateQueries({ queryKey: ['me'] })} />;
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

  return (
    <div className="flex h-screen w-screen gap-3 overflow-hidden bg-[var(--bg-canvas)] p-3">
      {/* Left Sidebar (228px, Warm Stone) */}
      <aside className="hidden w-[228px] shrink-0 flex-col gap-1 py-1 md:flex">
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
            }}
            className="min-w-0 flex-1 truncate bg-transparent text-sm font-semibold text-[var(--text-primary)] outline-none cursor-pointer"
          >
            {workspaces.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
            <option value="__new__">+ New Workspace...</option>
          </select>
        </div>

        {/* Search trigger */}
        <button
          type="button"
          onClick={() => setCmdOpen(true)}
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
            ['members', 'Members', Users],
            ['agents', 'Agents', Bot],
            ['settings', 'Settings', Settings],
          ].map(([key, label, Icon]: any) => {
            const on = section === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setSection(key);
                  setSelectedIssueId(null);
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
          <button
            type="button"
            aria-label="New project"
            onClick={() => setNewProjOpen(true)}
            className="rounded-md p-0.5 hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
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
                <span style={{ background: p.color || '#FF6B1A' }} className="h-4 w-4 shrink-0 rounded-[6px]" />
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
                      }}
                      title={p.name}
                      className="min-w-0 flex-1 truncate text-left cursor-pointer"
                    >
                      {p.name}
                    </button>
                    <button
                      type="button"
                      title="Rename project"
                      aria-label={`Rename ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRenameDraft(p.name);
                        setRenamingProj({ id: p.id, where: 'sidebar' });
                      }}
                      className="shrink-0 rounded-md p-1 text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] transition cursor-pointer"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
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
              <Avatar name={user.name} size={26} />
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold">{user.name}</div>
                <div className="truncate text-[10px] text-[var(--text-secondary)]">
                  {user.isInstanceAdmin ? 'Admin' : 'Member'}
                </div>
              </div>
            </div>
            <button
              type="button"
              title="Sign out"
              onClick={async () => {
                await api('/api/auth/logout', { method: 'POST' });
                qc.invalidateQueries({ queryKey: ['me'] });
              }}
              className="p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Rounded Surface (28px radius matching rencana.figcraft) */}
      <main className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-[28px] bg-[var(--bg-surface)]">
        {section === 'inbox' && wsId && <InboxPage workspaceId={wsId} />}
        {section === 'members' && wsId && <MembersPage workspaceId={wsId} />}
        {section === 'agents' && wsId && <AgentsPage workspaceId={wsId} />}
        {section === 'settings' && (
          <SettingsPage user={user} isDark={isDark} onToggleTheme={() => setIsDark((d) => !d)} />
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
            <header className="flex flex-wrap items-center gap-3 px-6 py-3">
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
                ) : (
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
                      onClick={() => setActiveView(v)}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs transition cursor-pointer ${
                        on
                          ? 'bg-[var(--bg-surface)] font-semibold text-[var(--accent-primary-dark)] shadow-xs'
                          : 'text-[var(--text-body)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      <Icon
                        className="h-3.5 w-3.5"
                        style={{ color: on ? 'var(--accent-vibrant)' : 'var(--text-secondary)' }}
                      />
                      {lbl}
                    </button>
                  );
                })}
              </div>

              <div className="ml-auto flex items-center gap-2">
                <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs">
                  <Filter className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <select
                    aria-label="Filter by priority"
                    value={priorityFilter}
                    onChange={(e) => setPriorityFilter(e.target.value)}
                    className="bg-transparent outline-none cursor-pointer"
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
                  onClick={() => {
                    setCreateDefaultState(undefined);
                    setCreateIssueOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" /> Work item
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
