import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Compass,
  Eye,
  FileCheck2,
  Gauge,
  Info,
  Loader2,
  Lock,
  Shield,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../api';
import {
  buildModelMenuEntries,
  formatEffortLabel,
  formatModelTriggerDisplay,
  isOrchestratorModel,
  type ModelMenuEntry,
} from '../../domain/model-catalog';
import { useDismissible } from '../../hooks/useDismissible';
import { useI18n } from '../../i18n';
import type {
  AvailableModelInfo,
  ConfigOption,
  UsagePoolSummary,
  UsageSummaryResponse,
} from '../../types';
import { formatResetCountdown, QuotaRing } from '../QuotaRing';

let cachedUsage: { at: number; data: UsageSummaryResponse } | null = null;
const USAGE_CLIENT_TTL_MS = 10_000;

export interface ComposerUsageInfo {
  contextUsed?: number | null;
  contextLimit?: number | null;
  agyVersion?: string | null;
  accountTierName?: string | null;
  activeSessions?: number;
  totalSessions?: number;
}

function formatCompactTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

function localizeEffortText(
  raw: string | null | undefined,
  effortLabels: { low: string; medium: string; high: string; extraHigh: string; extraHighCompact: string },
  compact = false
): string | null {
  if (!raw) return null;
  const k = raw.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (k === 'low') return effortLabels.low;
  if (k === 'medium' || k === 'med') return effortLabels.medium;
  if (k === 'high') return effortLabels.high;
  if (k === 'extrahigh' || k === 'xhigh' || k === 'max') {
    return compact ? effortLabels.extraHighCompact : effortLabels.extraHigh;
  }
  return raw;
}

function ModeIcon({ value, className = 'h-3.5 w-3.5' }: { value: string; className?: string }) {
  const cls = `${className} shrink-0`;
  if (value === 'request-review') return <Eye className={cls} />;
  if (value === 'turbo') return <ShieldCheck className={cls} />;
  if (value === 'auto') return <Shield className={cls} />;
  if (value === 'accept-edits') return <FileCheck2 className={cls} />;
  if (value === 'plan') return <Compass className={cls} />;
  return <Lock className={cls} />;
}

/**
 * Antigravity-native cascading two-pane Model & Thinking Effort selector:
 * - Left pane: grouped 9-row model list with effort hints, `New / Leaving Soon / Notice (i)` pills, and `View Usage >`.
 * - Right cascading pane (desktop): `Thinking effort (i)` (plus backend selector for `Orchestrator`) or live Usage card.
 * - Mobile bottom sheet: inline accordion effort chips so one-thumb selection stays effortless.
 */
