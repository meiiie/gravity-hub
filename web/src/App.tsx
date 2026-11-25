import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Loader2, Lock } from 'lucide-react';
import { api } from './api';
import { CommandPalette } from './components/CommandPalette';
import { Composer, type PendingImage } from './components/Composer';
import { InspectorDrawer } from './components/InspectorDrawer';
import { MobilePairModal } from './components/MobilePairModal';
import { Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TurnTimeline } from './components/TurnTimeline';
import { groupTimelineIntoTurns } from './domain/turn-grouping';
import { useTheme } from './hooks/useTheme';
import type {
  ApprovalRequest,
  ConfigOption,
  HubEvent,
  HubHealthResponse,
  ProjectGroup,
  SessionDetail,
  ToolCallInfo,
} from './types';

export default function App() {
  const { theme, toggleTheme } = useTheme();

  const [authReady, setAuthReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [health, setHealth] = useState<HubHealthResponse | null>(null);
  const [projects, setProjects] = useState<ProjectGroup[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  const [streamText, setStreamText] = useState('');
  const [streamThought, setStreamThought] = useState('');
  const [liveTools, setLiveTools] = useState<Record<string, ToolCallInfo>>({});
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);

  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);
  const [sending, setSending] = useState(false);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const lastSeqRef = useRef<number>(0);
  const activeIdRef = useRef<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const streamTextBufRef = useRef('');
  const streamThoughtBufRef = useRef('');
  const rafFlushRef = useRef<number | null>(null);

  const scheduleStreamFlush = useCallback(() => {
    if (rafFlushRef.current !== null) return;
    rafFlushRef.current = window.requestAnimationFrame(() => {
      rafFlushRef.current = null;
      if (streamTextBufRef.current) {
        const chunk = streamTextBufRef.current;
        streamTextBufRef.current = '';
        setStreamText((t) => t + chunk);
      }
      if (streamThoughtBufRef.current) {
        const chunk = streamThoughtBufRef.current;
        streamThoughtBufRef.current = '';
        setStreamThought((t) => t + chunk);
      }
    });
  }, []);

  const resetStreamBuffers = useCallback(() => {
    streamTextBufRef.current = '';
    streamThoughtBufRef.current = '';
    if (rafFlushRef.current !== null) {
      window.cancelAnimationFrame(rafFlushRef.current);
      rafFlushRef.current = null;
    }
    setStreamText('');
    setStreamThought('');
  }, []);

  useEffect(() => {
    return () => {
      if (rafFlushRef.current !== null) {
        window.cancelAnimationFrame(rafFlushRef.current);
      }
    };
  }, []);

  activeIdRef.current = activeSessionId;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 3800);
  }, []);

  // Global Ctrl+K / Cmd+K Command Palette shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 1. Auto-pair from `#token=...` and scrub secret from URL immediately
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const match = /^#token=([a-fA-F0-9]+)$/.exec(window.location.hash);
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

  // 2. Persistent auto-reconnecting WebSocket with monotonic `after_seq` replay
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
                streamThoughtBufRef.current += payload.text;
              } else {
                streamTextBufRef.current += payload.text;
              }
              scheduleStreamFlush();
              break;
            case 'timeline_appended':
              setDetail((cur) => {
                if (!cur) return cur;
                if (cur.items.some((i) => i.id === payload.item.id)) return cur;
                return { ...cur, items: [...cur.items, payload.item] };
              });
              if (payload.item.payload.kind === 'assistant_message') {
                streamTextBufRef.current = '';
                setStreamText('');
              }
              if (payload.item.payload.kind === 'thinking') {
                streamThoughtBufRef.current = '';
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
              resetStreamBuffers();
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
  }, [authenticated, showToast, scheduleStreamFlush, resetStreamBuffers]);

  // 3. Open session + background ACP attach
  const openSession = useCallback(
    async (sessionId: string) => {
      setActiveSessionId(sessionId);
      setLoadingSession(true);
      resetStreamBuffers();
      setLiveTools({});
      setShowScrollBottom(false);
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
        showToast(err instanceof Error ? err.message : 'Không thể mở phiên');
      } finally {
        setLoadingSession(false);
      }
    },
    [showToast, resetStreamBuffers]
  );

  // Scroll to bottom when opening a new session or receiving live stream
  useEffect(() => {
    if (!loadingSession && activeSessionId) {
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    }
  }, [activeSessionId, loadingSession]);

  useEffect(() => {
    if (!showScrollBottom) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [detail?.items.length, streamText, streamThought, approvals.length, showScrollBottom]);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distanceFromBottom > 180);
  }, []);

  const turns = useMemo(
    () => (detail ? groupTimelineIntoTurns(detail.items) : []),
    [detail]
  );

  const defaultNewCwd = useMemo(() => {
    if (detail?.summary.projectPath) return detail.summary.projectPath;
    for (const g of projects) {
      if (g.path) return g.path;
    }
    return null;
  }, [detail, projects]);

  const handlePairSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    try {
      await api.pair(tokenInput.trim());
      setAuthenticated(true);
      setTokenInput('');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Mã ghép nối không hợp lệ');
    }
  };

  const handleCreateSession = async (cwd: string) => {
    try {
      const { session } = await api.createSession(cwd);
      await refreshProjects();
      await openSession(session.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể tạo phiên mới');
    }
  };

  const handlePinProject = async (path: string) => {
    try {
      await api.pinProject(path);
      await refreshProjects();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đường dẫn không hợp lệ');
    }
  };

  const handleSync = async () => {
    try {
      const res = await api.sync();
      setProjects(res.projects);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đồng bộ thất bại');
    }
  };

  const handleAddImages = (files: File[]) => {
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const base64 = result.includes(',') ? result.split(',')[1] : result;
        setImages((prev) => [
          ...prev,
          { mimeType: file.type || 'image/png', dataBase64: base64, name: file.name || 'image.png' },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleSend = async () => {
    if (!activeSessionId || (!prompt.trim() && images.length === 0)) return;
    const text = prompt.trim();
    const attached = images.map(({ mimeType, dataBase64 }) => ({ mimeType, dataBase64 }));
    setPrompt('');
    setImages([]);
    setSending(true);
    setShowScrollBottom(false);
    try {
      await api.sendPrompt(activeSessionId, text, attached);
    } catch (err) {
      setSending(false);
      showToast(err instanceof Error ? err.message : 'Gửi thất bại');
    }
  };

  const handleCancel = async () => {
    if (!activeSessionId) return;
    try {
      await api.cancelTurn(activeSessionId);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể dừng lượt chạy');
    }
  };

  const handleConfigChange = async (opt: ConfigOption, value: string) => {
    if (!activeSessionId) return;
    try {
      const res = await api.setConfig(activeSessionId, opt.id, value);
      setDetail((cur) => (cur ? { ...cur, configOptions: res.configOptions } : cur));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể đổi cấu hình');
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
      showToast(err instanceof Error ? err.message : 'Phản hồi thất bại');
    }
  };

  const handleJumpToTurn = (turnIndex: number) => {
    document.getElementById(`turn-${turnIndex}`)?.scrollIntoView({ behavior: 'smooth' });
  };

  if (!authReady) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[var(--bg-canvas)] text-[13px] text-[var(--ink-muted)]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Đang kết nối GravityHub...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] p-4">
        <form
          onSubmit={handlePairSubmit}
          className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 shadow-[var(--shadow-modal)] space-y-4"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--cta-fill)] text-[var(--cta-ink)]">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-[15px] font-semibold text-[var(--ink-primary)]">GravityHub</h1>
              <p className="text-[12px] text-[var(--ink-muted)]">
                Nhập mã ghép nối từ terminal máy chủ
              </p>
            </div>
          </div>
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Token 64 ký tự hex"
            autoFocus
            className="w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3.5 py-2.5 font-mono text-[13px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
          />
          {authError && <p className="text-[12px] text-[var(--status-error)]">{authError}</p>}
          <button
            type="submit"
            className="w-full rounded-xl bg-[var(--cta-fill)] py-2.5 text-[13px] font-semibold text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)]"
          >
            Kết nối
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

  const sidebarNode = (
    <Sidebar
      projects={projects}
      health={health}
      activeSessionId={activeSessionId}
      wsConnected={wsConnected}
      theme={theme}
      defaultNewCwd={defaultNewCwd}
      onToggleTheme={toggleTheme}
      onToggleDesktopSidebar={() => setDesktopSidebarOpen((v) => !v)}
      onSelectSession={openSession}
      onCreateSession={handleCreateSession}
      onPinProject={handlePinProject}
      onSync={handleSync}
      onOpenCommandPalette={() => setCommandOpen(true)}
      onOpenPairModal={() => setPairModalOpen(true)}
    />
  );

  return (
    <div className="flex h-dvh w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Desktop persistent collapsible sidebar */}
      {desktopSidebarOpen && (
        <aside className="hidden md:block w-[272px] shrink-0 h-full border-r border-[var(--border-subtle)]">
          {sidebarNode}
        </aside>
      )}

      {/* Mobile-first inbox: when no session selected on mobile, show full-screen Projects list */}
      {!activeSessionId && (
        <div className="h-full w-full md:hidden">{sidebarNode}</div>
      )}

      {/* Main conversation canvas (hidden on mobile until a session is tapped) */}
      <main
        className={`${
          activeSessionId ? 'flex' : 'hidden md:flex'
        } relative min-w-0 flex-1 flex-col h-full`}
      >
        <TopBar
          summary={detail?.summary ?? null}
          sidebarVisible={desktopSidebarOpen}
          inspectorOpen={inspectorOpen}
          onToggleDesktopSidebar={() => setDesktopSidebarOpen((v) => !v)}
          onBackToMobileInbox={() => setActiveSessionId(null)}
          onToggleInspector={() => setInspectorOpen((v) => !v)}
          onOpenPairModal={() => setPairModalOpen(true)}
        />

        {/* Scrollable open-canvas timeline */}
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="relative flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-4"
        >
          {!activeSessionId ? (
            <div className="flex h-full flex-col items-center justify-center text-center max-w-sm mx-auto space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--cta-fill)] text-[18px] font-bold text-[var(--cta-ink)]">
                G
              </div>
              <div className="space-y-1">
                <h2 className="text-[15px] font-semibold tracking-tight text-[var(--ink-primary)]">
                  Chọn một phiên làm việc
                </h2>
                <p className="text-[13px] text-[var(--ink-muted)]">
                  Nhấn <kbd className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 font-mono text-[11px]">Ctrl K</kbd> để chuyển nhanh giữa các dự án Antigravity.
                </p>
              </div>
            </div>
          ) : loadingSession ? (
            <div className="flex h-full items-center justify-center text-[13px] text-[var(--ink-muted)]">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Đang tải hội thoại...
            </div>
          ) : (
            <>
              <TurnTimeline
                turns={turns}
                liveTools={Object.values(liveTools)}
                streamThought={streamThought}
                streamText={streamText}
                isRunning={isRunning}
                approvals={approvals}
                onRespondApproval={handleApproval}
              />
              <div ref={bottomRef} />
            </>
          )}
        </div>

        {/* Floating jump-to-latest pill when scrolled up */}
        {activeSessionId && showScrollBottom && (
          <div className="pointer-events-none absolute inset-x-0 bottom-36 z-20 flex justify-center">
            <button
              type="button"
              onClick={() => {
                setShowScrollBottom(false);
                bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
              }}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] shadow-[var(--shadow-popover)] transition hover:bg-[var(--bg-hover)]"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Mới nhất</span>
            </button>
          </div>
        )}

        {/* Composer */}
        {activeSessionId && (
          <Composer
            prompt={prompt}
            onPromptChange={setPrompt}
            images={images}
            onAddImages={handleAddImages}
            onRemoveImage={(idx) => setImages((prev) => prev.filter((_, i) => i !== idx))}
            configOptions={detail?.configOptions ?? []}
            slashCommands={detail?.slashCommands ?? []}
            contextPct={contextPct}
            isRunning={isRunning}
            onSend={handleSend}
            onCancel={handleCancel}
            onConfigChange={handleConfigChange}
          />
        )}
      </main>

      {/* Desktop toggleable Right Inspector Drawer + Mobile Bottom Sheet */}
      {inspectorOpen && detail && (
        <>
          <div className="hidden lg:block h-full">
            <InspectorDrawer
              detail={detail}
              turns={turns}
              onJumpToTurn={handleJumpToTurn}
              onClose={() => setInspectorOpen(false)}
            />
          </div>
          <div className="fixed inset-0 z-40 flex items-end bg-[var(--bg-backdrop)] lg:hidden">
            <div onClick={() => setInspectorOpen(false)} className="fixed inset-0" />
            <div className="relative z-10 max-h-[72dvh] w-full overflow-hidden rounded-t-2xl bg-[var(--bg-sidebar)] shadow-[var(--shadow-modal)]">
              <div className="mx-auto mt-2 h-1 w-9 rounded-full bg-[var(--border-strong)]" />
              <div className="h-[68dvh] [&>aside]:w-full [&>aside]:border-l-0">
                <InspectorDrawer
                  detail={detail}
                  turns={turns}
                  onJumpToTurn={(idx) => {
                    setInspectorOpen(false);
                    handleJumpToTurn(idx);
                  }}
                  onClose={() => setInspectorOpen(false)}
                />
              </div>
            </div>
          </div>
        </>
      )}

      <CommandPalette
        open={commandOpen}
        projects={projects}
        theme={theme}
        onClose={() => setCommandOpen(false)}
        onSelectSession={openSession}
        onToggleTheme={toggleTheme}
        onOpenPairModal={() => setPairModalOpen(true)}
        onSync={handleSync}
      />

      <MobilePairModal open={pairModalOpen} onClose={() => setPairModalOpen(false)} />

      {toast && (
        <div className="fixed bottom-4 right-4 z-50 rounded-xl border border-[var(--status-error)]/35 bg-[var(--status-error-bg)] px-3.5 py-2.5 text-[12.5px] text-[var(--status-error)] shadow-[var(--shadow-popover)]">
          {toast}
        </div>
      )}
    </div>
  );
}
