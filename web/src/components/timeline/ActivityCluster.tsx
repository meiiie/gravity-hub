import { memo, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Cpu,
  FileDiff,
  Globe,
  Sparkles,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  formatDuration,
  type ActivityClusterSegment,
  type ActivityToolStep,
  type PlanStep,
  type SessionFileChange,
  type SubagentSegment,
} from '../../domain/turn-grouping';
import { FileTypeBadge } from '../FileTypeBadge';
import { MatrixSpinner } from '../StatusGlyph';
import { UnifiedDiffView } from './DiffView';
import { ThoughtStepRow } from './ThoughtProcess';

function StepIcon({ step }: { step: ActivityToolStep }) {
  if (step.verb === 'Analyzed' || step.verb === 'Edited' || step.verb === 'Created') {
    return <FileTypeBadge fileName={step.fileName} />;
  }
  const cls = 'h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]';
  if (step.verb === 'Ran') return <Terminal className={cls} />;
  if (step.verb === 'Searched') return <Globe className={cls} />;
  return <Wrench className={cls} />;
}

/**
 * Zero-hidden-DOM accordion: never mounts or computes collapsed children (no eager
 * `JSON.stringify`, diff grids, or hidden `<pre>` trees), yet preserves smooth CSS-grid
 * open/close animation and unmounts cleanly 240 ms after closing.
 */
export function LazyAccordion({
  open,
  children,
}: {
  open: boolean;
  children: () => React.ReactNode;
}) {
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      const id = window.requestAnimationFrame(() => setVisible(true));
      return () => window.cancelAnimationFrame(id);
    }
    setVisible(false);
    const timer = window.setTimeout(() => setMounted(false), 240);
    return () => window.clearTimeout(timer);
  }, [open]);

  if (!mounted) return null;
  return (
    <div className="gh-accordion" data-open={visible}>
      <div className="gh-accordion-inner">{children()}</div>
    </div>
  );
}

export const StepsChecklist = memo(function StepsChecklist({ steps }: { steps: PlanStep[] }) {
  return (
    <div className="my-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 space-y-1.5">
      {steps.map((st, idx) => (
        <div key={`${st.title}-${idx}`} className="flex items-center gap-2.5 text-[12px]">
          {st.status === 'done' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
          ) : st.status === 'in_progress' ? (
            <MatrixSpinner className="h-3 w-3 shrink-0" />
          ) : st.status === 'failed' ? (
            <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-error)]" />
          ) : (
            <Circle className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-55" />
          )}
          <span
            className={
              st.status === 'done'
                ? 'text-[var(--ink-muted)] line-through decoration-[var(--border-strong)]'
                : st.status === 'in_progress'
                  ? 'font-medium text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)]'
            }
          >
            {st.title}
          </span>
        </div>
      ))}
    </div>
  );
});

