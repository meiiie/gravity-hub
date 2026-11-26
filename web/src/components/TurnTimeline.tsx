import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Copy,
  Cpu,
  Download,
  FileDiff,
  FileText,
  Globe,
  History,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Wrench,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  ActivityClusterSegment,
  ActivityToolStep,
  ConversationTurn,
  EditDiffInfo,
  PlanStep,
  SessionFileChange,
  SubagentSegment,
} from '../domain/turn-grouping';
import {
  buildContextualDiffLines,
  describeToolCall,
  formatDuration,
  formatRelativeTime,
  parseUserMessageParts,
} from '../domain/turn-grouping';
import type { ApprovalRequest, ToolCallInfo } from '../types';
import { FileTypeBadge } from './FileTypeBadge';
import { MarkdownView, prewarmMarkdownBlocks } from './MarkdownView';
import { MatrixSpinner } from './StatusGlyph';

function StepIcon({ step }: { step: ActivityToolStep }) {
  if (step.verb === 'Analyzed' || step.verb === 'Edited' || step.verb === 'Created') {
    return <FileTypeBadge fileName={step.fileName} />;
  }
  const cls = 'h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]';
  if (step.verb === 'Ran') return <Terminal className={cls} />;
  if (step.verb === 'Searched') return <Globe className={cls} />;
  return <Wrench className={cls} />;
}

