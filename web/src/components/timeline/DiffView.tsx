import { memo, useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { buildContextualDiffLines, type EditDiffInfo } from '../../domain/turn-grouping';
import { useI18n } from '../../i18n';
import { copyTextUniversal } from '../../lib/nativeBridge';

/**
 * Shared contextual diff hunk renderer used in both timeline tool steps and the right
 * Inspector Changes drawer (trims unchanged outer lines with 2 lines of surrounding context).
 */
export const ContextualDiffRows = memo(function ContextualDiffRows({
  target,
  replacement,
  maxLinesPerSide = 52,
  compact = false,
}: {
  target: string;
  replacement: string;
  maxLinesPerSide?: number;
  compact?: boolean;
}) {
  const lines = useMemo(
    () => buildContextualDiffLines(target, replacement, maxLinesPerSide),
    [target, replacement, maxLinesPerSide]
  );

  const indexedLines = useMemo(() => {
    let oldLine = 1;
    let newLine = 1;
    return lines.map((row) => {
      if (row.kind === 'ellipsis') return { row, ln: '' };
      if (row.kind === 'del') {
        const ln = String(oldLine);
        oldLine += 1;
        return { row, ln };
      }
      if (row.kind === 'add') {
        const ln = String(newLine);
        newLine += 1;
        return { row, ln };
      }
      const ln = String(newLine);
      oldLine += 1;
      newLine += 1;
      return { row, ln };
    });
  }, [lines]);

  return (
    <div
      className={`${
        compact ? 'max-h-52 text-[10.5px]' : 'max-h-60 text-[11.5px] leading-relaxed'
      } overflow-auto bg-[var(--bg-code-block)] py-1 font-mono`}
    >
      {indexedLines.map(({ row, ln }, i) =>
        row.kind === 'ellipsis' ? (
          <div
            key={`e-${i}`}
            className={`${compact ? 'px-2 text-[10px]' : 'px-2.5 text-[10.5px]'} py-0.5 italic text-[var(--ink-muted)] opacity-75`}
          >
            {row.text}
          </div>
        ) : (
          <div
            key={`${row.kind}-${i}`}
            className={`flex border-l-2 ${compact ? 'px-1.5' : 'px-2'} ${
              row.kind === 'del'
                ? 'border-[var(--diff-del-ink)]/70 bg-[var(--diff-del-bg)] text-[var(--diff-del-ink)]'
                : row.kind === 'add'
                  ? 'border-[var(--diff-add-ink)]/70 bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]'
                  : 'border-transparent text-[var(--ink-muted)]'
            }`}
          >
            {!compact && (
              <span className="w-6 shrink-0 select-none pr-1.5 text-right text-[10px] tabular-nums opacity-40">
                {ln}
              </span>
            )}
            <span className="w-4 shrink-0 select-none opacity-75">
              {row.kind === 'del' ? '-' : row.kind === 'add' ? '+' : ' '}
            </span>
            <span className="whitespace-pre-wrap break-all">{row.text || ' '}</span>
          </div>
        )
      )}
    </div>
  );
});

export function UnifiedDiffView({ diff }: { diff: EditDiffInfo }) {
  const { m } = useI18n();
  const [copied, setCopied] = useState(false);

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11.5px] leading-relaxed">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
        <span className="min-w-0 truncate">{diff.filePath}</span>
        <div className="flex shrink-0 items-center gap-2 tabular-nums">
          <span>
            <span className="text-[var(--diff-add-ink)]">+{diff.added}</span>{' '}
            <span className="text-[var(--diff-del-ink)]">-{diff.removed}</span>
          </span>
          {diff.replacement && (
            <button
              type="button"
              onClick={() => {
                void copyTextUniversal(diff.replacement).then((ok) => {
                  if (!ok) return;
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1400);
                });
              }}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-sans text-[10.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[var(--status-success)]" />
                  <span className="text-[var(--status-success)]">{m.timeline.codeCopied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>{m.timeline.codeCopy}</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
      <ContextualDiffRows target={diff.target} replacement={diff.replacement} />
    </div>
  );
}
