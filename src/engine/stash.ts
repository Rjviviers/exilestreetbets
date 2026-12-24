import type { MarketItem } from './types';

/** What the game puts on the clipboard when you hover an item and press Ctrl+C, reduced to what we need. */
export interface CopiedItem {
  name: string;
  /** Number in the stack ("Stack Size: 1,234/20" gives 1234). Missing for items that don't stack. */
  stack?: number;
  /** Normal maximum stack size, when shown. */
  maxStack?: number;
  itemClass?: string;
}

const num = (s: string) => Number(s.replace(/[\s,.\u00a0\u202f']/g, ''));

/**
 * Read an item copied from the game with Ctrl+C. Returns null for anything that isn't an item copy
 * (other text the user copied). English client only.
 */
export function parseItemCopy(text: string): CopiedItem | null {
  if (!text) return null;
  const lines = text.replace(/\r/g, '').split('\n').map((l) => l.trim());
  const rarityAt = lines.findIndex((l) => /^Rarity:\s*/i.test(l));
  if (rarityAt < 0) return null;
  // Name lines follow Rarity until the first separator. Rare/unique items have two (name + base); we use the last.
  const nameLines: string[] = [];
  for (let i = rarityAt + 1; i < lines.length && !lines[i].startsWith('--'); i++) if (lines[i]) nameLines.push(lines[i]);
  if (!nameLines.length) return null;
  const out: CopiedItem = { name: nameLines[nameLines.length - 1] };
  const cls = lines.find((l) => /^Item Class:/i.test(l));
  if (cls) out.itemClass = cls.replace(/^Item Class:\s*/i, '');
  const stack = lines.find((l) => /^Stack Size:/i.test(l));
  const m = stack?.match(/^Stack Size:\s*([\d\s,.\u00a0\u202f']+)(?:\/\s*([\d\s,.\u00a0\u202f']+))?/i);
  if (m) {
    const n = num(m[1]);
    if (n > 0) out.stack = n;
    if (m[2] && num(m[2]) > 0) out.maxStack = num(m[2]);
  }
  return out;
}

/** Change over the item's price history (poe.ninja's 7-day sparkline), as a fraction. Undefined without history. */
export function weekChange(item: MarketItem | undefined): number | undefined {
  const h = item?.history;
  if (!h || h.length < 2 || !(h[0] > 0)) return undefined;
  return h[h.length - 1] / h[0] - 1;
}

/** A Stash-Ninja style price filter: show items whose price (in a unit) or weekly change falls in a range. */
export interface PriceProfile {
  /** What the range is measured in. Empty = profile switched off. */
  unit: 'chaos' | 'exalted' | 'divine' | 'change' | '';
  /** Lower bound (inclusive); for 'change' it is a percentage like -10. Missing = no lower bound. */
  min?: number;
  /** Upper bound (inclusive). Missing = no upper bound. */
  max?: number;
}

export const DEFAULT_PROFILES: PriceProfile[] = [
  { unit: 'divine', min: 1 },
  { unit: 'exalted', min: 10, max: 150 },
  { unit: 'exalted', max: 10 },
  { unit: 'change', min: 10 },
  { unit: 'change', max: -10 },
];

/** One-line label for a profile, e.g. "≥ 1 div" or "-10% or less". */
export function profileLabel(p: PriceProfile): string {
  if (!p.unit) return 'off';
  const u = p.unit === 'change' ? '%' : p.unit === 'divine' ? ' div' : p.unit === 'exalted' ? ' ex' : ' c';
  const f = (n: number) => `${n}${u}`;
  if (p.min !== undefined && p.max !== undefined) return `${f(p.min)} to ${f(p.max)}`;
  if (p.min !== undefined) return `${f(p.min)} or more`;
  if (p.max !== undefined) return `${f(p.max)} or less`;
  return p.unit === 'change' ? 'any change' : `any price`;
}

/**
 * Does the item match the profile? `unitPrices` gives the value of one chaos/exalted/divine in the
 * snapshot's reference units. Items with no price, or no history for a 'change' profile, never match.
 */
export function matchesProfile(
  item: MarketItem | undefined,
  profile: PriceProfile,
  unitPrices: { chaos: number; exalted: number; divine: number },
): boolean {
  if (!item || !profile.unit) return false;
  let v: number | undefined;
  if (profile.unit === 'change') {
    const c = weekChange(item);
    v = c === undefined ? undefined : c * 100;
  } else {
    const u = unitPrices[profile.unit];
    v = u > 0 && item.value > 0 ? item.value / u : undefined;
  }
  if (v === undefined || !Number.isFinite(v)) return false;
  if (profile.min !== undefined && v < profile.min) return false;
  if (profile.max !== undefined && v > profile.max) return false;
  return true;
}