const UserMessageBubble = memo(function UserMessageBubble({
  text,
  images,
}: {
  text: string;
  images?: string[];
}) {
  const parts = useMemo(() => parseUserMessageParts(text), [text]);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const [zoomed, setZoomed] = useState(false);
  const lineCount = useMemo(() => text.split('\n').length, [text]);
  const isLong = text.length > 720 || lineCount > 11;
  const [expanded, setExpanded] = useState(false);

  const imageList = images ?? [];
  const lightboxSrc = lightboxIdx !== null ? imageList[lightboxIdx] ?? null : null;

  useEffect(() => {
    if (lightboxIdx === null) {
      setZoomed(false);
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxIdx(null);
      else if (e.key === 'ArrowRight' && imageList.length > 1) {
        setZoomed(false);
        setLightboxIdx((cur) => (cur === null ? null : (cur + 1) % imageList.length));
      } else if (e.key === 'ArrowLeft' && imageList.length > 1) {
        setZoomed(false);
        setLightboxIdx((cur) =>
          cur === null ? null : (cur - 1 + imageList.length) % imageList.length
        );
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [lightboxIdx, imageList.length]);

  const hasImages = imageList.length > 0;
  const hasText = text.trim().length > 0;

  return (
    <div className="flex flex-col items-end gap-1.5">
      {hasImages && (
        <div className="flex max-w-[88%] sm:max-w-[78%] flex-wrap justify-end gap-1.5">
          {imageList.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setLightboxIdx(i)}
              title="Xem ảnh phóng to"
              className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] transition hover:border-[var(--border-strong)]"
            >
              <img
                src={src}
                alt={`Ảnh đính kèm ${i + 1}`}
                loading="lazy"
                decoding="async"
                className="h-16 w-24 sm:h-20 sm:w-28 object-cover transition duration-200 group-hover:scale-[1.04]"
              />
            </button>
          ))}
        </div>
      )}

      {hasText && (
        <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl bg-[var(--bg-user-bubble)] px-4 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-[var(--ink-primary)]">
          <div className={isLong && !expanded ? 'relative max-h-[14.5rem] overflow-hidden' : ''}>
            {parts.map((part, idx) =>
              part.kind === 'file' ? (
                <button
                  key={`${part.path}-${idx}`}
                  type="button"
                  title={`Sao chép đường dẫn: ${part.path}`}
                  onClick={() => {
                    void navigator.clipboard?.writeText(part.path).then(() => {
                      setCopiedPath(part.path);
                      window.setTimeout(() => setCopiedPath(null), 1300);
                    });
                  }}
                  className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-[var(--bg-file-chip)] px-1.5 py-0.5 align-baseline font-mono text-[12px] text-[var(--ink-code-inline)] transition hover:opacity-85"
                >
                  {copiedPath === part.path ? (
                    <Check className="h-3 w-3 shrink-0 text-[var(--status-success)]" />
                  ) : (
                    <FileText className="h-3 w-3 shrink-0 opacity-80" />
                  )}
                  <span>{part.name}</span>
                </button>
              ) : (
                <span key={idx}>{part.value}</span>
              )
            )}
            {isLong && !expanded && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[var(--bg-user-bubble)] to-transparent" />
            )}
          </div>
          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
            >
              <span>{expanded ? 'Thu gọn' : `Xem đầy đủ (${lineCount} dòng)`}</span>
            </button>
          )}
        </div>
      )}

      {lightboxSrc && lightboxIdx !== null && (
        <div
          onClick={() => setLightboxIdx(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-md"
        >
          {/* Top bar controls */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute inset-x-4 top-4 flex items-center justify-between"
          >
            <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11.5px] tabular-nums text-white/85 backdrop-blur-sm">
              {lightboxIdx + 1} / {imageList.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={zoomed ? 'Thu nhỏ ảnh' : 'Phóng to ảnh'}
                onClick={() => setZoomed((z) => !z)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              >
                {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
              </button>
              <a
                href={lightboxSrc}
                download
                aria-label="Tải ảnh"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
              </a>
              <button
                type="button"
                aria-label="Đóng ảnh"
                onClick={() => setLightboxIdx(null)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          {imageList.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Ảnh trước"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomed(false);
                  setLightboxIdx((lightboxIdx - 1 + imageList.length) % imageList.length);
                }}
                className="absolute left-3 sm:left-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Ảnh tiếp theo"
                onClick={(e) => {
                  e.stopPropagation();
                  setZoomed(false);
                  setLightboxIdx((lightboxIdx + 1) % imageList.length);
                }}
                className="absolute right-3 sm:right-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[86dvh] max-w-[92vw] overflow-auto rounded-xl"
          >
            <img
              src={lightboxSrc}
              alt={`Ảnh phóng to ${lightboxIdx + 1}`}
              onClick={() => setZoomed((z) => !z)}
              className={`gh-popover-in rounded-xl border border-white/15 object-contain shadow-2xl transition-transform duration-200 ${
                zoomed
                  ? 'max-h-none max-w-none cursor-zoom-out scale-100'
                  : 'max-h-[84dvh] max-w-[90vw] cursor-zoom-in'
              }`}
              style={zoomed ? { width: 'min(1600px, 180vw)' } : undefined}
            />
          </div>
        </div>
      )}
    </div>
  );
});

function UnifiedDiffView({ diff }: { diff: EditDiffInfo }) {
  const lines = useMemo(
    () => buildContextualDiffLines(diff.target, diff.replacement, 52),
    [diff.target, diff.replacement]
  );

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11.5px] leading-relaxed">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
        <span className="truncate">{diff.filePath}</span>
        <span className="shrink-0 tabular-nums">
          <span className="text-[var(--diff-add-ink)]">+{diff.added}</span>{' '}
          <span className="text-[var(--diff-del-ink)]">-{diff.removed}</span>
        </span>
      </div>
      <div className="max-h-60 overflow-auto py-1">
        {lines.map((row, i) =>
          row.kind === 'ellipsis' ? (
            <div
              key={`e-${i}`}
              className="px-2.5 py-0.5 text-[10.5px] italic text-[var(--ink-muted)] opacity-75"
            >
              {row.text}
            </div>
          ) : (
            <div
              key={`${row.kind}-${i}`}
              className={`flex px-2.5 ${
                row.kind === 'del'
                  ? 'bg-[var(--diff-del-bg)] text-[var(--diff-del-ink)]'
                  : row.kind === 'add'
                    ? 'bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]'
                    : 'text-[var(--ink-muted)]'
              }`}
            >
              <span className="w-4 shrink-0 select-none opacity-75">
                {row.kind === 'del' ? '-' : row.kind === 'add' ? '+' : ' '}
              </span>
              <span className="whitespace-pre-wrap break-all">{row.text || ' '}</span>
            </div>
          )
        )}
      </div>
    </div>
  );
}

