import type { MarketPair } from '../engine/types';

/*
 * poe2scout pair snapshot: the hourly GGG Currency Exchange digest, joined with readable item slugs.
 *   GET https://api.poe2scout.com/poe2/Leagues/<league>/SnapshotPairs
 * Slugs (ApiId) are the same as poe.ninja's ids, e.g. "omen-of-whittling", "divine".
 * Each record is one market and how many of each side changed hands in the last hour.
 */
export const scoutPairsUrl = (league: string) => `https://api.poe2scout.com/poe2/Leagues/${encodeURIComponent(league)}/SnapshotPairs`;

interface ScoutSide { ApiId: string; Text?: string }
interface ScoutSideData { VolumeTraded?: number; ValueTraded?: number }
export interface ScoutPair {
  CurrencyOne: ScoutSide;
  CurrencyTwo: ScoutSide;
  CurrencyOneData: ScoutSideData;
  CurrencyTwoData: ScoutSideData;
}

/**
 * One market becomes a pair in each direction at the volume-weighted average rate.
 * `values` (fair value per item in the reference currency) turns traded counts into a volume figure.
 */
export function parseScoutPairs(records: ScoutPair[], values: Map<string, number>): MarketPair[] {
  const pairs: MarketPair[] = [];
  for (const r of records ?? []) {
    const a = r?.CurrencyOne?.ApiId;
    const b = r?.CurrencyTwo?.ApiId;
    const qa = r?.CurrencyOneData?.VolumeTraded ?? 0;
    const qb = r?.CurrencyTwoData?.VolumeTraded ?? 0;
    if (!a || !b || a === b || !(qa > 0) || !(qb > 0)) continue;
    const va = values.get(a);
    const vb = values.get(b);
    // Use the smaller side: a fat-fingered trade (4660 of something for 5 Annuls) is only worth what was actually paid.
    const volume = va !== undefined && vb !== undefined ? Math.min(qa * va, qb * vb) : va !== undefined ? qa * va : vb !== undefined ? qb * vb : undefined;
    pairs.push({ from: a, to: b, rate: qb / qa, volume });
    pairs.push({ from: b, to: a, rate: qa / qb, volume });
  }
  return pairs;
}
