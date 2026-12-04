import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  Copy,
  ExternalLink,
  FileCode2,
  FileDiff,
  FolderOpen,
  Info,
  Loader2,
  MessageSquarePlus,
  Plus,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import { api } from '../api';
import type {
  ConversationTurn,
  SessionFileChange,
  SubagentSegment,
} from '../domain/turn-grouping';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { SessionDetail, WorkspaceFileEntry } from '../types';
import { FileTypeBadge } from './FileTypeBadge';
import { InlineFileTabViewer } from './inspector/InlineFileTabViewer';
import { WorkspaceTerminalPane } from './inspector/WorkspaceTerminalPane';
import { ContextualDiffRows } from './timeline/DiffView';

export type InspectorTab = 'hub' | 'changes' | 'files' | 'terminal' | 'info';

const INITIAL_VISIBLE_FILES = 50;
const FILES_BATCH_STEP = 50;
const INITIAL_HUB_TASKS = 4;

interface SessionSubagentItem {
  id: string;
  role: string;
  typeName: string;
  prompt?: string;
  timestamp: string;
  turnIndex: number;
}

interface SessionTaskItem {
  id: string;
  label: string;
  command?: string;
  output?: string;
  exitCode?: number;
  running: boolean;
  kind: 'timer' | 'daemon' | 'command' | 'subagent';
  timestamp: string;
  turnIndex?: number;
}

