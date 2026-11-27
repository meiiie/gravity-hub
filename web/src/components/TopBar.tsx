import { memo, useCallback, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  Copy,
  Download,
  FileDiff,
  Moon,
  MoreVertical,
  PanelRight,
  QrCode,
  RefreshCw,
  Settings,
  Sun,
} from 'lucide-react';
import { useDismissible } from '../hooks/useDismissible';
import type { ThemeMode } from '../hooks/useTheme';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { SessionSummary } from '../types';
import type { MainViewKind } from './Sidebar';
import { SidebarToggleIcon } from './sidebar/SidebarIcons';
import { StatusGlyph } from './StatusGlyph';

export const TopBar = memo(function TopBar({
  activeView,
  summary,
  userDisplayName,
  changedFilesCount,
  scrolled = false,
  progressBarRef,
  sidebarVisible,
  canGoBack = false,
  canGoForward = false,
  inspectorOpen,
  inspectorTab,
  theme,
  onToggleTheme,
  onToggleDesktopSidebar,
  onNavigateHistory,
  onBackToMobileInbox,
  onOpenChangesPanel,
  onToggleInspector,
  onExportMarkdown,
  onSync,
  onOpenPairModal,
  onOpenSettings,
  onOpenAccountUsage,
}: {
  activeView: MainViewKind;
  summary: SessionSummary | null;
  userDisplayName?: string;
  changedFilesCount: number;
  scrolled?: boolean;
  progressBarRef?: React.RefObject<HTMLDivElement | null>;
  sidebarVisible: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  inspectorOpen: boolean;
  inspectorTab: 'info' | 'changes';
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToggleDesktopSidebar: () => void;
  onNavigateHistory?: (delta: -1 | 1) => void;
  onBackToMobileInbox: () => void;
  onOpenChangesPanel: () => void;
  onToggleInspector: () => void;
  onExportMarkdown: () => void;
  onSync: () => void;
  onOpenPairModal: () => void;
  onOpenSettings: () => void;
  onOpenAccountUsage?: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  useDismissible(menuOpen, closeMenu, menuRef);

  const copyPath = () => {
    if (!summary?.projectPath) return;
    void copyTextUniversal(summary.projectPath).then((ok) => {
      if (!ok) return;
      setCopiedPath(true);
      window.setTimeout(() => setCopiedPath(false), 1400);
    });
  };

  const isCalmWelcome = activeView === 'new';
  const avatarInitial = (userDisplayName?.trim().charAt(0) || 'G').toUpperCase();

  return (
    <header
      className={`relative z-20 flex h-[44px] shrink-0 items-center gap-2 px-3 md:px-2.5 transition-colors duration-200 ${
        isCalmWelcome
          ? 'bg-transparent border-b border-transparent'
          : 'border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] md:border-b-0 md:bg-transparent'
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

      {/* Desktop sidebar toggle when collapsed + Antigravity Back/Forward history controls */}
      {!sidebarVisible && (
        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          title="Hiện thanh bên (Ctrl+B)"
          aria-label="Hiện thanh bên"
          className="gh-pressable hidden md:inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <SidebarToggleIcon open={false} className="h-[15px] w-[15px]" />
        </button>
      )}

      {onNavigateHistory && (canGoBack || canGoForward) && (
        <div className="hidden md:inline-flex shrink-0 items-center gap-0.5 mr-0.5">
          <button
            type="button"
            disabled={!canGoBack}
            onClick={() => onNavigateHistory(-1)}
            title="Quay lại phiên trước (Alt+←)"
            aria-label="Quay lại"
            className="gh-pressable inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-25 disabled:hover:bg-transparent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={() => onNavigateHistory(1)}
            title="Đi tiếp phiên sau (Alt+→)"
            aria-label="Đi tiếp"
            className="gh-pressable inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-25 disabled:hover:bg-transparent"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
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
              className={`inline-flex h-8 sm:h-7 items-center gap-1 rounded-md px-2 text-[11.5px] font-mono tabular-nums transition ${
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
              className={`inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md transition ${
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
          className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        {/* Overflow Menu (⋮) */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label="Tùy chọn phiên"
            className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="gh-popover-in absolute right-0 top-full mt-1.5 z-40 w-52 rounded-xl bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] text-[12.5px]">
              <button
                type="button"
                onClick={() => {
                  onToggleTheme();
                  setMenuOpen(false);
                }}
                className="flex sm:hidden w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                )}
                <span>{theme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}</span>
              </button>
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
                <span>Cài iOS / QR</span>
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

        {/* Antigravity-style ringed account avatar pill (opens Models & Usage) */}
        <button
          type="button"
          onClick={() => (onOpenAccountUsage ? onOpenAccountUsage() : onOpenSettings())}
          title={userDisplayName ? `${userDisplayName} · Models & Usage` : 'Models & Usage'}
          aria-label="Tài khoản và Models & Usage"
          className="gh-pressable ml-1 inline-flex h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#2b3446] to-[#1a1f2b] text-[11px] font-semibold text-[#e6edf9] ring-[1.5px] ring-[#4b83f7]/70 hover:ring-[#6ea0ff]"
        >
          {avatarInitial}
        </button>
      </div>
      {activeView === 'session' && (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] overflow-hidden md:mx-1 transition-opacity duration-200 ${
            scrolled ? 'opacity-100' : 'opacity-40'
          }`}
        >
          <div
            ref={progressBarRef}
            style={{ transform: 'scaleX(0)' }}
            className="h-full w-full origin-left bg-[var(--ink-secondary)]/55 will-change-transform"
          />
        </div>
      )}
    </header>
  );
});
