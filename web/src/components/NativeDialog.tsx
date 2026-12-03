import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';

/**
 * Native HTML `<dialog>` top-layer modal built to Google Modern Web Guidance:
 * - Opens via `showModal()` (native top layer, automatic inert document, Esc + mobile back gesture, focus return)
 * - Uses `closedby="any"` with pointerdown/pointerup outside-rect fallback where `closedBy` is unsupported (Safari)
 * - No redundant `role="dialog"`, `aria-modal`, or manual focus-trap hacks
 */
export function NativeDialog({
  open,
  onClose,
  ariaLabel,
  align = 'bottom-sheet',
  panelClassName,
  panelStyle,
  dataAttrs,
  children,
}: {
  open: boolean;
  onClose: () => void;
  ariaLabel: string;
  align?: 'bottom-sheet' | 'top' | 'center';
  panelClassName: string;
  panelStyle?: CSSProperties;
  dataAttrs?: Record<string, string | undefined>;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Ignore if already open in edge HMR/StrictMode race
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onCloseRef.current();
    };
    dialog.addEventListener('close', handleClose);

    // Safari / older-browser fallback for light-dismiss when native `closedby="any"` is unavailable.
    // Requires both pointerdown AND pointerup outside dialog rect so dragging text onto backdrop never closes.
    const supportsClosedBy =
      typeof HTMLDialogElement !== 'undefined' && 'closedBy' in HTMLDialogElement.prototype;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e) && dialog.open) {
        dialog.close();
      }
      pressedOutside = false;
    };

    if (!supportsClosedBy) {
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      if (!supportsClosedBy) {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      }
    };
  }, [open]);

  if (!open) return null;

  const alignClass =
    align === 'top'
      ? 'gh-native-dialog-top'
      : align === 'center'
        ? 'gh-native-dialog-center'
        : 'gh-native-dialog-sheet';

  return (
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel}
      style={panelStyle}
      className={`gh-native-dialog ${alignClass} ${panelClassName}`}
      {...({ closedby: 'any' } as Record<string, unknown>)}
      {...dataAttrs}
    >
      {children}
    </dialog>
  );
}
