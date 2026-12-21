import type { MarketSnapshot } from '../engine/types';
import type { OverlayAction, OverlayState } from './overlayTypes';

declare global {
  interface Window {
    exchange?: {
      loadMarket(league: string, force?: boolean): Promise<MarketSnapshot & { cached?: boolean; errors?: string[] }>;
      listLeagues(): Promise<string[]>;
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
export {};
