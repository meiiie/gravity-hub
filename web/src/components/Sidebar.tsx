import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderPlus,
  ListFilter,
  Moon,
  PanelLeft,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import { formatRelativeTime } from '../domain/turn-grouping';
import type { ThemeMode } from '../hooks/useTheme';
import type { HubHealthResponse, ProjectGroup } from '../types';
import { StatusGlyph } from './StatusGlyph';

export function Sidebar({
  projects,
  health,
  activeSessionId,
  wsConnected,
  theme,
  defaultNewCwd,
  onToggleTheme,
  onToggleDesktopSidebar,
  onSelectSession,
  onCreateSession,
  onPinProject,
  onSync,
  onOpenCommandPalette,
  onOpenPairModal,
}: {
  projects: ProjectGroup[];
  health: HubHealthResponse | null;
  activeSessionId: string | null;
  wsConnected: boolean;
  theme: ThemeMode;
  defaultNewCwd: string | null;
  onToggleTheme: () => void;
  onToggleDesktopSidebar: () => void;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (cwd: string) => void;
  onPinProject: (path: string) => Promise<void>;
  onSync: () => Promise<void>;
  onOpenCommandPalette: () => void;
  onOpenPairModal: () => void;
}) {
  const [activeOnly, setActiveOnly] = useState(false);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinPath, setPinPath] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!hostMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (hostRef.current && !hostRef.current.contains(e.target as Node)) {
        setHostMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHostMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [hostMenuOpen]);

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
    if (!activeOnly) return projects;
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
  }, [projects, activeOnly]);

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
      {/* Official Antigravity Remote Control top bar */}
      <div className="flex h-11 shrink-0 items-center justify-between px-3">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[14px] font-semibold tracking-tight text-[var(--ink-primary)]">
            GravityHub
          </span>
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            title="Ẩn thanh bên"
            aria-label="Ẩn thanh bên"
            className="hidden md:inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <PanelLeft className="h-3.5 w-3.5" />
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

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Giao diện sáng (Paper)' : 'Giao diện tối (Obsidian)'}
          aria-label="Đổi giao diện sáng tối"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Primary action: + New Conversation */}
      <div className="px-2.5 pb-2">
        <button
          type="button"
          disabled={!defaultNewCwd}
          onClick={() => defaultNewCwd && onCreateSession(defaultNewCwd)}
          className="flex h-8 w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/45 px-2.5 text-[12.5px] font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)] disabled:opacity-40"
        >
          <Plus className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
          <span>New Conversation</span>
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

      {/* Projects section header (matches official Antigravity: Projects  ≡  📁+) */}
      <div className="flex items-center justify-between px-3 pt-2 pb-1.5 text-[11.5px] font-medium text-[var(--ink-muted)]">
        <span>Projects</span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setActiveOnly((v) => !v)}
            title={activeOnly ? 'Hiện tất cả phiên' : 'Chỉ hiện phiên đang chạy'}
            aria-pressed={activeOnly}
            className={`inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[11px] tabular-nums transition ${
              activeOnly
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <ListFilter className="h-3 w-3" />
            {counts.active > 0 && <span>{counts.active}</span>}
          </button>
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
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2">
        {visibleProjects.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12px] text-[var(--ink-muted)]">
            {activeOnly ? 'Hiện không có phiên nào đang chạy.' : 'Chưa có phiên nào.'}
          </div>
        ) : (
          visibleProjects.map((group) => {
            const isCollapsed = !!collapsed[group.key];
            return (
              <div key={group.key} className="space-y-0.5">
                <div className="group flex items-center gap-1 rounded-md px-1.5 py-1 text-[12.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                    }
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    <span className="truncate font-medium text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]">
                      {group.name}
                    </span>
                    {isCollapsed && (
                      <ChevronRight className="ml-auto h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
                    )}
                  </button>
                  {group.path && (
                    <button
                      type="button"
                      onClick={() => onCreateSession(group.path!)}
                      title={`Tạo phiên mới trong ${group.name}`}
                      aria-label={`Tạo phiên mới trong ${group.name}`}
                      className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-[var(--ink-muted)] transition sm:opacity-0 sm:group-hover:opacity-100 hover:bg-[var(--bg-active)] hover:text-[var(--ink-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <div className="space-y-0.5 pl-1">
                    {group.sessions.map((s) => {
                      const selected = s.id === activeSessionId;
                      const isActive =
                        s.status === 'running' ||
                        s.status === 'cancelling' ||
                        s.status === 'needs_approval' ||
                        s.status === 'error';
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => onSelectSession(s.id)}
                          className={`flex min-h-[36px] sm:min-h-[30px] w-full items-center gap-2 rounded-lg px-2.5 py-1 text-left text-[12.5px] transition ${
                            selected
                              ? 'border border-[var(--border-subtle)] bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                              : 'border border-transparent text-[var(--ink-body)]/85 hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <span className="min-w-0 flex-1 truncate">{s.title}</span>
                          {isActive ? (
                            <StatusGlyph status={s.status} />
                          ) : (
                            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                              {formatRelativeTime(s.updatedAt)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Bottom: Pair Mobile QR + Official Host Device Pill (`● desktop-... ▾`) */}
      <div className="shrink-0 border-t border-[var(--border-subtle)] p-2 space-y-1.5">
        <button
          type="button"
          onClick={onOpenPairModal}
          aria-label="Kết nối điện thoại"
          className="flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-[12.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
          <span>Kết nối điện thoại (QR)</span>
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
            <div className="absolute inset-x-0 bottom-full mb-1.5 z-40 rounded-xl bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-popover)] text-[12px] space-y-2">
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
              <button
                type="button"
                onClick={() => {
                  setHostMenuOpen(false);
                  void handleSyncClick();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-hover)]/60 py-1.5 text-[11.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3 w-3" />
                <span>Đồng bộ ngay</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
