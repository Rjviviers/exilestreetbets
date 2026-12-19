import { describe, it, expect } from 'vitest';
import { parseNinja, type NinjaOverview } from './ninja';

const currency: NinjaOverview = {
  core: {
    primary: 'divine',
    secondary: 'exalted',
    rates: { exalted: 100, chaos: 20 },
    items: [
      { id: 'divine', name: 'Divine Orb', image: '/img/div.png', category: 'Currency' },
      { id: 'exalted', name: 'Exalted Orb', image: '/img/ex.png', category: 'Currency' },
      { id: 'chaos', name: 'Chaos Orb', image: '/img/chaos.png', category: 'Currency' },
    ],
  },
  items: [{ id: 'annul', name: 'Orb of Annulment' }],
  lines: [{ id: 'annul', primaryValue: 0.2, volumePrimaryValue: 500, maxVolumeCurrency: 'exalted', maxVolumeRate: 1 / 21 }],
};
const ritual: NinjaOverview = {
  core: currency.core,
  items: [{ id: 'omen-of-whittling', name: 'Omen of Whittling' }],
  // rate reported the unexpected way round (exalted per item) - parser should detect and flip it
  lines: [{ id: 'omen-of-whittling', primaryValue: 0.5, volumePrimaryValue: 50, maxVolumeCurrency: 'exalted', maxVolumeRate: 55 }],
};

describe('parseNinja', () => {
  const snap = parseNinja('Test', [{ category: 'Currency', data: currency }, { category: 'Ritual', data: ritual }], 123);

  it('collects values in the primary currency', () => {
    const v = Object.fromEntries(snap.items.map((i) => [i.id, i.value]));
    expect(v.divine).toBe(1);
    expect(v.exalted).toBeCloseTo(0.01);
    expect(v['omen-of-whittling']).toBe(0.5);
  });

  it('keeps names, categories and absolute icon urls', () => {
    const w = snap.items.find((i) => i.id === 'omen-of-whittling')!;
    expect(w.name).toBe('Omen of Whittling');
    expect(w.category).toBe('Ritual');
    expect(snap.items.find((i) => i.id === 'divine')!.icon).toBe('https://web.poecdn.com/img/div.png');
  });

  it('builds pairs and fixes their direction', () => {
    const annul = snap.pairs.find((p) => p.from === 'annul')!;
    expect(annul).toMatchObject({ to: 'exalted', volume: 500 });
    expect(annul.rate).toBeCloseTo(21);
    const w = snap.pairs.find((p) => p.from === 'omen-of-whittling')!;
    expect(w.rate).toBeCloseTo(55);
    expect(snap.pairs.find((p) => p.from === 'divine' && p.to === 'exalted')!.rate).toBe(100);
  });
});

describe('sparklineHistory', () => {
  it('rebuilds daily values from cumulative % changes (Omen of Light, Dec 2026)', async () => {
    const { sparklineHistory } = await import('./ninja');
    const h = sparklineHistory(10.79, { totalChange: 347.6, data: [33.66, 114.7, 151.7, 232.7, 282.5, 267.4, 347.6] })!;
    expect(h).toHaveLength(8);
    expect(h[0]).toBeCloseTo(2.41, 2);
    expect(h[1]).toBeCloseTo(3.22, 2);
    expect(h[7]).toBe(10.79);
  });
  it('fills gaps with the day before and skips missing sparklines', async () => {
    const { sparklineHistory } = await import('./ninja');
    expect(sparklineHistory(2, { totalChange: 100, data: [50, null, 100] })).toEqual([1, 1.5, 1.5, 2]);
    expect(sparklineHistory(2, undefined)).toBeUndefined();
  });
  it('attaches history and volume to parsed items', () => {
    const snap = parseNinja('T', [{ category: 'Ritual', data: { ...ritual, lines: [{ ...ritual.lines![0], sparkline: { totalChange: 0, data: [0, 0] } }] } }]);
    const w = snap.items.find((i) => i.id === 'omen-of-whittling')!;
    expect(w.history).toEqual([0.5, 0.5, 0.5]);
    expect(w.volume).toBe(50);
    expect(snap.items.find((i) => i.id === 'divine')!.history).toBeUndefined();
  });
});
