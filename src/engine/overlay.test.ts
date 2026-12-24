import { describe, it, expect } from 'vitest';
import { TAB_KEYS, findTab, layoutTab, stashPanelWidth } from './overlay';

describe('stash overlay layout', () => {
  it('knows the PoE2 fixed tabs', () => {
    expect(TAB_KEYS).toContain('currency1');
    expect(TAB_KEYS).toContain('ritual');
  });
  it('places the first currency slot from the 1440p table and chains the next one', () => {
    const s = layoutTab('currency1', 1440);
    expect(s[0]).toMatchObject({ id: 'transmute', x: 49, y: 204, size: 72 });
    // greater transmute: one box (1440/20) plus the default gap (1440/160 = 9) to the right
    expect(s[1]).toMatchObject({ id: 'greater-orb-of-transmutation', x: 49 + 72 + 9, y: 204 });
    expect(s.find((x) => x.id === 'divine')).toMatchObject({ x: 499 });
  });
  it('scales with the game height and applies calibration', () => {
    const s = layoutTab('currency1', 1080, { dx: 5, dy: -3, inFolder: true, gaps: { currency1: 0 } });
    expect(s[0].x).toBeCloseTo(49 * 0.75 + 5);
    expect(s[0].y).toBeCloseTo((204 + 47) * 0.75 - 3);
    expect(s[1].x - s[0].x).toBeCloseTo(1080 / 20);
  });
  it('skips sub-tab buttons', () => {
    expect(layoutTab('runes1', 1440).every((s) => !s.id.startsWith('tab_'))).toBe(true);
  });
  it('finds the tab of an item by id or name', () => {
    expect(findTab('divine')).toBe('currency1');
    expect(findTab('Divine Orb')).toBe('currency1');
    expect(findTab('nothing')).toBeUndefined();
    expect(stashPanelWidth(1440)).toBe(888);
  });
});
