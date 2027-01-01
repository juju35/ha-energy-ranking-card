# Changelog

## 1.9.2 - 2027-01-01

### Fixes
- **`animations: false`** stops everything that moves in the card: its transitions too, and what still moved outside the illustrated header. Its states and its buttons stay.

### Performance
- The JavaScript files of the release are minified: they are about a quarter smaller, so dashboards download and read them faster. Nothing else changes.

## 1.9.1 - 2026-12-29

### Fixes
- A battery filled by the grid no longer counts as solar; with `cost_basis: solar`, what it gives back costs what filling it did, instead of nothing.
- An hour the grid meter did not record is no longer taken for solar.
- With `cost_basis: solar`, the year in the detail popup costs the same as on the Year tab.
- When the Energy dashboard's settings cannot be read (Home Assistant starting), the card asks for them again after 15 seconds, then less and less often, instead of staying on "no source" until the page is loaded again.
- Another tab no longer moves the page up: the list stays, dimmed, until the new one is in.
- A detail popup closed because the card left the screen no longer moves the page in browsers without scroll anchoring.

### Performance
- The ranking is worked out again only when its statistics, its settings, a price or a name changed, no longer at each update of Home Assistant.
- A refresh that brings nothing new draws nothing, and a card scrolled away asks for no statistics until it is back.
- An open detail popup no longer goes through every entity at each update of Home Assistant.

## 1.9.0 - 2026-12-29

