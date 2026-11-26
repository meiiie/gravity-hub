import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Loader2, Lock } from 'lucide-react';
import { api } from './api';
import { CommandPalette } from './components/CommandPalette';
import { Composer, type PendingImage } from './components/Composer';
import { InspectorDrawer } from './components/InspectorDrawer';
import { prewarmMarkdownBlocks } from './components/MarkdownView';
import { NewConversationView } from './components/NewConversationView';
import { type MainViewKind, Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TurnTimeline } from './components/TurnTimeline';

const CustomizationsView = lazy(() =>
  import('./components/CustomizationsView').then((m) => ({ default: m.CustomizationsView }))
);
const MobilePairModal = lazy(() =>
  import('./components/MobilePairModal').then((m) => ({ default: m.MobilePairModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);
import {
  exportConversationMarkdown,
  extractSessionFileChanges,
  groupTimelineIntoTurns,
} from './domain/turn-grouping';
import { useSmartAutoScroll } from './hooks/useSmartAutoScroll';
import { useTheme } from './hooks/useTheme';
import type {
  ApprovalRequest,
  ConfigOption,
  CustomizationsResponse,
  HubEvent,
  HubHealthResponse,
  HubSettings,
  ProjectGroup,
  SessionDetail,
  SlashCommandInfo,
  ToolCallInfo,
} from './types';

interface NavEntry {
  view: MainViewKind;
  sessionId: string | null;
  projectKey?: string | null;
}

interface CachedSession {
  detail: SessionDetail;
  etag: string | null;
}

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 768px)').matches : true
  );
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const onChange = () => setIsDesktop(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return isDesktop;
}

const DEFAULT_SETTINGS: HubSettings = {
  defaultMode: 'turbo',
  theme: 'dark',
  fontScale: 'default',
  enterToSend: true,
  autoExpandActive: true,
  showThoughtsByDefault: false,
  soundNotifications: false,
};

const BUILTIN_SLASH_COMMANDS: SlashCommandInfo[] = [
  { name: 'plan', description: 'Lập kế hoạch từng bước trước khi thực thi' },
  { name: 'goal', description: 'Chạy nhiệm vụ dài hạn liên tục cho tới khi hoàn thành' },
  { name: 'compact', description: 'Tóm gọn ngữ cảnh hội thoại để giải phóng bộ nhớ' },
  { name: 'grill-me', description: 'Phỏng vấn tương tác để chốt thiết kế và yêu cầu' },
  { name: 'boost', description: 'Tư duy sâu nhiều góc nhìn và kiểm chứng chặt chẽ' },
];

function playSoftChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // ignore Web Audio block
  }
}

