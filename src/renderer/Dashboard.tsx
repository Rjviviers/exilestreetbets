import { useMemo, useState, type ReactElement, type ReactNode } from 'react';
import type { MarketItem, MarketSnapshot, Route, RouteOptions } from '../engine/types';
import { convertHoldings } from '../engine/convert';
import { findFallers, rate, weekChangeOfHoldings, type RateTile } from '../engine/dashboard';
import { valuePortfolio, type Holding } from '../engine/portfolio';
import { searchItems } from '../engine/search';
import { weekChange } from '../engine/stash';
import type { Trend } from '../engine/trends';
import { fmtNum, fmtPct, loadPref } from './format';
import { loadLast } from './lootfilterStore';
import { Sparkline, dayLabels, investTrends, loadInvestPrefs } from './Invest';

/** Tabs the dashboard can open. */
export type ToolView = 'exchange' | 'convert' | 'invest' | 'holdings' | 'lootfilter';

const LIST_LENGTH = 5;
const RISING_ORDER = { steady: 'steadiest climb first', change: 'biggest rise first', recent: 'rising right now first' };
const UNIT_LABEL: Record<string, string> = { divine: 'div', exalted: 'ex', chaos: 'c' };
const dir = (n: number | undefined) => (n === undefined ? '' : n >= 0 ? 'up' : 'down');

