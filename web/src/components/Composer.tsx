import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Check,
  ChevronDown,
  Compass,
  Eye,
  FileCheck2,
  Lock,
  Mic,
  MicOff,
  Plus,
  Shield,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { ConfigOption, SlashCommandInfo, WorkspaceFileEntry } from '../types';
import { FileTypeBadge } from './FileTypeBadge';

export interface PendingImage {
  mimeType: string;
  dataBase64: string;
  name: string;
}

interface SpeechRecLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecLike) | null {
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecLike;
    webkitSpeechRecognition?: new () => SpeechRecLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function ModeIcon({ value, className = 'h-3.5 w-3.5' }: { value: string; className?: string }) {
  const cls = `${className} shrink-0`;
  if (value === 'request-review') return <Eye className={cls} />;
  if (value === 'turbo') return <ShieldAlert className={cls} />;
  if (value === 'auto') return <Shield className={cls} />;
  if (value === 'accept-edits') return <FileCheck2 className={cls} />;
  if (value === 'plan') return <Compass className={cls} />;
  return <Lock className={cls} />;
}

/** Unified Antigravity `Gemini 4 Neon  Extra High ▾` single-pill selector with inline Effort tabs. */
function ModelAndEffortPopover({
  modelOption,
  effortOption,
  onSelectModel,
  onSelectEffort,
}: {
  modelOption: ConfigOption;
  effortOption?: ConfigOption;
  onSelectModel: (value: string) => void;
  onSelectEffort?: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeModel =
    modelOption.options.find((c) => c.value === modelOption.currentValue)?.name ??
    modelOption.currentValue;
  const activeEffort = effortOption
    ? effortOption.options.find((c) => c.value === effortOption.currentValue)?.name ??
      effortOption.currentValue
    : null;
  const compactEffort = activeEffort === 'Extra High' ? 'XHigh' : activeEffort;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-[34px] sm:min-h-[26px] max-w-[205px] sm:max-w-[240px] items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] transition hover:bg-[var(--bg-hover)]"
      >
        <span className="truncate font-medium text-[var(--ink-body)]">{activeModel}</span>
        {activeEffort && (
          <span className="shrink-0 font-normal text-[var(--ink-muted)]">
            <span className="sm:hidden">{compactEffort}</span>
            <span className="hidden sm:inline">{activeEffort}</span>
          </span>
        )}
        <ChevronDown className="h-3 w-3 shrink-0 text-[var(--ink-muted)] opacity-70" />
      </button>

      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
          />
          <div
            role="listbox"
            aria-label="Model & Thinking"
            className="gh-popover-in fixed inset-x-3 bottom-3 z-50 max-h-[68dvh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:bottom-full sm:left-0 sm:mb-2 sm:w-[292px] sm:max-h-80 sm:rounded-xl sm:p-1.5"
          >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />

            {effortOption && onSelectEffort && (
              <div className="mb-2 border-b border-[var(--border-subtle)] px-1 pb-2">
                <div className="mb-1.5 px-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  Thinking Effort
                </div>
                <div className="grid grid-cols-4 gap-1 rounded-lg bg-[var(--bg-canvas)] p-0.5">
                  {effortOption.options.map((choice) => {
                    const active = choice.value === effortOption.currentValue;
                    return (
                      <button
                        key={choice.value}
                        type="button"
                        onClick={() => onSelectEffort(choice.value)}
                        className={`whitespace-nowrap rounded-md px-1 py-1 text-[11px] font-medium transition ${
                          active
                            ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
                        }`}
                      >
                        {choice.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="px-2 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
              Model
            </div>
            {modelOption.options.map((choice) => {
              const selected = choice.value === modelOption.currentValue;
              return (
                <button
                  key={choice.value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    setOpen(false);
                    if (!selected) onSelectModel(choice.value);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 sm:py-1.5 text-left text-[13px] sm:text-[12.5px] transition ${
                    selected
                      ? 'bg-[var(--bg-active)] text-[var(--ink-primary)] font-medium'
                      : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">{choice.name}</span>
                  {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

/** Official Antigravity `Local Permissions` popover with per-mode icons and full unwrapped descriptions. */
function PermissionsPopover({
  option,
  defaultMode,
  onSelect,
}: {
  option: ConfigOption;
  defaultMode?: string;
  onSelect: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeChoice = option.options.find((c) => c.value === option.currentValue);
  const label = activeChoice?.name ?? option.currentValue;

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="inline-flex min-h-[34px] sm:min-h-[26px] items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] text-[var(--ink-secondary)] transition hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
      >
        <ModeIcon value={option.currentValue} className="h-3.5 w-3.5 opacity-80" />
        <span className="truncate">{label}</span>
        <ChevronDown className="h-3 w-3 shrink-0 opacity-55" />
      </button>

      {open && (
        <>
          <div
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 bg-[var(--bg-backdrop)] sm:hidden"
          />
          <div
            role="listbox"
            aria-label="Local Permissions"
            className="gh-popover-in fixed inset-x-3 bottom-3 z-50 max-h-[68dvh] overflow-y-auto rounded-2xl bg-[var(--bg-elevated)] p-2 shadow-[var(--shadow-popover)] sm:absolute sm:inset-x-auto sm:bottom-full sm:right-0 sm:mb-2 sm:w-80 sm:rounded-xl sm:p-1.5"
          >
            <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-[var(--border-strong)] sm:hidden" />
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink-muted)]">
              Local Permissions
            </div>
            <div className="space-y-0.5">
              {option.options.map((choice) => {
                const selected = choice.value === option.currentValue;
                const isDefaultBadge = defaultMode
                  ? choice.value === defaultMode
                  : choice.value === 'turbo';
                return (
                  <button
                    key={choice.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      setOpen(false);
                      if (!selected) onSelect(choice.value);
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                      selected
                        ? 'bg-[var(--bg-active)] text-[var(--ink-primary)]'
                        : 'text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]'
                    }`}
                  >
                    <ModeIcon
                      value={choice.value}
                      className="mt-0.5 h-4 w-4 text-[var(--ink-secondary)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[12.5px] font-medium text-[var(--ink-primary)]">
                        <span>{choice.name}</span>
                        {isDefaultBadge && (
                          <span className="rounded bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-normal text-[var(--ink-muted)]">
                            Default
                          </span>
                        )}
                      </span>
                      {choice.description && (
                        <span className="mt-0.5 block text-[11.5px] leading-snug text-[var(--ink-muted)]">
                          {choice.description}
                        </span>
                      )}
                    </span>
                    {selected && (
                      <Check className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--ink-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ContextRing({ pct }: { pct: number }) {
  const radius = 6.5;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, pct));
  const dashOffset = circumference * (1 - clamped / 100);
  const stroke =
    clamped >= 85
      ? 'var(--status-error)'
      : clamped >= 65
        ? 'var(--status-working-accent)'
        : 'var(--ink-secondary)';

  return (
    <div
      title={`Ngữ cảnh đã dùng: ${clamped}%`}
      className="inline-flex items-center gap-1 rounded-lg px-1 py-1 text-[11px] font-mono tabular-nums text-[var(--ink-muted)]"
    >
      <svg width="15" height="15" viewBox="0 0 18 18" className="-rotate-90">
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          stroke="var(--border-strong)"
          strokeWidth="2"
        />
        <circle
          cx="9"
          cy="9"
          r={radius}
          fill="none"
          stroke={stroke}
          strokeWidth="2"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
        />
      </svg>
      <span className="hidden sm:inline">{clamped}%</span>
    </div>
  );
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
  slashCommands,
  contextPct,
  activeCwd,
  defaultMode,
  enterToSend = true,
  isRunning,
  embedded = false,
  autoFocus = false,
  onSend,
  onCancel,
  onConfigChange,
}: {
  prompt: string;
  onPromptChange: (value: string) => void;
  promptHistory?: string[];
  images: PendingImage[];
  onAddImages: (files: File[]) => void;
  onRemoveImage: (index: number) => void;
  configOptions: ConfigOption[];
  slashCommands: SlashCommandInfo[];
  contextPct: number | null;
  activeCwd?: string | null;
  defaultMode?: string;
  enterToSend?: boolean;
  isRunning: boolean;
  embedded?: boolean;
  autoFocus?: boolean;
  onSend: () => void;
  onCancel: () => void;
  onConfigChange: (opt: ConfigOption, value: string) => void;
}) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const speechRef = useRef<SpeechRecLike | null>(null);
  const [slashIdx, setSlashIdx] = useState(0);
  const [mentionIdx, setMentionIdx] = useState(0);
  const [mentionFiles, setMentionFiles] = useState<WorkspaceFileEntry[]>([]);
  const [mentionLoading, setMentionLoading] = useState(false);
  const [mentionDismissed, setMentionDismissed] = useState(false);
  const [caretPos, setCaretPos] = useState(0);
  const [historyIdx, setHistoryIdx] = useState<number | null>(null);
  const [listening, setListening] = useState(false);
  const [dragging, setDragging] = useState(false);

  const hasSpeech = useMemo(() => Boolean(getSpeechCtor()), []);

  useEffect(() => {
    if (autoFocus) {
      textareaRef.current?.focus();
    }
  }, [autoFocus]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    if (el.scrollHeight > 0) {
      el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
    }
  }, [prompt]);

  useEffect(() => {
    return () => {
      speechRef.current?.stop();
    };
  }, []);

  // Live `@` Workspace File Mention Autocomplete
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

  const toggleVoice = () => {
    if (listening) {
      speechRef.current?.stop();
      setListening(false);
      return;
    }
    const Ctor = getSpeechCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = 'vi-VN';
    rec.continuous = false;
    rec.interimResults = false;
    rec.onresult = (ev) => {
      let spoken = '';
      for (let i = 0; i < ev.results.length; i += 1) {
        spoken += ev.results[i][0].transcript;
      }
      if (spoken.trim()) {
        onPromptChange(prompt ? `${prompt.trimEnd()} ${spoken.trim()}` : spoken.trim());
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    speechRef.current = rec;
    setListening(true);
    rec.start();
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
    if (files.length > 0) {
      onAddImages(files);
    }
  };

  const formNode = (
    <div className="relative w-full">
      {/* `@` File Mention Autocomplete Popover */}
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

      {/* `/` Slash Commands & Skills Popover */}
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
            ? 'rounded-[13px] border border-[var(--border-strong)] bg-[var(--bg-canvas)]/95'
            : 'rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-composer)] shadow-[var(--composer-halo)]'
        } transition-colors focus-within:border-[var(--border-focus)] ${
          dragging ? 'border-[#3b82f6] ring-2 ring-[#3b82f6]/25' : ''
        }`}
      >
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-[var(--bg-elevated)]/90 text-[12.5px] font-medium text-[var(--ink-primary)] backdrop-blur-xs">
            Thả ảnh vào đây để đính kèm
          </div>
        )}
        {/* Attached Image Thumbnails */}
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
                  historyIdx === null
                    ? promptHistory.length - 1
                    : Math.max(0, historyIdx - 1);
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
          className="block min-h-[44px] w-full resize-none bg-transparent px-3.5 pt-3 pb-1.5 text-[13.5px] leading-relaxed text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] outline-none"
        />

        <div className="flex items-center justify-between gap-1 px-2 pb-2 pt-0.5">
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

            {modelOption && (
              <ModelAndEffortPopover
                modelOption={modelOption}
                effortOption={effortOption}
                onSelectModel={(val) => onConfigChange(modelOption, val)}
                onSelectEffort={
                  effortOption ? (val) => onConfigChange(effortOption, val) : undefined
                }
              />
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
                className="gh-pressable inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[var(--cta-fill)] text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
              >
                <AudioLines className="h-3.5 w-3.5" strokeWidth={2.1} />
              </button>
            ) : (
              <button
                type="submit"
                disabled
                aria-label="Gửi tin nhắn"
                className="inline-flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-full bg-[var(--bg-hover)] text-[var(--ink-muted)]"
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
    <div className="relative shrink-0 bg-[var(--bg-canvas)] px-3 sm:px-6 pt-1.5 pb-[max(0.85rem,env(safe-area-inset-bottom))]">
      {/* Soft top edge scroll fade so scrolling text glides cleanly beneath the composer */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -top-6 h-6 bg-gradient-to-t from-[var(--bg-canvas)] to-transparent"
      />
      <div className="mx-auto w-full max-w-[46rem]">{formNode}</div>
    </div>
  );
}
