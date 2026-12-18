import type {
  ClearedLedgerBatch,
  DebtorPayment,
  DebtorRecord,
  MarketPurchase,
  OjaBookStore,
  OwingEntry,
  OwingLineItem,
  ShopSettings,
} from '../types';
import {
  computeEntriesTotal,
  computeRowsTotal,
  getTodayISODate,
  summarizeOwingEntries,
} from './format';

const STORAGE_KEY = 'ojabook_v1_data';

export const CLEAR_RETENTION_DAYS = 14;
export const CLEAR_RETENTION_MS = CLEAR_RETENTION_DAYS * 24 * 60 * 60 * 1000;

export const DEFAULT_SETTINGS: ShopSettings = {
  shopName: '',
  currencyCode: 'NGN',
  currencySymbol: '₦',
  defaultMarket: '',
  overdueDaysThreshold: 7,
  paymentDetails: '',
  theme: 'system',
};

export const EMPTY_STORE: OjaBookStore = {
  version: 1,
  purchases: [],
  debtors: [],
  settings: DEFAULT_SETTINGS,
  clearedBatches: [],
};

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizePurchase(raw: unknown): MarketPurchase | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.id !== 'string' ||
    typeof rec.itemName !== 'string' ||
    typeof rec.totalAmount !== 'number' ||
    !Number.isFinite(rec.totalAmount)
  ) {
    return null;
  }

  let quantity = '1';
  if (typeof rec.quantity === 'string' && rec.quantity.trim()) {
    quantity = rec.quantity.trim();
  } else if (typeof rec.quantity === 'number' && Number.isFinite(rec.quantity)) {
    const unit = typeof rec.unit === 'string' && rec.unit ? ` ${rec.unit}` : '';
    quantity = `${rec.quantity}${unit}`;
  }

  const nowIso = new Date().toISOString();

  return {
    id: rec.id,
    tripId: typeof rec.tripId === 'string' ? rec.tripId : undefined,
    itemName: rec.itemName,
    quantity,
    unitPrice:
      typeof rec.unitPrice === 'number' && Number.isFinite(rec.unitPrice)
        ? rec.unitPrice
        : undefined,
    totalAmount: Number(rec.totalAmount.toFixed(2)),
    supplierOrMarket:
      typeof rec.supplierOrMarket === 'string' ? rec.supplierOrMarket : '',
    purchasedAt:
      typeof rec.purchasedAt === 'string' && rec.purchasedAt
        ? rec.purchasedAt
        : getTodayISODate(),
    notes: typeof rec.notes === 'string' ? rec.notes : '',
    createdAt: typeof rec.createdAt === 'string' ? rec.createdAt : nowIso,
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : nowIso,
  };
}

function normalizeLineItem(raw: unknown): OwingLineItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.item !== 'string' || typeof r.price !== 'number' || !Number.isFinite(r.price)) {
    return null;
  }
  return {
    id: typeof r.id === 'string' ? r.id : createId('row'),
    quantity: typeof r.quantity === 'string' ? r.quantity : String(r.quantity ?? '1'),
    item: r.item,
    unitPrice:
      typeof r.unitPrice === 'number' && Number.isFinite(r.unitPrice)
        ? r.unitPrice
        : undefined,
    price: Number(r.price.toFixed(2)),
  };
}

