import { app, dialog, ipcMain, shell, type BrowserWindow } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { isPricedFilter, usableSoundName } from '../src/engine/lootfilter';

/*
 * Loot filter files. The filter you pick is only ever read. The result goes to its own file,
 * "<name> (live prices).filter", and that file is only overwritten if this app wrote it.
 */

export interface FilterFile { path: string; name: string; modified: number; online: boolean; strictness?: string }

const SUFFIX = ' (live prices)';
const MAX_BYTES = 10_000_000;
const gameDir = () => path.join(app.getPath('documents'), 'My Games', 'Path of Exile 2');
// Filters followed on pathofexile.com are downloaded here, without a readable file name.
const onlineDir = () => path.join(gameDir(), 'OnlineFilters');
const isOnline = (file: string) => {
  const rel = path.relative(onlineDir(), file);
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel);
};
const exists = (p: string) => fs.stat(p).then(() => true, () => false);

async function readFilter(file: string): Promise<string> {
  if (!/\.filter$/i.test(file) && !isOnline(file)) throw new Error('That is not a .filter file.');
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile()) throw new Error(`Can't find ${file}. Pick the filter again.`);
  if (stat.size > MAX_BYTES) throw new Error('That file is too big to be a loot filter.');
  try {
    // ignoreBOM keeps a byte order mark in the text, so it is written back too.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await fs.readFile(file));
  } catch {
    throw new Error("That file isn't saved as UTF-8 text, so it can't be updated safely.");
  }
}

const displayName = (file: string, text: string) =>
  (isOnline(file) && /^#\s*name:\s*(.+?)\s*$/im.exec(text.slice(0, 2000))?.[1]) || path.basename(file).replace(/\.filter$/i, '');

async function describe(file: string): Promise<FilterFile | null> {
  try {
    const text = await readFilter(file);
    if (!text.trim() || isPricedFilter(text)) return null; // our own output is never a source
    const strictness = /^#\s*TYPE:\s*(.+?)\s*$/im.exec(text.slice(0, 4000))?.[1];
    return { path: file, name: displayName(file, text), modified: (await fs.stat(file)).mtimeMs, online: isOnline(file), strictness };
  } catch {
    return null;
  }
}

async function listFilters(): Promise<{ folder: string; found: boolean; files: FilterFile[] }> {
  const local = (await fs.readdir(gameDir()).catch(() => [])).filter((f) => /\.filter$/i.test(f)).map((f) => path.join(gameDir(), f));
  const online: string[] = [];
  for (const e of await fs.readdir(onlineDir(), { withFileTypes: true }).catch(() => [])) {
    const p = path.join(onlineDir(), e.name);
    if (e.isFile()) online.push(p);
    else if (e.isDirectory()) for (const f of await fs.readdir(p).catch(() => [])) online.push(path.join(p, f));
  }
  const files = (await Promise.all([...local, ...online].map(describe))).filter((f): f is FilterFile => f !== null);
  // Followed filters can share a name. Their id keeps both the list and the saved files apart.
  const uses = new Map<string, number>();
  for (const f of files) uses.set(f.name.toLowerCase(), (uses.get(f.name.toLowerCase()) ?? 0) + 1);
  for (const f of files) if (f.online && uses.get(f.name.toLowerCase())! > 1) f.name = `${f.name} [${path.basename(f.path)}]`;
  return { folder: gameDir(), found: await exists(gameDir()), files: files.sort((a, b) => b.modified - a.modified) };
}

async function saveFilter(source: string, text: string): Promise<{ path: string; name: string }> {
  if (!isPricedFilter(text)) throw new Error('Refusing to write a filter without the app header.');
  const original = await readFilter(source);
  const listed = (await listFilters()).files.find((f) => f.path === source)?.name;
  const base = (listed ?? displayName(source, original)).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim();
  // The game only lists filters in its own folder.
  const dir = (await exists(gameDir())) ? gameDir() : path.dirname(source);
  const target = path.join(dir, `${base}${SUFFIX}.filter`);
  if (await exists(target)) {
    const old = await readFilter(target).catch(() => '');
    if (!isPricedFilter(old)) throw new Error(`"${path.basename(target)}" already exists and wasn't made by this app. Rename or move it first.`);
  }
  const tmp = `${target}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  await fs.rename(tmp, target); // the game never sees a half-written file
  return { path: target, name: `${base}${SUFFIX}` };
}

export interface SoundFile { file: string; label: string }

const SOUND = /\.(mp3|wav|ogg)$/i;
const SOUND_DEPTH = 3;

/** Sound files in the filter folder and its subfolders. Ones in subfolders are named by full path. */
async function listSounds(dir = gameDir(), depth = 0): Promise<SoundFile[]> {
  const out: SoundFile[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory() && depth < SOUND_DEPTH) out.push(...await listSounds(p, depth + 1));
    else if (e.isFile() && SOUND.test(e.name)) {
      const file = depth ? p : e.name;
      if (usableSoundName(file)) out.push({ file, label: path.relative(gameDir(), p) });
    }
  }
  return depth ? out : out.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** Bytes of one of the listed sounds, for the play button. Anything else on the disk is off limits. */
async function readSound(file: string): Promise<Uint8Array> {
  if (!(await listSounds()).some((s) => s.file === file)) throw new Error(`Can't find ${file} in the filter folder.`);
  const p = path.resolve(gameDir(), file);
  if ((await fs.stat(p)).size > MAX_BYTES * 2) throw new Error('That sound file is too big to play here.');
  return fs.readFile(p);
}

export function registerLootFilter(window: () => BrowserWindow | null) {
  ipcMain.handle('filter:list', () => listFilters());
  ipcMain.handle('filter:read', (_e, file: string) => readFilter(String(file)));
  ipcMain.handle('filter:modified', async (_e, file: string) => {
    if (!/\.filter$/i.test(String(file)) && !isOnline(String(file))) return null;
    return fs.stat(String(file)).then((s) => s.mtimeMs, () => null);
  });
  ipcMain.handle('filter:save', (_e, source: string, text: string) => saveFilter(String(source), String(text)));
  ipcMain.handle('sound:list', () => listSounds());
  ipcMain.handle('sound:read', (_e, file: string) => readSound(String(file)));
  ipcMain.handle('sound:folder', async () => {
    const err = await shell.openPath(gameDir());
    if (err) throw new Error(`Can't open ${gameDir()}.`);
  });
  ipcMain.handle('filter:pick', async () => {
    const opts: Electron.OpenDialogOptions = {
      title: 'Choose your loot filter', properties: ['openFile'], filters: [{ name: 'Item filters', extensions: ['filter'] }],
      defaultPath: (await exists(gameDir())) ? gameDir() : app.getPath('downloads'),
    };
    const win = window();
    const r = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    if (r.canceled || !r.filePaths[0]) return null;
    const text = await readFilter(r.filePaths[0]);
    if (isPricedFilter(text)) throw new Error('That file was made by this app. Pick the original filter instead.');
    return describe(r.filePaths[0]);
  });
}