/** Official Antigravity end-of-turn `N files changed +A -D >  [Review]` summary bar. */
export const TurnChangesCard = memo(function TurnChangesCard({
  files,
  totalAdded,
  totalRemoved,
  onReview,
}: {
  files: SessionFileChange[];
  totalAdded: number;
  totalRemoved: number;
  onReview: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  if (files.length === 0) return null;

  return (
    <div className="mt-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-code-block)]">
      <div className="flex items-center justify-between gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex min-w-0 items-center gap-2 text-left text-[12.5px] transition hover:text-[var(--ink-primary)]"
        >
          <span className="font-medium text-[var(--ink-body)]">
            {files.length} {files.length === 1 ? 'file' : 'files'} changed
          </span>
          {(totalAdded > 0 || totalRemoved > 0) && (
            <span className="inline-flex items-center gap-1.5 font-mono text-[11.5px] tabular-nums">
              <span className="text-[var(--diff-add-ink)]">+{totalAdded}</span>
              <span className="text-[var(--diff-del-ink)]">-{totalRemoved}</span>
            </span>
          )}
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
              expanded ? 'rotate-90' : ''
            }`}
          />
        </button>

        <button
          type="button"
          onClick={onReview}
          className="gh-pressable inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-2.5 py-1 text-[12px] font-medium text-[var(--ink-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
        >
          <FileDiff className="h-3.5 w-3.5 text-[var(--ink-secondary)]" />
          <span>Review</span>
        </button>
      </div>

      <LazyAccordion open={expanded}>
        {() => (
          <div className="border-t border-[var(--border-subtle)] px-2.5 py-1.5 space-y-0.5">
            {files.map((f) => (
              <div
                key={f.filePath}
                className="flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px]"
              >
                <FileTypeBadge fileName={f.fileName} />
                <span className="min-w-0 flex-1 truncate text-[var(--ink-body)]">{f.fileName}</span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums">
                  <span className="text-[var(--diff-add-ink)]">+{f.added}</span>{' '}
                  <span className="text-[var(--diff-del-ink)]">-{f.removed}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </LazyAccordion>
    </div>
  );
});

function ToolStepRow({ step }: { step: ActivityToolStep }) {
  const [open, setOpen] = useState(false);
  const hasPayload = Boolean(
    step.editDiff ||
      step.commandInfo ||
      step.unwrappedInput ||
      step.outputText ||
      step.tool.output !== undefined
  );
  const showDiffStats = step.linesAdded !== undefined && step.linesRemoved !== undefined;

  return (
    <div className="min-w-0">
      <button
        type="button"
        disabled={!hasPayload}
        onClick={() => hasPayload && setOpen((v) => !v)}
        className="group flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-[12.5px] transition hover:bg-[var(--bg-hover)] disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span className="shrink-0 text-[var(--ink-muted)]">{step.label}</span>
        <StepIcon step={step} />
        <span className="min-w-0 truncate text-[var(--ink-body)] group-hover:text-[var(--ink-primary)]">
          {step.fileName || step.detail || step.tool.name}
          {step.lineRange && (
            <span className="ml-1 font-mono text-[11.5px] text-[var(--ink-muted)]">
              {step.lineRange}
            </span>
          )}
        </span>
        {showDiffStats && (
          <span className="ml-1 inline-flex shrink-0 items-center gap-1 font-mono text-[11.5px] tabular-nums">
            <span className="text-[var(--diff-add-ink)]">+{step.linesAdded}</span>
            <span className="text-[var(--diff-del-ink)]">-{step.linesRemoved}</span>
          </span>
        )}
        {hasPayload && (
          <ChevronRight
            className={`ml-auto h-3 w-3 shrink-0 text-[var(--ink-muted)] opacity-0 group-hover:opacity-100 transition-all duration-150 ${
              open ? 'rotate-90 opacity-100' : ''
            }`}
          />
        )}
      </button>

      {hasPayload && (
        <LazyAccordion open={open}>
          {() => {
            const inputStr =
              !step.editDiff && !step.commandInfo && step.unwrappedInput
                ? JSON.stringify(step.unwrappedInput, null, 2)
                : null;
            const outputStr =
              step.outputText ??
              (step.tool.output !== undefined ? JSON.stringify(step.tool.output, null, 2) : null);
            return (
              <div className="mt-1 mb-2 ml-4 space-y-2">
                {step.editDiff && <UnifiedDiffView diff={step.editDiff} />}

                {step.commandInfo && (
                  <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11.5px]">
                    <div className="border-b border-[var(--border-subtle)] px-2.5 py-1 text-[10.5px] text-[var(--ink-muted)]">
                      $ {step.commandInfo.summary || 'shell'}
                    </div>
                    <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap break-all px-2.5 py-2 text-[var(--ink-primary)]">
                      {step.commandInfo.command}
                    </pre>
                  </div>
                )}

                {inputStr && (
                  <pre className="m-0 max-h-44 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-2.5 font-mono text-[11px] whitespace-pre-wrap break-all text-[var(--ink-secondary)]">
                    {inputStr}
                  </pre>
                )}

                {outputStr && (
                  <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11px]">
                    {step.exitCode !== undefined && (
                      <div className="flex justify-end border-b border-[var(--border-subtle)] px-2.5 py-1 text-[10px] tabular-nums text-[var(--ink-muted)]">
                        exit {step.exitCode}
                      </div>
                    )}
                    <pre className="m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all p-2.5 text-[var(--ink-body)]">
                      {outputStr}
                    </pre>
                  </div>
                )}
              </div>
            );
          }}
        </LazyAccordion>
      )}
    </div>
  );
}

export function ActivityCluster({
  cluster,
  defaultOpen = false,
  defaultThoughtsOpen = false,
}: {
  cluster: ActivityClusterSegment;
  defaultOpen?: boolean;
  defaultThoughtsOpen?: boolean;
}) {
  const [openSteps, setOpenSteps] = useState(defaultOpen);
  const [openChecklist, setOpenChecklist] = useState(false);
  const [streamFilter, setStreamFilter] = useState<'all' | 'thoughts' | 'tools'>('all');
  const [bulkThoughtToggle, setBulkThoughtToggle] = useState<{
    open: boolean;
    seq: number;
  } | null>(defaultThoughtsOpen ? { open: true, seq: 0 } : null);

  useEffect(() => {
    if (defaultOpen) setOpenSteps(true);
  }, [defaultOpen]);

  const totalPlan = cluster.planSteps.length;
  const donePlan = cluster.planSteps.filter((s) => s.status === 'done').length;
  const dur = formatDuration(cluster.durationSec);
  const hasDetails = cluster.steps.length > 0;
  const isSingleThoughtOnly = cluster.toolCount === 0 && cluster.thoughtCount === 1;
  const showFilterBar = cluster.thoughtCount > 0 && cluster.toolCount > 0 && cluster.steps.length >= 4;
  const showPureThoughtBulkBar = cluster.toolCount === 0 && cluster.thoughtCount >= 2;

  const visibleSteps =
    streamFilter === 'thoughts'
      ? cluster.thoughtSteps
      : streamFilter === 'tools'
        ? cluster.actionSteps
        : cluster.steps;

  const toggleAllThoughts = () =>
    setBulkThoughtToggle((cur) => ({ open: !(cur?.open ?? false), seq: (cur?.seq ?? 0) + 1 }));

  return (
    <div className="my-1" data-activity-cluster>
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <button
          type="button"
          disabled={!hasDetails}
          onClick={() => hasDetails && setOpenSteps((v) => !v)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md px-1.5 -ml-1.5 py-0.5 text-left text-[12.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:cursor-default disabled:hover:bg-transparent"
        >
          <span className="truncate">{cluster.summaryText}</span>
          {cluster.focusTitle && dur && (
            <span className="shrink-0 font-mono text-[11.5px] tabular-nums text-[var(--ink-muted)]">
              {dur}
            </span>
          )}
          {hasDetails &&
            (openSteps ? (
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
            ))}
        </button>

        {cluster.thoughtCount > 0 && cluster.toolCount > 0 && (
          <button
            type="button"
            data-thought-summary-pill
            onClick={() => {
              if (!openSteps) {
                setOpenSteps(true);
                setStreamFilter('thoughts');
                if (cluster.thoughtCount === 1) {
                  setBulkThoughtToggle((cur) => ({ open: true, seq: (cur?.seq ?? 0) + 1 }));
                }
              } else if (streamFilter === 'thoughts') {
                setStreamFilter('all');
              } else {
                setStreamFilter('thoughts');
              }
            }}
            title="Xem chuỗi suy luận theo đúng thứ tự thời gian"
            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11.5px] tabular-nums transition ${
              openSteps && streamFilter === 'thoughts'
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Sparkles className="h-3 w-3 opacity-80" />
            <span>
              {cluster.thoughtCount === 1 ? '1 thought' : `${cluster.thoughtCount} thoughts`}
            </span>
          </button>
        )}

        {totalPlan > 0 && (
          <button
            type="button"
            onClick={() => setOpenChecklist((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[12px] tabular-nums text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            {donePlan === totalPlan ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
            ) : (
              <Circle className="h-3 w-3 opacity-70" />
            )}
            <span>
              {donePlan}/{totalPlan} steps
            </span>
          </button>
        )}
      </div>

      {totalPlan > 0 && (
        <LazyAccordion open={openChecklist}>
          {() => <StepsChecklist steps={cluster.planSteps} />}
        </LazyAccordion>
      )}

      {hasDetails && (
        <LazyAccordion open={openSteps}>
          {() => (
            <div className="mt-1.5 mb-2 space-y-1 pl-0.5">
              {showFilterBar && (
                <div
                  data-cluster-filter-bar
                  className="mb-1.5 flex flex-wrap items-center justify-between gap-2 rounded-[9px] border border-[var(--border-subtle)] bg-[var(--bg-code-block)]/70 px-2 py-1"
                >
                  <div className="inline-flex items-center gap-0.5 text-[11px]">
                    {(
                      [
                        ['all', `Dòng thời gian (${cluster.steps.length})`],
                        ['thoughts', `Suy luận (${cluster.thoughtCount})`],
                        ['tools', `Thao tác (${cluster.toolCount})`],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        data-cluster-filter={id}
                        onClick={() => setStreamFilter(id)}
                        className={`rounded-md px-2 py-0.5 font-medium transition ${
                          streamFilter === id
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {streamFilter !== 'tools' && cluster.thoughtCount > 0 && (
                    <button
                      type="button"
                      data-toggle-all-thoughts
                      onClick={toggleAllThoughts}
                      className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      {bulkThoughtToggle?.open ? 'Thu gọn suy luận' : 'Bung tất cả suy luận'}
                    </button>
                  )}
                </div>
              )}

              {showPureThoughtBulkBar && (
                <div className="mb-1 flex justify-end">
                  <button
                    type="button"
                    data-toggle-all-thoughts
                    onClick={toggleAllThoughts}
                    className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    {bulkThoughtToggle?.open ? 'Thu gọn suy luận' : 'Bung tất cả suy luận'}
                  </button>
                </div>
              )}

              <div className="space-y-0.5">
                {visibleSteps.map((step) =>
                  step.kind === 'thought' ? (
                    <ThoughtStepRow
                      key={step.id}
                      step={step}
                      totalThoughts={cluster.thoughtCount}
                      forceOpenSignal={bulkThoughtToggle}
                      defaultOpen={isSingleThoughtOnly}
                      emphasized={streamFilter === 'thoughts' || cluster.toolCount === 0}
                    />
                  ) : (
                    <ToolStepRow key={step.id} step={step} />
                  )
                )}
              </div>
            </div>
          )}
        </LazyAccordion>
      )}
    </div>
  );
}

export function SubagentInlineRow({ seg }: { seg: SubagentSegment }) {
  const [open, setOpen] = useState(false);
  const isBrowser = seg.typeName.toLowerCase().includes('browser');

  return (
    <div className="my-1.5">
      <button
        type="button"
        disabled={!seg.prompt}
        onClick={() => seg.prompt && setOpen((v) => !v)}
        className="inline-flex max-w-full items-center gap-2 rounded-lg py-1 pr-2 text-[12.5px] text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)] disabled:cursor-default"
      >
        {isBrowser ? (
          <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        ) : (
          <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        )}
        <span className="truncate">Started {seg.role}</span>
        {seg.prompt && (
          <ChevronRight
            className={`h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
              open ? 'rotate-90' : ''
            }`}
          />
        )}
      </button>

      {seg.prompt && (
        <LazyAccordion open={open}>
          {() => (
            <div className="mt-1 mb-2 ml-1 max-h-44 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-secondary)]">
              {seg.prompt}
            </div>
          )}
        </LazyAccordion>
      )}
    </div>
  );
}
