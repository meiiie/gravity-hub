import { Loader2 } from 'lucide-react';
import type { RunStatus } from '../types';

export function StatusGlyph({
  status,
  showIdle = false,
}: {
  status: RunStatus;
  showIdle?: boolean;
}) {
  if (status === 'running' || status === 'cancelling') {
    return (
      <Loader2
        aria-label="Đang chạy"
        className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--status-working)]"
      />
    );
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
      className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ink-muted)] opacity-50"
    />
  );
}
