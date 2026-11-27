export type TimeLocale = 'vi' | 'en';

export function formatDuration(seconds: number | null, locale: TimeLocale = 'en'): string | null {
  if (seconds === null || seconds < 1) return null;
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  const minUnit = locale === 'vi' ? 'p' : 'm';
  return s > 0 ? `${m}${minUnit} ${s}s` : `${m}${minUnit}`;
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
