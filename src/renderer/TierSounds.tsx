import { useEffect, useMemo, useRef, useState } from 'react';
import { applySounds, MAX_VOLUME, TIERS, type TierKey, type TierSound } from '../engine/lootfilter';
import { savePref } from './format';
import { errorText, loadSounds } from './lootfilterStore';
import type { SoundFile } from './global';

/** Pick a sound file from the filter folder for each tier. Saved right away, written to the filter on the next update. */
export function TierSoundsPanel({ text }: { text: string | null }) {
  const [files, setFiles] = useState<SoundFile[] | null>(null);
  const [sounds, setSounds] = useState(loadSounds);
  const [error, setError] = useState('');
  const [playing, setPlaying] = useState<TierKey | null>(null);
  const stopRef = useRef<() => void>(() => {});

  useEffect(() => savePref('filter-sounds', sounds), [sounds]);
  useEffect(() => () => stopRef.current(), []);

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

  async function play(t: TierKey) {
    const s = sounds[t];
    const wasPlaying = playing === t;
    stopRef.current();
    if (!s || wasPlaying) return;
    setError('');
    let url = '';
    try {
      url = URL.createObjectURL(new Blob([await window.exchange!.readSound(s.file)]));
      const audio = new Audio(url);
      audio.volume = Math.min(1, s.volume / MAX_VOLUME);
      const stop = () => { audio.pause(); URL.revokeObjectURL(url); stopRef.current = () => {}; setPlaying(null); };
      stopRef.current();
      stopRef.current = stop;
      audio.onended = stop;
      setPlaying(t);
      await audio.play();
    } catch (e) {
      if ((e as Error).name === 'AbortError') return; // stopped before it started
      stopRef.current();
      setError(`Can't play ${s.file}: ${errorText(e)}`);
    }
  }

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
            const missing = s && files && !files.some((f) => f.file === s.file);
            return (
              <tr key={t}>
                <td><strong>{t.toUpperCase()}</strong></td>
                <td>
                  <select aria-label={`Sound for tier ${t.toUpperCase()}`} value={s?.file ?? ''} onChange={(e) => { stopRef.current(); set(t, e.target.value ? { file: e.target.value, volume: s?.volume ?? MAX_VOLUME } : undefined); }}>
                    <option value="">Filter's own sound</option>
                    {missing && <option value={s.file}>{s.file} (missing)</option>}
                    {files?.map((f) => <option key={f.file} value={f.file}>{f.label}</option>)}
                  </select>
                </td>
                <td>
                  {s && <>
                    <input type="range" aria-label={`Volume for tier ${t.toUpperCase()}`} min={0} max={MAX_VOLUME} step={10} value={s.volume} onChange={(e) => set(t, { ...s, volume: Number(e.target.value) })} />
                    <span className="lf-vol">{Math.round((s.volume / MAX_VOLUME) * 100)}%</span>
                  </>}
                </td>
                <td>{s && <button className="ghost small" disabled={!!missing} onClick={() => play(t)}>{playing === t ? 'Stop' : 'Play'}</button>}</td>
                <td className="muted">{text !== null && !shown.has(t) && 'Your filter shows nothing in this tier'}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}
