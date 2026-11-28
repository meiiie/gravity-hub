import { useCallback, useEffect, useRef, useState } from 'react';

export interface ScrollSnapshot {
  scrollTop: number;
  pinned: boolean;
  anchorTurnId?: string;
  anchorOffset?: number;
}

const PIN_THRESHOLD_PX = 84;
const TOP_SHADOW_THRESHOLD_PX = 8;

/**
 * SOTA 120Hz-safe scroll physics for streaming AI conversations:
 * - Instantaneous lock-to-bottom synced inside rAF while pinned (zero smooth-scroll queue jitter).
 * - Immediate unpin on deliberate upward wheel OR downward finger drag (touch scroll-up)
 *   so auto-scroll NEVER fights the user on desktop trackpads or mobile touchscreens.
 * - Single rAF-coalesced layout read per scroll frame shared with the reading progress bar.
 */
export function useSmartAutoScroll(
  onScrollMetrics?: (scrollTop: number, scrollHeight: number, clientHeight: number) => void
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);
  const scrolledFromTopRef = useRef(false);
  const showJumpPillRef = useRef(false);
  const hasUnseenRef = useRef(false);
  const resizeGuardUntilRef = useRef(0);
  const scrollRafRef = useRef<number | null>(null);
  const onMetricsRef = useRef(onScrollMetrics);
  onMetricsRef.current = onScrollMetrics;
  const [showJumpPill, setShowJumpPillState] = useState(false);
  const [hasUnseenUpdates, setHasUnseenUpdatesState] = useState(false);
  const [scrolledFromTop, setScrolledFromTop] = useState(false);

  const setShowJumpPill = useCallback((next: boolean) => {
    if (showJumpPillRef.current !== next) {
      showJumpPillRef.current = next;
      setShowJumpPillState(next);
    }
  }, []);

  const setHasUnseenUpdates = useCallback((next: boolean) => {
    if (hasUnseenRef.current !== next) {
      hasUnseenRef.current = next;
      setHasUnseenUpdatesState(next);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (scrollRafRef.current !== null) {
        window.cancelAnimationFrame(scrollRafRef.current);
      }
    };
  }, []);

  const measureDistanceFromBottom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return 0;
    return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
  }, []);

  const onWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    // Immediate intent detection: upward wheel immediately releases auto-scroll lock
    if (e.deltaY < -3 && pinnedRef.current) {
      pinnedRef.current = false;
      setShowJumpPill(true);
    }
  }, []);

  const onTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (t) touchStartYRef.current = t.clientY;
  }, []);

  const onTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    const startY = touchStartYRef.current;
    const t = e.touches[0];
    if (startY === null || !t) return;
    // Dragging finger DOWN scrolls content UP through history -> release bottom pin immediately
    if (t.clientY - startY > 8 && pinnedRef.current) {
      pinnedRef.current = false;
      setShowJumpPill(true);
    }
  }, []);

  const onTouchEnd = useCallback(() => {
    touchStartYRef.current = null;
  }, []);

  const onScroll = useCallback(() => {
    if (scrollRafRef.current !== null) return;
    scrollRafRef.current = window.requestAnimationFrame(() => {
      scrollRafRef.current = null;
      const el = containerRef.current;
      if (!el) return;
      const scrollTop = el.scrollTop;
      const scrollHeight = el.scrollHeight;
      const clientHeight = el.clientHeight;
      onMetricsRef.current?.(scrollTop, scrollHeight, clientHeight);

      const nowScrolledTop = scrollTop > TOP_SHADOW_THRESHOLD_PX;
      if (nowScrolledTop !== scrolledFromTopRef.current) {
        scrolledFromTopRef.current = nowScrolledTop;
        setScrolledFromTop(nowScrolledTop);
      }

      const dist = scrollHeight - scrollTop - clientHeight;
      const scrollingUp = scrollTop < lastScrollTopRef.current - 5;
      lastScrollTopRef.current = scrollTop;

      // Ignore synthetic scroll events triggered while the iOS keyboard or Composer resizes the viewport
      if (performance.now() < resizeGuardUntilRef.current) {
        return;
      }

      if (scrollingUp && dist > 32) {
        pinnedRef.current = false;
        setShowJumpPill(true);
        return;
      }

      if (dist <= PIN_THRESHOLD_PX) {
        pinnedRef.current = true;
        setShowJumpPill(false);
        setHasUnseenUpdates(false);
      } else if (!pinnedRef.current) {
        setShowJumpPill(true);
      }
    });
  }, [setHasUnseenUpdates, setShowJumpPill]);

  /**
   * Keeps the exact visible reading edge anchored when the iOS keyboard or Composer changes
   * the canvas height (prevents content from disappearing behind the keyboard or falsely popping
   * the `Jump to latest` pill).
   */
  const adjustForContainerResize = useCallback((deltaHeight: number) => {
    const el = containerRef.current;
    if (!el || deltaHeight === 0) return;
    resizeGuardUntilRef.current = performance.now() + 260;
    if (pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
    } else {
      el.scrollTop = Math.max(0, el.scrollTop - deltaHeight);
    }
    lastScrollTopRef.current = el.scrollTop;
  }, []);

  /** Snaps synchronously to bottom inside the caller's rAF or layout effect when pinned. */
  const followIfPinned = useCallback((markUnseen = true) => {
    const el = containerRef.current;
    if (!el) return;
    if (pinnedRef.current) {
      el.scrollTop = el.scrollHeight;
      lastScrollTopRef.current = el.scrollTop;
    } else if (markUnseen) {
      setHasUnseenUpdates(true);
    }
  }, []);

  /** Forces an immediate snap (used when opening a session or submitting a prompt). */
  const jumpToBottomInstant = useCallback(() => {
    pinnedRef.current = true;
    setShowJumpPill(false);
    setHasUnseenUpdates(false);
    const el = containerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    lastScrollTopRef.current = el.scrollTop;
    const nowTop = el.scrollTop > TOP_SHADOW_THRESHOLD_PX;
    if (nowTop !== scrolledFromTopRef.current) {
      scrolledFromTopRef.current = nowTop;
      setScrolledFromTop(nowTop);
    }
  }, []);

  /** Smooth user-triggered glide back to the latest turn. */
  const jumpToBottomSmooth = useCallback(() => {
    pinnedRef.current = true;
    setShowJumpPill(false);
    setHasUnseenUpdates(false);
    const el = containerRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, []);

  /**
   * Captures turn-anchored scroll state so switching sessions restores the exact reading
   * line even after `content-visibility: auto` resets estimated heights on remount.
   */
  const getScrollSnapshot = useCallback((): ScrollSnapshot => {
    const el = containerRef.current;
    if (!el) return { scrollTop: 0, pinned: pinnedRef.current };
    let anchorTurnId: string | undefined;
    let anchorOffset: number | undefined;
    if (!pinnedRef.current) {
      const topEdge = el.getBoundingClientRect().top;
      const sections = el.querySelectorAll<HTMLElement>('section[id^="turn-"]');
      for (const sec of sections) {
        const rect = sec.getBoundingClientRect();
        if (rect.bottom > topEdge + 4) {
          anchorTurnId = sec.id;
          anchorOffset = Math.round(rect.top - topEdge);
          break;
        }
      }
    }
    return {
      scrollTop: el.scrollTop,
      pinned: pinnedRef.current,
      anchorTurnId,
      anchorOffset,
    };
  }, []);

  /** Restores a previously saved mid-conversation scroll offset anchored by turn ID. */
  const restoreScrollPosition = useCallback((snapshot: ScrollSnapshot) => {
    pinnedRef.current = false;
    const el = containerRef.current;
    if (!el) return;
    const anchorEl = snapshot.anchorTurnId ? document.getElementById(snapshot.anchorTurnId) : null;
    if (anchorEl && el.contains(anchorEl)) {
      const topEdge = el.getBoundingClientRect().top;
      const delta = anchorEl.getBoundingClientRect().top - topEdge - (snapshot.anchorOffset ?? 0);
      el.scrollTop = Math.max(0, el.scrollTop + delta);
    } else {
      el.scrollTop = snapshot.scrollTop;
    }
    lastScrollTopRef.current = el.scrollTop;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (dist <= PIN_THRESHOLD_PX) {
      pinnedRef.current = true;
      setShowJumpPill(false);
    } else {
      setShowJumpPill(true);
    }
    const nowTop = el.scrollTop > TOP_SHADOW_THRESHOLD_PX;
    if (nowTop !== scrolledFromTopRef.current) {
      scrolledFromTopRef.current = nowTop;
      setScrolledFromTop(nowTop);
    }
  }, []);

  return {
    containerRef,
    showJumpPill,
    hasUnseenUpdates,
    scrolledFromTop,
    onWheel,
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onScroll,
    followIfPinned,
    adjustForContainerResize,
    jumpToBottomInstant,
    jumpToBottomSmooth,
    getScrollSnapshot,
    restoreScrollPosition,
    measureDistanceFromBottom,
  };
}
