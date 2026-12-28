import { describe, expect, it } from 'vitest';
import { autoUpdateDue, applySounds, checkLimits, DEFAULT_FILTER_OPTIONS, isPricedFilter, retierFilter, withHeader, type FilterOptions } from './lootfilter';
import type { MarketSnapshot } from './types';

const FILTER = `# my notes
Show # $type->currency->omen $tier->s !apex_stier
	Class == "Omen"
	BaseType == "Omen of Light" "Omen of Whittling"
	SetTextColor 255 0 0 255
	PlayAlertSound 6 300

Show # %H8 $type->currency->omen $tier->a !currency_a
	Class == "Omen"
	BaseType == "Omen of Corruption"
	SetFontSize 45

#Show # %H7 $type->currency->omen $tier->b !currency_b
#	Class == "Omen"
#	SetFontSize 42

Show # %H6 $type->currency->omen $tier->c !currency_c
	Class == "Omen"
	BaseType == "Omen of Bartering" "Omen of Gambling"
	SetFontSize 41

Hide # %H5 $type->currency->omen $tier->d !currency_d
	Class == "Omen"
	BaseType == "Omen of the Liege"

Hide # $type->currency->omen $tier->exhide !utility_minimize
	Class == "Omen"
	BaseType == "Omen of Bartering" "Omen of Refreshment"

Show # $type->currency->omen $tier->restex !utility_unknownitem
	Class == "Omen"
	BaseType "Omen "
`;
// 1 div = 300 ex. In tier: Light S, Whittling S, Corruption A, Bartering C, Gambling C, Liege D.
const FAIR: Record<string, number> = {
  'Omen of Light': 11, 'Omen of Whittling': 3, 'Omen of Corruption': 0.4, 'Omen of Bartering': 0.015, 'Omen of Gambling': 0.015,
  'Omen of the Liege': 0.004, 'Omen of Refreshment': 0.004,
};
const snap = (over: Record<string, number> = {}, volume = 100): MarketSnapshot => ({
  league: 'T', reference: 'divine', fetchedAt: 0, source: 'test', pairs: [],
  items: [
    { id: 'divine', name: 'Divine Orb', category: 'Currency', value: 1 },
    { id: 'exalted', name: 'Exalted Orb', category: 'Currency', value: 1 / 300 },
    ...Object.entries({ ...FAIR, ...over }).map(([name, value]) => ({ id: name, name, category: 'Ritual', value, volume })),
  ],
});
const run = (over: Record<string, number>, o: Partial<FilterOptions> = {}, text = FILTER) =>
  retierFilter(text, snap(over), { ...DEFAULT_FILTER_OPTIONS, ...o });
const moves = (r: ReturnType<typeof run>) => r.changes.map((c) => `${c.name}: ${c.from}>${c.to}`);

