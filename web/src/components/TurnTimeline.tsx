import { memo, startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Copy, History, ThumbsDown, ThumbsUp } from 'lucide-react';
import { formatModelDisplayName } from '../domain/model-catalog';
import {
  describeToolCall,
  formatRelativeTime,
  type ConversationTurn,
} from '../domain/turn-grouping';
import { useI18n } from '../i18n';
import type { ApprovalRequest, ToolCallInfo } from '../types';
import { copyTextUniversal, triggerNativeHaptic } from '../lib/nativeBridge';
import { FileTypeBadge } from './FileTypeBadge';
import { MarkdownView, prewarmMarkdownBlocks } from './MarkdownView';
import {
  ActivityCluster,
  StepsChecklist,
  SubagentInlineRow,
  TurnChangesCard,
} from './timeline/ActivityCluster';
import { LiveStreamingThought } from './timeline/ThoughtProcess';
import { UserMessageBubble } from './timeline/UserMessageBubble';

const INITIAL_VISIBLE_TURNS = 8;
const LOAD_MORE_BATCH = 2;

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
  onRespond,
}: {
  approval: ApprovalRequest;
  onRespond: (requestId: string, optionId: string | null, cancelled: boolean) => void;
}) {
  const { m } = useI18n();

  useEffect(() => {
    const primaryOption = approval.options[0];
    const onKey = (e: KeyboardEvent) => {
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
        triggerNativeHaptic('medium');
        onRespond(approval.requestId, primaryOption.optionId, false);
      } else if (k === 'n') {
        e.preventDefault();
        triggerNativeHaptic('warning');
        onRespond(approval.requestId, null, true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [approval.requestId, approval.options, onRespond]);

  return (
    <div className="gh-msg-in rounded-xl border border-[var(--status-approval)]/40 bg-[var(--status-approval-bg)] p-4">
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
                onClick={() => {
                  triggerNativeHaptic('medium');
                  onRespond(approval.requestId, opt.optionId, false);
                }}
                title={opt.warning ?? opt.label}
                className="gh-pressable inline-flex min-h-[40px] sm:min-h-[30px] items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)]"
              >
                <span>{opt.label}</span>
                {idx === 0 && (
                  <kbd className="hidden sm:inline-block rounded bg-black/15 px-1 py-0.2 font-mono text-[10px] opacity-80">
                    Y
                  </kbd>
                )}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                triggerNativeHaptic('warning');
                onRespond(approval.requestId, null, true);
              }}
              className="gh-pressable inline-flex min-h-[40px] sm:min-h-[30px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-transparent px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
            >
              <span>{m.timeline.decline}</span>
              <kbd className="hidden sm:inline-block rounded border border-[var(--border-subtle)] px-1 py-0.2 font-mono text-[10px] text-[var(--ink-muted)]">
                N
              </kbd>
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
  autoExpandActive,
  showThoughtsByDefault,
  savedPromptId,
  onToggleSavePrompt,
  onReusePrompt,
  onOpenChanges,
}: {
  turn: ConversationTurn;
  isLastTurn: boolean;
  isRunning: boolean;
  hasBackgroundTasks: boolean;
  autoExpandActive: boolean;
  showThoughtsByDefault: boolean;
  savedPromptId: string | null;
  onToggleSavePrompt?: (text: string, savedPromptId: string | null) => void;
  onReusePrompt?: (text: string) => void;
  onOpenChanges: () => void;
}) {
  const { m } = useI18n();
  const isTurnRunning = isLastTurn && isRunning;
  const showInlineLiveChecklist = isTurnRunning && turn.latestPlanSteps.length > 0;

  return (
    <section
      id={`turn-${turn.index}`}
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

      {isLastTurn && !isTurnRunning && hasBackgroundTasks && (
        <div className="pt-0.5 text-[12px] text-[var(--ink-muted)]">{m.timeline.taskRunning}</div>
      )}

      {!isTurnRunning && <TurnFooter turn={turn} />}
    </section>
  );
});

