import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Circle,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  Usb,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api, type IosInstallerStatusResponse } from '../api';
import { QrCodeSvg } from './QrCodeSvg';

const SAVED_EMAIL_KEY = 'gh_ios_apple_id_email';

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function IosInstallerPanel({
  active,
  pairUrl,
  onSwitchToQr,
}: {
  active: boolean;
  pairUrl: string | null;
  onSwitchToQr: () => void;
}) {
  const [status, setStatus] = useState<IosInstallerStatusResponse | null>(null);
  const [selectedUdid, setSelectedUdid] = useState<string>('');
  const [appleId, setAppleId] = useState(() => {
    try {
      return window.localStorage.getItem(SAVED_EMAIL_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devModeNotice, setDevModeNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    'upload' | 'github' | 'start' | '2fa' | 'devmode' | null
  >(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pollStatus = useCallback(async () => {
    try {
      const next = await api.iosStatus();
      setStatus(next);
      setSelectedUdid((cur) => {
        if (cur && next.devices.some((d) => d.udid === cur)) return cur;
        const usbFirst = next.devices.find((d) => d.connectionType === 'usb');
        return usbFirst?.udid ?? next.devices[0]?.udid ?? '';
      });
    } catch {
      // ignore transient poll errors
    }
  }, []);

  const jobPhase = status?.job.phase ?? 'idle';
  const isJobRunning =
    jobPhase === 'authenticating' ||
    jobPhase === 'waiting_2fa' ||
    jobPhase === 'provisioning' ||
    jobPhase === 'signing' ||
    jobPhase === 'installing';

  useEffect(() => {
    if (!active) return;
    void pollStatus();
    const interval = window.setInterval(() => void pollStatus(), isJobRunning ? 850 : 2500);
    return () => window.clearInterval(interval);
  }, [active, isJobRunning, pollStatus]);

  const handleUploadIpa = async (file: File) => {
    setLocalError(null);
    setBusyAction('upload');
    try {
      await api.iosUploadIpa(file);
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Tải file .ipa lên thất bại.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleFetchGithub = async () => {
    setLocalError(null);
    setBusyAction('github');
    try {
      await api.iosFetchGithubIpa();
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không tải được GravityHub.ipa từ GitHub.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRevealDevMode = async (udid: string) => {
    setLocalError(null);
    setDevModeNotice(null);
    setBusyAction('devmode');
    try {
      const res = await api.iosRevealDevMode(udid);
      setDevModeNotice(res.message);
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không gửi được lệnh hiện Developer Mode.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUdid || !appleId.trim() || !password || !status?.ipa) return;
    setLocalError(null);
    setDevModeNotice(null);
    setBusyAction('start');
    try {
      try {
        window.localStorage.setItem(SAVED_EMAIL_KEY, appleId.trim());
      } catch {
        // ignore storage errors
      }
      await api.iosInstallStart({
        udid: selectedUdid,
        appleId: appleId.trim(),
        password,
        ipaPath: status.ipa.path,
      });
      setPassword('');
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Không thể bắt đầu cài đặt.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTwoFactor = async (
    action: 'submit' | 'resend' | 'send_devices' | 'send_sms' | 'abort',
    numberId?: number
  ) => {
    setLocalError(null);
    setBusyAction('2fa');
    try {
      await api.iosInstall2fa({
        action,
        code: action === 'submit' ? otpCode.trim() : undefined,
        numberId,
      });
      if (action === 'submit') setOtpCode('');
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Gửi mã xác thực thất bại.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReset = async () => {
    setLocalError(null);
    setOtpCode('');
    await api.iosInstallReset().catch(() => undefined);
    await pollStatus();
  };

  const devices = status?.devices ?? [];
  const chosenDevice = devices.find((d) => d.udid === selectedUdid) ?? devices[0] ?? null;
  const ipa = status?.ipa ?? null;
  const job = status?.job;
  const isUpdatingExisting = Boolean(chosenDevice?.installedVersion);
  const canSubmitInstall =
    Boolean(chosenDevice) &&
    Boolean(ipa) &&
    appleId.trim().length > 3 &&
    password.length > 0 &&
    !isJobRunning &&
    busyAction === null;

  return (
    <div className="space-y-3.5" data-ios-installer>
      {/* Active Poki-style 5-Step Progress / 2FA / Done + Inline QR Handoff */}
      {job && job.phase !== 'idle' && (
        <div
          data-ios-job-phase={job.phase}
          className={`rounded-xl border p-3.5 space-y-3 ${
            job.phase === 'done'
              ? 'border-[var(--status-success)]/35 bg-[var(--status-success)]/10'
              : job.phase === 'error'
                ? 'border-[var(--status-error)]/35 bg-[var(--status-error-bg)]'
                : 'border-[var(--border-strong)] bg-[var(--bg-canvas)]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
              {job.phase === 'done' ? (
                <CheckCircle2 className="h-4 w-4 text-[var(--status-success)] shrink-0" />
              ) : job.phase === 'error' ? (
                <AlertTriangle className="h-4 w-4 text-[var(--status-error)] shrink-0" />
              ) : (
                <Loader2 className="h-4 w-4 animate-spin text-[var(--link)] shrink-0" />
              )}
              <span>{job.message || 'Đang xử lý...'}</span>
            </div>
            {isJobRunning && (
              <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
                {job.progressPct}%
              </span>
            )}
          </div>

          {isJobRunning && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-hover)]">
              <div
                className="h-full rounded-full bg-[var(--link)] transition-all duration-300"
                style={{ width: `${Math.max(6, job.progressPct)}%` }}
              />
            </div>
          )}

          {job.steps && job.steps.length > 0 && job.phase !== 'done' && (
            <div className="space-y-1.5 pt-0.5">
              {job.steps.map((st) => (
                <div key={st.id} className="flex items-center justify-between gap-2 text-[11.5px]">
                  <div className="flex min-w-0 items-center gap-2">
                    {st.status === 'done' ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
                    ) : st.status === 'error' ? (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-error)]" />
                    ) : st.status === 'running' || st.status === 'waiting' ? (
                      <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--link)]" />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-45" />
                    )}
                    <span
                      className={
                        st.status === 'done'
                          ? 'text-[var(--ink-muted)]'
                          : st.status === 'running' || st.status === 'waiting'
                            ? 'font-medium text-[var(--ink-primary)]'
                            : st.status === 'error'
                              ? 'text-[var(--status-error)]'
                              : 'text-[var(--ink-muted)] opacity-75'
                      }
                    >
                      {st.label}
                    </span>
                  </div>
                  {st.detail && (
                    <span className="max-w-[140px] truncate text-[10.5px] text-[var(--ink-muted)]">
                      {st.detail}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {job.phase === 'waiting_2fa' && (
            <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5">
              {job.twoFactor?.lastError && (
                <p className="text-[11.5px] text-[var(--status-error)]">
                  {job.twoFactor.lastError}
                </p>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="Nhập mã 6 số"
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-center font-mono text-[16px] tracking-[0.28em] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
                />
                <button
                  type="button"
                  disabled={otpCode.length < 6 || busyAction === '2fa'}
                  onClick={() => void handleTwoFactor('submit')}
                  className="shrink-0 rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                >
                  Xác nhận
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => void handleTwoFactor('resend')}
                  className="rounded-md px-2 py-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  Gửi lại mã
                </button>
                <button
                  type="button"
                  onClick={() => void handleTwoFactor('send_devices')}
                  className="rounded-md px-2 py-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  Gửi tới thiết bị tin cậy
                </button>
                {job.twoFactor?.numbers.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => void handleTwoFactor('send_sms', n.id)}
                    className="rounded-md px-2 py-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                  >
                    SMS {n.numberWithDialCode}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => void handleTwoFactor('abort')}
                  className="ml-auto rounded-md px-2 py-1 text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                >
                  Hủy
                </button>
              </div>
            </div>
          )}

          {job.phase === 'error' && (
            <div className="space-y-2 border-t border-[var(--status-error)]/20 pt-2">
              {job.error && (
                <p className="text-[12px] leading-relaxed text-[var(--status-error)]">{job.error}</p>
              )}
              <button
                type="button"
                onClick={() => void handleReset()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </button>
            </div>
          )}

          {job.phase === 'done' && (
            <div className="space-y-3">
              <div className="text-[12px] text-[var(--ink-secondary)]">
                GravityHub {job.installedVersion ? `v${job.installedVersion}` : ''} đã có mặt trên{' '}
                <strong className="text-[var(--ink-primary)]">{job.deviceName || 'iPhone'}</strong>.
              </div>

              <ol className="m-0 list-decimal pl-4 space-y-1 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                <li>
                  Trên iPhone: <strong className="text-[var(--ink-primary)]">Cài đặt → Cài đặt chung → Quản lý VPN &amp; Thiết bị</strong> → chọn Apple ID → bấm <strong className="text-[var(--ink-primary)]">Tin cậy</strong>.
                </li>
                {job.devmodeNeedsManualToggle && (
                  <li>
                    Gạt bật <strong className="text-[var(--ink-primary)]">Cài đặt → Quyền riêng tư &amp; Bảo mật → Chế độ nhà phát triển</strong> (mục này đã được mở sẵn cho bạn).
                  </li>
                )}
                <li>
                  Mở app <strong className="text-[var(--ink-primary)]">GravityHub</strong> trên iPhone và quét mã QR ngay bên dưới:
                </li>
              </ol>

              {pairUrl && (
                <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <QrCodeSvg value={pairUrl} className="h-24 w-24 shrink-0 rounded-lg bg-white p-1.5" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                      Quét QR kết nối ngay
                    </div>
                    <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      Dùng nút <strong>Quét mã QR</strong> ngay trong app GravityHub vừa cài trên iPhone.
                    </p>
                    <button
                      type="button"
                      onClick={onSwitchToQr}
                      className="text-[11.5px] font-medium text-[var(--link)] hover:underline"
                    >
                      Phóng to mã QR / đổi mạng →
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleReset()}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cài lại / Thiết bị khác
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 1: Poki-style USB Device Readiness Card */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
              1
            </span>
            <span>Cắm iPhone / iPad qua USB</span>
          </div>
          <button
            type="button"
            onClick={() => void pollStatus()}
            title="Quét lại thiết bị USB"
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <RefreshCw className="h-3 w-3" />
            <span>Quét lại</span>
          </button>
        </div>

        {chosenDevice ? (
          <div className="space-y-2">
            {devices.length > 1 && (
              <div className="flex flex-wrap gap-1.5">
                {devices.map((d) => (
                  <button
                    key={d.udid}
                    type="button"
                    onClick={() => setSelectedUdid(d.udid)}
                    className={`rounded-lg border px-2.5 py-1 text-[11.5px] font-medium transition ${
                      chosenDevice.udid === d.udid
                        ? 'border-[var(--border-focus)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                        : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    {d.name}
                  </button>
                ))}
              </div>
            )}

            <div className="rounded-lg border border-[var(--status-success)]/30 bg-[var(--status-success)]/10 px-3 py-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Smartphone className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                      {chosenDevice.name}
                    </div>
                    <div className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                      {chosenDevice.iosVersion ? `iOS ${chosenDevice.iosVersion} · ` : ''}
                      {chosenDevice.connectionType.toUpperCase()}
                      {chosenDevice.installedVersion ? ` · Đã cài v${chosenDevice.installedVersion}` : ''}
                    </div>
                  </div>
                </div>
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-success)]" />
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                <span
                  className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${
                    chosenDevice.paired
                      ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                      : 'bg-[var(--status-approval-bg)] text-[var(--status-approval-ink)]'
                  }`}
                >
                  {chosenDevice.paired ? 'Đã tin cậy' : 'Chưa tin cậy'}
                </span>
                {chosenDevice.developerMode !== null && (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${
                      chosenDevice.developerMode
                        ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                        : 'bg-[var(--status-approval-bg)] text-[var(--status-approval-ink)]'
                    }`}
                  >
                    Developer Mode: {chosenDevice.developerMode ? 'Bật' : 'Tắt'}
                  </span>
                )}
                {chosenDevice.paired && chosenDevice.developerMode === false && (
                  <button
                    type="button"
                    disabled={busyAction === 'devmode'}
                    onClick={() => void handleRevealDevMode(chosenDevice.udid)}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 font-medium text-[var(--ink-primary)] hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    {busyAction === 'devmode' ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <Wrench className="h-3 w-3" />
                    )}
                    <span>Hiện nút bật trên iPhone</span>
                  </button>
                )}
              </div>
            </div>

            {!chosenDevice.paired && (
              <p className="text-[11px] text-[var(--status-approval-ink)]">
                Hãy mở khóa iPhone và bấm <strong>Tin cậy máy tính này</strong> trước khi cài.
              </p>
            )}
            {devModeNotice && (
              <p className="text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                {devModeNotice}
              </p>
            )}
          </div>
        ) : status && !status.usbmuxdAvailable ? (
          <div className="space-y-2 rounded-lg border border-[var(--status-approval)]/35 bg-[var(--status-approval-bg)] p-3 text-[11.5px] text-[var(--status-approval-ink)]">
            <div className="font-medium">Cần driver Apple Devices để Windows nhận cáp iPhone</div>
            <p className="m-0 opacity-90">
              Cài ứng dụng <strong>Apple Devices</strong> từ Microsoft Store (hoặc iTunes), mở lên 1 lần rồi cắm cáp lại.
            </p>
            <div className="flex flex-wrap gap-2 pt-0.5">
              <a
                href="ms-windows-store://pdp/?productid=9NP83LWLPZ9K"
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--cta-fill)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--cta-ink)]"
              >
                <span>Mở Microsoft Store</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://www.apple.com/itunes/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)]"
              >
                <span>Tải iTunes</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--border-strong)] px-3 py-2.5 text-[12px] text-[var(--ink-muted)]">
            <Usb className="h-4 w-4 shrink-0 opacity-70" />
            <span>Đang chờ cắm cáp USB iPhone/iPad... (tự động nhận ngay khi cắm và mở khóa)</span>
          </div>
        )}
      </div>

      {/* Step 2: GravityHub.ipa Package */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
            <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
              2
            </span>
            <span className="truncate">Gói GravityHub.ipa</span>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".ipa"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUploadIpa(f);
              e.target.value = '';
            }}
          />
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-45"
            >
              <Upload className="h-3 w-3 shrink-0" />
              <span>{ipa ? 'Đổi file' : 'Chọn .ipa'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleFetchGithub()}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-45"
            >
              {busyAction === 'github' ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              ) : (
                <Download className="h-3 w-3 shrink-0" />
              )}
              <span>Tải mới nhất</span>
            </button>
          </div>
        </div>

        {ipa ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 text-[12px]">
            <div className="flex min-w-0 items-center gap-2">
              <Package className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
              <span className="truncate font-medium text-[var(--ink-primary)]">{ipa.fileName}</span>
            </div>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
              {formatFileSize(ipa.sizeBytes)}
            </span>
          </div>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
            Bấm <strong className="text-[var(--ink-secondary)]">Tải mới nhất</strong> để tự lấy bản build từ GitHub Actions hoặc chọn file <code className="font-mono">.ipa</code> trên máy.
          </p>
        )}
      </div>

      {/* Step 3: Apple ID Sign-In & One-Click Install */}
      <form
        onSubmit={handleStartInstall}
        className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5"
      >
        <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
            3
          </span>
          <span>Đăng nhập Apple ID để ký &amp; cài lên máy</span>
        </div>

        <input
          type="email"
          autoComplete="username"
          value={appleId}
          onChange={(e) => setAppleId(e.target.value)}
          disabled={isJobRunning}
          placeholder="Email Apple ID (ví dụ: ban@icloud.com)"
          className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)] disabled:opacity-50"
        />

        <div className="relative">
          <input
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isJobRunning}
            placeholder="Mật khẩu Apple ID"
            className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 pr-9 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)] disabled:opacity-50"
          />
          <button
            type="button"
            tabIndex={-1}
            onClick={() => setShowPassword((v) => !v)}
            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
          >
            {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
        </div>

        <div className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--ink-muted)]">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
          <span>
            Gửi thẳng tới Apple để ký ứng dụng lên thiết bị của bạn; mật khẩu không bao giờ lưu trên đĩa.
          </span>
        </div>

        {localError && <p className="text-[11.5px] text-[var(--status-error)]">{localError}</p>}

        <button
          type="submit"
          disabled={!canSubmitInstall}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-40"
        >
          {busyAction === 'start' || isJobRunning ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Đang cài đặt...</span>
            </>
          ) : (
            <span>
              {isUpdatingExisting
                ? 'Cập nhật / Gia hạn GravityHub trên iPhone'
                : 'Cài GravityHub lên iPhone'}
            </span>
          )}
        </button>
      </form>
    </div>
  );
}
