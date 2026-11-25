import { memo, useState } from 'react';
import {
  AlertTriangle,
  Brain,
  Check,
  CheckCircle2,
  ChevronRight,
  Circle,
  Copy,
  Cpu,
  FilePenLine,
  FileText,
  Globe,
  ListChecks,
  Terminal,
  Wrench,
  XCircle,
} from 'lucide-react';
import type {
  ActivityClusterSegment,
  ActivityStep,
  ActivityToolStep,
  ConversationTurn,
  EditDiffInfo,
  PlanStep,
  SubagentSegment,
} from '../domain/turn-grouping';
import {
  describeToolCall,
  formatRelativeTime,
  parseUserMessageParts,
} from '../domain/turn-grouping';
import type { ApprovalRequest, ToolCallInfo } from '../types';
import { MarkdownView } from './MarkdownView';
import { MatrixSpinner } from './StatusGlyph';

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

function UserMessageBubble({ text }: { text: string }) {
  const parts = parseUserMessageParts(text);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  return (
    <div className="flex justify-end">
      <div className="max-w-[88%] sm:max-w-[78%] rounded-2xl rounded-tr-md border border-[var(--border-subtle)] bg-[var(--bg-user-bubble)] px-3.5 py-2.5 text-[13.5px] leading-relaxed whitespace-pre-wrap text-[var(--ink-primary)]">
        {parts.map((part, idx) =>
          part.kind === 'file' ? (
            <button
              key={`${part.path}-${idx}`}
              type="button"
              title={`Sao chép đường dẫn: ${part.path}`}
              onClick={() => {
                void navigator.clipboard?.writeText(part.path).then(() => {
                  setCopiedPath(part.path);
                  window.setTimeout(() => setCopiedPath(null), 1300);
                });
              }}
              className="mx-0.5 inline-flex items-center gap-1 rounded-md bg-[var(--bg-file-chip)] px-1.5 py-0.5 align-baseline font-mono text-[12px] text-[var(--ink-code-inline)] transition hover:opacity-85"
            >
              {copiedPath === part.path ? (
                <Check className="h-3 w-3 shrink-0 text-[var(--status-success)]" />
              ) : (
                <FileText className="h-3 w-3 shrink-0 opacity-80" />
              )}
              <span>{part.name}</span>
            </button>
          ) : (
            <span key={idx}>{part.value}</span>
          )
        )}
      </div>
    </div>
  );
}

function UnifiedDiffView({ diff }: { diff: EditDiffInfo }) {
  const removed = diff.target ? diff.target.split('\n').slice(0, 60) : [];
  const added = diff.replacement ? diff.replacement.split('\n').slice(0, 60) : [];

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11.5px] leading-relaxed">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-2.5 py-1 text-[11px] text-[var(--ink-muted)]">
        <span className="truncate">{diff.filePath}</span>
        <span className="shrink-0 tabular-nums">
          <span className="text-[var(--diff-del-ink)]">-{removed.length}</span>{' '}
          <span className="text-[var(--diff-add-ink)]">+{added.length}</span>
        </span>
      </div>
      <div className="max-h-60 overflow-auto py-1">
        {removed.map((line, i) => (
          <div
            key={`d-${i}`}
            className="flex px-2.5 bg-[var(--diff-del-bg)] text-[var(--diff-del-ink)]"
          >
            <span className="w-4 shrink-0 select-none opacity-75">-</span>
            <span className="whitespace-pre-wrap break-all">{line || ' '}</span>
          </div>
        ))}
        {added.map((line, i) => (
          <div
            key={`a-${i}`}
            className="flex px-2.5 bg-[var(--diff-add-bg)] text-[var(--diff-add-ink)]"
          >
            <span className="w-4 shrink-0 select-none opacity-75">+</span>
            <span className="whitespace-pre-wrap break-all">{line || ' '}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function StepsChecklist({ steps }: { steps: PlanStep[] }) {
  return (
    <div className="mt-1.5 mb-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)]/70 px-3 py-2 space-y-1.5">
      {steps.map((st, idx) => (
        <div key={`${st.title}-${idx}`} className="flex items-center gap-2 text-[12px]">
          {st.status === 'done' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
          ) : st.status === 'in_progress' ? (
            <MatrixSpinner className="h-3 w-3" />
          ) : st.status === 'failed' ? (
            <XCircle className="h-3.5 w-3.5 shrink-0 text-[var(--status-error)]" />
          ) : (
            <Circle className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)] opacity-55" />
          )}
          <span
            className={
              st.status === 'done'
                ? 'text-[var(--ink-muted)] line-through decoration-[var(--border-strong)]'
                : st.status === 'in_progress'
                  ? 'font-medium gh-shine'
                  : 'text-[var(--ink-secondary)]'
            }
          >
            {st.title}
          </span>
        </div>
      ))}
    </div>
  );
}

