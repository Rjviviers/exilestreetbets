import { describe, it, expect } from 'vitest';
import { searchItems } from './search';
import type { MarketItem } from './types';

const items: MarketItem[] = [
  'Omen of Whittling', 'Omen of Sinistral Exaltation', 'Exalted Orb', 'Divine Orb', 'Greater Exalted Orb', "Orb of Annulment",
].map((name, i) => ({ id: String(i), name, category: 'x', value: 1 }));

describe('searchItems', () => {
  it('matches partial words in any order', () => {
    expect(searchItems(items, 'whit')[0].name).toBe('Omen of Whittling');
    expect(searchItems(items, 'whittling omen')[0].name).toBe('Omen of Whittling');
  });
  it('ranks exact and prefix matches first', () => {
    expect(searchItems(items, 'exalted orb')[0].name).toBe('Exalted Orb');
    expect(searchItems(items, 'exalted orb').map((i) => i.name)).toContain('Greater Exalted Orb');
  });
  it('returns nothing for empty or unmatched queries', () => {
    expect(searchItems(items, '  ')).toEqual([]);
    expect(searchItems(items, 'mirror')).toEqual([]);
  });
});
