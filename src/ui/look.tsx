import {
  Banknote,
  Briefcase,
  Building2,
  Bus,
  CircleQuestionMark,
  Clapperboard,
  Coins,
  Dumbbell,
  Gift,
  GraduationCap,
  HeartPulse,
  House,
  Landmark,
  Pizza,
  Plane,
  Receipt,
  Rocket,
  Shapes,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  TrendingUp,
  Undo2,
  Utensils,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Category, PoolId, Transaction, TxType } from '../domain/types';

const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils,
  pizza: Pizza,
  basket: ShoppingBasket,
  heart: HeartPulse,
  dumbbell: Dumbbell,
  bus: Bus,
  bag: ShoppingBag,
  film: Clapperboard,
  graduation: GraduationCap,
  receipt: Receipt,
  sparkles: Sparkles,
  plane: Plane,
  shapes: Shapes,
  help: CircleQuestionMark,
  wallet: Wallet,
  briefcase: Briefcase,
  building: Building2,
  trend: TrendingUp,
  rocket: Rocket,
  landmark: Landmark,
  coins: Coins,
  gift: Gift,
  house: House,
  undo: Undo2,
};

/** The icon names a category can use. */
export const ICON_KEYS = Object.keys(ICONS);

export const iconFor = (key: string | undefined): LucideIcon => (key && ICONS[key]) || Banknote;

/** Colours keep one meaning everywhere: income emerald, investments gold, transfers violet, debts amber. */
export const TYPE_LOOK: Record<TxType, { label: string; color: string; sign: '+' | '−' | '' }> = {
  expense: { label: 'Expense', color: '#F4F1EA', sign: '−' },
  income: { label: 'Income', color: '#35C98A', sign: '+' },
  investment_contribution: { label: 'Invested', color: '#D6B56D', sign: '' },
  investment_redemption: { label: 'Sold', color: '#D6B56D', sign: '+' },
  investment_return: { label: 'Returns', color: '#D6B56D', sign: '+' },
  transfer: { label: 'Transfer', color: '#8B7CF6', sign: '' },
  refund: { label: 'Refund', color: '#35C98A', sign: '+' },
  liability_create: { label: 'Borrowed', color: '#D9A25E', sign: '+' },
  liability_repay: { label: 'Repaid', color: '#D9A25E', sign: '−' },
  adjustment: { label: 'Adjustment', color: '#9AA3AE', sign: '' },
  opening: { label: 'Opening balance', color: '#9AA3AE', sign: '' },
};

export const POOL_NAME: Record<PoolId, string> = { bank: 'Bank', cash: 'Cash', savings: 'Savings', investments: 'Investments' };

export const POOL_COLOR: Record<PoolId, string> = { bank: '#F4F1EA', cash: '#9AA3AE', savings: '#35C98A', investments: '#D6B56D' };

export function cardTitle(tx: Transaction, category: Category | undefined): string {
  return tx.title?.trim() || category?.name || TYPE_LOOK[tx.type].label;
}

export function cardSubtitle(tx: Transaction, category: Category | undefined): string {
  if (tx.type === 'transfer') return `${tx.pool ? POOL_NAME[tx.pool] : '?'} to ${tx.toPool ? POOL_NAME[tx.toPool] : '?'}`;
  if (category) return category.name;
  return TYPE_LOOK[tx.type].label;
}
