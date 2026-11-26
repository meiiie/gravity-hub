import type { TimelineItem, TokenUsage, ToolCallInfo } from '../types';

export interface PlanStep {
  title: string;
  status: 'pending' | 'in_progress' | 'done' | 'skipped' | 'failed';
}

export interface EditDiffInfo {
  filePath: string;
  fileName: string;
  target: string;
  replacement: string;
  added: number;
  removed: number;
}

export interface CommandInfo {
  summary?: string;
  command: string;
}

export type ToolActionVerb =
  | 'Analyzed'
  | 'Edited'
  | 'Created'
  | 'Ran'
  | 'Searched'
  | 'Tool';

export interface ActivityToolStep {
  kind: 'tool';
  id: string;
  tool: ToolCallInfo;
  verb: ToolActionVerb;
  label: string;
  fileName?: string;
  lineRange?: string;
  linesAdded?: number;
  linesRemoved?: number;
  detail?: string;
  outputText?: string;
  exitCode?: number;
  editDiff?: EditDiffInfo;
  commandInfo?: CommandInfo;
  unwrappedInput?: Record<string, unknown>;
}

export interface ActivityThoughtStep {
  kind: 'thought';
  id: string;
  text: string;
}

export type ActivityStep = ActivityToolStep | ActivityThoughtStep;

export interface ActivityClusterSegment {
  kind: 'activity';
  id: string;
  focusTitle?: string;
  actionSteps: ActivityToolStep[];
  thoughtSteps: ActivityThoughtStep[];
  toolCount: number;
  thoughtCount: number;
  durationSec: number | null;
  summaryText: string;
  planSteps: PlanStep[];
  firstTimestamp: string;
  lastTimestamp: string;
}

export interface SubagentSegment {
  kind: 'subagent';
  id: string;
  role: string;
  typeName: string;
  prompt?: string;
  timestamp: string;
}

export interface AssistantSegment {
  kind: 'assistant';
  id: string;
  text: string;
  model?: string;
  usage?: TokenUsage;
  timestamp: string;
}

export interface NoticeSegment {
  kind: 'notice';
  id: string;
  level: 'info' | 'warning' | 'error';
  text: string;
  timestamp: string;
}

export type TurnSegment =
  | ActivityClusterSegment
  | SubagentSegment
  | AssistantSegment
  | NoticeSegment;

export interface ConversationTurn {
  id: string;
  index: number;
  userMessage?: {
    id: string;
    text: string;
    images?: string[];
    timestamp: string;
  };
  segments: TurnSegment[];
  latestFocus?: string;
  latestPlanSteps: PlanStep[];
  fileChanges: SessionFileChange[];
  totalAdded: number;
  totalRemoved: number;
  lastTimestamp: string;
  model?: string;
  usage?: TokenUsage;
}

export type UserMessagePart =
  | { kind: 'text'; value: string }
  | { kind: 'file'; path: string; name: string };

export function unwrapJsonValue(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    trimmed === 'true' ||
    trimmed === 'false' ||
    /^-?\d+$/.test(trimmed)
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return val;
    }
  }
  return val;
}

export function unwrapToolArgs(input: unknown): Record<string, unknown> | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
    out[k] = unwrapJsonValue(v);
  }
  return out;
}

export function basename(pathValue: string): string {
  const unquoted = pathValue.trim().replace(/^["']+|["']+$/g, '');
  const normalized = unquoted.replace(/\\/g, '/').replace(/\/+$/, '');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || unquoted;
}

/** Computes exact changed line counts (+added / -removed) trimming unchanged prefix/suffix lines. */
function computeLineDiffCounts(target: string, replacement: string): { added: number; removed: number } {
  const oldLines = target ? target.split('\n') : [];
  const newLines = replacement ? replacement.split('\n') : [];

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    oldEnd > prefix &&
    newEnd > prefix &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  return {
    removed: Math.max(0, oldEnd - prefix),
    added: Math.max(0, newEnd - prefix),
  };
}

export function parseUserMessageParts(text: string): UserMessagePart[] {
  const parts: UserMessagePart[] = [];
  const regex = /@\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ kind: 'text', value: text.slice(lastIndex, match.index) });
    }
    const rawPath = match[1].trim();
    parts.push({ kind: 'file', path: rawPath, name: basename(rawPath) });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    parts.push({ kind: 'text', value: text.slice(lastIndex) });
  }
  return parts.length > 0 ? parts : [{ kind: 'text', value: text }];
}

