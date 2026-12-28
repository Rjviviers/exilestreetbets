import type { MarketItem, MarketSnapshot } from './types';

/*
 * Moves items between the price tiers a loot filter already has, using live prices.
 *
 * NeverSink's PoE2 filters (and FilterBlade exports of them) label each block:
 *   Show # %H7 $type->currency->omen $tier->b !currency_b
 * Blocks with the same $type are one tier list. Only the `BaseType ==` lines of those blocks are edited, so
 * colours, sounds, strictness and every other rule stay as they are. Names that aren't already in the filter are
 * never added: the game refuses to load a filter that names a base type it doesn't know.
 */

export type TierKey = 's' | 'a' | 'b' | 'c' | 'd' | 'e';
export const TIERS: TierKey[] = ['s', 'a', 'b', 'c', 'd', 'e'];

/** First line of every file the app writes. The app only ever overwrites files that start with it. */
export const PRICED_MARKER = '# ESB-LIVE-PRICES';
export const isPricedFilter = (text: string) => text.replace(/^\uFEFF/, '').startsWith(PRICED_MARKER);

export type PriceUnit = 'divine' | 'exalted' | 'chaos';
export interface TierLimit { min: number; unit: PriceUnit }
export interface FilterOptions {
  /** Lowest price for each tier; anything below D goes to E. */
  limits: Record<Exclude<TierKey, 'e'>, TierLimit>;
  /** Leave items alone that traded less than this in 24h, in reference units (their price is a guess). */
  minVolume: number;
  /** An item only moves once its price is this far past the edge of its tier, so it doesn't flip back and forth. */
  margin: number;
  /** Never move an item the filter shows now into a hidden tier. */
  keepVisible: boolean;
  /** Item names that always stay where the original filter has them. */
  locked: string[];
}

/** Edges picked by comparing NeverSink 1.0.1a's own tiers with live prices (23 Dec 2026, 307 ex per div). */
export const DEFAULT_FILTER_OPTIONS: FilterOptions = {
  limits: {
    s: { min: 1, unit: 'divine' },
    a: { min: 40, unit: 'exalted' },
    b: { min: 10, unit: 'exalted' },
    c: { min: 2.5, unit: 'exalted' },
    d: { min: 0.5, unit: 'exalted' },
  },
  minVolume: 1,
  margin: 0.15,
  keepVisible: true,
  locked: [],
};

export interface TierStyle { text?: string; border?: string; background?: string }
export interface TierChange {
  name: string;
  /** Tier list the item is in, e.g. "currency->omen". */
  group: string;
  /** Tier letter, or the filter's own label for its low-value and hide lists ("supplylow", "exhide"). */
  from: string;
  to: TierKey;
  up: boolean;
  /** Price of one, in reference units. */
  value: number;
  wasShown: boolean;
  nowShown: boolean;
  fromStyle: TierStyle;
  toStyle: TierStyle;
  /** Line of an earlier rule (your own, usually) that also matches the item, so the new tier won't be seen. */
  overriddenAt?: number;
}
export interface FilterResult {
  text: string;
  changes: TierChange[];
  /** Number of price tier lists found. 0 = this filter has no tier labels the app understands. */
  groups: number;
  /** Items in those lists. */
  tiered: number;
  /** Of those, items left alone because there is no price, or too little traded to trust it. */
  unpriced: number;
  thin: number;
}

interface Block {
  start: number;
  /** Line after the block's last line. */
  end: number;
  commented: boolean;
  show: boolean;
  type?: string;
  tier?: string;
  classes?: string[];
  bases?: { line: number; exact: boolean; names: string[] };
  /** Only Class / BaseType conditions, so the block's BaseType list alone decides what it matches. */
  simple: boolean;
  style: TierStyle;
}

const HEAD = /^\s*(#?)\s*(Show|Hide)\b(.*)$/;
const ACTION = /^(Set|Play|Minimap|CustomAlert|Disable|Enable)/;
const norm = (s: string) => s.normalize('NFC');

function readValues(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(/"([^"]*)"|([^\s"]+)/g)) {
    if (m[2]?.startsWith('#')) break;
    out.push(norm(m[1] ?? m[2]));
  }
  return out;
}

const rgb = (v: string) => {
  const n = v.trim().split(/\s+/).map(Number);
  if (n.length < 3 || n.slice(0, 3).some((x) => !Number.isFinite(x))) return undefined;
  return `rgba(${n[0]}, ${n[1]}, ${n[2]}, ${Number.isFinite(n[3]) ? +(n[3] / 255).toFixed(3) : 1})`;
};

