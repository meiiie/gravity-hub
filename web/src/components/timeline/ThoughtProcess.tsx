import { memo, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronRight, Copy, Sparkles } from 'lucide-react';
import {
  formatClockTime,
  formatDuration,
  type ActivityThoughtStep,
} from '../../domain/turn-grouping';
import { MarkdownView } from '../MarkdownView';

/**
 * Zero-hidden-DOM CSS-grid accordion for thought blocks: mounts Markdown only while open,
 * eliminating nested scroll-traps and keeping 500+ thought transcripts at 60/120fps.
 */
function ThoughtAccordion({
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

/**
 * Single chronological Thought Step row positioned directly beside the tool calls it reasoned about.
 * Collapsed: crisp 1-line scannable headline + subtle index & duration.
 * Expanded: formatted Markdown reasoning card with subtle indigo/sky rail, clock time, and Copy action.
 */
export const ThoughtStepRow = memo(function ThoughtStepRow({
  step,
  totalThoughts,
  forceOpenSignal,
  defaultOpen = false,
  emphasized = false,
}: {
  step: ActivityThoughtStep;
  totalThoughts: number;
  forceOpenSignal?: { open: boolean; seq: number } | null;
  defaultOpen?: boolean;
  emphasized?: boolean;
}) {
  const [open, setOpen] = useState(
    forceOpenSignal !== null && forceOpenSignal !== undefined
      ? forceOpenSignal.open
      : defaultOpen
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (forceOpenSignal !== null && forceOpenSignal !== undefined) {
      setOpen(forceOpenSignal.open);
    }
  }, [forceOpenSignal]);

  const dur = formatDuration(step.durationSec);
  const clock = formatClockTime(step.timestamp);
  const isVeryLong = step.text.length > 3600;
  const [showFullLong, setShowFullLong] = useState(false);

  return (
    <div className="min-w-0 first:mt-0 mt-0.5" data-thought-step={step.thoughtIndex}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`group flex w-full items-center gap-2 rounded-[7px] px-2 py-[4.5px] text-left transition-colors ${
          open
            ? 'bg-[var(--bg-hover)]/80 text-[var(--ink-primary)]'
            : emphasized
              ? 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
        }`}
      >
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <Sparkles
            className={`h-3 w-3 shrink-0 transition-colors ${
              open
                ? 'text-[var(--link)]'
                : 'text-[var(--ink-muted)]/80 group-hover:text-[var(--link)]'
            }`}
          />
          <span className="text-[11.5px] font-medium text-[var(--ink-muted)]">
            {totalThoughts > 1 ? `Thought #${step.thoughtIndex}` : 'Thought'}
          </span>
        </span>

        <span
          className={`min-w-0 flex-1 truncate text-[12px] ${
            open ? 'text-[var(--ink-primary)] font-medium' : 'text-[var(--ink-secondary)]'
          }`}
        >
          {step.headline}
        </span>

        <span className="ml-1 inline-flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
          {dur && <span>{dur}</span>}
          {emphasized && clock && <span className="opacity-70">{clock}</span>}
        </span>

        {open ? (
          <ChevronDown className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0 text-[var(--ink-muted)] opacity-60 transition-opacity group-hover:opacity-100" />
        )}
      </button>

      <ThoughtAccordion open={open}>
        {() => (
          <div className="mt-1 mb-2 ml-[11px] border-l-[1.5px] border-[var(--link)]/30 pl-3">
            <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-code-block)]/85 px-3.5 py-2.5">
              <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <span className="font-medium text-[var(--ink-secondary)]">
                    Bước suy luận{' '}
                    <span className="font-mono text-[10.5px]">
                      {step.thoughtIndex}/{totalThoughts}
                    </span>
                  </span>
                  {clock && <span className="font-mono text-[10.5px]">· {clock}</span>}
                  {dur && <span className="font-mono text-[10.5px]">· {dur}</span>}
                  <span>· {step.wordCount} từ</span>
                </span>

                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(step.text).then(() => {
                      setCopied(true);
                      window.setTimeout(() => setCopied(false), 1400);
                    });
                  }}
                  title="Sao chép đoạn suy luận"
                  aria-label="Sao chép đoạn suy luận"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3 w-3 text-[var(--status-success)]" />
                      <span className="text-[var(--status-success)]">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span>Chép</span>
                    </>
                  )}
                </button>
              </div>

              <div className="gh-prose-thought">
                <MarkdownView
                  text={
                    isVeryLong && !showFullLong
                      ? `${step.text.slice(0, 3200)}\n\n…`
                      : step.text
                  }
                />
              </div>

              {isVeryLong && (
                <button
                  type="button"
                  onClick={() => setShowFullLong((v) => !v)}
                  className="mt-2 inline-flex items-center text-[11px] font-medium text-[var(--link)] hover:underline"
                >
                  {showFullLong ? 'Thu gọn' : `Xem toàn bộ (${step.wordCount} từ)`}
                </button>
              )}
            </div>
          </div>
        )}
      </ThoughtAccordion>
    </div>
  );
});

/**
 * Live streaming reasoning card displayed while the model is actively thinking.
 * Renders formatted streaming Markdown with collapsible header and gentle bottom auto-follow.
 */
export const LiveStreamingThought = memo(function LiveStreamingThought({
  text,
}: {
  text: string;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = bodyRef.current;
    if (!collapsed && el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [text, collapsed]);

  return (
    <div
      data-live-thinking
      className="rounded-[11px] border border-[var(--border-subtle)] bg-[var(--bg-code-block)]/90 overflow-hidden"
    >
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition hover:bg-[var(--bg-hover)]"
      >
        <span className="inline-flex items-center gap-2 text-[12px] font-medium">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--link)] opacity-60" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--link)]" />
          </span>
          <span className="gh-shine">Thinking...</span>
        </span>
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
        )}
      </button>

      {!collapsed && (
        <div
          ref={bodyRef}
          className="max-h-56 overflow-y-auto border-t border-[var(--border-subtle)] px-3.5 py-2.5"
        >
          <div className="gh-prose-thought">
            <MarkdownView text={text} isStreaming />
          </div>
        </div>
      )}
    </div>
  );
});
