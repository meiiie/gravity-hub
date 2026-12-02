import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Folder,
  GitBranch,
  Layers,
  Monitor,
} from 'lucide-react';
import { api } from '../api';
import { FALLBACK_MODE_OPTION } from '../domain/model-catalog';
import { useDismissible } from '../hooks/useDismissible';
import { useI18n } from '../i18n';
import type {
  ConfigOption,
  FleetNodeProjects,
  HubHealthResponse,
  ProjectGroup,
  ProviderAccount,
  ProviderKind,
  ProviderStatusInfo,
  SavedPrompt,
  SessionSummary,
  SlashCommandInfo,
  WorkspaceGitInfo,
} from '../types';
import { BrandMark } from './BrandMark';
import { Composer, type PendingImage } from './Composer';
import { StatusGlyph } from './StatusGlyph';

const DEFAULT_EFFORT_CHOICES = [
  { value: 'low', name: 'Low' },
  { value: 'medium', name: 'Medium' },
  { value: 'high', name: 'High' },
  { value: 'xhigh', name: 'Extra High' },
];

const FALLBACK_PROVIDERS: ProviderStatusInfo[] = [
  { provider: 'antigravity', name: 'Antigravity', badge: 'AG', available: true },
  { provider: 'claude_code', name: 'Claude Code', badge: 'CC', available: false },
  { provider: 'codex', name: 'Codex', badge: 'CX', available: false },
  { provider: 'open_code', name: 'OpenCode', badge: 'OC', available: false },
  { provider: 'neko_core', name: 'Neko Core', badge: 'NK', available: false },
];

/**
 * 1:1 Official Antigravity `+ New Conversation` Welcome Canvas with centered emblem,
 * personalized greeting, and bottom-balanced Double-Deck Composer (This Computer · Project · Local Checkout).
 */