describe('retierFilter', () => {
  it('returns the file unchanged when prices match its tiers', () => {
    const r = run({});
    expect(r.text).toBe(FILTER);
    expect(r).toMatchObject({ changes: [], groups: 1, tiered: 7 });
  });
  it('moves an item between lists and touches only those two lines', () => {
    const r = run({ 'Omen of Whittling': 0.3 });
    expect(moves(r)).toEqual(['Omen of Whittling: s>a']);
    const before = FILTER.split('\n'), after = r.text.split('\n');
    expect(after.length).toBe(before.length);
    expect(after.filter((l, i) => l !== before[i])).toEqual(['\tBaseType == "Omen of Light"', '\tBaseType == "Omen of Corruption" "Omen of Whittling"']);
  });
  it('switches on an empty tier the filter ships commented out', () => {
    const r = run({ 'Omen of Bartering': 0.05 });
    expect(moves(r)).toEqual(['Omen of Bartering: c>b']);
    expect(r.text).toContain('\nShow # %H7 $type->currency->omen $tier->b !currency_b\n\tClass == "Omen"\n\tBaseType == "Omen of Bartering"\n\tSetFontSize 42\n');
  });
  it('comments a tier out when its last item leaves', () => {
    const r = run({ 'Omen of Corruption': 5 });
    expect(r.text).toContain('\n#Show # %H8 $type->currency->omen $tier->a !currency_a\n#\tClass == "Omen"\n#\tSetFontSize 45\n');
    expect(r.text).not.toMatch(/BaseType ==\s*$/m);
  });
  it('does not hide a shown item unless allowed', () => {
    expect(moves(run({ 'Omen of Gambling': 0.002 }))).toEqual([]);
    const r = run({ 'Omen of Gambling': 0.002 }, { keepVisible: false });
    expect(r.changes[0]).toMatchObject({ from: 'c', to: 'd', wasShown: true, nowShown: false });
    // and a falling S item stops at the lowest tier that is still shown
    expect(moves(run({ 'Omen of Whittling': 0.002 }))).toEqual(['Omen of Whittling: s>c']);
  });
  it('pulls a valuable item out of the hide list, but not a cheap one', () => {
    expect(moves(run({ 'Omen of Refreshment': 0.02 }))).toEqual([]);
    expect(run({ 'Omen of Refreshment': 2 }).changes[0]).toMatchObject({ from: 'exhide', to: 's', wasShown: false, nowShown: true });
  });
  it('waits until the price is clearly past the edge', () => {
    expect(moves(run({ 'Omen of Whittling': 0.9, 'Omen of Corruption': 1.1 }))).toEqual([]);
  });
  it('leaves locked, thinly traded and unpriced items alone', () => {
    expect(moves(run({ 'Omen of Whittling': 0.3 }, { locked: ['Omen of Whittling'] }))).toEqual([]);
    const thin = retierFilter(FILTER, snap({ 'Omen of Whittling': 0.3 }, 0.1), DEFAULT_FILTER_OPTIONS);
    expect(thin).toMatchObject({ changes: [], thin: 7, text: FILTER });
    expect(retierFilter(FILTER, { ...snap(), items: snap().items.slice(0, 2) }, DEFAULT_FILTER_OPTIONS)).toMatchObject({ changes: [], unpriced: 7 });
  });
  it('keeps Windows line endings and a byte order mark', () => {
    const r = run({ 'Omen of Bartering': 0.05, 'Omen of Whittling': 0.3 }, {}, '\uFEFF' + FILTER.replace(/\n/g, '\r\n'));
    expect(r.changes).toHaveLength(2);
    expect(r.text.replace(/\r\n/g, '')).not.toContain('\n');
    const out = withHeader(r.text, { source: 'a.filter', league: 'T', pricedAt: 0, changes: 2 });
    expect(out.startsWith('\uFEFF#')).toBe(true);
    expect(out.replace(/\r\n/g, '')).not.toContain('\n');
    expect(isPricedFilter(out)).toBe(true);
    expect(isPricedFilter(r.text)).toBe(false);
  });
  it('ignores blocks with extra conditions and tiers switched off on purpose', () => {
    const stack = FILTER.replace('\tBaseType == "Omen of Corruption"', '\tStackSize >= 5\n\tBaseType == "Omen of Corruption"');
    expect(moves(run({ 'Omen of Whittling': 0.3 }, {}, stack))).toEqual([]);
    const off = FILTER.replace('#	Class == "Omen"', '#	Class == "Omen"\n#	BaseType == "Omen of Chance"');
    expect(moves(run({ 'Omen of Bartering': 0.05 }, {}, off))).toEqual([]);
  });
  it('flags items that an earlier rule catches first', () => {
    const own = `Show\n\tBaseType "Whittling"\n\tSetFontSize 45\n\n${FILTER}`;
    expect(run({ 'Omen of Whittling': 0.3 }, {}, own).changes[0].overriddenAt).toBe(1);
    const other = `Show\n\tBaseType "Whittling"\n\tStackSize >= 5\n\n${FILTER}`;
    expect(run({ 'Omen of Whittling': 0.3 }, {}, other).changes[0].overriddenAt).toBeUndefined();
  });
  it('does nothing to a filter without tier labels', () => {
    const plain = 'Show\n\tBaseType == "Omen of Whittling"\n';
    expect(run({}, {}, plain)).toMatchObject({ text: plain, groups: 0 });
  });
  it('rejects tier prices that are out of order', () => {
    const limits = { ...DEFAULT_FILTER_OPTIONS.limits, a: { min: 2, unit: 'divine' as const } };
    expect(checkLimits(snap(), { ...DEFAULT_FILTER_OPTIONS, limits })).toMatch(/Tier A/);
    expect(() => run({}, { limits })).toThrow(/Tier A/);
  });
});

