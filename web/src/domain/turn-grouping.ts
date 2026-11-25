import type { TimelineItem, TokenUsage, ToolCallInfo } from '../types';

export interface ActivityToolStep {
  kind: 'tool';
  id: string;
  tool: ToolCallInfo;
  label: string;
  detail?: string;
  outputText?: string;
  exitCode?: number;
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
  summaryText: string;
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

export type TurnSegment = ActivityClusterSegment | AssistantSegment | NoticeSegment;

export interface ConversationTurn {
  id: string;
  index: number;
  userMessage?: {
    id: string;
    text: string;
    timestamp: string;
  };
  segments: TurnSegment[];
}

function basename(pathValue: string): string {
  const unquoted = pathValue.trim().replace(/^["']+|["']+$/g, '');
  const normalized = unquoted.replace(/\\/g, '/').replace(/\/+$/, '');
  const parts = normalized.split('/');
  return parts[parts.length - 1] || unquoted;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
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

export function describeToolCall(tool: ToolCallInfo): { label: string; detail?: string } {
  const args = asRecord(tool.input);
  const name = tool.name;

  if (tool.title && tool.title.trim().length > 0 && tool.title !== name) {
    return { label: tool.title.trim() };
  }

  if (name === 'read_file' || name === 'view_file') {
    const p = typeof args?.Path === 'string' ? args.Path : typeof args?.path === 'string' ? args.path : '';
    return { label: 'Đọc tệp', detail: p ? basename(p) : undefined };
  }
  if (name === 'edit_file' || name === 'replace_file_content' || name === 'multi_replace_file_content') {
    const p = typeof args?.Path === 'string' ? args.Path : typeof args?.path === 'string' ? args.path : '';
    return { label: 'Sửa tệp', detail: p ? basename(p) : undefined };
  }
  if (name === 'write_file' || name === 'write_to_file') {
    const p = typeof args?.Path === 'string' ? args.Path : typeof args?.path === 'string' ? args.path : '';
    return { label: 'Ghi tệp', detail: p ? basename(p) : undefined };
  }
  if (name === 'run_command' || name === 'execute') {
    const summary = typeof args?.toolSummary === 'string' ? args.toolSummary.trim() : '';
    const cmd = typeof args?.CommandLine === 'string' ? args.CommandLine.trim().split('\n')[0] : '';
    return { label: 'Chạy lệnh', detail: summary || (cmd ? cmd.slice(0, 64) : undefined) };
  }
  if (name === 'search_web') {
    const q = typeof args?.query === 'string' ? args.query.trim() : '';
    return { label: 'Tìm kiếm web', detail: q ? q.slice(0, 64) : undefined };
  }
  if (name === 'invoke_subagent') {
    const role = typeof args?.Role === 'string' ? args.Role.trim() : '';
    return { label: 'Subagent', detail: role || undefined };
  }
  if (name === 'send_message') {
    return { label: 'Nhắn subagent' };
  }
  if (name === 'update_focus') {
    const f = typeof args?.focus === 'string' ? args.focus.trim() : '';
    return { label: 'Tiêu điểm', detail: f || undefined };
  }
  if (name === 'update_steps') {
    return { label: 'Cập nhật tiến độ' };
  }
  if (name === 'manage_task') {
    const action = typeof args?.Action === 'string' ? args.Action : '';
    return { label: 'Quản lý tác vụ', detail: action || undefined };
  }

  return { label: name };
}

function summarizeCluster(steps: ActivityStep[]): string {
  const toolSteps = steps.filter((s): s is ActivityToolStep => s.kind === 'tool');
  const thoughtCount = steps.length - toolSteps.length;

  if (toolSteps.length === 0) {
    return thoughtCount === 1 ? 'Đã suy luận' : `Đã suy luận · ${thoughtCount} nhịp`;
  }

  const uniqueLabels: string[] = [];
  for (const s of toolSteps) {
    if (!uniqueLabels.includes(s.label)) {
      uniqueLabels.push(s.label);
    }
    if (uniqueLabels.length >= 3) break;
  }
  const suffix = uniqueLabels.join(', ');
  return `Đã xử lý ${toolSteps.length} bước · ${suffix}`;
}

export function groupTimelineIntoTurns(items: TimelineItem[]): ConversationTurn[] {
  const turns: ConversationTurn[] = [];
  let current: ConversationTurn | null = null;
  let activeCluster: ActivityClusterSegment | null = null;

  const ensureTurn = (fallbackId: string): ConversationTurn => {
    if (!current) {
      current = {
        id: `turn-${turns.length}-${fallbackId}`,
        index: turns.length + 1,
        segments: [],
      };
      turns.push(current);
    }
    return current;
  };

  const flushCluster = () => {
    if (activeCluster && activeCluster.steps.length > 0 && current) {
      activeCluster.summaryText = summarizeCluster(activeCluster.steps);
      current.segments.push(activeCluster);
    }
    activeCluster = null;
  };

  for (const item of items) {
    const { payload } = item;

    if (payload.kind === 'user_message') {
      flushCluster();
      current = {
        id: `turn-${turns.length}-${item.id}`,
        index: turns.length + 1,
        userMessage: {
          id: item.id,
          text: payload.text,
          timestamp: item.timestamp,
        },
        segments: [],
      };
      turns.push(current);
      continue;
    }

    ensureTurn(item.id);

    if (payload.kind === 'thinking') {
      if (!activeCluster) {
        activeCluster = {
          kind: 'activity',
          id: `act-${item.id}`,
          steps: [],
          toolCount: 0,
          thoughtCount: 0,
          summaryText: '',
          timestamp: item.timestamp,
        };
      }
      activeCluster.steps.push({ kind: 'thought', id: item.id, text: payload.text });
      activeCluster.thoughtCount += 1;
      continue;
    }

    if (payload.kind === 'tool_call') {
      if (!activeCluster) {
        activeCluster = {
          kind: 'activity',
          id: `act-${item.id}`,
          steps: [],
          toolCount: 0,
          thoughtCount: 0,
          summaryText: '',
          timestamp: item.timestamp,
        };
      }
      const { label, detail } = describeToolCall(payload.tool);
      activeCluster.steps.push({
        kind: 'tool',
        id: item.id,
        tool: payload.tool,
        label,
        detail,
      });
      activeCluster.toolCount += 1;
      continue;
    }

    if (payload.kind === 'tool_output') {
      const cleaned = cleanToolOutput(payload.text);
      if (!cleaned) continue;

      if (activeCluster) {
        // Attach to the most recent tool step in this cluster that lacks output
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
      flushCluster();
      current!.segments.push({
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
      flushCluster();
      current!.segments.push({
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
  if (diffSec < 60) return 'vừa xong';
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
