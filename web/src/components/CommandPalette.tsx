import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FolderPlus,
  Gauge,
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
import type { ThemeMode } from '../hooks/useTheme';
import type { ProjectGroup, SessionSummary, SlashCommandInfo } from '../types';
import { StatusGlyph } from './StatusGlyph';

type PaletteKind = 'session' | 'project' | 'skill' | 'action';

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

const SECTION_LABELS: Record<PaletteKind, string> = {
  session: 'Hội thoại',
  project: 'Tạo phiên trong dự án',
  skill: 'Lệnh & Skills',
  action: 'Thao tác nhanh',
};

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
  theme,
  onClose,
  onSelectSession,
  onOpenNewConversation,
  onOpenCustomizations,
  onOpenSettings,
  onOpenUsage,
  onUseSkill,
  onToggleTheme,
  onOpenPairModal,
  onSync,
}: {
  open: boolean;
  projects: ProjectGroup[];
  skills?: SlashCommandInfo[];
  theme: ThemeMode;
  onClose: () => void;
  onSelectSession: (id: string) => void;
  onOpenNewConversation: (projectKey?: string) => void;
  onOpenCustomizations: () => void;
  onOpenSettings: () => void;
  onOpenUsage?: () => void;
  onUseSkill?: (skillName: string) => void;
  onToggleTheme: () => void;
  onOpenPairModal: () => void;
  onSync: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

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
            sublabel: `${g.name} · ${formatRelativeTime(s.updatedAt)}`,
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
            sublabel: `${g.sessionCount} phiên`,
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

    const actions: PaletteItem[] = [
      {
        id: 'act-new',
        label: 'New Conversation',
        sublabel: 'Tạo hội thoại mới',
        shortcut: 'Ctrl+N',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenNewConversation();
        },
      },
      ...(onOpenUsage
        ? [
            {
              id: 'act-usage',
              label: 'Models & Usage',
              sublabel: 'Gói tài khoản, catalog model & thống kê 7d/5h',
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
        label: 'Customizations',
        sublabel: 'Skills, Plugins, MCP, Hooks & Rules',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenCustomizations();
        },
      },
      {
        id: 'act-settings',
        label: 'Settings',
        sublabel: 'Giao diện, quyền & Remote Control',
        shortcut: 'Ctrl+,',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenSettings();
        },
      },
      {
        id: 'act-pair',
        label: 'Cài iOS / QR',
        sublabel: 'Cài app iPhone qua USB, mã QR & Tunnel',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenPairModal();
        },
      },
      {
        id: 'act-theme',
        label:
          theme === 'dark'
            ? 'Chuyển sang giao diện sáng (Paper)'
            : 'Chuyển sang giao diện tối (Obsidian)',
        sublabel: 'Đổi bảng màu',
        kind: 'action',
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'act-sync',
        label: 'Đồng bộ ngay toàn bộ phiên & catalog',
        sublabel: 'Quét SQLite, ACP session/list và tài khoản',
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

    return [...sessions.slice(0, 8), ...projectItems, ...skillItems, ...matchedActions];
  }, [
    projects,
    skills,
    query,
    theme,
    onSelectSession,
    onOpenNewConversation,
    onOpenCustomizations,
    onOpenSettings,
    onOpenUsage,
    onUseSkill,
    onToggleTheme,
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
        role="dialog"
        aria-modal="true"
        aria-label="Tìm nhanh phiên và thao tác"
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
            placeholder="Tìm hội thoại, dự án, /skill hoặc thao tác..."
            autoFocus
            className="w-full bg-transparent text-[16px] sm:text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          {query && (
            <button
              type="button"
              aria-label="Xóa tìm kiếm"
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
              Không tìm thấy kết quả khớp &ldquo;{query}&rdquo;.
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
                      {SECTION_LABELS[item.kind]}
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
                    ) : item.kind === 'project' ? (
                      <FolderPlus className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.kind === 'skill' ? (
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--ink-code-inline)]" />
                    ) : item.id === 'act-new' ? (
                      <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-usage' ? (
                      <Gauge className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                    ) : item.id === 'act-cust' ? (
                      <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-settings' ? (
                      <Settings className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    ) : item.id === 'act-pair' ? (
                      <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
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
              <span>Chọn</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <kbd className="rounded border border-[var(--border-subtle)] px-1 font-mono text-[9.5px]">↵</kbd>
              <span>Mở</span>
            </span>
          </div>
          <span className="font-mono tabular-nums">{items.length} mục</span>
        </div>
      </div>
    </div>
  );
}
