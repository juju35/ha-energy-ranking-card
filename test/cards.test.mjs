import assert from "node:assert/strict";
import { test } from "node:test";
import { H, makeHass, NOW, PREFS } from "./hass.mjs";
import { fakeNode, load } from "./load.mjs";

const er = load({ now: NOW });
const { cards } = er;
const json = (v) => JSON.parse(JSON.stringify(v));
const settle = () => new Promise((r) => setTimeout(r, 0));
const at = (m, d, h = 0, y = 2026) => new Date(y, m - 1, d, h).getTime();

// A card whose shadow root answers every selector with nodes recording their click listeners; the statistics fetched
// (callWS) before the test reads it.
const make = async (tag, config = {}, hass = makeHass()) => {
  const card = new cards[tag]();
  card.attachShadow();
  const nodes = {};
  card.shadowRoot.querySelector = (s) => (nodes[s] ||= fakeNode());
  card.setConfig({ type: `custom:${tag}`, ...config });
  card.hass = hass;
  for (let i = 0; i < 4; i++) await settle();
  return card;
};

test("both cards are registered, with their editors and a picker entry", () => {
  for (const tag of ["energy-ranking-card", "energy-ranking-mini-card"]) {
    assert.ok(er.customElements.get(tag), tag);
    assert.ok(er.customElements.get(`${tag}-editor`), `${tag}-editor`);
  }
  assert.deepEqual(json(er.window.customCards.map((c) => c.type)), ["energy-ranking-card", "energy-ranking-mini-card"]);
  assert.ok(er.window.customCards.every((c) => c.preview === true));
  assert.deepEqual(json(cards["energy-ranking-card"].getStubConfig(makeHass())), {});
});

test("periods: today, this week from Monday, this month, and the same stretch before", () => {
  assert.deepEqual(json(er.erRange("day", NOW, 1)), { start: at(11, 27), end: NOW, prev: at(11, 26), prevEnd: at(11, 26, 14) });
  assert.deepEqual(json(er.erRange("week", NOW, 1)), { start: at(11, 23), end: NOW, prev: at(11, 16), prevEnd: at(11, 20, 14) });
  assert.deepEqual(json(er.erRange("week", NOW, 0)).start, at(11, 22), "a week starting on Sunday");
  const month = er.erRange("month", NOW, 1);
  assert.equal(month.start, at(11, 1));
  assert.equal(month.prev, at(10, 1));
  assert.equal(month.prevEnd, at(10, 1) + (NOW - at(11, 1)));
  // On 31 March, last month (February) is cut at its end.
  const march = er.erRange("month", at(3, 31, 12, 2027), 1);
  assert.equal(march.prevEnd, at(3, 1, 0, 2027));
  // This year since 1 January, last year up to the same point.
  const year = er.erRange("year", NOW, 1);
  assert.equal(year.start, at(1, 1));
  assert.equal(year.prev, at(1, 1, 0, 2025));
  assert.equal(year.prevEnd, at(1, 1, 0, 2025) + (NOW - at(1, 1)));
  assert.equal(year.today, at(11, 27));
  assert.deepEqual(json(year.prevDay), [at(11, 27, 0, 2025), at(11, 28, 0, 2025)]);
  assert.equal(er.erStep("year"), "day");
  assert.equal(er.erStep("month"), "hour");
  assert.equal(er.erFirstDay({ locale: { first_weekday: "sunday" } }), 0);
  assert.equal(er.erFirstDay({ locale: { first_weekday: "language" } }), 1);
});

