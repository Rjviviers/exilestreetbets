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
    items: items.map(([id, name, category, value], n) => ({ id, name, category, value, volume: 500, history: madeUpHistory(value, n) })),
    pairs: pairs.map(([from, to, rate, volume]) => ({ from, to, rate, volume })),
  };
}

/** MADE-UP 8-day history ending at `value`: each item drifts at its own pace with a little wobble. */
function madeUpHistory(value: number, n: number): number[] | undefined {
  if (n === 0) return undefined; // the reference currency
  const pace = [0, -0.06, 0.02, 0.05, 0.03, -0.02, 0.09, -0.04, 0.12, 0.01][n % 10];
  return Array.from({ length: 8 }, (_, i) => i === 7 ? value : value * Math.exp(-pace * (7 - i)) * (1 + 0.03 * Math.sin(i * 1.7 + n)));
}