describe('applySounds', () => {
  const s = { file: 'ding.mp3', volume: 200 };
  const lineDiff = (a: string, b: string) => b.split('\n').filter((l) => !a.split('\n').includes(l));
  it('changes nothing when no tier has a sound', () => {
    expect(applySounds(FILTER, {})).toEqual({ text: FILTER, blocks: 0 });
  });
  it('adds the file after the built-in sound of that tier only', () => {
    const r = applySounds(FILTER, { s });
    expect(r.blocks).toBe(1);
    expect(r.text).toContain('\tPlayAlertSound 6 300\n\tCustomAlertSound "ding.mp3" 200\n\nShow # %H8');
    expect(lineDiff(FILTER, r.text)).toEqual(['\tCustomAlertSound "ding.mp3" 200']);
  });
  it('replaces a custom sound the filter already has', () => {
    const own = FILTER.replace('\tPlayAlertSound 6 300', '\tCustomAlertSound "6veryvaluable.mp3" 300');
    const r = applySounds(own, { s });
    expect(r.text).not.toContain('6veryvaluable');
    expect(r.text.match(/CustomAlertSound/g)).toHaveLength(1);
  });
  it('skips hidden and switched-off tiers, and covers one that prices switch on', () => {
    expect(applySounds(FILTER, { b: s, d: s }).blocks).toBe(0);
    expect(applySounds(run({ 'Omen of Bartering': 0.05 }).text, { b: s }).blocks).toBe(1);
  });
  it('covers every price list, and leaves rules outside them alone', () => {
    const two = `${FILTER}\nShow # $type->currency $tier->s !apex_stier\n\tBaseType == "Divine Orb"\n\nShow # $type->uniques $tier->t1 !u\n\tRarity Unique\n`;
    expect(applySounds(two, { s }).blocks).toBe(2);
  });
  it('keeps Windows line endings, also in a block that ends the file', () => {
    const crlf = 'Show # $type->currency $tier->s !apex_stier\r\n\tBaseType == "Divine Orb"';
    expect(applySounds(crlf, { s }).text).toBe(`${crlf}\r\n\tCustomAlertSound "ding.mp3" 200`);
    expect(applySounds(FILTER.replace(/\n/g, '\r\n'), { s, a: s }).text.replace(/\r\n/g, '')).not.toContain('\n');
  });
  it('limits the volume and refuses names that would break the filter', () => {
    expect(applySounds(FILTER, { s: { ...s, volume: 999 } }).text).toContain('"ding.mp3" 300');
    expect(() => applySounds(FILTER, { s: { file: 'a;b.mp3', volume: 1 } })).toThrow(/a;b/);
  });
});

describe('autoUpdateDue', () => {
  const H = 3_600_000;
  const now = 100 * H;
  it('runs every 4 hours, and straight away when nothing was saved yet', () => {
    expect(autoUpdateDue({ now })).toBe(true);
    expect(autoUpdateDue({ now, savedAt: now - 4 * H + 1 })).toBe(false);
    expect(autoUpdateDue({ now, savedAt: now - 4 * H })).toBe(true);
  });
  it('runs early when the original file changed and has settled', () => {
    const s = { now, savedAt: now - H, usedModified: now - 9 * H };
    expect(autoUpdateDue({ ...s, modified: now - 9 * H })).toBe(false);
    expect(autoUpdateDue({ ...s, modified: now - 2000 })).toBe(false);
    expect(autoUpdateDue({ ...s, modified: now - 20_000 })).toBe(true);
    expect(autoUpdateDue({ ...s, modified: undefined })).toBe(false);
  });
  it('waits 30 minutes after a failed try', () => {
    expect(autoUpdateDue({ now, savedAt: now - 5 * H, triedAt: now - H / 4 })).toBe(false);
    expect(autoUpdateDue({ now, savedAt: now - 5 * H, triedAt: now - H / 2 })).toBe(true);
    // a try that worked doesn't hold back a changed original
    expect(autoUpdateDue({ now, savedAt: now - H / 5, triedAt: now - H / 4, usedModified: 1, modified: now - H / 10 })).toBe(true);
  });
});
