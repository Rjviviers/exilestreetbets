import tabsJson from '../data/stashTabs.json';

/**
 * Slot positions of PoE2's fixed-layout stash tabs (currency, omens, essences, ...), from Exile-UI's Stash-Ninja
 * (MIT, see THIRD_PARTY_NOTICES.md). Each entry is [x, y, name, poe.ninja id] in pixels of a 1440-pixel-high game
 * window, measured from its top-left corner. A 0 means "follow the previous slot": x 0 = one box plus the tab's gap
 * to the right, y 0 = same row. Entries with no id are sub-tab buttons; they only move the cursor.
 */
type RawEntry = [number, number, string, string?];
const RAW = tabsJson as unknown as Record<string, RawEntry[]>;

export type TabKey = keyof typeof TAB_INFO;

/** Boxes per screen height (slot size = height / boxes) and default gap between chained slots, as a share of height. */
export const TAB_INFO = {
  currency1: { label: 'Currency', boxes: 20, gap: 1 / 160 },
  ritual: { label: 'Omens (Ritual)', boxes: 20, gap: 1 / 160 },
  essences: { label: 'Essences', boxes: 24, gap: 1 / 120 },
  runes1: { label: 'Runes 1', boxes: 20, gap: 1 / 180 },
  runes2: { label: 'Runes 2', boxes: 20, gap: 1 / 80 },
  soulcores: { label: 'Soul cores', boxes: 20, gap: 1 / 80 },
  idols: { label: 'Idols', boxes: 20, gap: 1 / 80 },
  abyss: { label: 'Abyss', boxes: 20, gap: 1 / 90 },
  breach: { label: 'Breach', boxes: 20, gap: 1 / 80 },
  delirium: { label: 'Delirium', boxes: 20, gap: 7 / 480 },
  expedition: { label: 'Expedition', boxes: 20, gap: 1 / 80 },
  fragments: { label: 'Fragments', boxes: 20, gap: 1 / 80 },
} as const;

export const TAB_KEYS = Object.keys(TAB_INFO).filter((k) => RAW[k]) as TabKey[];

/** User adjustments so tags line up with their game. */
export interface OverlayCalibration {
  /** Shift of the whole overlay, in screen pixels. */
  dx: number;
  dy: number;
  /** The tab sits in a stash folder, which moves the grid down (47 px at 1440p). */
  inFolder: boolean;
  /** Per-tab gap override, in pixels at 1440p. */
  gaps: Partial<Record<TabKey, number>>;
}

export const DEFAULT_CALIBRATION: OverlayCalibration = { dx: 0, dy: 0, inFolder: false, gaps: {} };

export interface Slot {
  id: string;
  name: string;
  /** Top-left corner and size of the slot, in pixels of the game window. */
  x: number;
  y: number;
  size: number;
}

/** Default gap for a tab, in pixels at 1440p (what calibration shows and edits). */
export const defaultGap1440 = (tab: TabKey) => Math.round(1440 * TAB_INFO[tab].gap);

/** Where every slot of a tab sits in a game window `h` pixels high. */
export function layoutTab(tab: TabKey, h: number, calib: OverlayCalibration = DEFAULT_CALIBRATION): Slot[] {
  const info = TAB_INFO[tab];
  const raw = RAW[tab] ?? [];
  const k = h / 1440;
  const box = h / info.boxes;
  const gap = (calib.gaps[tab] ?? defaultGap1440(tab)) * k;
  const folder = calib.inFolder ? 47 : 0;
  const out: Slot[] = [];
  let x = 0, y = 0;
  for (const [rx, ry, name, id] of raw) {
    x = rx ? rx * k : x + box + gap;
    y = ry ? (ry + folder) * k : y;
    if (id) out.push({ id, name, x: x + calib.dx, y: y + calib.dy, size: box });
  }
  return out;
}

/** Width of the stash panel in a window `h` high (Stash-Ninja's overlay width). The mouse leaving it hides the overlay. */
export const stashPanelWidth = (h: number) => Math.floor((h * 37) / 60);

/** Which fixed tab holds an item, by poe.ninja id or by name. Sub-tab sets (runes) return the first match. */
export function findTab(idOrName: string): TabKey | undefined {
  const q = idOrName.toLowerCase();
  for (const tab of TAB_KEYS) if (RAW[tab].some((e) => e[3] && (e[3] === q || e[2].toLowerCase() === q))) return tab;
  return undefined;
}
