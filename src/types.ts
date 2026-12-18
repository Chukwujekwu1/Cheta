export interface MarketPurchase {
  id: string;
  tripId?: string;
  itemName: string;
  quantity: string; // Alphanumeric, e.g. "4 cartons", "2 bags", "5pcs"
  unitPrice?: number;
  totalAmount: number;
  supplierOrMarket: string;
  purchasedAt: string; // YYYY-MM-DD
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface DebtorPayment {
  id: string;
  amount: number;
  paidAt: string; // YYYY-MM-DD
  note: string;
  createdAt?: string; // ISO date-time timestamp
  entryId?: string; // Specific OwingEntry ID when paying for a particular record
}

export interface OwingLineItem {
  id: string;
  quantity: string; // Alphanumeric, e.g. "2 bags", "3pcs", "half carton"
  item: string;
  unitPrice?: number;
  price: number;
}

export interface OwingEntry {
  id: string;
  recordedAt: string; // YYYY-MM-DD
  createdAt?: string; // ISO date-time timestamp
  rows: OwingLineItem[];
  totalAmount: number;
}

export interface DebtorRecord {
  id: string;
  customerName: string;
  itemsSummary: string;
  totalOwed: number;
  owingEntries: OwingEntry[];
  payments: DebtorPayment[];
  createdAt: string;
  updatedAt: string;
}

export type CurrencyCode = 'NGN' | 'USD' | 'GBP' | 'GHS' | 'EUR';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface CurrencyOption {
  code: CurrencyCode;
  symbol: string;
  label: string;
}

export interface ShopSettings {
  shopName: string;
  currencyCode: CurrencyCode;
  currencySymbol: string;
  defaultMarket: string;
  overdueDaysThreshold?: number;
  paymentDetails?: string;
  lastBackupAt?: string;
  theme?: ThemeMode;
}

export interface ClearedLedgerBatch {
  id: string;
  clearedAt: string; // ISO timestamp
  expiresAt: string; // ISO timestamp (14 days after clearedAt)
  purchases: MarketPurchase[];
  debtors: DebtorRecord[];
}

export interface OjaBookStore {
  version: 1;
  purchases: MarketPurchase[];
  debtors: DebtorRecord[];
  settings: ShopSettings;
  clearedBatches?: ClearedLedgerBatch[];
}

export type AppTab = 'overview' | 'market' | 'debtors' | 'settings';

export type DebtorStatus = 'unpaid' | 'partial' | 'settled';

export interface DebtorComputedStats {
  totalPaid: number;
  balanceRemaining: number;
  status: DebtorStatus;
  progressPercent: number;
  oldestUnpaidDays: number;
  oldestUnpaidDate: string | null;
}

export interface OwingEntryComputedStats {
  paid: number;
  remaining: number;
  status: DebtorStatus;
  daysOwing: number;
}
