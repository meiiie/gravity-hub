import type {
  ConfigOption,
  CreateSessionPayload,
  CustomizationsResponse,
  HubHealthResponse,
  HubSettings,
  ProjectGroup,
  SessionDetail,
  SessionSummary,
  UsageSummaryResponse,
  WorkspaceFileEntry,
  WorkspaceGitInfo,
} from './types';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });
  if (res.status === 401) {
    throw new Error('UNAUTHORIZED');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(typeof data.error === 'string' ? data.error : `HTTP ${res.status}`);
  }
  return data as T;
}

export type SessionFetchResult =
  | { notModified: true; etag: string | null }
  | { notModified: false; detail: SessionDetail; etag: string | null };

export interface PairInfoResponse {
  token: string;
  bindAddr?: string;
  lanOrigin?: string | null;
  publicOrigin?: string | null;
  isLoopbackOnly?: boolean;
}

export const api = {
  authStatus: () => apiFetch<{ authenticated: boolean }>('/api/auth/status'),
  pairInfo: () => apiFetch<PairInfoResponse>('/api/auth/pair-info'),
  pair: (token: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/pair', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  health: () => apiFetch<HubHealthResponse>('/api/health'),
  listProjects: () => apiFetch<{ projects: ProjectGroup[] }>('/api/projects'),
  pinProject: (path: string) =>
    apiFetch<{ project: ProjectGroup }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ path }),
    }),
  unpinProject: (key: string) =>
    apiFetch<{ ok: boolean }>(`/api/projects/${encodeURIComponent(key)}`, {
      method: 'DELETE',
    }),
  customizations: () => apiFetch<CustomizationsResponse>('/api/customizations'),
  usage: (refresh = false) =>
    apiFetch<UsageSummaryResponse>(refresh ? '/api/usage?refresh=true' : '/api/usage'),
  getSettings: () => apiFetch<HubSettings>('/api/settings'),
  updateSettings: (settings: HubSettings) =>
    apiFetch<HubSettings>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(settings),
    }),
  workspaceFiles: (cwd: string, q: string, signal?: AbortSignal) =>
    apiFetch<{ files: WorkspaceFileEntry[] }>(
      `/api/workspace/files?cwd=${encodeURIComponent(cwd)}&q=${encodeURIComponent(q)}`,
      { signal }
    ),
  workspaceGit: (cwd: string) =>
    apiFetch<WorkspaceGitInfo>(`/api/workspace/git?cwd=${encodeURIComponent(cwd)}`),
  sync: () => apiFetch<{ projects: ProjectGroup[] }>('/api/sync', { method: 'POST' }),
  createSession: (payload: CreateSessionPayload) =>
    apiFetch<{ session: SessionSummary }>('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSession: async (id: string, ifNoneMatch?: string | null): Promise<SessionFetchResult> => {
    const headers: Record<string, string> = {};
    if (ifNoneMatch) headers['If-None-Match'] = ifNoneMatch;
    const res = await fetch(`/api/sessions/${encodeURIComponent(id)}`, {
      credentials: 'include',
      headers,
    });
    if (res.status === 401) {
      throw new Error('UNAUTHORIZED');
    }
    const etag = res.headers.get('etag') ?? ifNoneMatch ?? null;
    if (res.status === 304) {
      return { notModified: true, etag };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : `HTTP ${res.status}`);
    }
    return { notModified: false, detail: data as SessionDetail, etag };
  },
  attachSession: (id: string) =>
    apiFetch<{ configOptions: ConfigOption[] }>(
      `/api/sessions/${encodeURIComponent(id)}/attach`,
      { method: 'POST' }
    ),
  sendPrompt: (
    id: string,
    text: string,
    images: { mimeType: string; dataBase64: string }[] = []
  ) =>
    apiFetch<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(id)}/prompt`, {
      method: 'POST',
      body: JSON.stringify({ text, images }),
    }),
  cancelTurn: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/sessions/${encodeURIComponent(id)}/cancel`, {
      method: 'POST',
    }),
  setConfig: (id: string, configId: string, value: string) =>
    apiFetch<{ configOptions: ConfigOption[] }>(
      `/api/sessions/${encodeURIComponent(id)}/config`,
      {
        method: 'POST',
        body: JSON.stringify({ configId, value }),
      }
    ),
  respondApproval: (requestId: string, optionId: string | null, cancelled = false) =>
    apiFetch<{ ok: boolean }>(`/api/approvals/${encodeURIComponent(requestId)}`, {
      method: 'POST',
      body: JSON.stringify({ optionId, cancelled }),
    }),
};
