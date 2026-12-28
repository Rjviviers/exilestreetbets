import type { MarketSnapshot } from '../engine/types';
import { applySounds, autoUpdateDue, DEFAULT_FILTER_OPTIONS, retierFilter, TIERS, withHeader, type FilterOptions, type TierSounds } from '../engine/lootfilter';
import { loadPref, savePref } from './format';

/** Settings the Loot filter tab saves, also read after a price refresh when automatic updates are on. */
export interface FilterSource { path: string; name: string }
export interface LastUpdate { at: number; name: string; changes: number; league: string; /** The original it was made from, and that file's time. */ source?: string; modified?: number; /** Tiers left on the filter's own sound because their file is gone. */ lostSounds?: string[] }

export const loadSource = () => loadPref<FilterSource | null>('filter-source', null);
export const loadAuto = () => loadPref<boolean>('filter-auto', false);
export const loadSounds = () => loadPref<TierSounds>('filter-sounds', {});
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
  // Taken before reading, so a change made in between is picked up by the next check.
  const modified = (await window.exchange.filterModified(source.path)) ?? undefined;
  const r = retierFilter(await window.exchange.readFilter(source.path), snapshot, opts);
  if (!r.groups) throw new Error(`No price tiers found in ${source.name}.`);
  // A file that is gone would leave the tier silent, or stop the filter loading, so fall back to the filter's sound.
  const sounds = { ...loadSounds() };
  const found = new Set(TIERS.some((t) => sounds[t]) ? (await window.exchange.listSounds()).map((s) => s.file) : []);
  const lost = TIERS.filter((t) => sounds[t] && !found.has(sounds[t].file));
  for (const t of lost) delete sounds[t];
  const text = withHeader(applySounds(r.text, sounds).text, { source: source.name, league: snapshot.league, pricedAt: snapshot.fetchedAt, changes: r.changes.length });
  const saved = await window.exchange.saveFilter(source.path, text);
  const last = { at: Date.now(), name: saved.name, changes: r.changes.length, league: snapshot.league, source: source.path, modified, lostSounds: lost.map((t) => t.toUpperCase()) };
  savePref('filter-last', last);
  return last;
}

/** Is it time for an automatic update? `triedAt` is when the last automatic try started. */
export async function filterUpdateDue(triedAt?: number): Promise<boolean> {
  const source = loadSource();
  if (!window.exchange || !source || !loadAuto()) return false;
  const last = loadLast();
  const modified = (await window.exchange.filterModified(source.path)) ?? undefined;
  return autoUpdateDue({ now: Date.now(), savedAt: last?.at, triedAt, modified, usedModified: last?.source === source.path ? last.modified : undefined });
}

/** Runs after fresh prices arrive. Returns a line for the status bar, or '' when automatic updates are off. */
export async function autoUpdateFilter(snapshot: MarketSnapshot & { errors?: string[] }): Promise<string> {
  const source = loadSource();
  if (!source || !loadAuto()) return '';
  // A missing category would put its items back to their original tiers, so wait for a complete refresh.
  if (snapshot.errors?.some((e) => !e.startsWith('poe2scout'))) return 'Loot filter not updated: some prices are missing.';
  try {
    const last = await updateFilter(snapshot, source, loadFilterOptions());
    return `Loot filter updated (${last.changes} items moved). Reload it in game.${last.lostSounds?.length ? ` Sound file missing for tier ${last.lostSounds.join(', ')}.` : ''}`;
  } catch (e) {
    return `Loot filter not updated: ${errorText(e)}`;
  }
}
