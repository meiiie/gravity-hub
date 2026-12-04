import { useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import type { QueuedMessage } from '../types';

export function QueuedMessagesBar({
  items,
  onSendNow,
  onUpdate,
  onRemove,
  onMove,
}: {
  items: QueuedMessage[];
  onSendNow: (id: string) => void;
  onUpdate: (id: string, text: string) => void;
  onRemove: (id: string) => void;
  onMove?: (id: string, direction: 'up' | 'down') => void;
}) {
  const { m } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');

  if (items.length === 0) return null;

  const commitEdit = () => {
    if (!editingId) return;
    const trimmed = draft.trim();
    if (trimmed) {
      onUpdate(editingId, trimmed);
    } else {
      onRemove(editingId);
    }
    setEditingId(null);
    setDraft('');
  };

  return (
    <div
      data-queued-messages
      className="mb-2 overflow-hidden rounded-[18px] sm:rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-composer)]/95 shadow-[var(--shadow-popover)]"
    >
      <button
        type="button"
        onClick={() => setCollapsed((v) => !v)}
        className="flex w-full items-center justify-between gap-2 px-3.5 py-2 text-left transition hover:bg-[var(--bg-hover)]/45"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-[12px] font-medium text-[var(--ink-primary)]">
            {m.composer.queuedTitle}
          </span>
          <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[var(--bg-active)] px-1.5 font-mono text-[10.5px] font-semibold tabular-nums text-[var(--ink-primary)]">
            {items.length}
          </span>
          <span className="hidden truncate text-[11.5px] text-[var(--ink-muted)] sm:inline">
            {m.composer.queuedHint}
          </span>
        </div>
        {collapsed ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        )}
      </button>

      {!collapsed && (
        <div className="border-t border-[var(--border-subtle)]/75 divide-y divide-[var(--border-subtle)]/55">
          {items.map((item, idx) => {
            const isEditing = editingId === item.id;
            return (
              <div
                key={item.id}
                data-queued-item={item.id}
                className="flex items-center justify-between gap-2 px-3.5 py-2"
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitEdit();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-1.5"
                  >
                    <input
                      type="text"
                      aria-label={m.composer.queuedEdit}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingId(null);
                          setDraft('');
                        }
                      }}
                      autoFocus
                      className="min-w-0 flex-1 rounded-md border border-[var(--border-focus)] bg-[var(--bg-elevated)] px-2 py-1 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] outline-none"
                    />
                    <button
                      type="submit"
                      aria-label={m.common.confirm}
                      title={m.common.confirm}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--status-success)] hover:bg-[var(--bg-hover)]"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setDraft('');
                      }}
                      aria-label={m.common.cancel}
                      title={m.common.cancel}
                      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : (
                  <>
                    <div
                      onDoubleClick={() => {
                        setEditingId(item.id);
                        setDraft(item.text);
                      }}
                      title={item.text || m.composer.queuedImageOnly}
                      className="flex min-w-0 flex-1 cursor-text items-center gap-2"
                    >
                      {items.length > 1 && (
                        <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                          {idx + 1}.
                        </span>
                      )}
                      <span className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                        {item.text || m.composer.queuedImageOnly}
                      </span>
                      {item.imageCount > 0 && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
                          <ImageIcon className="h-2.5 w-2.5" />
                          <span>{item.imageCount}</span>
                        </span>
                      )}
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {onMove && items.length > 1 && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMove(item.id, 'up')}
                            title={m.composer.queuedMoveUp}
                            aria-label={m.composer.queuedMoveUp}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === items.length - 1}
                            onClick={() => onMove(item.id, 'down')}
                            title={m.composer.queuedMoveDown}
                            aria-label={m.composer.queuedMoveDown}
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onSendNow(item.id)}
                        title={m.composer.queuedSendNow}
                        aria-label={m.composer.queuedSendNow}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(item.id);
                          setDraft(item.text);
                        }}
                        title={m.composer.queuedEdit}
                        aria-label={m.composer.queuedEdit}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemove(item.id)}
                        title={m.composer.queuedRemove}
                        aria-label={m.composer.queuedRemove}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
