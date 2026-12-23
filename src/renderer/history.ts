import type { MarketSnapshot } from '../engine/types';
import { heldPrices, recordPoint, valuePortfolio, type Holding, type PortfolioPoint } from '../engine/portfolio';
import { loadPref, savePref } from './format';

/**
 * Add the current value of what you hold to the league's saved history (at most one point per hour).
 * Reads holdings from storage, not state, so a league switch never mixes two leagues' stashes.
 * Returns the new history, or undefined when there is nothing to record.
 */
export function recordHoldingsValue(snapshot: MarketSnapshot | null): PortfolioPoint[] | undefined {
  if (!snapshot || snapshot.source === 'sample' || !snapshot.league) return undefined;
  const stored = loadPref<Holding[]>(`holdings:${snapshot.league}`, []);
  if (!stored.length) return undefined;
  const key = `holdings-history:${snapshot.league}`;
  const s = valuePortfolio(snapshot, stored);
  const next = recordPoint(loadPref<PortfolioPoint[]>(key, []), { t: snapshot.fetchedAt, value: s.total, prices: heldPrices(s) });
  savePref(key, next);
  return next;
}
