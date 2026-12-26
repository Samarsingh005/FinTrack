import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChartColumn,
  Ellipsis,
  LayoutGrid,
  List,
  PiggyBank,
  HandCoins,
  Plus,
  Repeat,
  Rocket,
  Scale,
  Settings,
  Target,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { useApp } from '../state';
import { useUi } from '../state/ui';
import { AccessDialog } from './AccessDialog';
import { Housekeeping } from './Housekeeping';
import { Logo } from './Logo';
import { Modal } from './Modal';
import { NotificationBell } from './NotificationBell';
import { RefundHost } from './RefundDialog';
import { OfflineBanner, SampleChip, SyncChip, UpdatePrompt } from './StatusBits';
import { Toaster } from './Toast';
import { TxDetailHost } from './TxDetail';
import { TxFormHost } from './TxForm';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}

const GROUPS: { name: string; items: NavItem[] }[] = [
  {
    name: 'Everyday',
    items: [
      { to: '/', label: 'Home', icon: LayoutGrid },
      { to: '/expenses', label: 'Expenses', icon: ArrowUpRight },
      { to: '/income', label: 'Income', icon: ArrowDownLeft },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
      { to: '/activity', label: 'All activity', icon: List },
    ],
  },
  {
    name: 'IPOs and plans',
    items: [
      { to: '/ipo', label: 'IPOs', icon: Rocket },
      { to: '/reports', label: 'Reports', icon: ChartColumn },
    ],
  },
  {
    name: 'Money',
    items: [
      { to: '/pools', label: 'Pools', icon: Wallet },
      { to: '/budgets', label: 'Budgets', icon: PiggyBank },
      { to: '/debts', label: 'Debts', icon: HandCoins },
      { to: '/net-worth', label: 'Net worth', icon: Scale },
      { to: '/investments', label: 'Investments', icon: TrendingUp },
    ],
  },
  {
    name: 'Plan ahead',
    items: [
      { to: '/planner', label: 'Planner', icon: Target },
      { to: '/recurring', label: 'Repeating', icon: Repeat },
    ],
  },
];

// Three tabs, the + button, then three more: the + sits exactly in the middle of the bar.
const BOTTOM_LEFT: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutGrid },
  { to: '/expenses', label: 'Spend', icon: ArrowUpRight },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
];
const BOTTOM_RIGHT: NavItem[] = [
  { to: '/ipo', label: 'IPOs', icon: Rocket },
  { to: '/pools', label: 'Pools', icon: Wallet },
];
const BOTTOM = [...BOTTOM_LEFT, ...BOTTOM_RIGHT];

const linkBase = 'flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors';

