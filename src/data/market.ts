import type { MarketSnapshot } from '../engine/types';
import { parseNinja, type NinjaOverview } from './ninja';
import { parseScoutPairs, type ScoutPair } from './scout';

/**
 * poe.ninja gives names, icons and a fair Divine value per item; poe2scout gives every traded pair
 * from GGG's hourly exchange digest. Without poe2scout we fall back to poe.ninja's one
 * highest-volume pair per item, which still works but finds far fewer routes.
 */
export function buildSnapshot(
  league: string,
  overviews: { category: string; data: NinjaOverview }[],
  scout: ScoutPair[] | null,
  fetchedAt = Date.now(),
): MarketSnapshot {
  const base = parseNinja(league, overviews, fetchedAt);
  if (!scout?.length) return base;
  const values = new Map(base.items.map((i) => [i.id, i.value]));
  const pairs = parseScoutPairs(scout, values);
  if (!pairs.length) return base;
  return { ...base, pairs, source: 'poe.ninja + poe2scout (GGG exchange data)' };
}
