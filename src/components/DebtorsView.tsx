import React, {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  FileSpreadsheet,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {DebtorRecord, ShopSettings} from '../types';
import {exportDebtorsCsv} from '../utils/export';
import {
  buildReminderMessage,
  formatDateLabel,
  formatDateTimeLabel,
  formatMoney,
  formatOwingDuration,
  getDebtorItemCount,
  getDebtorStats,
  getOverdueThreshold,
  getOwingEntriesStats,
  normalizeSearchText,
} from '../utils/format';
import {LongPressRecordWrapper} from './LongPressRecordWrapper';
import {SwipeableAcknowledgeBar} from './SwipeableAcknowledgeBar';

interface DebtorsViewProps {
  debtors: DebtorRecord[];
  settings: ShopSettings;
  onAddDebtor: () => void;
  onAddMoreOwing: (debtor: DebtorRecord) => void;
  onOpenDebtor: (
    debtor: DebtorRecord,
    focusEntryId?: string,
    readOnlyHistory?: boolean,
  ) => void;
  onAcknowledgePaid: (debtor: DebtorRecord) => void;
  onAcknowledgeRecordPaid: (
    debtor: DebtorRecord,
    entryId: string,
    remainingAmount: number,
    recordNum: number,
  ) => void;
  onDeleteOwingEntry: (debtorId: string, entryId: string) => void;
  onNotify: (msg: string) => void;
}

type DebtorFilter = 'owing' | 'overdue' | 'partial' | 'settled' | 'all';
type DebtorSort = 'oldest' | 'highest' | 'newest' | 'name';

export const DebtorsView: React.FC<DebtorsViewProps> = ({
  debtors,
  settings,
  onAddDebtor,
  onAddMoreOwing,
  onOpenDebtor,
  onAcknowledgePaid,
  onAcknowledgeRecordPaid,
  onDeleteOwingEntry,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<DebtorFilter>('owing');
  const [sortBy, setSortBy] = useState<DebtorSort>('oldest');
  const [pendingDeleteEntry, setPendingDeleteEntry] = useState<{
    debtorId: string;
    entryId: string;
    recordNum: number;
  } | null>(null);

  const sym = settings.currencySymbol;
  const overdueThreshold = getOverdueThreshold(settings);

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

  const summary = useMemo(() => {
    let outstanding = 0;
    let totalOwed = 0;
    let collected = 0;
    let owingCount = 0;
    let overdueCount = 0;
    let partialCount = 0;
    let longestOverdue: {debtor: DebtorRecord; days: number; balance: number} | null =
      null;

    for (const d of debtors) {
      const s = getDebtorStats(d);
      totalOwed += d.totalOwed;
      collected += s.totalPaid;
      if (s.balanceRemaining > 0) {
        outstanding += s.balanceRemaining;
        owingCount += 1;
        if (s.oldestUnpaidDays >= overdueThreshold) {
          overdueCount += 1;
          if (
            !longestOverdue ||
            s.oldestUnpaidDays > longestOverdue.days ||
            (s.oldestUnpaidDays === longestOverdue.days &&
              s.balanceRemaining > longestOverdue.balance)
          ) {
            longestOverdue = {
              debtor: d,
              days: s.oldestUnpaidDays,
              balance: s.balanceRemaining,
            };
          }
        }
      }
      if (s.status === 'partial') {
        partialCount += 1;
      }
    }
    return {
      outstanding,
      totalOwed,
      collected,
      owingCount,
      overdueCount,
      partialCount,
      longestOverdue,
    };
  }, [debtors, overdueThreshold]);

  const filtered = useMemo(() => {
    const q = normalizeSearchText(search);
    return debtors
      .map((d) => ({debtor: d, stats: getDebtorStats(d)}))
      .filter(({debtor, stats}) => {
        if (filter === 'owing' && stats.balanceRemaining <= 0) return false;
        if (
          filter === 'overdue' &&
          (stats.balanceRemaining <= 0 || stats.oldestUnpaidDays < overdueThreshold)
        ) {
          return false;
        }
        if (filter === 'partial' && stats.status !== 'partial') return false;
        if (filter === 'settled' && stats.balanceRemaining > 0) return false;
        if (q) {
          const allRowText = debtor.owingEntries
            .flatMap((e) => [
              e.recordedAt,
              formatDateLabel(e.recordedAt),
              ...e.rows.map((r) => `${r.quantity} ${r.item} ${r.price}`),
            ])
            .join(' ');
          const payText = debtor.payments.map((p) => `${p.note} ${p.amount}`).join(' ');
          const hay = normalizeSearchText(
            `${debtor.customerName} ${debtor.itemsSummary} ${allRowText} ${payText} ${debtor.totalOwed} ${stats.balanceRemaining}`,
          );
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'oldest') {
          const aUnpaid = a.stats.balanceRemaining > 0 ? 1 : 0;
          const bUnpaid = b.stats.balanceRemaining > 0 ? 1 : 0;
          if (aUnpaid !== bUnpaid) return bUnpaid - aUnpaid;
          if (b.stats.oldestUnpaidDays !== a.stats.oldestUnpaidDays) {
            return b.stats.oldestUnpaidDays - a.stats.oldestUnpaidDays;
          }
          return b.stats.balanceRemaining - a.stats.balanceRemaining;
        }
        if (sortBy === 'highest') {
          return b.stats.balanceRemaining - a.stats.balanceRemaining;
        }
        if (sortBy === 'name') {
          return a.debtor.customerName.localeCompare(b.debtor.customerName);
        }
        return b.debtor.updatedAt.localeCompare(a.debtor.updatedAt);
      });
  }, [debtors, search, filter, sortBy, overdueThreshold]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            People Owing Me
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Grouped by person name in spreadsheet rows &amp; columns with automatic totals.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            type="button"
            disabled={debtors.length === 0}
            onClick={() => {
              exportDebtorsCsv(debtors);
              onNotify('Debtors Excel CSV downloaded');
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onAddDebtor}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            <UserPlus className="h-4 w-4 shrink-0" />
            Record Owing
          </button>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-4">
        <div className="col-span-2 rounded-2xl border border-slate-200 bg-white p-3.5 sm:col-span-1 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Outstanding</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums dark:text-slate-100">
            {formatMoney(summary.outstanding, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Collected</p>
          <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums sm:text-xl dark:text-emerald-400">
            {formatMoney(summary.collected, sym)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Recorded</p>
          <p className="mt-1 font-mono text-base font-bold text-slate-700 tabular-nums sm:text-xl dark:text-slate-200">
            {formatMoney(summary.totalOwed, sym)}
          </p>
        </div>
      </section>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search person name or item..."
              aria-label="Search debtors"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-10 pl-10 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-950"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as DebtorSort)}
            aria-label="Sort debtors"
            className="h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-base font-medium text-slate-800 focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:bg-slate-950"
          >
            <option value="oldest">Longest owing (Oldest first)</option>
            <option value="highest">Highest balance</option>
            <option value="newest">Recently updated</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </div>

        <div
          role="group"
          aria-label="Debtor status filter"
          className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1 sm:grid-cols-5 dark:bg-slate-800"
        >
          {(
            [
              ['owing', `Owing (${summary.owingCount})`],
              ['overdue', `Overdue (${summary.overdueCount})`],
              ['partial', `Partial (${summary.partialCount})`],
              ['settled', 'Settled'],
              ['all', 'All'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[38px] rounded-lg px-1.5 py-1.5 text-[11px] font-semibold transition whitespace-nowrap sm:px-2 sm:text-xs ${
                filter === key
                  ? key === 'overdue'
                    ? 'bg-rose-700 text-white shadow-sm dark:bg-rose-600'
                    : 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-slate-100'
                  : key === 'overdue' && summary.overdueCount > 0
                    ? 'text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/60'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {summary.overdueCount > 0 && summary.longestOverdue && (
        <div className="flex flex-col gap-3 rounded-2xl border border-rose-200 bg-rose-50/90 p-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-4 dark:border-rose-800/70 dark:bg-rose-950/40">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-700 dark:text-rose-400" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-rose-950 sm:text-sm dark:text-rose-100">
                {summary.overdueCount}{' '}
                {summary.overdueCount === 1 ? 'person has' : 'people have'} been owing for{' '}
                {overdueThreshold}+ days
              </p>
              <p className="mt-0.5 text-xs text-rose-800 dark:text-rose-300">
                Longest: <strong>{summary.longestOverdue.debtor.customerName}</strong> (
                {formatOwingDuration(summary.longestOverdue.days)},{' '}
                {formatMoney(summary.longestOverdue.balance, sym)})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleCopyReminder(summary.longestOverdue!.debtor)}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-1.5 text-xs font-semibold text-rose-900 hover:bg-rose-100 whitespace-nowrap dark:border-rose-700 dark:bg-slate-900 dark:text-rose-200 dark:hover:bg-rose-950"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Reminder
            </button>
            {filter !== 'overdue' && (
              <button
                type="button"
                onClick={() => {
                  setFilter('overdue');
                  setSortBy('oldest');
                }}
                className="inline-flex min-h-[36px] items-center rounded-xl bg-rose-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-800 whitespace-nowrap dark:bg-rose-600 dark:hover:bg-rose-500"
              >
                Show Overdue
              </button>
            )}
          </div>
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <Users className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No debtors in this view
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {debtors.length === 0
              ? 'Tap Record Owing to add items owed by a customer.'
              : 'Switch tabs or clear your search to see other records.'}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {filtered.map(({debtor, stats}) => {
            const itemCount = getDebtorItemCount(debtor);
            const latestEntry = debtor.owingEntries[0];
            const entryStatsMap = getOwingEntriesStats(debtor);
            const isGroupSettled = stats.balanceRemaining <= 0;

            return (
              <section
                key={debtor.id}
                className={`overflow-hidden rounded-2xl border-2 shadow-sm ${
                  isGroupSettled
                    ? 'border-emerald-600 bg-emerald-50/40 dark:border-emerald-700 dark:bg-emerald-950/20'
                    : 'border-slate-400 bg-white dark:border-slate-700 dark:bg-slate-900'
                }`}
              >
                <SwipeableAcknowledgeBar
                  canAcknowledge={!isGroupSettled}
                  actionLabel="Acknowledge Paid"
                  amountLabel={formatMoney(stats.balanceRemaining, sym)}
                  surfaceClassName={
                    isGroupSettled
                      ? 'bg-emerald-800 text-white dark:bg-emerald-900'
                      : 'bg-slate-800 text-white dark:bg-slate-800'
                  }
                  wrapperClassName={
                    isGroupSettled
                      ? 'border-b-2 border-emerald-600 dark:border-emerald-700'
                      : 'border-b-2 border-slate-300 dark:border-slate-700'
                  }
                  onAcknowledge={() => onAcknowledgePaid(debtor)}
                >
                  <div className="flex flex-col gap-2.5 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <button
                      type="button"
                      onClick={() => onOpenDebtor(debtor, undefined, true)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                          isGroupSettled
                            ? 'bg-emerald-600 text-white ring-1 ring-emerald-300/40'
                            : stats.status === 'partial'
                              ? 'bg-amber-500/25 text-amber-200 ring-1 ring-amber-400/40'
                              : 'bg-slate-700 text-white ring-1 ring-white/20'
                        }`}
                      >
                        {debtor.customerName.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate text-base font-extrabold text-white">
                            {debtor.customerName}
                          </p>
                          {!isGroupSettled && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold whitespace-nowrap ${
                                stats.oldestUnpaidDays >= overdueThreshold * 2
                                  ? 'bg-rose-500 text-white'
                                  : stats.oldestUnpaidDays >= overdueThreshold
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-white/15 text-slate-100'
                              }`}
                            >
                              <Clock className="h-3 w-3 shrink-0" />
                              {stats.oldestUnpaidDays >= overdueThreshold
                                ? `Overdue · ${formatOwingDuration(stats.oldestUnpaidDays)}`
                                : stats.oldestUnpaidDays > 0
                                  ? `Owing ${formatOwingDuration(stats.oldestUnpaidDays)}`
                                  : 'Added today'}
                            </span>
                          )}
                        </div>
                        <p
                          className={`mt-0.5 truncate text-xs ${
                            isGroupSettled ? 'text-emerald-100' : 'text-slate-300'
                          }`}
                        >
                          <span>
                            Created{' '}
                            {formatDateTimeLabel(
                              latestEntry?.createdAt ?? debtor.createdAt,
                              latestEntry?.recordedAt,
                            )}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {itemCount} {itemCount === 1 ? 'item' : 'items'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>
                            {debtor.owingEntries.length}{' '}
                            {debtor.owingEntries.length === 1 ? 'record' : 'records'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span
                            className={`font-bold ${
                              isGroupSettled
                                ? 'text-emerald-200'
                                : stats.status === 'partial'
                                  ? 'text-amber-300'
                                  : 'text-white'
                            }`}
                          >
                            {isGroupSettled
                              ? 'Paid'
                              : stats.status === 'partial'
                                ? 'Partial paid'
                                : 'Unpaid'}
                          </span>
                        </p>
                        {!isGroupSettled && (
                          <p className="mt-0.5 text-[11px] font-medium text-emerald-300">
                            ← Slide left to acknowledge paid
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      {!isGroupSettled && (
                        <button
                          type="button"
                          onClick={() => handleCopyReminder(debtor)}
                          className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 sm:flex-initial whitespace-nowrap"
                        >
                          <Copy className="h-3.5 w-3.5 text-amber-300" />
                          Remind
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onAddMoreOwing(debtor)}
                        className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1 rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 sm:flex-initial whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5 text-emerald-300" />
                        Add Another
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onOpenDebtor(debtor, undefined, isGroupSettled)
                        }
                        className={`inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl px-3 py-1.5 text-xs font-bold transition sm:flex-initial whitespace-nowrap ${
                          isGroupSettled
                            ? 'bg-white text-emerald-900 hover:bg-emerald-50 dark:bg-emerald-500 dark:text-white dark:hover:bg-emerald-400'
                            : 'bg-emerald-500 text-white hover:bg-emerald-400'
                        }`}
                      >
                        {!isGroupSettled ? 'Pay' : 'View History'}
                      </button>
                    </div>
                  </div>
                </SwipeableAcknowledgeBar>

                <div
                  className={`space-y-3 p-3 sm:p-4 ${
                    isGroupSettled
                      ? 'bg-emerald-100/50 dark:bg-emerald-950/30'
                      : 'bg-slate-200/75 dark:bg-slate-950/60'
                  }`}
                >
                  {debtor.owingEntries.map((entry, entryIdx) => {
                    const recordNum = debtor.owingEntries.length - entryIdx;
                    const entryStats = entryStatsMap.get(entry.id) ?? {
                      paid: 0,
                      remaining: entry.totalAmount,
                      status: 'unpaid' as const,
                      daysOwing: 0,
                    };
                    const isRecordPaid = entryStats.status === 'settled';
                    const isRecordPartial = entryStats.status === 'partial';

                    const isDeleteOpen =
                      pendingDeleteEntry?.debtorId === debtor.id &&
                      pendingDeleteEntry.entryId === entry.id;

                    return (
                      <LongPressRecordWrapper
                        key={entry.id}
                        onLongPress={() =>
                          setPendingDeleteEntry({
                            debtorId: debtor.id,
                            entryId: entry.id,
                            recordNum,
                          })
                        }
                        className={`overflow-hidden rounded-xl border-2 shadow-xs transition-colors ${
                          isDeleteOpen
                            ? 'border-rose-500 bg-white dark:bg-slate-900'
                            : isRecordPaid
                              ? 'border-emerald-500 bg-emerald-50/90 dark:border-emerald-700 dark:bg-emerald-950/40'
                              : isRecordPartial
                                ? 'border-amber-400 bg-amber-50/40 dark:border-amber-600/80 dark:bg-amber-950/25'
                                : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
                        }`}
                      >
                        <SwipeableAcknowledgeBar
                          canAcknowledge={!isRecordPaid}
                          actionLabel="Acknowledge Paid"
                          amountLabel={formatMoney(entryStats.remaining, sym)}
                          compact
                          surfaceClassName={
                            isRecordPaid
                              ? 'bg-emerald-200/80 text-emerald-950 dark:bg-emerald-900/70 dark:text-emerald-100'
                              : isRecordPartial
                                ? 'bg-amber-100/90 text-amber-950 dark:bg-amber-950/70 dark:text-amber-100'
                                : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                          }
                          wrapperClassName={
                            isRecordPaid
                              ? 'border-b border-emerald-300 dark:border-emerald-800'
                              : isRecordPartial
                                ? 'border-b border-amber-300 dark:border-amber-800/80'
                                : 'border-b border-slate-200 dark:border-slate-700'
                          }
                          onAcknowledge={() =>
                            onAcknowledgeRecordPaid(
                              debtor,
                              entry.id,
                              entryStats.remaining,
                              recordNum,
                            )
                          }
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`text-xs font-bold ${
                                    isRecordPaid
                                      ? 'text-emerald-950 dark:text-emerald-100'
                                      : isRecordPartial
                                        ? 'text-amber-950 dark:text-amber-100'
                                        : 'text-slate-800 dark:text-slate-100'
                                  }`}
                                >
                                  Record #{recordNum}
                                </span>
                                {!isRecordPaid && (
                                  <span
                                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                      entryStats.daysOwing >= overdueThreshold * 2
                                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                                        : entryStats.daysOwing >= overdueThreshold
                                          ? 'bg-amber-200/80 text-amber-950 dark:bg-amber-800/70 dark:text-amber-100'
                                          : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                                    }`}
                                  >
                                    {entryStats.daysOwing > 0
                                      ? `Owing ${formatOwingDuration(entryStats.daysOwing)}`
                                      : 'Today'}
                                  </span>
                                )}
                                <span
                                  aria-hidden="true"
                                  className={`mx-0.5 ${
                                    isRecordPaid
                                      ? 'text-emerald-500 dark:text-emerald-400'
                                      : 'text-slate-400 dark:text-slate-500'
                                  }`}
                                >
                                  ·
                                </span>
                                <span
                                  className={`text-[11px] font-medium ${
                                    isRecordPaid
                                      ? 'text-emerald-800 dark:text-emerald-300'
                                      : isRecordPartial
                                        ? 'text-amber-800 dark:text-amber-300'
                                        : 'text-slate-500 dark:text-slate-400'
                                  }`}
                                >
                                  Created{' '}
                                  {formatDateTimeLabel(
                                    entry.createdAt ?? debtor.createdAt,
                                    entry.recordedAt,
                                  )}
                                </span>
                              </div>
                              <p
                                className={`mt-0.5 text-[10px] font-medium ${
                                  isRecordPaid
                                    ? 'text-emerald-800/80 dark:text-emerald-300/80'
                                    : isRecordPartial
                                      ? 'text-amber-800/80 dark:text-amber-300/80'
                                      : 'text-slate-500 dark:text-slate-400'
                                }`}
                              >
                                {!isRecordPaid ? (
                                  <>
                                    <span className="md:hidden">
                                      ← Slide left to acknowledge paid · Hold to delete
                                    </span>
                                    <span className="hidden md:inline">
                                      ← Slide left to acknowledge paid · Hold or click ⋮ to delete
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <span className="md:hidden">Hold to delete</span>
                                    <span className="hidden md:inline">
                                      Hold or click ⋮ to delete
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {isRecordPaid ? (
                                <span className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-emerald-600">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Paid
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenDebtor(debtor, entry.id);
                                  }}
                                  className="inline-flex min-h-[28px] items-center rounded-lg bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
                                >
                                  Pay ({formatMoney(entryStats.remaining, sym)})
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDeleteEntry(
                                    isDeleteOpen
                                      ? null
                                      : {
                                          debtorId: debtor.id,
                                          entryId: entry.id,
                                          recordNum,
                                        },
                                  );
                                }}
                                aria-label={`Options for Record #${recordNum}`}
                                aria-expanded={isDeleteOpen}
                                title="Record options"
                                className={`hidden md:inline-flex h-10 w-10 items-center justify-center rounded-lg transition ${
                                  isDeleteOpen
                                    ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/60 dark:text-rose-200'
                                    : isRecordPaid
                                      ? 'text-emerald-900 hover:bg-emerald-300/60 dark:text-emerald-200 dark:hover:bg-emerald-800/60'
                                      : isRecordPartial
                                        ? 'text-amber-900 hover:bg-amber-200/70 dark:text-amber-200 dark:hover:bg-amber-900/60'
                                        : 'text-slate-600 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100'
                                }`}
                              >
                                <MoreVertical className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        </SwipeableAcknowledgeBar>

                        {isDeleteOpen && (
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-3 py-2.5 dark:border-rose-800/70 dark:bg-rose-950/50">
                            <span className="text-xs font-bold text-rose-900 dark:text-rose-200">
                              Delete Record #{recordNum}?
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setPendingDeleteEntry(null)}
                                className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setPendingDeleteEntry(null);
                                  onDeleteOwingEntry(debtor.id, entry.id);
                                }}
                                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-700 px-3 py-1 text-xs font-bold text-white hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                Delete
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="overflow-x-auto overscroll-x-contain">
                          <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                            <thead>
                              <tr
                                className={`border-b text-[10px] font-bold ${
                                  isRecordPaid
                                    ? 'border-emerald-200 bg-emerald-100/90 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                                    : isRecordPartial
                                      ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/70 dark:bg-amber-950/40 dark:text-amber-300'
                                      : 'border-slate-200 bg-slate-100/90 text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400'
                                }`}
                              >
                                <th
                                  className={`sticky left-0 z-10 w-[36px] border-r px-2 py-1 text-center ${
                                    isRecordPaid
                                      ? 'border-emerald-300 bg-emerald-200 dark:border-emerald-800 dark:bg-emerald-950'
                                      : isRecordPartial
                                        ? 'border-amber-300 bg-amber-100 dark:border-amber-800 dark:bg-amber-950'
                                        : 'border-slate-300 bg-slate-200 dark:border-slate-700 dark:bg-slate-800'
                                  }`}
                                />
                                <th
                                  className={`border-r px-2.5 py-1 text-center ${
                                    isRecordPaid
                                      ? 'border-emerald-200 dark:border-emerald-800'
                                      : isRecordPartial
                                        ? 'border-amber-200 dark:border-amber-800/70'
                                        : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  A
                                </th>
                                <th
                                  className={`border-r px-2.5 py-1 text-center ${
                                    isRecordPaid
                                      ? 'border-emerald-200 dark:border-emerald-800'
                                      : isRecordPartial
                                        ? 'border-amber-200 dark:border-amber-800/70'
                                        : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  B
                                </th>
                                <th
                                  className={`border-r px-2.5 py-1 text-center ${
                                    isRecordPaid
                                      ? 'border-emerald-200 dark:border-emerald-800'
                                      : isRecordPartial
                                        ? 'border-amber-200 dark:border-amber-800/70'
                                        : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  C
                                </th>
                                <th className="px-2.5 py-1 text-center">D</th>
                              </tr>
                              <tr
                                className={`border-b text-[11px] font-bold ${
                                  isRecordPaid
                                    ? 'border-emerald-300 bg-emerald-100 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-100'
                                    : isRecordPartial
                                      ? 'border-amber-300 bg-amber-50/90 text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-100'
                                      : 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                }`}
                              >
                                <th
                                  className={`sticky left-0 z-10 w-[36px] border-r px-2 py-2 text-center ${
                                    isRecordPaid
                                      ? 'border-emerald-300 bg-emerald-200 dark:border-emerald-800 dark:bg-emerald-950'
                                      : isRecordPartial
                                        ? 'border-amber-300 bg-amber-100 dark:border-amber-800 dark:bg-amber-950'
                                        : 'border-slate-300 bg-slate-200 dark:border-slate-700 dark:bg-slate-800'
                                  }`}
                                >
                                  #
                                </th>
                                <th
                                  className={`w-[92px] border-r px-2.5 py-2 ${
                                    isRecordPaid
                                      ? 'border-emerald-200 dark:border-emerald-800'
                                      : isRecordPartial
                                        ? 'border-amber-200 dark:border-amber-800/70'
                                        : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  Quantity
                                </th>
                                <th
                                  className={`min-w-[140px] border-r px-2.5 py-2 ${
                                    isRecordPaid
                                      ? 'border-emerald-200 dark:border-emerald-800'
                                      : isRecordPartial
                                        ? 'border-amber-200 dark:border-amber-800/70'
                                        : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  Item
                                </th>
                                <th
                                  className={`w-[96px] border-r px-2.5 py-2 text-right ${
                                    isRecordPaid
                                      ? 'border-emerald-200 dark:border-emerald-800'
                                      : isRecordPartial
                                        ? 'border-amber-200 dark:border-amber-800/70'
                                        : 'border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  Unit Price
                                </th>
                                <th className="w-[104px] px-2.5 py-2 text-right">
                                  Price
                                </th>
                              </tr>
                            </thead>
                            <tbody
                              className={`divide-y ${
                                isRecordPaid
                                  ? 'divide-emerald-200 dark:divide-emerald-800/70'
                                  : isRecordPartial
                                    ? 'divide-amber-200 dark:divide-amber-800/50'
                                    : 'divide-slate-200 dark:divide-slate-800'
                              }`}
                            >
                              {entry.rows.map((row, rowIdx) => (
                                <tr
                                  key={row.id}
                                  className={
                                    isRecordPaid
                                      ? 'bg-emerald-50/70 dark:bg-emerald-950/25'
                                      : 'dark:bg-slate-900'
                                  }
                                >
                                  <td
                                    className={`sticky left-0 z-10 border-r px-2 py-2.5 text-center font-mono text-[11px] font-semibold ${
                                      isRecordPaid
                                        ? 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                        : isRecordPartial
                                          ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
                                          : 'border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    {rowIdx + 1}
                                  </td>
                                  <td
                                    className={`border-r px-2.5 py-2.5 font-medium whitespace-nowrap ${
                                      isRecordPaid
                                        ? 'border-emerald-200 text-emerald-900 dark:border-emerald-800/70 dark:text-emerald-200'
                                        : isRecordPartial
                                          ? 'border-amber-200 text-slate-700 dark:border-amber-800/50 dark:text-slate-300'
                                          : 'border-slate-200 text-slate-700 dark:border-slate-800 dark:text-slate-300'
                                    }`}
                                  >
                                    {row.quantity}
                                  </td>
                                  <td
                                    className={`border-r px-2.5 py-2.5 font-semibold ${
                                      isRecordPaid
                                        ? 'border-emerald-200 text-emerald-950 dark:border-emerald-800/70 dark:text-emerald-100'
                                        : isRecordPartial
                                          ? 'border-amber-200 text-slate-900 dark:border-amber-800/50 dark:text-slate-100'
                                          : 'border-slate-200 text-slate-900 dark:border-slate-800 dark:text-slate-100'
                                    }`}
                                  >
                                    {row.item}
                                  </td>
                                  <td
                                    className={`border-r px-2.5 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                                      isRecordPaid
                                        ? 'border-emerald-200 text-emerald-800 dark:border-emerald-800/70 dark:text-emerald-300'
                                        : isRecordPartial
                                          ? 'border-amber-200 text-slate-600 dark:border-amber-800/50 dark:text-slate-400'
                                          : 'border-slate-200 text-slate-600 dark:border-slate-800 dark:text-slate-400'
                                    }`}
                                  >
                                    {row.unitPrice !== undefined
                                      ? formatMoney(row.unitPrice, sym)
                                      : '—'}
                                  </td>
                                  <td
                                    className={`px-2.5 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                                      isRecordPaid
                                        ? 'text-emerald-900 dark:text-emerald-200'
                                        : 'text-slate-900 dark:text-slate-100'
                                    }`}
                                  >
                                    {formatMoney(row.price, sym)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr
                                className={`border-t ${
                                  isRecordPaid
                                    ? 'border-emerald-300 bg-emerald-200/70 dark:border-emerald-800 dark:bg-emerald-900/50'
                                    : isRecordPartial
                                      ? 'border-amber-300 bg-amber-100/80 dark:border-amber-800/70 dark:bg-amber-950/60'
                                      : 'border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800/80'
                                }`}
                              >
                                <td
                                  className={`sticky left-0 z-10 border-r px-2 py-2 text-center font-mono text-[10px] font-bold ${
                                    isRecordPaid
                                      ? 'border-emerald-300 bg-emerald-300 text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-200'
                                      : isRecordPartial
                                        ? 'border-amber-300 bg-amber-200 text-amber-950 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
                                        : 'border-slate-300 bg-slate-200 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  Σ
                                </td>
                                <td
                                  colSpan={3}
                                  className={`border-r px-3 py-2 text-right text-[11px] font-bold ${
                                    isRecordPaid
                                      ? 'border-emerald-300 text-emerald-950 dark:border-emerald-800 dark:text-emerald-200'
                                      : isRecordPartial
                                        ? 'border-amber-300 text-amber-950 dark:border-amber-800/70 dark:text-amber-200'
                                        : 'border-slate-200 text-slate-600 dark:border-slate-700 dark:text-slate-300'
                                  }`}
                                >
                                  {isRecordPaid
                                    ? `Record #${recordNum} Paid in Full`
                                    : isRecordPartial
                                      ? `Total ${formatMoney(entry.totalAmount, sym)} · Paid ${formatMoney(entryStats.paid, sym)} · Remaining`
                                      : `Record #${recordNum} Total`}
                                </td>
                                <td
                                  className={`px-2.5 py-2 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                                    isRecordPaid
                                      ? 'text-emerald-900 dark:text-emerald-200'
                                      : isRecordPartial
                                        ? 'text-amber-950 dark:text-amber-200'
                                        : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {isRecordPartial
                                    ? formatMoney(entryStats.remaining, sym)
                                    : formatMoney(entry.totalAmount, sym)}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </LongPressRecordWrapper>
                    );
                  })}
                </div>

                <div
                  className={`flex flex-wrap items-center justify-between gap-2 border-t-2 px-4 py-2.5 text-xs ${
                    isGroupSettled
                      ? 'border-emerald-600 bg-emerald-800 text-white dark:border-emerald-700 dark:bg-emerald-900'
                      : 'border-slate-300 bg-slate-800 text-white dark:border-slate-700 dark:bg-slate-800'
                  }`}
                >
                  <span
                    className={`font-semibold ${
                      isGroupSettled ? 'text-emerald-100' : 'text-slate-200'
                    }`}
                  >
                    End of {debtor.customerName}
                    {' · '}
                    {stats.totalPaid > 0
                      ? `Total ${formatMoney(debtor.totalOwed, sym)} · Paid ${formatMoney(stats.totalPaid, sym)}`
                      : `${debtor.owingEntries.length} ${debtor.owingEntries.length === 1 ? 'record' : 'records'}`}
                  </span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${
                      isGroupSettled
                        ? 'text-emerald-200'
                        : stats.status === 'partial'
                          ? 'text-amber-300'
                          : 'text-white'
                    }`}
                  >
                    {isGroupSettled
                      ? `Paid in Full (${formatMoney(0, sym)})`
                      : `Balance: ${formatMoney(stats.balanceRemaining, sym)}`}
                  </span>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