export function Dashboard({ snapshot, loading, byId, Icon, price, holdings, selected, best, convertTarget, convertOpts, onOpen, onPick }: {
  snapshot: MarketSnapshot | null;
  loading: boolean;
  byId: Map<string, MarketItem>;
  Icon: (p: { id: string }) => ReactElement;
  price: (div: number) => string;
  holdings: Holding[];
  /** Last item looked at on the Exchange tab, and its best trade. */
  selected?: MarketItem;
  best?: Route;
  convertTarget: string;
  convertOpts: RouteOptions;
  onOpen: (view: ToolView) => void;
  /** Show this item on the Exchange tab. */
  onPick: (item: MarketItem) => void;
}) {
  const [query, setQuery] = useState('');
  const suggestions = useMemo(() => (snapshot && query ? searchItems(snapshot.items, query, 8) : []), [snapshot, query]);

  const mine = useMemo(() => {
    if (!snapshot || !holdings.length) return null;
    return { summary: valuePortfolio(snapshot, holdings), week: weekChangeOfHoldings(snapshot, holdings) };
  }, [snapshot, holdings]);

  // Same unit as the My currency tab.
  const unit = loadPref<string>('holdings-unit', 'divine');
  const unitValue = byId.get(unit)?.value ?? 0;
  const money = (div: number) => (unitValue > 0 ? `${fmtNum(div / unitValue)} ${UNIT_LABEL[unit] ?? unit}` : `${fmtNum(div)} div`);

  const rates = useMemo(
    () => (snapshot ? [rate(snapshot, 'divine', 'exalted'), rate(snapshot, 'divine', 'chaos'), rate(snapshot, 'mirror', 'divine')] : [])
      .filter((r): r is RateTile => !!r),
    [snapshot],
  );

  // Uses whatever is set on the Invest tab, so the two never disagree.
  const market = useMemo(() => {
    if (!snapshot) return null;
    const prefs = loadInvestPrefs();
    const base = byId.get(prefs.base) ?? byId.get(snapshot.reference);
    const opts = { ...prefs, base: base?.id ?? snapshot.reference };
    return { baseName: base?.name ?? opts.base, days: opts.days, order: RISING_ORDER[prefs.sort], rising: investTrends(snapshot, opts), falling: findFallers(snapshot, opts) };
  }, [snapshot, byId]);

  const converted = useMemo(
    () => (snapshot && holdings.length ? convertHoldings(snapshot, holdings.map((h) => ({ id: h.id, amount: h.quantity })), convertTarget, convertOpts) : null),
    [snapshot, holdings, convertTarget, convertOpts],
  );
  const name = (id: string) => byId.get(id)?.name ?? id;
  const filterUpdate = loadLast();

  // To link a new tool here, add its tab to ToolView and a line to this list.
  const tools: { view: ToolView; title: string; what: string; now?: ReactNode }[] = [
    {
      view: 'exchange', title: 'Exchange', what: 'Find the best thing to trade an item into.',
      now: selected && best && <>{selected.name} → {name(best.target)} <span className={dir(best.profit)}>{fmtPct(best.profit)}</span></>,
    },
    {
      view: 'convert', title: 'Convert', what: 'Turn everything you hold into one currency.',
      now: converted && converted.amountOut > 0 && <>Your currency makes {fmtNum(converted.amountOut)} × {name(convertTarget)}</>,
    },
    {
      view: 'invest', title: 'Invest', what: 'See what is gaining value.',
      now: market && <>{market.rising.length} item{market.rising.length === 1 ? '' : 's'} rising against {market.baseName}</>,
    },
    {
      view: 'holdings', title: 'My currency', what: 'Track your stash and use the in-game overlay.',
      now: holdings.length > 0 && <>{holdings.length} item{holdings.length === 1 ? '' : 's'} tracked</>,
    },
    {
      view: 'lootfilter', title: 'Loot filter', what: "Match your filter's tiers to current prices.",
      now: filterUpdate && <>Updated {new Date(filterUpdate.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}, {filterUpdate.changes} items moved</>,
    },
  ];

  const trendList = (trends: Trend[], empty: string) => (trends.length === 0 ? <div className="muted">{empty}</div> : (
    <ul className="d-list">
      {trends.slice(0, LIST_LENGTH).map((t) => {
        const it = byId.get(t.id);
        return it && (
          <li key={t.id}>
            <button className="d-row" onClick={() => onPick(it)} title={`Find the best exchange for ${it.name}`}>
              <Icon id={t.id} /><span className="d-name">{it.name}</span>
              <Sparkline series={t.series} w={70} h={24} labels={dayLabels(t.series.length)} />
              <span className="d-value">{price(it.value)}</span>
              <span className={`d-change ${dir(t.change)}`}>{fmtPct(t.change)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  ));

  return (
    <main className="dashboard">
      <div className="search">
        <input
          placeholder="What do you want to trade? e.g. Omen of Whittling" value={query} disabled={!snapshot}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && suggestions[0]) onPick(suggestions[0]); if (e.key === 'Escape') setQuery(''); }}
        />
        {suggestions.length > 0 && (
          <ul className="suggestions">
            {suggestions.map((s) => (
              <li key={s.id} onMouseDown={() => onPick(s)}>
                <Icon id={s.id} /> <span>{s.name}</span> <span className="muted">{s.category} · {price(s.value)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <nav className="d-tools" aria-label="Tools">
        {tools.map((t) => (
          <button key={t.view} className="d-tool" onClick={() => onOpen(t.view)}>
            <span className="d-tool-title">{t.title} <span className="arrow">→</span></span>
            <span className="muted">{t.what}</span>
            {t.now && <span className="d-now">{t.now}</span>}
          </button>
        ))}
      </nav>

      {!snapshot && <div className="empty">{loading ? 'Loading prices. The first load takes about 20 seconds.' : 'No prices loaded yet. Press Refresh prices.'}</div>}

      {snapshot && market && (
        <>
          <div className="h-cards">
            <div className="card">
              <div className="label">My currency</div>
              {mine ? (
                <>
                  <div className="big">{money(mine.summary.total)}</div>
                  {mine.week !== undefined && <div title="Price moves only, measured in Divine Orbs, for what you hold now"><span className={dir(mine.week)}>{fmtPct(mine.week)}</span> <span className="muted">this week, in Divines</span></div>}
                  <div className="muted" title="Best exchange route per stack into Divine, Exalted or Chaos">{money(mine.summary.cashOutTotal)} if you sold it all</div>
                </>
              ) : (
                <div className="muted d-empty">Nothing tracked for {snapshot.league} yet. <button className="link" onClick={() => onOpen('holdings')}>Add your currency</button></div>
              )}
            </div>
            {rates.map((r) => (
              <div className="card" key={`${r.of.id}-${r.inItem.id}`}>
                <div className="label">1 {r.of.name}</div>
                <div className="big">{fmtNum(r.now)} <span className="d-unit">{r.inItem.name.replace(/ Orb$/, '')}</span></div>
                {r.change !== undefined && <div><span className={dir(r.change)}>{fmtPct(r.change)}</span> <span className="muted">this week</span></div>}
                {r.series.length > 0 && <Sparkline series={r.series} w={180} h={34} labels={dayLabels(r.series.length)} />}
              </div>
            ))}
          </div>

          <div className="d-panels">
            <section className="panel">
              <div className="d-head"><h3>Rising</h3><button className="link" onClick={() => onOpen('invest')}>All in Invest</button></div>
              <div className="muted">Against {market.baseName}, last {market.days} day{market.days === 1 ? '' : 's'}, {market.order}</div>
              {trendList(market.rising, 'Nothing is rising with your Invest settings.')}
            </section>
            <section className="panel">
              <div className="d-head"><h3>Falling</h3></div>
              <div className="muted">Against {market.baseName}, last {market.days} day{market.days === 1 ? '' : 's'}, biggest drop first</div>
              {trendList(market.falling, 'Nothing is falling.')}
            </section>
            <section className="panel">
              <div className="d-head"><h3>My biggest stacks</h3><button className="link" onClick={() => onOpen('holdings')}>All in My currency</button></div>
              <div className="muted">Change is this week, in Divines</div>
              {!mine ? <div className="muted">Add what you hold to see it here.</div> : (
                <ul className="d-list">
                  {mine.summary.rows.slice(0, LIST_LENGTH).map((r) => {
                    const it = byId.get(r.id);
                    const wc = it && weekChange(it);
                    return (
                      <li key={r.id}>
                        <button className="d-row" disabled={!it} onClick={() => it && onPick(it)} title={it ? `Find the best exchange for ${r.name}` : 'No price in this league'}>
                          <Icon id={r.id} /><span className="d-name">{fmtNum(r.quantity)} × {r.name}</span>
                          <span className="d-value">{it ? money(r.value) : 'no price'}</span>
                          <span className={`d-change ${dir(wc)}`}>{wc === undefined ? '' : fmtPct(wc)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </>
      )}
    </main>
  );
}
