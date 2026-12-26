import { X } from 'lucide-react';
import { useEffect, useRef, type PointerEvent, type ReactNode } from 'react';

interface ModalProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Hide the visible heading (the dialog keeps its accessible name). */
  quietTitle?: boolean;
}

/**
 * A native <dialog>: the browser handles the focus trap, Escape to close and returning focus.
 * Clicking the dimmed area outside also closes it.
 */
export function Modal({ open, title, onClose, children, quietTitle }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ y: number; dy: number } | null>(null);

  // On a phone the sheet can be pulled down by its handle to close it.
  const startDrag = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, dy: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const moveDrag = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const dialog = ref.current;
    if (!d || !dialog) return;
    d.dy = Math.max(0, e.clientY - d.y);
    dialog.style.transform = `translateY(${d.dy}px)`;
  };
  const endDrag = () => {
    const d = drag.current;
    const dialog = ref.current;
    drag.current = null;
    if (!dialog) return;
    dialog.style.transform = '';
    if (d && d.dy > 110) onClose();
  };

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div className="flex max-h-[inherit] flex-col">
          <div
            className="flex cursor-grab touch-none justify-center pb-1 pt-2.5 sm:hidden"
            onPointerDown={startDrag}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            aria-hidden
          >
            <span className="h-1.5 w-11 rounded-full bg-hairline" />
          </div>
          <header className="flex items-center justify-between px-6 pb-2 pt-5">
            <h2 className={quietTitle ? 'sr-only' : 'font-display text-xl'}>{title}</h2>
            <button type="button" onClick={onClose} aria-label="Close" className="ml-auto rounded-full p-1.5 text-mute hover:bg-elevated hover:text-ink">
              <X size={18} />
            </button>
          </header>
          <div className="overflow-y-auto px-6 pb-6">{children}</div>
        </div>
      )}
    </dialog>
  );
}
