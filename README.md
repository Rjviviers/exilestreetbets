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

### Dashboard

The app opens here. It has a search box, a card for each tool, what your currency is worth, this week's Divine and
Mirror rates, the top rising and falling items, and your biggest stacks. Rising and Falling use the base, window and
volume filter you set on the Invest tab. Click any item to see its best exchange.

### Convert tab

The reverse of Exchange: list what you hold (say 50 Chaos and 600 Exalted), pick what you want to end up with
(Divine, Exalted, Chaos or any item), and each holding gets its best route into it, with the total and how much
value the conversion costs you. "Other things to convert into" compares the targets side by side. By default
routes only trade through Divine, Exalted or Chaos, because hourly averages on thin items show fake gains.
Trades that are a big share of a pair's hourly volume are flagged. Holdings are saved per league.

### Invest tab

Lists items that have been **gaining value against a base currency** you pick (Mirror of Kalandra by default, or
Divine, Exalted, Chaos or any other currency). Each item's daily price comes from the 7-day trend poe.ninja sends
with every price (no extra requests), divided by the base's own trend day by day. That matters: early in a league
almost everything rises against Divine just because Divines get cheaper, while against Mirrors far fewer things do.

| Column | Meaning |
| --- | --- |
| Change | How much more of the base one unit is worth than at the start of the window. |
| Per day | Average daily growth from a log-linear fit, less jumpy than Change. |
| Up days | Days that closed higher than the day before. |
| Last 2 days | Is it still climbing? |
| From high | How far below its high in the window. |
| Signal | Steady climb, Speeding up, Jumpy, Peaked (15%+ below its high) or Falling. Thresholds are first guesses. |

Defaults: last 7 days, min rise 5%, min 100 div traded in 24h, sorted by steadiest climb, peaked items hidden.
Click a row for a bigger chart and a shortcut to the best exchange for that item.

## My currency: Ctrl+C capture and price filters

Inspired by Exile-UI's Stash-Ninja. Click **Start Ctrl+C capture**, then in game hover a stack in your stash and press
Ctrl+C. The app reads the copied item (name and "Stack Size") from the clipboard, sets that item's quantity in your
list and shows a price card: what the stack is worth in div, ex and chaos, the price of one, and the change this week.
Switch to "adds to the quantity" when copying several stacks of the same item from normal tabs. **Keep on top of the
game** pins the window above PoE2 (use Windowed Fullscreen). The app only reads the clipboard; it never presses keys
or moves the mouse for you.

**Price filter** gives five quick profiles, like Stash-Ninja's: each is a min/max on the price of one item in div, ex
or chaos, or on this week's % change. Press 1-5 (0 for all) or click a chip; matching rows are marked and the rest
dimmed, with their combined value shown. Edit filters changes the ranges.

### In-game overlay

**Turn on in-game overlay** puts a price tag on every slot of PoE2's fixed stash tabs (currency, omens, essences,
runes, soul cores, idols, abyss, breach, delirium, expedition, fragments), like Stash-Ninja. Run the game in
Windowed Fullscreen, open one of those tabs, hover any item and press Ctrl+C: the app works out which tab is open
from the copied item and shows the tags. Tags follow the price filter (the overlay has its own 1-5 buttons under the
stash), items you hold get a green border, and hovering a tag shows its price, weekly change and your stack. The
overlay hides when the mouse leaves the stash (turn that off if you like) and is click-through everywhere except
its small panel.

Slots come from a table measured for a 1440-pixel-high game and scale with your screen height. If tags sit off the
slots, click **Line up with the game**: the overlay shows a dashed box per slot, and you nudge left/right, up/down
and the spacing per tab, or tick "Tab is in a stash folder". Slot positions are from Exile-UI (MIT), see
THIRD_PARTY_NOTICES.md.

## Loot filter

Moves items between the price tiers of the loot filter you already use, so drops look as valuable as they are today.
Works with [NeverSink's filters](https://github.com/NeverSinkDev/NeverSink-Filter-for-PoE2) and FilterBlade exports of
them, because those label every block with its tier (`$type->currency->omen $tier->b`).

1. Pick your filter on the **Loot filter** tab. Filters in `Documents/My Games/Path of Exile 2` are listed; Browse finds others.
2. Check the preview. Change the tier prices, or press **Keep as is** on an item prices should never move.
3. Press **Update my filter**. In game, pick the new file once under Options, Game, Item Filter. After later updates,
   press the reload button next to it.

**Update every 4 hours** does step 3's saving for you while the app is open: it gets fresh prices and rebuilds the file.
It also runs after every price refresh, and within a minute or so when your original filter changes, for example when the
game downloads a newer version of a filter you follow. If it fails it tries again after 30 minutes. The app does not
download from FilterBlade itself: FilterBlade has no public API for that, and its own auto-updater is a paid feature.
In game you still press the reload button to see the new version.

**Tier sounds** gives each tier (S to E) its own mp3, wav or ogg from the filter folder or a subfolder. Choose sound opens
a window where clicking a sound plays it and the button under it uses it for that tier. Each tier has a volume
and a play button. The sound goes on every price list's block for that tier, using `CustomAlertSound`. If a file is gone
at the next update, that tier goes back to the filter's own sound and the app says so.

- Your original filter is only read. The result is a separate file, `<name> (live prices).filter`, rebuilt from the
  original each time, so edit the original (or export it again from FilterBlade) to change anything else.
- Only the item lists of the price tiers change: currency, omens, essences, emotions, catalysts, runes, idols, soul
  cores, lineage gems, fragments and forgemarks. Uniques, gear, waystones and uncut gems are not touched.
- An item stays put when it has no price, traded under 1 div in the last day, or is within 15% of its tier's edge.
- By default nothing you see now gets hidden. Only names already in the filter are used, since the game rejects a
  filter with a name it doesn't know.

## Caveats

- Rates are last hour's averages, not live order-book prices. Treat results, especially multi-step ones, as leads to
  check on the in-game exchange.
- poe.ninja and poe2scout endpoints are unofficial and can change.
- Invest rows show "You can buy" (how many your Convert-tab holdings buy) and a "Buy it with my currency" button.
- The Invest tab only sees the last 7 days. A past rise is not a forecast.
