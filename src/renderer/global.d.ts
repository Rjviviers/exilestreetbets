import type { MarketSnapshot } from '../engine/types';

declare global {
  interface Window {
    exchange?: {
      loadMarket(league: string, force?: boolean): Promise<MarketSnapshot & { cached?: boolean; errors?: string[] }>;
      listLeagues(): Promise<string[]>;
    };
  }
}
export {};