function parseBlocks(raws: string[]): Block[] {
  const lines = raws.map((l) => l.replace(/\r$/, ''));
  const blocks: Block[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = HEAD.exec(lines[i]);
    if (!h) continue;
    const commented = h[1] === '#';
    const type = /\$type->(\S+)/.exec(h[3])?.[1];
    const tier = /\$tier->(\S+)/.exec(h[3])?.[1];
    if (commented && !(type && tier)) continue; // ordinary comment that happens to start with "Show"
    const b: Block = { start: i, end: i + 1, commented, show: h[2] === 'Show', type, tier, simple: true, style: {} };
    for (let j = i + 1; j < lines.length; j++) {
      const raw = lines[j].trim();
      if (HEAD.test(lines[j]) && (!raw.startsWith('#') || /\$type->/.test(raw))) break;
      if (commented && !raw.startsWith('#')) break;
      const s = commented ? raw.slice(1).trim() : raw;
      if (!s || s.startsWith('#')) continue;
      const m = /^(\w+)\s*(==|=|!=|!|<=|>=|<|>)?\s*(.*)$/.exec(s);
      if (!m) { b.simple = false; continue; }
      b.end = j + 1;
      const [, key, op, rest] = m;
      if (key === 'Class' && !b.classes && op !== '!' && op !== '!=') b.classes = readValues(rest);
      else if (key === 'BaseType' && !b.bases && op !== '!' && op !== '!=') b.bases = { line: j, exact: op === '==', names: readValues(rest) };
      else if (key === 'SetTextColor') b.style.text = rgb(rest);
      else if (key === 'SetBorderColor') b.style.border = rgb(rest);
      else if (key === 'SetBackgroundColor') b.style.background = rgb(rest);
      else if (!ACTION.test(key)) b.simple = false; // another condition, or Continue
    }
    blocks.push(b);
  }
  return blocks;
}

const isTier = (t?: string): t is TierKey => TIERS.includes(t as TierKey);
const rank = (t: string) => { const i = TIERS.indexOf(t as TierKey); return i < 0 ? TIERS.length : i; };

/** Lowest price of each tier in reference units, highest tier first. Missing exchange rates make a tier unusable. */
function resolveLimits(snapshot: MarketSnapshot, opts: FilterOptions): [TierKey, number][] {
  const value = new Map(snapshot.items.map((i) => [i.id, i.value]));
  value.set(snapshot.reference, 1);
  return TIERS.slice(0, 5).map((t) => {
    const l = opts.limits[t as Exclude<TierKey, 'e'>];
    const v = value.get(l.unit);
    if (!v) throw new Error(`No price for ${l.unit}, so the tier limits can't be worked out.`);
    if (!(l.min > 0)) throw new Error(`Tier ${t.toUpperCase()} needs a price above 0.`);
    return [t, l.min * v];
  });
}

