import { useMemo, useState } from 'react';
import {
  Blocks,
  BookOpen,
  Check,
  Copy,
  Plug,
  RefreshCw,
  Search,
  Sparkles,
  Webhook,
  X,
} from 'lucide-react';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { CustomizationsResponse } from '../types';

type CustTab = 'skills' | 'plugins' | 'mcp' | 'hooks' | 'rules';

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
  const [copiedRules, setCopiedRules] = useState(false);

  const q = query.trim().toLowerCase();

  const filteredSkills = useMemo(
    () =>
      (data?.skills ?? []).filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q) ||
          s.source.toLowerCase().includes(q)
      ),
    [data, q]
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
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.tools.some((t) => t.toLowerCase().includes(q))
      ),
    [data, q]
  );

  const filteredHooks = useMemo(
    () =>
      (data?.hooks ?? []).filter(
        (h) =>
          !q ||
          h.group.toLowerCase().includes(q) ||
          h.event.toLowerCase().includes(q) ||
          h.command.toLowerCase().includes(q)
      ),
    [data, q]
  );

  const tabs: { id: CustTab; label: string; badge: string; icon: React.ReactNode }[] = [
    { id: 'skills', label: m.customizations.tabs.skills, badge: String(data?.skills.length ?? 0), icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'plugins', label: m.customizations.tabs.plugins, badge: String(data?.plugins.length ?? 0), icon: <Blocks className="h-3.5 w-3.5" /> },
    { id: 'mcp', label: m.customizations.tabs.mcp, badge: String(data?.mcpServers.length ?? 0), icon: <Plug className="h-3.5 w-3.5" /> },
    { id: 'hooks', label: m.customizations.tabs.hooks, badge: String(data?.hooks.length ?? 0), icon: <Webhook className="h-3.5 w-3.5" /> },
    { id: 'rules', label: m.customizations.tabs.rules, badge: m.customizations.linesCount(data?.globalRulesLines ?? 0), icon: <BookOpen className="h-3.5 w-3.5" /> },
  ];

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-5 pb-12" data-customizations-view>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[19px] font-semibold tracking-tight text-[var(--ink-primary)]">
            {m.customizations.title}
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[var(--ink-muted)]">
            {m.customizations.subtitlePrefix}{' '}
            <code className="font-mono text-[11.5px] text-[var(--ink-code-inline)]">
              ~/.gemini/config
            </code>{' '}
            {m.customizations.subtitleSuffix}
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="gh-pressable inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)] hover:text-[var(--ink-primary)]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>{m.common.reload}</span>
        </button>
      </div>

      {/* Tabs & Search */}
      <div className="flex flex-col gap-2.5 border-b border-[var(--border-subtle)] pb-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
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
          className="gh-scroll-fade-x flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0"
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] font-medium transition ${
                  active
                    ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.2 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
                  {t.badge}
                </span>
              </button>
            );
          })}
        </div>

        {tab !== 'rules' && (
          <div className="relative min-w-[200px] flex-1 sm:max-w-[240px]">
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
      </div>

      {/* Tab Content */}
      {tab === 'skills' && (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {filteredSkills.length === 0 ? (
            <div className="col-span-full py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptySkills}
            </div>
          ) : (
            filteredSkills.map((sk) => (
              <button
                key={`${sk.source}-${sk.name}`}
                type="button"
                onClick={() => onUseSkill?.(sk.name)}
                className="group gh-pressable rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3.5 text-left space-y-1.5 hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-mono text-[12.5px] font-semibold text-[var(--ink-primary)]">
                    /{sk.name}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {sk.source && (
                      <span className="rounded bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--ink-muted)]">
                        {sk.source}
                      </span>
                    )}
                    {onUseSkill && (
                      <span className="rounded bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-[var(--ink-muted)] group-hover:text-[var(--ink-primary)]">
                        {m.customizations.useSkill}
                      </span>
                    )}
                  </div>
                </div>
                {sk.description && (
                  <p className="line-clamp-3 text-[12px] leading-relaxed text-[var(--ink-secondary)]">
                    {sk.description}
                  </p>
                )}
              </button>
            ))
          )}
        </div>
      )}

      {tab === 'plugins' && (
        <div className="space-y-2.5">
          {filteredPlugins.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyPlugins}
            </div>
          ) : (
            filteredPlugins.map((pl) => (
              <div
                key={pl.name}
                className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-4 py-3 transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-composer)]"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[13.5px] text-[var(--ink-primary)]">
                      {pl.name}
                    </span>
                    {pl.version && (
                      <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                        v{pl.version}
                      </span>
                    )}
                  </div>
                  {pl.id && (
                    <div className="truncate font-mono text-[11.5px] text-[var(--ink-muted)]">
                      {pl.id}
                    </div>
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
            ))
          )}
        </div>
      )}

      {tab === 'mcp' && (
        <div className="space-y-2.5">
          {filteredMcp.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyMcp}
            </div>
          ) : (
            filteredMcp.map((srv) => (
              <div
                key={srv.name}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                    {srv.name}
                  </span>
                  <span className="font-mono text-[11.5px] text-[var(--ink-muted)]">
                    {m.customizations.toolsCount(srv.toolCount)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {srv.tools.map((t) => (
                    <span
                      key={t}
                      className="rounded-md bg-[var(--bg-inline-code)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-code-inline)]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'hooks' && (
        <div className="space-y-2">
          {filteredHooks.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[var(--ink-muted)]">
              {m.customizations.emptyHooks}
            </div>
          ) : (
            filteredHooks.map((hk, i) => (
              <div
                key={`${hk.group}-${hk.event}-${i}`}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3.5 py-2.5 space-y-1"
              >
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <span className="font-semibold text-[var(--ink-primary)]">{hk.group}</span>
                  <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-code-inline)]">
                    {hk.event}
                  </span>
                  {hk.matcher && (
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                      matcher: {hk.matcher}
                    </span>
                  )}
                </div>
                <div className="truncate font-mono text-[11.5px] text-[var(--ink-secondary)]">
                  {hk.command}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'rules' && (
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3.5 py-2 text-[11.5px] text-[var(--ink-muted)]">
            <span className="font-mono">~/.gemini/config/GEMINI.md</span>
            <div className="flex items-center gap-2.5">
              <span className="font-mono tabular-nums">
                {m.customizations.linesCount(data?.globalRulesLines ?? 0)}
              </span>
              {data?.globalRulesPreview && (
                <button
                  type="button"
                  onClick={() => {
                    void copyTextUniversal(data.globalRulesPreview ?? '').then((ok) => {
                      if (!ok) return;
                      setCopiedRules(true);
                      window.setTimeout(() => setCopiedRules(false), 1400);
                    });
                  }}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  {copiedRules ? (
                    <Check className="h-3 w-3 text-[var(--status-success)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copiedRules ? m.common.copied : m.common.copy}</span>
                </button>
              )}
            </div>
          </div>
          <pre className="gh-scroll-hints m-0 max-h-[60dvh] overflow-auto whitespace-pre-wrap p-4 font-mono text-[12px] leading-relaxed text-[var(--ink-body)]">
            {data?.globalRulesPreview || m.customizations.emptyRules}
          </pre>
        </div>
      )}
    </div>
  );
}