function ToolStepRow({ step }: { step: ActivityToolStep }) {
  const [open, setOpen] = useState(false);
  const inputStr =
    !step.editDiff && !step.commandInfo && step.unwrappedInput
      ? JSON.stringify(step.unwrappedInput, null, 2)
      : null;
  const outputStr =
    step.outputText ??
    (step.tool.output !== undefined ? JSON.stringify(step.tool.output, null, 2) : null);
  const hasPayload = Boolean(step.editDiff || step.commandInfo || inputStr || outputStr);

  return (
    <div className="min-w-0">
      <button
        type="button"
        disabled={!hasPayload}
        onClick={() => hasPayload && setOpen((v) => !v)}
        className="group flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12px] transition hover:bg-[var(--bg-hover)] disabled:cursor-default disabled:hover:bg-transparent"
      >
        <ToolGlyph name={step.tool.name} />
        <span className="shrink-0 text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]">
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
            <div className="mt-1 mb-2 ml-5 space-y-2">
              {step.editDiff && <UnifiedDiffView diff={step.editDiff} />}

              {step.commandInfo && (
                <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11.5px]">
                  <div className="border-b border-[var(--border-subtle)] px-2.5 py-1 text-[10.5px] text-[var(--ink-muted)]">
                    $ {step.commandInfo.summary || 'shell'}
                  </div>
                  <pre className="m-0 max-h-40 overflow-auto whitespace-pre-wrap break-all px-2.5 py-2 text-[var(--ink-primary)]">
                    {step.commandInfo.command}
                  </pre>
                </div>
              )}

              {inputStr && (
                <pre className="m-0 max-h-44 overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] p-2.5 font-mono text-[11px] whitespace-pre-wrap break-all text-[var(--ink-secondary)]">
                  {inputStr}
                </pre>
              )}

              {outputStr && (
                <div className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] font-mono text-[11px]">
                  {step.exitCode !== undefined && (
                    <div className="flex justify-end border-b border-[var(--border-subtle)] px-2.5 py-1 text-[10px] tabular-nums text-[var(--ink-muted)]">
                      exit {step.exitCode}
                    </div>
                  )}
                  <pre className="m-0 max-h-56 overflow-auto whitespace-pre-wrap break-all p-2.5 text-[var(--ink-body)]">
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
        className="group flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-[12px] transition hover:bg-[var(--bg-hover)]"
      >
        <Brain className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        <span className="text-[var(--ink-secondary)] group-hover:text-[var(--ink-primary)]">
          Suy luận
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
          <div className="mt-1 mb-2 ml-5 max-h-60 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-secondary)]">
            {text}
          </div>
        </div>
      </div>
    </div>
  );
}

