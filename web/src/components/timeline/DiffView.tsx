import { memo, useMemo } from 'react';
import { buildContextualDiffLines, type EditDiffInfo } from '../../domain/turn-grouping';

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

  return (
    <div
      className={`${
        compact ? 'max-h-52 text-[10.5px]' : 'max-h-60 text-[11.5px] leading-relaxed'
      } overflow-auto bg-[var(--bg-code-block)] py-1 font-mono`}
    >
      {lines.map((row, i) =>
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
            className={`flex border-l-2 ${compact ? 'px-2' : 'px-2.5'} ${
              row.kind === 'del'
                ? 'border-[var(--diff-del-ink)]/70 bg-[var(--diff-del-bg)] text-[var(--diff-del-ink)]'
                : row.kind === 'add'
                  ? 'border-[var(--diff-add-ink)]/70 bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]'
                  : 'border-transparent text-[var(--ink-muted)]'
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
  );
});

export function UnifiedDiffView({ diff }: { diff: EditDiffInfo }) {
  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11.5px] leading-relaxed">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
        <span className="truncate">{diff.filePath}</span>
        <span className="shrink-0 tabular-nums">
          <span className="text-[var(--diff-add-ink)]">+{diff.added}</span>{' '}
          <span className="text-[var(--diff-del-ink)]">-{diff.removed}</span>
        </span>
      </div>
      <ContextualDiffRows target={diff.target} replacement={diff.replacement} />
    </div>
  );
}
