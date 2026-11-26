import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, Loader2, Lock } from 'lucide-react';
import { api } from './api';
import { CommandPalette } from './components/CommandPalette';
import { Composer, type PendingImage } from './components/Composer';
import { InspectorDrawer } from './components/InspectorDrawer';
import { NewConversationView } from './components/NewConversationView';
import { type MainViewKind, Sidebar } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { TurnTimeline } from './components/TurnTimeline';
import {
  exportConversationMarkdown,
  extractSessionFileChanges,
  groupTimelineIntoTurns,
} from './domain/turn-grouping';
import { useHubRealtime } from './hooks/useHubRealtime';
import { useIsDesktop } from './hooks/useIsDesktop';
import { useKeyboardNavigation } from './hooks/useKeyboardNavigation';
import { useMobileGestures } from './hooks/useMobileGestures';
import { useSessionCache } from './hooks/useSessionCache';
import { useSmartAutoScroll } from './hooks/useSmartAutoScroll';
import { useTheme } from './hooks/useTheme';
import type {
  ApprovalRequest,
  ConfigOption,
  CustomizationsResponse,
  HubHealthResponse,
  HubSettings,
  ProjectGroup,
  SessionDetail,
  SlashCommandInfo,
} from './types';

const CustomizationsView = lazy(() =>
  import('./components/CustomizationsView').then((m) => ({ default: m.CustomizationsView }))
);
const MobilePairModal = lazy(() =>
  import('./components/MobilePairModal').then((m) => ({ default: m.MobilePairModal }))
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal }))
);

interface NavEntry {
  view: MainViewKind;
  sessionId: string | null;
  projectKey?: string | null;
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

export default function App() {
  const { theme, setTheme, toggleTheme } = useTheme();
  const isDesktop = useIsDesktop();
  const { getCached, storeCached, prefetchSession } = useSessionCache();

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

  const [navHistory, setNavHistory] = useState<NavEntry[]>([{ view: 'new', sessionId: null }]);
  const [navIdx, setNavIdx] = useState(0);

  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);
  const [sending, setSending] = useState(false);
  const [promptHistory, setPromptHistory] = useState<string[]>([]);
  const [draftConfig, setDraftConfig] = useState({
    model: 'gemini-4-neon',
    thoughtLevel: 'xhigh',
    mode: 'turbo',
  });
  const [revealTurnIndex, setRevealTurnIndex] = useState<number | null>(null);

  const [toast, setToast] = useState<{ msg: string; kind: 'info' | 'error' } | null>(null);
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'info' | 'changes'>('info');
  const [commandOpen, setCommandOpen] = useState(false);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const activeIdRef = useRef<string | null>(null);
  const draftsByKeyRef = useRef<Record<string, string>>({});
  const scrollPosBySessionRef = useRef<Map<string, { scrollTop: number; pinned: boolean }>>(
    new Map()
  );
  const progressBarRef = useRef<HTMLDivElement | null>(null);

  activeIdRef.current = activeSessionId;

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

  const {
    mainRef,
    mobileUnderlayRef,
    mobileScrimRef,
    sheetRef,
    sheetBackdropRef,
    mainTouchHandlers,
    sheetHandleTouchHandlers,
  } = useMobileGestures({
    isDesktop,
    onNavigateBackToInbox: () => setMobileShowContent(false),
    onDismissSheet: () => setInspectorOpen(false),
  });

  // Per-session draft isolation
  const activeDraftKey = activeView === 'session' && activeSessionId ? activeSessionId : '__new__';
  const prevDraftKeyRef = useRef(activeDraftKey);
  const updatePrompt = useCallback((next: string) => {
    draftsByKeyRef.current[prevDraftKeyRef.current] = next;
    setPrompt(next);
  }, []);

  useEffect(() => {
    if (prevDraftKeyRef.current !== activeDraftKey) {
      prevDraftKeyRef.current = activeDraftKey;
      setPrompt(draftsByKeyRef.current[activeDraftKey] ?? '');
    }
  }, [activeDraftKey]);

