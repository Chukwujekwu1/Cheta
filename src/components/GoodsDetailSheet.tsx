import React, {useEffect, useMemo, useRef, useState} from 'react';
import {X} from 'lucide-react';
import type {MarketPurchase, ShopSettings} from '../types';
import {
  comparePurchasesNewestFirst,
  formatDateLabel,
  formatDateTimeLabel,
  formatMoney,
  normalizeGoodsKey,
  resolveGoodsUnitPrice,
} from '../utils/format';

interface GoodsDetailSheetProps {
  purchase: MarketPurchase | null;
  allPurchases: MarketPurchase[];
  settings: ShopSettings;
  onClose: () => void;
}

export const GoodsDetailSheet: React.FC<GoodsDetailSheetProps> = ({
  purchase,
  allPurchases,
  settings,
  onClose,
}) => {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
    startY: number;
    startX: number;
    startedAt: number;
    fromHeader: boolean;
    active: boolean;
    rejected: boolean;
  } | null>(null);
  const latestDragYRef = useRef(0);

  useEffect(() => {
    setDragY(0);
    setIsDragging(false);
    latestDragYRef.current = 0;
    dragStateRef.current = null;
  }, [purchase?.id]);

  useEffect(() => {
    if (!purchase) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [purchase, onClose]);

  const updateDragY = (next: number) => {
    latestDragYRef.current = next;
    setDragY(next);
  };

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const finishDrag = () => {
    const state = dragStateRef.current;
    dragStateRef.current = null;
    if (!state || !state.active) {
      setIsDragging(false);
      return;
    }

    const currentY = latestDragYRef.current;
    const elapsed = Date.now() - state.startedAt;
    const isQuickFlick = currentY >= 48 && elapsed < 260;

    setIsDragging(false);
    if (currentY >= 100 || isQuickFlick) {
      updateDragY(0);
      onCloseRef.current();
    } else {
      updateDragY(0);
    }
  };

  useEffect(() => {
    if (!isDragging) return;
    const handleMouseMove = (e: MouseEvent) => {
      const state = dragStateRef.current;
      if (!state || state.rejected) return;
      const dy = e.clientY - state.startY;
      if (dy > 0) {
        updateDragY(dy);
      } else {
        updateDragY(0);
      }
    };
    const handleMouseUp = () => finishDrag();

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  const {sheetItems, sheetTotal, itemHistory} = useMemo(() => {
    if (!purchase) {
      return {sheetItems: [], sheetTotal: 0, itemHistory: []};
    }

    const sameTrip = purchase.tripId
      ? allPurchases.filter((p) => p.tripId === purchase.tripId)
      : [purchase];
    const itemsInSheet = sameTrip.length > 0 ? sameTrip : [purchase];
    const total = itemsInSheet.reduce((sum, item) => sum + item.totalAmount, 0);

    const key = normalizeGoodsKey(purchase.itemName);
    const history = key
      ? allPurchases
          .filter((p) => normalizeGoodsKey(p.itemName) === key)
          .sort(comparePurchasesNewestFirst)
      : [purchase];

    return {
      sheetItems: itemsInSheet,
      sheetTotal: Number(total.toFixed(2)),
      itemHistory: history,
    };
  }, [purchase, allPurchases]);

  if (!purchase) return null;

  const sym = settings.currencySymbol;
  const unitPrice = resolveGoodsUnitPrice(purchase);
  const backdropOpacity = Math.max(0.15, 1 - dragY / 380);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const t = e.touches[0];
    const scrollEl = scrollContainerRef.current;
    const insideScroll = scrollEl ? scrollEl.contains(e.target as Node) : false;
    const atTop = !scrollEl || scrollEl.scrollTop <= 0;

    if (insideScroll && !atTop) {
      dragStateRef.current = null;
      return;
    }

    dragStateRef.current = {
      startY: t.clientY,
      startX: t.clientX,
      startedAt: Date.now(),
      fromHeader: !insideScroll,
      active: false,
      rejected: false,
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state || state.rejected) return;

    const t = e.touches[0];
    const dy = t.clientY - state.startY;
    const dx = t.clientX - state.startX;

    if (!state.active) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        state.rejected = true;
        return;
      }
      if (!state.fromHeader && dy < -6) {
        state.rejected = true;
        return;
      }
      if (dy > 8) {
        const scrollEl = scrollContainerRef.current;
        if (!state.fromHeader && scrollEl && scrollEl.scrollTop > 0) {
          state.rejected = true;
          return;
        }
        state.active = true;
        setIsDragging(true);
      } else {
        return;
      }
    }

    if (state.active) {
      if (dy > 0) {
        updateDragY(dy);
      } else {
        updateDragY(0);
      }
    }
  };

  const handleHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('button')) return;
    dragStateRef.current = {
      startY: e.clientY,
      startX: e.clientX,
      startedAt: Date.now(),
      fromHeader: true,
      active: true,
      rejected: false,
    };
    setIsDragging(true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="goods-detail-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        backgroundColor: `rgba(0, 0, 0, ${0.5 * backdropOpacity})`,
      }}
      className="fixed inset-0 z-50 flex items-end justify-center backdrop-blur-xs transition-colors sm:items-center sm:p-4"
    >
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishDrag}
        onTouchCancel={finishDrag}
        style={{
          transform: `translateY(${dragY}px)`,
          transition: isDragging
            ? 'none'
            : 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)',
          touchAction: isDragging ? 'none' : undefined,
        }}
        className={`${
          isDragging || dragY > 0 ? '' : 'animate-sheet-up '
        }flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-3xl bg-white shadow-xl dark:border dark:border-slate-800 dark:bg-slate-900 sm:max-w-lg sm:rounded-2xl`}
      >
        <div
          onMouseDown={handleHeaderMouseDown}
          className="cursor-grab touch-none select-none active:cursor-grabbing"
        >
          {/* Mobile grab handle */}
          <div className="flex justify-center pt-2.5 sm:hidden" aria-hidden="true">
            <span className="h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />
          </div>

          {/* Header */}
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-3.5 dark:border-slate-800 sm:px-5 sm:py-4">
            <div className="min-w-0">
              <h2
                id="goods-detail-title"
                className="truncate text-lg font-bold text-slate-900 dark:text-slate-100"
              >
                {purchase.itemName}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                <span>{formatDateLabel(purchase.purchasedAt)}</span>
                <span aria-hidden="true"> · </span>
                <span>{formatDateTimeLabel(purchase.createdAt, purchase.purchasedAt)}</span>
                {purchase.supplierOrMarket && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{purchase.supplierOrMarket}</span>
                  </>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close goods details"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div
          ref={scrollContainerRef}
          className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain p-4 pb-6 pb-safe sm:p-5"
        >
          {/* Unified 3-cell quantity / unit price / total strip */}
          <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="border-r border-slate-200 p-3.5 dark:border-slate-800">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Quantity Bought
              </p>
              <p className="mt-1 text-base font-bold text-slate-900 break-words dark:text-slate-100">
                {purchase.quantity || '1'}
              </p>
            </div>

            <div className="border-r border-slate-200 p-3.5 dark:border-slate-800">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Unit Price
              </p>
              <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums dark:text-slate-100">
                {unitPrice !== null ? formatMoney(unitPrice, sym) : '—'}
              </p>
            </div>

            <div className="bg-emerald-50/60 p-3.5 dark:bg-emerald-950/50">
              <p className="text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                Total Paid
              </p>
              <p className="mt-1 font-mono text-base font-bold text-emerald-800 tabular-nums dark:text-emerald-300">
                {formatMoney(purchase.totalAmount, sym)}
              </p>
            </div>
          </div>

          {/* Record Metadata */}
          <dl className="divide-y divide-slate-100 border-y border-slate-100 text-sm dark:divide-slate-800 dark:border-slate-800">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Purchase Date
              </dt>
              <dd className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {formatDateLabel(purchase.purchasedAt)} ({purchase.purchasedAt})
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Supplier / Market
              </dt>
              <dd className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {purchase.supplierOrMarket || 'Not specified'}
              </dd>
            </div>
            {purchase.notes && (
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
                  Notes
                </dt>
                <dd className="text-right text-xs text-slate-800 dark:text-slate-200">
                  {purchase.notes}
                </dd>
              </div>
            )}
          </dl>

          {/* Other items in the same sheet (if multi-item sheet) */}
          {sheetItems.length > 1 && (
            <section>
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">
                  All Goods on This Sheet ({sheetItems.length})
                </h3>
                <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
                  Sheet Total: {formatMoney(sheetTotal, sym)}
                </span>
              </div>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/80">
                {sheetItems.map((item) => {
                  const isCurrent = item.id === purchase.id;
                  const itemUnit = resolveGoodsUnitPrice(item);
                  return (
                    <li
                      key={item.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                        isCurrent ? 'bg-emerald-50/50 dark:bg-emerald-950/40' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {item.itemName}
                          {isCurrent && (
                            <span className="ml-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                              (this item)
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                          <span>{item.quantity}</span>
                          {itemUnit !== null && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono tabular-nums">
                                {formatMoney(itemUnit, sym)}/unit
                              </span>
                            </>
                          )}
                        </p>
                      </div>
                      <span className="shrink-0 font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                        {formatMoney(item.totalAmount, sym)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Previous buys of the same good */}
          {itemHistory.length > 1 && (
            <section>
              <h3 className="mb-2 text-xs font-bold text-slate-800 dark:text-slate-200">
                Buy History for {purchase.itemName} ({itemHistory.length})
              </h3>
              <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-900/80">
                {itemHistory.map((h) => {
                  const isCurrent = h.id === purchase.id;
                  const hUnit = resolveGoodsUnitPrice(h);
                  return (
                    <li
                      key={h.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs ${
                        isCurrent ? 'bg-emerald-50/50 dark:bg-emerald-950/40' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {h.quantity}
                          {isCurrent && (
                            <span className="ml-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                              (selected)
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 truncate text-slate-500 dark:text-slate-400">
                          <span>{formatDateLabel(h.purchasedAt)}</span>
                          {h.supplierOrMarket && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{h.supplierOrMarket}</span>
                            </>
                          )}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="font-mono font-bold text-slate-900 tabular-nums dark:text-slate-100">
                          {formatMoney(h.totalAmount, sym)}
                        </p>
                        {hUnit !== null && (
                          <p className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {formatMoney(hUnit, sym)}/unit
                          </p>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
