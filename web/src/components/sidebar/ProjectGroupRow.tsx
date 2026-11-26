import { memo } from 'react';
import { ChevronRight, Copy, Folder, MoreVertical, Plus, Terminal, Trash2 } from 'lucide-react';
import { formatRelativeTime } from '../../domain/turn-grouping';
import type { ProjectGroup } from '../../types';
import { StatusGlyph } from '../StatusGlyph';

export const ProjectGroupRow = memo(function ProjectGroupRow({
  group,
  isCollapsed,
  menuOpen,
  activeViewIsSession,
  activeSessionId,
  onToggleCollapse,
  onToggleMenu,
  onCloseMenu,
  onOpenNewConversation,
  onUnpinProject,
  onSelectSession,
  onSchedulePrefetch,
  onCancelPrefetch,
  onPrefetchImmediate,
}: {
  group: ProjectGroup;
  isCollapsed: boolean;
  menuOpen: boolean;
  activeViewIsSession: boolean;
  activeSessionId: string | null;
  onToggleCollapse: () => void;
  onToggleMenu: () => void;
  onCloseMenu: () => void;
  onOpenNewConversation: (projectKey: string) => void;
  onUnpinProject: (key: string) => Promise<void>;
  onSelectSession: (sessionId: string) => void;
  onSchedulePrefetch: (sessionId: string) => void;
  onCancelPrefetch: () => void;
  onPrefetchImmediate?: (sessionId: string) => void;
}) {
  return (
    <div className="space-y-0.5">
      <div
        data-project-menu
        className="group relative flex items-center gap-0.5 rounded-md px-1.5 py-1 text-[12.5px] text-[var(--ink-muted)] transition-colors hover:text-[var(--ink-secondary)]"
      >
        <button
          type="button"
          onClick={onToggleCollapse}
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
              onClick={onToggleMenu}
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
                onCloseMenu();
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
                onCloseMenu();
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
                  onCloseMenu();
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
                  onPointerEnter={() => onSchedulePrefetch(s.id)}
                  onPointerLeave={onCancelPrefetch}
                  onPointerDown={() => onPrefetchImmediate?.(s.id)}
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
});
