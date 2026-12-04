import { useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronRight,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../i18n';
import { BrandMark } from './BrandMark';

function extractPairingToken(raw: string): string {
  const trimmed = raw.trim();
  const match = /(?:[?#&]token=)([a-fA-F0-9]{16,})/.exec(trimmed);
  return match ? match[1] : trimmed;
}

export function ConnectingScreen() {
  const { m } = useI18n();
  return (
    <div className="flex h-dvh flex-col items-center justify-center gap-3.5 bg-[var(--bg-canvas)] text-[13px] text-[var(--ink-muted)]">
      <BrandMark size={48} pose="tilt" />
      <div className="inline-flex items-center gap-2">
        <Loader2 className="h-3.5 w-3.5 animate-spin opacity-75" />
        <span>{m.pairing.connecting}</span>
      </div>
    </div>
  );
}

export function PairingGate({ onAuthenticated }: { onAuthenticated: () => void }) {
  const { locale, setLocale, m } = useI18n();
  const [tokenInput, setTokenInput] = useState('');
  const [showToken, setShowToken] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const submitToken = async (rawValue: string) => {
    const cleaned = extractPairingToken(rawValue);
    if (!cleaned || submitting) return;
    setAuthError(null);
    setSubmitting(true);
    try {
      await api.pair(cleaned);
      setTokenInput('');
      onAuthenticated();
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      const friendly =
        !rawMsg || rawMsg === 'UNAUTHORIZED' || /^HTTP 40[13]$/.test(rawMsg)
          ? m.pairing.invalidToken
          : rawMsg;
      setAuthError(friendly);
      inputRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitToken(tokenInput);
  };

  const handlePasteFromClipboard = async () => {
    if (submitting) return;
    setAuthError(null);
    try {
      const text = (await navigator.clipboard?.readText()) ?? '';
      const trimmed = text.trim();
      if (!trimmed) {
        setAuthError(m.pairing.clipboardEmpty);
        inputRef.current?.focus();
        return;
      }
      setTokenInput(trimmed);
      await submitToken(trimmed);
    } catch {
      setAuthError(m.pairing.clipboardEmpty);
      inputRef.current?.focus();
    }
  };

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4">
      <div
        role="group"
        aria-label={m.settings.general.languageLabel}
        className="absolute right-4 top-[max(1rem,env(safe-area-inset-top))] inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5 text-[11px]"
      >
        {(['vi', 'en'] as const).map((code) => (
          <button
            key={code}
            type="button"
            aria-pressed={locale === code}
            onClick={() => setLocale(code)}
            className={`rounded-md px-2 py-1 font-medium uppercase transition ${
              locale === code
                ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
            }`}
          >
            {code}
          </button>
        ))}
      </div>

      <main className="w-full max-w-sm space-y-3">
        <form
          onSubmit={handleSubmit}
          aria-labelledby="pairing-heading"
          className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-modal)] space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
              <BrandMark size={26} subtle />
            </div>
            <div className="min-w-0">
              <h1
                id="pairing-heading"
                className="text-[16px] font-semibold tracking-tight text-[var(--ink-primary)]"
              >
                NekoHub
              </h1>
              <p className="text-[12px] leading-snug text-[var(--ink-muted)]">
                {m.pairing.subtitle}
              </p>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="pairing-token"
                className="text-[12px] font-medium text-[var(--ink-secondary)]"
              >
                {m.pairing.tokenLabel}
              </label>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handlePasteFromClipboard()}
                title={m.pairing.pasteTitle}
                className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--link)] hover:bg-[var(--bg-hover)] disabled:opacity-45"
              >
                <ClipboardPaste className="h-3 w-3" />
                <span>{m.pairing.pasteBtn}</span>
              </button>
            </div>

            <div className="relative">
              <input
                ref={inputRef}
                id="pairing-token"
                name="password"
                type={showToken ? 'text' : 'password'}
                value={tokenInput}
                onChange={(e) => {
                  setTokenInput(e.target.value);
                  if (authError) setAuthError(null);
                }}
                onPaste={(e) => {
                  const pasted = e.clipboardData.getData('text');
                  if (/(?:[?#&]token=)([a-fA-F0-9]{16,})/.test(pasted.trim())) {
                    e.preventDefault();
                    setTokenInput(pasted);
                    void submitToken(pasted);
                  }
                }}
                placeholder={m.pairing.placeholder}
                autoFocus
                required
                spellCheck={false}
                autoCapitalize="none"
                autoComplete="current-password"
                enterKeyHint="done"
                aria-invalid={Boolean(authError) || undefined}
                aria-describedby={authError ? 'pairing-error' : undefined}
                className={`w-full min-h-[44px] rounded-xl border bg-[var(--bg-canvas)] px-3.5 py-2.5 pr-10 text-[16px] sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none transition ${
                  authError
                    ? 'border-[var(--status-error)] focus:border-[var(--status-error)]'
                    : 'border-[var(--border-strong)] focus:border-[var(--border-focus)]'
                } ${tokenInput ? 'font-mono' : ''}`}
              />
              <button
                type="button"
                onClick={() => {
                  setShowToken((v) => !v);
                  inputRef.current?.focus();
                }}
                aria-pressed={showToken}
                aria-label={showToken ? m.pairing.hideToken : m.pairing.showToken}
                title={showToken ? m.pairing.hideToken : m.pairing.showToken}
                className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                {showToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {authError && (
            <div
              id="pairing-error"
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-[var(--status-error)]/30 bg-[var(--status-error-bg)] px-3 py-2 text-[12px] leading-snug text-[var(--status-error)]"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !tokenInput.trim()}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13.5px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-50"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            <span>{submitting ? m.pairing.verifying : m.pairing.connect}</span>
          </button>

          <details className="group border-t border-[var(--border-subtle)] pt-3 text-[12px] text-[var(--ink-muted)]">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 select-none font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]">
              <ChevronRight className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
              <span>{m.pairing.helpSummary}</span>
            </summary>
            <div className="mt-2.5 space-y-2 text-[11.5px] leading-relaxed text-[var(--ink-muted)]">
              <p className="m-0">{m.pairing.helpStep1}</p>
              <p className="m-0">{m.pairing.helpStep2}</p>
              <a
                href="https://nekohub.holilihu.online"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-[var(--link)] hover:underline"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{m.pairing.openCloudPortal}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </details>
        </form>
      </main>
    </div>
  );
}
