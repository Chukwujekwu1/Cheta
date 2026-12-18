import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Plus, Trash2, X} from 'lucide-react';
import type {
  DebtorRecord,
  MarketPurchase,
  OwingLineItem,
  ShopSettings,
} from '../types';
import {
  formatMoney,
  getTodayISODate,
  parseAlphanumericQuantity,
} from '../utils/format';
import {createId} from '../utils/storage';
import {
  buildCustomerSuggestions,
  buildItemSuggestions,
  filterSuggestions,
} from '../utils/suggestions';
import {
  AutocompleteDropdown,
  type AutocompleteOption,
} from './AutocompleteDropdown';

interface EditableRow extends OwingLineItem {
  unitPriceStr: string;
  priceStr: string;
  priceManual: boolean;
}

interface DebtorSheetProps {
  isOpen: boolean;
  existingDebtors: DebtorRecord[];
  existingPurchases: MarketPurchase[];
  targetDebtor: DebtorRecord | null;
  settings: ShopSettings;
  onClose: () => void;
  onSave: (payload: {
    targetDebtorId?: string;
    customerName: string;
    recordedAt: string;
    rows: OwingLineItem[];
  }) => void;
}

function makeBlankRow(): EditableRow {
  return {
    id: createId('row'),
    quantity: '',
    item: '',
    unitPrice: undefined,
    price: 0,
    unitPriceStr: '',
    priceStr: '',
    priceManual: false,
  };
}