function ActivityCluster({ cluster }: { cluster: ActivityClusterSegment }) {
  const [openSteps, setOpenSteps] = useState(false);
  const [openChecklist, setOpenChecklist] = useState(false);

  const totalPlan = cluster.planSteps.length;
  const donePlan = cluster.planSteps.filter((s) => s.status === 'done').length;

  return (
    <div className="my-1">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => setOpenSteps((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md py-0.5 text-[12.5px] text-[var(--ink-muted)] transition hover:text-[var(--ink-primary)]"
        >
          <span>{cluster.summaryText}</span>
          <ChevronRight
            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${
              openSteps ? 'rotate-90' : ''
            }`}
          />
        </button>

        {totalPlan > 0 && (
          <button
            type="button"
            onClick={() => setOpenChecklist((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[12px] tabular-nums text-[var(--ink-muted)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            {donePlan === totalPlan ? (
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
            ) : (
              <Circle className="h-3 w-3 opacity-70" />
            )}
            <span>
              {donePlan}/{totalPlan} steps
            </span>
          </button>
        )}
      </div>

      {totalPlan > 0 && (
        <div className="gh-accordion" data-open={openChecklist}>
          <div className="gh-accordion-inner">
            <StepsChecklist steps={cluster.planSteps} />
          </div>
        </div>
      )}

      <div className="gh-accordion" data-open={openSteps}>
        <div className="gh-accordion-inner">
          <div className="mt-1 mb-2 ml-0.5 border-l border-[var(--border-subtle)] pl-2.5 space-y-0.5">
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

function SubagentInlineRow({ seg }: { seg: SubagentSegment }) {
  const [open, setOpen] = useState(false);
  const isBrowser = seg.typeName.toLowerCase().includes('browser');

  return (
    <div className="my-1.5">
      <button
        type="button"
        disabled={!seg.prompt}
        onClick={() => seg.prompt && setOpen((v) => !v)}
        className="inline-flex max-w-full items-center gap-2 rounded-lg py-1 pr-2 text-[12.5px] text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)] disabled:cursor-default"
      >
        {isBrowser ? (
          <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        ) : (
          <Cpu className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" />
        )}
        <span className="truncate">Started {seg.role}</span>
        {seg.prompt && (
          <ChevronRight
            className={`h-3 w-3 shrink-0 text-[var(--ink-muted)] transition-transform duration-150 ${
              open ? 'rotate-90' : ''
            }`}
          />
        )}
      </button>

      {seg.prompt && (
        <div className="gh-accordion" data-open={open}>
          <div className="gh-accordion-inner">
            <div className="mt-1 mb-2 ml-1 max-h-44 overflow-y-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-code-block)] px-3 py-2 text-[12px] leading-relaxed whitespace-pre-wrap text-[var(--ink-secondary)]">
              {seg.prompt}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function TurnFooter({ turn }: { turn: ConversationTurn }) {
  const [copied, setCopied] = useState(false);
  const [showMeta, setShowMeta] = useState(false);

  const combinedText = turn.segments
    .filter((s) => s.kind === 'assistant')
    .map((s) => s.text)
    .join('\n\n');

  if (!combinedText) return null;

  const rel = formatRelativeTime(turn.lastTimestamp);

  return (
    <div className="flex flex-wrap items-center gap-2.5 pt-0.5 text-[11.5px] text-[var(--ink-muted)]">
      <button
        type="button"
        onClick={() => {
          void navigator.clipboard?.writeText(combinedText).then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1500);
          });
        }}
        title="Sao chép phản hồi"
        className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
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

      {rel && <span className="tabular-nums">{rel}</span>}

      {(turn.model || turn.usage) && (
        <button
          type="button"
          onClick={() => setShowMeta((v) => !v)}
          className="rounded px-1 py-0.5 font-mono text-[10.5px] opacity-65 transition hover:bg-[var(--bg-hover)] hover:opacity-100"
        >
          {showMeta
            ? `${turn.model ?? ''}${
                turn.usage
                  ? ` · ${turn.usage.inputTokens.toLocaleString()} in · ${turn.usage.outputTokens.toLocaleString()} out`
                  : ''
              }`
            : turn.model ?? 'tokens'}
        </button>
      )}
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
  const lastTurn = turns[turns.length - 1];
  const liveFocusText = lastTurn?.latestFocus;

  return (
    <div className="mx-auto w-full max-w-[46rem] space-y-6 pb-8">
      {turns.map((turn, tIdx) => {
        const isLastTurn = tIdx === turns.length - 1;
        return (
          <section
            key={turn.id}
            id={`turn-${turn.index}`}
            className="space-y-3 scroll-mt-16"
          >
            {turn.userMessage && <UserMessageBubble text={turn.userMessage.text} />}

            {turn.segments.map((seg) => {
              if (seg.kind === 'activity') {
                return <ActivityCluster key={seg.id} cluster={seg} />;
              }
              if (seg.kind === 'subagent') {
                return <SubagentInlineRow key={seg.id} seg={seg} />;
              }
              if (seg.kind === 'assistant') {
                return <MarkdownView key={seg.id} text={seg.text} />;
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

            {!(isLastTurn && isRunning) && <TurnFooter turn={turn} />}
          </section>
        );
      })}

      {/* Active in-flight stream with authentic Antigravity Shine sweep */}
      {(isRunning || liveTools.length > 0 || streamThought || streamText) && (
        <section className="space-y-2.5">
          {liveTools.length > 0 && (
            <div className="space-y-1">
              {liveTools.map((tool) => {
                const { label, detail } = describeToolCall(tool);
                return (
                  <div
                    key={tool.id}
                    className="flex items-center gap-2 text-[12.5px]"
                  >
                    <MatrixSpinner className="h-3 w-3" />
                    <span className="font-medium gh-shine">{label}</span>
                    {detail && (
                      <span className="truncate font-mono text-[11.5px] text-[var(--ink-muted)]">
                        {detail}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {streamThought && (
            <div className="border-l border-[var(--border-subtle)] pl-3 space-y-1">
              <div className="flex items-center gap-2 text-[12.5px] font-medium">
                <MatrixSpinner className="h-3 w-3" />
                <span className="gh-shine">Đang suy luận...</span>
              </div>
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
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <MatrixSpinner className="h-3 w-3" />
                <span className="gh-shine">
                  {liveFocusText || 'Antigravity đang xử lý...'}
                </span>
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
