// ── Energy ───────────────────────────────────────────────────────────────────
// What the ranking is made of: the devices of the Energy dashboard (or the sensors of the config), their long-term
// statistics over the period and the one before it, the price per kWh (fixed, or the hourly mean of a price entity),
// and the grid import, whose part the devices do not measure is the "other" line.

// The periods of the tabs, in their order.
export const ER_PERIODS = ["day", "week", "month", "year"];

// The Now tab (#15): the power each device draws at the moment (its power sensor, `stat_rate` in the Energy
// dashboard or `power` in `entities`), shown before the periods when at least one device has one.
export const ER_NOW = "now";

// The days of the week, the month and the year with `period_mode: rolling` (#16).
export const ER_ROLLING_DAYS = { week: 7, month: 30, year: 365 };

// The recorder statistics each period is summed from: hourly, except the year, read day by day (two years of hourly
// rows for every device would be a heavy request).
export const erStep = (period) => (period === "year" ? "day" : "hour");

// A change of less than this share (either way) is "stable".
export const ER_FLAT = 0.05;

// Intl formatters, built once per language and options.
export const erIntlCache = new Map();
export const erIntl = (Kind, lang, opts) => {
  const key = `${Kind.name}|${lang}|${JSON.stringify(opts)}`;
  if (!erIntlCache.has(key)) erIntlCache.set(key, new Kind(lang, opts));
  return erIntlCache.get(key);
};

// The day the week starts on (0 Sunday … 6 Saturday), from Home Assistant's `first_weekday` setting; Monday otherwise.
export const erFirstDay = (hass) => {
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const i = days.indexOf(String(hass?.locale?.first_weekday || "").toLowerCase());
  return i < 0 ? 1 : i;
};

// The time zone of the periods: Home Assistant's (the Energy dashboard's and the recorder's days), unless the user
// chose the browser's; undefined means the browser's.
export const erTz = (hass) => (hass?.locale?.time_zone === "local" ? undefined : hass?.config?.time_zone) || undefined;

// The wall clock of `t` (ms) in time zone `tz`: year, month (0-11), day, weekday (0 Sunday), and that wall clock read
// as UTC (ms). The browser's own time zone without `tz` (or with one it does not know).
export const erWall = (t, tz) => {
  if (tz) {
    try {
      const f = erIntl(Intl.DateTimeFormat, "en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" });
      const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
      const y = Number(p.year);
      const m = Number(p.month) - 1;
      const d = Number(p.day);
      return { y, m, d, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), utc: Date.UTC(y, m, d, Number(p.hour) % 24, Number(p.minute), Number(p.second)) };
    } catch (_e) {
      /* unknown time zone: the browser's */
    }
  }
  const x = new Date(t);
  return { y: x.getFullYear(), m: x.getMonth(), d: x.getDate(), wd: x.getDay(), utc: null };
};

// Midnight starting day (y, m, d) in `tz` (ms); month and day may overflow (day 0 is the last of the month before).
export const erDayStart = (y, m, d, tz) => {
  const local = new Date(y, m, d).getTime();
  if (!tz || erWall(local, tz).utc === null) return local;
  const guess = Date.UTC(y, m, d);
  // The zone's offset at a moment: its wall clock read as UTC, minus the moment. Read twice, for a change of offset.
  let t = guess - (erWall(guess, tz).utc - guess);
  t = guess - (erWall(t, tz).utc - t);
  return t;
};

