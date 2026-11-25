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
}

export interface CommandInfo {
  summary?: string;
  command: string;
}

export interface ActivityToolStep {
  kind: 'tool';
  id: string;
  tool: ToolCallInfo;
  label: string;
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
  steps: ActivityStep[];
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
    timestamp: string;
  };
  segments: TurnSegment[];
  latestFocus?: string;
  latestPlanSteps: PlanStep[];
  lastTimestamp: string;
  model?: string;
  usage?: TokenUsage;
}

export type UserMessagePart =
  | { kind: 'text'; value: string }
  | { kind: 'file'; path: string; name: string };

/**
 * Antigravity's transcript.jsonl stores each tool arg value as a JSON-encoded string
 * (e.g. `"\"E:\\foo\\bar.ts\""` or `"[{\"status\":\"done\"}]"`). Unwrap transparently.
 */
export function unwrapJsonValue(val: unknown): unknown {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']')) ||
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    trimmed === 'true' ||
    trimmed === 'false'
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
  label: string;
  detail?: string;
  editDiff?: EditDiffInfo;
  commandInfo?: CommandInfo;
  unwrappedInput?: Record<string, unknown>;
} {
  const args = unwrapToolArgs(tool.input);
  const name = tool.name;

  if (tool.title && tool.title.trim().length > 0 && tool.title !== name) {
    return { label: tool.title.trim(), unwrappedInput: args ?? undefined };
  }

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
    return {
      label: 'Đọc tệp',
      detail: p ? basename(p) : undefined,
      unwrappedInput: args ?? undefined,
    };
  }
  if (
    name === 'edit_file' ||
    name === 'replace_file_content' ||
    name === 'multi_replace_file_content'
  ) {
    const p = readPath();
    const target = typeof args?.Target === 'string' ? args.Target : '';
    const replacement = typeof args?.Replacement === 'string' ? args.Replacement : '';
    const editDiff: EditDiffInfo | undefined =
      p && (target || replacement)
        ? { filePath: p, fileName: basename(p), target, replacement }
        : undefined;
    return {
      label: 'Sửa tệp',
      detail: p ? basename(p) : undefined,
      editDiff,
      unwrappedInput: args ?? undefined,
    };
  }
  if (name === 'write_file' || name === 'write_to_file') {
    const p = readPath();
    return {
      label: 'Ghi tệp',
      detail: p ? basename(p) : undefined,
      unwrappedInput: args ?? undefined,
    };
  }
  if (name === 'run_command' || name === 'execute') {
    const summary = typeof args?.toolSummary === 'string' ? args.toolSummary.trim() : '';
    const cmd = typeof args?.CommandLine === 'string' ? args.CommandLine.trim() : '';
    const firstCmdLine = cmd.split('\n')[0]?.slice(0, 64);
    return {
      label: 'Chạy lệnh',
      detail: summary || firstCmdLine || undefined,
      commandInfo: cmd ? { summary: summary || undefined, command: cmd } : undefined,
      unwrappedInput: args ?? undefined,
    };
  }
  if (name === 'search_web') {
    const q = typeof args?.query === 'string' ? args.query.trim() : '';
    return {
      label: 'Tìm kiếm',
      detail: q ? q.slice(0, 64) : undefined,
      unwrappedInput: args ?? undefined,
    };
  }
  if (name === 'invoke_subagent') {
    const role = typeof args?.Role === 'string' ? args.Role.trim() : '';
    return {
      label: 'Subagent',
      detail: role || undefined,
      unwrappedInput: args ?? undefined,
    };
  }
  if (name === 'send_message') {
    return { label: 'Nhắn subagent', unwrappedInput: args ?? undefined };
  }
  if (name === 'update_focus') {
    const f = typeof args?.focus === 'string' ? args.focus.trim() : '';
    return { label: 'Tiêu điểm', detail: f || undefined, unwrappedInput: args ?? undefined };
  }
  if (name === 'update_steps') {
    return { label: 'Cập nhật tiến độ', unwrappedInput: args ?? undefined };
  }
  if (name === 'manage_task') {
    const action = typeof args?.Action === 'string' ? args.Action : '';
    return { label: 'Quản lý tác vụ', detail: action || undefined, unwrappedInput: args ?? undefined };
  }

  return { label: name, unwrappedInput: args ?? undefined };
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
  if (dur) {
    return `Worked for ${dur}`;
  }
  if (cluster.toolCount === 0) {
    return cluster.thoughtCount === 1 ? 'Thought briefly' : `Thought · ${cluster.thoughtCount} steps`;
  }
  return cluster.toolCount === 1 ? 'Worked · 1 step' : `Worked · ${cluster.toolCount} steps`;
}

