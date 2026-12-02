/**
 * Transparent base-path & Cloud Relay account helpers.
 * - Local / self-hosted mode: returns "" (requests go to `/api/...` and `/ws` directly).
 * - Cloud Relay mode (`/d/<device_id>/`): Worker injects `window.__NEKO_BASE_PATH__`
 *   so all API, media, and WebSocket requests stay cleanly scoped under `/d/<device_id>`,
 *   while `/api/relay/*` hits the same-origin Cloud Relay to list & switch across all
 *   computers belonging to the signed-in user.
 */
export interface CloudRelayDevice {
  id: string;
  name: string;
  os: string;
  arch: string;
  version: string;
  online: boolean;
  clientCount?: number;
}

export interface CloudSetupKeyBundle {
  key: string;
  expiresAt: number;
  windowsCmd: string;
  unixCmd: string;
}

export function getRelayBasePath(): string {
  if (typeof window === 'undefined') return '';
  const injected = (window as unknown as { __NEKO_BASE_PATH__?: string }).__NEKO_BASE_PATH__;
  if (typeof injected === 'string' && injected.startsWith('/')) {
    return injected.replace(/\/+$/, '');
  }
  const m = /^(\/d\/[a-f0-9-]+)/i.exec(window.location.pathname);
  return m ? m[1] : '';
}

export function getCurrentCloudDeviceId(): string | null {
  const base = getRelayBasePath();
  const m = /^\/d\/([a-f0-9-]+)$/i.exec(base);
  return m ? m[1] : null;
}

export function isCloudRelayMode(): boolean {
  return getCurrentCloudDeviceId() !== null;
}

export function withBasePath(path: string): string {
  const base = getRelayBasePath();
  if (!base || !path.startsWith('/')) return path;
  if (path === base || path.startsWith(`${base}/`)) return path;
  return `${base}${path}`;
}

export async function fetchCloudRelayDevices(): Promise<CloudRelayDevice[]> {
  if (!isCloudRelayMode()) return [];
  const res = await fetch('/api/relay/devices', { credentials: 'include' });
  if (!res.ok) return [];
  const data = (await res.json().catch(() => ({}))) as { devices?: CloudRelayDevice[] };
  return Array.isArray(data.devices) ? data.devices : [];
}

export async function mintCloudSetupKey(): Promise<CloudSetupKeyBundle | null> {
  if (!isCloudRelayMode()) return null;
  const res = await fetch('/api/relay/setup-key', {
    method: 'POST',
    credentials: 'include',
  });
  if (!res.ok) return null;
  return (await res.json()) as CloudSetupKeyBundle;
}
