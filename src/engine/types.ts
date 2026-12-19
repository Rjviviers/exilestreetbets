/** One tradeable thing on the currency exchange (an orb, omen, essence, ...). */
export interface MarketItem {
  id: string;
  name: string;
  category: string;
  icon?: string;
  /** Fair value of one unit, in units of the snapshot's reference currency (usually Divine Orb). */
  value: number;
  /**
   * Daily value in the reference currency, oldest first, ending with today's value. Comes from poe.ninja's
   * 7-day sparkline (8 points: the baseline a week ago plus one per day). Missing when the source has none.
   */
  history?: number[];
  /** Value traded in the last 24h, in reference units, when the source reports it. */
  volume?: number;
}

/**
 * An observed exchange rate between two items.
 * `rate` = how many `to` you receive for one `from`.
 */
export interface MarketPair {
  from: string;
  to: string;
  rate: number;
  /** Traded volume, in reference-currency units, if the source reports it. Used for the liquidity filter. */
  volume?: number;
}

export interface MarketSnapshot {
  league: string;
  /** Id of the reference currency that `MarketItem.value` is expressed in. */
  reference: string;
  fetchedAt: number;
  source: string;
  items: MarketItem[];
  pairs: MarketPair[];
}

export interface RouteOptions {
  /** Maximum number of trades in a route. */
  maxHops: number;
  /** Fraction lost on every trade (spread, slippage). 0.02 = 2%. */
  feePerTrade: number;
  /** Pairs with a known volume below this are ignored. Pairs with unknown volume are kept. */
  minVolume: number;
  /**
   * Pairs whose rate is more than this many times better or worse than the two items' fair values
   * suggest are treated as bad data (fat-fingered trades) and ignored. 0 turns the check off.
   */
  maxDeviation?: number;
  /**
   * Only report routes that end in one of these items (e.g. the base currencies, so every result is
   * something you can actually spend). Loops back to the source item are always reported. Empty or
   * missing = report every reachable item.
   */
  targets?: string[];
  /**
   * Only trade through these items in the middle of a route (e.g. the base currencies). Hourly average rates
   * on thin items are often 20-30% off in both directions, so routing through them finds profits that aren't
   * there. Missing = any item can be a middle step.
   */
  via?: string[];
}

export interface RouteStep {
  from: string;
  to: string;
  rate: number;
  /** Traded volume of the pair behind this step, in reference units, when known. */
  volume?: number;
}

export interface Route {
  /** The item you end up holding. */
  target: string;
  steps: RouteStep[];
  /** Units of `target` you end up with, per `amount` of the source item. */
  amountOut: number;
  /** Fair value of what you end with, in reference units. */
  valueOut: number;
  /** Fair value of what you started with, in reference units. */
  valueIn: number;
  /** valueOut / valueIn - 1. Positive means you gain value by doing this trade. */
  profit: number;
}
