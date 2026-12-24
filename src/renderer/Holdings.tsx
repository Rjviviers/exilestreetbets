import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MarketItem, MarketSnapshot } from '../engine/types';
import { searchItems } from '../engine/search';
import {
  addHolding, heldPrices, parseHoldingsText, priceChange, recordPoint, setHolding, valuePortfolio,
  type Holding, type PortfolioPoint,
} from '../engine/portfolio';
import { DEFAULT_PROFILES, matchesProfile, parseItemCopy, type PriceProfile } from '../engine/stash';
import { CapturePanel, OverlayPanel, ProfileBar, type Capture } from './StashTools';
import { DEFAULT_CALIBRATION, TAB_INFO, findTab, layoutTab, type OverlayCalibration, type TabKey } from '../engine/overlay';
import { profileLabel, weekChange } from '../engine/stash';
import type { OverlayState, OverlayTag } from './overlayTypes';

type Unit = 'divine' | 'exalted' | 'chaos';
const UNIT_LABEL: Record<Unit, string> = { divine: 'div', exalted: 'ex', chaos: 'c' };

const read = <T,>(key: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : (JSON.parse(v) as T);
  } catch {
    return fallback;
  }
};
const write = (key: string, v: unknown) => localStorage.setItem(key, JSON.stringify(v));

function fmt(n: number): string {
  if (!Number.isFinite(n)) return '-';
  const a = Math.abs(n);
  if (a >= 1000) return n.toLocaleString(undefined, { maximumFractionDigits: 0 });
  if (a >= 10) return n.toLocaleString(undefined, { maximumFractionDigits: 1 });
  if (a >= 1) return n.toLocaleString(undefined, { maximumFractionDigits: 2 });
  return n.toLocaleString(undefined, { maximumSignificantDigits: 3 });
}
const pct = (p: number) => `${p >= 0 ? '+' : ''}${(p * 100).toFixed(1)}%`;

function Sparkline({ points }: { points: PortfolioPoint[] }) {
  if (points.length < 2) return null;
  const w = 260, h = 48;
  const vs = points.map((p) => p.value);
  const min = Math.min(...vs), max = Math.max(...vs);
  const t0 = points[0].t, t1 = points[points.length - 1].t;
  const x = (t: number) => (t1 === t0 ? 0 : ((t - t0) / (t1 - t0)) * w);
  const y = (v: number) => (max === min ? h / 2 : h - 4 - ((v - min) / (max - min)) * (h - 8));
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const up = vs[vs.length - 1] >= vs[0];
  return (
    <svg className="spark" width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Portfolio value over time">
      <path d={d} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} strokeWidth={2} />
    </svg>
  );
}

