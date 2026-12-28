import { useEffect, useMemo, useState, type CSSProperties, type ReactElement } from 'react';
import type { MarketItem, MarketSnapshot } from '../engine/types';
import { AUTO_UPDATE_HOURS, checkLimits, DEFAULT_FILTER_OPTIONS, retierFilter, type FilterOptions, type FilterResult, type PriceUnit, type TierStyle } from '../engine/lootfilter';
import { savePref } from './format';
import { errorText, loadAuto, loadFilterOptions, loadLast, loadSource, updateFilter, type FilterSource } from './lootfilterStore';
import { TierSoundsPanel } from './TierSounds';
import type { FilterFile } from './global';

const LIMIT_TIERS = ['s', 'a', 'b', 'c', 'd'] as const;
const GROUP_NAMES: Record<string, string> = {
  currency: 'Currency', 'currency->omen': 'Omens', 'currency->essence': 'Essences', 'currency->emotions': 'Distilled emotions',
  'currency->catalysts': 'Catalysts', 'sockets->general': 'Runes, idols and soul cores', 'gems->lineage': 'Lineage gems',
  'fragments->generic': 'Fragments', xenotiering: 'Forgemarks', 'specialcurrency->wombgifts': 'Wombgifts',
};
const tierName = (t: string) => (t.length === 1 ? t.toUpperCase() : t === 'exhide' ? 'Hidden' : 'Low');
const look = (s: TierStyle): CSSProperties => ({ color: s.text, borderColor: s.border ?? 'transparent', background: s.background ?? 'rgba(0, 0, 0, .7)' });
type Show = 'all' | 'up' | 'down' | 'visibility';

