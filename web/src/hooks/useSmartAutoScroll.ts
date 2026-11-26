import { useCallback, useRef, useState } from 'react';

const PIN_THRESHOLD_PX = 84;
const TOP_SHADOW_THRESHOLD_PX = 8;

/**
 * SOTA 120Hz-safe scroll physics for streaming AI conversations:
 * - Instantaneous lock-to-bottom synced inside rAF while pinned (zero smooth-scroll queue jitter).
 * - Immediate unpin on deliberate upward wheel OR downward finger drag (touch scroll-up)
 *   so auto-scroll NEVER fights the user on desktop trackpads or mobile touchscreens.
 * - Tracks top-scrolled elevation state for frosted header hairlines and unseen live updates.
 */
export function useSmartAutoScroll() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);
  const scrolledFromTopRef = useRef(false);
  const [showJumpPill, setShowJumpPill] = useState(false);
  const [hasUnseenUpdates, setHasUnseenUpdates] = useState(false);
  const [scrolledFromTop, setScrolledFromTop] = useState(false);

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
    const el = containerRef.current;
    if (!el) return;
    const nowScrolledTop = el.scrollTop > TOP_SHADOW_THRESHOLD_PX;
    if (nowScrolledTop !== scrolledFromTopRef.current) {
      scrolledFromTopRef.current = nowScrolledTop;
      setScrolledFromTop(nowScrolledTop);
    }

    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const scrollingUp = el.scrollTop < lastScrollTopRef.current - 5;
    lastScrollTopRef.current = el.scrollTop;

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

  /** Captures exact scroll state so switching sessions preserves mid-history reading depth. */
  const getScrollSnapshot = useCallback(() => {
    const el = containerRef.current;
    return {
      scrollTop: el ? el.scrollTop : 0,
      pinned: pinnedRef.current,
    };
  }, []);

  /** Restores a previously saved mid-conversation scroll offset without jumping to bottom. */
  const restoreScrollPosition = useCallback((scrollTop: number) => {
    pinnedRef.current = false;
    const el = containerRef.current;
    if (!el) return;
    el.scrollTop = scrollTop;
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
    jumpToBottomInstant,
    jumpToBottomSmooth,
    getScrollSnapshot,
    restoreScrollPosition,
    measureDistanceFromBottom,
  };
}
