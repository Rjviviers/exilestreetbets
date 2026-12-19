import type { MarketSnapshot, Route, RouteOptions, RouteStep } from './types';

interface Edge {
  to: string;
  rate: number;
  volume?: number;
}

/** The base currencies: routes that end here are value you can actually spend. */
export const CASH_OUT = ['divine', 'exalted', 'chaos'];

/**
 * Defaults tuned on live data (Dec 2026). Rates are hourly averages, so long chains mostly find noise:
 * keep routes short, ignore thin or wildly off-price pairs, and assume a small loss on each trade.
 */
export const DEFAULT_OPTIONS: RouteOptions = { maxHops: 2, feePerTrade: 0.02, minVolume: 20, maxDeviation: 1.3, targets: CASH_OUT };

/**
 * Turn the snapshot's pairs into a directed graph.
 * A pair seen in only one direction is also tradeable the other way at the inverse rate;
 * a direction the source reports explicitly always wins over an inferred inverse.
 */
export function buildGraph(snapshot: MarketSnapshot, minVolume: number, maxDeviation = 0): Map<string, Edge[]> {
  const values = new Map(snapshot.items.map((i) => [i.id, i.value]));
  const explicit = new Map<string, Omit<Edge, 'to'>>();
  const inferred = new Map<string, Omit<Edge, 'to'>>();
  const key = (a: string, b: string) => `${a}\u0000${b}`;

  for (const p of snapshot.pairs) {
    if (!(p.rate > 0) || !Number.isFinite(p.rate) || p.from === p.to) continue;
    if (p.volume !== undefined && p.volume < minVolume) continue;
    if (maxDeviation > 0) {
      const vf = values.get(p.from);
      const vt = values.get(p.to);
      if (vf && vt) {
        const off = (p.rate * vt) / vf; // 1 = exactly fair
        if (off > maxDeviation || off < 1 / maxDeviation) continue;
      }
    }
    const k = key(p.from, p.to);
    // Several sources may report the same direction: keep the best rate.
    if (p.rate > (explicit.get(k)?.rate ?? 0)) explicit.set(k, { rate: p.rate, volume: p.volume });
    const rk = key(p.to, p.from);
    if (1 / p.rate > (inferred.get(rk)?.rate ?? 0)) inferred.set(rk, { rate: 1 / p.rate, volume: p.volume });
  }
  for (const [k, e] of inferred) if (!explicit.has(k)) explicit.set(k, e);

  const graph = new Map<string, Edge[]>();
  for (const [k, e] of explicit) {
    const [from, to] = k.split('\u0000');
    if (!graph.has(from)) graph.set(from, []);
    graph.get(from)!.push({ to, ...e });
  }
  return graph;
}

/**
 * Every item you can turn `sourceId` into within `maxHops` trades, with the best route to each,
 * sorted by profit (how much fair value you gain or lose versus just holding the source item).
 * A route that ends back at the source item is an arbitrage loop.
 */
export function findRoutes(
  snapshot: MarketSnapshot,
  sourceId: string,
  amount: number,
  options: RouteOptions = DEFAULT_OPTIONS,
): Route[] {
  const values = new Map(snapshot.items.map((i) => [i.id, i.value]));
  const valueIn = (values.get(sourceId) ?? 0) * amount;
  const graph = buildGraph(snapshot, options.minVolume, options.maxDeviation ?? 0);
  if (!graph.has(sourceId) || amount <= 0) return [];

  const keep = 1 - options.feePerTrade;
  const via = options.via ? new Set(options.via) : null;
  const best = new Map<string, { amount: number; steps: RouteStep[] }>();
  // bestAt[node][hops] = most units of node reached in exactly that many hops; used to prune dominated paths
  const bestAt = new Map<string, number[]>();

  const visit = (node: string, held: number, steps: RouteStep[], visited: Set<string>) => {
    if (steps.length >= options.maxHops) return;
    for (const e of graph.get(node) ?? []) {
      const isLoop = e.to === sourceId;
      if (visited.has(e.to) && !isLoop) continue;
      const got = held * e.rate * keep;
      const hops = steps.length + 1;
      const nextSteps = [...steps, { from: node, to: e.to, rate: e.rate, volume: e.volume }];

      const prev = best.get(e.to);
      if (!prev || got > prev.amount * (1 + 1e-12) || (Math.abs(got - prev.amount) <= prev.amount * 1e-12 && hops < prev.steps.length)) {
        best.set(e.to, { amount: got, steps: nextSteps });
      }
      if (isLoop) continue;
      if (via && !via.has(e.to)) continue; // may end here, but not trade onwards

      const seen = bestAt.get(e.to) ?? [];
      let dominated = false;
      for (let h = 1; h <= hops; h++) if ((seen[h] ?? 0) >= got) dominated = true;
      if (dominated) continue;
      seen[hops] = got;
      bestAt.set(e.to, seen);

      visited.add(e.to);
      visit(e.to, got, nextSteps, visited);
      visited.delete(e.to);
    }
  };
  visit(sourceId, amount, [], new Set([sourceId]));

  const only = options.targets?.length ? new Set([...options.targets, sourceId]) : null;
  const routes: Route[] = [];
  for (const [target, { amount: amountOut, steps }] of best) {
    if (only && !only.has(target)) continue;
    if (target === sourceId && amountOut <= amount * (1 + 1e-9)) continue; // a loop that doesn't gain is useless
    const v = values.get(target);
    if (v === undefined) continue;
    const valueOut = amountOut * v;
    routes.push({ target, steps, amountOut, valueOut, valueIn, profit: valueIn > 0 ? valueOut / valueIn - 1 : 0 });
  }
  // Treat near-equal profits as ties so a simpler route wins over a longer one that is only better by rounding.
  routes.sort((a, b) => (Math.abs(b.profit - a.profit) > 1e-9 ? b.profit - a.profit : a.steps.length - b.steps.length));
  return routes;
}

/** The single most profitable thing to turn the source into (excluding loops back to itself). */
export function bestRoute(snapshot: MarketSnapshot, sourceId: string, amount: number, options: RouteOptions = DEFAULT_OPTIONS): Route | undefined {
  return findRoutes(snapshot, sourceId, amount, options).find((r) => r.target !== sourceId);
}
