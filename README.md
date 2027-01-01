# ha-energy-ranking-card

<!-- ha-marketplace:exclude-start -->
[![Marketplace](https://img.shields.io/badge/Marketplace-Custom-41BDF5.svg)](https://www.home-assistant.io/integrations/marketplace/)
[![HACS Validation](https://github.com/juju35/ha-energy-ranking-card/actions/workflows/hacs.yml/badge.svg)](https://github.com/juju35/ha-energy-ranking-card/actions/workflows/hacs.yml)
[![Validate](https://github.com/juju35/ha-energy-ranking-card/actions/workflows/validate.yml/badge.svg)](https://github.com/juju35/ha-energy-ranking-card/actions/workflows/validate.yml)
[![Lint](https://github.com/juju35/ha-energy-ranking-card/actions/workflows/lint.yml/badge.svg)](https://github.com/juju35/ha-energy-ranking-card/actions/workflows/lint.yml)
[![Release](https://img.shields.io/github/v/release/juju35/ha-energy-ranking-card)](https://github.com/juju35/ha-energy-ranking-card/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://github.com/juju35/ha-energy-ranking-card/blob/main/LICENSE)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/julienstep9)
<!-- ha-marketplace:exclude-end -->

<p align="center"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/icon.svg" alt="Energy Ranking Card" width="120"></p>

<p align="center">💛 <b>Free and open source.</b> Support my work with a coffee or a <a href="https://github.com/juju35/ha-energy-ranking-card">star on GitHub ⭐</a><br>
<a href="https://buymeacoffee.com/julienstep9"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me a Coffee" height="36"></a></p>

<p align="center">
  <a href="https://www.home-assistant.io/docs/energy/"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/home_assistant.png" alt="Home Assistant Energy" height="36"></a>&nbsp;&nbsp;
  <a href="https://www.home-assistant.io/integrations/nordpool/"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/nordpool.png" alt="Nord Pool" height="36"></a>&nbsp;&nbsp;
  <a href="https://www.home-assistant.io/integrations/tibber/"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/tibber.png" alt="Tibber" height="36"></a>&nbsp;&nbsp;
  <a href="https://github.com/delphiki/hass-tarif-edf"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/tarif_edf.png" alt="Tarif EDF" height="36"></a>&nbsp;&nbsp;
  <a href="https://github.com/hekmon/rtetempo"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/rtetempo.png" alt="RTE Tempo" height="36"></a>&nbsp;&nbsp;
  <a href="https://github.com/MyElectricalData/myelectricaldata_import"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/myelectricaldata.png" alt="MyElectricalData" height="36"></a>&nbsp;&nbsp;
  <a href="https://www.home-assistant.io/integrations/zha/"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/zha.png" alt="ZHA" height="36"></a>&nbsp;&nbsp;
  <a href="https://www.home-assistant.io/integrations/shelly/"><img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/shelly.png" alt="Shelly" height="36"></a>
</p>

A Lovelace card that **ranks the devices using the most energy** today, this week, this month or this year: their kWh, their cost, how they compare with the period before, and what they do not measure.

[![Open your Home Assistant instance and open a repository inside the Marketplace.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=juju35&repository=ha-energy-ranking-card&category=plugin)

| Card | Type | What it shows |
|---|---|---|
| [Energy ranking](#screenshots) | `custom:energy-ranking-card` | The biggest consumers of the day, the week, the month or the year, with their kWh, cost and trend, and the unmeasured remainder. |
| [Energy ranking mini](#energy-ranking-mini) | `custom:energy-ranking-mini-card` | The device in the lead, the total and the trend on two lines, with a zoom to the full card. |

| Today | This week |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-day.png" alt="Today" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-week.png" alt="This week" width="400"> |

## Features

- **The devices ranked** by their energy over the period, with a bar against the first, their kWh and their cost
- **A trend for each one**: up, down or stable against the same stretch of the period before (today against yesterday up to the same hour, this week against last week up to the same point, this month against last month, this year against last year)
- **Day / Week / Month / Year** tabs right on the card, as calendar periods (this week, this month, this year) or rolling ones (`period_mode: rolling`: the last 7, 30 and 365 days)
- **Now**: the power each device draws at the moment, from the power sensors of the Energy dashboard's devices (or `power` in `entities`), ranked and grouped the same way, updated live
- **Other and unmeasured**: the grid import minus what the devices shown measure (the devices beyond `max_items` included)
- **Costs** at the Energy dashboard's price, a fixed price or a price entity; with a price entity that has statistics, each hour at its own price (variable tariffs, spot prices). Prices in €/MWh or cents per kWh are converted
- **No setup**: the devices, the grid import and the price come from the Energy dashboard; a list of sensors can replace them
- **Illustrated header**: bars rising to the right, the tallest in the status colour (amber when up, green when down, blue when stable), and a lightning bolt that flickers; the dark theme dims the room
- **Mini card**: the title and the trend, then the device in the lead with its share of the total and the cost; its zoom button opens the full card in place
- **Tap a device** for its detail popup, at the top of the card: its rank and share, its trend and its rank before, Today / This week / This month / This year with their cost (tap one to switch to it), a chart of the period hour by hour (or day by day, month by month) against the period before, buttons to its history and more-info, and one to turn it off when it has a switch — or any Lovelace card of yours in its place (`popup_card`)
- **Loads only when seen**: the statistics are asked for once the card is on screen, then every 5 minutes
- Visual editor for both cards, light and dark themes, 22 languages, no external dependency

## Supported integrations

The card reads Home Assistant's long-term statistics of any energy sensor (kWh, Wh or MWh), and any price entity. Among them:

| | Integration | What the cards show |
|:---:|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/home_assistant.png" alt="" height="16"> | [Energy dashboard](https://www.home-assistant.io/docs/energy/) (built in) | Its individual devices, its grid import and its price, used by default |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/home_assistant.png" alt="" height="16"> | [Utility Meter](https://www.home-assistant.io/integrations/utility_meter/) (built in) | Energy sensors made from any power or energy reading |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/shelly.png" alt="Shelly" height="16"> | [Shelly](https://www.home-assistant.io/integrations/shelly/) (built in) | Plugs and meters measuring each device |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/zha.png" alt="ZHA" height="16"> | [ZHA](https://www.home-assistant.io/integrations/zha/) (built in) | Zigbee plugs, and the Linky meter through Lixee's ZLinky as the total |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/myelectricaldata.png" alt="MyElectricalData" height="16"> | [MyElectricalData](https://github.com/MyElectricalData/myelectricaldata_import) (Marketplace) | The Linky meter's consumption as the total |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/nordpool.png" alt="Nord Pool" height="16"> | [Nord Pool](https://www.home-assistant.io/integrations/nordpool/) (built in) | Hourly spot prices (in €/MWh, converted) |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/tibber.png" alt="Tibber" height="16"> | [Tibber](https://www.home-assistant.io/integrations/tibber/) (built in) | The hourly electricity price |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/tarif_edf.png" alt="Tarif EDF" height="16"> | [Tarif EDF](https://github.com/delphiki/hass-tarif-edf) (Marketplace) | The EDF price per kWh (Base, Off-peak, Tempo) |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/images/rtetempo.png" alt="RTE Tempo" height="16"> | [RTE Tempo](https://github.com/hekmon/rtetempo) (Marketplace) | The Tempo price of the day's colour |

<!-- ha-marketplace:exclude-start -->
## Installation

### Via the Marketplace (recommended)

Click the button below to add the repository directly:

[![Add to the Marketplace](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=juju35&repository=ha-energy-ranking-card&category=plugin)

Or manually:

1. Open **Settings → Marketplace → Add from link** (top right; this needs a GitHub account connected)
2. Add `https://github.com/juju35/ha-energy-ranking-card` — Type: **Dashboard**
3. Open **Energy Ranking Card** and click **Install**
4. Clear your browser cache and refresh

The Marketplace registers the dashboard resource for you.

### Manual

1. Download `ha-energy-ranking-card.js` and the `ha-energy-ranking-card.i18n.*.js` translation files from the [latest release](https://github.com/juju35/ha-energy-ranking-card/releases/latest)
2. Copy them all to `/config/www/` (without the translation files, the cards show in English)
3. Go to **Settings → Dashboards → Resources** → Add resource:
   - URL: `/local/ha-energy-ranking-card.js`
   - Type: **JavaScript Module**
4. Clear your browser cache and refresh
<!-- ha-marketplace:exclude-end -->

## Configuration

Every option is in the visual editor. In YAML:

```yaml
# The Energy dashboard's devices, grid import and price: nothing to set
type: custom:energy-ranking-card

# Sensors of your own, the Linky meter as the total, an hourly price
type: custom:energy-ranking-card
period: week
entities:
  - sensor.water_heater_energy
  - entity: sensor.plug_3_energy
    name: Washing machine
total_entity: sensor.linky_energy
price_entity: sensor.nordpool_kwh_fr_eur
max_items: 6

# The Energy dashboard's devices, two of them on cheaper tariffs
type: custom:energy-ranking-card
device_prices:
  sensor.heat_pump_energy: 0.22
  sensor.wallbox_energy: sensor.ev_tariff_price

# A tap opens a card of your own for the device tapped
type: custom:energy-ranking-card
popup_card:
  type: custom:utility-meter-card
  entity: $entity
  name: $name

# Two lines on a phone dashboard
type: custom:energy-ranking-mini-card
```

| Option | Type | Default | Description |
|---|---|---|---|
| `title` | string | `Top consumers` | Both: card title |
| `show_title` | boolean | `true` | Both: show the title |
| `show_subtitle` | boolean | `true` | Both: the period, the home's total consumption over it and its cost under the title |
| `navigation_path` | string | | Both: a tap on the header opens this dashboard path |
| `period` | string | `day` | Both: the period shown first — `now`, `day`, `week`, `month` or `year` |
| `period_mode` | string | `calendar` | Both: `calendar` — this week (from Home Assistant's first weekday), this month (from the 1st) and this year (from 1 January); `rolling` — the last 7, 30 and 365 days, today included, against the same number of days before. The day stays today |
| `entities` | list | the Energy dashboard's devices | Both: energy sensors to rank, **instead of** the Energy dashboard's whole list (its upstream devices included); an item can be `{ entity, name, included_in, power, switch, popup_card }` (YAML only — `included_in`: the upstream sensor that already counts this one; `power`: its power sensor, for the Now tab; `switch`: the entity its popup's Turn off button acts on, `false` for no button; `popup_card`: this device's own card in its popup) |
| `total_entity` | string | the Energy dashboard's home consumption | Both: the total consumption, whose part the devices do not measure is the *Other* line |
| `total_power_entity` | string | | Both: the home's power, for the Now tab — the part the devices do not draw is the *Other* line; without it, the total is the devices' sum |
| `max_items` | number | `5` | Both: the devices listed (1 to 20); the others count in *Other* |
| `tap_action` | string | `details` | Both: a tap on a device — `details` (its [detail popup](#device-detail)), `more-info` (Home Assistant's dialog) or `none`; the mini card's compact line opens more-info with `details` |
| `popup_card` | map | | Both (YAML only): a Lovelace card shown in the detail popup instead of the built-in detail, `$entity` and `$name` replaced by the device's — see [Device detail](#device-detail) |
| `popup_cards` | map | | Both (YAML only): a card of their own for some devices' popups — energy sensor → Lovelace card, the Energy dashboard's devices kept; wins over `popup_card` |
| `switches` | map | the device's own switch | Both (YAML only): what the popup's Turn off / Turn on button acts on — energy sensor → `switch` (or `light`, `input_boolean`…), `false` for no button on that device; `switches: false` removes the button everywhere — see [Device detail](#device-detail) |
| `price` | number | the Energy dashboard's price | Both: a fixed price per kWh |
| `price_entity` | string | | Both: a price entity (sensor, `input_number`, `number`); with its statistics, each hour at its own price |
| `cost_basis` | string | `consumption` | Both: the total cost — `consumption`, the home's consumption at the grid price (the devices with their own price at theirs); `solar`, the same with the sun for free, on each device too, and a battery filled by the grid at what that cost — see [Solar share](#solar-share); or `grid`, what the grid import costs (the bill; no cost on the *Other* line then) |
| `device_prices` | map | | Both (YAML only): a price of their own for some devices — energy sensor → price per kWh or price entity; a downstream device takes its upstream device's price, the others keep the main one |
| `currency` | string | Home Assistant's | Both: the currency of the costs (`EUR`, `USD`…) |
| `show_tabs` | boolean | `true` | Both: the Now / Day / Week / Month / Year tabs (Now only when a device has a power sensor) |
| `show_other` | boolean | `true` | Both: the *Other and unmeasured* line |
| `show_cost` | boolean | `true` | Both: the costs |
| `show_solar` | boolean | `true` | Both: the solar share of each device, with solar panels or a battery in the Energy dashboard — see [Solar share](#solar-share) |
| `solar_after_home` | list | | Both (YAML only): the energy sensors of the devices the sun reaches only once the rest of the home is served (two meters in a row) — see [Solar share](#solar-share) |
| `hide_upstream` | boolean | `false` | Both: leave out the upstream devices (a UPS…) and rank what they power on their own, like the Energy dashboard's `hide_compound_stats`; without it, what they power hangs under them |
| `illustration` | boolean | `true` | Both: the illustrated header (`false`: the classic header) |
| `illustration_theme` | string | `auto` | Both: `auto` (follows the Home Assistant theme: night with a dark theme, day with a light theme), `day` or `night` |
| `animations` | boolean | `true` | Both: the bars and the bolt. `false` stops everything that moves in this card, its transitions too |
| `zoom` | boolean | `true` | Mini card: the zoom button |
| `language` | string | Home Assistant's | Advanced: one of the [languages](#translations) |

### Now tab

The **Now** tab ranks the devices by the power they draw at the moment, like the Energy dashboard's *Now* view. It appears before Day when at least one device has a power sensor: the one set for the device in the Energy dashboard (Settings → Dashboards → Energy → the device → *Power*), or `power` on its line of `entities`. Values update live with the sensors (W under 1 kW, then kW); the devices hang under their upstream device as on the other tabs, the detail popup opens on a tap (with today's chart), and there is no cost or trend. The total is the devices' sum, or `total_power_entity` — then the part they do not draw shows as *Other*.

```yaml
type: custom:energy-ranking-card
period: now
total_power_entity: sensor.home_power
```

### Rolling periods

`period_mode: rolling` turns the Week, Month and Year tabs into **7 days**, **30 days** and **365 days**: the last days up to now, today included from midnight, against the same number of days before (the 7 days before for the week). Their charts show a bar per day, or twelve bars of about a month for the 365 days. The Day tab stays today against yesterday.

```yaml
type: custom:energy-ranking-card
period: month
period_mode: rolling
```

### Upstream devices

The Energy dashboard lets a device sit inside another (*Upstream device*, `included_in_stat`): a UPS of 100 kWh powering a server of 65 kWh and a switch of 10 kWh. The card reads it (or `included_in` on a listed entity) and counts each kWh once: the total without a grid meter and the *Other and unmeasured* line take 100 kWh, not 175. The downstream devices hang under their upstream one, smaller, on a gold rail, each with its kWh, its cost and a bar against the upstream device; a *Rest of UPS* line closes the group with the part none of them measures. `max_items` counts the rows of the ranking, not what hangs under them. With `hide_upstream: true` the UPS leaves the list, the devices it powers are ranked on their own and its unmeasured part joins *Other*.

| Light | Dark |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-upstream.png" alt="Upstream device and what it powers" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-upstream-dark.png" alt="Upstream device and what it powers, dark" width="400"> |

### Solar share

With solar panels or a battery in the Energy dashboard, each device tells the part of its consumption the sun supplied, directly or through a battery (☀ 42%): the hours it ran, against what the home bought in those same hours. What the grid put in a battery is not solar when it comes out. The day, the week and the month are worked out hour by hour, the year day by day (so it flatters a device that runs at night). The *Now* tab, `entities` and `total_entity` have no solar share. `show_solar: false` hides it.

The costs stay at the grid price unless `cost_basis: solar` counts the sun for free, on each device, in its detail popup and in the total. The total is then what the energy used was paid: what the home bought to use at once, plus what it took from a battery the grid had filled, at the price of the hours it was filled in. It differs from the bill by what the battery still holds. A device in `device_prices` keeps its own price for what it buys at once.

With two meters in a row, the sun serves the home first and only what is left reaches the devices behind the second meter: list them in `solar_after_home` (what hangs under them follows).

```yaml
type: custom:energy-ranking-card
cost_basis: solar
device_prices:
  sensor.heat_pump_energy: 0.22
solar_after_home:
  - sensor.heat_pump_energy
```

| Light | Dark |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-solar.png" alt="Solar share of each device" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-solar-dark.png" alt="Solar share of each device, dark" width="400"> |

### Device detail

A tap on a device (a row, a device hanging under an upstream one, or its *Rest of…* line) opens its detail at the top of the card, over a veil: its rank and its share of the total, its trend and its rank in the period before, its kWh and cost today, this week, this month and this year — the last 7, 30 and 365 days with `period_mode: rolling` — (the tab's tile outlined; a tap on another tile moves the card and its detail to that period, the detail staying open), a chart of the tab's period — by hour for a day, by day for a week or a month, by month for a year — with the whole period before dotted over it, its share of the home's consumption, and **History** and **More info** buttons. It closes on ✕, the veil, Escape, another tab, and as soon as the card leaves the screen; Tab stays inside it while it is open, and the focus goes back to the device's line when it closes. `tap_action: more-info` brings back Home Assistant's dialog, `tap_action: none` makes the rows still.

When the device has a switch (a smart plug), a **Turn off** button sits at the bottom of its detail, **Turn on** once it is off; the popup stays open. The switch is found by itself when it belongs to the same Home Assistant device as the energy sensor and is plainly the one that cuts its power: named after the sensor (`switch.plug` for `sensor.plug_energy`), or the device's only switch, as an outlet or under the device's name. `switches` sets it otherwise, or removes the button from a device that must stay on:

```yaml
type: custom:energy-ranking-card
switches:
  sensor.washing_machine_energy: switch.laundry_plug
  sensor.fridge_energy: false
```

`popup_card` (YAML only) puts any Lovelace card in the popup instead of the built-in detail, with `$entity` and `$name` replaced by the device's energy sensor and name in every text of its config, however deep. `popup_cards` gives some devices a card of their own (energy sensor → card) while the Energy dashboard's devices stay the source; a device's `popup_card` on its line of `entities` does too, but `entities` replaces the Energy dashboard's whole list, its upstream devices with it (set `included_in` again there). A *Rest of…* line has no entity: it always opens the built-in detail. [ha-utility-meter-card](https://github.com/juju35/ha-utility-meter-card) is a good fit, Home Assistant's `statistics-graph` too; a card type that is not installed shows Home Assistant's error card, and outside Home Assistant (no card helpers) the built-in detail shows.

```yaml
type: custom:energy-ranking-card
popup_card:
  type: custom:utility-meter-card
  entity: $entity
  name: $name
popup_cards:
  sensor.water_heater_energy:
    type: statistics-graph
    entities: [$entity]
    period: day
    chart_type: bar
```

| Light | Dark |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-detail.png" alt="Device detail popup" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-detail-dark.png" alt="Device detail popup, dark" width="400"> |

## Screenshots

| Today, more than yesterday | This week, less than last week | This month, about the same |
|---|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-day.png" alt="Today" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-week.png" alt="This week" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-month.png" alt="This month" width="400"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-day-dark.png" alt="Today, dark" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-week-dark.png" alt="This week, dark" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-month-dark.png" alt="This month, dark" width="400"> |

**Now tab**: the power each device draws at the moment.

| Light | Dark |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-now.png" alt="Now" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-now-dark.png" alt="Now, dark" width="400"> |

| Nothing measured | Narrow | Classic header |
|---|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-none.png" alt="Nothing measured" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-narrow.png" alt="Narrow" width="300"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-classic.png" alt="Classic header" width="400"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-none-dark.png" alt="Nothing measured, dark" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-narrow-dark.png" alt="Narrow, dark" width="300"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-classic-dark.png" alt="Classic header, dark" width="400"> |

**Bars animation**: the bars rise and fall in turn and the bolt flickers (still with `animations: false`, or when the system asks for reduced motion).

| Light | Dark |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-day.gif" alt="Bars animation" width="400"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-day-dark.gif" alt="Bars animation, dark" width="400"> |

### Energy ranking mini

| Today | Zoomed in |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-mini-day.png" alt="Mini, today" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-mini-zoom.png" alt="Mini, zoomed in" width="400"> |
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-mini-day-dark.png" alt="Mini, today, dark" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-mini-zoom-dark.png" alt="Mini, zoomed in, dark" width="400"> |

**Mini card animation**: its three bars and the bolt, at the right of the banner.

| Light | Dark |
|---|---|
| <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-mini-day.gif" alt="Mini card animation" width="320"> | <img src="https://raw.githubusercontent.com/juju35/ha-energy-ranking-card/main/screenshots/er-mini-day-dark.gif" alt="Mini card animation, dark" width="320"> |

## How it works

- **Sources**: by default the Energy dashboard's settings (`energy/get_prefs`): its individual devices, its grid import and its price; `entities`, `total_entity`, `price` and `price_entity` replace them
- **Statistics**: Home Assistant's long-term statistics (`recorder/statistics_during_period`), hourly, in kWh, from the start of the previous period to now — asked for while the card is on screen, again every 5 minutes and at once for another tab
- **Periods**: today from midnight, this week from its first day (Home Assistant's first weekday setting, Monday otherwise), this month from the 1st, this year from 1 January — or, with `period_mode: rolling`, the last 7, 30 and 365 days from midnight; days start at midnight in Home Assistant's time zone (the browser's if your profile asks for it), as on the Energy dashboard. The year is read from daily statistics, except today and the same day last year, read hour by hour so that both years stop at the same time of day; its whole days are priced at each day's mean price (a price entity's statistics), not hour by hour. The trend compares with the same stretch of the period before (yesterday up to the same hour, and so on), cut at the previous month's end
- **Trend**: more than 5 % up is *up*, more than 5 % down is *down*, in between *stable*; a device with nothing before is *new*
- **Cost**: each hour's kWh at that hour's price — the mean of the price entity's statistics, else the last one known, else its state or the fixed price; a price in €/MWh is divided by 1000, in cents by 100. A device listed in `device_prices` (or hanging under one) is priced at its own price; an upstream device counts each downstream device at the downstream device's price, so its *Rest of…* line keeps the upstream price, and the total cost counts them at theirs. The total cost values the home's consumption at the grid price, self-consumed solar included; `cost_basis: solar` leaves out what the sun supplied, `cost_basis: grid` shows what the grid import costs instead
- **Solar share**: hour by hour, the home's consumption minus the grid import, over the home's consumption; each device gets that share of its kWh of the hour. A battery is filled by the grid for what the home imports beyond its own use, by the sun for the rest; what it gives back is shared the same way, its losses (20 % at most) spread on it. Without solar panels, it holds grid energy only. Its statistics are read from a week before the previous period; before the first charge in them, it holds sun. An hour the grid meter did not record counts as bought, what the battery took in then included
- **Total and subtitle**: the period, the home's consumption and its cost. The consumption is counted as on the Energy dashboard — grid import, plus solar production and battery discharge, minus grid export and battery charge, hour by hour — or read from `total_entity`; never less than the devices that no other listed device counts (the total when there is no grid meter)
- **Other and unmeasured**: the total minus the devices listed; never below zero
- **Header icon**: in the status colour — amber when the total is up, green when it is down, blue when stable, grey with no data
- **Device detail**: the device's statistics and those of the devices under it, in two requests, one hour by hour from the start of last month and one month by month from the start of last year (day by day with `period_mode: rolling`), asked for when its popup opens and again each time the card refreshes while it stays open (a new hour, a new day). Its other periods are priced as the card prices them: at its own price (`device_prices`) or the main one, the devices under it at theirs; the rest of an upstream device is the upstream device minus every device under it, hour by hour, at the upstream price — a *Rest of…* popup works hour by hour, tiles and chart alike, so it can differ from its line in the ranking (worked out over the whole period) when the meters disagree
- **Read only**: the card calls no action

## Development

```bash
npm install
npm run build        # stamps the version of package.json into dist/ha-energy-ranking-card.js
npm run check        # builds and checks the bundle (run in CI)
npm test             # unit tests
npm run screenshots  # renders the cards with a mock Energy dashboard into screenshots/ (and the GIFs, needs ffmpeg)
```

The source is split into ES modules under `src/shared/` (entry `src/shared/index.js`); `npm run build` assembles them (`scripts/bundle.mjs`) into the single file the Marketplace serves.

`dist/` is not committed: `npm run build` creates it locally, CI builds it on every push, and the release workflow attaches the built files to the release, which is where the Marketplace installs them from.

### Releasing

1. Bump `version` in `package.json`
2. Add a `## <version>` section at the top of [CHANGELOG.md](https://github.com/juju35/ha-energy-ranking-card/blob/main/CHANGELOG.md)
3. Merge to `main`, then run the **Release** workflow by hand (`gh workflow run release.yml`): it builds the card, creates the tag and the GitHub release with the changelog section as notes, and attaches `ha-energy-ranking-card.js` and its translation files

## Translations

The card auto-detects the language from your Home Assistant settings. Currently supported:

| Language | Code |
|---|---|
| English | `en` |
| Français | `fr` |
| Deutsch | `de` |
| Español | `es` |
| Српски | `sr` |
| Srpski (latinica) | `sr-Latn` |
| Italiano | `it` |
| Nederlands | `nl` |
| Português (Portugal) | `pt` |
| Polski | `pl` |
| Română | `ro` |
| Dansk | `da` |
| Svenska | `sv` |
| Български | `bg` |
| Русский | `ru` |
| Українська | `uk` |
| Magyar | `hu` |
| Slovenčina | `sk` |
| Čeština | `cs` |
| Slovenščina | `sl` |
| Latviešu | `lv` |
| Ελληνικά | `el` |

Contributions for additional languages are welcome!

## License

[MIT](https://github.com/juju35/ha-energy-ranking-card/blob/main/LICENSE)

## Support

If you find this project useful, you can support its development:

<a href="https://buymeacoffee.com/julienstep9"><img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me a Coffee" height="50"></a>