export function Shell({ children }: { children: ReactNode }) {
  const mode = useApp((s) => s.mode);
  const openForm = useUi((s) => s.openForm);
  const [accessOpen, setAccessOpen] = useState(false);
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  const inMore = !BOTTOM.some((b) => (b.to === '/' ? pathname === '/' : pathname.startsWith(b.to)));

  // In Real mode the mark does nothing; in Dummy mode it quietly opens the profile switcher.
  const logo = (
    <button type="button" aria-label="Switch profile" onClick={() => mode === 'dummy' && setAccessOpen(true)} className="grid place-items-center rounded-xl p-1.5">
      <Logo />
    </button>
  );

  const chip = mode === 'real' ? <SyncChip /> : <SampleChip />;
  const tab = (i: NavItem) => (
    <li key={i.to}>
      <NavLink to={i.to} end={i.to === '/'} className={({ isActive }) => `flex h-full flex-col items-center justify-start gap-1 py-2.5 text-[10.5px] font-medium ${isActive ? 'text-white' : 'text-blue-300'}`}>
        {({ isActive }) => (
          <>
            <i.icon size={19} strokeWidth={isActive ? 2.2 : 1.8} aria-hidden />
            {i.label}
            <span aria-hidden className={`h-0.5 w-4 rounded-full ${isActive ? 'bg-orange-600' : 'bg-transparent'}`} />
          </>
        )}
      </NavLink>
    </li>
  );
  const link = (item: NavItem, onClick?: () => void) => (
    <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={onClick} className={({ isActive }) => `${linkBase} ${isActive ? 'bg-blue-700 text-white shadow-sm' : 'text-blue-100/85 hover:bg-white/10 hover:text-white'}`}>
      <item.icon size={18} strokeWidth={1.8} aria-hidden />
      {item.label}
    </NavLink>
  );

  return (
    <div className="on-blue min-h-dvh md:grid md:grid-cols-[15rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto px-3 py-5 text-white md:flex">
        <div className="mb-5 flex items-center gap-2 px-1">
          {logo}
          <span className="text-xl font-semibold tracking-tight">Money</span>
        </div>
        <nav aria-label="Main" className="flex flex-col gap-4">
          {GROUPS.map((g) => (
            <div key={g.name} className="flex flex-col gap-0.5">
              <p className="px-3 pb-1 text-[11px] font-medium text-blue-300/80">{g.name}</p>
              {g.items.map((i) => link(i))}
            </div>
          ))}
        </nav>
        <div className="mt-auto pt-4">{link({ to: "/settings", label: "Settings", icon: Settings })}</div>
      </aside>

      <div className="min-w-0">
        <OfflineBanner />
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between bg-blue-950/90 px-3 py-2 text-white backdrop-blur md:hidden">
          <div className="flex items-center gap-1.5">
            {logo}
            <span className="text-lg font-semibold tracking-tight">Money</span>
          </div>
          <div className="flex items-center gap-1.5">
            {chip}
            <NotificationBell />
          </div>
        </header>

        <div className="hidden items-center justify-end gap-3 px-8 pb-3 pt-5 text-white md:flex">
          {chip}
          <NotificationBell />
          <button type="button" className="btn-primary" onClick={() => openForm()}>
            <Plus size={16} aria-hidden /> Add entry
          </button>
        </div>

        {/* The content sits on a white sheet inside the blue frame. */}
        <main key={mode} className="mode-swap mx-auto min-h-[70dvh] w-full max-w-6xl rounded-t-[28px] bg-obsidian px-4 pb-28 pt-5 text-ink shadow-lift md:mb-6 md:mr-6 md:rounded-[28px] md:px-8 md:pb-10 md:pt-7">
          {children}
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 bg-blue-950/95 backdrop-blur md:hidden">
        <ul className="mx-auto grid max-w-xl grid-cols-7 items-stretch">
          {BOTTOM_LEFT.map((i) => tab(i))}
          <li className="flex items-center justify-center">
            <button type="button" aria-label="Add entry" onClick={() => openForm()} className="-mt-7 grid size-12 place-items-center rounded-full bg-orange-600 text-blue-950 shadow-lift ring-4 ring-blue-950">
              <Plus size={22} strokeWidth={2.4} aria-hidden />
            </button>
          </li>
          {BOTTOM_RIGHT.map((i) => tab(i))}
          <li>
            <button type="button" onClick={() => setMore(true)} aria-label="More" className={`flex h-full w-full flex-col items-center justify-start gap-1 py-2.5 text-[10.5px] font-medium ${inMore ? 'text-white' : 'text-blue-300'}`}>
              <Ellipsis size={19} strokeWidth={inMore ? 2.2 : 1.8} aria-hidden />
              More
              <span aria-hidden className={`h-0.5 w-4 rounded-full ${inMore ? 'bg-orange-600' : 'bg-transparent'}`} />
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={more} title="Everything else" onClose={() => setMore(false)}>
        <nav aria-label="More" className="space-y-5">
          {GROUPS.map((g) => (
            <div key={g.name}>
              <p className="mb-2 text-xs text-mute">{g.name}</p>
              <div className="grid grid-cols-2 gap-2 [&_a]:text-ink [&_a:hover]:bg-blue-100 [&_a.bg-blue-700]:text-white">{g.items.filter((i) => !BOTTOM.some((b) => b.to === i.to)).map((i) => link(i, () => setMore(false)))}</div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2 [&_a]:text-ink [&_a:hover]:bg-blue-100 [&_a.bg-blue-700]:text-white">{link({ to: '/settings', label: 'Settings', icon: Settings }, () => setMore(false))}</div>
        </nav>
      </Modal>

      <TxFormHost />
      <TxDetailHost />
      <RefundHost />
      <Toaster />
      <Housekeeping />
      <UpdatePrompt />
      <AccessDialog open={accessOpen} onClose={() => setAccessOpen(false)} />
    </div>
  );
}