test("periods in Home Assistant's time zone", () => {
  // 27 November 2026, 14:00 UTC: 09:00 in New York (UTC-5), 23:00 in Tokyo (UTC+9).
  const t = Date.UTC(2026, 10, 27, 14);
  assert.equal(er.erRange("day", t, 1, "America/New_York").start, Date.UTC(2026, 10, 27, 5));
  assert.equal(er.erRange("year", t, 1, "America/New_York").start, Date.UTC(2026, 0, 1, 5));
  assert.equal(er.erRange("day", t, 1, "Asia/Tokyo").start, Date.UTC(2026, 10, 26, 15));
  // Across a change of offset: the week of 2 November 2026 in New York starts on Monday at 00:00 EST.
  assert.equal(er.erRange("week", Date.UTC(2026, 10, 4, 12), 1, "America/New_York").start, Date.UTC(2026, 10, 2, 5));
  assert.equal(er.erRange("month", Date.UTC(2026, 10, 4, 12), 1, "America/New_York").prev, Date.UTC(2026, 9, 1, 4), "1 October, still on summer time");
  assert.equal(er.erTz({ config: { time_zone: "Europe/Paris" }, locale: {} }), "Europe/Paris");
  assert.equal(er.erTz({ config: { time_zone: "Europe/Paris" }, locale: { time_zone: "local" } }), undefined);
  assert.equal(er.erRange("day", t, 1, "Not/AZone").start, er.erRange("day", t, 1).start, "an unknown zone falls back to the browser's");
});

test("the Energy dashboard: devices, grid import, price and the home's consumption, old and new formats", () => {
  const old = er.erFromPrefs({
    energy_sources: [
      { type: "grid", flow_from: [{ stat_energy_from: "sensor.a", entity_energy_price: "sensor.price" }, { stat_energy_from: "sensor.b" }], flow_to: [{ stat_energy_to: "sensor.out" }] },
      { type: "solar", stat_energy_from: "sensor.pv" },
      { type: "battery", stat_energy_from: "sensor.bat_out", stat_energy_to: "sensor.bat_in" },
    ],
    device_consumption: [{ stat_consumption: "sensor.x", name: "Kettle" }, {}],
  });
  assert.deepEqual(json(old), {
    devices: [{ stat: "sensor.x", name: "Kettle", parent: null }],
    grid: ["sensor.a", "sensor.b"],
    price: { entity: "sensor.price" },
    plus: ["sensor.a", "sensor.b", "sensor.pv", "sensor.bat_out"],
    minus: ["sensor.out", "sensor.bat_in"],
  });
  const neu = er.erFromPrefs({ energy_sources: [{ type: "grid", stat_energy_from: "sensor.c", stat_energy_to: "sensor.d", number_energy_price: 0.2 }] });
  assert.deepEqual(json(neu), { devices: [], grid: ["sensor.c"], price: { value: 0.2 }, plus: ["sensor.c"], minus: ["sensor.d"] });
  assert.deepEqual(json(er.erFromPrefs(null)), { devices: [], grid: [], price: null, plus: [], minus: [] });
});

test("the home's consumption: imports and production minus exports and charge, hour by hour, never below zero", () => {
  const stats = {
    grid: [{ start: 0, change: 0.2 }, { start: H, change: 0.1 }],
    pv: [{ start: 0, change: 2 }, { start: H, change: 1 }],
    out: [{ start: 0, change: 0.5 }, { start: H, change: 3 }],
  };
  const rows = er.erBalance(stats, ["grid", "pv"], ["out"]);
  assert.deepEqual(json(rows.map((r) => [r.start, Number(r.change.toFixed(3))])), [[0, 1.7], [H, 0]]);
  assert.deepEqual(json(er.erBalance({}, ["grid"], [])), []);
});

test("sums, costs at a fixed or an hourly price, trends, kinds", () => {
  const rows = [0, 1, 2, 3].map((i) => ({ start: i * H, change: 1 }));
  assert.equal(er.erSum(rows, H, 3 * H), 2);
  assert.equal(er.erCost(rows, 0, 4 * H, { fixed: 0.2 }).toFixed(2), "0.80");
  const prices = er.erPrices([{ start: 0, mean: 0.1 }, { start: 2 * H, mean: 0.5 }]);
  // Hour 1 keeps the price of hour 0; hours 2 and 3 cost 0.5.
  assert.equal(er.erCost(rows, 0, 4 * H, { prices, fixed: 9 }).toFixed(2), "1.20");
  assert.equal(er.erCost(rows, 0, 4 * H, {}), null);
  assert.equal(er.erPriceScale("EUR/MWh"), 0.001);
  assert.equal(er.erPriceScale("c/kWh"), 0.01);
  assert.equal(er.erPriceScale("€/kWh"), 1);
  assert.equal(er.erPrices([{ start: 0, mean: 120 }], 0.001).get(0), 0.12);
  assert.deepEqual(json(er.erTrend(112, 100)), { dir: "up", pct: 0.12 });
  assert.equal(er.erTrend(80, 100).dir, "down");
  assert.equal(er.erTrend(102, 100).dir, "flat");
  assert.equal(er.erTrend(5, 0).dir, "new");
  assert.equal(er.erTrend(0, 0).dir, "none");
  assert.equal(er.erKind("Chauffe-eau sensor.cumulus").icon, "mdi:water-boiler");
  assert.equal(er.erKind("Lave-linge").icon, "mdi:washing-machine");
  assert.equal(er.erKind("Kühlschrank").icon, "mdi:fridge");
  assert.equal(er.erKind("Something").icon, "mdi:flash");
});

