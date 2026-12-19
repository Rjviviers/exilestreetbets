# ExileStreetBets

A desktop "stock exchange" and currency calculator for **Path of Exile 2**. Search an item (say, *Omen of Whittling*)
and it shows what to trade it into for the most value, including multi-step routes through other items.

Not affiliated with or endorsed by Grinding Gear Games.

## Run it

Needs [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm start        # build and launch the app
npm run dev      # hot-reload while developing
npm test         # unit tests
npm run dist     # Windows portable .exe in release/ (run this on Windows)
```

## How it works

1. **Prices** come from [poe.ninja](https://poe.ninja/poe2/economy): a fair value in Divine Orbs, name, icon and
   category for every exchange item, across 15 categories (currency, omens, essences, runes, ...).
2. **Trade pairs** come from GGG's official hourly Currency Exchange digest, read through
   [poe2scout](https://api.poe2scout.com/swagger), which adds readable item ids. Each market gives how many of each side
   changed hands in the last hour, which becomes an average rate in both directions. If poe2scout is down, the app
   falls back to poe.ninja's single highest-volume pair per item.
3. **Routes**: the engine (`src/engine/routes.ts`) searches every chain of up to *N* trades from your item and keeps
   the best one for each end item. "vs fair value" is what you end with, at poe.ninja prices, compared with what you put in.

Data is cached for 30 minutes per league; **Refresh prices** forces a new fetch.

### Settings

| Setting | Default | What it does |
| --- | --- | --- |
| Max trades | 2 | Longest route. Long chains of hourly averages mostly find noise. |
| Loss per trade | 2% | Assumed spread/slippage on every trade. |
| Show | Spendable currency | Only routes that end in Divine, Exalted or Chaos. "Any item" also lists trades into other items. |
| Min volume | 20 div | Ignore pairs that traded less than this in the last hour. |
| Max price gap | 1.3× | Ignore pairs whose rate is more than this far from poe.ninja prices (fat-fingered trades). |

## Caveats

- Rates are last hour's averages, not live order-book prices. Treat results, especially multi-step ones, as leads to
  check on the in-game exchange.
- poe.ninja and poe2scout endpoints are unofficial and can change.