function normalizeDebtor(raw: unknown): DebtorRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  if (
    typeof rec.id !== 'string' ||
    typeof rec.customerName !== 'string' ||
    typeof rec.totalOwed !== 'number' ||
    !Number.isFinite(rec.totalOwed) ||
    !Array.isArray(rec.payments)
  ) {
    return null;
  }

  const createdAt =
    typeof rec.createdAt === 'string' ? rec.createdAt : new Date().toISOString();
  const updatedAt =
    typeof rec.updatedAt === 'string' ? rec.updatedAt : createdAt;
  const itemsSummaryRaw =
    typeof rec.itemsSummary === 'string' ? rec.itemsSummary : '';

  let owingEntries: OwingEntry[] = [];
  if (Array.isArray(rec.owingEntries) && rec.owingEntries.length > 0) {
    owingEntries = rec.owingEntries
      .map((entry): OwingEntry | null => {
        if (!entry || typeof entry !== 'object') return null;
        const e = entry as Record<string, unknown>;
        const rows = Array.isArray(e.rows)
          ? e.rows.map(normalizeLineItem).filter((x): x is OwingLineItem => x !== null)
          : [];
        if (rows.length === 0) return null;
        return {
          id: typeof e.id === 'string' ? e.id : createId('owe'),
          recordedAt:
            typeof e.recordedAt === 'string' ? e.recordedAt : createdAt.slice(0, 10),
          createdAt: typeof e.createdAt === 'string' ? e.createdAt : createdAt,
          rows,
          totalAmount: computeRowsTotal(rows),
        };
      })
      .filter((x): x is OwingEntry => x !== null);
  }

  if (owingEntries.length === 0) {
    const fallbackRow: OwingLineItem = {
      id: createId('row'),
      quantity: '1',
      item: itemsSummaryRaw || 'Credit items',
      unitPrice: Number(rec.totalOwed.toFixed(2)),
      price: Number(rec.totalOwed.toFixed(2)),
    };
    owingEntries = [
      {
        id: createId('owe'),
        recordedAt: createdAt.slice(0, 10) || getTodayISODate(),
        createdAt,
        rows: [fallbackRow],
        totalAmount: fallbackRow.price,
      },
    ];
  }

  const totalOwed = computeEntriesTotal(owingEntries);
  const itemsSummary = summarizeOwingEntries(owingEntries) || itemsSummaryRaw;

  return {
    id: rec.id,
    customerName: rec.customerName.trim(),
    itemsSummary,
    totalOwed,
    owingEntries,
    payments: rec.payments as DebtorPayment[],
    createdAt,
    updatedAt,
  };
}

export function groupDebtorsByPerson(debtors: DebtorRecord[]): DebtorRecord[] {
  const map = new Map<string, DebtorRecord>();
  for (const d of debtors) {
    const key = d.customerName.trim().toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, d);
    } else {
      const mergedEntries = [...existing.owingEntries, ...d.owingEntries];
      const mergedPayments = [...existing.payments, ...d.payments];
      const totalOwed = computeEntriesTotal(mergedEntries);
      map.set(key, {
        ...existing,
        owingEntries: mergedEntries,
        payments: mergedPayments,
        totalOwed,
        itemsSummary: summarizeOwingEntries(mergedEntries),
        updatedAt:
          d.updatedAt > existing.updatedAt ? d.updatedAt : existing.updatedAt,
      });
    }
  }
  return Array.from(map.values());
}

export function purgeExpiredClearedBatches(
  batches: ClearedLedgerBatch[] | undefined,
  nowMs = Date.now(),
): ClearedLedgerBatch[] {
  if (!Array.isArray(batches) || batches.length === 0) return [];
  return batches.filter((batch) => {
    const expiresMs = Date.parse(batch.expiresAt);
    if (!Number.isFinite(expiresMs)) return false;
    return expiresMs > nowMs && (batch.purchases.length > 0 || batch.debtors.length > 0);
  });
}

function normalizeClearedBatch(raw: unknown, nowMs: number): ClearedLedgerBatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const clearedAt =
    typeof rec.clearedAt === 'string' && Number.isFinite(Date.parse(rec.clearedAt))
      ? rec.clearedAt
      : null;
  if (!clearedAt) return null;

  const clearedMs = Date.parse(clearedAt);
  const expiresAt =
    typeof rec.expiresAt === 'string' && Number.isFinite(Date.parse(rec.expiresAt))
      ? rec.expiresAt
      : new Date(clearedMs + CLEAR_RETENTION_MS).toISOString();

  if (Date.parse(expiresAt) <= nowMs) {
    return null;
  }

  const purchases = Array.isArray(rec.purchases)
    ? rec.purchases.map(normalizePurchase).filter((p): p is MarketPurchase => p !== null)
    : [];
  const debtors = Array.isArray(rec.debtors)
    ? groupDebtorsByPerson(
        rec.debtors.map(normalizeDebtor).filter((d): d is DebtorRecord => d !== null),
      )
    : [];

  if (purchases.length === 0 && debtors.length === 0) return null;

  return {
    id: typeof rec.id === 'string' && rec.id ? rec.id : createId('clr'),
    clearedAt,
    expiresAt,
    purchases,
    debtors,
  };
}