export function groupTimelineIntoTurns(items: TimelineItem[]): ConversationTurn[] {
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
        lastTimestamp: ts,
      };
      turns.push(current);
    }
    return current;
  };

  const flushCluster = (endTimestamp?: string) => {
    if (activeCluster && activeCluster.steps.length > 0 && current) {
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
          timestamp: item.timestamp,
        },
        segments: [],
        latestPlanSteps: [],
        lastTimestamp: item.timestamp,
      };
      turns.push(current);
      continue;
    }

    const turn = ensureTurn(item.id, item.timestamp);
    if (item.timestamp) turn.lastTimestamp = item.timestamp;

    if (payload.kind === 'thinking') {
      if (!activeCluster) {
        activeCluster = {
          kind: 'activity',
          id: `act-${item.id}`,
          steps: [],
          toolCount: 0,
          thoughtCount: 0,
          durationSec: null,
          summaryText: '',
          planSteps: [],
          firstTimestamp: lastTurnAnchorTs || item.timestamp,
          lastTimestamp: item.timestamp,
        };
      }
      activeCluster.lastTimestamp = item.timestamp || activeCluster.lastTimestamp;
      activeCluster.steps.push({ kind: 'thought', id: item.id, text: payload.text });
      activeCluster.thoughtCount += 1;
      continue;
    }

    if (payload.kind === 'tool_call') {
      const args = unwrapToolArgs(payload.tool.input);

      // Extract live focus phrase for Shine indicator
      if (payload.tool.name === 'update_focus' && typeof args?.focus === 'string') {
        const focus = args.focus.trim();
        if (focus) turn.latestFocus = focus;
      }

      // Extract real checklist steps from `update_steps`
      if (payload.tool.name === 'update_steps') {
        const parsedSteps = parsePlanSteps(args);
        if (parsedSteps) {
          turn.latestPlanSteps = parsedSteps;
          if (activeCluster) {
            activeCluster.planSteps = parsedSteps;
          }
        }
      }

      // Surface `invoke_subagent` as a first-class inline Antigravity badge right in the flow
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

      if (!activeCluster) {
        activeCluster = {
          kind: 'activity',
          id: `act-${item.id}`,
          steps: [],
          toolCount: 0,
          thoughtCount: 0,
          durationSec: null,
          summaryText: '',
          planSteps: [...turn.latestPlanSteps],
          firstTimestamp: lastTurnAnchorTs || item.timestamp,
          lastTimestamp: item.timestamp,
        };
      }
      activeCluster.lastTimestamp = item.timestamp || activeCluster.lastTimestamp;
      const described = describeToolCall(payload.tool);
      activeCluster.steps.push({
        kind: 'tool',
        id: item.id,
        tool: payload.tool,
        label: described.label,
        detail: described.detail,
        editDiff: described.editDiff,
        commandInfo: described.commandInfo,
        unwrappedInput: described.unwrappedInput,
      });
      activeCluster.toolCount += 1;
      continue;
    }

    if (payload.kind === 'tool_output') {
      const cleaned = cleanToolOutput(payload.text);
      if (!cleaned) continue;

      if (activeCluster) {
        activeCluster.lastTimestamp = item.timestamp || activeCluster.lastTimestamp;
        for (let i = activeCluster.steps.length - 1; i >= 0; i -= 1) {
          const step = activeCluster.steps[i];
          if (step.kind === 'tool' && !step.outputText) {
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
  return turns;
}

export function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 45) return 'vừa xong';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}p`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}g`;
  return `${Math.floor(diffSec / 86400)}ng`;
}

export function formatClockTime(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

export function projectMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return 'GH';
  const words = clean.split(/[\s_-]+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  const caps = clean.match(/[A-Z]/g);
  if (caps && caps.length >= 2) {
    return (caps[0] + caps[1]).toUpperCase();
  }
  return clean.slice(0, 2).toLowerCase();
}
