import { useCallback, useEffect, useRef, useState } from 'react';

const WIDTH_STORAGE_KEY = 'gh_sidebar_width_v1';
const DEFAULT_WIDTH = 260;
const MIN_WIDTH = 220;
const MAX_WIDTH = 360;

function readStoredWidth(): number {
  try {
    const saved = Number(window.localStorage.getItem(WIDTH_STORAGE_KEY));
    return Number.isFinite(saved) && saved >= MIN_WIDTH && saved <= MAX_WIDTH
      ? saved
      : DEFAULT_WIDTH;
  } catch {
    return DEFAULT_WIDTH;
  }
}

function writeStoredWidth(width: number) {
  try {
    window.localStorage.setItem(WIDTH_STORAGE_KEY, String(width));
  } catch {
    // ignore private-mode storage errors
  }
}

export function useSidebarResize(enabled: boolean) {
  const [width, setWidth] = useState<number>(readStoredWidth);
  const [resizing, setResizing] = useState(false);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => () => cleanupRef.current?.(), []);

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (!enabled) return;
      e.preventDefault();
      const startX = e.clientX;
      const startW = width;
      let latest = startW;

      setResizing(true);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';

      const onMove = (ev: PointerEvent) => {
        latest = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, Math.round(startW + (ev.clientX - startX))));
        setWidth(latest);
      };

      const finish = () => {
        setResizing(false);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        writeStoredWidth(latest);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        cleanupRef.current = null;
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
      cleanupRef.current = finish;
    },
    [enabled, width]
  );

  const resetWidth = useCallback(() => {
    setWidth(DEFAULT_WIDTH);
    writeStoredWidth(DEFAULT_WIDTH);
  }, []);

  return { width, resizing, startResize, resetWidth };
}
