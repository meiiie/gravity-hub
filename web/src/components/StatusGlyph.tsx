import type { RunStatus } from '../types';

/** Antigravity's signature 2x2 pulsing matrix indicator. */
export function MatrixSpinner({ className = 'h-3 w-3' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-label="Đang chạy"
      className={`${className} shrink-0 text-[var(--status-working)]`}
    >
      <rect x="1.2" y="1.2" width="3.6" height="3.6" rx="1" className="gh-matrix-dot gh-matrix-dot-1" />
      <rect x="7.2" y="1.2" width="3.6" height="3.6" rx="1" className="gh-matrix-dot gh-matrix-dot-2" />
      <rect x="7.2" y="7.2" width="3.6" height="3.6" rx="1" className="gh-matrix-dot gh-matrix-dot-3" />
      <rect x="1.2" y="7.2" width="3.6" height="3.6" rx="1" className="gh-matrix-dot gh-matrix-dot-4" />
    </svg>
  );
}

export function StatusGlyph({
  status,
  showIdle = false,
}: {
  status: RunStatus;
  showIdle?: boolean;
}) {
  if (status === 'running' || status === 'cancelling') {
    return <MatrixSpinner />;
  }
  if (status === 'needs_approval') {
    return (
      <span
        aria-label="Cần duyệt"
        className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center"
      >
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--status-approval)] opacity-60" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--status-approval)]" />
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span
        aria-label="Lỗi"
        className="h-2 w-2 shrink-0 rounded-full bg-[var(--status-error)]"
      />
    );
  }
  if (!showIdle) return null;
  return (
    <span
      aria-label="Sẵn sàng"
      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ink-muted)] opacity-45"
    />
  );
}