const StepsChecklist = memo(function StepsChecklist({ steps }: { steps: PlanStep[] }) {
  return (
    <div className="my-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 px-3.5 py-2.5 space-y-2">
      {steps.map((st, idx) => (
        <div key={`${st.title}-${idx}`} className="flex items-center gap-2.5 text-[12.5px]">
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
const TurnChangesCard = memo(function TurnChangesCard({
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
    <div className="mt-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)]/55">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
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

/**
 * Zero-hidden-DOM accordion: never mounts or computes collapsed children (no eager
 * `JSON.stringify`, diff grids, or hidden `<pre>` trees), yet preserves smooth CSS-grid
 * open/close animation and unmounts cleanly 240 ms after closing.
 */
function LazyAccordion({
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

function ActivityCluster({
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
  const [openThoughts, setOpenThoughts] = useState(defaultThoughtsOpen);

  // Auto-open live active cluster while streaming, keep user override intact afterward
  useEffect(() => {
    if (defaultOpen) setOpenSteps(true);
  }, [defaultOpen]);

  const totalPlan = cluster.planSteps.length;
  const donePlan = cluster.planSteps.filter((s) => s.status === 'done').length;
  const dur = formatDuration(cluster.durationSec);
  const hasDetails = cluster.actionSteps.length > 0 || cluster.thoughtSteps.length > 0;

  return (
    <div className="my-1">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <button
          type="button"
          disabled={!hasDetails}
          onClick={() => hasDetails && setOpenSteps((v) => !v)}
          className="inline-flex max-w-full items-center gap-1.5 rounded-md py-0.5 text-left text-[12.5px] text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)] disabled:cursor-default"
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
            <div className="mt-1 mb-2 space-y-0.5 pl-1">
              {cluster.actionSteps.map((step) => (
                <ToolStepRow key={step.id} step={step} />
              ))}

              {cluster.thoughtSteps.length > 0 && (
                <div className="pt-0.5">
                  <button
                    type="button"
                    onClick={() => setOpenThoughts((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[11.5px] text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)]"
                  >
                    <Brain className="h-3 w-3" />
                    <span>Thought process ({cluster.thoughtSteps.length})</span>
                    <ChevronRight
                      className={`h-3 w-3 transition-transform duration-150 ${
                        openThoughts ? 'rotate-90' : ''
                      }`}
                    />
                  </button>
                  <LazyAccordion open={openThoughts}>
                    {() => (
                      <div className="mt-1 ml-2 space-y-2 border-l border-[var(--border-subtle)] pl-3">
                        {cluster.thoughtSteps.map((th) => (
                          <div
                            key={th.id}
                            className="max-h-52 overflow-y-auto text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-muted)]"
                          >
                            {th.text}
                          </div>
                        ))}
                      </div>
                    )}
                  </LazyAccordion>
                </div>
              )}
            </div>
          )}
        </LazyAccordion>
      )}
    </div>
  );
}

function SubagentInlineRow({ seg }: { seg: SubagentSegment }) {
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

function TurnFooter({ turn }: { turn: ConversationTurn }) {
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState<'up' | 'down' | null>(null);
  const [showMeta, setShowMeta] = useState(false);

  const combinedText = turn.segments
    .filter((s) => s.kind === 'assistant')
    .map((s) => s.text)
    .join('\n\n');

  if (!combinedText) return null;

  const rel = formatRelativeTime(turn.lastTimestamp);

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11.5px] text-[var(--ink-muted)]">
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(combinedText).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
        title="Sao chép phản hồi"
        aria-label="Sao chép phản hồi"
        className="inline-flex items-center gap-1 rounded-md p-1 transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setRating((r) => (r === 'up' ? null : 'up'))}
        title="Hữu ích"
        aria-label="Đánh giá hữu ích"
        aria-pressed={rating === 'up'}
        className={`inline-flex items-center rounded-md p-1 transition ${
          rating === 'up'
            ? 'text-[var(--ink-primary)] bg-[var(--bg-hover)]'
            : 'hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
        }`}
      >
        <ThumbsUp className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => setRating((r) => (r === 'down' ? null : 'down'))}
        title="Chưa tốt"
        aria-label="Đánh giá chưa tốt"
        aria-pressed={rating === 'down'}
        className={`inline-flex items-center rounded-md p-1 transition ${
          rating === 'down'
            ? 'text-[var(--status-error)] bg-[var(--status-error-bg)]'
            : 'hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
        }`}
      >
        <ThumbsDown className="h-3.5 w-3.5" />
      </button>

      {rel && <span className="ml-1 tabular-nums">{rel}</span>}

      {(turn.model || turn.usage) && (
        <button
          type="button"
          onClick={() => setShowMeta((v) => !v)}
          className="ml-1 rounded px-1.5 py-0.5 font-mono text-[10.5px] opacity-65 transition hover:bg-[var(--bg-hover)] hover:opacity-100"
        >
          {showMeta
            ? `${turn.model ?? ''}${
                turn.usage
                  ? ` · ${turn.usage.inputTokens.toLocaleString()} in · ${turn.usage.outputTokens.toLocaleString()} out`
                  : ''
              }`
            : turn.model ?? 'tokens'}
        </button>
      )}
    </div>
  );
}

export function LiveApprovalCard({
  approval,
  onRespond,
}: {
  approval: ApprovalRequest;
  onRespond: (requestId: string, optionId: string | null, cancelled: boolean) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--status-approval)]/40 bg-[var(--status-approval-bg)] p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-approval)]" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="text-[13px] font-semibold text-[var(--status-approval-ink)]">
            {approval.isQuestion ? 'Agent đang hỏi ý kiến' : 'Yêu cầu cấp quyền'}: {approval.title}
          </div>
          {approval.command && (
            <pre className="m-0 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 font-mono text-[12px] text-[var(--ink-primary)]">
              {approval.command}
            </pre>
          )}
          <div className="flex flex-wrap gap-2 pt-0.5">
            {approval.options.map((opt) => (
              <button
                key={opt.optionId}
                type="button"
                onClick={() => onRespond(approval.requestId, opt.optionId, false)}
                title={opt.warning ?? opt.label}
                className="rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)]"
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onRespond(approval.requestId, null, true)}
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
            >
              Từ chối
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const INITIAL_VISIBLE_TURNS = 8;
const LOAD_MORE_BATCH = 2;

const TurnSection = memo(function TurnSection({
  turn,
  isLastTurn,
  isRunning,
  hasBackgroundTasks,
  autoExpandActive,
  showThoughtsByDefault,
  onOpenChanges,
}: {
  turn: ConversationTurn;
  isLastTurn: boolean;
  isRunning: boolean;
  hasBackgroundTasks: boolean;
  autoExpandActive: boolean;
  showThoughtsByDefault: boolean;
  onOpenChanges: () => void;
}) {
  const isTurnRunning = isLastTurn && isRunning;
  const showInlineLiveChecklist = isTurnRunning && turn.latestPlanSteps.length > 0;

  return (
    <section
      id={`turn-${turn.index}`}
      className={`space-y-3 scroll-mt-16 ${isLastTurn ? '' : 'gh-turn-section'}`}
    >
      {turn.userMessage && (
        <UserMessageBubble text={turn.userMessage.text} images={turn.userMessage.images} />
      )}

      {turn.segments.map((seg, sIdx) => {
        const isTrailingLiveCluster =
          autoExpandActive &&
          isTurnRunning &&
          seg.kind === 'activity' &&
          sIdx === turn.segments.length - 1;
        if (seg.kind === 'activity') {
          return (
            <ActivityCluster
              key={seg.id}
              cluster={seg}
              defaultOpen={isTrailingLiveCluster}
              defaultThoughtsOpen={showThoughtsByDefault}
            />
          );
        }
        if (seg.kind === 'subagent') {
          return <SubagentInlineRow key={seg.id} seg={seg} />;
        }
        if (seg.kind === 'assistant') {
          return <MarkdownView key={seg.id} text={seg.text} />;
        }
        return (
          <div
            key={seg.id}
            className={`rounded-xl border px-3.5 py-2.5 text-[12.5px] ${
              seg.level === 'error'
                ? 'border-[var(--status-error)]/30 bg-[var(--status-error-bg)] text-[var(--status-error)]'
                : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)]'
            }`}
          >
            {seg.text}
          </div>
        );
      })}

      {/* Live checklist card rendered directly in-flow while the turn is running (Official Antigravity parity) */}
      {showInlineLiveChecklist && <StepsChecklist steps={turn.latestPlanSteps} />}

      {/* End-of-turn `N files changed +A -D >  [Review]` summary bar */}
      {!isTurnRunning && turn.fileChanges.length > 0 && (
        <TurnChangesCard
          files={turn.fileChanges}
          totalAdded={turn.totalAdded}
          totalRemoved={turn.totalRemoved}
          onReview={onOpenChanges}
        />
      )}

      {/* Subtle Official Antigravity background daemon indicator when turn finished cleanly */}
      {isLastTurn && !isTurnRunning && hasBackgroundTasks && (
        <div className="pt-0.5 text-[12px] text-[var(--ink-muted)]">1 task running</div>
      )}

      {!isTurnRunning && <TurnFooter turn={turn} />}
    </section>
  );
});

export const TurnTimeline = memo(function TurnTimeline({
  sessionId,
  turns,
  liveTools,
  streamThought,
  streamText,
  isRunning,
  hasBackgroundTasks = false,
  autoExpandActive = true,
  showThoughtsByDefault = false,
  revealTurnIndex = null,
  scrollContainerRef,
  approvals,
  onRespondApproval,
  onOpenChanges,
}: {
  sessionId?: string | null;
  turns: ConversationTurn[];
  liveTools: ToolCallInfo[];
  streamThought: string;
  streamText: string;
  isRunning: boolean;
  hasBackgroundTasks?: boolean;
  autoExpandActive?: boolean;
  showThoughtsByDefault?: boolean;
  revealTurnIndex?: number | null;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  approvals: ApprovalRequest[];
  onRespondApproval: (requestId: string, optionId: string | null, cancelled: boolean) => void;
  onOpenChanges: () => void;
}) {
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_TURNS);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const prependScrollHeightRef = useRef<number | null>(null);
  const autoRevealReadyRef = useRef(false);

  // Reset window cleanly on session switch so initial paint stays < 800 DOM nodes
  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_TURNS);
    autoRevealReadyRef.current = false;
    const timer = window.setTimeout(() => {
      autoRevealReadyRef.current = true;
    }, 450);
    return () => window.clearTimeout(timer);
  }, [sessionId]);

  const lastAutoLoadAtRef = useRef(0);

  const loadOlderTurns = useCallback(() => {
    const scroller = scrollContainerRef?.current;
    if (scroller) {
      prependScrollHeightRef.current = scroller.scrollHeight;
    }
    startTransition(() => {
      setVisibleCount((c) => c + LOAD_MORE_BATCH);
    });
  }, [scrollContainerRef]);

  // Preserve exact scroll viewport anchor whenever older turns prepend at the top
  useLayoutEffect(() => {
    const prevHeight = prependScrollHeightRef.current;
    if (prevHeight === null) return;
    prependScrollHeightRef.current = null;
    const scroller = scrollContainerRef?.current;
    if (!scroller) return;
    const delta = scroller.scrollHeight - prevHeight;
    if (delta > 0) {
      scroller.scrollTop += delta;
    }
  }, [visibleCount, scrollContainerRef]);

  // If the user jumps to an older turn from Inspector, reveal up to that turn immediately
  useEffect(() => {
    if (revealTurnIndex === null || turns.length === 0) return;
    const needed = turns.length - revealTurnIndex + 2;
    if (needed > visibleCount) {
      setVisibleCount(needed);
    }
  }, [revealTurnIndex, turns.length, visibleCount]);

  const hiddenCount = Math.max(0, turns.length - visibleCount);

  // Idle-warm Markdown HTML cache for upcoming hidden turns so upward scroll never stalls
  useEffect(() => {
    if (hiddenCount <= 0) return;
    const start = Math.max(0, hiddenCount - 14);
    const texts: string[] = [];
    for (let i = hiddenCount - 1; i >= start; i -= 1) {
      const turn = turns[i];
      if (!turn) continue;
      for (const seg of turn.segments) {
        if (seg.kind === 'assistant' && seg.text) {
          texts.push(seg.text);
        }
      }
    }
    return prewarmMarkdownBlocks(texts);
  }, [sessionId, hiddenCount, turns]);

  // Seamless zero-jank infinite upward glide when scrolling near the top (cooldown-guarded)
  useEffect(() => {
    if (hiddenCount <= 0) return;
    const sentinel = topSentinelRef.current;
    const root = scrollContainerRef?.current ?? null;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const now = performance.now();
        if (
          entries[0]?.isIntersecting &&
          autoRevealReadyRef.current &&
          now - lastAutoLoadAtRef.current > 180
        ) {
          lastAutoLoadAtRef.current = now;
          loadOlderTurns();
        }
      },
      { root, rootMargin: '280px 0px 0px 0px' }
    );
    io.observe(sentinel);
    return () => io.disconnect();
  }, [hiddenCount, scrollContainerRef, loadOlderTurns]);

  const visibleTurns = useMemo(
    () => (hiddenCount > 0 ? turns.slice(hiddenCount) : turns),
    [turns, hiddenCount]
  );

  const lastTurn = turns[turns.length - 1];
  const lastSeg = lastTurn?.segments[lastTurn.segments.length - 1];
  const trailingClusterShowsFocus =
    lastSeg?.kind === 'activity' && Boolean(lastSeg.focusTitle);
  const liveStatusLabel = trailingClusterShowsFocus
    ? 'Working'
    : lastTurn?.latestFocus || 'Working';

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-6 pb-10">
      {hiddenCount > 0 && (
        <div ref={topSentinelRef} className="flex justify-center">
          <button
            type="button"
            onClick={loadOlderTurns}
            className="gh-pressable inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <History className="h-3.5 w-3.5 opacity-75" />
            <span>
              Hiển thị thêm {Math.min(hiddenCount, LOAD_MORE_BATCH)} / {hiddenCount} lượt trước đó
            </span>
          </button>
        </div>
      )}

      {visibleTurns.map((turn, idx) => {
        const isLastTurn = idx === visibleTurns.length - 1;
        return (
          <TurnSection
            key={turn.id}
            turn={turn}
            isLastTurn={isLastTurn}
            isRunning={isRunning}
            hasBackgroundTasks={hasBackgroundTasks}
            autoExpandActive={autoExpandActive}
            showThoughtsByDefault={showThoughtsByDefault}
            onOpenChanges={onOpenChanges}
          />
        );
      })}

      {/* Active in-flight stream with authentic Antigravity Shine sweep (never duplicates cluster title) */}
      {(isRunning || liveTools.length > 0 || streamThought || streamText) && (
        <section className="space-y-2.5">
          {liveTools.length > 0 && (
            <div className="space-y-1">
              {liveTools.map((tool) => {
                const info = describeToolCall(tool);
                return (
                  <div key={tool.id} className="flex items-center gap-2 text-[12.5px]">
                    <span className="text-[var(--ink-muted)]">{info.label}</span>
                    {info.fileName && <FileTypeBadge fileName={info.fileName} />}
                    <span className="truncate font-medium gh-shine">
                      {info.fileName || info.detail || tool.name}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {streamThought && (
            <div className="border-l border-[var(--border-subtle)] pl-3 space-y-1">
              <div className="text-[12.5px] font-medium gh-shine">Thinking...</div>
              <div className="max-h-40 overflow-y-auto text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-muted)]">
                {streamThought}
              </div>
            </div>
          )}

          {streamText ? (
            <MarkdownView text={streamText} isStreaming />
          ) : (
            isRunning &&
            !streamThought &&
            liveTools.length === 0 && (
              <div className="text-[13px] font-medium gh-shine">{liveStatusLabel}</div>
            )
          )}
        </section>
      )}

      {approvals.map((req) => (
        <LiveApprovalCard
          key={req.requestId}
          approval={req}
          onRespond={onRespondApproval}
        />
      ))}
    </div>
  );
});
