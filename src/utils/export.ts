import type {DebtorRecord, MarketPurchase, OjaBookStore} from '../types';
import {formatDateTimeLabel, getDebtorStats, getTodayISODate} from './format';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], {type: mimeType});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsv(value: string | number | undefined): string {
  const str = value === undefined ? '' : String(value);
  if (/[",\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportJsonBackup(store: OjaBookStore): void {
  const today = getTodayISODate();
  triggerDownload(
    `cheta-backup-${today}.json`,
    JSON.stringify(store, null, 2),
    'application/json',
  );
}

export function exportPurchasesCsv(purchases: MarketPurchase[]): void {
  const today = getTodayISODate();
  const headers = [
    'Date',
    'Created At',
    'Quantity',
    'Item Name',
    'Unit Price',
    'Total Price',
    'Supplier / Market',
    'Notes',
  ];
  const rows = purchases.map((p) =>
    [
      p.purchasedAt,
      formatDateTimeLabel(p.createdAt, p.purchasedAt),
      p.quantity,
      p.itemName,
      p.unitPrice ?? '',
      p.totalAmount,
      p.supplierOrMarket,
      p.notes,
    ]
      .map(escapeCsv)
      .join(','),
  );
  triggerDownload(
    `cheta-goods-${today}.csv`,
    [headers.join(','), ...rows].join('\n'),
    'text/csv;charset=utf-8;',
  );
}

export function exportDebtorsCsv(debtors: DebtorRecord[]): void {
  const today = getTodayISODate();
  const headers = [
    'Person Name',
    'Date Recorded',
    'Created At',
    'Quantity',
    'Item',
    'Unit Price',
    'Price',
    'Person Total Owed',
    'Total Paid',
    'Balance Remaining',
    'Status',
  ];
  const rows: string[] = [];
  for (const d of debtors) {
    const stats = getDebtorStats(d);
    for (const entry of d.owingEntries) {
      for (const item of entry.rows) {
        rows.push(
          [
            d.customerName,
            entry.recordedAt,
            formatDateTimeLabel(entry.createdAt ?? d.createdAt, entry.recordedAt),
            item.quantity,
            item.item,
            item.unitPrice ?? '',
            item.price,
            d.totalOwed,
            stats.totalPaid,
            stats.balanceRemaining,
            stats.status,
          ]
            .map(escapeCsv)
            .join(','),
        );
      }
    }
  }
  triggerDownload(
    `cheta-debtors-${today}.csv`,
    [headers.join(','), ...rows].join('\n'),
    'text/csv;charset=utf-8;',
  );
}