export function validateStorePayload(raw: unknown): OjaBookStore | null {
  if (!raw || typeof raw !== 'object') return null;
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.purchases) || !Array.isArray(data.debtors)) return null;

  const purchases = data.purchases
    .map(normalizePurchase)
    .filter((p): p is MarketPurchase => p !== null);
  const normalizedDebtors = data.debtors
    .map(normalizeDebtor)
    .filter((d): d is DebtorRecord => d !== null);
  const debtors = groupDebtorsByPerson(normalizedDebtors);

  const nowMs = Date.now();
  const clearedBatches = Array.isArray(data.clearedBatches)
    ? data.clearedBatches
        .map((b) => normalizeClearedBatch(b, nowMs))
        .filter((b): b is ClearedLedgerBatch => b !== null)
    : [];

  const rawSettings = (data.settings && typeof data.settings === 'object'
    ? data.settings
    : {}) as Record<string, unknown>;

  const settings: ShopSettings = {
    shopName: typeof rawSettings.shopName === 'string' ? rawSettings.shopName : '',
    currencyCode:
      rawSettings.currencyCode === 'NGN' ||
      rawSettings.currencyCode === 'USD' ||
      rawSettings.currencyCode === 'GBP' ||
      rawSettings.currencyCode === 'GHS' ||
      rawSettings.currencyCode === 'EUR'
        ? rawSettings.currencyCode
        : 'NGN',
    currencySymbol:
      typeof rawSettings.currencySymbol === 'string' && rawSettings.currencySymbol
        ? rawSettings.currencySymbol
        : '₦',
    defaultMarket:
      typeof rawSettings.defaultMarket === 'string' ? rawSettings.defaultMarket : '',
    overdueDaysThreshold:
      typeof rawSettings.overdueDaysThreshold === 'number' &&
      Number.isFinite(rawSettings.overdueDaysThreshold) &&
      rawSettings.overdueDaysThreshold >= 1
        ? Math.min(365, Math.round(rawSettings.overdueDaysThreshold))
        : 7,
    paymentDetails:
      typeof rawSettings.paymentDetails === 'string' ? rawSettings.paymentDetails : '',
    lastBackupAt:
      typeof rawSettings.lastBackupAt === 'string' && rawSettings.lastBackupAt
        ? rawSettings.lastBackupAt
        : undefined,
    theme:
      rawSettings.theme === 'light' ||
      rawSettings.theme === 'dark' ||
      rawSettings.theme === 'system'
        ? rawSettings.theme
        : 'system',
  };

  return {
    version: 1,
    purchases,
    debtors,
    settings,
    clearedBatches,
  };
}

export function loadStore(): OjaBookStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return EMPTY_STORE;
    const parsed = JSON.parse(raw);
    return validateStorePayload(parsed) ?? EMPTY_STORE;
  } catch {
    return EMPTY_STORE;
  }
}

