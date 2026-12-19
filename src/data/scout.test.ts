import { describe, it, expect } from 'vitest';
import { parseScoutPairs, type ScoutPair } from './scout';

// Trimmed from a live snapshot, Conquerors of Wraeclast, 19 Dec 2026
const records: ScoutPair[] = [
  { CurrencyOne: { ApiId: 'omen-of-whittling' }, CurrencyTwo: { ApiId: 'divine' }, CurrencyOneData: { VolumeTraded: 4693 }, CurrencyTwoData: { VolumeTraded: 13509 } },
  { CurrencyOne: { ApiId: 'omen-of-whittling' }, CurrencyTwo: { ApiId: 'chaos' }, CurrencyOneData: { VolumeTraded: 3813 }, CurrencyTwoData: { VolumeTraded: 200497 } },
  { CurrencyOne: { ApiId: 'omen-of-whittling' }, CurrencyTwo: { ApiId: 'greater-chaos-orb' }, CurrencyOneData: { VolumeTraded: 0 }, CurrencyTwoData: { VolumeTraded: 0 } },
];

describe('parseScoutPairs', () => {
  const values = new Map([['omen-of-whittling', 2.85], ['divine', 1], ['chaos', 1 / 19.52]]);
  const pairs = parseScoutPairs(records, values);

  it('turns traded counts into rates in both directions', () => {
    const toDiv = pairs.find((p) => p.from === 'omen-of-whittling' && p.to === 'divine')!;
    expect(toDiv.rate).toBeCloseTo(13509 / 4693);
    const back = pairs.find((p) => p.from === 'divine' && p.to === 'omen-of-whittling')!;
    expect(back.rate).toBeCloseTo(4693 / 13509);
  });

  it('reports volume in reference currency, using the smaller side', () => {
    const toChaos = pairs.find((p) => p.from === 'omen-of-whittling' && p.to === 'chaos')!;
    expect(toChaos.volume).toBeCloseTo(Math.min(3813 * 2.85, 200497 / 19.52));
  });

  it('skips markets with no trades', () => {
    expect(pairs.find((p) => p.to === 'greater-chaos-orb')).toBeUndefined();
    expect(pairs).toHaveLength(4);
  });
});