function shortFileName(path: string): string {
  const clean = path.replace(/^file:\/\/\//i, '').split('#')[0];
  return clean.split(/[\\/]/).pop() || clean;
}

function shortParentDir(fullPath: string, projectPath?: string | null): string | null {
  const norm = fullPath.replace(/\\/g, '/');
  let rel = norm;
  if (projectPath) {
    const base = projectPath.replace(/\\/g, '/').replace(/\/+$/, '');
    if (norm.toLowerCase().startsWith(`${base.toLowerCase()}/`)) {
      rel = norm.slice(base.length + 1);
    }
  }
  const idx = rel.lastIndexOf('/');
  if (idx <= 0) return null;
  const dir = rel.slice(0, idx);
  return dir.length > 34 ? `…/${dir.slice(-32)}` : dir;
}

export const InspectorDrawer = memo(function InspectorDrawer({
  detail,
  turns,
  fileChanges,
  activeTab,
  openFileTabs,
  activeFileTab,
  onChangeTab,
  onOpenFileTab,
  onSelectFileTab,
  onCloseFileTab,
  onJumpToTurn,
  onCommentFile,
  onClose,
}: {
  detail: SessionDetail;
  turns: ConversationTurn[];
  fileChanges: SessionFileChange[];
  activeTab: InspectorTab;
  openFileTabs: string[];
  activeFileTab: string | null;
  onChangeTab: (tab: InspectorTab) => void;
  onOpenFileTab: (filePath: string) => void;
  onSelectFileTab: (filePath: string | null) => void;
  onCloseFileTab: (filePath: string) => void;
  onJumpToTurn: (turnIndex: number) => void;
  onCommentFile?: (filePath: string) => void;
  onClose: () => void;
}) {
  const { m } = useI18n();
  const { summary } = detail;

  const [hubQuery, setHubQuery] = useState('');
  const [workspaceQuery, setWorkspaceQuery] = useState('');
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFileEntry[]>([]);
  const [workspaceLoading, setWorkspaceLoading] = useState(false);

  const [showAllTasks, setShowAllTasks] = useState(false);
  const [selectedSubagent, setSelectedSubagent] = useState<SessionSubagentItem | null>(null);
  const [selectedTask, setSelectedTask] = useState<SessionTaskItem | null>(null);

  const [copiedId, setCopiedId] = useState(false);
  const [copiedWorkspace, setCopiedWorkspace] = useState(false);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [copiedDetail, setCopiedDetail] = useState(false);
  const [fileQuery, setFileQuery] = useState('');
  const [turnQuery, setTurnQuery] = useState('');
  const [visibleFilesLimit, setVisibleFilesLimit] = useState(INITIAL_VISIBLE_FILES);
  const [expandedFile, setExpandedFile] = useState<string | null>(null);

  useEffect(() => {
    setVisibleFilesLimit(INITIAL_VISIBLE_FILES);
  }, [summary.id, fileQuery]);

  useEffect(() => {
    setTurnQuery('');
    setHubQuery('');
    setWorkspaceQuery('');
    setSelectedSubagent(null);
    setSelectedTask(null);
    setShowAllTasks(false);
  }, [summary.id]);

  // Live workspace file query for both Hub search and Open File browser
  const effectiveWsQuery = activeTab === 'files' ? workspaceQuery : hubQuery;
  const shouldFetchWorkspaceFiles =
    Boolean(summary.projectPath) &&
    !activeFileTab &&
    (activeTab === 'files' || (activeTab === 'hub' && hubQuery.trim().length >= 1));

  useEffect(() => {
    if (!shouldFetchWorkspaceFiles || !summary.projectPath) return;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      setWorkspaceLoading(true);
      api
        .workspaceFiles(summary.projectPath!, effectiveWsQuery.trim(), ctrl.signal)
        .then((res) => {
          if (!ctrl.signal.aborted) {
            setWorkspaceFiles(res.files ?? []);
            setWorkspaceLoading(false);
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setWorkspaceLoading(false);
        });
    }, effectiveWsQuery.trim() ? 160 : 20);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [shouldFetchWorkspaceFiles, summary.projectPath, effectiveWsQuery]);

  const userTurns = useMemo(() => turns.filter((t) => Boolean(t.userMessage)), [turns]);
  const filteredUserTurns = useMemo(() => {
    const q = turnQuery.trim().toLowerCase();
    if (!q) return userTurns;
    return userTurns.filter((t) => (t.userMessage?.text ?? '').toLowerCase().includes(q));
  }, [userTurns, turnQuery]);

  // Extract all subagents from turns (newest first)
  const subagents = useMemo<SessionSubagentItem[]>(() => {
    const out: SessionSubagentItem[] = [];
    const seen = new Set<string>();
    for (const turn of turns) {
      for (const seg of turn.segments) {
        if (seg.kind !== 'subagent') continue;
        const s = seg as SubagentSegment;
        if (seen.has(s.id)) continue;
        seen.add(s.id);
        out.push({
          id: s.id,
          role: s.role,
          typeName: s.typeName,
          prompt: s.prompt,
          timestamp: s.timestamp,
          turnIndex: turn.index,
        });
      }
    }
    return out.reverse();
  }, [turns]);

  // Extract live background tasks + completed command tasks from turns (newest first)
  const tasks = useMemo<SessionTaskItem[]>(() => {
    const out: SessionTaskItem[] = [];
    const seenLabels = new Set<string>();

    for (const bg of summary.backgroundTasks ?? []) {
      seenLabels.add(bg.label.trim().toLowerCase());
      out.push({
        id: `live-${bg.id}`,
        label: bg.detail ? `${bg.label} · ${bg.detail}` : bg.label,
        running: true,
        kind: bg.kind,
        timestamp: bg.startedAt,
      });
    }

    const completed: SessionTaskItem[] = [];
    for (const turn of turns) {
      for (const seg of turn.segments) {
        if (seg.kind !== 'activity') continue;
        for (const step of seg.actionSteps) {
          if (!step.commandInfo && step.tool.name !== 'run_command') continue;
          const cmdText = step.commandInfo?.command ?? '';
          const rawSummary =
            (typeof step.unwrappedInput?.toolSummary === 'string'
              ? step.unwrappedInput.toolSummary
              : '') ||
            (typeof step.unwrappedInput?.Description === 'string'
              ? step.unwrappedInput.Description
              : '') ||
            step.detail ||
            '';
          const cleanSummary = rawSummary.replace(/^["']|["']$/g, '').trim();
          const label =
            cleanSummary ||
            cmdText.split(/\r?\n/)[0]?.trim().slice(0, 88) ||
            (step.label && step.label !== 'Ran' && step.label !== 'run_command'
              ? step.label
              : 'Command');
          completed.push({
            id: step.id,
            label,
            command: cmdText || undefined,
            output: step.outputText,
            exitCode: step.exitCode,
            running: false,
            kind: 'command',
            timestamp: seg.lastTimestamp,
            turnIndex: turn.index,
          });
        }
      }
    }
    completed.reverse();
    for (const item of completed) {
      if (out.length === 0 || !seenLabels.has(item.label.trim().toLowerCase())) {
        out.push(item);
      }
    }
    return out;
  }, [summary.backgroundTasks, turns]);

  const ctxPct =
    summary.contextUsed && summary.contextLimit
      ? Math.min(100, Math.round((summary.contextUsed / summary.contextLimit) * 100))
      : null;

  const { totalAdded, totalRemoved } = useMemo(
    () => ({
      totalAdded: fileChanges.reduce((acc, f) => acc + f.added, 0),
      totalRemoved: fileChanges.reduce((acc, f) => acc + f.removed, 0),
    }),
    [fileChanges]
  );

  const filteredChanges = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    if (!q) return fileChanges;
    return fileChanges.filter(
      (fc) => fc.fileName.toLowerCase().includes(q) || fc.filePath.toLowerCase().includes(q)
    );
  }, [fileChanges, fileQuery]);

  const visibleChanges = useMemo(
    () => filteredChanges.slice(0, visibleFilesLimit),
    [filteredChanges, visibleFilesLimit]
  );

  // Unified Hub Search filtering
  const normHubQ = hubQuery.trim().toLowerCase();
  const hubFilteredSubagents = useMemo(
    () =>
      normHubQ
        ? subagents.filter(
            (s) =>
              s.role.toLowerCase().includes(normHubQ) ||
              s.typeName.toLowerCase().includes(normHubQ) ||
              (s.prompt ?? '').toLowerCase().includes(normHubQ)
          )
        : subagents,
    [subagents, normHubQ]
  );
  const hubFilteredTasks = useMemo(
    () =>
      normHubQ
        ? tasks.filter(
            (t) =>
              t.label.toLowerCase().includes(normHubQ) ||
              (t.command ?? '').toLowerCase().includes(normHubQ)
          )
        : tasks,
    [tasks, normHubQ]
  );
  const hubFilteredChanges = useMemo(
    () =>
      normHubQ
        ? fileChanges
            .filter(
              (fc) =>
                fc.fileName.toLowerCase().includes(normHubQ) ||
                fc.filePath.toLowerCase().includes(normHubQ)
            )
            .slice(0, 8)
        : [],
    [fileChanges, normHubQ]
  );

  const visibleTasks =
    showAllTasks || Boolean(normHubQ)
      ? hubFilteredTasks
      : hubFilteredTasks.slice(0, INITIAL_HUB_TASKS);

  const copyId = () => {
    void copyTextUniversal(summary.id).then((ok) => {
      if (!ok) return;
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1400);
    });
  };

  const copyWorkspace = () => {
    if (!summary.projectPath) return;
    void copyTextUniversal(summary.projectPath).then((ok) => {
      if (!ok) return;
      setCopiedWorkspace(true);
      window.setTimeout(() => setCopiedWorkspace(false), 1400);
    });
  };

  const goHub = () => {
    setSelectedSubagent(null);
    setSelectedTask(null);
    onSelectFileTab(null);
    onChangeTab('hub');
  };

  const openWorkspaceFile = (relOrFull: string) => {
    if (!summary.projectPath || /^[a-zA-Z]:[\\/]|^\//.test(relOrFull)) {
      onOpenFileTab(relOrFull);
      return;
    }
    const base = summary.projectPath.replace(/[\\/]+$/, '');
    const sep = base.includes('\\') ? '\\' : '/';
    onOpenFileTab(`${base}${sep}${relOrFull.replace(/[\\/]/g, sep)}`);
  };

  const subViewTitle = selectedSubagent
    ? selectedSubagent.role
    : selectedTask
      ? selectedTask.label
      : activeTab === 'changes'
        ? m.inspector.reviewAction
        : activeTab === 'files'
          ? m.inspector.openFileAction
          : activeTab === 'terminal'
            ? m.inspector.terminalAction
            : activeTab === 'info'
              ? m.inspector.infoAction
              : m.inspector.hubTitle;

  const isInSubView =
    !activeFileTab && (activeTab !== 'hub' || Boolean(selectedSubagent) || Boolean(selectedTask));

  return (
    <aside
      data-inspector-drawer
      className="gh-drawer-in flex h-full w-[356px] shrink-0 flex-col overflow-hidden bg-[var(--bg-canvas)] lg:rounded-[12px] lg:border lg:border-[var(--border-frame)] lg:shadow-[var(--shadow-frame)]"
    >
      {/* Top Tab Strip (matching Antigravity Remote: open file tabs + '+' hub trigger + close) */}
      <div className="flex min-h-[44px] shrink-0 items-center gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-1.5">
        {openFileTabs.length > 0 ? (
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
            {openFileTabs.map((fp) => {
              const name = shortFileName(fp);
              const isActive = activeFileTab === fp;
              return (
                <div
                  key={fp}
                  className={`inline-flex h-8 max-w-[190px] shrink-0 items-center gap-1.5 rounded-lg border pl-2 pr-1 text-[12px] transition ${
                    isActive
                      ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                      : 'border-transparent bg-[var(--bg-canvas)]/60 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSubagent(null);
                      setSelectedTask(null);
                      onSelectFileTab(fp);
                    }}
                    title={fp}
                    className="flex min-w-0 items-center gap-1.5 truncate"
                  >
                    <FileTypeBadge fileName={name} />
                    <span className="truncate">{name}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCloseFileTab(fp)}
                    aria-label={m.inspector.closeTabAria(name)}
                    className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={goHub}
              aria-label={m.inspector.newTabAria}
              title={m.inspector.hubTitle}
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition ${
                !activeFileTab && activeTab === 'hub'
                  ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'border-transparent text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
            <span className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
              {m.inspector.hubTitle}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          aria-label={m.inspector.closeAria}
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Sub-view Back Bar */}
      {isInSubView && (
        <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5">
          <button
            type="button"
            onClick={() => {
              if (selectedSubagent) {
                setSelectedSubagent(null);
              } else if (selectedTask) {
                setSelectedTask(null);
              } else {
                goHub();
              }
            }}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{m.inspector.backToHub}</span>
          </button>
          <span className="min-w-0 truncate text-[12px] font-semibold text-[var(--ink-primary)]">
            {subViewTitle}
          </span>
          <div className="w-6 shrink-0" />
        </div>
      )}

      {/* Body */}
      {activeFileTab ? (
        <InlineFileTabViewer filePath={activeFileTab} projectPath={summary.projectPath} />
      ) : selectedSubagent ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-success)]" />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                {selectedSubagent.role}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                  {selectedSubagent.typeName}
                </span>
                <span>•</span>
                <span>#{selectedSubagent.turnIndex}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onJumpToTurn(selectedSubagent.turnIndex)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            <span>{m.inspector.jumpToTurn}</span>
          </button>

          {selectedSubagent.prompt && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <span>{m.inspector.promptLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextUniversal(selectedSubagent.prompt!).then((ok) => {
                      if (!ok) return;
                      setCopiedDetail(true);
                      window.setTimeout(() => setCopiedDetail(false), 1300);
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-normal normal-case tracking-normal text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  {copiedDetail ? (
                    <Check className="h-3 w-3 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedDetail ? m.common.copied : m.common.copy}</span>
                </button>
              </div>
              <pre className="m-0 whitespace-pre-wrap break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3 font-mono text-[11.5px] leading-[1.6] text-[var(--ink-primary)]">
                {selectedSubagent.prompt}
              </pre>
            </div>
          )}
        </div>
      ) : selectedTask ? (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="flex items-start gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 p-3">
            {selectedTask.kind === 'timer' ? (
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
            ) : (
              <Terminal
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  selectedTask.running ? 'text-[var(--status-success)]' : 'text-[var(--ink-secondary)]'
                }`}
              />
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                {selectedTask.label}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                {selectedTask.running && (
                  <span className="rounded bg-[var(--diff-add-bg)] px-1.5 py-0.2 font-medium text-[var(--diff-add-ink)]">
                    {m.inspector.runningBadge}
                  </span>
                )}
                {typeof selectedTask.exitCode === 'number' && (
                  <span
                    className={`rounded px-1.5 py-0.2 font-mono text-[10.5px] ${
                      selectedTask.exitCode === 0
                        ? 'bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]'
                        : 'bg-[var(--diff-del-bg)] text-[var(--diff-del-ink)]'
                    }`}
                  >
                    exit {selectedTask.exitCode}
                  </span>
                )}
              </div>
            </div>
          </div>

          {selectedTask.turnIndex && (
            <button
              type="button"
              onClick={() => onJumpToTurn(selectedTask.turnIndex!)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 text-[12.5px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>{m.inspector.jumpToTurn}</span>
            </button>
          )}

          {selectedTask.command && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                {m.inspector.commandLabel}
              </div>
              <pre className="m-0 overflow-x-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3 font-mono text-[11.5px] leading-[1.55] text-[var(--ink-primary)]">
                {selectedTask.command}
              </pre>
            </div>
          )}

          {selectedTask.output && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <span>{m.inspector.outputLabel}</span>
                <button
                  type="button"
                  onClick={() => {
                    void copyTextUniversal(selectedTask.output!).then((ok) => {
                      if (!ok) return;
                      setCopiedDetail(true);
                      window.setTimeout(() => setCopiedDetail(false), 1300);
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-normal normal-case tracking-normal text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  {copiedDetail ? (
                    <Check className="h-3 w-3 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedDetail ? m.common.copied : m.common.copy}</span>
                </button>
              </div>
              <pre className="m-0 max-h-[340px] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3 font-mono text-[11.5px] leading-[1.55] text-[var(--ink-secondary)]">
                {selectedTask.output}
              </pre>
            </div>
          )}
        </div>
      ) : activeTab === 'terminal' ? (
        <WorkspaceTerminalPane cwd={summary.projectPath} />
      ) : activeTab === 'files' ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="shrink-0 border-b border-[var(--border-subtle)] p-3">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--ink-muted)]" />
              <input
                type="text"
                value={workspaceQuery}
                onChange={(e) => setWorkspaceQuery(e.target.value)}
                placeholder={m.inspector.searchWorkspaceFilesPlaceholder}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2 pl-9 pr-8 text-[16px] sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
              />
              {workspaceQuery && (
                <button
                  type="button"
                  onClick={() => setWorkspaceQuery('')}
                  className="absolute right-2.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto p-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {!summary.projectPath ? (
              <div className="py-10 text-center text-[12.5px] text-[var(--ink-muted)]">
                {m.inspector.noWorkspacePath}
              </div>
            ) : workspaceLoading && workspaceFiles.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-10 text-[12.5px] text-[var(--ink-muted)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{m.filePreview.loading}</span>
              </div>
            ) : workspaceFiles.length === 0 ? (
              <div className="py-10 text-center text-[12.5px] text-[var(--ink-muted)]">
                {m.inspector.noMatchingFiles}
              </div>
            ) : (
              <div className="space-y-0.5">
                {workspaceFiles.map((wf) => {
                  const name = shortFileName(wf.relativePath);
                  const dir = shortParentDir(wf.relativePath);
                  return (
                    <button
                      key={wf.relativePath}
                      type="button"
                      onClick={() => openWorkspaceFile(wf.relativePath)}
                      className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--bg-hover)]"
                    >
                      <FileTypeBadge fileName={name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-[var(--ink-primary)]">
                          {name}
                        </span>
                        {dir && (
                          <span className="block truncate font-mono text-[10.5px] text-[var(--ink-muted)]">
                            {dir}
                          </span>
                        )}
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-60" />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === 'hub' ? (
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-3.5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {/* Unified Search */}
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--ink-muted)]" />
            <input
              type="text"
              data-inspector-hub-search
              value={hubQuery}
              onChange={(e) => setHubQuery(e.target.value)}
              placeholder={m.inspector.searchAllPlaceholder}
              className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] py-2.5 pl-9 pr-8 text-[16px] sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
            />
            {hubQuery && (
              <button
                type="button"
                onClick={() => setHubQuery('')}
                className="absolute right-2.5 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Primary Actions (shown when not searching) */}
          {!normHubQ && (
            <div className="space-y-0.5">
              <button
                type="button"
                data-hub-action="review"
                onClick={() => onChangeTab('changes')}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[14px] text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
              >
                <FileDiff className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                <span className="min-w-0 flex-1 font-medium">{m.inspector.reviewAction}</span>
                {fileChanges.length > 0 && (
                  <span className="flex shrink-0 items-center gap-1.5 font-mono text-[11.5px] tabular-nums">
                    <span className="rounded-md bg-[var(--bg-active)] px-1.5 py-0.5 text-[var(--ink-primary)]">
                      {fileChanges.length}
                    </span>
                    <span className="text-[var(--diff-add-ink)]">+{totalAdded}</span>
                    <span className="text-[var(--diff-del-ink)]">-{totalRemoved}</span>
                  </span>
                )}
              </button>

              <button
                type="button"
                data-hub-action="open-file"
                onClick={() => onChangeTab('files')}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[14px] text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
              >
                <FolderOpen className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                <span className="min-w-0 flex-1 font-medium">{m.inspector.openFileAction}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)] opacity-60" />
              </button>

              <button
                type="button"
                data-hub-action="terminal"
                onClick={() => onChangeTab('terminal')}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[14px] text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
              >
                <Terminal className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                <span className="min-w-0 flex-1 font-medium">{m.inspector.terminalAction}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)] opacity-60" />
              </button>

              <button
                type="button"
                data-hub-action="info"
                onClick={() => onChangeTab('info')}
                className="flex min-h-[44px] w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left text-[14px] text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
              >
                <Info className="h-4 w-4 shrink-0 text-[var(--ink-secondary)]" />
                <span className="min-w-0 flex-1 font-medium">{m.inspector.infoAction}</span>
                <span className="font-mono text-[11.5px] tabular-nums text-[var(--ink-muted)]">
                  {userTurns.length}
                </span>
              </button>
            </div>
          )}

          {/* Live matched files when typing in Hub search */}
          {normHubQ && (hubFilteredChanges.length > 0 || workspaceFiles.length > 0) && (
            <div className="space-y-1.5">
              <div className="px-2 text-[11.5px] font-semibold text-[var(--ink-muted)]">
                {m.inspector.openFileAction}
              </div>
              <div className="space-y-0.5">
                {hubFilteredChanges.map((fc) => (
                  <button
                    key={`chg-${fc.filePath}`}
                    type="button"
                    onClick={() => onOpenFileTab(fc.filePath)}
                    className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-[var(--bg-hover)]"
                  >
                    <FileTypeBadge fileName={fc.fileName} />
                    <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--ink-primary)]">
                      {fc.fileName}
                    </span>
                    <span className="shrink-0 font-mono text-[11px] text-[var(--diff-add-ink)]">
                      +{fc.added}
                    </span>
                  </button>
                ))}
                {workspaceFiles.slice(0, 8).map((wf) => {
                  const name = shortFileName(wf.relativePath);
                  return (
                    <button
                      key={`ws-${wf.relativePath}`}
                      type="button"
                      onClick={() => openWorkspaceFile(wf.relativePath)}
                      className="flex min-h-[40px] w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-[var(--bg-hover)]"
                    >
                      <FileTypeBadge fileName={name} />
                      <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--ink-primary)]">
                        {wf.relativePath}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subagents Section */}
          {(hubFilteredSubagents.length > 0 || !normHubQ) && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 px-2 text-[12px] font-semibold text-[var(--ink-muted)]">
                <span>{m.inspector.subagentsHeading}</span>
                <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[var(--bg-active)] px-1.5 py-0.2 font-mono text-[10.5px] tabular-nums text-[var(--ink-secondary)]">
                  {hubFilteredSubagents.length}
                </span>
              </div>
              {hubFilteredSubagents.length === 0 ? (
                <div className="px-2.5 py-1.5 text-[12px] text-[var(--ink-muted)]">
                  {m.inspector.noSubagents}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {hubFilteredSubagents.map((sa) => (
                    <button
                      key={sa.id}
                      type="button"
                      onClick={() => setSelectedSubagent(sa)}
                      className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--bg-hover)]"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                      <span className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--ink-primary)]">
                        {sa.role}
                      </span>
                      <span className="shrink-0 rounded-md bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        {sa.typeName}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Background Tasks Section */}
          {(hubFilteredTasks.length > 0 || !normHubQ) && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 px-2 text-[12px] font-semibold text-[var(--ink-muted)]">
                <span>{m.inspector.backgroundTasksHeading}</span>
                <span className="inline-flex min-w-[20px] items-center justify-center rounded-full bg-[var(--bg-active)] px-1.5 py-0.2 font-mono text-[10.5px] tabular-nums text-[var(--ink-secondary)]">
                  {hubFilteredTasks.length}
                </span>
              </div>
              {hubFilteredTasks.length === 0 ? (
                <div className="px-2.5 py-1.5 text-[12px] text-[var(--ink-muted)]">
                  {m.inspector.noTasks}
                </div>
              ) : (
                <div className="space-y-0.5">
                  {visibleTasks.map((tk) => (
                    <button
                      key={tk.id}
                      type="button"
                      onClick={() => setSelectedTask(tk)}
                      className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition hover:bg-[var(--bg-hover)]"
                    >
                      {tk.kind === 'timer' ? (
                        <Clock className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
                      ) : (
                        <Terminal
                          className={`h-4 w-4 shrink-0 ${
                            tk.running ? 'text-[var(--status-success)]' : 'text-[var(--ink-muted)]'
                          }`}
                        />
                      )}
                      <span className="min-w-0 flex-1 truncate text-[13.5px] text-[var(--ink-primary)]">
                        {tk.label}
                      </span>
                      {tk.running ? (
                        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-success)] animate-pulse" />
                      ) : typeof tk.exitCode === 'number' && tk.exitCode !== 0 ? (
                        <span className="shrink-0 rounded bg-[var(--diff-del-bg)] px-1.5 py-0.2 font-mono text-[10px] text-[var(--diff-del-ink)]">
                          {tk.exitCode}
                        </span>
                      ) : null}
                    </button>
                  ))}
                  {!normHubQ && hubFilteredTasks.length > INITIAL_HUB_TASKS && (
                    <button
                      type="button"
                      onClick={() => setShowAllTasks((v) => !v)}
                      className="px-2.5 py-2 text-[12.5px] font-medium text-[var(--ink-muted)] transition hover:text-[var(--ink-primary)]"
                    >
                      {showAllTasks
                        ? m.inspector.showLess
                        : m.inspector.seeAll(hubFilteredTasks.length)}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      ) : activeTab === 'changes' ? (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="space-y-3">
            {fileChanges.length === 0 ? (
              <div className="py-10 text-center text-[12px] text-[var(--ink-muted)]">
                {m.inspector.noChanges}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-2.5 py-1.5 text-[11.5px]">
                  <span className="text-[var(--ink-secondary)]">
                    {m.inspector.filesChangedSummary(fileChanges.length)}
                  </span>
                  <span className="font-mono tabular-nums">
                    <span className="text-[var(--diff-add-ink)]">
                      +{totalAdded.toLocaleString()}
                    </span>{' '}
                    <span className="text-[var(--diff-del-ink)]">
                      -{totalRemoved.toLocaleString()}
                    </span>
                  </span>
                </div>

                {fileChanges.length > 6 && (
                  <div className="relative flex items-center">
                    <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
                    <input
                      type="text"
                      value={fileQuery}
                      onChange={(e) => setFileQuery(e.target.value)}
                      placeholder={m.inspector.filterFilesPlaceholder}
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-7 text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                    />
                    {fileQuery && (
                      <button
                        type="button"
                        aria-label={m.inspector.clearFileFilter}
                        onClick={() => setFileQuery('')}
                        className="absolute right-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  {visibleChanges.map((fc) => {
                    const open = expandedFile === fc.filePath;
                    const hasDiff = Boolean(fc.latestDiff);
                    const parentDir = shortParentDir(fc.filePath, summary.projectPath);
                    return (
                      <div
                        key={fc.filePath}
                        className="overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50"
                      >
                        <div className="group relative flex items-center">
                          <button
                            type="button"
                            onClick={() =>
                              hasDiff
                                ? setExpandedFile(open ? null : fc.filePath)
                                : onOpenFileTab(fc.filePath)
                            }
                            title={fc.filePath}
                            className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2.5 text-left text-[12.5px] transition hover:bg-[var(--bg-hover)]"
                          >
                            <FileTypeBadge fileName={fc.fileName} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium leading-tight text-[var(--ink-primary)]">
                                {fc.fileName}
                              </span>
                              {parentDir && (
                                <span className="mt-0.5 block truncate font-mono text-[10px] leading-tight text-[var(--ink-muted)]">
                                  {parentDir}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums">
                              <span className="text-[var(--diff-add-ink)]">+{fc.added}</span>{' '}
                              <span className="text-[var(--diff-del-ink)]">-{fc.removed}</span>
                            </span>
                            {hasDiff && (
                              <ChevronRight
                                className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform ${
                                  open ? 'rotate-90' : ''
                                }`}
                              />
                            )}
                          </button>
                          <button
                            type="button"
                            title={m.inspector.openInTab}
                            aria-label={m.inspector.openInTab}
                            onClick={() => onOpenFileTab(fc.filePath)}
                            className="mr-1.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                          >
                            <FileCode2 className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {open && fc.latestDiff && (
                          <div className="border-t border-[var(--border-subtle)]">
                            <ContextualDiffRows
                              target={fc.latestDiff.target}
                              replacement={fc.latestDiff.replacement}
                              maxLinesPerSide={24}
                              compact
                            />
                            <div className="flex items-center justify-end gap-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-2 py-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenFileTab(fc.filePath)}
                                className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                              >
                                <FileCode2 className="h-3 w-3" />
                                <span>{m.inspector.openInTab}</span>
                              </button>
                              {onCommentFile && (
                                <button
                                  type="button"
                                  onClick={() => onCommentFile(fc.filePath)}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                                >
                                  <MessageSquarePlus className="h-3 w-3" />
                                  <span>{m.inspector.commentFileBtn}</span>
                                </button>
                              )}
                              <button
                                type="button"
                                title={m.inspector.copyPathTitle}
                                aria-label={m.inspector.copyPathAria(fc.fileName)}
                                onClick={() => {
                                  void copyTextUniversal(fc.filePath).then((ok) => {
                                    if (!ok) return;
                                    setCopiedFile(fc.filePath);
                                    window.setTimeout(() => setCopiedFile(null), 1300);
                                  });
                                }}
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                              >
                                {copiedFile === fc.filePath ? (
                                  <Check className="h-3 w-3 text-[var(--status-success)]" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {filteredChanges.length > visibleChanges.length && (
                    <button
                      type="button"
                      onClick={() => setVisibleFilesLimit((n) => n + FILES_BATCH_STEP)}
                      className="gh-pressable mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 py-2 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      {m.inspector.showMoreFiles(
                        Math.min(FILES_BATCH_STEP, filteredChanges.length - visibleChanges.length),
                        filteredChanges.length - visibleChanges.length
                      )}
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <div className="space-y-5">
            <dl className="space-y-2.5 text-[12.5px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">{m.inspector.source}</dt>
                <dd className="font-medium text-[var(--ink-primary)]">
                  {summary.origin === 'antigravity_app'
                    ? m.inspector.originApp
                    : summary.origin === 'antigravity_cli'
                      ? m.inspector.originCli
                      : summary.origin === 'claude_code'
                        ? 'Claude Code'
                        : summary.origin === 'codex'
                          ? 'Codex'
                          : summary.origin === 'open_code'
                            ? 'OpenCode'
                            : summary.origin === 'neko_core'
                              ? 'Neko Core'
                              : m.inspector.originAcp}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">{m.inspector.project}</dt>
                <dd className="truncate font-medium text-[var(--ink-primary)]">
                  {summary.projectName}
                </dd>
              </div>
              {summary.model && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-[var(--ink-muted)]">{m.inspector.model}</dt>
                  <dd className="truncate font-mono text-[11.5px] text-[var(--ink-primary)]">
                    {summary.model}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">{m.inspector.totalTurns}</dt>
                <dd className="font-mono tabular-nums text-[var(--ink-primary)]">
                  {userTurns.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">{m.inspector.sessionId}</dt>
                <dd>
                  <button
                    type="button"
                    onClick={copyId}
                    className="inline-flex items-center gap-1 font-mono text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <span>{summary.id.slice(0, 8)}</span>
                    {copiedId ? (
                      <Check className="h-3 w-3 text-[var(--status-success)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                  </button>
                </dd>
              </div>
            </dl>

            {summary.projectPath && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--ink-muted)]">
                  <span>{m.inspector.workspaceDir}</span>
                  <button
                    type="button"
                    onClick={copyWorkspace}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    {copiedWorkspace ? (
                      <Check className="h-3 w-3 text-[var(--status-success)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedWorkspace ? m.common.copied : m.common.copy}</span>
                  </button>
                </div>
                <div className="break-all rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--ink-secondary)]">
                  {summary.projectPath}
                </div>
              </div>
            )}

            {ctxPct !== null && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span className="text-[var(--ink-muted)]">{m.inspector.contextWindow}</span>
                  <span className="font-mono tabular-nums text-[var(--ink-primary)]">
                    {ctxPct}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-active)]">
                  <div
                    className="h-full rounded-full bg-[var(--ink-primary)] transition-all duration-300"
                    style={{ width: `${ctxPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <span>{m.inspector.promptsOutline}</span>
                <span className="font-mono tabular-nums">
                  {turnQuery.trim()
                    ? `${filteredUserTurns.length}/${userTurns.length}`
                    : userTurns.length}
                </span>
              </div>
              {userTurns.length > 8 && (
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <input
                    type="text"
                    data-prompt-filter
                    value={turnQuery}
                    onChange={(e) => setTurnQuery(e.target.value)}
                    placeholder={m.inspector.filterPromptsPlaceholder}
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-7 text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                  />
                  {turnQuery && (
                    <button
                      type="button"
                      aria-label={m.inspector.clearPromptFilter}
                      onClick={() => setTurnQuery('')}
                      className="absolute right-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
              {userTurns.length === 0 ? (
                <p className="text-[12px] text-[var(--ink-muted)]">{m.inspector.noPromptsYet}</p>
              ) : filteredUserTurns.length === 0 ? (
                <p className="py-3 text-center text-[12px] text-[var(--ink-muted)]">
                  {m.inspector.noPromptsMatch(turnQuery)}
                </p>
              ) : (
                <div className="space-y-0.5">
                  {filteredUserTurns.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onJumpToTurn(t.index)}
                      className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      <span className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                        {t.index}.
                      </span>
                      <span className="line-clamp-2 min-w-0 flex-1 leading-snug">
                        {t.userMessage?.text}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
});
