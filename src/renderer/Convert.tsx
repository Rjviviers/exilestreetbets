import { useMemo, useState, type ReactElement } from 'react';
import type { MarketItem, MarketSnapshot, Route, RouteOptions } from '../engine/types';
import { BIG_TRADE_SHARE, compareTargets, mergeHoldings, type Holding } from '../engine/convert';
import { CASH_OUT } from '../engine/routes';
import { searchItems } from '../engine/search';
import { fmtNum, fmtPct } from './format';

/** Search box that picks one item. */
export function ItemPicker({ items, placeholder, onPick, Icon, price }: {
  items: MarketItem[];
  placeholder: string;
  onPick: (item: MarketItem) => void;
  Icon: (p: { id: string }) => ReactElement;
  price: (refValue: number) => string;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const hits = useMemo(() => (q ? searchItems(items, q, 10) : []), [items, q]);
  const pick = (it: MarketItem) => { onPick(it); setQ(''); setOpen(false); };
  return (
    <div className="search">
      <input
        placeholder={placeholder}
        value={q}
        onChange={(e) => { setQ(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => e.key === 'Enter' && hits[0] && pick(hits[0])}
      />
      {open && hits.length > 0 && (
        <ul className="suggestions">
          {hits.map((s) => (
            <li key={s.id} onMouseDown={() => pick(s)}>
              <Icon id={s.id} /> <span>{s.name}</span> <span className="muted">{s.category} · {price(s.value)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Which items a conversion may trade through on the way: none, only Divine/Exalted/Chaos, or anything. */
export type ConvertVia = 'direct' | 'base' | 'any';

export function ConvertView({ snapshot, byId, Icon, price, opts, holdings, setHoldings, target, setTarget, RouteChain, onEditSettings, via, setVia }: {
  via: ConvertVia;
  setVia: (v: ConvertVia) => void;
  snapshot: MarketSnapshot;
  byId: Map<string, MarketItem>;
  Icon: (p: { id: string }) => ReactElement;
  price: (refValue: number) => string;
  opts: RouteOptions;
  holdings: Holding[];
  setHoldings: (h: Holding[]) => void;
  target: string;
  setTarget: (id: string) => void;
  RouteChain: (p: { r: Route }) => ReactElement;
  onEditSettings: () => void;
}) {
  const name = (id: string) => byId.get(id)?.name ?? id;
  const targets = useMemo(() => [...new Set([...CASH_OUT, target])].filter((id) => byId.has(id)), [target, byId]);
  const results = useMemo(() => compareTargets(snapshot, holdings, targets, opts), [snapshot, holdings, targets, opts]);
  const result = results.find((c) => c.target === target);
  const bestTarget = results.find((c) => c.stuckValue === 0)?.target;
  const listed = mergeHoldings(holdings);
  const totalValue = listed.reduce((a, h) => a + (byId.get(h.id)?.value ?? 0) * h.amount, 0);

  const setAmount = (i: number, amount: number) => setHoldings(holdings.map((h, j) => (j === i ? { ...h, amount } : h)));
  const add = (it: MarketItem) => {
    const i = holdings.findIndex((h) => h.id === it.id);
    if (i >= 0) return; // already listed: edit its amount instead
    setHoldings([...holdings, { id: it.id, amount: 1 }]);
  };
  const t = byId.get(target);

  return (
    <main>
      <div className="convert-grid">
        <div className="panel">
          <h3>What you have</h3>
          {holdings.length === 0 && <div className="muted">Add the currency you hold, e.g. 50 Chaos Orb and 600 Exalted Orb.</div>}
          {holdings.length > 0 && (
            <table className="holdings">
              <tbody>
                {holdings.map((h, i) => (
                  <tr key={h.id}>
                    <td><Icon id={h.id} /> {name(h.id)}</td>
                    <td className="num"><input type="number" min={0} value={h.amount} aria-label={`Amount of ${name(h.id)}`} onChange={(e) => setAmount(i, Math.max(0, Number(e.target.value)))} /></td>
                    <td className="num muted">{price((byId.get(h.id)?.value ?? 0) * h.amount)}</td>
                    <td><button className="ghost small" title="Remove" onClick={() => setHoldings(holdings.filter((_, j) => j !== i))}>×</button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr><td>Total fair value</td><td /><td className="num">{price(totalValue)}</td><td /></tr>
              </tfoot>
            </table>
          )}
          <div className="add-row">
            <ItemPicker items={snapshot.items} placeholder="Add an item you hold..." onPick={add} Icon={Icon} price={price} />
            {holdings.length > 0 && <button className="ghost" onClick={() => setHoldings([])}>Clear</button>}
          </div>
        </div>

        <div className="panel">
          <h3>What you want</h3>
          <div className="chips">
            {targets.map((id) => (
              <button key={id} className={`chip ${id === target ? 'active' : ''}`} onClick={() => setTarget(id)}>
                <Icon id={id} /> {name(id)}
              </button>
            ))}
          </div>
          <ItemPicker items={snapshot.items} placeholder="Or any item, e.g. an Invest pick..." onPick={(it) => setTarget(it.id)} Icon={Icon} price={price} />
          <label title="Hourly average rates on thinly traded items are often 20-30% off, so routes through them show profits you won't get. Trading through Divine, Exalted and Chaos only is the safer default.">Trade through
            <select value={via} onChange={(e) => setVia(e.target.value as ConvertVia)}>
              <option value="direct">Direct trades only</option>
              <option value="base">Divine, Exalted or Chaos (safer)</option>
              <option value="any">Any item (finds more, often fake gains)</option>
            </select>
          </label>
          <div className="muted settings-line">
            Also using the Exchange tab's settings: {via !== 'direct' && <>up to {opts.maxHops} trade{opts.maxHops > 1 ? 's' : ''} per holding, </>}{fmtNum(opts.feePerTrade * 100)}% loss per trade, pairs with {fmtNum(opts.minVolume)}+ div volume.{' '}
            <a href="#" onClick={(e) => { e.preventDefault(); onEditSettings(); }}>Change</a>
          </div>
        </div>
      </div>

      {listed.length > 0 && result && t && (
        <>
          <div className={`best ${result.profit > 0.0005 ? 'up' : result.profit < -0.0005 ? 'down' : ''}`}>
            <div className="label">You end up with</div>
            <div className="big">
              {fmtNum(result.amountOut)} × {t.name}
              <span className="pct">{fmtPct(result.profit)}</span>
            </div>
            <div className="muted">
              Worth {price(result.valueOut)} vs {price(result.valueIn - result.stuckValue)} fair value for what you put in
              {bestTarget && bestTarget !== target && (
                <> · <a href="#" onClick={(e) => { e.preventDefault(); setTarget(bestTarget); }}>{name(bestTarget)}</a> keeps more value</>
              )}
            </div>
            {result.amountOut > 0 && result.amountOut < 1 && (
              <div className="warn-line">
                Not enough for a whole one: you need about {price((t.value * (1 - result.amountOut)) / Math.max(1e-9, 1 + result.profit))} more in fair value
                (roughly {fmtNum(1 / result.amountOut)}× what you listed).
              </div>
            )}
            {result.stuckValue > 0 && (
              <div className="warn-line">
                {result.lines.filter((l) => l.stuck).map((l) => name(l.holding.id)).join(', ')} can't be traded into {t.name} with the current settings
                ({price(result.stuckValue)} left out). Try more trades per route or a lower min volume.
              </div>
            )}
          </div>

          <table>
            <thead>
              <tr><th>You give</th><th>Route</th><th className="num">You get</th><th className="num">Worth</th><th className="num">vs fair value</th><th /></tr>
            </thead>
            <tbody>
              {result.lines.map((l) => {
                const p = l.valueIn > 0 && !l.stuck ? l.valueOut / l.valueIn - 1 : 0;
                const big = (l.volumeShare ?? 0) >= BIG_TRADE_SHARE;
                return (
                  <tr key={l.holding.id}>
                    <td><Icon id={l.holding.id} /> {fmtNum(l.holding.amount)} × {name(l.holding.id)}</td>
                    <td>
                      {l.stuck ? <span className="muted">no route</span>
                        : l.route ? <><RouteChain r={l.route} />{l.route.steps.length > 1 && <span className="badge">multi-step</span>}</>
                        : <span className="muted">already {t.name}, keep it</span>}
                    </td>
                    <td className="num">{l.stuck ? '-' : `${fmtNum(l.amountOut)}`}</td>
                    <td className="num">{l.stuck ? '-' : price(l.valueOut)}</td>
                    <td className={`num ${p > 0.0005 ? 'up' : p < -0.0005 ? 'down' : ''}`}>{l.stuck || !l.route ? '' : fmtPct(p)}</td>
                    <td>{big && <span className="badge sig-peaked" title={`This trade is ${Math.round((l.volumeShare ?? 0) * 100)}% of what traded on that pair last hour, so you will likely get a worse rate than shown. Split it up or trade slowly.`}>big trade</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <h3 className="section">Other things to convert into</h3>
          <table>
            <thead>
              <tr><th>Target</th><th className="num">You get</th><th className="num">Worth</th><th className="num">vs fair value</th><th /></tr>
            </thead>
            <tbody>
              {results.map((c) => (
                <tr key={c.target} className={`clickable ${c.target === target ? 'open' : ''}`} onClick={() => setTarget(c.target)}>
                  <td><Icon id={c.target} /> {name(c.target)} {c.target === bestTarget && <span className="badge sig-steady">keeps most value</span>}</td>
                  <td className="num">{fmtNum(c.amountOut)}</td>
                  <td className="num">{price(c.valueOut)}</td>
                  <td className={`num ${c.profit > 0.0005 ? 'up' : c.profit < -0.0005 ? 'down' : ''}`}>{fmtPct(c.profit)}</td>
                  <td className="muted">{c.stuckValue > 0 ? `${price(c.stuckValue)} can't convert` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            Each holding takes its own best route into the target, using last hour's average rates from GGG's currency
            exchange. "vs fair value" compares what you end with to poe.ninja's price for what you put in, so it shows how
            much a conversion costs you. "Big trade" means your trade is a large share of that pair's hourly volume: the
            real rate will be worse, so split it up. Check the live exchange in game before trading.
          </p>
        </>
      )}
    </main>
  );
}
