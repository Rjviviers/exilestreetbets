// Read-only check of real filters against a saved price snapshot (the app caches one as market-<league>.json):
// FILTERS="/a.filter;/b.filter" MARKET=/path/market-League.json npx vitest run scripts/filter-check.test.ts
import { expect, it } from 'vitest';
import * as fs from 'node:fs';
import { DEFAULT_FILTER_OPTIONS, retierFilter } from '../src/engine/lootfilter';

const files = (process.env.FILTERS ?? '').split(';').filter(Boolean);
it.skipIf(!files.length || !process.env.MARKET).each(files.length ? files : ['none'])('re-tiers %s safely', (file) => {
  const before = fs.readFileSync(file, 'utf8');
  const r = retierFilter(before, JSON.parse(fs.readFileSync(process.env.MARKET!, 'utf8')), DEFAULT_FILTER_OPTIONS);
  process.stderr.write(`${file}: ${r.groups} lists, ${r.changes.length} of ${r.tiered} items move, ${r.thin} thin, ${r.unpriced} unpriced, `
    + `${r.changes.filter((c) => c.overriddenAt).length} caught by an earlier rule, ${r.changes.filter((c) => !c.wasShown && c.nowShown).length} newly shown\n`);
  const names = (s: string) => [...new Set([...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]))].sort();
  const rest = (s: string) => s.split('\n').filter((l) => !/^#?\s*BaseType/.test(l)).map((l) => l.replace(/^#/, '')).join('\n');
  expect(names(r.text)).toEqual(names(before)); // nothing added or lost
  expect(rest(r.text)).toBe(rest(before)); // only item lists, and # on whole tiers, differ
  expect(r.text).not.toMatch(/^\s*BaseType ==\s*$/m);
});