function cleanToolOutput(raw: string): string {
  return raw
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      return !t.startsWith('Created At:') && !t.startsWith('Completed At:');
    })
    .join('\n')
    .trim();
}

function parsePlanSteps(args: Record<string, unknown> | null): PlanStep[] | null {
  if (!args) return null;
  const raw = args.steps;
  if (!Array.isArray(raw)) return null;
  const parsed: PlanStep[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const title = typeof rec.title === 'string' ? rec.title.trim() : '';
    const status = typeof rec.status === 'string' ? rec.status : 'pending';
    if (!title) continue;
    const validStatus: PlanStep['status'] =
      status === 'done' ||
      status === 'in_progress' ||
      status === 'skipped' ||
      status === 'failed'
        ? status
        : 'pending';
    parsed.push({ title, status: validStatus });
  }
  return parsed.length > 0 ? parsed : null;
}

export function describeToolCall(tool: ToolCallInfo): {
  verb: ToolActionVerb;
  label: string;
  fileName?: string;
  lineRange?: string;
  linesAdded?: number;
  linesRemoved?: number;
  detail?: string;
  editDiff?: EditDiffInfo;
  commandInfo?: CommandInfo;
  unwrappedInput?: Record<string, unknown>;
} {
  const args = unwrapToolArgs(tool.input);
  const name = tool.name;

  const readPath = () => {
    const p =
      typeof args?.Path === 'string'
        ? args.Path
        : typeof args?.path === 'string'
          ? args.path
          : '';
    return p.trim();
  };

  if (name === 'read_file' || name === 'view_file') {
    const p = readPath();
    const startLine = typeof args?.StartLine === 'number' ? args.StartLine : undefined;
    const endLine = typeof args?.EndLine === 'number' ? args.EndLine : undefined;
    const lineRange =
      startLine !== undefined && endLine !== undefined
        ? `#L${startLine}-${endLine}`
        : startLine !== undefined
          ? `#L${startLine}`
          : undefined;
    const fileName = p ? basename(p) : undefined;
    return {
      verb: 'Analyzed',
      label: 'Analyzed',
      fileName,
      lineRange,
      detail: fileName,
      unwrappedInput: args ?? undefined,
    };
  }

  if (
    name === 'edit_file' ||
    name === 'replace_file_content' ||
    name === 'multi_replace_file_content'
  ) {
    const p = readPath();
    const fileName = p ? basename(p) : undefined;
    const target = typeof args?.Target === 'string' ? args.Target : '';
    const replacement = typeof args?.Replacement === 'string' ? args.Replacement : '';
    const fallbackCounts = computeLineDiffCounts(target, replacement);
    const added = tool.diffStats ? tool.diffStats.added : fallbackCounts.added;
    const removed = tool.diffStats ? tool.diffStats.removed : fallbackCounts.removed;
    const editDiff: EditDiffInfo | undefined =
      p && (target || replacement)
        ? {
            filePath: p,
            fileName: fileName || p,
            target,
            replacement,
            added,
            removed,
          }
        : undefined;
    const hasStats = Boolean(tool.diffStats || editDiff);
    return {
      verb: 'Edited',
      label: 'Edited',
      fileName,
      linesAdded: hasStats ? added : undefined,
      linesRemoved: hasStats ? removed : undefined,
      detail: fileName,
      editDiff,
      unwrappedInput: args ?? undefined,
    };
  }

  if (name === 'write_file' || name === 'write_to_file') {
    const p = readPath();
    const fileName = p ? basename(p) : undefined;
    const overwrite = args?.Overwrite === true;
    const content = typeof args?.Content === 'string' ? args.Content : '';
    const fallbackLines = content ? content.split('\n').length : 0;
    const added = tool.diffStats ? tool.diffStats.added : fallbackLines;
    const removed = tool.diffStats ? tool.diffStats.removed : 0;
    const isNew = tool.diffStats ? tool.diffStats.isNewFile : !overwrite;
    const verb: ToolActionVerb = isNew ? 'Created' : 'Edited';
    return {
      verb,
      label: verb,
      fileName,
      linesAdded: added > 0 ? added : undefined,
      linesRemoved: added > 0 ? removed : undefined,
      detail: fileName,
      unwrappedInput: args ?? undefined,
    };
  }

  if (name === 'run_command' || name === 'execute') {
    const summary = typeof args?.toolSummary === 'string' ? args.toolSummary.trim() : '';
    const cmd = typeof args?.CommandLine === 'string' ? args.CommandLine.trim() : '';
    const firstCmdLine = cmd.split('\n')[0]?.slice(0, 64);
    return {
      verb: 'Ran',
      label: 'Ran',
      detail: summary || firstCmdLine || undefined,
      commandInfo: cmd ? { summary: summary || undefined, command: cmd } : undefined,
      unwrappedInput: args ?? undefined,
    };
  }

  if (name === 'search_web') {
    const q = typeof args?.query === 'string' ? args.query.trim() : '';
    return {
      verb: 'Searched',
      label: 'Searched',
      detail: q ? q.slice(0, 64) : undefined,
      unwrappedInput: args ?? undefined,
    };
  }

  if (tool.title && tool.title.trim().length > 0 && tool.title !== name) {
    return { verb: 'Tool', label: tool.title.trim(), unwrappedInput: args ?? undefined };
  }

  return { verb: 'Tool', label: name, unwrappedInput: args ?? undefined };
}

