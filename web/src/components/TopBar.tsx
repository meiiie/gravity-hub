import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Copy,
  Download,
  FileDiff,
  Moon,
  MoreVertical,
  PanelLeft,
  PanelRight,
  QrCode,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import type { ThemeMode } from '../hooks/useTheme';
import type { SessionSummary } from '../types';
import type { MainViewKind } from './Sidebar';
import { StatusGlyph } from './StatusGlyph';

export function TopBar({
  activeView,
  summary,
  changedFilesCount,
  scrolled = false,
  progressBarRef,
  sidebarVisible,
  inspectorOpen,
  inspectorTab,
  theme,
  onToggleTheme,
  onToggleDesktopSidebar,
  onBackToMobileInbox,
  onOpenChangesPanel,
  onToggleInspector,
  onExportMarkdown,
  onSync,
  onOpenPairModal,
  onOpenSettings,
}: {
  activeView: MainViewKind;
  summary: SessionSummary | null;
  changedFilesCount: number;
  scrolled?: boolean;
  progressBarRef?: React.RefObject<HTMLDivElement | null>;
  sidebarVisible: boolean;
  inspectorOpen: boolean;
  inspectorTab: 'info' | 'changes';
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToggleDesktopSidebar: () => void;
  onBackToMobileInbox: () => void;
  onOpenChangesPanel: () => void;
  onToggleInspector: () => void;
  onExportMarkdown: () => void;
  onSync: () => void;
  onOpenPairModal: () => void;
  onOpenSettings: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const copyPath = () => {
    if (!summary?.projectPath) return;
    void navigator.clipboard?.writeText(summary.projectPath).then(() => {
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1400);
    });
  };

  const isCalmWelcome = activeView === 'new';

  return (
    <header
      className={`relative z-10 flex h-12 shrink-0 items-center gap-2 px-3 sm:px-4 transition-shadow duration-200 ${
        isCalmWelcome
          ? 'bg-transparent border-b border-transparent'
          : scrolled
            ? 'border-b border-[var(--border-strong)]/70 bg-[var(--bg-canvas)]/92 backdrop-blur-md shadow-[0_6px_18px_-12px_rgba(0,0,0,0.55)]'
            : 'border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/92 backdrop-blur-md'
      }`}
    >
      {/* Mobile back button */}
      <button
        type="button"
        onClick={onBackToMobileInbox}
        aria-label="Quay lại danh sách dự án"
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] md:hidden"
      >
        <ChevronLeft className="h-5 w-5" />
      </button>

      {/* Desktop sidebar toggle when collapsed */}
      {!sidebarVisible && (
        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          title="Hiện thanh bên (Ctrl+B)"
          aria-label="Hiện thanh bên"
          className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <PanelLeft className="h-4 w-4" />
        </button>
      )}

      {/* Breadcrumb */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {activeView === 'session' && summary ? (
          <>
            <StatusGlyph status={summary.status} />
            <span className="hidden sm:inline shrink-0 text-[12.5px] text-[var(--ink-muted)]">
              {summary.projectName}
            </span>
            <span className="hidden sm:inline text-[var(--ink-muted)] opacity-50">/</span>
            <h1 className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
              {summary.title}
            </h1>
          </>
        ) : activeView === 'customizations' ? (
          <span className="text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
            Customizations
          </span>
        ) : (
          <span className="text-[13px] font-medium text-[var(--ink-muted)] md:hidden">
            New Conversation
          </span>
        )}
      </div>

      {/* Right Action Row (matches Official Antigravity Remote Control header) */}
      <div className="flex shrink-0 items-center gap-1">
        {activeView === 'session' && summary && (
          <>
            <button
              type="button"
              onClick={onOpenChangesPanel}
              title="Xem thay đổi tệp trong phiên"
              aria-label="Xem thay đổi tệp trong phiên"
              className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-mono tabular-nums transition ${
                inspectorOpen && inspectorTab === 'changes'
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <FileDiff className="h-3.5 w-3.5" />
              {changedFilesCount > 0 && <span>{changedFilesCount}</span>}
            </button>

            <button
              type="button"
              onClick={onToggleInspector}
              title={inspectorOpen ? 'Đóng bảng chi tiết' : 'Mở bảng chi tiết phiên (Ctrl+.)'}
              aria-label="Bật tắt bảng chi tiết phiên"
              className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition ${
                inspectorOpen && inspectorTab === 'info'
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Giao diện sáng (Paper)' : 'Giao diện tối (Obsidian)'}
          aria-label="Đổi giao diện sáng tối"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        {/* Overflow Menu (⋮) */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Tùy chọn phiên"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="gh-popover-in absolute right-0 top-full mt-1.5 z-40 w-52 rounded-xl bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] text-[12.5px]">
              {summary?.projectPath && (
                <button
                  type="button"
                  onClick={() => {
                    copyPath();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  {copiedPath ? (
                    <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  )}
                  <span>Copy workspace path</span>
                </button>
              )}

              {summary && (
                <button
                  type="button"
                  onClick={() => {
                    onExportMarkdown();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>Export Markdown (.md)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onSync();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>Sync Antigravity now</span>
              </button>

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              <button
                type="button"
                onClick={() => {
                  onOpenPairModal();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <QrCode className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>Kết nối điện thoại (QR)</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onOpenSettings();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <Settings className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>Settings</span>
              </button>
            </div>
          )}
        </div>
      </div>
      {activeView === 'session' && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden"
          >
            <div
              ref={progressBarRef}
              style={{ transform: 'scaleX(0)' }}
              className="h-full w-full origin-left bg-[var(--ink-secondary)]/45 will-change-transform"
            />
          </div>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-x-0 -bottom-4 h-4 bg-gradient-to-b from-[var(--bg-canvas)] to-transparent transition-opacity duration-200 ${
              scrolled ? 'opacity-100' : 'opacity-0'
            }`}
          />
        </>
      )}
    </header>
  );
}
