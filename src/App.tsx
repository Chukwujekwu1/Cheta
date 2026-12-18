import React, {useEffect, useMemo, useState} from 'react';
import {
  BookOpen,
  LayoutDashboard,
  Moon,
  Settings,
  ShoppingBag,
  Sun,
  Users,
} from 'lucide-react';
import {DebtorDetailSheet} from './components/DebtorDetailSheet';
import {DebtorSheet} from './components/DebtorSheet';
import {DebtorsView} from './components/DebtorsView';
import {MarketPurchaseSheet} from './components/MarketPurchaseSheet';
import {MarketView} from './components/MarketView';
import {OfflineIndicator} from './components/OfflineIndicator';
import {OverviewView} from './components/OverviewView';
import {SettingsView} from './components/SettingsView';
import type {
  AppTab,
  ClearedLedgerBatch,
  DebtorRecord,
  MarketPurchase,
  OjaBookStore,
  OwingEntry,
  OwingLineItem,
  ShopSettings,
} from './types';
import {
  computeEntriesTotal,
  computeRowsTotal,
  getDebtorStats,
  getTodayISODate,
  summarizeOwingEntries,
} from './utils/format';
import {
  buildSampleShopData,
  CLEAR_RETENTION_MS,
  createId,
  EMPTY_STORE,
  groupDebtorsByPerson,
  loadStore,
  purgeExpiredClearedBatches,
  saveStore,
} from './utils/storage';

