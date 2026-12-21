import { useEffect, type ReactNode } from 'react';
import type { MarketItem } from '../engine/types';
import { profileLabel, weekChange, type PriceProfile } from '../engine/stash';
import { DEFAULT_CALIBRATION, TAB_INFO, TAB_KEYS, defaultGap1440, type OverlayCalibration, type TabKey } from '../engine/overlay';

export interface Capture {
  id: string;
  name: string;
  /** Quantity read from the copy (stack size, or 1). */
  qty: number;
  /** Quantity held before this capture, to undo it. */
  before: number;
  /** Quantity held after it. */
  after: number;
  t: number;
}

export type Fmt = { div: (v: number) => string; ex: (v: number) => string; c: (v: number) => string };

const pct = (p: number) => `${p >= 0 ? '+' : ''}${(p * 100).toFixed(1)}%`;

function MiniSpark({ data }: { data?: number[] }) {
  if (!data || data.length < 2) return null;
  const w = 120, h = 30;
  const min = Math.min(...data), max = Math.max(...data);
  const y = (v: number) => (max === min ? h / 2 : h - 3 - ((v - min) / (max - min)) * (h - 6));
  const d = data.map((v, i) => `${i ? 'L' : 'M'}${((i / (data.length - 1)) * w).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const up = data[data.length - 1] >= data[0];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="Price over the last week">
      <path d={d} fill="none" stroke={up ? 'var(--up)' : 'var(--down)'} strokeWidth={2} />
    </svg>
  );
}

/** Panel for Ctrl+C capture: on/off, set-or-add mode, keep-on-top, and a price card for the last copied item. */
export function CapturePanel(props: {
  on: boolean; setOn: (v: boolean) => void;
  mode: 'set' | 'add'; setMode: (m: 'set' | 'add') => void;
  pinned: boolean; setPinned: (v: boolean) => void;
  captures: Capture[]; message: string;
  undo: (c: Capture) => void;
  byId: Map<string, MarketItem>;
  icon: (id: string) => ReactNode;
  fmt: Fmt;
  available: boolean;
}) {
  const { on, mode, pinned, captures, message, byId, icon, fmt } = props;
  const last = captures[0];
  const item = last ? byId.get(last.id) : undefined;
  const wc = weekChange(item);
  return (
    <section className={`capture ${on ? 'on' : ''}`}>
      <div className="capture-bar">
        <button onClick={() => props.setOn(!on)} disabled={!props.available} title={props.available ? '' : 'Only works in the desktop app'}>
          {on ? 'Stop Ctrl+C capture' : 'Start Ctrl+C capture'}
        </button>
        <label className="inline" title="Currency, omen and other fixed tabs show your whole amount in one slot, so Set is right there. Use Add when you copy several stacks of the same item from normal tabs.">
          <select value={mode} onChange={(e) => props.setMode(e.target.value as 'set' | 'add')}>
            <option value="set">Copied stack sets the quantity</option>
            <option value="add">Copied stack adds to the quantity</option>
          </select>
        </label>
        <label className="inline check" title="Keep this window above the game (use Windowed Fullscreen in game)">
          <input type="checkbox" checked={pinned} onChange={(e) => props.setPinned(e.target.checked)} disabled={!props.available} /> Keep on top of the game
        </label>
        <span className="muted">
          {on
            ? message || 'Listening. In game, hover a stack in your stash and press Ctrl+C.'
            : 'Hover stacks in your stash and press Ctrl+C. The app reads what you copied and fills in this list.'}
        </span>
      </div>
      {last && (
        <div className="price-card">
          <div className="pc-name">{icon(last.id)} <b>{last.name}</b> <span className="muted">× {last.qty.toLocaleString()}</span></div>
          {item ? (
            <>
              <div className="pc-values">
                <div><div className="label">Stack worth</div><div className="big">{fmt.div(item.value * last.qty)}</div>
                  <div className="muted">{fmt.ex(item.value * last.qty)} · {fmt.c(item.value * last.qty)}</div></div>
                <div><div className="label">Each</div><div>{fmt.div(item.value)}</div><div className="muted">{fmt.ex(item.value)} · {fmt.c(item.value)}</div></div>
                <div><div className="label">This week</div>
                  <div className={wc === undefined ? '' : wc >= 0 ? 'up' : 'down'}>{wc === undefined ? '-' : pct(wc)}</div>
                  <MiniSpark data={item.history} /></div>
              </div>
            </>
          ) : <div className="muted">No price for this item in the current league.</div>}
          <div className="pc-foot muted">
            {last.before === last.after ? 'Quantity unchanged' : `Quantity ${last.before.toLocaleString()} → ${last.after.toLocaleString()}`}
            <button className="ghost small" onClick={() => props.undo(last)}>Undo</button>
          </div>
        </div>
      )}
      {captures.length > 1 && (
        <div className="capture-log muted">
          Earlier: {captures.slice(1, 8).map((c) => `${c.name} ×${c.qty.toLocaleString()}`).join(' · ')}
        </div>
      )}
    </section>
  );
}

/** Stash-Ninja style price profiles: 5 quick filters, switched with buttons or number keys 1-5 (0 = all). */
export function ProfileBar(props: {
  profiles: PriceProfile[]; setProfiles: (p: PriceProfile[]) => void;
  active: number; setActive: (i: number) => void;
  editing: boolean; setEditing: (v: boolean) => void;
  summary?: string;
}) {
  const { profiles, active, editing } = props;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
      if (e.ctrlKey || e.altKey || e.metaKey) return;
      if (e.key === '0') props.setActive(-1);
      const n = Number(e.key);
      if (n >= 1 && n <= profiles.length && profiles[n - 1].unit) props.setActive(active === n - 1 ? -1 : n - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  const edit = (i: number, patch: Partial<PriceProfile>) =>
    props.setProfiles(profiles.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const numOrUndef = (s: string) => (s.trim() === '' || !Number.isFinite(Number(s)) ? undefined : Number(s));
  return (
    <section className="profiles">
      <div className="profile-buttons">
        <span className="label">Price filter</span>
        <button className={active < 0 ? 'chip on' : 'chip'} onClick={() => props.setActive(-1)} title="Key 0">All</button>
        {profiles.map((p, i) => (
          <button key={i} className={active === i ? 'chip on' : 'chip'} disabled={!p.unit} onClick={() => props.setActive(active === i ? -1 : i)} title={`Key ${i + 1}`}>
            <span className="k">{i + 1}</span> {profileLabel(p)}
          </button>
        ))}
        <button className="ghost small" onClick={() => props.setEditing(!editing)}>{editing ? 'Done' : 'Edit filters'}</button>
        {props.summary && <span className="muted">{props.summary}</span>}
      </div>
      {editing && (
        <div className="profile-edit">
          {profiles.map((p, i) => (
            <div key={i} className="pe-row">
              <span className="k">{i + 1}</span>
              <select value={p.unit} onChange={(e) => edit(i, { unit: e.target.value as PriceProfile['unit'] })}>
                <option value="">Off</option>
                <option value="divine">Price in Divine</option>
                <option value="exalted">Price in Exalted</option>
                <option value="chaos">Price in Chaos</option>
                <option value="change">Change this week (%)</option>
              </select>
              <input type="number" step="any" placeholder="min" defaultValue={p.min ?? ''} key={`min-${i}-${p.unit}`}
                onBlur={(e) => edit(i, { min: numOrUndef(e.target.value) })} />
              <input type="number" step="any" placeholder="max" defaultValue={p.max ?? ''} key={`max-${i}-${p.unit}`}
                onBlur={(e) => edit(i, { max: numOrUndef(e.target.value) })} />
            </div>
          ))}
          <div className="muted">Blank min or max means no limit. Price is for one item, not the whole stack.</div>
        </div>
      )}
    </section>
  );
}

/** Settings for the in-game overlay: on/off, which tab, auto-hide, and calibration to line tags up with the game. */
export function OverlayPanel(props: {
  on: boolean; setOn: (v: boolean) => void;
  tabChoice: 'auto' | TabKey; setTabChoice: (t: 'auto' | TabKey) => void;
  currentTab: TabKey | null; visible: boolean;
  showNow: () => void; hideNow: () => void;
  autoHide: boolean; setAutoHide: (v: boolean) => void;
  calibrating: boolean; setCalibrating: (v: boolean) => void;
  calib: OverlayCalibration; setCalib: (c: OverlayCalibration) => void;
  available: boolean;
}) {
  const { on, calib, calibrating } = props;
  const gapTab: TabKey = props.tabChoice === 'auto' ? props.currentTab ?? 'currency1' : props.tabChoice;
  const gap = calib.gaps[gapTab] ?? defaultGap1440(gapTab);
  const nudge = (patch: Partial<OverlayCalibration>) => props.setCalib({ ...calib, ...patch });
  const step = (label: string, value: number, set: (v: number) => void, title: string) => (
    <label className="inline" title={title}>
      {label}
      <button className="ghost small" onClick={() => set(value - 1)}>−</button>
      <input className="qty" type="number" value={value} onChange={(e) => set(Number(e.target.value) || 0)} />
      <button className="ghost small" onClick={() => set(value + 1)}>+</button>
    </label>
  );
  return (
    <section className={`capture ${on ? 'on' : ''}`}>
      <div className="capture-bar">
        <button onClick={() => props.setOn(!on)} disabled={!props.available} title={props.available ? '' : 'Only works in the desktop app'}>
          {on ? 'Turn off in-game overlay' : 'Turn on in-game overlay'}
        </button>
        <label className="inline">Tab
          <select value={props.tabChoice} onChange={(e) => props.setTabChoice(e.target.value as 'auto' | TabKey)}>
            <option value="auto">Find it from what I copy</option>
            {TAB_KEYS.map((t) => <option key={t} value={t}>{TAB_INFO[t].label}</option>)}
          </select>
        </label>
        <label className="inline check" title="Hide the tags once the mouse leaves the stash, like Stash-Ninja. Ctrl+C on a stash item shows them again.">
          <input type="checkbox" checked={props.autoHide} onChange={(e) => props.setAutoHide(e.target.checked)} /> Hide when the mouse leaves the stash
        </label>
        {on && (props.visible
          ? <button className="ghost" onClick={props.hideNow}>Hide tags</button>
          : <button className="ghost" onClick={props.showNow}>Show tags now</button>)}
        <button className="ghost" onClick={() => props.setCalibrating(!calibrating)} disabled={!on}>{calibrating ? 'Done lining up' : 'Line up with the game'}</button>
      </div>
      <div className="muted" style={{ marginTop: 6 }}>
        {on
          ? props.currentTab
            ? `${TAB_INFO[props.currentTab].label} tab ${props.visible ? 'shown' : 'hidden'}. Open a currency, omen, essence, rune or other fixed tab in game, hover any item and press Ctrl+C to show its prices.`
            : 'Open a currency, omen, essence, rune or other fixed stash tab in game, hover any item and press Ctrl+C. Price tags appear on every slot.'
          : 'Puts a price tag on every slot of the fixed stash tabs, like Stash-Ninja. Needs the game in Windowed Fullscreen on the screen it covers.'}
      </div>
      {on && calibrating && (
        <div className="calib">
          <div className="muted">Each dashed box should sit on one slot of the {TAB_INFO[gapTab].label} tab. Move the whole grid, then fix the spacing.</div>
          <div className="capture-bar">
            {step('Left/right', calib.dx, (v) => nudge({ dx: v }), 'Moves every tag sideways, in screen pixels')}
            {step('Up/down', calib.dy, (v) => nudge({ dy: v }), 'Moves every tag up or down, in screen pixels')}
            {step(`Spacing (${TAB_INFO[gapTab].label})`, gap, (v) => nudge({ gaps: { ...calib.gaps, [gapTab]: Math.max(0, v) } }), 'Gap between neighbouring slots for this tab, in pixels at 1440p')}
            <label className="inline check" title="Tabs inside a stash folder sit a little lower">
              <input type="checkbox" checked={calib.inFolder} onChange={(e) => nudge({ inFolder: e.target.checked })} /> Tab is in a stash folder
            </label>
            <button className="ghost small" onClick={() => props.setCalib(DEFAULT_CALIBRATION)}>Reset</button>
          </div>
        </div>
      )}
    </section>
  );
}