export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds < 1) return null;
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s > 0 ? `${m}m ${s}s` : `${m}m`;
}

function computeElapsedSec(startIso: string, endIso: string): number | null {
  const a = Date.parse(startIso);
  const b = Date.parse(endIso);
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return null;
  return Math.round((b - a) / 1000);
}

function summarizeCluster(cluster: ActivityClusterSegment): string {
  const dur = formatDuration(cluster.durationSec);
  if (cluster.focusTitle) {
    return cluster.focusTitle;
  }
  if (dur) {
    return `Worked for ${dur}`;
  }
  if (cluster.toolCount === 0) {
    return cluster.thoughtCount === 1 ? 'Thought briefly' : `Thought · ${cluster.thoughtCount}`;
  }
  return cluster.toolCount === 1 ? 'Worked · 1 step' : `Worked · ${cluster.toolCount} steps`;
}

const groupedTurnsCache = new WeakMap<TimelineItem[], ConversationTurn[]>();
const sessionChangesCache = new WeakMap<ConversationTurn[], SessionFileChange[]>();

export function groupTimelineIntoTurns(items: TimelineItem[]): ConversationTurn[] {
  const hit = groupedTurnsCache.get(items);
  if (hit) return hit;

  const turns: ConversationTurn[] = [];
  let current: ConversationTurn | null = null;
  let activeCluster: ActivityClusterSegment | null = null;
  let lastTurnAnchorTs = '';

  const ensureTurn = (fallbackId: string, ts: string): ConversationTurn => {
    if (!current) {
      current = {
        id: `turn-${turns.length}-${fallbackId}`,
        index: turns.length + 1,
        segments: [],
        latestPlanSteps: [],
        fileChanges: [],
        totalAdded: 0,
        totalRemoved: 0,
        lastTimestamp: ts,
      };
      turns.push(current);
    }
    return current;
  };

  const getActiveCluster = (): ActivityClusterSegment | null => activeCluster;

  const ensureCluster = (id: string, ts: string, turn: ConversationTurn): ActivityClusterSegment => {
    if (!activeCluster) {
      activeCluster = {
        kind: 'activity',
        id: `act-${id}`,
        actionSteps: [],
        thoughtSteps: [],
        toolCount: 0,
        thoughtCount: 0,
        durationSec: null,
        summaryText: '',
        planSteps: [...turn.latestPlanSteps],
        firstTimestamp: lastTurnAnchorTs || ts,
        lastTimestamp: ts,
      };
    }
    return activeCluster;
  };

  const flushCluster = (endTimestamp?: string) => {
    if (
      activeCluster &&
      (activeCluster.actionSteps.length > 0 ||
        activeCluster.thoughtSteps.length > 0 ||
        activeCluster.planSteps.length > 0) &&
      current
    ) {
      const endTs = endTimestamp || activeCluster.lastTimestamp;
      activeCluster.durationSec = computeElapsedSec(
        activeCluster.firstTimestamp || lastTurnAnchorTs,
        endTs
      );
      activeCluster.summaryText = summarizeCluster(activeCluster);
      current.segments.push(activeCluster);
    }
    activeCluster = null;
  };

  for (const item of items) {
    const { payload } = item;

    if (payload.kind === 'user_message') {
      flushCluster();
      lastTurnAnchorTs = item.timestamp;
      current = {
        id: `turn-${turns.length}-${item.id}`,
        index: turns.length + 1,
        userMessage: {
          id: item.id,
          text: payload.text,
          images: payload.images,
          timestamp: item.timestamp,
        },
        segments: [],
        latestPlanSteps: [],
        fileChanges: [],
        totalAdded: 0,
        totalRemoved: 0,
        lastTimestamp: item.timestamp,
      };
      turns.push(current);
      continue;
    }

    const turn = ensureTurn(item.id, item.timestamp);
    if (item.timestamp) turn.lastTimestamp = item.timestamp;

    if (payload.kind === 'thinking') {
      const cluster = ensureCluster(item.id, item.timestamp, turn);
      cluster.lastTimestamp = item.timestamp || cluster.lastTimestamp;
      cluster.thoughtSteps.push({ kind: 'thought', id: item.id, text: payload.text });
      cluster.thoughtCount += 1;
      continue;
    }

    if (payload.kind === 'tool_call') {
      const args = unwrapToolArgs(payload.tool.input);

      // `update_focus` sets the phase title of the cluster (not a noisy child row!)
      if (payload.tool.name === 'update_focus') {
        const focus = typeof args?.focus === 'string' ? args.focus.trim() : '';
        if (focus) {
          turn.latestFocus = focus;
          const cluster = ensureCluster(item.id, item.timestamp, turn);
          cluster.focusTitle = focus;
          cluster.lastTimestamp = item.timestamp || cluster.lastTimestamp;
        }
        continue;
      }

      // `update_steps` updates the interactive checklist pill (not a noisy child row!)
      if (payload.tool.name === 'update_steps') {
        const parsedSteps = parsePlanSteps(args);
        if (parsedSteps) {
          turn.latestPlanSteps = parsedSteps;
          const cluster = ensureCluster(item.id, item.timestamp, turn);
          cluster.planSteps = parsedSteps;
          cluster.lastTimestamp = item.timestamp || cluster.lastTimestamp;
        }
        continue;
      }

      // Surface `invoke_subagent` as a first-class inline row right in the flow
      if (payload.tool.name === 'invoke_subagent') {
        const role =
          typeof args?.Role === 'string' && args.Role.trim()
            ? args.Role.trim()
            : typeof args?.TypeName === 'string'
              ? args.TypeName.trim()
              : 'Subagent';
        const typeName =
          typeof args?.TypeName === 'string' ? args.TypeName.trim() : 'subagent';
        const promptText = typeof args?.Prompt === 'string' ? args.Prompt.trim() : undefined;
        flushCluster(item.timestamp);
        turn.segments.push({
          kind: 'subagent',
          id: `sub-${item.id}`,
          role,
          typeName,
          prompt: promptText,
          timestamp: item.timestamp,
        });
        lastTurnAnchorTs = item.timestamp;
        continue;
      }

      const cluster = ensureCluster(item.id, item.timestamp, turn);
      cluster.lastTimestamp = item.timestamp || cluster.lastTimestamp;
      const described = describeToolCall(payload.tool);
      cluster.actionSteps.push({
        kind: 'tool',
        id: item.id,
        tool: payload.tool,
        verb: described.verb,
        label: described.label,
        fileName: described.fileName,
        lineRange: described.lineRange,
        linesAdded: described.linesAdded,
        linesRemoved: described.linesRemoved,
        detail: described.detail,
        editDiff: described.editDiff,
        commandInfo: described.commandInfo,
        unwrappedInput: described.unwrappedInput,
      });
      cluster.toolCount += 1;
      continue;
    }

    if (payload.kind === 'tool_output') {
      const cleaned = cleanToolOutput(payload.text);
      if (!cleaned) continue;

      const cluster = getActiveCluster();
      if (cluster) {
        cluster.lastTimestamp = item.timestamp || cluster.lastTimestamp;
        for (let i = cluster.actionSteps.length - 1; i >= 0; i -= 1) {
          const step = cluster.actionSteps[i];
          if (!step.outputText) {
            step.outputText = cleaned;
            step.exitCode = payload.exitCode;
            break;
          }
        }
      }
      continue;
    }

    if (payload.kind === 'assistant_message') {
      flushCluster(item.timestamp);
      lastTurnAnchorTs = item.timestamp;
      if (payload.model) turn.model = payload.model;
      if (payload.usage) turn.usage = payload.usage;
      turn.segments.push({
        kind: 'assistant',
        id: item.id,
        text: payload.text,
        model: payload.model,
        usage: payload.usage,
        timestamp: item.timestamp,
      });
      continue;
    }

    if (payload.kind === 'notice') {
      flushCluster(item.timestamp);
      turn.segments.push({
        kind: 'notice',
        id: item.id,
        level: payload.level,
        text: payload.text,
        timestamp: item.timestamp,
      });
    }
  }

  flushCluster();

  for (const turn of turns) {
    const changes = extractTurnFileChanges(turn);
    turn.fileChanges = changes;
    let added = 0;
    let removed = 0;
    for (const c of changes) {
      added += c.added;
      removed += c.removed;
    }
    turn.totalAdded = added;
    turn.totalRemoved = removed;
  }

  groupedTurnsCache.set(items, turns);
  return turns;
}

