import { memo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronRight,
  Copy,
  Cpu,
  FilePenLine,
  FileText,
  Globe,
  ListChecks,
  Terminal,
  Wrench,
} from 'lucide-react';
import type {
  ActivityClusterSegment,
  ActivityStep,
  ActivityToolStep,
  AssistantSegment,
  ConversationTurn,
} from '../domain/turn-grouping';
import { describeToolCall, formatClockTime } from '../domain/turn-grouping';
import type { ApprovalRequest, ToolCallInfo } from '../types';
import { MarkdownView } from './MarkdownView';

function ToolGlyph({ name }: { name: string }) {
  const cls = 'h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]';
  if (name === 'run_command' || name === 'execute') return <Terminal className={cls} />;
  if (name === 'read_file' || name === 'view_file') return <FileText className={cls} />;
  if (name === 'edit_file' || name === 'write_file' || name === 'replace_file_content') {
    return <FilePenLine className={cls} />;
  }
  if (name === 'search_web') return <Globe className={cls} />;
  if (name === 'invoke_subagent' || name === 'send_message') return <Cpu className={cls} />;
  if (name === 'update_steps' || name === 'update_focus') return <ListChecks className={cls} />;
  return <Wrench className={cls} />;
}

function ToolStepRow({ step }: { step: ActivityToolStep }) {
  const [open, setOpen] = useState(false);
  const inputStr =
    step.tool.input !== undefined ? JSON.stringify(step.tool.input, null, 2) : null;
  const outputStr =
    step.outputText ??
    (step.tool.output !== undefined ? JSON.stringify(step.tool.output, null, 2) : null);
  const hasPayload = Boolean(inputStr || outputStr);

  return (
    <div className="min-w-0">
      <button
        type="button"
        disabled={!hasPayload}
        onClick={() => hasPayload && setOpen((v) => !v)}
        className="group flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] transition hover:bg-[var(--bg-hover)] disabled:cursor-default disabled:hover:bg-transparent"
      >
        <ToolGlyph name={step.tool.name} />
        <span className="font-medium text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)] shrink-0">
          {step.label}
        </span>
        {step.detail && (
          <span className="truncate font-mono text-[11.5px] text-[var(--ink-muted)]">
            {step.detail}
          </span>
        )}
        {hasPayload && (
          <ChevronRight
            className={`ml-auto h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
              open ? 'rotate-90' : ''
            }`}
          />
        )}
      </button>

      {hasPayload && (
        <div className="gh-accordion" data-open={open}>
          <div className="gh-accordion-inner">
            <div className="mt-1 mb-2 ml-5 space-y-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-2.5 text-[11.5px] font-mono">
              {inputStr && (
                <div>
                  <div className="mb-1 font-sans text-[10.5px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                    Tham số
                  </div>
                  <pre className="m-0 max-h-44 overflow-auto whitespace-pre-wrap break-all text-[var(--ink-secondary)]">
                    {inputStr}
                  </pre>
                </div>
              )}
              {outputStr && (
                <div>
                  <div className="mb-1 flex items-center justify-between font-sans text-[10.5px] font-medium uppercase tracking-wider text-[var(--ink-muted)]">
                    <span>Kết quả</span>
                    {step.exitCode !== undefined && (
                      <span className="font-mono tabular-nums">exit {step.exitCode}</span>
                    )}
                  </div>
                  <pre className="m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all text-[var(--ink-body)]">
                    {outputStr}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ThoughtStepRow({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-w-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="group flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12.5px] transition hover:bg-[var(--bg-hover)]"
      >
        <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        <span className="text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]">
          Suy luận nội bộ
        </span>
        <span className="font-mono text-[11px] tabular-nums text-[var(--ink-muted)]">
          {text.length.toLocaleString()} ký tự
        </span>
        <ChevronRight
          className={`ml-auto h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
        />
      </button>

      <div className="gh-accordion" data-open={open}>
        <div className="gh-accordion-inner">
          <div className="mt-1 mb-2 ml-5 max-h-64 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-secondary)]">
            {text}
          </div>
        </div>
      </div>
    </div>
  );
}

function ActivityCluster({ cluster }: { cluster: ActivityClusterSegment }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="my-1.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex max-w-full items-center gap-1.5 rounded-lg py-1 pr-2 text-[12.5px] text-[var(--ink-muted)] transition hover:text-[var(--ink-primary)]"
      >
        <span className="truncate font-medium">{cluster.summaryText}</span>
        <ChevronRight
          className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
            open ? 'rotate-90' : ''
          }`}
        />
      </button>

      <div className="gh-accordion" data-open={open}>
        <div className="gh-accordion-inner">
          <div className="mt-1 mb-2 ml-1 border-l border-[var(--border-subtle)] pl-2.5 space-y-0.5">
            {cluster.steps.map((step: ActivityStep) =>
              step.kind === 'thought' ? (
                <ThoughtStepRow key={step.id} text={step.text} />
              ) : (
                <ToolStepRow key={step.id} step={step} />
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function AssistantBlock({ segment }: { segment: AssistantSegment }) {
  const [copied, setCopied] = useState(false);
  const clock = formatClockTime(segment.timestamp);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(segment.text).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <div className="group space-y-1.5">
      <MarkdownView text={segment.text} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-[11px] text-[var(--ink-muted)]">
        <button
          type="button"
          onClick={handleCopy}
          title="Sao chép nội dung"
          className="inline-flex items-center gap-1 rounded px-1 py-0.5 transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-[var(--status-success)]" />
              <span>Đã chép</span>
            </>
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>
        {clock && <span className="tabular-nums">{clock}</span>}
        {segment.model && <span className="font-mono">{segment.model}</span>}
        {segment.usage && (
          <span className="font-mono tabular-nums">
            {segment.usage.inputTokens.toLocaleString()} in ·{' '}
            {segment.usage.outputTokens.toLocaleString()} out
          </span>
        )}
      </div>
    </div>
  );
}

export function LiveApprovalCard({
  approval,
  onRespond,
}: {
  approval: ApprovalRequest;
  onRespond: (requestId: string, optionId: string | null, cancelled: boolean) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--status-approval)]/40 bg-[var(--status-approval-bg)] p-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-approval)]" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <div className="text-[13px] font-semibold text-[var(--status-approval-ink)]">
            {approval.isQuestion ? 'Agent đang hỏi ý kiến' : 'Yêu cầu cấp quyền'}: {approval.title}
          </div>
          {approval.command && (
            <pre className="m-0 overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 font-mono text-[12px] text-[var(--ink-primary)]">
              {approval.command}
            </pre>
          )}
          <div className="flex flex-wrap gap-2 pt-0.5">
            {approval.options.map((opt) => (
              <button
                key={opt.optionId}
                type="button"
                onClick={() => onRespond(approval.requestId, opt.optionId, false)}
                title={opt.warning ?? opt.label}
                className="rounded-lg bg-[var(--cta-fill)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--cta-ink)] transition hover:bg-[var(--cta-fill-hover)]"
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onRespond(approval.requestId, null, true)}
              className="rounded-lg border border-[var(--border-strong)] bg-transparent px-3 py-1.5 text-[12.5px] font-medium text-[var(--ink-primary)] transition hover:bg-[var(--bg-hover)]"
            >
              Từ chối
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export const TurnTimeline = memo(function TurnTimeline({
  turns,
  liveTools,
  streamThought,
  streamText,
  isRunning,
  approvals,
  onRespondApproval,
}: {
  turns: ConversationTurn[];
  liveTools: ToolCallInfo[];
  streamThought: string;
  streamText: string;
  isRunning: boolean;
  approvals: ApprovalRequest[];
  onRespondApproval: (requestId: string, optionId: string | null, cancelled: boolean) => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-7 pb-6">
      {turns.map((turn) => (
        <section
          key={turn.id}
          id={`turn-${turn.index}`}
          className="space-y-3.5 scroll-mt-16"
        >
          {turn.userMessage && (
            <div className="flex justify-end">
              <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-tr-md border border-[var(--border-subtle)] bg-[var(--bg-user-bubble)] px-4 py-2.5 text-[14px] leading-relaxed whitespace-pre-wrap text-[var(--ink-primary)]">
                {turn.userMessage.text}
              </div>
            </div>
          )}

          {turn.segments.map((seg) => {
            if (seg.kind === 'activity') {
              return <ActivityCluster key={seg.id} cluster={seg} />;
            }
            if (seg.kind === 'assistant') {
              return <AssistantBlock key={seg.id} segment={seg} />;
            }
            return (
              <div
                key={seg.id}
                className={`rounded-xl border px-3.5 py-2.5 text-[12.5px] ${
                  seg.level === 'error'
                    ? 'border-[var(--status-error)]/30 bg-[var(--status-error-bg)] text-[var(--status-error)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--ink-secondary)]'
                }`}
              >
                {seg.text}
              </div>
            );
          })}
        </section>
      ))}

      {/* Active in-flight stream */}
      {(isRunning || liveTools.length > 0 || streamThought || streamText) && (
        <section className="space-y-3">
          {liveTools.length > 0 && (
            <div className="border-l border-[var(--border-strong)] pl-3 space-y-1">
              {liveTools.map((tool) => {
                const { label, detail } = describeToolCall(tool);
                return (
                  <div
                    key={tool.id}
                    className="flex items-center gap-2 text-[12.5px] text-[var(--ink-secondary)]"
                  >
                    <ToolGlyph name={tool.name} />
                    <span className="font-medium text-[var(--ink-primary)]">{label}</span>
                    {detail && (
                      <span className="truncate font-mono text-[11.5px] text-[var(--ink-muted)]">
                        {detail}
                      </span>
                    )}
                    <span className="ml-auto text-[11px] text-[var(--status-working)]">
                      {tool.status ?? 'đang chạy'}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {streamThought && (
            <div className="border-l border-[var(--border-subtle)] pl-3 space-y-1">
              <div className="text-[12px] font-medium gh-shimmer-text">Đang suy luận...</div>
              <div className="max-h-40 overflow-y-auto text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-muted)]">
                {streamThought}
              </div>
            </div>
          )}

          {streamText ? (
            <MarkdownView text={streamText} />
          ) : (
            isRunning &&
            !streamThought &&
            liveTools.length === 0 && (
              <div className="text-[13px] font-medium gh-shimmer-text">
                Antigravity đang xử lý...
              </div>
            )
          )}
        </section>
      )}

      {approvals.map((req) => (
        <LiveApprovalCard
          key={req.requestId}
          approval={req}
          onRespond={onRespondApproval}
        />
      ))}
    </div>
  );
});