// The current period up to `now`, and the same stretch of the one before: today since midnight and yesterday up to the
// same time, this week since its first day and last week up to the same point, this month since the 1st and last
// month over the same number of days (cut at its end), this year since 1 January and last year up to the same point.
// Days start at midnight in `tz` (Home Assistant's time zone, erTz), else the browser's. The year, read from daily
// statistics, also gives `today` (midnight of today) and `prevDay` ([start, end) of the day `prevEnd` falls in): those
// two days are read hour by hour, so that both years stop at the same time of day.
// `rolling` (`period_mode: rolling`, #16): the week, the month and the year become the last 7, 30 and 365 days
// (today included, from midnight), against the same number of days before; the range then carries `rolling`, its days.
export const erRange = (period, now, firstDay = 1, tz = undefined, rolling = false) => {
  const w = erWall(now, tz);
  const at = (y, m, d) => erDayStart(y, m, d, tz);
  let start;
  let prev;
  const days = rolling ? ER_ROLLING_DAYS[period] : 0;
  if (days) {
    start = at(w.y, w.m, w.d - (days - 1));
    prev = at(w.y, w.m, w.d - (2 * days - 1));
  } else if (period === "year") {
    start = at(w.y, 0, 1);
    prev = at(w.y - 1, 0, 1);
  } else if (period === "month") {
    start = at(w.y, w.m, 1);
    prev = at(w.y, w.m - 1, 1);
  } else if (period === "week") {
    const back = (w.wd - firstDay + 7) % 7;
    start = at(w.y, w.m, w.d - back);
    prev = at(w.y, w.m, w.d - back - 7);
  } else {
    start = at(w.y, w.m, w.d);
    prev = at(w.y, w.m, w.d - 1);
  }
  const range = { start, end: now, prev, prevEnd: Math.min(start, prev + (now - start)) };
  if (days) range.rolling = days;
  if (period !== "year") return range;
  const p = erWall(range.prevEnd, tz);
  return { ...range, today: at(w.y, w.m, w.d), prevDay: [at(p.y, p.m, p.d), at(p.y, p.m, p.d + 1)] };
};

// The year's statistics: the daily rows, except today and the day the previous stretch stops in, which come from the
// hourly rows (`hourly`, the rows of both days).
export const erYearRows = (daily, hourly, range) => [
  ...(daily || []).filter((r) => r.start < range.today && !(r.start >= range.prevDay[0] && r.start < range.prevDay[1])),
  ...(hourly || []),
];

// The sensors and the price of the Energy dashboard's settings (energy/get_prefs): its individual devices, the grid
// import statistics (the old `flow_from` list or the newer single source), the grid's price, and what the home's
// consumption is made of, as the Energy dashboard counts it (#10): `plus` (grid import, solar production, battery
// discharge) and `minus` (grid export, battery charge). `solar`: whether something else than the grid supplies it (#34);
// `panels`, whether that is the sun; `charge` and `discharge`, the batteries' statistics.
export const erFromPrefs = (prefs) => {
  const devices = (prefs?.device_consumption || [])
    .filter((d) => d?.stat_consumption)
    // `included_in_stat`: the upstream device whose meter already counts this one (a UPS and what it powers).
    .map((d) => ({ stat: d.stat_consumption, name: d.name || "", parent: d.included_in_stat || null, power: d.stat_rate || null }));
  const grid = [];
  const plus = [];
  const minus = [];
  const add = (list, id) => id && !list.includes(id) && list.push(id);
  let price = null;
  let solar = false;
  let panels = false;
  const charge = [];
  const discharge = [];
  for (const src of prefs?.energy_sources || []) {
    if (src?.type === "solar") add(plus, src.stat_energy_from);
    if (src?.type === "battery") {
      add(plus, src.stat_energy_from);
      add(minus, src.stat_energy_to);
      add(discharge, src.stat_energy_from);
      add(charge, src.stat_energy_to);
    }
    if (src?.type === "solar" && src.stat_energy_from) panels = true;
    if (src?.stat_energy_from && (src.type === "solar" || src.type === "battery")) solar = true;
    if (src?.type !== "grid") continue;
    for (const f of [...(src.flow_to || []), src]) add(minus, f?.stat_energy_to);
    for (const f of [...(src.flow_from || []), src]) {
      add(grid, f?.stat_energy_from);
      add(plus, f?.stat_energy_from);
      if (price) continue;
      if (f?.entity_energy_price) price = { entity: f.entity_energy_price };
      else if (Number.isFinite(f?.number_energy_price)) price = { value: f.number_energy_price };
    }
  }
  return { devices, grid, price, plus, minus, solar, panels, charge, discharge };
};

