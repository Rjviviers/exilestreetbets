import type { MarketSnapshot, Route, RouteOptions } from './types';
import { DEFAULT_OPTIONS, findRoutes } from './routes';

/*
 * "Convert": the reverse of the Exchange tab. Instead of "what is my item best traded into", you list what
 * you hold (50 Chaos, 600 Exalted, ...) and pick what you want to end up with (Divine, or an item from the
 * Invest tab), and each holding gets its best route into that target.
 */

export interface Holding {
  id: string;
  amount: number;
}

export interface ConversionLine {
  holding: Holding;
  /** Best route into the target. Missing when the holding already is the target, or when no route was found. */
  route?: Route;
  /** Units of the target this holding becomes (the amount itself when it already is the target). */
  amountOut: number;
  /** Fair value of the holding, in reference units. */
  valueIn: number;
  /** Fair value of what it becomes, in reference units. */
  valueOut: number;
  /** True when no route into the target exists with the current filters. */
  stuck: boolean;
  /**
   * The largest share of a pair's last-hour volume that this trade would use, over the route's steps.
   * 0.5 means your trade alone is half of what traded on that pair last hour, so expect a worse rate than
   * the average. Missing when no step has a known volume.
   */
  volumeShare?: number;
}

export interface Conversion {
  target: string;
  lines: ConversionLine[];
  /** Total units of the target you end up with (only holdings that can reach it). */
  amountOut: number;
  /** Fair value of everything listed, in reference units. */
  valueIn: number;
  /** Fair value of what you end up with, in reference units. Stuck holdings count at zero. */
  valueOut: number;
  /** valueOut / value of the holdings that could be converted, minus 1. */
  profit: number;
  /** Fair value of the holdings that have no route into the target. */
  stuckValue: number;
}

/**
 * A trade using more than this share of a pair's last-hour volume gets a warning. First guess: at a quarter of
 * the hour's volume you are likely eating into worse orders on the book. Tune once we see real fills.
 */
export const BIG_TRADE_SHARE = 0.25;

/** Turn every holding into `target` with its best route, and add it up. */
export function convertHoldings(
  snapshot: MarketSnapshot,
  holdings: Holding[],
  target: string,
  options: RouteOptions = DEFAULT_OPTIONS,
): Conversion {
  const values = new Map(snapshot.items.map((i) => [i.id, i.value]));
  const targetValue = values.get(target) ?? 0;
  const merged = mergeHoldings(holdings);
  const opts: RouteOptions = { ...options, targets: [target] };

  const lines: ConversionLine[] = merged.map((h) => {
    const valueIn = (values.get(h.id) ?? 0) * h.amount;
    if (h.id === target) return { holding: h, amountOut: h.amount, valueIn, valueOut: valueIn, stuck: false };
    const route = findRoutes(snapshot, h.id, h.amount, opts).find((r) => r.target === target);
    if (!route) return { holding: h, amountOut: 0, valueIn, valueOut: 0, stuck: true };
    return {
      holding: h,
      route,
      amountOut: route.amountOut,
      valueIn,
      valueOut: route.amountOut * targetValue,
      stuck: false,
      volumeShare: volumeShare(route, h.amount, values),
    };
  });

  const amountOut = sum(lines.map((l) => l.amountOut));
  const valueIn = sum(lines.map((l) => l.valueIn));
  const valueOut = sum(lines.map((l) => l.valueOut));
  const stuckValue = sum(lines.filter((l) => l.stuck).map((l) => l.valueIn));
  const convertible = valueIn - stuckValue;
  return { target, lines, amountOut, valueIn, valueOut, stuckValue, profit: convertible > 0 ? valueOut / convertible - 1 : 0 };
}

/**
 * The same holdings converted into each of several targets, best first. "Best" is the most fair value kept
 * (in reference units), so a target that loses less to bad rates wins, and targets that leave holdings stuck
 * sort below ones that can take everything.
 */
export function compareTargets(
  snapshot: MarketSnapshot,
  holdings: Holding[],
  targets: string[],
  options: RouteOptions = DEFAULT_OPTIONS,
): Conversion[] {
  return [...new Set(targets)]
    .map((t) => convertHoldings(snapshot, holdings, t, options))
    .sort((a, b) => b.valueOut - a.valueOut);
}

/** Same item listed twice counts once with the amounts added; zero or negative amounts are dropped. */
export function mergeHoldings(holdings: Holding[]): Holding[] {
  const out = new Map<string, number>();
  for (const h of holdings) if (h.amount > 0 && Number.isFinite(h.amount)) out.set(h.id, (out.get(h.id) ?? 0) + h.amount);
  return [...out].map(([id, amount]) => ({ id, amount }));
}

/** Largest share of a step's last-hour volume this trade would take. Volumes are in reference units. */
function volumeShare(route: Route, amount: number, values: Map<string, number>): number | undefined {
  let held = amount;
  let worst: number | undefined;
  for (const s of route.steps) {
    const v = values.get(s.from);
    if (s.volume && s.volume > 0 && v) worst = Math.max(worst ?? 0, (held * v) / s.volume);
    held *= s.rate;
  }
  return worst;
}

const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
