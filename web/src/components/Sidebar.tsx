import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  FolderPlus,
  ListFilter,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useDismissible } from '../hooks/useDismissible';
import type { HubHealthResponse, ProjectGroup } from '../types';
import { BrandMark } from './BrandMark';
import { HostStatusFooter } from './sidebar/HostStatusFooter';
import { ProjectGroupRow } from './sidebar/ProjectGroupRow';

export type MainViewKind = 'new' | 'session' | 'customizations';

export function Sidebar({
  projects,
  health,
  activeView,
  activeSessionId,
  wsConnected,
  canGoBack,
  canGoForward,
  onGoBack,
  onGoForward,
  onToggleDesktopSidebar,
  onOpenNewConversation,
  onOpenCustomizations,
  onSelectSession,
  onPrefetchSession,
  onPinProject,
  onUnpinProject,
  onSync,
  onOpenCommandPalette,
  onOpenSettings,
  onOpenPairModal,
}: {
  projects: ProjectGroup[];
  health: HubHealthResponse | null;
  activeView: MainViewKind;
  activeSessionId: string | null;
  wsConnected: boolean;
  canGoBack: boolean;
  canGoForward: boolean;
  onGoBack: () => void;
  onGoForward: () => void;
  onToggleDesktopSidebar: () => void;
  onOpenNewConversation: (projectKey?: string) => void;
  onOpenCustomizations: () => void;
  onSelectSession: (sessionId: string) => void;
  onPrefetchSession?: (sessionId: string) => void;
  onPinProject: (path: string) => Promise<void>;
  onUnpinProject: (key: string) => Promise<void>;
  onSync: () => Promise<void>;
  onOpenCommandPalette: () => void;
  onOpenSettings: () => void;
  onOpenPairModal: () => void;
}) {
  const [filterMode, setFilterMode] = useState<'app' | 'all' | 'active' | 'cli'>('app');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinPath, setPinPath] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [openProjectMenu, setOpenProjectMenu] = useState<string | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);
  const prefetchTimerRef = useRef<number | null>(null);

  const closeFilterMenu = useCallback(() => setFilterMenuOpen(false), []);
  useDismissible(filterMenuOpen, closeFilterMenu, filterRef);

  useEffect(() => {
    if (!openProjectMenu) return;
    const onDoc = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('[data-project-menu]')) {
        setOpenProjectMenu(null);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenProjectMenu(null);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [openProjectMenu]);

  const schedulePrefetch = useCallback(
    (sessionId: string) => {
      if (!onPrefetchSession || sessionId === activeSessionId) return;
      if (prefetchTimerRef.current !== null) window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = window.setTimeout(() => {
        prefetchTimerRef.current = null;
        onPrefetchSession(sessionId);
      }, 85);
    },
    [onPrefetchSession, activeSessionId]
  );

  const cancelPrefetch = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  }, []);

  const counts = useMemo(() => {
    let total = 0;
    let active = 0;
    for (const g of projects) {
      total += g.sessions.length;
      active += g.sessions.filter(
        (s) => s.status === 'running' || s.status === 'needs_approval' || s.status === 'cancelling'
      ).length;
    }
    return { total, active };
  }, [projects]);

  const visibleProjects = useMemo(() => {
    if (filterMode === 'all') return projects;
    if (filterMode === 'active') {
      return projects
        .map((g) => ({
          ...g,
          sessions: g.sessions.filter(
            (s) =>
              s.status === 'running' ||
              s.status === 'needs_approval' ||
              s.status === 'cancelling'
          ),
        }))
        .filter((g) => g.sessions.length > 0);
    }
    if (filterMode === 'app') {
      return projects
        .map((g) => ({
          ...g,
          sessions: g.sessions.filter(
            (s) => s.origin === 'antigravity_app' || s.origin === 'antigravity_acp'
          ),
        }))
        .filter((g) => g.sessions.length > 0 || g.name === 'CLI Project');
    }
    return projects
      .map((g) => ({
        ...g,
        sessions: g.sessions.filter((s) => s.origin === 'antigravity_cli'),
      }))
      .filter((g) => g.sessions.length > 0);
  }, [projects, filterMode]);

  const handleSyncClick = async () => {
    setSyncing(true);
    try {
      await onSync();
    } finally {
      window.setTimeout(() => setSyncing(false), 350);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPath.trim()) return;
    await onPinProject(pinPath.trim());
    setPinPath('');
    setShowPinForm(false);
  };

  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-[var(--ink-primary)] select-none">
      <div className="flex h-11 shrink-0 items-center justify-between px-3">
        <div className="flex items-center gap-1 min-w-0">
          <button
            type="button"
            onClick={() => onOpenNewConversation()}
            title="GravityHub Home"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
          >
            <BrandMark size={18} />
          </button>
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            title="Ẩn thanh bên (Ctrl+B)"
            aria-label="Ẩn thanh bên"
            className="hidden md:inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <PanelLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGoBack}
            onClick={onGoBack}
            title="Quay lại"
            aria-label="Quay lại"
            className="hidden md:inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={onGoForward}
            title="Đi tiếp"
            aria-label="Đi tiếp"
            className="hidden md:inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Tìm nhanh (Ctrl+K)"
            aria-label="Tìm nhanh"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
        </div>

        <span className="text-[11px] font-medium tracking-tight text-[var(--ink-muted)]">
          GravityHub
        </span>
      </div>

      <div className="px-2.5 pb-1.5 space-y-1">
        <button
          type="button"
          onClick={() => onOpenNewConversation()}
          className={`flex h-8 w-full items-center gap-2 rounded-lg border px-2.5 text-[12.5px] font-medium transition ${
            activeView === 'new'
              ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
              : 'border-[var(--border-subtle)] bg-[var(--bg-hover)]/45 text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Plus className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
          <span>New Conversation</span>
        </button>

        <button
          type="button"
          onClick={onOpenCustomizations}
          className={`flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[12.5px] transition ${
            activeView === 'customizations'
              ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
          <span>Customizations</span>
        </button>
      </div>

      {showPinForm && (
        <form
          onSubmit={handlePinSubmit}
          className="mx-2.5 mb-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-2 space-y-2"
        >
          <input
            type="text"
            value={pinPath}
            onChange={(e) => setPinPath(e.target.value)}
            placeholder="E:\Sach\Test\conmeo"
            autoFocus
            className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowPinForm(false)}
              className="rounded-md px-2 py-1 text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-md bg-[var(--cta-fill)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
            >
              Thêm
            </button>
          </div>
        </form>
      )}

      <div className="flex items-center justify-between px-3 pt-2 pb-1 text-[11.5px] font-medium text-[var(--ink-muted)]">
        <span>Projects</span>
        <div className="flex items-center gap-0.5">
          <div ref={filterRef} className="relative">
            <button
              type="button"
              onClick={() => setFilterMenuOpen((v) => !v)}
              title="Lọc nguồn phiên (Antigravity / Tất cả / Đang chạy / CLI)"
              aria-expanded={filterMenuOpen}
              className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] tabular-nums transition ${
                filterMode !== 'app'
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <ListFilter className="h-3 w-3" />
              {filterMode === 'all' && <span>All</span>}
              {filterMode === 'cli' && <span>CLI</span>}
              {filterMode === 'active' && <span>{counts.active}</span>}
            </button>

            {filterMenuOpen && (
              <div className="gh-popover-in absolute right-0 top-full mt-1 z-30 w-44 rounded-xl bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-popover)] text-[12px]">
                {(
                  [
                    ['app', 'Antigravity (Mặc định)'],
                    ['all', 'Tất cả (App + CLI)'],
                    ['active', `Đang chạy (${counts.active})`],
                    ['cli', 'CLI History'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setFilterMode(id);
                      closeFilterMenu();
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition ${
                      filterMode === id
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span>{label}</span>
                    {filterMode === id && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--ink-primary)]" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowPinForm((v) => !v)}
            title="Ghim thư mục dự án"
            aria-label="Ghim thư mục dự án"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => void handleSyncClick()}
            title="Đồng bộ ngay"
            aria-label="Đồng bộ danh sách phiên"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2.5">
        {visibleProjects.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12px] text-[var(--ink-muted)]">
            {filterMode === 'active' ? 'Hiện không có phiên nào đang chạy.' : 'Chưa có phiên nào.'}
          </div>
        ) : (
          visibleProjects.map((group) => (
            <ProjectGroupRow
              key={group.key}
              group={group}
              isCollapsed={Boolean(collapsed[group.key])}
              menuOpen={openProjectMenu === group.key}
              activeViewIsSession={activeView === 'session'}
              activeSessionId={activeSessionId}
              onToggleCollapse={() =>
                setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
              }
              onToggleMenu={() =>
                setOpenProjectMenu((cur) => (cur === group.key ? null : group.key))
              }
              onCloseMenu={() => setOpenProjectMenu(null)}
              onOpenNewConversation={onOpenNewConversation}
              onUnpinProject={onUnpinProject}
              onSelectSession={onSelectSession}
              onSchedulePrefetch={schedulePrefetch}
              onCancelPrefetch={cancelPrefetch}
              onPrefetchImmediate={onPrefetchSession}
            />
          ))
        )}
      </div>

      <HostStatusFooter
        health={health}
        wsConnected={wsConnected}
        totalSessions={counts.total}
        activeSessions={counts.active}
        onOpenSettings={onOpenSettings}
        onOpenPairModal={onOpenPairModal}
        onSync={() => void handleSyncClick()}
      />
    </div>
  );
}
