import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, History, ThumbsDown, ThumbsUp } from 'lucide-react';
import { formatModelDisplayName } from '../domain/model-catalog';
import {
  describeToolCall,
  formatRelativeTime,
  type ConversationTurn,
} from '../domain/turn-grouping';
import { useI18n } from '../i18n';
import type { ApprovalRequest, BackgroundTaskInfo, RunStatus, ToolCallInfo } from '../types';
import { copyTextUniversal, triggerNativeHaptic } from '../lib/nativeBridge';
import { FileTypeBadge } from './FileTypeBadge';
import { MarkdownView, prewarmMarkdownBlocks } from './MarkdownView';
import {
  ActivityCluster,
  StepsChecklist,
  SubagentInlineRow,
  TurnChangesCard,
} from './timeline/ActivityCluster';
import { BackgroundTasksBar } from './timeline/BackgroundTasksBar';
import { LiveStreamingThought } from './timeline/ThoughtProcess';
import { UserMessageBubble } from './timeline/UserMessageBubble';

const INITIAL_VISIBLE_MOBILE = 6;
const INITIAL_VISIBLE_DESKTOP = 12;
const LOAD_MORE_MOBILE = 3;
const LOAD_MORE_DESKTOP = 6;
const OFFSCREEN_RECYCLE_OVERSCAN_MOBILE = 2600;
const OFFSCREEN_RECYCLE_OVERSCAN_DESKTOP = 3400;
const EMPTY_BG_TASKS: BackgroundTaskInfo[] = [];

function isCompactMobileViewport(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(max-width: 767px)').matches
    : false;
}

function formatCompactCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

const TurnFooter = memo(function TurnFooter({ turn }: { turn: ConversationTurn }) {
  const { locale, m } = useI18n();
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState<'up' | 'down' | null>(null);
  const [showMeta, setShowMeta] = useState(false);

  const combinedText = useMemo(
    () =>
      turn.segments
        .filter((s) => s.kind === 'assistant')
        .map((s) => s.text)
        .join('\n\n'),
    [turn.segments]
  );

  if (!combinedText) return null;

  const rel = formatRelativeTime(turn.lastTimestamp, locale);

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11.5px] text-[var(--ink-muted)]">
      <button
        type="button"
        onClick={() => {
          void copyTextUniversal(combinedText).then((ok) => {
            if (!ok) return;
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
        data-turn-copy-btn
        title={m.timeline.copyReply}
        aria-label={m.timeline.copyReply}
        className="inline-flex items-center gap-1 rounded-md p-1 transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
            <span className="text-[11px] text-[var(--status-success)]">{m.common.copied}</span>
          </>
        ) : (
          <Copy className="h-3.5 w-3.5" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setRating((r) => (r === 'up' ? null : 'up'))}
        title={m.timeline.helpful}
        aria-label={m.timeline.helpful}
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
        title={m.timeline.notHelpful}
        aria-label={m.timeline.notHelpful}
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
          className="ml-1 rounded px-1.5 py-0.5 text-[11px] opacity-65 transition hover:bg-[var(--bg-hover)] hover:opacity-100"
        >
          {(() => {
            const niceModel = turn.model
              ? formatModelDisplayName(turn.model, m.composer.effortLabels)
              : '';
            return showMeta
              ? `${niceModel}${
                  turn.usage
                    ? `${niceModel ? ' · ' : ''}${m.timeline.tokenBreakdown(
                        formatCompactCount(turn.usage.inputTokens),
                        formatCompactCount(turn.usage.outputTokens)
                      )}`
                    : ''
                }`
              : niceModel || m.timeline.tokensLabel;
          })()}
        </button>
      )}
    </div>
  );
});

