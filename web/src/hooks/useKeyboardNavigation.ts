import { useEffect, type RefObject } from 'react';
import type { MainViewKind } from '../components/Sidebar';

export function useKeyboardNavigation({
  activeView,
  hasActiveDetail,
  scrollContainerRef,
  onToggleCommandPalette,
  onOpenNewConversation,
  onToggleDesktopSidebar,
  onToggleSettings,
  onToggleInspector,
  onToggleSessionSearch,
  onNavigateHistory,
  onJumpToBottomSmooth,
}: {
  activeView: MainViewKind;
  hasActiveDetail: boolean;
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  onToggleCommandPalette: () => void;
  onOpenNewConversation: () => void;
  onToggleDesktopSidebar: () => void;
  onToggleSettings: () => void;
  onToggleInspector: () => void;
  onToggleSessionSearch?: () => void;
  onNavigateHistory: (delta: -1 | 1) => void;
  onJumpToBottomSmooth: () => void;
}) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      const modalOpen = Boolean(document.querySelector('dialog[open]'));
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable);

      if (!modalOpen && !inEditable && !e.ctrlKey && !e.metaKey && !e.altKey && e.key === '/') {
        const composerTa = document.querySelector<HTMLTextAreaElement>('main textarea');
        if (composerTa) {
          e.preventDefault();
          composerTa.focus();
        }
        return;
      }

      if (!modalOpen && !inEditable && e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onNavigateHistory(-1);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          onNavigateHistory(1);
          return;
        }
        if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && activeView === 'session') {
          const scroller = scrollContainerRef.current;
          if (!scroller) return;
          const nodes = Array.from(scroller.querySelectorAll<HTMLElement>('section[id^="turn-"]'));
          if (nodes.length === 0) return;
          e.preventDefault();
          const curTop = scroller.getBoundingClientRect().top + 32;
          if (e.key === 'ArrowUp') {
            for (let i = nodes.length - 1; i >= 0; i -= 1) {
              if (nodes[i].getBoundingClientRect().top < curTop - 12) {
                nodes[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
            }
            scroller.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            for (let i = 0; i < nodes.length; i += 1) {
              if (nodes[i].getBoundingClientRect().top > curTop + 12) {
                nodes[i].scrollIntoView({ behavior: 'smooth', block: 'start' });
                return;
              }
            }
            onJumpToBottomSmooth();
          }
          return;
        }
      }

      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
      } else if (modalOpen) {
        return;
      } else if (key === 'f' && activeView === 'session' && hasActiveDetail && onToggleSessionSearch) {
        e.preventDefault();
        onToggleSessionSearch();
      } else if (key === 'n') {
        e.preventDefault();
        onOpenNewConversation();
      } else if (key === 'b') {
        e.preventDefault();
        onToggleDesktopSidebar();
      } else if (key === ',') {
        e.preventDefault();
        onToggleSettings();
      } else if (key === '.' && activeView === 'session' && hasActiveDetail) {
        e.preventDefault();
        onToggleInspector();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    hasActiveDetail,
    scrollContainerRef,
    onToggleCommandPalette,
    onOpenNewConversation,
    onToggleDesktopSidebar,
    onToggleSettings,
    onToggleInspector,
    onToggleSessionSearch,
    onNavigateHistory,
    onJumpToBottomSmooth,
  ]);
}