### Features
- **Solar share** of each device, beside its cost, with solar panels or a battery in the Energy dashboard; `show_solar: false` hides it (#34).
- `cost_basis: solar`: what the sun and the battery supplied costs nothing, on each device, in its detail popup and in the total (#34). The default does not change.
- `solar_after_home`: with two meters in a row, the devices the sun reaches only once the rest of the home is served (#34).

## 1.8.2 - 2026-12-27

### Fixes
- With the classic header (`illustration: false`), a page scrolled to its end no longer moves up when the card is drawn again.
- When a value changes, the card is updated in place instead of being written again: hover, focus, scroll and animations are kept.

## 1.8.1 - 2026-12-26

### Fixes
- The dashboard no longer jumps back up when the card is drawn again.

## 1.8.0 - 2026-12-24

### Features
- **Detail popup** (#27): a fourth tile, **This year** (**Last 365 days** with `period_mode: rolling`), and a tap on a tile switches to its period: the chart, the rank, the trend and the share follow, and the card's tab with them, the popup staying open. The tiles are now two by two.

## 1.7.0 - 2026-12-23

### Features
- The detail popup has a **Turn off** button (**Turn on** once off) at its bottom when the device has a switch, such as a smart plug (#24). The switch of the same Home Assistant device is found by itself; the new `switches` option (YAML: energy sensor → entity), or `switch` on a line of `entities`, sets another one, `false` removes the button from a device that must stay on, and `switches: false` removes it everywhere.

## 1.6.0 - 2026-12-22

### Features
- The illustrated header is redrawn as a podium: the washing machine, the water heater and the oven on their steps, the first one in the colour of the status.
- When less was used than in the period before, a green arrow takes the bolt's place. The bolt still flickers and the appliances bob in turn.
- The mini card shows the winner alone, clear of its button. The picture fades in right of the text, whatever the length of the title and the width of the card.

## 1.5.3 - 2026-12-13

### Fixes
- Mini card: `illustration: false` now applies to the collapsed view too. Only the expanded view honoured it: the collapsed card kept the illustrated header. It now shows the plain compact header — the bolt badge, the title, the trend and the line with the device in the lead — and the zoom button works as before.

## 1.5.2 - 2026-12-12

### Fixes
- **The cards no longer stay in English on the first opening of the app**: only English ships in the bundle, every other language is fetched when a card first needs it, and the cards are redrawn once it is in. That redraw only reached the cards attached to the page, while Home Assistant builds a view's cards and gives them their state before attaching them (one by one in the masonry view, and a cached view keeps them detached): a card drawn in English meanwhile kept English until the page was reloaded, whatever its `language` option. Every card and visual editor configured so far is now redrawn, attached or not; the language picked in Home Assistant's profile is fetched at start-up even when the page does not show it yet; and a language file that fails to load (a cold start, a network hiccup) is fetched again a few times, with a growing delay, instead of leaving English for good.
- **Buttons per the ha-* charter**: no filled button any more — the period pills (Day, Week, Month, Year, Now) are outlined on a see-through face, the period shown with an accent outline instead of a tinted fill; the detail popup's History / More info buttons and its close button take the same outline (the close button had a grey fill), 18 px radius, 13 px text. Device rows and the popup's period tiles take the 10 px radius.

## 1.5.1 - 2026-12-10

### Fixes
- Status pill: placed again whenever the card's width changes, even by a fraction of a pixel. The width was rounded, so a card crossing a CSS breakpoint by a quarter of a pixel kept the old placement, the title cut beside the label.
- Status pill: a title or a label cut by less than a pixel is now seen — their whole widths are measured from their text (fractional), not from the whole-pixel scroll and client widths.

## 1.5.0 - 2026-12-06

### Features
- New Now tab (#15): the power each device draws at the moment, from the power sensors of the Energy dashboard's devices (`stat_rate`) or `power` on a line of `entities`, ranked and grouped under their upstream devices like the other tabs, updated live, with the detail popup on a tap (today's chart); shown before Day when a device has a power sensor, `period: now` to open on it. New `total_power_entity` option: the home's power, the part the devices do not draw then shows as Other.
- New `period_mode` option (#16): `rolling` turns Week, Month and Year into the last 7, 30 and 365 days (today included, against as many days before; a bar per day, or twelve bars of about a month for the 365 days); `calendar` (the default) keeps this week, this month and this year.

## 1.4.0 - 2026-12-05

### Features
- A tap on a device opens its detail popup at the top of the card (#12): its rank and share of the total, its trend and its rank in the period before, its kWh and cost today, this week and this month, a chart of the tab's period (by hour, day or month) with the whole period before dotted over it, its share of the home's consumption, and History and More info buttons. It works for the devices hanging under an upstream one and for their *Rest of…* line (the upstream device minus them), and closes on ✕, the veil, Escape, another tab, and as soon as the card leaves the screen.
- New `tap_action` option: `details` (the popup, the default), `more-info` (Home Assistant's dialog, the former behaviour) or `none` (#12).
- New `popup_card` option (YAML): any Lovelace card in the popup instead of the built-in detail — ha-utility-meter-card, `statistics-graph`… — with `$entity` and `$name` replaced by the device's; a device can have its own in the new `popup_cards` map (energy sensor → card), or on its line of `entities` (#12).

## 1.3.0 - 2026-12-05

### Features
- New `device_prices` option (YAML): a price of their own for some devices — a price per kWh or a price entity per energy sensor (a heat pump or a wallbox on a cheaper tariff) — without listing every device; a downstream device takes its upstream device's price, an upstream device counts each downstream device at the downstream device's price, and the total cost counts them at theirs (#10).
- New `cost_basis` option: the total cost as the home's consumption at the grid price (`consumption`, the default) or as what the grid import costs (`grid`, the bill) (#10).

### Fixes
- The total of the subtitle, the trend and the *Other and unmeasured* line is the home's consumption as the Energy dashboard counts it — grid import, plus solar production and battery discharge, minus grid export and battery charge — instead of the grid import alone, which solar panels or a battery could bring well below what the devices used; it is never less than the devices (#10).

## 1.2.0 - 2026-12-03

### Features
- New **Year** tab (`period: year`): the biggest consumers since 1 January, against last year up to the same point. The year is read from daily statistics, with today and the same day last year read hour by hour so that both years stop at the same time of day; its whole days are priced at each day's mean price (#7).

### Fixes
- Periods start at midnight in Home Assistant's time zone (the browser's when the profile asks for it), as the Energy dashboard and the recorder's daily statistics do, instead of always the browser's.

## 1.1.0 - 2026-11-30

### Features
- Upstream devices: the Energy dashboard's *Upstream device* (`included_in_stat`), or `included_in` on a listed entity, is read so that each kWh counts once — the total without a grid meter and the *Other and unmeasured* line no longer add a UPS and what it powers. New `hide_upstream` option to rank the downstream devices instead of the upstream one, like the Energy dashboard's `hide_compound_stats` (#3).
- Downstream devices hang under their upstream one, smaller, on a gold rail, each with its kWh, cost and a bar against the upstream device, closed by a *Rest of …* line for the part none of them measures; `max_items` counts the ranking's rows only (#3).

## 1.0.0 - 2026-11-27

### Features
- First release: `energy-ranking-card` and `energy-ranking-mini-card`. The devices that use the most energy today, this week or this month, ranked with a bar, their kWh, their cost and their trend against the same stretch of the period before; Day / Week / Month tabs; an *Other and unmeasured* line (the grid import minus the devices shown). Devices, grid import and price from the Energy dashboard by default, or sensors, a total sensor, a fixed price or a price entity of the config; with a price entity that has statistics, each hour at its own price (€/MWh and cents converted). Statistics loaded once the card is on screen. An illustrated header with bars in the status colour and a flickering bolt; the mini card shows the device in the lead, the total and the trend on two lines.
