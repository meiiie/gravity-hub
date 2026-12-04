import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Globe,
  Loader2,
  QrCode,
  RefreshCw,
  Smartphone,
  Usb,
  Wifi,
  X,
} from 'lucide-react';
import { api, type PairInfoResponse } from '../api';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import { IosInstallerPanel } from './IosInstallerPanel';
import { NativeDialog } from './NativeDialog';
import { QrCodeSvg } from './QrCodeSvg';

type CloudPairInfo = {
  code: string;
  verificationUrl: string;
  relayUrl: string;
  status: 'pending' | 'approved' | 'expired' | 'error';
  deviceId: string | null;
  deviceName: string | null;
  error: string | null;
  expiresAtMs: number;
};

export function MobilePairModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { locale, m } = useI18n();
  const [tab, setTab] = useState<'qr' | 'install'>('install');
  const [qrMode, setQrMode] = useState<'cloud' | 'direct'>('cloud');
  const [info, setInfo] = useState<PairInfoResponse | null>(null);
  const [originInput, setOriginInput] = useState(() => window.location.origin);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

  // Cloud QR live pairing state
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudDeviceName, setCloudDeviceName] = useState<string | null>(null);
  const [cloudPairing, setCloudPairing] = useState<CloudPairInfo | null>(null);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  const startCloudPairQr = useCallback(async () => {
    setCloudError(null);
    setCloudLoading(true);
    try {
      const res = await api.cloudStartPairQr();
      setCloudPairing(res.pairing);
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? err.message
          : locale === 'vi'
            ? 'Không tạo được mã QR Cloud.'
            : 'Could not create Cloud QR code.'
      );
    } finally {
      setCloudLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setOriginInput(window.location.origin);
    api
      .pairInfo()
      .then((res) => {
        if (!active) return;
        setInfo(res);
        const curIsLocal =
          window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
        if (res.publicOrigin) {
          setOriginInput(res.publicOrigin);
        } else if (curIsLocal && res.lanOrigin && !res.isLoopbackOnly) {
          setOriginInput(res.lanOrigin);
        }
      })
      .catch(() => undefined);

    api
      .cloudStatus()
      .then((st) => {
        if (!active) return;
        setCloudConnected(st.connected);
        setCloudDeviceName(st.deviceName);
        if (st.pairing) {
          setCloudPairing(st.pairing);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [open]);

  // Auto-generate Cloud QR when switching to QR -> Cloud tab if not yet connected or no active pending QR
  useEffect(() => {
    if (!open || tab !== 'qr' || qrMode !== 'cloud') return;
    if (!cloudConnected && !cloudPairing && !cloudLoading && !cloudError) {
      void startCloudPairQr();
    }
  }, [open, tab, qrMode, cloudConnected, cloudPairing, cloudLoading, cloudError, startCloudPairQr]);

  // Poll cloud pairing approval status every 1.5s while pending
  useEffect(() => {
    if (!open || tab !== 'qr' || qrMode !== 'cloud' || cloudPairing?.status !== 'pending') return;
    const timer = window.setInterval(() => {
      void api
        .cloudStatus()
        .then((st) => {
          setCloudConnected(st.connected);
          setCloudDeviceName(st.deviceName);
          if (st.pairing) setCloudPairing(st.pairing);
        })
        .catch(() => undefined);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [open, tab, qrMode, cloudPairing?.status]);

  if (!open) return null;

  const cleanOrigin = originInput.trim().replace(/\/+$/, '') || window.location.origin;
  const token = info?.token ?? null;
  const pairUrl = token ? `${cleanOrigin}/#token=${token}` : cleanOrigin;
  const isLocalhostOrigin = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(cleanOrigin);
  const isHttpsOrigin = cleanOrigin.startsWith('https://');
  const tunnelCmd = `cloudflared tunnel --url http://127.0.0.1:${window.location.port || '7420'}`;

  const copyText = (text: string, setter: (v: boolean) => void) => {
    void copyTextUniversal(text).then((ok) => {
      if (!ok) return;
      setter(true);
      window.setTimeout(() => setter(false), 1500);
    });
  };

  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      ariaLabel={m.mobilePair.dialogAria}
      align="bottom-sheet"
      panelClassName="gh-scroll-hints w-full sm:w-[460px] sm:max-w-[calc(100vw-2rem)] max-h-[92dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-modal)] space-y-4"
    >
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Smartphone className="h-4 w-4 text-[var(--ink-secondary)]" />
          <h2 className="text-[14.5px] font-semibold text-[var(--ink-primary)]">
            {m.mobilePair.title}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={m.common.close}
          className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        role="tablist"
        aria-label={m.mobilePair.title}
        className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1 text-[12px]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'install'}
          data-mobile-tab="install"
          onClick={() => setTab('install')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
            tab === 'install'
              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
          }`}
        >
          <Usb className="h-3.5 w-3.5" />
          <span>{m.mobilePair.tabUsb}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'qr'}
          data-mobile-tab="qr"
          onClick={() => setTab('qr')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-1.5 font-medium transition ${
            tab === 'qr'
              ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
              : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
          }`}
        >
          <QrCode className="h-3.5 w-3.5" />
          <span>{m.mobilePair.tabQr}</span>
        </button>
      </div>

      {tab === 'install' ? (
        <IosInstallerPanel
          active={open && tab === 'install'}
          pairUrl={token ? pairUrl : null}
          onSwitchToQr={() => setTab('qr')}
        />
      ) : (
        <div className="space-y-3.5">
          {/* Cloud QR (Recommended, 4G/Anywhere) vs Direct LAN/Tunnel QR */}
          <div
            role="tablist"
            aria-label={locale === 'vi' ? 'Chế độ ghép mã QR' : 'QR pairing mode'}
            className="inline-flex w-full items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5 text-[11.5px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={qrMode === 'cloud'}
              data-qr-mode="cloud"
              onClick={() => setQrMode('cloud')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition ${
                qrMode === 'cloud'
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
              }`}
            >
              <Cloud className="h-3.5 w-3.5" />
              <span>{locale === 'vi' ? 'Cloud QR (4G / Đa máy)' : 'Cloud QR (Anywhere)'}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={qrMode === 'direct'}
              data-qr-mode="direct"
              onClick={() => setQrMode('direct')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 font-medium transition ${
                qrMode === 'direct'
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]'
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>{locale === 'vi' ? 'Trực tiếp (LAN / Tunnel)' : 'Direct (LAN / Tunnel)'}</span>
            </button>
          </div>

          {qrMode === 'cloud' ? (
            <div className="space-y-3" data-cloud-qr-panel>
              {cloudPairing?.status === 'approved' ? (
                <div className="flex flex-col items-center gap-2.5 rounded-xl border border-[var(--status-success)]/35 bg-[var(--status-success)]/10 px-4 py-5 text-center">
                  <CheckCircle2 className="h-9 w-9 text-[var(--status-success)]" />
                  <div className="text-[13.5px] font-semibold text-[var(--ink-primary)]">
                    {locale === 'vi'
                      ? `Đã ghép máy "${cloudPairing.deviceName || cloudDeviceName || 'PC'}" vào NekoHub Cloud!`
                      : `Paired "${cloudPairing.deviceName || cloudDeviceName || 'PC'}" to NekoHub Cloud!`}
                  </div>
                  <p className="m-0 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                    {locale === 'vi'
                      ? 'Máy tính đang tự kết nối trực tuyến — mở app NekoHub trên iPhone là thấy ngay.'
                      : 'This computer is connecting online — it will appear in your NekoHub iPhone app immediately.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => void startCloudPairQr()}
                    className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>{locale === 'vi' ? 'Tạo mã QR mới (đổi tài khoản)' : 'Generate new QR'}</span>
                  </button>
                </div>
              ) : cloudConnected && !cloudPairing ? (
                <div className="space-y-3 rounded-xl border border-[var(--status-success)]/30 bg-[var(--status-success)]/10 p-4">
                  <div className="flex items-center gap-2 text-[13px] font-semibold text-[var(--ink-primary)]">
                    <CheckCircle2 className="h-4 w-4 text-[var(--status-success)] shrink-0" />
                    <span>
                      {locale === 'vi'
                        ? `Máy này đã nối NekoHub Cloud (${cloudDeviceName || 'PC'})`
                        : `Connected to NekoHub Cloud (${cloudDeviceName || 'PC'})`}
                    </span>
                  </div>
                  <p className="m-0 text-[11.5px] leading-relaxed text-[var(--ink-secondary)]">
                    {locale === 'vi'
                      ? 'Chỉ cần đăng nhập đúng tài khoản Cloud trên app NekoHub iPhone là thấy máy này ngay. Hoặc bấm bên dưới để tạo mã QR ghép sang tài khoản Cloud khác:'
                      : 'Sign in with the same Cloud account on the NekoHub iPhone app to access this computer. Or show a QR code to link it to another account:'}
                  </p>
                  <button
                    type="button"
                    disabled={cloudLoading}
                    onClick={() => void startCloudPairQr()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12px] font-semibold text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                  >
                    {cloudLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <QrCode className="h-3.5 w-3.5" />}
                    <span>{locale === 'vi' ? 'Hiện mã QR ghép tài khoản Cloud' : 'Show Cloud pairing QR'}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-4 px-3.5">
                  {cloudError && (
                    <div
                      role="alert"
                      className="w-full rounded-lg border border-[var(--status-error)]/30 bg-[var(--status-error-bg)] px-3 py-2 text-[11.5px] text-[var(--status-error)]"
                    >
                      {cloudError}
                    </div>
                  )}

                  {cloudPairing?.verificationUrl ? (
                    <QrCodeSvg
                      value={cloudPairing.verificationUrl}
                      className="h-48 w-48 rounded-xl bg-white p-2.5"
                    />
                  ) : (
                    <div className="flex h-48 w-48 items-center justify-center rounded-xl bg-[var(--bg-hover)]">
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
                    </div>
                  )}

                  <div className="text-center space-y-1">
                    <div className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--ink-primary)]">
                      {cloudPairing?.status === 'expired' ? (
                        <span className="text-[var(--status-error)]">
                          {locale === 'vi' ? 'Mã QR đã hết hạn' : 'QR code expired'}
                        </span>
                      ) : (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--link)]" />
                          <span>
                            {locale === 'vi'
                              ? 'Đang chờ iPhone quét mã QR…'
                              : 'Waiting for your iPhone to scan…'}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="m-0 text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
                      {locale === 'vi'
                        ? 'Mở app NekoHub trên iPhone → bấm Quét mã QR để thêm máy tính (hoặc dùng Camera iPhone).'
                        : 'Open NekoHub on iPhone → tap Scan QR to add computer (or use iPhone Camera).'}
                    </p>
                  </div>

                  {cloudPairing?.code && (
                    <div className="flex items-center gap-2 pt-0.5">
                      <span className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-[12px] font-semibold tracking-wider text-[var(--ink-secondary)]">
                        {cloudPairing.code}
                      </span>
                      <button
                        type="button"
                        disabled={cloudLoading}
                        onClick={() => void startCloudPairQr()}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[11.5px] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)] disabled:opacity-45"
                      >
                        <RefreshCw className={`h-3 w-3 ${cloudLoading ? 'animate-spin' : ''}`} />
                        <span>{locale === 'vi' ? 'Tạo lại' : 'Refresh'}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {(info?.publicOrigin || info?.lanOrigin) && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {info.publicOrigin && (
                    <button
                      type="button"
                      onClick={() => setOriginInput(info.publicOrigin!)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition ${
                        cleanOrigin === info.publicOrigin
                          ? 'border-[var(--border-focus)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <Globe className="h-3 w-3 text-[var(--status-success)]" />
                      <span>{m.mobilePair.httpsChip}</span>
                    </button>
                  )}
                  {info.lanOrigin && (
                    <button
                      type="button"
                      onClick={() => setOriginInput(info.lanOrigin!)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition ${
                        cleanOrigin === info.lanOrigin
                          ? 'border-[var(--border-focus)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                          : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <Wifi className="h-3 w-3" />
                      <span>{m.mobilePair.lanChip(info.lanOrigin.replace(/^https?:\/\//, ''))}</span>
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-col items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-4 px-3">
                {token ? (
                  <QrCodeSvg value={pairUrl} className="h-44 w-44 rounded-xl bg-white p-2.5" />
                ) : (
                  <div className="h-44 w-44 rounded-xl bg-[var(--bg-hover)] animate-pulse" />
                )}
                <button
                  type="button"
                  disabled={!token}
                  onClick={() => copyText(pairUrl, setCopiedUrl)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-40"
                >
                  {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedUrl ? m.common.copiedLink : m.mobilePair.copyPairLink}</span>
                </button>
                <p className="text-center text-[11px] leading-relaxed text-[var(--ink-muted)]">
                  {isHttpsOrigin ? m.mobilePair.qrHintHttps : m.mobilePair.qrHintLan}
                </p>
              </div>

              {isLocalhostOrigin && (
                <div className="flex items-start gap-2 rounded-lg border border-[var(--status-approval)]/35 bg-[var(--status-approval-bg)] px-3 py-2 text-[11.5px] text-[var(--status-approval-ink)]">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-approval)]" />
                  <span>
                    {m.mobilePair.localhostWarnBefore}{' '}
                    <code className="font-mono">127.0.0.1</code>{' '}
                    {m.mobilePair.localhostWarnMid}{' '}
                    <code className="font-mono">cloudflared</code>
                    {m.mobilePair.localhostWarnAfter}
                  </span>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="pair-origin-input"
                  className="block text-[11.5px] font-medium text-[var(--ink-secondary)]"
                >
                  {m.mobilePair.originLabel}
                </label>
                <input
                  id="pair-origin-input"
                  name="origin"
                  type="url"
                  spellCheck={false}
                  autoCapitalize="none"
                  enterKeyHint="done"
                  value={originInput}
                  onChange={(e) => setOriginInput(e.target.value)}
                  placeholder="https://example.trycloudflare.com"
                  className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 font-mono text-[16px] sm:text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px] text-[var(--ink-muted)]">
                  <span>{m.mobilePair.tunnelLabel}</span>
                  <button
                    type="button"
                    onClick={() => copyText(tunnelCmd, setCopiedCmd)}
                    className="inline-flex items-center gap-1 text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                  >
                    {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedCmd ? m.common.copied : m.mobilePair.copyCmd}</span>
                  </button>
                </div>
                <pre className="m-0 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 font-mono text-[11.5px] text-[var(--ink-secondary)]">
                  {tunnelCmd}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </NativeDialog>
  );
}
