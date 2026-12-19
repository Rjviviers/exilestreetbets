import type { MarketSnapshot, RouteOptions } from './types';
import { CASH_OUT, DEFAULT_OPTIONS, bestRoute } from './routes';

/** One line of the user's stash: how many of an item they own. */
export interface Holding {
  id: string;
  quantity: number;
  /** Optional: what one unit cost when bought, in Divine Orbs. Used for profit/loss. */
  costEach?: number;
}

/** A point in the value history, taken each time prices are loaded. */
export interface PortfolioPoint {
  t: number;
  /** Total fair value in Divine Orbs at that time. */
  value: number;
  /** Price of one unit of each held item at that time, so later price moves can be told apart from buying more. */
  prices?: Record<string, number>;
}

export interface ValuedHolding extends Holding {
  name: string;
  category: string;
  icon?: string;
  /** Fair value of one unit (poe.ninja), in reference units. 0 when the item has no price. */
  unitValue: number;
  /** quantity × unitValue. */
  value: number;
  /** Share of the portfolio's total fair value, 0..1. */
  share: number;
  /**
   * What selling the whole stack would realistically give, using the best route into
   * Divine/Exalted/Chaos from the exchange data (in reference units), or undefined when there is no route.
   * Spendable currencies are their own cash-out.
   */
  cashOut?: number;
  /** Item you would sell into for `cashOut`. */
  cashOutTarget?: string;
  /** value − quantity × costEach, when a cost is known. */
  profit?: number;
  /** True when the item is not in the current price data. */
  unpriced: boolean;
}

export interface PortfolioSummary {
  rows: ValuedHolding[];
  total: number;
  /** Sum of cash-out values; rows without a route count at fair value. */
  cashOutTotal: number;
  /** Sum of known costs, and the profit on those rows. */
  costTotal: number;
  profitTotal: number;
}

/** Add `quantity` of an item, merging with an existing line. Quantity can be negative to remove some. */
export function addHolding(holdings: Holding[], id: string, quantity: number): Holding[] {
  const existing = holdings.find((h) => h.id === id);
  if (!existing) return quantity > 0 ? [...holdings, { id, quantity }] : holdings;
  const q = existing.quantity + quantity;
  return q > 0 ? holdings.map((h) => (h.id === id ? { ...h, quantity: q } : h)) : holdings.filter((h) => h.id !== id);
}

export function setHolding(holdings: Holding[], id: string, patch: Partial<Omit<Holding, 'id'>>): Holding[] {
  return holdings
    .map((h) => (h.id === id ? { ...h, ...patch } : h))
    .filter((h) => h.quantity > 0 && Number.isFinite(h.quantity));
}

export function valuePortfolio(
  snapshot: MarketSnapshot,
  holdings: Holding[],
  options: RouteOptions = DEFAULT_OPTIONS,
): PortfolioSummary {
  const byId = new Map(snapshot.items.map((i) => [i.id, i]));
  const cashOpts: RouteOptions = { ...options, targets: CASH_OUT };
  const rows: ValuedHolding[] = holdings.map((h) => {
    const item = byId.get(h.id);
    const unitValue = item?.value ?? 0;
    const value = unitValue * h.quantity;
    let cashOut: number | undefined;
    let cashOutTarget: string | undefined;
    if (item) {
      if (CASH_OUT.includes(h.id)) {
        cashOut = value;
        cashOutTarget = h.id;
      } else {
        const r = bestRoute(snapshot, h.id, h.quantity, cashOpts);
        if (r && r.target !== h.id) {
          cashOut = r.valueOut;
          cashOutTarget = r.target;
        }
      }
    }
    return {
      ...h,
      name: item?.name ?? h.id,
      category: item?.category ?? '',
      icon: item?.icon,
      unitValue,
      value,
      share: 0,
      cashOut,
      cashOutTarget,
      profit: h.costEach !== undefined && item ? value - h.costEach * h.quantity : undefined,
      unpriced: !item,
    };
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  for (const r of rows) r.share = total > 0 ? r.value / total : 0;
  rows.sort((a, b) => b.value - a.value);
  const costRows = rows.filter((r) => r.profit !== undefined);
  return {
    rows,
    total,
    cashOutTotal: rows.reduce((s, r) => s + (r.cashOut ?? r.value), 0),
    costTotal: costRows.reduce((s, r) => s + (r.costEach ?? 0) * r.quantity, 0),
    profitTotal: costRows.reduce((s, r) => s + (r.profit ?? 0), 0),
  };
}

/**
 * Append a value point, keeping at most one point per `minGapMs` (the latest replaces the previous one
 * inside the gap) and at most `maxPoints` points.
 */
export function recordPoint(history: PortfolioPoint[], point: PortfolioPoint, minGapMs = 60 * 60_000, maxPoints = 500): PortfolioPoint[] {
  const last = history[history.length - 1];
  const next = last && point.t - last.t < minGapMs ? [...history.slice(0, -1), point] : [...history, point];
  return next.slice(-maxPoints);
}

/** Parse a pasted list like "Divine Orb: 12" or "12 x Exalted Orb" into item ids and quantities. */
export function parseHoldingsText(text: string, resolve: (name: string) => string | undefined): { holdings: Holding[]; unknown: string[] } {
  let holdings: Holding[] = [];
  const unknown: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(\d[\d,.]*)\s*[x×]?\s+(.+)$/i) ?? line.match(/^(.+?)\s*[:=,\t]\s*(\d[\d,.]*)$/);
    if (!m) { unknown.push(line); continue; }
    const [qtyStr, name] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    const qty = Number(qtyStr.replace(/,/g, ''));
    const id = resolve(name.trim());
    if (!id || !(qty > 0)) { unknown.push(line); continue; }
    holdings = addHolding(holdings, id, qty);
  }
  return { holdings, unknown };
}

/** Unit prices of the held items, for storing with a history point. */
export function heldPrices(summary: PortfolioSummary): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of summary.rows) if (!r.unpriced) out[r.id] = r.unitValue;
  return out;
}

/**
 * How much the market moved the value of what you hold now, compared with an earlier point's prices.
 * Only items priced at both times count, so adding or removing items does not show up as gain or loss.
 */
export function priceChange(summary: PortfolioSummary, then: PortfolioPoint | undefined): { then: number; now: number; change: number } | undefined {
  if (!then?.prices) return undefined;
  let a = 0, b = 0;
  for (const r of summary.rows) {
    const p = then.prices[r.id];
    if (r.unpriced || !(p > 0)) continue;
    a += p * r.quantity;
    b += r.value;
  }
  return a > 0 ? { then: a, now: b, change: b / a - 1 } : undefined;
}
