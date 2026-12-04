import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  Brain,
  Check,
  ChevronDown,
  Clock,
  Folder,
  GitBranch,
  History,
  ImagePlus,
  Layers,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { BrandMark } from './BrandMark';
import { HARNESS_ACCENT_CLASS, HarnessIcon } from './HarnessIcon';
import { formatRelativeTime, type ConversationTurn } from '../domain/turn-grouping';
import { useDismissible } from '../hooks/useDismissible';
import { useI18n } from '../i18n';
import type {
  ApprovalGate,
  ApprovalRequest,
  ButlerAutonomyLevel,
  ButlerConfig,
  ButlerPing,
  ButlerRecipe,
  ButlerStatusResponse,
  FleetNodeProjects,
  HubHealthResponse,
  ProjectGroup,
  ProviderAccount,
  ProviderKind,
  ProviderStatusInfo,
  SessionDetail,
  ToolCallInfo,
  WorktreeMode,
} from '../types';
import { StatusGlyph } from './StatusGlyph';
import { TurnTimeline } from './TurnTimeline';

const PROVIDER_SHORT: Record<ProviderKind, string> = {
  antigravity: 'AGY',
  claude_code: 'CC',
  codex: 'CX',
  open_code: 'OC',
  neko_core: 'NK',
};

const PROVIDER_LABEL: Record<ProviderKind, string> = {
  antigravity: 'Antigravity',
  claude_code: 'Claude Code',
  codex: 'Codex',
  open_code: 'OpenCode',
  neko_core: 'Neko Core',
};

const QUICK_INTENTS_VI = [
  'Tóm tắt tình hình các phiên và máy đang chạy giúp tôi',
  'Giao Claude làm giao diện và Codex viết test trên nhánh riêng',
  'Rà soát dự án hiện tại và đề xuất việc ưu tiên cao nhất',
];

const QUICK_INTENTS_EN = [
  'Summarize active sessions and connected machines',
  'Assign Claude to UI and Codex to tests on separate branches',
  'Audit the current project and propose top-priority next steps',
];

