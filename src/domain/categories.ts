import type { Category } from './types';

export const UNCATEGORISED_ID = 'cat_uncategorised';
export const SALARY_CATEGORY_ID = 'inc_salary';

type Seed = Pick<Category, 'id' | 'name' | 'kind' | 'color' | 'icon'>;

export const DEFAULT_EXPENSE_CATEGORIES: Seed[] = [
  { id: 'cat_food', name: 'Food', kind: 'expense', color: '#D99A5B', icon: 'utensils' },
  { id: 'cat_junk_food', name: 'Junk food', kind: 'expense', color: '#CF7F6B', icon: 'pizza' },
  { id: 'cat_grocery', name: 'Grocery', kind: 'expense', color: '#7FB77E', icon: 'basket' },
  { id: 'cat_health', name: 'Health', kind: 'expense', color: '#6FB5B0', icon: 'heart' },
  { id: 'cat_sports', name: 'Sports', kind: 'expense', color: '#5E9BD6', icon: 'dumbbell' },
  { id: 'cat_transport', name: 'Transport', kind: 'expense', color: '#8E9AA8', icon: 'bus' },
  { id: 'cat_shopping', name: 'Shopping', kind: 'expense', color: '#B78AC9', icon: 'bag' },
  { id: 'cat_entertainment', name: 'Entertainment', kind: 'expense', color: '#D87FA6', icon: 'film' },
  { id: 'cat_education', name: 'Education', kind: 'expense', color: '#7D8FE0', icon: 'graduation' },
  { id: 'cat_bills', name: 'Bills', kind: 'expense', color: '#A89B7B', icon: 'receipt' },
  { id: 'cat_personal_care', name: 'Personal care', kind: 'expense', color: '#C9A0B8', icon: 'sparkles' },
  { id: 'cat_travel', name: 'Travel', kind: 'expense', color: '#58B5C9', icon: 'plane' },
  { id: 'cat_misc', name: 'Miscellaneous', kind: 'expense', color: '#9AA3AE', icon: 'shapes' },
  { id: UNCATEGORISED_ID, name: 'Uncategorised', kind: 'expense', color: '#6B7480', icon: 'help' },
];

export const DEFAULT_INCOME_CATEGORIES: Seed[] = [
  { id: SALARY_CATEGORY_ID, name: 'Salary', kind: 'income', color: '#35C98A', icon: 'wallet' },
  { id: 'inc_freelance', name: 'Freelancing', kind: 'income', color: '#4FD1A5', icon: 'briefcase' },
  { id: 'inc_business', name: 'Business income', kind: 'income', color: '#5BC7B4', icon: 'building' },
  { id: 'inc_investment_returns', name: 'Investment returns', kind: 'income', color: '#D6B56D', icon: 'trend' },
  { id: 'inc_ipo_profits', name: 'IPO profits', kind: 'income', color: '#E0C27F', icon: 'rocket' },
  { id: 'inc_interest', name: 'Bank interest', kind: 'income', color: '#7FBF9E', icon: 'landmark' },
  { id: 'inc_cashback', name: 'Cashback and rewards', kind: 'income', color: '#8FCFA0', icon: 'coins' },
  { id: 'inc_gifts', name: 'Gifts received', kind: 'income', color: '#9ED6B4', icon: 'gift' },
  { id: 'inc_rental', name: 'Rental income', kind: 'income', color: '#6FC7A0', icon: 'house' },
  { id: 'inc_refunds', name: 'Refunds', kind: 'income', color: '#86C9B0', icon: 'undo' },
  { id: 'inc_other', name: 'Other income', kind: 'income', color: '#9AA3AE', icon: 'shapes' },
];

export const DEFAULT_CATEGORIES: Seed[] = [...DEFAULT_EXPENSE_CATEGORIES, ...DEFAULT_INCOME_CATEGORIES];
