import { useEffect, useState } from 'react';
import { layoutTab, stashPanelWidth } from '../engine/overlay';
import type { OverlayState } from './overlayTypes';

/**
 * The in-game overlay window: transparent and click-through, covering the game's display. Draws a price tag on each
 * slot of the open fixed stash tab, plus a small clickable panel under the stash (filters and close).
 */
export function Overlay() {
  const [state, setState] = useState<OverlayState | null>(null);
  const [h, setH] = useState(window.innerHeight);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('overlay-mode');
    const api = window.exchange;
    void api?.getOverlayState().then((s) => s && setState(s));
    const off = api?.onOverlayState((s) => setState(s));
    const onResize = () => setH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => { off?.(); window.removeEventListener('resize', onResize); };
  }, []);

  if (!state) return null;
  const api = window.exchange;
  // The window ignores the mouse except over the panel, so clicks reach the game everywhere else.
  const interactive = (on: boolean) => () => void api?.overlayMouse(on);
  const slots = layoutTab(state.tab, h, state.calib);
  const panelW = stashPanelWidth(h);
  const hovered = hover ? slots.find((s) => s.id === hover) : undefined;
  const tag = hover ? state.tags[hover] : undefined;
  const fontSize = Math.max(10, Math.round(h / 80));

  return (
    <div className="ov" style={{ fontSize }}>
      {slots.map((s, i) => {
        const t = state.tags[s.id];
        if (state.calibrating) {
          return (
            <div key={s.id} className="ov-slot cal" style={{ left: s.x, top: s.y, width: s.size, height: s.size }}>
              <span className="ov-num">{i + 1}</span>
            </div>
          );
        }
        if (!t || !t.hit) return null;
        return (
          <div key={s.id} className={`ov-slot ${t.held ? 'held' : ''}`} style={{ left: s.x, top: s.y, width: s.size, height: s.size }}
            onMouseEnter={() => setHover(s.id)} onMouseLeave={() => setHover((v) => (v === s.id ? null : v))}>
            <span className="ov-tag">{t.label}</span>
          </div>
        );
      })}

      {hovered && tag && (
        <div className="ov-card" style={{ left: hovered.x + hovered.size / 2, top: hovered.y - 6 }}>
          <b>{tag.name}</b>
          <div>{tag.each} each</div>
          {tag.week && <div className={tag.weekUp ? 'up' : 'down'}>{tag.week} this week</div>}
          {tag.held ? <div>You have {tag.held.toLocaleString()} · {tag.heldValue}</div> : null}
        </div>
      )}

      <div className="ov-panel" style={{ top: Math.round(h * 0.8), left: state.calib.dx, width: panelW }}
        onMouseEnter={interactive(true)} onMouseLeave={interactive(false)}>
        <span className="ov-title">{state.calibrating ? 'Lining up: ' : ''}{state.tabLabel}</span>
        <button className={state.active < 0 ? 'on' : ''} onClick={() => void api?.overlayAction({ type: 'profile', index: -1 })}>All</button>
        {state.profiles.map((p, i) => (
          <button key={i} className={state.active === i ? 'on' : ''} disabled={p === 'off'}
            onClick={() => void api?.overlayAction({ type: 'profile', index: state.active === i ? -1 : i })} title={p}>
            {i + 1}
          </button>
        ))}
        <span className="ov-filter">{state.active >= 0 ? state.profiles[state.active] : 'all prices'}</span>
        <button className="ov-close" onClick={() => void api?.overlayAction({ type: 'close' })} title="Hide overlay">×</button>
      </div>
    </div>
  );
}
