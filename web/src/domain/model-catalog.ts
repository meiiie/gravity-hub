import type { AvailableModelInfo, ConfigChoice, ConfigOption } from '../types.ts';

export interface OrchestratorVariant {
  value: string;
  label: string;
  shortLabel: string;
  supportedEfforts?: readonly string[];
  defaultEffortLabel?: string;
}

export interface ModelMenuEntry {
  key: string;
  label: string;
  /** Underlying ACP model value activated if clicked directly. */
  value: string;
  /** Derived dynamically from live account `availableModels` (multiple effort variants). */
  supportsEffort: boolean;
  /** Exact `thought_level` values supported by this model for the signed-in account. */
  supportedEfforts?: readonly string[];
  /** Account's default effort preview label shown beside inactive effort-capable rows. */
  defaultEffortLabel?: string;
  /** Grouped multi-agent Orchestrator backends discovered from this account's ACP catalog. */
  orchestratorVariants?: OrchestratorVariant[];
}

const CANONICAL_EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh'] as const;
const EFFORT_SUFFIXES: ReadonlyArray<readonly [string, (typeof CANONICAL_EFFORT_ORDER)[number]]> = [
  ['-xhigh', 'xhigh'],
  ['-high', 'high'],
  ['-medium', 'medium'],
  ['-low', 'low'],
];

export function isOrchestratorModel(modelValue: string, name?: string): boolean {
  const lowerVal = modelValue.toLowerCase();
  if (lowerVal.includes('orchestrator')) return true;
  if (name && name.toLowerCase().startsWith('orchestrator')) return true;
  return false;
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

function stripEffortSuffix(modelId: string): { base: string; effort: string | null } {
  const lower = modelId.toLowerCase();
  for (const [suffix, lv] of EFFORT_SUFFIXES) {
    if (lower.endsWith(suffix)) {
      return { base: modelId.slice(0, modelId.length - suffix.length), effort: lv };
    }
  }
  return { base: modelId, effort: null };
}

function extractOrchestratorShortLabel(choice: ConfigChoice): string {
  const paren = /\(([^)]+)\)\s*$/.exec(choice.name);
  if (paren?.[1]) return paren[1].trim();
  const stripped = choice.name.replace(/^orchestrator\s*/i, '').trim();
  return stripped || choice.name;
}

function resolveOrchestratorBackendChoice(
  orchChoice: ConfigChoice,
  regularChoices: readonly ConfigChoice[]
): ConfigChoice | undefined {
  const short = extractOrchestratorShortLabel(orchChoice).toLowerCase();
  if (!short) return undefined;
  return (
    regularChoices.find((c) => c.name.toLowerCase().endsWith(` ${short}`)) ??
    regularChoices.find((c) => c.value.toLowerCase().endsWith(`-${short}`)) ??
    regularChoices.find((c) => c.name.toLowerCase().includes(short))
  );
}

interface DynamicEffortInfo {
  supportedEfforts: readonly string[];
  defaultEffort: string;
}

/**
 * Derives per-model supported thinking efforts and default effort 100% dynamically
 * from the signed-in account's live `availableModels` (`agy acp` / `agy models`).
 * Zero hardcoded model lists or effort tables.
 */
export function deriveDynamicEffortMap(
  modelOption: ConfigOption,
  availableModels?: readonly AvailableModelInfo[]
): Map<string, DynamicEffortInfo> {
  const result = new Map<string, DynamicEffortInfo>();
  if (!availableModels || availableModels.length === 0) return result;

  const optionValues = new Set(modelOption.options.map((c) => c.value));
  const rawOrderByBase = new Map<string, string[]>();

  for (const m of availableModels) {
    // If the exact ID itself is a standalone fixed option (e.g. `gpt-oss-120b-medium`),
    // it is a fixed-effort model rather than a stripped variant.
    if (optionValues.has(m.modelId)) continue;
    const { base, effort } = stripEffortSuffix(m.modelId);
    if (!effort || !optionValues.has(base)) continue;
    const list = rawOrderByBase.get(base) ?? [];
    if (!list.includes(effort)) list.push(effort);
    rawOrderByBase.set(base, list);
  }

  for (const [base, seenInOrder] of rawOrderByBase.entries()) {
    if (seenInOrder.length < 2) continue;
    const ordered = CANONICAL_EFFORT_ORDER.filter((lv) => seenInOrder.includes(lv));
    result.set(base, {
      supportedEfforts: ordered,
      defaultEffort: seenInOrder[0],
    });
  }

  // Orchestrator models inherit the live effort capabilities of their matching backend model
  // when ACP lists orchestrators as single entries without suffixed IDs.
  const regularChoices = modelOption.options.filter((c) => !isOrchestratorModel(c.value, c.name));
  for (const c of modelOption.options) {
    if (!isOrchestratorModel(c.value, c.name) || result.has(c.value)) continue;
    const backend = resolveOrchestratorBackendChoice(c, regularChoices);
    if (backend && result.has(backend.value)) {
      result.set(c.value, result.get(backend.value)!);
    }
  }

  return result;
}