export default function App() {
  const [store, setStore] = useState<OjaBookStore>(() => loadStore());
  const [activeTab, setActiveTab] = useState<AppTab>('overview');

  const [purchaseSheetOpen, setPurchaseSheetOpen] = useState(false);
  const [editingPurchases, setEditingPurchases] = useState<MarketPurchase[]>([]);

  const [debtorSheetOpen, setDebtorSheetOpen] = useState(false);
  const [targetDebtorForEntry, setTargetDebtorForEntry] = useState<DebtorRecord | null>(
    null,
  );
  const [selectedDebtorId, setSelectedDebtorId] = useState<string | null>(null);
  const [initialPayEntryId, setInitialPayEntryId] = useState<string | null>(null);
  const [detailReadOnly, setDetailReadOnly] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  );

  const themeMode = store.settings.theme ?? 'system';
  const isDarkMode =
    themeMode === 'dark' || (themeMode === 'system' && systemPrefersDark);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemPrefersDark(media.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches);
    if (typeof media.addEventListener === 'function') {
      media.addEventListener('change', onChange);
      return () => media.removeEventListener('change', onChange);
    }
    return undefined;
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', isDarkMode);
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
      themeMeta.setAttribute('content', isDarkMode ? '#0f172a' : '#047857');
    }
  }, [isDarkMode]);

  useEffect(() => {
    const pruneExpired = () => {
      setStore((prev) => {
        const current = prev.clearedBatches ?? [];
        if (current.length === 0) return prev;
        const next = purgeExpiredClearedBatches(current);
        if (next.length === current.length) return prev;
        return {...prev, clearedBatches: next};
      });
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        pruneExpired();
      }
    };

    const timer = window.setInterval(pruneExpired, 600_000);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let blurTimer: number | undefined;
    const isTextEntryElement = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
      if (tag === 'INPUT') {
        const type = (el as HTMLInputElement).type;
        return (
          type !== 'checkbox' &&
          type !== 'radio' &&
          type !== 'button' &&
          type !== 'submit' &&
          type !== 'file'
        );
      }
      return false;
    };

    const handleFocusIn = (e: FocusEvent) => {
      if (blurTimer) window.clearTimeout(blurTimer);
      if (isTextEntryElement(e.target)) {
        setKeyboardOpen(true);
      }
    };

    const handleFocusOut = () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      blurTimer = window.setTimeout(() => {
        if (!isTextEntryElement(document.activeElement)) {
          setKeyboardOpen(false);
        }
      }, 120);
    };

    document.addEventListener('focusin', handleFocusIn);
    document.addEventListener('focusout', handleFocusOut);
    return () => {
      if (blurTimer) window.clearTimeout(blurTimer);
      document.removeEventListener('focusin', handleFocusIn);
      document.removeEventListener('focusout', handleFocusOut);
    };
  }, []);

  const notify = (message: string) => setToast(message);

  const selectedDebtor = useMemo(
    () => store.debtors.find((d) => d.id === selectedDebtorId) ?? null,
    [store.debtors, selectedDebtorId],
  );

  const handleSaveTrip = (payload: {
    replacedIds: string[];
    tripId: string;
    purchasedAt: string;
    supplierOrMarket: string;
    notes: string;
    rows: Array<{
      id: string;
      quantity: string;
      itemName: string;
      unitPrice?: number;
      totalAmount: number;
    }>;
  }) => {
    const now = new Date().toISOString();
    const replacedSet = new Set(payload.replacedIds);

    setStore((prev) => {
      const existingById = new Map(prev.purchases.map((p) => [p.id, p]));
      const remaining = prev.purchases.filter((p) => !replacedSet.has(p.id));
      const nextEntries: MarketPurchase[] = payload.rows.map((r) => {
        const old = existingById.get(r.id);
        return {
          id: r.id,
          tripId: payload.tripId,
          itemName: r.itemName,
          quantity: r.quantity,
          unitPrice: r.unitPrice,
          totalAmount: r.totalAmount,
          supplierOrMarket: payload.supplierOrMarket,
          purchasedAt: payload.purchasedAt,
          notes: payload.notes,
          createdAt: old?.createdAt ?? now,
          updatedAt: now,
        };
      });

      return {
        ...prev,
        purchases: [...nextEntries, ...remaining],
      };
    });

    notify(
      payload.replacedIds.length > 0
        ? 'Goods sheet updated'
        : `Saved ${payload.rows.length} goods ${payload.rows.length === 1 ? 'item' : 'items'}`,
    );
    setPurchaseSheetOpen(false);
    setEditingPurchases([]);
  };

  const handleDeleteTrip = (ids: string[]) => {
    const idSet = new Set(ids);
    setStore((prev) => ({
      ...prev,
      purchases: prev.purchases.filter((p) => !idSet.has(p.id)),
    }));
    setPurchaseSheetOpen(false);
    setEditingPurchases([]);
    notify('Goods sheet deleted');
  };

  const handleDuplicateTrip = (items: MarketPurchase[]) => {
    const now = new Date().toISOString();
    const today = getTodayISODate();
    const newTripId = createId('trip');
    const copies: MarketPurchase[] = items.map((source) => ({
      ...source,
      id: createId('pur'),
      tripId: newTripId,
      purchasedAt: today,
      createdAt: now,
      updatedAt: now,
    }));
    setStore((prev) => ({
      ...prev,
      purchases: [...copies, ...prev.purchases],
    }));
    notify(`Logged ${copies.length} ${copies.length === 1 ? 'item' : 'items'} again for today`);
  };

  const handleSaveOwingRecord = (payload: {
    targetDebtorId?: string;
    customerName: string;
    recordedAt: string;
    rows: OwingLineItem[];
  }) => {
    const now = new Date().toISOString();
    const entryTotal = computeRowsTotal(payload.rows);
    const normalizedInputName = payload.customerName.trim().toLowerCase();

    setStore((prev) => {
      const existingIndex = prev.debtors.findIndex((d) =>
        payload.targetDebtorId
          ? d.id === payload.targetDebtorId
          : d.customerName.trim().toLowerCase() === normalizedInputName,
      );

      const newEntry: OwingEntry = {
        id: createId('owe'),
        recordedAt: payload.recordedAt,
        createdAt: now,
        rows: payload.rows,
        totalAmount: entryTotal,
      };

      if (existingIndex >= 0) {
        const current = prev.debtors[existingIndex];
        const nextEntries: OwingEntry[] = [newEntry, ...current.owingEntries];

        const updatedPerson: DebtorRecord = {
          ...current,
          customerName: payload.customerName.trim(),
          owingEntries: nextEntries,
          totalOwed: computeEntriesTotal(nextEntries),
          itemsSummary: summarizeOwingEntries(nextEntries),
          updatedAt: now,
        };

        const nextList = prev.debtors.map((d, idx) =>
          idx === existingIndex ? updatedPerson : d,
        );

        return {
          ...prev,
          debtors: groupDebtorsByPerson(nextList),
        };
      }

      const newPerson: DebtorRecord = {
        id: createId('deb'),
        customerName: payload.customerName.trim(),
        itemsSummary: summarizeOwingEntries([newEntry]),
        totalOwed: entryTotal,
        owingEntries: [newEntry],
        payments: [],
        createdAt: now,
        updatedAt: now,
      };

      return {
        ...prev,
        debtors: [newPerson, ...prev.debtors],
      };
    });

    notify(
      payload.targetDebtorId
        ? `Added new owing record under ${payload.customerName.trim()}`
        : `Saved owing record for ${payload.customerName.trim()}`,
    );
    setDebtorSheetOpen(false);
    setTargetDebtorForEntry(null);
  };

  const handleRecordPayment = (
    debtorId: string,
    amount: number,
    paidAt: string,
    note: string,
    entryId?: string,
  ) => {
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      debtors: prev.debtors.map((d) =>
        d.id === debtorId
          ? {
              ...d,
              payments: [
                ...d.payments,
                {
                  id: createId('pay'),
                  amount,
                  paidAt,
                  note,
                  createdAt: now,
                  ...(entryId ? {entryId} : {}),
                },
              ],
              updatedAt: now,
            }
          : d,
      ),
    }));
    notify('Payment recorded');
  };

  const handleAcknowledgePersonPaid = (debtor: DebtorRecord) => {
    const stats = getDebtorStats(debtor);
    if (stats.balanceRemaining <= 0) return;
    handleRecordPayment(
      debtor.id,
      stats.balanceRemaining,
      getTodayISODate(),
      'Acknowledged paid in full',
    );
    notify(`Acknowledged ${debtor.customerName} has paid`);
  };

  const handleAcknowledgeRecordPaid = (
    debtor: DebtorRecord,
    entryId: string,
    remainingAmount: number,
    recordNum: number,
  ) => {
    if (remainingAmount <= 0) return;
    handleRecordPayment(
      debtor.id,
      remainingAmount,
      getTodayISODate(),
      `Acknowledged Record #${recordNum} paid`,
      entryId,
    );
    notify(`Acknowledged Record #${recordNum} for ${debtor.customerName} is paid`);
  };

  const handleRemovePayment = (debtorId: string, paymentId: string) => {
    const now = new Date().toISOString();
    setStore((prev) => ({
      ...prev,
      debtors: prev.debtors.map((d) =>
        d.id === debtorId
          ? {
              ...d,
              payments: d.payments.filter((p) => p.id !== paymentId),
              updatedAt: now,
            }
          : d,
      ),
    }));
    notify('Payment entry removed');
  };

  const handleDeleteDebtor = (debtorId: string) => {
    setStore((prev) => ({
      ...prev,
      debtors: prev.debtors.filter((d) => d.id !== debtorId),
    }));
    setSelectedDebtorId(null);
    setInitialPayEntryId(null);
    notify('Debtor record deleted');
  };

  const handleDeleteOwingEntry = (debtorId: string, entryId: string) => {
    const now = new Date().toISOString();
    const targetDebtor = store.debtors.find((d) => d.id === debtorId);
    const willDeletePerson =
      targetDebtor !== undefined &&
      targetDebtor.owingEntries.filter((e) => e.id !== entryId).length === 0;

    setStore((prev) => ({
      ...prev,
      debtors: prev.debtors.flatMap((d) => {
        if (d.id !== debtorId) return [d];
        const remainingEntries = d.owingEntries.filter((e) => e.id !== entryId);
        if (remainingEntries.length === 0) return [];
        const nextTotalOwed = computeEntriesTotal(remainingEntries);
        const nextPayments = d.payments.filter((p) => p.entryId !== entryId);
        return [
          {
            ...d,
            owingEntries: remainingEntries,
            payments: nextPayments,
            totalOwed: nextTotalOwed,
            itemsSummary: summarizeOwingEntries(remainingEntries),
            updatedAt: now,
          },
        ];
      }),
    }));

    if (willDeletePerson && selectedDebtorId === debtorId) {
      setSelectedDebtorId(null);
      setInitialPayEntryId(null);
    } else if (initialPayEntryId === entryId) {
      setInitialPayEntryId(null);
    }
    notify('Owing record deleted');
  };

  const handleUpdateSettings = (settings: ShopSettings) => {
    setStore((prev) => ({...prev, settings}));
  };

  const handleLoadSample = () => {
    const sample = buildSampleShopData();
    setStore((prev) => ({
      ...prev,
      purchases: [...sample.purchases, ...prev.purchases],
      debtors: groupDebtorsByPerson([...sample.debtors, ...prev.debtors]),
    }));
    notify('Sample shop records loaded');
  };

  const handleClearAll = () => {
    const nowMs = Date.now();
    const clearedAt = new Date(nowMs).toISOString();
    const expiresAt = new Date(nowMs + CLEAR_RETENTION_MS).toISOString();

    setStore((prev) => {
      const existingBatches = purgeExpiredClearedBatches(prev.clearedBatches, nowMs);
      if (prev.purchases.length === 0 && prev.debtors.length === 0) {
        return {
          ...EMPTY_STORE,
          settings: prev.settings,
          clearedBatches: existingBatches,
        };
      }
      const newBatch: ClearedLedgerBatch = {
        id: createId('clr'),
        clearedAt,
        expiresAt,
        purchases: prev.purchases,
        debtors: prev.debtors,
      };
      return {
        ...EMPTY_STORE,
        settings: prev.settings,
        clearedBatches: [newBatch, ...existingBatches],
      };
    });
    notify('Records cleared · recoverable for 14 days in Settings');
  };

  const handleRestoreClearedBatch = (batchId: string) => {
    setStore((prev) => {
      const activeBatches = purgeExpiredClearedBatches(prev.clearedBatches);
      const target = activeBatches.find((b) => b.id === batchId);
      if (!target) {
        return {...prev, clearedBatches: activeBatches};
      }

      const existingPurchaseIds = new Set(prev.purchases.map((p) => p.id));
      const restoredPurchases = target.purchases.filter(
        (p) => !existingPurchaseIds.has(p.id),
      );

      const existingDebtorIds = new Set(prev.debtors.map((d) => d.id));
      const restoredDebtors = target.debtors.filter(
        (d) => !existingDebtorIds.has(d.id),
      );

      return {
        ...prev,
        purchases: [...prev.purchases, ...restoredPurchases],
        debtors: groupDebtorsByPerson([...prev.debtors, ...restoredDebtors]),
        clearedBatches: activeBatches.filter((b) => b.id !== batchId),
      };
    });
    notify('Cleared records restored');
  };

  const handlePermanentlyDeleteClearedBatch = (batchId: string) => {
    setStore((prev) => ({
      ...prev,
      clearedBatches: (prev.clearedBatches ?? []).filter((b) => b.id !== batchId),
    }));
    notify('Cleared records deleted permanently');
  };

  const openNewPurchaseSheet = () => {
    setEditingPurchases([]);
    setPurchaseSheetOpen(true);
  };

  const openNewOwingSheet = () => {
    setTargetDebtorForEntry(null);
    setDebtorSheetOpen(true);
  };

  const openAddMoreOwingForPerson = (debtor: DebtorRecord) => {
    setSelectedDebtorId(null);
    setTargetDebtorForEntry(debtor);
    setDebtorSheetOpen(true);
  };

  const navItems: Array<{id: AppTab; label: string; icon: React.ReactNode}> = [
    {id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-5 w-5" />},
    {id: 'market', label: 'Goods', icon: <ShoppingBag className="h-5 w-5" />},
    {id: 'debtors', label: 'Debtors', icon: <Users className="h-5 w-5" />},
    {id: 'settings', label: 'Settings', icon: <Settings className="h-5 w-5" />},
  ];

  const handleSelectTab = (tab: AppTab) => {
    setActiveTab(tab);
    window.scrollTo({top: 0, behavior: 'smooth'});
  };

  const handleToggleDarkMode = () => {
    const nextTheme = isDarkMode ? 'light' : 'dark';
    setStore((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        theme: nextTheme,
      },
    }));
    notify(nextTheme === 'dark' ? 'Dark mode enabled' : 'Light mode enabled');
  };

  return (
    <div className="min-h-dvh overflow-x-hidden bg-[#F7F8FA] text-[#0F172A] dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile compact sticky top app bar (52px) */}
      <header className="sticky top-0 z-30 flex h-[52px] items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden pt-safe">
        <button
          type="button"
          onClick={() => handleSelectTab('overview')}
          className="flex items-center gap-2 font-display text-base font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-700 text-white dark:bg-emerald-600">
            <BookOpen className="h-4 w-4" />
          </span>
          Cheta
        </button>

        <button
          type="button"
          onClick={handleToggleDarkMode}
          aria-label={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 shrink-0"
        >
          {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>
      </header>

      <div className="mx-auto flex max-w-7xl">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-60 lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-slate-200 lg:bg-white lg:p-5 dark:lg:border-slate-800 dark:lg:bg-slate-900">
          <div className="space-y-6">
            <button
              type="button"
              onClick={() => handleSelectTab('overview')}
              className="flex items-center gap-2.5 px-1 text-left"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-700 text-white dark:bg-emerald-600">
                <BookOpen className="h-5 w-5" />
              </span>
              <span className="font-display text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
                Cheta
              </span>
            </button>

            <nav aria-label="Main navigation" className="space-y-1">
              {navItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition whitespace-nowrap ${
                      active
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                    }`}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handleToggleDarkMode}
              className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span className="flex items-center gap-2.5">
                {isDarkMode ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4 text-slate-600" />
                )}
                {isDarkMode ? 'Light Mode' : 'Dark Mode'}
              </span>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {themeMode === 'system' ? 'Auto' : isDarkMode ? 'On' : 'Off'}
              </span>
            </button>
          </div>
        </aside>

        {/* Main Scrollable Content */}
        <main className="min-w-0 flex-1 px-4 pt-5 pb-24 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto max-w-5xl">
            {activeTab === 'overview' && (
              <OverviewView
                purchases={store.purchases}
                debtors={store.debtors}
                settings={store.settings}
                onAddPurchase={openNewPurchaseSheet}
                onAddDebtor={openNewOwingSheet}
                onOpenDebtor={(d, readOnlyHistory) => {
                  setInitialPayEntryId(null);
                  setDetailReadOnly(Boolean(readOnlyHistory));
                  setSelectedDebtorId(d.id);
                }}
                onNavigate={(tab) => {
                  setActiveTab(tab);
                  window.scrollTo({top: 0, behavior: 'smooth'});
                }}
                onLoadSample={handleLoadSample}
                onNotify={notify}
              />
            )}

            {activeTab === 'market' && (
              <MarketView
                purchases={store.purchases}
                settings={store.settings}
                onAddPurchaseSheet={openNewPurchaseSheet}
                onEditTrip={(items) => {
                  setEditingPurchases(items);
                  setPurchaseSheetOpen(true);
                }}
                onDuplicateTrip={handleDuplicateTrip}
                onNotify={notify}
              />
            )}

            {activeTab === 'debtors' && (
              <DebtorsView
                debtors={store.debtors}
                settings={store.settings}
                onAddDebtor={openNewOwingSheet}
                onAddMoreOwing={openAddMoreOwingForPerson}
                onOpenDebtor={(d, focusEntryId, readOnlyHistory) => {
                  setInitialPayEntryId(focusEntryId ?? null);
                  setDetailReadOnly(Boolean(readOnlyHistory));
                  setSelectedDebtorId(d.id);
                }}
                onAcknowledgePaid={handleAcknowledgePersonPaid}
                onAcknowledgeRecordPaid={handleAcknowledgeRecordPaid}
                onDeleteOwingEntry={handleDeleteOwingEntry}
                onNotify={notify}
              />
            )}

            {activeTab === 'settings' && (
              <SettingsView
                store={store}
                onUpdateSettings={handleUpdateSettings}
                onRestoreBackup={(restored) => setStore(restored)}
                onClearAll={handleClearAll}
                onRestoreClearedBatch={handleRestoreClearedBatch}
                onDeleteClearedBatchPermanently={handlePermanentlyDeleteClearedBatch}
                onNotify={notify}
              />
            )}
          </div>
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (hidden while virtual keyboard is open) */}
      {!keyboardOpen && (
        <nav
          aria-label="Mobile navigation"
          className="fixed right-0 bottom-0 left-0 z-30 border-t border-slate-200 bg-white/95 backdrop-blur-md dark:border-slate-800 dark:bg-slate-900/95 lg:hidden pb-safe"
        >
          <div className="grid h-[58px] grid-cols-4 items-center">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                  }`}
                >
                  {item.icon}
                  <span className="text-[11px] font-semibold tracking-tight whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Sheets & Modals */}
      <MarketPurchaseSheet
        isOpen={purchaseSheetOpen}
        editingPurchases={editingPurchases}
        existingPurchases={store.purchases}
        existingDebtors={store.debtors}
        settings={store.settings}
        onClose={() => {
          setPurchaseSheetOpen(false);
          setEditingPurchases([]);
        }}
        onSaveTrip={handleSaveTrip}
        onDeleteTrip={handleDeleteTrip}
      />

      <DebtorSheet
        isOpen={debtorSheetOpen}
        existingDebtors={store.debtors}
        existingPurchases={store.purchases}
        targetDebtor={targetDebtorForEntry}
        settings={store.settings}
        onClose={() => {
          setDebtorSheetOpen(false);
          setTargetDebtorForEntry(null);
        }}
        onSave={handleSaveOwingRecord}
      />

      <DebtorDetailSheet
        debtor={selectedDebtor}
        initialPayEntryId={initialPayEntryId}
        readOnlyHistory={detailReadOnly}
        settings={store.settings}
        onClose={() => {
          setSelectedDebtorId(null);
          setInitialPayEntryId(null);
          setDetailReadOnly(false);
        }}
        onAddMoreOwing={openAddMoreOwingForPerson}
        onRecordPayment={handleRecordPayment}
        onRemovePayment={handleRemovePayment}
        onDeleteOwingEntry={handleDeleteOwingEntry}
        onDeleteDebtor={handleDeleteDebtor}
        onNotify={notify}
      />

      <OfflineIndicator />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white shadow-lg dark:border dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 lg:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