export default function App() {
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDesktop = useIsDesktop();

  const [authReady, setAuthReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);

  const [health, setHealth] = useState<HubHealthResponse | null>(null);
  const [settings, setSettings] = useState<HubSettings>(DEFAULT_SETTINGS);
  const [projects, setProjects] = useState<ProjectGroup[]>([]);
  const [customizations, setCustomizations] = useState<CustomizationsResponse | null>(null);
  const [loadingCust, setLoadingCust] = useState(false);

  const [activeView, setActiveView] = useState<MainViewKind>('new');
  const [mobileShowContent, setMobileShowContent] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [selectedNewProjectKey, setSelectedNewProjectKey] = useState<string | null>(null);
  const [detail, setDetail] = useState<SessionDetail | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  // Back / Forward navigation stack
  const [navHistory, setNavHistory] = useState<NavEntry[]>([{ view: 'new', sessionId: null }]);
  const [navIdx, setNavIdx] = useState(0);

  const [streamText, setStreamText] = useState('');
  const [streamThought, setStreamThought] = useState('');
  const [liveTools, setLiveTools] = useState<Record<string, ToolCallInfo>>({});
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);

  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);
  const [sending, setSending] = useState(false);
  const [draftConfig, setDraftConfig] = useState({
    model: 'gemini-4-neon',
    thoughtLevel: 'xhigh',
    mode: 'turbo',
  });
  const [revealTurnIndex, setRevealTurnIndex] = useState<number | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<{ msg: string; kind: 'info' | 'error' } | null>(null);
  const [promptHistory, setPromptHistory] = useState<string[]>([]);

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'info' | 'changes'>('info');
  const [commandOpen, setCommandOpen] = useState(false);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const wsConnectedOnceRef = useRef(false);
  const lastSeqRef = useRef<number>(0);
  const activeIdRef = useRef<string | null>(null);
  const soundEnabledRef = useRef(false);
  const streamTextBufRef = useRef('');
  const streamThoughtBufRef = useRef('');
  const rafFlushRef = useRef<number | null>(null);
  const draftsByKeyRef = useRef<Record<string, string>>({});
  const scrollPosBySessionRef = useRef<Map<string, { scrollTop: number; pinned: boolean }>>(
    new Map()
  );
  const sessionCacheRef = useRef<Map<string, CachedSession>>(new Map());
  const prefetchingRef = useRef<Set<string>>(new Set());
  const progressBarRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const mobileUnderlayRef = useRef<HTMLDivElement | null>(null);
  const mobileScrimRef = useRef<HTMLDivElement | null>(null);
  const edgeSwipeRef = useRef<{ x: number; y: number; t: number; locked: 'x' | 'y' | null } | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const sheetBackdropRef = useRef<HTMLDivElement | null>(null);
  const sheetDragRef = useRef<{ y: number; t: number } | null>(null);

  const {
    containerRef: scrollContainerRef,
    showJumpPill,
    hasUnseenUpdates,
    scrolledFromTop,
    onWheel: handleTimelineWheel,
    onTouchStart: handleTimelineTouchStart,
    onTouchMove: handleTimelineTouchMove,
    onTouchEnd: handleTimelineTouchEnd,
    onScroll: handleTimelineScroll,
    followIfPinned,
    jumpToBottomInstant,
    jumpToBottomSmooth,
    getScrollSnapshot,
    restoreScrollPosition,
  } = useSmartAutoScroll();

  activeIdRef.current = activeSessionId;
  soundEnabledRef.current = settings.soundNotifications;

  // Persist composer draft per session/new-conversation so switching chats never leaks prompts
  const activeDraftKey = activeView === 'session' && activeSessionId ? activeSessionId : '__new__';
  const prevDraftKeyRef = useRef(activeDraftKey);
  const updatePrompt = useCallback(
    (next: string) => {
      draftsByKeyRef.current[prevDraftKeyRef.current] = next;
      setPrompt(next);
    },
    []
  );

  useEffect(() => {
    if (prevDraftKeyRef.current !== activeDraftKey) {
      prevDraftKeyRef.current = activeDraftKey;
      setPrompt(draftsByKeyRef.current[activeDraftKey] ?? '');
    }
  }, [activeDraftKey]);

  // Pre-warm lazy Settings & Customizations chunks during browser idle time for 0 ms open latency
  useEffect(() => {
    if (!authenticated) return;
    const warm = () => {
      void import('./components/SettingsModal');
      void import('./components/CustomizationsView');
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (ric) {
      const id = ric(warm);
      return () => {
        (window as unknown as { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(warm, 1400);
    return () => window.clearTimeout(timer);
  }, [authenticated]);

  // Apply font scale preference to <html>
  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', settings.fontScale);
  }, [settings.fontScale]);

  const scheduleStreamFlush = useCallback(() => {
    if (rafFlushRef.current !== null) return;
    rafFlushRef.current = window.requestAnimationFrame(() => {
      rafFlushRef.current = null;
      let flushed = false;
      if (streamTextBufRef.current) {
        const chunk = streamTextBufRef.current;
        streamTextBufRef.current = '';
        setStreamText((t) => t + chunk);
        flushed = true;
      }
      if (streamThoughtBufRef.current) {
        const chunk = streamThoughtBufRef.current;
        streamThoughtBufRef.current = '';
        setStreamThought((t) => t + chunk);
        flushed = true;
      }
      if (flushed) {
        window.requestAnimationFrame(() => followIfPinned(true));
      }
    });
  }, [followIfPinned]);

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

  const showToast = useCallback((msg: string, kind: 'info' | 'error' = 'error') => {
    setToast({ msg, kind });
    window.setTimeout(
      () => setToast((cur) => (cur?.msg === msg ? null : cur)),
      kind === 'info' ? 2400 : 3800
    );
  }, []);

  // Bounded LRU cache (12 sessions) with ETag + idle pre-grouping & Markdown pre-warming
  const storeSessionCache = useCallback((d: SessionDetail, etag?: string | null) => {
    const cache = sessionCacheRef.current;
    const prev = cache.get(d.summary.id);
    const nextEtag = etag !== undefined ? etag : (prev?.etag ?? null);
    cache.delete(d.summary.id);
    cache.set(d.summary.id, { detail: d, etag: nextEtag });
    if (cache.size > 12) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }

    // Idle pre-group turns + warm tail Markdown HTML so clicking a hovered session is ~1 frame
    const warmSession = () => {
      const grouped = groupTimelineIntoTurns(d.items);
      extractSessionFileChanges(grouped);
      const tailTexts: string[] = [];
      for (const t of grouped.slice(-8)) {
        for (const seg of t.segments) {
          if (seg.kind === 'assistant' && seg.text) tailTexts.push(seg.text);
        }
      }
      prewarmMarkdownBlocks(tailTexts);
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => number })
      .requestIdleCallback;
    if (ric) ric(warmSession);
    else window.setTimeout(warmSession, 32);
  }, []);

  const prefetchSession = useCallback(
    (sessionId: string) => {
      if (prefetchingRef.current.has(sessionId)) return;
      const existing = sessionCacheRef.current.get(sessionId);
      if (existing) return;
      prefetchingRef.current.add(sessionId);
      api
        .getSession(sessionId, null)
        .then((res) => {
          if (!res.notModified) storeSessionCache(res.detail, res.etag);
        })
        .catch(() => undefined)
        .finally(() => {
          prefetchingRef.current.delete(sessionId);
        });
    },
    [storeSessionCache]
  );

  // 120Hz GPU reading progress hairline updated via direct ref transform (0 React re-renders)
  const syncProgressBar = useCallback(() => {
    const scroller = scrollContainerRef.current;
    const bar = progressBarRef.current;
    if (!scroller || !bar) return;
    const scrollable = scroller.scrollHeight - scroller.clientHeight;
    if (scrollable <= 160) {
      bar.style.transform = 'scaleX(0)';
    } else {
      const ratio = Math.max(0, Math.min(1, scroller.scrollTop / scrollable));
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    }
  }, [scrollContainerRef]);

  const onCanvasScroll = useCallback(() => {
    handleTimelineScroll();
    syncProgressBar();
  }, [handleTimelineScroll, syncProgressBar]);

  const pushNav = useCallback((entry: NavEntry) => {
    setNavHistory((prev) => {
      const sliced = prev.slice(0, navIdx + 1);
      const last = sliced[sliced.length - 1];
      if (last && last.view === entry.view && last.sessionId === entry.sessionId) {
        return sliced;
      }
      const next = [...sliced, entry].slice(-30);
      setNavIdx(next.length - 1);
      return next;
    });
  }, [navIdx]);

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

  const refreshCustomizations = useCallback(async () => {
    setLoadingCust(true);
    try {
      const res = await api.customizations();
      setCustomizations(res);
    } catch {
      // ignore read-only errors
    } finally {
      setLoadingCust(false);
    }
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void refreshProjects();
    void refreshCustomizations();
    api
      .getSettings()
      .then((s) => {
        setSettings(s);
        setDraftConfig((prev) => ({ ...prev, mode: s.defaultMode || 'turbo' }));
        if (s.theme === 'dark' || s.theme === 'light') {
          setTheme(s.theme);
        }
      })
      .catch(() => undefined);
  }, [authenticated, refreshProjects, refreshCustomizations, setTheme]);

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
        const reconnected = wsConnectedOnceRef.current;
        wsConnectedOnceRef.current = true;
        if (activeIdRef.current) {
          ws.send(
            JSON.stringify({
              type: 'subscribe',
              session_id: activeIdRef.current,
              after_seq: reconnected ? 0 : lastSeqRef.current,
            })
          );
          if (reconnected) {
            const sid = activeIdRef.current;
            void refreshProjects();
            const cachedEntry = sessionCacheRef.current.get(sid);
            api
              .getSession(sid, cachedEntry?.etag ?? null)
              .then((res) => {
                if (res.notModified) return;
                storeSessionCache(res.detail, res.etag);
                if (activeIdRef.current === sid) {
                  setDetail((cur) =>
                    cur
                      ? {
                          ...res.detail,
                          configOptions: res.detail.configOptions.length
                            ? res.detail.configOptions
                            : cur.configOptions,
                        }
                      : res.detail
                  );
                  lastSeqRef.current = res.detail.latestSeq;
                }
              })
              .catch(() => undefined);
          }
        } else if (reconnected) {
          void refreshProjects();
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
            const openId = activeIdRef.current;
            if (openId) {
              for (const grp of payload.projects) {
                const found = grp.sessions.find((s) => s.id === openId);
                if (found) {
                  setDetail((cur) => {
                    if (!cur || cur.summary.id !== openId) return cur;
                    if (
                      cur.summary.status === found.status &&
                      cur.summary.title === found.title &&
                      cur.summary.updatedAt === found.updatedAt &&
                      cur.summary.hasBackgroundTasks === found.hasBackgroundTasks
                    ) {
                      return cur;
                    }
                    return {
                      ...cur,
                      summary: {
                        ...cur.summary,
                        status: found.status,
                        title: found.title,
                        updatedAt: found.updatedAt,
                        hasBackgroundTasks: found.hasBackgroundTasks,
                      },
                    };
                  });
                  if (found.status === 'idle') {
                    setSending(false);
                    setLiveTools({});
                    resetStreamBuffers();
                  }
                  break;
                }
              }
            }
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
                const next = { ...cur, items: [...cur.items, payload.item] };
                storeSessionCache(next);
                return next;
              });
              if (payload.item.payload.kind === 'assistant_message') {
                streamTextBufRef.current = '';
                setStreamText('');
              }
              if (payload.item.payload.kind === 'thinking') {
                streamThoughtBufRef.current = '';
                setStreamThought('');
              }
              window.requestAnimationFrame(() => followIfPinned(true));
              break;
            case 'tool_call_updated':
              setLiveTools((prev) => ({ ...prev, [payload.tool.id]: payload.tool }));
              window.requestAnimationFrame(() => followIfPinned(true));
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
              if (soundEnabledRef.current) playSoftChime();
              window.requestAnimationFrame(() => followIfPinned(true));
              break;
            case 'approval_resolved':
              setApprovals((prev) => prev.filter((a) => a.requestId !== payload.request_id));
              break;
            case 'turn_finished':
              setSending(false);
              setLiveTools({});
              resetStreamBuffers();
              if (soundEnabledRef.current) playSoftChime();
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
  }, [authenticated, refreshProjects, showToast, scheduleStreamFlush, resetStreamBuffers, followIfPinned, storeSessionCache]);

  // 3. Open session with instant SWR cache hit + zero-byte ETag 304 revalidation + scroll memory
  const openSession = useCallback(
    async (sessionId: string, recordHistory = true) => {
      const prevId = activeIdRef.current;
      if (prevId && prevId !== sessionId) {
        scrollPosBySessionRef.current.set(prevId, getScrollSnapshot());
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'unsubscribe', session_id: prevId }));
        }
      }
      setActiveView('session');
      setMobileShowContent(true);
      setActiveSessionId(sessionId);
      resetStreamBuffers();
      setLiveTools({});
      if (recordHistory) {
        pushNav({ view: 'session', sessionId });
      }

      const cachedEntry = sessionCacheRef.current.get(sessionId);
      const cached = cachedEntry?.detail;
      if (cached) {
        setDetail(cached);
        setApprovals(cached.pendingApprovals);
        setLoadingSession(false);
        lastSeqRef.current = cached.latestSeq;
        if (wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(
            JSON.stringify({ type: 'subscribe', session_id: sessionId, after_seq: cached.latestSeq })
          );
        }
      } else {
        setLoadingSession(true);
      }

      try {
        const res = await api.getSession(sessionId, cachedEntry?.etag ?? null);
        if (!res.notModified) {
          const d = res.detail;
          storeSessionCache(d, res.etag);
          if (activeIdRef.current !== sessionId) return;
          setDetail((cur) => {
            if (
              cur &&
              cur.summary.id === d.summary.id &&
              cur.items.length === d.items.length &&
              cur.summary.status === d.summary.status &&
              cur.summary.updatedAt === d.summary.updatedAt &&
              cur.summary.title === d.summary.title &&
              cur.summary.hasBackgroundTasks === d.summary.hasBackgroundTasks
            ) {
              return cur.configOptions.length > 0 || d.configOptions.length === 0
                ? cur
                : { ...cur, configOptions: d.configOptions };
            }
            return cur && cur.configOptions.length > 0 && d.configOptions.length === 0
              ? { ...d, configOptions: cur.configOptions }
              : d;
          });
          setApprovals(d.pendingApprovals);
          lastSeqRef.current = d.latestSeq;
          if (!cached && wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({ type: 'subscribe', session_id: sessionId, after_seq: d.latestSeq })
            );
          }
        }
        api
          .attachSession(sessionId)
          .then((att) => {
            if (att.configOptions.length > 0) {
              setDetail((cur) => {
                if (!cur || cur.summary.id !== sessionId) return cur;
                const updated = { ...cur, configOptions: att.configOptions };
                storeSessionCache(updated);
                return updated;
              });
            }
          })
          .catch(() => undefined);
      } catch (err) {
        if (!cached) {
          showToast(err instanceof Error ? err.message : 'Không thể mở phiên');
        }
      } finally {
        setLoadingSession(false);
      }
    },
    [showToast, resetStreamBuffers, pushNav, storeSessionCache, getScrollSnapshot]
  );

  // Post-commit scroll positioning: restore saved mid-history offset OR snap cleanly to bottom,
  // and sync the 120Hz reading progress bar immediately so it never flashes stale state.
  useLayoutEffect(() => {
    if (activeView !== 'session' || loadingSession || !detail) return;
    const saved = scrollPosBySessionRef.current.get(detail.summary.id);
    if (saved && !saved.pinned && saved.scrollTop > 0) {
      restoreScrollPosition(saved.scrollTop);
      syncProgressBar();
      const id = window.requestAnimationFrame(() => {
        restoreScrollPosition(saved.scrollTop);
        syncProgressBar();
      });
      return () => window.cancelAnimationFrame(id);
    }
    jumpToBottomInstant();
    syncProgressBar();
    const id1 = window.requestAnimationFrame(() => {
      jumpToBottomInstant();
      syncProgressBar();
      window.requestAnimationFrame(() => {
        jumpToBottomInstant();
        syncProgressBar();
      });
    });
    return () => window.cancelAnimationFrame(id1);
  }, [
    activeView,
    loadingSession,
    detail?.summary.id,
    jumpToBottomInstant,
    restoreScrollPosition,
    syncProgressBar,
  ]);

  const openNewConversation = useCallback(
    (projectKey?: string, recordHistory = true) => {
      if (projectKey) setSelectedNewProjectKey(projectKey);
      setActiveView('new');
      setMobileShowContent(true);
      setActiveSessionId(null);
      setInspectorOpen(false);
      if (recordHistory) {
        pushNav({ view: 'new', sessionId: null, projectKey: projectKey ?? null });
      }
    },
    [pushNav]
  );

  const openCustomizations = useCallback(
    (recordHistory = true) => {
      setActiveView('customizations');
      setMobileShowContent(true);
      setInspectorOpen(false);
      void refreshCustomizations();
      if (recordHistory) {
        pushNav({ view: 'customizations', sessionId: activeIdRef.current });
      }
    },
    [pushNav, refreshCustomizations]
  );

  const navigateHistory = useCallback(
    (delta: -1 | 1) => {
      const targetIdx = navIdx + delta;
      if (targetIdx < 0 || targetIdx >= navHistory.length) return;
      const entry = navHistory[targetIdx];
      setNavIdx(targetIdx);
      if (entry.view === 'session' && entry.sessionId) {
        void openSession(entry.sessionId, false);
      } else if (entry.view === 'customizations') {
        openCustomizations(false);
      } else {
        openNewConversation(entry.projectKey ?? undefined, false);
      }
    },
    [navIdx, navHistory, openSession, openCustomizations, openNewConversation]
  );

  // Global keyboard shortcuts (Ctrl+K, Ctrl+N, Ctrl+B, Ctrl+., Ctrl+,, `/` to focus composer)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (!inEditable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
        const composerTa = document.querySelector<HTMLTextAreaElement>('main textarea');
        if (composerTa) {
          e.preventDefault();
          composerTa.focus();
        }
        return;
      }

      if (!inEditable && e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          navigateHistory(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          navigateHistory(1);
          return;
        }
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && activeView === 'session') {
          const scroller = scrollContainerRef.current;
          if (!scroller) return;
          const nodes = Array.from(scroller.querySelectorAll<HTMLElement>('section[id^="turn-"]'));
          if (nodes.length === 0) return;
          e.preventDefault();
          const scrollerRect = scroller.getBoundingClientRect();
          const curTop = scrollerRect.top + 32;
          if (e.key === 'ArrowUp') {
            for (let i = nodes.length - 1; i >= 0; i -= 1) {
              if (nodes[i].getBoundingClientRect().top < curTop - 12) {
                nodes[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
            }
            scroller.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            for (let i = 0; i < nodes.length; i += 1) {
              if (nodes[i].getBoundingClientRect().top > curTop + 12) {
                nodes[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
            }
            jumpToBottomSmooth();
          }
          return;
        }
      }

      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      } else if (key === 'n') {
        e.preventDefault();
        openNewConversation();
      } else if (key === 'b') {
        e.preventDefault();
        setDesktopSidebarOpen((v) => !v);
      } else if (key === ',') {
        e.preventDefault();
        setSettingsOpen((v) => !v);
      } else if (key === '.' && activeView === 'session' && detail) {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openNewConversation, navigateHistory, activeView, detail, scrollContainerRef, jumpToBottomSmooth]);

  const detailItems = detail?.items;
  const turns = useMemo(
    () => (detailItems ? groupTimelineIntoTurns(detailItems) : []),
    [detailItems]
  );

  const fileChanges = useMemo(() => extractSessionFileChanges(turns), [turns]);

  const mergedSlashCommands = useMemo<SlashCommandInfo[]>(() => {
    const seen = new Set<string>();
    const merged: SlashCommandInfo[] = [];
    for (const cmd of detail?.slashCommands ?? []) {
      if (!seen.has(cmd.name)) {
        seen.add(cmd.name);
        merged.push(cmd);
      }
    }
    for (const cmd of BUILTIN_SLASH_COMMANDS) {
      if (!seen.has(cmd.name)) {
        seen.add(cmd.name);
        merged.push(cmd);
      }
    }
    for (const sk of customizations?.skills ?? []) {
      if (!seen.has(sk.name)) {
        seen.add(sk.name);
        merged.push({ name: sk.name, description: sk.description || `Skill (${sk.source})` });
      }
    }
    return merged;
  }, [detail?.slashCommands, customizations?.skills]);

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

  const handleSubmitNewConversation = async () => {
    if ((!prompt.trim() && images.length === 0) || sending) return;
    const selectable = projects.filter((p) => Boolean(p.path));
    const chosen =
      selectable.find((p) => p.key === selectedNewProjectKey) ??
      selectable.find((p) => p.name === 'CLI Project') ??
      selectable[0];
    const cwd = chosen?.path || health?.cliProjectPath || 'default-cli-project';
    const text = prompt.trim();
    const attached = images.map(({ mimeType, dataBase64 }) => ({ mimeType, dataBase64 }));

    if (text) {
      setPromptHistory((prev) =>
        prev[prev.length - 1] === text ? prev : [...prev.slice(-29), text]
      );
    }
    draftsByKeyRef.current['__new__'] = '';
    setPrompt('');
    setImages([]);
    setSending(true);
    try {
      const { session } = await api.createSession({
        cwd,
        initialPrompt: text,
        model: draftConfig.model,
        thoughtLevel: draftConfig.thoughtLevel,
        mode: draftConfig.mode,
        images: attached,
      });
      await refreshProjects();
      await openSession(session.id);
    } catch (err) {
      setSending(false);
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

  const handleUnpinProject = async (key: string) => {
    try {
      await api.unpinProject(key);
      await refreshProjects();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể bỏ ghim dự án');
    }
  };

  const handleSync = async () => {
    try {
      const res = await api.sync();
      setProjects(res.projects);
      showToast('Đã đồng bộ toàn bộ phiên', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Đồng bộ thất bại');
    }
  };

  const handleSaveSettings = async (next: HubSettings) => {
    setSettings(next);
    setDraftConfig((prev) => ({ ...prev, mode: next.defaultMode || prev.mode }));
    try {
      const saved = await api.updateSettings(next);
      setSettings(saved);
      void refreshProjects();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Lưu cài đặt thất bại');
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
    if (text) {
      setPromptHistory((prev) =>
        prev[prev.length - 1] === text ? prev : [...prev.slice(-29), text]
      );
    }
    draftsByKeyRef.current[activeSessionId] = '';
    scrollPosBySessionRef.current.delete(activeSessionId);
    setPrompt('');
    setImages([]);
    setSending(true);
    jumpToBottomInstant();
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

  const handleApproval = useCallback(
    async (requestId: string, optionId: string | null, cancelled: boolean) => {
      try {
        await api.respondApproval(requestId, optionId, cancelled);
        setApprovals((prev) => prev.filter((a) => a.requestId !== requestId));
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Phản hồi thất bại');
      }
    },
    [showToast]
  );

  const handleOpenChangesDrawer = useCallback(() => {
    setInspectorTab('changes');
    setInspectorOpen(true);
  }, []);

  const liveToolsList = useMemo(() => Object.values(liveTools), [liveTools]);

  const handleExportMarkdown = () => {
    if (!detail) return;
    const md = exportConversationMarkdown(detail.summary.title, detail.summary.projectName, turns);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${detail.summary.title.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 48) || 'conversation'}.md`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất hội thoại ra tệp Markdown', 'info');
  };

  const handleJumpToTurn = useCallback((turnIndex: number) => {
    setRevealTurnIndex(turnIndex);
    window.requestAnimationFrame(() => {
      document.getElementById(`turn-${turnIndex}`)?.scrollIntoView({ behavior: 'smooth' });
    });
  }, []);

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
      activeView={activeView}
      activeSessionId={activeSessionId}
      wsConnected={wsConnected}
      canGoBack={navIdx > 0}
      canGoForward={navIdx < navHistory.length - 1}
      onGoBack={() => navigateHistory(-1)}
      onGoForward={() => navigateHistory(1)}
      onToggleDesktopSidebar={() => setDesktopSidebarOpen((v) => !v)}
      onOpenNewConversation={(pk) => openNewConversation(pk)}
      onOpenCustomizations={() => openCustomizations()}
      onSelectSession={(id) => void openSession(id)}
      onPrefetchSession={prefetchSession}
      onPinProject={handlePinProject}
      onUnpinProject={handleUnpinProject}
      onSync={handleSync}
      onOpenCommandPalette={() => setCommandOpen(true)}
      onOpenSettings={() => setSettingsOpen(true)}
      onOpenPairModal={() => setPairModalOpen(true)}
    />
  );

  return (
    <div className="relative flex h-dvh w-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--ink-primary)]">
      {/* Desktop smooth-gliding collapsible sidebar (single DOM mount on desktop only) */}
      {isDesktop && (
        <aside
          aria-hidden={!desktopSidebarOpen}
          className={`shrink-0 h-full overflow-hidden transition-[width,opacity] duration-200 ease-[var(--ease-out-expo)] ${
            desktopSidebarOpen
              ? 'w-[272px] opacity-100 border-r border-[var(--border-subtle)]'
              : 'w-0 opacity-0 border-r-0 pointer-events-none'
          }`}
        >
          <div className="h-full w-[272px]">{sidebarNode}</div>
        </aside>
      )}

      {/* Mobile inbox & iOS-grade GPU parallax underlay revealed live during edge swipe-back */}
      {!isDesktop && (
        <div
          ref={mobileUnderlayRef}
          aria-hidden={mobileShowContent}
          style={
            mobileShowContent
              ? { visibility: 'hidden', transform: 'translate3d(-22%, 0, 0)' }
              : undefined
          }
          className={`${
            mobileShowContent ? 'fixed inset-0 z-0 will-change-transform' : 'relative h-full w-full'
          }`}
        >
          {sidebarNode}
          {mobileShowContent && (
            <div
              ref={mobileScrimRef}
              style={{ opacity: 0.45 }}
              className="pointer-events-none fixed inset-0 bg-black will-change-[opacity]"
            />
          )}
        </div>
      )}

      {/* Main canvas with 120Hz GPU-tracked iOS parallax edge swipe-back */}
      <main
        ref={mainRef}
        onTouchStart={(e) => {
          if (isDesktop) return;
          const t = e.touches[0];
          if (t && t.clientX <= 32) {
            edgeSwipeRef.current = { x: t.clientX, y: t.clientY, t: performance.now(), locked: null };
            if (mainRef.current) {
              mainRef.current.style.transition = 'none';
            }
            if (mobileUnderlayRef.current) {
              mobileUnderlayRef.current.style.transition = 'none';
              mobileUnderlayRef.current.style.visibility = 'visible';
            }
            if (mobileScrimRef.current) {
              mobileScrimRef.current.style.transition = 'none';
            }
          }
        }}
        onTouchMove={(e) => {
          const st = edgeSwipeRef.current;
          const t = e.touches[0];
          if (!st || !t || !mainRef.current) return;
          const dx = t.clientX - st.x;
          const dy = t.clientY - st.y;
          if (!st.locked) {
            if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
              st.locked = Math.abs(dx) > Math.abs(dy) && dx > 0 ? 'x' : 'y';
            }
          }
          if (st.locked === 'x' && dx > 0) {
            const w = Math.max(1, window.innerWidth);
            const clamped = Math.min(dx, w);
            const progress = clamped / w;
            mainRef.current.style.transform = `translate3d(${clamped}px, 0, 0)`;
            mainRef.current.style.boxShadow = '-12px 0 36px rgba(0, 0, 0, 0.48)';
            if (mobileUnderlayRef.current) {
              const parallaxPct = -22 * (1 - progress);
              mobileUnderlayRef.current.style.transform = `translate3d(${parallaxPct.toFixed(2)}%, 0, 0)`;
            }
            if (mobileScrimRef.current) {
              mobileScrimRef.current.style.opacity = `${(0.45 * (1 - progress)).toFixed(3)}`;
            }
          }
        }}
        onTouchEnd={(e) => {
          const st = edgeSwipeRef.current;
          edgeSwipeRef.current = null;
          const el = mainRef.current;
          const underlay = mobileUnderlayRef.current;
          const scrim = mobileScrimRef.current;
          if (!st || !el) return;
          const t = e.changedTouches[0];
          const dx = t ? t.clientX - st.x : 0;
          const dt = Math.max(1, performance.now() - st.t);
          const velocity = dx / dt;
          const shouldBack = st.locked === 'x' && (dx > 84 || (dx > 36 && velocity > 0.45));
          el.style.transition = 'transform 220ms var(--ease-out-expo)';
          if (underlay) underlay.style.transition = 'transform 220ms var(--ease-out-expo)';
          if (scrim) scrim.style.transition = 'opacity 220ms var(--ease-out-expo)';
          if (shouldBack) {
            el.style.transform = `translate3d(${window.innerWidth}px, 0, 0)`;
            if (underlay) underlay.style.transform = 'translate3d(0%, 0, 0)';
            if (scrim) scrim.style.opacity = '0';
            window.setTimeout(() => {
              el.style.transition = '';
              el.style.transform = '';
              el.style.boxShadow = '';
              if (underlay) {
                underlay.style.transition = '';
                underlay.style.transform = '';
                underlay.style.visibility = '';
              }
              if (scrim) {
                scrim.style.transition = '';
                scrim.style.opacity = '';
              }
              setMobileShowContent(false);
            }, 200);
          } else {
            el.style.transform = 'translate3d(0, 0, 0)';
            if (underlay) underlay.style.transform = 'translate3d(-22%, 0, 0)';
            if (scrim) scrim.style.opacity = '0.45';
            window.setTimeout(() => {
              el.style.transition = '';
              el.style.transform = '';
              el.style.boxShadow = '';
              if (underlay) {
                underlay.style.transition = '';
                underlay.style.visibility = 'hidden';
              }
              if (scrim) scrim.style.transition = '';
            }, 220);
          }
        }}
        className={`${
          isDesktop || mobileShowContent ? 'flex' : 'hidden'
        } relative z-10 min-w-0 flex-1 flex-col h-full bg-[var(--bg-canvas)] will-change-transform`}
      >
        <TopBar
          activeView={activeView}
          summary={detail?.summary ?? null}
          changedFilesCount={fileChanges.length}
          scrolled={activeView === 'session' && scrolledFromTop}
          progressBarRef={progressBarRef}
          sidebarVisible={desktopSidebarOpen}
          inspectorOpen={inspectorOpen}
          inspectorTab={inspectorTab}
          theme={theme}
          onToggleTheme={() => {
            const next = theme === 'dark' ? 'light' : 'dark';
            setTheme(next);
            void handleSaveSettings({ ...settings, theme: next });
          }}
          onToggleDesktopSidebar={() => setDesktopSidebarOpen((v) => !v)}
          onBackToMobileInbox={() => setMobileShowContent(false)}
          onOpenChangesPanel={() => {
            if (inspectorOpen && inspectorTab === 'changes') {
              setInspectorOpen(false);
            } else {
              setInspectorTab('changes');
              setInspectorOpen(true);
            }
          }}
          onToggleInspector={() => {
            if (inspectorOpen && inspectorTab === 'info') {
              setInspectorOpen(false);
            } else {
              setInspectorTab('info');
              setInspectorOpen(true);
            }
          }}
          onExportMarkdown={handleExportMarkdown}
          onSync={() => void handleSync()}
          onOpenPairModal={() => setPairModalOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* Scrollable open canvas */}
        <div
          ref={scrollContainerRef}
          onWheel={handleTimelineWheel}
          onTouchStart={handleTimelineTouchStart}
          onTouchMove={handleTimelineTouchMove}
          onTouchEnd={handleTimelineTouchEnd}
          onScroll={onCanvasScroll}
          className="gh-scroll-canvas relative flex-1 overflow-y-auto px-4 sm:px-6 pt-6 pb-4"
        >
          {activeView === 'new' ? (
            <NewConversationView
              projects={projects}
              health={health}
              selectedProjectKey={selectedNewProjectKey}
              onSelectProjectKey={setSelectedNewProjectKey}
              prompt={prompt}
              onPromptChange={updatePrompt}
              promptHistory={promptHistory}
              images={images}
              onAddImages={handleAddImages}
              onRemoveImage={(idx) => setImages((prev) => prev.filter((_, i) => i !== idx))}
              slashCommands={mergedSlashCommands}
              defaultMode={settings.defaultMode}
              enterToSend={settings.enterToSend}
              draftConfig={draftConfig}
              onDraftConfigChange={(patch) => setDraftConfig((prev) => ({ ...prev, ...patch }))}
              creating={sending}
              onSubmitNew={() => void handleSubmitNewConversation()}
            />
          ) : activeView === 'customizations' ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-[13px] text-[var(--ink-muted)]">
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Đang tải Customizations...
                </div>
              }
            >
              <CustomizationsView
                data={customizations}
                loading={loadingCust}
                onRefresh={() => void refreshCustomizations()}
                onUseSkill={(skillName) => {
                  const targetKey = activeSessionId ?? '__new__';
                  draftsByKeyRef.current[targetKey] = `/${skillName} `;
                  setPrompt(`/${skillName} `);
                  if (activeSessionId) {
                    setActiveView('session');
                  } else {
                    openNewConversation();
                  }
                  window.requestAnimationFrame(() => {
                    document.querySelector<HTMLTextAreaElement>('main textarea')?.focus();
                  });
                }}
              />
            </Suspense>
          ) : loadingSession ? (
            <div className="mx-auto w-full max-w-[46rem] space-y-6 py-4" aria-busy="true">
              <div className="flex justify-end">
                <div className="gh-skeleton h-10 w-52 rounded-2xl" />
              </div>
              <div className="space-y-2.5">
                <div className="gh-skeleton h-3.5 w-36 rounded-md" />
                <div className="gh-skeleton h-3.5 w-full rounded-md" />
                <div className="gh-skeleton h-3.5 w-5/6 rounded-md" />
                <div className="gh-skeleton h-3.5 w-2/3 rounded-md" />
              </div>
              <div className="flex justify-end">
                <div className="gh-skeleton h-10 w-64 rounded-2xl" />
              </div>
              <div className="space-y-2.5">
                <div className="gh-skeleton h-3.5 w-4/5 rounded-md" />
                <div className="gh-skeleton h-3.5 w-3/4 rounded-md" />
              </div>
            </div>
          ) : (
            <>
              <TurnTimeline
                sessionId={activeSessionId}
                turns={turns}
                liveTools={liveToolsList}
                streamThought={streamThought}
                streamText={streamText}
                isRunning={isRunning}
                hasBackgroundTasks={Boolean(detail?.summary.hasBackgroundTasks)}
                autoExpandActive={settings.autoExpandActive}
                showThoughtsByDefault={settings.showThoughtsByDefault}
                revealTurnIndex={revealTurnIndex}
                scrollContainerRef={scrollContainerRef}
                approvals={approvals}
                onRespondApproval={handleApproval}
                onOpenChanges={handleOpenChangesDrawer}
              />
              <div className="gh-scroll-anchor-none h-px" />
            </>
          )}
        </div>

        {/* Floating jump-to-latest pill perched cleanly inside the bottom composer fade margin */}
        {activeView === 'session' && activeSessionId && showJumpPill && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[104px] z-20 flex justify-center">
            <button
              type="button"
              onClick={jumpToBottomSmooth}
              className="gh-popover-in gh-pressable pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)]/92 px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] shadow-[var(--shadow-popover)] backdrop-blur-md hover:bg-[var(--bg-hover)]"
            >
              {hasUnseenUpdates && (
                <span className="h-1.5 w-1.5 rounded-full bg-[#3b82f6]" />
              )}
              <ArrowDown className="h-3.5 w-3.5" />
              <span>{hasUnseenUpdates ? 'Cập nhật mới' : 'Mới nhất'}</span>
            </button>
          </div>
        )}

        {/* Active Conversation Composer */}
        {activeView === 'session' && activeSessionId && (
          <Composer
            prompt={prompt}
            onPromptChange={updatePrompt}
            promptHistory={promptHistory}
            images={images}
            onAddImages={handleAddImages}
            onRemoveImage={(idx) => setImages((prev) => prev.filter((_, i) => i !== idx))}
            configOptions={detail?.configOptions ?? []}
            slashCommands={mergedSlashCommands}
            contextPct={contextPct}
            activeCwd={detail?.summary.projectPath}
            defaultMode={settings.defaultMode}
            enterToSend={settings.enterToSend}
            isRunning={isRunning}
            onSend={() => void handleSend()}
            onCancel={() => void handleCancel()}
            onConfigChange={(opt, val) => void handleConfigChange(opt, val)}
          />
        )}
      </main>

      {/* Desktop toggleable Right Changes/Inspector Drawer + Vaul-style Drag-to-Dismiss Mobile Sheet */}
      {activeView === 'session' && inspectorOpen && detail && (
        <>
          <div className="hidden lg:block h-full">
            <InspectorDrawer
              detail={detail}
              turns={turns}
              fileChanges={fileChanges}
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              onJumpToTurn={handleJumpToTurn}
              onClose={() => setInspectorOpen(false)}
            />
          </div>
          <div
            ref={sheetBackdropRef}
            className="fixed inset-0 z-40 flex items-end bg-[var(--bg-backdrop)] lg:hidden will-change-[opacity]"
          >
            <div onClick={() => setInspectorOpen(false)} className="fixed inset-0" />
            <div
              ref={sheetRef}
              className="gh-sheet-in relative z-10 max-h-[78dvh] w-full overflow-hidden rounded-t-2xl bg-[var(--bg-sidebar)] shadow-[var(--shadow-modal)] will-change-transform"
            >
              <div
                onTouchStart={(e) => {
                  const t = e.touches[0];
                  if (!t || !sheetRef.current) return;
                  sheetDragRef.current = { y: t.clientY, t: performance.now() };
                  sheetRef.current.style.transition = 'none';
                  if (sheetBackdropRef.current) sheetBackdropRef.current.style.transition = 'none';
                }}
                onTouchMove={(e) => {
                  const st = sheetDragRef.current;
                  const t = e.touches[0];
                  if (!st || !t || !sheetRef.current) return;
                  const dy = t.clientY - st.y;
                  const offset = dy > 0 ? dy : dy * 0.18;
                  sheetRef.current.style.transform = `translate3d(0, ${offset}px, 0)`;
                  if (sheetBackdropRef.current && dy > 0) {
                    const h = Math.max(240, sheetRef.current.offsetHeight || 480);
                    const alpha = Math.max(0.15, 1 - dy / h);
                    sheetBackdropRef.current.style.opacity = alpha.toFixed(3);
                  }
                }}
                onTouchEnd={(e) => {
                  const st = sheetDragRef.current;
                  sheetDragRef.current = null;
                  const el = sheetRef.current;
                  const bd = sheetBackdropRef.current;
                  if (!st || !el) return;
                  const t = e.changedTouches[0];
                  const dy = t ? t.clientY - st.y : 0;
                  const dt = Math.max(1, performance.now() - st.t);
                  const shouldDismiss = dy > 88 || (dy > 32 && dy / dt > 0.45);
                  el.style.transition = 'transform 220ms var(--ease-out-expo)';
                  if (bd) bd.style.transition = 'opacity 220ms var(--ease-out-expo)';
                  if (shouldDismiss) {
                    el.style.transform = 'translate3d(0, 100%, 0)';
                    if (bd) bd.style.opacity = '0';
                    window.setTimeout(() => setInspectorOpen(false), 200);
                  } else {
                    el.style.transform = 'translate3d(0, 0, 0)';
                    if (bd) bd.style.opacity = '1';
                  }
                }}
                className="flex cursor-grab items-center justify-center py-2.5 active:cursor-grabbing"
              >
                <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
              </div>
              <div className="h-[72dvh] [&>aside]:w-full [&>aside]:border-l-0">
                <InspectorDrawer
                  detail={detail}
                  turns={turns}
                  fileChanges={fileChanges}
                  activeTab={inspectorTab}
                  onChangeTab={setInspectorTab}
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
        onSelectSession={(id) => void openSession(id)}
        onOpenNewConversation={(pk) => openNewConversation(pk)}
        onOpenCustomizations={() => openCustomizations()}
        onOpenSettings={() => setSettingsOpen(true)}
        onToggleTheme={toggleTheme}
        onOpenPairModal={() => setPairModalOpen(true)}
        onSync={() => void handleSync()}
      />

      <Suspense fallback={null}>
        {settingsOpen && (
          <SettingsModal
            open={settingsOpen}
            settings={settings}
            health={health}
            theme={theme}
            wsConnected={wsConnected}
            onClose={() => setSettingsOpen(false)}
            onSaveSettings={handleSaveSettings}
            onChangeTheme={setTheme}
          />
        )}

        {pairModalOpen && (
          <MobilePairModal open={pairModalOpen} onClose={() => setPairModalOpen(false)} />
        )}
      </Suspense>

      {toast && (
        <div
          className={`gh-popover-in fixed bottom-4 right-4 z-50 rounded-xl border px-3.5 py-2.5 text-[12.5px] shadow-[var(--shadow-popover)] backdrop-blur-md ${
            toast.kind === 'error'
              ? 'border-[var(--status-error)]/35 bg-[var(--status-error-bg)] text-[var(--status-error)]'
              : 'border-[var(--border-strong)] bg-[var(--bg-elevated)]/95 text-[var(--ink-primary)]'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}
