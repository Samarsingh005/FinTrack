import type { Category } from './types';

export const UNCATEGORISED_ID = 'cat_uncategorised';
export const SALARY_CATEGORY_ID = 'inc_salary';
export const SUBSCRIPTION_CATEGORY_ID = 'cat_subscription';
export const PACKED_FOOD_CATEGORY_ID = 'cat_packed_food';

type Seed = Pick<Category, 'id' | 'name' | 'kind' | 'color' | 'icon'> & { subs?: string[] };

/**
 * The colour of each category is its deeper tone; cards and charts derive a lighter partner from it
 * (see `categoryTones`), so every category gets a tonal gradient instead of a flat fill.
 */
export const DEFAULT_EXPENSE_CATEGORIES: Seed[] = [
  { id: 'cat_food', name: 'Food & Drinks', kind: 'expense', color: '#F59A5B', icon: 'utensils', subs: ['Burgers', 'Frankies', 'Pizza', 'Meals', 'Snacks', 'Coffee & tea', 'Beverages', 'Desserts'] },
  { id: PACKED_FOOD_CATEGORY_ID, name: 'Packed Food', kind: 'expense', color: '#EDB92E', icon: 'pizza', subs: ['Chips', 'Chocolates', 'Biscuits', 'Noodles', 'Ready to eat', 'Drinks'] },
  { id: 'cat_grocery', name: 'Grocery', kind: 'expense', color: '#3FBF8F', icon: 'basket', subs: ['Vegetables', 'Fruit', 'Dairy', 'Staples', 'Household'] },
  { id: 'cat_transport', name: 'Transport', kind: 'expense', color: '#2FAEE0', icon: 'bus', subs: ['Metro', 'Auto & cab', 'Fuel', 'Bus', 'Train'] },
  { id: 'cat_sports', name: 'Sports', kind: 'expense', color: '#7C80F0', icon: 'dumbbell', subs: ['Court booking', 'Gear', 'Gym', 'Coaching'] },
  { id: 'cat_health', name: 'Health', kind: 'expense', color: '#F0766B', icon: 'heart', subs: ['Medicines', 'Doctor', 'Tests', 'Supplements'] },
  { id: SUBSCRIPTION_CATEGORY_ID, name: 'Subscription', kind: 'expense', color: '#9B7FE6', icon: 'receipt', subs: ['Streaming', 'Music', 'Apps', 'Cloud storage', 'News'] },
  { id: 'cat_shopping', name: 'Shopping', kind: 'expense', color: '#DE6A9A', icon: 'bag', subs: ['Clothing', 'Footwear', 'Electronics', 'Home', 'Gifts'] },
  { id: 'cat_entertainment', name: 'Entertainment', kind: 'expense', color: '#C46FD6', icon: 'film', subs: ['Cinema', 'Games', 'Events'] },
  { id: 'cat_education', name: 'Education', kind: 'expense', color: '#4F7FD1', icon: 'graduation', subs: ['Courses', 'Books', 'Exams'] },
  { id: 'cat_bills', name: 'Bills', kind: 'expense', color: '#B79B5E', icon: 'receipt', subs: ['Electricity', 'Internet', 'Phone', 'Water', 'Rent'] },
  { id: 'cat_personal_care', name: 'Personal care', kind: 'expense', color: '#3DB2A6', icon: 'sparkles', subs: ['Haircut', 'Skincare', 'Salon'] },
  { id: 'cat_travel', name: 'Travel', kind: 'expense', color: '#2DAFC0', icon: 'plane', subs: ['Tickets', 'Stay', 'Food on trips'] },
  { id: 'cat_misc', name: 'Other', kind: 'expense', color: '#8A9AB0', icon: 'shapes' },
  { id: UNCATEGORISED_ID, name: 'Uncategorised', kind: 'expense', color: '#A3B0C2', icon: 'help' },
];

export const DEFAULT_INCOME_CATEGORIES: Seed[] = [
  { id: SALARY_CATEGORY_ID, name: 'Salary', kind: 'income', color: '#10A875', icon: 'wallet' },
  { id: 'inc_freelance', name: 'Freelancing', kind: 'income', color: '#2FBF92', icon: 'briefcase' },
  { id: 'inc_business', name: 'Business income', kind: 'income', color: '#3DB5A6', icon: 'building' },
  { id: 'inc_investment_returns', name: 'Investment returns', kind: 'income', color: '#2FAEE0', icon: 'trend' },
  { id: 'inc_ipo_profits', name: 'IPO profits', kind: 'income', color: '#F59A5B', icon: 'rocket' },
  { id: 'inc_interest', name: 'Bank interest', kind: 'income', color: '#5BBF9A', icon: 'landmark' },
  { id: 'inc_cashback', name: 'Cashback and rewards', kind: 'income', color: '#6FC9A0', icon: 'coins' },
  { id: 'inc_gifts', name: 'Gifts received', kind: 'income', color: '#7FD3B0', icon: 'gift' },
  { id: 'inc_rental', name: 'Rental income', kind: 'income', color: '#4FBF9A', icon: 'house' },
  { id: 'inc_refunds', name: 'Refunds', kind: 'income', color: '#6BC7B0', icon: 'undo' },
  { id: 'inc_other', name: 'Other income', kind: 'income', color: '#8A9AB0', icon: 'shapes' },
];

