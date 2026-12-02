import { useState } from 'react';
import { Loader2 } from 'lucide-react';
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
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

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
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitToken(tokenInput);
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

      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-modal)] space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
            <BrandMark size={24} subtle />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15.5px] font-semibold tracking-tight text-[var(--ink-primary)]">
              NekoHub
            </h1>
            <p className="text-[12px] leading-snug text-[var(--ink-muted)]">
              {m.pairing.subtitle}
            </p>
          </div>
        </div>
        <input
          type="password"
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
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
          name="password"
          autoComplete="current-password"
          className={`w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[16px] sm:text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)] ${
            tokenInput ? 'font-mono' : ''
          }`}
        />
        {authError && <p className="text-[12px] text-[var(--status-error)]">{authError}</p>}
        <button
          type="submit"
          disabled={submitting || !tokenInput.trim()}
          className="w-full rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)] disabled:opacity-50"
        >
          {submitting ? m.pairing.verifying : m.pairing.connect}
        </button>
      </form>
    </div>
  );
}
