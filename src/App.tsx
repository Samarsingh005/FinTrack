import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HomePage } from './pages/HomePage';
import { TransactionsPage } from './pages/TransactionsPage';
import { attachExpiryWatch, attachFiveTap, attachSyncTriggers } from './session/watchers';
import { appStore, useApp } from './state';
import { Logo } from './ui/Logo';
import { Shell } from './ui/Shell';

// Everything but Home and the lists loads on demand, so the first screen stays light.
const page = <T extends Record<string, React.ComponentType>>(load: () => Promise<T>, name: keyof T) => lazy(() => load().then((m) => ({ default: m[name] })));

const CalendarPage = page(() => import('./pages/CalendarPage'), 'CalendarPage');
const PoolsPage = page(() => import('./pages/PoolsPage'), 'PoolsPage');
const BudgetsPage = page(() => import('./pages/BudgetsPage'), 'BudgetsPage');
const TripsPage = page(() => import('./pages/TripsPage'), 'TripsPage');
const IpoPage = page(() => import('./pages/IpoPage'), 'IpoPage');
const DebtsPage = page(() => import('./pages/DebtsPage'), 'DebtsPage');
const NetWorthPage = page(() => import('./pages/NetWorthPage'), 'NetWorthPage');
const InvestmentsPage = page(() => import('./pages/InvestmentsPage'), 'InvestmentsPage');
const HoldingPage = page(() => import('./pages/HoldingPage'), 'HoldingPage');
const PlannerPage = page(() => import('./pages/PlannerPage'), 'PlannerPage');
const RecurringPage = page(() => import('./pages/RecurringPage'), 'RecurringPage');
const ReportsPage = page(() => import('./pages/ReportsPage'), 'ReportsPage');
const SettingsPage = page(() => import('./pages/SettingsPage'), 'SettingsPage');

export function App() {
  const ready = useApp((s) => s.ready);

  useEffect(() => {
    void appStore.getState().init();
  }, []);

  // Global behaviours: the midnight check, the five-tap switch and background sync.
  useEffect(() => {
    if (!ready) return;
    const stops = [
      attachExpiryWatch({ check: () => void appStore.getState().checkExpiry() }),
      attachFiveTap(window, () => {
        if (appStore.getState().mode === 'real') void appStore.getState().lock('five-tap');
      }),
      attachSyncTriggers(() => void appStore.getState().syncNow()),
    ];
    return () => stops.forEach((stop) => stop());
  }, [ready]);

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center" aria-busy="true" aria-label="Loading">
        <Logo size={44} />
      </div>
    );
  }

  return (
    <HashRouter>
      <Shell>
        <Suspense fallback={<div className="h-64" aria-busy="true" />}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/income" element={<TransactionsPage kind="income" />} />
            <Route path="/expenses" element={<TransactionsPage kind="expense" />} />
            <Route path="/activity" element={<TransactionsPage kind="all" />} />
            <Route path="/calendar" element={<CalendarPage />} />
            <Route path="/pools" element={<PoolsPage />} />
            <Route path="/budgets" element={<BudgetsPage />} />
            <Route path="/trips" element={<TripsPage />} />
            <Route path="/ipo" element={<IpoPage />} />
            <Route path="/debts" element={<DebtsPage />} />
            <Route path="/net-worth" element={<NetWorthPage />} />
            <Route path="/investments" element={<InvestmentsPage />} />
            <Route path="/investments/:id" element={<HoldingPage />} />
            <Route path="/planner" element={<PlannerPage />} />
            <Route path="/recurring" element={<RecurringPage />} />
            <Route path="/reports" element={<ReportsPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Shell>
    </HashRouter>
  );
}
