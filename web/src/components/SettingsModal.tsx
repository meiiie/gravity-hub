import { useEffect, useMemo, useState } from 'react';
import { encode } from 'uqr';
import {
  Check,
  Copy,
  Gauge,
  Keyboard,
  Palette,
  Shield,
  Sliders,
  Smartphone,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { ThemeMode } from '../hooks/useTheme';
import type { HubHealthResponse, HubSettings } from '../types';

function InlineQrSvg({ value }: { value: string }) {
  const matrix = useMemo(() => encode(value, { ecc: 'M' }).data, [value]);
  const size = matrix.length;
  const pad = 2;
  const viewBox = size + pad * 2;
  return (
    <svg
      viewBox={`0 0 ${viewBox} ${viewBox}`}
      className="h-[140px] w-[140px]"
      shapeRendering="crispEdges"
      role="img"
      aria-label="Mã QR kết nối GravityHub"
    >
      <rect width={viewBox} height={viewBox} fill="#ffffff" />
      {matrix.map((row, y) =>
        row.map((cell, x) =>
          cell ? (
            <rect key={`${x}-${y}`} x={x + pad} y={y + pad} width={1} height={1} fill="#0c0c0d" />
          ) : null
        )
      )}
    </svg>
  );
}

type SettingsSection =
  | 'general'
  | 'appearance'
  | 'permissions'
  | 'remote'
  | 'shortcuts'
  | 'performance';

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

const SHORTCUTS: { keys: string; desc: string }[] = [
  { keys: 'Ctrl + K', desc: 'Mở bảng tìm nhanh phiên và thao tác' },
  { keys: '/', desc: 'Đưa con trỏ thẳng vào ô nhập tin nhắn' },
  { keys: 'Ctrl + N', desc: 'Mở màn hình New Conversation' },
  { keys: 'Ctrl + B', desc: 'Ẩn / hiện thanh dự án bên trái' },
  { keys: 'Ctrl + .', desc: 'Mở / đóng bảng Chi tiết & Thay đổi' },
  { keys: 'Ctrl + ,', desc: 'Mở cửa sổ Cài đặt (Settings)' },
  { keys: 'Alt + ← / →', desc: 'Quay lại / đi tiếp lịch sử phiên' },
  { keys: 'Alt + ↑ / ↓', desc: 'Nhảy nhanh giữa các lượt hỏi trong phiên' },
  { keys: '↑ / ↓ (ô trống)', desc: 'Gọi lại tin nhắn đã gửi trước đó' },
  { keys: 'Enter / Shift+Enter', desc: 'Gửi tin nhắn / Xuống dòng' },
  { keys: '@ / /', desc: 'Gắn tệp trong dự án / Gọi lệnh slash & skill' },
  { keys: 'Esc', desc: 'Đóng hộp thoại, lightbox hoặc menu đang mở' },
];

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
}) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [draft, setDraft] = useState<HubSettings>(settings);
  const [token, setToken] = useState('');
  const [baseUrl, setBaseUrl] = useState(window.location.origin);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  useEffect(() => {
    if (open) {
      setSection(initialSection);
      setDraft(settings);
    }
  }, [open, initialSection, settings]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || section !== 'remote') return;
    let active = true;
    api
      .pairInfo()
      .then((res) => {
        if (active) setToken(res.token);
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
  };

  const navItems: { id: SettingsSection; label: string; icon: React.ReactNode }[] = [
    { id: 'general', label: 'General', icon: <Sliders className="h-3.5 w-3.5" /> },
    { id: 'appearance', label: 'Appearance', icon: <Palette className="h-3.5 w-3.5" /> },
    { id: 'permissions', label: 'Permissions', icon: <Shield className="h-3.5 w-3.5" /> },
    { id: 'remote', label: 'Remote Control', icon: <Smartphone className="h-3.5 w-3.5" /> },
    { id: 'shortcuts', label: 'Shortcuts', icon: <Keyboard className="h-3.5 w-3.5" /> },
    { id: 'performance', label: 'Performance', icon: <Gauge className="h-3.5 w-3.5" /> },
  ];

  const tunnelCmd = `cloudflared tunnel --url ${window.location.origin}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-backdrop)] p-3 sm:p-5 backdrop-blur-xs">
      <div onClick={onClose} className="fixed inset-0" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        className="gh-popover-in relative z-10 flex h-[min(600px,86dvh)] w-full max-w-[780px] flex-col overflow-hidden rounded-2xl bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)] sm:flex-row"
      >
        {/* Left Navigation (Official Antigravity Settings sidebar) */}
        <nav className="flex shrink-0 flex-row gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2 sm:w-[204px] sm:flex-col sm:border-b-0 sm:border-r sm:p-3">
          <div className="hidden px-2.5 pb-2 pt-1 text-[12px] font-semibold text-[var(--ink-muted)] sm:block">
            Settings
          </div>
          {navItems.map((item) => {
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] font-medium transition ${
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

        {/* Right Detail Panel */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-5">
            <h2 className="text-[14px] font-semibold text-[var(--ink-primary)]">
              {navItems.find((n) => n.id === section)?.label}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cài đặt"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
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
                      placeholder={health?.userDisplayName || 'Hùng'}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-3 py-1.5 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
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
                      placeholder={health?.hostname || 'desktop-pllo4hg'}
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-3 py-1.5 font-mono text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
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

            {section === 'appearance' && (
              <div className="space-y-4">
                <div className="space-y-2">
                  <div className="text-[12px] font-medium text-[var(--ink-secondary)]">
                    Chủ đề giao diện
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {(['dark', 'light'] as const).map((m) => {
                      const active = theme === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            onChangeTheme(m);
                            commit({ theme: m });
                          }}
                          className={`rounded-xl border p-3.5 text-left transition ${
                            active
                              ? 'border-[#3b82f6] bg-[var(--bg-active)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]'
                          }`}
                        >
                          <div
                            className={`mb-2.5 h-12 rounded-lg border ${
                              m === 'dark'
                                ? 'border-white/10 bg-[#101010]'
                                : 'border-black/10 bg-[#f8f8fa]'
                            }`}
                          />
                          <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                            {m === 'dark' ? 'Obsidian Dark' : 'Paper Light'}
                          </div>
                          <div className="text-[11.5px] text-[var(--ink-muted)]">
                            {m === 'dark' ? 'Chuẩn Antigravity #101010' : 'Tối ưu đọc ban ngày'}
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
                    {(['compact', 'default', 'comfortable'] as const).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => commit({ fontScale: sc })}
                        className={`rounded-lg py-1.5 text-[12px] font-medium capitalize transition ${
                          draft.fontScale === sc
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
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
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition ${
                          selected
                            ? 'border-[#3b82f6] bg-[var(--bg-active)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div>
                          <div className="text-[12.5px] font-semibold text-[var(--ink-primary)]">
                            {pm.name}
                          </div>
                          <div className="text-[11.5px] text-[var(--ink-muted)]">{pm.desc}</div>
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

                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-[var(--ink-muted)]">
                        Địa chỉ truy cập (dán link Cloudflare Tunnel / Tailscale để cập nhật QR)
                      </label>
                      <input
                        type="url"
                        value={baseUrl}
                        onChange={(e) => setBaseUrl(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-composer)] px-2.5 py-1.5 font-mono text-[11.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={!pairUrl}
                      onClick={() => {
                        if (!pairUrl) return;
                        void navigator.clipboard?.writeText(pairUrl).then(() => {
                          setCopiedLink(true);
                          window.setTimeout(() => setCopiedLink(false), 1500);
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-40"
                    >
                      {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedLink ? 'Đã chép liên kết ghép nối' : 'Copy pair link'}</span>
                    </button>
                  </div>

                  <div className="flex shrink-0 items-center justify-center rounded-xl bg-white p-2.5">
                    {pairUrl ? (
                      <InlineQrSvg value={pairUrl} />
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
                        void navigator.clipboard?.writeText(tunnelCmd).then(() => {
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
                  <div key={sc.keys} className="flex items-center justify-between gap-4 py-2.5">
                    <span className="text-[12.5px] text-[var(--ink-body)]">{sc.desc}</span>
                    <kbd className="shrink-0 rounded-md border border-[var(--border-strong)] bg-[var(--bg-composer)] px-2 py-0.5 font-mono text-[11px] text-[var(--ink-primary)]">
                      {sc.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            )}

            {section === 'performance' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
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
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4 space-y-2 text-[12px] text-[var(--ink-secondary)]">
                  <div className="font-semibold text-[var(--ink-primary)]">
                    Kỹ thuật tối ưu SOTA 2026 đang bật
                  </div>
                  <ul className="list-disc pl-4 space-y-1">
                    <li>SIMD <code className="font-mono">memchr</code> + zero-copy <code className="font-mono">Cow</code> parser + lọc byte tiền tố <code className="font-mono">transcript_full.jsonl</code></li>
                    <li>SQLite WAL + <code className="font-mono">mmap_size=256MB</code> + <code className="font-mono">BEGIN IMMEDIATE</code> + cache O(1) theo offset</li>
                    <li>EventBus pre-serialized <code className="font-mono">Arc&lt;str&gt;</code> fan-out + tìm nhị phân <code className="font-mono">O(log N)</code> + <code className="font-mono">TCP_NODELAY</code></li>
                    <li>HTTP <code className="font-mono">ETag / 304 Not Modified</code> + SWR LRU cache + idle hover prefetch &amp; <code className="font-mono">WeakMap</code> turn cache</li>
                    <li>React 19 <code className="font-mono">O(1)</code> block-split streaming Markdown + idle pre-warming + 120Hz GPU parallax swipe</li>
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
