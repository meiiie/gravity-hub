import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bot, ChevronUp, Clock, Globe, Search, Sparkles, Square, Terminal } from 'lucide-react';
import { useDismissible } from '../../hooks/useDismissible';
import { useI18n } from '../../i18n';
import type { BackgroundTaskInfo } from '../../types';
import { MatrixSpinner } from '../StatusGlyph';

function formatTimerName(task: BackgroundTaskInfo, locale: 'vi' | 'en'): string {
  if (task.kind !== 'timer') return task.label;
  if (locale === 'en') return task.label;
  const m = /^(\d+)([smh])\s+timer$/i.exec(task.label.trim());
  if (!m) return task.label;
  const unit = m[2].toLowerCase() === 'h' ? 'g' : m[2].toLowerCase() === 'm' ? 'p' : 's';
  return `hẹn giờ ${m[1]}${unit}`;
}

function formatSubagentTitle(task: BackgroundTaskInfo, locale: 'vi' | 'en'): string {
  const agent = (task.agentName || '').trim().toLowerCase();
  if (locale === 'vi') {
    if (agent === 'browser') return 'Đang dùng trình duyệt';
    if (agent === 'research') return 'Đang nghiên cứu';
    if (agent === 'image-generator') return 'Đang tạo ảnh';
    if (agent && agent !== 'self' && agent !== 'subagent') return `Tác nhân ${task.agentName}`;
    return 'Đang chạy tác nhân phụ';
  }
  return task.label;
}

function SubagentIcon({ agentName }: { agentName?: string }) {
  const agent = (agentName || '').trim().toLowerCase();
  if (agent === 'browser') return <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />;
  if (agent === 'research') return <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />;
  if (agent === 'image-generator') return <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />;
  return <Bot className="h-3.5 w-3.5 shrink-0 text-[var(--ink-secondary)]" />;
}