test("full card: the devices ranked, their kWh, cost and trend, the other line and the totals", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  assert.deepEqual(hass.ws.map((m) => m.type), ["energy/get_prefs", "recorder/statistics_during_period"]);
  const req = hass.ws[1];
  assert.equal(req.period, "hour");
  assert.deepEqual(json(req.units), { energy: "kWh" });
  assert.equal(Date.parse(req.start_time), at(11, 26));
  const m = card._items;
  assert.equal(m.state, "ok");
  assert.deepEqual(json(m.items.map((i) => [i.name, Number(i.kwh.toFixed(1))])), [
    ["Water heater", 3.8],
    ["Washing machine", 2.1],
    ["Oven", 1.6],
    ["Fridge", 1.2],
    ["Air conditioner", 0.9],
  ]);
  assert.equal(m.items[0].icon, "mdi:water-boiler");
  assert.equal(m.items[0].trend.dir, "up");
  assert.equal(m.items[1].trend.dir, "flat");
  assert.equal(m.items[2].trend.dir, "down");
  // The desk PC (beyond max_items) and what no device measures: 14.2 - 9.6 kWh.
  assert.equal(m.other.kwh.toFixed(1), "4.6");
  assert.equal(m.total.cost.toFixed(2), "2.77");
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /<ha-card class="lvl-up">/);
  assert.match(html, /<span class="bpt">\+12% vs yesterday<\/span>/);
  assert.match(html, /<div class="subt">Today · 14\.2 kWh · €2\.77<\/div>/);
  assert.match(html, /<span class="rkwh">3\.8 kWh<\/span><span class="rc">€0\.74<ha-icon class="tr tr-up"/);
  assert.match(html, /Other and unmeasured/);
  assert.match(html, /<span class="price">€0\.1952\/kWh<\/span>/);
  assert.match(html, /class="tab on" data-p="day" aria-pressed="true">Day</);
});

test("a tab asks for its period and shows it", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  const tabs = ["day", "week", "month"].map((p) => ({ dataset: { p }, addEventListener(_t, fn) { this.fn = fn; } }));
  card.shadowRoot.querySelectorAll = (s) => (s.includes(".tab[data-p]") ? tabs : []);
  card._bindAfter(card.shadowRoot);
  tabs[1].fn({ stopPropagation() {} });
  for (let i = 0; i < 4; i++) await settle();
  const req = hass.ws.at(-1);
  assert.equal(Date.parse(req.start_time), at(11, 16));
  assert.equal(hass.ws.filter((m) => m.type === "energy/get_prefs").length, 1, "the settings are read once");
  assert.equal(card._items.period, "week");
  assert.match(card.shadowRoot.innerHTML, /This week · 14\.2 kWh/);
  assert.match(card.shadowRoot.innerHTML, /\+12% vs last week/);
});

