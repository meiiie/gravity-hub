import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, AudioLines, Mic, MicOff, Plus, Square, X } from 'lucide-react';
import { api } from '../api';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import type {
  AvailableModelInfo,
  ConfigOption,
  SlashCommandInfo,
  WorkspaceFileEntry,
} from '../types';
import {
  ContextRing,
  ModelAndEffortPopover,
  PermissionsPopover,
  type ComposerUsageInfo,
} from './composer/ComposerPopovers';
import { FileTypeBadge } from './FileTypeBadge';

export interface PendingImage {
  mimeType: string;
  dataBase64: string;
  name: string;
}

/** Finds an active `@query` mention token directly before the caret. */
function findActiveAtMention(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const match = /(?:^|\s)@([^\s@\[\]]*)$/.exec(before);
  if (!match) return null;
  const atIndex = before.lastIndexOf('@');
  if (atIndex < 0) return null;
  return { start: atIndex, query: match[1] };
}

export function Composer({
  prompt,
  onPromptChange,
  promptHistory = [],
  images,
  onAddImages,
  onRemoveImage,
  configOptions,
  availableModels,
  slashCommands,
  contextPct,
  usageInfo,
  activeCwd,
  defaultMode,
  enterToSend = true,
  isRunning,
  embedded = false,
  autoFocus = false,
  onSend,
  onCancel,
  onConfigChange,
  onSelectModelAndEffort,
  onOpenUsageInspector,
}: {
  prompt: string;
  onPromptChange: (value: string) => void;
  promptHistory?: string[];
  images: PendingImage[];
  onAddImages: (files: File[]) => void;
  onRemoveImage: (index: number) => void;
  configOptions: ConfigOption[];
  availableModels?: AvailableModelInfo[];
  slashCommands: SlashCommandInfo[];
  contextPct: number | null;
  usageInfo?: ComposerUsageInfo;
  activeCwd?: string | null;
  defaultMode?: string;
  enterToSend?: boolean;
  isRunning: boolean;
  embedded?: boolean;
  autoFocus?: boolean;
  onSend: () => void;
  onCancel: () => void;
  onConfigChange: (opt: ConfigOption, value: string) => void;
  onSelectModelAndEffort?: (modelValue: string, effortValue?: string) => void;
  onOpenUsageInspector?: () => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [slashIdx, setSlashIdx] = useState(0);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionFiles, setMentionFiles] = useState<WorkspaceFileEntry[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const [caretPos, setCaretPos] = useState(0);
  const [historyIdx, setHistoryIdx] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const { hasSpeech, listening, toggleVoice } = useVoiceDictation((spoken) => {
    onPromptChange(prompt ? `${prompt.trimEnd()} ${spoken}` : spoken);
  });

  useEffect(() => {
    if (autoFocus) textareaRef.current?.focus();
  }, [autoFocus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }
  }, [prompt]);

  const activeMention = useMemo(() => findActiveAtMention(prompt, caretPos), [prompt, caretPos]);

  useEffect(() => {
    setMentionDismissed(false);
    if (!activeMention || !activeCwd) {
      setMentionFiles([]);
      setMentionLoading(false);
      return;
    }
    setMentionLoading(true);
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => {
      api
        .workspaceFiles(activeCwd, activeMention.query, ctrl.signal)
        .then((res) => {
          setMentionFiles(res.files.slice(0, 8));
          setMentionIdx(0);
          setMentionLoading(false);
        })
        .catch(() => {
          setMentionLoading(false);
        });
    }, 65);
    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [activeMention, activeCwd]);

  const insertMention = (file: WorkspaceFileEntry) => {
    if (!activeMention) return;
    const before = prompt.slice(0, activeMention.start);
    const after = prompt.slice(caretPos);
    const inserted = `@[${file.path}] `;
    const next = `${before}${inserted}${after}`;
    onPromptChange(next);
    setMentionFiles([]);
    const nextCaret = before.length + inserted.length;
    setCaretPos(nextCaret);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const matchingSlash = useMemo(() => {
    if (!prompt.startsWith('/') || prompt.includes(' ') || slashCommands.length === 0) {
      return [];
    }
    const q = prompt.slice(1).toLowerCase();
    return slashCommands.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 8);
  }, [prompt, slashCommands]);

  const modelOption = configOptions.find((o) => o.id === 'model');
  const effortOption = configOptions.find((o) => o.id === 'thought_level');
  const modeOption = configOptions.find((o) => o.id === 'mode');
  const canSend = prompt.trim().length > 0 || images.length > 0;

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const f = item.getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      e.preventDefault();
      onAddImages(files);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLFormElement>) => {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length > 0) onAddImages(files);
  };

  const formNode = (
    <div className="relative w-full">
      {activeMention && activeCwd && !mentionDismissed && (
        <div
          role="listbox"
          aria-label="Workspace files"
          className="gh-popover-in absolute inset-x-0 bottom-full mb-2 z-30 rounded-xl bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]"
        >
          <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Mention file
          </div>
          {mentionFiles.length > 0 ? (
            mentionFiles.map((file, idx) => (
              <button
                key={file.path}
                type="button"
                role="option"
                aria-selected={idx === mentionIdx}
                onMouseEnter={() => setMentionIdx(idx)}
                onClick={() => insertMention(file)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12.5px] transition ${
                  idx === mentionIdx
                    ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                    : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <FileTypeBadge fileName={file.name} isDir={file.isDir} />
                <span className="shrink-0 font-medium text-[var(--ink-primary)]">{file.name}</span>
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-[var(--ink-muted)]">
                  {file.relativePath}
                </span>
              </button>
            ))
          ) : (
            <div className="px-2.5 py-2 text-[12px] text-[var(--ink-muted)]">
              {mentionLoading
                ? 'Đang tìm tệp trong dự án...'
                : `Không có tệp khớp "@${activeMention.query}" trong thư mục hiện tại`}
            </div>
          )}
        </div>
      )}

      {matchingSlash.length > 0 && !(activeMention && activeCwd && !mentionDismissed) && (
        <div
          role="listbox"
          aria-label="Slash commands"
          className="gh-popover-in absolute inset-x-0 bottom-full mb-2 z-30 rounded-xl bg-[var(--bg-elevated)] p-1.5 shadow-[var(--shadow-popover)]"
        >
          <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
            Commands & Skills
          </div>
          {matchingSlash.map((cmd, idx) => (
            <button
              key={cmd.name}
              type="button"
              role="option"
              aria-selected={idx === slashIdx}
              onMouseEnter={() => setSlashIdx(idx)}
              onClick={() => {
                onPromptChange(`/${cmd.name} `);
                textareaRef.current?.focus();
              }}
              className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition ${
                idx === slashIdx
                  ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                  : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="shrink-0 font-mono font-medium text-[var(--ink-primary)]">
                /{cmd.name}
              </span>
              <span className="min-w-0 truncate text-[11.5px] text-[var(--ink-muted)]">
                {cmd.description}
              </span>
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend && !isRunning) onSend();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
            setDragging(false);
          }
        }}
        onDrop={handleDrop}
        className={`relative ${
          embedded
            ? 'rounded-[12px] border border-[var(--border-strong)]/80 bg-[var(--bg-composer)]'
            : 'rounded-[14px] border border-[var(--border-strong)]/75 bg-[var(--bg-composer)] shadow-[var(--composer-halo)]'
        } transition-colors focus-within:border-[var(--border-focus)] ${
          dragging ? 'border-[#3b82f6] ring-2 ring-[#3b82f6]/25' : ''
        }`}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-[var(--bg-elevated)]/90 text-[12.5px] font-medium text-[var(--ink-primary)] backdrop-blur-xs">
            Thả ảnh vào đây để đính kèm
          </div>
        )}

        {images.length > 0 && (
          <div className="flex flex-wrap gap-2 px-3 pt-2.5">
            {images.map((img, i) => (
              <div
                key={`${img.name}-${i}`}
                className="group relative inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1 pr-2 text-[11.5px] text-[var(--ink-secondary)]"
              >
                <img
                  src={`data:${img.mimeType};base64,${img.dataBase64}`}
                  alt={img.name}
                  className="h-7 w-7 rounded object-cover"
                />
                <span className="max-w-28 truncate">{img.name}</span>
                <button
                  type="button"
                  aria-label="Xóa ảnh"
                  onClick={() => onRemoveImage(i)}
                  className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          value={prompt}
          onChange={(e) => {
            onPromptChange(e.target.value);
            setHistoryIdx(null);
            setCaretPos(e.target.selectionStart ?? e.target.value.length);
            setSlashIdx(0);
          }}
          onSelect={(e) => {
            setCaretPos((e.target as HTMLTextAreaElement).selectionStart ?? prompt.length);
          }}
          onPaste={handlePaste}
          onKeyDown={(e) => {
            if (mentionFiles.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setMentionIdx((i) => (i + 1) % mentionFiles.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setMentionIdx((i) => (i - 1 + mentionFiles.length) % mentionFiles.length);
                return;
              }
              if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                e.preventDefault();
                insertMention(mentionFiles[mentionIdx]);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                setMentionFiles([]);
                setMentionDismissed(true);
                return;
              }
            }

            if (matchingSlash.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSlashIdx((i) => (i + 1) % matchingSlash.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSlashIdx((i) => (i - 1 + matchingSlash.length) % matchingSlash.length);
                return;
              }
              if (e.key === 'Tab' || (e.key === 'Enter' && !e.shiftKey)) {
                e.preventDefault();
                onPromptChange(`/${matchingSlash[slashIdx].name} `);
                return;
              }
            }

            if (
              promptHistory.length > 0 &&
              !e.shiftKey &&
              !e.ctrlKey &&
              !e.metaKey &&
              !e.altKey
            ) {
              if (
                e.key === 'ArrowUp' &&
                (prompt.length === 0 || historyIdx !== null) &&
                (e.currentTarget.selectionStart ?? 0) === 0
              ) {
                e.preventDefault();
                const nextIdx =
                  historyIdx === null ? promptHistory.length - 1 : Math.max(0, historyIdx - 1);
                setHistoryIdx(nextIdx);
                onPromptChange(promptHistory[nextIdx]);
                return;
              }
              if (e.key === 'ArrowDown' && historyIdx !== null) {
                e.preventDefault();
                if (historyIdx >= promptHistory.length - 1) {
                  setHistoryIdx(null);
                  onPromptChange('');
                } else {
                  const nextIdx = historyIdx + 1;
                  setHistoryIdx(nextIdx);
                  onPromptChange(promptHistory[nextIdx]);
                }
                return;
              }
            }

            const shouldSubmit = enterToSend
              ? e.key === 'Enter' && !e.shiftKey
              : e.key === 'Enter' && (e.ctrlKey || e.metaKey);
            if (shouldSubmit) {
              e.preventDefault();
              if (canSend && !isRunning) {
                setHistoryIdx(null);
                onSend();
              }
            }
          }}
          rows={1}
          placeholder="Ask anything, @ to mention, / for actions"
          className="block min-h-[40px] w-full resize-none bg-transparent px-3.5 pt-2.5 pb-1 text-[13.5px] leading-[1.48] text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
        />

        <div className="flex items-center justify-between gap-1 px-2 pb-1.5 pt-0.5">
          <div className="flex min-w-0 items-center gap-0.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => {
                const files = e.target.files;
                if (files && files.length > 0) onAddImages(Array.from(files));
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Đính kèm ảnh (hoặc kéo thả / dán Ctrl+V)"
              aria-label="Đính kèm ảnh"
              className="inline-flex h-8 w-8 sm:h-7 sm:w-7 shrink-0 items-center justify-center rounded-lg text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <Plus className="h-4 w-4" />
            </button>

            {modelOption ? (
              <ModelAndEffortPopover
                modelOption={modelOption}
                effortOption={effortOption}
                availableModels={availableModels}
                usageInfo={usageInfo}
                onSelectModel={(val) => onConfigChange(modelOption, val)}
                onSelectEffort={
                  effortOption ? (val) => onConfigChange(effortOption, val) : undefined
                }
                onSelectModelAndEffort={onSelectModelAndEffort}
                onOpenUsageInspector={onOpenUsageInspector}
              />
            ) : (
              <span className="inline-flex min-h-[28px] items-center rounded-full px-2.5 text-[12px] text-[var(--ink-muted)] animate-pulse">
                Đang tải model...
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {modeOption && (
              <PermissionsPopover
                option={modeOption}
                defaultMode={defaultMode}
                onSelect={(val) => onConfigChange(modeOption, val)}
              />
            )}

            {contextPct !== null && <ContextRing pct={contextPct} />}

            {hasSpeech && (
              <button
                type="button"
                onClick={toggleVoice}
                title={listening ? 'Dừng ghi âm' : 'Nhập bằng giọng nói'}
                aria-label="Nhập bằng giọng nói"
                className={`${
                  canSend && !isRunning ? 'inline-flex' : 'hidden sm:inline-flex'
                } h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full transition ${
                  listening
                    ? 'bg-[var(--status-error-bg)] text-[var(--status-error)] animate-pulse'
                    : 'text-[var(--ink-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                }`}
              >
                {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              </button>
            )}

            {isRunning ? (
              <div className="inline-flex items-center gap-1.5">
                {hasSpeech && (
                  <button
                    type="button"
                    onClick={toggleVoice}
                    title="Chế độ giọng nói"
                    aria-label="Chế độ giọng nói"
                    className="gh-pressable inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[var(--cta-fill)] text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                  >
                    <AudioLines className="h-3.5 w-3.5" strokeWidth={2.1} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCancel}
                  title="Dừng lượt hiện tại"
                  aria-label="Dừng lượt hiện tại"
                  className="gh-pressable inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[#dc2626] text-white hover:bg-[#ef4444]"
                >
                  <Square className="h-2.5 w-2.5 fill-current" />
                </button>
              </div>
            ) : canSend ? (
              <button
                type="submit"
                aria-label="Gửi tin nhắn"
                className="gh-pressable inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[#3b82f6] text-white hover:bg-[#60a5fa]"
              >
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
            ) : hasSpeech ? (
              <button
                type="button"
                onClick={toggleVoice}
                title="Chế độ giọng nói"
                aria-label="Chế độ giọng nói"
                className="gh-pressable inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[var(--bg-composer-idle-btn)] text-[var(--ink-secondary)] hover:bg-[var(--bg-composer-idle-btn-hover)] hover:text-[var(--ink-primary)]"
              >
                <AudioLines className="h-3.5 w-3.5" strokeWidth={2.1} />
              </button>
            ) : (
              <button
                type="submit"
                disabled
                aria-label="Gửi tin nhắn"
                className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[var(--bg-composer-idle-btn)] text-[var(--ink-muted)]"
              >
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2.2} />
              </button>
            )}
          </div>
        </div>
      </form>
    </div>
  );

  if (embedded) return formNode;

  return (
    <div className="relative shrink-0 bg-[var(--bg-canvas)] px-4 sm:px-7 pt-1 pb-[max(0.9rem,env(safe-area-inset-bottom))] md:rounded-b-[12px]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-6 h-6 bg-gradient-to-t from-[var(--bg-canvas)] to-transparent"
      />
      <div className="mx-auto w-full max-w-[46.25rem]">{formNode}</div>
    </div>
  );
}
