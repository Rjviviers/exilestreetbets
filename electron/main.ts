import { app, BrowserWindow, clipboard, ipcMain, screen, shell } from 'electron';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { NINJA_CATEGORIES, NINJA_LEAGUES, ninjaUrl, type NinjaOverview } from '../src/data/ninja';
import { scoutPairsUrl, type ScoutPair } from '../src/data/scout';
import { buildSnapshot } from '../src/data/market';
import type { MarketSnapshot } from '../src/engine/types';
import { registerLootFilter } from './lootfilter';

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

let mainWin: BrowserWindow | null = null;

function loadRenderer(win: BrowserWindow, hash = '') {
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl + (hash ? `#${hash}` : ''));
  else win.loadFile(path.join(__dirname, '..', '..', 'dist', 'index.html'), hash ? { hash } : undefined);
}

function createWindow() {
  const win = (mainWin = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#0f0d0b',
    title: 'ExileStreetBets',
    autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  }));
  win.on('closed', () => {
    mainWin = null;
    overlay?.destroy();
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) shell.openExternal(url);
    return { action: 'deny' };
  });
  loadRenderer(win);
}

// In-game overlay (Stash-Ninja style): a transparent, click-through, always-on-top window covering the display the
// game is on. It only draws price tags; it never sends input to the game.
let overlay: BrowserWindow | null = null;
let overlayReady: Promise<void> | null = null;
let overlayState: unknown = null;
let overlayTimer: NodeJS.Timeout | null = null;
let overlayAutoHide = true;

function stopOverlayWatch() {
  if (overlayTimer) clearInterval(overlayTimer);
  overlayTimer = null;
}

function hideOverlay(notify: boolean) {
  stopOverlayWatch();
  if (overlay && !overlay.isDestroyed() && overlay.isVisible()) overlay.hide();
  if (notify) mainWin?.webContents.send('overlay:action', { type: 'hidden' });
}

function ensureOverlay(): BrowserWindow {
  if (overlay && !overlay.isDestroyed()) return overlay;
  const win = (overlay = new BrowserWindow({
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    resizable: false,
    movable: false,
    focusable: false,
    skipTaskbar: true,
    hasShadow: false,
    fullscreenable: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  }));
  win.setAlwaysOnTop(true, 'screen-saver');
  win.setIgnoreMouseEvents(true, { forward: true });
  win.on('closed', () => { overlay = null; overlayReady = null; stopOverlayWatch(); });
  overlayReady = new Promise((r) => win.webContents.once('did-finish-load', () => r()));
  loadRenderer(win, 'overlay');
  return win;
}

async function showOverlay(state: { autoHide?: boolean } & Record<string, unknown>) {
  overlayState = state;
  overlayAutoHide = state.autoHide !== false;
  const win = ensureOverlay();
  await overlayReady;
  if (win.isDestroyed()) return;
  if (!win.isVisible()) {
    // Cover the display the mouse is on: that's where the game is when the user pressed Ctrl+C in it.
    const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
    win.setBounds(display.bounds);
    win.showInactive(); // never take focus from the game
  }
  win.webContents.send('overlay:state', state);
  stopOverlayWatch();
  if (!overlayAutoHide) return;
  // Like Stash-Ninja: hide once the mouse has left the stash panel for a moment.
  let outside = 0;
  overlayTimer = setInterval(() => {
    if (!win.isVisible()) return stopOverlayWatch();
    const b = win.getBounds();
    const p = screen.getCursorScreenPoint();
    const panel = Math.floor((b.height * 37) / 60);
    const away = p.x < b.x || p.x > b.x + panel + 20 || p.y < b.y || p.y > b.y + b.height;
    outside = away ? outside + 1 : 0;
    if (outside >= 6) hideOverlay(true);
  }, 200);
}

ipcMain.handle('overlay:show', (_e, state) => showOverlay(state ?? {}));
ipcMain.handle('overlay:hide', () => hideOverlay(false));
ipcMain.handle('overlay:get', () => overlayState);
ipcMain.handle('overlay:mouse', (e, interactive: boolean) => {
  if (overlay && e.sender === overlay.webContents) overlay.setIgnoreMouseEvents(!interactive, { forward: true });
});
ipcMain.handle('overlay:action', (e, action: { type: string }) => {
  if (!overlay || e.sender !== overlay.webContents) return;
  if (action?.type === 'close') return hideOverlay(true);
  mainWin?.webContents.send('overlay:action', action);
});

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
registerLootFilter(() => mainWin);

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
