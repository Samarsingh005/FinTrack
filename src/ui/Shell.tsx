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
  Plane,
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
import { TripDetailHost } from './TripDetail';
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
      { to: '/trips', label: 'Trips', icon: Plane },
      { to: '/recurring', label: 'Repeating', icon: Repeat },
    ],
  },
];

// Two tabs, the + button, then one tab and More: the + sits exactly in the middle of the bar.
const BOTTOM_LEFT: NavItem[] = [
  { to: '/', label: 'Home', icon: LayoutGrid },
  { to: '/expenses', label: 'Spend', icon: ArrowUpRight },
];
const BOTTOM_RIGHT: NavItem[] = [{ to: '/calendar', label: 'Calendar', icon: CalendarDays }];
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

  const todayLine = new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const chip = mode === 'real' ? <SyncChip /> : <SampleChip />;
  const tab = (i: NavItem) => (
    <li key={i.to}>
      <NavLink to={i.to} end={i.to === '/'} className="flex flex-col items-center gap-0.5 py-0.5 text-[10.5px] font-medium">
        {({ isActive }) => (
          <>
            <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${isActive ? 'bg-lime-400 text-mint-950' : 'text-mint-100'}`}>
              <i.icon size={20} strokeWidth={isActive ? 2.3 : 1.8} aria-hidden />
            </span>
            <span className={isActive ? 'font-semibold text-white' : 'text-mint-100/80'}>{i.label}</span>
          </>
        )}
      </NavLink>
    </li>
  );
  const link = (item: NavItem, onClick?: () => void) => (
    <NavLink key={item.to} to={item.to} end={item.to === '/'} onClick={onClick} className={({ isActive }) => `${linkBase} ${isActive ? 'bg-lime-400 text-mint-950 shadow-sm' : 'text-mint-100/85 hover:bg-white/10 hover:text-white'}`}>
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
              <p className="px-3 pb-1 text-[11px] font-medium text-mint-300/80">{g.name}</p>
              {g.items.map((i) => link(i))}
            </div>
          ))}
        </nav>
        <div className="mt-auto pt-4">{link({ to: "/settings", label: "Settings", icon: Settings })}</div>
      </aside>

      <div className="min-w-0">
        <OfflineBanner />
        {/* Mobile top bar */}
        <header className="hdr-art sticky top-0 z-30 flex items-center justify-between overflow-hidden bg-mint-900/95 px-3 pb-3.5 pt-2.5 text-white backdrop-blur md:hidden">
          <div className="relative flex items-center gap-2">
            {logo}
            <div className="leading-tight">
              <span className="block font-display text-[1.35rem] font-bold tracking-tight">Money</span>
              <span className="block text-[11px] text-mint-100/80">{todayLine}</span>
            </div>
          </div>
          <div className="relative flex items-center gap-1.5">
            {chip}
            <span className="rounded-full bg-white/10 ring-1 ring-white/15"><NotificationBell /></span>
          </div>
        </header>

        <div className="hidden items-center justify-between gap-3 px-8 pb-3 pt-5 text-white md:flex">
          <div className="leading-tight">
            <span className="block font-display text-xl font-bold tracking-tight">{greeting}</span>
            <span className="block text-xs text-mint-100/80">{todayLine}</span>
          </div>
          <div className="flex items-center gap-3">
          {chip}
          <NotificationBell />
          <button type="button" className="btn-primary" onClick={() => openForm()}>
            <Plus size={16} aria-hidden /> Add entry
          </button>
          </div>
        </div>

        {/* The content sits on a white sheet inside the blue frame. */}
        <main key={mode} className="mode-swap mx-auto min-h-[70dvh] w-full max-w-6xl rounded-t-[28px] bg-obsidian px-4 pb-32 pt-5 text-ink shadow-lift md:mb-6 md:mr-6 md:min-h-[calc(100dvh-6rem)] md:rounded-[28px] md:px-8 md:pb-10 md:pt-7">
          {children}
        </main>
      </div>

      {/* Mobile tab bar: a floating glass pill with the + lifted out of the middle. */}
      <nav aria-label="Main" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-5 items-center rounded-[30px] border border-white/15 bg-mint-900/95 px-1.5 py-1.5 shadow-lift backdrop-blur-xl">
          {BOTTOM_LEFT.map((i) => tab(i))}
          <li className="flex items-center justify-center">
            <button type="button" aria-label="Add entry" onClick={() => openForm()} className="-mt-9 grid size-14 place-items-center rounded-full bg-gradient-to-br from-orange-400 to-orange-600 text-mint-950 shadow-[0_12px_24px_-8px_rgba(240,120,32,0.8)] ring-[6px] ring-obsidian transition-transform active:scale-95">
              <Plus size={26} strokeWidth={2.6} aria-hidden />
            </button>
          </li>
          {BOTTOM_RIGHT.map((i) => tab(i))}
          <li>
            <button type="button" onClick={() => setMore(true)} aria-label="More" className="flex w-full flex-col items-center gap-0.5 py-0.5 text-[10.5px] font-medium">
              <span className={`grid h-8 w-14 place-items-center rounded-full transition-colors ${inMore ? 'bg-lime-400 text-mint-950' : 'text-mint-100'}`}>
                <Ellipsis size={20} strokeWidth={inMore ? 2.3 : 1.8} aria-hidden />
              </span>
              <span className={inMore ? 'font-semibold text-white' : 'text-mint-100/80'}>More</span>
            </button>
          </li>
        </ul>
      </nav>

      <Modal open={more} title="Everything else" onClose={() => setMore(false)}>
        <nav aria-label="More" className="space-y-5">
          {GROUPS.map((g) => (
            <div key={g.name}>
              <p className="mb-2 text-xs text-mute">{g.name}</p>
              <div className="grid grid-cols-2 gap-2 [&_a]:text-ink [&_a:hover]:bg-mint-100 [&_a.bg-lime-400]:text-mint-950">{g.items.filter((i) => !BOTTOM.some((b) => b.to === i.to)).map((i) => link(i, () => setMore(false)))}</div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-2 [&_a]:text-ink [&_a:hover]:bg-mint-100 [&_a.bg-lime-400]:text-mint-950">{link({ to: '/settings', label: 'Settings', icon: Settings }, () => setMore(false))}</div>
        </nav>
      </Modal>

      <TxFormHost />
      <TxDetailHost />
      <TripDetailHost />
      <RefundHost />
      <Toaster />
      <Housekeeping />
      <UpdatePrompt />
      <AccessDialog open={accessOpen} onClose={() => setAccessOpen(false)} />
    </div>
  );
}
