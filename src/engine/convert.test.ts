import { describe, it, expect } from 'vitest';
import { compareTargets, convertHoldings, mergeHoldings } from './convert';
import type { MarketSnapshot, RouteOptions } from './types';

const opts: RouteOptions = { maxHops: 2, feePerTrade: 0, minVolume: 0 };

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
      { id: 'island', name: 'Unreachable', category: 'Ritual', value: 2 },
    ],
    pairs: [
      // 100 ex buys 0.95 div directly (a bit under fair value)
      { from: 'divine', to: 'exalted', rate: 1 / 0.0095, volume: 1000 },
      { from: 'divine', to: 'chaos', rate: 20, volume: 1000 },
      // chaos -> exalted is generous: 1 chaos = 5.5 ex (worth 0.055 div vs 0.05)
      { from: 'chaos', to: 'exalted', rate: 5.5, volume: 10 },
      { from: 'whittling', to: 'exalted', rate: 50, volume: 100 },
    ],
  };
}

describe('convertHoldings', () => {
  it('converts each holding into the target and adds it up', () => {
    const c = convertHoldings(snap(), [{ id: 'chaos', amount: 50 }, { id: 'exalted', amount: 600 }], 'divine', opts);
    expect(c.lines).toHaveLength(2);
    const ex = c.lines.find((l) => l.holding.id === 'exalted')!;
    expect(ex.route!.steps).toHaveLength(1);
    expect(ex.amountOut).toBeCloseTo(600 * 0.0095);
    // chaos -> divine directly gives 2.5 div; chaos -> exalted -> divine gives 50*5.5*0.0095 = 2.6125
    const ch = c.lines.find((l) => l.holding.id === 'chaos')!;
    expect(ch.route!.steps.map((s) => s.to)).toEqual(['exalted', 'divine']);
    expect(ch.amountOut).toBeCloseTo(2.6125);
    expect(c.amountOut).toBeCloseTo(5.7 + 2.6125);
    expect(c.valueIn).toBeCloseTo(6 + 2.5);
    expect(c.profit).toBeCloseTo((5.7 + 2.6125) / 8.5 - 1);
  });

  it('keeps a holding that already is the target as it is', () => {
    const c = convertHoldings(snap(), [{ id: 'divine', amount: 3 }], 'divine', opts);
    expect(c.lines[0].route).toBeUndefined();
    expect(c.amountOut).toBe(3);
    expect(c.profit).toBe(0);
  });

  it('reports holdings with no route as stuck and leaves them out of the profit', () => {
    const c = convertHoldings(snap(), [{ id: 'island', amount: 1 }, { id: 'divine', amount: 1 }], 'divine', opts);
    const stuck = c.lines.find((l) => l.holding.id === 'island')!;
    expect(stuck.stuck).toBe(true);
    expect(c.stuckValue).toBe(2);
    expect(c.amountOut).toBe(1);
    expect(c.profit).toBe(0);
  });

  it('can convert into any item, like something from the Invest tab', () => {
    const c = convertHoldings(snap(), [{ id: 'exalted', amount: 500 }], 'whittling', opts);
    expect(c.amountOut).toBeCloseTo(10);
  });

  it('flags trades that are a big share of the pair volume', () => {
    // 50 chaos = 2.5 div through a pair that traded 10 div last hour
    const c = convertHoldings(snap(), [{ id: 'chaos', amount: 50 }], 'divine', opts);
    expect(c.lines[0].volumeShare).toBeCloseTo(0.25);
  });

  it('applies the loss per trade', () => {
    const c = convertHoldings(snap(), [{ id: 'exalted', amount: 100 }], 'divine', { ...opts, feePerTrade: 0.1 });
    expect(c.amountOut).toBeCloseTo(0.95 * 0.9);
  });
});

describe('compareTargets', () => {
  it('sorts targets by fair value kept', () => {
    const cs = compareTargets(snap(), [{ id: 'exalted', amount: 600 }], ['divine', 'exalted', 'chaos'], opts);
    // keeping exalted loses nothing; divine loses 5%; chaos (via divine) loses more
    expect(cs.map((c) => c.target)).toEqual(['exalted', 'divine', 'chaos']);
  });
});

describe('mergeHoldings', () => {
  it('adds duplicates and drops empty amounts', () => {
    expect(mergeHoldings([{ id: 'a', amount: 2 }, { id: 'b', amount: 0 }, { id: 'a', amount: 3 }])).toEqual([{ id: 'a', amount: 5 }]);
  });
});
