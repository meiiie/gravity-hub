import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Folder, GitBranch, Laptop, Monitor } from 'lucide-react';
import { api } from '../api';
import { FALLBACK_MODE_OPTION } from '../domain/model-catalog';
import { useDismissible } from '../hooks/useDismissible';
import { useI18n } from '../i18n';
import type {
  ConfigOption,
  HubHealthResponse,
  ProjectGroup,
  SavedPrompt,
  SessionSummary,
  SlashCommandInfo,
  WorkspaceGitInfo,
} from '../types';
import { BrandMark } from './BrandMark';
import { Composer, type PendingImage } from './Composer';
import { StatusGlyph } from './StatusGlyph';

/**
 * 1:1 Official Antigravity `+ New Conversation` Welcome Canvas with centered emblem,
 * personalized greeting, and bottom-balanced Double-Deck Composer (This Computer · Project · Local Checkout).
 */
export function NewConversationView({
  projects,
  health,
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

  const selectableProjects = useMemo(
    () => projects.filter((p) => Boolean(p.path)),
    [projects]
  );

  // Prefer explicit selection, then the most recently active real project (matching Antigravity Real)
  const selectedProject = useMemo(() => {
    if (selectedProjectKey) {
      const found = selectableProjects.find((p) => p.key === selectedProjectKey);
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
      .workspaceGit(cwd)
      .then((info) => {
        if (active) setGitInfo(info);
      })
      .catch(() => {
        if (active) setGitInfo(null);
      });
    return () => {
      active = false;
    };
  }, [selectedProject?.path]);

  // 100% live account model & effort catalog delivered by /api/health (zero hardcoded models)
  const configOptions = useMemo<ConfigOption[]>(() => {
    const live = health?.defaultConfigOptions ?? [];
    const baseModel = live.find((o) => o.id === 'model');
    const baseEffort = live.find((o) => o.id === 'thought_level');
    const baseMode = live.find((o) => o.id === 'mode') ?? FALLBACK_MODE_OPTION;
    const result: ConfigOption[] = [];
    if (baseModel && baseModel.options.length > 0) {
      const validModel =
        draftConfig.model && baseModel.options.some((c) => c.value === draftConfig.model)
          ? draftConfig.model
          : baseModel.currentValue || baseModel.options[0].value;
      result.push({ ...baseModel, currentValue: validModel });
    }
    if (baseEffort && baseEffort.options.length > 0) {
      const validEffort =
        draftConfig.thoughtLevel && baseEffort.options.some((c) => c.value === draftConfig.thoughtLevel)
          ? draftConfig.thoughtLevel
          : baseEffort.currentValue || baseEffort.options[0].value;
      result.push({ ...baseEffort, currentValue: validEffort });
    }
    result.push({ ...baseMode, currentValue: draftConfig.mode || baseMode.currentValue });
    return result;
  }, [health?.defaultConfigOptions, draftConfig]);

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
              onClick={() => setHostMenuOpen((v) => !v)}
              aria-expanded={hostMenuOpen}
              title={health?.hostname || m.newConv.thisComputer}
              className="gh-pressable-subtle inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <Monitor className="h-3.5 w-3.5 opacity-75" />
              <span className="hidden sm:inline">{m.newConv.thisComputer}</span>
              <ChevronDown
                className={`h-3 w-3 opacity-55 transition-transform duration-150 ${
                  hostMenuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {hostMenuOpen && (
              <div className="gh-popover-up absolute left-0 bottom-full mb-1.5 z-40 w-56 rounded-xl bg-[var(--bg-elevated)] p-2.5 shadow-[var(--shadow-popover)] text-[12px] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--ink-primary)]">
                    {health?.hostname || 'gravity-host'}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--status-online-dot)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--status-online-dot)]" />
                    {m.common.local}
                  </span>
                </div>
                <div className="flex justify-between text-[11px] text-[var(--ink-muted)]">
                  <span>{m.sidebar.hostEngine}</span>
                  <span className="font-mono text-[var(--ink-secondary)]">
                    agy {health?.agyVersion ?? '—'}
                  </span>
                </div>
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

          {/* Live Git Checkout Indicator */}
          <span
            title={selectedProject?.path ?? m.newConv.localWorkspace}
            className="inline-flex min-w-0 items-center gap-1.5 rounded-lg px-1.5 sm:px-2 py-1 text-[var(--ink-muted)]"
          >
            {gitInfo?.isGit ? (
              <GitBranch className="h-3.5 w-3.5 shrink-0 opacity-75" />
            ) : (
              <Laptop className="h-3.5 w-3.5 shrink-0 opacity-75" />
            )}
            <span className="truncate">
              {gitInfo?.isGit ? gitInfo.checkoutLabel : m.newConv.localCheckout}
            </span>
          </span>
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
          availableModels={health?.availableModels}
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