function formatRemainingCountdown(
  expiresAt: string | undefined,
  nowMs: number,
  locale: 'vi' | 'en'
): string | null {
  if (!expiresAt) return null;
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return null;
  const remainSec = Math.max(0, Math.ceil((expMs - nowMs) / 1000));
  if (remainSec <= 0) return '0s';
  if (remainSec < 60) return `${remainSec}s`;
  const mins = Math.ceil(remainSec / 60);
  if (mins < 60) return locale === 'vi' ? `${mins}p` : `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const remM = mins % 60;
  return locale === 'vi'
    ? remM > 0
      ? `${hrs}g ${remM}p`
      : `${hrs}g`
    : remM > 0
      ? `${hrs}h ${remM}m`
      : `${hrs}h`;
}

/**
 * Antigravity Desktop-parity live subagent & background status bar:
 * - Renders active child subagents (`Using browser · Thinking...`) inline with live activity + Stop action.
 * - Renders background timers/commands (`Waiting for 5m timer, 2 tasks running`) with live 1s countdown.
 */
export const BackgroundTasksBar = memo(function BackgroundTasksBar({
  hasBackgroundTasks,
  tasks,
  onCancel,
}: {
  hasBackgroundTasks: boolean;
  tasks: BackgroundTaskInfo[];
  onCancel?: () => void;
}) {
  const { locale, m } = useI18n();
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissible(open, close, wrapRef);

  const hasTimers = useMemo(() => tasks.some((t) => t.kind === 'timer'), [tasks]);

  useEffect(() => {
    if (!hasTimers) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      if (document.visibilityState !== 'hidden') {
        setNowMs(Date.now());
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasTimers]);

  const liveTasks = useMemo(
    () =>
      tasks.filter((t) => {
        if (t.kind !== 'timer' || !t.expiresAt) return true;
        const expMs = Date.parse(t.expiresAt);
        return !Number.isFinite(expMs) || expMs > nowMs;
      }),
    [tasks, nowMs]
  );

  if (!hasBackgroundTasks && liveTasks.length === 0) return null;

  const subagents = liveTasks.filter((t) => t.kind === 'subagent');
  const timers = liveTasks.filter((t) => t.kind === 'timer');
  const nonSubagentCommands = liveTasks.filter((t) => t.kind === 'command' || t.kind === 'daemon');
  const primaryTimer = timers[0];

  const showLegacyBar =
    timers.length > 0 || nonSubagentCommands.length > 0 || (hasBackgroundTasks && subagents.length === 0);

  const primaryLabel = primaryTimer
    ? m.timeline.waitingForTimer(formatTimerName(primaryTimer, locale))
    : nonSubagentCommands.length > 0
      ? m.timeline.tasksRunningCount(nonSubagentCommands.length)
      : m.timeline.taskRunning;

  const secondaryCountLabel =
    primaryTimer && nonSubagentCommands.length > 0
      ? m.timeline.tasksRunningCount(nonSubagentCommands.length)
      : null;

  const popoverTasks = [...timers, ...nonSubagentCommands];
  const interactive = popoverTasks.length > 0;

  return (
    <div ref={wrapRef} className="relative space-y-1.5 pt-1" data-bg-tasks-bar>
      {subagents.map((sa) => (
        <div
          key={sa.id}
          data-live-subagent={sa.agentName || 'subagent'}
          className="flex items-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/85 px-3 py-2 text-[12.5px]"
        >
          <MatrixSpinner className="h-3 w-3" />
          <SubagentIcon agentName={sa.agentName} />
          <div className="min-w-0 flex-1 truncate">
            <span className="font-medium text-[var(--ink-primary)]">
              {formatSubagentTitle(sa, locale)}
            </span>
            {sa.detail && (
              <span className="ml-1.5 text-[var(--ink-muted)] gh-shine">· {sa.detail}</span>
            )}
          </div>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              title={locale === 'vi' ? 'Dừng tác vụ' : 'Stop'}
              className="gh-pressable inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--status-error)]/30 bg-[var(--status-error-bg)] px-2 py-1 text-[11px] font-medium text-[var(--status-error)] transition hover:opacity-90"
            >
              <Square className="h-2.5 w-2.5 fill-current" />
              <span>{locale === 'vi' ? 'Dừng' : 'Stop'}</span>
            </button>
          )}
        </div>
      ))}

      {showLegacyBar && (
        <div className="relative">
          {open && interactive && (
            <div
              data-bg-tasks-popover
              className="gh-popover-up absolute bottom-full left-0 z-30 mb-2 w-[min(calc(100vw-2.5rem),340px)] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)]"
            >
              <div className="px-2 pb-1.5 pt-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
                {m.timeline.backgroundTasksTitle}
              </div>
              <div className="space-y-0.5">
                {popoverTasks.map((task) => {
                  const countdown =
                    task.kind === 'timer'
                      ? formatRemainingCountdown(task.expiresAt, nowMs, locale)
                      : null;
                  return (
                    <div
                      key={task.id}
                      data-bg-task-item={task.kind}
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-[var(--ink-primary)]"
                    >
                      {task.kind === 'timer' ? (
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                      ) : (
                        <Terminal className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                      )}
                      <span className="min-w-0 flex-1 truncate">
                        {task.kind === 'timer' ? formatTimerName(task, locale) : task.label}
                      </span>
                      {countdown && (
                        <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-[var(--ink-muted)]">
                          {m.timeline.timeLeft(countdown)}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {interactive ? (
            <button
              type="button"
              data-bg-tasks-trigger
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 py-1 -ml-1.5 text-left text-[12.5px] transition hover:bg-[var(--bg-hover)]"
            >
              <span className="truncate font-medium text-[var(--ink-primary)]">{primaryLabel}</span>
              {secondaryCountLabel && (
                <span className="shrink-0 text-[var(--ink-muted)]">, {secondaryCountLabel}</span>
              )}
              <ChevronUp
                className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
                  open ? 'rotate-180' : ''
                }`}
              />
            </button>
          ) : (
            <div className="text-[12px] text-[var(--ink-muted)]">{primaryLabel}</div>
          )}
        </div>
      )}
    </div>
  );
});
