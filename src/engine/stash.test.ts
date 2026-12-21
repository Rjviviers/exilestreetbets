import { describe, it, expect } from 'vitest';
import { matchesProfile, parseItemCopy, profileLabel, weekChange } from './stash';
import type { MarketItem } from './types';

const divineCopy = `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
Stack Size: 1,234/20
--------
Randomises the numeric values of the random modifiers on an item
--------
Right click this item then left click a magic, rare or unique item to apply it.
`;

describe('parseItemCopy', () => {
  it('reads name and stack size from a currency copy', () => {
    expect(parseItemCopy(divineCopy)).toEqual({ name: 'Divine Orb', stack: 1234, maxStack: 20, itemClass: 'Stackable Currency' });
  });
  it('handles Windows line endings and omens without max stack', () => {
    const t = 'Item Class: Omen\r\nRarity: Currency\r\nOmen of Whittling\r\n--------\r\nStack Size: 3/10\r\n';
    expect(parseItemCopy(t)).toMatchObject({ name: 'Omen of Whittling', stack: 3, maxStack: 10 });
  });
  it('uses the base line for items with two name lines and no stack', () => {
    const t = 'Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 80\n';
    expect(parseItemCopy(t)).toEqual({ name: 'Gold Ring', itemClass: 'Rings' });
  });
  it('ignores text that is not an item copy', () => {
    expect(parseItemCopy('hello world')).toBeNull();
    expect(parseItemCopy('')).toBeNull();
  });
});

const item = (value: number, history?: number[]): MarketItem => ({ id: 'x', name: 'X', category: 'Currency', value, history });
const prices = { divine: 1, exalted: 1 / 200, chaos: 1 / 40 };

describe('price profiles', () => {
  it('weekChange compares newest to oldest', () => {
    expect(weekChange(item(1, [1, 1.1, 1.2]))).toBeCloseTo(0.2);
    expect(weekChange(item(1))).toBeUndefined();
  });
  it('matches price ranges in the chosen unit', () => {
    const omen = item(0.25); // 50 ex
    expect(matchesProfile(omen, { unit: 'exalted', min: 10, max: 150 }, prices)).toBe(true);
    expect(matchesProfile(omen, { unit: 'divine', min: 1 }, prices)).toBe(false);
    expect(matchesProfile(omen, { unit: 'chaos', max: 5 }, prices)).toBe(false);
    expect(matchesProfile(omen, { unit: '' }, prices)).toBe(false);
  });
  it('matches weekly change in percent', () => {
    expect(matchesProfile(item(1, [1, 1.15]), { unit: 'change', min: 10 }, prices)).toBe(true);
    expect(matchesProfile(item(1, [1, 0.8]), { unit: 'change', max: -10 }, prices)).toBe(true);
    expect(matchesProfile(item(1), { unit: 'change', min: 10 }, prices)).toBe(false);
  });
  it('labels profiles', () => {
    expect(profileLabel({ unit: 'divine', min: 1 })).toBe('1 div or more');
    expect(profileLabel({ unit: 'exalted', min: 10, max: 150 })).toBe('10 ex to 150 ex');
    expect(profileLabel({ unit: 'change', max: -10 })).toBe('-10% or less');
  });
});
