import { Fragment, useEffect, useMemo, useState, type ReactElement } from 'react';
import type { MarketItem, MarketSnapshot, RouteOptions } from '../engine/types';
import { convertHoldings, mergeHoldings, type Holding } from '../engine/convert';
import { DEFAULT_TREND_OPTIONS, TREND_BASES, findRisers, type Trend, type TrendOptions, type TrendSignal } from '../engine/trends';
import { fmtNum, fmtPct, loadPref, savePref } from './format';

type SortKey = 'change' | 'steady' | 'recent';
interface InvestPrefs extends TrendOptions { sort: SortKey; hidePeaked: boolean }
const DEFAULT_PREFS: InvestPrefs = { ...DEFAULT_TREND_OPTIONS, sort: 'steady', hidePeaked: true };

const SIGNALS: Record<TrendSignal, { label: string; help: string }> = {
  steady: { label: 'Steady climb', help: 'Rose on most days without big jumps.' },
  accelerating: { label: 'Speeding up', help: 'The last 2 days rose faster than the average pace.' },
  peaked: { label: 'Peaked', help: 'Today is 15% or more below its high in this window: the rise may be over.' },
  volatile: { label: 'Jumpy', help: 'Rose overall, but on fewer than half the days or with a single 40%+ jump.' },
  falling: { label: 'Falling', help: 'Lost value against the base over this window.' },
};

const sorters: Record<SortKey, (a: Trend, b: Trend) => number> = {
  change: (a, b) => b.change - a.change,
  // daily pace weighted by how consistently it went up
  steady: (a, b) => b.perDay * b.upDays - a.perDay * a.upDays,
  recent: (a, b) => b.recent - a.recent,
};

export const loadInvestPrefs = (): InvestPrefs => ({ ...DEFAULT_PREFS, ...loadPref<Partial<InvestPrefs>>('invest-v1', {}) });

/** The Invest tab's list: risers with the saved filters and sort order applied. */
export function investTrends(snapshot: MarketSnapshot, prefs: InvestPrefs): Trend[] {
  const all = findRisers(snapshot, prefs);
  return (prefs.hidePeaked ? all.filter((t) => t.signal !== 'peaked') : all).sort(sorters[prefs.sort]);
}

export const dayLabels = (n: number) => Array.from({ length: n }, (_, i) => {
  const back = n - 1 - i;
  return back === 0 ? 'Today' : back === 1 ? 'Yesterday' : `${back} days ago`;
});

