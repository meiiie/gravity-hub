import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Copy,
  Folder,
  FolderPlus,
  ListFilter,
  MoreVertical,
  PanelLeft,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Terminal,
  Trash2,
} from 'lucide-react';
import { formatRelativeTime } from '../domain/turn-grouping';
import type { HubHealthResponse, ProjectGroup } from '../types';
import { BrandMark } from './BrandMark';
import { StatusGlyph } from './StatusGlyph';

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
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const [openProjectMenu, setOpenProjectMenu] = useState<string | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);
  const prefetchTimerRef = useRef<number | null>(null);

  const schedulePrefetch = (sessionId: string) => {
    if (!onPrefetchSession || sessionId === activeSessionId) return;
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
    }
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null;
      onPrefetchSession(sessionId);
    }, 85);
  };

  const cancelPrefetch = () => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current);
      prefetchTimerRef.current = null;
    }
  };

  useEffect(() => {
    if (!hostMenuOpen && !openProjectMenu && !filterMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (hostRef.current && !hostRef.current.contains(e.target as Node)) {
        setHostMenuOpen(false);
      }
      if (filterRef.current && !filterRef.current.contains(e.target as Node)) {
        setFilterMenuOpen(false);
      }
      if (openProjectMenu) {
        const target = e.target as HTMLElement | null;
        if (!target?.closest('[data-project-menu]')) {
          setOpenProjectMenu(null);
        }
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setHostMenuOpen(false);
        setOpenProjectMenu(null);
        setFilterMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [hostMenuOpen, openProjectMenu, filterMenuOpen]);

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

  const hostLabel = health?.hostname || 'gravity-host';

  return (
    <div className="flex h-full flex-col bg-[var(--bg-sidebar)] text-[var(--ink-primary)] select-none">
      {/* Official Antigravity Top Bar: Brand · Toggle · Back/Forward · Search */}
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

      {/* Primary Navigation: + New Conversation & Customizations */}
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

      {/* Inline Pin Folder form */}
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

      {/* Projects Section Header */}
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
                      setFilterMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left transition ${
                      filterMode === id
                        ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span>{label}</span>
                    {filterMode === id && <span className="h-1.5 w-1.5 rounded-full bg-[var(--ink-primary)]" />}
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
            onClick={handleSyncClick}
            title="Đồng bộ ngay"
            aria-label="Đồng bộ danh sách phiên"
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <RefreshCw className={`h-3 w-3 ${syncing ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Projects & Sessions Tree */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2.5">
        {visibleProjects.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12px] text-[var(--ink-muted)]">
            {filterMode === 'active' ? 'Hiện không có phiên nào đang chạy.' : 'Chưa có phiên nào.'}
          </div>
        ) : (
          visibleProjects.map((group) => {
            const isCollapsed = !!collapsed[group.key];
            const menuOpen = openProjectMenu === group.key;
            return (
              <div key={group.key} className="space-y-0.5">
                {/* Quiet project row matching Official Antigravity (no heavy hover box) */}
                <div
                  data-project-menu
                  className="group relative flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[12.5px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-secondary)]"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                    }
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    <span className="truncate font-normal text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]">
                      {group.name}
                    </span>
                    {isCollapsed && (
                      <ChevronRight className="ml-auto h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
                    )}
                  </button>

                  {group.path && (
                    <div className="flex shrink-0 items-center gap-0.5 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => setOpenProjectMenu(menuOpen ? null : group.key)}
                        aria-label={`Tùy chọn ${group.name}`}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <MoreVertical className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenNewConversation(group.key)}
                        title={`Tạo phiên mới trong ${group.name}`}
                        aria-label={`Tạo phiên mới trong ${group.name}`}
                        className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {menuOpen && group.path && (
                    <div className="gh-popover-in absolute right-1 top-full mt-1 z-30 w-44 rounded-xl bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-popover)] text-[12px]">
                      <button
                        type="button"
                        onClick={() => {
                          setOpenProjectMenu(null);
                          onOpenNewConversation(group.key);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Plus className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                        <span>New Conversation</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard?.writeText(group.path!);
                          setOpenProjectMenu(null);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <Copy className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                        <span>Copy folder path</span>
                      </button>
                      {group.sessions.length === 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpenProjectMenu(null);
                            void onUnpinProject(group.key);
                          }}
                          className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Bỏ ghim dự án</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {!isCollapsed && (
                  <div className="space-y-0.5">
                    {group.sessions.length === 0 ? (
                      <button
                        type="button"
                        onClick={() => onOpenNewConversation(group.key)}
                        className="w-full rounded-lg pl-7 pr-2.5 py-1.5 text-left text-[12px] text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)]"
                      >
                        No conversations yet
                      </button>
                    ) : (
                      group.sessions.map((s) => {
                        const selected = activeView === 'session' && s.id === activeSessionId;
                        const isActive =
                          s.status === 'running' ||
                          s.status === 'cancelling' ||
                          s.status === 'needs_approval' ||
                          s.status === 'error';
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onPointerEnter={() => schedulePrefetch(s.id)}
                            onPointerLeave={cancelPrefetch}
                            onPointerDown={() => onPrefetchSession?.(s.id)}
                            onClick={() => onSelectSession(s.id)}
                            className={`flex min-h-[34px] sm:min-h-[30px] w-full items-center gap-2 rounded-lg pl-[calc(1.75rem-1px)] pr-2.5 py-1 text-left text-[12.5px] transition ${
                              selected
                                ? 'border border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                                : 'border border-transparent text-[var(--ink-body)]/90 hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            <span className="min-w-0 flex-1 truncate">{s.title}</span>
                            {isActive ? (
                              <StatusGlyph status={s.status} />
                            ) : s.hasBackgroundTasks ? (
                              <span
                                title="Tác vụ nền đang chạy"
                                className="inline-flex shrink-0 items-center text-[var(--ink-muted)]"
                              >
                                <Terminal className="h-3 w-3" />
                              </span>
                            ) : (
                              <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                                {formatRelativeTime(s.updatedAt)}
                              </span>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bottom Footer: Settings + Official Host Device Pill (`● desktop-pllo4hg ▾`) */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-2 space-y-1.5">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings"
          className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <Settings className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
          <span>Settings</span>
        </button>

        <div ref={hostRef} className="relative">
          <button
            type="button"
            onClick={() => setHostMenuOpen((v) => !v)}
            className="flex h-9 w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-composer)] px-2.5 text-left text-[12px] transition hover:border-[var(--border-strong)]"
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                wsConnected ? 'bg-[var(--status-success)]' : 'bg-[var(--status-error)]'
              }`}
            />
            <span className="min-w-0 flex-1 truncate font-medium text-[var(--ink-primary)]">
              {hostLabel}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
          </button>

          {hostMenuOpen && (
            <div className="gh-popover-in absolute inset-x-0 bottom-full mb-1.5 z-40 rounded-xl bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-popover)] text-[12px] space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--ink-primary)]">{hostLabel}</span>
                <span className="font-mono text-[10.5px] text-[var(--status-success)]">
                  {wsConnected ? 'Online' : 'Reconnecting'}
                </span>
              </div>
              <div className="space-y-1 text-[11.5px] text-[var(--ink-muted)] tabular-nums">
                <div className="flex justify-between">
                  <span>Engine</span>
                  <span className="font-mono text-[var(--ink-secondary)]">
                    agy {health?.agyVersion ?? '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Phiên quản lý</span>
                  <span className="font-mono text-[var(--ink-secondary)]">
                    {counts.total} ({counts.active} chạy)
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setHostMenuOpen(false);
                    onOpenPairModal();
                  }}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <QrCode className="h-3 w-3" />
                  <span>Mã QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHostMenuOpen(false);
                    void handleSyncClick();
                  }}
                  className="flex items-center justify-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>Đồng bộ</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