export function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
  return `${Math.floor(diffSec / 86400)}d`;
}

export function formatClockTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}


export interface SessionFileChange {
  filePath: string;
  fileName: string;
  verb: 'Created' | 'Edited';
  added: number;
  removed: number;
  touches: number;
  latestDiff?: EditDiffInfo;
}

function collectFileChangesIntoMap(
  turn: ConversationTurn,
  byPath: Map<string, SessionFileChange>
): void {
  for (const seg of turn.segments) {
    if (seg.kind !== 'activity') continue;
    for (const step of seg.actionSteps) {
      if (step.verb !== 'Created' && step.verb !== 'Edited') continue;
      const rawPath =
        step.editDiff?.filePath ||
        (typeof step.unwrappedInput?.Path === 'string'
          ? step.unwrappedInput.Path
          : typeof step.unwrappedInput?.path === 'string'
            ? step.unwrappedInput.path
            : step.fileName || '');
      if (!rawPath) continue;
      const key = rawPath.replace(/\\/g, '/').toLowerCase();
      const existing = byPath.get(key);
      const add = step.linesAdded ?? 0;
      const rem = step.linesRemoved ?? 0;

      if (!existing) {
        byPath.set(key, {
          filePath: rawPath,
          fileName: step.fileName || basename(rawPath),
          verb: step.verb,
          added: add,
          removed: rem,
          touches: 1,
          latestDiff: step.editDiff,
        });
      } else {
        existing.added += add;
        existing.removed += rem;
        existing.touches += 1;
        if (step.editDiff) {
          existing.latestDiff = step.editDiff;
        }
      }
    }
  }
}

