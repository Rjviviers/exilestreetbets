import type { MarketSnapshot } from '../engine/types';

declare global {
  interface Window {
    exchange?: {
      loadMarket(league: string, force?: boolean): Promise<MarketSnapshot & { cached?: boolean; errors?: string[] }>;
      listLeagues(): Promise<string[]>;
      watchClipboard(on: boolean): Promise<void>;
      /** Subscribe to clipboard changes while watching; returns an unsubscribe function. */
      onClipboard(cb: (text: string) => void): () => void;
      pinWindow(on: boolean): Promise<void>;
    };
  }
}
export {};
