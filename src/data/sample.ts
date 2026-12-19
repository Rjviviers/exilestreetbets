import type { MarketSnapshot } from '../engine/types';

/**
 * MADE-UP numbers for trying the app offline. Not real prices.
 * The UI always labels this as sample data.
 */
export function sampleSnapshot(): MarketSnapshot {
  const items = [
    ['divine', 'Divine Orb', 'Currency', 1],
    ['exalted', 'Exalted Orb', 'Currency', 1 / 180],
    ['chaos', 'Chaos Orb', 'Currency', 1 / 30],
    ['annul', 'Orb of Annulment', 'Currency', 0.12],
    ['greater-exalted', 'Greater Exalted Orb', 'Currency', 0.05],
    ['vaal', 'Vaal Orb', 'Currency', 0.004],
    ['omen-of-whittling', 'Omen of Whittling', 'Ritual', 0.9],
    ['omen-of-sinistral-exaltation', 'Omen of Sinistral Exaltation', 'Ritual', 0.35],
    ['omen-of-dextral-exaltation', 'Omen of Dextral Exaltation', 'Ritual', 0.3],
    ['essence-of-the-infinite', 'Greater Essence of the Infinite', 'Essences', 0.06],
  ] as const;
  const pairs: [string, string, number, number][] = [
    ['divine', 'exalted', 180, 9000],
    ['divine', 'chaos', 30, 4000],
    ['chaos', 'exalted', 6.3, 800],
    ['annul', 'exalted', 21, 400],
    ['annul', 'chaos', 3.4, 120],
    ['greater-exalted', 'exalted', 9.5, 200],
    ['vaal', 'exalted', 0.7, 60],
    ['omen-of-whittling', 'exalted', 170, 90],
    ['omen-of-whittling', 'divine', 0.86, 70],
    ['omen-of-whittling', 'chaos', 28.5, 25],
    ['omen-of-sinistral-exaltation', 'exalted', 66, 40],
    ['omen-of-dextral-exaltation', 'exalted', 52, 35],
    ['omen-of-dextral-exaltation', 'chaos', 9.6, 12],
    ['essence-of-the-infinite', 'exalted', 11, 80],
  ];
  return {
    league: 'Sample data',
    reference: 'divine',
    fetchedAt: Date.now(),
    source: 'sample',
    items: items.map(([id, name, category, value]) => ({ id, name, category, value })),
    pairs: pairs.map(([from, to, rate, volume]) => ({ from, to, rate, volume })),
  };
}
