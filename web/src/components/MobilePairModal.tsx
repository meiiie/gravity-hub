import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Copy, Globe, QrCode, Smartphone, Usb, Wifi, X } from 'lucide-react';
import { api, type PairInfoResponse } from '../api';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import { IosInstallerPanel } from './IosInstallerPanel';
import { NativeDialog } from './NativeDialog';
import { QrCodeSvg } from './QrCodeSvg';

export function MobilePairModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { m } = useI18n();
  const [tab, setTab] = useState<'qr' | 'install'>('install');
  const [info, setInfo] = useState<PairInfoResponse | null>(null);
  const [originInput, setOriginInput] = useState(() => window.location.origin);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);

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
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const cleanOrigin = originInput.trim().replace(/\/+$/, '') || window.location.origin;
  const token = info?.token ?? null;
  const pairUrl = token ? `${cleanOrigin}/#token=${token}` : cleanOrigin;
  const isLocalhostOrigin =
    /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(cleanOrigin);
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
    </NativeDialog>
  );
}
