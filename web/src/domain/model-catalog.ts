import type { ConfigChoice, ConfigOption } from '../types.ts';

export type ModelBadgeKind = 'new' | 'leaving' | 'notice';

export interface ModelBadgeMeta {
  kind: ModelBadgeKind;
  label: string;
  tooltip: string;
}

export interface OrchestratorVariant {
  value: string;
  label: string;
  shortLabel: string;
}

export interface ModelMenuEntry {
  key: string;
  label: string;
  /** Underlying ACP model value activated if clicked directly. */
  value: string;
  /** Whether this model accepts adjustable `thought_level` (Low/Medium/High/Extra High). */
  supportsEffort: boolean;
  /** Exact `thought_level` values supported by this model (`agy models` truth). */
  supportedEfforts?: readonly string[];
  /** Default effort preview label shown beside inactive effort-capable rows. */
  defaultEffortLabel?: string;
  /** Present on the grouped `Orchestrator` row containing Neon/Carbon/Argon variants. */
  orchestratorVariants?: OrchestratorVariant[];
  badge?: ModelBadgeMeta;
}

interface ModelMetadata {
  supportsEffort: boolean;
  supportedEfforts?: readonly string[];
  defaultEffortLabel?: string;
  badge?: ModelBadgeMeta;
  order: number;
}

const EFFORTS_4 = ['low', 'medium', 'high', 'xhigh'] as const;
const EFFORTS_3 = ['low', 'medium', 'high'] as const;

const MODEL_META: Record<string, ModelMetadata> = {
  'gemini-4-neon': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_4,
    defaultEffortLabel: 'High',
    badge: {
      kind: 'new',
      label: 'New',
      tooltip: 'Flagship Gemini 4 model with adjustable thinking effort.',
    },
    order: 10,
  },
  'gemini-4-carbon': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_3,
    defaultEffortLabel: 'Medium',
    badge: {
      kind: 'new',
      label: 'New',
      tooltip: 'Balanced Gemini 4 model optimized for fast coding and reasoning.',
    },
    order: 20,
  },
  'gemini-4-argon': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_3,
    defaultEffortLabel: 'Medium',
    badge: {
      kind: 'leaving',
      label: 'Leaving Soon',
      tooltip: 'Previous Gemini 4 preview checkpoint scheduled for retirement.',
    },
    order: 30,
  },
  'gemini-4-hydrogen': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_4,
    defaultEffortLabel: 'Medium',
    badge: {
      kind: 'new',
      label: 'New',
      tooltip: 'High-throughput Gemini 4 model for responsive iterations.',
    },
    order: 40,
  },
  'gemini-pro-orchestrator-neon': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_4,
    defaultEffortLabel: 'High',
    order: 50,
  },
  'gemini-pro-orchestrator': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_3,
    defaultEffortLabel: 'High',
    order: 51,
  },
  'gemini-pro-orchestrator-argon': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_3,
    defaultEffortLabel: 'High',
    order: 52,
  },
  'gemini-3.8-flash': {
    supportsEffort: true,
    supportedEfforts: EFFORTS_3,
    defaultEffortLabel: 'Medium',
    badge: {
      kind: 'leaving',
      label: 'Leaving Soon',
      tooltip: 'Gemini 3.8 Flash preview scheduled to be replaced by Gemini 4.',
    },
    order: 60,
  },
  'claude-sonnet-4-6': {
    supportsEffort: false,
    badge: {
      kind: 'notice',
      label: 'Notice',
      tooltip: 'Third-party Claude model with built-in adaptive thinking.',
    },
    order: 70,
  },
  'claude-opus-4-6-thinking': {
    supportsEffort: false,
    badge: {
      kind: 'notice',
      label: 'Notice',
      tooltip: 'Third-party Claude Opus model with built-in extended thinking.',
    },
    order: 80,
  },
  'gpt-oss-120b-medium': {
    supportsEffort: false,
    badge: {
      kind: 'notice',
      label: 'Notice',
      tooltip: 'Open-weight 120B model running at fixed medium reasoning effort.',
    },
    order: 90,
  },
};

