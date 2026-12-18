import React, {useMemo, useState} from 'react';
import {
  Copy,
  Edit3,
  FileSpreadsheet,
  MoreVertical,
  Plus,
  Search,
  ShoppingBag,
  X,
} from 'lucide-react';
import type {MarketPurchase, ShopSettings} from '../types';
import {
  comparePurchasesNewestFirst,
  formatDateLabel,
  formatDateTimeLabel,
  formatMoney,
  getLatestPurchasesByItem,
  getMonthStartISODate,
  getTodayISODate,
  getWeekAgoISODate,
  normalizeSearchText,
  resolveGoodsUnitPrice,
} from '../utils/format';
import {exportPurchasesCsv} from '../utils/export';
import {LongPressRecordWrapper} from './LongPressRecordWrapper';

interface MarketViewProps {
  purchases: MarketPurchase[];
  settings: ShopSettings;
  onAddPurchaseSheet: () => void;
  onEditTrip: (items: MarketPurchase[]) => void;
  onDuplicateTrip: (items: MarketPurchase[]) => void;
  onNotify: (msg: string) => void;
}

type DateRangeFilter = 'all' | 'today' | 'week' | 'month';

export const MarketView: React.FC<MarketViewProps> = ({
  purchases,
  settings,
  onAddPurchaseSheet,
  onEditTrip,
  onDuplicateTrip,
  onNotify,
}) => {
  const [search, setSearch] = useState('');
  const [dateRange, setDateRange] = useState<DateRangeFilter>('all');
  const [pendingEditKey, setPendingEditKey] = useState<string | null>(null);

  const sym = settings.currencySymbol;
  const today = getTodayISODate();
  const weekAgo = getWeekAgoISODate();
  const monthStart = getMonthStartISODate();

  const trimmedQuery = normalizeSearchText(search);

  const filtered = useMemo(() => {
    return purchases
      .filter((p) => {
        if (dateRange === 'today' && p.purchasedAt !== today) return false;
        if (dateRange === 'week' && p.purchasedAt < weekAgo) return false;
        if (dateRange === 'month' && p.purchasedAt < monthStart) return false;
        if (trimmedQuery) {
          const hay = normalizeSearchText(
            `${p.quantity} ${p.itemName} ${p.supplierOrMarket} ${p.notes} ${p.purchasedAt} ${formatDateLabel(p.purchasedAt)} ${p.totalAmount}`,
          );
          if (!hay.includes(trimmedQuery)) return false;
        }
        return true;
      })
      .sort(comparePurchasesNewestFirst);
  }, [purchases, trimmedQuery, dateRange, today, weekAgo, monthStart]);

  const latestMatchingGoods = useMemo(() => {
    if (!trimmedQuery) return [];
    return getLatestPurchasesByItem(filtered);
  }, [filtered, trimmedQuery]);

  const openFullSheetForPurchase = (purchase: MarketPurchase) => {
    if (purchase.tripId) {
      const sheetItems = purchases.filter((p) => p.tripId === purchase.tripId);
      onEditTrip(sheetItems.length > 0 ? sheetItems : [purchase]);
    } else {
      onEditTrip([purchase]);
    }
  };

  const filteredTotal = useMemo(
    () => filtered.reduce((sum, p) => sum + p.totalAmount, 0),
    [filtered],
  );

  const groupedTrips = useMemo(() => {
    const groups: Array<{
      key: string;
      purchasedAt: string;
      createdAt: string;
      supplierOrMarket: string;
      notes: string;
      total: number;
      items: MarketPurchase[];
    }> = [];
    const map = new Map<
      string,
      {
        key: string;
        purchasedAt: string;
        createdAt: string;
        supplierOrMarket: string;
        notes: string;
        total: number;
        items: MarketPurchase[];
      }
    >();

    for (const p of filtered) {
      const groupKey = p.tripId
        ? p.tripId
        : `${p.purchasedAt}__${p.supplierOrMarket.trim().toLowerCase()}`;
      let group = map.get(groupKey);
      if (!group) {
        group = {
          key: groupKey,
          purchasedAt: p.purchasedAt,
          createdAt: p.createdAt,
          supplierOrMarket: p.supplierOrMarket,
          notes: p.notes,
          total: 0,
          items: [],
        };
        map.set(groupKey, group);
        groups.push(group);
      }
      group.items.push(p);
      group.total += p.totalAmount;
      if (p.createdAt && p.createdAt < group.createdAt) {
        group.createdAt = p.createdAt;
      }
      if (!group.notes && p.notes) {
        group.notes = p.notes;
      }
    }
    return groups;
  }, [filtered]);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Goods
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Excel-style goods sheets for single or multi-item buying runs.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() => {
              exportPurchasesCsv(filtered);
              onNotify('Goods CSV sheet downloaded');
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onAddPurchaseSheet}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
          >
            <Plus className="h-4 w-4 shrink-0" />
            Record Goods
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 sm:p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search goods, supplier, or market..."
              aria-label="Search goods"
              className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 pr-10 pl-10 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute top-1/2 right-1 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Timeframe filter"
            className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800"
          >
            {(
              [
                ['all', 'All'],
                ['today', 'Today'],
                ['week', '7 Days'],
                ['month', 'Month'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setDateRange(key)}
                className={`min-h-[38px] rounded-lg px-2 py-1.5 text-[11px] font-semibold transition whitespace-nowrap sm:px-2.5 sm:text-xs ${
                  dateRange === key
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-sm">
        <span className="text-slate-600 dark:text-slate-400">
          <strong className="text-slate-900 tabular-nums dark:text-slate-100">
            {filtered.length}
          </strong>{' '}
          {filtered.length === 1 ? 'item' : 'items'} ·{' '}
          <strong className="text-slate-900 tabular-nums dark:text-slate-100">
            {groupedTrips.length}
          </strong>{' '}
          {groupedTrips.length === 1 ? 'sheet' : 'sheets'} ·{' '}
          <span className="md:hidden">Long-press a record to edit</span>
          <span className="hidden md:inline">Long-press or click ⋮ to edit</span>
        </span>
        <span className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
          Total: {formatMoney(filteredTotal, sym)}
        </span>
      </div>

      {trimmedQuery && latestMatchingGoods.length > 0 && (
        <section
          aria-label="Most recent matching goods"
          className="overflow-hidden rounded-2xl border border-emerald-200 bg-white dark:border-emerald-800/70 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-100 bg-emerald-50/70 px-4 py-3 dark:border-emerald-900/60 dark:bg-emerald-950/40 sm:px-5">
            <div>
              <h2 className="text-sm font-bold text-emerald-950 dark:text-emerald-200">
                Most Recent Goods ({latestMatchingGoods.length})
              </h2>
              <p className="text-xs text-emerald-800 dark:text-emerald-300">
                Showing the latest record for each good ·{' '}
                <span className="md:hidden">long-press to edit</span>
                <span className="hidden md:inline">long-press or click ⋮ to edit</span>
              </p>
            </div>
          </div>

          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {latestMatchingGoods.map(({key, latest, previousCount}) => {
              const unitPrice = resolveGoodsUnitPrice(latest);
              const editKey = `latest:${latest.id}`;
              const isPendingEdit = pendingEditKey === editKey;
              return (
                <li key={key}>
                  <LongPressRecordWrapper
                    onLongPress={() => setPendingEditKey(editKey)}
                    className={`px-4 py-3.5 transition sm:px-5 ${
                      isPendingEdit ? 'bg-emerald-50/60 dark:bg-emerald-950/40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                          {latest.itemName}
                        </p>
                        <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            {previousCount > 0
                              ? `Latest · ${previousCount} earlier ${previousCount === 1 ? 'buy' : 'buys'}`
                              : 'Latest record'}
                          </span>
                          <span aria-hidden="true"> · </span>
                          <span>{latest.quantity}</span>
                          {latest.supplierOrMarket && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{latest.supplierOrMarket}</span>
                            </>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span>{formatDateLabel(latest.purchasedAt)}</span>
                          <span aria-hidden="true"> · </span>
                          <span>{formatDateTimeLabel(latest.createdAt, latest.purchasedAt)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <p className="font-mono text-sm font-bold text-slate-900 tabular-nums dark:text-slate-100">
                            {unitPrice !== null
                              ? formatMoney(unitPrice, sym)
                              : formatMoney(latest.totalAmount, sym)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {unitPrice !== null ? 'Unit price' : 'Total'}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            setPendingEditKey(isPendingEdit ? null : editKey)
                          }
                          aria-label={`Options for ${latest.itemName}`}
                          aria-expanded={isPendingEdit}
                          title="Record options"
                          className={`hidden md:inline-flex h-10 w-10 items-center justify-center rounded-xl border transition ${
                            isPendingEdit
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
                          }`}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {isPendingEdit && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-white px-3 py-2 dark:border-emerald-800 dark:bg-slate-800">
                        <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                          Edit this goods sheet?
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPendingEditKey(null)}
                            className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingEditKey(null);
                              openFullSheetForPurchase(latest);
                            }}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        </div>
                      </div>
                    )}
                  </LongPressRecordWrapper>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {groupedTrips.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
          <ShoppingBag className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <p className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No matching goods sheets
          </p>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {purchases.length === 0
              ? 'Tap Record Goods to enter items bought in spreadsheet format.'
              : 'Try clearing your search or switching the date filter.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedTrips.map((group) => {
            const sheetEditKey = `sheet:${group.key}`;
            const isPendingEdit = pendingEditKey === sheetEditKey;
            return (
              <section
                key={group.key}
                className={`overflow-hidden rounded-2xl border bg-white transition dark:bg-slate-900 ${
                  isPendingEdit
                    ? 'border-emerald-500 ring-2 ring-emerald-600/20'
                    : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <LongPressRecordWrapper
                  onLongPress={() => setPendingEditKey(sheetEditKey)}
                >
                  <div className="flex flex-col gap-2.5 border-b border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/70 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">
                        {formatDateLabel(group.purchasedAt)}
                        {group.supplierOrMarket ? ` · ${group.supplierOrMarket}` : ''}
                      </h2>
                      <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                        <span>Created {formatDateTimeLabel(group.createdAt, group.purchasedAt)}</span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                        </span>
                        {group.notes && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span>{group.notes}</span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center justify-end gap-2 sm:shrink-0">
                      <button
                        type="button"
                        onClick={() => onDuplicateTrip(group.items)}
                        className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                      >
                        <Copy className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                        Buy Again
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setPendingEditKey(isPendingEdit ? null : sheetEditKey)
                        }
                        aria-label={`Options for ${formatDateLabel(group.purchasedAt)} goods sheet`}
                        aria-expanded={isPendingEdit}
                        title="Sheet options"
                        className={`hidden md:inline-flex min-h-[40px] w-10 items-center justify-center rounded-xl border transition ${
                          isPendingEdit
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
                        }`}
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {isPendingEdit && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50/80 px-4 py-2.5 dark:border-emerald-800 dark:bg-emerald-950/50 sm:px-5">
                      <span className="text-xs font-semibold text-emerald-950 dark:text-emerald-200">
                        Edit this goods sheet?
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setPendingEditKey(null)}
                          className="inline-flex min-h-[38px] items-center rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPendingEditKey(null);
                            openFullSheetForPurchase(group.items[0]);
                          }}
                          className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-emerald-700 px-3.5 py-1 text-xs font-semibold text-white hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit Sheet
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="overflow-x-auto overscroll-x-contain">
                    <table className="w-full min-w-[460px] border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-100/90 text-[10px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400">
                          <th className="sticky left-0 z-10 w-[36px] border-r border-slate-300 bg-slate-200 px-2 py-1 text-center dark:border-slate-700 dark:bg-slate-800" />
                          <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                            A
                          </th>
                          <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                            B
                          </th>
                          <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                            C
                          </th>
                          <th className="px-2.5 py-1 text-center">D</th>
                        </tr>
                        <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                          <th className="sticky left-0 z-10 w-[36px] border-r border-slate-300 bg-slate-200 px-2 py-2 text-center dark:border-slate-700 dark:bg-slate-800">
                            #
                          </th>
                          <th className="w-[92px] border-r border-slate-200 px-2.5 py-2 dark:border-slate-700">
                            Quantity
                          </th>
                          <th className="min-w-[150px] border-r border-slate-200 px-2.5 py-2 dark:border-slate-700">
                            Item
                          </th>
                          <th className="w-[96px] border-r border-slate-200 px-2.5 py-2 text-right dark:border-slate-700">
                            Unit Price
                          </th>
                          <th className="w-[104px] px-2.5 py-2 text-right">
                            Price
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                        {group.items.map((item, idx) => {
                          const unitPrice = resolveGoodsUnitPrice(item);
                          return (
                            <tr
                              key={item.id}
                              className={`transition ${
                                trimmedQuery ? 'bg-emerald-50/35 dark:bg-emerald-950/25' : ''
                              }`}
                            >
                              <td className="sticky left-0 z-10 border-r border-slate-300 bg-slate-100 px-2 py-2.5 text-center font-mono text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                                {idx + 1}
                              </td>
                              <td className="border-r border-slate-200 px-2.5 py-2.5 font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300 whitespace-nowrap">
                                {item.quantity}
                              </td>
                              <td className="border-r border-slate-200 px-2.5 py-2.5 font-semibold text-slate-900 dark:border-slate-800 dark:text-slate-100">
                                {item.itemName}
                              </td>
                              <td className="border-r border-slate-200 px-2.5 py-2.5 text-right font-mono font-bold text-slate-900 tabular-nums dark:border-slate-800 dark:text-slate-100 whitespace-nowrap">
                                {unitPrice !== null ? formatMoney(unitPrice, sym) : '—'}
                              </td>
                              <td className="px-2.5 py-2.5 text-right font-mono text-slate-600 tabular-nums dark:text-slate-300 whitespace-nowrap">
                                {formatMoney(item.totalAmount, sym)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-300 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
                          <td className="sticky left-0 z-10 border-r border-slate-300 bg-slate-200 px-2 py-2.5 text-center font-mono text-[10px] font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            Σ
                          </td>
                          <td
                            colSpan={3}
                            className="border-r border-slate-200 px-3 py-2.5 text-right text-xs font-bold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                          >
                            Sheet Total ({group.items.length}{' '}
                            {group.items.length === 1 ? 'row' : 'rows'})
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono text-sm font-bold text-emerald-700 tabular-nums dark:text-emerald-400 whitespace-nowrap">
                            {formatMoney(group.total, sym)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </LongPressRecordWrapper>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
