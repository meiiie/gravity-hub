import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  FolderPlus,
  Gauge,
  Globe,
  Moon,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { formatRelativeTime } from '../domain/turn-grouping';
import { useFocusTrap } from '../hooks/useFocusTrap';
import type { ThemeMode } from '../hooks/useTheme';
import { useI18n } from '../i18n';
import type { ProjectGroup, SavedPrompt, SessionSummary, SlashCommandInfo } from '../types';
import { StatusGlyph } from './StatusGlyph';

type PaletteKind = 'session' | 'prompt' | 'project' | 'skill' | 'action';

interface PaletteItem {
  id: string;
  label: string;
  sublabel: string;
  badge?: string;
  shortcut?: string;
  kind: PaletteKind;
  session?: SessionSummary;
  onSelect: () => void;
}

function HighlightedLabel({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <span className="text-[var(--link)] underline decoration-[var(--link)]/40 underline-offset-2">
        {text.slice(idx, idx + q.length)}
      </span>
      {text.slice(idx + q.length)}
    </>
  );
}

export function CommandPalette({
  open,
  projects,
  skills = [],
  savedPrompts = [],
  theme,
  onClose,
  onSelectSession,
  onOpenNewConversation,
  onOpenPromptVault,
  onOpenCustomizations,
  onOpenSettings,
  onOpenUsage,
  onUseSkill,
  onUseSavedPrompt,
  onToggleTheme,
  onToggleLocale,
  onOpenPairModal,
  onSync,
}: {
  open: boolean;
  projects: ProjectGroup[];
  skills?: SlashCommandInfo[];
  savedPrompts?: SavedPrompt[];
  theme: ThemeMode;
  onClose: () => void;
  onSelectSession: (id: string) => void;
  onOpenNewConversation: (projectKey?: string) => void;
  onOpenPromptVault?: () => void;
  onOpenCustomizations: () => void;
  onOpenSettings: () => void;
  onOpenUsage?: () => void;
  onUseSkill?: (skillName: string) => void;
  onUseSavedPrompt?: (prompt: SavedPrompt) => void;
  onToggleTheme: () => void;
  onToggleLocale?: () => void;
  onOpenPairModal: () => void;
  onSync: () => void;
}) {
  const { locale, m } = useI18n();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(open, dialogRef);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const activeEl = listRef.current?.querySelector(`[data-palette-idx="${activeIdx}"]`);
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIdx]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const sessions: PaletteItem[] = [];

    for (const g of projects) {
      for (const s of g.sessions) {
        if (!q && s.origin === 'antigravity_cli') continue;
        if (
          !q ||
          s.title.toLowerCase().includes(q) ||
          g.name.toLowerCase().includes(q) ||
          s.preview.toLowerCase().includes(q)
        ) {
          sessions.push({
            id: `s-${s.id}`,
            label: s.title,
            sublabel: `${g.name} · ${formatRelativeTime(s.updatedAt, locale)}`,
            badge: s.origin === 'antigravity_cli' ? 'CLI' : undefined,
            kind: 'session',
            session: s,
            onSelect: () => {
              onSelectSession(s.id);
              onClose();
            },
          });
        }
      }
    }

    const projectItems: PaletteItem[] = q
      ? projects
          .filter(
            (g) =>
              Boolean(g.path) &&
              (g.name.toLowerCase().includes(q) || (g.path ?? '').toLowerCase().includes(q))
          )
          .slice(0, 4)
          .map((g) => ({
            id: `p-${g.key}`,
            label: g.name,
            sublabel: m.common.sessionsCount(g.sessionCount),
            kind: 'project' as const,
            onSelect: () => {
              onClose();
              onOpenNewConversation(g.key);
            },
          }))
      : [];

    const skillItems: PaletteItem[] =
      q && onUseSkill
        ? skills
            .filter(
              (sk) =>
                sk.name.toLowerCase().includes(q.replace(/^\//, '')) ||
                sk.description.toLowerCase().includes(q)
            )
            .slice(0, 5)
            .map((sk) => ({
              id: `sk-${sk.name}`,
              label: `/${sk.name}`,
              sublabel: sk.description,
              kind: 'skill' as const,
              onSelect: () => {
                onClose();
                onUseSkill(sk.name);
              },
            }))
        : [];

    const promptItems: PaletteItem[] =
      onUseSavedPrompt && savedPrompts.length > 0
        ? savedPrompts
            .filter(
              (pr) =>
                !q ||
                pr.title.toLowerCase().includes(q) ||
                pr.content.toLowerCase().includes(q)
            )
            .slice(0, q ? 5 : 3)
            .map((pr) => ({
              id: `pr-${pr.id}`,
              label: pr.title,
              sublabel: pr.content.replace(/\s+/g, ' ').slice(0, 60),
              kind: 'prompt' as const,
              onSelect: () => {
                onClose();
                onUseSavedPrompt(pr);
              },
            }))
        : [];

    const actions: PaletteItem[] = [
      {
        id: 'act-new',
        label: m.sidebar.newConversation,
        sublabel: m.palette.actNewSub,
        shortcut: 'Ctrl+N',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenNewConversation();
        },
      },
      ...(onOpenPromptVault
        ? [
            {
              id: 'act-prompts',
              label: m.sidebar.promptVault,
              sublabel: m.palette.actPromptsSub,
              kind: 'action' as const,
              onSelect: () => {
                onClose();
                onOpenPromptVault();
              },
            },
          ]
        : []),
      ...(onOpenUsage
        ? [
            {
              id: 'act-usage',
              label: m.settings.tabs.models,
              sublabel: m.palette.actUsageSub,
              kind: 'action' as const,
              onSelect: () => {
                onClose();
                onOpenUsage();
              },
            },
          ]
        : []),
      {
        id: 'act-cust',
        label: m.sidebar.customizations,
        sublabel: m.palette.actCustSub,
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenCustomizations();
        },
      },
      {
        id: 'act-settings',
        label: m.sidebar.settings,
        sublabel: m.palette.actSettingsSub,
        shortcut: 'Ctrl+,',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenSettings();
        },
      },
      {
        id: 'act-pair',
        label: m.sidebar.iosAndQr,
        sublabel: m.palette.actPairSub,
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenPairModal();
        },
      },
      {
        id: 'act-theme',
        label: theme === 'dark' ? m.palette.actSwitchLight : m.palette.actSwitchDark,
        sublabel: m.palette.actThemeSub,
        kind: 'action',
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
      ...(onToggleLocale
        ? [
            {
              id: 'act-lang',
              label: m.palette.actSwitchLang,
              sublabel: m.palette.actSwitchLangSub,
              kind: 'action' as const,
              onSelect: () => {
                onToggleLocale();
                onClose();
              },
            },
          ]
        : []),
      {
        id: 'act-sync',
        label: m.palette.actSyncLabel,
        sublabel: m.palette.actSyncSub,
        kind: 'action',
        onSelect: () => {
          onSync();
          onClose();
        },
      },
    ];

    const matchedActions = actions.filter(
      (act) => !q || act.label.toLowerCase().includes(q) || act.sublabel.toLowerCase().includes(q)
    );

    return [...sessions.slice(0, 8), ...promptItems, ...projectItems, ...skillItems, ...matchedActions];
  }, [
    projects,
    skills,
    savedPrompts,
    query,
    theme,
    locale,
    m,
    onSelectSession,
    onOpenNewConversation,
    onOpenPromptVault,
    onOpenCustomizations,
    onOpenSettings,
    onOpenUsage,
    onUseSkill,
    onUseSavedPrompt,
    onToggleTheme,
    onToggleLocale,
    onOpenPairModal,
    onSync,
    onClose,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
      } else if (e.key === 'Enter' && items[activeIdx]) {
        if (e.isComposing || e.keyCode === 229) return;
        e.preventDefault();
        items[activeIdx].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, items, activeIdx, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--bg-backdrop)] px-3 pt-[11vh] backdrop-blur-xs">
      <div onClick={onClose} className="fixed inset-0" />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={m.palette.ariaLabel}
        data-command-palette
        className="gh-popover-in relative z-10 w-full max-w-[540px] overflow-hidden rounded-[14px] bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)]"
      >
        <div className="flex h-[46px] items-center gap-2.5 border-b border-[var(--border-subtle)] px-3.5">
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            placeholder={m.palette.placeholder}
            autoFocus
            className="w-full bg-transparent text-[16px] sm:text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label={m.palette.clearSearch}
              onClick={() => {
                setQuery('');
                setActiveIdx(0);
              }}
              className="inline-flex h-5 w-5 items-center justify-center rounded text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
            Esc
          </kbd>
        </div>

        <div ref={listRef} className="max-h-[340px] overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-10 text-center text-[12.5px] text-[var(--ink-muted)]">
              {m.palette.noResults(query)}
            </div>
          ) : (
            items.map((item, idx) => {
              const prevKind = idx > 0 ? items[idx - 1].kind : null;
              const showSectionHeader = prevKind !== item.kind;
              return (
                <div key={item.id}>
                  {showSectionHeader && (
                    <div
                      className={`px-2.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] ${
                        idx === 0
                          ? 'pt-1 pb-1'
                          : 'mt-1.5 border-t border-[var(--border-subtle)] pt-2 pb-1'
                      }`}
                    >
                      {m.palette.sections[item.kind]}
                    </div>
                  )}
                  <button
                    type="button"
                    data-palette-idx={idx}
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={item.onSelect}
                    className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-[7px] text-left transition-colors ${
                      idx === activeIdx
                        ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)]'
                    }`}
                  >
                    {item.session ? (
                      <StatusGlyph status={item.session.status} showIdle />
                    ) : item.kind === 'prompt' ? (
                      <Bookmark className="h-3.5 w-3.5 shrink-0 text-[var(--status-approval)]" />
                    ) : item.kind === 'project' ? (
                      <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.kind === 'skill' ? (
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--ink-code-inline)]" />
                    ) : item.id === 'act-new' ? (
                      <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-prompts' ? (
                      <Bookmark className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-usage' ? (
                      <Gauge className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                    ) : item.id === 'act-cust' ? (
                      <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-settings' ? (
                      <Settings className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-pair' ? (
                      <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-lang' ? (
                      <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-theme' ? (
                      theme === 'dark' ? (
                        <Sun className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                      ) : (
                        <Moon className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                      )
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    )}

                    <span
                      className={`min-w-0 flex-1 truncate text-[12.5px] font-medium ${
                        item.kind === 'skill' ? 'font-mono' : ''
                      }`}
                    >
                      <HighlightedLabel text={item.label} query={query} />
                    </span>

                    {item.badge && (
                      <span className="shrink-0 rounded bg-[var(--bg-hover)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--ink-muted)]">
                        {item.badge}
                      </span>
                    )}

                    <span className="max-w-[115px] sm:max-w-[200px] shrink-0 truncate font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {item.sublabel}
                    </span>

                    {item.shortcut && (
                      <kbd className="hidden sm:inline-block shrink-0 rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Crisp keyboard navigation legend bar */}
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] bg-[var(--bg-code-block)]/70 px-3.5 py-1.5 text-[10.5px] text-[var(--ink-muted)]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[var(--border-subtle)] px-1 font-mono text-[9.5px]">↑↓</kbd>
              <span>{m.palette.footerSelect}</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[var(--border-subtle)] px-1 font-mono text-[9.5px]">↵</kbd>
              <span>{m.palette.footerOpen}</span>
            </span>
          </div>
          <span className="font-mono tabular-nums">{m.common.itemsCount(items.length)}</span>
        </div>
      </div>
    </div>
  );
}
