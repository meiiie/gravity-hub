import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../api';
import { BrandMark } from './BrandMark';

function extractPairingToken(raw: string): string {
  const trimmed = raw.trim();
  const match = /(?:[?#&]token=)([a-fA-F0-9]{16,})/.exec(trimmed);
  return match ? match[1] : trimmed;
}

export function ConnectingScreen() {
  return (
    <div className="flex h-dvh items-center justify-center bg-[var(--bg-canvas)] text-[13px] text-[var(--ink-muted)]">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
      Đang kết nối GravityHub...
    </div>
  );
}

export function PairingGate({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [tokenInput, setTokenInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractPairingToken(tokenInput);
    if (!cleaned || submitting) return;
    setAuthError(null);
    setSubmitting(true);
    try {
      await api.pair(cleaned);
      setTokenInput('');
      onAuthenticated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Mã ghép nối không hợp lệ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4">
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
              GravityHub
            </h1>
            <p className="text-[12px] leading-snug text-[var(--ink-muted)]">
              Dán liên kết ghép nối hoặc mã token từ máy tính
            </p>
          </div>
        </div>
        <input
          type="password"
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          placeholder="Dán link hoặc mã token..."
          autoFocus
          autoComplete="off"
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
          {submitting ? 'Đang xác thực...' : 'Kết nối'}
        </button>
      </form>
    </div>
  );
}
