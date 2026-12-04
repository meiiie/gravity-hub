import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Circle,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  Package,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Upload,
  Usb,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api, type IosInstallJobSnapshot, type IosInstallerStatusResponse } from '../api';
import { useI18n, type Messages } from '../i18n';
import { QrCodeSvg } from './QrCodeSvg';

const SAVED_EMAIL_KEY = 'gh_ios_apple_id_email';
const FREE_SIGN_WINDOW_DAYS = 7;

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function computeSigningDaysRemaining(lastSignedAt: string | null): number | null {
  if (!lastSignedAt) return null;
  const ts = Date.parse(lastSignedAt);
  if (!Number.isFinite(ts)) return null;
  const elapsedDays = Math.max(0, (Date.now() - ts) / (1000 * 60 * 60 * 24));
  return Math.min(FREE_SIGN_WINDOW_DAYS, Math.ceil(FREE_SIGN_WINDOW_DAYS - elapsedDays));
}

function resolveLocalizedJobError(
  job: IosInstallJobSnapshot,
  t: Messages['iosInstaller']
): { summary: string; hint: string | null; isPasswordError: boolean } {
  switch (job.errorCode) {
    case 'wrong_password':
      return { summary: t.errWrongPassword, hint: t.errWrongPasswordHint, isPasswordError: true };
    case 'saved_password_invalid':
      return {
        summary: t.errSavedPasswordInvalid,
        hint: t.errSavedPasswordInvalidHint,
        isPasswordError: true,
      };
    case 'saved_password_missing':
      return {
        summary: t.errSavedPasswordMissing,
        hint: t.errSavedPasswordMissingHint,
        isPasswordError: true,
      };
    case 'account_locked':
      return { summary: t.errAccountLocked, hint: t.errAccountLockedHint, isPasswordError: false };
    case 'rate_limited':
      return { summary: t.errRateLimited, hint: t.errRateLimitedHint, isPasswordError: false };
    case 'two_factor_invalid':
      return {
        summary: t.errTwoFactorInvalid,
        hint: t.errTwoFactorInvalidHint,
        isPasswordError: false,
      };
    case 'apple_terms_required':
      return { summary: t.errAppleTerms, hint: t.errAppleTermsHint, isPasswordError: false };
    case 'max_apps_limit':
      return { summary: t.errMaxApps, hint: t.errMaxAppsHint, isPasswordError: false };
    case 'max_app_ids_limit':
      return { summary: t.errMaxAppIds, hint: t.errMaxAppIdsHint, isPasswordError: false };
    case 'max_certs_limit':
      return { summary: t.errMaxCerts, hint: t.errMaxCertsHint, isPasswordError: false };
    case 'developer_mode_off':
      return { summary: t.errDevModeOff, hint: t.errDevModeOffHint, isPasswordError: false };
    case 'device_untrusted':
      return {
        summary: t.errDeviceUntrusted,
        hint: t.errDeviceUntrustedHint,
        isPasswordError: false,
      };
    case 'device_disconnected':
      return {
        summary: t.errDeviceDisconnected,
        hint: t.errDeviceDisconnectedHint,
        isPasswordError: false,
      };
    case 'network_error':
      return { summary: t.errNetwork, hint: t.errNetworkHint, isPasswordError: false };
    case 'cancelled':
      return { summary: t.errCancelled, hint: null, isPasswordError: false };
    case 'unknown':
      return { summary: t.errUnknown, hint: t.errUnknownHint, isPasswordError: false };
    default:
      return {
        summary: job.error || t.errUnknown,
        hint: job.errorHint ?? null,
        isPasswordError: false,
      };
  }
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
  const { m } = useI18n();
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
  const [rememberAccount, setRememberAccount] = useState(true);
  const [editingAccount, setEditingAccount] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devModeNotice, setDevModeNotice] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<
    'upload' | 'github' | 'start' | 'login' | 'logout' | '2fa' | 'devmode' | null
  >(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);

  const pollStatus = useCallback(async () => {
    try {
      const next = await api.iosStatus();
      setStatus(next);
      setSelectedUdid((cur) => {
        if (cur && next.devices.some((d) => d.udid === cur)) return cur;
        const usbFirst = next.devices.find((d) => d.connectionType === 'usb');
        return usbFirst?.udid ?? next.devices[0]?.udid ?? '';
      });
      if (next.savedAccount?.email) {
        setAppleId((cur) => cur || next.savedAccount!.email);
      }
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

  // Exit edit-account mode once a login or install completes with a saved account
  useEffect(() => {
    if (status?.job.phase === 'done' && status.savedAccount) {
      setEditingAccount(false);
    }
  }, [status?.job.phase, status?.savedAccount]);

  const handleUploadIpa = async (file: File) => {
    setLocalError(null);
    setBusyAction('upload');
    try {
      await api.iosUploadIpa(file);
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : m.iosInstaller.uploadError);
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
      setLocalError(err instanceof Error ? err.message : m.iosInstaller.fetchGithubError);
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
      setLocalError(err instanceof Error ? err.message : m.iosInstaller.devModeError);
    } finally {
      setBusyAction(null);
    }
  };

  const handleStartWithSavedAccount = async () => {
    if (!selectedUdid || !status?.savedAccount) return;
    setLocalError(null);
    setDevModeNotice(null);
    setBusyAction('start');
    try {
      await api.iosInstallStart({
        udid: selectedUdid,
        useSavedAccount: true,
        ipaPath: status.ipa?.path,
      });
      await pollStatus();
    } catch (err) {
      const msg = err instanceof Error ? err.message : m.iosInstaller.startError;
      setLocalError(msg);
      if (msg.toLowerCase().includes('mật khẩu') || msg.toLowerCase().includes('password')) {
        setAppleId(status.savedAccount.email);
        setEditingAccount(true);
        window.setTimeout(() => passwordInputRef.current?.focus(), 60);
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = appleId.trim();
    if (!trimmedEmail || !password) return;
    setLocalError(null);
    setDevModeNotice(null);

    const canDirectInstall = Boolean(selectedUdid);
    setBusyAction(canDirectInstall ? 'start' : 'login');
    try {
      try {
        window.localStorage.setItem(SAVED_EMAIL_KEY, trimmedEmail);
      } catch {
        // ignore storage errors
      }
      if (canDirectInstall) {
        await api.iosInstallStart({
          udid: selectedUdid,
          appleId: trimmedEmail,
          password,
          useSavedAccount: false,
          rememberAccount,
          ipaPath: status?.ipa?.path,
        });
      } else {
        await api.iosAccountLogin({
          appleId: trimmedEmail,
          password,
        });
      }
      setPassword('');
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : m.iosInstaller.startError);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOutAccount = async () => {
    setLocalError(null);
    setBusyAction('logout');
    try {
      await api.iosAccountLogout();
      setEditingAccount(false);
      setPassword('');
      await pollStatus();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : m.iosInstaller.signOutError);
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
      setLocalError(err instanceof Error ? err.message : m.iosInstaller.twoFactorError);
    } finally {
      setBusyAction(null);
    }
  };

  const handleReset = async (focusPassword = false) => {
    setLocalError(null);
    setOtpCode('');
    await api.iosInstallReset().catch(() => undefined);
    await pollStatus();
    if (focusPassword) {
      if (status?.savedAccount) {
        setAppleId(status.savedAccount.email);
        setEditingAccount(true);
      }
      window.setTimeout(() => passwordInputRef.current?.focus(), 60);
    }
  };

  const devices = status?.devices ?? [];
  const chosenDevice = devices.find((d) => d.udid === selectedUdid) ?? devices[0] ?? null;
  const ipa = status?.ipa ?? null;
  const job = status?.job;
  const savedAccount = status?.savedAccount ?? null;
  const usingSavedCard = Boolean(savedAccount) && !editingAccount;
  const isUpdatingExisting = Boolean(chosenDevice?.installedVersion);
  const canDirectInstall = Boolean(chosenDevice);
  const canSubmitForm =
    appleId.trim().length > 3 && password.length > 0 && !isJobRunning && busyAction === null;
  const canSubmitSavedInstall = canDirectInstall && !isJobRunning && busyAction === null;

  const signingDaysLeft = computeSigningDaysRemaining(savedAccount?.lastSignedAt ?? null);
  const resolvedError =
    job && job.phase === 'error' ? resolveLocalizedJobError(job, m.iosInstaller) : null;

  return (
    <div className="space-y-3.5" data-ios-installer>
      {/* Active Progress / 2FA / Clean Error / Done Card */}
      {job && job.phase !== 'idle' && (
        <div
          data-ios-job-phase={job.phase}
          data-ios-error-code={job.errorCode ?? undefined}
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
              <span>
                {job.phase === 'error'
                  ? job.kind === 'login'
                    ? m.iosInstaller.errorTitleLogin
                    : m.iosInstaller.errorTitleInstall
                  : job.message || m.iosInstaller.processing}
              </span>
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
                              ? 'font-medium text-[var(--status-error)]'
                              : 'text-[var(--ink-muted)] opacity-75'
                      }
                    >
                      {st.label}
                    </span>
                  </div>
                  {st.detail && (
                    <span
                      className={`max-w-[165px] truncate text-[10.5px] ${
                        st.status === 'error'
                          ? 'font-medium text-[var(--status-error)]'
                          : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {st.detail}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}

          {job.phase === 'waiting_2fa' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (otpCode.length === 6 && busyAction !== '2fa') {
                  void handleTwoFactor('submit');
                }
              }}
              className="space-y-2.5 border-t border-[var(--border-subtle)] pt-2.5"
            >
              <label
                htmlFor="ios-2fa-otp"
                className="block text-[11.5px] font-medium text-[var(--ink-secondary)]"
              >
                {m.iosInstaller.otpLabel}
              </label>
              {job.twoFactor?.lastError && (
                <p role="alert" className="text-[11.5px] text-[var(--status-error)]">
                  {job.twoFactor.lastError}
                </p>
              )}
              <div className="flex items-center gap-2">
                <input
                  id="ios-2fa-otp"
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="\d{6}"
                  maxLength={6}
                  enterKeyHint="done"
                  required
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder={m.iosInstaller.otpPlaceholder}
                  className="w-full min-h-[44px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-center font-mono text-[16px] tracking-[0.28em] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
                />
                <button
                  type="submit"
                  disabled={otpCode.length < 6 || busyAction === '2fa'}
                  className="shrink-0 min-h-[44px] rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                >
                  {busyAction === '2fa' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    m.common.confirm
                  )}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
                <button
                  type="button"
                  onClick={() => void handleTwoFactor('resend')}
                  className="rounded-md px-2 py-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  {m.iosInstaller.resendCode}
                </button>
                <button
                  type="button"
                  onClick={() => void handleTwoFactor('send_devices')}
                  className="rounded-md px-2 py-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  {m.iosInstaller.sendTrustedDevices}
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
                  {m.common.cancel}
                </button>
              </div>
            </form>
          )}

          {job.phase === 'error' && resolvedError && (
            <div className="space-y-2.5 border-t border-[var(--status-error)]/20 pt-2.5">
              <div className="space-y-1">
                <p
                  data-ios-error-summary
                  className="m-0 text-[12.5px] font-medium leading-snug text-[var(--ink-primary)]"
                >
                  {resolvedError.summary}
                </p>
                {resolvedError.hint && (
                  <p
                    data-ios-error-hint
                    className="m-0 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]"
                  >
                    {resolvedError.hint}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleReset(resolvedError.isPasswordError)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)]"
                >
                  {resolvedError.isPasswordError ? (
                    <KeyRound className="h-3.5 w-3.5" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {resolvedError.isPasswordError
                      ? m.iosInstaller.reenterPasswordBtn
                      : m.common.retry}
                  </span>
                </button>
              </div>

              {job.errorDetail && (
                <details className="group pt-0.5 text-[11px] text-[var(--ink-muted)]">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 select-none hover:text-[var(--ink-secondary)]">
                    <ChevronRight className="h-3 w-3 transition-transform group-open:rotate-90" />
                    <span>{m.iosInstaller.technicalDetails}</span>
                  </summary>
                  <div
                    data-ios-error-detail
                    className="mt-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/75 px-2.5 py-2 font-mono text-[10.5px] leading-relaxed break-words text-[var(--ink-muted)]"
                  >
                    {job.errorDetail}
                  </div>
                </details>
              )}
            </div>
          )}

          {job.phase === 'done' && job.kind === 'login' && (
            <div className="space-y-2">
              <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                {m.iosInstaller.loginDoneTitle(savedAccount?.email || appleId)}
              </div>
              <p className="m-0 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                {m.iosInstaller.loginDoneSub}
              </p>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleReset(false)}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-1 text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  {m.common.close}
                </button>
              </div>
            </div>
          )}

          {job.phase === 'done' && job.kind !== 'login' && (
            <div className="space-y-3">
              <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                {m.iosInstaller.doneTitle(job.installedVersion ?? null, job.deviceName || 'iPhone')}
              </div>

              <ol className="m-0 list-decimal pl-4 space-y-1 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                <li>{m.iosInstaller.doneStepTrust}</li>
                {job.devmodeNeedsManualToggle && <li>{m.iosInstaller.doneStepDevMode}</li>}
                <li>{m.iosInstaller.doneStepScan}</li>
              </ol>

              {pairUrl && (
                <div className="flex items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
                  <QrCodeSvg value={pairUrl} className="h-24 w-24 shrink-0 rounded-lg bg-white p-1.5" />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="text-[12px] font-medium text-[var(--ink-primary)]">
                      {m.iosInstaller.scanQrNow}
                    </div>
                    <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
                      {m.iosInstaller.scanQrDesc}
                    </p>
                    <button
                      type="button"
                      onClick={onSwitchToQr}
                      className="text-[11.5px] font-medium text-[var(--link)] hover:underline"
                    >
                      {m.iosInstaller.enlargeQr}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleReset(false)}
                  className="rounded-lg border border-[var(--border-subtle)] px-3 py-1.5 text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  {m.iosInstaller.installAnother}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 1: USB Device Readiness Card */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
            {chosenDevice && chosenDevice.paired ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--status-success)]" aria-hidden="true" />
            ) : (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
                1
              </span>
            )}
            <span>{m.iosInstaller.step1Title}</span>
          </div>
          <button
            type="button"
            onClick={() => void pollStatus()}
            title={m.iosInstaller.rescanTitle}
            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <RefreshCw className="h-3 w-3" />
            <span>{m.iosInstaller.rescan}</span>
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
                      {chosenDevice.installedVersion
                        ? ` · ${m.iosInstaller.installedVersion(chosenDevice.installedVersion)}`
                        : ''}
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
                  {chosenDevice.paired ? m.iosInstaller.trusted : m.iosInstaller.untrusted}
                </span>
                {chosenDevice.developerMode !== null && (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 font-medium ${
                      chosenDevice.developerMode
                        ? 'bg-[var(--status-success)]/15 text-[var(--status-success)]'
                        : 'bg-[var(--status-approval-bg)] text-[var(--status-approval-ink)]'
                    }`}
                  >
                    {m.iosInstaller.devModeLabel(chosenDevice.developerMode)}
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
                    <span>{m.iosInstaller.revealDevMode}</span>
                  </button>
                )}
              </div>
            </div>

            {!chosenDevice.paired && (
              <p className="text-[11px] text-[var(--status-approval-ink)]">
                {m.iosInstaller.trustHint}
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
            <div className="font-medium">{m.iosInstaller.needDriverTitle}</div>
            <p className="m-0 opacity-90">{m.iosInstaller.needDriverDesc}</p>
            <div className="flex flex-wrap gap-2 pt-0.5">
              <a
                href="ms-windows-store://pdp/?productid=9NP83LWLPZ9K"
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--cta-fill)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--cta-ink)]"
              >
                <span>{m.iosInstaller.openMsStore}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
              <a
                href="https://www.apple.com/itunes/"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--ink-primary)]"
              >
                <span>{m.iosInstaller.downloadItunes}</span>
              </a>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-[var(--border-strong)] px-3 py-2.5 text-[12px] text-[var(--ink-muted)]">
            <Usb className="h-4 w-4 shrink-0 opacity-70" />
            <span>{m.iosInstaller.waitingUsb}</span>
          </div>
        )}
      </div>

      {/* Step 2: GravityHub.ipa Package */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
            {ipa ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--status-success)]" aria-hidden="true" />
            ) : (
              <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
                2
              </span>
            )}
            <span className="truncate">{m.iosInstaller.step2Title}</span>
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
              <span>{ipa ? m.iosInstaller.changeFile : m.iosInstaller.chooseIpa}</span>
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
              <span>{m.iosInstaller.fetchLatest}</span>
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
            {m.iosInstaller.noIpaHint}
          </p>
        )}
      </div>

      {/* Step 3: Saved Apple Account Card OR Sign-In Form */}
      {usingSavedCard && savedAccount ? (
        <div
          data-ios-saved-account
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
                3
              </span>
              <span>{m.iosInstaller.step3TitleSaved}</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isJobRunning || busyAction !== null}
                onClick={() => {
                  setAppleId(savedAccount.email);
                  setPassword('');
                  setEditingAccount(true);
                  window.setTimeout(() => passwordInputRef.current?.focus(), 60);
                }}
                className="rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)] disabled:opacity-45"
              >
                {m.iosInstaller.switchAccount}
              </button>
              <button
                type="button"
                disabled={isJobRunning || busyAction !== null}
                onClick={() => void handleSignOutAccount()}
                title={m.iosInstaller.signOut}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)] disabled:opacity-45"
              >
                {busyAction === 'logout' ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <LogOut className="h-3 w-3" />
                )}
                <span>{m.iosInstaller.signOut}</span>
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--status-success)]/15 text-[var(--status-success)]">
                  <UserCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                    {savedAccount.displayName || savedAccount.email}
                  </div>
                  {savedAccount.displayName && (
                    <div className="truncate text-[11px] text-[var(--ink-muted)]">
                      {savedAccount.email}
                    </div>
                  )}
                </div>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--status-success)]/15 px-2 py-0.5 text-[10.5px] font-medium text-[var(--status-success)]">
                <ShieldCheck className="h-3 w-3" />
                <span>{m.iosInstaller.savedAccountBadge}</span>
              </span>
            </div>

            {signingDaysLeft !== null && (
              <div className="pl-[42px] text-[10.5px] text-[var(--ink-muted)]">
                {signingDaysLeft <= 0 ? (
                  <span className="text-[var(--status-approval-ink)]">
                    {m.iosInstaller.signingExpired}
                  </span>
                ) : (
                  <span>{m.iosInstaller.signingDaysLeft(signingDaysLeft)}</span>
                )}
              </div>
            )}
          </div>

          {localError && (
            <p role="alert" className="text-[11.5px] text-[var(--status-error)]">
              {localError}
            </p>
          )}

          <button
            type="button"
            disabled={!canSubmitSavedInstall}
            onClick={() => void handleStartWithSavedAccount()}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-40"
          >
            {busyAction === 'start' || isJobRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>{m.iosInstaller.installing}</span>
              </>
            ) : (
              <span>{isUpdatingExisting ? m.iosInstaller.updateBtn : m.iosInstaller.installBtn}</span>
            )}
          </button>
        </div>
      ) : (
        <form
          onSubmit={handleFormSubmit}
          data-ios-login-form
          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--ink-primary)]">
              <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[var(--bg-hover)] font-mono text-[11px] text-[var(--ink-secondary)]">
                3
              </span>
              <span>{m.iosInstaller.step3Title}</span>
            </div>
            {savedAccount && editingAccount && (
              <button
                type="button"
                onClick={() => {
                  setEditingAccount(false);
                  setPassword('');
                  setLocalError(null);
                }}
                className="rounded-md px-2 py-0.5 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--bg-hover)]"
              >
                {m.iosInstaller.useSavedAccount}
              </button>
            )}
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ios-apple-id"
              className="block text-[11.5px] font-medium text-[var(--ink-secondary)]"
            >
              {m.iosInstaller.appleIdLabel}
            </label>
            <input
              id="ios-apple-id"
              name="email"
              type="email"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              enterKeyHint="next"
              required
              value={appleId}
              onChange={(e) => setAppleId(e.target.value)}
              disabled={isJobRunning}
              placeholder={m.iosInstaller.appleIdPlaceholder}
              className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)] disabled:opacity-50"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="ios-apple-password"
              className="block text-[11.5px] font-medium text-[var(--ink-secondary)]"
            >
              {m.iosInstaller.passwordLabel}
            </label>
            <div className="relative">
              <input
                ref={passwordInputRef}
                id="ios-apple-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                enterKeyHint="done"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isJobRunning}
                placeholder={m.iosInstaller.passwordPlaceholder}
                className="w-full min-h-[42px] rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 pr-10 text-[16px] sm:text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)] disabled:opacity-50"
              />
              <button
                type="button"
                aria-pressed={showPassword}
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? m.iosInstaller.hidePassword : m.iosInstaller.showPassword}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                {showPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/60 px-2.5 py-2 select-none">
            <input
              type="checkbox"
              checked={canDirectInstall ? rememberAccount : true}
              disabled={!canDirectInstall || isJobRunning}
              onChange={(e) => setRememberAccount(e.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-[var(--cta-fill)]"
            />
            <span className="space-y-0.5 text-[11px] leading-snug">
              <span className="block font-medium text-[var(--ink-primary)]">
                {m.iosInstaller.rememberAccount}
              </span>
              <span className="block text-[var(--ink-muted)]">
                {m.iosInstaller.rememberAccountHint}
              </span>
            </span>
          </label>

          <div className="flex items-start gap-1.5 text-[11px] leading-snug text-[var(--ink-muted)]">
            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
            <span>{m.iosInstaller.securityNote}</span>
          </div>

          {localError && (
            <p role="alert" className="text-[11.5px] text-[var(--status-error)]">
              {localError}
            </p>
          )}

          <button
            type="submit"
            disabled={!canSubmitForm}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-40"
          >
            {busyAction === 'start' || busyAction === 'login' || isJobRunning ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>
                  {canDirectInstall ? m.iosInstaller.installing : m.iosInstaller.savingAccount}
                </span>
              </>
            ) : (
              <span>
                {canDirectInstall
                  ? isUpdatingExisting
                    ? m.iosInstaller.updateBtn
                    : m.iosInstaller.installBtn
                  : m.iosInstaller.saveAccountBtn}
              </span>
            )}
          </button>
        </form>
      )}
    </div>
  );
}
