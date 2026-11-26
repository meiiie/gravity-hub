import { useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { api } from '../api';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await api.pair(tokenInput.trim());
      setTokenInput('');
      onAuthenticated();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Mã ghép nối không hợp lệ');
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-modal)] space-y-4"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--cta-fill)] text-[var(--cta-ink)]">
            <Lock className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-[15px] font-semibold text-[var(--ink-primary)]">GravityHub</h1>
            <p className="text-[12px] text-[var(--ink-muted)]">
              Nhập mã ghép nối từ terminal máy chủ
            </p>
          </div>
        </div>
        <input
          type="password"
          value={tokenInput}
          onChange={(e) => setTokenInput(e.target.value)}
          placeholder="Token 64 ký tự hex"
          autoFocus
          className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
        />
        {authError && <p className="text-[12px] text-[var(--status-error)]">{authError}</p>}
        <button
          type="submit"
          className="w-full rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)]"
        >
          Kết nối
        </button>
      </form>
    </div>
  );
}