test("the year tab reads daily statistics, today and the same day last year hour by hour", async () => {
  const hass = makeHass();
  // 1 kWh a day for every device (daily rows), 0.1 kWh an hour on the two days read hourly.
  const days = (from, to) => {
    const rows = [];
    for (let d = new Date(from); d.getTime() < to; d.setDate(d.getDate() + 1)) rows.push({ start: d.getTime(), change: 1 });
    return rows;
  };
  const hours = (from, to) => Array.from({ length: Math.round((to - from) / H) }, (_, i) => ({ start: from + i * H, change: 0.1 }));
  hass.callWS = async (msg) => {
    hass.ws.push(msg);
    if (msg.type === "energy/get_prefs") return PREFS;
    const from = Date.parse(msg.start_time);
    const to = Date.parse(msg.end_time);
    const rows = msg.period === "day" ? days(from, to) : hours(from, to);
    return Object.fromEntries(msg.statistic_ids.map((id) => [id, rows]));
  };
  const card = await make("energy-ranking-card", { period: "year" }, hass);
  const reqs = hass.ws.filter((m) => m.type === "recorder/statistics_during_period");
  assert.deepEqual(json(reqs.map((m) => [m.period, Date.parse(m.start_time), Date.parse(m.end_time)])), [
    ["day", at(1, 1, 0, 2025), NOW],
    ["hour", at(11, 27, 0, 2025), at(11, 27, 14, 2025)],
    ["hour", at(11, 27), NOW],
  ]);
  const m = card._items;
  assert.equal(m.period, "year");
  // 330 whole days (1 January to 26 November) + 14 hours, the same in both years: stable, not "down".
  assert.equal(m.items[0].kwh.toFixed(1), "331.4");
  assert.equal(m.items[0].prev.toFixed(1), "331.4");
  assert.equal(m.items[0].trend.dir, "flat");
  assert.match(card.shadowRoot.innerHTML, /This year/);
  assert.match(card.shadowRoot.innerHTML, /class="tab on" data-p="year" aria-pressed="true">Year</);
});

test("sensors of the config, a total sensor and an hourly price entity", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {
    entities: [{ entity: "sensor.oven_energy", name: "Kitchen oven" }, "sensor.fridge_energy"],
    total_entity: "sensor.grid_import",
    price_entity: "sensor.price",
    show_other: false,
  }, hass);
  assert.ok(!hass.ws.some((m) => m.type === "energy/get_prefs"), "no Energy dashboard needed");
  assert.deepEqual(json(hass.ws[0].statistic_ids), ["sensor.oven_energy", "sensor.fridge_energy", "sensor.grid_import", "sensor.price"]);
  const m = card._items;
  assert.deepEqual(json(m.items.map((i) => i.name)), ["Kitchen oven", "Fridge"]);
  assert.equal(m.other, null);
  // No price statistics in the mock: the price entity's state (0.25) applies.
  assert.equal(m.items[0].cost.toFixed(2), "0.40");
  assert.match(card.shadowRoot.innerHTML, /€0\.25\/kWh/);
});

test("no devices, nothing used, and no costs", async () => {
  const empty = await make("energy-ranking-card", {}, makeHass({ prefs: {} }));
  assert.equal(empty._items.state, "nosource");
  assert.match(empty.shadowRoot.innerHTML, /No devices: add them to the Energy dashboard/);
  const zero = await make("energy-ranking-card", {}, makeHass({ specs: {} }));
  assert.equal(zero._items.state, "none");
  assert.match(zero.shadowRoot.innerHTML, /<ha-card class="lvl-none">/);
  assert.match(zero.shadowRoot.innerHTML, /No energy used in this period/);
  const free = await make("energy-ranking-card", { show_cost: false });
  assert.doesNotMatch(free.shadowRoot.innerHTML, /€/);
});

test("mini card: the trend, the device in the lead and the total cost on two lines", async () => {
  const card = await make("energy-ranking-mini-card");
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /<ha-card class="lvl-up bn">/);
  assert.match(html, /<span class="bpt">\+12% vs yesterday<\/span>/);
  assert.match(html, /<button class="subt evt" data-id="sensor\.water_heater_energy"[^>]*>Water heater leads · 3\.8 kWh of 14\.2 kWh · €2\.77<\/button>/);
  card._zoomed = true;
  card._sig = null;
  card._render();
  assert.match(card.shadowRoot.innerHTML, /class="list"/);
});

