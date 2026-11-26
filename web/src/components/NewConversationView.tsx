import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Folder, GitBranch, Laptop, Monitor } from 'lucide-react';
import { api } from '../api';
import type {
  ConfigOption,
  HubHealthResponse,
  ProjectGroup,
  SlashCommandInfo,
  WorkspaceGitInfo,
} from '../types';
import { BrandMark } from './BrandMark';
import { Composer, type PendingImage } from './Composer';

const DEFAULT_MODEL_OPTIONS: ConfigOption = {
  id: 'model',
  name: 'Model',
  category: 'model',
  currentValue: 'gemini-4-neon',
  options: [
    { value: 'gemini-4-neon', name: 'Gemini 4 Neon' },
    { value: 'gemini-4-carbon', name: 'Gemini 4 Carbon' },
    { value: 'gemini-4-argon', name: 'Gemini 4 Argon' },
    { value: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' },
    { value: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Thinking)' },
    { value: 'claude-opus-4-6', name: 'Claude Opus 4.6 (Thinking)' },
  ],
};

const DEFAULT_EFFORT_OPTIONS: ConfigOption = {
  id: 'thought_level',
  name: 'Thinking Effort',
  category: 'thought_level',
  currentValue: 'high',
  options: [
    { value: 'low', name: 'Low' },
    { value: 'medium', name: 'Medium' },
    { value: 'high', name: 'High' },
    { value: 'xhigh', name: 'Extra High' },
  ],
};

const DEFAULT_MODE_OPTIONS: ConfigOption = {
  id: 'mode',
  name: 'Local Permissions',
  category: 'mode',
  currentValue: 'turbo',
  options: [
    { value: 'request-review', name: 'Request Review', description: 'Every command requires approval.' },
    { value: 'default', name: 'Default', description: 'Ask before edits and sensitive operations.' },
    { value: 'accept-edits', name: 'Accept edits', description: 'Approve file edits in the workspace without asking.' },
    { value: 'auto', name: 'Auto', description: 'Automatically decide if commands run.' },
    { value: 'plan', name: 'Plan', description: 'Plan carefully before executing a task.' },
    { value: 'turbo', name: 'Turbo', description: 'Run all commands without restrictions.' },
  ],
};

/**
 * 1:1 Official Antigravity `+ New Conversation` Welcome Canvas with centered emblem,
 * personalized greeting, and Double-Deck Composer (This Computer · Project · Local Checkout).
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
  defaultMode,
  enterToSend,
  draftConfig,
  onDraftConfigChange,
  creating,
  onSubmitNew,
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
  defaultMode: string;
  enterToSend: boolean;
  draftConfig: { model: string; thoughtLevel: string; mode: string };
  onDraftConfigChange: (patch: Partial<{ model: string; thoughtLevel: string; mode: string }>) => void;
  creating: boolean;
  onSubmitNew: () => void;
}) {
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const [gitInfo, setGitInfo] = useState<WorkspaceGitInfo | null>(null);
  const projectMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!projectMenuOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (projectMenuRef.current && !projectMenuRef.current.contains(e.target as Node)) {
        setProjectMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProjectMenuOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [projectMenuOpen]);

  const selectableProjects = useMemo(
    () => projects.filter((p) => Boolean(p.path)),
    [projects]
  );

  const selectedProject = useMemo(() => {
    if (selectedProjectKey) {
      const found = selectableProjects.find((p) => p.key === selectedProjectKey);
      if (found) return found;
    }
    return (
      selectableProjects.find((p) => p.name === 'CLI Project') ??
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

  const configOptions = useMemo<ConfigOption[]>(
    () => [
      { ...DEFAULT_MODEL_OPTIONS, currentValue: draftConfig.model },
      { ...DEFAULT_EFFORT_OPTIONS, currentValue: draftConfig.thoughtLevel },
      { ...DEFAULT_MODE_OPTIONS, currentValue: draftConfig.mode },
    ],
    [draftConfig]
  );

  const greetingName = health?.userDisplayName || 'there';

  return (
    <div className="flex h-full w-full flex-col items-center justify-center px-4 pb-8 pt-6">
      <div className="flex w-full max-w-[44rem] flex-col items-center">
        {/* Centered Emblem + Greeting */}
        <div className="mb-10 flex flex-col items-center text-center space-y-5">
          <div className="text-[var(--ink-primary)]">
            <BrandMark size={52} subtle />
          </div>
          <h1 className="text-[22px] sm:text-[25px] font-medium tracking-[-0.025em] text-[var(--ink-primary)]">
            Hey {greetingName}, what should we build today?
          </h1>
        </div>

        {/* Official Antigravity Double-Deck Composer Tray */}
        <div className="w-full rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-composer)] p-1.5 shadow-[var(--composer-halo)]">
          {/* Top Metadata Strip: This Computer · Project · Local Checkout */}
          <div className="flex flex-wrap items-center gap-1 px-2 pt-0.5 pb-1.5 text-[12px] text-[var(--ink-secondary)]">
            <span
              title={health?.hostname ? `Host: ${health.hostname}` : 'Local host'}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[var(--ink-secondary)]"
            >
              <Monitor className="h-3.5 w-3.5 opacity-75" />
              <span>This Computer</span>
              <ChevronDown className="h-3 w-3 opacity-50" />
            </span>

            {/* Project Picker Dropdown */}
            <div ref={projectMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setProjectMenuOpen((v) => !v)}
                aria-expanded={projectMenuOpen}
                className="inline-flex max-w-[200px] items-center gap-1.5 rounded-lg px-2 py-1 text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
              >
                <Folder className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="truncate font-medium">
                  {selectedProject?.name || 'CLI Project'}
                </span>
                <ChevronDown className="h-3 w-3 shrink-0 opacity-55" />
              </button>

              {projectMenuOpen && (
                <div
                  role="listbox"
                  aria-label="Select project"
                  className="gh-popover-in absolute left-0 top-full mt-1.5 z-40 max-h-64 w-64 overflow-y-auto rounded-xl bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]"
                >
                  <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                    Projects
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
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition ${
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
              )}
            </div>

            {/* Live Git Checkout Indicator */}
            <span
              title={selectedProject?.path ?? 'Local workspace'}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[var(--ink-muted)]"
            >
              {gitInfo?.isGit ? (
                <GitBranch className="h-3.5 w-3.5 opacity-75" />
              ) : (
                <Laptop className="h-3.5 w-3.5 opacity-75" />
              )}
              <span>{gitInfo?.checkoutLabel || 'Local Checkout'}</span>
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
            slashCommands={slashCommands}
            contextPct={null}
            activeCwd={selectedProject?.path ?? health?.cliProjectPath}
            defaultMode={defaultMode}
            enterToSend={enterToSend}
            isRunning={creating}
            embedded
            autoFocus
            onSend={onSubmitNew}
            onCancel={() => undefined}
            onConfigChange={(opt, val) => {
              if (opt.id === 'model') onDraftConfigChange({ model: val });
              else if (opt.id === 'thought_level') onDraftConfigChange({ thoughtLevel: val });
              else if (opt.id === 'mode') onDraftConfigChange({ mode: val });
            }}
          />
        </div>
      </div>
    </div>
  );
}
