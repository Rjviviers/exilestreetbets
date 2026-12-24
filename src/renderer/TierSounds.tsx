import { useEffect, useMemo, useRef, useState } from 'react';
import { applySounds, MAX_VOLUME, TIERS, type TierKey, type TierSound } from '../engine/lootfilter';
import { savePref } from './format';
import { errorText, loadSounds } from './lootfilterStore';
import type { SoundFile } from './global';

const splitLabel = (label: string) => {
  const cut = Math.max(label.lastIndexOf('/'), label.lastIndexOf('\\'));
  return { folder: label.slice(0, Math.max(cut, 0)), name: label.slice(cut + 1).replace(/\.\w+$/, '') };
};

/** Plays one sound file at a time. `playing` is the key of the button that started it. */
function usePlayer() {
  const [playing, setPlaying] = useState<string | null>(null);
  const [error, setError] = useState('');
  const stopRef = useRef<() => void>(() => {});
  const request = useRef(0);
  const stop = () => { request.current++; stopRef.current(); };
  useEffect(() => stop, []);

  /** Start the sound, or stop it if this button is already playing it. */
  async function toggle(key: string, file: string, volume: number) {
    const wasPlaying = playing === key;
    stop();
    setError('');
    if (wasPlaying) return;
    const mine = request.current;
    try {
      const bytes = await window.exchange!.readSound(file);
      if (mine !== request.current) return; // another sound was clicked while this one loaded
      const url = URL.createObjectURL(new Blob([bytes]));
      const audio = new Audio(url);
      audio.volume = Math.min(1, volume / MAX_VOLUME);
      const end = () => { audio.pause(); URL.revokeObjectURL(url); stopRef.current = () => {}; setPlaying(null); };
      stopRef.current = end;
      audio.onended = end;
      setPlaying(key);
      await audio.play();
    } catch (e) {
      if (mine !== request.current) return;
      stopRef.current();
      setError(`Can't play ${file}: ${errorText(e)}`);
    }
  }
  return { playing, error, setError, toggle, stop };
}

