import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useI18n } from '../../i18n';
import { NativeDialog } from '../NativeDialog';

export function ImageLightbox({
  images,
  index,
  onChangeIndex,
  onClose,
}: {
  images: string[];
  index: number;
  onChangeIndex: (next: number) => void;
  onClose: () => void;
}) {
  const { m } = useI18n();
  const [zoomed, setZoomed] = useState(false);
  const swipeStartXRef = useRef<number | null>(null);
  const src = images[index];

  useEffect(() => {
    setZoomed(false);
  }, [index]);

  useEffect(() => {
    if (!src || images.length <= 1) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        onChangeIndex((index + 1) % images.length);
      } else if (e.key === 'ArrowLeft') {
        onChangeIndex((index - 1 + images.length) % images.length);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [images.length, index, onChangeIndex, src]);

  if (!src) return null;

  return (
    <NativeDialog
      open={Boolean(src)}
      onClose={onClose}
      ariaLabel={m.lightbox.alt(index + 1)}
      align="center"
      panelClassName="relative flex h-[100dvh] w-screen max-w-none max-h-none items-center justify-center border-0 bg-black/85 p-4 backdrop-blur-md outline-none"
    >
      <div
        onClick={onClose}
        onTouchStart={(e) => {
          if (!zoomed && images.length > 1) swipeStartXRef.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const startX = swipeStartXRef.current;
          swipeStartXRef.current = null;
          if (startX === null || zoomed || images.length <= 1) return;
          const endX = e.changedTouches[0]?.clientX;
          if (endX === undefined) return;
          const dx = endX - startX;
          if (dx < -48) onChangeIndex((index + 1) % images.length);
          else if (dx > 48) onChangeIndex((index - 1 + images.length) % images.length);
        }}
        className="relative flex h-full w-full items-center justify-center"
      >
      <div
        onClick={(e) => e.stopPropagation()}
        className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] flex items-center justify-between"
      >
        <span className="rounded-full bg-white/10 px-2.5 py-1 font-mono text-[11.5px] tabular-nums text-white/85 backdrop-blur-sm">
          {index + 1} / {images.length}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={zoomed ? m.lightbox.zoomOut : m.lightbox.zoomIn}
            onClick={() => setZoomed((z) => !z)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
          </button>
          <a
            href={src}
            download
            aria-label={m.lightbox.download}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <Download className="h-4 w-4" />
          </a>
          <button
            type="button"
            aria-label={m.lightbox.close}
            onClick={onClose}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {images.length > 1 && (
        <>
          <button
            type="button"
            aria-label={m.lightbox.prev}
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((index - 1 + images.length) % images.length);
            }}
            className="absolute left-3 sm:left-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/20"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            aria-label={m.lightbox.next}
            onClick={(e) => {
              e.stopPropagation();
              onChangeIndex((index + 1) % images.length);
            }}
            className="absolute right-3 sm:right-5 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white backdrop-blur-sm transition hover:bg-white/20"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </>
      )}

      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[86dvh] max-w-[92vw] overflow-auto rounded-xl"
      >
        <img
          src={src}
          alt={m.lightbox.alt(index + 1)}
          decoding="async"
          onClick={() => setZoomed((z) => !z)}
          className={`gh-popover-in rounded-xl border border-white/15 object-contain shadow-2xl transition-transform duration-200 ${
            zoomed
              ? 'max-h-none max-w-none cursor-zoom-out scale-100'
              : 'max-h-[84dvh] max-w-[90vw] cursor-zoom-in'
          }`}
          style={zoomed ? { width: 'min(1600px, 180vw)' } : undefined}
        />
      </div>
      </div>
    </NativeDialog>
  );
}