// The home's consumption hour by hour (or day by day): the rows of the `plus` statistics minus those of `minus`, start
// by start, never below zero (solar production read a little after the export it fed, for instance).
export const erBalance = (stats, plus, minus) => {
  const by = new Map();
  for (const id of plus || []) erAddRows(by, stats?.[id]);
  for (const id of minus || []) erAddRows(by, stats?.[id], -1);
  return erRowsOf(by);
};

// `rows` added to `by` (a Map start → kWh), times `sign`.
export const erAddRows = (by, rows, sign = 1) => {
  for (const r of rows || []) if (Number.isFinite(r.change)) by.set(r.start, (by.get(r.start) || 0) + sign * r.change);
  return by;
};

// A Map start → kWh as statistics rows in time order, none below zero.
export const erRowsOf = (by) => [...by].map(([start, change]) => ({ start, change: Math.max(0, change) })).sort((a, b) => a.start - b.start);

// The devices whose consumption is already inside another listed device's (its upstream, `parent`), and those holding
// some: `nested` (Set of child stats) and `upstream` (Set of parent stats). A parent not listed is ignored.
export const erNesting = (devices) => {
  const listed = new Set(devices.map((d) => d.stat));
  const parentOf = new Map();
  for (const d of devices) {
    if (!d.parent || d.parent === d.stat || !listed.has(d.parent)) continue;
    // A link that would close a loop (A in B, B in A) is left out: each device is counted once.
    let p = d.parent;
    const seen = new Set([d.stat]);
    while (p && !seen.has(p)) {
      seen.add(p);
      p = parentOf.get(p);
    }
    if (!p) parentOf.set(d.stat, d.parent);
  }
  return { parentOf, nested: new Set(parentOf.keys()), upstream: new Set(parentOf.values()) };
};

// The direct downstream devices of each upstream device, from `parentOf` (erNesting): Map parent → [child].
export const erKidsOf = (parentOf) => {
  const kids = new Map();
  for (const [child, parent] of parentOf) kids.set(parent, [...(kids.get(parent) || []), child]);
  return kids;
};

// Every device under `stat`, however deep (`kidsOf`: erKidsOf).
export const erDescendants = (stat, kidsOf) => {
  const out = [];
  const stack = [...(kidsOf.get(stat) || [])];
  while (stack.length) {
    const id = stack.pop();
    out.push(id);
    stack.push(...(kidsOf.get(id) || []));
  }
  return out;
};

// The price of a device (`device_prices`, #10): its own, else its closest upstream device's, else `main`.
export const erTariff = (stat, parentOf, own, main) => {
  for (let p = stat; p; p = parentOf.get(p)) if (own?.[p]) return own[p];
  return main;
};

// A device's cost over [from, to) with each downstream device at its own price (#10): its kWh at its price (`pricingFor`,
// id → { prices, fixed, sun }), plus, for each direct downstream device, that device's cost (the same way) minus the same
// kWh at the upstream price — nothing when they share a price. Null without a price; never below zero.
export const erSettled = (stat, stats, from, to, kidsOf, pricingFor) => {
  const at = pricingFor(stat);
  let cost = erCost(stats?.[stat] || [], from, to, at);
  if (cost == null) return null;
  for (const child of kidsOf.get(stat) || []) {
    const own = erSettled(child, stats, from, to, kidsOf, pricingFor);
    const atParent = erCost(stats?.[child] || [], from, to, at);
    if (own != null && atParent != null) cost += own - atParent;
  }
  return Math.max(0, cost);
};

// The rest of upstream device `stat`, row by row: its rows minus what its direct downstream devices measure, all of
// them, whatever the ranking shows — each one's own rows, or what hangs under it where that is more (a meter of its own
// with nothing at that hour). Never below zero.
export const erRestRows = (stats, stat, kidsOf) => {
  const under = (id, sign) => {
    const by = new Map();
    for (const child of kidsOf.get(id) || []) for (const [t, v] of covered(child)) by.set(t, (by.get(t) || 0) + sign * v);
    return by;
  };
  const covered = (id) => {
    const map = erAddRows(new Map(), stats?.[id]);
    for (const [t, v] of under(id, 1)) if (v > (map.get(t) || 0)) map.set(t, v);
    return map;
  };
  const rest = erAddRows(new Map(), stats?.[stat]);
  for (const [t, v] of under(stat, -1)) rest.set(t, (rest.get(t) || 0) + v);
  return erRowsOf(rest);
};

