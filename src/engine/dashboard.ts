import type { Holding } from './portfolio';
import type { MarketItem, MarketSnapshot } from './types';
import { findRisers, relativeSeries, type Trend, type TrendOptions } from './trends';

/* Numbers for the Dashboard tab: small summaries of what the other tabs show in full. */

export interface RateTile {
  /** "1 `of` = `series[last]` `inItem`". */
  of: MarketItem;
  inItem: MarketItem;
  now: number;
  /** Daily rate, oldest first, ending today. Empty when the source has no history. */
  series: number[];
  /** Change over the series, or undefined without history. */
  change?: number;
}

/** What one item is worth in another, with its trend. Undefined when either is missing from the market. */
export function rate(snapshot: MarketSnapshot, ofId: string, inId: string): RateTile | undefined {
  const of = snapshot.items.find((i) => i.id === ofId);
  const inItem = snapshot.items.find((i) => i.id === inId);
  if (!of || !inItem || !(inItem.value > 0)) return undefined;
  const s = relativeSeries(of, inItem, snapshot.reference) ?? [];
  const series = s.length >= 2 ? s : [];
  return { of, inItem, now: of.value / inItem.value, series, change: series.length ? series[series.length - 1] / series[0] - 1 : undefined };
}

/** The items that lost the most against `opts.base` over the window, biggest drop first. */
export function findFallers(snapshot: MarketSnapshot, opts: TrendOptions): Trend[] {
  return findRisers(snapshot, { ...opts, minChange: -1 }).filter((t) => t.change < 0).reverse();
}

/**
 * How much the last week's price moves changed the value of what you hold now, in the reference currency.
 * Items with no price history are left out of both sides. Undefined when nothing has a history.
 */
export function weekChangeOfHoldings(snapshot: MarketSnapshot, holdings: Holding[]): number | undefined {
  const byId = new Map(snapshot.items.map((i) => [i.id, i]));
  let then = 0;
  let now = 0;
  let known = false;
  for (const h of holdings) {
    const item = byId.get(h.id);
    if (!item) continue;
    // The reference currency is always worth 1 of itself, and the source sends no trend for it.
    const start = item.id === snapshot.reference ? item.value : item.history?.[0];
    if (!start || !(start > 0)) continue;
    if (item.id !== snapshot.reference) known = true;
    then += start * h.quantity;
    now += item.value * h.quantity;
  }
  return known && then > 0 ? now / then - 1 : undefined;
}
