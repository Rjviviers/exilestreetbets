import { describe, it, expect } from 'vitest';
import { findRisers, relativeSeries, scoreSeries } from './trends';
import type { MarketItem, MarketSnapshot } from './types';

const item = (id: string, history: number[], volume = 1000, category = 'Currency'): MarketItem =>
  ({ id, name: id, category, value: history[history.length - 1], history, volume });

const snap = (items: MarketItem[]): MarketSnapshot =>
  ({ league: 'T', reference: 'divine', fetchedAt: 0, source: 't', items, pairs: [] });

describe('relativeSeries', () => {
  it('divides by the base day by day', () => {
    const light = item('light', [2, 4, 8]);
    const mirror = item('mirror', [100, 400, 1000]);
    expect(relativeSeries(light, mirror, 'divine')).toEqual([0.02, 0.01, 0.008]);
  });
  it('uses the raw history when the base is the reference currency', () => {
    expect(relativeSeries(item('a', [1, 2]), item('divine', [1, 1]), 'divine')).toEqual([1, 2]);
  });
  it('lines up shorter histories from the newest day', () => {
    expect(relativeSeries(item('a', [1, 2, 4]), item('b', [2, 2]), 'divine')).toEqual([1, 2]);
  });
});

describe('scoreSeries', () => {
  it('calls a smooth climb steady', () => {
    const t = scoreSeries([1, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7]);
    expect(t.change).toBeCloseTo(0.7);
    expect(t.upDays).toBe(1);
    expect(t.signal).toBe('steady');
    expect(t.perDay).toBeGreaterThan(0.05);
  });
  it('flags items well below their high as peaked', () => {
    expect(scoreSeries([1, 2, 3, 2.2]).signal).toBe('peaked');
  });
  it('flags a late surge as accelerating', () => {
    expect(scoreSeries([1, 1.01, 1.02, 1.03, 1.04, 1.2, 1.38]).signal).toBe('accelerating');
  });
  it('flags losers as falling', () => {
    expect(scoreSeries([2, 1.8, 1.5]).signal).toBe('falling');
  });
});

describe('findRisers', () => {
  const s = snap([
    { ...item('divine', [1]), history: undefined },
    item('mirror', [100, 200, 400]),
    item('light', [2, 5, 10], 5000, 'Ritual'), // 5x in divine, 1.25x in mirrors
    item('whittling', [3, 3, 3], 5000, 'Ritual'), // flat in divine, crashes vs mirror
    item('thin', [1, 5, 50], 10), // tiny volume
  ]);
  it('measures against the chosen base, not Divine', () => {
    const r = findRisers(s, { base: 'mirror', days: 7, minVolume: 100, minChange: 0 });
    expect(r.map((t) => t.id)).toEqual(['light']);
    expect(r[0].change).toBeCloseTo(0.25);
  });
  it('includes the reference currency itself against another base', () => {
    const r = findRisers(s, { base: 'mirror', days: 7, minVolume: 0, minChange: -1 });
    expect(r.find((t) => t.id === 'divine')!.change).toBeCloseTo(-0.75);
  });
  it('ranks by change and drops low volume', () => {
    const r = findRisers(s, { base: 'divine', days: 7, minVolume: 100, minChange: 0 });
    expect(r.map((t) => t.id)).toEqual(['light', 'mirror', 'whittling']);
  });
  it('can show fallers and filter by category', () => {
    const r = findRisers(s, { base: 'mirror', days: 7, minVolume: 0, minChange: -1, category: 'Ritual' });
    expect(r.map((t) => t.id)).toEqual(['light', 'whittling']);
  });
  it('limits the window', () => {
    const r = findRisers(s, { base: 'divine', days: 1, minVolume: 100, minChange: 0 });
    expect(r.find((t) => t.id === 'light')!.series).toEqual([5, 10]);
  });
});