export function modelSupportsThinkingEffort(
  modelValue: string,
  availableModels?: readonly AvailableModelInfo[],
  modelOption?: ConfigOption
): boolean {
  if (!modelValue) return false;

  if (availableModels && availableModels.length > 0) {
    if (modelOption) {
      return deriveDynamicEffortMap(modelOption, availableModels).has(modelValue);
    }
    if (isOrchestratorModel(modelValue)) return true;
    const prefix = `${modelValue.toLowerCase()}-`;
    let count = 0;
    for (const m of availableModels) {
      const lower = m.modelId.toLowerCase();
      if (
        lower.startsWith(prefix) &&
        EFFORT_SUFFIXES.some(([suf]) => lower.endsWith(suf) && lower.length === modelValue.length + suf.length)
      ) {
        count += 1;
      }
    }
    return count >= 2;
  }

  // Fallback when `availableModels` hasn't arrived yet: infer purely from ID/name structure.
  const lower = modelValue.toLowerCase();
  if (
    lower.endsWith('-thinking') ||
    EFFORT_SUFFIXES.some(([suf]) => lower.endsWith(suf))
  ) {
    return false;
  }
  const choice = modelOption?.options.find((c) => c.value === modelValue);
  if (choice && /\((thinking|low|medium|high|xhigh)\)\s*$/i.test(choice.name)) {
    return false;
  }
  return isOrchestratorModel(modelValue, choice?.name) || !choice?.name.includes('(');
}

/**
 * Organizes the signed-in account's live ACP `model` choices into Antigravity's menu hierarchy:
 * preserves the account's exact live ordering, groups `Orchestrator` variants under one row,
 * and computes per-model effort levels dynamically from `availableModels` (zero hardcoding).
 */
export function buildModelMenuEntries(
  modelOption: ConfigOption,
  availableModels?: readonly AvailableModelInfo[]
): ModelMenuEntry[] {
  const effortMap = deriveDynamicEffortMap(modelOption, availableModels);
  const regularChoices = modelOption.options.filter((c) => !isOrchestratorModel(c.value, c.name));
  const orchestratorChoices = modelOption.options.filter((c) =>
    isOrchestratorModel(c.value, c.name)
  );

  const entries: ModelMenuEntry[] = [];
  let orchestratorInserted = false;

  for (const choice of modelOption.options) {
    if (isOrchestratorModel(choice.value, choice.name)) {
      if (orchestratorInserted) continue;
      orchestratorInserted = true;

      const variants: OrchestratorVariant[] = orchestratorChoices.map((oc) => {
        const shortLabel = extractOrchestratorShortLabel(oc);
        const backend = resolveOrchestratorBackendChoice(oc, regularChoices);
        const info = effortMap.get(oc.value) ?? (backend ? effortMap.get(backend.value) : undefined);
        return {
          value: oc.value,
          label: backend?.name ?? shortLabel,
          shortLabel,
          supportedEfforts: info?.supportedEfforts,
          defaultEffortLabel: info ? (formatEffortLabel(info.defaultEffort) ?? undefined) : undefined,
        };
      });

      const activeVariant =
        variants.find((v) => v.value === modelOption.currentValue) ?? variants[0];
      const activeDefaultEff = activeVariant.defaultEffortLabel ?? 'High';

      entries.push({
        key: '__orchestrator__',
        label: 'Orchestrator',
        value: activeVariant.value,
        supportsEffort: true,
        supportedEfforts: activeVariant.supportedEfforts,
        defaultEffortLabel: `${activeVariant.label} ${activeDefaultEff}`,
        orchestratorVariants: variants,
      });
      continue;
    }

    const dynEffort = effortMap.get(choice.value);
    const supportsEffort = dynEffort
      ? true
      : modelSupportsThinkingEffort(choice.value, availableModels, modelOption);

    entries.push({
      key: choice.value,
      label: choice.name,
      value: choice.value,
      supportsEffort,
      supportedEfforts: dynEffort?.supportedEfforts,
      defaultEffortLabel: dynEffort
        ? (formatEffortLabel(dynEffort.defaultEffort) ?? undefined)
        : undefined,
    });
  }

  return entries;
}

