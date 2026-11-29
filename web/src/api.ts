import type {
  ConfigOption,
  CreateSessionPayload,
  CustomizationsResponse,
  HubHealthResponse,
  HubSettings,
  ProjectGroup,
  SavedPrompt,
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
    if (typeof data.error === 'string' && data.error.trim()) {
      throw new Error(data.error);
    }
    if (res.status === 413) {
      throw new Error('HTTP_413');
    }
    if (res.status === 403) {
      throw new Error('HTTP_403');
    }
    throw new Error(`HTTP ${res.status}`);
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

export interface ConnectedIosDevice {
  udid: string;
  name: string;
  iosVersion: string | null;
  productType: string | null;
  connectionType: string;
  paired: boolean;
  developerMode: boolean | null;
  installedVersion: string | null;
}

export interface LocalIpaInfo {
  path: string;
  fileName: string;
  sizeBytes: number;
  sha256Short: string;
  updatedAt: string | null;
}

export interface TwoFactorTrustedNumber {
  id: number;
  numberWithDialCode: string;
  lastTwoDigits: string;
  pushMode: string;
}

export interface TwoFactorPromptView {
  sms: boolean;
  unknown: boolean;
  lastError: string | null;
  selectedNumberId: number | null;
  numbers: TwoFactorTrustedNumber[];
}

export interface InstallStepView {
  id: string;
  label: string;
  status: 'todo' | 'running' | 'waiting' | 'done' | 'error';
  detail: string | null;
}

export interface SavedAppleAccount {
  email: string;
  displayName: string | null;
  savedAt: string;
  lastSignedAt: string | null;
}

export interface IosInstallJobSnapshot {
  kind?: 'install' | 'login';
  phase: 'idle' | 'authenticating' | 'waiting_2fa' | 'provisioning' | 'signing' | 'installing' | 'done' | 'error';
  progressPct: number;
  message: string;
  deviceUdid: string | null;
  deviceName: string | null;
  installedVersion: string | null;
  devmodeNeedsManualToggle: boolean;
  steps: InstallStepView[];
  twoFactor: TwoFactorPromptView | null;
  errorCode?: string | null;
  error: string | null;
  errorHint?: string | null;
  errorDetail?: string | null;
  updatedAt: string;
}

export interface LocalFilePreviewResponse {
  path: string;
  fileName: string;
  ext: string;
  kind: 'markdown' | 'code' | 'image' | 'video' | 'audio' | 'pdf' | 'binary';
  language: string;
  mime: string;
  sizeBytes: number;
  text: string | null;
  truncated: boolean;
  streamUrl: string;
  startLine: number | null;
  endLine: number | null;
}

export interface WorkspaceExecResponse {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  truncated: boolean;
  timedOut: boolean;
  durationMs: number;
  cwd: string;
}

export interface IosInstallerStatusResponse {
  usbmuxdAvailable: boolean;
  devices: ConnectedIosDevice[];
  ipa: LocalIpaInfo | null;
  job: IosInstallJobSnapshot;
  savedAccount: SavedAppleAccount | null;
}

export const api = {
  authStatus: () => apiFetch<{ authenticated: boolean }>('/api/auth/status'),
  pairInfo: () => apiFetch<PairInfoResponse>('/api/auth/pair-info'),
  iosStatus: () => apiFetch<IosInstallerStatusResponse>('/api/ios/status'),
  iosAccountLogin: (payload: { appleId: string; password: string }) =>
    apiFetch<{ ok: boolean; job: IosInstallJobSnapshot }>('/api/ios/account/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  iosAccountLogout: () =>
    apiFetch<{ ok: boolean; savedAccount: null }>('/api/ios/account', {
      method: 'DELETE',
    }),
  iosRevealDevMode: (udid: string) =>
    apiFetch<{ ok: boolean; enabled: boolean; message: string }>('/api/ios/devmode/reveal', {
      method: 'POST',
      body: JSON.stringify({ udid }),
    }),
  iosUploadIpa: async (file: File): Promise<{ ok: boolean; ipa: LocalIpaInfo | null }> => {
    const form = new FormData();
    form.append('file', file, file.name);
    const res = await fetch('/api/ios/upload-ipa', {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
    if (res.status === 401) throw new Error('UNAUTHORIZED');
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(typeof data.error === 'string' ? data.error : `HTTP ${res.status}`);
    }
    return data as { ok: boolean; ipa: LocalIpaInfo | null };
  },
  iosFetchGithubIpa: (repo?: string) =>
    apiFetch<{ ok: boolean; runId?: number; ipa: LocalIpaInfo | null }>('/api/ios/fetch-github-ipa', {
      method: 'POST',
      body: JSON.stringify({ repo: repo?.trim() || undefined }),
    }),
  iosInstallStart: (payload: {
    udid: string;
    appleId?: string;
    password?: string;
    useSavedAccount?: boolean;
    rememberAccount?: boolean;
    ipaPath?: string;
  }) =>
    apiFetch<{ ok: boolean; job: IosInstallJobSnapshot }>('/api/ios/install/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  iosInstall2fa: (payload: {
    action: 'submit' | 'resend' | 'send_devices' | 'send_sms' | 'abort';
    code?: string;
    numberId?: number;
  }) =>
    apiFetch<{ ok: boolean }>('/api/ios/install/2fa', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  iosInstallReset: () =>
    apiFetch<{ ok: boolean; job: IosInstallJobSnapshot }>('/api/ios/install/reset', {
      method: 'POST',
    }),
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
  listPrompts: () => apiFetch<{ prompts: SavedPrompt[] }>('/api/prompts'),
  createPrompt: (payload: { title?: string; content: string; pinned?: boolean }) =>
    apiFetch<{ prompt: SavedPrompt }>('/api/prompts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updatePrompt: (
    id: string,
    payload: { title?: string; content?: string; pinned?: boolean }
  ) =>
    apiFetch<{ prompt: SavedPrompt }>(`/api/prompts/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  usePrompt: (id: string) =>
    apiFetch<{ prompt: SavedPrompt }>(`/api/prompts/${encodeURIComponent(id)}/use`, {
      method: 'POST',
    }),
  deletePrompt: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/prompts/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
  workspaceFiles: (cwd: string, q: string, signal?: AbortSignal) =>
    apiFetch<{ files: WorkspaceFileEntry[] }>(
      `/api/workspace/files?cwd=${encodeURIComponent(cwd)}&q=${encodeURIComponent(q)}`,
      { signal }
    ),
  workspaceGit: (cwd: string) =>
    apiFetch<WorkspaceGitInfo>(`/api/workspace/git?cwd=${encodeURIComponent(cwd)}`),
  workspaceExec: (cwd: string, command: string, timeoutSecs = 20) =>
    apiFetch<WorkspaceExecResponse>('/api/workspace/exec', {
      method: 'POST',
      body: JSON.stringify({ cwd, command, timeoutSecs }),
    }),
  filePreview: (path: string) =>
    apiFetch<LocalFilePreviewResponse>(`/api/files/preview?path=${encodeURIComponent(path)}`),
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
