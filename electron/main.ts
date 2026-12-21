import { app, BrowserWindow, clipboard, ipcMain, shell } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { NINJA_CATEGORIES, NINJA_LEAGUES, ninjaUrl, type NinjaOverview } from '../src/data/ninja';
import { scoutPairsUrl, type ScoutPair } from '../src/data/scout';
import { buildSnapshot } from '../src/data/market';
import type { MarketSnapshot } from '../src/engine/types';

// poe.ninja and poe2scout ask for an identifiable User-Agent. Add a contact before publishing builds.
const USER_AGENT = 'ExileStreetBets/0.1 (PoE2 exchange calculator; github.com/Rjviviers/exilestreetbets)';
const CACHE_MINUTES = 30;
const REQUEST_GAP_MS = 1200; // be gentle with poe.ninja

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cacheFile = (league: string) => path.join(app.getPath('userData'), `market-${league.replace(/[^a-z0-9]+/gi, '_')}.json`);

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return (await res.json()) as T;
}

async function loadMarket(league: string, force: boolean): Promise<MarketSnapshot & { cached?: boolean; errors?: string[] }> {
  const file = cacheFile(league);
  if (!force) {
    try {
      const cached = JSON.parse(await fs.readFile(file, 'utf8')) as MarketSnapshot;
      // caches from before price history was kept are refetched once
      const hasHistory = cached.items?.some((i) => i.history?.length);
      if (hasHistory && Date.now() - cached.fetchedAt < CACHE_MINUTES * 60_000) return { ...cached, cached: true };
    } catch { /* no cache yet */ }
  }
  const overviews: { category: string; data: NinjaOverview }[] = [];
  const errors: string[] = [];
  for (const category of NINJA_CATEGORIES) {
    try {
      const data = await getJson<NinjaOverview>(ninjaUrl(league, category));
      if (data?.lines?.length) overviews.push({ category, data });
    } catch (e) {
      errors.push(`${category}: ${(e as Error).message}`);
    }
    await sleep(REQUEST_GAP_MS);
  }
  if (!overviews.length) throw new Error(`No price data for league "${league}". ${errors[0] ?? ''}`);
  let scout: ScoutPair[] | null = null;
  try {
    scout = await getJson<ScoutPair[]>(scoutPairsUrl(league));
  } catch (e) {
    errors.push(`poe2scout pairs: ${(e as Error).message} (using poe.ninja's single best pair per item instead)`);
  }
  const snapshot = buildSnapshot(league, overviews, scout);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(snapshot));
  return { ...snapshot, errors };
}

/** League names poe.ninja tracks for PoE2; the first one is the current challenge league. */
async function listLeagues(): Promise<string[]> {
  try {
    const data = await getJson<{ name?: string; id?: string }[]>(NINJA_LEAGUES);
    return (data ?? []).map((l) => l?.name ?? l?.id ?? '').filter(Boolean);
  } catch {
    return [];
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0f0d0b',
    title: 'ExileStreetBets',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'));
}

// Ctrl+C capture: while on, poll the clipboard and pass new text to the window. The app only reads what the
// user copied in game; it never sends keys or moves the mouse (that would break GGG's one-action rule).
let clipTimer: NodeJS.Timeout | null = null;
let lastClip = '';
function watchClipboard(win: BrowserWindow, on: boolean) {
  if (clipTimer) clearInterval(clipTimer);
  clipTimer = null;
  if (!on) return;
  let busy = true;
  // Don't import whatever was already on the clipboard. readText is async in this Electron version.
  void Promise.resolve(clipboard.readText()).then((t) => { lastClip = t; busy = false; });
  const timer = setInterval(async () => {
    if (win.isDestroyed()) return watchClipboard(win, false);
    if (busy || clipTimer !== timer) return;
    busy = true;
    try {
      const text = await clipboard.readText();
      if (text !== lastClip && clipTimer === timer) {
        lastClip = text;
        win.webContents.send('clipboard:text', text);
      }
    } finally {
      busy = false;
    }
  }, 250);
  clipTimer = timer;
}

ipcMain.handle('clipboard:watch', (e, on: boolean) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  if (win) watchClipboard(win, Boolean(on));
});
ipcMain.handle('window:pin', (e, on: boolean) => {
  // 'screen-saver' level keeps the window above a borderless-windowed game on Windows.
  BrowserWindow.fromWebContents(e.sender)?.setAlwaysOnTop(Boolean(on), 'screen-saver');
});
ipcMain.handle('market:load', (_e, league: string, force: boolean) => loadMarket(String(league), Boolean(force)));
ipcMain.handle('leagues:list', () => listLeagues());

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
