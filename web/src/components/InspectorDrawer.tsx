import { memo, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Copy,
  FileDiff,
  Info,
  MessageSquarePlus,
  Search,
  X,
} from 'lucide-react';
import type { ConversationTurn, SessionFileChange } from '../domain/turn-grouping';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { SessionDetail } from '../types';
import { FileTypeBadge } from './FileTypeBadge';
import { ContextualDiffRows } from './timeline/DiffView';

const INITIAL_VISIBLE_FILES = 50;
const FILES_BATCH_STEP = 50;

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

function originLabel(origin: SessionDetail['summary']['origin']): string {
  if (origin === 'antigravity_app') return 'Antigravity App';
  if (origin === 'antigravity_cli') return 'Antigravity CLI';
  return 'GravityHub ACP';
}

export const InspectorDrawer = memo(function InspectorDrawer({
  detail,
  turns,
  fileChanges,
  activeTab,
  onChangeTab,
  onJumpToTurn,
  onCommentFile,
  onClose,
}: {
  detail: SessionDetail;
  turns: ConversationTurn[];
  fileChanges: SessionFileChange[];
  activeTab: 'info' | 'changes';
  onChangeTab: (tab: 'info' | 'changes') => void;
  onJumpToTurn: (turnIndex: number) => void;
  onCommentFile?: (filePath: string) => void;
  onClose: () => void;
}) {
  const [copiedId, setCopiedId] = useState(false);
  const [copiedWorkspace, setCopiedWorkspace] = useState(false);
  const [copiedFile, setCopiedFile] = useState<string | null>(null);
  const [fileQuery, setFileQuery] = useState('');
  const [turnQuery, setTurnQuery] = useState('');
  const [visibleFilesLimit, setVisibleFilesLimit] = useState(INITIAL_VISIBLE_FILES);
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const { summary } = detail;

  useEffect(() => {
    setVisibleFilesLimit(INITIAL_VISIBLE_FILES);
  }, [summary.id, fileQuery]);

  useEffect(() => {
    setTurnQuery('');
  }, [summary.id]);

  const userTurns = useMemo(() => turns.filter((t) => Boolean(t.userMessage)), [turns]);
  const filteredUserTurns = useMemo(() => {
    const q = turnQuery.trim().toLowerCase();
    if (!q) return userTurns;
    return userTurns.filter((t) => (t.userMessage?.text ?? '').toLowerCase().includes(q));
  }, [userTurns, turnQuery]);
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

  return (
    <aside className="gh-drawer-in flex h-full w-[308px] shrink-0 flex-col bg-[var(--bg-canvas)] lg:rounded-[12px] lg:border lg:border-[var(--border-frame)] lg:shadow-[var(--shadow-frame)] overflow-hidden">
      {/* Header with Info / Changes Tabs */}
      <div className="flex h-[40px] shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-2.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeTab('changes')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium transition ${
              activeTab === 'changes'
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <FileDiff className="h-3.5 w-3.5" />
            <span>Changes</span>
            {fileChanges.length > 0 && (
              <span className="font-mono text-[10.5px] tabular-nums opacity-80">
                {fileChanges.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onChangeTab('info')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium transition ${
              activeTab === 'info'
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Info className="h-3.5 w-3.5" />
            <span>Info</span>
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng bảng thông tin"
          className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5">
        {activeTab === 'changes' ? (
          <div className="space-y-3">
            {fileChanges.length === 0 ? (
              <div className="py-10 text-center text-[12px] text-[var(--ink-muted)]">
                Chưa có tệp nào được tạo hoặc chỉnh sửa trong phiên này.
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-2.5 py-1.5 text-[11.5px]">
                  <span className="text-[var(--ink-secondary)]">
                    {fileChanges.length} tệp thay đổi
                  </span>
                  <span className="font-mono tabular-nums">
                    <span className="text-[var(--diff-add-ink)]">+{totalAdded.toLocaleString()}</span>{' '}
                    <span className="text-[var(--diff-del-ink)]">-{totalRemoved.toLocaleString()}</span>
                  </span>
                </div>

                {fileChanges.length > 6 && (
                  <div className="relative flex items-center">
                    <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
                    <input
                      type="text"
                      value={fileQuery}
                      onChange={(e) => setFileQuery(e.target.value)}
                      placeholder="Lọc nhanh tệp..."
                      className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-7 text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                    />
                    {fileQuery && (
                      <button
                        type="button"
                        aria-label="Xóa lọc tệp"
                        onClick={() => setFileQuery('')}
                        className="absolute right-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                )}

                <div className="space-y-1">
                  {visibleChanges.map((fc) => {
                    const open = expandedFile === fc.filePath;
                    const hasDiff = Boolean(fc.latestDiff);
                    const parentDir = shortParentDir(fc.filePath, summary.projectPath);
                    return (
                      <div
                        key={fc.filePath}
                        className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 overflow-hidden"
                      >
                        <div className="group relative flex items-center">
                          <button
                            type="button"
                            disabled={!hasDiff}
                            onClick={() => hasDiff && setExpandedFile(open ? null : fc.filePath)}
                            title={fc.filePath}
                            className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-2 text-left text-[12px] transition hover:bg-[var(--bg-hover)] disabled:cursor-default"
                          >
                            <FileTypeBadge fileName={fc.fileName} />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-medium text-[var(--ink-primary)] leading-tight">
                                {fc.fileName}
                              </span>
                              {parentDir && (
                                <span className="block truncate font-mono text-[10px] text-[var(--ink-muted)] leading-tight mt-0.5">
                                  {parentDir}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 font-mono text-[11px] tabular-nums transition-opacity group-hover:opacity-0">
                              <span className="text-[var(--diff-add-ink)]">+{fc.added}</span>{' '}
                              <span className="text-[var(--diff-del-ink)]">-{fc.removed}</span>
                            </span>
                            {hasDiff && (
                              <ChevronRight
                                className={`h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-transform ${
                                  open ? 'rotate-90' : ''
                                }`}
                              />
                            )}
                          </button>
                          <div className="pointer-events-none absolute right-7 inline-flex items-center gap-0.5 opacity-0 transition group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
                            {onCommentFile && (
                              <button
                                type="button"
                                title="Góp ý / nhắc tệp này vào ô nhập liệu"
                                aria-label={`Góp ý ${fc.fileName}`}
                                onClick={() => onCommentFile(fc.filePath)}
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-elevated)]/95 text-[var(--ink-secondary)] shadow-xs hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                              >
                                <MessageSquarePlus className="h-3 w-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Sao chép đường dẫn tệp"
                              aria-label={`Sao chép ${fc.fileName}`}
                              onClick={() => {
                                void copyTextUniversal(fc.filePath).then((ok) => {
                                  if (!ok) return;
                                  setCopiedFile(fc.filePath);
                                  window.setTimeout(() => setCopiedFile(null), 1300);
                                });
                              }}
                              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-elevated)]/95 text-[var(--ink-muted)] shadow-xs hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                            >
                              {copiedFile === fc.filePath ? (
                                <Check className="h-3 w-3 text-[var(--status-success)]" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>

                        {open && fc.latestDiff && (
                          <div className="border-t border-[var(--border-subtle)]">
                            <ContextualDiffRows
                              target={fc.latestDiff.target}
                              replacement={fc.latestDiff.replacement}
                              maxLinesPerSide={24}
                              compact
                            />
                            {onCommentFile && (
                              <div className="flex justify-end border-t border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-2 py-1">
                                <button
                                  type="button"
                                  onClick={() => onCommentFile(fc.filePath)}
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                                >
                                  <MessageSquarePlus className="h-3 w-3" />
                                  <span>Góp ý tệp này</span>
                                </button>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {filteredChanges.length > visibleChanges.length && (
                    <button
                      type="button"
                      onClick={() => setVisibleFilesLimit((n) => n + FILES_BATCH_STEP)}
                      className="gh-pressable mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 py-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                    >
                      Hiển thị thêm {Math.min(FILES_BATCH_STEP, filteredChanges.length - visibleChanges.length)} / {filteredChanges.length - visibleChanges.length} tệp còn lại
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="space-y-5">
            <dl className="space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Nguồn</dt>
                <dd className="font-medium text-[var(--ink-primary)]">
                  {originLabel(summary.origin)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[var(--ink-muted)]">Dự án</dt>
                <dd className="truncate font-medium text-[var(--ink-primary)]">
                  {summary.projectName}
                </dd>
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
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--ink-muted)]">
                  <span>Thư mục làm việc</span>
                  <button
                    type="button"
                    onClick={copyWorkspace}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    {copiedWorkspace ? (
                      <Check className="h-3 w-3 text-[var(--status-success)]" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    <span>{copiedWorkspace ? 'Đã chép' : 'Chép'}</span>
                  </button>
                </div>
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

            <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Mục lục lượt hỏi</span>
                <span className="font-mono tabular-nums">
                  {turnQuery.trim() ? `${filteredUserTurns.length}/${userTurns.length}` : userTurns.length}
                </span>
              </div>
              {userTurns.length > 8 && (
                <div className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <input
                    type="text"
                    value={turnQuery}
                    onChange={(e) => setTurnQuery(e.target.value)}
                    placeholder="Lọc lượt hỏi..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-1.5 pl-8 pr-7 text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                  />
                  {turnQuery && (
                    <button
                      type="button"
                      aria-label="Xóa lọc lượt hỏi"
                      onClick={() => setTurnQuery('')}
                      className="absolute right-2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              )}
              {userTurns.length === 0 ? (
                <p className="text-[12px] text-[var(--ink-muted)]">Chưa có tin nhắn nào.</p>
              ) : filteredUserTurns.length === 0 ? (
                <p className="py-3 text-center text-[12px] text-[var(--ink-muted)]">
                  Không có lượt hỏi khớp &ldquo;{turnQuery}&rdquo;.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {filteredUserTurns.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => onJumpToTurn(t.index)}
                      className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      <span className="mt-0.5 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                        {t.index + 1}.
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
        )}
      </div>
    </aside>
  );
});
