import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  File as FileIcon,
  Loader2,
  X,
} from 'lucide-react';
import { api, type LocalFilePreviewResponse } from '../api';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { useI18n } from '../i18n';
import { copyTextUniversal } from '../lib/nativeBridge';
import { FileTypeBadge } from './FileTypeBadge';
import { MarkdownView } from './MarkdownView';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FilePreviewModal({
  filePath,
  onClose,
}: {
  filePath: string | null;
  onClose: () => void;
}) {
  const { m } = useI18n();
  const [data, setData] = useState<LocalFilePreviewResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showRawMd, setShowRawMd] = useState(false);
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);
  const [imgZoomed, setImgZoomed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const highlightLineRef = useRef<HTMLDivElement | null>(null);
  useFocusTrap(Boolean(filePath), dialogRef);

  useEffect(() => {
    if (!filePath) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [filePath, onClose]);

  useEffect(() => {
    if (!filePath) {
      setData(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setShowRawMd(false);
    setImgZoomed(false);
    setImgLoaded(false);
    setData(null);

    api
      .filePreview(filePath)
      .then((res) => {
        if (!cancelled) {
          setData(res);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : m.filePreview.loadError);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [filePath, m.filePreview.loadError]);

  useEffect(() => {
    if (!data?.startLine || !highlightLineRef.current) return;
    window.requestAnimationFrame(() => {
      highlightLineRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }, [data?.path, data?.startLine, showRawMd]);

  const codeLines = useMemo(() => {
    if (!data?.text) return [];
    return data.text.split(/\r?\n/);
  }, [data?.text]);

  if (!filePath) return null;

  const displayName =
    data?.fileName ||
    filePath
      .replace(/^file:\/\/\//i, '')
      .split('#')[0]
      .split(/[\\/]/)
      .pop() ||
    filePath;

  const isMarkdownRendered = data?.kind === 'markdown' && !showRawMd;
  const isImagePreview =
    data?.kind === 'image' || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(displayName);

  // Full-bleed dark-cinema zoomable lightbox for screenshots & images (zero cramped white sheet on iPhone!)
  if (isImagePreview && !error) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={displayName}
        data-file-preview-modal
        data-image-cinema-viewer
        onClick={onClose}
        className="gh-backdrop-in fixed inset-0 z-50 flex flex-col bg-black/92 backdrop-blur-md select-none"
      >
        {/* Safe-area floating top pill bar */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="flex shrink-0 items-center justify-between gap-2 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2.5"
        >
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-medium text-white/92">{displayName}</div>
            {data && (
              <div className="text-[11px] font-mono tabular-nums text-white/55">
                {formatBytes(data.sizeBytes)} · {imgZoomed ? '200%' : '100%'}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {data?.streamUrl && (
              <a
                href={data.streamUrl}
                download={data.fileName}
                title={m.filePreview.download}
                aria-label={m.filePreview.download}
                className="gh-pressable inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/12 text-white/90 hover:bg-white/20"
              >
                <Download className="h-4 w-4" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={m.common.close}
              className="gh-pressable inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/14 text-white hover:bg-white/24"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Zoomable image stage */}
        <div
          className="relative flex min-h-0 flex-1 items-center justify-center overflow-auto p-3 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={onClose}
        >
          {loading || !data?.streamUrl ? (
            <div className="flex items-center gap-2 text-[13px] text-white/70">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{m.filePreview.loading}</span>
            </div>
          ) : (
            <img
              src={data.streamUrl}
              alt={data.fileName}
              onLoad={() => setImgLoaded(true)}
              onClick={(e) => {
                e.stopPropagation();
                setImgZoomed((z) => !z);
              }}
              className={`rounded-xl object-contain shadow-2xl transition-all duration-250 ease-[var(--ease-out-expo)] ${
                imgLoaded ? 'opacity-100 scale-100' : 'opacity-0 scale-[0.96]'
              } ${
                imgZoomed
                  ? 'max-h-none max-w-none w-[180vw] sm:w-auto sm:max-w-[1600px] cursor-zoom-out'
                  : 'max-h-[82dvh] max-w-full cursor-zoom-in'
              }`}
            />
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      className="gh-backdrop-in fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[var(--bg-backdrop)] sm:p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={displayName}
        tabIndex={-1}
        data-file-preview-modal
        onClick={(e) => e.stopPropagation()}
        className="gh-modal-responsive-in flex h-[92dvh] sm:h-[85dvh] w-full sm:max-w-3xl flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--shadow-modal)] outline-none"
      >
        {/* Mobile grab handle */}
        <div className="flex justify-center pt-2 pb-1 sm:hidden">
          <div className="h-1 w-9 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <FileTypeBadge fileName={displayName} />
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-semibold text-[var(--ink-primary)]">
                {displayName}
              </div>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
                {data && <span className="font-mono tabular-nums">{formatBytes(data.sizeBytes)}</span>}
                {data?.startLine && (
                  <span className="rounded bg-[var(--bg-active)] px-1.5 py-0.2 font-mono text-[10.5px] text-[var(--ink-secondary)]">
                    {m.filePreview.linesTag(data.startLine, data.endLine)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {data?.kind === 'markdown' && (
              <button
                type="button"
                onClick={() => setShowRawMd((v) => !v)}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 text-[11.5px] font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                {showRawMd ? <Eye className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
                <span className="hidden sm:inline">
                  {showRawMd ? m.filePreview.viewRendered : m.filePreview.viewSource}
                </span>
              </button>
            )}

            {data?.text && (
              <button
                type="button"
                title={m.filePreview.copyContent}
                aria-label={m.filePreview.copyContent}
                onClick={() => {
                  void copyTextUniversal(data.text!).then((ok) => {
                    if (!ok) return;
                    setCopiedContent(true);
                    window.setTimeout(() => setCopiedContent(false), 1400);
                  });
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                {copiedContent ? (
                  <Check className="h-4 w-4 text-[var(--status-success)]" />
                ) : (
                  <Copy className="h-4 w-4" />
                )}
              </button>
            )}

            {data?.streamUrl && (
              <a
                href={data.streamUrl}
                download={data.fileName}
                title={m.filePreview.download}
                aria-label={m.filePreview.download}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
              >
                <Download className="h-4 w-4" />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label={m.common.close}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-[var(--bg-canvas)] px-4 sm:px-6 py-4 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {loading ? (
            <div className="flex h-full min-h-[220px] items-center justify-center gap-2 text-[13px] text-[var(--ink-muted)]">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{m.filePreview.loading}</span>
            </div>
          ) : error ? (
            <div className="mx-auto my-8 max-w-md rounded-xl border border-[var(--status-error)]/30 bg-[var(--status-error-bg)] p-4 space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
                <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-error)]" />
                <span>{error}</span>
              </div>
              <p className="m-0 break-all font-mono text-[11px] text-[var(--ink-muted)]">
                {filePath}
              </p>
            </div>
          ) : data ? (
            <div className="space-y-3">
              {data.truncated && (
                <div className="rounded-lg border border-[var(--status-approval)]/35 bg-[var(--status-approval-bg)] px-3 py-2 text-[11.5px] text-[var(--status-approval-ink)]">
                  {m.filePreview.truncatedNotice}
                </div>
              )}

              {data.kind === 'video' && (
                <div className="flex flex-col items-center justify-center">
                  <video
                    src={data.streamUrl}
                    controls
                    playsInline
                    preload="metadata"
                    className="max-h-[68dvh] w-full rounded-xl bg-black shadow-md"
                  />
                </div>
              )}

              {data.kind === 'audio' && (
                <div className="flex flex-col items-center justify-center py-10">
                  <audio src={data.streamUrl} controls className="w-full max-w-md" />
                </div>
              )}

              {data.kind === 'image' && (
                <div className="flex items-center justify-center">
                  <img
                    src={data.streamUrl}
                    alt={data.fileName}
                    className="max-h-[70dvh] max-w-full rounded-xl border border-[var(--border-subtle)] object-contain shadow-sm"
                  />
                </div>
              )}

              {isMarkdownRendered && data.text !== null && (
                <div className="mx-auto max-w-[700px]">
                  <MarkdownView text={data.text} />
                </div>
              )}

              {(data.kind === 'code' || (data.kind === 'markdown' && showRawMd)) &&
                data.text !== null && (
                  <div className="overflow-x-auto rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-code-block)] py-2 font-mono text-[12px] leading-[1.6]">
                    {codeLines.map((line, i) => {
                      const lineNo = i + 1;
                      const inRange =
                        data.startLine !== null &&
                        lineNo >= data.startLine &&
                        lineNo <= (data.endLine ?? data.startLine);
                      const isAnchor = data.startLine === lineNo;
                      return (
                        <div
                          key={lineNo}
                          ref={isAnchor ? highlightLineRef : undefined}
                          className={`flex px-3 ${
                            inRange ? 'bg-[#3b82f6]/15' : 'hover:bg-[var(--bg-hover)]/40'
                          }`}
                        >
                          <span className="mr-4 w-9 shrink-0 select-none text-right tabular-nums text-[var(--ink-muted)] opacity-60">
                            {lineNo}
                          </span>
                          <span className="whitespace-pre text-[var(--ink-primary)]">
                            {line || ' '}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

              {(data.kind === 'pdf' || data.kind === 'binary') && (
                <div className="mx-auto my-8 flex max-w-sm flex-col items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-6 text-center">
                  <FileIcon className="h-9 w-9 text-[var(--ink-muted)]" />
                  <div className="space-y-1">
                    <div className="text-[13px] font-semibold text-[var(--ink-primary)]">
                      {data.fileName}
                    </div>
                    <p className="m-0 text-[12px] text-[var(--ink-muted)]">
                      {m.filePreview.binaryHint}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <a
                      href={data.streamUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>{m.filePreview.openOriginal}</span>
                    </a>
                  </div>
                </div>
              )}
            </div>
          ) : null}
        </div>

        {/* Footer path bar */}
        {data && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2 text-[11px] text-[var(--ink-muted)]">
            <span className="min-w-0 flex-1 truncate font-mono">{data.path}</span>
            <button
              type="button"
              onClick={() => {
                void copyTextUniversal(data.path).then((ok) => {
                  if (!ok) return;
                  setCopiedPath(true);
                  window.setTimeout(() => setCopiedPath(false), 1400);
                });
              }}
              className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-0.5 text-[11px] text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              {copiedPath ? (
                <>
                  <Check className="h-3 w-3 text-[var(--status-success)]" />
                  <span>{m.common.copied}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>{m.filePreview.copyPath}</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