export const DebtorSheet: React.FC<DebtorSheetProps> = ({
  isOpen,
  existingDebtors,
  existingPurchases,
  targetDebtor,
  settings,
  onClose,
  onSave,
}) => {
  const [customerName, setCustomerName] = useState('');
  const [recordedAt, setRecordedAt] = useState(getTodayISODate());
  const [rows, setRows] = useState<EditableRow[]>([
    makeBlankRow(),
    makeBlankRow(),
    makeBlankRow(),
  ]);
  const [error, setError] = useState('');

  const [activeField, setActiveField] = useState<string | null>(null);
  const [dismissedField, setDismissedField] = useState<string | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);

  const customerInputRef = useRef<HTMLInputElement | null>(null);
  const itemInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const blurTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null) {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setActiveField(null);
    setDismissedField(null);
    setHighlightedIndex(-1);
    if (targetDebtor) {
      setCustomerName(targetDebtor.customerName);
      setRecordedAt(getTodayISODate());
      setRows([makeBlankRow(), makeBlankRow(), makeBlankRow()]);
    } else {
      setCustomerName('');
      setRecordedAt(getTodayISODate());
      setRows([makeBlankRow(), makeBlankRow(), makeBlankRow()]);
    }
  }, [isOpen, targetDebtor]);

  const handleCellFocus = (
    e: React.FocusEvent<HTMLInputElement>,
    block: ScrollLogicalPosition = 'center',
  ) => {
    const el = e.currentTarget;
    window.setTimeout(() => {
      el.scrollIntoView({block, inline: 'nearest', behavior: 'smooth'});
    }, 180);
  };

  const matchedExistingPerson = useMemo(() => {
    const clean = customerName.trim().toLowerCase();
    if (!clean) return null;
    return (
      existingDebtors.find((d) => d.customerName.trim().toLowerCase() === clean) ??
      null
    );
  }, [customerName, existingDebtors]);

  const allCustomerSuggestions = useMemo(
    () => buildCustomerSuggestions(existingDebtors),
    [existingDebtors],
  );

  const allItemSuggestions = useMemo(
    () => buildItemSuggestions(existingDebtors, existingPurchases, 'owing'),
    [existingDebtors, existingPurchases],
  );

  const activeSuggestions = useMemo<AutocompleteOption[]>(() => {
    if (!activeField || dismissedField === activeField) return [];
    if (activeField === 'customer') {
      if (targetDebtor) return [];
      return filterSuggestions(allCustomerSuggestions, customerName);
    }
    if (activeField.startsWith('item:')) {
      const rowId = activeField.slice(5);
      const row = rows.find((r) => r.id === rowId);
      if (!row) return [];
      return filterSuggestions(allItemSuggestions, row.item);
    }
    return [];
  }, [
    activeField,
    dismissedField,
    targetDebtor,
    allCustomerSuggestions,
    customerName,
    rows,
    allItemSuggestions,
  ]);

  const activeAnchorEl = !activeField
    ? null
    : activeField === 'customer'
      ? customerInputRef.current
      : activeField.startsWith('item:')
        ? (itemInputRefs.current[activeField.slice(5)] ?? null)
        : null;

  const summary = useMemo(() => {
    let total = 0;
    let filledCount = 0;
    for (const r of rows) {
      const p = parseFloat(r.priceStr);
      if (Number.isFinite(p) && p > 0) {
        total += p;
      }
      if (r.item.trim()) {
        filledCount += 1;
      }
    }
    return {
      total: Number(total.toFixed(2)),
      filledCount,
    };
  }, [rows]);

  if (!isOpen) return null;

  const sym = settings.currencySymbol;

  const cancelBlurClose = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  const scheduleBlurClose = (e: React.FocusEvent<HTMLInputElement>) => {
    const nextTarget = e.relatedTarget;
    const listbox = document.getElementById('debtor-sheet-suggestions');
    if (nextTarget instanceof Node && listbox?.contains(nextTarget)) {
      return;
    }
    cancelBlurClose();
    blurTimerRef.current = window.setTimeout(() => {
      setActiveField(null);
      setHighlightedIndex(-1);
    }, 220);
  };

  const updateRow = (
    rowId: string,
    updater: (row: EditableRow) => EditableRow,
  ) => {
    setRows((prev) => prev.map((r) => (r.id === rowId ? updater(r) : r)));
  };

  const handleSelectSuggestion = (option: AutocompleteOption) => {
    cancelBlurClose();
    if (activeField === 'customer') {
      setCustomerName(option.label);
      setDismissedField('customer');
      setActiveField(null);
      setHighlightedIndex(-1);
      return;
    }

    if (activeField && activeField.startsWith('item:')) {
      const rowId = activeField.slice(5);
      updateRow(rowId, (r) => ({
        ...r,
        item: option.label,
      }));
      setDismissedField(activeField);
      setActiveField(null);
      setHighlightedIndex(-1);
    }
  };

  const handleSuggestionKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (activeSuggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev < activeSuggestions.length - 1 ? prev + 1 : 0,
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        prev > 0 ? prev - 1 : activeSuggestions.length - 1,
      );
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (activeField) setDismissedField(activeField);
      setHighlightedIndex(-1);
    } else if (e.key === 'Enter' && highlightedIndex >= 0) {
      e.preventDefault();
      const chosen = activeSuggestions[highlightedIndex];
      if (chosen) handleSelectSuggestion(chosen);
    }
  };

  const handleQuantityChange = (rowId: string, nextQty: string) => {
    updateRow(rowId, (r) => {
      const next: EditableRow = {...r, quantity: nextQty};
      if (!r.priceManual) {
        const numericQty = parseAlphanumericQuantity(nextQty);
        const up = parseFloat(r.unitPriceStr);
        if (numericQty !== null && Number.isFinite(up) && up >= 0) {
          const total = Number((numericQty * up).toFixed(2));
          next.price = total;
          next.priceStr = String(total);
        }
      }
      return next;
    });
  };

  const handleUnitPriceChange = (rowId: string, nextUnitPriceStr: string) => {
    updateRow(rowId, (r) => {
      const up = parseFloat(nextUnitPriceStr);
      const next: EditableRow = {
        ...r,
        unitPriceStr: nextUnitPriceStr,
        unitPrice: Number.isFinite(up) && up >= 0 ? up : undefined,
        priceManual: false,
      };
      const numericQty = parseAlphanumericQuantity(r.quantity);
      if (Number.isFinite(up) && up >= 0) {
        const multiplier = numericQty !== null ? numericQty : 1;
        const total = Number((multiplier * up).toFixed(2));
        next.price = total;
        next.priceStr = String(total);
      }
      return next;
    });
  };

  const handlePriceChange = (rowId: string, nextPriceStr: string) => {
    updateRow(rowId, (r) => {
      const p = parseFloat(nextPriceStr);
      return {
        ...r,
        priceStr: nextPriceStr,
        price: Number.isFinite(p) && p >= 0 ? p : 0,
        priceManual: true,
      };
    });
  };

  const handleAddRows = (count: number) => {
    const extra = Array.from({length: count}, () => makeBlankRow());
    setRows((prev) => [...prev, ...extra]);
  };

  const handleRemoveRow = (rowId: string) => {
    setRows((prev) => (prev.length <= 1 ? prev : prev.filter((r) => r.id !== rowId)));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = customerName.trim();
    if (!cleanName) {
      setError('Enter the person name.');
      return;
    }

    const cleanedRows: OwingLineItem[] = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const itemText = row.item.trim();
      const qtyText = row.quantity.trim();
      const priceNum = parseFloat(row.priceStr);
      const upNum = row.unitPriceStr.trim() ? parseFloat(row.unitPriceStr) : undefined;

      const isBlank =
        !itemText && !qtyText && !row.unitPriceStr.trim() && !row.priceStr.trim();
      if (isBlank) continue;

      if (!itemText) {
        setError(`Row ${i + 1}: enter the item name.`);
        return;
      }
      if (!Number.isFinite(priceNum) || priceNum <= 0) {
        setError(`Row ${i + 1} (${itemText}): enter a valid price greater than 0.`);
        return;
      }

      cleanedRows.push({
        id: row.id,
        quantity: qtyText || '1',
        item: itemText,
        unitPrice:
          upNum !== undefined && Number.isFinite(upNum) && upNum >= 0
            ? Number(upNum.toFixed(2))
            : undefined,
        price: Number(priceNum.toFixed(2)),
      });
    }

    if (cleanedRows.length === 0) {
      setError('Enter at least one owing item row in the sheet.');
      return;
    }

    onSave({
      targetDebtorId: targetDebtor?.id ?? matchedExistingPerson?.id,
      customerName: cleanName,
      recordedAt: recordedAt || getTodayISODate(),
      rows: cleanedRows,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="debtor-sheet-title"
      className="fixed inset-0 z-50 flex flex-col bg-white dark:bg-slate-900 sm:items-center sm:justify-center sm:bg-black/50 sm:p-4 sm:backdrop-blur-sm dark:sm:bg-black/65"
    >
      <form
        onSubmit={handleSubmit}
        className="flex h-full w-full flex-col bg-white dark:bg-slate-900 sm:animate-sheet-up sm:h-auto sm:max-h-[90dvh] sm:max-w-3xl sm:overflow-hidden sm:rounded-2xl sm:border sm:border-transparent sm:shadow-xl dark:sm:border-slate-800"
      >
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-900 sm:px-5 sm:py-3.5 pt-safe">
          <div className="min-w-0">
            <h2
              id="debtor-sheet-title"
              className="truncate text-base font-bold text-slate-900 dark:text-slate-100 sm:text-lg"
            >
              {targetDebtor
                ? `Add Another · ${targetDebtor.customerName}`
                : 'Record Owing Sheet'}
            </h2>
            <p className="hidden truncate text-xs text-slate-500 dark:text-slate-400 sm:block">
              {targetDebtor
                ? 'Adds a new owing record without modifying previous ones'
                : 'Saved records cannot be modified · Quantity accepts e.g. 2 bags, 3pcs'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="submit"
              className="inline-flex h-10 items-center rounded-xl bg-emerald-700 px-3.5 text-xs font-semibold text-white transition hover:bg-emerald-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap sm:hidden"
            >
              Save ({formatMoney(summary.total, sym)})
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200 sm:h-11 sm:w-11"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-y-contain px-3.5 py-3.5 sm:px-5 sm:py-4">
          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="scroll-mt-3">
              <label
                htmlFor="customerName"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Person Name *
              </label>
              <input
                ref={customerInputRef}
                id="customerName"
                type="text"
                autoComplete="off"
                maxLength={80}
                required
                readOnly={Boolean(targetDebtor)}
                value={customerName}
                aria-autocomplete="list"
                aria-expanded={
                  activeField === 'customer' && activeSuggestions.length > 0
                }
                aria-controls="debtor-sheet-suggestions"
                onFocus={(e) => {
                  cancelBlurClose();
                  if (!targetDebtor) {
                    setActiveField('customer');
                    setHighlightedIndex(-1);
                  }
                  handleCellFocus(e, 'start');
                }}
                onBlur={scheduleBlurClose}
                onKeyDown={handleSuggestionKeyDown}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  setActiveField('customer');
                  setDismissedField(null);
                  setHighlightedIndex(-1);
                }}
                placeholder="e.g. Mama Chinedu"
                className={`mt-1 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none dark:border-slate-700 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:border-emerald-500 sm:text-sm ${
                  targetDebtor
                    ? 'bg-slate-100 font-semibold text-slate-700 dark:bg-slate-800/80 dark:text-slate-200'
                    : 'bg-slate-50 focus:bg-white dark:bg-slate-800 dark:focus:bg-slate-800'
                }`}
              />
              {matchedExistingPerson && (
                <p className="mt-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Adds a new owing record under {matchedExistingPerson.customerName} (existing records stay unchanged).
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="recordedAt"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Date Recorded
              </label>
              <input
                id="recordedAt"
                type="date"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
                className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 text-base text-slate-900 tabular-nums focus:border-emerald-700 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:border-emerald-500 dark:focus:bg-slate-800 sm:text-sm"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Items ({summary.filledCount})
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleAddRows(1)}
                  className="inline-flex min-h-[40px] items-center gap-1 rounded-xl bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-950 whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Row
                </button>
                <button
                  type="button"
                  onClick={() => handleAddRows(3)}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
                >
                  +3 Rows
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 md:hidden">
              <span>Excel sheet · swipe sideways for more columns</span>
              <span className="font-mono font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
                Total: {formatMoney(summary.total, sym)}
              </span>
            </div>

            {/* Unified Excel Grid (Mobile + Desktop) */}
            <div className="overflow-x-auto overscroll-x-contain rounded-xl border border-slate-300 bg-white dark:border-slate-700 dark:bg-slate-900">
              <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-100/90 text-[10px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-400">
                    <th className="sticky left-0 z-10 w-[38px] min-w-[38px] border-r border-slate-300 bg-slate-200 px-2 py-1 text-center dark:border-slate-700 dark:bg-slate-800" />
                    <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                      A
                    </th>
                    <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                      B
                    </th>
                    <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                      C
                    </th>
                    <th className="border-r border-slate-200 px-2.5 py-1 text-center dark:border-slate-700">
                      D
                    </th>
                    <th className="px-1 py-1" />
                  </tr>
                  <tr className="border-b border-slate-300 bg-slate-100 text-[11px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <th className="sticky left-0 z-10 w-[38px] min-w-[38px] border-r border-slate-300 bg-slate-200 px-2 py-2.5 text-center dark:border-slate-700 dark:bg-slate-800">
                      #
                    </th>
                    <th className="w-[104px] min-w-[96px] border-r border-slate-200 px-2.5 py-2.5 dark:border-slate-700 whitespace-nowrap">
                      Quantity
                    </th>
                    <th className="min-w-[160px] border-r border-slate-200 px-2.5 py-2.5 dark:border-slate-700 whitespace-nowrap">
                      Item *
                    </th>
                    <th className="w-[108px] min-w-[104px] border-r border-slate-200 px-2.5 py-2.5 text-right dark:border-slate-700 whitespace-nowrap">
                      Unit Price ({sym})
                    </th>
                    <th className="w-[114px] min-w-[108px] border-r border-slate-200 px-2.5 py-2.5 text-right dark:border-slate-700 whitespace-nowrap">
                      Price ({sym}) *
                    </th>
                    <th className="w-[42px] min-w-[42px] px-1 py-2.5 text-center">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {rows.map((row, idx) => {
                    const fieldKey = `item:${row.id}`;
                    return (
                      <tr key={row.id} className="align-middle hover:bg-slate-50/40 dark:hover:bg-slate-800/40">
                        <td className="sticky left-0 z-10 border-r border-slate-300 bg-slate-100 px-2 py-1.5 text-center font-mono text-[11px] font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="border-r border-slate-200 p-0 dark:border-slate-800">
                          <input
                            type="text"
                            maxLength={24}
                            value={row.quantity}
                            onFocus={handleCellFocus}
                            onChange={(e) => handleQuantityChange(row.id, e.target.value)}
                            placeholder="e.g. 2pcs"
                            aria-label={`Row ${idx + 1} quantity`}
                            className="h-11 w-full bg-transparent px-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:bg-emerald-50/40 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-emerald-950/40 md:h-10 md:text-xs"
                          />
                        </td>
                        <td className="border-r border-slate-200 p-0 dark:border-slate-800">
                          <input
                            ref={(el) => {
                              itemInputRefs.current[row.id] = el;
                            }}
                            type="text"
                            autoComplete="off"
                            maxLength={70}
                            value={row.item}
                            aria-autocomplete="list"
                            aria-expanded={
                              activeField === fieldKey && activeSuggestions.length > 0
                            }
                            aria-controls="debtor-sheet-suggestions"
                            onFocus={(e) => {
                              cancelBlurClose();
                              setActiveField(fieldKey);
                              setHighlightedIndex(-1);
                              handleCellFocus(e);
                            }}
                            onBlur={scheduleBlurClose}
                            onKeyDown={handleSuggestionKeyDown}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              updateRow(row.id, (r) => ({...r, item: nextVal}));
                              setActiveField(fieldKey);
                              setDismissedField(null);
                              setHighlightedIndex(-1);
                            }}
                            placeholder="Item name"
                            aria-label={`Row ${idx + 1} item`}
                            className="h-11 w-full bg-transparent px-2.5 text-base font-medium text-slate-900 placeholder:text-slate-400 focus:bg-emerald-50/40 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-emerald-950/40 md:h-10 md:text-xs"
                          />
                        </td>
                        <td className="border-r border-slate-200 p-0 dark:border-slate-800">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={row.unitPriceStr}
                            onFocus={handleCellFocus}
                            onChange={(e) => handleUnitPriceChange(row.id, e.target.value)}
                            placeholder="0"
                            aria-label={`Row ${idx + 1} unit price`}
                            className="h-11 w-full bg-transparent px-2.5 text-right font-mono text-base text-slate-900 tabular-nums placeholder:text-slate-400 focus:bg-emerald-50/40 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-emerald-950/40 md:h-10 md:text-xs"
                          />
                        </td>
                        <td className="border-r border-slate-200 p-0 dark:border-slate-800">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={row.priceStr}
                            onFocus={handleCellFocus}
                            onChange={(e) => handlePriceChange(row.id, e.target.value)}
                            placeholder="0"
                            aria-label={`Row ${idx + 1} total price`}
                            className="h-11 w-full bg-transparent px-2.5 text-right font-mono text-base font-bold text-slate-900 tabular-nums placeholder:text-slate-400 focus:bg-emerald-50/40 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-emerald-950/40 md:h-10 md:text-xs"
                          />
                        </td>
                        <td className="p-0.5 text-center">
                          <button
                            type="button"
                            disabled={rows.length <= 1}
                            onClick={() => handleRemoveRow(row.id)}
                            aria-label={`Remove row ${idx + 1}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-30 dark:text-slate-500 dark:hover:bg-rose-950/50 dark:hover:text-rose-400 md:h-9 md:w-9"
                          >
                            <Trash2 className="h-4 w-4 md:h-3.5 md:w-3.5" />
                          </button>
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
                      Grand Total
                    </td>
                    <td className="border-r border-slate-200 px-2.5 py-2.5 text-right font-mono text-sm font-bold text-emerald-700 tabular-nums dark:border-slate-700 dark:text-emerald-400 whitespace-nowrap">
                      {formatMoney(summary.total, sym)}
                    </td>
                    <td className="px-2 py-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {summary.filledCount}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Mobile Save Button inside scroll area so keyboard never crushes the Excel grid */}
          <div className="pt-2 pb-6 sm:hidden">
            <button
              type="submit"
              className="min-h-[48px] w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              {matchedExistingPerson
                ? `Add Another Record (${formatMoney(summary.total, sym)}) to ${matchedExistingPerson.customerName}`
                : `Save Owing Sheet (${formatMoney(summary.total, sym)})`}
            </button>
          </div>
        </div>

        <div className="hidden shrink-0 border-t border-slate-100 bg-white px-5 py-3 dark:border-slate-800 dark:bg-slate-900 sm:block pb-safe">
          <button
            type="submit"
            className="min-h-[48px] w-full rounded-xl bg-emerald-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 active:scale-[0.98] dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {matchedExistingPerson
              ? `Add Another Record (${formatMoney(summary.total, sym)}) to ${matchedExistingPerson.customerName}`
              : `Save Owing Sheet (${formatMoney(summary.total, sym)})`}
          </button>
        </div>
      </form>

      <AutocompleteDropdown
        anchorEl={activeAnchorEl}
        isOpen={activeSuggestions.length > 0}
        options={activeSuggestions}
        highlightedIndex={highlightedIndex}
        listboxId="debtor-sheet-suggestions"
        onInteractStart={cancelBlurClose}
        onHighlight={setHighlightedIndex}
        onSelect={handleSelectSuggestion}
      />
    </div>
  );
};