test("the rows open their entity's details", async () => {
  const card = await make("energy-ranking-card");
  const events = [];
  card.dispatchEvent = (e) => events.push(e.detail?.entityId);
  const rows = [{ dataset: { id: "sensor.oven_energy" }, addEventListener(_type, fn) { this.fn = fn; } }];
  card.shadowRoot.querySelectorAll = (s) => (s.includes(".row[data-id]") ? rows : []);
  card._bindAfter(card.shadowRoot);
  rows[0].fn();
  assert.deepEqual(events, ["sensor.oven_energy"]);
});

test("translations: every language has every English key", () => {
  const en = Object.keys(er.ER_I18N.en);
  for (const [lang, table] of Object.entries(er.ER_I18N)) assert.deepEqual(en.filter((k) => !(k in table)), [], lang);
  assert.equal(Object.keys(er.ER_I18N).length, 22);
});

test("the editor writes only what differs from the defaults", () => {
  const ed = new (er.customElements.get("energy-ranking-card-editor"))();
  ed.setConfig({ type: "custom:energy-ranking-card" });
  ed.hass = makeHass();
  const form = ed.children[0];
  const names = form.schema.flatMap((s) => (s.schema ? s.schema.map((x) => x.name) : [s.name]));
  for (const n of ["period", "entities", "total_entity", "max_items", "price", "price_entity", "currency", "show_tabs", "show_other", "show_cost", "illustration_theme", "language"])
    assert.ok(names.includes(n), n);
  let out;
  ed.dispatchEvent = (e) => (out = e.detail.config);
  form.listeners["value-changed"]({ detail: { value: { type: "custom:energy-ranking-card", period: "day", max_items: 5, show_tabs: true, price: 0.2 } } });
  assert.deepEqual(json(out), { type: "custom:energy-ranking-card", price: 0.2 });
  const mini = new (er.customElements.get("energy-ranking-mini-card-editor"))();
  mini.setConfig({ type: "custom:energy-ranking-mini-card" });
  mini.hass = makeHass();
  assert.ok(mini.children[0].schema.some((s) => s.name === "zoom"));
});

test("another language: the card's texts and its numbers", async () => {
  const card = await make("energy-ranking-card", { language: "fr" });
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /Plus gros consommateurs/);
  assert.match(html, /Aujourd&#39;hui · 14,2 kWh · 2,77/);
  assert.match(html, /vs hier/);
});

test("upstream devices (included_in_stat): each kWh counted once, upstream hidden on demand (#3)", async () => {
  const specs = {
    "sensor.ups": { cur: 10, prev: 10 },
    "sensor.server": { cur: 6.5, prev: 6 },
    "sensor.switch": { cur: 1, prev: 1 },
    "sensor.ap": { cur: 0.5, prev: 0.5 },
  };
  const prefs = {
    energy_sources: [],
    device_consumption: [
      { stat_consumption: "sensor.ups", name: "UPS" },
      { stat_consumption: "sensor.server", name: "Server", included_in_stat: "sensor.ups" },
      { stat_consumption: "sensor.switch", name: "Switch", included_in_stat: "sensor.ups" },
      { stat_consumption: "sensor.ap", name: "Access points", included_in_stat: "sensor.ups" },
    ],
  };
  const card = await make("energy-ranking-card", {}, makeHass({ prefs, specs }));
  let m = card._items;
  // The downstream devices hang under the UPS, the part none of them measures closes the group.
  assert.deepEqual(json(m.items.map((i) => i.name)), ["UPS"]);
  assert.deepEqual(json(m.items[0].children.map((i) => i.name)), ["Server", "Switch", "Access points", "UPS"]);
  assert.equal(m.items[0].children[3].rest, true);
  assert.equal(m.items[0].children[3].kwh.toFixed(1), "2.0");
  assert.equal(m.total.kwh.toFixed(1), "10.0");
  assert.equal(m.other, null);
  const html = card.shadowRoot.innerHTML;
  assert.match(html, /class="kids"/);
  assert.match(html, /<button class="kid" data-id="sensor.server"/);
  assert.match(html, /Rest of UPS/);
  // Hidden: what the UPS powers is ranked, its unmeasured part is in Other.
  const hidden = await make("energy-ranking-card", { hide_upstream: true }, makeHass({ prefs, specs }));
  m = hidden._items;
  assert.deepEqual(json(m.items.map((i) => i.name)), ["Server", "Switch", "Access points"]);
  assert.equal(m.total.kwh.toFixed(1), "10.0");
  assert.equal(m.other.kwh.toFixed(1), "2.0");
  // Only the downstream devices fit in max_items: they are counted, the rest of the UPS goes to Other.
  const two = await make("energy-ranking-card", { max_items: 2, entities: [{ entity: "sensor.ups" }, { entity: "sensor.server", included_in: "sensor.ups" }, { entity: "sensor.switch", included_in: "sensor.ups" }] }, makeHass({ prefs, specs }));
  assert.deepEqual(json(two._items.items.map((i) => i.id)), ["sensor.ups"], "max_items counts the rows, not what hangs under them");
  assert.equal(two._items.other, null);
  assert.equal(two._items.total.kwh.toFixed(1), "10.0");
});

