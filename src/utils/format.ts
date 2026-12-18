import type {
  CurrencyOption,
  DebtorComputedStats,
  DebtorRecord,
  MarketPurchase,
  OwingEntry,
  OwingEntryComputedStats,
  OwingLineItem,
  ShopSettings,
} from '../types';

export const CURRENCY_OPTIONS: CurrencyOption[] = [
  {code: 'NGN', symbol: '₦', label: 'Nigerian Naira (NGN)'},
  {code: 'USD', symbol: '$', label: 'US Dollar (USD)'},
  {code: 'GBP', symbol: '£', label: 'British Pound (GBP)'},
  {code: 'GHS', symbol: '₵', label: 'Ghanaian Cedi (GHS)'},
  {code: 'EUR', symbol: '€', label: 'Euro (EUR)'},
];

export function getTodayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getMonthStartISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function getWeekAgoISODate(): string {
  const now = new Date();
  now.setDate(now.getDate() - 6);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMoney(amount: number, symbol = '₦'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const hasDecimals = Math.abs(safe % 1) > 0.001;
  const formatted = new Intl.NumberFormat('en-NG', {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: 2,
  }).format(safe);
  return `${symbol}${formatted}`;
}

export function formatDateLabel(isoDate: string): string {
  if (!isoDate) return '';
  const today = getTodayISODate();
  if (isoDate === today) return 'Today';

  const yesterdayDate = new Date();
  yesterdayDate.setDate(yesterdayDate.getDate() - 1);
  const yesterday = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, '0')}-${String(yesterdayDate.getDate()).padStart(2, '0')}`;
  if (isoDate === yesterday) return 'Yesterday';

  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const parsed = new Date(y, m - 1, d);
  return parsed.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTimeLabel(
  isoTimestamp?: string,
  fallbackDate?: string,
): string {
  if (isoTimestamp) {
    const parsed = new Date(isoTimestamp);
    if (!Number.isNaN(parsed.getTime())) {
      const datePart = parsed.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
      const timePart = parsed.toLocaleTimeString('en-US', {
        hour: 'numeric',
        minute: '2-digit',
      });
      return `${datePart}, ${timePart}`;
    }
  }
  return fallbackDate ? formatDateLabel(fallbackDate) : '';
}

export function parseAlphanumericQuantity(qty: string): number | null {
  const trimmed = qty.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d+(?:\.\d+)?)/);
  if (!match) return null;
  const num = parseFloat(match[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function computeRowsTotal(rows: OwingLineItem[]): number {
  const sum = rows.reduce((acc, row) => acc + (Number(row.price) || 0), 0);
  return Number(sum.toFixed(2));
}

export function computeEntriesTotal(entries: OwingEntry[]): number {
  const sum = entries.reduce((acc, entry) => acc + (Number(entry.totalAmount) || 0), 0);
  return Number(sum.toFixed(2));
}

export function summarizeOwingEntries(entries: OwingEntry[]): string {
  const allRows = entries.flatMap((e) => e.rows);
  if (allRows.length === 0) return '';
  const labels = allRows.slice(0, 3).map((r) => {
    const q = r.quantity.trim();
    return q ? `${q} ${r.item}` : r.item;
  });
  if (allRows.length > 3) {
    labels.push(`+${allRows.length - 3} more`);
  }
  return labels.join(', ');
}

export function getOverdueThreshold(settings: ShopSettings): number {
  const n = Number(settings.overdueDaysThreshold);
  return Number.isFinite(n) && n >= 1 ? Math.min(365, Math.round(n)) : 7;
}

export function getDaysElapsed(recordedAt?: string, createdAt?: string): number {
  let targetDateStr = '';
  if (recordedAt && /^\d{4}-\d{2}-\d{2}$/.test(recordedAt.trim())) {
    targetDateStr = recordedAt.trim();
  } else if (createdAt) {
    const parsed = new Date(createdAt);
    if (!Number.isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      targetDateStr = `${y}-${m}-${d}`;
    }
  }
  if (!targetDateStr) return 0;

  const [ty, tm, td] = targetDateStr.split('-').map(Number);
  if (!ty || !tm || !td) return 0;

  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.round((todayUtc - targetUtc) / 86_400_000);
  return Math.max(0, diffDays);
}

export function formatOwingDuration(days: number): string {
  if (days <= 0) return 'Today';
  if (days === 1) return '1 day';
  return `${days} days`;
}

export function getDebtorItemCount(debtor: DebtorRecord): number {
  return debtor.owingEntries.reduce((sum, entry) => sum + entry.rows.length, 0);
}

export function getOwingEntriesStats(
  debtor: DebtorRecord,
): Map<string, OwingEntryComputedStats> {
  const result = new Map<string, OwingEntryComputedStats>();
  const directPaidByEntry = new Map<string, number>();
  let unlinkedPaid = 0;

  for (const p of debtor.payments) {
    const amt = Number(p.amount) || 0;
    if (amt <= 0) continue;
    if (p.entryId && debtor.owingEntries.some((e) => e.id === p.entryId)) {
      directPaidByEntry.set(p.entryId, (directPaidByEntry.get(p.entryId) ?? 0) + amt);
    } else {
      unlinkedPaid += amt;
    }
  }

  // Apply general/person-wide payments oldest-first (owingEntries are stored newest-first)
  const chronological = [...debtor.owingEntries].reverse();
  let remainingUnlinked = unlinkedPaid;

  for (const entry of chronological) {
    const directPaid = directPaidByEntry.get(entry.id) ?? 0;
    const afterDirect = Math.max(0, entry.totalAmount - directPaid);
    const allocatedGeneral = Math.min(afterDirect, remainingUnlinked);
    remainingUnlinked = Math.max(0, remainingUnlinked - allocatedGeneral);

    const paid = Number(Math.min(entry.totalAmount, directPaid + allocatedGeneral).toFixed(2));
    const remaining = Math.max(0, Number((entry.totalAmount - paid).toFixed(2)));
    const status =
      remaining <= 0 ? 'settled' : paid > 0 ? 'partial' : 'unpaid';
    const daysOwing =
      remaining <= 0 ? 0 : getDaysElapsed(entry.recordedAt, entry.createdAt);

    result.set(entry.id, {paid, remaining, status, daysOwing});
  }

  return result;
}

export function getDebtorStats(debtor: DebtorRecord): DebtorComputedStats {
  const totalPaid = debtor.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
  const balanceRemaining = Math.max(0, Number((debtor.totalOwed - totalPaid).toFixed(2)));
  const status =
    balanceRemaining <= 0 ? 'settled' : totalPaid > 0 ? 'partial' : 'unpaid';
  const progressPercent =
    debtor.totalOwed > 0
      ? Math.min(100, Math.round((totalPaid / debtor.totalOwed) * 100))
      : 100;

  let oldestUnpaidDays = 0;
  let oldestUnpaidDate: string | null = null;

  if (balanceRemaining > 0) {
    const entryStatsMap = getOwingEntriesStats(debtor);
    for (const entry of debtor.owingEntries) {
      const es = entryStatsMap.get(entry.id);
      if (es && es.remaining > 0) {
        if (oldestUnpaidDate === null || es.daysOwing >= oldestUnpaidDays) {
          oldestUnpaidDays = es.daysOwing;
          oldestUnpaidDate = entry.recordedAt || entry.createdAt || null;
        }
      }
    }
  }

  return {
    totalPaid,
    balanceRemaining,
    status,
    progressPercent,
    oldestUnpaidDays,
    oldestUnpaidDate,
  };
}

export function buildReminderMessage(
  debtor: DebtorRecord,
  stats: DebtorComputedStats,
  settings: ShopSettings,
): string {
  const shopLabel = settings.shopName.trim() || 'our shop';
  const sym = settings.currencySymbol;
  const itemText = debtor.itemsSummary.trim() ? ` for ${debtor.itemsSummary.trim()}` : '';
  const ageText =
    stats.oldestUnpaidDays > 0
      ? ` (owing for ${formatOwingDuration(stats.oldestUnpaidDays)})`
      : '';
  const paidNote =
    stats.totalPaid > 0
      ? ` Out of ${formatMoney(debtor.totalOwed, sym)}, you have paid ${formatMoney(stats.totalPaid, sym)}.`
      : '';
  const payToNote = settings.paymentDetails?.trim()
    ? ` Pay to: ${settings.paymentDetails.trim()}.`
    : '';

  return `Hello ${debtor.customerName}, gentle reminder from ${shopLabel} regarding your balance of ${formatMoney(stats.balanceRemaining, sym)}${itemText}${ageText}.${paidNote}${payToNote} Thank you!`;
}

function toTimestampMs(iso?: string): number {
  if (!iso) return 0;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function comparePurchasesNewestFirst(
  a: MarketPurchase,
  b: MarketPurchase,
): number {
  if (a.purchasedAt !== b.purchasedAt) {
    return b.purchasedAt.localeCompare(a.purchasedAt);
  }
  const createdDiff = toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
  if (createdDiff !== 0) return createdDiff;
  const updatedDiff = toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt);
  if (updatedDiff !== 0) return updatedDiff;
  return b.id.localeCompare(a.id);
}

export function normalizeSearchText(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u201C\u201D\u2033]/g, '"')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeGoodsKey(itemName: string): string {
  return normalizeSearchText(itemName);
}

export interface LatestGoodGroup {
  key: string;
  latest: MarketPurchase;
  previousCount: number;
  history: MarketPurchase[];
}

export function getLatestPurchasesByItem(
  purchases: MarketPurchase[],
): LatestGoodGroup[] {
  const sorted = [...purchases].sort(comparePurchasesNewestFirst);
  const grouped = new Map<string, LatestGoodGroup>();

  for (const item of sorted) {
    const key = normalizeGoodsKey(item.itemName) || item.id;
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, {
        key,
        latest: item,
        previousCount: 0,
        history: [item],
      });
    } else {
      existing.history.push(item);
      existing.previousCount = existing.history.length - 1;
    }
  }

  return Array.from(grouped.values());
}

export function resolveGoodsUnitPrice(purchase: MarketPurchase): number | null {
  if (
    purchase.unitPrice !== undefined &&
    Number.isFinite(purchase.unitPrice) &&
    purchase.unitPrice >= 0
  ) {
    return purchase.unitPrice;
  }
  const numericQty = parseAlphanumericQuantity(purchase.quantity);
  if (numericQty !== null && numericQty > 0) {
    return Number((purchase.totalAmount / numericQty).toFixed(2));
  }
  return null;
}