function SoundPicker({ tier, files, current, onPick, onClose }: {
  tier: TierKey;
  files: SoundFile[];
  current?: TierSound;
  onPick: (file: string | null) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState('');
  const { playing, error, toggle } = usePlayer();
  const T = tier.toUpperCase();

  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);

  const folders = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = new Map<string, { file: string; name: string }[]>();
    for (const f of files) {
      if (!f.label.toLowerCase().includes(q)) continue;
      const { folder, name } = splitLabel(f.label);
      out.set(folder, [...(out.get(folder) ?? []), { file: f.file, name }]);
    }
    return [...out].sort(([a], [b]) => a.localeCompare(b)); // the filter folder itself ('') comes first
  }, [files, query]);

  return (
    <dialog ref={ref} className="sp" aria-labelledby="sp-title" onClose={onClose} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="sp-body">
        <div className="sp-head">
          <h3 id="sp-title">Sound for tier {T}</h3>
          <input autoFocus aria-label="Find a sound" placeholder="Find a sound" value={query} onChange={(e) => setQuery(e.target.value)} />
          <button className="ghost" onClick={() => onPick(null)} disabled={!current}>Use the filter's own sound</button>
          <button className="ghost" onClick={onClose}>Close</button>
        </div>
        <div className="muted">Click a sound to hear it.</div>
        {error && <div className="warn-line">{error}</div>}
        <div className="sp-list">
          {folders.length === 0 && <div className="empty">{files.length ? 'No sounds match.' : 'No sound files in your filter folder yet.'}</div>}
          {folders.map(([folder, sounds]) => (
            <section key={folder}>
              <h4>{folder || 'Filter folder'}</h4>
              <div className="sp-grid">
                {sounds.map((s) => {
                  const chosen = current?.file === s.file;
                  return (
                    <div key={s.file} className={`sp-card${chosen ? ' chosen' : ''}${playing === s.file ? ' playing' : ''}`}>
                      <button className="sp-play" title={s.name} aria-label={`${playing === s.file ? 'Stop' : 'Play'} ${s.name}`} onClick={() => toggle(s.file, s.file, current?.volume ?? MAX_VOLUME)}>
                        <span className="sp-mark" aria-hidden="true">{playing === s.file ? '■' : '▶'}</span><span className="sp-name">{s.name}</span>
                      </button>
                      <button className="sp-use" disabled={chosen} aria-label={`Use ${s.name} for tier ${T}`} onClick={() => onPick(s.file)}>{chosen ? `Tier ${T} uses this` : `Use for tier ${T}`}</button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}

/** Pick a sound file from the filter folder for each tier. Saved right away, written to the filter on the next update. */
export function TierSoundsPanel({ text }: { text: string | null }) {
  const [files, setFiles] = useState<SoundFile[] | null>(null);
  const [sounds, setSounds] = useState(loadSounds);
  const [picking, setPicking] = useState<TierKey | null>(null);
  const { playing, error, setError, toggle, stop } = usePlayer();

  useEffect(() => savePref('filter-sounds', sounds), [sounds]);

  async function list() {
    try {
      setFiles(await window.exchange!.listSounds());
    } catch (e) {
      setError(errorText(e));
    }
  }
  // Look again when the user comes back from adding files to the folder.
  useEffect(() => {
    void list();
    const again = () => void list();
    window.addEventListener('focus', again);
    return () => window.removeEventListener('focus', again);
  }, []);

  /** Tiers that show at least one item in this filter; strict filters hide the low ones. */
  const shown = useMemo(
    () => new Set(TIERS.filter((t) => text !== null && applySounds(text, { [t]: { file: 'x', volume: 0 } }).blocks > 0)),
    [text],
  );

  const set = (t: TierKey, s: TierSound | undefined) => {
    const next = { ...sounds };
    if (s) next[t] = s;
    else delete next[t];
    setSounds(next);
  };

  return (
    <section className="panel lf-sounds">
      <h3>Tier sounds</h3>
      <div className="muted">
        Uses mp3, wav and ogg files from your filter folder and its subfolders. One sound covers a tier in every price list. Press Update my filter to save your choices.
        {' '}<button className="link" onClick={() => window.exchange!.openSoundFolder().catch((e) => setError(errorText(e)))}>Open the folder</button>
      </div>
      {files?.length === 0 && <div className="warn-line">No sound files in your filter folder yet. Open the folder and copy some in.</div>}
      {error && <div className="warn-line">{error}</div>}
      <table>
        <tbody>
          {TIERS.map((t) => {
            const s = sounds[t];
            const T = t.toUpperCase();
            const label = s && files?.find((f) => f.file === s.file)?.label;
            const missing = Boolean(s && files && !label);
            return (
              <tr key={t}>
                <td><strong>{T}</strong></td>
                <td className={`lf-sound-name${s ? '' : ' muted'}`}>{s ? splitLabel(label ?? s.file).name : "Filter's own sound"}{missing && <span className="down"> (file missing)</span>}</td>
                <td><button className="ghost small" aria-label={`Choose sound for tier ${T}`} disabled={!files} onClick={() => { stop(); setPicking(t); }}>{s ? 'Change' : 'Choose sound'}</button></td>
                <td>{s && <button className="ghost small" aria-label={`${playing === t ? 'Stop' : 'Play'} tier ${T}`} disabled={missing} onClick={() => toggle(t, s.file, s.volume)}>{playing === t ? 'Stop' : 'Play'}</button>}</td>
                <td>
                  {s && <>
                    <input type="range" aria-label={`Volume for tier ${T}`} min={0} max={MAX_VOLUME} step={10} value={s.volume} onChange={(e) => set(t, { ...s, volume: Number(e.target.value) })} />
                    <span className="lf-vol">{Math.round((s.volume / MAX_VOLUME) * 100)}%</span>
                  </>}
                </td>
                <td className="muted">{text !== null && !shown.has(t) && 'Your filter shows nothing in this tier'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {picking && files && (
        <SoundPicker
          key={picking} tier={picking} files={files} current={sounds[picking]} onClose={() => setPicking(null)}
          onPick={(file) => { set(picking, file ? { file, volume: sounds[picking]?.volume ?? MAX_VOLUME } : undefined); setPicking(null); }}
        />
      )}
    </section>
  );
}