test("upstream devices: an intermediate device with nothing used, and a loop, hide nothing (#3)", async () => {
  const specs = { "sensor.plug": { cur: 12, prev: 12 }, "sensor.ups": { cur: 0, prev: 0 }, "sensor.server": { cur: 6, prev: 6 }, "sensor.a": { cur: 2, prev: 2 }, "sensor.b": { cur: 1, prev: 1 } };
  const prefs = {
    energy_sources: [],
    device_consumption: [
      { stat_consumption: "sensor.plug", name: "Plug" },
      { stat_consumption: "sensor.ups", name: "UPS", included_in_stat: "sensor.plug" },
      { stat_consumption: "sensor.server", name: "Server", included_in_stat: "sensor.ups" },
      { stat_consumption: "sensor.a", name: "A", included_in_stat: "sensor.b" },
      { stat_consumption: "sensor.b", name: "B", included_in_stat: "sensor.a" },
    ],
  };
  const m = (await make("energy-ranking-card", {}, makeHass({ prefs, specs })))._items;
  assert.deepEqual(json(m.items.map((i) => i.name)), ["Plug", "B"]);
  assert.deepEqual(json(m.items[0].children.map((i) => i.name)), ["Server", "Plug"], "the server under the plug, then the rest");
  assert.deepEqual(json(m.items[1].children.map((i) => i.name)), ["A"], "the loop broken once");
});

test("solar and a battery: the total is the home's consumption, not the grid import alone (#10)", async () => {
  const specs = {
    "sensor.heat_pump": { cur: 6, prev: 6 },
    "sensor.tv": { cur: 0.5, prev: 0.5 },
    "sensor.grid_in": { cur: 0.3, prev: 4 },
    "sensor.pv": { cur: 9, prev: 3 },
    "sensor.grid_out": { cur: 1.5, prev: 0.5 },
    "sensor.bat_out": { cur: 1, prev: 0 },
    "sensor.bat_in": { cur: 0.8, prev: 0 },
  };
  const prefs = {
    energy_sources: [
      { type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }], flow_to: [{ stat_energy_to: "sensor.grid_out" }] },
      { type: "solar", stat_energy_from: "sensor.pv" },
      { type: "battery", stat_energy_from: "sensor.bat_out", stat_energy_to: "sensor.bat_in" },
    ],
    device_consumption: [{ stat_consumption: "sensor.heat_pump", name: "Heat pump" }, { stat_consumption: "sensor.tv", name: "TV" }],
  };
  const card = await make("energy-ranking-card", {}, makeHass({ prefs, specs }));
  const m = card._items;
  // 0.3 + 9 + 1 - 1.5 - 0.8 = 8 kWh used at home today; 4 + 3 - 0.5 = 6.5 yesterday.
  assert.equal(m.total.kwh.toFixed(1), "8.0");
  assert.equal(m.total.prev.toFixed(1), "6.5");
  assert.equal(m.other.kwh.toFixed(1), "1.5");
  assert.equal(m.total.cost.toFixed(2), "2.40");
  assert.match(card.shadowRoot.innerHTML, /<div class="subt">Today · 8\.0 kWh · €2\.40<\/div>/);
  // Without the solar and battery meters, never less than the devices: 6.5 kWh, not 0.3.
  const bare = await make("energy-ranking-card", {}, makeHass({ prefs: { ...prefs, energy_sources: [prefs.energy_sources[0]] }, specs }));
  assert.equal(bare._items.total.kwh.toFixed(1), "6.5");
  assert.equal(bare._items.other, null);
});