// The price of the hours asked for one after the other, in time order: that hour's (`prices`), else the last one known
// before it, else `fixed`; undefined without any.
export const erPriceReader = ({ prices, fixed } = {}) => {
  const starts = prices?.size ? [...prices.keys()].sort((a, b) => a - b) : [];
  let i = 0;
  let last = fixed;
  return (t) => {
    while (i < starts.length && starts[i] <= t) last = prices.get(starts[i++]);
    return Number.isFinite(last) ? last : undefined;
  };
};

// The part of what goes in a battery that comes out, from its charge and discharge (Maps start → kWh, `starts` in time
// order). What it still holds is not lost: read where the most had come out of what went in, once a third of the charge
// is in, and never under ER_YIELD (a battery filled last night and barely used yet).
const ER_YIELD = 0.8;
const erYield = (into, from, starts) => {
  const total = starts.reduce((s, t) => s + Math.max(0, into.get(t) || 0), 0);
  let charged = 0;
  let given = 0;
  let best = ER_YIELD;
  for (const t of starts) {
    charged += Math.max(0, into.get(t) || 0);
    if (charged > 0) given += Math.max(0, from.get(t) || 0);
    if (charged > 0 && charged >= total / 3) best = Math.max(best, given / charged);
  }
  return Math.min(1, best);
};

// What the batteries hold, hour by hour: a Map start → { grid, price }, the part of what they give that came from the
// grid (0 to 1) and what a kWh of it cost when it went in. What goes in comes from the grid for what the home imports
// beyond its own use, as on the Energy dashboard — all of it without solar panels, or in an hour the grid meter did not
// record. The losses are spread on what comes out. Before the first charge known, a battery holds sun, or grid energy in
// a home without solar panels.
const erStored = (stats, src, home, bought, pricing) => {
  const sum = (ids) => (ids || []).reduce((by, id) => erAddRows(by, stats?.[id]), new Map());
  const into = sum(src.charge);
  const from = sum(src.discharge);
  const starts = [...new Set([...into.keys(), ...from.keys()])].sort((a, b) => a - b);
  const yields = erYield(into, from, starts);
  const priceAt = erPriceReader(pricing);
  const out = new Map();
  let held = 0;
  let grid = 0;
  let paid = 0;
  let last = { grid: src.panels ? 0 : 1 };
  for (const t of starts) {
    const charged = Math.max(0, into.get(t) || 0);
    const given = Math.max(0, from.get(t) || 0);
    const price = priceAt(t);
    if (charged > 0) {
      const allGrid = !src.panels || (src.grid.length > 0 && !bought.has(t));
      const byGrid = allGrid ? charged : Math.min(charged, Math.max(0, (bought.get(t) || 0) - (home.get(t) || 0)));
      held += charged * yields;
      grid += byGrid * yields;
      paid += byGrid * (price ?? 0);
    }
    if (held > 0.001) last = { grid: Math.min(1, grid / held), price: grid > 0 ? paid / grid : undefined };
    if (given <= 0) continue;
    out.set(t, { grid: last.grid, price: last.price ?? price });
    const left = held > 0 ? Math.max(0, 1 - given / held) : 0;
    held *= left;
    grid *= left;
    paid *= left;
  }
  return out;
};

