import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderPlus,
  Moon,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Sun,
} from 'lucide-react';
import { formatRelativeTime, projectMonogram } from '../domain/turn-grouping';
import type { ThemeMode } from '../hooks/useTheme';
import type { HubHealthResponse, ProjectGroup } from '../types';
import { StatusGlyph } from './StatusGlyph';

type FilterTab = 'all' | 'active';

export function Sidebar({
  projects,
  health,
  activeSessionId,
  wsConnected,
  theme,
  onToggleTheme,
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
  onToggleTheme: () => void;
  onSelectSession: (sessionId: string) => void;
  onCreateSession: (cwd: string) => void;
  onPinProject: (path: string) => Promise<void>;
  onSync: () => Promise<void>;
  onOpenCommandPalette: () => void;
  onOpenPairModal: () => void;
}) {
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [showPinForm, setShowPinForm] = useState(false);
  const [pinPath, setPinPath] = useState('');
  const [syncing, setSyncing] = useState(false);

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

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects
      .map((g) => {
        const sessions = g.sessions.filter((s) => {
          if (filterTab === 'active') {
            const isActive =
              s.status === 'running' ||
              s.status === 'needs_approval' ||
              s.status === 'cancelling';
            if (!isActive) return false;
          }
          if (!q) return true;
          return (
            s.title.toLowerCase().includes(q) ||
            s.preview.toLowerCase().includes(q) ||
            g.name.toLowerCase().includes(q)
          );
        });
        return { ...g, sessions };
      })
      .filter((g) => {
        if (filterTab === 'active') return g.sessions.length > 0;
        if (!q) return true;
        return g.sessions.length > 0 || g.name.toLowerCase().includes(q);
      });
  }, [projects, filterTab, searchQuery]);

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
      {/* Brand header */}
      <div className="flex h-12 shrink-0 items-center justify-between px-3 border-b border-[var(--border-subtle)]">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--cta-fill)] text-[11px] font-bold tracking-tight text-[var(--cta-ink)]">
            G
          </span>
          <span className="truncate text-[13.5px] font-semibold tracking-tight">GravityHub</span>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onOpenPairModal}
            title="Kết nối điện thoại (QR)"
            aria-label="Kết nối điện thoại"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <QrCode className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onToggleTheme}
            title={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            aria-label="Đổi giao diện sáng tối"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setShowPinForm((v) => !v)}
            title="Ghim thư mục dự án"
            aria-label="Ghim thư mục dự án"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Inline Pin Folder form */}
      {showPinForm && (
        <form
          onSubmit={handlePinSubmit}
          className="border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 p-2.5 space-y-2"
        >
          <input
            type="text"
            value={pinPath}
            onChange={(e) => setPinPath(e.target.value)}
            placeholder="E:\Sach\Test\conmeo"
            autoFocus
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowPinForm(false)}
              className="rounded-md px-2.5 py-1 text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Hủy
            </button>
            <button
              type="submit"
              className="rounded-md bg-[var(--cta-fill)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
            >
              Thêm dự án
            </button>
          </div>
        </form>
      )}

      {/* Search + Command Palette trigger */}
      <div className="px-2.5 pt-2.5 pb-2 space-y-2">
        <div className="flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 transition focus-within:border-[var(--border-focus)]">
          <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm dự án, phiên..."
            className="w-full min-w-0 bg-transparent text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Mở bảng lệnh nhanh (Ctrl+K)"
            className="hidden sm:inline-flex shrink-0 items-center rounded border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            Ctrl K
          </button>
        </div>

        {/* Segmented filter tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-[var(--bg-hover)]/70 p-0.5 text-[12px]">
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1 font-medium transition ${
              filterTab === 'all'
                ? 'bg-[var(--bg-canvas)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <span>Tất cả</span>
            <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
              {counts.total}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('active')}
            className={`flex items-center justify-center gap-1.5 rounded-md py-1 font-medium transition ${
              filterTab === 'active'
                ? 'bg-[var(--bg-canvas)] text-[var(--ink-primary)] shadow-xs'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {counts.active > 0 && (
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-working-accent)]" />
            )}
            <span>Đang chạy</span>
            <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
              {counts.active}
            </span>
          </button>
        </div>
      </div>

      {/* Projects & Sessions list */}
      <div className="flex-1 overflow-y-auto px-2 pb-3 space-y-2.5">
        {filteredProjects.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12.5px] text-[var(--ink-muted)]">
            {filterTab === 'active'
              ? 'Hiện không có phiên nào đang chạy.'
              : 'Không tìm thấy phiên phù hợp.'}
          </div>
        ) : (
          filteredProjects.map((group) => {
            const isCollapsed = !!collapsed[group.key];
            return (
              <div key={group.key} className="space-y-0.5">
                <div className="group flex items-center gap-1 rounded-lg px-1.5 py-1 text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((prev) => ({ ...prev, [group.key]: !prev[group.key] }))
                    }
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] font-mono text-[10px] font-semibold text-[var(--ink-secondary)]">
                      {projectMonogram(group.name)}
                    </span>
                    <span className="truncate text-[var(--ink-primary)]">{group.name}</span>
                    <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                      {group.sessions.length}
                    </span>
                    {isCollapsed ? (
                      <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : (
                      <ChevronDown className="ml-auto h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-0 group-hover:opacity-100 transition-opacity" />
                    )}
                  </button>
                  {group.path && (
                    <button
                      type="button"
                      onClick={() => onCreateSession(group.path!)}
                      title={`Tạo phiên mới trong ${group.name}`}
                      aria-label={`Tạo phiên mới trong ${group.name}`}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] transition sm:opacity-0 sm:group-hover:opacity-100 hover:bg-[var(--bg-active)] hover:text-[var(--ink-primary)]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                {!isCollapsed && (
                  <div className="pl-2 space-y-0.5">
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
                          className={`flex min-h-[38px] sm:min-h-[31px] w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition ${
                            selected
                              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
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

      {/* Footer live status bar */}
      <div className="flex h-10 shrink-0 items-center justify-between border-t border-[var(--border-subtle)] px-3 text-[11.5px] text-[var(--ink-muted)]">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              wsConnected ? 'bg-[var(--status-success)]' : 'bg-[var(--status-error)]'
            }`}
          />
          <span className="truncate">
            {wsConnected ? 'Đồng bộ trực tiếp' : 'Đang nối lại...'}
          </span>
          {health?.agyVersion && (
            <span className="hidden sm:inline font-mono text-[10.5px] opacity-80">
              · agy {health.agyVersion}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleSyncClick}
          title="Đồng bộ ngay"
          aria-label="Đồng bộ danh sách phiên"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}