test("device_prices: a device, and what hangs under it, at its own price; the total cost follows (#10)", async () => {
  const specs = {
    "sensor.heat_pump": { cur: 6, prev: 6 },
    "sensor.heating": { cur: 4, prev: 4 },
    "sensor.ev": { cur: 10, prev: 10 },
    "sensor.tv": { cur: 1, prev: 1 },
    "sensor.grid_in": { cur: 20, prev: 20 },
  };
  const prefs = {
    energy_sources: [{ type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }] }],
    device_consumption: [
      { stat_consumption: "sensor.heat_pump", name: "Heat pump" },
      { stat_consumption: "sensor.heating", name: "Heating", included_in_stat: "sensor.heat_pump" },
      { stat_consumption: "sensor.ev", name: "Wallbox" },
      { stat_consumption: "sensor.tv", name: "TV" },
    ],
  };
  const hass = makeHass({ prefs, specs });
  hass.states["sensor.ev_tariff"] = { entity_id: "sensor.ev_tariff", state: "15", attributes: { unit_of_measurement: "ct/kWh" } };
  const card = await make("energy-ranking-card", { device_prices: { "sensor.heat_pump": "0,2", "sensor.ev": "sensor.ev_tariff" } }, hass);
  assert.ok(hass.ws.at(-1).statistic_ids.includes("sensor.ev_tariff"), "the price entity's statistics are asked for");
  const m = card._items;
  const cost = (id) => m.items.find((i) => i.id === id).cost.toFixed(2);
  assert.equal(cost("sensor.ev"), "1.50");
  assert.equal(cost("sensor.heat_pump"), "1.20");
  assert.equal(m.items.find((i) => i.id === "sensor.heat_pump").children[0].cost.toFixed(2), "0.80", "downstream: the upstream device's price");
  assert.equal(cost("sensor.tv"), "0.30");
  // 20 kWh at 0.30 = 6.00, minus 10 kWh EV at 0.15 instead of 0.30 and 6 kWh heat pump at 0.20 instead of 0.30.
  assert.equal(m.total.cost.toFixed(2), "3.90");
  assert.equal(m.other.cost.toFixed(2), "0.90");
});

test("device_prices on a downstream device only: its upstream device and its rest stay right (#10)", async () => {
  const specs = {
    "sensor.wallbox": { cur: 12, prev: 12 },
    "sensor.car_a": { cur: 10, prev: 10 },
    "sensor.car_b": { cur: 2, prev: 2 },
    "sensor.grid_in": { cur: 20, prev: 20 },
  };
  const prefs = {
    energy_sources: [{ type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }] }],
    device_consumption: [
      { stat_consumption: "sensor.wallbox", name: "Wallbox" },
      { stat_consumption: "sensor.car_a", name: "Car A", included_in_stat: "sensor.wallbox" },
      { stat_consumption: "sensor.car_b", name: "Car B", included_in_stat: "sensor.wallbox" },
    ],
  };
  const card = await make("energy-ranking-card", { device_prices: { "sensor.car_a": 0.1 } }, makeHass({ prefs, specs }));
  const m = card._items;
  const wallbox = m.items.find((i) => i.id === "sensor.wallbox");
  const kid = (id) => wallbox.children.find((i) => i.id === id);
  assert.equal(kid("sensor.car_a").cost.toFixed(2), "1.00");
  assert.equal(kid("sensor.car_b").cost.toFixed(2), "0.60");
  // 10 kWh at 0.10 + 2 kWh at 0.30, not 12 kWh at 0.30.
  assert.equal(wallbox.cost.toFixed(2), "1.60");
  // 20 kWh at 0.30 = 6.00, minus Car A's 10 kWh at 0.10 instead of 0.30.
  assert.equal(m.total.cost.toFixed(2), "4.00");
  assert.equal(m.other.cost.toFixed(2), "2.40");
});