export function NewConversationView({
  projects,
  health,
  fleetNodes,
  selectedNodeId = 'self',
  onSelectNodeId,
  onOpenFleetModal,
  selectedProjectKey,
  onSelectProjectKey,
  prompt,
  onPromptChange,
  promptHistory,
  images,
  onAddImages,
  onRemoveImage,
  slashCommands,
  savedPrompts,
  defaultMode,
  enterToSend,
  selectedProvider,
  onSelectProvider,
  providerAccounts,
  selectedAccountId,
  onSelectAccountId,
  draftConfig,
  onDraftConfigChange,
  creating,
  onSubmitNew,
  onSelectSession,
  onSelectSavedPrompt,
  onOpenPromptVault,
  onOpenUsage,
}: {
  projects: ProjectGroup[];
  health: HubHealthResponse | null;
  fleetNodes?: FleetNodeProjects[];
  selectedNodeId?: string;
  onSelectNodeId?: (nodeId: string) => void;
  onOpenFleetModal?: () => void;
  selectedProjectKey: string | null;
  onSelectProjectKey: (key: string) => void;
  prompt: string;
  onPromptChange: (value: string) => void;
  promptHistory?: string[];
  images: PendingImage[];
  onAddImages: (files: File[]) => void;
  onRemoveImage: (index: number) => void;
  slashCommands: SlashCommandInfo[];
  savedPrompts?: SavedPrompt[];
  defaultMode: string;
  enterToSend: boolean;
  selectedProvider: ProviderKind;
  onSelectProvider: (provider: ProviderKind) => void;
  providerAccounts?: ProviderAccount[];
  selectedAccountId?: string;
  onSelectAccountId?: (accountId: string) => void;
  draftConfig: { model: string; thoughtLevel: string; mode: string };
  onDraftConfigChange: (patch: Partial<{ model: string; thoughtLevel: string; mode: string }>) => void;
  creating: boolean;
  onSubmitNew: () => void;
  onSelectSession?: (sessionId: string) => void;
  onSelectSavedPrompt?: (prompt: SavedPrompt) => void;
  onOpenPromptVault?: () => void;
  onOpenUsage?: () => void;
}) {
  const { m } = useI18n();
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [hostMenuOpen, setHostMenuOpen] = useState(false);
  const [gitInfo, setGitInfo] = useState<WorkspaceGitInfo | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);
  const hostMenuRef = useRef<HTMLDivElement | null>(null);
  const closeProjectMenu = useCallback(() => setProjectMenuOpen(false), []);
  const closeHostMenu = useCallback(() => setHostMenuOpen(false), []);
  useDismissible(projectMenuOpen, closeProjectMenu, projectMenuRef);
  useDismissible(hostMenuOpen, closeHostMenu, hostMenuRef);

  const selectedNode = useMemo(
    () => (fleetNodes ?? []).find((n) => n.nodeId === selectedNodeId) ?? null,
    [fleetNodes, selectedNodeId]
  );
  const isRemoteNode = Boolean(selectedNode && !selectedNode.isSelf);

  const effectiveProjects = useMemo(
    () => (isRemoteNode && selectedNode ? selectedNode.projects : projects),
    [isRemoteNode, selectedNode, projects]
  );

  const selectableProjects = useMemo(
    () => effectiveProjects.filter((p) => Boolean(p.path)),
    [effectiveProjects]
  );

  // Prefer explicit selection, then the most recently active real project (matching Antigravity Real)
  const selectedProject = useMemo(() => {
    if (selectedProjectKey) {
      const found = selectableProjects.find(
        (p) => p.key === selectedProjectKey || p.rawKey === selectedProjectKey
      );
      if (found) return found;
    }
    return (
      selectableProjects.find((p) => p.name !== 'CLI Project' && p.sessions.length > 0) ??
      selectableProjects.find((p) => p.name !== 'CLI Project') ??
      selectableProjects[0] ??
      null
    );
  }, [selectableProjects, selectedProjectKey]);

  useEffect(() => {
    const cwd = selectedProject?.path;
    if (!cwd) {
      setGitInfo(null);
      return;
    }
    let active = true;
    api
      .workspaceGit(cwd, selectedNodeId)
      .then((info) => {
        if (active) setGitInfo(info);
      })
      .catch(() => {
        if (active) setGitInfo(null);
      });
    return () => {
      active = false;
    };
  }, [selectedProject?.path, selectedNodeId]);

  const providers = useMemo<ProviderStatusInfo[]>(() => {
    const live = isRemoteNode ? selectedNode?.providers : health?.providers;
    if (live && live.length > 0) return live;
    return FALLBACK_PROVIDERS;
  }, [isRemoteNode, selectedNode?.providers, health?.providers]);

  const activeProviderInfo = useMemo(
    () => providers.find((p) => p.provider === selectedProvider) ?? providers[0],
    [providers, selectedProvider]
  );

  const accountsForSelectedProvider = useMemo(
    () =>
      isRemoteNode
        ? []
        : (providerAccounts ?? []).filter((a) => a.provider === selectedProvider),
    [isRemoteNode, providerAccounts, selectedProvider]
  );

  const activeDefaultConfigOptions = useMemo(
    () => (isRemoteNode ? selectedNode?.defaultConfigOptions : health?.defaultConfigOptions) ?? [],
    [isRemoteNode, selectedNode?.defaultConfigOptions, health?.defaultConfigOptions]
  );

  // Per-harness model, effort, and permission catalog driven by live /api/health or peer node
  const configOptions = useMemo<ConfigOption[]>(() => {
    const baseMode =
      activeDefaultConfigOptions.find((o) => o.id === 'mode') ?? FALLBACK_MODE_OPTION;

    if (selectedProvider === 'antigravity') {
      const live = activeDefaultConfigOptions;
      const baseModel = live.find((o) => o.id === 'model');
      const baseEffort = live.find((o) => o.id === 'thought_level');
      const fallbackAgyModels =
        (isRemoteNode ? selectedNode?.availableModels : health?.availableModels) ??
        activeProviderInfo?.models ??
        [];
      const result: ConfigOption[] = [];
      if (baseModel && baseModel.options.length > 0) {
        const validModel =
          draftConfig.model && baseModel.options.some((c) => c.value === draftConfig.model)
            ? draftConfig.model
            : baseModel.currentValue || baseModel.options[0].value;
        result.push({ ...baseModel, currentValue: validModel });
      } else if (fallbackAgyModels.length > 0) {
        const validModel =
          draftConfig.model && fallbackAgyModels.some((m) => m.modelId === draftConfig.model)
            ? draftConfig.model
            : activeProviderInfo?.defaultModel || fallbackAgyModels[0].modelId;
        result.push({
          id: 'model',
          name: 'Model',
          category: 'model',
          currentValue: validModel,
          options: fallbackAgyModels.map((m) => ({ value: m.modelId, name: m.name })),
        });
      }
      if (baseEffort && baseEffort.options.length > 0) {
        const validEffort =
          draftConfig.thoughtLevel &&
          baseEffort.options.some((c) => c.value === draftConfig.thoughtLevel)
            ? draftConfig.thoughtLevel
            : baseEffort.currentValue || baseEffort.options[0].value;
        result.push({ ...baseEffort, currentValue: validEffort });
      }
      result.push({ ...baseMode, currentValue: draftConfig.mode || baseMode.currentValue });
      return result;
    }

    const result: ConfigOption[] = [];
    const providerModels = activeProviderInfo?.models ?? [];
    if (providerModels.length > 0) {
      const validModel =
        draftConfig.model && providerModels.some((m) => m.modelId === draftConfig.model)
          ? draftConfig.model
          : activeProviderInfo?.defaultModel || providerModels[0].modelId;
      result.push({
        id: 'model',
        name: 'Model',
        category: 'model',
        currentValue: validModel,
        options: providerModels.map((m) => ({ value: m.modelId, name: m.name })),
      });
    } else {
      result.push({
        id: 'model',
        name: 'Model',
        category: 'model',
        currentValue: activeProviderInfo?.defaultModel || 'default',
        options: [
          {
            value: activeProviderInfo?.defaultModel || 'default',
            name: `${activeProviderInfo?.name ?? selectedProvider} Default`,
          },
        ],
      });
    }

    if (selectedProvider === 'claude_code' || selectedProvider === 'codex') {
      const validEffort =
        draftConfig.thoughtLevel &&
        DEFAULT_EFFORT_CHOICES.some((c) => c.value === draftConfig.thoughtLevel)
          ? draftConfig.thoughtLevel
          : 'high';
      result.push({
        id: 'thought_level',
        name: 'Thinking Effort',
        category: 'thought_level',
        currentValue: validEffort,
        options: DEFAULT_EFFORT_CHOICES,
      });
    }

    result.push({ ...baseMode, currentValue: draftConfig.mode || baseMode.currentValue });
    return result;
  }, [
    activeDefaultConfigOptions,
    draftConfig,
    selectedProvider,
    activeProviderInfo,
    isRemoteNode,
    selectedNode?.availableModels,
    health?.availableModels,
  ]);

  const activeAvailableModels = useMemo(() => {
    if (selectedProvider === 'antigravity') {
      return isRemoteNode ? selectedNode?.availableModels : health?.availableModels;
    }
    return activeProviderInfo?.models;
  }, [
    selectedProvider,
    isRemoteNode,
    selectedNode?.availableModels,
    health?.availableModels,
    activeProviderInfo?.models,
  ]);

  const greetingName = health?.userDisplayName || m.newConv.defaultName;

  const latestSession = useMemo<SessionSummary | null>(() => {
    let best: SessionSummary | null = null;
    for (const g of projects) {
      for (const s of g.sessions) {
        if (!best || (s.updatedAt || '') > (best.updatedAt || '')) {
          best = s;
        }
      }
    }
    return best;
  }, [projects]);

  const composerUsageInfo = useMemo(
    () => ({
      agyVersion: health?.agyVersion,
      accountTierName: health?.accountTier?.name,
      activeSessions: health?.activeSessions,
      totalSessions: health?.totalSessions,
    }),
    [health?.agyVersion, health?.accountTier?.name, health?.activeSessions, health?.totalSessions]
  );

  const handleConfigChange = useCallback(
    (opt: ConfigOption, val: string) => {
      if (opt.id === 'model') onDraftConfigChange({ model: val });
      else if (opt.id === 'thought_level') onDraftConfigChange({ thoughtLevel: val });
      else if (opt.id === 'mode') onDraftConfigChange({ mode: val });
    },
    [onDraftConfigChange]
  );

  const handleModelAndEffort = useCallback(
    (modelVal: string, effortVal?: string) => {
      onDraftConfigChange({
        model: modelVal,
        ...(effortVal ? { thoughtLevel: effortVal } : {}),
      });
    },
    [onDraftConfigChange]
  );

  const noopCancel = useCallback(() => undefined, []);
  const shouldAutoFocus = typeof window !== 'undefined' && window.innerWidth >= 768;

  return (
    <div className="flex h-full w-full flex-col items-center px-0 sm:px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:pb-1 pt-2">
      {/* Centered Emblem + Greeting floating cleanly in the framed obsidian canvas */}
      <div className="flex flex-1 w-full max-w-[720px] flex-col items-center justify-center text-center pb-6 px-2">
        <div className="mb-4 text-[var(--ink-primary)]">
          <BrandMark size={52} subtle />
        </div>
        <h1 className="text-balance text-[23px] sm:text-[28px] font-medium tracking-[-0.028em] leading-[1.22] text-[var(--ink-primary)]">
          {m.newConv.greeting(greetingName)}
        </h1>
        {latestSession && onSelectSession && (
          <button
            type="button"
            data-home-resume-latest
            onClick={() => onSelectSession(latestSession.id)}
            className="gh-pressable-subtle mt-5 inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-3.5 py-1.5 text-[12px] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink-primary)]"
          >
            <StatusGlyph
              status={latestSession.status}
              hasBackgroundTasks={latestSession.hasBackgroundTasks}
            />
            <span className="shrink-0 text-[var(--ink-muted)]">{m.newConv.resumeRecent}:</span>
            <span className="max-w-[210px] sm:max-w-[300px] truncate font-medium text-[var(--ink-primary)]">
              {latestSession.title}
            </span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60" />
          </button>
        )}
      </div>

      {/* Double-Deck Composer Tray */}
      <div className="w-full max-w-[720px] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-composer-tray)] p-1.5 shadow-[var(--composer-halo)]">
        {/* Top Metadata Strip */}
        <div className="flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 pt-0.5 pb-1.5 text-[11.5px] sm:text-[12px] text-[var(--ink-secondary)]">
          <div ref={hostMenuRef} className="relative shrink-0">
            <button
              type="button"
              data-device-picker-trigger
              onClick={() => setHostMenuOpen((v) => !v)}
              aria-expanded={hostMenuOpen}
              title={
                isRemoteNode && selectedNode
                  ? `${selectedNode.label} (${selectedNode.origin})`
                  : health?.hostname || m.newConv.thisComputer
              }
              className={`gh-pressable-subtle inline-flex items-center gap-1.5 rounded-lg px-2 py-1 transition-colors ${
                isRemoteNode
                  ? 'border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] font-medium'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
              }`}
            >
              <Monitor className="h-3.5 w-3.5 opacity-80" />
              <span className="max-w-[120px] truncate">
                {isRemoteNode && selectedNode ? selectedNode.label : m.newConv.thisComputer}
              </span>
              <ChevronDown
                className={`h-3 w-3 opacity-55 transition-transform duration-150 ${
                  hostMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {hostMenuOpen && (
              <div
                role="listbox"
                data-device-picker-menu
                aria-label={m.fleet.targetDeviceLabel}
                className="gh-popover-up absolute left-0 bottom-full mb-1.5 z-40 w-64 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)] text-[12px] space-y-0.5"
              >
                <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  {m.fleet.targetDeviceLabel}
                </div>
                {(fleetNodes && fleetNodes.length > 0
                  ? fleetNodes
                  : [
                      {
                        nodeId: 'self',
                        label: health?.nodeLabel || health?.hostname || m.newConv.thisComputer,
                        isSelf: true,
                        online: true,
                        origin: 'local',
                        hostname: health?.hostname,
                        projects,
                        providers: health?.providers,
                      },
                    ]
                ).map((node) => {
                  const active = node.nodeId === selectedNodeId;
                  const availCount = (node.providers ?? []).filter((p) => p.available).length;
                  return (
                    <button
                      key={node.nodeId}
                      type="button"
                      role="option"
                      aria-selected={active}
                      disabled={!node.online}
                      data-device-option={node.nodeId}
                      onClick={() => {
                        onSelectNodeId?.(node.nodeId);
                        setHostMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left transition-colors ${
                        active
                          ? 'bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                          : node.online
                            ? 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)]/45 cursor-not-allowed'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              node.online
                                ? 'bg-[var(--status-online-dot)]'
                                : 'bg-[var(--status-error)]'
                            }`}
                          />
                          <span className="truncate">
                            {node.isSelf ? `${m.fleet.thisDevice} (${node.label})` : node.label}
                          </span>
                        </div>
                        <div className="pl-3 text-[10.5px] text-[var(--ink-muted)] truncate tabular-nums">
                          {node.online
                            ? `${availCount} harness · ${node.projects.length} ${m.sidebar.projects.toLowerCase()}`
                            : m.fleet.offlineBadge}
                        </div>
                      </div>
                      {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />}
                    </button>
                  );
                })}
                {onOpenFleetModal && (
                  <div className="mt-1 border-t border-[var(--border-subtle)] pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setHostMenuOpen(false);
                        onOpenFleetModal();
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[11.5px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
                    >
                      <Layers className="h-3.5 w-3.5 opacity-70" />
                      <span>{m.fleet.manageDevices}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Project Picker Dropdown */}
          <div ref={projectMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setProjectMenuOpen((v) => !v)}
              aria-expanded={projectMenuOpen}
              className="gh-pressable-subtle inline-flex max-w-[200px] items-center gap-1.5 rounded-lg px-2 py-1 text-[var(--ink-primary)] hover:bg-[var(--bg-hover)]"
            >
              <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" />
              <span className="truncate font-medium">
                {selectedProject?.name || 'CLI Project'}
              </span>
              <ChevronDown
                className={`h-3 w-3 shrink-0 opacity-55 transition-transform duration-150 ${
                  projectMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {projectMenuOpen && (
              <>
                <div
                  onClick={closeProjectMenu}
                  className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
                />
                <div
                  role="listbox"
                  aria-label={m.newConv.selectProject}
                  className="gh-popover-up fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-50 max-h-[64dvh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:left-0 sm:bottom-full sm:mb-1.5 sm:max-h-64 sm:w-64 sm:rounded-xl sm:p-1.5"
                >
                  <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
                  <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    {m.sidebar.projects}
                  </div>
                  {selectableProjects.map((proj) => {
                    const active = proj.key === selectedProject?.key;
                    return (
                      <button
                        key={proj.key}
                        type="button"
                        role="option"
                        aria-selected={active}
                        onClick={() => {
                          onSelectProjectKey(proj.key);
                          setProjectMenuOpen(false);
                        }}
                        className={`flex min-h-[40px] sm:min-h-0 w-full items-center gap-2 rounded-lg px-2.5 sm:px-2 py-2 sm:py-1.5 text-left text-[13.5px] sm:text-[12.5px] transition ${
                          active
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                            : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        <Folder className="h-3.5 w-3.5 shrink-0 opacity-70" />
                        <span className="min-w-0 flex-1 truncate">{proj.name}</span>
                        {active && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Live Git Branch Pill (only shown when project is a Git repo — no redundant static clutter) */}
          {gitInfo?.isGit && (
            <span
              title={selectedProject?.path ?? gitInfo.checkoutLabel}
              className="hidden sm:inline-flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[var(--ink-muted)]"
            >
              <GitBranch className="h-3.5 w-3.5 shrink-0 opacity-75" />
              <span className="max-w-[140px] truncate font-mono text-[11px]">
                {gitInfo.checkoutLabel}
              </span>
            </span>
          )}
        </div>

        {/* Harness Selector Pill Strip */}
        <div
          role="radiogroup"
          aria-label={m.newConv.harnessLabel}
          data-harness-strip
          className="flex items-center gap-1 overflow-x-auto px-1.5 sm:px-2 pb-1.5 pr-6 sm:pr-2 no-scrollbar [mask-image:linear-gradient(to_right,black_90%,transparent)] sm:[mask-image:none]"
        >
          {providers.map((prov) => {
            const active = prov.provider === selectedProvider;
            return (
              <button
                key={prov.provider}
                type="button"
                role="radio"
                aria-checked={active}
                data-harness-option={prov.provider}
                disabled={!prov.available}
                title={
                  prov.available
                    ? `${prov.name}${prov.version ? ` (${prov.version})` : ''}`
                    : `${prov.name} · ${m.newConv.harnessUnavailable}`
                }
                onClick={() => {
                  onSelectProvider(prov.provider);
                  onSelectAccountId?.('');
                  if (prov.provider !== 'antigravity') {
                    onDraftConfigChange({
                      model: prov.defaultModel || prov.models?.[0]?.modelId || '',
                    });
                  } else {
                    const agyModel = health?.defaultConfigOptions?.find((o) => o.id === 'model');
                    onDraftConfigChange({
                      model: agyModel?.currentValue || agyModel?.options?.[0]?.value || '',
                    });
                  }
                }}
                className={`gh-pressable-subtle inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 sm:px-2.5 py-1 text-[11px] sm:text-[11.5px] font-medium transition-colors ${
                  active
                    ? 'border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(0,0,0,0.18)]'
                    : prov.available
                      ? 'border-transparent bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-subtle)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                      : 'border-transparent bg-transparent text-[var(--ink-muted)]/45 cursor-not-allowed'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    prov.available
                      ? active
                        ? 'bg-[var(--status-online-dot)]'
                        : 'bg-[var(--status-online-dot)]/60'
                      : 'bg-[var(--ink-muted)]/35'
                  }`}
                />
                <span>{prov.name}</span>
              </button>
            );
          })}
          {accountsForSelectedProvider.length > 1 && onSelectAccountId && (
            <select
              aria-label="Account"
              data-harness-account-select
              value={
                selectedAccountId ||
                accountsForSelectedProvider.find((a) => a.active)?.id ||
                ''
              }
              onChange={(e) => onSelectAccountId(e.target.value)}
              className="ml-auto h-6 shrink-0 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 text-[11px] text-[var(--ink-secondary)] outline-none focus:border-[var(--border-focus)]"
            >
              {accountsForSelectedProvider.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.label}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Inner Elevated Input Card */}
        <Composer
          prompt={prompt}
          onPromptChange={onPromptChange}
          promptHistory={promptHistory}
          images={images}
          onAddImages={onAddImages}
          onRemoveImage={onRemoveImage}
          configOptions={configOptions}
          availableModels={activeAvailableModels}
          slashCommands={slashCommands}
          savedPrompts={savedPrompts}
          contextPct={null}
          usageInfo={composerUsageInfo}
          activeCwd={selectedProject?.path ?? health?.cliProjectPath}
          defaultMode={defaultMode}
          enterToSend={enterToSend}
          isRunning={creating}
          embedded
          autoFocus={shouldAutoFocus}
          onSend={onSubmitNew}
          onCancel={noopCancel}
          onConfigChange={handleConfigChange}
          onSelectModelAndEffort={handleModelAndEffort}
          onSelectSavedPrompt={onSelectSavedPrompt}
          onOpenPromptVault={onOpenPromptVault}
          onOpenUsageInspector={onOpenUsage}
        />
      </div>
    </div>
  );
}