// Where the home's consumption comes from, hour by hour (#34): a Map start → { sun, stored, price } — the parts (0 to 1)
// the sun supplied, through a battery or not, and a battery filled by the grid (`price`: what a kWh of it cost then, at
// `pricing`). The rest was bought in that hour; all of it in an hour the grid meter did not record.
// `home` for the whole home; `of` gives a device's: what is served first, or last for the devices of `after` (a list of
// energy sensors: a second meter in a row, which the sun reaches once the home is served) and what hangs under them.
export const erSun = (stats, src, after, parentOf, pricing) => {
  const set = new Set(after);
  const isLast = (id) => set.has(id) || erHasAncestor(id, set, parentOf);
  const last = new Map();
  for (const id of set) if (!erHasAncestor(id, set, parentOf)) erAddRows(last, stats?.[id]);
  const bought = erAddRows(new Map(), erBalance(stats, src.grid, []));
  const used = erAddRows(new Map(), erBalance(stats, src.plus, src.minus));
  const stored = erStored(stats, src, used, bought, pricing);
  const given = (src.discharge || []).reduce((by, id) => erAddRows(by, stats?.[id]), new Map());
  const sun = { home: new Map(), first: new Map(), last: new Map() };
  for (const [start, all] of used) {
    if (!(all > 0)) continue;
    const known = !src.grid.length || bought.has(start);
    const own = known ? Math.max(0, all - (bought.get(start) || 0)) : 0;
    const late = Math.min(all, Math.max(0, last.get(start) || 0));
    const first = all - late;
    const battery = stored.get(start);
    // The part of what the grid did not supply that is grid energy given back by a battery.
    const back = own > 0 && battery ? (Math.min(own, given.get(start) || 0) / own) * battery.grid : 0;
    const split = (share) => ({ sun: share * (1 - back), stored: share * back, price: battery?.price });
    sun.home.set(start, split(own / all));
    sun.first.set(start, split(first > 0 ? Math.min(1, own / first) : 0));
    sun.last.set(start, split(late > 0 ? Math.max(0, own - first) / late : 0));
  }
  return { home: sun.home, of: (id) => (isLast(id) ? sun.last : sun.first) };
};

// The closest ancestor of `stat` found in `among` (a Set), or null.
export const erShownAncestor = (stat, among, parentOf) => {
  for (let p = parentOf.get(stat); p; p = parentOf.get(p)) if (among.has(p)) return p;
  return null;
};

// The watts of a power sensor's state (W, kW or MW), null when it has no number.
export const erWatts = (state) => {
  const v = Number(state?.state);
  if (!Number.isFinite(v)) return null;
  const unit = String(state?.attributes?.unit_of_measurement || "W");
  return v * ({ kW: 1e3, MW: 1e6, GW: 1e9 }[unit] || 1);
};

// The ranked devices as rows (`list`, by kWh — or by watts on the Now tab): a downstream device hangs under its closest
// shown upstream one instead of ranking on its own, and the upstream row closes its group with the part none of them
// measures (`rest`).
export const erNest = (list, parentOf) => {
  const shown = new Set(list.map((i) => i.id));
  const kids = (parent) => {
    // Under its closest shown ancestor: an intermediate device with nothing used this period does not hide it
    const own = list.filter((i) => erShownAncestor(i.id, shown, parentOf) === parent.id).map((i) => ({ ...i, children: kids(i) }));
    if (!own.length) return own;
    const restKwh = parent.kwh - own.reduce((s, i) => s + i.kwh, 0);
    if (restKwh > 0.005) {
      const restCost = parent.cost != null && own.every((i) => i.cost != null) ? Math.max(0, parent.cost - own.reduce((s, i) => s + i.cost, 0)) : null;
      own.push({ rest: true, name: parent.name, kwh: restKwh, cost: restCost });
    }
    return own;
  };
  return list.filter((i) => !erHasAncestor(i.id, shown, parentOf)).map((i) => ({ ...i, children: kids(i) }));
};

// Whether `stat` has an ancestor in `among` (a Set), following `parentOf` (loops stopped).
export const erHasAncestor = (stat, among, parentOf) => erShownAncestor(stat, among, parentOf) !== null;

// The kWh of `rows` (recorder statistics, hourly or daily `change`) whose start is in [from, to).
export const erSum = (rows, from, to) => {
  let sum = 0;
  for (const r of rows || []) if (r.start >= from && r.start < to && Number.isFinite(r.change)) sum += r.change;
  return Math.max(0, sum);
};

