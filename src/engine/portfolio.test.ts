import { describe, it, expect } from 'vitest';
import { addHolding, priceChange, parseHoldingsText, recordPoint, setHolding, valuePortfolio } from './portfolio';
import { sampleSnapshot } from '../data/sample';

describe('holdings edits', () => {
  it('adds, merges and removes lines', () => {
    let h = addHolding([], 'divine', 2);
    h = addHolding(h, 'divine', 3);
    expect(h).toEqual([{ id: 'divine', quantity: 5 }]);
    h = addHolding(h, 'divine', -5);
    expect(h).toEqual([]);
    expect(addHolding([], 'chaos', 0)).toEqual([]);
  });
  it('setHolding drops lines set to zero', () => {
    const h = setHolding([{ id: 'a', quantity: 1 }, { id: 'b', quantity: 2 }], 'a', { quantity: 0 });
    expect(h).toEqual([{ id: 'b', quantity: 2 }]);
  });
});

describe('valuePortfolio', () => {
  const snap = sampleSnapshot();
  it('values holdings at fair value with shares summing to 1', () => {
    const s = valuePortfolio(snap, [{ id: 'divine', quantity: 2 }, { id: 'exalted', quantity: 180 }]);
    expect(s.total).toBeCloseTo(3);
    expect(s.rows[0].id).toBe('divine');
    expect(s.rows.reduce((a, r) => a + r.share, 0)).toBeCloseTo(1);
    expect(s.rows[0].cashOut).toBeCloseTo(2); // spendable currency is its own cash-out
  });
  it('finds a cash-out route for non-currency items', () => {
    const s = valuePortfolio(snap, [{ id: 'omen-of-whittling', quantity: 1 }]);
    const row = s.rows[0];
    expect(row.cashOutTarget).toBeDefined();
    expect(row.cashOut).toBeGreaterThan(0);
  });
  it('marks unknown items and computes profit from cost', () => {
    const s = valuePortfolio(snap, [{ id: 'nope', quantity: 3 }, { id: 'divine', quantity: 1, costEach: 0.8 }]);
    expect(s.rows.find((r) => r.id === 'nope')?.unpriced).toBe(true);
    expect(s.profitTotal).toBeCloseTo(0.2);
    expect(s.costTotal).toBeCloseTo(0.8);
  });
});

describe('recordPoint', () => {
  it('replaces the last point inside the gap and appends after it', () => {
    let h = recordPoint([], { t: 0, value: 1 });
    h = recordPoint(h, { t: 10, value: 2 }, 100);
    expect(h).toEqual([{ t: 10, value: 2 }]);
    h = recordPoint(h, { t: 200, value: 3 }, 100);
    expect(h).toHaveLength(2);
  });
});

describe('parseHoldingsText', () => {
  const names: Record<string, string> = { 'divine orb': 'divine', 'exalted orb': 'exalted' };
  const resolve = (n: string) => names[n.toLowerCase()];
  it('reads several line formats', () => {
    const r = parseHoldingsText('Divine Orb: 12\n1,200 x Exalted Orb\n3 Divine Orb\nMirror of Kalandra = 1', resolve);
    expect(r.holdings).toEqual([{ id: 'divine', quantity: 15 }, { id: 'exalted', quantity: 1200 }]);
    expect(r.unknown).toEqual(['Mirror of Kalandra = 1']);
  });
});

describe('priceChange', () => {
  it('ignores quantity changes and only measures price moves', () => {
    const snap = sampleSnapshot();
    const s = valuePortfolio(snap, [{ id: 'divine', quantity: 10 }, { id: 'omen-of-whittling', quantity: 2 }]);
    // Whittling was 0.45 div before (now 0.9), and Divine is always 1.
    const c = priceChange(s, { t: 0, value: 0, prices: { divine: 1, 'omen-of-whittling': 0.45 } });
    expect(c?.then).toBeCloseTo(10.9);
    expect(c?.now).toBeCloseTo(11.8);
    expect(priceChange(s, { t: 0, value: 5 })).toBeUndefined();
  });
});
