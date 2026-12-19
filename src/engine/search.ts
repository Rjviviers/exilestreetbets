import type { MarketItem } from './types';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

/**
 * Forgiving item search: "whit", "omen whit" and "Omen of Whittling" all find Omen of Whittling.
 * Every query word must prefix-match some word of the name (or appear inside it). Best matches first.
 */
export function searchItems(items: MarketItem[], query: string, limit = 20): MarketItem[] {
  const q = norm(query);
  if (!q) return [];
  const qWords = q.split(' ');
  const scored: { item: MarketItem; score: number }[] = [];
  for (const item of items) {
    const name = norm(item.name);
    const words = name.split(' ');
    let score = 0;
    let ok = true;
    for (const qw of qWords) {
      if (words.some((w) => w === qw)) score += 3;
      else if (words.some((w) => w.startsWith(qw))) score += 2;
      else if (name.includes(qw)) score += 1;
      else { ok = false; break; }
    }
    if (!ok) continue;
    if (name === q) score += 100;
    else if (name.startsWith(q)) score += 10;
    scored.push({ item, score: score - name.length / 100 });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((s) => s.item);
}
