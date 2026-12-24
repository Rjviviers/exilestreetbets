import { describe, expect, it } from 'vitest';
import type { MarketSnapshot } from './types';
import { findFallers, rate, weekChangeOfHoldings } from './dashboard';

const snap: MarketSnapshot = {
  league: 'T', reference: 'divine', fetchedAt: 0, source: 'test', pairs: [],
  items: [
    { id: 'divine', name: 'Divine Orb', category: 'Currency', value: 1, volume: 900 },
    { id: 'exalted', name: 'Exalted Orb', category: 'Currency', value: 0.005, volume: 900, history: [0.01, 0.008, 0.005] },
    { id: 'up', name: 'Up', category: 'Ritual', value: 3, volume: 500, history: [2, 2.5, 3] },
    { id: 'down', name: 'Down', category: 'Ritual', value: 1, volume: 500, history: [2, 1.5, 1] },
    { id: 'thin', name: 'Thin', category: 'Ritual', value: 1, volume: 1, history: [9, 5, 1] },
    { id: 'new', name: 'New', category: 'Ritual', value: 4, volume: 500 },
  ],
};

describe('rate', () => {
  it('gives the reference currency a trend by inverting the other side', () => {
    const r = rate(snap, 'divine', 'exalted')!;
    expect(r.now).toBeCloseTo(200);
    expect(r.series[0]).toBeCloseTo(100);
    expect(r.change).toBeCloseTo(1);
  });
  it('still gives a price without history, and nothing for a missing item', () => {
    const r = rate(snap, 'new', 'divine')!;
    expect(r.now).toBe(4);
    expect(r.series).toEqual([]);
    expect(r.change).toBeUndefined();
    expect(rate(snap, 'mirror', 'divine')).toBeUndefined();
  });
});

describe('findFallers', () => {
  it('lists only items that dropped, biggest drop first, and skips thin markets', () => {
    const f = findFallers(snap, { base: 'divine', days: 7, minVolume: 100, minChange: 0.05 });
    // exalted and down both halved
    expect(f.map((t) => t.id).sort()).toEqual(['down', 'exalted']);
    const all = findFallers(snap, { base: 'divine', days: 7, minVolume: 0, minChange: 0.05 });
    expect(all[0].id).toBe('thin');
  });
});

describe('weekChangeOfHoldings', () => {
  it('weighs each stack by its value and counts Divines as flat', () => {
    // then: 2 divine + 2 = 4, now: 2 divine + 3 = 5
    expect(weekChangeOfHoldings(snap, [{ id: 'divine', quantity: 2 }, { id: 'up', quantity: 1 }])).toBeCloseTo(0.25);
  });
  it('leaves out items with no history', () => {
    expect(weekChangeOfHoldings(snap, [{ id: 'new', quantity: 100 }, { id: 'down', quantity: 1 }])).toBeCloseTo(-0.5);
    expect(weekChangeOfHoldings(snap, [{ id: 'new', quantity: 1 }])).toBeUndefined();
    expect(weekChangeOfHoldings(snap, [])).toBeUndefined();
  });
});
