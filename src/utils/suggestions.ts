import type {DebtorRecord, MarketPurchase} from '../types';
import {normalizeGoodsKey} from './format';

export interface ItemSuggestion {
  key: string;
  label: string;
  lastUsedMs: number;
  count: number;
}

export interface TextSuggestion {
  key: string;
  label: string;
  sublabel?: string;
  lastUsedMs: number;
  count: number;
}

function toMs(iso?: string, fallbackDate?: string): number {
  if (iso) {
    const parsed = Date.parse(iso);
    if (Number.isFinite(parsed)) return parsed;
  }
  if (fallbackDate) {
    const parsed = Date.parse(fallbackDate);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function buildCustomerSuggestions(
  debtors: DebtorRecord[],
): TextSuggestion[] {
  return debtors
    .filter((d) => typeof d?.customerName === 'string' && d.customerName.trim().length > 0)
    .map((d) => {
      const entries = Array.isArray(d.owingEntries) ? d.owingEntries : [];
      const recordCount = entries.length;
      return {
        key: d.id,
        label: d.customerName.trim(),
        sublabel: `${recordCount} ${recordCount === 1 ? 'record' : 'records'}`,
        lastUsedMs: toMs(d.updatedAt || d.createdAt),
        count: recordCount,
      };
    });
}

export function buildSupplierSuggestions(
  purchases: MarketPurchase[],
): TextSuggestion[] {
  const byKey = new Map<string, TextSuggestion>();

  for (const p of purchases) {
    const raw = typeof p?.supplierOrMarket === 'string' ? p.supplierOrMarket.trim() : '';
    if (!raw) continue;
    const key = normalizeGoodsKey(raw);
    if (!key) continue;
    const ms = toMs(p.updatedAt || p.createdAt, p.purchasedAt);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        key,
        label: raw,
        count: 1,
        lastUsedMs: ms,
      });
    } else {
      existing.count += 1;
      if (ms > existing.lastUsedMs) {
        existing.label = raw;
        existing.lastUsedMs = ms;
      }
    }
  }

  return Array.from(byKey.values()).map((entry) => ({
    ...entry,
    sublabel: `${entry.count} ${entry.count === 1 ? 'entry' : 'entries'}`,
  }));
}

export function buildItemSuggestions(
  debtors: DebtorRecord[],
  purchases: MarketPurchase[],
  preferSource?: 'owing' | 'goods',
): ItemSuggestion[] {
  const byKey = new Map<
    string,
    ItemSuggestion & {source: 'owing' | 'goods'}
  >();

  const upsert = (
    rawName: string,
    source: 'owing' | 'goods',
    lastUsedMs: number,
  ) => {
    const clean = typeof rawName === 'string' ? rawName.trim() : '';
    if (!clean) return;
    const key = normalizeGoodsKey(clean);
    if (!key) return;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        key,
        label: clean,
        source,
        lastUsedMs,
        count: 1,
      });
      return;
    }

    existing.count += 1;
    const shouldReplaceLabel =
      (preferSource &&
        source === preferSource &&
        existing.source !== preferSource) ||
      (source === existing.source && lastUsedMs > existing.lastUsedMs) ||
      (lastUsedMs > existing.lastUsedMs && existing.source !== preferSource);

    if (shouldReplaceLabel) {
      existing.label = clean;
      existing.source = source;
    }

    if (lastUsedMs > existing.lastUsedMs) {
      existing.lastUsedMs = lastUsedMs;
    }
  };

  for (const d of debtors) {
    const entries = Array.isArray(d?.owingEntries) ? d.owingEntries : [];
    for (const entry of entries) {
      const ms = toMs(entry.createdAt || d.updatedAt, entry.recordedAt);
      const rows = Array.isArray(entry.rows) ? entry.rows : [];
      for (const row of rows) {
        upsert(row?.item ?? '', 'owing', ms);
      }
    }
  }

  for (const p of purchases) {
    const ms = toMs(p.updatedAt || p.createdAt, p.purchasedAt);
    upsert(p?.itemName ?? '', 'goods', ms);
  }

  return Array.from(byKey.values()).map(({key, label, lastUsedMs, count}) => ({
    key,
    label,
    lastUsedMs,
    count,
  }));
}

export function filterSuggestions<
  T extends {key: string; label: string; lastUsedMs: number; count: number},
>(items: T[], rawQuery: string, limit = 7): T[] {
  const query = normalizeGoodsKey(rawQuery);
  if (!query) return [];

  const scored: Array<{item: T; rank: number}> = [];

  for (const item of items) {
    const normLabel = normalizeGoodsKey(item.label);
    if (!normLabel) continue;

    if (normLabel === query) {
      scored.push({item, rank: 0});
    } else if (normLabel.startsWith(query)) {
      scored.push({item, rank: 1});
    } else if (normLabel.split(' ').some((word) => word.startsWith(query))) {
      scored.push({item, rank: 2});
    } else if (normLabel.includes(query)) {
      scored.push({item, rank: 3});
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (b.item.lastUsedMs !== a.item.lastUsedMs) {
      return b.item.lastUsedMs - a.item.lastUsedMs;
    }
    if (b.item.count !== a.item.count) {
      return b.item.count - a.item.count;
    }
    return a.item.label.localeCompare(b.item.label);
  });

  return scored.slice(0, limit).map((s) => s.item);
}