/** Computes the trigger pill labels dynamically from live account choices and active effort. */
export function formatModelTriggerDisplay(
  modelOption: ConfigOption,
  effortOption?: ConfigOption,
  availableModels?: readonly AvailableModelInfo[]
): { primary: string; secondary: string | null; compactSecondary: string | null } {
  const curVal = modelOption.currentValue;
  const activeChoice = modelOption.options.find((c) => c.value === curVal);
  const effortName = modelSupportsThinkingEffort(curVal, availableModels, modelOption)
    ? formatEffortLabel(effortOption?.currentValue, effortOption)
    : null;

  if (isOrchestratorModel(curVal, activeChoice?.name)) {
    const regularChoices = modelOption.options.filter((c) => !isOrchestratorModel(c.value, c.name));
    const shortBackend = activeChoice ? extractOrchestratorShortLabel(activeChoice) : curVal;
    const backendChoice = activeChoice
      ? resolveOrchestratorBackendChoice(activeChoice, regularChoices)
      : undefined;
    const backendLabel = backendChoice?.name ?? shortBackend;
    const secondary = effortName ? `${backendLabel} ${effortName}` : backendLabel;
    const compactEffort = effortName === 'Extra High' ? 'XHigh' : effortName;
    const compactSecondary = compactEffort ? `${shortBackend} ${compactEffort}` : shortBackend;
    return { primary: 'Orchestrator', secondary, compactSecondary };
  }

  const label = activeChoice?.name ?? curVal;
  const compactSecondary = effortName === 'Extra High' ? 'XHigh' : effortName;
  return {
    primary: label,
    secondary: effortName,
    compactSecondary,
  };
}

/**
 * Formats a raw backend model slug (e.g. `gemini-4-neon-high`, `claude-opus-4-6-thinking`)
 * into a clean human-readable label for TurnFooter so raw IDs never leak into the UI.
 */
export function formatModelDisplayName(
  rawId: string | null | undefined,
  effortLabels?: { low: string; medium: string; high: string; extraHigh: string }
): string {
  if (!rawId) return '';
  const trimmed = rawId.trim();
  if (!trimmed || trimmed.includes(' ')) return trimmed;

  const lower = trimmed.toLowerCase();
  let base = trimmed;
  let effortKey: 'low' | 'medium' | 'high' | 'extraHigh' | null = null;

  if (lower.endsWith('-xhigh') || lower.endsWith('-extra-high')) {
    base = trimmed.replace(/-(xhigh|extra-high)$/i, '');
    effortKey = 'extraHigh';
  } else if (lower.endsWith('-high')) {
    base = trimmed.replace(/-high$/i, '');
    effortKey = 'high';
  } else if (lower.endsWith('-medium') || lower.endsWith('-med')) {
    base = trimmed.replace(/-(medium|med)$/i, '');
    effortKey = 'medium';
  } else if (lower.endsWith('-low')) {
    base = trimmed.replace(/-low$/i, '');
    effortKey = 'low';
  } else if (lower.endsWith('-thinking')) {
    base = trimmed.replace(/-thinking$/i, '');
  }

  const tokens = base.split('-').filter(Boolean);
  const prettyTokens: string[] = [];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    const tl = t.toLowerCase();
    // Join consecutive single-digit version parts like `4` + `6` -> `4.6`
    if (/^\d+$/.test(t) && i + 1 < tokens.length && /^\d+$/.test(tokens[i + 1])) {
      prettyTokens.push(`${t}.${tokens[i + 1]}`);
      i += 1;
      continue;
    }
    if (tl === 'gpt' || tl === 'oss' || tl === 'pro' || tl === 'ai') {
      prettyTokens.push(tl === 'pro' ? 'Pro' : t.toUpperCase());
    } else if (/^\d+[bm]$/i.test(t)) {
      prettyTokens.push(t.toUpperCase());
    } else {
      prettyTokens.push(t.charAt(0).toUpperCase() + t.slice(1));
    }
  }

  const name = prettyTokens.join(' ');
  if (!effortKey) return name;
  const effText = effortLabels
    ? effortLabels[effortKey]
    : effortKey === 'extraHigh'
      ? 'Extra High'
      : effortKey.charAt(0).toUpperCase() + effortKey.slice(1);
  return `${name} · ${effText}`;
}

/** Local permission modes (protocol constants independent of account model catalog). */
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
