import type { MarketSnapshot } from '../engine/types';
import { DEFAULT_FILTER_OPTIONS, retierFilter, withHeader, type FilterOptions } from '../engine/lootfilter';
import { loadPref, savePref } from './format';

/** Settings the Loot filter tab saves, also read after a price refresh when automatic updates are on. */
export interface FilterSource { path: string; name: string }
export interface LastUpdate { at: number; name: string; changes: number; league: string }

export const loadSource = () => loadPref<FilterSource | null>('filter-source', null);
export const loadAuto = () => loadPref<boolean>('filter-auto', false);
export const loadLast = () => loadPref<LastUpdate | null>('filter-last', null);
export const loadFilterOptions = (): FilterOptions => {
  const o = loadPref<Partial<FilterOptions>>('filter-options', {});
  return { ...DEFAULT_FILTER_OPTIONS, ...o, limits: { ...DEFAULT_FILTER_OPTIONS.limits, ...o.limits } };
};

/** Electron prefixes errors from the main process with the channel name. */
export const errorText = (e: unknown) => ((e as Error)?.message ?? String(e)).replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

/** Read the original filter again, re-tier it at these prices and save the live-price copy. */
export async function updateFilter(snapshot: MarketSnapshot, source: FilterSource, opts: FilterOptions): Promise<LastUpdate> {
  if (!window.exchange) throw new Error('Only the desktop app can save filters.');
  if (snapshot.source === 'sample') throw new Error('These are sample prices, not real ones.');
  const r = retierFilter(await window.exchange.readFilter(source.path), snapshot, opts);
  if (!r.groups) throw new Error(`No price tiers found in ${source.name}.`);
  const text = withHeader(r.text, { source: source.name, league: snapshot.league, pricedAt: snapshot.fetchedAt, changes: r.changes.length });
  const saved = await window.exchange.saveFilter(source.path, text);
  const last = { at: Date.now(), name: saved.name, changes: r.changes.length, league: snapshot.league };
  savePref('filter-last', last);
  return last;
}

/** Runs after fresh prices arrive. Returns a line for the status bar, or '' when automatic updates are off. */
export async function autoUpdateFilter(snapshot: MarketSnapshot & { errors?: string[] }): Promise<string> {
  const source = loadSource();
  if (!source || !loadAuto()) return '';
  // A missing category would put its items back to their original tiers, so wait for a complete refresh.
  if (snapshot.errors?.some((e) => !e.startsWith('poe2scout'))) return 'Loot filter not updated: some prices are missing.';
  try {
    const last = await updateFilter(snapshot, source, loadFilterOptions());
    return `Loot filter updated (${last.changes} items moved). Reload it in game.`;
  } catch (e) {
    return `Loot filter not updated: ${errorText(e)}`;
  }
}