const VisibleTurnsList = memo(function VisibleTurnsList({
  visibleTurns,
  isRunning,
  hasBackgroundTasks,
  autoExpandActive,
  showThoughtsByDefault,
  savedPromptByContent,
  onToggleSavePrompt,
  onReusePrompt,
  onOpenChanges,
}: {
  visibleTurns: ConversationTurn[];
  isRunning: boolean;
  hasBackgroundTasks: boolean;
  autoExpandActive: boolean;
  showThoughtsByDefault: boolean;
  savedPromptByContent?: Map<string, string>;
  onToggleSavePrompt?: (text: string, savedPromptId: string | null) => void;
  onReusePrompt?: (text: string) => void;
  onOpenChanges: () => void;
}) {
  return (
    <>
      {visibleTurns.map((turn, idx) => (
        <TurnSection
          key={turn.id}
          turn={turn}
          isLastTurn={idx === visibleTurns.length - 1}
          isRunning={isRunning}
          hasBackgroundTasks={hasBackgroundTasks}
          autoExpandActive={autoExpandActive}
          showThoughtsByDefault={showThoughtsByDefault}
          savedPromptId={
            turn.userMessage?.text
              ? (savedPromptByContent?.get(turn.userMessage.text.trim()) ?? null)
              : null
          }
          onToggleSavePrompt={onToggleSavePrompt}
          onReusePrompt={onReusePrompt}
          onOpenChanges={onOpenChanges}
        />
      ))}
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
  hasBackgroundTasks = false,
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
  savedPromptByContent?: Map<string, string>;
  onToggleSavePrompt?: (text: string, savedPromptId: string | null) => void;
  onReusePrompt?: (text: string) => void;
  onRespondApproval: (requestId: string, optionId: string | null, cancelled: boolean) => void;
  onOpenChanges: () => void;
}) {
  const { m } = useI18n();
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_TURNS);
  const topSentinelRef = useRef<HTMLDivElement | null>(null);
  const prependScrollHeightRef = useRef<number | null>(null);
  const autoRevealReadyRef = useRef(false);
  const lastAutoLoadAtRef = useRef(0);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_TURNS);
    autoRevealReadyRef.current = false;
    const timer = window.setTimeout(() => {
      autoRevealReadyRef.current = true;
    }, 450);
    return () => window.clearTimeout(timer);
  }, [sessionId]);

  const loadOlderTurns = useCallback(() => {
    const scroller = scrollContainerRef?.current;
    if (scroller) {
      prependScrollHeightRef.current = scroller.scrollHeight;
    }
    startTransition(() => {
      setVisibleCount((c) => c + LOAD_MORE_BATCH);
    });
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
  }, [revealTurnIndex, turns.length, visibleCount]);

  const hiddenCount = Math.max(0, turns.length - visibleCount);

  useEffect(() => {
    if (hiddenCount <= 0) return;
    const start = Math.max(0, hiddenCount - 14);
    const texts: string[] = [];
    for (let i = hiddenCount - 1; i >= start; i -= 1) {
      const turn = turns[i];
      if (!turn) continue;
      for (const seg of turn.segments) {
        if (seg.kind === 'assistant' && seg.text) texts.push(seg.text);
      }
    }
    return prewarmMarkdownBlocks(texts);
  }, [sessionId, hiddenCount, turns]);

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
  const trailingClusterShowsFocus = lastSeg?.kind === 'activity' && Boolean(lastSeg.focusTitle);
  const liveStatusLabel = trailingClusterShowsFocus
    ? m.timeline.workingLive
    : lastTurn?.latestFocus || m.timeline.workingLive;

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
              {m.timeline.loadOlderTurns(Math.min(hiddenCount, LOAD_MORE_BATCH), hiddenCount)}
            </span>
          </button>
        </div>
      )}

      <VisibleTurnsList
        visibleTurns={visibleTurns}
        isRunning={isRunning}
        hasBackgroundTasks={hasBackgroundTasks}
        autoExpandActive={autoExpandActive}
        showThoughtsByDefault={showThoughtsByDefault}
        savedPromptByContent={savedPromptByContent}
        onToggleSavePrompt={onToggleSavePrompt}
        onReusePrompt={onReusePrompt}
        onOpenChanges={onOpenChanges}
      />

      <LiveStreamTail
        isRunning={isRunning}
        liveTools={liveTools}
        streamThought={streamThought}
        streamText={streamText}
        liveStatusLabel={liveStatusLabel}
      />

      {approvals.map((req) => (
        <LiveApprovalCard key={req.requestId} approval={req} onRespond={onRespondApproval} />
      ))}
    </div>
  );
});
