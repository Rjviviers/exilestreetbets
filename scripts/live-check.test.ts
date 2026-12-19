// Manual check against saved live responses: LIVE_DIR=/path npx vitest run scripts/live-check.test.ts
import { it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildSnapshot } from '../src/data/market';
import { NINJA_CATEGORIES } from '../src/data/ninja';
import { findRoutes } from '../src/engine/routes';
import { searchItems } from '../src/engine/search';

const dir = process.env.LIVE_DIR;
it.skipIf(!dir)('live data end to end', () => {
  const overviews = NINJA_CATEGORIES.filter((c) => fs.existsSync(path.join(dir!, `ninja-${c}.json`))).map((category) => ({
    category,
    data: JSON.parse(fs.readFileSync(path.join(dir!, `ninja-${category}.json`), 'utf8')),
  }));
  const scout = JSON.parse(fs.readFileSync(path.join(dir!, 'pairs.json'), 'utf8'));
  const snap = buildSnapshot('Conquerors of Wraeclast', overviews, scout);
  console.log(snap.source, snap.items.length, 'items', snap.pairs.length, 'pairs');
  const name = (id: string) => snap.items.find((i) => i.id === id)?.name ?? id;
  for (const q of ['omen of whittling', 'divine', 'annul', 'exalted orb', 'omen of light']) {
    const item = searchItems(snap.items, q)[0];
    const t0 = performance.now();
    const routes = findRoutes(snap, item.id, 1, { maxHops: Number(process.env.HOPS ?? 2), feePerTrade: 0.03, minVolume: 20, maxDeviation: 1.3, targets: process.env.ALL ? [] : ['divine', 'exalted', 'chaos'] });
    const ms = (performance.now() - t0).toFixed(1);
    console.log(`\n${item.name} (fair ${item.value.toFixed(4)} div) - ${routes.length} routes in ${ms}ms`);
    for (const r of routes.slice(0, 6))
      console.log(`  ${(r.profit * 100).toFixed(1)}%  ${r.amountOut.toFixed(3)} ${name(r.target)}  via ${r.steps.map((s) => name(s.to)).join(' > ')}`);
  }
});

it.skipIf(!dir)('live data: risers', async () => {
  const { findRisers } = await import('../src/engine/trends');
  const overviews = NINJA_CATEGORIES.filter((c) => fs.existsSync(path.join(dir!, `ninja-${c}.json`))).map((category) => ({
    category,
    data: JSON.parse(fs.readFileSync(path.join(dir!, `ninja-${category}.json`), 'utf8')),
  }));
  const snap = buildSnapshot('Conquerors of Wraeclast', overviews, null);
  const name = (id: string) => snap.items.find((i) => i.id === id)?.name ?? id;
  console.log('items with history:', snap.items.filter((i) => i.history).length, '/', snap.items.length);
  for (const base of ['mirror', 'divine']) {
    const r = findRisers(snap, { base, days: 7, minVolume: 100, minChange: 0.05 });
    console.log(`\nRisers vs ${name(base)}: ${r.length}`);
    for (const t of r.slice(0, 12))
      console.log(`  ${(t.change * 100).toFixed(0).padStart(5)}%  ${(t.perDay * 100).toFixed(1).padStart(5)}%/d  up ${(t.upDays * 7).toFixed(0)}/7  ${t.signal.padEnd(12)} ${name(t.id)}  vol ${t.volume?.toFixed(0)}`);
  }
  const light = findRisers(snap, { base: 'mirror', days: 7, minVolume: 0, minChange: -1 }).find((t) => t.id === 'omen-of-light');
  console.log('\nOmen of Light vs Mirror:', light?.series.map((v) => v.toExponential(3)).join(' '), light?.signal);
});
