import React, {useEffect, useRef, useState} from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Lock,
  MoreVertical,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {DebtorRecord, ShopSettings} from '../types';
import {
  buildReminderMessage,
  formatDateTimeLabel,
  formatMoney,
  formatOwingDuration,
  getDebtorItemCount,
  getDebtorStats,
  getOverdueThreshold,
  getOwingEntriesStats,
  getTodayISODate,
} from '../utils/format';

import {LongPressRecordWrapper} from './LongPressRecordWrapper';
import {SwipeableAcknowledgeBar} from './SwipeableAcknowledgeBar';

interface DebtorDetailSheetProps {
  debtor: DebtorRecord | null;
  initialPayEntryId?: string | null;
  readOnlyHistory?: boolean;
  settings: ShopSettings;
  onClose: () => void;
  onAddMoreOwing: (debtor: DebtorRecord) => void;
  onRecordPayment: (
    debtorId: string,
    amount: number,
    paidAt: string,
    note: string,
    entryId?: string,
  ) => void;
  onRemovePayment: (debtorId: string, paymentId: string) => void;
  onDeleteOwingEntry: (debtorId: string, entryId: string) => void;
  onDeleteDebtor: (debtorId: string) => void;
  onNotify: (msg: string) => void;
}

export const DebtorDetailSheet: React.FC<DebtorDetailSheetProps> = ({
  debtor,
  initialPayEntryId,
  readOnlyHistory = false,
  settings,
  onClose,
  onAddMoreOwing,
  onRecordPayment,
  onRemovePayment,
  onDeleteOwingEntry,
  onDeleteDebtor,
  onNotify,
}) => {
  const [selectedEntryId, setSelectedEntryId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState(getTodayISODate());
  const [payNote, setPayNote] = useState('');
  const [payError, setPayError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingDeleteEntryId, setPendingDeleteEntryId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const payFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    setPayDate(getTodayISODate());
    setPayNote('');
    setPayError('');
    setConfirmDelete(false);
    setPendingDeleteEntryId(null);
    setCopied(false);

    if (debtor && initialPayEntryId) {
      const entryStats = getOwingEntriesStats(debtor).get(initialPayEntryId);
      if (entryStats && entryStats.remaining > 0) {
        setSelectedEntryId(initialPayEntryId);
        setPayAmount(String(entryStats.remaining));
        requestAnimationFrame(() => {
          payFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
        });
        return;
      }
    }

    setSelectedEntryId('');
    setPayAmount('');
  }, [debtor?.id, initialPayEntryId]);

  useEffect(() => {
    if (!debtor) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [debtor]);

  if (!debtor) return null;

  const sym = settings.currencySymbol;
  const overdueThreshold = getOverdueThreshold(settings);
  const stats = getDebtorStats(debtor);
  const entryStatsMap = getOwingEntriesStats(debtor);
  const entryNumberById = new Map<string, number>();
  debtor.owingEntries.forEach((entry, idx) => {
    entryNumberById.set(entry.id, debtor.owingEntries.length - idx);
  });
  const unpaidEntries = debtor.owingEntries.filter(
    (entry) => (entryStatsMap.get(entry.id)?.remaining ?? 0) > 0,
  );

  const activeSelectedEntryId =
    selectedEntryId && (entryStatsMap.get(selectedEntryId)?.remaining ?? 0) > 0
      ? selectedEntryId
      : '';
  const selectedEntryStats = activeSelectedEntryId
    ? entryStatsMap.get(activeSelectedEntryId)
    : undefined;
  const targetMax = selectedEntryStats
    ? selectedEntryStats.remaining
    : stats.balanceRemaining;

  const totalItems = getDebtorItemCount(debtor);
  const reminderText = buildReminderMessage(debtor, stats, settings);

  const handleCopyReminder = async () => {
    try {
      await navigator.clipboard.writeText(reminderText);
      setCopied(true);
      onNotify('Balance message copied');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify('Could not copy to clipboard');
    }
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(payAmount);
    if (!Number.isFinite(num) || num <= 0) {
      setPayError('Enter a payment amount greater than 0.');
      return;
    }
    if (num > targetMax + 0.001) {
      const recordNum = activeSelectedEntryId
        ? entryNumberById.get(activeSelectedEntryId)
        : undefined;
      setPayError(
        recordNum
          ? `Amount exceeds Record #${recordNum} balance (${formatMoney(targetMax, sym)}).`
          : `Amount exceeds remaining balance (${formatMoney(targetMax, sym)}).`,
      );
      return;
    }
    setPayError('');
    const recordNum = activeSelectedEntryId
      ? entryNumberById.get(activeSelectedEntryId)
      : undefined;
    const finalNote =
      payNote.trim() || (recordNum ? `Paid Record #${recordNum}` : '');

    onRecordPayment(
      debtor.id,
      Number(Math.min(num, targetMax).toFixed(2)),
      payDate || getTodayISODate(),
      finalNote,
      activeSelectedEntryId || undefined,
    );
    setPayAmount('');
    setPayNote('');
    setSelectedEntryId('');
  };

  const focusRecordForPayment = (entryId: string, remaining: number) => {
    setSelectedEntryId(entryId);
    setPayAmount(String(remaining));
    setPayError('');
    requestAnimationFrame(() => {
      payFormRef.current?.scrollIntoView({behavior: 'smooth', block: 'center'});
    });
  };

  const halfAmount = Number((targetMax / 2).toFixed(2));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="debtor-detail-title"
      className="fixed inset-0 z-50 flex flex-col bg-white sm:items-center sm:justify-center sm:bg-black/50 sm:p-4 sm:backdrop-blur-sm dark:bg-slate-900 dark:sm:bg-black/70"
    >
      <div className="flex h-full w-full flex-col bg-white sm:animate-sheet-up sm:h-auto sm:max-h-[92dvh] sm:max-w-2xl sm:overflow-hidden sm:rounded-2xl sm:shadow-xl dark:bg-slate-900 dark:sm:border dark:sm:border-slate-800">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 sm:py-3.5 pt-safe dark:border-slate-800">
          <div className="min-w-0">
            <h2 id="debtor-detail-title" className="truncate text-lg font-bold text-slate-900 dark:text-slate-100">
              {debtor.customerName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {totalItems} {totalItems === 1 ? 'item' : 'items'}
              </span>
              <span aria-hidden="true"> · </span>
              <span>
                {debtor.owingEntries.length}{' '}
                {debtor.owingEntries.length === 1 ? 'record' : 'records'}
              </span>
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {!readOnlyHistory && (
              <button
                type="button"
                onClick={() => onAddMoreOwing(debtor)}
                className="inline-flex h-10 items-center gap-1 rounded-xl bg-emerald-50 px-3 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 whitespace-nowrap dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Another
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4 sm:px-5 pb-safe">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-800/60">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Total Owed</p>
                <p className="mt-0.5 truncate font-mono text-xs font-bold text-slate-900 tabular-nums sm:text-sm dark:text-slate-100">
                  {formatMoney(debtor.totalOwed, sym)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Paid So Far</p>
                <p className="mt-0.5 truncate font-mono text-xs font-bold text-emerald-700 tabular-nums sm:text-sm dark:text-emerald-400">
                  {formatMoney(stats.totalPaid, sym)}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Balance Left</p>
                <p
                  className={`mt-0.5 truncate font-mono text-xs font-bold tabular-nums sm:text-sm ${
                    stats.balanceRemaining === 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {formatMoney(stats.balanceRemaining, sym)}
                </p>
              </div>
            </div>

            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full rounded-full bg-emerald-700 transition-all duration-200 dark:bg-emerald-500"
                style={{width: `${stats.progressPercent}%`}}
              />
            </div>
            <p className="mt-1.5 text-center text-xs font-medium text-slate-600 tabular-nums dark:text-slate-300">
              {stats.status === 'settled' ? (
                'Acknowledged Paid · Fully Settled'
              ) : (
                <>
                  <span>{stats.progressPercent}% paid</span>
                  <span aria-hidden="true"> · </span>
                  <span
                    className={
                      stats.oldestUnpaidDays >= overdueThreshold
                        ? 'font-bold text-rose-700 dark:text-rose-400'
                        : 'text-slate-600 dark:text-slate-300'
                    }
                  >
                    {stats.oldestUnpaidDays > 0
                      ? `Owing for ${formatOwingDuration(stats.oldestUnpaidDays)}`
                      : 'Recorded today'}
                  </span>
                </>
              )}
            </p>

            {!readOnlyHistory && stats.balanceRemaining > 0 && (
              <button
                type="button"
                onClick={() => {
                  onRecordPayment(
                    debtor.id,
                    stats.balanceRemaining,
                    getTodayISODate(),
                    'Acknowledged paid in full',
                  );
                  onNotify(`Acknowledged ${debtor.customerName} has paid`);
                }}
                className="mt-3 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Acknowledge Paid ({formatMoney(stats.balanceRemaining, sym)})
              </button>
            )}
          </div>

          <section className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
                <h3 className="text-xs font-bold tracking-wide text-slate-700 dark:text-slate-200">
                  Owing Records ({debtor.owingEntries.length})
                </h3>
              </div>
              {!readOnlyHistory && (
                <button
                  type="button"
                  onClick={() => onAddMoreOwing(debtor)}
                  className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 dark:text-emerald-400 dark:hover:text-emerald-300"
                >
                  + Add another record
                </button>
              )}
            </div>
            {!readOnlyHistory && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Saved records cannot be modified. Add another record to add new items, or delete the entire record below.
              </p>
            )}

            <div className="space-y-3 rounded-2xl border-2 border-slate-300 bg-slate-200/70 p-3 dark:border-slate-700 dark:bg-slate-950/70">
              {debtor.owingEntries.map((entry) => {
                const recordNum = entryNumberById.get(entry.id) ?? 1;
                const entryStats = entryStatsMap.get(entry.id) ?? {
                  paid: 0,
                  remaining: entry.totalAmount,
                  status: 'unpaid' as const,
                  daysOwing: 0,
                };
                const isRecordPaid = entryStats.status === 'settled';
                const isRecordPartial = entryStats.status === 'partial';
                const isFocused = activeSelectedEntryId === entry.id;
                const isDeleteOpen = pendingDeleteEntryId === entry.id;

                return (
                  <LongPressRecordWrapper
                    key={entry.id}
                    onLongPress={() => {
                      if (!readOnlyHistory) setPendingDeleteEntryId(entry.id);
                    }}
                    className={`overflow-hidden rounded-xl border-2 transition-colors ${
                      isDeleteOpen
                        ? 'border-rose-500 bg-white dark:bg-slate-900'
                        : isRecordPaid
                          ? 'border-emerald-500 bg-emerald-50/90 dark:border-emerald-700 dark:bg-emerald-950/40'
                          : isFocused
                            ? 'border-emerald-600 bg-white ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-slate-900'
                            : isRecordPartial
                              ? 'border-amber-400 bg-amber-50/40 dark:border-amber-600/80 dark:bg-amber-950/25'
                              : 'border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900'
                    }`}
                  >
                    <SwipeableAcknowledgeBar
                      canAcknowledge={!readOnlyHistory && !isRecordPaid}
                      actionLabel="Acknowledge Paid"
                      amountLabel={formatMoney(entryStats.remaining, sym)}
                      compact
                      surfaceClassName={
                        isRecordPaid
                          ? 'bg-emerald-200/80 text-emerald-950 dark:bg-emerald-900/70 dark:text-emerald-100'
                          : isFocused
                            ? 'bg-emerald-50 text-emerald-950 dark:bg-emerald-950/60 dark:text-emerald-100'
                            : isRecordPartial
                              ? 'bg-amber-100/90 text-amber-950 dark:bg-amber-950/70 dark:text-amber-100'
                              : 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100'
                      }
                      wrapperClassName={
                        isRecordPaid
                          ? 'border-b border-emerald-300 dark:border-emerald-800'
                          : isFocused
                            ? 'border-b border-emerald-200 dark:border-emerald-800'
                            : isRecordPartial
                              ? 'border-b border-amber-300 dark:border-amber-800/80'
                              : 'border-b border-slate-200 dark:border-slate-700'
                      }
                      onAcknowledge={() => {
                        onRecordPayment(
                          debtor.id,
                          entryStats.remaining,
                          getTodayISODate(),
                          `Acknowledged Record #${recordNum} paid`,
                          entry.id,
                        );
                        if (selectedEntryId === entry.id) {
                          setSelectedEntryId('');
                          setPayAmount('');
                          setPayNote('');
                        }
                        onNotify(`Acknowledged Record #${recordNum} as paid`);
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-bold">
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
                          {!readOnlyHistory && (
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
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {isRecordPaid ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2 py-0.5 text-[11px] font-bold text-white dark:bg-emerald-600">
                              <CheckCircle2 className="h-3 w-3" />
                              Paid
                            </span>
                          ) : readOnlyHistory ? (
                            <span
                              className={`font-mono text-[11px] font-bold tabular-nums ${
                                isRecordPartial
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              {isRecordPartial
                                ? `${formatMoney(entryStats.remaining, sym)} left`
                                : 'Unpaid'}
                            </span>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {entryStats.paid > 0 && (
                                <span className="font-mono text-[11px] font-semibold text-amber-800 tabular-nums dark:text-amber-300">
                                  {formatMoney(entryStats.remaining, sym)} left
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  focusRecordForPayment(entry.id, entryStats.remaining)
                                }
                                className="inline-flex min-h-[28px] items-center rounded-lg bg-emerald-700 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-emerald-800 whitespace-nowrap dark:bg-emerald-600 dark:hover:bg-emerald-500"
                              >
                                Pay
                              </button>
                            </div>
                          )}

                          {!readOnlyHistory && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setPendingDeleteEntryId(
                                  isDeleteOpen ? null : entry.id,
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
                          )}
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
                            onClick={() => setPendingDeleteEntryId(null)}
                            className="min-h-[34px] rounded-lg border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingDeleteEntryId(null);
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
                              className={`sticky left-0 z-10 w-[34px] border-r px-2 py-1 text-center ${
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
                              className={`sticky left-0 z-10 w-[34px] border-r px-2 py-2.5 text-center ${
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
                              className={`w-[92px] border-r px-2.5 py-2.5 ${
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
                              className={`min-w-[140px] border-r px-2.5 py-2.5 ${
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
                              className={`w-[94px] border-r px-2.5 py-2.5 text-right ${
                                isRecordPaid
                                  ? 'border-emerald-200 dark:border-emerald-800'
                                  : isRecordPartial
                                    ? 'border-amber-200 dark:border-amber-800/70'
                                    : 'border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              Unit Price
                            </th>
                            <th className="w-[102px] px-2.5 py-2.5 text-right">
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
                                className={`border-r px-2.5 py-2.5 font-medium ${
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
                                className={`px-2.5 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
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

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-800 px-3.5 py-2.5 text-xs text-white dark:border dark:border-slate-700 dark:bg-slate-800">
                <span className="font-semibold text-slate-200">
                  All {debtor.owingEntries.length}{' '}
                  {debtor.owingEntries.length === 1 ? 'Record' : 'Records'} Total
                </span>
                <span className="font-mono text-sm font-bold tabular-nums">
                  {formatMoney(debtor.totalOwed, sym)}
                </span>
              </div>
            </div>
          </section>

          {!readOnlyHistory && stats.balanceRemaining > 0 && (
            <>
              <form
                ref={payFormRef}
                onSubmit={handlePaymentSubmit}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-800/50"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Record Payment</h3>
                  <div className="flex items-center gap-1.5">
                    {halfAmount > 0 && halfAmount < targetMax && (
                      <button
                        type="button"
                        onClick={() => setPayAmount(String(halfAmount))}
                        className="min-h-[36px] rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-slate-600"
                      >
                        Half
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setPayAmount(String(targetMax))}
                      className="min-h-[36px] rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                    >
                      Full ({formatMoney(targetMax, sym)})
                    </button>
                  </div>
                </div>

                {unpaidEntries.length > 0 && (
                  <div>
                    <label
                      htmlFor="payTargetRecord"
                      className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300"
                    >
                      Paying For
                    </label>
                    <select
                      id="payTargetRecord"
                      value={activeSelectedEntryId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        setSelectedEntryId(nextId);
                        setPayError('');
                        if (nextId) {
                          const st = entryStatsMap.get(nextId);
                          if (st && st.remaining > 0) {
                            setPayAmount(String(st.remaining));
                          }
                        }
                      }}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base font-medium text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:bg-slate-950"
                    >
                      <option value="">
                        Whole Remaining Balance ({formatMoney(stats.balanceRemaining, sym)})
                      </option>
                      {unpaidEntries.map((entry) => {
                        const num = entryNumberById.get(entry.id) ?? 1;
                        const st = entryStatsMap.get(entry.id)!;
                        return (
                          <option key={entry.id} value={entry.id}>
                            Record #{num} ({formatMoney(st.remaining, sym)} left)
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                {payError && (
                  <p className="text-xs font-medium text-rose-700 dark:text-rose-400">{payError}</p>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="payAmount" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Amount ({sym})
                    </label>
                    <input
                      id="payAmount"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0.01"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="e.g. 5000"
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 font-mono text-base font-semibold text-slate-900 tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-950"
                    />
                  </div>
                  <div>
                    <label htmlFor="payDate" className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                      Date
                    </label>
                    <input
                      id="payDate"
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:bg-slate-950"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  maxLength={80}
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Note (e.g. OPay transfer, Cash)"
                  aria-label="Payment note"
                  className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 focus:border-emerald-700 focus:bg-white focus:outline-none sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 dark:focus:bg-slate-950"
                />

                <button
                  type="submit"
                  className="min-h-[44px] w-full rounded-xl bg-emerald-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500"
                >
                  Save Payment
                </button>
              </form>

              <button
                type="button"
                onClick={handleCopyReminder}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {copied ? (
                  <Check className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                ) : (
                  <Copy className="h-4 w-4 text-slate-600 dark:text-slate-400" />
                )}
                {copied ? 'Balance Note Copied' : 'Copy Balance Summary'}
              </button>
            </>
          )}

          <div className="space-y-2">
            <h3 className="text-xs font-bold tracking-wide text-slate-600 dark:text-slate-300">
              Payment History ({debtor.payments.length})
            </h3>
            {debtor.payments.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 p-3.5 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                No payments recorded yet.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-slate-800/50">
                {[...debtor.payments].reverse().map((p) => {
                  const linkedRecordNum = p.entryId
                    ? entryNumberById.get(p.entryId)
                    : undefined;
                  return (
                    <li
                      key={p.id}
                      className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                          +{formatMoney(p.amount, sym)}
                        </p>
                        <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                          <span>{formatDateTimeLabel(p.createdAt, p.paidAt)}</span>
                          {linkedRecordNum !== undefined && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                Record #{linkedRecordNum}
                              </span>
                            </>
                          )}
                          {p.note && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span>{p.note}</span>
                            </>
                          )}
                        </p>
                      </div>
                      {!readOnlyHistory && (
                        <button
                          type="button"
                          onClick={() => onRemovePayment(debtor.id, p.id)}
                          aria-label="Undo this payment"
                          title="Remove payment entry"
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-300"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {!readOnlyHistory && (
            <div className="border-t border-slate-100 pt-3 dark:border-slate-800">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 transition hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Entire Record
                </button>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onDeleteDebtor(debtor.id)}
                    className="min-h-[44px] rounded-xl bg-rose-700 px-3 py-2 text-sm font-semibold text-white hover:bg-rose-800 dark:bg-rose-600 dark:hover:bg-rose-500"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[44px] rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
