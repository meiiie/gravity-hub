import { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { ConversationTurn } from '../domain/turn-grouping';
import type { SessionDetail } from '../types';

function originLabel(origin: SessionDetail['summary']['origin']): string {
  if (origin === 'antigravity_app') return 'Antigravity App';
  if (origin === 'antigravity_cli') return 'Antigravity CLI';
  return 'GravityHub ACP';
}

export function InspectorDrawer({
  detail,
  turns,
  onJumpToTurn,
  onClose,
}: {
  detail: SessionDetail;
  turns: ConversationTurn[];
  onJumpToTurn: (turnIndex: number) => void;
  onClose: () => void;
}) {
  const [copiedId, setCopiedId] = useState(false);
  const { summary } = detail;

  const userTurns = turns.filter((t) => Boolean(t.userMessage));
  const ctxPct =
    summary.contextUsed && summary.contextLimit
      ? Math.min(100, Math.round((summary.contextUsed / summary.contextLimit) * 100))
      : null;

  const copyId = () => {
    void navigator.clipboard?.writeText(summary.id).then(() => {
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1400);
    });
  };

  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-3.5">
        <span className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
          Thông tin phiên
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng thông tin"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-5">
        {/* Session metadata grid */}
        <dl className="space-y-2.5 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--ink-muted)]">Nguồn</dt>
            <dd className="font-medium text-[var(--ink-primary)]">{originLabel(summary.origin)}</dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--ink-muted)]">Dự án</dt>
            <dd className="truncate font-medium text-[var(--ink-primary)]">{summary.projectName}</dd>
          </div>
          {summary.model && (
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[var(--ink-muted)]">Model</dt>
              <dd className="truncate font-mono text-[11.5px] text-[var(--ink-primary)]">
                {summary.model}
              </dd>
            </div>
          )}
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--ink-muted)]">Tổng lượt</dt>
            <dd className="font-mono tabular-nums text-[var(--ink-primary)]">
              {userTurns.length}
            </dd>
          </div>
          <div className="flex items-center justify-between gap-2">
            <dt className="text-[var(--ink-muted)]">Mã phiên</dt>
            <dd>
              <button
                type="button"
                onClick={copyId}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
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
            <div className="text-[11px] font-medium text-[var(--ink-muted)]">Thư mục làm việc</div>
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[11px] break-all text-[var(--ink-secondary)]">
              {summary.projectPath}
            </div>
          </div>
        )}

        {ctxPct !== null && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11.5px]">
              <span className="text-[var(--ink-muted)]">Cửa sổ ngữ cảnh</span>
              <span className="font-mono tabular-nums text-[var(--ink-primary)]">{ctxPct}%</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-active)]">
              <div
                className="h-full rounded-full bg-[var(--ink-primary)] transition-all duration-300"
                style={{ width: `${ctxPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Turn Outline Jump List */}
        <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
          <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            <span>Mục lục lượt hỏi</span>
            <span className="font-mono tabular-nums">{userTurns.length}</span>
          </div>
          {userTurns.length === 0 ? (
            <p className="text-[12px] text-[var(--ink-muted)]">Chưa có tin nhắn nào.</p>
          ) : (
            <div className="space-y-0.5">
              {userTurns.map((t, idx) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onJumpToTurn(t.index)}
                  className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <span className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                    {idx + 1}.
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
    </aside>
  );
}