const ORCHESTRATOR_MAP: Record<string, { label: string; shortLabel: string }> = {
  'gemini-pro-orchestrator-neon': { label: 'Gemini 4 Neon', shortLabel: 'Neon' },
  'gemini-pro-orchestrator': { label: 'Gemini 4 Carbon', shortLabel: 'Carbon' },
  'gemini-pro-orchestrator-argon': { label: 'Gemini 4 Argon', shortLabel: 'Argon' },
};

export function isOrchestratorModel(modelValue: string): boolean {
  return modelValue.startsWith('gemini-pro-orchestrator');
}

export function modelSupportsThinkingEffort(modelValue: string): boolean {
  const exact = MODEL_META[modelValue];
  if (exact) return exact.supportsEffort;
  const lower = modelValue.toLowerCase();
  if (lower.startsWith('claude-') || lower.startsWith('gpt-oss')) return false;
  return lower.startsWith('gemini-');
}

export function formatEffortLabel(
  effortValue: string | undefined,
  effortOption?: ConfigOption
): string | null {
  if (!effortValue) return null;
  const matched = effortOption?.options.find((c) => c.value === effortValue)?.name;
  if (matched) return matched === 'Extra' ? 'Extra High' : matched;
  if (effortValue === 'xhigh') return 'Extra High';
  if (effortValue === 'high') return 'High';
  if (effortValue === 'medium') return 'Medium';
  if (effortValue === 'low') return 'Low';
  return effortValue;
}

/**
 * Organizes raw ACP `model` choices into Antigravity's clean 9-row menu hierarchy:
 * groups the 3 `Orchestrator` backends under one row with a nested backend + effort submenu,
 * preserves Antigravity's exact ordering/badges, and keeps any unknown future ACP models visible.
 */
export function buildModelMenuEntries(modelOption: ConfigOption): ModelMenuEntry[] {
  const orchestratorChoices: ConfigChoice[] = [];
  const regular: Array<{ order: number; entry: ModelMenuEntry }> = [];

  for (let i = 0; i < modelOption.options.length; i += 1) {
    const choice = modelOption.options[i];
    if (isOrchestratorModel(choice.value)) {
      orchestratorChoices.push(choice);
      continue;
    }
    const meta = MODEL_META[choice.value];
    regular.push({
      order: meta?.order ?? 100 + i,
      entry: {
        key: choice.value,
        label: choice.name,
        value: choice.value,
        supportsEffort: modelSupportsThinkingEffort(choice.value),
        supportedEfforts: meta?.supportedEfforts,
        defaultEffortLabel: meta?.defaultEffortLabel,
        badge: meta?.badge,
      },
    });
  }

  if (orchestratorChoices.length > 0) {
    const variants: OrchestratorVariant[] = orchestratorChoices.map((c) => ({
      value: c.value,
      label: ORCHESTRATOR_MAP[c.value]?.label ?? c.name,
      shortLabel: ORCHESTRATOR_MAP[c.value]?.shortLabel ?? c.name,
    }));
    const activeVariant =
      variants.find((v) => v.value === modelOption.currentValue) ?? variants[0];
    regular.push({
      order: 50,
      entry: {
        key: '__orchestrator__',
        label: 'Orchestrator',
        value: activeVariant.value,
        supportsEffort: true,
        supportedEfforts: MODEL_META[activeVariant.value]?.supportedEfforts ?? EFFORTS_4,
        defaultEffortLabel: `${activeVariant.label} High`,
        orchestratorVariants: variants,
        badge: {
          kind: 'new',
          label: 'New',
          tooltip: 'Multi-agent orchestrator coordinating sub-tasks automatically.',
        },
      },
    });
  }

  regular.sort((a, b) => a.order - b.order);
  return regular.map((r) => r.entry);
}

