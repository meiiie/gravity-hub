import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Blocks,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Eye,
  FileCode2,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
  Webhook,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { copyTextUniversal, triggerNativeHaptic } from '../lib/nativeBridge';
import type { CustomizationHook, CustomizationsResponse } from '../types';
import { MarkdownView } from './MarkdownView';

type CustTab = 'skills' | 'plugins' | 'mcp' | 'hooks' | 'rules';

const MCP_PREVIEW_TOOLS = 6;

function sourceBadgeClass(source: string): string {
  if (source === 'builtin') {
    return 'bg-[var(--bg-active)] text-[var(--ink-secondary)] border-[var(--border-subtle)]';
  }
  if (source === 'user') {
    return 'bg-[var(--bg-inline-code)] text-[var(--ink-code-inline)] border-transparent';
  }
  return 'bg-[var(--bg-canvas)] text-[var(--ink-muted)] border-[var(--border-subtle)]';
}

export function CustomizationsView({
  data,
  loading,
  onRefresh,
  onUseSkill,
}: {
  data: CustomizationsResponse | null;
  loading: boolean;
  onRefresh: () => void;
  onUseSkill?: (skillName: string) => void;
}) {
  const { m } = useI18n();
  const [tab, setTab] = useState<CustTab>('skills');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<string>('all');
  const [expandedSkills, setExpandedSkills] = useState<Record<string, boolean>>({});
  const [expandedMcp, setExpandedMcp] = useState<Record<string, boolean>>({});
  const [rulesMode, setRulesMode] = useState<'preview' | 'raw'>('preview');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const q = query.trim().toLowerCase();

  const triggerCopy = (key: string, text: string) => {
    void copyTextUniversal(text).then((ok) => {
      if (!ok) return;
      triggerNativeHaptic('light');
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1400);
    });
  };

  const skillSources = useMemo(() => {
    const counts = new Map<string, number>();
    for (const sk of data?.skills ?? []) {
      const src = sk.source || 'other';
      counts.set(src, (counts.get(src) ?? 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => {
      if (a[0] === 'user') return -1;
      if (b[0] === 'user') return 1;
      if (a[0] === 'builtin') return -1;
      if (b[0] === 'builtin') return 1;
      return b[1] - a[1];
    });
  }, [data]);

  const filteredSkills = useMemo(
    () =>
      (data?.skills ?? []).filter((s) => {
        if (sourceFilter !== 'all' && (s.source || 'other') !== sourceFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.source.toLowerCase().includes(q) ||
          s.path.toLowerCase().includes(q)
        );
      }),
    [data, q, sourceFilter]
  );

  const filteredPlugins = useMemo(
    () =>
      (data?.plugins ?? []).filter(
        (p) => !q || p.name.toLowerCase().includes(q) || (p.id ?? '').toLowerCase().includes(q)
      ),
    [data, q]
  );

  const filteredMcp = useMemo(
    () =>
      (data?.mcpServers ?? []).filter(
        (srv) =>
          !q ||
          srv.name.toLowerCase().includes(q) ||
          srv.tools.some((t) => t.toLowerCase().includes(q))
      ),
    [data, q]
  );

  const groupedHooks = useMemo(() => {
    const filtered = (data?.hooks ?? []).filter(
      (h) =>
        !q ||
        h.group.toLowerCase().includes(q) ||
        h.event.toLowerCase().includes(q) ||
        h.command.toLowerCase().includes(q) ||
        (h.matcher ?? '').toLowerCase().includes(q)
    );
    const groups = new Map<string, CustomizationHook[]>();
    for (const hk of filtered) {
      const key = hk.group || 'default';
      const list = groups.get(key) ?? [];
      list.push(hk);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [data, q]);

  const totalHooksFiltered = useMemo(
    () => groupedHooks.reduce((acc, [, list]) => acc + list.length, 0),
    [groupedHooks]
  );

  const tabs: { id: CustTab; label: string; badge: string; icon: React.ReactNode }[] = [
    {
      id: 'skills',
      label: m.customizations.tabs.skills,
      badge: String(data?.skills.length ?? 0),
      icon: <Sparkles className="h-3.5 w-3.5 shrink-0" />,
    },
    {
      id: 'plugins',
      label: m.customizations.tabs.plugins,
      badge: String(data?.plugins.length ?? 0),
      icon: <Blocks className="h-3.5 w-3.5 shrink-0" />,
    },
    {
      id: 'mcp',
      label: m.customizations.tabs.mcp,
      badge: String(data?.mcpServers.length ?? 0),
      icon: <Plug className="h-3.5 w-3.5 shrink-0" />,
    },
    {
      id: 'hooks',
      label: m.customizations.tabs.hooks,
      badge: String(data?.hooks.length ?? 0),
      icon: <Webhook className="h-3.5 w-3.5 shrink-0" />,
    },
    {
      id: 'rules',
      label: m.customizations.tabs.rules,
      badge: m.customizations.linesCount(data?.globalRulesLines ?? 0),
      icon: <BookOpen className="h-3.5 w-3.5 shrink-0" />,
    },
  ];

  const activeTotals = useMemo(() => {
    switch (tab) {
      case 'skills':
        return { shown: filteredSkills.length, total: data?.skills.length ?? 0 };
      case 'plugins':
        return { shown: filteredPlugins.length, total: data?.plugins.length ?? 0 };
      case 'mcp':
        return { shown: filteredMcp.length, total: data?.mcpServers.length ?? 0 };
      case 'hooks':
        return { shown: totalHooksFiltered, total: data?.hooks.length ?? 0 };
      case 'rules':
        return { shown: data?.globalRulesLines ?? 0, total: data?.globalRulesLines ?? 0 };
    }
  }, [tab, filteredSkills.length, filteredPlugins.length, filteredMcp.length, totalHooksFiltered, data]);

  const toggleSkillExpand = (key: string) => {
    setExpandedSkills((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleMcpExpand = (name: string) => {
    setExpandedMcp((prev) => ({ ...prev, [name]: !prev[name] }));
  };

  return (
    <div
      className="mx-auto w-full min-w-0 max-w-[860px] space-y-4 pb-12"
      data-customizations-view
    >
      {/* Compact Header — single row on both mobile and desktop */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-[18px] sm:text-[20px] font-semibold tracking-tight text-[var(--ink-primary)]">
            {m.customizations.title}
          </h1>
          <p className="mt-0.5 text-[12px] sm:text-[12.5px] leading-snug text-[var(--ink-muted)]">
            {m.customizations.subtitlePrefix}{' '}
            <code className="rounded bg-[var(--bg-inline-code)] px-1 py-0.5 font-mono text-[11px] text-[var(--ink-code-inline)]">
              ~/.gemini/config
            </code>{' '}
            {m.customizations.subtitleSuffix}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          aria-label={m.common.reload}
          className="gh-pressable inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-2.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)] hover:text-[var(--ink-primary)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{m.common.reload}</span>
        </button>
      </div>

      {/* Navigation Tabs & Search */}
      <div className="space-y-2.5 border-b border-[var(--border-subtle)] pb-3.5">
        <div
          role="tablist"
          aria-label={m.customizations.title}
          onKeyDown={(e) => {
            const idx = tabs.findIndex((t) => t.id === tab);
            let nextIdx = -1;
            if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
            else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
            else if (e.key === 'Home') nextIdx = 0;
            else if (e.key === 'End') nextIdx = tabs.length - 1;
            if (nextIdx >= 0) {
              e.preventDefault();
              const nextId = tabs[nextIdx].id;
              setTab(nextId);
              e.currentTarget
                .querySelector<HTMLButtonElement>(`[data-cust-tab="${nextId}"]`)
                ?.focus();
            }
          }}
          className="flex flex-wrap items-center gap-1.5"
        >
          {tabs.map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                data-cust-tab={t.id}
                tabIndex={active ? 0 : -1}
                aria-selected={active}
                onClick={() => setTab(t.id)}
                className={`gh-pressable-subtle inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[12px] sm:text-[12.5px] font-medium transition ${
                  active
                    ? 'border-[var(--border-strong)] bg-[var(--bg-composer)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.04)]'
                    : 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                      : 'bg-[var(--bg-code-block)] text-[var(--ink-muted)]'
                  }`}
                >
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search + Source Filter Row */}
        {tab !== 'rules' && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative min-w-0 flex-1 sm:max-w-[340px]">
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
                placeholder={m.customizations.filterPlaceholder}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] py-1.5 pl-8 pr-16 text-[16px] sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none transition-colors focus:border-[var(--border-focus)] focus:bg-[var(--bg-composer)]"
              />
              <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1.5">
                {(q || (tab === 'skills' && sourceFilter !== 'all')) && (
                  <span className="font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                    {m.customizations.resultsCount(activeTotals.shown, activeTotals.total)}
                  </span>
                )}
                {query && (
                  <button
                    type="button"
                    aria-label={m.common.clearFilter}
                    onClick={() => setQuery('')}
                    className="rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {tab === 'skills' && skillSources.length > 1 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSourceFilter('all')}
                  className={`gh-pressable-subtle inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition ${
                    sourceFilter === 'all'
                      ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                      : 'border-[var(--border-subtle)] bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span>{m.customizations.allSources}</span>
                  <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                    {data?.skills.length ?? 0}
                  </span>
                </button>
                {skillSources.map(([src, count]) => {
                  const active = sourceFilter === src;
                  return (
                    <button
                      key={src}
                      type="button"
                      onClick={() => setSourceFilter(active ? 'all' : src)}
                      className={`gh-pressable-subtle inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition ${
                        active
                          ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                          : 'border-[var(--border-subtle)] bg-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span>{m.customizations.sourceLabel(src)}</span>
                      <span className="font-mono text-[10px] tabular-nums text-[var(--ink-muted)]">
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tab Content — Skills */}
      {tab === 'skills' && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {filteredSkills.length === 0 ? (
            <div className="col-span-full py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptySkills}
            </div>
          ) : (
            filteredSkills.map((sk, idx) => {
              const cardKey = `${sk.source}-${sk.name}-${sk.path}`;
              const isExpanded = Boolean(expandedSkills[cardKey]);
              const copyCmdKey = `skill-cmd-${cardKey}`;
              const copyPathKey = `skill-path-${cardKey}`;
              const hasLongDesc = sk.description.length > 130;
              return (
                <article
                  key={cardKey}
                  className={`group flex w-full min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3.5 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)] ${
                    idx >= 8 ? 'gh-defer-card' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSkillExpand(cardKey)}
                        className="min-w-0 flex-1 truncate text-left font-mono text-[13px] font-semibold text-[var(--ink-primary)] hover:underline"
                      >
                        /{sk.name}
                      </button>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {sk.source && (
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium ${sourceBadgeClass(
                              sk.source
                            )}`}
                          >
                            {m.customizations.sourceLabel(sk.source)}
                          </span>
                        )}
                        {onUseSkill && (
                          <button
                            type="button"
                            onClick={() => {
                              triggerNativeHaptic('light');
                              onUseSkill(sk.name);
                            }}
                            className="gh-pressable inline-flex items-center gap-0.5 rounded-md bg-[var(--bg-active)] px-2 py-1 text-[11px] font-medium text-[var(--ink-primary)] hover:bg-[#3b82f6] hover:text-white"
                          >
                            <span>{m.customizations.useSkill}</span>
                            <ArrowUpRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    {sk.description && (
                      <p
                        onClick={() => toggleSkillExpand(cardKey)}
                        className={`cursor-pointer text-[12.5px] leading-relaxed text-[var(--ink-secondary)] [overflow-wrap:anywhere] ${
                          isExpanded ? '' : 'line-clamp-3'
                        }`}
                      >
                        {sk.description}
                      </p>
                    )}

                    {isExpanded && sk.path && (
                      <div className="mt-2 flex items-start justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5">
                        <span className="min-w-0 flex-1 font-mono text-[10.5px] leading-snug text-[var(--ink-muted)] [overflow-wrap:anywhere]">
                          {sk.path}
                        </span>
                        <button
                          type="button"
                          aria-label={m.customizations.copyPath}
                          onClick={() => triggerCopy(copyPathKey, sk.path)}
                          className="shrink-0 rounded p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                        >
                          {copiedKey === copyPathKey ? (
                            <Check className="h-3 w-3 text-[var(--status-success)]" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Subtle Footer Row */}
                  <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/60 pt-2">
                    <button
                      type="button"
                      onClick={() => triggerCopy(copyCmdKey, `/${sk.name}`)}
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      {copiedKey === copyCmdKey ? (
                        <Check className="h-3 w-3 text-[var(--status-success)]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>
                        {copiedKey === copyCmdKey ? m.common.copied : `/${sk.name}`}
                      </span>
                    </button>

                    {(hasLongDesc || sk.path) && (
                      <button
                        type="button"
                        aria-expanded={isExpanded}
                        onClick={() => toggleSkillExpand(cardKey)}
                        className="inline-flex shrink-0 items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <span>
                          {isExpanded ? m.customizations.collapse : m.customizations.details}
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-3 w-3" />
                        ) : (
                          <ChevronDown className="h-3 w-3" />
                        )}
                      </button>
                    )}
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* Tab Content — Plugins */}
      {tab === 'plugins' && (
        <div className="space-y-2.5">
          {filteredPlugins.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyPlugins}
            </div>
          ) : (
            filteredPlugins.map((pl) => {
              const copyIdKey = `plugin-${pl.name}`;
              return (
                <div
                  key={pl.name}
                  className="flex w-full min-w-0 items-start justify-between gap-3 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3.5 py-3 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)]"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          pl.enabled ? 'bg-[var(--status-success)]' : 'bg-[var(--ink-muted)]/40'
                        }`}
                      />
                      <span className="truncate font-semibold text-[13.5px] text-[var(--ink-primary)]">
                        {pl.name}
                      </span>
                      {pl.version && (
                        <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-muted)]">
                          v{pl.version}
                        </span>
                      )}
                    </div>
                    {pl.id && (
                      <button
                        type="button"
                        onClick={() => triggerCopy(copyIdKey, pl.id ?? '')}
                        className="inline-flex max-w-full items-center gap-1 text-left font-mono text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                      >
                        <span className="[overflow-wrap:anywhere]">{pl.id}</span>
                        {copiedKey === copyIdKey && (
                          <Check className="h-3 w-3 shrink-0 text-[var(--status-success)]" />
                        )}
                      </button>
                    )}
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      pl.enabled
                        ? 'bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]'
                        : 'bg-[var(--bg-hover)] text-[var(--ink-muted)]'
                    }`}
                  >
                    {pl.enabled ? m.customizations.enabled : m.customizations.disabled}
                  </span>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Tab Content — MCP Servers */}
      {tab === 'mcp' && (
        <div className="space-y-2.5">
          {filteredMcp.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyMcp}
            </div>
          ) : (
            filteredMcp.map((srv) => {
              const matchingTools = q
                ? srv.tools.filter((t) => t.toLowerCase().includes(q))
                : srv.tools;
              const toolsToRender = matchingTools.length > 0 ? matchingTools : srv.tools;
              const isExpanded = Boolean(expandedMcp[srv.name]) || Boolean(q);
              const visibleTools = isExpanded
                ? toolsToRender
                : toolsToRender.slice(0, MCP_PREVIEW_TOOLS);
              const hasHiddenTools = !q && toolsToRender.length > MCP_PREVIEW_TOOLS;

              return (
                <section
                  key={srv.name}
                  className="w-full min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <Plug className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                      <span className="truncate font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                        {srv.name}
                      </span>
                    </div>
                    <span className="shrink-0 rounded-md bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                      {m.customizations.toolsCount(srv.toolCount)}
                    </span>
                  </div>

                  {visibleTools.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {visibleTools.map((toolName) => {
                        const tKey = `mcp-${srv.name}-${toolName}`;
                        const isCopied = copiedKey === tKey;
                        return (
                          <button
                            key={toolName}
                            type="button"
                            onClick={() => triggerCopy(tKey, toolName)}
                            className="gh-pressable-subtle inline-flex max-w-full items-center gap-1 rounded-md bg-[var(--bg-inline-code)] px-2 py-1 font-mono text-[11px] text-[var(--ink-code-inline)] transition hover:bg-[var(--bg-active)]"
                          >
                            <span className="truncate">{toolName}</span>
                            {isCopied && (
                              <Check className="h-3 w-3 shrink-0 text-[var(--status-success)]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {hasHiddenTools && (
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => toggleMcpExpand(srv.name)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      {isExpanded ? (
                        <>
                          <ChevronUp className="h-3.5 w-3.5" />
                          <span>{m.customizations.collapse}</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3.5 w-3.5" />
                          <span>{m.customizations.showAllTools(toolsToRender.length)}</span>
                        </>
                      )}
                    </button>
                  )}
                </section>
              );
            })
          )}
        </div>
      )}

      {/* Tab Content — Hooks (grouped by hook group) */}
      {tab === 'hooks' && (
        <div className="space-y-3">
          {groupedHooks.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyHooks}
            </div>
          ) : (
            groupedHooks.map(([groupName, hooks]) => (
              <section
                key={groupName}
                className="w-full min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)]"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)]/50 px-3.5 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Webhook className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                    <span className="truncate text-[13px] font-semibold text-[var(--ink-primary)]">
                      {groupName}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                    {m.customizations.hooksCount(hooks.length)}
                  </span>
                </div>

                <div className="divide-y divide-[var(--border-subtle)]/70">
                  {hooks.map((hk, i) => {
                    const copyHookKey = `hook-${groupName}-${hk.event}-${i}`;
                    return (
                      <div
                        key={`${hk.event}-${i}`}
                        className="flex items-start justify-between gap-2.5 px-3.5 py-2.5"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[var(--ink-code-inline)]">
                              {hk.event}
                            </span>
                            {hk.matcher && (
                              <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--ink-muted)] [overflow-wrap:anywhere]">
                                matcher: {hk.matcher}
                              </span>
                            )}
                          </div>
                          <div className="font-mono text-[11px] leading-relaxed text-[var(--ink-secondary)] [overflow-wrap:anywhere]">
                            {hk.command}
                          </div>
                        </div>

                        <button
                          type="button"
                          aria-label={m.customizations.copyCommand}
                          onClick={() => triggerCopy(copyHookKey, hk.command)}
                          className="shrink-0 rounded-md p-1.5 text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                        >
                          {copiedKey === copyHookKey ? (
                            <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* Tab Content — Global Rules */}
      {tab === 'rules' && (
        <div className="w-full min-w-0 overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2 text-[11.5px] text-[var(--ink-muted)]">
            <div className="flex min-w-0 items-center gap-1.5">
              <FileCode2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate font-mono text-[11.5px] text-[var(--ink-secondary)]">
                ~/.gemini/config/GEMINI.md
              </span>
              <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                · {m.customizations.linesCount(data?.globalRulesLines ?? 0)}
              </span>
            </div>

            {data?.globalRulesPreview && (
              <div className="flex shrink-0 items-center gap-1.5">
                <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                  <button
                    type="button"
                    onClick={() => setRulesMode('preview')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      rulesMode === 'preview'
                        ? 'bg-[var(--bg-composer)] text-[var(--ink-primary)] shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    <span>{m.customizations.rulesPreview}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRulesMode('raw')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium transition ${
                      rulesMode === 'raw'
                        ? 'bg-[var(--bg-composer)] text-[var(--ink-primary)] shadow-2xs'
                        : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <Code2 className="h-3 w-3" />
                    <span>{m.customizations.rulesRaw}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => triggerCopy('rules-full', data.globalRulesPreview ?? '')}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 text-[11px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  {copiedKey === 'rules-full' ? (
                    <Check className="h-3 w-3 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedKey === 'rules-full' ? m.common.copied : m.common.copy}</span>
                </button>
              </div>
            )}
          </div>

          {!data?.globalRulesPreview ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyRules}
            </div>
          ) : rulesMode === 'preview' ? (
            <div className="gh-scroll-hints max-h-[65dvh] overflow-y-auto overflow-x-hidden p-4 text-[13px]">
              <MarkdownView text={data.globalRulesPreview} />
            </div>
          ) : (
            <pre className="gh-scroll-hints m-0 max-h-[65dvh] overflow-auto whitespace-pre-wrap p-4 font-mono text-[12px] leading-relaxed text-[var(--ink-body)] [overflow-wrap:anywhere]">
              {data.globalRulesPreview}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