  // Pre-warm lazy modal chunks during browser idle time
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

  useEffect(() => {
    document.documentElement.setAttribute('data-font-scale', settings.fontScale);
  }, [settings.fontScale]);

  const showToast = useCallback((msg: string, kind: 'info' | 'error' = 'error') => {
    setToast({ msg, kind });
    window.setTimeout(
      () => setToast((cur) => (cur?.msg === msg ? null : cur)),
      kind === 'info' ? 2400 : 3800
    );
  }, []);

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

  const pushNav = useCallback(
    (entry: NavEntry) => {
      setNavHistory((prev) => {
        const sliced = prev.slice(0, navIdx + 1);
        const last = sliced[sliced.length - 1];
        if (last && last.view === entry.view && last.sessionId === entry.sessionId) return sliced;
        const next = [...sliced, entry].slice(-30);
        setNavIdx(next.length - 1);
        return next;
      });
    },
    [navIdx]
  );

  // Auto-pair from `#token=...` and scrub secret from URL immediately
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
      setCustomizations(await api.customizations());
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
        if (s.theme === 'dark' || s.theme === 'light') setTheme(s.theme);
      })
      .catch(() => undefined);
  }, [authenticated, refreshProjects, refreshCustomizations, setTheme]);

  const {
    wsConnected,
    streamText,
    streamThought,
    liveTools,
    sendWs,
    setLastSeq,
    resetStreamState,
  } = useHubRealtime({
    authenticated,
    activeSessionId,
    soundNotifications: settings.soundNotifications,
    getCached,
    storeCached,
    refreshProjects,
    followIfPinned,
    setProjects,
    setDetail,
    setApprovals,
    setSending,
    showToast,
  });

  const openSession = useCallback(
    async (sessionId: string, recordHistory = true) => {
      const prevId = activeIdRef.current;
      if (prevId && prevId !== sessionId) {
        scrollPosBySessionRef.current.set(prevId, getScrollSnapshot());
        sendWs({ type: 'unsubscribe', session_id: prevId });
      }
      setActiveView('session');
      setMobileShowContent(true);
      setActiveSessionId(sessionId);
      resetStreamState();
      if (recordHistory) pushNav({ view: 'session', sessionId });

      const cachedEntry = getCached(sessionId);
      const cached = cachedEntry?.detail;
      if (cached) {
        setDetail(cached);
        setApprovals(cached.pendingApprovals);
        setLoadingSession(false);
        setLastSeq(cached.latestSeq);
        sendWs({ type: 'subscribe', session_id: sessionId, after_seq: cached.latestSeq });
      } else {
        setLoadingSession(true);
      }

      try {
        const res = await api.getSession(sessionId, cachedEntry?.etag ?? null);
        if (!res.notModified) {
          const d = res.detail;
          storeCached(d, res.etag);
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
          setLastSeq(d.latestSeq);
          if (!cached) {
            sendWs({ type: 'subscribe', session_id: sessionId, after_seq: d.latestSeq });
          }
        }
        api
          .attachSession(sessionId)
          .then((att) => {
            if (att.configOptions.length > 0) {
              setDetail((cur) => {
                if (!cur || cur.summary.id !== sessionId) return cur;
                const updated = { ...cur, configOptions: att.configOptions };
                storeCached(updated);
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
    [showToast, resetStreamState, pushNav, getCached, storeCached, getScrollSnapshot, sendWs, setLastSeq]
  );

  // Restore saved mid-history scroll offset OR snap to bottom + immediately sync progress bar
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
      if (activeIdRef.current) {
        scrollPosBySessionRef.current.set(activeIdRef.current, getScrollSnapshot());
      }
      if (projectKey) setSelectedNewProjectKey(projectKey);
      setActiveView('new');
      setMobileShowContent(true);
      setActiveSessionId(null);
      setInspectorOpen(false);
      if (recordHistory) {
        pushNav({ view: 'new', sessionId: null, projectKey: projectKey ?? null });
      }
    },
    [pushNav, getScrollSnapshot]
  );

  const openCustomizations = useCallback(
    (recordHistory = true) => {
      if (activeIdRef.current) {
        scrollPosBySessionRef.current.set(activeIdRef.current, getScrollSnapshot());
      }
      setActiveView('customizations');
      setMobileShowContent(true);
      setInspectorOpen(false);
      void refreshCustomizations();
      if (recordHistory) {
        pushNav({ view: 'customizations', sessionId: activeIdRef.current });
      }
    },
    [pushNav, refreshCustomizations, getScrollSnapshot]
  );

  const navigateHistory = useCallback(
    (delta: -1 | 1) => {
      const targetIdx = navIdx + delta;
      if (targetIdx < 0 || targetIdx >= navHistory.length) return;
      const entry = navHistory[targetIdx];
      setNavIdx(targetIdx);
      if (entry.view === 'session' && entry.sessionId) void openSession(entry.sessionId, false);
      else if (entry.view === 'customizations') openCustomizations(false);
      else openNewConversation(entry.projectKey ?? undefined, false);
    },
    [navIdx, navHistory, openSession, openCustomizations, openNewConversation]
  );

  useKeyboardNavigation({
    activeView,
    hasActiveDetail: Boolean(detail),
    scrollContainerRef,
    onToggleCommandPalette: useCallback(() => setCommandOpen((v) => !v), []),
    onOpenNewConversation: useCallback(() => openNewConversation(), [openNewConversation]),
    onToggleDesktopSidebar: useCallback(() => setDesktopSidebarOpen((v) => !v), []),
    onToggleSettings: useCallback(() => setSettingsOpen((v) => !v), []),
    onToggleInspector: useCallback(() => setInspectorOpen((v) => !v), []),
    onNavigateHistory: navigateHistory,
    onJumpToBottomSmooth: jumpToBottomSmooth,
  });

  const detailItems = detail?.items;
  const turns = useMemo(
    () => (detailItems ? groupTimelineIntoTurns(detailItems) : []),
    [detailItems]
  );
  const fileChanges = useMemo(() => extractSessionFileChanges(turns), [turns]);
  const liveToolsList = useMemo(() => Object.values(liveTools), [liveTools]);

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

  const recordPromptHistory = (text: string) => {
    if (!text) return;
    setPromptHistory((prev) =>
      prev[prev.length - 1] === text ? prev : [...prev.slice(-29), text]
    );
  };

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

    recordPromptHistory(text);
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
    recordPromptHistory(text);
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
    detail?.summary.status === 'running' || detail?.summary.status === 'cancelling' || sending;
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

      {!isDesktop && (
        <div
          ref={mobileUnderlayRef}
          aria-hidden={mobileShowContent}
          style={
            mobileShowContent
              ? { visibility: 'hidden', transform: 'translate3d(-22%, 0, 0)' }
              : undefined
          }
          className={
            mobileShowContent ? 'fixed inset-0 z-0 will-change-transform' : 'relative h-full w-full'
          }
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

      <main
        ref={mainRef}
        {...mainTouchHandlers}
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
                  if (activeSessionId) setActiveView('session');
                  else openNewConversation();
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

        {activeView === 'session' && activeSessionId && showJumpPill && (
          <div className="pointer-events-none absolute inset-x-0 bottom-[104px] z-20 flex justify-center">
            <button
              type="button"
              onClick={jumpToBottomSmooth}
              className="gh-popover-in gh-pressable pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)]/92 px-3 py-1.5 text-[12px] font-medium text-[var(--ink-primary)] shadow-[var(--shadow-popover)] backdrop-blur-md hover:bg-[var(--bg-hover)]"
            >
              {hasUnseenUpdates && <span className="h-1.5 w-1.5 rounded-full bg-[#3b82f6]" />}
              <ArrowDown className="h-3.5 w-3.5" />
              <span>{hasUnseenUpdates ? 'Cập nhật mới' : 'Mới nhất'}</span>
            </button>
          </div>
        )}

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
                {...sheetHandleTouchHandlers}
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