export function LootFilter({ snapshot, byId, Icon, price }: {
  snapshot: MarketSnapshot | null;
  byId: Map<string, MarketItem>;
  Icon: (p: { id: string }) => ReactElement;
  price: (div: number) => string;
}) {
  const [files, setFiles] = useState<FilterFile[]>([]);
  const [folder, setFolder] = useState('');
  const [source, setSource] = useState<FilterSource | null>(loadSource);
  const [text, setText] = useState<string | null>(null);
  const [opts, setOpts] = useState<FilterOptions>(loadFilterOptions);
  const [auto, setAuto] = useState(loadAuto);
  const [last, setLast] = useState(loadLast);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [show, setShow] = useState<Show>('all');
  const [query, setQuery] = useState('');

  useEffect(() => savePref('filter-options', opts), [opts]);
  useEffect(() => savePref('filter-auto', auto), [auto]);
  useEffect(() => savePref('filter-source', source), [source]);
  // An automatic update may have run while this tab was open.
  useEffect(() => { const t = setInterval(() => setLast(loadLast()), 2000); return () => clearInterval(t); }, []);

  async function list() {
    if (!window.exchange) return;
    try {
      const r = await window.exchange.listFilters();
      setFiles(r.files);
      setFolder(r.folder);
    } catch (e) {
      setError(errorText(e));
    }
  }
  useEffect(() => { void list(); }, []);

  useEffect(() => {
    let live = true;
    setText(null);
    setError('');
    if (source && window.exchange)
      window.exchange.readFilter(source.path).then((t) => live && setText(t), (e) => live && setError(errorText(e)));
    return () => { live = false; };
  }, [source]);

  async function choose() {
    setError('');
    try {
      const f = await window.exchange?.pickFilter();
      if (!f) return;
      setFiles((fs) => (fs.some((x) => x.path === f.path) ? fs : [f, ...fs]));
      setSource({ path: f.path, name: f.name });
    } catch (e) {
      setError(errorText(e));
    }
  }

  const limitError = snapshot ? checkLimits(snapshot, opts) : null;
  const result = useMemo<FilterResult | null>(
    () => (snapshot && text !== null && !limitError ? retierFilter(text, snapshot, opts) : null),
    [snapshot, text, opts, limitError],
  );
  const idByName = useMemo(() => new Map([...byId.values()].map((i) => [i.name.normalize('NFC'), i.id])), [byId]);
  const changes = result?.changes ?? [];
  const ups = changes.filter((c) => c.up).length;
  const flips = changes.filter((c) => c.wasShown !== c.nowShown);
  const overridden = changes.filter((c) => c.overriddenAt).length;
  const rows = changes.filter((c) =>
    (show === 'all' || (show === 'visibility' ? c.wasShown !== c.nowShown : c.up === (show === 'up')))
    && c.name.toLowerCase().includes(query.trim().toLowerCase()));
  const sample = snapshot?.source === 'sample';

  async function save() {
    if (!snapshot || !source) return;
    setSaving(true);
    setError('');
    try {
      setLast(await updateFilter(snapshot, source, opts));
      setText(await window.exchange!.readFilter(source.path));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  const setLimit = (t: (typeof LIMIT_TIERS)[number], patch: Partial<{ min: number; unit: PriceUnit }>) =>
    setOpts({ ...opts, limits: { ...opts.limits, [t]: { ...opts.limits[t], ...patch } } });
  const lock = (name: string) => setOpts({ ...opts, locked: [...opts.locked, name] });
  const unlock = (name: string) => setOpts({ ...opts, locked: opts.locked.filter((n) => n !== name) });

  if (!window.exchange) return <div className="empty">Loot filters need the desktop app.</div>;

  return (
    <main className="lootfilter">
      <section className="controls">
        <label className="lf-file">Your loot filter
          <select value={source?.path ?? ''} onChange={(e) => { const f = files.find((x) => x.path === e.target.value); if (f) setSource({ path: f.path, name: f.name }); }}>
            {!source && <option value="">Choose a filter</option>}
            {source && !files.some((f) => f.path === source.path) && <option value={source.path}>{source.name}</option>}
            {files.map((f) => <option key={f.path} value={f.path}>{f.name}{f.strictness ? `, ${f.strictness.replace(/^\d+-/, '').toLowerCase()}` : ''}{f.online ? ' (followed online)' : ''}</option>)}
          </select>
        </label>
        <button className="ghost" onClick={choose}>Browse...</button>
        <button onClick={save} disabled={!result?.groups || saving || sample}>{saving ? 'Saving...' : 'Update my filter'}</button>
        <label className="check" title="While the app is open. Gets fresh prices and uses the settings on this page. Also runs after a price refresh, and when your original filter changes.">
          <input type="checkbox" checked={auto} disabled={!source} onChange={(e) => setAuto(e.target.checked)} /> Update every {AUTO_UPDATE_HOURS} hours
        </label>
      </section>

      {error && <div className="warn-line lf-line">{error}</div>}
      {sample && <div className="warn-line lf-line">These are sample prices. Press Refresh prices before updating your filter.</div>}
      {last && (
        <div className="lf-saved">
          Saved <strong>{last.name}</strong> on {new Date(last.at).toLocaleString()}, {last.changes} items moved, {last.league} prices.
          {last.lostSounds && last.lostSounds.length > 0 && <div>The sound file for tier {last.lostSounds.join(', ')} is missing, so the filter's own sound was used.</div>}
          {auto && <div>Next automatic update around {new Date(Math.max(Date.now(), last.at + AUTO_UPDATE_HOURS * 3_600_000)).toLocaleTimeString([], { timeStyle: 'short' })}, while the app is open.</div>}
          <div className="muted">In game: Options, Game, Item Filter. Pick this file once. After later updates, press the reload button next to it.</div>
        </div>
      )}
      {!source && (
        <div className="empty">
          {files.length ? 'Choose the filter you play with to see what would change.' : `No filters found in ${folder}. Use Browse to pick one, for example a download from FilterBlade.`}
        </div>
      )}
      {result && !result.groups && (
        <div className="empty">This filter has no price tiers the app can read. It works with NeverSink filters and filters exported from FilterBlade.</div>
      )}

      <section className="panel lf-limits">
        <h3>Tier prices</h3>
        <div className="controls">
          {LIMIT_TIERS.map((t) => (
            <label key={t}>{t.toUpperCase()} from
              <span className="lf-limit">
                <input type="number" min={0} step="any" value={opts.limits[t].min} onChange={(e) => setLimit(t, { min: Number(e.target.value) })} />
                <select aria-label={`Unit for tier ${t.toUpperCase()}`} value={opts.limits[t].unit} onChange={(e) => setLimit(t, { unit: e.target.value as PriceUnit })}>
                  <option value="divine">div</option><option value="exalted">ex</option><option value="chaos">chaos</option>
                </select>
              </span>
            </label>
          ))}
          <label title="Items that traded less than this in the last 24 hours keep their tier, because their price is a guess">Min traded (div)
            <input type="number" min={0} step="any" value={opts.minVolume} onChange={(e) => setOpts({ ...opts, minVolume: Math.max(0, Number(e.target.value)) })} />
          </label>
          <label className="check" title="Strict filters hide low tiers. With this on, a cheap item stops at the lowest tier your filter shows.">
            <input type="checkbox" checked={opts.keepVisible} onChange={(e) => setOpts({ ...opts, keepVisible: e.target.checked })} /> Never hide an item I see now
          </label>
          <button className="ghost" onClick={() => setOpts({ ...DEFAULT_FILTER_OPTIONS, locked: opts.locked })}>Reset</button>
        </div>
        <div className="muted">Below D is tier E. An item moves once its price is {Math.round(opts.margin * 100)}% past the edge of its tier, so it doesn't jump back and forth.</div>
        {limitError && <div className="warn-line">{limitError}</div>}
      </section>

      <TierSoundsPanel text={text} />

      {opts.locked.length > 0 && (
        <div className="chips lf-line"><span className="muted">Kept in their original tier:</span>
          {opts.locked.map((n) => <button key={n} className="chip" title="Let prices move it again" onClick={() => unlock(n)}>{n} ×</button>)}
        </div>
      )}

      {result && result.groups > 0 && (
        <>
          <h3 className="section">What changes in {source?.name}</h3>
          <div className="muted">
            {changes.length} of {result.tiered} items move: {ups} up, {changes.length - ups} down.
            {flips.length > 0 && <> {flips.filter((c) => c.nowShown).length} hidden items will show, {flips.filter((c) => !c.nowShown).length} shown items will hide.</>}
            {' '}{result.thin} barely traded and {result.unpriced} unpriced items stay where they are. Colours and all other rules stay the same.
          </div>
          {overridden > 0 && <div className="warn-line">{overridden} of these are caught by an earlier rule in your filter, so their new tier won't show. They are marked below.</div>}
          <div className="controls lf-table-controls">
            <label>Show
              <select value={show} onChange={(e) => setShow(e.target.value as Show)}>
                <option value="all">All changes</option><option value="up">Moving up</option><option value="down">Moving down</option><option value="visibility">Hidden or newly shown</option>
              </select>
            </label>
            <label>Find <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Item name" /></label>
          </div>
          {rows.length === 0 ? <div className="empty">{changes.length ? 'No changes match.' : 'Every item is already in the right tier.'}</div> : (
            <table>
              <thead><tr><th>In your original filter</th><th>With live prices</th><th>Tier</th><th>List</th><th className="num">Price</th><th /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={`${c.group}|${c.name}`}>
                    <td><Icon id={idByName.get(c.name) ?? ''} /> {c.wasShown ? <span className="lf-drop" style={look(c.fromStyle)}>{c.name}</span> : <span className="muted">{c.name} (hidden)</span>}</td>
                    <td>{c.nowShown ? <span className="lf-drop" style={look(c.toStyle)}>{c.name}</span> : <span className="muted">Hidden</span>}</td>
                    <td className={c.up ? 'up' : 'down'}>{tierName(c.from)} → {tierName(c.to)}</td>
                    <td className="muted">{GROUP_NAMES[c.group] ?? c.group}{c.overriddenAt && <span className="badge" title="An earlier rule in your filter matches this item first">rule on line {c.overriddenAt} wins</span>}</td>
                    <td className="num">{price(c.value)}</td>
                    <td className="num"><button className="ghost small" title="Keep this item in its original tier" onClick={() => lock(c.name)}>Keep as is</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </main>
  );
}
