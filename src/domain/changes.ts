import { formatINR } from './money';

export interface Change {
  field: string;
  label: string;
  from: string;
  to: string;
}

const LABELS: Record<string, string> = {
  title: 'Title',
  amount: 'Amount',
  date: 'Date',
  time: 'Time',
  categoryId: 'Category',
  paymentMethod: 'Paid with',
  fundingSource: 'Funded from',
  pool: 'Pool',
  liabilityId: 'Debt',
  tripId: 'Trip',
  toPool: 'To pool',
  subcategory: 'Subcategory',
  particular: 'Item',
  description: 'Description',
  notes: 'Notes',
  incomeSource: 'Source',
  salaryMonth: 'Salary month',
  reflection: 'Reflection',
  status: 'Status',
  imageRef: 'Picture',
  imageUrl: 'Picture link',
  splits: 'Split',
  units: 'Units',
};

const WORDS: Record<string, string> = {
  upi: 'UPI', card: 'Debit card', credit_card: 'Credit card', cash: 'Cash', bank: 'Bank', savings: 'Savings', investments: 'Investments',
  current_salary: 'Current salary', previous_savings: 'Previous savings', investment_proceeds: 'Investment proceeds', ipo_proceeds: 'IPO proceeds', gift: 'Gift', other: 'Other',
  worth_it: 'Worth it', regret: 'Regret', neutral: 'Undecided', posted: 'Counted', pending: 'Pending', reserved: 'Reserved', cancelled: 'Cancelled',
};

/** What changed between two versions of a record, in words a person would use. */
export function describeChanges(before: unknown, after: unknown, categoryName: (id: string) => string = (id) => id): Change[] {
  const a = (before ?? {}) as Record<string, unknown>;
  const b = (after ?? {}) as Record<string, unknown>;
  const show = (field: string, v: unknown): string => {
    if (v === undefined || v === null || v === '') return 'empty';
    if (field === 'amount' && typeof v === 'number') return formatINR(v);
    if (field === 'categoryId' && typeof v === 'string') return categoryName(v);
    if (field === 'splits' && Array.isArray(v)) return v.map((s: { categoryId: string; amount: number }) => `${categoryName(s.categoryId)} ${formatINR(s.amount)}`).join(', ');
    if (field === 'imageRef') return 'a picture';
    if (typeof v === 'string') return WORDS[v] ?? v;
    return String(v);
  };
  const out: Change[] = [];
  for (const field of Object.keys(LABELS)) {
    const x = JSON.stringify(a[field] ?? null);
    const y = JSON.stringify(b[field] ?? null);
    if (x !== y) out.push({ field, label: LABELS[field], from: show(field, a[field]), to: show(field, b[field]) });
  }
  return out;
}