function useIsCompactViewport(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setCompact(e.matches);
    setCompact(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return compact;
}

export function ModelAndEffortPopover({
  modelOption,
  effortOption,
  availableModels,
  usageInfo,
  onSelectModel,
  onSelectEffort,
  onSelectModelAndEffort,
  onOpenUsageInspector,
  onOpenChange,
}: {
  modelOption: ConfigOption;
  effortOption?: ConfigOption;
  availableModels?: AvailableModelInfo[];
  usageInfo?: ComposerUsageInfo;
  onSelectModel: (value: string) => void;
  onSelectEffort?: (value: string) => void;
  onSelectModelAndEffort?: (modelValue: string, effortValue?: string) => void;
  onOpenUsageInspector?: () => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const { m } = useI18n();
  const isCompactViewport = useIsCompactViewport();
  const [open, setOpen] = useState(false);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [submenuTopPx, setSubmenuTopPx] = useState<number>(0);
  const [submenuLeftPx, setSubmenuLeftPx] = useState<number | null>(null);
  const [mobileExpandedKey, setMobileExpandedKey] = useState<string | null>(null);
  const [usageData, setUsageData] = useState<UsageSummaryResponse | null>(
    () => cachedUsage?.data ?? null
  );
  const [usageLoading, setUsageLoading] = useState(false);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onOpenChange?.(open);
    return () => {
      if (open) onOpenChange?.(false);
    };
  }, [open, onOpenChange]);

  const close = useCallback(() => {
    setOpen(false);
    setHoveredKey(null);
    setMobileExpandedKey(null);
  }, []);
  useDismissible(open, close, wrapRef, panelRef);

  useEffect(() => {
    if (!open || hoveredKey !== '__usage__') return;
    if (cachedUsage && Date.now() - cachedUsage.at < USAGE_CLIENT_TTL_MS) {
      setUsageData(cachedUsage.data);
      return;
    }
    let active = true;
    setUsageLoading(true);
    api
      .usage()
      .then((res) => {
        cachedUsage = { at: Date.now(), data: res };
        if (active) setUsageData(res);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setUsageLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, hoveredKey]);

  const entries = useMemo(
    () => buildModelMenuEntries(modelOption, availableModels),
    [modelOption, availableModels]
  );
  const trigger = useMemo(
    () => formatModelTriggerDisplay(modelOption, effortOption, availableModels),
    [modelOption, effortOption, availableModels]
  );

  const activeEntryKey = useMemo(() => {
    if (isOrchestratorModel(modelOption.currentValue)) return '__orchestrator__';
    return modelOption.currentValue;
  }, [modelOption.currentValue]);

  const activeEffortLabel = useMemo(
    () => formatEffortLabel(effortOption?.currentValue, effortOption),
    [effortOption]
  );

  // When opening, default desktop hovered submenu & mobile inline effort accordion to active effort-capable model
  useEffect(() => {
    if (!open) return;
    const active = entries.find((e) => e.key === activeEntryKey);
    if (active?.supportsEffort) {
      setHoveredKey(active.key);
      setSubmenuTopPx(28);
      if (isCompactViewport) {
        setMobileExpandedKey(active.key);
      }
    } else {
      setHoveredKey(null);
    }
  }, [open, entries, activeEntryKey, isCompactViewport]);

  const selectPair = useCallback(
    (modelVal: string, effortVal?: string) => {
      if (onSelectModelAndEffort) {
        onSelectModelAndEffort(modelVal, effortVal);
      } else {
        if (modelVal !== modelOption.currentValue) onSelectModel(modelVal);
        if (effortVal && effortOption && effortVal !== effortOption.currentValue) {
          onSelectEffort?.(effortVal);
        }
      }
      close();
    },
    [onSelectModelAndEffort, onSelectModel, onSelectEffort, modelOption.currentValue, effortOption, close]
  );

  const computeSubmenuLeftPx = useCallback((key: string): number | null => {
    const panelRect = panelRef.current?.getBoundingClientRect();
    if (!panelRect) return null;
    const submenuW = key === '__usage__' ? 320 : 180;
    const defaultLeft = panelRect.width + 6;
    const maxRight = window.innerWidth - 12;
    const overflow = panelRect.left + defaultLeft + submenuW - maxRight;
    if (overflow <= 0) return defaultLeft;
    return Math.max(24, Math.floor(defaultLeft - overflow));
  }, []);

  // Re-clamp cascading submenu position on open, hover target change, or viewport resize
  useEffect(() => {
    if (!open || !hoveredKey) return;
    const syncPos = () => setSubmenuLeftPx(computeSubmenuLeftPx(hoveredKey));
    syncPos();
    window.addEventListener('resize', syncPos);
    return () => window.removeEventListener('resize', syncPos);
  }, [open, hoveredKey, computeSubmenuLeftPx]);

  const handleRowHover = (key: string, rowEl: HTMLElement | null) => {
    setHoveredKey(key);
    setSubmenuLeftPx(computeSubmenuLeftPx(key));
    if (rowEl && panelRef.current) {
      const panelRect = panelRef.current.getBoundingClientRect();
      const rowRect = rowEl.getBoundingClientRect();
      const rawTop = rowRect.top - panelRect.top - 6;
      const maxTop = Math.max(0, panelRect.height - 178);
      setSubmenuTopPx(Math.max(4, Math.min(rawTop, maxTop)));
    }
  };

  const handleMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!open) return;
    const keys = [...entries.map((en) => en.key), '__usage__'];
    const curIdx = hoveredKey ? keys.indexOf(hoveredKey) : keys.indexOf(activeEntryKey);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextKey = keys[(curIdx + 1 + keys.length) % keys.length];
      setHoveredKey(nextKey);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevKey = keys[(curIdx - 1 + keys.length) % keys.length];
      setHoveredKey(prevKey);
    } else if (e.key === 'Enter' && hoveredKey) {
      e.preventDefault();
      if (hoveredKey === '__usage__') {
        if (onOpenUsageInspector) {
          close();
          onOpenUsageInspector();
        }
        return;
      }
      const entry = entries.find((en) => en.key === hoveredKey);
      if (entry) selectPair(entry.value);
    }
  };

  const hoveredEntry: ModelMenuEntry | null =
    hoveredKey && hoveredKey !== '__usage__'
      ? (entries.find((e) => e.key === hoveredKey) ?? null)
      : null;

  const showUsagePane = hoveredKey === '__usage__';
  const showEffortPane = Boolean(hoveredEntry?.supportsEffort && effortOption);

  const contextPct =
    usageInfo?.contextUsed != null && usageInfo?.contextLimit && usageInfo.contextLimit > 0
      ? Math.min(100, Math.round((usageInfo.contextUsed / usageInfo.contextLimit) * 100))
      : null;

  const popoverOverlay = open ? (
    <>
      <div
        onClick={close}
        className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
      />

      <div
        ref={panelRef}
        role="listbox"
        aria-label={m.composer.modelHeader}
        tabIndex={-1}
        onKeyDown={handleMenuKeyDown}
        className="gh-popover-up fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 max-h-[78dvh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-[304px] sm:max-h-none sm:overflow-visible sm:rounded-[12px] sm:border-0 sm:p-1.5"
      >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />

            <div className="px-2.5 pt-0.5 pb-1 text-[11px] font-medium text-[var(--ink-muted)]">
              {m.composer.modelHeader}
            </div>

            <div className="space-y-0">
              {entries.map((entry) => {
                const isSelected = entry.key === activeEntryKey;
                const isHovered = entry.key === hoveredKey;
                const isMobileExpanded = mobileExpandedKey === entry.key;

                // Secondary effort / variant hint right beside model name
                let inlineHint: string | null = null;
                if (entry.orchestratorVariants) {
                  const activeOrch =
                    entry.orchestratorVariants.find((v) => v.value === modelOption.currentValue) ??
                    entry.orchestratorVariants[0];
                  const eff = localizeEffortText(
                    isSelected && activeEffortLabel ? activeEffortLabel : 'High',
                    m.composer.effortLabels
                  );
                  inlineHint = `${activeOrch.label} ${eff ?? ''}`.trim();
                } else if (entry.supportsEffort) {
                  const rawEff =
                    isSelected && activeEffortLabel
                      ? activeEffortLabel
                      : (entry.defaultEffortLabel ?? null);
                  inlineHint = localizeEffortText(rawEff, m.composer.effortLabels);
                }

                return (
                  <div key={entry.key}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-model-entry={entry.key}
                      onMouseEnter={(e) => handleRowHover(entry.key, e.currentTarget)}
                      onFocus={(e) => handleRowHover(entry.key, e.currentTarget)}
                      onClick={() => {
                        // On mobile (< 640px), toggle inline effort accordion for effort-capable rows
                        if (window.innerWidth < 640 && entry.supportsEffort && effortOption) {
                          setMobileExpandedKey((cur) => (cur === entry.key ? null : entry.key));
                          if (!isSelected) {
                            onSelectModelAndEffort
                              ? onSelectModelAndEffort(entry.value)
                              : onSelectModel(entry.value);
                          }
                          return;
                        }
                        selectPair(entry.value);
                      }}
                      className={`group flex w-full items-center gap-1.5 rounded-[7px] px-2.5 py-2 sm:py-[4px] text-left text-[13px] sm:text-[12.5px] leading-[18px] transition-colors ${
                        isSelected
                          ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                          : isHovered
                            ? 'bg-[var(--bg-hover)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                      }`}
                    >
                      <span className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
                        <span
                          className={`truncate ${
                            isSelected ? 'font-medium text-[var(--ink-primary)]' : 'font-normal'
                          }`}
                        >
                          {entry.label}
                        </span>
                        {inlineHint && (
                          <span className="truncate text-[12px] font-normal text-[var(--ink-muted)]">
                            {inlineHint}
                          </span>
                        )}
                      </span>

                      {isSelected && (showUsagePane || !entry.supportsEffort || !effortOption) ? (
                        <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />
                      ) : entry.supportsEffort && effortOption ? (
                        <ChevronRight
                          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
                            isMobileExpanded ? 'rotate-90 sm:rotate-0' : ''
                          } ${
                            isSelected || isHovered
                              ? 'text-[var(--ink-secondary)]'
                              : 'text-[var(--ink-muted)] opacity-70'
                          }`}
                        />
                      ) : null}
                    </button>

                    {/* Mobile inline Thinking Effort (+ Orchestrator backend) accordion */}
                    {entry.supportsEffort && effortOption && (
                      <div
                        className="gh-sidebar-accordion sm:hidden"
                        data-open={isMobileExpanded ? 'true' : 'false'}
                      >
                        <div className="gh-sidebar-accordion-inner">
                          <div className="mt-1 mb-1.5 ml-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-2 space-y-2">
                            {entry.orchestratorVariants && (
                              <div>
                                <div className="mb-1 text-[10.5px] font-medium text-[var(--ink-muted)]">
                                  {m.composer.backendModel}
                                </div>
                                <div className="grid grid-cols-3 gap-1">
                                  {entry.orchestratorVariants.map((v) => {
                                    const vActive = v.value === modelOption.currentValue;
                                    return (
                                      <button
                                        key={v.value}
                                        type="button"
                                        onClick={() => selectPair(v.value)}
                                        className={`rounded-lg px-2 py-1.5 text-[11.5px] font-medium transition ${
                                          vActive
                                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                            : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)]'
                                        }`}
                                      >
                                        {v.shortLabel}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                            <div>
                              <div className="mb-1 text-[10.5px] font-medium text-[var(--ink-muted)]">
                                {m.composer.thinkingEffort}
                              </div>
                              <div className="grid grid-cols-4 gap-1">
                                {(entry.supportedEfforts
                                  ? effortOption.options.filter((c) =>
                                      entry.supportedEfforts!.includes(c.value)
                                    )
                                  : effortOption.options
                                ).map((choice) => {
                                  const eActive =
                                    isSelected && choice.value === effortOption.currentValue;
                                  return (
                                    <button
                                      key={choice.value}
                                      type="button"
                                      onClick={() => selectPair(entry.value, choice.value)}
                                      className={`rounded-lg px-1 py-1.5 text-[11px] font-medium transition ${
                                        eActive
                                          ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                          : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)]'
                                      }`}
                                    >
                                      {localizeEffortText(choice.name, m.composer.effortLabels, true)}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Bottom View Usage Row (matches Antigravity Real full-bleed hairline divider) */}
            <div className="mt-1 -mx-2 sm:-mx-1.5 border-t border-[var(--border-subtle)] px-2 sm:px-1.5 pt-1">
              <button
                type="button"
                data-model-usage-trigger
                onMouseEnter={(e) => handleRowHover('__usage__', e.currentTarget)}
                onFocus={(e) => handleRowHover('__usage__', e.currentTarget)}
                onClick={() => {
                  if (window.innerWidth < 640) {
                    setHoveredKey((cur) => (cur === '__usage__' ? null : '__usage__'));
                    return;
                  }
                  if (onOpenUsageInspector) {
                    close();
                    onOpenUsageInspector();
                  } else {
                    setHoveredKey('__usage__');
                  }
                }}
                className={`flex w-full items-center gap-2 rounded-[7px] px-2.5 py-2 sm:py-[4.5px] text-left text-[12.5px] leading-[18px] transition-colors ${
                  showUsagePane
                    ? 'bg-[var(--bg-hover)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <Gauge className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
                <span className="flex-1">{m.composer.viewUsage}</span>
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-75" />
              </button>

              {/* Mobile inline Usage summary */}
              {showUsagePane && (
                <div className="mt-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/80 p-2.5 text-[11.5px] space-y-1.5 sm:hidden">
                  <UsageCardBody
                    usageData={usageData}
                    loading={usageLoading}
                    contextPct={contextPct}
                    usageInfo={usageInfo}
                    onOpenModelsUsage={
                      onOpenUsageInspector
                        ? () => {
                            close();
                            onOpenUsageInspector();
                          }
                        : undefined
                    }
                  />
                </div>
              )}
            </div>

            {/* Desktop Cascading Right Submenu: Thinking Effort (or Orchestrator + Effort) */}
            {showEffortPane && hoveredEntry && effortOption && (
              <div
                role="menu"
                aria-label="Thinking effort"
                data-effort-submenu
                style={{
                  top: submenuTopPx,
                  left: submenuLeftPx ?? 'calc(100% + 6px)',
                }}
                className="gh-popover-right hidden sm:block absolute z-50 w-[180px] rounded-[12px] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]"
              >
                {/* Invisible safe-corridor hover bridge so diagonal mouse traversal never closes submenu */}
                <div
                  aria-hidden="true"
                  className="absolute -left-2.5 inset-y-0 w-3"
                />

                {hoveredEntry.orchestratorVariants && (
                  <div className="mb-1.5 border-b border-[var(--border-subtle)] pb-1.5">
                    <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
                      <span>{m.composer.backendModel}</span>
                    </div>
                    {hoveredEntry.orchestratorVariants.map((variant) => {
                      const activeVar = variant.value === modelOption.currentValue;
                      return (
                        <button
                          key={variant.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={activeVar}
                          onClick={() => selectPair(variant.value)}
                          className={`flex w-full items-center justify-between rounded-[8px] px-2 py-1.5 text-left text-[12.5px] transition-colors ${
                            activeVar
                              ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
                              : 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <span>{variant.label}</span>
                          {activeVar && (
                            <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div className="flex items-center justify-between px-2 py-1 text-[11px] font-medium text-[var(--ink-muted)]">
                  <span>{m.composer.thinkingEffort}</span>
                  <span
                    title={m.composer.thinkingEffortTip}
                    className="inline-flex text-[var(--ink-muted)]/80"
                  >
                    <Info className="h-3 w-3" />
                  </span>
                </div>

                <div className="space-y-0.5">
                  {(hoveredEntry.supportedEfforts
                    ? effortOption.options.filter((c) =>
                        hoveredEntry.supportedEfforts!.includes(c.value)
                      )
                    : effortOption.options
                  ).map((choice) => {
                    const isSelectedPair =
                      hoveredEntry.key === activeEntryKey &&
                      choice.value === effortOption.currentValue;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        role="menuitemradio"
                        aria-checked={isSelectedPair}
                        data-effort-choice={choice.value}
                        onClick={() => selectPair(hoveredEntry.value, choice.value)}
                        className={`flex w-full items-center justify-between rounded-[8px] px-2 py-1.5 text-left text-[12.5px] transition-colors ${
                          isSelectedPair
                            ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
                            : 'text-[var(--ink-body)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <span>{localizeEffortText(choice.name, m.composer.effortLabels)}</span>
                        {isSelectedPair && (
                          <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Desktop Cascading Right Usage & Quota Card (Antigravity 2-pool compact parity, viewport-clamped on split panes) */}
            {showUsagePane && (
              <div
                data-usage-submenu
                style={{
                  left: submenuLeftPx ?? 'calc(100% + 6px)',
                }}
                className="gh-popover-right hidden sm:block absolute bottom-0 z-50 w-[320px] rounded-[12px] bg-[var(--bg-elevated)] p-3 shadow-[var(--shadow-popover)] text-[12px]"
              >
                <div aria-hidden="true" className="absolute -left-2.5 inset-y-0 w-3" />
                <UsageCardBody
                  usageData={usageData}
                  loading={usageLoading}
                  contextPct={contextPct}
                  usageInfo={usageInfo}
                  onOpenModelsUsage={
                    onOpenUsageInspector
                      ? () => {
                          close();
                          onOpenUsageInspector();
                        }
                      : undefined
                  }
                />
              </div>
            )}
          </div>
        </>
      ) : null;

  return (
    <div ref={wrapRef} className="relative min-w-0">
      <button
        type="button"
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
        aria-expanded={open}
        aria-haspopup="listbox"
        data-model-trigger
        className={`gh-pressable-subtle inline-flex min-h-[36px] sm:min-h-[28px] max-w-full sm:max-w-[270px] min-w-0 items-center gap-1 sm:gap-1.5 rounded-full border px-2.5 sm:px-2.5 py-1 text-[13px] sm:text-[12.5px] ${
          open
            ? 'border-[#4b83f7]/70 bg-[var(--bg-sidebar-active)] ring-1 ring-[#4b83f7]/25'
            : 'border-transparent bg-[var(--bg-hover)]/65 sm:bg-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)]'
        }`}
      >
        <span className="truncate font-medium text-[var(--ink-primary)]">{trigger.primary}</span>
        {trigger.secondary && (
          <span className="shrink-0 font-normal text-[var(--ink-muted)]">
            <span className="sm:hidden">
              {localizeEffortText(trigger.compactSecondary, m.composer.effortLabels, true)}
            </span>
            <span className="hidden sm:inline">
              {localizeEffortText(trigger.secondary, m.composer.effortLabels)}
            </span>
          </span>
        )}
        <ChevronDown
          className={`h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-transform duration-200 ease-[var(--ease-out-expo)] ${
            open ? 'rotate-180 text-[var(--ink-primary)]' : 'opacity-75'
          }`}
        />
      </button>

      {isCompactViewport && typeof document !== 'undefined'
        ? createPortal(popoverOverlay, document.body)
        : popoverOverlay}
    </div>
  );
}

const DEFAULT_POOLS: UsagePoolSummary[] = [
  {
    poolId: 'gemini',
    label: 'Gemini Models',
    calls5h: 0,
    inputTokens5h: 0,
    cachedTokens5h: 0,
    outputTokens5h: 0,
    calls7d: 0,
    inputTokens7d: 0,
    cachedTokens7d: 0,
    outputTokens7d: 0,
  },
  {
    poolId: 'claude_gpt',
    label: 'Claude and GPT models',
    calls5h: 0,
    inputTokens5h: 0,
    cachedTokens5h: 0,
    outputTokens5h: 0,
    calls7d: 0,
    inputTokens7d: 0,
    cachedTokens7d: 0,
    outputTokens7d: 0,
  },
];

function PoolLimitRow({
  cloudLabel,
  localLabel,
  quotaPct,
  resetAt,
  calls,
  outputTokens,
}: {
  cloudLabel: string;
  localLabel: string;
  quotaPct?: number;
  resetAt?: string;
  calls: number;
  outputTokens: number;
}) {
  const { locale, m } = useI18n();
  const hasCloud = quotaPct != null;
  const resetText = formatResetCountdown(resetAt, locale);
  const label = hasCloud ? cloudLabel : localLabel;
  const subtext = hasCloud
    ? resetText
    : calls > 0
      ? m.composer.generatedTokensShort(formatCompactTokens(outputTokens))
      : m.composer.noCallsYet;
  const rightText = hasCloud ? m.composer.pctLeft(quotaPct) : m.composer.callsCount(calls);
  const ringTitle = hasCloud
    ? `${label}: ${m.composer.pctLeft(quotaPct)}${resetText ? ` (${resetText})` : ''}`
    : m.composer.localActivityTooltip(label, calls, formatCompactTokens(outputTokens));

  return (
    <div
      title={!hasCloud ? ringTitle : undefined}
      className="flex items-center justify-between gap-2.5 py-[2px]"
    >
      <div className="min-w-0 leading-[1.28]">
        <div className="text-[12px] text-[var(--ink-secondary)]">{label}</div>
        {subtext && (
          <div className="text-[10.5px] text-[var(--ink-muted)] tabular-nums">{subtext}</div>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <span className="text-[12px] tabular-nums text-[var(--ink-secondary)]">{rightText}</span>
        {hasCloud && <QuotaRing pct={quotaPct} size={17} title={ringTitle} />}
      </div>
    </div>
  );
}

function UsageCardBody({
  usageData,
  loading,
  contextPct,
  usageInfo,
  onOpenModelsUsage,
}: {
  usageData: UsageSummaryResponse | null;
  loading: boolean;
  contextPct: number | null;
  usageInfo?: ComposerUsageInfo;
  onOpenModelsUsage?: () => void;
}) {
  const { m } = useI18n();
  const tierName = usageData?.planName ?? usageInfo?.accountTierName ?? null;
  const pools = usageData?.pools && usageData.pools.length > 0 ? usageData.pools : DEFAULT_POOLS;

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-[var(--ink-muted)]">
          {m.composer.usageHeader}
        </span>
        {tierName && (
          <span className="truncate text-[10.5px] font-medium text-[var(--ink-muted)]">
            {tierName}
          </span>
        )}
      </div>

      {loading && !usageData ? (
        <div className="flex items-center gap-2 py-2 text-[11.5px] text-[var(--ink-muted)]">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          <span>{m.composer.syncingUsage}</span>
        </div>
      ) : (
        <div className="space-y-2.5">
          {pools.map((pool) => {
            const poolTitle =
              pool.poolId === 'gemini'
                ? m.settings.models.poolGemini
                : pool.poolId === 'claude_gpt'
                  ? m.settings.models.poolClaudeGpt
                  : pool.label;
            return (
              <div key={pool.poolId} data-usage-pool={pool.poolId} className="space-y-1">
                <div className="text-[12.5px] font-semibold leading-tight text-[var(--ink-primary)]">
                  {poolTitle}
                </div>
                <div className="space-y-1">
                  <PoolLimitRow
                    cloudLabel={m.composer.weeklyLimit}
                    localLabel={m.composer.past7d}
                    quotaPct={pool.quotaPct7d}
                    resetAt={pool.resetAt7d}
                    calls={pool.calls7d}
                    outputTokens={pool.outputTokens7d}
                  />
                  <PoolLimitRow
                    cloudLabel={m.composer.fiveHourLimit}
                    localLabel={m.composer.past5h}
                    quotaPct={pool.quotaPct5h}
                    resetAt={pool.resetAt5h}
                    calls={pool.calls5h}
                    outputTokens={pool.outputTokens5h}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {contextPct !== null && usageInfo?.contextUsed != null && usageInfo?.contextLimit && (
        <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-1.5 text-[11px] tabular-nums text-[var(--ink-muted)]">
          <span>{m.composer.contextLabel}</span>
          <span className="font-mono text-[var(--ink-secondary)]">
            {formatCompactTokens(usageInfo.contextUsed)} / {formatCompactTokens(usageInfo.contextLimit)} ({contextPct}%)
          </span>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2">
        <span className="truncate text-[10.5px] text-[var(--ink-muted)]">
          {usageData && !usageData.cloudQuotaAvailable
            ? m.composer.localUsageSource
            : m.composer.cloudQuotaSource}
        </span>
        {onOpenModelsUsage && (
          <button
            type="button"
            onClick={onOpenModelsUsage}
            className="gh-pressable-subtle inline-flex shrink-0 items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <span>{m.composer.openUsageDetails}</span>
            <ChevronRight className="h-3 w-3" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Official Antigravity `Local Permissions` popover with per-mode icons and full unwrapped descriptions. */
export function PermissionsPopover({
  option,
  defaultMode,
  onSelect,
  onOpenChange,
}: {
  option: ConfigOption;
  defaultMode?: string;
  onSelect: (value: string) => void;
  onOpenChange?: (open: boolean) => void;
}) {
  const { m } = useI18n();
  const isCompactViewport = useIsCompactViewport();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    onOpenChange?.(open);
    return () => {
      if (open) onOpenChange?.(false);
    };
  }, [open, onOpenChange]);

  const close = useCallback(() => setOpen(false), []);
  useDismissible(open, close, wrapRef, panelRef);

  const activeChoice = option.options.find((c) => c.value === option.currentValue);
  const localizedActive =
    option.currentValue in m.permissions
      ? m.permissions[option.currentValue as keyof typeof m.permissions]
      : null;
  const label = localizedActive?.name ?? activeChoice?.name ?? option.currentValue;

  const popoverOverlay = open ? (
    <>
      <div
        onClick={close}
        className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
      />
      <div
        ref={panelRef}
        role="listbox"
        aria-label={m.composer.permissionsHeader}
        className="gh-popover-up fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 max-h-[68dvh] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:bottom-full sm:right-0 sm:mb-2 sm:w-[312px] sm:rounded-[12px] sm:border-0 sm:p-1.5"
      >
        <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
        <div className="px-2.5 py-1.5 text-[11.5px] font-medium text-[var(--ink-muted)]">
          {m.composer.permissionsHeader}
        </div>
        <div className="space-y-0.5">
          {option.options.map((choice) => {
            const selected = choice.value === option.currentValue;
            const isDefaultBadge = defaultMode
              ? choice.value === defaultMode
              : choice.value === 'turbo';
            const loc =
              choice.value in m.permissions
                ? m.permissions[choice.value as keyof typeof m.permissions]
                : null;
            const choiceName = loc?.name ?? choice.name;
            const choiceDesc = loc?.desc ?? choice.description;
            return (
              <button
                key={choice.value}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  close();
                  if (!selected) onSelect(choice.value);
                }}
                className={`flex w-full items-start gap-2.5 rounded-[8px] px-2.5 py-2 sm:py-1.5 text-left transition-colors ${
                  selected
                    ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <ModeIcon
                  value={choice.value}
                  className="mt-0.5 h-4 w-4 text-[var(--ink-secondary)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[13px] sm:text-[12.5px] font-medium text-[var(--ink-primary)]">
                    <span>{choiceName}</span>
                    {isDefaultBadge && (
                      <span className="rounded bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--ink-muted)]">
                        {m.common.defaultBadge}
                      </span>
                    )}
                  </span>
                  {choiceDesc && (
                    <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--ink-muted)]">
                      {choiceDesc}
                    </span>
                  )}
                </span>
                {selected && (
                  <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />
                )}
              </button>
            );
          })}
        </div>
      </div>
    </>
  ) : null;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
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
        aria-expanded={open}
        aria-label={label}
        title={label}
        data-mode-trigger
        className={`gh-pressable-subtle inline-flex h-[36px] w-[36px] sm:h-auto sm:w-auto sm:min-h-[28px] shrink-0 items-center justify-center sm:justify-start gap-1.5 rounded-full border p-0 sm:px-2.5 sm:py-1 text-[12px] ${
          open
            ? 'border-[var(--border-strong)] bg-[var(--bg-sidebar-active)] text-[var(--ink-primary)]'
            : 'border-transparent text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
        }`}
      >
        <ModeIcon value={option.currentValue} className="h-[18px] w-[18px] sm:h-3.5 sm:w-3.5 opacity-85" />
        <span className="hidden sm:inline truncate">{label}</span>
        <ChevronDown
          className={`hidden sm:inline h-3 w-3 shrink-0 transition-transform duration-200 ease-[var(--ease-out-expo)] ${
            open ? 'rotate-180 opacity-90' : 'opacity-55'
          }`}
        />
      </button>

      {isCompactViewport && typeof document !== 'undefined'
        ? createPortal(popoverOverlay, document.body)
        : popoverOverlay}
    </div>
  );
}

export function ContextRing({ pct }: { pct: number }) {
  const { m } = useI18n();
  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const dashOffset = circumference * (1 - clamped / 100);
  const stroke =
    clamped >= 85
      ? 'var(--status-error)'
      : clamped >= 65
        ? 'var(--status-working-accent)'
        : 'var(--ink-secondary)';

  return (
    <div
      title={m.composer.contextUsedTitle(clamped)}
      className="inline-flex items-center gap-1 rounded-lg px-1 py-1 text-[11px] font-mono tabular-nums text-[var(--ink-muted)]"
    >
      <svg width="15" height="15" viewBox="0 0 18 18" className="-rotate-90">
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="2"
        />
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="2"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="hidden sm:inline">{clamped}%</span>
    </div>
  );
}