test("cost_basis: grid — the total cost is the grid import's (the bill), with no cost on the Other line (#10)", async () => {
  const specs = {
    "sensor.heat_pump": { cur: 6, prev: 6 },
    "sensor.grid_in": { cur: 1, prev: 1 },
    "sensor.pv": { cur: 9, prev: 9 },
  };
  const prefs = {
    energy_sources: [{ type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }] }, { type: "solar", stat_energy_from: "sensor.pv" }],
    device_consumption: [{ stat_consumption: "sensor.heat_pump", name: "Heat pump" }],
  };
  const billed = (await make("energy-ranking-card", { cost_basis: "grid" }, makeHass({ prefs, specs })))._items;
  assert.equal(billed.total.kwh.toFixed(1), "10.0");
  assert.equal(billed.total.cost.toFixed(2), "0.30");
  assert.equal(billed.other.kwh.toFixed(1), "4.0");
  assert.equal(billed.other.cost, null);
  const used = (await make("energy-ranking-card", {}, makeHass({ prefs, specs })))._items;
  assert.equal(used.total.cost.toFixed(2), "3.00");
  assert.equal(used.other.cost.toFixed(2), "1.20");
});

test("total_entity wins over the Energy dashboard's solar and grid export", async () => {
  const specs = { "sensor.tv": { cur: 1, prev: 1 }, "sensor.main": { cur: 5, prev: 4 }, "sensor.pv": { cur: 9, prev: 9 }, "sensor.out": { cur: 3, prev: 3 } };
  const prefs = {
    energy_sources: [{ type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }], flow_to: [{ stat_energy_to: "sensor.out" }] }, { type: "solar", stat_energy_from: "sensor.pv" }],
    device_consumption: [{ stat_consumption: "sensor.tv", name: "TV" }],
  };
  const hass = makeHass({ prefs, specs });
  const m = (await make("energy-ranking-card", { total_entity: "sensor.main" }, hass))._items;
  assert.equal(m.total.kwh.toFixed(1), "5.0");
  assert.equal(m.total.prev.toFixed(1), "4.0");
  const asked = hass.ws.find((w) => w.type === "recorder/statistics_during_period").statistic_ids;
  assert.ok(!asked.includes("sensor.pv") && !asked.includes("sensor.out"), "the solar and export meters are not asked for");
});

test("the year tab adds solar production to the grid import, day by day and hour by hour (#10)", async () => {
  // One device, the grid import and solar production: 1 kWh a day each, 0.1 kWh an hour on the days read hourly.
  const prefs = {
    energy_sources: [...PREFS.energy_sources, { type: "solar", stat_energy_from: "sensor.pv" }],
    device_consumption: [PREFS.device_consumption[0]],
  };
  const hass = makeHass({ prefs });
  const days = (from, to) => {
    const rows = [];
    for (let d = new Date(from); d.getTime() < to; d.setDate(d.getDate() + 1)) rows.push({ start: d.getTime(), change: 1 });
    return rows;
  };
  const hours = (from, to) => Array.from({ length: Math.round((to - from) / H) }, (_, i) => ({ start: from + i * H, change: 0.1 }));
  hass.callWS = async (msg) => {
    hass.ws.push(msg);
    if (msg.type === "energy/get_prefs") return prefs;
    const rows = msg.period === "day" ? days(Date.parse(msg.start_time), Date.parse(msg.end_time)) : hours(Date.parse(msg.start_time), Date.parse(msg.end_time));
    return Object.fromEntries(msg.statistic_ids.map((id) => [id, rows]));
  };
  const m = (await make("energy-ranking-card", { period: "year" }, hass))._items;
  // 331.4 kWh each since 1 January (330 days + 14 hours): 662.8 kWh used, the device 331.4 of it.
  assert.equal(m.total.kwh.toFixed(1), "662.8");
  assert.equal(m.total.prev.toFixed(1), "662.8");
  assert.equal(m.other.kwh.toFixed(1), "331.4");
});
