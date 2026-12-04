import { memo, useCallback, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Check,
  Copy,
  Download,
  FileDiff,
  Monitor,
  Moon,
  MoreVertical,
  PanelRight,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import { useDismissible } from '../hooks/useDismissible';
import type { ThemeMode } from '../hooks/useTheme';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { SessionSummary } from '../types';
import type { InspectorTab } from './InspectorDrawer';
import type { MainViewKind } from './Sidebar';
import { SidebarToggleIcon } from './sidebar/SidebarIcons';
import { StatusGlyph } from './StatusGlyph';

export const TopBar = memo(function TopBar({
  activeView,
  summary,
  activeNodeLabel,
  userDisplayName,
  changedFilesCount,
  scrolled = false,
  progressBarRef,
  sidebarVisible,
  canGoBack = false,
  canGoForward = false,
  inspectorOpen,
  inspectorTab,
  sessionSearchOpen = false,
  theme,
  onToggleTheme,
  onToggleDesktopSidebar,
  onNavigateHistory,
  onBackToMobileInbox,
  onOpenChangesPanel,
  onToggleInspector,
  onToggleSessionSearch,
  onExportMarkdown,
  onSync,
  onOpenPairModal,
  onOpenSettings,
  onOpenAccountUsage,
  onOpenButler,
}: {
  activeView: MainViewKind;
  summary: SessionSummary | null;
  activeNodeLabel?: string | null;
  userDisplayName?: string;
  changedFilesCount: number;
  scrolled?: boolean;
  progressBarRef?: React.RefObject<HTMLDivElement | null>;
  sidebarVisible: boolean;
  canGoBack?: boolean;
  canGoForward?: boolean;
  inspectorOpen: boolean;
  inspectorTab: InspectorTab;
  sessionSearchOpen?: boolean;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToggleDesktopSidebar: () => void;
  onNavigateHistory?: (delta: -1 | 1) => void;
  onBackToMobileInbox: () => void;
  onOpenChangesPanel: () => void;
  onToggleInspector: () => void;
  onToggleSessionSearch?: () => void;
  onExportMarkdown: () => void;
  onSync: () => void;
  onOpenPairModal: () => void;
  onOpenSettings: () => void;
  onOpenAccountUsage?: () => void;
  onOpenButler?: () => void;
}) {
  const { m } = useI18n();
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
      className={`relative z-20 flex h-[44px] shrink-0 items-center gap-1.5 sm:gap-2 px-2.5 transition-colors duration-200 ${
        isCalmWelcome
          ? 'bg-transparent border-b border-transparent'
          : 'border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] md:border-b-0 md:bg-transparent'
      }`}
    >
      {/* Mobile sidebar drawer toggle (clear panel button instead of ambiguous back arrow) */}
      <button
        type="button"
        data-open-mobile-sidebar
        onClick={onBackToMobileInbox}
        aria-label={m.sidebar.showSidebar}
        className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] md:hidden"
      >
        <SidebarToggleIcon open={false} className="h-[17px] w-[17px]" />
      </button>

      {/* Desktop sidebar toggle when collapsed + Back/Forward history controls */}
      {!sidebarVisible && (
        <button
          type="button"
          onClick={onToggleDesktopSidebar}
          title={m.sidebar.showSidebarTitle}
          aria-label={m.sidebar.showSidebar}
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
            title={m.topBar.backTitle}
            aria-label={m.topBar.back}
            className="gh-pressable inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-25 disabled:hover:bg-transparent"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={!canGoForward}
            onClick={() => onNavigateHistory(1)}
            title={m.topBar.forwardTitle}
            aria-label={m.topBar.forward}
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
            {onOpenButler &&
              (summary.parentSessionId || summary.roleLabel || summary.worktreeBranch) && (
                <button
                  type="button"
                  data-topbar-back-butler
                  onClick={onOpenButler}
                  className="gh-pressable inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <ArrowLeft className="h-3 w-3 opacity-75" />
                  <Bot className="h-3 w-3 opacity-80" />
                  <span className="hidden sm:inline">{m.sidebar.butler}</span>
                </button>
              )}
            <StatusGlyph
              status={summary.status}
              hasBackgroundTasks={summary.hasBackgroundTasks}
            />
            {activeNodeLabel && (
              <span
                data-topbar-remote-node
                title={m.fleet.remoteSessionBadge(activeNodeLabel)}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)]"
              >
                <Monitor className="h-3 w-3 opacity-80" />
                <span className="max-w-[96px] truncate">{activeNodeLabel}</span>
              </span>
            )}
            <span className="hidden sm:inline shrink-0 text-[12.5px] text-[var(--ink-muted)]">
              {summary.projectName}
            </span>
            <span className="hidden sm:inline text-[var(--ink-muted)] opacity-50">/</span>
            <h1 className="truncate text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
              {summary.title}
            </h1>
          </>
        ) : activeView === 'butler' ? (
          <span className="text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
            {m.sidebar.butler}
          </span>
        ) : activeView === 'prompts' ? (
          <span className="text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
            {m.sidebar.promptVault}
          </span>
        ) : activeView === 'customizations' ? (
          <span className="text-[13.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
            {m.sidebar.customizations}
          </span>
        ) : (
          <span className="text-[13px] font-medium text-[var(--ink-muted)] md:hidden">
            {m.sidebar.newConversation}
          </span>
        )}
      </div>

      {/* Right Action Row */}
      <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
        {activeView === 'session' && summary && (
          <>
            {onToggleSessionSearch && (
              <button
                type="button"
                onClick={onToggleSessionSearch}
                data-open-session-search
                title={m.topBar.findInSession}
                aria-label={m.topBar.findInSessionAria}
                aria-pressed={sessionSearchOpen}
                className={`inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md transition ${
                  sessionSearchOpen
                    ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Search className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onOpenChangesPanel}
              data-topbar-changes
              title={m.topBar.changedFiles(changedFilesCount)}
              aria-label={m.topBar.changedFiles(changedFilesCount)}
              className={`inline-flex h-8 sm:h-7 items-center gap-1.5 rounded-md px-2 text-[11.5px] font-medium tabular-nums transition ${
                inspectorOpen && inspectorTab === 'changes'
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <FileDiff className="h-3.5 w-3.5 shrink-0" />
              {changedFilesCount > 0 && (
                <>
                  <span className="hidden sm:inline">{m.topBar.changedFilesShort(changedFilesCount)}</span>
                  <span className="font-mono sm:hidden">{changedFilesCount}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleInspector}
              data-toggle-inspector
              title={inspectorOpen ? m.topBar.closeInspector : m.topBar.openInspector}
              aria-label={m.topBar.toggleInspectorAria}
              className={`inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md transition ${
                inspectorOpen && inspectorTab !== 'changes'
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
          title={theme === 'dark' ? m.topBar.switchToLight : m.topBar.switchToDark}
          aria-label={m.topBar.toggleThemeAria}
          className="hidden sm:inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        {/* Overflow Menu (⋮) */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={m.topBar.sessionOptions}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-md text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div
              role="menu"
              aria-label={m.topBar.sessionOptions}
              className="gh-popover-in absolute right-0 top-full mt-1.5 z-40 w-52 rounded-xl bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] text-[12.5px]"
            >
              <button
                type="button"
                role="menuitem"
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
                <span>{theme === 'dark' ? m.topBar.lightThemeShort : m.topBar.darkThemeShort}</span>
              </button>
              {summary?.projectPath && (
                <button
                  type="button"
                  role="menuitem"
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
                  <span>{m.topBar.copyWorkspacePath}</span>
                </button>
              )}

              {summary && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onExportMarkdown();
                    setMenuOpen(false);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>{m.topBar.exportMarkdown}</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSync();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <RefreshCw className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>{m.common.syncNow}</span>
              </button>

              <div className="my-1 border-t border-[var(--border-subtle)]" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenPairModal();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <QrCode className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>{m.sidebar.iosAndQr}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenSettings();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <Settings className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                <span>{m.sidebar.settings}</span>
              </button>
            </div>
          )}
        </div>

        {/* Account avatar pill (opens Models & Usage; hidden on narrow mobile session header so title breathes) */}
        <button
          type="button"
          onClick={() => (onOpenAccountUsage ? onOpenAccountUsage() : onOpenSettings())}
          title={m.topBar.accountUsageTitle(userDisplayName)}
          aria-label={m.topBar.accountUsageAria}
          className={`gh-pressable ml-1 h-[26px] w-[26px] shrink-0 items-center justify-center rounded-full bg-gradient-to-b from-[#2b3446] to-[#1a1f2b] text-[11px] font-semibold text-[#e6edf9] ring-[1.5px] ring-[#4b83f7]/70 hover:ring-[#6ea0ff] ${
            activeView === 'session' ? 'hidden sm:inline-flex' : 'inline-flex'
          }`}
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
