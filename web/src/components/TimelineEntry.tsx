import { useState } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Terminal,
  Wrench,
} from 'lucide-react';
import type { ApprovalRequest, TimelineItem, ToolCallInfo } from '../types';
import { MarkdownView } from './MarkdownView';

export function TimelineEntry({ item }: { item: TimelineItem }) {
  const { payload } = item;

  if (payload.kind === 'user_message') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[88%] md:max-w-[78%] rounded-2xl rounded-tr-sm bg-[#1f293d] border border-[#2f3d59] px-4 py-2.5 text-[15px] leading-relaxed text-[#f1f5f9] whitespace-pre-wrap shadow-sm">
          {payload.text}
        </div>
      </div>
    );
  }

  if (payload.kind === 'assistant_message') {
    return (
      <div className="flex flex-col gap-1.5">
        <div className="rounded-2xl bg-[#131720]/70 border border-[#1f2533] px-4 py-3">
          <MarkdownView text={payload.text} />
        </div>
        {(payload.model || payload.usage) && (
          <div className="flex items-center gap-3 px-1 text-[11px] text-[#6b7488]">
            {payload.model && <span className="font-mono">{payload.model}</span>}
            {payload.usage && (
              <span>
                {payload.usage.inputTokens.toLocaleString()} in ·{' '}
                {payload.usage.outputTokens.toLocaleString()} out
              </span>
            )}
          </div>
        )}
      </div>
    );
  }

  if (payload.kind === 'thinking') {
    return <ThinkingCard text={payload.text} />;
  }

  if (payload.kind === 'tool_call') {
    return <ToolCallCard tool={payload.tool} />;
  }

  if (payload.kind === 'tool_output') {
    return <ToolOutputCard text={payload.text} exitCode={payload.exitCode} />;
  }

  return (
    <div
      className={`rounded-xl border px-3.5 py-2.5 text-xs ${
        payload.level === 'error'
          ? 'border-rose-500/40 bg-rose-950/30 text-rose-200'
          : payload.level === 'warning'
            ? 'border-amber-500/40 bg-amber-950/30 text-amber-200'
            : 'border-sky-500/30 bg-sky-950/20 text-sky-200'
      }`}
    >
      {payload.text}
    </div>
  );
}

function ThinkingCard({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-[#202636] bg-[#10131a]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-[#8892a8] hover:text-[#cbd5e1]"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        <Brain className="h-3.5 w-3.5 text-violet-400" />
        <span className="font-medium">Thought process</span>
        <span className="ml-auto text-[11px] text-[#5c6578]">{text.length} chars</span>
      </button>
      {open && (
        <div className="border-t border-[#1e2433] px-3.5 py-2.5 text-xs leading-relaxed text-[#9aa4ba] whitespace-pre-wrap max-h-72 overflow-y-auto">
          {text}
        </div>
      )}
    </div>
  );
}

export function ToolCallCard({ tool }: { tool: ToolCallInfo }) {
  const [open, setOpen] = useState(false);
  const inputStr =
    tool.input !== undefined ? JSON.stringify(tool.input, null, 2) : null;
  const outputStr =
    tool.output !== undefined ? JSON.stringify(tool.output, null, 2) : null;
  const isDone = tool.status === 'completed' || tool.status === 'done';

  return (
    <div className="rounded-xl border border-[#202636] bg-[#10141c]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-[#a5b0c7] hover:text-white"
      >
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
        {tool.name === 'execute' || tool.name === 'run_command' ? (
          <Terminal className="h-3.5 w-3.5 text-sky-400 shrink-0" />
        ) : (
          <Wrench className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
        )}
        <span className="font-mono text-[12px] font-medium truncate">
          {tool.title || tool.name}
        </span>
        <span className="ml-auto flex items-center gap-1 text-[11px] text-[#6d768a]">
          {isDone ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          ) : (
            <span className="h-2 w-2 rounded-full bg-sky-400 animate-pulse" />
          )}
          {tool.status ?? 'called'}
        </span>
      </button>
      {open && (inputStr || outputStr) && (
        <div className="border-t border-[#1e2433] px-3 py-2 space-y-2 text-[11px] font-mono">
          {inputStr && (
            <pre className="overflow-x-auto rounded-lg bg-[#090b0f] p-2.5 text-[#93c5fd] max-h-48">
              {inputStr}
            </pre>
          )}
          {outputStr && (
            <pre className="overflow-x-auto rounded-lg bg-[#090b0f] p-2.5 text-[#cbd5e1] max-h-48">
              {outputStr}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function ToolOutputCard({ text, exitCode }: { text: string; exitCode?: number }) {
  const [open, setOpen] = useState(false);
  const meaningfulLine =
    text
      .split('\n')
      .map((line) => line.trim())
      .find(
        (line) =>
          line.length > 0 &&
          !line.startsWith('Created At:') &&
          !line.startsWith('Completed At:')
      ) ?? 'Tool output';
  const firstLine = meaningfulLine.slice(0, 96);
  return (
    <div className="rounded-xl border border-[#1d2331] bg-[#0c0f15]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-[#7c869c] hover:text-[#cbd5e1]"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        <span className="font-mono truncate">{firstLine}</span>
        {exitCode !== undefined && (
          <span className="ml-auto font-mono text-[10px]">exit {exitCode}</span>
        )}
      </button>
      {open && (
        <pre className="border-t border-[#1c2230] p-3 text-[11px] font-mono text-[#a6b1c7] overflow-x-auto max-h-60 whitespace-pre-wrap">
          {text}
        </pre>
      )}
    </div>
  );
}

export function ApprovalBanner({
  approval,
  onRespond,
}: {
  approval: ApprovalRequest;
  onRespond: (requestId: string, optionId: string | null, cancelled: boolean) => void;
}) {
  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-950/25 p-3.5 shadow-lg">
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2">
          <div className="text-sm font-medium text-amber-100">
            {approval.isQuestion ? 'Agent question' : 'Permission required'}: {approval.title}
          </div>
          {approval.command && (
            <pre className="rounded-lg bg-[#090b0f] border border-amber-500/20 px-3 py-2 text-xs font-mono text-amber-200 overflow-x-auto">
              {approval.command}
            </pre>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            {approval.options.map((opt) => (
              <button
                key={opt.optionId}
                type="button"
                onClick={() => onRespond(approval.requestId, opt.optionId, false)}
                title={opt.warning ?? opt.label}
                className="rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 px-3 py-1.5 text-xs font-medium text-amber-100 transition cursor-pointer"
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onRespond(approval.requestId, null, true)}
              className="rounded-lg bg-[#1d2230] hover:bg-[#283044] border border-[#31394d] px-3 py-1.5 text-xs text-[#cbd5e1] transition cursor-pointer"
            >
              Cancel / Deny
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
