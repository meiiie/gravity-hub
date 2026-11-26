import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  Usb,
} from 'lucide-react';
import { api, type IosInstallerStatusResponse } from '../api';

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function IosInstallerPanel({
  active,
  onSwitchToQr,
}: {
  active: boolean;
  onSwitchToQr: () => void;
}) {
  const [status, setStatus] = useState<IosInstallerStatusResponse | null>(null);
  const [selectedUdid, setSelectedUdid] = useState<string>('');
  const [appleId, setAppleId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [busyAction, setBusyAction] = useState<'upload' | 'github' | 'start' | '2fa' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const pollStatus = useCallback(async () => {
    try {
      const next = await api.iosStatus();
      setStatus(next);
      setSelectedUdid((cur) => {
        if (cur && next.devices.some((d) => d.udid === cur)) return cur;
        return next.devices[0]?.udid ?? '';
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

  const handleStartInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUdid || !appleId.trim() || !password || !status?.ipa) return;
    setLocalError(null);
    setBusyAction('start');
    try {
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
  const canSubmitInstall =
    Boolean(chosenDevice) &&
    Boolean(ipa) &&
    appleId.trim().length > 3 &&
    password.length > 0 &&
    !isJobRunning &&
    busyAction === null;

  return (
    <div className="space-y-3.5" data-ios-installer>
      {/* Active Job / 2FA / Done panel */}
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

          {job.phase === 'waiting_2fa' && (
            <div className="space-y-2.5 pt-1">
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
              <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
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
            <div className="space-y-2">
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
            <div className="space-y-2.5">
              <ol className="m-0 list-decimal pl-4 space-y-1 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                <li>
                  Trên iPhone: <strong className="text-[var(--ink-primary)]">Cài đặt → Cài đặt chung → Quản lý VPN &amp; Thiết bị</strong> → chọn Apple ID của bạn → bấm <strong className="text-[var(--ink-primary)]">Tin cậy</strong>.
                </li>
                <li>
                  Nếu iPhone báo cần chế độ nhà phát triển: <strong className="text-[var(--ink-primary)]">Cài đặt → Quyền riêng tư &amp; Bảo mật → Chế độ nhà phát triển</strong>.
                </li>
              </ol>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onSwitchToQr}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                >
                  <span>Mở mã QR để ghép nối ngay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleReset()}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-2 text-[12px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  Cài lại
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 1: USB Device Detection */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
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
          <div className="space-y-1.5">
            {devices.length > 1 ? (
              <select
                value={selectedUdid}
                onChange={(e) => setSelectedUdid(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12.5px] text-[var(--ink-primary)] outline-none"
              >
                {devices.map((d) => (
                  <option key={d.udid} value={d.udid}>
                    {d.name} {d.iosVersion ? `· iOS ${d.iosVersion}` : ''} ({d.connectionType.toUpperCase()})
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--status-success)]/30 bg-[var(--status-success)]/10 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Smartphone className="h-4 w-4 shrink-0 text-[var(--status-success)]" />
                  <div className="min-w-0">
                    <div className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                      {chosenDevice.name}
                    </div>
                    <div className="font-mono text-[10.5px] text-[var(--ink-muted)]">
                      {chosenDevice.iosVersion ? `iOS ${chosenDevice.iosVersion} · ` : ''}
                      {chosenDevice.connectionType.toUpperCase()}
                      {chosenDevice.paired ? ' · Đã tin cậy' : ' · Chưa bấm Tin cậy'}
                    </div>
                  </div>
                </div>
                <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-success)]" />
              </div>
            )}
            {!chosenDevice.paired && (
              <p className="text-[11px] text-[var(--status-approval-ink)]">
                Hãy mở khóa iPhone và bấm <strong>Tin cậy máy tính này</strong> trước khi cài.
              </p>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--border-strong)] px-3 py-2.5 text-[12px] text-[var(--ink-muted)]">
            <Usb className="h-4 w-4 shrink-0 opacity-70" />
            <span>
              {status && !status.usbmuxdAvailable
                ? 'Chưa phát hiện Apple Devices driver (usbmuxd). Hãy cài ứng dụng Apple Devices từ Microsoft Store rồi cắm cáp iPhone.'
                : 'Đang chờ cắm cáp USB iPhone/iPad... (tự động nhận ngay khi cắm)'}
            </span>
          </div>
        )}
      </div>

      {/* Step 2: GravityHub.ipa Package */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
              2
            </span>
            <span>Gói ứng dụng GravityHub.ipa</span>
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
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-45"
            >
              <Upload className="h-3 w-3" />
              <span>{ipa ? 'Đổi file' : 'Chọn .ipa'}</span>
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleFetchGithub()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-45"
            >
              {busyAction === 'github' ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Download className="h-3 w-3" />
              )}
              <span>Tải từ GitHub</span>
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
            Chưa có sẵn <code className="font-mono">GravityHub.ipa</code> trên máy. Bấm{' '}
            <strong className="text-[var(--ink-secondary)]">Tải từ GitHub</strong> (sau khi chạy workflow{' '}
            <code className="font-mono">ios-ipa.yml</code>) hoặc chọn file <code className="font-mono">.ipa</code> thủ công.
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
            Gửi trực tiếp tới máy chủ Apple để ký ứng dụng cho thiết bị của bạn; mật khẩu không bao giờ lưu trên đĩa.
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
            <span>Cài GravityHub lên iPhone</span>
          )}
        </button>
      </form>
    </div>
  );
}
