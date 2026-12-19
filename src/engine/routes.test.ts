import { describe, it, expect } from 'vitest';
import { findRoutes, bestRoute } from './routes';
import type { MarketSnapshot, RouteOptions } from './types';

const opts: RouteOptions = { maxHops: 3, feePerTrade: 0, minVolume: 0 };

function snap(): MarketSnapshot {
  return {
    league: 'Test',
    reference: 'divine',
    fetchedAt: 0,
    source: 'test',
    items: [
      { id: 'divine', name: 'Divine Orb', category: 'Currency', value: 1 },
      { id: 'exalted', name: 'Exalted Orb', category: 'Currency', value: 0.01 },
      { id: 'chaos', name: 'Chaos Orb', category: 'Currency', value: 0.05 },
      { id: 'whittling', name: 'Omen of Whittling', category: 'Ritual', value: 0.5 },
    ],
    pairs: [
      { from: 'divine', to: 'exalted', rate: 100 },
      { from: 'divine', to: 'chaos', rate: 20 },
      // Whittling sells for 60 ex (worth 0.6 div) - better than its 0.5 fair value
      { from: 'whittling', to: 'exalted', rate: 60 },
      // and for 9 chaos (worth 0.45 div) - worse
      { from: 'whittling', to: 'chaos', rate: 9 },
    ],
  };
}

describe('findRoutes', () => {
  it('finds the direct trade with the best value', () => {
    const best = bestRoute(snap(), 'whittling', 1, opts)!;
    expect(best.target).toBe('exalted');
    expect(best.steps).toHaveLength(1);
    expect(best.amountOut).toBeCloseTo(60);
    expect(best.profit).toBeCloseTo(0.2);
  });

  it('keeps one best route per target and sorts by profit', () => {
    const routes = findRoutes(snap(), 'whittling', 1, opts);
    const targets = routes.map((r) => r.target);
    expect(new Set(targets).size).toBe(targets.length);
    for (let i = 1; i < routes.length; i++) expect(routes[i - 1].profit).toBeGreaterThanOrEqual(routes[i].profit - 1e-9);
  });

  it('uses multi-step routes when they beat the direct trade', () => {
    // whittling -> exalted (60) -> divine (1/100) = 0.6 div, better than any direct divine pair (none)
    const routes = findRoutes(snap(), 'whittling', 1, opts);
    const toDivine = routes.find((r) => r.target === 'divine')!;
    expect(toDivine.steps.map((s) => s.to)).toEqual(['exalted', 'divine']);
    expect(toDivine.amountOut).toBeCloseTo(0.6);
  });

  it('detects a loop back to the source that ends with more than you started', () => {
    const s = snap();
    // buy whittling back cheaply with chaos: 1 chaos -> 0.125 whittling (8 chaos each)
    s.pairs.push({ from: 'chaos', to: 'whittling', rate: 1 / 8 });
    const routes = findRoutes(s, 'whittling', 1, { ...opts, maxHops: 4 });
    const loop = routes.find((r) => r.target === 'whittling')!;
    // whittling -> 60 ex -> 0.6 div -> 12 chaos -> 1.5 whittling
    expect(loop.amountOut).toBeCloseTo(1.5);
    expect(loop.profit).toBeCloseTo(0.5);
  });

  it('applies the per-trade fee on every step', () => {
    const r = findRoutes(snap(), 'whittling', 1, { ...opts, feePerTrade: 0.1 });
    const toDivine = r.find((x) => x.target === 'divine')!;
    expect(toDivine.amountOut).toBeCloseTo(0.6 * 0.9 * 0.9);
  });

  it('respects maxHops', () => {
    const r = findRoutes(snap(), 'whittling', 1, { ...opts, maxHops: 1 });
    expect(r.every((x) => x.steps.length === 1)).toBe(true);
    expect(r.find((x) => x.target === 'divine')).toBeUndefined();
  });

  it('ignores pairs below the minimum volume, keeps pairs with unknown volume', () => {
    const s = snap();
    s.pairs[2].volume = 1; // whittling->exalted is thin
    const r = findRoutes(s, 'whittling', 1, { ...opts, minVolume: 5 });
    expect(r.find((x) => x.target === 'exalted' && x.steps.length === 1)).toBeUndefined();
    expect(r.find((x) => x.target === 'chaos')).toBeDefined();
  });

  it('drops pairs that are wildly off fair value when maxDeviation is set', () => {
    const s = snap();
    s.pairs.push({ from: 'whittling', to: 'divine', rate: 40 }); // 80x fair: a fat-fingered trade
    expect(bestRoute(s, 'whittling', 1, opts)!.target).toBe('divine');
    const best = findRoutes(s, 'whittling', 1, { ...opts, maxDeviation: 2, targets: ['divine'] })[0];
    expect(best.amountOut).toBeLessThan(1);
  });

  it('limits results to the target list but still uses other items along the way', () => {
    const r = findRoutes(snap(), 'whittling', 1, { ...opts, targets: ['divine'] });
    expect(r.map((x) => x.target)).toEqual(['divine']);
    expect(r[0].steps.map((s) => s.to)).toEqual(['exalted', 'divine']);
  });

  it('scales with amount', () => {
    const best = bestRoute(snap(), 'whittling', 10, opts)!;
    expect(best.amountOut).toBeCloseTo(600);
    expect(best.valueIn).toBeCloseTo(5);
  });

  it('returns nothing for an unknown item', () => {
    expect(findRoutes(snap(), 'nope', 1, opts)).toEqual([]);
  });
});

describe('via', () => {
  it('only trades onwards from the allowed middle items', () => {
    // whittling -> exalted -> divine is the only way to divine; blocking exalted as a middle step removes it
    const all = findRoutes(snap(), 'whittling', 1, { ...opts, targets: ['divine'] });
    expect(all.map((r) => r.target)).toContain('divine');
    const none = findRoutes(snap(), 'whittling', 1, { ...opts, targets: ['divine'], via: ['chaos'] });
    const viaChaos = none.find((r) => r.target === 'divine');
    expect(viaChaos?.steps.map((s) => s.to)).toEqual(['chaos', 'divine']);
    const direct = findRoutes(snap(), 'whittling', 1, { ...opts, targets: ['divine'], via: [] });
    expect(direct.find((r) => r.target === 'divine')).toBeUndefined();
  });
});
