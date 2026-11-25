import { useEffect, useMemo, useState } from 'react';
import {
  Moon,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { formatRelativeTime } from '../domain/turn-grouping';
import type { ThemeMode } from '../hooks/useTheme';
import type { ProjectGroup, SessionSummary } from '../types';
import { StatusGlyph } from './StatusGlyph';

interface PaletteItem {
  id: string;
  label: string;
  sublabel: string;
  kind: 'session' | 'action';
  session?: SessionSummary;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  projects,
  theme,
  onClose,
  onSelectSession,
  onOpenNewConversation,
  onOpenCustomizations,
  onOpenSettings,
  onToggleTheme,
  onOpenPairModal,
  onSync,
}: {
  open: boolean;
  projects: ProjectGroup[];
  theme: ThemeMode;
  onClose: () => void;
  onSelectSession: (id: string) => void;
  onOpenNewConversation: (projectKey?: string) => void;
  onOpenCustomizations: () => void;
  onOpenSettings: () => void;
  onToggleTheme: () => void;
  onOpenPairModal: () => void;
  onSync: () => void;
}) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    for (const g of projects) {
      for (const s of g.sessions) {
        if (
          !q ||
          s.title.toLowerCase().includes(q) ||
          g.name.toLowerCase().includes(q) ||
          s.preview.toLowerCase().includes(q)
        ) {
          list.push({
            id: `s-${s.id}`,
            label: s.title,
            sublabel: `${g.name} · ${formatRelativeTime(s.updatedAt)}`,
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

    const actions: PaletteItem[] = [
      {
        id: 'act-new',
        label: 'New Conversation',
        sublabel: 'Tạo hội thoại mới (Ctrl+N)',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenNewConversation();
        },
      },
      {
        id: 'act-cust',
        label: 'Customizations (Skills, Plugins, MCP, Hooks)',
        sublabel: 'Mở trình duyệt tùy biến cục bộ',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenCustomizations();
        },
      },
      {
        id: 'act-settings',
        label: 'Settings',
        sublabel: 'Cài đặt giao diện, quyền & Remote Control (Ctrl+,)',
        kind: 'action',
        onSelect: () => {
          onClose();
          onOpenSettings();
        },
      },
      {
        id: 'act-pair',
        label: 'Kết nối điện thoại bằng mã QR',
        sublabel: 'Quét QR & Cloudflare Tunnel',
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
        label: 'Đồng bộ lại toàn bộ phiên Antigravity',
        sublabel: 'Quét SQLite và ACP session/list',
        kind: 'action',
        onSelect: () => {
          onSync();
          onClose();
        },
      },
    ];

    for (const act of actions) {
      if (!q || act.label.toLowerCase().includes(q) || act.sublabel.toLowerCase().includes(q)) {
        list.push(act);
      }
    }

    return list.slice(0, 16);
  }, [
    projects,
    query,
    theme,
    onSelectSession,
    onOpenNewConversation,
    onOpenCustomizations,
    onOpenSettings,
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
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-[var(--bg-backdrop)] px-3 pt-[12vh] backdrop-blur-xs">
      <div onClick={onClose} className="fixed inset-0" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Tìm nhanh phiên và thao tác"
        className="gh-popover-in relative z-10 w-full max-w-lg overflow-hidden rounded-2xl bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)]"
      >
        <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            placeholder="Chuyển nhanh phiên, dự án hoặc lệnh..."
            autoFocus
            className="w-full bg-transparent text-[13.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--ink-muted)]">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {items.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--ink-muted)]">
              Không tìm thấy kết quả.
            </div>
          ) : (
            items.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={item.onSelect}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                  idx === activeIdx
                    ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)]'
                }`}
              >
                {item.session ? (
                  <StatusGlyph status={item.session.status} showIdle />
                ) : item.id === 'act-new' ? (
                  <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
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
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium">
                  {item.label}
                </span>
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                  {item.sublabel}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
