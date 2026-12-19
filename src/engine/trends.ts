import type { MarketItem, MarketSnapshot } from './types';

/*
 * "Invest" view: which items have been gaining value against a base currency you care about.
 * A rise against Divine can just mean Divines are getting cheaper (common early in a league), so every
 * item's daily history is divided by the base's history first: Omen of Light vs Mirror of Kalandra is
 * how many Mirrors one Omen is worth, day by day.
 */

export interface TrendOptions {
  /** Item to measure against, e.g. 'mirror' or 'divine'. */
  base: string;
  /** How many days back to measure from (capped by the history available). */
  days: number;
  /** Ignore items that traded less than this in the last 24h, in reference units (Divine). */
  minVolume: number;
  /** Only show items that rose at least this much over the window. 0.05 = 5%. Negative shows fallers too. */
  minChange: number;
  /** Limit to one category, or '' for all. */
  category?: string;
}

export const DEFAULT_TREND_OPTIONS: TrendOptions = { base: 'mirror', days: 7, minVolume: 100, minChange: 0.05, category: '' };

/** Bases offered first in the picker, when the market has them. */
export const TREND_BASES = ['mirror', 'divine', 'exalted', 'chaos'];

export type TrendSignal = 'steady' | 'accelerating' | 'peaked' | 'volatile' | 'falling';

export interface Trend {
  id: string;
  /** Daily value in base units over the window, oldest first. Last point is today. */
  series: number[];
  /** Today's value in base units. */
  now: number;
  /** Change over the whole window. 0.25 = worth 25% more base than `days` ago. */
  change: number;
  /** Average daily growth from a log-linear fit; less jumpy than `change`. 0.03 = ~3%/day. */
  perDay: number;
  /** Share of days that closed higher than the day before (0..1). */
  upDays: number;
  /** How far today is below the highest point in the window (0 = at the high). */
  fromPeak: number;
  /** Change over the last 2 days, to see whether the climb is still going. */
  recent: number;
  /** 24h traded value, in reference units. */
  volume?: number;
  signal: TrendSignal;
}

/** Values in base units: item history / base history, day by day. Histories are aligned from the newest day. */
export function relativeSeries(item: MarketItem, base: MarketItem | undefined, refId: string): number[] | undefined {
  // The reference currency is worth 1 of itself every day.
  const ih = item.id === refId ? base?.history?.map(() => 1) : item.history;
  if (!ih?.length) return undefined;
  if (!base || base.id === refId) return ih.slice();
  if (base.id === item.id) return ih.map(() => 1);
  const bh = base.history;
  if (!bh?.length) return undefined;
  const n = Math.min(ih.length, bh.length);
  const out: number[] = [];
  for (let k = n; k >= 1; k--) {
    const b = bh[bh.length - k];
    const v = ih[ih.length - k];
    if (!(b > 0) || !(v > 0)) return undefined;
    out.push(v / b);
  }
  return out;
}

/** Least-squares slope of ln(series) per step, as a growth rate. */
function logSlope(s: number[]): number {
  const n = s.length;
  if (n < 2) return 0;
  const ys = s.map((v) => Math.log(v));
  const mx = (n - 1) / 2;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  ys.forEach((y, x) => { num += (x - mx) * (y - my); den += (x - mx) ** 2; });
  return Math.exp(num / den) - 1;
}

/**
 * Score one series. Thresholds for the signal are first guesses, tune them once we see how they read
 * against real leagues:
 *  - peaked: today is 15%+ below the window's high
 *  - falling: lost value over the window
 *  - volatile: up on fewer than half of the days, or a single day moved it 40%+
 *  - accelerating: last 2 days grew faster than the window's average pace
 *  - steady: everything else that rose
 */
export function scoreSeries(series: number[]): Omit<Trend, 'id' | 'volume'> {
  const first = series[0];
  const now = series[series.length - 1];
  const change = now / first - 1;
  const perDay = logSlope(series);
  let ups = 0;
  let maxJump = 0;
  for (let i = 1; i < series.length; i++) {
    if (series[i] > series[i - 1]) ups++;
    maxJump = Math.max(maxJump, Math.abs(Math.log(series[i] / series[i - 1])));
  }
  const steps = Math.max(1, series.length - 1);
  const upDays = ups / steps;
  const peak = Math.max(...series);
  const fromPeak = 1 - now / peak;
  const back = series[Math.max(0, series.length - 3)];
  const recent = now / back - 1;
  let signal: TrendSignal;
  if (change < 0) signal = 'falling';
  else if (fromPeak >= 0.15) signal = 'peaked';
  else if (upDays < 0.5 || maxJump >= Math.log(1.4)) signal = 'volatile';
  else if (recent / 2 > perDay && recent > 0) signal = 'accelerating';
  else signal = 'steady';
  return { series, now, change, perDay, upDays, fromPeak, recent, signal };
}

/** Every item that rose against `opts.base` over the window, best first. */
export function findRisers(snapshot: MarketSnapshot, opts: TrendOptions): Trend[] {
  const byId = new Map(snapshot.items.map((i) => [i.id, i]));
  const base = byId.get(opts.base);
  if (!base) return [];
  const out: Trend[] = [];
  for (const item of snapshot.items) {
    if (item.id === base.id) continue;
    if (opts.category && item.category !== opts.category) continue;
    if ((item.volume ?? 0) < opts.minVolume) continue;
    const full = relativeSeries(item, base, snapshot.reference);
    if (!full || full.length < 2) continue;
    const series = full.slice(-Math.max(2, opts.days + 1));
    const t = { id: item.id, volume: item.volume, ...scoreSeries(series) };
    if (t.change < opts.minChange) continue;
    out.push(t);
  }
  return out.sort((a, b) => b.change - a.change);
}
