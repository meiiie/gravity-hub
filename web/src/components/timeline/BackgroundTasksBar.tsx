import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, Clock, Terminal } from 'lucide-react';
import { useDismissible } from '../../hooks/useDismissible';
import { useI18n } from '../../i18n';
import type { BackgroundTaskInfo } from '../../types';

function formatTimerName(task: BackgroundTaskInfo, locale: 'vi' | 'en'): string {
  if (task.kind !== 'timer') return task.label;
  if (locale === 'en') return task.label;
  const m = /^(\d+)([smh])\s+timer$/i.exec(task.label.trim());
  if (!m) return task.label;
  const unit = m[2].toLowerCase() === 'h' ? 'g' : m[2].toLowerCase() === 'm' ? 'p' : 's';
  return `hẹn giờ ${m[1]}${unit}`;
}

function formatRemainingCountdown(expiresAt: string | undefined, nowMs: number, locale: 'vi' | 'en'): string | null {
  if (!expiresAt) return null;
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return null;
  const remainSec = Math.max(0, Math.ceil((expMs - nowMs) / 1000));
  if (remainSec <= 0) return locale === 'vi' ? '0s' : '0s';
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
 * Antigravity Desktop-parity background status bar (`Waiting for 5m timer, 2 tasks running`)
 * with interactive `Background Tasks` popover and live 1s timer countdown.
 */
export const BackgroundTasksBar = memo(function BackgroundTasksBar({
  hasBackgroundTasks,
  tasks,
}: {
  hasBackgroundTasks: boolean;
  tasks: BackgroundTaskInfo[];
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

  const timers = liveTasks.filter((t) => t.kind === 'timer');
  const nonTimers = liveTasks.filter((t) => t.kind !== 'timer');
  const primaryTimer = timers[0];

  const primaryLabel = primaryTimer
    ? m.timeline.waitingForTimer(formatTimerName(primaryTimer, locale))
    : nonTimers.length > 0
      ? m.timeline.tasksRunningCount(nonTimers.length)
      : m.timeline.taskRunning;

  const secondaryCountLabel =
    primaryTimer && nonTimers.length > 0 ? m.timeline.tasksRunningCount(nonTimers.length) : null;

  const interactive = liveTasks.length > 0;

  return (
    <div ref={wrapRef} className="relative pt-0.5" data-bg-tasks-bar>
      {open && interactive && (
        <div
          data-bg-tasks-popover
          className="gh-popover-up absolute bottom-full left-0 z-30 mb-2 w-[min(calc(100vw-2.5rem),340px)] rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)]"
        >
          <div className="px-2 pb-1.5 pt-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
            {m.timeline.backgroundTasksTitle}
          </div>
          <div className="space-y-0.5">
            {liveTasks.map((task) => {
              const countdown =
                task.kind === 'timer' ? formatRemainingCountdown(task.expiresAt, nowMs, locale) : null;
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
  );
});