// The cost of `rows` over [from, to): each hour at the price of that hour (the mean of the price statistics, `prices`,
// a Map start → price), else the last price known before it, else `fixed`. Null with no price at all. `sun` (a Map
// start → { sun, stored, price }, erSun): the sun's part of each hour costs nothing, a battery's what it cost to fill
// (`kwh`, with a price of 1: the kWh the sun did not supply).
export const erCost = (rows, from, to, { prices, fixed, sun, kwh } = {}) => {
  const hasPrices = prices && prices.size > 0;
  if (!hasPrices && !Number.isFinite(fixed)) return null;
  const priceAt = erPriceReader({ prices, fixed });
  let cost = 0;
  for (const r of [...(rows || [])].sort((a, b) => a.start - b.start)) {
    const price = priceAt(r.start);
    if (r.start < from || r.start >= to || !Number.isFinite(r.change) || r.change <= 0) continue;
    if (price === undefined) continue;
    const source = sun?.get(r.start);
    cost += r.change * (source ? (1 - source.sun - source.stored) * price + source.stored * ((kwh ? null : source.price) ?? price) : price);
  }
  return cost;
};

// What turns a price entity's unit into a price per kWh: €/MWh (Nord Pool) ÷ 1000, c/kWh or ct/kWh ÷ 100, €/Wh × 1000.
export const erPriceScale = (unit) => {
  const u = String(unit || "").replace(/\s/g, "").toLowerCase();
  const per = u.endsWith("/mwh") ? 0.001 : u.endsWith("/wh") ? 1000 : 1;
  const cents = /^(c|ct|cent|cents|¢|öre|ore|øre|gr|kop|коп|коп\.)\//.test(u) ? 0.01 : 1;
  return per * cents;
};

// The hourly mean prices of a price entity's statistics, as a Map start → price per kWh (`scale`: erPriceScale).
export const erPrices = (rows, scale = 1) => {
  const map = new Map();
  for (const r of rows || []) if (Number.isFinite(r.mean)) map.set(r.start, r.mean * scale);
  return map;
};

// The change from `prev` to `cur`: a share (0.12 = +12 %) and its direction, "up", "down" or "flat"; "new" when there
// was nothing before, "none" when there is nothing at all.
export const erTrend = (cur, prev) => {
  if (!(cur > 0) && !(prev > 0)) return { dir: "none", pct: 0 };
  if (!(prev > 0)) return { dir: "new", pct: 0 };
  const pct = (cur - prev) / prev;
  return { dir: pct > ER_FLAT ? "up" : pct < -ER_FLAT ? "down" : "flat", pct };
};

// An icon and a colour for a device, from its name or its entity id (in the card's languages), else a flash.
export const ER_KINDS = [
  [/water.?heater|boiler|chauffe.?eau|cumulus|ballon|warmwasser|boiler|calentador|termo|scaldabagno|bojler|водонагрев|бойлер|θερμοσίφων/i, "mdi:water-boiler", "#e67700"],
  [/wash|lave.?linge|waschmaschine|lavadora|lavatrice|wasmachine|pralk|máquina de lavar|стиральн|пральн|mosógép|pračk|pralni|veļas|πλυντήρι|mașin/i, "mdi:washing-machine", "#1c7ed6"],
  [/dish|lave.?vaisselle|spül|lavavajillas|lavastoviglie|vaatwas|zmywark|louça|посудомо|mosogató|myčk|pomivaln|trauku|πιάτων|vase/i, "mdi:dishwasher", "#1c7ed6"],
  [/dry|sèche|trockner|secadora|asciugatrice|droger|suszark|сушил|szárító|sušičk|sušiln|žāvēt|στεγνωτ|uscăt/i, "mdi:tumble-dryer", "#7048e8"],
  [/oven|four|backofen|horno|forno|oven|piekarnik|духов|sütő|trouba|pečic|cepeškrāsn|φούρνο|cuptor|cooktop|hob|plaque|induction|herd|stove/i, "mdi:stove", "#d6336c"],
  [/fridge|frigo|réfrig|kühl|nevera|frigorifero|koelkast|lodówk|frigorífico|холодил|hűtő|lednic|chladnič|hladilnik|ledusskap|ψυγείο|frigider|freezer|congél/i, "mdi:fridge", "#0c8599"],
  [/air.?con|\bac\b|clim|klima|aire acondicionado|condizionat|airco|klimatyz|ar condicionado|кондиц|légkond|klimati|kondicion|κλιματισ|aer condiționat/i, "mdi:air-conditioner", "#0c8599"],
  [/heat|radiat|chauff|heiz|calefac|riscald|verwarm|grzej|aquec|отопл|обігр|fűt|topen|kúren|ogrev|apkur|θέρμαν|încălz|pac\b|pump/i, "mdi:radiator", "#e8590c"],
  [/\bev\b|car|voiture|charger|borne|wallbox|auto|coche|laadpaal|ładowark|carro|машин|заряд|autó|nabíj|polnil|uzlād|φορτιστ|mașin/i, "mdi:car-electric", "#37b24d"],
  [/pc|computer|ordinateur|desktop|server|serveur|nas|rechner|ordenador|computador|компьют|számítóg|počítač|računal|dators|υπολογισ|calculator/i, "mdi:desktop-tower", "#495057"],
  [/tv|télé|tele|fernseh|televis|телевиз|телевіз|tévé|televiz|τηλεόρ/i, "mdi:television", "#7048e8"],
  [/light|lumi|lampe|licht|luz|luce|lamp|lamp|światł|свет|світл|lámp|světl|svetl|gaism|φως|lumin/i, "mdi:lightbulb", "#f59f00"],
];

