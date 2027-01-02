import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';
import { deviceTimeZone, localDateOf } from '../domain/dates';
import { resolveInvestmentTxs } from '../domain/investments';
import { buildLedger, type Posted } from '../domain/ledger';
import type { Budget, Category, DayFlag, Investment, Ipo, Liability, NoticeState, PlannerItem, RecurringTemplate, Settings, Transaction, Trip, Valuation } from '../domain/types';
import type { FinanceDB } from '../data/db';
import { TYPE_LOOK } from '../ui/look';
import { useApp } from '../state';

export interface Books {
  loading: boolean;
  /** Every transaction, including deleted ones (for the trash). */
  txs: Transaction[];
  /** Transactions that aren't deleted, with the cost of each investment sale filled in. */
  visible: Transaction[];
  deleted: Transaction[];
  /** Postings for everything that counts. */
  ledger: Posted[];
  categories: Category[];
  categoryById: Map<string, Category>;
  settings: Settings | undefined;
  budgets: Budget[];
  liabilities: Liability[];
  liabilityById: Map<string, Liability>;
  investments: Investment[];
  investmentById: Map<string, Investment>;
  ipos: Ipo[];
  trips: Trip[];
  tripById: Map<string, Trip>;
  valuations: Valuation[];
  planner: PlannerItem[];
  recurring: RecurringTemplate[];
  dayflags: DayFlag[];
  notices: NoticeState[];
}

const EMPTY: never[] = [];
const alive = <T extends { deletedAt?: number | null }>(list: T[]): T[] => list.filter((r) => !r.deletedAt);

async function readAll(db: FinanceDB) {
  const [txs, categories, settings, budgets, liabilities, investments, ipos, trips, valuations, planner, recurring, dayflags, notices] = await Promise.all([
    db.transactions.toArray(),
    db.categories.orderBy('sort').toArray(),
    db.settings.get('app'),
    db.budgets.toArray(),
    db.liabilities.toArray(),
    db.investments.toArray(),
    db.ipos.toArray(),
    db.trips.toArray(),
    db.valuations.toArray(),
    db.planner.toArray(),
    db.recurring.toArray(),
    db.dayflags.toArray(),
    db.notices.toArray(),
  ]);
  // A record of a kind this version doesn't know is ignored, not deleted.
  const known = new Set(Object.keys(TYPE_LOOK));
  return { txs: txs.filter((t) => known.has(t.type)), categories, settings, budgets, liabilities, investments, ipos, trips, valuations, planner, recurring, dayflags, notices };
}

/** Live view of the books for whichever mode is open. Re-runs automatically whenever the database changes. */
export function useBooks(): Books {
  const db = useApp((s) => s.db);
  const raw = useLiveQuery(() => (db ? readAll(db) : undefined), [db]);

  return useMemo(() => {
    if (!raw) {
      return {
        loading: true, txs: EMPTY, visible: EMPTY, deleted: EMPTY, ledger: EMPTY, categories: EMPTY, categoryById: new Map(), settings: undefined,
        budgets: EMPTY, liabilities: EMPTY, liabilityById: new Map(), investments: EMPTY, investmentById: new Map(), ipos: EMPTY, trips: EMPTY, tripById: new Map(), valuations: EMPTY, planner: EMPTY,
        recurring: EMPTY, dayflags: EMPTY, notices: EMPTY,
      };
    }
    const visible = resolveInvestmentTxs(alive(raw.txs));
    const investments = alive(raw.investments);
    const liabilities = alive(raw.liabilities);
    const trips = alive(raw.trips);
    return {
      loading: false,
      txs: raw.txs,
      visible,
      deleted: raw.txs.filter((t) => t.deletedAt),
      ledger: buildLedger(visible),
      categories: raw.categories,
      categoryById: new Map(raw.categories.map((c) => [c.id, c])),
      settings: raw.settings,
      budgets: alive(raw.budgets),
      liabilities,
      liabilityById: new Map(liabilities.map((l) => [l.id, l])),
      investments,
      investmentById: new Map(investments.map((i) => [i.id, i])),
      ipos: alive(raw.ipos),
      trips,
      tripById: new Map(trips.map((t) => [t.id, t])),
      valuations: alive(raw.valuations),
      planner: alive(raw.planner),
      recurring: alive(raw.recurring),
      dayflags: alive(raw.dayflags),
      notices: alive(raw.notices),
    };
  }, [raw]);
}

/** Today's local date, refreshed every minute so the screen rolls over at midnight. */
export function useToday(): string {
  const tz = deviceTimeZone();
  const [today, setToday] = useState(() => localDateOf(Date.now(), tz));
  useEffect(() => {
    const id = setInterval(() => setToday(localDateOf(Date.now(), tz)), 60_000);
    return () => clearInterval(id);
  }, [tz]);
  return today;
}
