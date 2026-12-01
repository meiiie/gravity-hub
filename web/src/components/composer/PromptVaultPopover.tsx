import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUpRight, Bookmark, Pin, Search } from 'lucide-react';
import { useDismissible } from '../../hooks/useDismissible';
import { useI18n } from '../../i18n';
import type { SavedPrompt } from '../../types';

export function PromptVaultPopover({
  prompts,
  onSelect,
  onOpenVault,
  onOpenChange,
}: {
  prompts: SavedPrompt[];
  onSelect: (prompt: SavedPrompt) => void;
  onOpenVault: () => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const { m } = useI18n();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [isCompactViewport, setIsCompactViewport] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsCompactViewport(e.matches);
    setIsCompactViewport(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    onOpenChange?.(open);
    return () => {
      if (open) onOpenChange?.(false);
    };
  }, [open, onOpenChange]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);
  useDismissible(open, close, rootRef, panelRef);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return prompts.slice(0, 12);
    return prompts
      .filter((p) => p.title.toLowerCase().includes(q) || p.content.toLowerCase().includes(q))
      .slice(0, 12);
  }, [prompts, query]);

  const popoverOverlay = open ? (
    <>
      <div
        onClick={close}
        className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
      />
      <div
        ref={panelRef}
        data-composer-prompts-popover
        className="gh-popover-up fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 max-h-[72dvh] overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:left-0 sm:bottom-full sm:mb-2 sm:w-[316px] sm:rounded-xl"
      >
        <div className="mx-auto mt-2 mb-1 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
        {prompts.length > 3 && (
          <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-2.5 py-2 sm:py-1.5">
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
            <input
              type="text"
              autoFocus={!isCompactViewport}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={m.composer.savedPromptsSearch}
              className="min-w-0 flex-1 bg-transparent text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
            />
          </div>
        )}

        <div className="max-h-[48dvh] sm:max-h-64 overflow-y-auto p-1.5 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="px-2.5 py-4 text-center text-[12px] text-[var(--ink-muted)]">
              {m.composer.savedPromptsEmpty}
            </div>
          ) : (
            filtered.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelect(item);
                  close();
                }}
                className="flex w-full flex-col gap-0.5 rounded-lg px-2.5 py-2 sm:py-1.5 text-left transition hover:bg-[var(--bg-hover)]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  {item.pinned && (
                    <Pin className="h-3 w-3 shrink-0 fill-current text-[var(--status-approval)]" />
                  )}
                  <span className="truncate text-[13px] sm:text-[12px] font-medium text-[var(--ink-primary)]">
                    {item.title}
                  </span>
                </div>
                <span className="truncate text-[11.5px] sm:text-[11px] text-[var(--ink-muted)]">
                  {item.content.replace(/\s+/g, ' ')}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="border-t border-[var(--border-subtle)] p-1.5 sm:p-1">
          <button
            type="button"
            onClick={() => {
              close();
              onOpenVault();
            }}
            className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 sm:py-1.5 text-[12.5px] sm:text-[11.5px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <span>{m.composer.managePrompts}</span>
            <ArrowUpRight className="h-3.5 w-3.5 opacity-70" />
          </button>
        </div>
      </div>
    </>
  ) : null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-composer-prompts-btn
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setOpen((v) => {
            const next = !v;
            if (next && isCompactViewport && document.activeElement instanceof HTMLElement) {
              document.activeElement.blur();
            }
            return next;
          });
        }}
        title={m.composer.savedPromptsTitle}
        aria-label={m.composer.savedPromptsTitle}
        aria-expanded={open}
        className={`relative inline-flex h-[36px] w-[36px] sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-full sm:rounded-lg transition ${
          open
            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
            : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
        }`}
      >
        <Bookmark className="h-[18px] w-[18px] sm:h-3.5 sm:w-3.5" />
        {prompts.length > 0 && (
          <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#3b82f6]" />
        )}
      </button>

      {isCompactViewport && typeof document !== 'undefined'
        ? createPortal(popoverOverlay, document.body)
        : popoverOverlay}
    </div>
  );
}
