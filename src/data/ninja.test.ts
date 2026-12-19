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
