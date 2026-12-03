import { X } from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';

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