export const erKind = (text) => {
  const s = String(text || "");
  const hit = ER_KINDS.find(([re]) => re.test(s));
  return hit ? { icon: hit[1], color: hit[2] } : { icon: "mdi:flash", color: "#c77700" };
};

// A device's name: the config's, the Energy dashboard's, its device's, the sensor's.
export const erName = (hass, stat, given) => {
  if (given) return given;
  const reg = hass?.entities?.[stat];
  const dev = reg?.device_id ? hass?.devices?.[reg.device_id] : null;
  return dev?.name_by_user || dev?.name || hass?.states?.[stat]?.attributes?.friendly_name || stat;
};

// ── Device detail (#12) ──────────────────────────────────────────────────────
// What a tap on a device does (`tap_action`): its detail popup (the default), Home Assistant's more-info, or nothing.
// Home Assistant's own form (`{ action: more-info }`) is read too.
export const ER_TAPS = ["details", "more-info", "none"];
export const erTapAction = (v) => {
  const a = v && typeof v === "object" ? v.action : v;
  return ER_TAPS.includes(a) ? a : "details";
};

// The Lovelace card a device's popup shows instead of the built-in detail: the device's own — in `popup_cards` (a map
// sensor → card), else on its line of `entities` — else the card's `popup_card`; null when there is none.
export const erPopupCard = (config, stat) => {
  const card = (c) => (c && typeof c === "object" && !Array.isArray(c) ? c : null);
  const map = card(config?.popup_cards);
  const own = (config?.entities || []).find((e) => e && typeof e === "object" && e.entity === stat && card(e.popup_card));
  return card(map?.[stat]) || own?.popup_card || card(config?.popup_card);
};

// The entities of device `dev`, as [id, entry]: the registry gone through once per version of it, not at each update of
// Home Assistant while a popup is open.
const erRegistry = new WeakMap();
const erEntitiesOf = (entities, dev) => {
  let by = erRegistry.get(entities);
  if (!by) {
    by = new Map();
    for (const e of Object.entries(entities)) {
      const id = e[1]?.device_id;
      if (id) by.set(id, [...(by.get(id) || []), e]);
    }
    erRegistry.set(entities, by);
  }
  return by.get(dev) || [];
};

