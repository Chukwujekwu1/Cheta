import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Copy,
  Plus,
  Search,
  ShoppingBag,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {AppTab, DebtorRecord, MarketPurchase, ShopSettings} from '../types';
import {
  buildReminderMessage,
  comparePurchasesNewestFirst,
  formatDateLabel,
  formatDateTimeLabel,
  formatMoney,
  formatOwingDuration,
  getDebtorStats,
  getLatestPurchasesByItem,
  getMonthStartISODate,
  getOverdueThreshold,
  getTodayISODate,
  resolveGoodsUnitPrice,
} from '../utils/format';
import {GoodsDetailSheet} from './GoodsDetailSheet';

interface OverviewViewProps {
  purchases: MarketPurchase[];
  debtors: DebtorRecord[];
  settings: ShopSettings;
  onAddPurchase: () => void;
  onAddDebtor: () => void;
  onOpenDebtor: (debtor: DebtorRecord, readOnlyHistory?: boolean) => void;
  onNavigate: (tab: AppTab) => void;
  onLoadSample: () => void;
  onNotify: (msg: string) => void;
}

type SearchScope = 'all' | 'market' | 'debtors';
type OverviewDebtorSort = 'longest' | 'highest';
type GoodsSearchMode = 'latest' | 'all';

export const OverviewView: React.FC<OverviewViewProps> = ({
  purchases,
  debtors,
  settings,
  onAddPurchase,
  onAddDebtor,
  onOpenDebtor,
  onNavigate,
  onLoadSample,
  onNotify,
}) => {
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchScope, setSearchScope] = useState<SearchScope>('all');
  const [goodsSearchMode, setGoodsSearchMode] = useState<GoodsSearchMode>('latest');
  const [debtorSortMode, setDebtorSortMode] = useState<OverviewDebtorSort>('longest');
  const [inspectingPurchase, setInspectingPurchase] = useState<MarketPurchase | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const sym = settings.currencySymbol;
  const overdueThreshold = getOverdueThreshold(settings);
  const today = getTodayISODate();
  const monthStart = getMonthStartISODate();

  useEffect(() => {
    if (!searchOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [searchOpen]);

  const handleCopyReminder = async (debtor: DebtorRecord) => {
    const stats = getDebtorStats(debtor);
    const msg = buildReminderMessage(debtor, stats, settings);
    try {
      await navigator.clipboard.writeText(msg);
      onNotify(`Reminder copied for ${debtor.customerName}`);
    } catch {
      onNotify('Could not copy reminder');
    }
  };

  const metrics = useMemo(() => {
    let todaySpend = 0;
    let todayCount = 0;
    let monthSpend = 0;
    let monthCount = 0;

    for (const p of purchases) {
      if (p.purchasedAt === today) {
        todaySpend += p.totalAmount;
        todayCount += 1;
      }
      if (p.purchasedAt >= monthStart) {
        monthSpend += p.totalAmount;
        monthCount += 1;
      }
    }

    let totalOutstanding = 0;
    let owingPeopleCount = 0;
    let partialCount = 0;
    let monthCollected = 0;

    for (const d of debtors) {
      const stats = getDebtorStats(d);
      if (stats.balanceRemaining > 0) {
        totalOutstanding += stats.balanceRemaining;
        owingPeopleCount += 1;
      }
      if (stats.status === 'partial') {
        partialCount += 1;
      }
      for (const pay of d.payments) {
        if (pay.paidAt >= monthStart) {
          monthCollected += pay.amount;
        }
      }
    }

    return {
      todaySpend,
      todayCount,
      monthSpend,
      monthCount,
      totalOutstanding,
      owingPeopleCount,
      partialCount,
      monthCollected,
    };
  }, [purchases, debtors, today, monthStart]);

  const overdueDebtors = useMemo(() => {
    return debtors
      .map((d) => ({debtor: d, stats: getDebtorStats(d)}))
      .filter(
        (item) =>
          item.stats.balanceRemaining > 0 &&
          item.stats.oldestUnpaidDays >= overdueThreshold,
      )
      .sort((a, b) => {
        if (b.stats.oldestUnpaidDays !== a.stats.oldestUnpaidDays) {
          return b.stats.oldestUnpaidDays - a.stats.oldestUnpaidDays;
        }
        return b.stats.balanceRemaining - a.stats.balanceRemaining;
      });
  }, [debtors, overdueThreshold]);

  const priorityDebtors = useMemo(() => {
    return debtors
      .map((d) => ({debtor: d, stats: getDebtorStats(d)}))
      .filter((item) => item.stats.balanceRemaining > 0)
      .sort((a, b) => {
        if (debtorSortMode === 'longest') {
          if (b.stats.oldestUnpaidDays !== a.stats.oldestUnpaidDays) {
            return b.stats.oldestUnpaidDays - a.stats.oldestUnpaidDays;
          }
        }
        return b.stats.balanceRemaining - a.stats.balanceRemaining;
      })
      .slice(0, 5);
  }, [debtors, debtorSortMode]);

  const recentPurchases = useMemo(() => {
    return [...purchases].sort(comparePurchasesNewestFirst).slice(0, 5);
  }, [purchases]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const sortedDebtors = debtors
      .map((d) => ({debtor: d, stats: getDebtorStats(d)}))
      .sort((a, b) => {
        const aUnpaid = a.stats.balanceRemaining > 0 ? 1 : 0;
        const bUnpaid = b.stats.balanceRemaining > 0 ? 1 : 0;
        if (aUnpaid !== bUnpaid) return bUnpaid - aUnpaid;
        if (b.stats.oldestUnpaidDays !== a.stats.oldestUnpaidDays) {
          return b.stats.oldestUnpaidDays - a.stats.oldestUnpaidDays;
        }
        return b.stats.balanceRemaining - a.stats.balanceRemaining;
      });

    const sortedPurchases = [...purchases].sort(comparePurchasesNewestFirst);

    if (!q) {
      return {
        matchedDebtors: sortedDebtors.slice(0, 8),
        matchedLatestPurchases: getLatestPurchasesByItem(sortedPurchases).slice(0, 8),
        matchedAllPurchases: sortedPurchases.slice(0, 8),
      };
    }

    const matchedDebtors = sortedDebtors.filter(({debtor, stats}) => {
      const rowText = debtor.owingEntries
        .flatMap((e) => [
          e.recordedAt,
          formatDateLabel(e.recordedAt),
          ...e.rows.map((r) => `${r.quantity} ${r.item} ${r.price}`),
        ])
        .join(' ');
      const payText = debtor.payments.map((p) => `${p.note} ${p.amount}`).join(' ');
      const hay =
        `${debtor.customerName} ${debtor.itemsSummary} ${rowText} ${payText} ${debtor.totalOwed} ${stats.balanceRemaining}`.toLowerCase();
      return hay.includes(q);
    });

    const matchedAllPurchases = sortedPurchases.filter((p) => {
      const hay =
        `${p.quantity} ${p.itemName} ${p.supplierOrMarket} ${p.notes} ${p.purchasedAt} ${formatDateLabel(p.purchasedAt)} ${p.totalAmount}`.toLowerCase();
      return hay.includes(q);
    });

    return {
      matchedDebtors,
      matchedLatestPurchases: getLatestPurchasesByItem(matchedAllPurchases),
      matchedAllPurchases,
    };
  }, [searchQuery, debtors, purchases]);

  const displayedGoods = useMemo(() => {
    if (goodsSearchMode === 'latest') {
      return searchResults.matchedLatestPurchases;
    }
    return searchResults.matchedAllPurchases.map((p) => ({
      key: p.id,
      latest: p,
      previousCount: 0,
      history: [p],
    }));
  }, [goodsSearchMode, searchResults]);

  const isCompletelyEmpty = purchases.length === 0 && debtors.length === 0;
  const hasQuery = searchQuery.trim().length > 0;
  const totalMatches =
    searchResults.matchedDebtors.length + displayedGoods.length;
  const longestOverdueDays = overdueDebtors[0]?.stats.oldestUnpaidDays ?? 0;

  return (
    <div className="space-y-6">
      {/* Ledger Header + Primary Actions */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{formatDateLabel(today)}</span>
            <span aria-hidden="true"> · </span>
            <span>{settings.currencyCode} Shop Ledger</span>
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-3xl">
            {settings.shopName.trim() || 'Shop Ledger'}
          </h1>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
          <button
            type="button"
            onClick={onAddPurchase}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Record Goods
          </button>
          <button
            type="button"
            onClick={onAddDebtor}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-900 transition hover:bg-slate-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <UserPlus className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            Record Owing
          </button>
        </div>
      </header>

      {/* Search Trigger Bar (opens dedicated unfolded search panel so keyboard never folds Overview) */}
      <div>
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          aria-label="Search goods or debtors"
          className="flex h-12 w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 text-left transition hover:border-slate-300 active:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700 dark:active:bg-slate-800"
        >
          <span className="flex min-w-0 items-center gap-3">
            <Search className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <span
              className={`truncate text-sm ${
                hasQuery
                  ? 'font-medium text-slate-900 dark:text-slate-100'
                  : 'text-slate-400 dark:text-slate-500'
              }`}
            >
              {hasQuery
                ? searchQuery
                : 'Search goods, suppliers, or debtors...'}
            </span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
            Search
          </span>
        </button>
      </div>

      {/* Unified 4-Cell Financial Ledger Strip */}
      <section
        aria-label="Key business totals"
        className="grid grid-cols-2 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:grid-cols-4"
      >
        <div className="border-r border-b border-slate-200 p-4 dark:border-slate-800 lg:border-b-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Owed to You</p>
          <p className="mt-1.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100 sm:text-2xl">
            {formatMoney(metrics.totalOutstanding, sym)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{metrics.owingPeopleCount} owing</span>
            {metrics.partialCount > 0 && (
              <>
                <span aria-hidden="true"> · </span>
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  {metrics.partialCount} partial
                </span>
              </>
            )}
          </p>
        </div>

        <div className="border-b border-slate-200 p-4 dark:border-slate-800 lg:border-r lg:border-b-0">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overdue ({overdueThreshold}d+)
          </p>
          <p
            className={`mt-1.5 font-mono text-xl font-bold tracking-tight tabular-nums sm:text-2xl ${
              overdueDebtors.length > 0
                ? 'text-rose-700 dark:text-rose-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {overdueDebtors.length}{' '}
            <span className="font-sans text-sm font-semibold">
              {overdueDebtors.length === 1 ? 'person' : 'people'}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {overdueDebtors.length > 0
              ? `Longest: ${formatOwingDuration(longestOverdueDays)}`
              : 'All accounts on time'}
          </p>
        </div>

        <div className="border-r border-slate-200 p-4 dark:border-slate-800">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Goods This Month</p>
          <p className="mt-1.5 font-mono text-xl font-bold tracking-tight text-slate-900 tabular-nums dark:text-slate-100 sm:text-2xl">
            {formatMoney(metrics.monthSpend, sym)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            <span>{metrics.monthCount} items</span>
            <span aria-hidden="true"> · </span>
            <span className="font-mono tabular-nums">
              Today {formatMoney(metrics.todaySpend, sym)}
            </span>
          </p>
        </div>

        <div className="p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Collected This Month
          </p>
          <p className="mt-1.5 font-mono text-xl font-bold tracking-tight text-emerald-700 tabular-nums dark:text-emerald-400 sm:text-2xl">
            {formatMoney(metrics.monthCollected, sym)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Customer repayments</p>
        </div>
      </section>

      {isCompletelyEmpty ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 text-center dark:border-slate-800 dark:bg-slate-900 sm:p-10">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-400">
            <BookOpen className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900 dark:text-slate-100">
            Your shop ledger is ready
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-slate-400">
            Record goods purchases and track customers owing you on this device, or load sample Nigerian shop records to try it out first.
          </p>
          <div className="mt-5 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
            <button
              type="button"
              onClick={onAddPurchase}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 sm:w-auto"
            >
              <Plus className="h-4 w-4" />
              Record First Goods Sheet
            </button>
            <button
              type="button"
              onClick={onLoadSample}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 sm:w-auto"
            >
              Load Sample Shop Data
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Priority Follow-Up Ledger for Long-Owing Debtors */}
          {overdueDebtors.length > 0 && (
            <section
              aria-label="Follow up on overdue debts"
              className="overflow-hidden rounded-2xl border border-rose-200 bg-white dark:border-rose-900/70 dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200/80 bg-rose-50/80 px-4 py-3.5 dark:border-rose-900/60 dark:bg-rose-950/40 sm:px-5">
                <div className="flex items-center gap-2.5">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
                  <div>
                    <h2 className="text-base font-bold text-rose-950 dark:text-rose-200">
                      Follow Up — Owing Longest ({overdueDebtors.length})
                    </h2>
                    <p className="text-xs text-rose-800 dark:text-rose-300">
                      Unpaid for {overdueThreshold}+ days · tap a person for history
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('debtors')}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap"
                >
                  See all in Debtors
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {overdueDebtors.slice(0, 4).map(({debtor, stats}) => (
                  <li
                    key={debtor.id}
                    className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDebtor(debtor, true)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-xs font-bold text-rose-800 dark:bg-rose-950 dark:text-rose-200">
                        {debtor.customerName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {debtor.customerName}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-semibold ${
                              stats.oldestUnpaidDays >= overdueThreshold * 2
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            Overdue · Owing {formatOwingDuration(stats.oldestUnpaidDays)}
                          </span>
                          {debtor.itemsSummary && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{debtor.itemsSummary}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center justify-between gap-2 sm:justify-end shrink-0">
                      <span className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100 sm:mr-2">
                        {formatMoney(stats.balanceRemaining, sym)}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyReminder(debtor)}
                          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          <Copy className="h-3.5 w-3.5 text-rose-700 dark:text-rose-400" />
                          Remind
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenDebtor(debtor, false)}
                          className="inline-flex min-h-[40px] items-center rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
                        >
                          Pay
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Balanced 2-Column Overview Grid */}
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3.5 dark:border-slate-800 sm:px-5">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    People Owing You
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tap a name for history ·{' '}
                    {debtorSortMode === 'longest'
                      ? 'longest owing first'
                      : 'highest balance first'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <div
                    role="group"
                    aria-label="Sort overview debtors"
                    className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-semibold dark:bg-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => setDebtorSortMode('longest')}
                      className={`min-h-[32px] rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                        debtorSortMode === 'longest'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      Longest
                    </button>
                    <button
                      type="button"
                      onClick={() => setDebtorSortMode('highest')}
                      className={`min-h-[32px] rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                        debtorSortMode === 'highest'
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      Highest
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('debtors')}
                    className="inline-flex min-h-[40px] items-center gap-1 px-2 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 whitespace-nowrap"
                  >
                    View all
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {priorityDebtors.length === 0 ? (
                <div className="p-8 text-center">
                  <Users className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                    No unpaid balances right now
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Everyone has cleared what they owe.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {priorityDebtors.map(({debtor, stats}) => (
                    <li
                      key={debtor.id}
                      className="flex min-h-[68px] items-center justify-between gap-3 px-4 py-3 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/50 sm:px-5"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenDebtor(debtor, true)}
                        className="flex min-w-0 flex-1 items-center gap-3 text-left"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          {debtor.customerName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                            {debtor.customerName}
                          </p>
                          <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                            <span
                              className={
                                stats.oldestUnpaidDays >= overdueThreshold * 2
                                  ? 'font-semibold text-rose-700 dark:text-rose-400'
                                  : stats.oldestUnpaidDays >= overdueThreshold
                                    ? 'font-semibold text-amber-700 dark:text-amber-400'
                                    : 'text-slate-600 dark:text-slate-400'
                              }
                            >
                              {stats.oldestUnpaidDays > 0
                                ? `Owing ${formatOwingDuration(stats.oldestUnpaidDays)}`
                                : 'Today'}
                            </span>
                            <span aria-hidden="true"> · </span>
                            <span>{debtor.itemsSummary || 'Credit items'}</span>
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {formatMoney(stats.balanceRemaining, sym)}
                          </p>
                          <p
                            className={`text-[11px] font-medium ${
                              stats.status === 'partial'
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {stats.status === 'partial' ? 'Partial paid' : 'Unpaid'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenDebtor(debtor, false)}
                          className="inline-flex min-h-[38px] items-center rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-950 whitespace-nowrap"
                        >
                          Pay
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 dark:border-slate-800 sm:px-5">
                <div>
                  <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                    Recent Goods
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tap any item for quantity, total &amp; details
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('market')}
                  className="inline-flex min-h-[40px] items-center gap-1 px-2 text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 whitespace-nowrap"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {recentPurchases.length === 0 ? (
                <div className="p-8 text-center">
                  <ShoppingBag className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-sm font-medium text-slate-700 dark:text-slate-200">
                    No goods recorded yet
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tap Record Goods to log your first buy.
                  </p>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {recentPurchases.map((p) => {
                    const unitPrice = resolveGoodsUnitPrice(p);
                    return (
                      <li key={p.id}>
                        <button
                          type="button"
                          onClick={() => setInspectingPurchase(p)}
                          className="flex min-h-[68px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 active:bg-slate-100 dark:hover:bg-slate-800/50 dark:active:bg-slate-800 sm:px-5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {p.itemName}
                            </p>
                            <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                              <span>{p.quantity}</span>
                              {p.supplierOrMarket && (
                                <>
                                  <span aria-hidden="true"> · </span>
                                  <span>{p.supplierOrMarket}</span>
                                </>
                              )}
                              <span aria-hidden="true"> · </span>
                              <span>{formatDateTimeLabel(p.createdAt, p.purchasedAt)}</span>
                            </p>
                          </div>

                          <div className="shrink-0 text-right">
                            <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                              {unitPrice !== null
                                ? formatMoney(unitPrice, sym)
                                : formatMoney(p.totalAmount, sym)}
                            </p>
                            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {unitPrice !== null ? 'Unit price' : 'Total'} ·{' '}
                              {formatDateLabel(p.purchasedAt)}
                            </p>
                          </div>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {/* Unfolded Full-Height Search Workspace (no layout collapse when keyboard opens) */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Search goods and debtors"
          className="fixed inset-0 z-50 flex flex-col bg-[#F7F8FA] dark:bg-slate-950 sm:items-center sm:justify-start sm:bg-slate-950/40 sm:p-6 sm:pt-12 sm:backdrop-blur-xs dark:sm:bg-black/60"
        >
          <div className="flex h-full w-full flex-col bg-[#F7F8FA] dark:bg-slate-950 sm:h-auto sm:max-h-[82dvh] sm:max-w-3xl sm:overflow-hidden sm:rounded-2xl sm:border sm:border-slate-200 sm:shadow-xl dark:sm:border-slate-800">
            <div className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 pt-safe dark:border-slate-800 dark:bg-slate-900 sm:px-5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSearchOpen(false)}
                  aria-label="Close search"
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <ArrowLeft className="h-5 w-5" />
                </button>
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    autoFocus
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search goods, suppliers, or debtors..."
                    aria-label="Search goods and debtors"
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-10 pl-10 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        searchInputRef.current?.focus();
                      }}
                      aria-label="Clear search text"
                      className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Search result scope"
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
                >
                  {(
                    [
                      ['all', `All (${totalMatches})`],
                      ['market', `Goods (${displayedGoods.length})`],
                      ['debtors', `Debtors (${searchResults.matchedDebtors.length})`],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSearchScope(key)}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition whitespace-nowrap ${
                        searchScope === key
                          ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {hasQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300 whitespace-nowrap"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 pb-safe sm:p-5">
              {!hasQuery && (
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Type a good name, supplier, or person name — showing most recent goods first.
                </p>
              )}

              {hasQuery && totalMatches === 0 ? (
                <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
                  <Search className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    No goods or debtors match &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Try another item name, supplier, or person name.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {(searchScope === 'all' || searchScope === 'debtors') && (
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                      <div className="border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {hasQuery
                            ? `Matching Debtors (${searchResults.matchedDebtors.length})`
                            : `Debtors (${searchResults.matchedDebtors.length})`}
                        </h2>
                      </div>
                      {searchResults.matchedDebtors.length === 0 ? (
                        <p className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                          No matching debtors found.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                          {searchResults.matchedDebtors.map(({debtor, stats}) => (
                            <li
                              key={debtor.id}
                              className="flex min-h-[64px] items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/50"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setSearchOpen(false);
                                  onOpenDebtor(debtor, true);
                                }}
                                className="min-w-0 flex-1 text-left"
                              >
                                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                  {debtor.customerName}
                                </p>
                                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                  {stats.balanceRemaining > 0 && (
                                    <>
                                      <span
                                        className={
                                          stats.oldestUnpaidDays >= overdueThreshold
                                            ? 'font-semibold text-rose-700 dark:text-rose-400'
                                            : 'text-slate-600 dark:text-slate-400'
                                        }
                                      >
                                        {stats.oldestUnpaidDays > 0
                                          ? `Owing ${formatOwingDuration(stats.oldestUnpaidDays)}`
                                          : 'Today'}
                                      </span>
                                      <span aria-hidden="true"> · </span>
                                    </>
                                  )}
                                  <span>{debtor.itemsSummary || 'Credit items'}</span>
                                  <span aria-hidden="true"> · </span>
                                  <span>
                                    {formatDateTimeLabel(
                                      debtor.owingEntries[0]?.createdAt ?? debtor.createdAt,
                                      debtor.owingEntries[0]?.recordedAt,
                                    )}
                                  </span>
                                </p>
                              </button>
                              <div className="flex items-center gap-2 shrink-0">
                                <div className="text-right">
                                  <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                    {formatMoney(stats.balanceRemaining, sym)}
                                  </p>
                                  <p
                                    className={`text-[11px] font-medium ${
                                      stats.status === 'settled'
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : stats.status === 'partial'
                                          ? 'text-amber-700 dark:text-amber-400'
                                          : 'text-slate-500 dark:text-slate-400'
                                    }`}
                                  >
                                    {stats.status === 'settled'
                                      ? 'Settled'
                                      : stats.status === 'partial'
                                        ? 'Partial paid'
                                        : 'Unpaid'}
                                  </p>
                                </div>
                                {stats.balanceRemaining > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSearchOpen(false);
                                      onOpenDebtor(debtor, false);
                                    }}
                                    className="inline-flex min-h-[36px] items-center rounded-xl bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
                                  >
                                    Pay
                                  </button>
                                )}
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}
                    </section>
                  )}

                  {(searchScope === 'all' || searchScope === 'market') && (
                    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {hasQuery
                            ? goodsSearchMode === 'latest'
                              ? `Latest Matching Goods (${displayedGoods.length})`
                              : `All Goods History (${displayedGoods.length})`
                            : goodsSearchMode === 'latest'
                              ? `Recent Goods (${displayedGoods.length})`
                              : `All Recent Goods (${displayedGoods.length})`}
                        </h2>
                        <div
                          role="group"
                          aria-label="Goods history mode"
                          className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold dark:bg-slate-800"
                        >
                          <button
                            type="button"
                            onClick={() => setGoodsSearchMode('latest')}
                            className={`min-h-[28px] rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                              goodsSearchMode === 'latest'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            Latest
                          </button>
                          <button
                            type="button"
                            onClick={() => setGoodsSearchMode('all')}
                            className={`min-h-[28px] rounded-md px-2.5 py-1 transition whitespace-nowrap ${
                              goodsSearchMode === 'all'
                                ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                            }`}
                          >
                            All history
                          </button>
                        </div>
                      </div>
                      {displayedGoods.length === 0 ? (
                        <p className="p-5 text-center text-xs text-slate-500 dark:text-slate-400">
                          No matching goods found.
                        </p>
                      ) : (
                        <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                          {displayedGoods.map(({key, latest: p, previousCount}) => {
                            const unitPrice = resolveGoodsUnitPrice(p);
                            return (
                              <li key={key}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSearchOpen(false);
                                    setInspectingPurchase(p);
                                  }}
                                  className="flex min-h-[64px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
                                >
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                                      {p.itemName}
                                    </p>
                                    <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                                      {previousCount > 0 && (
                                        <>
                                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                            Latest · {previousCount} earlier
                                          </span>
                                          <span aria-hidden="true"> · </span>
                                        </>
                                      )}
                                      <span>{p.quantity}</span>
                                      {p.supplierOrMarket && (
                                        <>
                                          <span aria-hidden="true"> · </span>
                                          <span>{p.supplierOrMarket}</span>
                                        </>
                                      )}
                                      <span aria-hidden="true"> · </span>
                                      <span>
                                        {formatDateTimeLabel(p.createdAt, p.purchasedAt)}
                                      </span>
                                    </p>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                                      {unitPrice !== null
                                        ? formatMoney(unitPrice, sym)
                                        : formatMoney(p.totalAmount, sym)}
                                    </p>
                                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                                      {unitPrice !== null ? 'Unit price' : 'Total'} ·{' '}
                                      {formatDateLabel(p.purchasedAt)}
                                    </p>
                                  </div>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <GoodsDetailSheet
        purchase={inspectingPurchase}
        allPurchases={purchases}
        settings={settings}
        onClose={() => setInspectingPurchase(null)}
      />
    </div>
  );
};