export function LiveApprovalCard({
  approval,
  isPrimary = true,
  onRespond,
}: {
  approval: ApprovalRequest;
  isPrimary?: boolean;
  onRespond: (requestId: string, optionId: string | null, cancelled: boolean) => void;
}) {
  const { m } = useI18n();
  const [responded, setResponded] = useState(false);

  const submit = useCallback(
    (optionId: string | null, cancelled: boolean, haptic: 'medium' | 'warning') => {
      if (responded) return;
      setResponded(true);
      triggerNativeHaptic(haptic);
      onRespond(approval.requestId, optionId, cancelled);
    },
    [responded, approval.requestId, onRespond]
  );

  useEffect(() => {
    if (!isPrimary || responded) return;
    const primaryOption = approval.options[0];
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'y' && primaryOption) {
        e.preventDefault();
        submit(primaryOption.optionId, false, 'medium');
      } else if (k === 'n') {
        e.preventDefault();
        submit(null, true, 'warning');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isPrimary, responded, approval.options, submit]);

  return (
    <div
      role="region"
      aria-label={approval.title}
      className="gh-msg-in rounded-xl border border-[var(--status-approval)]/40 bg-[var(--status-approval-bg)] p-4"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-approval)]" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="text-[13px] font-semibold text-[var(--status-approval-ink)]">
            {approval.isQuestion ? m.timeline.agentQuestion : m.timeline.approvalRequired}: {approval.title}
          </div>
          {approval.command && (
            <pre className="m-0 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 font-mono text-[12px] text-[var(--ink-primary)]">
              {approval.command}
            </pre>
          )}
          <div className="flex flex-wrap gap-2 pt-0.5">
            {approval.options.map((opt, idx) => (
              <button
                key={opt.optionId}
                type="button"
                disabled={responded}
                onClick={() => submit(opt.optionId, false, 'medium')}
                title={opt.warning ?? opt.label}
                className="gh-pressable inline-flex min-h-[40px] sm:min-h-[30px] items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-50"
              >
                <span>{opt.label}</span>
                {isPrimary && idx === 0 && (
                  <kbd className="hidden sm:inline-block rounded bg-black/15 px-1 py-0.2 font-mono text-[10px] opacity-80">
                    Y
                  </kbd>
                )}
              </button>
            ))}
            <button
              type="button"
              disabled={responded}
              onClick={() => submit(null, true, 'warning')}
              className="gh-pressable inline-flex min-h-[40px] sm:min-h-[30px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-transparent px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)] disabled:opacity-50"
            >
              <span>{m.timeline.decline}</span>
              {isPrimary && (
                <kbd className="hidden sm:inline-block rounded border border-[var(--border-subtle)] px-1 py-0.2 font-mono text-[10px] text-[var(--ink-muted)]">
                  N
                </kbd>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

const TurnSection = memo(function TurnSection({
  turn,
  isLastTurn,
  isRunning,
  hasBackgroundTasks,
  backgroundTasks,
  autoExpandActive,
  showThoughtsByDefault,
  savedPromptId,
  virtualizedHeight,
  onMeasureHeight,
  onToggleSavePrompt,
  onReusePrompt,
  onOpenChanges,
  onCancel,
}: {
  turn: ConversationTurn;
  isLastTurn: boolean;
  isRunning: boolean;
  hasBackgroundTasks: boolean;
  backgroundTasks: BackgroundTaskInfo[];
  autoExpandActive: boolean;
  showThoughtsByDefault: boolean;
  savedPromptId: string | null;
  virtualizedHeight: number | null;
  onMeasureHeight?: (turnId: string, height: number) => void;
  onToggleSavePrompt?: (text: string, savedPromptId: string | null) => void;
  onReusePrompt?: (text: string) => void;
  onOpenChanges: () => void;
  onCancel?: () => void;
}) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const isTurnRunning = isLastTurn && isRunning;
  const showInlineLiveChecklist = isTurnRunning && turn.latestPlanSteps.length > 0;

  useEffect(() => {
    if (virtualizedHeight !== null || !onMeasureHeight) return;
    const el = sectionRef.current;
    if (!el) return;
    const report = () => {
      const h = el.getBoundingClientRect().height;
      if (h > 24) onMeasureHeight(turn.id, Math.round(h));
    };
    report();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => ro.disconnect();
  }, [turn.id, virtualizedHeight, onMeasureHeight]);

  if (virtualizedHeight !== null && !isLastTurn) {
    return (
      <section
        ref={sectionRef}
        id={`turn-${turn.index}`}
        data-turn-virtualized="true"
        style={{ height: `${virtualizedHeight}px` }}
        className="gh-turn-section scroll-mt-16"
        aria-hidden="true"
      />
    );
  }

  return (
    <section
      ref={sectionRef}
      id={`turn-${turn.index}`}
      data-turn-virtualized="false"
      className={`space-y-3 scroll-mt-16 ${isLastTurn ? '' : 'gh-turn-section'}`}
    >
      {turn.userMessage && (
        <UserMessageBubble
          text={turn.userMessage.text}
          images={turn.userMessage.images}
          savedPromptId={savedPromptId}
          onToggleSavePrompt={onToggleSavePrompt}
          onReusePrompt={onReusePrompt}
        />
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

      {showInlineLiveChecklist && <StepsChecklist steps={turn.latestPlanSteps} />}

      {!isTurnRunning && turn.fileChanges.length > 0 && (
        <TurnChangesCard
          files={turn.fileChanges}
          totalAdded={turn.totalAdded}
          totalRemoved={turn.totalRemoved}
          onReview={onOpenChanges}
        />
      )}

      {isLastTurn && (hasBackgroundTasks || backgroundTasks.length > 0) && (
        <BackgroundTasksBar
          hasBackgroundTasks={hasBackgroundTasks}
          tasks={backgroundTasks}
          onCancel={onCancel}
        />
      )}

      {!isTurnRunning && <TurnFooter turn={turn} />}
    </section>
  );
});

const VisibleTurnsList = memo(function VisibleTurnsList({
  visibleTurns,
  isRunning,
  hasBackgroundTasks,
  backgroundTasks,
  autoExpandActive,
  showThoughtsByDefault,
  savedPromptByContent,
  recycledTurnHeights,
  onMeasureHeight,
  onToggleSavePrompt,
  onReusePrompt,
  onOpenChanges,
  onCancel,
}: {
  visibleTurns: ConversationTurn[];
  isRunning: boolean;
  hasBackgroundTasks: boolean;
  backgroundTasks: BackgroundTaskInfo[];
  autoExpandActive: boolean;
  showThoughtsByDefault: boolean;
  savedPromptByContent?: Map<string, string>;
  recycledTurnHeights: ReadonlyMap<string, number>;
  onMeasureHeight: (turnId: string, height: number) => void;
  onToggleSavePrompt?: (text: string, savedPromptId: string | null) => void;
  onReusePrompt?: (text: string) => void;
  onOpenChanges: () => void;
  onCancel?: () => void;
}) {
  return (
    <>
      {visibleTurns.map((turn, idx) => {
        const isLast = idx === visibleTurns.length - 1;
        return (
          <TurnSection
            key={turn.id}
            turn={turn}
            isLastTurn={isLast}
            isRunning={isRunning}
            hasBackgroundTasks={hasBackgroundTasks}
            backgroundTasks={isLast ? backgroundTasks : EMPTY_BG_TASKS}
            autoExpandActive={autoExpandActive}
            showThoughtsByDefault={showThoughtsByDefault}
            savedPromptId={
              turn.userMessage?.text
                ? (savedPromptByContent?.get(turn.userMessage.text.trim()) ?? null)
                : null
            }
            virtualizedHeight={isLast ? null : (recycledTurnHeights.get(turn.id) ?? null)}
            onMeasureHeight={onMeasureHeight}
            onToggleSavePrompt={onToggleSavePrompt}
            onReusePrompt={onReusePrompt}
            onOpenChanges={onOpenChanges}
            onCancel={isLast ? onCancel : undefined}
          />
        );
      })}
    </>
  );
});

const LiveStreamTail = memo(function LiveStreamTail({
  isRunning,
  liveTools,
  streamThought,
  streamText,
  liveStatusLabel,
}: {
  isRunning: boolean;
  liveTools: ToolCallInfo[];
  streamThought: string;
  streamText: string;
  liveStatusLabel: string;
}) {
  const { m } = useI18n();
  if (!isRunning && liveTools.length === 0 && !streamThought && !streamText) {
    return null;
  }
  return (
    <section className="gh-msg-in space-y-2.5">
      {liveTools.length > 0 && (
        <div className="space-y-1">
          {liveTools.map((tool) => {
            const info = describeToolCall(tool);
            const verbLabel =
              info.verb !== 'Tool' && info.verb in m.timeline.verbs
                ? m.timeline.verbs[info.verb as keyof typeof m.timeline.verbs]
                : info.label;
            return (
              <div key={tool.id} className="flex items-center gap-2 text-[12.5px]">
                <span className="text-[var(--ink-muted)]">{verbLabel}</span>
                {info.fileName && <FileTypeBadge fileName={info.fileName} />}
                <span className="truncate font-medium gh-shine">
                  {info.fileName || info.detail || tool.name}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {streamThought && <LiveStreamingThought text={streamThought} />}

      {streamText ? (
        <MarkdownView text={streamText} isStreaming />
      ) : (
        isRunning &&
        !streamThought &&
        liveTools.length === 0 && (
          <div>
            <span className="text-[13px] font-medium gh-shine">{liveStatusLabel}</span>
          </div>
        )
      )}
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
  sessionStatus,
  hasBackgroundTasks = false,
  backgroundTasks = EMPTY_BG_TASKS,
  autoExpandActive = true,
  showThoughtsByDefault = false,
  revealTurnIndex = null,
  scrollContainerRef,
  approvals,
  savedPromptByContent,
  onToggleSavePrompt,
  onReusePrompt,
  onRespondApproval,
  onOpenChanges,
  onCancel,
}: {
  sessionId?: string | null;
  turns: ConversationTurn[];
  liveTools: ToolCallInfo[];
  streamThought: string;
  streamText: string;
  isRunning: boolean;
  sessionStatus?: RunStatus;
  hasBackgroundTasks?: boolean;
  backgroundTasks?: BackgroundTaskInfo[];
  autoExpandActive?: boolean;
  showThoughtsByDefault?: boolean;
  revealTurnIndex?: number | null;
  scrollContainerRef?: React.RefObject<HTMLDivElement | null>;
  approvals: ApprovalRequest[];
  savedPromptByContent?: Map<string, string>;
  onToggleSavePrompt?: (text: string, savedPromptId: string | null) => void;
  onReusePrompt?: (text: string) => void;
  onRespondApproval: (requestId: string, optionId: string | null, cancelled: boolean) => void;
  onOpenChanges: () => void;
  onCancel?: () => void;
}) {
  const { locale, m } = useI18n();
  const initialCount = isCompactMobileViewport()
    ? INITIAL_VISIBLE_MOBILE
    : INITIAL_VISIBLE_DESKTOP;
  const loadBatch = isCompactMobileViewport() ? LOAD_MORE_MOBILE : LOAD_MORE_DESKTOP;
  const [visibleCount, setVisibleCount] = useState(initialCount);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const prependScrollHeightRef = useRef<number | null>(null);
  const autoRevealReadyRef = useRef(false);
  const lastAutoLoadAtRef = useRef(0);
  const isTouchingRef = useRef(false);
  const settleLoadTimerRef = useRef<number | null>(null);

  // Exact pixel-height cache for bidirectional offscreen turn recycling (zero scroll shift!)
  const measuredHeightsRef = useRef<Map<string, number>>(new Map());
  const [recycledTurnHeights, setRecycledTurnHeights] = useState<Map<string, number>>(
    () => new Map()
  );
  const recycleRafRef = useRef<number | null>(null);

  const handleMeasureHeight = useCallback((turnId: string, height: number) => {
    measuredHeightsRef.current.set(turnId, height);
  }, []);

  useEffect(() => {
    const nextInit = isCompactMobileViewport() ? INITIAL_VISIBLE_MOBILE : INITIAL_VISIBLE_DESKTOP;
    setVisibleCount(nextInit);
    measuredHeightsRef.current.clear();
    setRecycledTurnHeights(new Map());
    autoRevealReadyRef.current = false;
    const timer = window.setTimeout(() => {
      autoRevealReadyRef.current = true;
    }, 220);
    return () => {
      window.clearTimeout(timer);
      if (settleLoadTimerRef.current !== null) {
        window.clearTimeout(settleLoadTimerRef.current);
        settleLoadTimerRef.current = null;
      }
    };
  }, [sessionId]);

  const loadOlderTurns = useCallback(() => {
    const scroller = scrollContainerRef?.current;
    if (scroller) {
      prependScrollHeightRef.current = scroller.scrollHeight;
    }
    const step = isCompactMobileViewport() ? LOAD_MORE_MOBILE : LOAD_MORE_DESKTOP;
    setVisibleCount((c) => c + step);
  }, [scrollContainerRef]);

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

  useEffect(() => {
    if (revealTurnIndex === null || turns.length === 0) return;
    const needed = turns.length - revealTurnIndex + 2;
    if (needed > visibleCount) {
      setVisibleCount(needed);
    }
    // Ensure target turn is mounted (not recycled) before jumping
    const targetTurn = turns.find((t) => t.index === revealTurnIndex);
    if (targetTurn) {
      setRecycledTurnHeights((prev) => {
        if (!prev.has(targetTurn.id)) return prev;
        const next = new Map(prev);
        next.delete(targetTurn.id);
        return next;
      });
    }
  }, [revealTurnIndex, turns, visibleCount]);

  const hiddenCount = Math.max(0, turns.length - visibleCount);

  const visibleTurns = useMemo(
    () => (hiddenCount > 0 ? turns.slice(hiddenCount) : turns),
    [turns, hiddenCount]
  );

  // Recycle far-offscreen ALREADY-MEASURED turns (> 2,600px away) into pixel-exact 1-node
  // spacers so iOS WKWebView never hits its GPU TileController memory ceiling (zero black tiles).
  useEffect(() => {
    const scroller = scrollContainerRef?.current;
    if (!scroller) return;

    const recomputeRecycle = () => {
      recycleRafRef.current = null;
      if (visibleTurns.length <= 5) {
        setRecycledTurnHeights((prev) => (prev.size === 0 ? prev : new Map()));
        return;
      }
      const viewTop = scroller.getBoundingClientRect().top;
      const viewBottom = viewTop + scroller.clientHeight;
      const overscan = isCompactMobileViewport()
        ? OFFSCREEN_RECYCLE_OVERSCAN_MOBILE
        : OFFSCREEN_RECYCLE_OVERSCAN_DESKTOP;
      const keepTop = viewTop - overscan;
      const keepBottom = viewBottom + overscan;

      const nextMap = new Map<string, number>();
      const lastIdx = visibleTurns.length - 1;
      for (let i = 0; i < lastIdx; i += 1) {
        const turn = visibleTurns[i];
        const knownH = measuredHeightsRef.current.get(turn.id);
        if (!knownH) continue;
        const el = document.getElementById(`turn-${turn.index}`);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < keepTop || rect.top > keepBottom) {
          nextMap.set(turn.id, knownH);
        }
      }

      setRecycledTurnHeights((prev) => {
        if (prev.size === nextMap.size) {
          let identical = true;
          for (const [k, v] of nextMap) {
            if (prev.get(k) !== v) {
              identical = false;
              break;
            }
          }
          if (identical) return prev;
        }
        return nextMap;
      });
    };

    const scheduleRecycle = () => {
      if (recycleRafRef.current !== null) return;
      recycleRafRef.current = window.requestAnimationFrame(recomputeRecycle);
    };

    const onTouchStart = () => {
      isTouchingRef.current = true;
    };
    const onTouchEnd = () => {
      isTouchingRef.current = false;
    };

    scroller.addEventListener('scroll', scheduleRecycle, { passive: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchend', onTouchEnd, { passive: true });
    scroller.addEventListener('touchcancel', onTouchEnd, { passive: true });
    scheduleRecycle();

    return () => {
      scroller.removeEventListener('scroll', scheduleRecycle);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchEnd);
      if (recycleRafRef.current !== null) {
        window.cancelAnimationFrame(recycleRafRef.current);
        recycleRafRef.current = null;
      }
    };
  }, [scrollContainerRef, visibleTurns]);

  const turnsLen = turns.length;
  useEffect(() => {
    if (hiddenCount <= 0) return;
    const start = Math.max(0, hiddenCount - 8);
    const texts: string[] = [];
    for (let i = hiddenCount - 1; i >= start; i -= 1) {
      const turn = turns[i];
      if (!turn) continue;
      for (const seg of turn.segments) {
        if (seg.kind === 'assistant' && seg.text) texts.push(seg.text);
      }
    }
    return prewarmMarkdownBlocks(texts);
    // Intentionally keyed on sessionId + hiddenCount + turnsLen so live updates to the last
    // turn never restart idle prewarming of completed historical turns.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, hiddenCount, turnsLen]);

  useEffect(() => {
    if (hiddenCount <= 0) return;
    const sentinel = topSentinelRef.current;
    const root = scrollContainerRef?.current ?? null;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting || !autoRevealReadyRef.current) return;
        const trigger = () => {
          const now = performance.now();
          if (now - lastAutoLoadAtRef.current < 160) return;
          lastAutoLoadAtRef.current = now;
          loadOlderTurns();
        };
        if (isTouchingRef.current) {
          // Wait briefly for finger release so scrollTop prepend never fights active iOS momentum
          if (settleLoadTimerRef.current !== null) window.clearTimeout(settleLoadTimerRef.current);
          settleLoadTimerRef.current = window.setTimeout(() => {
            settleLoadTimerRef.current = null;
            trigger();
          }, 140);
        } else {
          trigger();
        }
      },
      { root, rootMargin: '420px 0px 0px 0px' }
    );
    io.observe(sentinel);
    return () => {
      io.disconnect();
      if (settleLoadTimerRef.current !== null) {
        window.clearTimeout(settleLoadTimerRef.current);
        settleLoadTimerRef.current = null;
      }
    };
  }, [hiddenCount, scrollContainerRef, loadOlderTurns]);

  const lastTurn = turns[turns.length - 1];
  const activePlanStep = lastTurn?.latestPlanSteps.find((s) => s.status === 'in_progress');
  const liveStatusLabel =
    lastTurn?.latestFocus || activePlanStep?.title || m.timeline.workingLive;

  return (
    <div
      className="mx-auto flex w-full max-w-[720px] flex-col pb-14"
      style={{ rowGap: 'var(--turn-gap)' }}
    >
      {hiddenCount > 0 && (
        <div ref={topSentinelRef} className="flex justify-center">
          <button
            type="button"
            onClick={loadOlderTurns}
            className="gh-pressable inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <History className="h-3.5 w-3.5 opacity-75" />
            <span>
              {m.timeline.loadOlderTurns(Math.min(hiddenCount, loadBatch), hiddenCount)}
            </span>
          </button>
        </div>
      )}

      <VisibleTurnsList
        visibleTurns={visibleTurns}
        isRunning={isRunning}
        hasBackgroundTasks={hasBackgroundTasks}
        backgroundTasks={backgroundTasks}
        autoExpandActive={autoExpandActive}
        showThoughtsByDefault={showThoughtsByDefault}
        savedPromptByContent={savedPromptByContent}
        recycledTurnHeights={recycledTurnHeights}
        onMeasureHeight={handleMeasureHeight}
        onToggleSavePrompt={onToggleSavePrompt}
        onReusePrompt={onReusePrompt}
        onOpenChanges={onOpenChanges}
        onCancel={onCancel}
      />

      <LiveStreamTail
        isRunning={isRunning}
        liveTools={liveTools}
        streamThought={streamThought}
        streamText={streamText}
        liveStatusLabel={liveStatusLabel}
      />

      {sessionStatus === 'needs_approval' && approvals.length === 0 && (
        <div
          role="status"
          className="gh-msg-in flex items-center gap-2.5 rounded-xl border border-[var(--status-approval)]/40 bg-[var(--status-approval-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--status-approval-ink)]"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-approval)]" />
          <span>
            {locale === 'vi'
              ? 'Antigravity Desktop đang chờ bạn xác nhận hoặc phản hồi.'
              : 'Antigravity Desktop is waiting for your approval or response.'}
          </span>
        </div>
      )}

      {approvals.map((req, idx) => (
        <LiveApprovalCard
          key={req.requestId}
          approval={req}
          isPrimary={idx === 0}
          onRespond={onRespondApproval}
        />
      ))}
    </div>
  );
});
