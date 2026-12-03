import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  ChartColumn,
  Ellipsis,
  HandCoins,
  LayoutGrid,
  List,
  PiggyBank,
  Plus,
  Repeat,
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
  short?: string;
  icon: LucideIcon;
}

const GROUPS: { name: string; items: NavItem[] }[] = [
  {
    name: 'Everyday',
    items: [
      { to: '/', label: 'Home', icon: LayoutGrid },
      { to: '/expenses', label: 'Expenses', short: 'Spend', icon: ArrowUpRight },
      { to: '/income', label: 'Income', icon: ArrowDownLeft },
      { to: '/activity', label: 'All activity', icon: List },
      { to: '/calendar', label: 'Calendar', icon: CalendarDays },
    ],
  },
  {
    name: 'Money',
    items: [
      { to: '/pools', label: 'Pools', icon: Wallet },
      { to: '/budgets', label: 'Budgets', icon: PiggyBank },
      { to: '/debts', label: 'Debts', icon: HandCoins },
      { to: '/net-worth', label: 'Net worth', icon: Scale },
      { to: '/investments', label: 'Investments', short: 'Invest', icon: TrendingUp },
    ],
  },
  {
    name: 'Plan',
    items: [
      { to: '/planner', label: 'Planner', icon: Target },
      { to: '/recurring', label: 'Repeating', icon: Repeat },
      { to: '/reports', label: 'Reports', icon: ChartColumn },
    ],
  },
];

const BOTTOM: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutGrid },
  { to: '/expenses', label: 'Spend', icon: ArrowUpRight },
  { to: '/income', label: 'Income', icon: ArrowDownLeft },
];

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
  const link = (item: NavItem, onClick?: () => void) => (
    <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={onClick} className={({ isActive }) => `${linkBase} ${isActive ? 'bg-elevated text-ink' : 'text-mute hover:text-ink'}`}>
      <item.icon size={18} strokeWidth={1.8} aria-hidden />
      {item.label}
    </NavLink>
  );

  return (
    <div className="min-h-dvh md:grid md:grid-cols-[14.5rem_1fr]">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-hairline px-3 py-5 md:flex">
        <div className="mb-5 flex items-center gap-2 px-1">
          {logo}
          <span className="font-display text-xl">Money</span>
        </div>
        <nav aria-label="Main" className="flex flex-col gap-4">
          {GROUPS.map((g) => (
            <div key={g.name} className="flex flex-col gap-0.5">
              <p className="px-3 pb-1 text-[11px] text-mute/70">{g.name}</p>
              {g.items.map((i) => link(i))}
            </div>
          ))}
        </nav>
        <div className="mt-auto pt-4">{link({ to: '/settings', label: 'Settings', icon: Settings })}</div>
      </aside>

      <div className="min-w-0">
        <OfflineBanner />
        {/* Mobile top bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-hairline bg-obsidian/85 px-3 py-2 backdrop-blur md:hidden">
          <div className="flex items-center gap-1.5">
            {logo}
            <span className="font-display text-lg">Money</span>
          </div>
          <div className="flex items-center gap-1.5">
            {chip}
            <NotificationBell />
          </div>
        </header>

        <div className="hidden items-center justify-end gap-3 px-8 pt-5 md:flex">
          {chip}
          <NotificationBell />
          <button type="button" className="btn-primary" onClick={() => openForm()}>
            <Plus size={16} aria-hidden /> Add entry
          </button>
        </div>

        <main key={mode} className="mode-swap mx-auto w-full max-w-6xl px-4 pb-28 pt-5 md:px-8 md:pb-12 md:pt-3">
          {children}
        </main>
      </div>

      {/* Mobile tab bar */}
      <nav aria-label="Main" className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-hairline bg-obsidian/92 backdrop-blur md:hidden">
        <ul className="mx-auto grid max-w-xl grid-cols-5">
          {BOTTOM.slice(0, 2).map((i) => (
            <li key={i.to}>
              <NavLink to={i.to} end={i.to === '/'} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[10.5px] font-medium ${isActive ? 'text-gold' : 'text-mute'}`}>
                <i.icon size={19} strokeWidth={1.8} aria-hidden />
                {i.label}
              </NavLink>
            </li>
          ))}
          <li className="grid place-items-center">
            <button type="button" aria-label="Add entry" onClick={() => openForm()} className="-mt-5 grid size-12 place-items-center rounded-full bg-gold text-obsidian shadow-lift">
              <Plus size={22} aria-hidden />
            </button>
          </li>
          {BOTTOM.slice(2).map((i) => (
            <li key={i.to}>
              <NavLink to={i.to} className={({ isActive }) => `flex flex-col items-center gap-1 py-2.5 text-[10.5px] font-medium ${isActive ? 'text-gold' : 'text-mute'}`}>
                <i.icon size={19} strokeWidth={1.8} aria-hidden />
                {i.label}
              </NavLink>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setMore(true)} aria-label="More" className={`flex w-full flex-col items-center gap-1 py-2.5 text-[10.5px] font-medium ${inMore ? 'text-gold' : 'text-mute'}`}>
              <Ellipsis size={19} strokeWidth={1.8} aria-hidden />
              More
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={more} title="Everything else" onClose={() => setMore(false)}>
        <nav aria-label="More" className="space-y-5">
          {GROUPS.map((g) => (
            <div key={g.name}>
              <p className="mb-2 text-xs text-mute">{g.name}</p>
              <div className="grid grid-cols-2 gap-2">{g.items.filter((i) => !BOTTOM.some((b) => b.to === i.to)).map((i) => link(i, () => setMore(false)))}</div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2">{link({ to: '/settings', label: 'Settings', icon: Settings }, () => setMore(false))}</div>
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
