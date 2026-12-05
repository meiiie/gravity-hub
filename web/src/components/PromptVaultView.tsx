import { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Copy,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { SavedPrompt } from '../types';

export function PromptVaultView({
  prompts,
  onCreate,
  onUpdate,
  onDelete,
  onUse,
}: {
  prompts: SavedPrompt[];
  onCreate: (title: string | undefined, content: string) => Promise<void>;
  onUpdate: (
    id: string,
    patch: { title?: string; content?: string; pinned?: boolean }
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUse: (prompt: SavedPrompt) => void;
}) {
  const { m } = useI18n();
  const [query, setQuery] = useState('');
  const [composerMode, setComposerMode] = useState<'closed' | 'new' | string>('closed');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prompts;
    return prompts.filter(
      (p) => p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q)
    );
  }, [prompts, query]);

  const openNew = () => {
    setComposerMode('new');
    setDraftTitle('');
    setDraftContent('');
  };

  const openEdit = (p: SavedPrompt) => {
    setComposerMode(p.id);
    setDraftTitle(p.title);
    setDraftContent(p.content);
  };

  const closeEditor = () => {
    setComposerMode('closed');
    setDraftTitle('');
    setDraftContent('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draftContent.trim();
    if (!content || saving) return;
    setSaving(true);
    try {
      if (composerMode === 'new') {
        await onCreate(draftTitle.trim() || undefined, content);
      } else if (composerMode !== 'closed') {
        await onUpdate(composerMode, {
          title: draftTitle.trim(),
          content,
        });
      }
      closeEditor();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-5 pb-12" data-prompt-vault-view>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-[19px] font-semibold tracking-tight text-[var(--ink-primary)]">
              {m.prompts.title}
            </h1>
            <span className="rounded-md bg-[var(--bg-code-block)] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
              {prompts.length}
            </span>
          </div>
          <p className="mt-0.5 text-[12.5px] text-[var(--ink-muted)]">{m.prompts.subtitle}</p>
        </div>

        <button
          type="button"
          data-new-saved-prompt
          onClick={openNew}
          className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>{m.prompts.newPrompt}</span>
        </button>
      </div>

      {/* Inline Create / Edit Card */}
      {composerMode !== 'closed' && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          data-prompt-editor-form
          className="gh-popover-down rounded-xl border border-[var(--border-strong)] bg-[var(--bg-code-block)] p-4 space-y-3"
        >
          <input
            type="text"
            value={draftTitle}
            onChange={(e) => setDraftTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                closeEditor();
              }
            }}
            placeholder={m.prompts.titlePlaceholder}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[16px] sm:text-[13px] font-medium text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          <textarea
            value={draftContent}
            onChange={(e) => setDraftContent(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') {
                e.preventDefault();
                closeEditor();
              } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && draftContent.trim() && !saving) {
                e.preventDefault();
                void handleSubmit(e as unknown as React.FormEvent);
              }
            }}
            rows={4}
            autoFocus
            placeholder={m.prompts.contentPlaceholder}
            className="w-full resize-y rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-[16px] sm:text-[13px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeEditor}
              className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              {m.prompts.cancel}
            </button>
            <button
              type="submit"
              disabled={!draftContent.trim() || saving}
              className="gh-pressable rounded-lg bg-[#3b82f6] px-3.5 py-1.5 text-[12px] font-medium text-white hover:bg-[#60a5fa] disabled:opacity-40"
            >
              {m.prompts.save}
            </button>
          </div>
        </form>
      )}

      {/* Search Bar */}
      {prompts.length > 0 && (
        <div className="relative max-w-[340px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape' && query) {
                e.preventDefault();
                setQuery('');
              }
            }}
            placeholder={m.prompts.searchPlaceholder}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] py-1.5 pl-8 pr-7 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          {query && (
            <button
              type="button"
              aria-label={m.common.clearFilter}
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Prompt Cards */}
      {prompts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--border-subtle)] px-6 py-14 text-center">
          <Bookmark className="mb-3 h-7 w-7 text-[var(--ink-muted)] opacity-55" />
          <div className="text-[14px] font-semibold text-[var(--ink-primary)]">
            {m.prompts.emptyTitle}
          </div>
          <p className="mt-1 max-w-md text-[12.5px] text-[var(--ink-muted)]">
            {m.prompts.emptyHint}
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
          {m.prompts.noMatch(query)}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {filtered.map((item) => (
            <div
              key={item.id}
              data-saved-prompt-card={item.id}
              className="group flex w-full min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)]"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    {item.pinned && (
                      <Pin className="h-3 w-3 shrink-0 fill-current text-[var(--status-approval)]" />
                    )}
                    <h3 className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                      {item.title}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUse(item)}
                    className="gh-pressable shrink-0 rounded-md bg-[var(--bg-hover)] px-2 py-0.5 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[#3b82f6] hover:text-white"
                  >
                    {m.prompts.useNow}
                  </button>
                </div>

                <p className="line-clamp-3 whitespace-pre-wrap text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                  {item.content}
                </p>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2">
                <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                  {item.useCount > 0 ? m.prompts.usedCount(item.useCount) : ''}
                </span>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => void onUpdate(item.id, { pinned: !item.pinned })}
                    title={item.pinned ? m.prompts.unpin : m.prompts.pin}
                    aria-label={item.pinned ? m.prompts.unpin : m.prompts.pin}
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-md transition ${
                      item.pinned
                        ? 'text-[var(--status-approval)] hover:bg-[var(--bg-hover)]'
                        : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void copyTextUniversal(item.content).then((ok) => {
                        if (!ok) return;
                        setCopiedId(item.id);
                        window.setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 1400);
                      });
                    }}
                    title={m.common.copy}
                    aria-label={m.common.copy}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    {copiedId === item.id ? (
                      <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEdit(item)}
                    title={m.prompts.edit}
                    aria-label={m.prompts.edit}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>

                  {confirmDeleteId === item.id ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void onDelete(item.id);
                      }}
                      onBlur={() => setConfirmDeleteId(null)}
                      className="rounded-md bg-[var(--status-error-bg)] px-2 py-0.5 text-[11px] font-medium text-[var(--status-error)] transition hover:opacity-90"
                    >
                      {m.prompts.confirmDelete}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(item.id)}
                      title={m.prompts.delete}
                      aria-label={m.prompts.delete}
                      className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] transition hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