export const DEFAULT_CATEGORIES: Seed[] = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];

/** Names the app used before the redesign; an unedited one is renamed, an edited one is left alone. */
export const RENAMED_DEFAULTS: Record<string, { from: string; to: string }> = {
  cat_food: { from: 'Food', to: 'Food & Drinks' },
  cat_misc: { from: 'Miscellaneous', to: 'Other' },
};

/** Mix a hex colour with white. `amount` 0 keeps the colour, 1 is white. */
export function tint(hex: string, amount: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const ch = (shift: number) => {
    const c = (n >> shift) & 255;
    return Math.round(c + (255 - c) * amount)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

/** The light and deeper tones a category card uses, plus a legible ink for text on the light tone. */
export function categoryTones(color: string): { light: string; deep: string; wash: string; gradient: string } {
  const light = tint(color, 0.8);
  const deep = tint(color, 0.35);
  return { light, deep, wash: tint(color, 0.9), gradient: `linear-gradient(135deg, ${light} 0%, ${deep} 100%)` };
}

/** What a set of categories is missing or still calls by its old name: the changes to apply on open. */
export function categoryUpgrades(existing: Category[]): { add: Seed[]; rename: { id: string; name: string }[]; subs: { id: string; subs: string[] }[] } {
  const byId = new Map(existing.map((c) => [c.id, c]));
  const add: Seed[] = [];
  const rename: { id: string; name: string }[] = [];
  const subs: { id: string; subs: string[] }[] = [];
  for (const seed of DEFAULT_CATEGORIES) {
    const have = byId.get(seed.id);
    if (!have) {
      add.push(seed);
      continue;
    }
    const renamed = RENAMED_DEFAULTS[seed.id];
    if (renamed && have.name === renamed.from) rename.push({ id: seed.id, name: renamed.to });
    if (seed.subs && have.subs === undefined) subs.push({ id: seed.id, subs: seed.subs });
  }
  return { add, rename, subs };
}

// ---- Stickers ----------------------------------------------------------------------------------

const EMOJI_BY_ID: Record<string, string> = {
  cat_food: '🍔',
  cat_packed_food: '🍫',
  cat_grocery: '🛒',
  cat_transport: '🚇',
  cat_sports: '🏸',
  cat_health: '💊',
  cat_subscription: '📺',
  cat_shopping: '🛍️',
  cat_entertainment: '🎬',
  cat_education: '🎓',
  cat_bills: '🧾',
  cat_personal_care: '💅',
  cat_travel: '✈️',
  cat_misc: '✨',
  cat_uncategorised: '❔',
  inc_salary: '💼',
  inc_freelance: '💻',
  inc_business: '🏢',
  inc_investment_returns: '📈',
  inc_ipo_profits: '🚀',
  inc_interest: '🏦',
  inc_cashback: '🪙',
  inc_gifts: '🎁',
  inc_rental: '🏠',
  inc_refunds: '↩️',
  inc_other: '✨',
};

const EMOJI_BY_ICON: Record<string, string> = {
  utensils: '🍽️', pizza: '🍕', basket: '🛒', heart: '💊', dumbbell: '🏋️', bus: '🚌', bag: '🛍️', film: '🎬', graduation: '🎓',
  receipt: '🧾', sparkles: '✨', plane: '✈️', shapes: '✨', wallet: '👛', briefcase: '💼', building: '🏢', trend: '📈', rocket: '🚀',
  landmark: '🏦', coins: '🪙', gift: '🎁', house: '🏠', undo: '↩️',
};

/** A friendly emoji for a category: its own, else one matching its icon, else a sparkle. */
export function categoryEmoji(category: { id: string; icon?: string } | undefined): string {
  if (!category) return '✨';
  return EMOJI_BY_ID[category.id] ?? (category.icon ? EMOJI_BY_ICON[category.icon] : undefined) ?? '✨';
}
