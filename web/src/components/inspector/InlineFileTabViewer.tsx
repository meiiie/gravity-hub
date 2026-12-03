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
  RefreshCw,
} from 'lucide-react';
import { api, type LocalFilePreviewResponse } from '../../api';
import { useI18n } from '../../i18n';
import { copyTextUniversal } from '../../lib/nativeBridge';
import { FileTypeBadge } from '../FileTypeBadge';
import { MarkdownView } from '../MarkdownView';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function shortBreadcrumb(fullPath: string, projectPath?: string | null): string | null {
  const norm = fullPath.replace(/^file:\/\/\//i, '').split('#')[0].replace(/\\/g, '/');
  let rel = norm;
  if (projectPath) {
    const base = projectPath.replace(/\\/g, '/').replace(/\/+$/, '');
    if (norm.toLowerCase().startsWith(`${base.toLowerCase()}/`)) {
      rel = norm.slice(base.length + 1);
    }
  }
  const parts = rel.split('/').filter(Boolean);
  if (parts.length <= 1) return null;
  const parent = parts[parts.length - 2];
  return parent.length > 22 ? `…${parent.slice(-20)}` : parent;
}

export function InlineFileTabViewer({
  filePath,
  projectPath,
}: {
  filePath: string;
  projectPath?: string | null;
}) {
  const { m } = useI18n();
  const [data, setData] = useState<LocalFilePreviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showRawMd, setShowRawMd] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);
  const highlightLineRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setShowRawMd(false);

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
  }, [filePath, reloadNonce, m.filePreview.loadError]);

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

  const displayName =
    data?.fileName ||
    filePath
      .replace(/^file:\/\/\//i, '')
      .split('#')[0]
      .split(/[\\/]/)
      .pop() ||
    filePath;

  const parentCrumb = shortBreadcrumb(data?.path ?? filePath, projectPath);
  const isMarkdownRendered = data?.kind === 'markdown' && !showRawMd;
  const cacheBustStreamUrl = data?.streamUrl
    ? `${data.streamUrl}${data.streamUrl.includes('?') ? '&' : '?'}r=${reloadNonce}`
    : '';

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      {/* Compact breadcrumb + actions bar */}
      <div className="flex h-[38px] shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)]/70 px-3">
        <div className="flex min-w-0 items-center gap-1.5 text-[12px]">
          {parentCrumb && (
            <>
              <span className="truncate text-[var(--ink-muted)] max-w-[90px]">{parentCrumb}</span>
              <span className="text-[var(--ink-muted)]/60">›</span>
            </>
          )}
          <FileTypeBadge fileName={displayName} />
          <span className="truncate font-medium text-[var(--ink-primary)]">{displayName}</span>
          {data && (
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-[var(--ink-muted)]">
              {formatBytes(data.sizeBytes)}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {data?.kind === 'markdown' && (
            <button
              type="button"
              onClick={() => setShowRawMd((v) => !v)}
              title={showRawMd ? m.filePreview.viewRendered : m.filePreview.viewSource}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              {showRawMd ? <Eye className="h-3.5 w-3.5" /> : <Code2 className="h-3.5 w-3.5" />}
            </button>
          )}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            title={m.inspector.reloadFile}
            aria-label={m.inspector.reloadFile}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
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
                <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          {data?.streamUrl && (
            <a
              href={cacheBustStreamUrl}
              download={data.fileName}
              title={m.filePreview.download}
              aria-label={m.filePreview.download}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--ink-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--ink-primary)]"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Main file content canvas */}
      {loading && !data ? (
        <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-[var(--ink-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{m.filePreview.loading}</span>
        </div>
      ) : error ? (
        <div className="flex flex-1 items-center justify-center p-4">
          <div className="w-full max-w-md space-y-2 rounded-xl border border-[var(--status-error)]/30 bg-[var(--status-error-bg)] p-4">
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--ink-primary)]">
              <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--status-error)]" />
              <span>{error}</span>
            </div>
            <p className="m-0 break-all font-mono text-[11px] text-[var(--ink-muted)]">
              {filePath}
            </p>
          </div>
        </div>
      ) : data?.kind === 'image' ? (
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-[var(--bg-canvas)] p-2">
          <img
            src={cacheBustStreamUrl}
            alt={data.fileName}
            decoding="async"
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        </div>
      ) : data?.kind === 'video' ? (
        <div className="flex min-h-0 flex-1 items-center justify-center bg-black/95 p-2">
          <video
            src={cacheBustStreamUrl}
            controls
            playsInline
            preload="metadata"
            className="max-h-full w-full rounded-lg"
          />
        </div>
      ) : data?.kind === 'audio' ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <audio src={cacheBustStreamUrl} controls className="w-full max-w-md" />
        </div>
      ) : data ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-3.5 py-3">
          {data.truncated && (
            <div className="mb-3 rounded-lg border border-[var(--status-approval)]/35 bg-[var(--status-approval-bg)] px-3 py-2 text-[11.5px] text-[var(--status-approval-ink)]">
              {m.filePreview.truncatedNotice}
            </div>
          )}

          {isMarkdownRendered && data.text !== null && (
            <div className="mx-auto max-w-[680px]">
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
                      className={`flex px-2.5 ${
                        inRange ? 'bg-[#3b82f6]/15' : 'hover:bg-[var(--bg-hover)]/40'
                      }`}
                    >
                      <span className="mr-3 w-8 shrink-0 select-none text-right tabular-nums text-[var(--ink-muted)] opacity-60">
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
              <a
                href={cacheBustStreamUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--cta-fill)] px-3.5 py-2 text-[12.5px] font-semibold text-[var(--cta-ink)] hover:bg-[var(--cta-fill-hover)]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{m.filePreview.openOriginal}</span>
              </a>
            </div>
          )}
        </div>
      ) : null}

      {/* Compact bottom path strip */}
      {data && (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-elevated)]/80 px-3 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] text-[11px] text-[var(--ink-muted)]">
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
  );
}
