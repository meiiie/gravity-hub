import { useRef } from 'react';
import { triggerNativeHaptic } from '../lib/nativeBridge';

interface EdgeSwipeState {
  x: number;
  y: number;
  t: number;
  locked: 'x' | 'y' | null;
}

/**
 * Pure 120Hz GPU-ref gesture controller for:
 * 1. Native iOS-style parallax edge swipe-back (`translate3d` + live inbox underlay + scrim).
 * 2. Vaul-style drag-to-dismiss mobile bottom sheet with progressive backdrop opacity fade.
 * Runs entirely on DOM refs with zero React re-renders per frame.
 */
export function useMobileGestures({
  isDesktop,
  onNavigateBackToInbox,
  onDismissSheet,
}: {
  isDesktop: boolean;
  onNavigateBackToInbox: () => void;
  onDismissSheet: () => void;
}) {
  const mainRef = useRef<HTMLElement | null>(null);
  const mobileUnderlayRef = useRef<HTMLDivElement | null>(null);
  const mobileScrimRef = useRef<HTMLDivElement | null>(null);
  const edgeSwipeRef = useRef<EdgeSwipeState | null>(null);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const sheetBackdropRef = useRef<HTMLDivElement | null>(null);
  const sheetDragRef = useRef<{ y: number; t: number } | null>(null);

  const mainTouchHandlers = {
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      if (isDesktop) return;
      const t = e.touches[0];
      if (!t || t.clientX > 32) return;
      edgeSwipeRef.current = { x: t.clientX, y: t.clientY, t: performance.now(), locked: null };
      if (mainRef.current) mainRef.current.style.transition = 'none';
      if (mobileUnderlayRef.current) {
        mobileUnderlayRef.current.style.transition = 'none';
        mobileUnderlayRef.current.style.visibility = 'visible';
      }
      if (mobileScrimRef.current) mobileScrimRef.current.style.transition = 'none';
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      const st = edgeSwipeRef.current;
      const t = e.touches[0];
      if (!st || !t || !mainRef.current) return;
      const dx = t.clientX - st.x;
      const dy = t.clientY - st.y;
      if (!st.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        st.locked = Math.abs(dx) > Math.abs(dy) && dx > 0 ? 'x' : 'y';
      }
      if (st.locked === 'x' && dx > 0) {
        const w = Math.max(1, window.innerWidth);
        const clamped = Math.min(dx, w);
        const progress = clamped / w;
        mainRef.current.style.transform = `translate3d(${clamped}px, 0, 0)`;
        mainRef.current.style.boxShadow = '-12px 0 36px rgba(0, 0, 0, 0.48)';
        if (mobileUnderlayRef.current) {
          mobileUnderlayRef.current.style.transform = `translate3d(${(-22 * (1 - progress)).toFixed(2)}%, 0, 0)`;
        }
        if (mobileScrimRef.current) {
          mobileScrimRef.current.style.opacity = `${(0.45 * (1 - progress)).toFixed(3)}`;
        }
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      const st = edgeSwipeRef.current;
      edgeSwipeRef.current = null;
      const el = mainRef.current;
      const underlay = mobileUnderlayRef.current;
      const scrim = mobileScrimRef.current;
      if (!st || !el) return;
      const t = e.changedTouches[0];
      const dx = t ? t.clientX - st.x : 0;
      const dt = Math.max(1, performance.now() - st.t);
      const velocity = dx / dt;
      const shouldBack = st.locked === 'x' && (dx > 84 || (dx > 36 && velocity > 0.45));
      el.style.transition = 'transform 220ms var(--ease-out-expo)';
      if (underlay) underlay.style.transition = 'transform 220ms var(--ease-out-expo)';
      if (scrim) scrim.style.transition = 'opacity 220ms var(--ease-out-expo)';
      if (shouldBack) {
        triggerNativeHaptic('light');
        el.style.transform = `translate3d(${window.innerWidth}px, 0, 0)`;
        if (underlay) underlay.style.transform = 'translate3d(0%, 0, 0)';
        if (scrim) scrim.style.opacity = '0';
        window.setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.boxShadow = '';
          if (underlay) {
            underlay.style.transition = '';
            underlay.style.transform = '';
            underlay.style.visibility = '';
          }
          if (scrim) {
            scrim.style.transition = '';
            scrim.style.opacity = '';
          }
          onNavigateBackToInbox();
        }, 200);
      } else {
        el.style.transform = 'translate3d(0, 0, 0)';
        if (underlay) underlay.style.transform = 'translate3d(-22%, 0, 0)';
        if (scrim) scrim.style.opacity = '0.45';
        window.setTimeout(() => {
          el.style.transition = '';
          el.style.transform = '';
          el.style.boxShadow = '';
          if (underlay) {
            underlay.style.transition = '';
            underlay.style.visibility = 'hidden';
          }
          if (scrim) scrim.style.transition = '';
        }, 220);
      }
    },
  };

  const sheetHandleTouchHandlers = {
    onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
      const t = e.touches[0];
      if (!t || !sheetRef.current) return;
      sheetDragRef.current = { y: t.clientY, t: performance.now() };
      sheetRef.current.style.transition = 'none';
      if (sheetBackdropRef.current) sheetBackdropRef.current.style.transition = 'none';
    },
    onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => {
      const st = sheetDragRef.current;
      const t = e.touches[0];
      if (!st || !t || !sheetRef.current) return;
      const dy = t.clientY - st.y;
      const offset = dy > 0 ? dy : dy * 0.18;
      sheetRef.current.style.transform = `translate3d(0, ${offset}px, 0)`;
      if (sheetBackdropRef.current && dy > 0) {
        const h = Math.max(240, sheetRef.current.offsetHeight || 480);
        sheetBackdropRef.current.style.opacity = Math.max(0.15, 1 - dy / h).toFixed(3);
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLDivElement>) => {
      const st = sheetDragRef.current;
      sheetDragRef.current = null;
      const el = sheetRef.current;
      const bd = sheetBackdropRef.current;
      if (!st || !el) return;
      const t = e.changedTouches[0];
      const dy = t ? t.clientY - st.y : 0;
      const dt = Math.max(1, performance.now() - st.t);
      const shouldDismiss = dy > 88 || (dy > 32 && dy / dt > 0.45);
      el.style.transition = 'transform 220ms var(--ease-out-expo)';
      if (bd) bd.style.transition = 'opacity 220ms var(--ease-out-expo)';
      if (shouldDismiss) {
        el.style.transform = 'translate3d(0, 100%, 0)';
        if (bd) bd.style.opacity = '0';
        window.setTimeout(onDismissSheet, 200);
      } else {
        el.style.transform = 'translate3d(0, 0, 0)';
        if (bd) bd.style.opacity = '1';
      }
    },
  };

  return {
    mainRef,
    mobileUnderlayRef,
    mobileScrimRef,
    sheetRef,
    sheetBackdropRef,
    mainTouchHandlers,
    sheetHandleTouchHandlers,
  };
}
