import { memo } from 'react';
import { ChevronRight, Copy, Folder, MoreVertical, Plus, Terminal, Trash2 } from 'lucide-react';
import { formatRelativeTime } from '../../domain/turn-grouping';
import { useI18n } from '../../i18n';
import { copyTextUniversal } from '../../lib/nativeBridge';
import type { ProjectGroup, ProviderKind } from '../../types';
import { HARNESS_ACCENT_CLASS, HarnessIcon } from '../HarnessIcon';
import { StatusGlyph } from '../StatusGlyph';

const PROVIDER_LABEL: Partial<Record<ProviderKind, string>> = {
  claude_code: 'Claude Code',
  codex: 'Codex',
  open_code: 'OpenCode',
  neko_core: 'Neko Core',
};

export const ProjectGroupRow = memo(function ProjectGroupRow({
  group,
  isCollapsed,
  menuOpen,
  openMenuUpward,
  activeViewIsSession,
  activeSessionId,
  onToggleCollapse,
  onToggleMenu,
  onCloseMenu,
  onOpenNewConversation,
  onUnpinProject,
  onCopyPath,
  onSelectSession,
  onSchedulePrefetch,
  onCancelPrefetch,
  onPrefetchImmediate,
}: {
  group: ProjectGroup;
  isCollapsed: boolean;
  menuOpen: boolean;
  openMenuUpward: boolean;
  activeViewIsSession: boolean;
  activeSessionId: string | null;
  onToggleCollapse: () => void;
  onToggleMenu: (triggerEl?: HTMLElement | null) => void;
  onCloseMenu: () => void;
  onOpenNewConversation: (projectKey: string) => void;
  onUnpinProject: (key: string) => Promise<void>;
  onCopyPath?: (path: string) => void;
  onSelectSession: (sessionId: string) => void;
  onSchedulePrefetch: (sessionId: string) => void;
  onCancelPrefetch: () => void;
  onPrefetchImmediate?: (sessionId: string) => void;
}) {
  const { locale, m } = useI18n();
  return (
    <div className="space-y-0.5">
      <div
        data-project-menu
        className="group relative flex min-h-[38px] md:min-h-0 items-center gap-0.5 rounded-[7px] px-2 py-[6px] md:py-[5px] text-[13.5px] md:text-[13px] text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--ink-secondary)]"
      >
        <button
          type="button"
          data-sidebar-nav="project"
          data-project-key={group.key}
          aria-expanded={!isCollapsed}
          onClick={onToggleCollapse}
          className="flex min-w-0 flex-1 items-center gap-2 text-left outline-none"
        >
          <Folder
            strokeWidth={1.75}
            className="h-[14px] w-[14px] shrink-0 text-[var(--ink-muted)]/85 transition-colors duration-150 group-hover:text-[var(--ink-secondary)]"
          />
          <span className="truncate font-normal text-[var(--ink-muted)] transition-colors duration-150 group-hover:text-[var(--ink-primary)]">
            {group.name}
          </span>
          {group.nodeId && group.nodeId !== 'self' && group.nodeLabel && (
            <span
              title={group.nodeLabel}
              className="shrink-0 max-w-[74px] truncate rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-1 py-[1px] text-[9.5px] font-medium text-[var(--ink-muted)]"
            >
              {group.nodeLabel}
            </span>
          )}
          {isCollapsed && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-[11px] tabular-nums text-[var(--ink-muted)]/80">
              {group.sessions.length > 0 && <span>{group.sessions.length}</span>}
              <ChevronRight className="h-3 w-3" />
            </span>
          )}
        </button>

        {group.path && (
          <div
            className={`flex shrink-0 items-center gap-0.5 transition-opacity duration-150 ${
              menuOpen
                ? 'opacity-100'
                : 'sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'
            }`}
          >
            <button
              type="button"
              onClick={(e) => onToggleMenu(e.currentTarget)}
              aria-label={m.sidebar.projectOptions(group.name)}
              aria-expanded={menuOpen}
              className="gh-pressable inline-flex h-8 w-8 md:h-6 md:w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <MoreVertical className="h-4 w-4 md:h-3.5 md:w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenNewConversation(group.key)}
              title={m.sidebar.newInProject(group.name)}
              aria-label={m.sidebar.newInProject(group.name)}
              className="gh-pressable inline-flex h-8 w-8 md:h-6 md:w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <Plus className="h-4 w-4 md:h-3.5 md:w-3.5" />
            </button>
          </div>
        )}

        {menuOpen && group.path && (
          <div
            role="menu"
            className={`${
              openMenuUpward
                ? 'gh-popover-up bottom-full mb-1'
                : 'gh-popover-down top-full mt-1'
            } absolute right-1 z-30 w-48 rounded-xl bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-popover)] text-[12.5px]`}
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onCloseMenu();
                onOpenNewConversation(group.key);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Plus className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              <span>{m.sidebar.newConversation}</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const p = group.path!;
                void copyTextUniversal(p);
                onCopyPath?.(p);
                onCloseMenu();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <Copy className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
              <span>{m.sidebar.copyFolderPath}</span>
            </button>
            {group.sessions.length === 0 && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCloseMenu();
                  void onUnpinProject(group.key);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--status-error)] transition-colors hover:bg-[var(--status-error-bg)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{m.sidebar.unpinProject}</span>
              </button>
            )}
          </div>
        )}
      </div>

      <div
        className="gh-sidebar-accordion"
        data-open={isCollapsed ? 'false' : 'true'}
        aria-hidden={isCollapsed}
      >
        <div className="gh-sidebar-accordion-inner">
          <div className="space-y-0.5 pt-0.5">
            {group.sessions.length === 0 ? (
              <button
                type="button"
                tabIndex={isCollapsed ? -1 : 0}
                data-sidebar-nav={isCollapsed ? undefined : 'empty'}
                data-project-key={group.key}
                onClick={() => onOpenNewConversation(group.key)}
                className="gh-pressable-subtle w-full rounded-[8px] pl-[27px] pr-2.5 py-1.5 text-left text-[12.5px] text-[var(--ink-muted)]/75 hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--ink-secondary)]"
              >
                {m.sidebar.noConversationsYet}
              </button>
            ) : (
              group.sessions.map((s) => {
                const selected = activeViewIsSession && s.id === activeSessionId;
                const isActive =
                  s.status === 'running' ||
                  s.status === 'cancelling' ||
                  s.status === 'needs_approval' ||
                  s.status === 'error';
                return (
                  <button
                    key={s.id}
                    type="button"
                    tabIndex={isCollapsed ? -1 : 0}
                    data-sidebar-nav={isCollapsed ? undefined : 'session'}
                    data-project-key={group.key}
                    data-session-id={s.id}
                    aria-current={selected ? 'page' : undefined}
                    title={s.title}
                    onPointerEnter={() => onSchedulePrefetch(s.id)}
                    onPointerLeave={onCancelPrefetch}
                    onPointerDown={() => onPrefetchImmediate?.(s.id)}
                    onClick={() => onSelectSession(s.id)}
                    className={`group/session gh-pressable-subtle flex min-h-[44px] md:min-h-[32px] w-full items-center gap-2 rounded-[9px] md:rounded-[8px] pl-[26px] pr-2.5 py-1.5 md:py-1 text-left text-[14px] md:text-[13px] leading-[1.35] ${
                      selected
                        ? 'border border-[var(--border-sidebar-active)] bg-[var(--bg-sidebar-active)] text-[var(--ink-primary)] font-medium shadow-[inset_0_1px_0_rgba(255,255,255,0.03)]'
                        : 'border border-transparent text-[var(--ink-body)]/90 hover:bg-[var(--bg-sidebar-hover)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    {PROVIDER_LABEL[s.provider] && (
                      <span
                        title={PROVIDER_LABEL[s.provider]}
                        className="inline-flex shrink-0 items-center justify-center opacity-80"
                      >
                        <HarnessIcon
                          provider={s.provider}
                          size={12}
                          className={HARNESS_ACCENT_CLASS[s.provider]}
                        />
                      </span>
                    )}
                    {isActive ? (
                      <StatusGlyph status={s.status} />
                    ) : s.backgroundTasks?.some((t) => t.kind === 'subagent') ? (
                      <span
                        title={
                          s.backgroundTasks.find((t) => t.kind === 'subagent')?.label ||
                          m.sidebar.backgroundTaskRunning
                        }
                        className="inline-flex shrink-0 items-center"
                      >
                        <StatusGlyph status="running" />
                      </span>
                    ) : s.hasBackgroundTasks ? (
                      <span
                        title={m.sidebar.backgroundTaskRunning}
                        className="inline-flex shrink-0 items-center text-[var(--ink-muted)]"
                      >
                        <Terminal className="h-3 w-3" />
                      </span>
                    ) : (
                      <span className="shrink-0 text-[12px] tabular-nums text-[var(--ink-muted)] transition-colors duration-150 group-hover/session:text-[var(--ink-secondary)]">
                        {formatRelativeTime(s.updatedAt, locale)}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
});