export function saveStore(store: OjaBookStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function buildSampleShopData(): {purchases: MarketPurchase[]; debtors: DebtorRecord[]} {
  const today = getTodayISODate();
  const d = new Date();
  const yesterdayObj = new Date(d);
  yesterdayObj.setDate(d.getDate() - 1);
  const yesterday = `${yesterdayObj.getFullYear()}-${String(yesterdayObj.getMonth() + 1).padStart(2, '0')}-${String(yesterdayObj.getDate()).padStart(2, '0')}`;

  const twelveDaysAgoObj = new Date(d);
  twelveDaysAgoObj.setDate(d.getDate() - 12);
  const twelveDaysAgo = `${twelveDaysAgoObj.getFullYear()}-${String(twelveDaysAgoObj.getMonth() + 1).padStart(2, '0')}-${String(twelveDaysAgoObj.getDate()).padStart(2, '0')}`;
  const twelveDaysAgoIso = twelveDaysAgoObj.toISOString();

  const nowIso = new Date().toISOString();
  const todayTripId = createId('trip');
  const yesterdayTripId = createId('trip');

  const purchases: MarketPurchase[] = [
    {
      id: createId('pur'),
      tripId: todayTripId,
      itemName: 'Golden Penny Spaghetti',
      quantity: '4 cartons',
      unitPrice: 14500,
      totalAmount: 58000,
      supplierOrMarket: 'Iddo Wholesale Market',
      purchasedAt: today,
      notes: 'Paid cash at depot',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: createId('pur'),
      tripId: todayTripId,
      itemName: 'Peak Milk Sachet Roll',
      quantity: '6 bundles',
      unitPrice: 4800,
      totalAmount: 28800,
      supplierOrMarket: 'Iddo Wholesale Market',
      purchasedAt: today,
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: createId('pur'),
      tripId: yesterdayTripId,
      itemName: 'Fresh Tomatoes & Pepper Basket',
      quantity: '2 buckets',
      unitPrice: 12000,
      totalAmount: 24000,
      supplierOrMarket: 'Mile 12 Market',
      purchasedAt: yesterday,
      notes: 'Early morning run',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: createId('pur'),
      tripId: yesterdayTripId,
      itemName: 'Maltina & Coke Crates',
      quantity: '5 crates',
      unitPrice: 7200,
      totalAmount: 36000,
      supplierOrMarket: 'Mile 12 Market',
      purchasedAt: yesterday,
      notes: '',
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const mamaRows: OwingLineItem[] = [
    {
      id: createId('row'),
      quantity: '1 carton',
      item: 'Indomie Super Pack',
      unitPrice: 14500,
      price: 14500,
    },
    {
      id: createId('row'),
      quantity: '2 bottles',
      item: 'Groundnut Oil',
      unitPrice: 5000,
      price: 10000,
    },
  ];

  const tundeRows: OwingLineItem[] = [
    {
      id: createId('row'),
      quantity: '3pcs',
      item: 'Maltina Can',
      unitPrice: 1200,
      price: 3600,
    },
    {
      id: createId('row'),
      quantity: '2 packs',
      item: 'Biscuit & Gala',
      unitPrice: 2450,
      price: 4900,
    },
  ];

  const bisiRows: OwingLineItem[] = [
    {
      id: createId('row'),
      quantity: 'half bag',
      item: 'Local Rice',
      unitPrice: 38000,
      price: 38000,
    },
    {
      id: createId('row'),
      quantity: '4 rolls',
      item: 'Maggi Cubes',
      unitPrice: 1000,
      price: 4000,
    },
  ];

  const debtors: DebtorRecord[] = [
    {
      id: createId('deb'),
      customerName: 'Mama Chinedu',
      itemsSummary: '1 carton Indomie Super Pack, 2 bottles Groundnut Oil',
      totalOwed: 24500,
      owingEntries: [
        {
          id: createId('owe'),
          recordedAt: yesterday,
          createdAt: nowIso,
          rows: mamaRows,
          totalAmount: 24500,
        },
      ],
      payments: [
        {
          id: createId('pay'),
          amount: 10000,
          paidAt: yesterday,
          note: 'First transfer',
          createdAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: createId('deb'),
      customerName: 'Brother Tunde (Tailor)',
      itemsSummary: '3pcs Maltina Can, 2 packs Biscuit & Gala',
      totalOwed: 8500,
      owingEntries: [
        {
          id: createId('owe'),
          recordedAt: twelveDaysAgo,
          createdAt: twelveDaysAgoIso,
          rows: tundeRows,
          totalAmount: 8500,
        },
      ],
      payments: [],
      createdAt: twelveDaysAgoIso,
      updatedAt: twelveDaysAgoIso,
    },
    {
      id: createId('deb'),
      customerName: 'Aunty Bisi Provisions',
      itemsSummary: 'half bag Local Rice, 4 rolls Maggi Cubes',
      totalOwed: 42000,
      owingEntries: [
        {
          id: createId('owe'),
          recordedAt: today,
          createdAt: nowIso,
          rows: bisiRows,
          totalAmount: 42000,
        },
      ],
      payments: [
        {
          id: createId('pay'),
          amount: 42000,
          paidAt: today,
          note: 'Cleared in full via POS',
          createdAt: nowIso,
        },
      ],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  return {purchases, debtors};
}
