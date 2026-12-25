import { create } from 'zustand';
import { useEffect } from 'react';

interface ToastItem {
  id: number;
  message: string;
  action?: { label: string; run: () => void };
}

interface ToastState {
  items: ToastItem[];
  show(message: string, action?: ToastItem['action']): void;
  dismiss(id: number): void;
}

let next = 1;

export const useToasts = create<ToastState>((set) => ({
  items: [],
  show: (message, action) => set((s) => ({ items: [...s.items.slice(-2), { id: next++, message, action }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}));

/** `toast('Saved')` or `toast('Deleted', { label: 'Undo', run })` from anywhere. */
export const toast = (message: string, action?: ToastItem['action']): void => useToasts.getState().show(message, action);

function Item({ item }: { item: ToastItem }) {
  const dismiss = useToasts((s) => s.dismiss);
  useEffect(() => {
    const t = setTimeout(() => dismiss(item.id), item.action ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [item, dismiss]);
  return (
    <div role="status" className="pointer-events-auto flex items-center gap-4 rounded-xl border border-hairline bg-elevated px-4 py-3 text-sm shadow-lift">
      <span>{item.message}</span>
      {item.action && (
        <button
          type="button"
          className="font-semibold text-brand hover:underline"
          onClick={() => {
            item.action?.run();
            dismiss(item.id);
          }}
        >
          {item.action.label}
        </button>
      )}
    </div>
  );
}

export function Toaster() {
  const items = useToasts((s) => s.items);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex flex-col items-center gap-2 px-4 md:bottom-8">
      {items.map((i) => (
        <Item key={i.id} item={i} />
      ))}
    </div>
  );
}