export function extractTurnFileChanges(turn: ConversationTurn): SessionFileChange[] {
  const byPath = new Map<string, SessionFileChange>();
  collectFileChangesIntoMap(turn, byPath);
  return Array.from(byPath.values());
}

/** Aggregates every file created or edited across all turns for the Header Changes panel. */
export function extractSessionFileChanges(turns: ConversationTurn[]): SessionFileChange[] {
  const hit = sessionChangesCache.get(turns);
  if (hit) return hit;
  const byPath = new Map<string, SessionFileChange>();
  for (const turn of turns) {
    collectFileChangesIntoMap(turn, byPath);
  }
  const result = Array.from(byPath.values());
  sessionChangesCache.set(turns, result);
  return result;
}

export interface ContextualDiffLine {
  kind: 'context' | 'del' | 'add' | 'ellipsis';
  text: string;
}

/**
 * Builds a clean contextual unified diff by trimming unchanged leading/trailing lines
 * (keeping 2 lines of context around the actual edit hunk, matching GitHub / Cursor craft).
 */
export function buildContextualDiffLines(
  target: string,
  replacement: string,
  maxLinesPerSide = 48
): ContextualDiffLine[] {
  const oldLines = target ? target.split('\n') : [];
  const newLines = replacement ? replacement.split('\n') : [];

  let prefix = 0;
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix += 1;
  }

  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (
    oldEnd > prefix &&
    newEnd > prefix &&
    oldLines[oldEnd - 1] === newLines[newEnd - 1]
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }

  const out: ContextualDiffLine[] = [];
  const leadStart = Math.max(0, prefix - 2);
  if (leadStart > 0) {
    out.push({ kind: 'ellipsis', text: `… ${leadStart} dòng không đổi …` });
  }
  for (let i = leadStart; i < prefix; i += 1) {
    out.push({ kind: 'context', text: oldLines[i] });
  }

  const delSlice = oldLines.slice(prefix, oldEnd);
  for (const line of delSlice.slice(0, maxLinesPerSide)) {
    out.push({ kind: 'del', text: line });
  }
  if (delSlice.length > maxLinesPerSide) {
    out.push({ kind: 'ellipsis', text: `… còn ${delSlice.length - maxLinesPerSide} dòng bị xóa …` });
  }

  const addSlice = newLines.slice(prefix, newEnd);
  for (const line of addSlice.slice(0, maxLinesPerSide)) {
    out.push({ kind: 'add', text: line });
  }
  if (addSlice.length > maxLinesPerSide) {
    out.push({ kind: 'ellipsis', text: `… còn ${addSlice.length - maxLinesPerSide} dòng mới …` });
  }

  const trailEnd = Math.min(oldLines.length, oldEnd + 2);
  for (let i = oldEnd; i < trailEnd; i += 1) {
    out.push({ kind: 'context', text: oldLines[i] });
  }
  if (trailEnd < oldLines.length) {
    out.push({ kind: 'ellipsis', text: `… ${oldLines.length - trailEnd} dòng không đổi …` });
  }
  return out;
}

/** Exports a clean Markdown transcript of the current conversation. */
export function exportConversationMarkdown(
  title: string,
  projectName: string,
  turns: ConversationTurn[]
): string {
  const lines: string[] = [`# ${projectName} / ${title}`, ''];
  for (const turn of turns) {
    if (turn.userMessage) {
      lines.push(`## User`, '', turn.userMessage.text, '');
    }
    const assistantParts = turn.segments
      .filter((s) => s.kind === 'assistant')
      .map((s) => s.text);
    if (assistantParts.length > 0) {
      lines.push(`## Assistant`, '', assistantParts.join('\n\n'), '');
    }
  }
  return lines.join('\n');
}
