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

/** Colours keep one meaning everywhere: income green, spending navy, investments blue, transfers violet, anything that needs action orange. */
export const TYPE_LOOK: Record<TxType, { label: string; color: string; sign: '+' | '−' | '' }> = {
  expense: { label: 'Expense', color: '#0F2742', sign: '−' },
  income: { label: 'Income', color: '#10A875', sign: '+' },
  investment_contribution: { label: 'Invested', color: '#1272B8', sign: '' },
  investment_redemption: { label: 'Sold', color: '#1272B8', sign: '+' },
  investment_return: { label: 'Returns', color: '#1272B8', sign: '+' },
  transfer: { label: 'Transfer', color: '#7C6CF2', sign: '' },
  refund: { label: 'Refund', color: '#10A875', sign: '+' },
  liability_create: { label: 'Borrowed', color: '#C95A13', sign: '+' },
  liability_repay: { label: 'Repaid', color: '#C95A13', sign: '−' },
  adjustment: { label: 'Adjustment', color: '#5D6F86', sign: '' },
  opening: { label: 'Opening balance', color: '#5D6F86', sign: '' },
};

export const POOL_NAME: Record<PoolId, string> = { bank: 'Bank', cash: 'Cash', savings: 'Savings', investments: 'Investments' };

export const POOL_COLOR: Record<PoolId, string> = { bank: '#1272B8', cash: '#5D6F86', savings: '#10A875', investments: '#F07820' };

/** Chart colours in the brief's order: blue, green, orange, then supporting tones. */
export const CHART_COLORS = ['#1272B8', '#10A875', '#F07820', '#59B8EA', '#43D39E', '#FFA04D', '#7C6CF2', '#DE6A9A'];

export function cardTitle(tx: Transaction, category: Category | undefined): string {
  return tx.title?.trim() || category?.name || TYPE_LOOK[tx.type].label;
}

export function cardSubtitle(tx: Transaction, category: Category | undefined): string {
  if (tx.type === 'transfer') return `${tx.pool ? POOL_NAME[tx.pool] : '?'} to ${tx.toPool ? POOL_NAME[tx.toPool] : '?'}`;
  if (category) return category.name;
  return TYPE_LOOK[tx.type].label;
}