/** Error text when the tier prices don't go down from S to D, otherwise null. */
export function checkLimits(snapshot: MarketSnapshot, opts: FilterOptions): string | null {
  try {
    const l = resolveLimits(snapshot, opts);
    for (let i = 1; i < l.length; i++)
      if (l[i][1] >= l[i - 1][1]) return `Tier ${l[i][0].toUpperCase()} must cost less than tier ${l[i - 1][0].toUpperCase()}.`;
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

export function retierFilter(text: string, snapshot: MarketSnapshot, opts: FilterOptions): FilterResult {
  const bad = checkLimits(snapshot, opts);
  if (bad) throw new Error(bad);
  const limits = resolveLimits(snapshot, opts);
  const tierFor = (v: number): TierKey => limits.find(([, min]) => v >= min)?.[0] ?? 'e';

  const lines = text.split('\n');
  const eol = lines[0]?.endsWith('\r') ? '\r' : '';
  const blocks = parseBlocks(lines);
  const prices = new Map<string, MarketItem>(snapshot.items.map((i) => [norm(i.name), i]));
  const locked = new Set(opts.locked.map(norm));

  const groups = new Map<string, Block[]>();
  for (const b of blocks) if (b.type && b.tier) groups.set(b.type, [...(groups.get(b.type) ?? []), b]);

  const added = new Map<Block, string[]>();
  const removed = new Map<Block, Set<string>>();
  const changes: TierChange[] = [];
  let groupCount = 0, tiered = 0, unpriced = 0, thin = 0;

  for (const [group, all] of groups) {
    const lists = all.filter((b) => b.simple && !b.commented && b.bases?.exact && b.bases.names.length);
    // Tiers an item can move into: lists in use, plus empty ones, which NeverSink ships commented out with no
    // BaseType line. A commented tier that still lists items was switched off on purpose and stays off.
    const targets = new Map<TierKey, Block>();
    for (const b of all)
      if (isTier(b.tier) && b.simple && !targets.has(b.tier) && (b.commented ? !b.bases : lists.includes(b))) targets.set(b.tier, b);
    if (!lists.some((b) => isTier(b.tier)) || targets.size < 2) continue;
    groupCount++;

    // The game uses the first matching block, so an item's tier is the first list that has it.
    const current = new Map<string, Block>();
    for (const b of lists) for (const n of b.bases!.names) if (!current.has(n)) current.set(n, b);
    tiered += current.size;

    for (const [name, cur] of current) {
      const item = prices.get(name);
      if (!item || !(item.value > 0)) { unpriced++; continue; }
      if (item.volume !== undefined && item.volume < opts.minVolume && item.id !== snapshot.reference) { thin++; continue; }
      if (locked.has(name)) continue;
      const curRank = rank(cur.tier!);
      const listed = isTier(cur.tier);

      let want = tierFor(item.value);
      if (rank(want) === curRank) continue;
      const up = rank(want) < curRank;
      // Only as far as the price is clearly past the edge.
      if (listed) {
        want = tierFor(up ? item.value / (1 + opts.margin) : item.value * (1 + opts.margin));
        if (up ? rank(want) >= curRank : rank(want) <= curRank) continue;
      } else if (rank(want) > rank('b')) continue; // low-value and hide lists: only pull out what is clearly worth it

      // Nearest tier that exists, on the way from where the item is now.
      const steps = TIERS.filter((t) => targets.has(t) && (!opts.keepVisible || !cur.show || targets.get(t)!.show));
      const reach = up
        ? steps.filter((t) => rank(t) >= rank(want) && rank(t) < curRank)[0]
        : steps.filter((t) => rank(t) <= rank(want) && rank(t) > curRank).at(-1);
      if (!reach) continue;
      const to = targets.get(reach)!;

      for (const b of lists)
        if (b.start < to.start || b === cur) if (b.bases!.names.includes(name)) removed.set(b, (removed.get(b) ?? new Set()).add(name));
      added.set(to, [...(added.get(to) ?? []), name]);

      const earlier = blocks.find((b) => b.start < to.start && b.type !== group && catches(b, name, to.classes));
      changes.push({
        name, group, from: cur.tier!, to: reach, up, value: item.value,
        wasShown: cur.show, nowShown: to.show, fromStyle: cur.style, toStyle: to.style,
        overriddenAt: earlier && earlier.start + 1,
      });
    }
  }

  const touched = [...new Set([...added.keys(), ...removed.keys()])].sort((a, b) => b.start - a.start);
  for (const b of touched) writeBlock(lines, b, added.get(b) ?? [], removed.get(b) ?? new Set(), eol);
  changes.sort((a, b) => b.value - a.value || a.name.localeCompare(b.name));
  return { text: lines.join('\n'), changes, groups: groupCount, tiered, unpriced, thin };
}

/** Would this block, on its own, match every drop of the item? */
function catches(b: Block, name: string, classes?: string[]): boolean {
  if (b.commented || !b.simple) return false;
  if (b.bases && !b.bases.names.some((n) => (b.bases!.exact ? n === name : name.toLowerCase().includes(n.toLowerCase())))) return false;
  if (!b.classes) return true;
  return Boolean(classes?.length) && classes!.every((c) => b.classes!.some((k) => c.toLowerCase().includes(k.toLowerCase())));
}

/** Edit one block in place. Call from the bottom of the file up, so earlier line numbers stay valid. */
function writeBlock(lines: string[], b: Block, add: string[], remove: Set<string>, eol: string) {
  const names = [...new Set([...(b.bases?.names ?? []).filter((n) => !remove.has(n)), ...add])].sort((x, y) => (x < y ? -1 : x > y ? 1 : 0));
  if (b.commented) for (let i = b.start; i < b.end; i++) lines[i] = lines[i].replace('#', '');
  if (!names.length) {
    // An empty BaseType list is an error in game: switch the block off the way NeverSink does.
    for (let i = b.start; i < b.end; i++) if (lines[i].trim()) lines[i] = `#${lines[i]}`;
    lines.splice(b.bases!.line, 1);
    return;
  }
  const list = names.map((n) => `"${n}"`).join(' ');
  if (b.bases) {
    const indent = /^\s*/.exec(lines[b.bases.line])![0];
    lines[b.bases.line] = `${indent}BaseType == ${list}${eol}`;
  } else {
    let at = b.start + 1;
    while (at < b.end && /^\s*Class\b/.test(lines[at])) at++;
    lines.splice(at, 0, `\tBaseType == ${list}${eol}`);
  }
}

/** The text that goes to disk: the new filter with a header saying where it came from. */
export function withHeader(text: string, info: { source: string; league: string; pricedAt: number; changes: number }): string {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '';
  const body = bom ? text.slice(1) : text;
  const eol = /\r\n/.test(body) ? '\r\n' : '\n';
  const clean = (s: string) => s.replace(/[\r\n]+/g, ' ');
  return bom + [
    `${PRICED_MARKER} made by ExileStreetBets from "${clean(info.source)}"`,
    `# ${info.changes} items moved to match ${clean(info.league)} prices of ${new Date(info.pricedAt).toISOString()}`,
    '# This file is rewritten on every update. Make your own changes in the original filter instead.',
    '', '',
  ].join(eol) + body;
}

/** How often the live-price copy is rebuilt while the app is open. FilterBlade refreshes its own economy tiers this often too. */
export const AUTO_UPDATE_HOURS = 4;
const RETRY_MS = 30 * 60_000;
const SETTLE_MS = 10_000;

/**
 * Should the live-price copy be rebuilt now? Yes when it is 4 hours old, or when the original file changed (you saved a
 * new export, or the game downloaded a newer version of a filter you follow). A failed try is repeated after 30 minutes.
 */
export function autoUpdateDue(s: {
  now: number;
  /** When the copy was last saved, and when the last automatic try started. */
  savedAt?: number;
  triedAt?: number;
  /** File time of the original now, and when the copy was made from it. */
  modified?: number;
  usedModified?: number;
}): boolean {
  const failed = s.triedAt !== undefined && (s.savedAt === undefined || s.savedAt < s.triedAt);
  if (failed && s.now - s.triedAt! < RETRY_MS) return false;
  if (s.savedAt === undefined || s.now - s.savedAt >= AUTO_UPDATE_HOURS * 3_600_000) return true;
  if (s.modified === undefined || s.usedModified === undefined || s.modified === s.usedModified) return false;
  const age = s.now - s.modified;
  return age < 0 || age >= SETTLE_MS; // give a file that is still being written a moment
}

/** A sound file for one tier. `file` is what goes in the filter: a name in the filter folder, or a full path. */
export interface TierSound { file: string; volume: number }
export type TierSounds = Partial<Record<TierKey, TierSound>>;
export const MAX_VOLUME = 300;

/** The game reads ";" as "or" between several files, and a quote or line break would end the value. */
export const usableSoundName = (file: string) => Boolean(file) && !/[";\r\n]/.test(file);

/**
 * Give every shown block of a price tier its own sound file, in all tier lists at once. Run it after retierFilter,
 * so tiers that were switched on are covered. PlayAlertSound lines stay: CustomAlertSound overrides them.
 */
export function applySounds(text: string, sounds: TierSounds): { text: string; blocks: number } {
  const lines = text.split('\n');
  const eol = lines[0]?.endsWith('\r') ? '\r' : '';
  const blocks = parseBlocks(lines);
  const priced = new Set(blocks.filter((b) => isTier(b.tier) && b.simple && b.bases?.exact).map((b) => b.type));
  let count = 0;
  for (const b of blocks.sort((x, y) => y.start - x.start)) {
    const sound = isTier(b.tier) && priced.has(b.type) && b.show && !b.commented ? sounds[b.tier] : undefined;
    if (!sound) continue;
    if (!usableSoundName(sound.file)) throw new Error(`The game can't use a sound file called ${sound.file}.`);
    const volume = Math.round(Math.min(MAX_VOLUME, Math.max(0, Number.isFinite(sound.volume) ? sound.volume : MAX_VOLUME)));
    const kept = lines.slice(b.start, b.end).filter((l) => !/^\s*CustomAlertSound(Optional)?\b/.test(l));
    const after = kept.findIndex((l) => /^\s*PlayAlertSound\b/.test(l));
    // A file's very last line has no line ending of its own to keep.
    const last = after < 0 && b.end === lines.length;
    if (last && eol && !kept[kept.length - 1].endsWith(eol)) kept[kept.length - 1] += eol;
    kept.splice(after < 0 ? kept.length : after + 1, 0, `\tCustomAlertSound "${sound.file}" ${volume}${last ? '' : eol}`);
    lines.splice(b.start, b.end - b.start, ...kept);
    count++;
  }
  return { text: lines.join('\n'), blocks: count };
}
