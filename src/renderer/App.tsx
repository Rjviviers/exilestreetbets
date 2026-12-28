import { useEffect, useMemo, useRef, useState } from 'react';
import type { MarketItem, MarketSnapshot, Route, RouteOptions } from '../engine/types';
import { CASH_OUT, DEFAULT_OPTIONS, findRoutes } from '../engine/routes';
import { searchItems } from '../engine/search';
import { sampleSnapshot } from '../data/sample';
import { fmtNum, fmtPct, loadPref, savePref } from './format';
import { InvestView } from './Invest';
import { ConvertView, type ConvertVia } from './Convert';
import type { Holding } from '../engine/convert';
import type { Holding as TrackedHolding } from '../engine/portfolio';
import { Holdings } from './Holdings';
import { LootFilter } from './LootFilter';
import { autoUpdateFilter, filterUpdateDue } from './lootfilterStore';
import { Dashboard, type ToolView } from './Dashboard';
import { recordHoldingsValue } from './history';

const load = loadPref;
const save = savePref;

export function App() {
  const [league, setLeague] = useState<string>(() => load('league', ''));
  const [leagues, setLeagues] = useState<string[]>([]);
  const [snapshot, setSnapshot] = useState<MarketSnapshot | null>(null);
  const [status, setStatus] = useState<string>('');
  // The first load starts by itself in the desktop app.
  const [loading, setLoading] = useState(() => Boolean(window.exchange));
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(() => load('selected', null));
  const [amount, setAmount] = useState<number>(1);
  const [opts, setOpts] = useState<RouteOptions>(() => ({ ...DEFAULT_OPTIONS, ...load<Partial<RouteOptions>>('opts-v2', {}) }));
  const [showFocus, setShowFocus] = useState(false);
  // Always start on the dashboard: it is the home page.
  const [view, setView] = useState<'home' | ToolView>('home');
  const [convertTarget, setConvertTarget] = useState<string>(() => load('convert-target', 'divine'));
  useEffect(() => save('convert-target', convertTarget), [convertTarget]);
  // What you hold, per league (a new league starts empty). One list shared by My currency, Convert and Invest:
  // the My currency tab edits it itself, so it is re-read from storage whenever the tab changes.
  const hLeague = snapshot?.league ?? '';
  const holdingsKey = `holdings:${hLeague}`;
  const [tracked, setTracked] = useState<TrackedHolding[]>([]);
  useEffect(() => {
    let h = load<TrackedHolding[]>(holdingsKey, []);
    // One-time move of holdings entered on the Convert tab before the two tabs shared a list.
    const oldKey = `convert-holdings:${hLeague}`;
    const old = load<Holding[]>(oldKey, []);
    if (hLeague && !h.length && old.length) {
      h = old.map((o) => ({ id: o.id, quantity: o.amount }));
      save(holdingsKey, h);
      localStorage.removeItem(oldKey);
    }
    setTracked(h);
  }, [holdingsKey, view]);
  // Every price load adds to the value history, whichever tab is open.
  useEffect(() => { recordHoldingsValue(snapshot); }, [snapshot]);
  const holdings = useMemo<Holding[]>(() => tracked.map((h) => ({ id: h.id, amount: h.quantity })), [tracked]);
  const setHoldings = (next: Holding[]) => {
    const prev = new Map(tracked.map((h) => [h.id, h]));
    const h = next.map((n) => ({ ...prev.get(n.id), id: n.id, quantity: n.amount }));
    setTracked(h);
    if (hLeague) save(holdingsKey, h);
  };
  // Convert/Invest route through the base currencies only by default: thin items in the middle find fake profits.
  const [convertVia, setConvertVia] = useState<ConvertVia>(() => load('convert-via', 'base'));
  useEffect(() => save('convert-via', convertVia), [convertVia]);
  const convertOpts = useMemo<RouteOptions>(
    () => ({ ...opts, maxHops: convertVia === 'direct' ? 1 : opts.maxHops, via: convertVia === 'any' ? undefined : convertVia === 'base' ? CASH_OUT : [] }),
    [opts, convertVia],
  );

  useEffect(() => save('opts-v2', opts), [opts]);
  useEffect(() => save('selected', selected), [selected]);

  async function refresh(force: boolean, leagueName = league) {
    if (!leagueName) return;
    if (!window.exchange) {
      setSnapshot(sampleSnapshot());
      setStatus('Running outside the desktop app, showing sample data.');
      return;
    }
    setLoading(true);
    setStatus(force ? 'Fetching fresh prices from poe.ninja...' : 'Loading prices...');
    try {
      const s = await window.exchange.loadMarket(leagueName, force);
      setSnapshot(s);
      save('league', leagueName);
      const skipped = s.errors?.length ? ` (${s.errors.length} categories unavailable)` : '';
      const filter = s.cached ? '' : await autoUpdateFilter(s);
      setStatus(`${s.cached ? 'Cached' : 'Fresh'} prices for ${s.league}${skipped}${filter && `. ${filter}`}`);
    } catch (e) {
      setStatus(`Could not load prices: ${(e as Error).message}`);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!window.exchange) {
      setSnapshot(sampleSnapshot());
      setStatus('Running outside the desktop app, showing sample data.');
      return;
    }
    window.exchange.listLeagues().then((ls) => {
      setLeagues(ls);
      // First run: start on the current challenge league (poe.ninja lists it first).
      const pickLeague = league || ls[0] || 'Standard';
      if (!league) setLeague(pickLeague);
      refresh(false, pickLeague);
    }).catch(() => refresh(false, league || 'Standard'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the loot filter current while the app is open. Checked every minute against the clock, so it also catches up
  // after the PC slept.
  const filterTriedAt = useRef<number | undefined>(undefined);
  const autoUpdate = useRef<() => Promise<void>>(async () => {});
  autoUpdate.current = async () => {
    if (loading || snapshot?.source === 'sample' || !(await filterUpdateDue(filterTriedAt.current))) return;
    filterTriedAt.current = Date.now();
    await refresh(true, snapshot?.league ?? league);
  };
  useEffect(() => {
    const t = setInterval(() => void autoUpdate.current(), 60_000);
    return () => clearInterval(t);
  }, []);

  const byId = useMemo(() => new Map((snapshot?.items ?? []).map((i) => [i.id, i])), [snapshot]);
  const suggestions = useMemo(() => (snapshot && query ? searchItems(snapshot.items, query, 12) : []), [snapshot, query]);
  const source = selected ? byId.get(selected) : undefined;
  const routes = useMemo(
    () => (snapshot && source ? findRoutes(snapshot, source.id, amount || 1, opts) : []),
    [snapshot, source, amount, opts],
  );
  const loops = routes.filter((r) => r.target === source?.id && r.profit > 0);
  const trades = routes.filter((r) => r.target !== source?.id);
  const best = trades[0];

  const exalted = byId.get('exalted');
  const price = (refValue: number) => {
    if (!snapshot) return '';
    if (refValue >= 1 || !exalted) return `${fmtNum(refValue)} div`;
    return `${fmtNum(refValue / exalted.value)} ex`;
  };

  const pick = (item: MarketItem) => {
    setSelected(item.id);
    setQuery('');
    setShowFocus(false);
  };

  const name = (id: string) => byId.get(id)?.name ?? id;
  const Icon = ({ id }: { id: string }) => {
    const it = byId.get(id);
    return it?.icon ? <img className="icon" src={it.icon} alt="" /> : <span className="icon placeholder" />;
  };
  const RouteChain = ({ r }: { r: Route }) => (
    <span className="chain">
      {r.steps.map((s, i) => (
        <span key={i} className="hop">
          {i === 0 && <Icon id={s.from} />}
          <span className="arrow" title={`1 ${name(s.from)} = ${fmtNum(s.rate)} ${name(s.to)}${s.volume !== undefined ? ` · ${fmtNum(s.volume)} div traded last hour` : ''}`}>→</span>
          <Icon id={s.to} />
          <span className="hopname">{name(s.to)}</span>
        </span>
      ))}
    </span>
  );

  return (
    <div className="app">
      <header>
        <div className="brand">ExileStreetBets</div>
        <div className="league">
          <label>League</label>
          <input list="leagues" value={league} onChange={(e) => setLeague(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && refresh(true)} />
          <datalist id="leagues">{leagues.map((l) => <option key={l} value={l} />)}</datalist>
          <button onClick={() => refresh(true)} disabled={loading}>{loading ? 'Loading...' : 'Refresh prices'}</button>
          <button className="ghost" onClick={() => { setSnapshot(sampleSnapshot()); setStatus('Showing made-up sample data.'); }}>Sample data</button>
        </div>
      </header>

      <div className={`status ${snapshot?.source === 'sample' ? 'warn' : ''}`}>
        {snapshot?.source === 'sample' && <strong>SAMPLE DATA, not real prices. </strong>}
        {status}
        {snapshot && snapshot.source !== 'sample' && <> · updated {new Date(snapshot.fetchedAt).toLocaleTimeString()} · {snapshot.items.length} items, {snapshot.pairs.length} trade pairs</>}
      </div>

      <nav className="tabs">
        <button className={view === 'home' ? 'active' : ''} onClick={() => setView('home')} title="Overview and links to every tool">Dashboard</button>
        <button className={view === 'exchange' ? 'active' : ''} onClick={() => setView('exchange')}>Exchange</button>
        <button className={view === 'convert' ? 'active' : ''} onClick={() => setView('convert')} title="Turn what you hold into Divines, or anything else">Convert</button>
        <button className={view === 'invest' ? 'active' : ''} onClick={() => setView('invest')} title="Currencies rising in value against a base like Mirror">Invest</button>
        <button className={view === 'holdings' ? 'active' : ''} onClick={() => setView('holdings')} title="Track what you hold at live prices">My currency</button>
        <button className={view === 'lootfilter' ? 'active' : ''} onClick={() => setView('lootfilter')} title="Match your loot filter's tiers to current prices">Loot filter</button>
      </nav>

      {view === 'home' && (
        <Dashboard
          snapshot={snapshot} loading={loading} byId={byId} Icon={Icon} price={price} holdings={tracked}
          selected={source} best={best} convertTarget={convertTarget} convertOpts={convertOpts}
          onOpen={setView} onPick={(it) => { pick(it); setView('exchange'); }}
        />
      )}

      {view === 'invest' && snapshot && (
        <InvestView
          snapshot={snapshot} byId={byId} Icon={Icon} opts={convertOpts} holdings={holdings}
          onTrade={(it) => { pick(it); setView('exchange'); }}
          onBuy={(it) => { setConvertTarget(it.id); setView('convert'); }}
        />
      )}

      {view === 'convert' && snapshot && (
        <ConvertView
          snapshot={snapshot} byId={byId} Icon={Icon} price={price} opts={convertOpts} RouteChain={RouteChain}
          via={convertVia} setVia={setConvertVia}
          holdings={holdings} setHoldings={setHoldings} target={convertTarget} setTarget={setConvertTarget}
          onEditSettings={() => setView('exchange')}
        />
      )}

      {view === 'holdings' && <Holdings snapshot={snapshot} icon={(id) => <Icon id={id} />} />}

      {view === 'lootfilter' && <LootFilter snapshot={snapshot} byId={byId} Icon={Icon} price={price} />}

      {view === 'exchange' && <>
      <section className="controls">
        <div className="search">
          <input
            placeholder="Search an item, e.g. Omen of Whittling"
            value={query}
            onChange={(e) => { setQuery(e.target.value); setShowFocus(true); }}
            onFocus={() => setShowFocus(true)}
            onKeyDown={(e) => e.key === 'Enter' && suggestions[0] && pick(suggestions[0])}
          />
          {showFocus && suggestions.length > 0 && (
            <ul className="suggestions">
              {suggestions.map((s) => (
                <li key={s.id} onMouseDown={() => pick(s)}>
                  <Icon id={s.id} /> <span>{s.name}</span> <span className="muted">{s.category} · {price(s.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <label>Amount <input type="number" min={1} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value)))} /></label>
        <label title="Most trades in one route">Max trades
          <select value={opts.maxHops} onChange={(e) => setOpts({ ...opts, maxHops: Number(e.target.value) })}>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label title="Value lost on every trade to spread and slippage">Loss per trade %
          <input type="number" min={0} max={50} step={0.5} value={opts.feePerTrade * 100} onChange={(e) => setOpts({ ...opts, feePerTrade: Math.max(0, Number(e.target.value)) / 100 })} />
        </label>
        <label title="Spendable: only show routes that end in Divine, Exalted or Chaos. Any item: also show trades into other items, valued at poe.ninja prices.">Show
          <select value={opts.targets?.length ? 'cash' : 'all'} onChange={(e) => setOpts({ ...opts, targets: e.target.value === 'cash' ? CASH_OUT : [] })}>
            <option value="cash">Spendable currency</option>
            <option value="all">Any item</option>
          </select>
        </label>
        <label title="Ignore pairs that traded less than this much in the last hour (in divines)">Min volume (div)
          <input type="number" min={0} step={1} value={opts.minVolume} onChange={(e) => setOpts({ ...opts, minVolume: Math.max(0, Number(e.target.value)) })} />
        </label>
        <label title="Ignore pairs whose rate is more than this many times off poe.ninja's prices (fat-fingered trades). 0 = off.">Max price gap ×
          <input type="number" min={0} step={0.1} value={opts.maxDeviation ?? 0} onChange={(e) => setOpts({ ...opts, maxDeviation: Math.max(0, Number(e.target.value)) })} />
        </label>
        <button className="ghost" onClick={() => setOpts(DEFAULT_OPTIONS)}>Reset</button>
      </section>

      {!source && <div className="empty">Search for an item to see what it trades into best.</div>}

      {source && (
        <main>
          <div className="item-head">
            <Icon id={source.id} />
            <div>
              <h2>{amount} × {source.name}</h2>
              <div className="muted">Fair value {price(source.value * amount)} · {source.category}</div>
            </div>
          </div>

          {best ? (
            <div className={`best ${best.profit > 0 ? 'up' : 'down'}`}>
              <div className="label">Best exchange {best.steps.length > 1 && <span className="badge" title="Multi-step routes chain hourly average rates, so treat them as leads to check in game">multi-step</span>}</div>
              <div className="big">
                {fmtNum(best.amountOut)} × {name(best.target)}
                <span className="pct">{fmtPct(best.profit)}</span>
              </div>
              <div className="muted">
                Worth {price(best.valueOut)} vs {price(best.valueIn)} fair value · <RouteChain r={best} />
              </div>
            </div>
          ) : (
            <div className="empty">No trade pairs found for this item with the current filters.</div>
          )}

          {loops.length > 0 && (
            <div className="loops">
              <strong>Arbitrage loop:</strong> trade around and come back with {fmtNum(loops[0].amountOut)} × {source.name} ({fmtPct(loops[0].profit)}) · <RouteChain r={loops[0]} />
            </div>
          )}

          <table>
            <thead>
              <tr><th>You get</th><th>Route</th><th className="num">Amount</th><th className="num">Worth</th><th className="num">vs fair value</th></tr>
            </thead>
            <tbody>
              {trades.map((r) => (
                <tr key={r.target}>
                  <td><Icon id={r.target} /> {name(r.target)}</td>
                  <td><RouteChain r={r} />{r.steps.length > 1 && <span className="badge">multi-step</span>}</td>
                  <td className="num">{fmtNum(r.amountOut)}</td>
                  <td className="num">{price(r.valueOut)}</td>
                  <td className={`num ${r.profit > 0.0005 ? 'up' : r.profit < -0.0005 ? 'down' : ''}`}>{fmtPct(r.profit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            "vs fair value" compares what you end with to poe.ninja's price for what you put in. Trade rates are last
            hour's averages from GGG's currency exchange (via poe2scout), so they show where the market has been, not a
            guaranteed price. Multi-step routes compound that uncertainty: check the live exchange in game before trading.
            Hover an arrow to see the rate and volume of each trade.
          </p>
        </main>
      )}
      </>}
    </div>
  );
}