export function ButlerView({
  health,
  projects,
  fleetNodes,
  providerAccounts,
  butlerDetail,
  butlerTurns,
  butlerLiveTools,
  butlerStreamThought,
  butlerStreamText,
  butlerIsRunning,
  butlerApprovals,
  scrollContainerRef: _scrollContainerRef,
  autoExpandActive,
  showThoughtsByDefault,
  onAttachButlerSession,
  onSelectSession,
  onRespondApproval,
  onCancelButler,
  onRefreshProjects,
  onToast,
}: {
  health: HubHealthResponse | null;
  projects: ProjectGroup[];
  fleetNodes?: FleetNodeProjects[];
  providerAccounts: ProviderAccount[];
  butlerDetail: SessionDetail | null;
  butlerTurns: ConversationTurn[];
  butlerLiveTools: ToolCallInfo[];
  butlerStreamThought: string;
  butlerStreamText: string;
  butlerIsRunning: boolean;
  butlerApprovals: ApprovalRequest[];
  scrollContainerRef: React.RefObject<HTMLDivElement | null>;
  autoExpandActive: boolean;
  showThoughtsByDefault: boolean;
  onAttachButlerSession: (sessionId: string) => void;
  onSelectSession: (sessionId: string) => void;
  onRespondApproval: (requestId: string, optionId: string | null, cancelled: boolean) => void;
  onCancelButler: () => void;
  onRefreshProjects: () => Promise<void>;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}) {
  const { locale, m } = useI18n();
  const [status, setStatus] = useState<ButlerStatusResponse | null>(null);
  const [config, setConfig] = useState<ButlerConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingCfg, setSavingCfg] = useState(false);

  // Calm popovers (hidden by default — Poke + Orca chat-first workspace)
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'memory' | 'rules'>('general');
  const [recipesOpen, setRecipesOpen] = useState(false);
  const [activityOpen, setActivityOpen] = useState(false);
  const [harnessMenuOpen, setHarnessMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);
  const [memoryBarOpen, setMemoryBarOpen] = useState(false);
  const [spawnOpen, setSpawnOpen] = useState(false);
  const [crossOpen, setCrossOpen] = useState(false);
  const [optimisticText, setOptimisticText] = useState<string | null>(null);
  const [optimisticTurnBase, setOptimisticTurnBase] = useState<number>(0);

  // Quick Memory & Plain-Language Recipe state (Poke UX)
  const [quickMemory, setQuickMemory] = useState('');
  const [savingMemory, setSavingMemory] = useState(false);
  const [newRecipeTitle, setNewRecipeTitle] = useState('');
  const [newRecipeInstr, setNewRecipeInstr] = useState('');
  const [newRecipeMins, setNewRecipeMins] = useState(30);
  const [savingRecipe, setSavingRecipe] = useState(false);
  const [busyRecipeId, setBusyRecipeId] = useState<string | null>(null);

  const harnessMenuRef = useRef<HTMLDivElement | null>(null);
  const historyMenuRef = useRef<HTMLDivElement | null>(null);
  const quickMenuRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const butlerScrollRef = useRef<HTMLDivElement | null>(null);
  const closeHarnessMenu = useCallback(() => setHarnessMenuOpen(false), []);
  const closeHistoryMenu = useCallback(() => setHistoryOpen(false), []);
  const closeQuickMenu = useCallback(() => setQuickMenuOpen(false), []);
  useDismissible(harnessMenuOpen, closeHarnessMenu, harnessMenuRef);
  useDismissible(historyOpen, closeHistoryMenu, historyMenuRef);
  useDismissible(quickMenuOpen, closeQuickMenu, quickMenuRef);

  // Composer state
  const [butlerInput, setButlerInput] = useState('');
  const [pendingImages, setPendingImages] = useState<
    { dataBase64: string; mimeType: string; name?: string }[]
  >([]);
  const [sendingButler, setSendingButler] = useState(false);
  const [selectedCwd, setSelectedCwd] = useState<string>('');

  // Quick Worker Dispatch form
  const [spawnNodeId, setSpawnNodeId] = useState<string>('self');
  const [spawnProvider, setSpawnProvider] = useState<ProviderKind>('claude_code');
  const [spawnAccountId, setSpawnAccountId] = useState<string>('');
  const [spawnRole, setSpawnRole] = useState('');
  const [spawnPrompt, setSpawnPrompt] = useState('');
  const [spawning, setSpawning] = useState(false);

  // Quick Cross-Harness Send form
  const [crossTargetId, setCrossTargetId] = useState('');
  const [crossText, setCrossText] = useState('');
  const [sendingCross, setSendingCross] = useState(false);

  // Gate actions
  const [busyGateId, setBusyGateId] = useState<string | null>(null);
  const [gateFeedback, setGateFeedback] = useState<Record<string, string>>({});

  const selectableProjects = useMemo(() => projects.filter((p) => Boolean(p.path)), [projects]);
  const selectableProjectsRef = useRef(selectableProjects);
  selectableProjectsRef.current = selectableProjects;

  const loadButler = useCallback(async () => {
    try {
      const data = await api.getButler();
      setStatus(data);
      setConfig((prev) => prev ?? data.config);
      setSelectedCwd(
        (cur) => cur || data.config.defaultCwd || selectableProjectsRef.current[0]?.path || ''
      );
      if (data.butlerSession?.id) {
        onAttachButlerSession(data.butlerSession.id);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to load Butler', 'error');
    } finally {
      setLoading(false);
    }
  }, [onToast, onAttachButlerSession]);

  useEffect(() => {
    void loadButler();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadButler();
      }
    }, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void loadButler();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loadButler]);

  const providers = useMemo<ProviderStatusInfo[]>(() => {
    const live = health?.providers;
    if (live && live.length > 0) return live;
    return (['antigravity', 'claude_code', 'codex', 'open_code', 'neko_core'] as ProviderKind[]).map(
      (p) => ({
        provider: p,
        name: PROVIDER_LABEL[p],
        badge: PROVIDER_SHORT[p],
        available: p === 'antigravity',
      })
    );
  }, [health?.providers]);

  const accountsForButler = useMemo(
    () => providerAccounts.filter((a) => a.provider === (config?.provider ?? 'antigravity')),
    [providerAccounts, config?.provider]
  );

  const accountsForSpawn = useMemo(
    () => providerAccounts.filter((a) => a.provider === spawnProvider),
    [providerAccounts, spawnProvider]
  );

  const allSessions = useMemo(() => {
    const list = projects.flatMap((g) => g.sessions);
    list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return list.slice(0, 40);
  }, [projects]);

  const persistConfig = useCallback(
    async (next: ButlerConfig) => {
      setConfig(next);
      setSavingCfg(true);
      try {
        const res = await api.updateButler(next);
        setConfig(res.config);
        setStatus((cur) => (cur ? { ...cur, config: res.config } : cur));
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'Failed to update Butler', 'error');
      } finally {
        setSavingCfg(false);
      }
    },
    [onToast]
  );

  const attachImageFiles = useCallback(
    (files: FileList | File[]) => {
      const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (list.length === 0) return;
      for (const file of list.slice(0, 4)) {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === 'string' ? reader.result : '';
          const commaIdx = result.indexOf(',');
          const b64 = commaIdx >= 0 ? result.slice(commaIdx + 1) : '';
          if (!b64) return;
          setPendingImages((cur) =>
            cur.length >= 4
              ? cur
              : [...cur, { dataBase64: b64, mimeType: file.type || 'image/png', name: file.name }]
          );
        };
        reader.readAsDataURL(file);
      }
    },
    []
  );

  const sendTextToButler = async (
    text: string,
    resetSession = false,
    imagesOverride?: { dataBase64: string; mimeType: string; name?: string }[]
  ) => {
    const trimmed = text.trim();
    const imgs = imagesOverride ?? pendingImages;
    if ((!trimmed && imgs.length === 0) || sendingButler) return;
    setSendingButler(true);
    setOptimisticTurnBase(resetSession ? 0 : butlerTurns.length);
    setOptimisticText(trimmed || (locale === 'vi' ? 'Xem ảnh đính kèm và hỗ trợ tôi.' : 'Review the attached image and help me.'));
    setButlerInput('');
    if (!imagesOverride) setPendingImages([]);
    try {
      const res = await api.sendButlerMessage({
        text: trimmed,
        cwd: selectedCwd || selectableProjects[0]?.path || undefined,
        resetSession,
        images: imgs.length > 0 ? imgs : undefined,
      });
      onAttachButlerSession(res.session.id);
      await Promise.all([loadButler(), onRefreshProjects()]);
    } catch (err) {
      setOptimisticText(null);
      setButlerInput((cur) => cur || trimmed);
      if (!imagesOverride && imgs.length > 0) setPendingImages(imgs);
      onToast(err instanceof Error ? err.message : 'Failed to send to Butler', 'error');
    } finally {
      setSendingButler(false);
    }
  };

  useEffect(() => {
    if (!optimisticText) return;
    if (status?.butlerSession?.id !== butlerDetail?.summary.id) return;
    const lastUserText = butlerTurns[butlerTurns.length - 1]?.userMessage?.text?.trim();
    if (
      butlerTurns.length > optimisticTurnBase ||
      (lastUserText && lastUserText === optimisticText.trim())
    ) {
      setOptimisticText(null);
    }
  }, [
    optimisticText,
    optimisticTurnBase,
    butlerTurns,
    status?.butlerSession?.id,
    butlerDetail?.summary.id,
  ]);

  useEffect(() => {
    const el = butlerScrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [butlerTurns.length, butlerStreamText, optimisticText]);

  const handleSendToButler = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendTextToButler(butlerInput);
  };

  const handleResetButlerThread = async () => {
    if (!config) return;
    setOptimisticText(null);
    setHistoryOpen(false);
    await persistConfig({ ...config, butlerSessionId: undefined });
    setStatus((cur) => (cur ? { ...cur, butlerSession: undefined } : cur));
    setSettingsOpen(false);
    onToast(m.butler.newThread, 'info');
  };

  const handleResumeButlerThread = async (sessionId: string, provider: ProviderKind) => {
    if (!config) return;
    setOptimisticText(null);
    setHistoryOpen(false);
    const nextCfg: ButlerConfig = {
      ...config,
      provider,
      butlerSessionId: sessionId,
    };
    setConfig(nextCfg);
    try {
      const res = await api.updateButler(nextCfg);
      setConfig(res.config);
      onAttachButlerSession(sessionId);
      await loadButler();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to switch Butler thread', 'error');
    }
  };

  const handleRetryWithFallbackEngine = async (fallbackProvider: ProviderKind) => {
    if (!config || sendingButler) return;
    const provMeta = providers.find((p) => p.provider === fallbackProvider);
    const lastPrompt =
      butlerTurns[butlerTurns.length - 1]?.userMessage?.text?.trim() || butlerInput.trim();
    const nextCfg: ButlerConfig = {
      ...config,
      provider: fallbackProvider,
      model: provMeta?.defaultModel || provMeta?.models?.[0]?.modelId || undefined,
      accountId: undefined,
      butlerSessionId: undefined,
    };
    await persistConfig(nextCfg);
    setStatus((cur) => (cur ? { ...cur, butlerSession: undefined } : cur));
    if (lastPrompt) {
      await sendTextToButler(lastPrompt, true);
    }
  };

  const handleSpawnWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!spawnPrompt.trim() || spawning) return;
    const cwd = selectedCwd || selectableProjects[0]?.path || '.';
    setSpawning(true);
    try {
      const targetNode = (fleetNodes ?? []).find((n) => n.nodeId === spawnNodeId);
      const effectiveCwd =
        spawnNodeId !== 'self' && targetNode
          ? targetNode.projects.find((p) => Boolean(p.path))?.path || cwd
          : cwd;
      const res = await api.busSpawn({
        cwd: effectiveCwd,
        targetNodeId: spawnNodeId !== 'self' ? spawnNodeId : undefined,
        provider: spawnProvider,
        accountId: spawnNodeId === 'self' ? spawnAccountId || undefined : undefined,
        worktreeMode: config?.worktreePolicy ?? 'isolated',
        roleLabel: spawnRole.trim() || undefined,
        prompt: spawnPrompt.trim(),
      });
      setSpawnPrompt('');
      setSpawnRole('');
      setSpawnOpen(false);
      setActivityOpen(true);
      await Promise.all([loadButler(), onRefreshProjects()]);
      onToast(
        `${res.session.roleLabel || res.session.title} (${PROVIDER_SHORT[res.session.provider]})`,
        'info'
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Spawn failed', 'error');
    } finally {
      setSpawning(false);
    }
  };

  const handleSendCross = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!crossTargetId || !crossText.trim() || sendingCross) return;
    setSendingCross(true);
    try {
      await api.busSend({
        fromSessionId: status?.butlerSession?.id,
        toSessionId: crossTargetId,
        text: crossText.trim(),
      });
      setCrossText('');
      setCrossOpen(false);
      setActivityOpen(true);
      await loadButler();
      onToast(m.common.saved, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Cross-harness send failed', 'error');
    } finally {
      setSendingCross(false);
    }
  };

  const handleApproveGate = async (gate: ApprovalGate) => {
    setBusyGateId(gate.id);
    try {
      const res = await api.approveGate(gate.id);
      await Promise.all([loadButler(), onRefreshProjects()]);
      onToast(res.message || m.common.saved, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Merge failed', 'error');
    } finally {
      setBusyGateId(null);
    }
  };

  const handleRejectGate = async (gate: ApprovalGate, discardWorktree: boolean) => {
    setBusyGateId(gate.id);
    try {
      const note = gateFeedback[gate.id]?.trim() || undefined;
      await api.rejectGate(gate.id, { note, discardWorktree });
      setGateFeedback((prev) => ({ ...prev, [gate.id]: '' }));
      await loadButler();
      onToast(m.common.saved, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Gate update failed', 'error');
    } finally {
      setBusyGateId(null);
    }
  };

  // Poke Proactive Ping & Recipe & Memory handlers
  const handleDismissPing = async (pingId: string) => {
    try {
      await api.dismissButlerPing(pingId);
      setStatus((cur) =>
        cur
          ? {
              ...cur,
              pings: cur.pings.filter((p) => p.id !== pingId),
              unreadPingsCount: Math.max(0, cur.unreadPingsCount - 1),
            }
          : cur
      );
      void onRefreshProjects();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Dismiss failed', 'error');
    }
  };

  const handleDismissAllPings = async () => {
    try {
      await api.dismissAllButlerPings();
      setStatus((cur) => (cur ? { ...cur, pings: [], unreadPingsCount: 0 } : cur));
      void onRefreshProjects();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Clear pings failed', 'error');
    }
  };

  const handleActOnPing = async (ping: ButlerPing) => {
    await handleDismissPing(ping.id);
    if (ping.suggestedPrompt) {
      await sendTextToButler(ping.suggestedPrompt);
    } else if (ping.sessionId) {
      onSelectSession(ping.sessionId);
    }
  };

  const handleQuickMemoryAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickMemory.trim() || savingMemory) return;
    setSavingMemory(true);
    try {
      const res = await api.appendButlerMemory(quickMemory.trim());
      setConfig(res.config);
      setStatus((cur) => (cur ? { ...cur, config: res.config } : cur));
      setQuickMemory('');
      onToast(m.common.saved, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Memory save failed', 'error');
    } finally {
      setSavingMemory(false);
    }
  };

  const handleToggleRecipe = async (recipe: ButlerRecipe) => {
    setBusyRecipeId(recipe.id);
    try {
      await api.updateButlerRecipe(recipe.id, {
        title: recipe.title,
        instruction: recipe.instruction,
        intervalMins: recipe.intervalMins,
        enabled: !recipe.enabled,
        targetNodeId: recipe.targetNodeId,
      });
      await loadButler();
      onToast(m.common.saved, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Recipe update failed', 'error');
    } finally {
      setBusyRecipeId(null);
    }
  };

  const handleCreateRecipe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRecipeTitle.trim() || !newRecipeInstr.trim() || savingRecipe) return;
    setSavingRecipe(true);
    try {
      await api.createButlerRecipe({
        title: newRecipeTitle.trim(),
        instruction: newRecipeInstr.trim(),
        intervalMins: newRecipeMins,
        enabled: true,
      });
      setNewRecipeTitle('');
      setNewRecipeInstr('');
      await loadButler();
      onToast(m.common.saved, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Recipe create failed', 'error');
    } finally {
      setSavingRecipe(false);
    }
  };

  const handleDeleteRecipe = async (id: string) => {
    setBusyRecipeId(id);
    try {
      await api.deleteButlerRecipe(id);
      await loadButler();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Recipe delete failed', 'error');
    } finally {
      setBusyRecipeId(null);
    }
  };

  const handleRunRecipeNow = async (recipe: ButlerRecipe) => {
    setBusyRecipeId(recipe.id);
    try {
      const res = await api.runButlerRecipeNow(recipe.id);
      onAttachButlerSession(res.session.id);
      setRecipesOpen(false);
      await Promise.all([loadButler(), onRefreshProjects()]);
      onToast(recipe.title, 'info');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Run recipe failed', 'error');
    } finally {
      setBusyRecipeId(null);
    }
  };

  if (loading && !config) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-[var(--ink-muted)]">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        {m.butler.title}
      </div>
    );
  }

  const activeCfg = config!;
  const pendingGates = status?.pendingGates ?? [];
  const workers = status?.workers ?? [];
  const recentMessages = status?.recentMessages ?? [];
  const pings = status?.pings ?? [];
  const recipes = status?.recipes ?? [];
  const activeRecipesCount = recipes.filter((r) => r.enabled).length;
  const activityCount = workers.length + recentMessages.length;
  const hasRealTurns = Boolean(
    status?.butlerSession &&
      butlerDetail &&
      butlerDetail.summary.id === status.butlerSession.id &&
      (butlerTurns.length > 0 || butlerIsRunning)
  );
  const hasLiveButlerChat = hasRealTurns || Boolean(optimisticText);
  const activeProviderMeta = providers.find((p) => p.provider === activeCfg.provider);
  const availableModelsForButler =
    activeCfg.provider === 'antigravity'
      ? health?.availableModels ?? activeProviderMeta?.models ?? []
      : activeProviderMeta?.models ?? [];
  const activeModelObj =
    availableModelsForButler.find((x) => x.modelId === activeCfg.model) ??
    availableModelsForButler.find((x) => x.modelId === activeProviderMeta?.defaultModel) ??
    availableModelsForButler[0];
  const onlineHarnessesCount = providers.filter((p) => p.available).length;
  const onlineDevicesCount = Math.max(
    1,
    (fleetNodes ?? []).filter((n) => n.online).length
  );
  const runningSessionsCount = allSessions.filter(
    (s) => !s.isButler && (s.status === 'running' || s.status === 'needs_approval')
  ).length;
  const quickIntents = locale === 'vi' ? QUICK_INTENTS_VI : QUICK_INTENTS_EN;

  return (
    <div
      data-butler-view
      className="mx-auto flex h-full w-full max-w-[760px] flex-col pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    >
      {/* Clean 1-Line Chief-of-Staff Header (Engine + Model · New · Automations · Settings) */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)]">
            <BrandMark size={19} pose={butlerIsRunning ? 'tilt' : 'peek'} />
          </div>

          {/* 1-Stop Harness & Model Picker */}
          <div ref={harnessMenuRef} className="relative min-w-0">
            <button
              type="button"
              data-butler-harness-trigger
              onClick={() => setHarnessMenuOpen((v) => !v)}
              className="gh-pressable-subtle inline-flex max-w-full items-center gap-1.5 rounded-lg px-2 py-1 text-[13.5px] font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <HarnessIcon
                provider={activeCfg.provider}
                size={14}
                className={HARNESS_ACCENT_CLASS[activeCfg.provider]}
              />
              <span className="truncate">{PROVIDER_LABEL[activeCfg.provider]}</span>
              {activeModelObj && (
                <span className="hidden sm:inline max-w-[160px] truncate text-[12px] font-normal text-[var(--ink-muted)]">
                  · {activeModelObj.name}
                </span>
              )}
              <ChevronDown
                className={`h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
                  harnessMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {harnessMenuOpen && (
              <div
                data-butler-harnesses
                className="gh-popover-down absolute left-0 top-full mt-1.5 z-40 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] space-y-1"
              >
                <div className="space-y-0.5">
                  {providers.map((prov) => {
                    const selected = prov.provider === activeCfg.provider;
                    return (
                      <button
                        key={prov.provider}
                        type="button"
                        disabled={!prov.available}
                        onClick={() => {
                          void persistConfig({
                            ...activeCfg,
                            provider: prov.provider,
                            model: prov.defaultModel || prov.models?.[0]?.modelId || undefined,
                            accountId: undefined,
                            butlerSessionId: undefined,
                          });
                          setStatus((cur) => (cur ? { ...cur, butlerSession: undefined } : cur));
                          setOptimisticText(null);
                          setHarnessMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                          selected
                            ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
                            : prov.available
                              ? 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                              : 'text-[var(--ink-muted)]/40 cursor-not-allowed'
                        }`}
                      >
                        <span className="inline-flex items-center gap-2">
                          <HarnessIcon
                            provider={prov.provider}
                            size={14}
                            className={
                              prov.available
                                ? HARNESS_ACCENT_CLASS[prov.provider]
                                : 'text-[var(--ink-muted)]/35'
                            }
                          />
                          <span>{prov.name}</span>
                        </span>
                        {selected && <Check className="h-3.5 w-3.5 text-[var(--ink-primary)]" />}
                      </button>
                    );
                  })}
                </div>

                {availableModelsForButler.length > 0 && (
                  <div className="border-t border-[var(--border-subtle)] pt-1.5 px-1 space-y-1">
                    <div className="px-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      {m.butler.modelLabel}
                    </div>
                    <select
                      aria-label={m.butler.modelLabel}
                      data-butler-model-select
                      value={activeModelObj?.modelId ?? ''}
                      onChange={(e) => {
                        void persistConfig({
                          ...activeCfg,
                          model: e.target.value || undefined,
                        });
                        setHarnessMenuOpen(false);
                      }}
                      className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
                    >
                      {availableModelsForButler.map((mod) => (
                        <option key={mod.modelId} value={mod.modelId}>
                          {mod.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Compact Controls: History + New Thread + Automations + Activity + Settings */}
        <div className="flex shrink-0 items-center gap-1">
          {(status?.recentButlerSessions?.length ?? 0) > 0 && (
            <div ref={historyMenuRef} className="relative">
              <button
                type="button"
                data-butler-history-toggle
                onClick={() => {
                  setSettingsOpen(false);
                  setRecipesOpen(false);
                  setHistoryOpen((v) => !v);
                }}
                title={locale === 'vi' ? 'Lịch sử Quản gia' : 'Butler history'}
                aria-label={locale === 'vi' ? 'Lịch sử Quản gia' : 'Butler history'}
                className={`gh-pressable inline-flex h-7 w-7 items-center justify-center rounded-lg border transition-colors ${
                  historyOpen
                    ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                    : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                <History className="h-3.5 w-3.5" />
              </button>

              {historyOpen && (
                <div
                  data-butler-history-menu
                  className="gh-popover-down absolute right-0 top-full mt-1.5 z-40 w-72 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2 px-2 py-1">
                    <span className="truncate text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      {locale === 'vi' ? 'Lịch sử Quản gia' : 'Recent threads'}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleResetButlerThread()}
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      <Plus className="h-3 w-3 shrink-0" />
                      <span>{m.butler.newThread}</span>
                    </button>
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {(status?.recentButlerSessions ?? []).map((sess) => {
                      const isCurrent = sess.id === status?.butlerSession?.id;
                      return (
                        <button
                          key={sess.id}
                          type="button"
                          onClick={() => void handleResumeButlerThread(sess.id, sess.provider)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] transition-colors ${
                            isCurrent
                              ? 'bg-[var(--bg-active)] font-medium text-[var(--ink-primary)]'
                              : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate">{sess.title || sess.preview || m.sidebar.butler}</div>
                            <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[var(--ink-muted)]">
                              <span className="font-mono font-semibold">{PROVIDER_SHORT[sess.provider]}</span>
                              <span>·</span>
                              <span className="tabular-nums">{formatRelativeTime(sess.updatedAt, locale)}</span>
                            </div>
                          </div>
                          {isCurrent && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
          {hasLiveButlerChat && (
            <button
              type="button"
              data-butler-new-thread
              onClick={() => void handleResetButlerThread()}
              title={m.butler.newThread}
              className="gh-pressable inline-flex h-7 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">{m.butler.newThread}</span>
            </button>
          )}
          <button
            type="button"
            data-butler-recipes-toggle
            onClick={() => {
              setSettingsOpen(false);
              setRecipesOpen((v) => !v);
            }}
            title={m.butler.recipesTitle}
            className={`gh-pressable inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-medium tabular-nums transition-colors ${
              recipesOpen
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{m.butler.recipesBtn}</span>
            {activeRecipesCount > 0 && (
              <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--status-online-dot)]/18 px-1 text-[10px] font-semibold text-[var(--status-online-dot)]">
                {activeRecipesCount}
              </span>
            )}
          </button>
          {activityCount > 0 && (
            <button
              type="button"
              data-butler-activity-toggle
              onClick={() => setActivityOpen((v) => !v)}
              className={`gh-pressable inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-medium tabular-nums transition-colors ${
                activityOpen
                  ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Layers className="h-3 w-3" />
              <span>{activityCount}</span>
            </button>
          )}
          <button
            type="button"
            data-butler-settings-toggle
            onClick={() => {
              setRecipesOpen(false);
              setSettingsOpen((v) => !v);
            }}
            title={m.butler.rulesToggle}
            aria-label={m.butler.rulesToggle}
            className={`gh-pressable inline-flex h-7 items-center gap-1.5 rounded-lg border px-2 text-[11.5px] font-medium transition-colors ${
              settingsOpen
                ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--ink-primary)]'
                : 'border-[var(--border-subtle)] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
            }`}
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{m.sidebar.settings}</span>
          </button>
        </div>
      </div>

      {/* On-Demand Poke Plain-Language Recipes Drawer (hidden by default) */}
      {recipesOpen && (
        <div
          data-butler-recipes-panel
          className="gh-popover-down mt-2.5 shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3.5 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ink-primary)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>{m.butler.recipesTitle}</span>
              </div>
              <p className="mt-0.5 text-[11.5px] text-[var(--ink-muted)]">
                {m.butler.recipesSubtitle}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRecipesOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="space-y-1.5 max-h-[270px] overflow-y-auto pr-0.5">
            {recipes.map((rec) => (
              <div
                key={rec.id}
                data-butler-recipe-item={rec.id}
                className="flex items-start justify-between gap-2.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-2.5"
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busyRecipeId === rec.id}
                      onClick={() => void handleToggleRecipe(rec)}
                      aria-pressed={rec.enabled}
                      className={`inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${
                        rec.enabled
                          ? 'bg-[var(--status-online-dot)]'
                          : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`h-3 w-3 rounded-full bg-white transition-transform ${
                          rec.enabled ? 'translate-x-3' : 'translate-x-0'
                        }`}
                      />
                    </button>
                    <span className="truncate text-[12.5px] font-medium text-[var(--ink-primary)]">
                      {rec.title}
                    </span>
                    <span className="rounded border border-[var(--border-subtle)] px-1.5 py-[1px] text-[10px] tabular-nums text-[var(--ink-muted)]">
                      {m.butler.everyMins(rec.intervalMins)}
                    </span>
                  </div>
                  <p className="line-clamp-2 pl-8 text-[11.5px] text-[var(--ink-muted)]">
                    {rec.instruction}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={busyRecipeId === rec.id}
                    onClick={() => void handleRunRecipeNow(rec)}
                    title={m.butler.runNowBtn}
                    className="gh-pressable inline-flex h-7 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  >
                    <Play className="h-3 w-3" />
                    <span className="hidden sm:inline">{m.butler.runNowBtn}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyRecipeId === rec.id}
                    onClick={() => void handleDeleteRecipe(rec.id)}
                    aria-label={m.prompts.delete}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--status-error-bg)] hover:text-[var(--status-error)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => void handleCreateRecipe(e)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/55 p-2.5 space-y-2"
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newRecipeTitle}
                onChange={(e) => setNewRecipeTitle(e.target.value)}
                placeholder={m.butler.recipeTitlePlaceholder}
                className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
              />
              <select
                value={newRecipeMins}
                onChange={(e) => setNewRecipeMins(Number(e.target.value) || 30)}
                className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[11.5px] tabular-nums text-[var(--ink-primary)]"
              >
                {[15, 30, 45, 60, 120].map((mins) => (
                  <option key={mins} value={mins}>
                    {m.butler.everyMins(mins)}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newRecipeInstr}
                onChange={(e) => setNewRecipeInstr(e.target.value)}
                placeholder={m.butler.recipeInstructionPlaceholder}
                className="h-8 min-w-0 flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
              />
              <button
                type="submit"
                disabled={!newRecipeTitle.trim() || !newRecipeInstr.trim() || savingRecipe}
                className="gh-pressable inline-flex h-8 shrink-0 items-center gap-1 rounded-md bg-[var(--cta-fill)] px-3 text-[11.5px] font-medium text-[var(--cta-ink)] disabled:opacity-45"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{m.butler.addRecipeBtn}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* On-Demand Tabbed Settings + Memory (MEMORY.md) + Rules (BUTLER.md) Drawer */}
      {settingsOpen && (
        <div
          data-butler-settings-panel
          className="gh-popover-down mt-2.5 shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3.5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
              {(
                [
                  ['general', m.butler.tabGeneral],
                  ['memory', m.butler.tabMemory],
                  ['rules', m.butler.tabRules],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  data-butler-settings-tab={tabKey}
                  onClick={() => setSettingsTab(tabKey)}
                  className={`rounded-md px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                    settingsTab === tabKey
                      ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                      : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {settingsTab === 'general' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {m.butler.autonomyLabel}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                    {(
                      [
                        ['supervised', m.butler.autonomySupervised],
                        ['auto_merge_local', m.butler.autonomyAutoMerge],
                        ['sandbox', m.butler.autonomySandbox],
                      ] as [ButlerAutonomyLevel, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        data-autonomy-option={val}
                        onClick={() => void persistConfig({ ...activeCfg, autonomyLevel: val })}
                        className={`rounded-md px-1.5 py-1 text-[11px] font-medium truncate transition-colors ${
                          activeCfg.autonomyLevel === val
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-[var(--ink-muted)]">
                    {m.butler.worktreeLabel}
                  </div>
                  <div className="grid grid-cols-3 gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-0.5">
                    {(
                      [
                        ['isolated', m.butler.worktreeIsolated],
                        ['auto', m.butler.worktreeAuto],
                        ['shared', m.butler.worktreeShared],
                      ] as [WorktreeMode, string][]
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        data-worktree-option={val}
                        onClick={() => void persistConfig({ ...activeCfg, worktreePolicy: val })}
                        className={`rounded-md px-1.5 py-1 text-[11px] font-medium truncate transition-colors ${
                          activeCfg.worktreePolicy === val
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-3 py-2 text-[12px] text-[var(--ink-secondary)] cursor-pointer">
                <span className="inline-flex items-center gap-2">
                  <Bell className="h-3.5 w-3.5 opacity-80" />
                  <span>{m.butler.proactiveToggle}</span>
                </span>
                <input
                  type="checkbox"
                  checked={activeCfg.proactivePings ?? true}
                  onChange={(e) =>
                    void persistConfig({ ...activeCfg, proactivePings: e.target.checked })
                  }
                  className="h-4 w-4 accent-[var(--ink-primary)]"
                />
              </label>

              {accountsForButler.length > 1 && (
                <div className="flex items-center gap-2 text-[12px]">
                  <span className="text-[var(--ink-muted)]">Nick:</span>
                  <select
                    value={activeCfg.accountId ?? accountsForButler.find((a) => a.active)?.id ?? ''}
                    onChange={(e) =>
                      void persistConfig({ ...activeCfg, accountId: e.target.value || undefined })
                    }
                    className="h-7 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--ink-primary)]"
                  >
                    {accountsForButler.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3 text-[11.5px] text-[var(--ink-secondary)]">
                  <label className="inline-flex items-center gap-1.5">
                    <span>{m.butler.maxWorkers}</span>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={activeCfg.maxParallelWorkers}
                      onChange={(e) =>
                        setConfig({
                          ...activeCfg,
                          maxParallelWorkers: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="h-7 w-12 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 text-center tabular-nums text-[12px] text-[var(--ink-primary)]"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5">
                    <span>{m.butler.maxHops}</span>
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={activeCfg.maxCrossHops}
                      onChange={(e) =>
                        setConfig({
                          ...activeCfg,
                          maxCrossHops: Math.max(1, Number(e.target.value) || 1),
                        })
                      }
                      className="h-7 w-12 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 text-center tabular-nums text-[12px] text-[var(--ink-primary)]"
                    />
                  </label>
                </div>
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() => {
                    void persistConfig(activeCfg);
                    setSettingsOpen(false);
                  }}
                  className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{m.butler.saveConfig}</span>
                </button>
              </div>
            </>
          )}

          {settingsTab === 'memory' && (
            <div className="space-y-2.5" data-butler-memory-panel>
              <form
                onSubmit={(e) => void handleQuickMemoryAdd(e)}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={quickMemory}
                  onChange={(e) => setQuickMemory(e.target.value)}
                  placeholder={m.butler.quickMemoryPlaceholder}
                  className="h-8 min-w-0 flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                />
                <button
                  type="submit"
                  disabled={!quickMemory.trim() || savingMemory}
                  className="gh-pressable inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-[var(--cta-fill)] px-3 text-[11.5px] font-medium text-[var(--cta-ink)] disabled:opacity-45"
                >
                  <Brain className="h-3.5 w-3.5" />
                  <span>{m.butler.addMemoryBtn}</span>
                </button>
              </form>
              <textarea
                rows={4}
                value={activeCfg.memoryMd ?? ''}
                onChange={(e) => setConfig({ ...activeCfg, memoryMd: e.target.value })}
                placeholder={m.butler.memoryPlaceholder}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() => {
                    void persistConfig(activeCfg);
                    setSettingsOpen(false);
                  }}
                  className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{m.butler.saveConfig}</span>
                </button>
              </div>
            </div>
          )}

          {settingsTab === 'rules' && (
            <div className="space-y-2.5">
              <textarea
                rows={5}
                value={activeCfg.instructionsMd}
                onChange={(e) => setConfig({ ...activeCfg, instructionsMd: e.target.value })}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 font-mono text-[11.5px] text-[var(--ink-primary)] outline-none focus:border-[var(--border-focus)]"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={savingCfg}
                  onClick={() => {
                    void persistConfig(activeCfg);
                    setSettingsOpen(false);
                  }}
                  className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{m.butler.saveConfig}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Poke Proactive Pings Strip (ONLY rendered when unread pings > 0 — Inbox Zero stays clean) */}
      {pings.length > 0 && (
        <div className="mt-2.5 shrink-0 space-y-1.5" data-butler-pings>
          <div className="flex items-center justify-between px-0.5 text-[11px] font-medium text-[var(--ink-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Bell className="h-3 w-3" />
              <span>
                {m.butler.proactiveTitle} ({pings.length})
              </span>
            </span>
            {pings.length > 1 && (
              <button
                type="button"
                onClick={() => void handleDismissAllPings()}
                className="hover:text-[var(--ink-primary)]"
              >
                {m.butler.dismissAll}
              </button>
            )}
          </div>
          {pings.slice(0, 3).map((ping) => (
            <div
              key={ping.id}
              data-butler-ping-card={ping.id}
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)]/85 px-3 py-2.5 space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[12.5px] font-semibold text-[var(--ink-primary)]">
                    <span
                      className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                        ping.priority === 'urgent'
                          ? 'bg-[var(--status-error)]'
                          : ping.priority === 'normal'
                            ? 'bg-[var(--status-online-dot)]'
                            : 'bg-[var(--ink-muted)]'
                      }`}
                    />
                    <span className="truncate">{ping.title}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-[11.5px] text-[var(--ink-secondary)]">
                    {ping.body}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDismissPing(ping.id)}
                  aria-label={m.butler.dismissAction}
                  className="shrink-0 rounded-md p-1 text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {ping.suggestedPrompt && (
                  <button
                    type="button"
                    onClick={() => void handleActOnPing(ping)}
                    className="gh-pressable inline-flex items-center gap-1 rounded-full bg-[var(--cta-fill)] px-2.5 py-1 text-[11px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>{m.butler.askButlerAction}</span>
                  </button>
                )}
                {ping.sessionId && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleDismissPing(ping.id);
                      onSelectSession(ping.sessionId!);
                    }}
                    className="gh-pressable inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                  >
                    <span>{m.butler.openSessionAction}</span>
                    <ArrowUpRight className="h-3 w-3" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleDismissPing(ping.id)}
                  className="rounded-full px-2 py-1 text-[11px] text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  {m.butler.dismissAction}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Orca "Needs You" Pending Gates Banner (ONLY rendered when pendingGates > 0) */}
      {pendingGates.length > 0 && (
        <div className="mt-3 shrink-0 space-y-2" data-butler-gates>
          {pendingGates.map((gate) => (
            <div
              key={gate.id}
              className="rounded-xl border border-[var(--status-approval)]/45 bg-[var(--bg-elevated)] p-3 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--ink-primary)]">
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[var(--status-approval)]" />
                    <span>{gate.title}</span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-[var(--ink-secondary)]">{gate.summary}</p>
                </div>
                {gate.branchName && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                    <GitBranch className="h-3 w-3" />
                    <span>{gate.branchName}</span>
                  </span>
                )}
              </div>

              {(gate.diffSummary || gate.checksSummary) && (
                <div className="flex flex-wrap items-center gap-3 text-[11.5px] tabular-nums text-[var(--ink-muted)]">
                  {gate.diffSummary && (
                    <span>
                      {gate.diffSummary.filesChanged} tệp ·{' '}
                      <span className="text-[var(--status-online-dot)]">
                        +{gate.diffSummary.insertions}
                      </span>{' '}
                      <span className="text-[var(--status-error)]">
                        -{gate.diffSummary.deletions}
                      </span>
                    </span>
                  )}
                  {gate.checksSummary && <span>{gate.checksSummary}</span>}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={busyGateId === gate.id}
                  onClick={() => void handleApproveGate(gate)}
                  className="gh-pressable inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-45"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{m.butler.approveMerge}</span>
                </button>
                <input
                  type="text"
                  value={gateFeedback[gate.id] ?? ''}
                  onChange={(e) =>
                    setGateFeedback((prev) => ({ ...prev, [gate.id]: e.target.value }))
                  }
                  placeholder={m.butler.feedbackPlaceholder}
                  className="h-8 min-w-[140px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none focus:border-[var(--border-focus)]"
                />
                <button
                  type="button"
                  disabled={busyGateId === gate.id}
                  onClick={() => void handleRejectGate(gate, false)}
                  className="gh-pressable rounded-lg border border-[var(--border-subtle)] px-2.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]"
                >
                  {m.butler.sendFeedback}
                </button>
                {gate.branchName && (
                  <button
                    type="button"
                    disabled={busyGateId === gate.id}
                    onClick={() => void handleRejectGate(gate, true)}
                    className="gh-pressable inline-flex items-center gap-1 rounded-lg border border-[var(--status-error)]/35 px-2.5 py-1.5 text-[12px] text-[var(--status-error)] hover:bg-[var(--status-error-bg)]"
                  >
                    <Trash2 className="h-3 w-3" />
                    <span>{m.butler.discardBranch}</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Compact Active Workers Strip (ONLY shown when workers exist or Activity toggled) */}
      {(workers.length > 0 || activityOpen) && (
        <div className="mt-2.5 shrink-0 space-y-2">
          {workers.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
              {workers.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => onSelectSession(w.id)}
                  className="gh-pressable-subtle inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-2.5 py-1 text-[11.5px] text-[var(--ink-primary)] hover:border-[var(--border-strong)]"
                >
                  <StatusGlyph status={w.status} />
                  <span className="max-w-[140px] truncate font-medium">
                    {w.roleLabel || w.title}
                  </span>
                  <span className="rounded bg-[var(--bg-canvas)] px-1 text-[10px] font-semibold text-[var(--ink-muted)]">
                    {PROVIDER_SHORT[w.provider]}
                  </span>
                  <ArrowUpRight className="h-3 w-3 text-[var(--ink-muted)]" />
                </button>
              ))}
            </div>
          )}

          {activityOpen && recentMessages.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/45 p-2.5 space-y-1.5 max-h-[160px] overflow-y-auto">
              {recentMessages.slice(0, 8).map((msg) => (
                <div key={msg.id} className="flex items-center gap-1.5 text-[11.5px]">
                  <span className="shrink-0 font-medium text-[var(--ink-secondary)]">
                    {msg.fromLabel}
                  </span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-[var(--ink-muted)]" />
                  <span className="shrink-0 font-medium text-[var(--ink-secondary)]">
                    {msg.toLabel}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[var(--ink-muted)]">
                    {msg.text}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Content Canvas: Live Butler Chat (with 0ms optimistic bubble) OR Calm Poke Welcome */}
      <div ref={butlerScrollRef} className="flex-1 min-h-0 overflow-y-auto py-4">
        {hasRealTurns ? (
          <>
            <TurnTimeline
              sessionId={status?.butlerSession?.id ?? null}
              turns={butlerTurns}
              liveTools={butlerLiveTools}
              streamThought={butlerStreamThought}
              streamText={butlerStreamText}
              isRunning={butlerIsRunning || sendingButler}
              hasBackgroundTasks={Boolean(butlerDetail?.summary.hasBackgroundTasks)}
              backgroundTasks={butlerDetail?.summary.backgroundTasks}
              autoExpandActive={autoExpandActive}
              showThoughtsByDefault={showThoughtsByDefault}
              scrollContainerRef={butlerScrollRef}
              approvals={butlerApprovals}
              onRespondApproval={onRespondApproval}
              onOpenChanges={() => {
                if (status?.butlerSession?.id) onSelectSession(status.butlerSession.id);
              }}
            />
            {butlerDetail?.summary.status === 'error' && !butlerIsRunning && !sendingButler && (
              <div
                data-butler-error-recovery
                className="mx-auto mt-3 flex w-full max-w-[700px] flex-wrap items-center gap-2 px-1"
              >
                {(() => {
                  const fallbackProv: ProviderKind =
                    activeCfg.provider === 'antigravity' ? 'claude_code' : 'antigravity';
                  const fallbackAvailable = providers.some(
                    (p) => p.provider === fallbackProv && p.available
                  );
                  return (
                    <>
                      {fallbackAvailable && (
                        <button
                          type="button"
                          data-butler-retry-fallback
                          onClick={() => void handleRetryWithFallbackEngine(fallbackProv)}
                          className="gh-pressable inline-flex items-center gap-1.5 rounded-full bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>
                            {locale === 'vi'
                              ? `Thử lại với ${PROVIDER_LABEL[fallbackProv]}`
                              : `Retry with ${PROVIDER_LABEL[fallbackProv]}`}
                          </span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setHarnessMenuOpen(true)}
                        className="gh-pressable inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                      >
                        <span>{locale === 'vi' ? 'Đổi công cụ / Model' : 'Switch engine / model'}</span>
                      </button>
                    </>
                  );
                })()}
              </div>
            )}
            {optimisticText && (
              <div className="mx-auto mt-4 w-full max-w-[700px] space-y-4 px-1">
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-[14px] leading-relaxed text-[var(--ink-primary)]">
                    {optimisticText}
                  </div>
                </div>
                <div className="flex items-center gap-2 text-[13px] text-[var(--ink-muted)]">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{m.butler.replyingLive}</span>
                </div>
              </div>
            )}
          </>
        ) : optimisticText ? (
          <div className="mx-auto w-full max-w-[700px] space-y-5 px-1">
            <div className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-[14px] leading-relaxed text-[var(--ink-primary)]">
                {optimisticText}
              </div>
            </div>
            <div className="flex items-center gap-2 text-[13px] text-[var(--ink-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>{m.butler.replyingLive}</span>
            </div>
          </div>
        ) : (
          <div className="flex min-h-full flex-col items-center justify-center text-center px-2 py-6">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-sm">
              <BrandMark size={30} pose="peek" />
            </div>
            <h2 className="text-[20px] sm:text-[23px] font-medium tracking-[-0.025em] text-[var(--ink-primary)]">
              {m.butler.readyTitle}
            </h2>
            <p className="mt-1.5 text-[12.5px] text-[var(--ink-muted)] tabular-nums">
              {m.butler.readySubtitle(onlineHarnessesCount, onlineDevicesCount, runningSessionsCount)}
            </p>
            <div className="mt-6 flex w-full max-w-[540px] flex-col gap-2">
              {quickIntents.map((intent) => (
                <button
                  key={intent}
                  type="button"
                  onClick={() => void sendTextToButler(intent)}
                  className="gh-pressable-subtle flex items-center justify-between gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/55 px-3.5 py-2.5 text-left text-[13px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
                >
                  <span className="truncate">{intent}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-55" />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inline On-Demand Quick Drawers right above Composer */}
      {spawnOpen && (
        <form
          onSubmit={(e) => void handleSpawnWorker(e)}
          className="gh-popover-up mb-2 shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-[var(--ink-primary)]">
              {m.butler.spawnWorker}
            </span>
            <button
              type="button"
              onClick={() => setSpawnOpen(false)}
              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {fleetNodes && fleetNodes.length > 1 && (
            <select
              aria-label={m.fleet.targetDeviceLabel}
              value={spawnNodeId}
              onChange={(e) => setSpawnNodeId(e.target.value)}
              className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)]"
            >
              {fleetNodes
                .filter((n) => n.online)
                .map((n) => (
                  <option key={n.nodeId} value={n.nodeId}>
                    {n.isSelf ? `${m.fleet.thisDevice} (${n.label})` : n.label}
                  </option>
                ))}
            </select>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={spawnProvider}
              onChange={(e) => {
                setSpawnProvider(e.target.value as ProviderKind);
                setSpawnAccountId('');
              }}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)]"
            >
              {providers
                .filter((p) => p.available)
                .map((p) => (
                  <option key={p.provider} value={p.provider}>
                    {p.name}
                  </option>
                ))}
            </select>
            <input
              type="text"
              value={spawnRole}
              onChange={(e) => setSpawnRole(e.target.value)}
              placeholder={m.butler.rolePlaceholder}
              className="h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
            />
          </div>
          {accountsForSpawn.length > 1 && (
            <select
              value={spawnAccountId}
              onChange={(e) => setSpawnAccountId(e.target.value)}
              className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)]"
            >
              {accountsForSpawn.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          )}
          <textarea
            rows={2}
            value={spawnPrompt}
            onChange={(e) => setSpawnPrompt(e.target.value)}
            placeholder={m.butler.taskPlaceholder}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!spawnPrompt.trim() || spawning}
              className="gh-pressable rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] disabled:opacity-45"
            >
              {m.butler.spawnWorker}
            </button>
          </div>
        </form>
      )}

      {crossOpen && (
        <form
          onSubmit={(e) => void handleSendCross(e)}
          className="gh-popover-up mb-2 shrink-0 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-3 space-y-2"
        >
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-semibold text-[var(--ink-primary)]">
              {m.butler.sendCrossMsg}
            </span>
            <button
              type="button"
              onClick={() => setCrossOpen(false)}
              className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <select
            value={crossTargetId}
            onChange={(e) => setCrossTargetId(e.target.value)}
            className="h-8 w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 text-[12px] text-[var(--ink-primary)]"
          >
            <option value="">{m.butler.targetSession}...</option>
            {allSessions.map((s) => (
              <option key={s.id} value={s.id}>
                [{PROVIDER_SHORT[s.provider]}] {s.title.slice(0, 56)}
              </option>
            ))}
          </select>
          <textarea
            rows={2}
            value={crossText}
            onChange={(e) => setCrossText(e.target.value)}
            placeholder={m.butler.crossMsgPlaceholder}
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2.5 text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!crossTargetId || !crossText.trim() || sendingCross}
              className="gh-pressable rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12px] font-medium text-[var(--cta-ink)] disabled:opacity-45"
            >
              {m.butler.sendNow}
            </button>
          </div>
        </form>
      )}

      {/* Inline 1-Line Quick Memory Bar (Poke UX — no modal detour!) */}
      {memoryBarOpen && (
        <form
          data-butler-inline-memory
          onSubmit={(e) => {
            e.preventDefault();
            void handleQuickMemoryAdd(e).then(() => setMemoryBarOpen(false));
          }}
          className="gh-popover-up mb-2 flex shrink-0 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-2"
        >
          <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
          <input
            type="text"
            autoFocus
            value={quickMemory}
            onChange={(e) => setQuickMemory(e.target.value)}
            placeholder={m.butler.quickMemoryPlaceholder}
            className="h-7 min-w-0 flex-1 bg-transparent text-[12.5px] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
          />
          <button
            type="submit"
            disabled={!quickMemory.trim() || savingMemory}
            className="gh-pressable rounded-lg bg-[var(--cta-fill)] px-2.5 py-1 text-[11.5px] font-medium text-[var(--cta-ink)] disabled:opacity-45"
          >
            {savingMemory ? '...' : m.butler.addMemoryBtn}
          </button>
          <button
            type="button"
            onClick={() => setMemoryBarOpen(false)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </form>
      )}

      {/* Contextual Poke 1-Tap Follow-Up Chips (ONLY shown during an active chat — zero duplicate clutter) */}
      {hasRealTurns && !butlerIsRunning && !sendingButler && !spawnOpen && !crossOpen && !memoryBarOpen && (
        <div
          data-butler-quick-chips
          className="mb-1.5 flex shrink-0 items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            onClick={() =>
              void sendTextToButler(
                locale === 'vi'
                  ? 'Điểm tin cực gọn tình trạng tất cả phiên 5 harness và các máy trong Fleet giúp tôi.'
                  : 'Give me a crisp status briefing across all 5 harnesses and connected Fleet machines.'
              )
            }
            className="gh-pressable-subtle inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <Sparkles className="h-3 w-3 opacity-75" />
            <span>{m.butler.chipBriefing}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void sendTextToButler(
                locale === 'vi'
                  ? 'Kiểm tra các nhánh git worktree hiện tại, tóm tắt diff và báo nhánh nào sẵn sàng merge.'
                  : 'Inspect active git worktrees, summarize diffs, and report which branches are ready to merge.'
              )
            }
            className="gh-pressable-subtle inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <GitBranch className="h-3 w-3 opacity-75" />
            <span>{m.butler.chipWorktrees}</span>
          </button>
          <button
            type="button"
            data-butler-quick-memory-chip
            onClick={() => {
              setSpawnOpen(false);
              setCrossOpen(false);
              setMemoryBarOpen(true);
            }}
            className="gh-pressable-subtle inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/65 px-2.5 py-1 text-[11px] font-medium text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <Brain className="h-3 w-3 opacity-75" />
            <span>{m.butler.chipRemember}</span>
          </button>
        </div>
      )}

      {/* Native Double-Deck Butler Composer (with Ctrl+V screenshot paste & image attachment) */}
      <form
        onSubmit={(e) => void handleSendToButler(e)}
        className="shrink-0 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-composer-tray)] p-1.5 shadow-[var(--composer-halo)]"
      >
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) attachImageFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <div className="flex items-center gap-1.5 px-1.5 pt-0.5 pb-1.5 text-[11.5px] text-[var(--ink-secondary)]">
          <div className="inline-flex min-w-0 items-center gap-1 rounded-md px-1.5 py-0.5">
            <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
            <select
              value={selectedCwd}
              onChange={(e) => setSelectedCwd(e.target.value)}
              className="max-w-[160px] sm:max-w-[220px] truncate bg-transparent text-[12px] font-medium text-[var(--ink-primary)] outline-none"
            >
              {selectableProjects.map((p) => (
                <option key={p.key} value={p.path ?? ''} className="bg-[var(--bg-elevated)]">
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            title={locale === 'vi' ? 'Đính kèm hoặc dán ảnh (Ctrl+V)' : 'Attach or paste image (Ctrl+V)'}
            aria-label={locale === 'vi' ? 'Đính kèm ảnh' : 'Attach image'}
            className="gh-pressable-subtle inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <ImagePlus className="h-3.5 w-3.5" />
          </button>

          {/* 1 Tidy Quick-Action Menu */}
          <div ref={quickMenuRef} className="relative ml-auto">
            <button
              type="button"
              data-butler-quick-menu
              onClick={() => setQuickMenuOpen((v) => !v)}
              className={`gh-pressable-subtle inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11.5px] font-medium ${
                quickMenuOpen || spawnOpen || crossOpen || memoryBarOpen
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Plus className="h-3 w-3" />
              <span>{m.butler.quickActionsBtn}</span>
              <ChevronDown
                className={`h-3 w-3 opacity-60 transition-transform duration-150 ${
                  quickMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {quickMenuOpen && (
              <div className="gh-popover-up absolute right-0 bottom-full mb-1.5 z-40 w-52 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-popover)] text-[12px] space-y-0.5">
                <button
                  type="button"
                  data-butler-spawn-toggle
                  onClick={() => {
                    setQuickMenuOpen(false);
                    setCrossOpen(false);
                    setMemoryBarOpen(false);
                    setSpawnOpen((v) => !v);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <Plus className="h-3.5 w-3.5 opacity-75" />
                  <span>{m.butler.spawnWorker}</span>
                </button>
                <button
                  type="button"
                  data-butler-cross-toggle
                  onClick={() => {
                    setQuickMenuOpen(false);
                    setSpawnOpen(false);
                    setMemoryBarOpen(false);
                    setCrossOpen((v) => !v);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <MessageSquare className="h-3.5 w-3.5 opacity-75" />
                  <span>{m.butler.sendCrossMsg}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setQuickMenuOpen(false);
                    setSpawnOpen(false);
                    setCrossOpen(false);
                    setMemoryBarOpen(true);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                >
                  <Brain className="h-3.5 w-3.5 opacity-75" />
                  <span>{m.butler.chipRemember}</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {pendingImages.length > 0 && (
          <div className="mb-1.5 flex items-center gap-1.5 overflow-x-auto px-1">
            {pendingImages.map((img, idx) => (
              <div
                key={`${img.name ?? 'img'}-${idx}`}
                className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)]"
              >
                <img
                  src={`data:${img.mimeType};base64,${img.dataBase64}`}
                  alt={img.name ?? 'attachment'}
                  className="h-full w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() =>
                    setPendingImages((cur) => cur.filter((_, i) => i !== idx))
                  }
                  aria-label="Remove image"
                  className="absolute right-0.5 top-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-white hover:bg-black"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex items-end gap-2 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
          <textarea
            rows={1}
            value={butlerInput}
            onChange={(e) => setButlerInput(e.target.value)}
            onPaste={(e) => {
              const items = e.clipboardData?.files;
              if (items && items.length > 0) {
                const imgs = Array.from(items).filter((f) => f.type.startsWith('image/'));
                if (imgs.length > 0) {
                  e.preventDefault();
                  attachImageFiles(imgs);
                }
              }
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void handleSendToButler(e);
              }
            }}
            placeholder={m.butler.composerPlaceholder}
            className="max-h-36 min-h-[26px] w-full flex-1 resize-none bg-transparent text-[14px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none [field-sizing:content]"
          />
          {butlerIsRunning ? (
            <button
              type="button"
              onClick={onCancelButler}
              aria-label={m.composer.stopTurn}
              className="gh-pressable inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--ink-primary)] text-[var(--bg-canvas)]"
            >
              <Square className="h-3 w-3 fill-current" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={(!butlerInput.trim() && pendingImages.length === 0) || sendingButler}
              aria-label={m.butler.sendToButler}
              className="gh-pressable inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--cta-fill)] text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)] disabled:opacity-35"
            >
              {sendingButler ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
