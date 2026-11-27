import { memo, useMemo, useState } from 'react';
import { Check, FileText } from 'lucide-react';
import { estimateVisualLines, parseUserMessageParts } from '../../domain/turn-grouping';
import { useI18n } from '../../i18n';
import { copyTextUniversal } from '../../lib/nativeBridge';
import { ImageLightbox } from './ImageLightbox';

export const UserMessageBubble = memo(function UserMessageBubble({
  text,
  images,
}: {
  text: string;
  images?: string[];
}) {
  const { m } = useI18n();
  const parts = useMemo(() => parseUserMessageParts(text), [text]);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);
  const visualLines = useMemo(() => estimateVisualLines(text), [text]);
  // Only collapse genuinely long prompts (> 12 wrapped visual lines) so we never hide 1-2 lines behind a 1-line button.
  const isLong = visualLines > 12;
  const [expanded, setExpanded] = useState(false);

  const imageList = images ?? [];
  const hasImages = imageList.length > 0;
  const hasText = text.trim().length > 0;

  return (
    <div className="flex flex-col items-end gap-1.5">
      {hasImages && (
        <div className="flex max-w-[88%] sm:max-w-[78%] flex-wrap justify-end gap-1.5">
          {imageList.map((src, i) => (
            <button
              key={`${src}-${i}`}
              type="button"
              onClick={() => setLightboxIdx(i)}
              title={m.timeline.zoomImage}
              className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] transition hover:border-[var(--border-strong)]"
            >
              <img
                src={src}
                alt={m.timeline.attachedImageAlt(i + 1)}
                loading="lazy"
                decoding="async"
                className="h-16 w-24 sm:h-20 sm:w-28 object-cover transition duration-200 group-hover:scale-[1.04]"
              />
            </button>
          ))}
        </div>
      )}

      {hasText && (
        <div
          className="max-w-[88%] sm:max-w-[78%] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-user-bubble)] px-3.5 py-2.5 leading-[1.55] whitespace-pre-wrap text-[var(--ink-primary)]"
          style={{ fontSize: 'var(--prose-size)' }}
        >
          <div className={isLong && !expanded ? 'relative max-h-[14.5rem] overflow-hidden' : ''}>
            {parts.map((part, idx) =>
              part.kind === 'file' ? (
                <button
                  key={`${part.path}-${idx}`}
                  type="button"
                  title={m.timeline.copyFilePath(part.path)}
                  onClick={() => {
                    void copyTextUniversal(part.path).then((ok) => {
                      if (!ok) return;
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
            {isLong && !expanded && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[var(--bg-user-bubble)] to-transparent" />
            )}
          </div>
          {isLong && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-[var(--ink-secondary)] transition hover:text-[var(--ink-primary)]"
            >
              <span>{expanded ? m.timeline.collapse : m.timeline.expandFull}</span>
            </button>
          )}
        </div>
      )}

      {lightboxIdx !== null && (
        <ImageLightbox
          images={imageList}
          index={lightboxIdx}
          onChangeIndex={setLightboxIdx}
          onClose={() => setLightboxIdx(null)}
        />
      )}
    </div>
  );
});
