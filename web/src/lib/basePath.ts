/**
 * Transparent base-path helper for NekoHub Cloud Relay mode.
 * - Local / self-hosted mode: returns "" (requests go to `/api/...` and `/ws` directly).
 * - Cloud Relay mode (`/d/<device_id>/`): Worker injects `window.__NEKO_BASE_PATH__`
 *   so all API, media, and WebSocket requests stay cleanly scoped under `/d/<device_id>`.
 */
export function getRelayBasePath(): string {
  if (typeof window === 'undefined') return '';
  const injected = (window as unknown as { __NEKO_BASE_PATH__?: string }).__NEKO_BASE_PATH__;
  if (typeof injected === 'string' && injected.startsWith('/')) {
    return injected.replace(/\/+$/, '');
  }
  const m = /^(\/d\/[a-f0-9-]+)/i.exec(window.location.pathname);
  return m ? m[1] : '';
}

export function withBasePath(path: string): string {
  const base = getRelayBasePath();
  if (!base || !path.startsWith('/')) return path;
  if (path === base || path.startsWith(`${base}/`)) return path;
  return `${base}${path}`;
}