/** Computes the exact primary + secondary trigger pill labels matching Antigravity Real. */
export function formatModelTriggerDisplay(
  modelOption: ConfigOption,
  effortOption?: ConfigOption
): { primary: string; secondary: string | null; compactSecondary: string | null } {
  const curVal = modelOption.currentValue;
  const effortName = modelSupportsThinkingEffort(curVal)
    ? formatEffortLabel(effortOption?.currentValue, effortOption)
    : null;

  if (isOrchestratorModel(curVal)) {
    const backend = ORCHESTRATOR_MAP[curVal]?.label ?? 'Gemini 4 Neon';
    const secondary = effortName ? `${backend} ${effortName}` : backend;
    const shortBackend = ORCHESTRATOR_MAP[curVal]?.shortLabel ?? 'Neon';
    const compactEffort = effortName === 'Extra High' ? 'XHigh' : effortName;
    const compactSecondary = compactEffort ? `${shortBackend} ${compactEffort}` : shortBackend;
    return { primary: 'Orchestrator', secondary, compactSecondary };
  }

  const label =
    modelOption.options.find((c) => c.value === curVal)?.name ?? curVal;
  const compactSecondary = effortName === 'Extra High' ? 'XHigh' : effortName;
  return {
    primary: label,
    secondary: effortName,
    compactSecondary,
  };
}

/** Complete fallback catalog mirroring `agy acp 1.5.17` when health has not loaded yet. */
export const FALLBACK_MODEL_OPTION: ConfigOption = {
  id: 'model',
  name: 'Model',
  category: 'model',
  currentValue: 'gemini-4-neon',
  options: [
    { value: 'gemini-4-neon', name: 'Gemini 4 Neon' },
    { value: 'gemini-4-carbon', name: 'Gemini 4 Carbon' },
    { value: 'gemini-4-argon', name: 'Gemini 4 Argon' },
    { value: 'gemini-4-hydrogen', name: 'Gemini 4 Hydrogen' },
    { value: 'gemini-pro-orchestrator-neon', name: 'Orchestrator (Neon)' },
    { value: 'gemini-pro-orchestrator', name: 'Orchestrator (Carbon)' },
    { value: 'gemini-pro-orchestrator-argon', name: 'Orchestrator (Argon)' },
    { value: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
    { value: 'claude-sonnet-4-6', name: 'Claude Sonnet 4.6 (Thinking)' },
    { value: 'claude-opus-4-6-thinking', name: 'Claude Opus 4.6 (Thinking)' },
    { value: 'gpt-oss-120b-medium', name: 'GPT-OSS 120B (Medium)' },
  ],
};

export const FALLBACK_EFFORT_OPTION: ConfigOption = {
  id: 'thought_level',
  name: 'Thinking Level',
  category: 'thought_level',
  currentValue: 'high',
  options: [
    { value: 'low', name: 'Low' },
    { value: 'medium', name: 'Medium' },
    { value: 'high', name: 'High' },
    { value: 'xhigh', name: 'Extra High' },
  ],
};

export const FALLBACK_MODE_OPTION: ConfigOption = {
  id: 'mode',
  name: 'Mode',
  category: 'mode',
  currentValue: 'turbo',
  options: [
    { value: 'request-review', name: 'Request Review', description: 'Every command requires approval.' },
    { value: 'default', name: 'Default', description: 'Ask before edits and commands, per your permission settings.' },
    { value: 'accept-edits', name: 'Accept edits', description: 'Approve file edits in the workspace without asking.' },
    { value: 'auto', name: 'Auto', description: 'Approve edits and safe commands; ask before irreversible actions.' },
    { value: 'plan', name: 'Plan', description: 'Plan carefully before executing a task.' },
    { value: 'turbo', name: 'Turbo', description: 'Run all commands without restrictions.' },
  ],
};
