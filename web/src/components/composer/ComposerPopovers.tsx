import { useCallback, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Compass,
  Eye,
  FileCheck2,
  Lock,
  Shield,
  ShieldAlert,
} from 'lucide-react';
import { useDismissible } from '../../hooks/useDismissible';
import type { ConfigOption } from '../../types';

function ModeIcon({ value, className = 'h-3.5 w-3.5' }: { value: string; className?: string }) {
  const cls = `${className} shrink-0`;
  if (value === 'request-review') return <Eye className={cls} />;
  if (value === 'turbo') return <ShieldAlert className={cls} />;
  if (value === 'auto') return <Shield className={cls} />;
  if (value === 'accept-edits') return <FileCheck2 className={cls} />;
  if (value === 'plan') return <Compass className={cls} />;
  return <Lock className={cls} />;
}

/** Unified Antigravity `Gemini 4 Neon  Extra High ▾` single-pill selector with inline Effort tabs. */
export function ModelAndEffortPopover({
  modelOption,
  effortOption,
  onSelectModel,
  onSelectEffort,
}: {
  modelOption: ConfigOption;
  effortOption?: ConfigOption;
  onSelectModel: (value: string) => void;
  onSelectEffort?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissible(open, close, wrapRef);

  const activeModel =
    modelOption.options.find((c) => c.value === modelOption.currentValue)?.name ??
    modelOption.currentValue;
  const activeEffort = effortOption
    ? effortOption.options.find((c) => c.value === effortOption.currentValue)?.name ??
      effortOption.currentValue
    : null;
  const compactEffort = activeEffort === 'Extra High' ? 'XHigh' : activeEffort;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-[34px] sm:min-h-[26px] max-w-[205px] sm:max-w-[240px] items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] transition hover:bg-[var(--bg-hover)]"
      >
        <span className="truncate font-medium text-[var(--ink-body)]">{activeModel}</span>
        {activeEffort && (
          <span className="shrink-0 font-normal text-[var(--ink-muted)]">
            <span className="sm:hidden">{compactEffort}</span>
            <span className="hidden sm:inline">{activeEffort}</span>
          </span>
        )}
        <ChevronDown className="h-3 w-3 shrink-0 text-[var(--ink-muted)] opacity-70" />
      </button>

      {open && (
        <>
          <div
            onClick={close}
            className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
          />
          <div
            role="listbox"
            aria-label="Model & Thinking"
            className="gh-popover-in fixed inset-x-3 bottom-3 z-50 max-h-[68dvh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-[292px] sm:max-h-80 sm:rounded-xl sm:p-1.5"
          >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />

            {effortOption && onSelectEffort && (
              <div className="mb-2 border-b border-[var(--border-subtle)] px-1 pb-2">
                <div className="mb-1.5 px-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Thinking Effort
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-[var(--bg-canvas)] p-0.5">
                  {effortOption.options.map((choice) => {
                    const active = choice.value === effortOption.currentValue;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        onClick={() => onSelectEffort(choice.value)}
                        className={`whitespace-nowrap rounded-md px-1 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {choice.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Model
            </div>
            {modelOption.options.map((choice) => {
              const selected = choice.value === modelOption.currentValue;
              return (
                <button
                  key={choice.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    close();
                    if (!selected) onSelectModel(choice.value);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-[13px] sm:text-[12.5px] transition ${
                    selected
                      ? 'bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{choice.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** Official Antigravity `Local Permissions` popover with per-mode icons and full unwrapped descriptions. */
export function PermissionsPopover({
  option,
  defaultMode,
  onSelect,
}: {
  option: ConfigOption;
  defaultMode?: string;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismissible(open, close, wrapRef);

  const activeChoice = option.options.find((c) => c.value === option.currentValue);
  const label = activeChoice?.name ?? option.currentValue;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-[34px] sm:min-h-[26px] items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
      >
        <ModeIcon value={option.currentValue} className="h-3.5 w-3.5 opacity-80" />
        <span className="truncate">{label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-55" />
      </button>

      {open && (
        <>
          <div
            onClick={close}
            className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
          />
          <div
            role="listbox"
            aria-label="Local Permissions"
            className="gh-popover-in fixed inset-x-3 bottom-3 z-50 max-h-[68dvh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:bottom-full sm:right-0 sm:mb-2 sm:w-80 sm:rounded-xl sm:p-1.5"
          >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
              Local Permissions
            </div>
            <div className="space-y-0.5">
              {option.options.map((choice) => {
                const selected = choice.value === option.currentValue;
                const isDefaultBadge = defaultMode
                  ? choice.value === defaultMode
                  : choice.value === 'turbo';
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
                    className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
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
                      <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ink-primary)]">
                        <span>{choice.name}</span>
                        {isDefaultBadge && (
                          <span className="rounded bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--ink-muted)]">
                            Default
                          </span>
                        )}
                      </span>
                      {choice.description && (
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--ink-muted)]">
                          {choice.description}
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
      )}
    </div>
  );
}

export function ContextRing({ pct }: { pct: number }) {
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
      title={`Ngữ cảnh đã dùng: ${clamped}%`}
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
