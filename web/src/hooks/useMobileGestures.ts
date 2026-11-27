import { useRef } from 'react';
import { triggerNativeHaptic } from '../lib/nativeBridge';

interface DrawerDragState {
  mode: 'opening' | 'closing';
  x: number;
  y: number;
  t: number;
  drawerWidth: number;
  locked: 'x' | 'y' | null;
}

const IOS_SPRING_CURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';

/**
 * Pure 120Hz GPU-composited gesture controller for mobile:
 * 1. Native slide-over Sidebar Drawer (left-edge swipe -> open, right-to-left swipe anywhere -> close).
 *    `<main>` stays mounted and stationary underneath at all times, eliminating all unmount/repaint flashing.
 * 2. Vaul-style drag-to-dismiss mobile Inspector bottom sheet.
 */
export function useMobileGestures({
  isDesktop,
  sidebarOpen,
  onOpenSidebar,
  onCloseSidebar,
  onDismissSheet,
}: {
  isDesktop: boolean;
  sidebarOpen: boolean;
  onOpenSidebar: () => void;
  onCloseSidebar: () => void;
  onDismissSheet: () => void;
}) {
  const drawerRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DrawerDragState | null>(null);

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const sheetBackdropRef = useRef<HTMLDivElement | null>(null);
  const sheetDragRef = useRef<{ y: number; t: number } | null>(null);

  const getDrawerWidth = () => {
    const measured = drawerRef.current?.offsetWidth;
    if (measured && measured > 120) return measured;
    return Math.min(Math.round(window.innerWidth * 0.84), 320);
  };

  const clearInlineStylesAfterSettle = () => {
    window.setTimeout(() => {
      if (dragRef.current) return;
      if (drawerRef.current) {
        drawerRef.current.style.transition = '';
        drawerRef.current.style.transform = '';
      }
      if (scrimRef.current) {
        scrimRef.current.style.transition = '';
        scrimRef.current.style.opacity = '';
      }
    }, 280);
  };

  // Swipe from left edge on workspace -> smoothly slides Sidebar Drawer in from left
  const mainTouchHandlers = {
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      if (isDesktop || sidebarOpen) return;
      const t = e.touches[0];
      if (!t || t.clientX > 44) return;
      dragRef.current = {
        mode: 'opening',
        x: t.clientX,
        y: t.clientY,
        t: performance.now(),
        drawerWidth: getDrawerWidth(),
        locked: null,
      };
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      const st = dragRef.current;
      if (!st || st.mode !== 'opening') return;
      const t = e.touches[0];
      if (!t || !drawerRef.current) return;
      const dx = t.clientX - st.x;
      const dy = t.clientY - st.y;
      if (!st.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        st.locked = Math.abs(dx) > Math.abs(dy) && dx > 0 ? 'x' : 'y';
        if (st.locked === 'x') {
          drawerRef.current.style.transition = 'none';
          if (scrimRef.current) scrimRef.current.style.transition = 'none';
        }
      }
      if (st.locked === 'x') {
        const clamped = Math.max(0, Math.min(dx, st.drawerWidth));
        const progress = clamped / st.drawerWidth;
        drawerRef.current.style.transform = `translate3d(${(clamped - st.drawerWidth).toFixed(1)}px, 0, 0)`;
        if (scrimRef.current) {
          scrimRef.current.style.opacity = progress.toFixed(3);
        }
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      const st = dragRef.current;
      if (!st || st.mode !== 'opening') return;
      dragRef.current = null;
      const drawer = drawerRef.current;
      const scrim = scrimRef.current;
      if (!drawer || st.locked !== 'x') return;

      const t = e.changedTouches[0];
      const dx = t ? t.clientX - st.x : 0;
      const dt = Math.max(1, performance.now() - st.t);
      const velocity = dx / dt;
      const shouldOpen = dx > st.drawerWidth * 0.28 || (dx > 28 && velocity > 0.35);

      drawer.style.transition = `transform 240ms ${IOS_SPRING_CURVE}`;
      if (scrim) scrim.style.transition = `opacity 220ms ${IOS_SPRING_CURVE}`;

      if (shouldOpen) {
        triggerNativeHaptic('light');
        drawer.style.transform = 'translate3d(0px, 0, 0)';
        if (scrim) scrim.style.opacity = '1';
        onOpenSidebar();
      } else {
        drawer.style.transform = `translate3d(-100%, 0, 0)`;
        if (scrim) scrim.style.opacity = '0';
      }
      clearInlineStylesAfterSettle();
    },
  };

  // Swipe right-to-left anywhere on open Sidebar Drawer or scrim -> smoothly dismisses Drawer
  const drawerTouchHandlers = {
    onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
      if (isDesktop || !sidebarOpen) return;
      const t = e.touches[0];
      if (!t) return;
      dragRef.current = {
        mode: 'closing',
        x: t.clientX,
        y: t.clientY,
        t: performance.now(),
        drawerWidth: getDrawerWidth(),
        locked: null,
      };
    },
    onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
      const st = dragRef.current;
      if (!st || st.mode !== 'closing') return;
      const t = e.touches[0];
      if (!t || !drawerRef.current) return;
      const dx = t.clientX - st.x;
      const dy = t.clientY - st.y;
      if (!st.locked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        st.locked = Math.abs(dx) > Math.abs(dy) && dx < 0 ? 'x' : 'y';
        if (st.locked === 'x') {
          drawerRef.current.style.transition = 'none';
          if (scrimRef.current) scrimRef.current.style.transition = 'none';
        }
      }
      if (st.locked === 'x') {
        const clamped = Math.min(0, Math.max(dx, -st.drawerWidth));
        const progress = 1 + clamped / st.drawerWidth;
        drawerRef.current.style.transform = `translate3d(${clamped.toFixed(1)}px, 0, 0)`;
        if (scrimRef.current) {
          scrimRef.current.style.opacity = Math.max(0, progress).toFixed(3);
        }
      }
    },
    onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
      const st = dragRef.current;
      if (!st || st.mode !== 'closing') return;
      dragRef.current = null;
      const drawer = drawerRef.current;
      const scrim = scrimRef.current;
      if (!drawer || st.locked !== 'x') return;

      const t = e.changedTouches[0];
      const dx = t ? t.clientX - st.x : 0;
      const dt = Math.max(1, performance.now() - st.t);
      const velocity = dx / dt;
      const shouldClose = dx < -st.drawerWidth * 0.25 || (dx < -28 && velocity < -0.35);

      drawer.style.transition = `transform 240ms ${IOS_SPRING_CURVE}`;
      if (scrim) scrim.style.transition = `opacity 220ms ${IOS_SPRING_CURVE}`;

      if (shouldClose) {
        triggerNativeHaptic('light');
        drawer.style.transform = 'translate3d(-100%, 0, 0)';
        if (scrim) scrim.style.opacity = '0';
        onCloseSidebar();
      } else {
        drawer.style.transform = 'translate3d(0px, 0, 0)';
        if (scrim) scrim.style.opacity = '1';
      }
      clearInlineStylesAfterSettle();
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
      const offset = dy > 0 ? dy : dy * 0.16;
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
      el.style.transition = `transform 240ms ${IOS_SPRING_CURVE}`;
      if (bd) bd.style.transition = `opacity 220ms ${IOS_SPRING_CURVE}`;
      if (shouldDismiss) {
        el.style.transform = 'translate3d(0, 100%, 0)';
        if (bd) bd.style.opacity = '0';
        window.setTimeout(onDismissSheet, 220);
      } else {
        el.style.transform = 'translate3d(0, 0, 0)';
        if (bd) bd.style.opacity = '1';
      }
    },
  };

  return {
    drawerRef,
    scrimRef,
    sheetRef,
    sheetBackdropRef,
    mainTouchHandlers,
    drawerTouchHandlers,
    sheetHandleTouchHandlers,
  };
}
