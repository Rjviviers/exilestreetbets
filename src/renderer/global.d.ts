import type { MarketSnapshot } from '../engine/types';
import type { OverlayAction, OverlayState } from './overlayTypes';

/** A loot filter found on this computer. */
export interface FilterFile { path: string; name: string; modified: number; online: boolean; strictness?: string }
/** A sound file in the filter folder: how the filter names it, and its place in that folder. */
export interface SoundFile { file: string; label: string }

declare global {
  interface Window {
    exchange?: {
      loadMarket(league: string, force?: boolean): Promise<MarketSnapshot & { cached?: boolean; errors?: string[] }>;
      listLeagues(): Promise<string[]>;
      listFilters(): Promise<{ folder: string; found: boolean; files: FilterFile[] }>;
      /** Open a file dialog; null when cancelled. */
      pickFilter(): Promise<FilterFile | null>;
      readFilter(path: string): Promise<string>;
      /** File time of a filter in ms, null when it is gone. */
      filterModified(path: string): Promise<number | null>;
      /** Write the live-price copy of `source`. The original is never changed. */
      saveFilter(source: string, text: string): Promise<{ path: string; name: string }>;
      listSounds(): Promise<SoundFile[]>;
      readSound(file: string): Promise<Uint8Array<ArrayBuffer>>;
      openSoundFolder(): Promise<void>;
      watchClipboard(on: boolean): Promise<void>;
      /** Subscribe to clipboard changes while watching; returns an unsubscribe function. */
      onClipboard(cb: (text: string) => void): () => void;
      pinWindow(on: boolean): Promise<void>;
      showOverlay(state: OverlayState): Promise<void>;
      hideOverlay(): Promise<void>;
      getOverlayState(): Promise<OverlayState | null>;
      overlayMouse(interactive: boolean): Promise<void>;
      overlayAction(action: OverlayAction): Promise<void>;
      onOverlayState(cb: (state: OverlayState) => void): () => void;
      onOverlayAction(cb: (action: OverlayAction) => void): () => void;
    };
  }
}