export function Holdings({ snapshot, icon }: { snapshot: MarketSnapshot | null; icon: (id: string) => ReactNode }) {
  const league = snapshot?.league ?? '';
  const isSample = snapshot?.source === 'sample';
  // Holdings are kept per league: a Standard stash and a league stash are different money.
  const hKey = `holdings:${league}`;
  const histKey = `holdings-history:${league}`;
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [history, setHistory] = useState<PortfolioPoint[]>([]);
  const [unit, setUnit] = useState<Unit>(() => read<Unit>('holdings-unit', 'divine'));
  const [query, setQuery] = useState('');
  const [qty, setQty] = useState<number>(1);
  const [pick, setPick] = useState<MarketItem | null>(null);
  const [focus, setFocus] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteMsg, setPasteMsg] = useState('');

  useEffect(() => {
    setHoldings(read<Holding[]>(hKey, []));
    setHistory(read<PortfolioPoint[]>(histKey, []));
  }, [hKey, histKey]);
  useEffect(() => write('holdings-unit', unit), [unit]);

  const update = (next: Holding[]) => {
    holdingsRef.current = next;
    setHoldings(next);
    if (league) write(hKey, next);
  };
  // The clipboard listener outlives renders, so it reads the latest holdings and helpers through refs.
  const holdingsRef = useRef(holdings);
  holdingsRef.current = holdings;

  // Ctrl+C capture (Stash-Ninja style): read items the user copies in game and set their quantities.
  const [captureOn, setCaptureOn] = useState(false);
  const [captureMode, setCaptureMode] = useState<'set' | 'add'>(() => read<'set' | 'add'>('capture-mode', 'set'));
  const [pinned, setPinned] = useState(false);
  const [captures, setCaptures] = useState<Capture[]>([]);
  const [captureMsg, setCaptureMsg] = useState('');
  useEffect(() => write('capture-mode', captureMode), [captureMode]);
  useEffect(() => { void window.exchange?.pinWindow?.(pinned); }, [pinned]);
  const onCopyRef = useRef<(text: string) => void>(() => {});
  onCopyRef.current = (text: string) => {
    const copied = parseItemCopy(text);
    if (!copied) return; // something other than an item was copied
    const lower = copied.name.toLowerCase();
    const item = snapshot?.items.find((i) => i.name.toLowerCase() === lower);
    if (overlayOnRef.current) {
      // Like Stash-Ninja: the copied item tells us which fixed tab is open.
      const tab = overlayTabChoiceRef.current === 'auto' ? findTab(item?.id ?? copied.name) : overlayTabChoiceRef.current;
      if (tab) { setOverlayTab(tab); setOverlayVisible(true); }
    }
    if (!item) { setCaptureMsg(`${copied.name} is not on the currency exchange, so it was skipped.`); return; }
    const qty = copied.stack ?? 1;
    const cur = holdingsRef.current;
    const before = cur.find((h) => h.id === item.id)?.quantity ?? 0;
    const after = captureMode === 'add' ? before + qty : qty;
    const next = before ? setHolding(cur, item.id, { quantity: after }) : addHolding(cur, item.id, after);
    update(next);
    setCaptureMsg(`Got ${item.name} × ${qty.toLocaleString()}. Copy the next stack.`);
    setCaptures((cs) => [{ id: item.id, name: item.name, qty, before, after, t: Date.now() }, ...cs].slice(0, 30));
  };
  useEffect(() => {
    const api = window.exchange;
    if (!captureOn || !api?.watchClipboard) return;
    void api.watchClipboard(true);
    const off = api.onClipboard((t) => onCopyRef.current(t));
    return () => { off(); void api.watchClipboard(false); };
  }, [captureOn]);
  // Stop capturing when switching league, so copies never land in the wrong stash.
  useEffect(() => { setCaptureOn(false); setCaptures([]); setCaptureMsg(''); }, [hKey]);
  const undoCapture = (c: Capture) => {
    update(c.before ? setHolding(holdingsRef.current, c.id, { quantity: c.before }) : holdingsRef.current.filter((h) => h.id !== c.id));
    setCaptures((cs) => cs.filter((x) => x !== c));
  };

  // In-game overlay (Stash-Ninja style price tags on the stash grid).
  const [overlayOn, setOverlayOn] = useState(false);
  const [overlayTabChoice, setOverlayTabChoice] = useState<'auto' | TabKey>(() => read<'auto' | TabKey>('overlay-tab', 'auto'));
  const [overlayTab, setOverlayTab] = useState<TabKey | null>(null);
  const [overlayVisible, setOverlayVisible] = useState(false);
  const [overlayAutoHide, setOverlayAutoHide] = useState(() => read('overlay-autohide', true));
  const [calib, setCalib] = useState<OverlayCalibration>(() => ({ ...DEFAULT_CALIBRATION, ...read<Partial<OverlayCalibration>>('overlay-calib', {}) }));
  const [calibrating, setCalibrating] = useState(false);
  const overlayOnRef = useRef(overlayOn);
  overlayOnRef.current = overlayOn;
  const overlayTabChoiceRef = useRef(overlayTabChoice);
  overlayTabChoiceRef.current = overlayTabChoice;
  useEffect(() => write('overlay-tab', overlayTabChoice), [overlayTabChoice]);
  useEffect(() => write('overlay-autohide', overlayAutoHide), [overlayAutoHide]);
  useEffect(() => write('overlay-calib', calib), [calib]);
  // The overlay learns the open tab from Ctrl+C, so capture runs whenever the overlay is on.
  useEffect(() => { if (overlayOn) setCaptureOn(true); else { setOverlayVisible(false); setCalibrating(false); } }, [overlayOn]);
  useEffect(() => { if (calibrating) setOverlayVisible(true); }, [calibrating]);
  useEffect(() => { if (overlayTabChoice !== 'auto') setOverlayTab(overlayTabChoice); }, [overlayTabChoice]);
  useEffect(() => () => { void window.exchange?.hideOverlay?.(); }, []);
  useEffect(() => { setOverlayOn(false); }, [hKey]);

  // Stash-Ninja style price profiles.
  const [profiles, setProfiles] = useState<PriceProfile[]>(() => read<PriceProfile[]>('price-profiles', DEFAULT_PROFILES));
  const [activeProfile, setActiveProfile] = useState(-1);
  const [editingProfiles, setEditingProfiles] = useState(false);
  useEffect(() => write('price-profiles', profiles), [profiles]);

  const summary = useMemo(() => (snapshot ? valuePortfolio(snapshot, holdings) : null), [snapshot, holdings]);

  // Each real price load (and each edit) updates the value history, at most one point per hour.
  // Reads holdings from storage, not state, so a league switch never mixes two leagues' stashes.
  useEffect(() => {
    if (!snapshot || isSample || !league) return;
    const stored = read<Holding[]>(hKey, []);
    if (!stored.length) return;
    const s = valuePortfolio(snapshot, stored);
    const next = recordPoint(read<PortfolioPoint[]>(histKey, []), { t: snapshot.fetchedAt, value: s.total, prices: heldPrices(s) });
    write(histKey, next);
    setHistory(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snapshot?.fetchedAt, league, holdings]);

  const byId = useMemo(() => new Map((snapshot?.items ?? []).map((i) => [i.id, i])), [snapshot]);
  const unitValue = byId.get(unit)?.value ?? (unit === 'divine' ? 1 : 0);
  const inUnit = (div: number) => (unitValue > 0 ? div / unitValue : NaN);
  const show = (div: number) => `${fmt(inUnit(div))} ${UNIT_LABEL[unit]}`;
  const unitPrices = {
    divine: byId.get('divine')?.value ?? 1,
    exalted: byId.get('exalted')?.value ?? 0,
    chaos: byId.get('chaos')?.value ?? 0,
  };
  const unitFmt = (id: 'divine' | 'exalted' | 'chaos', label: string) => (div: number) =>
    unitPrices[id] > 0 ? `${fmt(div / unitPrices[id])} ${label}` : '-';
  const cardFmt = { div: unitFmt('divine', 'div'), ex: unitFmt('exalted', 'ex'), c: unitFmt('chaos', 'c') };
  const profile = activeProfile >= 0 ? profiles[activeProfile] : undefined;
  const isHit = (id: string) => !profile || matchesProfile(byId.get(id), profile, unitPrices);
  const shownTab: TabKey | null = overlayTab ?? (overlayTabChoice === 'auto' ? (calibrating ? 'currency1' : null) : overlayTabChoice);
  const overlayState: OverlayState | null = (() => {
    if (!overlayOn || !shownTab || !snapshot) return null;
    const held = new Map(holdings.map((h) => [h.id, h.quantity]));
    const short = (div: number, id: 'divine' | 'exalted' | 'chaos') => {
      const v = unitPrices[id] > 0 ? div / unitPrices[id] : NaN;
      const sfx = id === 'divine' ? 'd' : id === 'exalted' ? 'ex' : 'c';
      if (!Number.isFinite(v)) return '-';
      return `${v >= 100 ? Math.round(v) : v >= 10 ? v.toFixed(0) : v >= 1 ? v.toFixed(1) : v.toPrecision(2)}${sfx}`;
    };
    const tags: Record<string, OverlayTag> = {};
    for (const slot of layoutTab(shownTab, 1440)) {
      const item = byId.get(slot.id);
      if (!item) continue;
      const wc = weekChange(item);
      const pu = profile?.unit;
      const label = pu === 'change' ? (wc === undefined ? '-' : `${wc >= 0 ? '+' : ''}${Math.round(wc * 100)}%`)
        : short(item.value, pu || (unit === 'divine' && item.value < 1 ? 'exalted' : unit));
      const q = held.get(item.id);
      tags[item.id] = {
        label, hit: isHit(item.id), name: item.name,
        each: `${cardFmt.div(item.value)} · ${cardFmt.ex(item.value)}`,
        week: wc === undefined ? undefined : `${wc >= 0 ? '+' : ''}${(wc * 100).toFixed(1)}%`, weekUp: (wc ?? 0) >= 0,
        held: q, heldValue: q ? show(item.value * q) : undefined,
      };
    }
    return {
      tab: shownTab, tabLabel: TAB_INFO[shownTab].label, calib, tags, profiles: profiles.map(profileLabel),
      active: activeProfile, calibrating, autoHide: overlayAutoHide && !calibrating, league,
    };
  })();
  const overlayKey = overlayState && overlayVisible ? JSON.stringify(overlayState) : '';
  useEffect(() => {
    const api = window.exchange;
    if (!api?.showOverlay) return;
    if (overlayKey) void api.showOverlay(JSON.parse(overlayKey) as OverlayState);
    else void api.hideOverlay();
  }, [overlayKey]);
  useEffect(() => window.exchange?.onOverlayAction?.((a) => {
    if (a.type === 'profile') setActiveProfile(a.index);
    if (a.type === 'hidden') setOverlayVisible(false);
  }), []);

  const suggestions = useMemo(() => (snapshot && query ? searchItems(snapshot.items, query, 10) : []), [snapshot, query]);

  const resolveName = (name: string) => {
    const lower = name.toLowerCase();
    const exact = snapshot?.items.find((i) => i.name.toLowerCase() === lower);
    return exact?.id ?? (snapshot ? searchItems(snapshot.items, name, 1)[0]?.id : undefined);
  };

  const add = () => {
    const item = pick ?? suggestions[0];
    if (!item || !(qty > 0)) return;
    update(addHolding(holdings, item.id, qty));
    setQuery('');
    setPick(null);
    setQty(1);
  };

  const importPaste = () => {
    const { holdings: parsed, unknown } = parseHoldingsText(pasteText, resolveName);
    let next = holdings;
    for (const h of parsed) next = addHolding(next, h.id, h.quantity);
    update(next);
    setPasteMsg(`Added ${parsed.length} item${parsed.length === 1 ? '' : 's'}.${unknown.length ? ` Could not read: ${unknown.join('; ')}` : ''}`);
    if (!unknown.length) setPasteText('');
  };

  if (!snapshot) return <div className="empty">Load prices first.</div>;

  const prev = history.length >= 2 ? history[history.length - 2] : undefined;
  const first = history[0];
  // Price moves only: what you hold now, valued at then's prices vs today's.
  const change = summary ? priceChange(summary, prev)?.change : undefined;
  const changeAll = summary && history.length > 2 ? priceChange(summary, first)?.change : undefined;

  return (
    <main className="holdings">
      <div className="h-cards">
        <div className="card">
          <div className="label">Total value</div>
          <div className="big">{show(summary?.total ?? 0)}</div>
          <div className="muted">at poe.ninja prices{isSample && ' (sample data)'}</div>
        </div>
        <div className="card" title="What you would get if you sold every stack into Divine, Exalted or Chaos at last hour's exchange rates, using the same filters as the calculator">
          <div className="label">If you sold it all</div>
          <div className="big">{show(summary?.cashOutTotal ?? 0)}</div>
          <div className="muted">best exchange route per stack</div>
        </div>
        <div className="card">
          <div className="label" title="How much prices moved the value of what you hold now. Buying or removing items does not count.">Price change</div>
          <div className={`big ${change === undefined ? '' : change >= 0 ? 'up' : 'down'}`}>{change === undefined ? '-' : pct(change)}</div>
          <div className="muted">
            {change !== undefined && prev ? <>since {new Date(prev.t).toLocaleString()}</> : 'shows once prices are refreshed an hour or more later'}
            {changeAll !== undefined && <> · {pct(changeAll)} since {new Date(first.t).toLocaleDateString()}</>}
          </div>
          <Sparkline points={history} />
          {history.length >= 2 && <div className="muted">total value over time</div>}
        </div>
        {summary && summary.costTotal > 0 && (
          <div className="card">
            <div className="label">Profit on what you paid</div>
            <div className={`big ${summary.profitTotal >= 0 ? 'up' : 'down'}`}>{show(summary.profitTotal)}</div>
            <div className="muted">{pct(summary.profitTotal / summary.costTotal)} on {show(summary.costTotal)} paid</div>
          </div>
        )}
      </div>

      <section className="controls">
        <div className="search">
          <input
            placeholder="Add a currency you own, e.g. Divine Orb"
            value={pick ? pick.name : query}
            onChange={(e) => { setPick(null); setQuery(e.target.value); setFocus(true); }}
            onFocus={() => setFocus(true)}
            onBlur={() => setFocus(false)}
            onKeyDown={(e) => e.key === 'Enter' && add()}
          />
          {focus && !pick && suggestions.length > 0 && (
            <ul className="suggestions">
              {suggestions.map((s) => (
                <li key={s.id} onMouseDown={() => { setPick(s); setFocus(false); }}>
                  {icon(s.id)} <span>{s.name}</span> <span className="muted">{s.category} · {show(s.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <label>Quantity <input type="number" min={1} value={qty} onChange={(e) => setQty(Math.max(0, Number(e.target.value)))} onKeyDown={(e) => e.key === 'Enter' && add()} /></label>
        <button onClick={add} disabled={!(pick ?? suggestions[0])}>Add</button>
        <button className="ghost" onClick={() => setPasteOpen(!pasteOpen)}>Paste a list</button>
        <label>Show values in
          <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
            <option value="divine">Divine Orbs</option>
            <option value="exalted">Exalted Orbs</option>
            <option value="chaos">Chaos Orbs</option>
          </select>
        </label>
      </section>

      <CapturePanel
        on={captureOn} setOn={setCaptureOn} mode={captureMode} setMode={setCaptureMode}
        pinned={pinned} setPinned={setPinned} captures={captures} message={captureMsg} undo={undoCapture}
        byId={byId} icon={icon} fmt={cardFmt} available={Boolean(window.exchange?.watchClipboard)}
      />

      <OverlayPanel
        on={overlayOn} setOn={setOverlayOn} tabChoice={overlayTabChoice} setTabChoice={setOverlayTabChoice}
        currentTab={shownTab} visible={overlayVisible && !!shownTab}
        showNow={() => { if (!overlayTab) setOverlayTab(overlayTabChoice === 'auto' ? 'currency1' : overlayTabChoice); setOverlayVisible(true); }}
        hideNow={() => setOverlayVisible(false)}
        autoHide={overlayAutoHide} setAutoHide={setOverlayAutoHide}
        calibrating={calibrating} setCalibrating={setCalibrating} calib={calib} setCalib={setCalib}
        available={Boolean(window.exchange?.showOverlay)}
      />

      {pasteOpen && (
        <div className="paste">
          <textarea
            rows={5}
            placeholder={'One item per line, for example:\nDivine Orb: 12\n340 x Exalted Orb\nOmen of Whittling, 3'}
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <div><button onClick={importPaste} disabled={!pasteText.trim()}>Add these</button> <span className="muted">{pasteMsg}</span></div>
        </div>
      )}

      {holdings.length > 0 && summary && (
        <ProfileBar
          profiles={profiles} setProfiles={setProfiles} active={activeProfile} setActive={setActiveProfile}
          editing={editingProfiles} setEditing={setEditingProfiles}
          summary={profile ? (() => {
            const hits = summary.rows.filter((r) => isHit(r.id));
            return `${hits.length} of ${summary.rows.length} items match · worth ${show(hits.reduce((a, r) => a + r.value, 0))}`;
          })() : undefined}
        />
      )}

      {!holdings.length ? (
        <div className="empty">Nothing tracked yet for {league}. Add the currencies in your stash above.</div>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Item</th><th className="num">Quantity</th><th className="num">Price each</th><th className="num">Value</th>
              <th>Share</th><th className="num" title="Best route into Divine, Exalted or Chaos at last hour's rates">If sold</th>
              <th className="num" title={`Optional: what you paid for one, in ${UNIT_LABEL[unit]}`}>Paid each</th><th className="num">Profit</th><th />
            </tr>
          </thead>
          <tbody>
            {summary!.rows.map((r) => (
              <tr key={r.id} className={[r.unpriced ? 'unpriced' : '', profile ? (isHit(r.id) ? 'hit' : 'dim') : ''].join(' ').trim()}>
                <td>{icon(r.id)} {r.name}{r.unpriced && <span className="badge" title="Not in this league's price data">no price</span>}</td>
                <td className="num">
                  <input className="qty" type="number" min={0} value={r.quantity}
                    onChange={(e) => update(setHolding(holdings, r.id, { quantity: Math.max(0, Number(e.target.value)) }))} />
                </td>
                <td className="num">{show(r.unitValue)}</td>
                <td className="num">{show(r.value)}</td>
                <td><span className="bar"><span style={{ width: `${(r.share * 100).toFixed(1)}%` }} /></span> <span className="muted">{(r.share * 100).toFixed(0)}%</span></td>
                <td className="num" title={r.cashOutTarget ? `Sell into ${byId.get(r.cashOutTarget)?.name ?? r.cashOutTarget}` : 'No exchange route found with the current filters'}>
                  {r.cashOut === undefined ? <span className="muted">no route</span> : show(r.cashOut)}
                </td>
                <td className="num">
                  <input className="qty" type="number" min={0} step="any" placeholder="-"
                    key={`${r.id}-${unit}-${r.costEach ?? ''}`}
                    defaultValue={r.costEach === undefined ? '' : Number(inUnit(r.costEach).toPrecision(4))}
                    onBlur={(e) => update(setHolding(holdings, r.id, { costEach: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value)) * unitValue }))}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                </td>
                <td className={`num ${r.profit === undefined ? '' : r.profit >= 0 ? 'up' : 'down'}`}>{r.profit === undefined ? '' : show(r.profit)}</td>
                <td><button className="ghost small" title="Remove" onClick={() => update(holdings.filter((h) => h.id !== r.id))}>×</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="note">
        Your holdings are saved on this computer, separately for each league. "If sold" uses last hour's exchange rates
        and the calculator's filters, so it is a guide, not a quote. The value history gets a new point each time prices
        are refreshed (at most one an hour).
      </p>
    </main>
  );
}
