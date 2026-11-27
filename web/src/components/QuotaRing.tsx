import type { Locale } from '../i18n/types';

export function formatResetCountdown(iso?: string, locale: Locale = 'en'): string | null {
  if (!iso) return null;
  const targetMs = Date.parse(iso);
  if (!Number.isFinite(targetMs)) return null;
  const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));
  if (diffSec <= 0) return locale === 'vi' ? 'Sắp làm mới' : 'Resets soon';
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.max(1, Math.floor((diffSec % 3600) / 60));
  if (locale === 'vi') {
    if (days > 0) return `Làm mới sau ${days}ng ${hours}g`;
    if (hours > 0) return `Làm mới sau ${hours}g ${mins}p`;
    return `Làm mới sau ${mins}p`;
  }
  if (days > 0) return `Resets in ${days}d ${hours}h`;
  if (hours > 0) return `Resets in ${hours}h ${mins}m`;
  return `Resets in ${mins}m`;
}

/**
 * Circular emerald quota ring (`18px` default).
 * Only rendered when real percentage data is present — never fabricated from call counts.
 */
export function QuotaRing({
  pct,
  size = 18,
  title,
}: {
  pct: number;
  size?: number;
  title?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const radius = 6.8;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);
  const stroke =
    clamped <= 10
      ? 'var(--status-error)'
      : clamped <= 25
        ? 'var(--status-working-accent)'
        : 'var(--status-success)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      className="-rotate-90 shrink-0"
      role="img"
      aria-label={title ?? `${clamped}%`}
    >
      {title && <title>{title}</title>}
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke="var(--border-strong)"
        strokeOpacity="0.6"
        strokeWidth="1.8"
      />
      <circle
        cx="9"
        cy="9"
        r={radius}
        fill="none"
        stroke={stroke}
        strokeWidth="1.8"
        strokeDasharray={circumference}
        strokeDashoffset={dashOffset}
        strokeLinecap="round"
      />
    </svg>
  );
}
