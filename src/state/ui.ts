import { create } from 'zustand';
import type { TransactionDraft } from '../domain/transactions';
import type { TxType } from '../domain/types';

/**
 * Which global dialog is open. Any screen can ask for the entry form, a record's detail card or the
 * refund dialog without owning them, so every part of the app behaves the same way.
 */
export interface FormRequest {
  /** Start on this type (the person can still change it for a new entry). */
  type?: TxType;
  /** Prefilled but not yet saved, e.g. a duplicate. */
  draft?: TransactionDraft;
  /** Editing an existing record. */
  editId?: string;
}

interface UiState {
  form: FormRequest | null;
  detailId: string | null;
  tripId: string | null;
  refundExpenseId: string | null;
  openForm(request?: FormRequest): void;
  closeForm(): void;
  openDetail(id: string): void;
  closeDetail(): void;
  openTrip(id: string): void;
  closeTrip(): void;
  openRefund(expenseId: string): void;
  closeRefund(): void;
}

export const useUi = create<UiState>((set) => ({
  form: null,
  detailId: null,
  tripId: null,
  refundExpenseId: null,
  openForm: (request = {}) => set({ form: request }),
  closeForm: () => set({ form: null }),
  openDetail: (id) => set({ detailId: id }),
  closeDetail: () => set({ detailId: null }),
  openTrip: (id) => set({ tripId: id }),
  closeTrip: () => set({ tripId: null }),
  openRefund: (expenseId) => set({ refundExpenseId: expenseId }),
  closeRefund: () => set({ refundExpenseId: null }),
}));
