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
