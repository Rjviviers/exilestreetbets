import type { OverlayCalibration, TabKey } from '../engine/overlay';

/** One slot's tag on the overlay, keyed by poe.ninja id. */
export interface OverlayTag {
  /** Short price shown on the slot, e.g. "1.2d" or "+14%". */
  label: string;
  /** Matches the active price filter (always true with no filter). */
  hit: boolean;
  name: string;
  /** Detail lines for the hover card. */
  each: string;
  week?: string;
  weekUp?: boolean;
  held?: number;
  heldValue?: string;
}

/** Everything the overlay window draws; sent from the main window. */
export interface OverlayState {
  tab: TabKey;
  tabLabel: string;
  calib: OverlayCalibration;
  tags: Record<string, OverlayTag>;
  profiles: string[];
  active: number;
  /** Show every slot's outline and number, to line the grid up. */
  calibrating: boolean;
  autoHide: boolean;
  league: string;
}

export type OverlayAction = { type: 'profile'; index: number } | { type: 'close' } | { type: 'hidden' };
