import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Cpu,
  Folder,
  FolderPlus,
  ImagePlus,
  Loader2,
  Lock,
  Menu,
  Plus,
  RefreshCw,
  Search,
  Square,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { api } from './api';
import { ApprovalBanner, TimelineEntry, ToolCallCard } from './components/TimelineEntry';
import { MarkdownView } from './components/MarkdownView';
import type {
  ApprovalRequest,
  ConfigOption,
  HubEvent,
  HubHealthResponse,
  ProjectGroup,
  RunStatus,
  SessionDetail,
  TimelineItem,
  ToolCallInfo,
} from './types';

function formatRelative(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

function StatusDot({ status }: { status: RunStatus }) {
  if (status === 'running') {
    return <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse shrink-0" />;
  }
  if (status === 'needs_approval') {
    return <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping shrink-0" />;
  }
  if (status === 'error') {
    return <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />;
  }
  return <span className="h-1.5 w-1.5 rounded-full bg-[#3a4254] shrink-0" />;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [health, setHealth] = useState<HubHealthResponse | null>(null);
  const [projects, setProjects] = useState<ProjectGroup[]>([]);
  const [collapsedProjects, setCollapsedProjects] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  const [streamText, setStreamText] = useState('');
  const [streamThought, setStreamThought] = useState('');
  const [liveTools, setLiveTools] = useState<Record<string, ToolCallInfo>>({});
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);

  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<{ mimeType: string; dataBase64: string; name: string }[]>(
    []
  );
  const [sending, setSending] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [showAddProject, setShowAddProject] = useState(false);
  const [newProjectPath, setNewProjectPath] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const lastSeqRef = useRef<number>(0);
  const activeIdRef = useRef<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  activeIdRef.current = activeSessionId;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 4000);
  }, []);

  // 1. Auto-pair from URL hash `#token=...` and strip secret immediately from URL bar
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const hash = window.location.hash;
        const match = /^#token=([a-fA-F0-9]+)$/.exec(hash);
        if (match) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
          await api.pair(match[1]);
          if (!cancelled) {
            setAuthenticated(true);
            setAuthReady(true);
          }
          return;
        }
        const st = await api.authStatus();
        if (!cancelled) {
          setAuthenticated(st.authenticated);
          setAuthReady(true);
        }
      } catch {
        if (!cancelled) {
          setAuthenticated(false);
          setAuthReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // 2. Load projects & health once authenticated
  const refreshProjects = useCallback(async () => {
    try {
      const [p, h] = await Promise.all([api.listProjects(), api.health()]);
      setProjects(p.projects);
      setHealth(h);
    } catch (err) {
      if (err instanceof Error && err.message === 'UNAUTHORIZED') {
        setAuthenticated(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void refreshProjects();
  }, [authenticated, refreshProjects]);

  // 3. Persistent auto-reconnecting WebSocket with `after_seq` replay
  useEffect(() => {
    if (!authenticated) return;
    let closed = false;
    let reconnectTimer: number | undefined;

    const connect = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        if (activeIdRef.current) {
          ws.send(
            JSON.stringify({
              type: 'subscribe',
              session_id: activeIdRef.current,
              after_seq: lastSeqRef.current,
            })
          );
        }
      };

      ws.onmessage = (ev) => {
        try {
          const event = JSON.parse(ev.data) as HubEvent;
          if (event.seq > lastSeqRef.current) {
            lastSeqRef.current = event.seq;
          }
          const payload = event.payload;

          if (payload.type === 'sessions_updated') {
            setProjects(payload.projects);
            return;
          }

          if (event.sessionId && event.sessionId !== activeIdRef.current) {
            if (payload.type === 'session_status_changed') {
              setProjects((prev) =>
                prev.map((g) => ({
                  ...g,
                  sessions: g.sessions.map((s) =>
                    s.id === event.sessionId
                      ? { ...s, status: payload.status, title: payload.title ?? s.title }
                      : s
                  ),
                }))
              );
            }
            return;
          }

          switch (payload.type) {
            case 'assistant_delta':
              if (payload.is_thought) {
                setStreamThought((t) => t + payload.text);
              } else {
                setStreamText((t) => t + payload.text);
              }
              break;
            case 'timeline_appended':
              setDetail((cur) => {
                if (!cur) return cur;
                if (cur.items.some((i) => i.id === payload.item.id)) return cur;
                return { ...cur, items: [...cur.items, payload.item] };
              });
              if (payload.item.payload.kind === 'assistant_message') {
                setStreamText('');
              }
              if (payload.item.payload.kind === 'thinking') {
                setStreamThought('');
              }
              break;
            case 'tool_call_updated':
              setLiveTools((prev) => ({ ...prev, [payload.tool.id]: payload.tool }));
              break;
            case 'usage_updated':
              setDetail((cur) =>
                cur
                  ? {
                      ...cur,
                      summary: {
                        ...cur.summary,
                        contextUsed: payload.used,
                        contextLimit: payload.limit,
                      },
                    }
                  : cur
              );
              break;
            case 'config_options_updated':
              setDetail((cur) => (cur ? { ...cur, configOptions: payload.options } : cur));
              break;
            case 'slash_commands_updated':
              setDetail((cur) => (cur ? { ...cur, slashCommands: payload.commands } : cur));
              break;
            case 'session_status_changed':
              setDetail((cur) =>
                cur
                  ? {
                      ...cur,
                      summary: {
                        ...cur.summary,
                        status: payload.status,
                        title: payload.title ?? cur.summary.title,
                      },
                    }
                  : cur
              );
              setProjects((prev) =>
                prev.map((g) => ({
                  ...g,
                  sessions: g.sessions.map((s) =>
                    s.id === event.sessionId
                      ? { ...s, status: payload.status, title: payload.title ?? s.title }
                      : s
                  ),
                }))
              );
              break;
            case 'approval_requested':
              setApprovals((prev) => [...prev, payload.approval]);
              break;
            case 'approval_resolved':
              setApprovals((prev) => prev.filter((a) => a.requestId !== payload.request_id));
              break;
            case 'turn_finished':
              setSending(false);
              setLiveTools({});
              setStreamText('');
              setStreamThought('');
              break;
            case 'error':
              setSending(false);
              showToast(payload.message);
              break;
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 1500);
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [authenticated, showToast]);

  // 4. Open a conversation + live-attach via ACP in the background
  const openSession = useCallback(
    async (sessionId: string) => {
      setActiveSessionId(sessionId);
      setSidebarOpen(false);
      setLoadingSession(true);
      setStreamText('');
      setStreamThought('');
      setLiveTools({});
      try {
        const d = await api.getSession(sessionId);
        setDetail(d);
        setApprovals(d.pendingApprovals);
        lastSeqRef.current = d.latestSeq;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'subscribe', session_id: sessionId, after_seq: d.latestSeq })
          );
        }
        // Attach in ACP so Model / Thinking / Mode selectors hydrate live
        api
          .attachSession(sessionId)
          .then((res) => {
            if (res.configOptions.length > 0) {
              setDetail((cur) =>
                cur && cur.summary.id === sessionId
                  ? { ...cur, configOptions: res.configOptions }
                  : cur
              );
            }
          })
          .catch(() => undefined);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to open session');
      } finally {
        setLoadingSession(false);
      }
    },
    [showToast]
  );

  // Auto-scroll on new messages / stream
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [detail?.items.length, streamText, streamThought, approvals.length]);

  const handlePairSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await api.pair(tokenInput.trim());
      setAuthenticated(true);
      setTokenInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid token');
    }
  };

  const handleCreateSession = async (cwd: string) => {
    try {
      const { session } = await api.createSession(cwd);
      await refreshProjects();
      await openSession(session.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to create conversation');
    }
  };

  const handlePinProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectPath.trim()) return;
    try {
      await api.pinProject(newProjectPath.trim());
      setNewProjectPath('');
      setShowAddProject(false);
      await refreshProjects();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid folder path');
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!activeSessionId || (!prompt.trim() && images.length === 0)) return;
    const text = prompt.trim();
    const attached = images.map(({ mimeType, dataBase64 }) => ({ mimeType, dataBase64 }));
    setPrompt('');
    setImages([]);
    setSending(true);
    try {
      await api.sendPrompt(activeSessionId, text, attached);
    } catch (err) {
      setSending(false);
      showToast(err instanceof Error ? err.message : 'Send failed');
    }
  };

  const handleCancel = async () => {
    if (!activeSessionId) return;
    try {
      await api.cancelTurn(activeSessionId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Cancel failed');
    }
  };

  const handleConfigChange = async (opt: ConfigOption, value: string) => {
    if (!activeSessionId) return;
    try {
      const res = await api.setConfig(activeSessionId, opt.id, value);
      setDetail((cur) => (cur ? { ...cur, configOptions: res.configOptions } : cur));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Config update failed');
    }
  };

  const handleApproval = async (
    requestId: string,
    optionId: string | null,
    cancelled: boolean
  ) => {
    try {
      await api.respondApproval(requestId, optionId, cancelled);
      setApprovals((prev) => prev.filter((a) => a.requestId !== requestId));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Approval response failed');
    }
  };

  const handleImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    Array.from(files).forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setImages((prev) => [
          ...prev,
          { mimeType: file.type || 'image/png', dataBase64: base64, name: file.name },
        ]);
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return projects;
    return projects
      .map((g) => ({
        ...g,
        sessions: g.sessions.filter(
          (s) =>
            s.title.toLowerCase().includes(q) ||
            s.preview.toLowerCase().includes(q) ||
            g.name.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.sessions.length > 0 || g.name.toLowerCase().includes(q));
  }, [projects, searchQuery]);

  if (!authReady) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#0d0f12] text-[#8b94a8]">
        <Loader2 className="h-5 w-5 animate-spin mr-2" /> Connecting to GravityHub...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#0d0f12] p-4">
        <form
          onSubmit={handlePairSubmit}
          className="w-full max-w-sm rounded-2xl border border-[#222836] bg-[#131720] p-6 shadow-2xl space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 border border-sky-400/30">
              <Lock className="h-5 w-5 text-sky-400" />
            </div>
            <div>
              <h1 className="text-base font-semibold text-white">GravityHub</h1>
              <p className="text-xs text-[#8b94a8]">Paste pairing token from your host terminal</p>
            </div>
          </div>
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="64-character hex token"
            className="w-full rounded-xl border border-[#283042] bg-[#0b0d12] px-3.5 py-2.5 text-sm font-mono text-white outline-none focus:border-sky-500"
            autoFocus
          />
          {authError && <p className="text-xs text-rose-400">{authError}</p>}
          <button
            type="submit"
            className="w-full rounded-xl bg-sky-500 hover:bg-sky-400 py-2.5 text-sm font-semibold text-[#08101c] transition cursor-pointer"
          >
            Connect & Pair
          </button>
        </form>
      </div>
    );
  }

  const isRunning =
    detail?.summary.status === 'running' ||
    detail?.summary.status === 'cancelling' ||
    sending;

  const contextPct =
    detail?.summary.contextUsed && detail?.summary.contextLimit
      ? Math.min(100, Math.round((detail.summary.contextUsed / detail.summary.contextLimit) * 100))
      : null;

  const SidebarContent = (
    <div className="flex h-full flex-col bg-[#0f1218] border-r border-[#1e2432]">
      {/* Brand header */}
      <div className="flex items-center justify-between px-3.5 py-3 border-b border-[#1c2230]">
        <div className="flex items-center gap-2">
          <img src="/icon.svg" alt="" className="h-6 w-6" />
          <span className="text-sm font-semibold tracking-tight text-white">GravityHub</span>
          {health?.agyVersion && (
            <span className="rounded-md bg-[#1a202d] px-1.5 py-0.5 text-[10px] font-mono text-[#8b96ad]">
              agy {health.agyVersion}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => api.sync().then((r) => setProjects(r.projects))}
            title="Sync sessions"
            className="rounded-lg p-1.5 text-[#8792a8] hover:bg-[#1a202d] hover:text-white cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setShowAddProject((v) => !v)}
            title="Pin project folder"
            className="rounded-lg p-1.5 text-[#8792a8] hover:bg-[#1a202d] hover:text-white cursor-pointer"
          >
            <FolderPlus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="md:hidden rounded-lg p-1.5 text-[#8792a8] hover:bg-[#1a202d] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Add project inline form */}
      {showAddProject && (
        <form onSubmit={handlePinProject} className="p-2.5 border-b border-[#1c2230] space-y-2">
          <input
            type="text"
            value={newProjectPath}
            onChange={(e) => setNewProjectPath(e.target.value)}
            placeholder="E:\Sach\Test\conmeo"
            className="w-full rounded-lg border border-[#2a3347] bg-[#0a0d12] px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-sky-500"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-sky-500/20 border border-sky-500/40 py-1 text-xs font-medium text-sky-200 hover:bg-sky-500/30 cursor-pointer"
          >
            Add folder
          </button>
        </form>
      )}

      {/* Search */}
      <div className="p-2.5">
        <div className="flex items-center gap-2 rounded-xl border border-[#212838] bg-[#0a0c11] px-2.5 py-1.5">
          <Search className="h-3.5 w-3.5 text-[#667085]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search projects & sessions..."
            className="w-full bg-transparent text-xs text-white placeholder-[#5c6578] outline-none"
          />
        </div>
      </div>

      {/* Projects & Conversations Tree */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-2">
        {filteredProjects.map((group) => {
          const isCollapsed = !!collapsedProjects[group.key];
          return (
            <div key={group.key} className="space-y-0.5">
              <div className="group flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-[#9aa5bc] hover:bg-[#161b26]">
                <button
                  type="button"
                  onClick={() =>
                    setCollapsedProjects((p) => ({ ...p, [group.key]: !p[group.key] }))
                  }
                  className="flex flex-1 items-center gap-1.5 text-left min-w-0 cursor-pointer"
                >
                  {isCollapsed ? (
                    <ChevronRight className="h-3.5 w-3.5 text-[#5e677a] shrink-0" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 text-[#5e677a] shrink-0" />
                  )}
                  <Folder className="h-3.5 w-3.5 text-sky-400/80 shrink-0" />
                  <span className="truncate">{group.name}</span>
                  <span className="text-[10px] text-[#555f73] ml-1">{group.sessionCount}</span>
                </button>
                {group.path && (
                  <button
                    type="button"
                    onClick={() => handleCreateSession(group.path!)}
                    title={`New conversation in ${group.name}`}
                    className="opacity-70 group-hover:opacity-100 rounded p-1 text-[#8d98b0] hover:bg-[#232b3d] hover:text-white cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {!isCollapsed && (
                <div className="pl-3 space-y-0.5">
                  {group.sessions.map((s) => {
                    const selected = s.id === activeSessionId;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => openSession(s.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] transition cursor-pointer ${
                          selected
                            ? 'bg-[#1d2536] text-white font-medium border border-[#2d3952]'
                            : 'text-[#aeb7c9] hover:bg-[#151a24] hover:text-white border border-transparent'
                        }`}
                      >
                        <StatusDot status={s.status} />
                        <span className="flex-1 truncate">{s.title}</span>
                        <span className="text-[11px] text-[#5f697d] shrink-0">
                          {formatRelative(s.updatedAt)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer live telemetry */}
      <div className="flex items-center justify-between border-t border-[#1c2230] px-3 py-2 text-[11px] text-[#7b859c]">
        <div className="flex items-center gap-1.5">
          {wsConnected ? (
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 text-rose-400" />
          )}
          <span>{wsConnected ? 'Live sync' : 'Reconnecting...'}</span>
        </div>
        <span>{health?.totalSessions ?? 0} sessions</span>
      </div>
    </div>
  );

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[#0d0f12] text-[#e6e8ec]">
      {/* Desktop persistent sidebar */}
      <aside className="hidden md:block w-72 shrink-0 h-full">{SidebarContent}</aside>

      {/* Mobile slide-over drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="w-[84vw] max-w-xs h-full shadow-2xl">{SidebarContent}</div>
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setSidebarOpen(false)}
            className="flex-1 bg-black/60 backdrop-blur-xs"
          />
        </div>
      )}

      {/* Main conversation canvas */}
      <main className="flex flex-1 flex-col min-w-0 h-full">
        {/* Top bar */}
        <header className="flex items-center gap-2.5 border-b border-[#1c2230] bg-[#101319]/90 px-3 md:px-5 py-2.5 backdrop-blur">
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            className="md:hidden rounded-lg p-1.5 text-[#9aa4ba] hover:bg-[#1b2230] hover:text-white"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {detail && <StatusDot status={detail.summary.status} />}
              <h2 className="truncate text-sm font-semibold text-white">
                {detail ? detail.summary.title : 'Select a conversation'}
              </h2>
            </div>
            {detail?.summary.projectPath && (
              <p className="truncate text-[11px] font-mono text-[#6c768c]">
                {detail.summary.projectPath}
              </p>
            )}
          </div>
          {contextPct !== null && (
            <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-[#222a3a] bg-[#151923] px-2.5 py-1 text-[11px] text-[#94a0b8]">
              <Cpu className="h-3.5 w-3.5 text-sky-400" />
              <span>{contextPct}% ctx</span>
            </div>
          )}
        </header>

        {/* Timeline area */}
        <div className="flex-1 overflow-y-auto px-3 md:px-6 py-4">
          {!activeSessionId ? (
            <div className="flex h-full flex-col items-center justify-center text-center space-y-4 max-w-md mx-auto">
              <img src="/icon.svg" alt="GravityHub" className="h-14 w-14 opacity-90" />
              <div className="space-y-1">
                <h1 className="text-lg font-semibold text-white">GravityHub Remote Control</h1>
                <p className="text-sm text-[#8a94aa]">
                  Toàn bộ dự án và phiên Antigravity trên PC của bạn đều nằm ở sidebar bên trái.
                  Chọn một phiên để tiếp tục trực tiếp hoặc bấm + để mở phiên mới.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(true)}
                className="md:hidden rounded-xl bg-sky-500/20 border border-sky-400/40 px-4 py-2 text-sm font-medium text-sky-200"
              >
                Mở danh sách Projects ({projects.length})
              </button>
            </div>
          ) : loadingSession ? (
            <div className="flex h-full items-center justify-center text-sm text-[#7f89a0]">
              <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading conversation...
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-3 pb-4">
              {detail?.items.map((item: TimelineItem) => (
                <TimelineEntry key={item.id} item={item} />
              ))}

              {/* Active live tool calls */}
              {Object.values(liveTools).map((tool) => (
                <ToolCallCard key={tool.id} tool={tool} />
              ))}

              {/* Active streaming thought */}
              {streamThought && (
                <div className="rounded-xl border border-violet-500/30 bg-violet-950/15 px-3.5 py-2.5 text-xs text-violet-200/90 whitespace-pre-wrap">
                  <div className="text-[11px] font-medium text-violet-300 mb-1">Thinking...</div>
                  {streamThought}
                </div>
              )}

              {/* Active streaming assistant reply */}
              {streamText && (
                <div className="rounded-2xl bg-[#131720] border border-sky-500/30 px-4 py-3">
                  <MarkdownView text={streamText} />
                </div>
              )}

              {/* Pending interactive approvals / questions */}
              {approvals.map((req) => (
                <ApprovalBanner key={req.requestId} approval={req} onRespond={handleApproval} />
              ))}

              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Composer */}
        {activeSessionId && (
          <div className="border-t border-[#1c2230] bg-[#10131a] px-3 md:px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <form onSubmit={handleSend} className="mx-auto max-w-3xl space-y-2">
              {images.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {images.map((img, i) => (
                    <div
                      key={`${img.name}-${i}`}
                      className="flex items-center gap-1.5 rounded-lg border border-[#2a3347] bg-[#161c28] px-2.5 py-1 text-xs text-[#cbd5e1]"
                    >
                      <span className="truncate max-w-32">{img.name}</span>
                      <button
                        type="button"
                        onClick={() => setImages((p) => p.filter((_, idx) => idx !== i))}
                        className="text-[#8a94aa] hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-2xl border border-[#262f42] bg-[#0b0e14] focus-within:border-sky-500/70 transition">
                <textarea
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  rows={2}
                  placeholder="Ask Antigravity anything... (Enter to send, Shift+Enter newline)"
                  className="w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-sm text-white placeholder-[#5c6578] outline-none"
                />

                <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleImagePick}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      title="Attach image"
                      className="rounded-lg p-1.5 text-[#8490a8] hover:bg-[#19202e] hover:text-white cursor-pointer"
                    >
                      <ImagePlus className="h-4 w-4" />
                    </button>

                    {/* Live ACP config pills: Model, Thinking Level, Mode */}
                    {detail?.configOptions.map((opt) => (
                      <select
                        key={opt.id}
                        value={opt.currentValue}
                        onChange={(e) => handleConfigChange(opt, e.target.value)}
                        className="rounded-lg border border-[#232c3d] bg-[#141924] px-2 py-1 text-[11px] text-[#c5cee0] outline-none focus:border-sky-500 max-w-44 cursor-pointer"
                      >
                        {opt.options.map((choice) => (
                          <option key={choice.value} value={choice.value}>
                            {choice.name}
                          </option>
                        ))}
                      </select>
                    ))}
                  </div>

                  {isRunning ? (
                    <button
                      type="button"
                      onClick={handleCancel}
                      className="flex items-center gap-1.5 rounded-xl bg-rose-500/20 border border-rose-400/40 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/30 cursor-pointer"
                    >
                      <Square className="h-3.5 w-3.5 fill-current" /> Stop
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!prompt.trim() && images.length === 0}
                      className="flex h-8 w-8 items-center justify-center rounded-xl bg-sky-500 text-[#07111e] hover:bg-sky-400 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            </form>
          </div>
        )}
      </main>

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl border border-rose-500/40 bg-[#1a1218] px-4 py-2.5 text-xs text-rose-200 shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
