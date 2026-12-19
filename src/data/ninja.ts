import type { MarketItem, MarketPair, MarketSnapshot } from '../engine/types';

/*
 * poe.ninja PoE2 exchange overview:
 *   GET https://poe.ninja/poe2/api/economy/exchange/current/overview?league=<league>&type=<category>
 * The endpoint is undocumented, so every field is read defensively.
 * `maxVolumeRate` is units of the item per one `maxVolumeCurrency` (checked against live data, Dec 2026:
 * Omen of Whittling 0.3504 per Divine = 2.85 Divine each). Because the endpoint is undocumented, each
 * line's direction is still checked against its fair value and flipped if the other reading fits better.
 */

export const NINJA_LEAGUES = 'https://poe.ninja/poe2/api/economy/leagues';
export const NINJA_BASE = 'https://poe.ninja/poe2/api/economy/exchange/current/overview';

/** Exchange categories on poe.ninja PoE2. Unknown ones are skipped if the server rejects them. */
export const NINJA_CATEGORIES = [
  'Currency', 'Fragments', 'Abyss', 'UncutGems', 'LineageSupportGems', 'Essences', 'SoulCores',
  'Idols', 'Runes', 'Ritual', 'Expedition', 'Delirium', 'Breach', 'Verisium', 'Forgemarks',
];

export interface NinjaItem { id: string; name: string; image?: string; category?: string; detailsId?: string }
export interface NinjaLine {
  id: string;
  primaryValue?: number;
  volumePrimaryValue?: number;
  maxVolumeCurrency?: string;
  maxVolumeRate?: number;
  /** Cumulative % change against the primary currency, one point per day, last point = today (= totalChange). */
  sparkline?: { totalChange?: number; data?: (number | null)[] };
}
export interface NinjaOverview {
  core?: { items?: NinjaItem[]; rates?: Record<string, number>; primary?: string; secondary?: string };
  lines?: NinjaLine[];
  items?: NinjaItem[];
}

export const ninjaUrl = (league: string, category: string) =>
  `${NINJA_BASE}?league=${encodeURIComponent(league)}&type=${encodeURIComponent(category)}`;

const ICON_BASE = 'https://web.poecdn.com';
const icon = (img?: string) => (!img ? undefined : img.startsWith('http') ? img : `${ICON_BASE}${img.startsWith('/') ? '' : '/'}${img}`);

/** Merge one or more category overviews into a single snapshot. */
export function parseNinja(league: string, overviews: { category: string; data: NinjaOverview }[], fetchedAt = Date.now()): MarketSnapshot {
  const meta = new Map<string, NinjaItem & { category: string }>();
  const values = new Map<string, number>();
  const lines: NinjaLine[] = [];
  const sparks = new Map<string, NinjaLine['sparkline']>();
  const volumes = new Map<string, number>();
  let reference = 'divine';
  const coreRates: Record<string, number> = {};

  for (const { category, data } of overviews) {
    if (data.core?.primary) reference = data.core.primary;
    Object.assign(coreRates, data.core?.rates ?? {});
    for (const it of [...(data.core?.items ?? []), ...(data.items ?? [])]) {
      if (!it?.id) continue;
      const existing = meta.get(it.id);
      // keep the category of the overview the item actually belongs to (lines), core items default to Currency
      meta.set(it.id, { ...existing, ...it, category: existing?.category ?? it.category ?? category });
    }
    for (const l of data.lines ?? []) {
      if (!l?.id) continue;
      lines.push(l);
      const m = meta.get(l.id);
      if (m) m.category = category;
      if (l.primaryValue && l.primaryValue > 0) values.set(l.id, l.primaryValue);
      if (l.sparkline) sparks.set(l.id, l.sparkline);
      if (l.volumePrimaryValue && l.volumePrimaryValue > 0) volumes.set(l.id, l.volumePrimaryValue);
    }
  }

  values.set(reference, 1);
  for (const [id, perPrimary] of Object.entries(coreRates)) if (perPrimary > 0 && !values.has(id)) values.set(id, 1 / perPrimary);

  const pairs: MarketPair[] = [];
  for (const [id, perPrimary] of Object.entries(coreRates)) if (perPrimary > 0) pairs.push({ from: reference, to: id, rate: perPrimary });

  for (const l of lines) {
    const cur = l.maxVolumeCurrency;
    const r = l.maxVolumeRate;
    if (!cur || !(r && r > 0) || cur === l.id) continue;
    const vItem = values.get(l.id);
    const vCur = values.get(cur);
    let rate = 1 / r; // item -> currency: r items buy one currency
    if (vItem && vCur) {
      const fair = vItem / vCur;
      if (Math.abs(Math.log(r / fair)) < Math.abs(Math.log(1 / r / fair))) rate = r;
    }
    pairs.push({ from: l.id, to: cur, rate, volume: l.volumePrimaryValue });
  }

  const items: MarketItem[] = [];
  for (const [id, v] of values) {
    const m = meta.get(id);
    // The reference currency's own sparkline is against the secondary currency, so it is flat 1 in its own terms.
    const history = id === reference ? undefined : sparklineHistory(v, sparks.get(id));
    items.push({ id, name: m?.name ?? id, category: m?.category ?? 'Currency', icon: icon(m?.image), value: v, history, volume: volumes.get(id) });
  }

  return { league, reference, fetchedAt, source: 'poe.ninja', items, pairs };
}

/**
 * Turn a poe.ninja sparkline into daily values in the primary currency, oldest first.
 * Each point is the % change since a baseline a week ago and the last point is today, so
 * baseline = current / (1 + total/100) and point_i = baseline * (1 + data_i/100).
 * Checked against the details endpoint's daily history for Omen of Light (Dec 2026): baseline 2.41 div
 * vs 2.30 on the history, first point 3.22 vs 3.22. Days with no data (null) repeat the day before, so every item's days line up.
 */
export function sparklineHistory(current: number, spark: NinjaLine['sparkline']): number[] | undefined {
  const data = spark?.data;
  if (!data?.length || !(current > 0)) return undefined;
  const total = typeof spark?.totalChange === 'number' ? spark.totalChange : data[data.length - 1];
  if (typeof total !== 'number' || total <= -100) return undefined;
  const baseline = current / (1 + total / 100);
  const out = [baseline];
  for (const d of data) out.push(typeof d === 'number' && d > -100 ? baseline * (1 + d / 100) : out[out.length - 1]);
  out[out.length - 1] = current;
  return out.length >= 2 ? out : undefined;
}
