import { useCallback, useRef, useState } from 'react';

const PIN_THRESHOLD_PX = 84;

/**
 * SOTA 120fps-safe scroll physics for streaming AI conversations:
 * - Instantaneous lock-to-bottom synced inside rAF while pinned (zero smooth-scroll queue jitter).
 * - Immediate unpin on deliberate upward wheel/touch/scroll so the timeline NEVER fights the user.
 * - Tracks unseen updates while unpinned to display a quiet "New updates" jump pill.
 */
export function useSmartAutoScroll() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const [showJumpPill, setShowJumpPill] = useState(false);
  const [hasUnseenUpdates, setHasUnseenUpdates] = useState(false);

  const measureDistanceFromBottom = useCallback(() => {
    const el = containerRef.current;
    if (!el) return 0;
    return Math.max(0, el.scrollHeight - el.scrollTop - el.clientHeight);
  }, []);

  const onWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    // Immediate intent detection: upward wheel immediately releases auto-scroll lock
    if (e.deltaY < -4 && pinnedRef.current) {
      pinnedRef.current = false;
      setShowJumpPill(true);
    }
  }, []);

  const onScroll = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    const scrollingUp = el.scrollTop < lastScrollTopRef.current - 6;
    lastScrollTopRef.current = el.scrollTop;

    if (scrollingUp && dist > 36) {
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

  return {
    containerRef,
    showJumpPill,
    hasUnseenUpdates,
    onWheel,
    onScroll,
    followIfPinned,
    jumpToBottomInstant,
    jumpToBottomSmooth,
    measureDistanceFromBottom,
  };
}
