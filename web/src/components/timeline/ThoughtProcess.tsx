import { memo, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Sparkles } from 'lucide-react';
import { formatDuration, type ActivityThoughtStep } from '../../domain/turn-grouping';
import { useI18n } from '../../i18n';
import { MarkdownView } from '../MarkdownView';

/**
 * Zero-hidden-DOM CSS-grid accordion for thought blocks: mounts Markdown only while open,
 * eliminating nested scroll traps and keeping long transcripts responsive on mobile.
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
 * Clean left-rail Markdown body for a thought block — no nested boxes, no scroll traps,
 * no redundant metadata headers. Shows a lightweight toggle only for very long blocks.
 */
export const ThoughtProseBody = memo(function ThoughtProseBody({
  text,
}: {
  text: string;
}) {
  const { m } = useI18n();
  const isVeryLong = text.length > 3600;
  const [showFull, setShowFull] = useState(false);

  return (
    <div className="mt-1 mb-2 ml-2.5 border-l border-[var(--border-strong)]/80 pl-3 py-0.5">
      <div className="gh-prose-thought">
        <MarkdownView
          text={isVeryLong && !showFull ? `${text.slice(0, 3200)}\n\n…` : text}
        />
      </div>
      {isVeryLong && (
        <button
          type="button"
          onClick={() => setShowFull((v) => !v)}
          className="mt-1.5 inline-flex items-center text-[11.5px] font-medium text-[var(--link)] hover:underline"
        >
          {showFull ? m.timeline.showLess : m.timeline.showMore}
        </button>
      )}
    </div>
  );
});

/**
 * Single chronological Thought row inline with tool actions.
 * Collapsed: quiet 1-line preview + optional duration.
 * Expanded: clean left-rail formatted Markdown directly underneath.
 */
export const ThoughtStepRow = memo(function ThoughtStepRow({
  step,
  defaultOpen = false,
}: {
  step: ActivityThoughtStep;
  defaultOpen?: boolean;
}) {
  const { locale } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const dur = formatDuration(step.durationSec, locale);

  return (
    <div className="min-w-0 first:mt-0 mt-0.5" data-thought-step={step.thoughtIndex}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`group flex w-full items-center gap-2 rounded-md px-2 py-1 text-left transition-colors ${
          open
            ? 'text-[var(--ink-primary)]'
            : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-secondary)]'
        }`}
      >
        <Sparkles className="h-3 w-3 shrink-0 opacity-70" />
        <span
          className={`min-w-0 flex-1 truncate text-[12px] ${
            open ? 'font-medium text-[var(--ink-primary)]' : 'text-[var(--ink-secondary)]'
          }`}
        >
          {step.headline}
        </span>
        {dur && (
          <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
            {dur}
          </span>
        )}
        {open ? (
          <ChevronDown className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0 text-[var(--ink-muted)] opacity-55 transition-opacity group-hover:opacity-100" />
        )}
      </button>

      <ThoughtAccordion open={open}>{() => <ThoughtProseBody text={step.text} />}</ThoughtAccordion>
    </div>
  );
});

/**
 * Calm, borderless live streaming Thinking block displayed while the model is actively reasoning.
 */
export const LiveStreamingThought = memo(function LiveStreamingThought({
  text,
}: {
  text: string;
}) {
  const { m } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = bodyRef.current;
    if (!collapsed && el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [text, collapsed]);

  return (
    <div data-live-thinking className="min-w-0">
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        aria-expanded={!collapsed}
        className="inline-flex items-center gap-1.5 rounded-md px-1.5 -ml-1.5 py-0.5 text-left text-[12.5px] font-medium transition hover:bg-[var(--bg-hover)]"
      >
        <span className="gh-shine">{m.timeline.thinkingLive}</span>
        {collapsed ? (
          <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
        )}
      </button>

      {!collapsed && (
        <div
          ref={bodyRef}
          className="mt-1 ml-1 max-h-48 overflow-y-auto border-l border-[var(--border-strong)]/80 pl-3 py-0.5"
        >
          <div className="gh-prose-thought">
            <MarkdownView text={text} isStreaming />
          </div>
        </div>
      )}
    </div>
  );
});
