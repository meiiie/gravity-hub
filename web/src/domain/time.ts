export type TimeLocale = 'vi' | 'en';

interface DurationInput {
  hours?: number;
  minutes?: number;
  seconds?: number;
}

interface IntlDurationFormatLike {
  format(duration: DurationInput): string;
}

type IntlWithDurationFormat = typeof Intl & {
  DurationFormat?: new (
    locales?: string | string[],
    options?: { style?: 'long' | 'short' | 'narrow' | 'digital' }
  ) => IntlDurationFormatLike;
};

let cachedEnDurationFmt: IntlDurationFormatLike | null | undefined;

function getEnNarrowDurationFormat(): IntlDurationFormatLike | null {
  if (cachedEnDurationFmt !== undefined) return cachedEnDurationFmt;
  const Ctor = (typeof Intl !== 'undefined' ? (Intl as IntlWithDurationFormat).DurationFormat : undefined);
  cachedEnDurationFmt = typeof Ctor === 'function' ? new Ctor('en', { style: 'narrow' }) : null;
  return cachedEnDurationFmt;
}

export function formatDuration(seconds: number | null, locale: TimeLocale = 'en'): string | null {
  if (seconds === null || seconds < 1) return null;
  const total = Math.round(seconds);
  const minutes = Math.floor(total / 60);
  const remSec = total % 60;
  const parts: DurationInput = {};
  if (minutes > 0) parts.minutes = minutes;
  if (remSec > 0 || minutes === 0) parts.seconds = remSec;

  if (locale === 'en') {
    const fmt = getEnNarrowDurationFormat();
    if (fmt) return fmt.format(parts);
    return minutes > 0 ? (remSec > 0 ? `${minutes}m ${remSec}s` : `${minutes}m`) : `${remSec}s`;
  }
  return minutes > 0 ? (remSec > 0 ? `${minutes}p ${remSec}s` : `${minutes}p`) : `${remSec}s`;
}

export function computeElapsedSec(startIso: string, endIso: string): number | null {
  const a = Date.parse(startIso);
  const b = Date.parse(endIso);
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return null;
  return Math.round((b - a) / 1000);
}

export function formatRelativeTime(iso: string, locale: TimeLocale = 'en'): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (locale === 'vi') {
    if (diffSec < 60) return 'vừa xong';
    if (diffSec < 3600) return `${Math.floor(diffSec / 60)}p`;
    if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}g`;
    return `${Math.floor(diffSec / 86400)}ng`;
  }
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export function formatUptime(secs?: number, locale: TimeLocale = 'vi'): string {
  if (!secs || secs < 0) return '—';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (locale === 'vi') {
    if (h > 0) return `${h}g ${m}p`;
    if (m > 0) return `${m}p ${s}s`;
    return `${s}s`;
  }
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function formatClockTime(iso: string, locale: TimeLocale = 'vi'): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString(locale === 'vi' ? 'vi-VN' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}