// The switch of a device, for its detail popup's Turn off / Turn on button (#24): the config's — `switches` (a map
// sensor → entity), else `switch` on its line of `entities`; `false` there for no button, `switches: false` for none at
// all — else the switch of the same Home Assistant device, when it is plainly the one that cuts its power: named after
// the energy sensor (switch.plug for sensor.plug_energy, the longest such name on a power strip), or alone on the
// device as an outlet or under the device's own name. A child lock or an indicator light is never taken for it.
export const erSwitch = (hass, config, stat) => {
  const map = config?.switches;
  if (map === false) return null;
  const line = (config?.entities || []).find((e) => e && typeof e === "object" && e.entity === stat);
  const set = map?.[stat] ?? line?.switch;
  if (set != null) return typeof set === "string" && set.includes(".") ? set : null;
  const dev = hass?.entities?.[stat]?.device_id;
  if (!dev) return null;
  const mine = erEntitiesOf(hass.entities, dev);
  const found = mine.filter(([id, e]) => id.startsWith("switch.") && !e.entity_category && !e.hidden && hass.states?.[id]).map(([id]) => id);
  const base = stat.slice(stat.indexOf(".") + 1);
  const named = found.filter((id) => base.startsWith(`${id.slice(7)}_`)).sort((a, b) => b.length - a.length);
  if (named.length) return named[0];
  // Several energy sensors on the device (a meter with a relay): nothing tells which one the switch cuts.
  const meters = mine.filter(([id]) => hass.states?.[id]?.attributes?.device_class === "energy").length;
  if (found.length !== 1 || meters > 1) return null;
  const at = hass.states[found[0]].attributes || {};
  const d = hass.devices?.[dev];
  return at.device_class === "outlet" || (at.friendly_name && at.friendly_name === (d?.name_by_user || d?.name)) ? found[0] : null;
};

// `value` with `$entity` and `$name` replaced by the device's in every string, however deep (keys are left alone).
export const erSubst = (value, vars) => {
  if (typeof value === "string") return value.replace(/\$(entity|name)\b/g, (m, k) => vars[k] ?? m);
  if (Array.isArray(value)) return value.map((v) => erSubst(v, vars));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, erSubst(v, vars)]));
  return value;
};

// The edges of a chart's bars from `start` (a period's first midnight in `tz`): the hours of a day, the days of a week
// or of a month, the months of a year; one more edge than bars. `rolling` (its days, #16): a bar per day, or twelve
// bars of about a month for the last 365 days.
export const erEdges = (period, start, tz, rolling = 0) => {
  const w = erWall(start, tz);
  if (rolling) {
    const bars = period === "year" ? 12 : rolling;
    return Array.from({ length: bars + 1 }, (_, i) => erDayStart(w.y, w.m, w.d + Math.round((i * rolling) / bars), tz));
  }
  if (period === "year") return Array.from({ length: 13 }, (_, i) => erDayStart(w.y, i, 1, tz));
  if (period === "month") return Array.from({ length: new Date(w.y, w.m + 1, 0).getDate() + 1 }, (_, i) => erDayStart(w.y, w.m, w.d + i, tz));
  if (period === "week") return Array.from({ length: 8 }, (_, i) => erDayStart(w.y, w.m, w.d + i, tz));
  const end = erDayStart(w.y, w.m, w.d + 1, tz);
  const edges = [];
  for (let t = start; t < end; t += 3600000) edges.push(t);
  return [...edges, end];
};

// The kWh of `rows` in each bar between `edges`; null for a bar that starts at or after `upTo` (still to come).
export const erBuckets = (rows, edges, upTo = Number.POSITIVE_INFINITY) =>
  edges.slice(0, -1).map((from, i) => (from >= upTo ? null : erSum(rows, from, edges[i + 1])));

// A device's chart over a period (`range`: erRange): its bars so far (`cur`, null for the bars to come), the whole
// period before (`prev`, drawn dotted), and the bar of the moment (`now`, the last one begun).
export const erSeries = (period, rows, range, tz) => {
  const edges = erEdges(period, range.start, tz, range.rolling);
  const now = edges.findIndex((t, i) => i < edges.length - 1 && range.end > t && range.end <= edges[i + 1]);
  return { edges, cur: erBuckets(rows, edges, range.end), prev: erBuckets(rows, erEdges(period, range.prev, tz, range.rolling), range.start), now };
};
