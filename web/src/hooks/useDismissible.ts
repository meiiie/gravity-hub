import { useEffect, type RefObject } from 'react';

/**
 * Shared click-outside & Escape-key dismissal hook for popovers and dropdown menus.
 * Replaces duplicated `document.addEventListener` boilerplate across interactive surfaces.
 */
export function useDismissible(
  open: boolean,
  onClose: () => void,
  ref?: RefObject<HTMLElement | null>,
  extraRef?: RefObject<HTMLElement | null>
): void {
  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inMain = ref?.current?.contains(target) ?? false;
      const inExtra = extraRef?.current?.contains(target) ?? false;
      if (ref?.current && !inMain && !inExtra) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    if (ref) {
      document.addEventListener('mousedown', onMouseDown);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      if (ref) {
        document.removeEventListener('mousedown', onMouseDown);
      }
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose, ref, extraRef]);
}