/** Small single-series line. Colour carries direction only; the numbers sit in their own columns. */
export function Sparkline({ series, w = 120, h = 30, big = false, labels }: { series: number[]; w?: number; h?: number; big?: boolean; labels?: string[] }) {
  const min = Math.min(...series);
  const max = Math.max(...series);
  const pad = big ? 6 : 3;
  const x = (i: number) => pad + (i * (w - pad * 2)) / Math.max(1, series.length - 1);
  const y = (v: number) => (max === min ? h / 2 : h - pad - ((v - min) / (max - min)) * (h - pad * 2));
  const up = series[series.length - 1] >= series[0];
  const pts = series.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg className={`spark ${up ? 'up' : 'down'}`} width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Trend: ${series.map(fmtNum).join(', ')}`}>
      <polyline points={pts} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      {series.map((v, i) => (
        <g key={i}>
          {big && <circle cx={x(i)} cy={y(v)} r={4} className="dot" />}
          {/* wide invisible hit target per day, with the value as a tooltip */}
          <rect x={x(i) - (w / series.length) / 2} y={0} width={w / series.length} height={h} fill="transparent">
            <title>{`${labels?.[i] ?? `Day ${i + 1}`}: ${fmtNum(v)}`}</title>
          </rect>
        </g>
      ))}
    </svg>
  );
}

export function InvestView({ snapshot, byId, Icon, onTrade, onBuy, opts, holdings }: {
  snapshot: MarketSnapshot;
  byId: Map<string, MarketItem>;
  Icon: (p: { id: string }) => ReactElement;
  onTrade: (item: MarketItem) => void;
  /** Open the Convert tab with this item as the target. */
  onBuy: (item: MarketItem) => void;
  /** Exchange settings, used to work out how many of each item your holdings buy. */
  opts: RouteOptions;
  holdings: Holding[];
}) {
  const [prefs, setPrefs] = useState<InvestPrefs>(loadInvestPrefs);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => savePref('invest-v1', prefs), [prefs]);
  const set = (p: Partial<InvestPrefs>) => setPrefs({ ...prefs, ...p });

  const base = byId.get(prefs.base) ?? byId.get(snapshot.reference);
  const baseId = base?.id ?? snapshot.reference;
  const baseName = base?.name ?? baseId;
  const short = baseName.replace(/ of .*$/, '').replace(/ Orb$/, '');

  const baseOptions = useMemo(() => {
    const first = TREND_BASES.map((id) => byId.get(id)).filter((i): i is MarketItem => !!i);
    const rest = snapshot.items.filter((i) => i.category === 'Currency' && !TREND_BASES.includes(i.id) && i.history).sort((a, b) => a.name.localeCompare(b.name));
    return { first, rest };
  }, [snapshot, byId]);
  const categories = useMemo(() => [...new Set(snapshot.items.map((i) => i.category))].sort(), [snapshot]);
  const historyDays = useMemo(() => Math.max(0, ...snapshot.items.map((i) => (i.history?.length ?? 1) - 1)), [snapshot]);

  const trends = useMemo(() => investTrends(snapshot, { ...prefs, base: baseId }), [snapshot, prefs, baseId]);

  // How many of each listed item everything in the Convert tab would buy (only when something is listed there).
  const hasHoldings = mergeHoldings(holdings).length > 0;
  const affordable = useMemo(() => {
    const m = new Map<string, { amount: number; profit: number }>();
    if (!hasHoldings) return m;
    for (const t of trends.slice(0, 60)) {
      const c = convertHoldings(snapshot, holdings, t.id, opts);
      if (c.amountOut > 0) m.set(t.id, { amount: c.amountOut, profit: c.profit });
    }
    return m;
  }, [snapshot, holdings, opts, trends, hasHoldings]);

  // the base's own move against Divine, so a "rise vs Mirror" can be read in context
  const baseVsRef = useMemo(() => {
    if (!base || base.id === snapshot.reference || !base.history) return null;
    const h = base.history.slice(-(prefs.days + 1));
    return h.length >= 2 ? h[h.length - 1] / h[0] - 1 : null;
  }, [base, snapshot.reference, prefs.days]);

  const worth = (v: number) => (v >= 0.1 ? `${fmtNum(v)} ${short}` : `${fmtNum(v)} ${short} (${fmtNum(1 / v)} per ${short})`);

  if (historyDays < 1) {
    return <div className="empty">No price history in this data. Refresh prices to get poe.ninja's 7-day trends.</div>;
  }

  return (
    <main>
      <section className="controls">
        <label title="Growth is measured in this currency. Rising vs Divine can just mean Divines got cheaper.">Measure against
          <select value={baseId} onChange={(e) => set({ base: e.target.value })}>
            {baseOptions.first.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            <optgroup label="Other currency">{baseOptions.rest.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>
          </select>
        </label>
        <label title="How far back to compare against">Over the last
          <select value={Math.min(prefs.days, historyDays)} onChange={(e) => set({ days: Number(e.target.value) })}>
            {[1, 2, 3, 5, 7].filter((d) => d <= historyDays).map((d) => <option key={d} value={d}>{d} day{d > 1 ? 's' : ''}</option>)}
          </select>
        </label>
        <label>Category
          <select value={prefs.category ?? ''} onChange={(e) => set({ category: e.target.value })}>
            <option value="">All</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label title="Hide items that rose less than this">Min rise %
          <input type="number" step={5} value={Math.round(prefs.minChange * 100)} onChange={(e) => set({ minChange: Number(e.target.value) / 100 })} />
        </label>
        <label title="Ignore thinly traded items: less than this much traded in the last 24h, in divines">Min 24h volume (div)
          <input type="number" min={0} step={50} value={prefs.minVolume} onChange={(e) => set({ minVolume: Math.max(0, Number(e.target.value)) })} />
        </label>
        <label>Sort by
          <select value={prefs.sort} onChange={(e) => set({ sort: e.target.value as SortKey })}>
            <option value="steady">Steadiest climb</option>
            <option value="change">Biggest rise</option>
            <option value="recent">Rising right now (2 days)</option>
          </select>
        </label>
        <label className="check" title={SIGNALS.peaked.help}>
          <input type="checkbox" checked={prefs.hidePeaked} onChange={(e) => set({ hidePeaked: e.target.checked })} /> Hide peaked
        </label>
        <button className="ghost" onClick={() => setPrefs(DEFAULT_PREFS)}>Reset</button>
      </section>

      <div className="base-head">
        {base && <Icon id={base.id} />}
        <div>
          <strong>{trends.length}</strong> item{trends.length === 1 ? '' : 's'} {prefs.minChange > 0 ? `gained ${Math.round(prefs.minChange * 100)}%+` : prefs.minChange === 0 ? 'held or gained value' : 'shown'} against <strong>{baseName}</strong> over the last {Math.min(prefs.days, historyDays)} days
          {base && base.id !== snapshot.reference && (
            <div className="muted">
              1 {baseName} = {fmtNum(base.value)} div now
              {baseVsRef !== null && <> ({fmtPct(baseVsRef)} vs Divine over the same days)</>}
            </div>
          )}
        </div>
      </div>

      {trends.length === 0 ? (
        <div className="empty">Nothing rose that much against {baseName}. Try a lower minimum rise, a longer window or another base.</div>
      ) : (
        <table className="invest">
          <thead>
            <tr>
              <th>Item</th>
              <th className="num" title={`What one is worth today, in ${baseName}`}>Worth now</th>
              <th className="num">Change</th>
              <th className="num" title="Average daily growth (log-linear fit), less jumpy than Change">Per day</th>
              <th className="num" title="Days that closed higher than the day before">Up days</th>
              <th className="num" title="Change over the last 2 days">Last 2 days</th>
              <th className="num" title="How far below its high in this window">From high</th>
              <th>Trend</th>
              <th>Signal</th>
              {hasHoldings && <th className="num" title="How many your currency in the Convert tab buys, after the best trade routes">You can buy</th>}
            </tr>
          </thead>
          <tbody>
            {trends.map((t) => {
              const it = byId.get(t.id);
              const steps = t.series.length - 1;
              return (
                <Fragment key={t.id}>
                  <tr className={`clickable ${open === t.id ? 'open' : ''}`} onClick={() => setOpen(open === t.id ? null : t.id)}>
                    <td><Icon id={t.id} /> {it?.name ?? t.id} <span className="muted">{it?.category}</span></td>
                    <td className="num">{worth(t.now)}</td>
                    <td className={`num ${t.change >= 0 ? 'up' : 'down'}`}>{fmtPct(t.change)}</td>
                    <td className={`num ${t.perDay >= 0 ? 'up' : 'down'}`}>{fmtPct(t.perDay)}</td>
                    <td className="num">{Math.round(t.upDays * steps)}/{steps}</td>
                    <td className={`num ${t.recent >= 0 ? 'up' : 'down'}`}>{fmtPct(t.recent)}</td>
                    <td className="num">{t.fromPeak < 0.005 ? 'at high' : `-${(t.fromPeak * 100).toFixed(0)}%`}</td>
                    <td><Sparkline series={t.series} labels={dayLabels(t.series.length)} /></td>
                    <td><span className={`badge sig-${t.signal}`} title={SIGNALS[t.signal].help}>{SIGNALS[t.signal].label}</span></td>
                    {hasHoldings && (() => {
                      const a = affordable.get(t.id);
                      return <td className="num" title={a ? `${fmtPct(a.profit)} vs fair value after trading` : 'No route from your currency'}>{a ? fmtNum(a.amount) : '-'}</td>;
                    })()}
                  </tr>
                  {open === t.id && it && (
                    <tr className="detail">
                      <td colSpan={hasHoldings ? 10 : 9}>
                        <div className="detail-body">
                          <Sparkline series={t.series} w={520} h={140} big labels={dayLabels(t.series.length)} />
                          <div>
                            <div><strong>{it.name}</strong> in {baseName}, one point per day (hover for values)</div>
                            <div className="muted">
                              From {worth(t.series[0])} to {worth(t.now)}. Worth {fmtNum(it.value)} div now
                              {it.volume !== undefined && <>, {fmtNum(it.volume)} div traded in the last 24h</>}.
                            </div>
                            <div className="buttons">
                              <button onClick={(e) => { e.stopPropagation(); onBuy(it); }}>Buy it with my currency</button>
                              <button className="ghost" onClick={(e) => { e.stopPropagation(); onTrade(it); }}>Find the best exchange for it</button>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      )}
      <p className="note">
        Daily prices come from poe.ninja's 7-day trend for each item, divided by the base currency's own trend, so
        "Change" is how much more {baseName} one unit is worth than it was. Past rises don't promise future ones: early
        in a league most things climb against Divine while Divines get cheaper, and a "Peaked" item may already be
        coming back down. Click a row for a bigger chart.
      </p>
    </main>
  );
}
