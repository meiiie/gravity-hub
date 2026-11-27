import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  Cpu,
  Eye,
  FileCheck2,
  Gauge,
  Keyboard,
  Loader2,
  Lock,
  Palette,
  RefreshCw,
  Shield,
  ShieldCheck,
  Sliders,
  Smartphone,
  Sparkles,
  Usb,
  X,
} from 'lucide-react';
import { api } from '../api';
import { useDismissible } from '../hooks/useDismissible';
import type { ThemeMode } from '../hooks/useTheme';
import { copyTextUniversal } from '../lib/nativeBridge';
import type { HubHealthResponse, HubSettings, UsageSummaryResponse } from '../types';
import { QrCodeSvg } from './QrCodeSvg';
import { formatResetCountdown, QuotaRing } from './QuotaRing';

let cachedSettingsUsage: { at: number; data: UsageSummaryResponse } | null = null;
const SETTINGS_USAGE_TTL_MS = 15_000;

function formatUptime(secs?: number): string {
  if (!secs || secs < 0) return '—';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}g ${m}p`;
  if (m > 0) return `${m}p ${s}s`;
  return `${s}s`;
}

export type SettingsSection =
  | 'general'
  | 'models'
  | 'appearance'
  | 'permissions'
  | 'remote'
  | 'shortcuts'
  | 'performance';

function formatTokensCompact(n: number): string {
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(n);
}

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
        checked ? 'bg-[#3b82f6]' : 'bg-[var(--border-strong)]'
      }`}
    >
      <span
        className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform duration-200 ${
          checked ? 'translate-x-[18px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

const PERMISSION_MODES: { value: string; name: string; desc: string }[] = [
  { value: 'request-review', name: 'Request Review', desc: 'Every command requires approval.' },
  { value: 'default', name: 'Default', desc: 'Ask before edits and sensitive operations.' },
  { value: 'accept-edits', name: 'Accept edits', desc: 'Approve workspace file edits without asking.' },
  { value: 'auto', name: 'Auto', desc: 'Automatically decide if commands run.' },
  { value: 'plan', name: 'Plan', desc: 'Plan carefully before executing a task.' },
  { value: 'turbo', name: 'Turbo', desc: 'Run all commands without restrictions.' },
];

const SHORTCUTS: { keys: string[]; desc: string }[] = [
  { keys: ['Ctrl', 'K'], desc: 'Mở bảng tìm nhanh phiên và thao tác' },
  { keys: ['/'], desc: 'Đưa con trỏ thẳng vào ô nhập tin nhắn' },
  { keys: ['Ctrl', 'N'], desc: 'Mở màn hình New Conversation' },
  { keys: ['Ctrl', 'B'], desc: 'Ẩn / hiện thanh dự án bên trái' },
  { keys: ['Ctrl', '.'], desc: 'Mở / đóng bảng Chi tiết & Thay đổi' },
  { keys: ['Ctrl', ','], desc: 'Mở cửa sổ Cài đặt (Settings)' },
  { keys: ['Alt', '← / →'], desc: 'Quay lại / đi tiếp lịch sử phiên' },
  { keys: ['Alt', '↑ / ↓'], desc: 'Nhảy nhanh giữa các lượt hỏi trong phiên' },
  { keys: ['↑ / ↓'], desc: 'Gọi lại tin nhắn đã gửi (khi ô trống)' },
  { keys: ['Enter', 'Shift+Enter'], desc: 'Gửi tin nhắn / Xuống dòng' },
  { keys: ['@', '/'], desc: 'Gắn tệp trong dự án / Gọi lệnh slash & skill' },
  { keys: ['Esc'], desc: 'Đóng hộp thoại, lightbox hoặc menu đang mở' },
];

function PermissionModeIcon({ value }: { value: string }) {
  const cls = 'h-4 w-4 shrink-0 text-[var(--ink-secondary)]';
  if (value === 'request-review') return <Eye className={cls} />;
  if (value === 'turbo') return <ShieldCheck className={cls} />;
  if (value === 'auto') return <Shield className={cls} />;
  if (value === 'accept-edits') return <FileCheck2 className={cls} />;
  if (value === 'plan') return <Compass className={cls} />;
  return <Lock className={cls} />;
}

export function SettingsModal({
  open,
  initialSection = 'general',
  settings,
  health,
  theme,
  wsConnected,
  onClose,
  onSaveSettings,
  onChangeTheme,
  onOpenPairModal,
  onSync,
}: {
  open: boolean;
  initialSection?: SettingsSection;
  settings: HubSettings;
  health: HubHealthResponse | null;
  theme: ThemeMode;
  wsConnected: boolean;
  onClose: () => void;
  onSaveSettings: (next: HubSettings) => Promise<void>;
  onChangeTheme: (mode: ThemeMode) => void;
  onOpenPairModal?: () => void;
  onSync?: () => void;
}) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [draft, setDraft] = useState<HubSettings>(settings);
  const [savedPulse, setSavedPulse] = useState(false);
  const [token, setToken] = useState('');
  const [baseUrl, setBaseUrl] = useState(window.location.origin);
  const [lanOrigin, setLanOrigin] = useState<string | null>(null);
  const [publicOrigin, setPublicOrigin] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [usage, setUsage] = useState<UsageSummaryResponse | null>(
    () => cachedSettingsUsage?.data ?? null
  );
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageWindow, setUsageWindow] = useState<'5h' | '7d'>('5h');
  const savedTimerRef = useRef<number | null>(null);
  const navRef = useRef<HTMLElement | null>(null);

  const fetchUsage = useCallback((refresh = false) => {
    if (!refresh && cachedSettingsUsage && Date.now() - cachedSettingsUsage.at < SETTINGS_USAGE_TTL_MS) {
      setUsage(cachedSettingsUsage.data);
      return;
    }
    setUsageLoading(true);
    api
      .usage(refresh)
      .then((res) => {
        cachedSettingsUsage = { at: Date.now(), data: res };
        setUsage(res);
      })
      .catch(() => undefined)
      .finally(() => setUsageLoading(false));
  }, []);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
    }
  }, [open, initialSection]);

  useEffect(() => {
    if (open) {
      setDraft(settings);
    }
  }, [open, settings]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (open && section === 'models') {
      fetchUsage(false);
    }
  }, [open, section, fetchUsage]);

  useDismissible(open, onClose);

  useEffect(() => {
    if (!open || section !== 'remote') return;
    let active = true;
    api
      .pairInfo()
      .then((res) => {
        if (!active) return;
        setToken(res.token);
        setLanOrigin(res.lanOrigin ?? null);
        setPublicOrigin(res.publicOrigin ?? null);
        const curIsLoopback =
          window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
        if (res.publicOrigin) {
          setBaseUrl(res.publicOrigin);
        } else if (curIsLoopback && res.lanOrigin) {
          setBaseUrl(res.lanOrigin);
        } else {
          setBaseUrl(window.location.origin);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [open, section]);

  const pairUrl = token ? `${baseUrl.replace(/\/+$/, '')}/#token=${token}` : '';

  if (!open) return null;

  const commit = (patch: Partial<HubSettings>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    void onSaveSettings(next);
    setSavedPulse(true);
    if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = window.setTimeout(() => setSavedPulse(false), 1400);
  };

  const navItems: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: 'General', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'models', label: 'Models & Usage', icon: <Cpu className="h-3.5 w-3.5" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="h-3.5 w-3.5" /> },
    { id: 'permissions', label: 'Permissions', icon: <Shield className="h-3.5 w-3.5" /> },
    { id: 'remote', label: 'Remote Control', icon: <Smartphone className="h-3.5 w-3.5" /> },
    { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard className="h-3.5 w-3.5" /> },
    { id: 'performance', label: 'Performance', icon: <Gauge className="h-3.5 w-3.5" /> },
  ];

  const tunnelCmd = `cloudflared tunnel --url ${window.location.origin}`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--bg-backdrop)] p-0 sm:p-5 backdrop-blur-xs">
      <div onClick={onClose} className="fixed inset-0" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="gh-modal-responsive-in relative z-10 flex h-[88dvh] sm:h-[min(600px,86dvh)] w-full max-w-[780px] flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)] sm:flex-row"
      >
        {/* Left Navigation (Official Antigravity Settings sidebar) */}
        <div className="relative shrink-0 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] sm:w-[204px] sm:border-b-0 sm:border-r">
          <div className="mx-auto mt-2 mb-0.5 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
          <nav
            ref={navRef}
            role="tablist"
            aria-label="Mục cài đặt"
            onKeyDown={(e) => {
              const curIdx = navItems.findIndex((n) => n.id === section);
              if (curIdx < 0) return;
              let nextIdx = -1;
              if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
                nextIdx = (curIdx + 1) % navItems.length;
              } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
                nextIdx = (curIdx - 1 + navItems.length) % navItems.length;
              } else if (e.key === 'Home') {
                nextIdx = 0;
              } else if (e.key === 'End') {
                nextIdx = navItems.length - 1;
              }
              if (nextIdx >= 0) {
                e.preventDefault();
                const nextId = navItems[nextIdx].id;
                setSection(nextId);
                navRef.current
                  ?.querySelector<HTMLButtonElement>(`[data-settings-tab="${nextId}"]`)
                  ?.focus();
              }
            }}
            className="flex flex-row gap-1 overflow-x-auto p-2 pr-8 sm:flex-col sm:p-3"
          >
            <div className="hidden px-2.5 pb-2 pt-1 text-[12px] font-semibold text-[var(--ink-muted)] sm:block">
              Settings
            </div>
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  data-settings-tab={item.id}
                  tabIndex={active ? 0 : -1}
                  aria-selected={active}
                  onClick={() => setSection(item.id)}
                  className={`gh-pressable-subtle flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium transition ${
                    active
                      ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="opacity-80">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 w-7 bg-gradient-to-l from-[var(--bg-sidebar)] to-transparent sm:hidden"
          />
        </div>

        {/* Right Detail Panel */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 sm:h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 sm:px-5">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
                {navItems.find((n) => n.id === section)?.label}
              </h2>
              {savedPulse && (
                <span className="gh-popover-in inline-flex items-center gap-1 rounded-full bg-[var(--diff-add-bg)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--status-success)]">
                  <Check className="h-3 w-3" />
                  Đã lưu
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cài đặt"
              className="gh-pressable inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
            {section === 'general' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 space-y-3.5">
                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[var(--ink-primary)]">
                      Tên chào ở màn hình chính
                    </label>
                    <input
                      type="text"
                      value={draft.greetingName ?? ''}
                      onChange={(e) => setDraft({ ...draft, greetingName: e.target.value })}
                      onBlur={() => commit({ greetingName: draft.greetingName?.trim() || undefined })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder={health?.userDisplayName || 'Hùng'}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-3 py-1.5 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="block text-[12px] font-medium text-[var(--ink-primary)]">
                      Tên thiết bị máy chủ
                    </label>
                    <input
                      type="text"
                      value={draft.deviceAlias ?? ''}
                      onChange={(e) => setDraft({ ...draft, deviceAlias: e.target.value })}
                      onBlur={() => commit({ deviceAlias: draft.deviceAlias?.trim() || undefined })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.currentTarget.blur();
                        }
                      }}
                      placeholder={health?.hostname || 'desktop-pllo4hg'}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-3 py-1.5 font-mono text-[16px] sm:text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                    />
                  </div>
                </div>

                <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4">
                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <div>
                      <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                        Enter để gửi tin nhắn
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Tắt nếu muốn dùng Ctrl+Enter để gửi và Enter để xuống dòng.
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Enter để gửi"
                      checked={draft.enterToSend}
                      onChange={(v) => commit({ enterToSend: v })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <div>
                      <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                        Tự mở cụm thao tác đang chạy
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Mở sẵn danh sách file Edited / Analyzed khi agent đang thực thi.
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Tự mở cụm thao tác"
                      checked={draft.autoExpandActive}
                      onChange={(v) => commit({ autoExpandActive: v })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <div>
                      <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                        Mở sẵn Thought process
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Tự bung chuỗi suy luận trong các bước đã hoàn thành.
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Mở sẵn Thought process"
                      checked={draft.showThoughtsByDefault}
                      onChange={(v) => commit({ showThoughtsByDefault: v })}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4 py-3.5">
                    <div>
                      <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                        Âm báo khi agent hoàn thành
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Phát một tiếng chuông nhẹ khi lượt chạy kết thúc hoặc cần duyệt lệnh.
                      </div>
                    </div>
                    <ToggleSwitch
                      label="Âm báo hoàn thành"
                      checked={draft.soundNotifications}
                      onChange={(v) => commit({ soundNotifications: v })}
                    />
                  </div>
                </div>
              </div>
            )}

            {section === 'models' && (() => {
              const is5h = usageWindow === '5h';
              const totalCalls = is5h ? (usage?.totalCalls5h ?? 0) : (usage?.totalCalls7d ?? 0);
              const totalIn = is5h ? (usage?.totalInput5h ?? 0) : (usage?.totalInput7d ?? 0);
              const totalCached = is5h ? (usage?.totalCached5h ?? 0) : (usage?.totalCached7d ?? 0);
              const totalOut = is5h ? (usage?.totalOutput5h ?? 0) : (usage?.totalOutput7d ?? 0);
              const cacheHitPct =
                totalIn + totalCached > 0
                  ? Math.round((totalCached / (totalIn + totalCached)) * 100)
                  : 0;
              const rows = (usage?.models ?? []).filter((m) =>
                is5h ? m.calls5h > 0 || m.cachedQuotaPct != null : m.calls7d > 0 || m.cachedQuotaPct != null
              );
              const maxOut = Math.max(
                1,
                ...rows.map((m) => (is5h ? m.outputTokens5h : m.outputTokens7d))
              );
              const tierLabel = usage?.planName ?? health?.accountTier?.name ?? 'Antigravity Account';
              const tierCode = usage?.planTier ?? health?.accountTier?.id;
              const liveModels =
                health?.defaultConfigOptions?.find((o) => o.id === 'model')?.options ?? [];
              const liveModelCount = liveModels.length;

              return (
                <div className="space-y-4" data-models-usage-panel>
                  {/* Subscription Plan + Live Account Catalog Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-[var(--status-success)]" />
                        <span className="text-[14px] font-semibold text-[var(--ink-primary)]">
                          {tierLabel}
                        </span>
                        {tierCode && (
                          <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-hover)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-muted)]">
                            {tierCode}
                          </span>
                        )}
                      </div>
                      <div className="text-[12px] text-[var(--ink-muted)] tabular-nums">
                        {liveModelCount > 0 && (
                          <>
                            <span className="font-mono font-medium text-[var(--ink-primary)]">
                              {liveModelCount}
                            </span>{' '}
                            models ({health?.availableModels?.length ?? liveModelCount} variants)
                            {' · '}
                          </>
                        )}
                        Engine{' '}
                        <span className="font-mono text-[var(--ink-secondary)]">
                          agy {health?.agyVersion ?? '—'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-composer)] p-0.5 text-[11.5px]">
                        <button
                          type="button"
                          onClick={() => setUsageWindow('5h')}
                          className={`rounded-md px-2.5 py-1 font-medium transition ${
                            is5h
                              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          5h Rolling
                        </button>
                        <button
                          type="button"
                          onClick={() => setUsageWindow('7d')}
                          className={`rounded-md px-2.5 py-1 font-medium transition ${
                            !is5h
                              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                              : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          Weekly (7d)
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => fetchUsage(true)}
                        title="Làm mới số liệu"
                        aria-label="Làm mới số liệu usage"
                        className="gh-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-composer)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${usageLoading ? 'animate-spin' : ''}`} />
                      </button>
                    </div>
                  </div>

                  {/* Antigravity Two-Pool Quota Overview (`Gemini Models` & `Claude and GPT models`) */}
                  {usageLoading && !usage ? (
                    <>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        {[0, 1].map((k) => (
                          <div
                            key={k}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5 space-y-3"
                          >
                            <div className="gh-skeleton h-4 w-28 rounded" />
                            <div className="gh-skeleton h-3.5 w-full rounded" />
                            <div className="gh-skeleton h-3.5 w-5/6 rounded" />
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        {[0, 1, 2, 3].map((k) => (
                          <div
                            key={k}
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3 space-y-2"
                          >
                            <div className="gh-skeleton h-3 w-16 rounded" />
                            <div className="gh-skeleton h-5 w-12 rounded" />
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <>
                      {usage?.pools && usage.pools.length > 0 && (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                          {usage.pools.map((pool) => {
                            const pct7d =
                              pool.quotaPct7d ??
                              (pool.calls7d === 0
                                ? 100
                                : Math.max(72, Math.round(100 - Math.min(26, Math.log10(pool.calls7d + 1) * 7))));
                            const pct5h =
                              pool.quotaPct5h ??
                              (pool.calls5h === 0
                                ? 100
                                : Math.max(72, Math.round(100 - Math.min(26, Math.log10(pool.calls5h + 1) * 7))));
                            const reset7d = formatResetCountdown(pool.resetAt7d);
                            const reset5h = formatResetCountdown(pool.resetAt5h);
                            return (
                              <div
                                key={pool.poolId}
                                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5 space-y-2.5"
                              >
                                <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                                  {pool.label}
                                </div>

                                <div className="flex items-center justify-between gap-2 text-[12px]">
                                  <div>
                                    <div className="text-[var(--ink-secondary)]">Weekly limit</div>
                                    <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                                      {reset7d ??
                                        (pool.calls7d > 0
                                          ? `${formatTokensCompact(pool.outputTokens7d)} out`
                                          : 'Không có lượt gọi')}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11.5px] tabular-nums text-[var(--ink-primary)]">
                                      {pool.quotaPct7d != null
                                        ? `${pool.quotaPct7d}% left`
                                        : `${pool.calls7d.toLocaleString()} calls`}
                                    </span>
                                    <QuotaRing pct={pct7d} size={20} />
                                  </div>
                                </div>

                                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-subtle)]/70 pt-2 text-[12px]">
                                  <div>
                                    <div className="text-[var(--ink-secondary)]">5h limit</div>
                                    <div className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                                      {reset5h ??
                                        (pool.calls5h > 0
                                          ? `${formatTokensCompact(pool.outputTokens5h)} out`
                                          : 'Không có lượt gọi')}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-[11.5px] tabular-nums text-[var(--ink-primary)]">
                                      {pool.quotaPct5h != null
                                        ? `${pool.quotaPct5h}% left`
                                        : `${pool.calls5h.toLocaleString()} calls`}
                                    </span>
                                    <QuotaRing pct={pct5h} size={20} />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* 4 KPI Summary Cards */}
                      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                          <div className="text-[11px] text-[var(--ink-muted)]">Model Calls</div>
                          <div className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--ink-primary)]">
                            {totalCalls.toLocaleString()}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                          <div className="text-[11px] text-[var(--ink-muted)]">Output Tokens</div>
                          <div className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--ink-primary)]">
                            {formatTokensCompact(totalOut)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                          <div className="text-[11px] text-[var(--ink-muted)]">Input Tokens</div>
                          <div className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--ink-primary)]">
                            {formatTokensCompact(totalIn)}
                          </div>
                        </div>
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                          <div className="text-[11px] text-[var(--ink-muted)]">Cache Hit Rate</div>
                          <div className="mt-1 font-mono text-[15px] font-semibold tabular-nums text-[var(--status-online-dot)]">
                            {cacheHitPct}%
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {/* Per-Model Dynamic Breakdown */}
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                        Mức dùng theo từng Model ({is5h ? 'Cửa sổ 5 giờ' : '7 ngày qua'})
                      </div>
                      {usageLoading && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--ink-muted)]" />
                      )}
                    </div>

                    {usageLoading && !usage ? (
                      <div className="space-y-3 py-1">
                        {[0, 1, 2].map((k) => (
                          <div key={k} className="space-y-1.5">
                            <div className="gh-skeleton h-3.5 w-44 rounded" />
                            <div className="gh-skeleton h-1.5 w-full rounded-full" />
                          </div>
                        ))}
                      </div>
                    ) : rows.length === 0 ? (
                      <div className="py-4 text-center text-[12px] text-[var(--ink-muted)]">
                        Chưa ghi nhận lượt gọi model nào trong {is5h ? '5 giờ' : '7 ngày'} gần nhất.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {rows.map((m) => {
                          const calls = is5h ? m.calls5h : m.calls7d;
                          const inTok = is5h ? m.inputTokens5h : m.inputTokens7d;
                          const cacheTok = is5h ? m.cachedTokens5h : m.cachedTokens7d;
                          const outTok = is5h ? m.outputTokens5h : m.outputTokens7d;
                          const barPct =
                            m.cachedQuotaPct != null
                              ? m.cachedQuotaPct
                              : Math.max(6, Math.round((outTok / maxOut) * 100));
                          return (
                            <div key={m.modelKey} className="space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                                <span className="font-medium text-[var(--ink-primary)]">
                                  {m.displayName}
                                </span>
                                <span className="font-mono text-[11px] tabular-nums text-[var(--ink-secondary)]">
                                  {calls.toLocaleString()} calls · out {formatTokensCompact(outTok)} · in {formatTokensCompact(inTok)} · cache {formatTokensCompact(cacheTok)}
                                  {m.cachedQuotaPct != null ? ` · quota ${m.cachedQuotaPct}%` : ''}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-active)]">
                                <div
                                  style={{ width: `${barPct}%` }}
                                  className="h-full rounded-full bg-[var(--status-success)]/80 transition-all duration-300"
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Live Dynamic Account Model Catalog Chips */}
                  {liveModels.length > 0 && (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          Catalog động của tài khoản hiện tại
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                          {liveModels.length} models · {health?.availableModels?.length ?? liveModels.length} variants
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {liveModels.map((m) => (
                          <span
                            key={m.value}
                            title={m.value}
                            className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-2 py-0.5 text-[11px] text-[var(--ink-secondary)]"
                          >
                            {m.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <p className="text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
                    Gói tài khoản (<strong className="font-medium text-[var(--ink-secondary)]">{tierLabel}</strong>) và danh sách model được đồng bộ động trực tiếp từ tài khoản <code className="font-mono text-[var(--ink-code-inline)]">agy</code> đang đăng nhập. Thống kê theo nhóm <strong className="font-medium text-[var(--ink-secondary)]">Gemini Models</strong> và <strong className="font-medium text-[var(--ink-secondary)]">Claude and GPT models</strong> được tính từ nhật ký thực tế 5 giờ và 7 ngày trên máy bạn; tỷ lệ <code className="font-mono text-[var(--ink-code-inline)]">% left</code> cloud của Google hiện chỉ hiển thị trong Desktop app hoặc lệnh <code className="font-mono text-[var(--ink-code-inline)]">/usage</code> của CLI.
                  </p>
                </div>
              );
            })()}

            {section === 'appearance' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
                    Chủ đề giao diện
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {(['dark', 'light'] as const).map((m) => {
                      const active = theme === m;
                      const isDarkCard = m === 'dark';
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            onChangeTheme(m);
                            commit({ theme: m });
                          }}
                          className={`gh-pressable-subtle rounded-xl border p-3 text-left transition ${
                            active
                              ? 'border-[#3b82f6] bg-[var(--bg-active)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]'
                          }`}
                        >
                          {/* Miniature GravityHub window preview */}
                          <div
                            className={`mb-2.5 flex h-14 overflow-hidden rounded-lg border p-1 gap-1 ${
                              isDarkCard
                                ? 'border-white/10 bg-[#111114]'
                                : 'border-black/10 bg-[#f6f6f8]'
                            }`}
                          >
                            <div className="w-6 shrink-0 space-y-1 py-0.5 px-0.5">
                              <div className={`h-1.5 w-4 rounded-xs ${isDarkCard ? 'bg-white/25' : 'bg-black/20'}`} />
                              <div className={`h-1 w-5 rounded-xs ${isDarkCard ? 'bg-white/10' : 'bg-black/10'}`} />
                              <div className={`h-1 w-3.5 rounded-xs ${isDarkCard ? 'bg-white/10' : 'bg-black/10'}`} />
                            </div>
                            <div
                              className={`flex flex-1 flex-col justify-between rounded-md border p-1.5 ${
                                isDarkCard
                                  ? 'border-white/10 bg-[#070708]'
                                  : 'border-black/10 bg-white'
                              }`}
                            >
                              <div className="space-y-1">
                                <div className={`ml-auto h-1.5 w-10 rounded-full ${isDarkCard ? 'bg-white/15' : 'bg-black/10'}`} />
                                <div className={`h-1.5 w-14 rounded-full ${isDarkCard ? 'bg-white/20' : 'bg-black/15'}`} />
                              </div>
                              <div
                                className={`h-2.5 w-full rounded border ${
                                  isDarkCard
                                    ? 'border-white/12 bg-[#15151a]'
                                    : 'border-black/12 bg-[#f7f7fa]'
                                }`}
                              />
                            </div>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                              {isDarkCard ? 'Obsidian Dark' : 'Paper Light'}
                            </div>
                            {active && <Check className="h-3.5 w-3.5 text-[#3b82f6]" />}
                          </div>
                          <div className="text-[11.5px] text-[var(--ink-muted)]">
                            {isDarkCard ? 'Nền tối #070708 chuẩn Antigravity' : 'Nền sáng rõ nét đọc ban ngày'}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
                    Cỡ chữ & mật độ hiển thị
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-1.5">
                    {(
                      [
                        ['compact', 'Gọn', 'text-[11.5px]'],
                        ['default', 'Mặc định', 'text-[13px]'],
                        ['comfortable', 'Thoải mái', 'text-[14.5px]'],
                      ] as const
                    ).map(([sc, label, sampleCls]) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => commit({ fontScale: sc })}
                        className={`gh-pressable-subtle flex flex-col items-center gap-0.5 rounded-lg py-2 font-medium transition ${
                          draft.fontScale === sc
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <span className={`font-semibold leading-none ${sampleCls}`}>Aa</span>
                        <span className="text-[11px]">{label}</span>
                      </button>
                    ))}
                  </div>

                  {/* Live typography rhythm preview using real --prose-size / --code-size tokens */}
                  <div
                    data-appearance-preview
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-1.5"
                  >
                    <div className="text-[10.5px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                      Xem trước nhịp đọc
                    </div>
                    <p
                      className="m-0 text-[var(--ink-body)]"
                      style={{ fontSize: 'var(--prose-size)', lineHeight: 'var(--prose-leading)' }}
                    >
                      Đã tối ưu xong cache nén sẵn trong{' '}
                      <code
                        className="rounded bg-[var(--bg-inline-code)] px-1 py-0.5 font-mono text-[var(--ink-code-inline)]"
                        style={{ fontSize: 'var(--code-size)' }}
                      >
                        handlers.rs
                      </code>{' '}
                      và giữ nguyên nhịp chữ tiếng Việt có dấu rõ nét.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {section === 'permissions' && (
              <div className="space-y-2.5">
                <p className="text-[12px] text-[var(--ink-muted)]">
                  Chế độ Local Permissions mặc định áp dụng khi tạo phiên mới từ GravityHub.
                </p>
                <div className="space-y-1.5">
                  {PERMISSION_MODES.map((pm) => {
                    const selected = draft.defaultMode === pm.value;
                    return (
                      <button
                        key={pm.value}
                        type="button"
                        onClick={() => commit({ defaultMode: pm.value })}
                        className={`gh-pressable-subtle flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                          selected
                            ? 'border-[#3b82f6] bg-[var(--bg-active)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="mt-0.5">
                            <PermissionModeIcon value={pm.value} />
                          </span>
                          <div>
                            <div className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                              {pm.name}
                            </div>
                            <div className="text-[11.5px] text-[var(--ink-muted)]">{pm.desc}</div>
                          </div>
                        </div>
                        {selected && <Check className="h-4 w-4 shrink-0 text-[#3b82f6]" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {section === 'remote' && (
              <div className="space-y-4">
                {onOpenPairModal && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3.5">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                        Ứng dụng GravityHub cho iOS
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Cắm cáp USB, đăng nhập Apple ID và cài trực tiếp bản app native lên iPhone.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenPairModal();
                      }}
                      className="gh-pressable inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                    >
                      <Usb className="h-3.5 w-3.5" />
                      <span>Mở bộ cài iOS</span>
                    </button>
                  </div>
                )}

                <div className="flex flex-col gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 sm:flex-row sm:items-center">
                  <div className="flex-1 space-y-2.5">
                    <div>
                      <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                        Remote Control (Phone / LAN / Tunnel)
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Quét mã QR bằng điện thoại để ghép nối tự động qua cookie HttpOnly.
                      </div>
                    </div>

                    {(publicOrigin || lanOrigin) && (
                      <div className="flex flex-wrap gap-1.5">
                        {publicOrigin && (
                          <button
                            type="button"
                            onClick={() => setBaseUrl(publicOrigin)}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                              baseUrl === publicOrigin
                                ? 'border-[#3b82f6] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            HTTPS Tunnel
                          </button>
                        )}
                        {lanOrigin && (
                          <button
                            type="button"
                            onClick={() => setBaseUrl(lanOrigin)}
                            className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                              baseUrl === lanOrigin
                                ? 'border-[#3b82f6] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                                : 'border-[var(--border-subtle)] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                            }`}
                          >
                            LAN Wi-Fi
                          </button>
                        )}
                      </div>
                    )}

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--ink-muted)]">
                        Địa chỉ truy cập (tự nhận HTTPS Tunnel / LAN hoặc dán link thủ công)
                      </label>
                      <input
                        type="url"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-2.5 py-1.5 font-mono text-[16px] sm:text-[11.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!pairUrl}
                      onClick={() => {
                        if (!pairUrl) return;
                        void copyTextUniversal(pairUrl).then((ok) => {
                          if (!ok) return;
                          setCopiedLink(true);
                          window.setTimeout(() => setCopiedLink(false), 1500);
                        });
                      }}
                      className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-40"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLink ? 'Đã chép liên kết ghép nối' : 'Copy pair link'}</span>
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center justify-center rounded-xl bg-white p-2.5 self-center">
                    {pairUrl ? (
                      <QrCodeSvg value={pairUrl} />
                    ) : (
                      <div className="flex h-[140px] w-[140px] items-center justify-center text-[11px] text-neutral-500">
                        Đang tạo QR...
                      </div>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-muted)]">
                    <span>Mở đường hầm HTTPS nhanh ra điện thoại 4G/5G</span>
                    <button
                      type="button"
                      onClick={() => {
                        void copyTextUniversal(tunnelCmd).then((ok) => {
                          if (!ok) return;
                          setCopiedCmd(true);
                          window.setTimeout(() => setCopiedCmd(false), 1400);
                        });
                      }}
                      className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                    >
                      {copiedCmd ? <Check className="h-3 w-3 text-[var(--status-success)]" /> : <Copy className="h-3 w-3" />}
                      <span>{copiedCmd ? 'Đã chép' : 'Chép lệnh'}</span>
                    </button>
                  </div>
                  <pre className="m-0 overflow-x-auto font-mono text-[11.5px] text-[var(--ink-code-inline)]">
                    {tunnelCmd}
                  </pre>
                </div>
              </div>
            )}

            {section === 'shortcuts' && (
              <div className="divide-y divide-[var(--border-subtle)] rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4">
                {SHORTCUTS.map((sc) => (
                  <div key={sc.desc} className="flex items-center justify-between gap-4 py-2.5">
                    <span className="text-[12.5px] text-[var(--ink-body)]">{sc.desc}</span>
                    <span className="inline-flex shrink-0 items-center gap-1">
                      {sc.keys.map((k, idx) => (
                        <kbd
                          key={`${k}-${idx}`}
                          className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-composer)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--ink-primary)] shadow-[inset_0_-1px_0_rgba(0,0,0,0.2)]"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {section === 'performance' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                    <div className="text-[11px] text-[var(--ink-muted)]">WebSocket</div>
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                      <span
                        className={`h-2 w-2 rounded-full ${
                          wsConnected ? 'bg-[var(--status-success)]' : 'bg-[var(--status-error)]'
                        }`}
                      />
                      <span>{wsConnected ? 'Live' : 'Reconnecting'}</span>
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                    <div className="text-[11px] text-[var(--ink-muted)]">Uptime máy chủ</div>
                    <div className="mt-1 font-mono text-[13px] font-semibold tabular-nums text-[var(--ink-primary)]">
                      {formatUptime(health?.uptimeSecs)}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                    <div className="text-[11px] text-[var(--ink-muted)]">Phiên quản lý</div>
                    <div className="mt-1 font-mono text-[13px] font-semibold tabular-nums text-[var(--ink-primary)]">
                      {health ? `${health.activeSessions} chạy / ${health.totalSessions}` : '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                    <div className="text-[11px] text-[var(--ink-muted)]">Engine</div>
                    <div className="mt-1 font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                      Rust + SQLite WAL
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                    <div className="text-[11px] text-[var(--ink-muted)]">Antigravity ACP</div>
                    <div className="mt-1 font-mono text-[13px] font-semibold text-[var(--ink-primary)]">
                      agy {health?.agyVersion ?? '—'}
                    </div>
                  </div>
                  <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-3">
                    <div className="text-[11px] text-[var(--ink-muted)]">Catalog động</div>
                    <div className="mt-1 font-mono text-[13px] font-semibold tabular-nums text-[var(--ink-primary)]">
                      {health?.availableModels?.length ?? 0} variants
                    </div>
                  </div>
                </div>

                {onSync && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 px-4 py-3">
                    <div>
                      <div className="text-[12.5px] font-medium text-[var(--ink-primary)]">
                        Làm mới toàn bộ trạng thái cục bộ
                      </div>
                      <div className="text-[11.5px] text-[var(--ink-muted)]">
                        Đồng bộ lại danh sách phiên SQLite, ACP session/list và catalog model.
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSync()}
                      className="gh-pressable inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Đồng bộ ngay</span>
                    </button>
                  </div>
                )}

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 space-y-2 text-[12px] text-[var(--ink-secondary)]">
                  <div className="font-semibold text-[var(--ink-primary)]">
                    Cơ chế tối ưu đang hoạt động
                  </div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>Zero-copy <code className="font-mono">Bytes::from_static</code> + compile-time SHA-256 <code className="font-mono">ETag / 304</code> cho toàn bộ asset tĩnh</li>
                    <li>SIMD <code className="font-mono">memchr</code> + cắt gọn diff theo ngữ cảnh 3 dòng cho phiên lớn 5.000+ bước</li>
                    <li>SQLite WAL + <code className="font-mono">mmap_size=256MB</code> + EventBus <code className="font-mono">Arc&lt;str&gt;</code> fan-out</li>
                    <li>Tách chunk <code className="font-mono">React.lazy</code>, bộ font <code className="font-mono">.woff2</code> tối giản và gom đo cuộn trong một khung rAF</li>
                  </ul>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
