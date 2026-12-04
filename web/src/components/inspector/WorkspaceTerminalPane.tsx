import { useRef, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Loader2,
  Play,
  RotateCcw,
  Terminal as TerminalIcon,
  Trash2,
} from 'lucide-react';
import { api, type WorkspaceExecResponse } from '../../api';
import { useI18n } from '../../i18n';
import { copyTextUniversal } from '../../lib/nativeBridge';

interface TerminalEntry {
  id: string;
  command: string;
  result?: WorkspaceExecResponse;
  error?: string;
  running: boolean;
}

const PRESET_COMMANDS = ['git status -sb', 'git log -n 5 --oneline', 'ls'];

export function WorkspaceTerminalPane({ cwd }: { cwd?: string | null }) {
  const { m } = useI18n();
  const [command, setCommand] = useState('');
  const [entries, setEntries] = useState<TerminalEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const historyRef = useRef<string[]>([]);
  const historyIdxRef = useRef<number>(-1);
  const draftBeforeHistoryRef = useRef<string>('');

  if (!cwd) {
    return (
      <div className="flex flex-1 items-center justify-center p-6 text-center text-[12.5px] text-[var(--ink-muted)]">
        {m.inspector.noWorkspacePath}
      </div>
    );
  }

  const runCommand = async (rawCmd: string) => {
    const trimmed = rawCmd.trim();
    if (!trimmed || running) return;
    historyRef.current = [trimmed, ...historyRef.current.filter((h) => h !== trimmed)].slice(0, 40);
    historyIdxRef.current = -1;
    draftBeforeHistoryRef.current = '';
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRunning(true);
    setEntries((prev) => [{ id, command: trimmed, running: true }, ...prev].slice(0, 25));
    try {
      const result = await api.workspaceExec(cwd, trimmed, 25);
      setEntries((prev) =>
        prev.map((e) => (e.id === id ? { ...e, running: false, result } : e))
      );
    } catch (err) {
      setEntries((prev) =>
        prev.map((e) =>
          e.id === id
            ? {
                ...e,
                running: false,
                error: err instanceof Error ? err.message : String(err),
              }
            : e
        )
      );
    } finally {
      setRunning(false);
    }
  };

  const handleSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const next = command;
    setCommand('');
    void runCommand(next);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {/* CWD + Preset chips */}
      <div className="shrink-0 space-y-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[11px] text-[var(--ink-muted)]" title={cwd}>
            {cwd}
          </span>
          {entries.length > 0 && (
            <button
              type="button"
              onClick={() => setEntries([])}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <Trash2 className="h-3 w-3" />
              <span>{m.inspector.terminalClear}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESET_COMMANDS.map((preset) => (
            <button
              key={preset}
              type="button"
              disabled={running}
              onClick={() => void runCommand(preset)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[11px] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)] disabled:opacity-50"
            >
              <TerminalIcon className="h-3 w-3 opacity-70" />
              <span>{preset}</span>
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex items-center gap-1.5">
          <input
            type="text"
            value={command}
            onChange={(e) => {
              setCommand(e.target.value);
              if (historyIdxRef.current !== -1) {
                historyIdxRef.current = -1;
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l') {
                e.preventDefault();
                setEntries([]);
                return;
              }
              const hist = historyRef.current;
              if (hist.length === 0) return;
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (historyIdxRef.current === -1) {
                  draftBeforeHistoryRef.current = command;
                }
                const nextIdx = Math.min(historyIdxRef.current + 1, hist.length - 1);
                historyIdxRef.current = nextIdx;
                setCommand(hist[nextIdx]);
              } else if (e.key === 'ArrowDown' && historyIdxRef.current !== -1) {
                e.preventDefault();
                const nextIdx = historyIdxRef.current - 1;
                historyIdxRef.current = nextIdx;
                setCommand(nextIdx === -1 ? draftBeforeHistoryRef.current : hist[nextIdx]);
              }
            }}
            placeholder={m.inspector.terminalPlaceholder}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-2 font-mono text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          <button
            type="submit"
            disabled={running || !command.trim()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 text-[12px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
          >
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
            <span>{running ? m.inspector.terminalRunning : m.inspector.terminalRun}</span>
          </button>
        </form>
      </div>

      {/* Execution output list */}
      <div className="gh-scroll-hints min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {entries.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-[var(--ink-muted)]">
            {m.inspector.terminalEmpty}
          </div>
        ) : (
          entries.map((entry) => {
            const combinedOut = [entry.result?.stdout, entry.result?.stderr]
              .filter((s) => Boolean(s && s.trim()))
              .join('\n');
            return (
              <div
                key={entry.id}
                className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)]"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2.5 py-1.5">
                  <div className="flex min-w-0 items-center gap-1.5 font-mono text-[11.5px] text-[var(--ink-primary)]">
                    <span className="text-[var(--ink-muted)]">$</span>
                    <span className="truncate">{entry.command}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {entry.running ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ink-muted)]" />
                    ) : entry.result ? (
                      <>
                        <span
                          className={`rounded px-1.5 py-0.2 font-mono text-[10.5px] tabular-nums ${
                            entry.result.ok
                              ? 'bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]'
                              : 'bg-[var(--diff-del-bg)] text-[var(--diff-del-ink)]'
                          }`}
                        >
                          exit {entry.result.exitCode}
                        </span>
                        <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                          {entry.result.durationMs}ms
                        </span>
                      </>
                    ) : null}
                    {!entry.running && (
                      <button
                        type="button"
                        disabled={running}
                        title={m.inspector.terminalRun}
                        aria-label={m.inspector.terminalRun}
                        onClick={() => void runCommand(entry.command)}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-40"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                    {combinedOut && (
                      <button
                        type="button"
                        title={m.common.copy}
                        aria-label={m.common.copy}
                        onClick={() => {
                          void copyTextUniversal(combinedOut).then((ok) => {
                            if (!ok) return;
                            setCopiedId(entry.id);
                            window.setTimeout(() => setCopiedId(null), 1300);
                          });
                        }}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        {copiedId === entry.id ? (
                          <Check className="h-3 w-3 text-[var(--status-success)]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
                {entry.error ? (
                  <pre className="m-0 whitespace-pre-wrap break-words p-2.5 font-mono text-[11.5px] text-[var(--status-error)]">
                    {entry.error}
                  </pre>
                ) : entry.running ? (
                  <div className="px-2.5 py-3 text-[11.5px] text-[var(--ink-muted)]">
                    {m.inspector.terminalRunning}
                  </div>
                ) : (
                  <pre className="m-0 max-h-[260px] overflow-auto whitespace-pre-wrap break-words p-2.5 font-mono text-[11.5px] leading-[1.55] text-[var(--ink-primary)]">
                    {combinedOut || m.inspector.noOutput}
                  </pre>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
