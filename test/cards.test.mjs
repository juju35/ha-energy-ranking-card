import assert from "node:assert/strict";
import { test } from "node:test";
import { H, makeHass, NOW, PREFS, st } from "./hass.mjs";
import { fakeNode, load } from "./load.mjs";

const er = load({ now: NOW });
const { cards } = er;
const json = (v) => JSON.parse(JSON.stringify(v));
const settle = () => new Promise((r) => setTimeout(r, 0));
const at = (m, d, h = 0, y = 2026) => new Date(y, m - 1, d, h).getTime();
// What the card painted: the full card in its box (_paintTarget), the mini card's compact view in its shadow root.
const painted = (card) => (card._box ? card._box.innerHTML : card.shadowRoot.innerHTML);

// A card whose shadow root answers every selector with nodes recording their click listeners; the statistics fetched
// (callWS) before the test reads it.
const make = async (tag, config = {}, hass = makeHass()) => {
  const card = new cards[tag]();
  card.attachShadow();
  const nodes = {};
  // No <ha-card> yet at each draw: the whole card is written, for the tests to read.
  card.shadowRoot.querySelector = (s) => (s === "ha-card" ? null : (nodes[s] ||= fakeNode()));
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
    devices: [{ stat: "sensor.x", name: "Kettle", parent: null, power: null }],
    grid: ["sensor.a", "sensor.b"],
    price: { entity: "sensor.price" },
    plus: ["sensor.a", "sensor.b", "sensor.pv", "sensor.bat_out"],
    minus: ["sensor.out", "sensor.bat_in"],
    solar: true,
    panels: true,
    charge: ["sensor.bat_in"],
    discharge: ["sensor.bat_out"],
  });
  const neu = er.erFromPrefs({ energy_sources: [{ type: "grid", stat_energy_from: "sensor.c", stat_energy_to: "sensor.d", number_energy_price: 0.2 }] });
  assert.deepEqual(json(neu), { devices: [], grid: ["sensor.c"], price: { value: 0.2 }, plus: ["sensor.c"], minus: ["sensor.d"], solar: false, panels: false, charge: [], discharge: [] });
  assert.deepEqual(json(er.erFromPrefs(null)), { devices: [], grid: [], price: null, plus: [], minus: [], solar: false, panels: false, charge: [], discharge: [] });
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
  const html = painted(card);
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
  assert.match(painted(card), /This week · 14\.2 kWh/);
  assert.match(painted(card), /\+12% vs last week/);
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
  assert.match(painted(card), /This year/);
  assert.match(painted(card), /class="tab on" data-p="year" aria-pressed="true">Year</);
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
  assert.match(painted(card), /€0\.25\/kWh/);
});

test("no devices, nothing used, and no costs", async () => {
  const empty = await make("energy-ranking-card", {}, makeHass({ prefs: {} }));
  assert.equal(empty._items.state, "nosource");
  assert.match(painted(empty), /No devices: add them to the Energy dashboard/);
  const zero = await make("energy-ranking-card", {}, makeHass({ specs: {} }));
  assert.equal(zero._items.state, "none");
  assert.match(painted(zero), /<ha-card class="lvl-none">/);
  assert.match(painted(zero), /No energy used in this period/);
  const free = await make("energy-ranking-card", { show_cost: false });
  assert.doesNotMatch(painted(free), /€/);
});

test("mini card: the trend, the device in the lead and the total cost on two lines", async () => {
  const card = await make("energy-ranking-mini-card");
  const html = painted(card);
  assert.match(html, /<ha-card class="lvl-up bn">/);
  assert.match(html, /<span class="bpt">\+12% vs yesterday<\/span>/);
  assert.match(html, /<button class="subt evt" data-id="sensor\.water_heater_energy"[^>]*>Water heater leads · 3\.8 kWh of 14\.2 kWh · €2\.77<\/button>/);
  card._zoomed = true;
  card._sig = null;
  card._render();
  assert.match(painted(card), /class="list"/);
});

test("mini card: illustration false is plain collapsed and zoomed, true or omitted keeps the banner (#18 of ha-solar-router-card)", async () => {
  for (const config of [{}, { illustration: true }]) assert.match(painted(await make("energy-ranking-mini-card", config)), /<ha-card class="lvl-up bn">[\s\S]*class="banner/);
  const card = await make("energy-ranking-mini-card", { illustration: false });
  const html = painted(card);
  assert.doesNotMatch(html, /class="banner/, "no banner collapsed");
  assert.match(html, /<div class="mini">/);
  assert.match(html, /<span class="st" title="\+12% vs yesterday">/);
  assert.match(html, /<button class="subt evt" data-id="sensor\.water_heater_energy"[^>]*>Water heater leads · 3\.8 kWh of 14\.2 kWh · €2\.77<\/button>/);
  card._zoomed = true;
  card._sig = null;
  card._render();
  assert.doesNotMatch(painted(card), /class="banner/, "no banner zoomed");
  assert.match(painted(card), /class="list"/);
});

test("tap_action: more-info opens the row's entity, none does nothing (#12)", async () => {
  const card = await make("energy-ranking-card", { tap_action: "more-info" });
  const events = [];
  card.dispatchEvent = (e) => events.push(e.detail?.entityId);
  const rows = [{ dataset: { id: "sensor.oven_energy" }, addEventListener(_type, fn) { this.fn = fn; } }];
  card.shadowRoot.querySelectorAll = (s) => (s.includes(".row[data-id]") ? rows : []);
  card._bindAfter(card.shadowRoot);
  rows[0].fn();
  assert.deepEqual(events, ["sensor.oven_energy"]);
  assert.equal(card._pop ?? null, null, "no popup");
  const none = await make("energy-ranking-card", { tap_action: "none" });
  const quiet = [{ dataset: { id: "sensor.oven_energy" }, addEventListener(_type, fn) { this.fn = fn; } }];
  none.shadowRoot.querySelectorAll = (s) => (s.includes(".row[data-id]") ? quiet : []);
  none._bindAfter(none.shadowRoot);
  assert.equal(quiet[0].fn, undefined, "no listener");
  assert.match(painted(none), /<ha-card class="lvl-up notap">/);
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
  const html = painted(card);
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
  const html = painted(card);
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
  // The mock tells the period from the length of the request: without the week read before it for the battery.
  const hass = makeHass({ prefs, specs });
  const { callWS } = hass;
  hass.callWS = (msg) => callWS(msg.start_time ? { ...msg, start_time: new Date(Date.parse(msg.start_time) + 7 * 24 * H).toISOString() } : msg);
  const card = await make("energy-ranking-card", {}, hass);
  const m = card._items;
  // 0.3 + 9 + 1 - 1.5 - 0.8 = 8 kWh used at home today; 4 + 3 - 0.5 = 6.5 yesterday.
  assert.equal(m.total.kwh.toFixed(1), "8.0");
  assert.equal(m.total.prev.toFixed(1), "6.5");
  assert.equal(m.other.kwh.toFixed(1), "1.5");
  assert.equal(m.total.cost.toFixed(2), "2.40");
  assert.match(painted(card), /<div class="subt">Today · 8\.0 kWh · €2\.40<\/div>/);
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

const SOLAR_PREFS = {
  energy_sources: [
    { type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }], flow_to: [{ stat_energy_to: "sensor.grid_out" }] },
    { type: "solar", stat_energy_from: "sensor.pv" },
  ],
  device_consumption: [
    { stat_consumption: "sensor.panel", name: "Panel" },
    { stat_consumption: "sensor.fridge", name: "Fridge", included_in_stat: "sensor.panel" },
    { stat_consumption: "sensor.heat_pump", name: "Heat pump" },
  ],
};
// Two hours of today: in the sun (6 kWh used, 1 bought), then at night (4 kWh used, all bought). The fridge runs in both,
// the heat pump too.
const rowsOf = (sunny, dark) => ({ rows: [{ start: at(11, 27, 12), change: sunny }, { start: at(11, 27, 13), change: dark }] });
const SOLAR_SPECS = {
  "sensor.grid_in": rowsOf(1, 4),
  "sensor.grid_out": rowsOf(2, 0),
  "sensor.pv": rowsOf(7, 0),
  "sensor.panel": rowsOf(3, 1),
  "sensor.fridge": rowsOf(1, 1),
  "sensor.heat_pump": rowsOf(2, 2),
};
const byId = (m, id) => m.pool.find((i) => i.id === `sensor.${id}`);
const pct = (m, id) => Math.round(byId(m, id).solar * 1000) / 10;

test("the solar share of each device, hour by hour (#34)", async () => {
  const card = await make("energy-ranking-card", {}, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS }));
  const m = card._items;
  // 5/6 of the sunny hour, nothing of the dark one: 3 of the panel's 4 kWh, 1 of the fridge's 2 and 2 of the heat pump's 4.
  assert.equal(pct(m, "panel"), 62.5);
  assert.equal(pct(m, "fridge"), 41.7);
  assert.equal(pct(m, "heat_pump"), 41.7);
  assert.match(painted(card), /class="sun" title="63% solar".*?63%<\/span>/s);
  assert.equal(painted(card).match(/class="sun"/g).length, 3, "none on the Rest of and Other lines");
  // The costs stay as they were
  assert.equal(byId(m, "heat_pump").cost.toFixed(2), "1.20");
  assert.equal(m.total.cost.toFixed(2), "3.00");
  // Off with show_solar: false, without solar panels or a battery, and with total_entity
  const off = await make("energy-ranking-card", { show_solar: false }, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS }));
  const none = await make("energy-ranking-card", {}, makeHass({ prefs: { ...SOLAR_PREFS, energy_sources: [SOLAR_PREFS.energy_sources[0]] }, specs: SOLAR_SPECS }));
  const total = await make("energy-ranking-card", { total_entity: "sensor.grid_in" }, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS }));
  for (const c of [off, none, total]) assert.doesNotMatch(painted(c), /class="sun"/);
});

test("cost_basis: solar — what the sun supplied costs nothing, device prices kept, the total is the bill (#34)", async () => {
  const hass = () => makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS });
  const card = await make("energy-ranking-card", { cost_basis: "solar" }, hass());
  const m = card._items;
  assert.equal(byId(m, "heat_pump").cost.toFixed(2), "0.70", "(2/6 + 2) x 0.30");
  assert.equal(byId(m, "panel").cost.toFixed(2), "0.45");
  assert.equal(m.total.cost.toFixed(2), "1.50", "5 kWh bought");
  const covered = m.items.reduce((s, i) => s + i.cost, 0);
  assert.equal((covered + m.other.cost).toFixed(2), "1.50");
  // A price of its own: what it buys is at that price, and the total follows
  const own = (await make("energy-ranking-card", { cost_basis: "solar", device_prices: { "sensor.heat_pump": 0.2 } }, hass()))._items;
  assert.equal(byId(own, "heat_pump").cost.toFixed(3), "0.467");
  assert.equal(own.total.cost.toFixed(3), "1.267");
  // Without solar panels: as `consumption`
  const plain = (await make("energy-ranking-card", { cost_basis: "solar" }))._items;
  assert.equal(plain.total.cost.toFixed(2), "2.77");
  // The detail popup prices its tiles the same way, and asks for the home's statistics to do so
  card._openPop({ id: "sensor.heat_pump" });
  for (let i = 0; i < 4; i++) await settle();
  const asked = card._hass.ws.filter((w) => w.period === "hour").at(-1).statistic_ids;
  assert.ok(asked.includes("sensor.pv") && asked.includes("sensor.grid_out"));
  assert.equal(card._popPeriod("day", true).cost.toFixed(2), "0.70");
  assert.equal(card._popPeriod("week", true).cost.toFixed(2), "0.70");
});

test("solar_after_home: the sun serves the home first, then these devices, at the same bill (#34)", async () => {
  const m = (await make("energy-ranking-card", { cost_basis: "solar", solar_after_home: ["sensor.heat_pump", "sensor.unknown"] }, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS })))._items;
  // The sunny hour: 5 kWh of sun, 4 for the home (all of it), 1 left for the heat pump's 2.
  assert.equal(pct(m, "panel"), 75);
  assert.equal(pct(m, "fridge"), 50);
  assert.equal(pct(m, "heat_pump"), 25);
  assert.equal(byId(m, "heat_pump").cost.toFixed(2), "0.90");
  assert.equal(m.total.cost.toFixed(2), "1.50");
  // A device under one of them is served as it is; its upstream device outside the list counts it at that share
  const under = (await make("energy-ranking-card", { solar_after_home: ["sensor.fridge"] }, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS })))._items;
  assert.equal(pct(under, "fridge"), 0);
  assert.equal(pct(under, "panel"), 50);
  assert.equal(pct(under, "heat_pump"), 50);
  // Anything but a list is ignored
  const bad = (await make("energy-ranking-card", { solar_after_home: "sensor.heat_pump" }, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS })))._items;
  assert.equal(pct(bad, "heat_pump"), 41.7);
});

// The hours of today: { hour: kWh }.
const hoursOf = (o) => ({ rows: Object.entries(o).map(([h, change]) => ({ start: at(11, 27, Number(h)), change })) });
const BATTERY = { type: "battery", stat_energy_from: "sensor.bat_out", stat_energy_to: "sensor.bat_in" };
const oneDevice = (sources) => ({ energy_sources: sources, device_consumption: [{ stat_consumption: "sensor.heat_pump", name: "Heat pump" }] });

test("a battery filled by the grid is not sun, and costs what filling it did (cost_basis: solar)", async () => {
  const grid = SOLAR_PREFS.energy_sources[0];
  // Filled at night (5 kWh at 0.30), used at noon: no sun at all
  const night = { "sensor.grid_in": hoursOf({ 2: 5, 12: 0 }), "sensor.bat_in": hoursOf({ 2: 5 }), "sensor.bat_out": hoursOf({ 12: 5 }), "sensor.heat_pump": hoursOf({ 12: 5 }) };
  for (const sources of [[grid, BATTERY], [grid, SOLAR_PREFS.energy_sources[1], BATTERY]]) {
    const m = (await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: oneDevice(sources), specs: night })))._items;
    assert.equal(pct(m, "heat_pump"), 0);
    assert.equal(byId(m, "heat_pump").cost.toFixed(2), "1.50");
    assert.equal(m.total.cost.toFixed(2), "1.50");
  }
  // At the price of the hours it was filled in, not of the hour it is used in, whatever the device's own price
  const prices = { rows: [{ start: at(11, 27, 2), mean: 0.1 }, { start: at(11, 27, 12), mean: 0.4 }] };
  const hourly = (await make("energy-ranking-card", { cost_basis: "solar", price_entity: "sensor.price", device_prices: { "sensor.heat_pump": 0.9 } }, makeHass({ prefs: oneDevice([grid, BATTERY]), specs: { ...night, "sensor.price": prices } })))._items;
  assert.equal(byId(hourly, "heat_pump").cost.toFixed(2), "0.50");
  // 1 kWh in 5 lost: the whole charge is still paid by what comes out
  const lossy = { ...night, "sensor.bat_out": hoursOf({ 12: 4 }), "sensor.heat_pump": hoursOf({ 12: 4 }) };
  assert.equal((await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: oneDevice([grid, BATTERY]), specs: lossy })))._items.total.cost.toFixed(2), "1.50");
  // Half by the grid, half by the sun
  const mixed = { "sensor.grid_in": hoursOf({ 2: 2, 11: 0, 13: 0 }), "sensor.pv": hoursOf({ 11: 2 }), "sensor.bat_in": hoursOf({ 2: 2, 11: 2 }), "sensor.bat_out": hoursOf({ 13: 4 }), "sensor.heat_pump": hoursOf({ 13: 4 }) };
  const half = (await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: oneDevice([grid, SOLAR_PREFS.energy_sources[1], BATTERY]), specs: mixed })))._items;
  assert.equal(pct(half, "heat_pump"), 50);
  assert.equal(half.total.cost.toFixed(2), "0.60");
  // Filled by the sun alone: free, as before
  const sunny = { "sensor.pv": hoursOf({ 11: 4 }), "sensor.grid_in": hoursOf({ 11: 0, 13: 0 }), "sensor.bat_in": hoursOf({ 11: 4 }), "sensor.bat_out": hoursOf({ 13: 4 }), "sensor.heat_pump": hoursOf({ 13: 4 }) };
  const free = (await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: oneDevice([grid, SOLAR_PREFS.energy_sources[1], BATTERY]), specs: sunny })))._items;
  assert.equal(pct(free, "heat_pump"), 100);
  assert.equal(free.total.cost, 0);
});

// Rows by day and hour of November, and a Home Assistant that answers only the rows of the stretch asked for.
const daysOf = (o) => ({ rows: Object.entries(o).map(([k, change]) => ({ start: at(11, ...k.split("/").map(Number)), change })).sort((a, b) => a.start - b.start) });
const windowed = (prefs, specs) => {
  const hass = makeHass({ prefs, specs });
  const { callWS } = hass;
  hass.callWS = async (msg) => {
    const out = await callWS(msg);
    if (!msg.start_time) return out;
    const inside = (r) => r.start >= Date.parse(msg.start_time) && r.start < Date.parse(msg.end_time);
    return Object.fromEntries(Object.entries(out).map(([id, rows]) => [id, rows.filter(inside)]));
  };
  return hass;
};

test("what a battery still holds is not a loss", async () => {
  const grid = SOLAR_PREFS.energy_sources[0];
  const run = async (specs) => (await make("energy-ranking-card", { cost_basis: "solar" }, windowed(oneDevice([grid, BATTERY]), specs)))._items.total.cost;
  // 10 kWh in at 0.30, 2 used so far: 0.60 without losses, 0.75 with the most counted — not 3.00
  const first = await run({ "sensor.grid_in": daysOf({ "27/2": 10, "27/8": 0 }), "sensor.bat_in": daysOf({ "27/2": 10 }), "sensor.bat_out": daysOf({ "27/8": 2 }), "sensor.heat_pump": daysOf({ "27/8": 2 }) });
  assert.ok(first >= 0.6 && first <= 0.7501, String(first));
  // The day before tells the losses: 9 out of 10
  const known = await run({
    "sensor.grid_in": daysOf({ "26/2": 10, "26/20": 0, "27/2": 10, "27/8": 0 }),
    "sensor.bat_in": daysOf({ "26/2": 10, "27/2": 10 }),
    "sensor.bat_out": daysOf({ "26/20": 9, "27/8": 2 }),
    "sensor.heat_pump": daysOf({ "26/20": 9, "27/8": 2 }),
  });
  assert.equal(known.toFixed(2), "0.67");
});

test("no sun in a home without solar panels, whatever the hours of its battery", async () => {
  const grid = SOLAR_PREFS.energy_sources[0];
  const both = { "sensor.grid_in": hoursOf({ 2: 6, 8: 0 }), "sensor.bat_in": hoursOf({ 2: 6 }), "sensor.bat_out": hoursOf({ 2: 2, 8: 2 }), "sensor.heat_pump": hoursOf({ 2: 2, 8: 2 }) };
  const unread = { "sensor.grid_in": hoursOf({ 8: 0 }), "sensor.bat_in": hoursOf({ 2: 5 }), "sensor.bat_out": hoursOf({ 8: 5 }), "sensor.heat_pump": hoursOf({ 8: 5 }) };
  for (const specs of [both, unread]) {
    const m = (await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: oneDevice([grid, BATTERY]), specs })))._items;
    assert.equal(pct(m, "heat_pump"), 0);
    assert.ok(m.total.cost > 1);
  }
  // With panels too, what a battery took in an hour the grid meter did not record was bought
  const m = (await make("energy-ranking-card", {}, makeHass({ prefs: oneDevice([...SOLAR_PREFS.energy_sources, BATTERY]), specs: unread })))._items;
  assert.equal(pct(m, "heat_pump"), 0);
});

test("a period costs the same on its tab and in the detail popup, a battery filled days before included", async () => {
  const specs = {
    "sensor.grid_in": daysOf({ "12/2": 8, "14/12": 0, "25/2": 10, "26/12": 0, "27/8": 0 }),
    "sensor.bat_in": daysOf({ "12/2": 8, "25/2": 10 }),
    "sensor.bat_out": daysOf({ "14/12": 7, "26/12": 1, "27/8": 5 }),
    "sensor.heat_pump": daysOf({ "14/12": 7, "26/12": 1, "27/8": 5 }),
  };
  const card = await make("energy-ranking-card", { cost_basis: "solar" }, windowed(oneDevice([...SOLAR_PREFS.energy_sources, BATTERY]), specs));
  const cost = () => byId(card._items, "heat_pump").cost.toFixed(4);
  assert.ok(Number(cost()) > 1, "filled two days before: not sun");
  for (const p of ["day", "week", "month", "year"]) {
    card._tab = p;
    card._render();
    for (let i = 0; i < 4; i++) await settle();
    card._openPop({ id: "sensor.heat_pump" });
    for (let i = 0; i < 4; i++) await settle();
    assert.equal(card._popPeriod(p, true).cost.toFixed(4), cost(), p);
    card._closePop();
  }
});

test("an hour the grid meter did not record is not taken for sun", async () => {
  const specs = { "sensor.grid_in": hoursOf({ 12: 2 }), "sensor.pv": hoursOf({ 12: 0, 13: 0.5 }), "sensor.heat_pump": hoursOf({ 12: 1, 13: 3 }) };
  const m = (await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: oneDevice(SOLAR_PREFS.energy_sources), specs })))._items;
  assert.equal(pct(m, "heat_pump"), 0);
  assert.equal(byId(m, "heat_pump").cost.toFixed(2), "1.20");
  // No grid at all: the sun and the battery supply everything
  const off = (await make("energy-ranking-card", {}, makeHass({ prefs: oneDevice([SOLAR_PREFS.energy_sources[1]]), specs })))._items;
  assert.equal(pct(off, "heat_pump"), 75, "the hour the panels produced");
});

test("the ranking is worked out again only when something it is read from changed", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", { price_entity: "sensor.price" }, hass);
  let runs = 0;
  const ranking = card._ranking;
  card._ranking = function (d) {
    runs++;
    return ranking.call(this, d);
  };
  const update = (states = {}, more = {}) => {
    card.hass = { ...hass, ...more, states: { ...hass.states, ...states } };
    return runs;
  };
  assert.equal(update(), 0);
  assert.equal(update({ "light.kitchen": st("light.kitchen", "on") }), 0, "another entity");
  assert.equal(update({ "sensor.oven_energy": { ...hass.states["sensor.oven_energy"], state: "101" } }), 0, "a meter's state: the statistics tell the kWh");
  assert.equal(update({ "sensor.price": st("sensor.price", "0.5") }), 1);
  assert.equal(card._items.price, 0.5);
  assert.equal(update({ "sensor.price": st("sensor.price", "0.5") }, { devices: { ...hass.devices, "dev_sensor.oven_energy": { name: "Big oven" } } }), 2);
  assert.ok(card._items.items.some((i) => i.name === "Big oven"));
  card.setConfig({ type: "x", max_items: 1 });
  assert.equal(card._items.items.length, 1);
  for (let i = 0; i < 4; i++) await settle();
  const at0 = runs;
  await card._fetch();
  assert.ok(runs > at0, "new statistics");
});

test("the Energy dashboard's settings are asked for again when they could not be read", async () => {
  const hass = makeHass();
  const { callWS } = hass;
  let down = true;
  hass.callWS = async (msg) => {
    if (down && msg.type === "energy/get_prefs") throw new Error("starting");
    return callWS(msg);
  };
  const card = await make("energy-ranking-card", {}, hass);
  assert.equal(card._items.state, "nosource");
  down = false;
  card.hass = { ...hass };
  await settle();
  assert.equal(card._items.state, "nosource", "not at once: Home Assistant is starting");
  card._data.at -= 16000;
  card.hass = { ...hass };
  for (let i = 0; i < 4; i++) await settle();
  assert.equal(card._items.state, "ok");
});

test("the settings asked for again less and less often; a home without an Energy dashboard at the refreshes only", async () => {
  const waits = async (err) => {
    const hass = makeHass();
    hass.callWS = async () => {
      throw err;
    };
    const card = await make("energy-ranking-card", {}, hass);
    const out = [];
    for (let i = 0; i < 7; i++) {
      out.push(card._data.wait / 1000);
      await card._fetch();
    }
    return out;
  };
  assert.deepEqual(await waits(new Error("starting")), [15, 30, 60, 120, 240, 300, 300]);
  assert.deepEqual(await waits({ code: "not_found" }), [300, 300, 300, 300, 300, 300, 300]);
});

test("a refresh with the same statistics draws nothing", async () => {
  const card = await make("energy-ranking-card");
  let draws = 0;
  card._fill = () => draws++;
  await card._fetch();
  assert.equal(draws, 0);
});

test("the entities are gone through once per registry for the popup's switch", () => {
  let reads = 0;
  const entity = (device_id) => ({
    get device_id() {
      reads++;
      return device_id;
    },
  });
  const entities = { "sensor.plug_energy": entity("d"), "switch.plug": entity("d"), ...Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`light.l${i}`, entity(`x${i}`)])) };
  const hass = { entities, devices: {}, states: { "switch.plug": st("switch.plug", "on") } };
  assert.equal(er.erSwitch(hass, {}, "sensor.plug_energy"), "switch.plug");
  const once = reads;
  for (let i = 0; i < 10; i++) er.erSwitch({ ...hass }, {}, "sensor.plug_energy");
  assert.ok(reads - once <= 10, String(reads - once));
});

test("cost_basis: solar — the year of the detail popup is read day by day, as the Year tab is", async () => {
  const card = await make("energy-ranking-card", { cost_basis: "solar" }, makeHass({ prefs: SOLAR_PREFS, specs: SOLAR_SPECS }));
  card._openPop({ id: "sensor.heat_pump" });
  for (let i = 0; i < 4; i++) await settle();
  assert.ok(!card._hass.ws.some((w) => w.period === "month"));
  assert.ok(card._hass.ws.some((w) => w.period === "day"));
  const tile = card._popPeriod("year", true).cost;
  card._closePop();
  card._tab = "year";
  card._render();
  for (let i = 0; i < 4; i++) await settle();
  assert.equal(byId(card._items, "heat_pump").cost.toFixed(4), tile.toFixed(4));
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

// ── Device detail popup (#12) ────────────────────────────────────────────────
// A clickable stand-in: its click listener kept, its dataset given.
const btn = (dataset) => ({ dataset, addEventListener(_t, fn) { this.fn = fn; }, focus() { this.focused = (this.focused || 0) + 1; } });
// The popup's markup: its dialog's attributes, then its header, body and buttons.
const popup = (card) => {
  const els = card._popEls;
  return els ? `${JSON.stringify(els.pop.attrs)}${els.head.innerHTML}${els.body.innerHTML}${els.acts.innerHTML}` : "";
};
const settled = async () => {
  for (let i = 0; i < 6; i++) await settle();
};
const bindRows = (card, rows) => {
  card.shadowRoot.querySelectorAll = (s) => rows.filter((r) => s.split(", ").some((x) => (x.includes("data-rest") ? r.dataset.rest : x.includes("data-id") ? r.dataset.id : false)));
  card._bindAfter(card.shadowRoot);
};

test("tap_action: details by default, other values read, Home Assistant's object form too", () => {
  assert.equal(er.erTapAction(undefined), "details");
  assert.equal(er.erTapAction("more-info"), "more-info");
  assert.equal(er.erTapAction("none"), "none");
  assert.equal(er.erTapAction({ action: "more-info" }), "more-info");
  assert.equal(er.erTapAction("toggle"), "details");
});

test("popup_card: $entity and $name put in every string, however deep; the device's own card wins", () => {
  const conf = { type: "custom:utility-meter-card", entity: "$entity", name: "$name meter", n: 3, on: true, none: null, entities: ["$entity", { entity: "$entity", label: "$entity_id stays" }], nested: { a: { b: "x $name y" } } };
  assert.deepEqual(json(er.erSubst(conf, { entity: "sensor.oven_energy", name: "Oven" })), {
    type: "custom:utility-meter-card",
    entity: "sensor.oven_energy",
    name: "Oven meter",
    n: 3,
    on: true,
    none: null,
    entities: ["sensor.oven_energy", { entity: "sensor.oven_energy", label: "$entity_id stays" }],
    nested: { a: { b: "x Oven y" } },
  });
  const config = { popup_card: { type: "a" }, entities: ["sensor.x", { entity: "sensor.y", popup_card: { type: "b" } }, { entity: "sensor.z" }] };
  assert.equal(er.erPopupCard(config, "sensor.y").type, "b");
  assert.equal(er.erPopupCard(config, "sensor.z").type, "a");
  assert.equal(er.erPopupCard(config, "sensor.x").type, "a");
  assert.equal(er.erPopupCard({}, "sensor.x"), null);
  assert.equal(er.erPopupCard({ popup_card: "nope" }, "sensor.x"), null);
  // popup_cards: a map sensor → card, which wins over the line of entities and the card's popup_card.
  const map = { ...config, popup_cards: { "sensor.y": { type: "c" }, "sensor.x": { type: "d" }, "sensor.w": "nope" } };
  assert.equal(er.erPopupCard(map, "sensor.y").type, "c");
  assert.equal(er.erPopupCard(map, "sensor.x").type, "d");
  assert.equal(er.erPopupCard(map, "sensor.z").type, "a");
  assert.equal(er.erPopupCard({ popup_cards: { "sensor.w": "nope" } }, "sensor.w"), null);
});

test("chart periods: the hours of a day, the days of a week and of a month, the months of a year", () => {
  const r = (p) => er.erRange(p, NOW);
  assert.equal(er.erEdges("day", r("day").start).length, 25);
  assert.equal(er.erEdges("week", r("week").start).length, 8);
  assert.equal(er.erEdges("week", r("week").start)[7], at(11, 30));
  assert.equal(er.erEdges("month", r("month").start).length, 31, "30 days in November");
  assert.equal(er.erEdges("month", r("month").prev).length, 32, "31 days in October");
  const year = er.erEdges("year", r("year").start);
  assert.deepEqual([year.length, year[1], year[12]], [13, at(2, 1), at(1, 1, 0, 2027)]);
  // 0.5 kWh an hour since yesterday midnight: 12 kWh a day, nothing yet from 14:00, yesterday whole.
  const rows = Array.from({ length: 38 }, (_, i) => ({ start: at(11, 26) + i * H, change: 0.5 }));
  const day = er.erSeries("day", rows, r("day"));
  assert.deepEqual([day.cur.length, day.cur[0], day.cur[13], day.cur[14], day.now], [24, 0.5, 0.5, null, 13]);
  assert.equal(day.prev.reduce((s, v) => s + v, 0), 12);
  const week = er.erSeries("week", rows, r("week"));
  assert.deepEqual(json(week.cur), [0, 0, 0, 12, 7, null, null]);
  assert.equal(week.now, 4);
  assert.deepEqual(json(er.erBuckets(rows, [at(11, 26), at(11, 27), at(11, 28)], at(11, 27))), [12, null]);
});

test("a tap opens the device's detail at the top of the card: rank, share, trend, tiles, chart, share bar", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  const before = hass.ws.length;
  const rows = [btn({ id: "sensor.water_heater_energy" })];
  bindRows(card, rows);
  rows[0].fn();
  assert.equal(card._pop.id, "sensor.water_heater_energy");
  for (let i = 0; i < 4; i++) await settle();
  // Hour by hour from the start of last month: today, this week and this month and the stretch before each; month by
  // month from the start of last year for the year.
  const asked = hass.ws.slice(before);
  assert.deepEqual(json(asked.map((m) => [m.period, Date.parse(m.start_time), m.end_time, m.statistic_ids])), [
    ["hour", at(10, 1), new Date(NOW).toISOString(), ["sensor.water_heater_energy"]],
    ["month", at(1, 1, 0, 2025), new Date(NOW).toISOString(), ["sensor.water_heater_energy"]],
  ]);
  // A layer beside ha-card in the shadow root: the veil, then the dialog.
  assert.equal(card._popEl.parentNode, card.shadowRoot);
  assert.equal(card._popEl.children[0].className, "scrim");
  assert.deepEqual(json(card._popEl.children[0].attrs), { "data-close": "" });
  assert.equal(card._box.inert, true, "the card under the veil is inert");
  const html = popup(card);
  assert.match(html, /^\{"role":"dialog","aria-modal":"true","tabindex":"-1","aria-label":"Water heater"\}/);
  assert.match(html, /<div class="subt">#1 · 27% of total · Today<\/div>/);
  assert.match(html, /\+12% vs yesterday/);
  assert.match(html, /<button class="ptile on" data-act="period-day" aria-pressed="true"><div class="k">Today<\/div><div class="v">3\.8 kWh<\/div><div class="s">€0\.74<\/div>/);
  // The mock spreads the month's 3.8 kWh evenly since the 1st: this week (110 of its 638 hours) has 0.66 kWh of it.
  assert.match(html, /<div class="k">This week<\/div><div class="v">0\.66 kWh<\/div><div class="s">€0\.13<\/div>/);
  assert.match(html, /<div class="k">This month<\/div><div class="v">3\.8 kWh<\/div>/);
  assert.match(html, /By hour · today/);
  assert.equal((html.match(/<rect/g) || []).length, 14, "a bar for each hour so far");
  assert.match(html, /<rect class="now"/);
  assert.match(html, /<polyline/);
  assert.match(html, /Share of the home&#39;s consumption/);
  assert.match(html, /data-act="history"/);
  assert.match(html, /data-act="more"/);
  // The rank before: the oven was third yesterday too (behind the washing machine's 2.1 kWh).
  const oven = [btn({ id: "sensor.oven_energy" })];
  bindRows(card, oven);
  oven[0].fn();
  assert.match(popup(card), /was #3 yesterday/);
  assert.match(popup(card), /-20% vs yesterday/);
});

test("the popup closes on ✕, Escape, a tab, a new config and when the card goes; More info and History act", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  const events = [];
  card.dispatchEvent = (e) => events.push(e.detail?.entityId);
  const open = () => {
    const rows = [btn({ id: "sensor.oven_energy" })];
    bindRows(card, rows);
    rows[0].fn();
    assert.ok(card._pop);
  };
  const click = (dataset) => card._popEl.listeners.click({ stopPropagation() {}, target: { closest: () => ({ dataset }) } });
  open();
  click({});
  assert.equal(card._pop, null, "✕ or the veil");
  open();
  er.window.fire("keydown", { key: "Escape", composedPath: () => [] });
  assert.equal(card._pop, null, "Escape");
  open();
  const tabs = [btn({ p: "week" })];
  card.shadowRoot.querySelectorAll = (s) => (s.includes(".tab[data-p]") ? tabs : []);
  card._bindAfter(card.shadowRoot);
  tabs[0].fn({ stopPropagation() {} });
  assert.equal(card._pop, null, "a tab");
  for (let i = 0; i < 4; i++) await settle();
  open();
  card.setConfig({ type: "custom:energy-ranking-card" });
  assert.equal(card._pop, null, "a new config");
  open();
  card.disconnectedCallback();
  assert.equal(card._pop, null, "the card gone");
  open();
  click({ act: "more" });
  assert.deepEqual(events, ["sensor.oven_energy"]);
  assert.equal(card._pop, null);
  let path;
  er.window.history.pushState = (_s, _t, p) => (path = p);
  er.window.dispatchEvent = () => {};
  open();
  click({ act: "history" });
  assert.match(path, /^\/history\?entity_id=sensor\.oven_energy&start_date=/);
  er.window.history.pushState = () => {};
  delete er.window.dispatchEvent;
});

const tapTile = (card, p) => card._popEl.listeners.click({ stopPropagation() {}, target: { closest: () => ({ dataset: { act: `period-${p}` } }) } });

test("a tap on a tile of the detail switches the card and the popup to its period, the popup kept open (#27)", async () => {
  for (const [config, year] of [[{}, "This year"], [{ period_mode: "rolling" }, "Last 365 days"]]) {
    const card = await make("energy-ranking-card", config, makeHass());
    open(card, { id: "sensor.water_heater_energy" });
    await settled();
    assert.match(popup(card), new RegExp(`data-act="period-year" aria-pressed="false"><div class="k">${year}</div><div class="v">[\\d.,]+ kWh`));
    tapTile(card, "year");
    assert.ok(card._popEl, "open while the statistics load");
    await settled();
    assert.equal(card._period(), "year");
    assert.equal(card._items.period, "year");
    assert.match(popup(card), /class="ptile on" data-act="period-year" aria-pressed="true"/);
    assert.match(popup(card), /By month/);
    assert.match(popup(card), new RegExp(`<div class="subt">#1 [^<]*${year}</div>`));
  }
});

test("a period picked in the detail keeps a device beyond max_items, or with nothing used, in the popup (#27)", async () => {
  const card = await make("energy-ranking-card", { max_items: 1 }, makeHass());
  open(card, { id: "sensor.water_heater_energy" });
  await settled();
  const m = card._items;
  const oven = "sensor.oven_energy";
  assert.ok(!m.items.some((i) => i.id === oven));
  card._pop = { id: oven };
  assert.equal(card._popTarget(m), null, "not picked in the popup: closed as before");
  card._pop = { id: oven, keep: true };
  assert.equal(card._popTarget(m).rank, 3);
  const unused = { ...m, state: "none", items: [], rows: [] };
  assert.deepEqual([card._popTarget(unused).item.id, card._popTarget(unused).rank], [oven, null]);
});

test("the switch of a device: its own plug found, a child lock or an unclear one left out, the config first (#24)", () => {
  const stat = "sensor.oven_energy";
  const withSwitches = (list) => {
    const hass = makeHass();
    for (const [id, attributes = {}, entry = {}] of list) {
      hass.states[id] = { state: "on", attributes };
      hass.entities[id] = { entity_id: id, device_id: `dev_${stat}`, ...entry };
    }
    return hass;
  };
  const find = (list, config = {}) => er.erSwitch(withSwitches(list), config, stat);
  assert.equal(find([]), null);
  assert.equal(find([["switch.oven"]]), "switch.oven", "named after the sensor");
  assert.equal(find([["switch.oven"], ["switch.oven_child_lock"]]), "switch.oven");
  assert.equal(find([["switch.plug_3", { friendly_name: "Oven" }]]), "switch.plug_3", "the device's name");
  assert.equal(find([["switch.plug_3", { device_class: "outlet" }]]), "switch.plug_3", "an outlet");
  assert.equal(find([["switch.oven_child_lock", { friendly_name: "Oven Child lock" }]]), null);
  assert.equal(find([["switch.oven", {}, { entity_category: "config" }]]), null);
  assert.equal(find([["switch.oven", {}, { hidden: true }]]), null);
  const outlet = { device_class: "outlet" };
  assert.equal(find([["switch.strip_1", outlet], ["switch.strip_2", outlet]]), null, "two outlets, neither named after the sensor");
  assert.equal(find([["switch.relay", outlet], ["sensor.channel_2", { device_class: "energy" }]]), null, "two meters, one relay");
  const plug = [["switch.oven"]];
  assert.equal(find(plug, { switches: { [stat]: "light.oven" } }), "light.oven");
  assert.equal(find(plug, { switches: { [stat]: false } }), null);
  assert.equal(find(plug, { switches: false }), null);
  assert.equal(find(plug, { entities: [{ entity: stat, switch: "switch.other" }] }), "switch.other");
  assert.equal(find(plug, { entities: [{ entity: stat, switch: false }] }), null);
});

test("the popup's Turn off button: the switch called, the popup kept open, Turn on once off, nothing while unavailable (#24)", async () => {
  const hass = makeHass();
  const calls = [];
  hass.callService = async (...a) => calls.push(json(a));
  const card = await make("energy-ranking-card", { switches: { "sensor.oven_energy": "switch.plug" } }, hass);
  const set = (state) => {
    hass.states["switch.plug"] = { state, attributes: {} };
    card.hass = hass;
  };
  set("on");
  const rows = [btn({ id: "sensor.oven_energy" })];
  bindRows(card, rows);
  rows[0].fn();
  const click = () => card._popEl.listeners.click({ stopPropagation() {}, target: { closest: () => ({ dataset: { act: "switch" } }) } });
  assert.match(popup(card), /data-act="switch">.*?Turn off<\/button>/);
  click();
  assert.deepEqual(calls, [["homeassistant", "turn_off", { entity_id: "switch.plug" }]]);
  assert.ok(card._pop, "still open");
  set("off");
  assert.match(popup(card), /data-act="switch">.*?Turn on<\/button>/);
  click();
  assert.equal(calls[1][1], "turn_on");
  set("unavailable");
  assert.doesNotMatch(popup(card), /data-act="switch"/);
  assert.match(popup(card), /data-act="history"/);
});

test("the rest of an upstream device opens its own detail: the upstream device minus what hangs under it", async () => {
  const specs = { "sensor.ups": { cur: 10, prev: 10 }, "sensor.server": { cur: 6.5, prev: 6 } };
  const prefs = { energy_sources: [], device_consumption: [{ stat_consumption: "sensor.ups", name: "UPS" }, { stat_consumption: "sensor.server", name: "Server", included_in_stat: "sensor.ups" }] };
  const hass = makeHass({ prefs, specs });
  const card = await make("energy-ranking-card", {}, hass);
  assert.match(painted(card), /<button class="kid rest" data-rest="sensor.ups">/);
  const rows = [btn({ rest: "sensor.ups" })];
  bindRows(card, rows);
  rows[0].fn();
  for (let i = 0; i < 4; i++) await settle();
  assert.deepEqual(json(hass.ws.at(-1).statistic_ids), ["sensor.ups", "sensor.server"]);
  const html = popup(card);
  assert.match(html, /"aria-label":"Rest of UPS"/);
  assert.match(html, /<div class="v">3\.5 kWh<\/div>/);
  assert.doesNotMatch(html, /data-act="more"/, "no entity of its own");
  // A downstream device: inside its upstream device, no rank.
  const server = [btn({ id: "sensor.server" })];
  bindRows(card, server);
  server[0].fn();
  assert.match(popup(card), /Inside UPS/);
  assert.match(popup(card), /<div class="subt">65% of total · Today<\/div>/);
  // Not with more-info: the rest stays a plain line.
  const plain = await make("energy-ranking-card", { tap_action: "more-info" }, makeHass({ prefs, specs }));
  assert.match(painted(plain), /<div class="kid rest">/);
});

test("popup_card: the card made by Home Assistant's helpers, the device put in, hass passed on, removed on close", async () => {
  const made = [];
  er.window.loadCardHelpers = async () => ({
    createCardElement: (conf) => {
      const el = { conf, removed: false, remove() { this.removed = true; }, addEventListener() {} };
      made.push(el);
      return el;
    },
  });
  try {
    const config = { popup_card: { type: "custom:utility-meter-card", entity: "$entity", name: "$name" }, entities: ["sensor.oven_energy", { entity: "sensor.fridge_energy", popup_card: { type: "statistics-graph", entities: ["$entity"] } }] };
    const hass = makeHass();
    const card = await make("energy-ranking-card", config, hass);
    const before = hass.ws.length;
    const rows = [btn({ id: "sensor.oven_energy" }), btn({ id: "sensor.fridge_energy" })];
    bindRows(card, rows);
    rows[0].fn();
    for (let i = 0; i < 4; i++) await settle();
    assert.deepEqual(json(made[0].conf), { type: "custom:utility-meter-card", entity: "sensor.oven_energy", name: "Oven" });
    assert.equal(made[0].hass, hass);
    assert.equal(hass.ws.length, before, "no statistics for the built-in detail");
    assert.match(popup(card), /<div class="embed"><\/div>/);
    const next = { ...hass };
    card.hass = next;
    assert.equal(made[0].hass, next, "hass passed on");
    rows[1].fn();
    for (let i = 0; i < 4; i++) await settle();
    assert.equal(made[0].removed, true, "the first card removed");
    assert.deepEqual(json(made[1].conf), { type: "statistics-graph", entities: ["sensor.fridge_energy"] });
  } finally {
    delete er.window.loadCardHelpers;
  }
});

// ── Detail popup: review fixes ───────────────────────────────────────────────
// A mock Home Assistant whose statistics are hourly rows from 1 October to NOW, `kwh(id, t)` an hour, cut to each
// request's range (month by month rows are not needed here).
const rowsHass = (prefs, kwh) => {
  const hass = makeHass({ prefs, specs: {} });
  hass.callWS = async (msg) => {
    hass.ws.push(msg);
    if (msg.type === "energy/get_prefs") return prefs;
    const from = Date.parse(msg.start_time);
    const to = Date.parse(msg.end_time);
    const out = {};
    for (const id of msg.statistic_ids) {
      const rows = [];
      for (let t = Math.max(from, at(10, 1)); t < Math.min(to, NOW); t += H) {
        const v = kwh(id, t);
        if (v != null) rows.push({ start: t, change: v });
      }
      if (rows.length) out[id] = rows;
    }
    return out;
  };
  return hass;
};
const open = (card, dataset) => {
  const rows = [btn(dataset)];
  bindRows(card, rows);
  rows[0].fn();
  return rows[0];
};
const tile = (card, label) => popup(card).match(new RegExp(`<div class="k">${label}</div><div class="v">([^<]*)</div>(?:<div class="s">([^<]*)</div>)?`))?.slice(1, 3);

test("the rank before counts the devices that used nothing this period (a dryer run yesterday only)", async () => {
  const prefs = {
    energy_sources: PREFS.energy_sources,
    device_consumption: [
      { stat_consumption: "sensor.dryer", name: "Dryer" },
      { stat_consumption: "sensor.water_heater_energy", name: "Water heater" },
      { stat_consumption: "sensor.oven_energy", name: "Oven" },
    ],
  };
  const specs = { "sensor.dryer": { cur: 0, prev: 5 }, "sensor.water_heater_energy": { cur: 3.8, prev: 3.4 }, "sensor.oven_energy": { cur: 1.6, prev: 2 }, "sensor.grid_import": { cur: 6, prev: 11 } };
  const card = await make("energy-ranking-card", {}, makeHass({ prefs, specs }));
  assert.deepEqual(json(card._items.items.map((i) => [i.name, i.prevRank])), [["Water heater", 2], ["Oven", 3]]);
  open(card, { id: "sensor.water_heater_energy" });
  assert.match(popup(card), /was #2 yesterday/);
  // Inside an upstream device counted already, a device with nothing used does not take a rank of its own.
  const nested = { ...prefs, device_consumption: [...prefs.device_consumption, { stat_consumption: "sensor.fan", name: "Fan", included_in_stat: "sensor.dryer" }] };
  const two = await make("energy-ranking-card", {}, makeHass({ prefs: nested, specs: { ...specs, "sensor.fan": { cur: 0, prev: 9 } } }));
  assert.deepEqual(json(two._items.items.map((i) => i.prevRank)), [2, 3]);
});

test("the rest of an upstream device subtracts every device under it, those idle today too (#12 review)", async () => {
  // Monday 23 November, 0:00 to 6:00: the switch alone draws 1 kWh an hour more through the UPS.
  const monday = (t) => t >= at(11, 23) && t < at(11, 23, 6);
  const prefs = {
    energy_sources: [],
    device_consumption: [
      { stat_consumption: "sensor.ups", name: "UPS" },
      { stat_consumption: "sensor.server", name: "Server", included_in_stat: "sensor.ups" },
      { stat_consumption: "sensor.switch", name: "Switch", included_in_stat: "sensor.ups" },
    ],
  };
  const kwh = (id, t) => ({ "sensor.ups": 0.5 + (monday(t) ? 1 : 0), "sensor.server": 0.3, "sensor.switch": monday(t) ? 1 : 0 })[id];
  const hass = rowsHass(prefs, kwh);
  const card = await make("energy-ranking-card", {}, hass);
  assert.deepEqual(json(card._items.items[0].children.map((i) => i.name)), ["Server", "UPS"], "the switch idle today");
  open(card, { rest: "sensor.ups" });
  await settled();
  // This week: 110 hours of 0.5 kWh and 6 of 1 kWh through the UPS, minus the server's 33 kWh and the switch's 6.
  assert.deepEqual(tile(card, "Today"), ["2.8 kWh", undefined]);
  assert.deepEqual(tile(card, "This week"), ["22.0 kWh", undefined]);
  // The Week tab says the same.
  const week = await make("energy-ranking-card", { period: "week" }, rowsHass(prefs, kwh));
  assert.equal(week._items.items[0].children.find((k) => k.rest).kwh.toFixed(1), "22.0");
  // Its history shows the upstream device and every device under it.
  let path;
  er.window.history.pushState = (_s, _t, p) => (path = p);
  er.window.dispatchEvent = () => {};
  try {
    card._popEl.listeners.click({ stopPropagation() {}, target: { closest: () => ({ dataset: { act: "history" } }) } });
    assert.match(decodeURIComponent(path), /entity_id=sensor\.ups,sensor\.server,sensor\.switch&/);
  } finally {
    er.window.history.pushState = () => {};
    delete er.window.dispatchEvent;
  }
});

test("the rest of an upstream device with an intermediate device idle today: what hangs under it counts", async () => {
  // A plug powering a UPS powering a server; the UPS's meter reads nothing today, the server still runs.
  const prefs = {
    energy_sources: [],
    device_consumption: [
      { stat_consumption: "sensor.plug", name: "Plug" },
      { stat_consumption: "sensor.ups", name: "UPS", included_in_stat: "sensor.plug" },
      { stat_consumption: "sensor.server", name: "Server", included_in_stat: "sensor.ups" },
    ],
  };
  const kwh = (id, t) => ({ "sensor.plug": 1, "sensor.ups": t >= at(11, 27) ? 0 : 0.5, "sensor.server": 0.3 })[id];
  const card = await make("energy-ranking-card", {}, rowsHass(prefs, kwh));
  assert.deepEqual(json(card._items.items[0].children.map((i) => i.name)), ["Server", "Plug"], "the server under the plug");
  open(card, { rest: "sensor.plug" });
  await settled();
  // Today 14 − 4.2 (the server, as the row says), this week 110 − (96 × 0.5 by the UPS + 14 × 0.3 by the server).
  assert.equal(card._popPeriod("day").kwh.toFixed(1), "9.8");
  assert.deepEqual(tile(card, "Today"), ["9.8 kWh", undefined]);
  assert.deepEqual(tile(card, "This week"), ["57.8 kWh", undefined]);
});

test("an upstream device's other periods count what hangs under it at its own price (device_prices)", async () => {
  const prefs = {
    energy_sources: [{ type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_in", number_energy_price: 0.3 }] }],
    device_consumption: [
      { stat_consumption: "sensor.ups", name: "UPS" },
      { stat_consumption: "sensor.wallbox", name: "Wallbox", included_in_stat: "sensor.ups" },
    ],
  };
  const kwh = (id) => ({ "sensor.ups": 1, "sensor.wallbox": 0.5 })[id];
  const config = { device_prices: { "sensor.ups": 0.2, "sensor.wallbox": 0.1 } };
  const hass = rowsHass(prefs, kwh);
  const card = await make("energy-ranking-card", config, hass);
  open(card, { id: "sensor.ups" });
  await settled();
  assert.deepEqual(json(hass.ws.at(-1).statistic_ids), ["sensor.ups", "sensor.wallbox"]);
  // This week: 110 kWh at 0.20, the wallbox's 55 kWh at 0.10 instead: 22.00 − 5.50.
  assert.deepEqual(tile(card, "This week"), ["110 kWh", "€16.50"]);
  const week = await make("energy-ranking-card", { ...config, period: "week" }, rowsHass(prefs, kwh));
  assert.equal(week._items.items[0].cost.toFixed(2), "16.50", "the Week tab says the same");
  // Its rest at the UPS's price: 55 kWh at 0.20.
  open(card, { rest: "sensor.ups" });
  await settled();
  assert.deepEqual(tile(card, "This week"), ["55.0 kWh", "€11.00"]);
  // A price entity under it is asked for with the statistics.
  const priced = rowsHass(prefs, kwh);
  const other = await make("energy-ranking-card", { device_prices: { "sensor.wallbox": "sensor.ev_tariff" } }, priced);
  open(other, { id: "sensor.ups" });
  await settled();
  assert.deepEqual(json(priced.ws.at(-1).statistic_ids), ["sensor.ups", "sensor.wallbox", "sensor.ev_tariff"]);
});

test("a popup's statistics coming back after it closed, or after another device opened, are dropped", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  const answer = hass.callWS;
  const pending = [];
  // The two requests of an opening (hour by hour, month by month) answered together.
  let both = [];
  hass.callWS = (msg) =>
    new Promise((resolve) => {
      both.push(() => resolve(answer(msg)));
      if (both.length < 2) return;
      const pair = both;
      both = [];
      pending.push(() => {
        for (const f of pair) f();
      });
    });
  open(card, { id: "sensor.oven_energy" });
  open(card, { id: "sensor.fridge_energy" });
  pending[0]();
  await settled();
  assert.equal(card._popData, null, "the oven's answer is not the fridge's");
  pending[1]();
  await settled();
  assert.equal(card._popData.root, "sensor.fridge_energy");
  open(card, { id: "sensor.oven_energy" });
  card._popEl.listeners.click({ stopPropagation() {}, target: { closest: () => ({ dataset: {} }) } });
  pending[2]();
  await settled();
  assert.equal(card._popData, null);
  assert.equal(card._popEl, null, "not drawn again");
  hass.callWS = answer;
});

test("the popup closes when the card leaves the screen (IntersectionObserver)", async () => {
  const card = await make("energy-ranking-card");
  let io;
  er.window.IntersectionObserver = class {
    constructor(cb) {
      io = this;
      this.cb = cb;
    }
    observe() {}
    disconnect() {}
  };
  try {
    card.connectedCallback();
    io.cb([{ isIntersecting: true }]);
    open(card, { id: "sensor.oven_energy" });
    io.cb([{ isIntersecting: true }]);
    assert.ok(card._pop, "still on screen");
    io.cb([{ isIntersecting: false }]);
    assert.equal(card._pop, null);
    assert.equal(card._popEl, null);
    // Away: no statistics asked for, however old; back: at once
    const { ws } = card._hass;
    const asked = ws.length;
    card._data.at -= 3600000;
    card.hass = { ...card._hass };
    await settle();
    assert.equal(ws.length, asked);
    io.cb([{ isIntersecting: true }]);
    await settle();
    assert.ok(ws.length > asked);
    card.disconnectedCallback();
  } finally {
    delete er.window.IntersectionObserver;
  }
});

test("popup_card: kept connected across the card's redraws, made again on ll-rebuild", async () => {
  const made = [];
  er.window.loadCardHelpers = async () => ({
    createCardElement: (conf) => {
      const el = { ...fakeNode(), conf, removed: false };
      const remove = el.remove;
      el.remove = function () {
        this.removed = true;
        remove.call(this);
      };
      made.push(el);
      return el;
    },
  });
  try {
    const hass = makeHass();
    const card = await make("energy-ranking-card", { popup_card: { type: "statistics-graph", entities: ["$entity"] } }, hass);
    open(card, { id: "sensor.oven_energy" });
    const slot = fakeNode();
    const body = card._popEls.body;
    body.querySelector = (s) => (s === ".embed" ? slot : null);
    await settled();
    assert.equal(made[0].parentNode, slot);
    // A redraw of the card (new states, a new price): the layer, the card in it and the body are left alone.
    let writes = 0;
    let markup = body.innerHTML;
    Object.defineProperty(body, "innerHTML", { get: () => markup, set: (v) => { writes++; markup = v; } });
    const next = { ...hass, states: { ...hass.states, "sensor.price": { ...hass.states["sensor.price"], state: "0.3" } } };
    card._sig = null;
    card.hass = next;
    assert.equal(card._popEl.parentNode, card.shadowRoot);
    assert.ok(card.shadowRoot.children.includes(card._box) && card.shadowRoot.children.includes(card._popEl));
    assert.equal(made[0].parentNode, slot);
    assert.equal(made[0].removed, false);
    assert.equal(made[0].hass, next);
    assert.equal(writes, 0, "the body is not rewritten");
    // Home Assistant asks for the card again (a custom card defined later): the new one takes its place.
    made[0].listeners["ll-rebuild"]({ stopPropagation() {} });
    assert.equal(made[0].removed, true);
    await settled();
    assert.equal(made.length, 2);
    assert.equal(made[1].parentNode, slot);
    assert.equal(made[1].hass, next);
  } finally {
    delete er.window.loadCardHelpers;
  }
});

test("popup_card outside Home Assistant (no card helpers): the built-in detail instead", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", { popup_card: { type: "statistics-graph" } }, hass);
  open(card, { id: "sensor.oven_energy" });
  await settled();
  assert.equal(card._embedMode, false);
  assert.match(popup(card), /class="ptiles"/);
  assert.doesNotMatch(popup(card), /class="embed"/);
});

test("the popup's keyboard: Escape left to a dialog over it, Tab kept inside, the focus given back", async () => {
  const card = await make("energy-ranking-card");
  const scrolled = [];
  const make0 = card._makeLayer;
  card._makeLayer = function () {
    make0.call(this);
    this._popEls.pop.scrollIntoView = (o) => scrolled.push(o);
  };
  let row = open(card, { id: "sensor.oven_energy" });
  assert.deepEqual(json(scrolled), [{ block: "nearest" }], "brought on screen, anchored at the top");
  // From the keyboard (a click of detail 0) ✕ takes the focus; from a mouse or a finger, the dialog itself (no ring).
  const focused = [];
  const make1 = card._makeLayer;
  card._makeLayer = function () {
    make1.call(this);
    this._popEls.pop.focus = () => focused.push("pop");
    this._popEls.head.querySelector = (s) => (s === ".x" ? { focus: () => focused.push("x") } : null);
  };
  bindRows(card, [row]);
  row.fn({ detail: 1 });
  row.fn({ detail: 0 });
  assert.deepEqual(focused, ["pop", "x"]);
  card._makeLayer = make0;
  row = open(card, { id: "sensor.oven_energy" });
  // Another card's more-info opened over it takes the key; so does a key some handler already used.
  er.window.fire("keydown", { key: "Escape", composedPath: () => [{ localName: "ha-more-info-dialog" }, { localName: "body" }] });
  er.window.fire("keydown", { key: "Escape", defaultPrevented: true, composedPath: () => [] });
  assert.ok(card._pop);
  // Tab past the last button comes back to ✕, Shift+Tab before ✕ goes to the last button.
  const els = card._popEls;
  const [x, a, b] = [btn({}), btn({}), btn({})];
  els.head.querySelector = () => x;
  els.acts.querySelectorAll = () => [a, b];
  els.pop.children.at(-1).listeners.focus();
  els.pop.children[0].listeners.focus();
  assert.deepEqual([x.focused, a.focused, b.focused], [1, undefined, 1]);
  // Escape inside the popup closes it alone (not the card editor's dialog around it), the focus back on the row.
  let stopped = false;
  card._popEl.listeners.keydown({ key: "Escape", stopPropagation: () => (stopped = true) });
  assert.equal(card._pop, null);
  assert.ok(stopped);
  assert.equal(card._box.inert, false);
  assert.equal(row.focused, 1);
  // Not after More info: Home Assistant's dialog takes the focus.
  row = open(card, { id: "sensor.oven_energy" });
  card.dispatchEvent = () => {};
  card._popEl.listeners.click({ stopPropagation() {}, target: { closest: () => ({ dataset: { act: "more" } }) } });
  assert.equal(row.focused, undefined);
});

test("the built-in detail is built once per change, not on each update of Home Assistant", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  open(card, { id: "sensor.oven_energy" });
  await settled();
  const detail = card._detail;
  assert.ok(detail?.html.includes("ptiles"));
  card.hass = { ...hass };
  assert.equal(card._detail, detail);
  card._sig = null;
  card.hass = { ...hass, language: "fr", locale: { language: "fr" } };
  assert.notEqual(card._detail, detail);
});

// ── Detail popup: follow-up review ───────────────────────────────────────────
test("the card is its own stacking context: the popup's layer stays under Home Assistant's header and buttons", () => {
  const css = cards["energy-ranking-card"].styles;
  assert.match(css, /:host \{ position: relative; isolation: isolate; \}/);
  assert.match(css, /var\(--ha-card-border-radius, var\(--ha-border-radius-lg, 12px\)\)/);
});

test("the layer fits ha-card's border and corners as drawn (card-mod, a theme), read at open", async () => {
  const card = await make("energy-ranking-card");
  const styles = {
    borderTopStyle: "none", borderRightStyle: "none", borderBottomStyle: "none", borderLeftStyle: "none",
    borderTopWidth: "1px", borderRightWidth: "1px", borderBottomWidth: "1px", borderLeftWidth: "1px",
    borderTopLeftRadius: "24px", borderTopRightRadius: "24px", borderBottomRightRadius: "24px", borderBottomLeftRadius: "24px",
  };
  er.window.getComputedStyle = () => styles;
  try {
    card._box.querySelector = (s) => (s === "ha-card" ? {} : null);
    open(card, { id: "sensor.oven_energy" });
    assert.equal(card._popEl.style.inset, "0px 0px 0px 0px", "no border: up to the edge");
    assert.equal(card._popEl.style.borderRadius, "24px 24px 24px 24px");
    card._closePop();
    Object.assign(styles, { borderTopStyle: "solid", borderRightStyle: "solid", borderBottomStyle: "solid", borderLeftStyle: "solid", borderTopLeftRadius: "50%" });
    open(card, { id: "sensor.oven_energy" });
    assert.equal(card._popEl.style.inset, "1px 1px 1px 1px");
    assert.equal(card._popEl.style.borderRadius, undefined, "a percentage: the stylesheet's");
    card._closePop();
    styles.borderTopLeftRadius = "24px";
    open(card, { id: "sensor.oven_energy" });
    assert.equal(card._popEl.style.borderRadius, "23px 23px 23px 23px", "inside the border");
  } finally {
    delete er.window.getComputedStyle;
  }
});

test("Tab from the dialog itself (opened by a pointer) goes to ✕, Shift+Tab to the last button", async () => {
  const card = await make("energy-ranking-card");
  open(card, { id: "sensor.oven_energy" });
  const els = card._popEls;
  const [x, a, b] = [btn({}), btn({}), btn({})];
  els.head.querySelector = () => x;
  els.acts.querySelectorAll = () => [a, b];
  let prevented = 0;
  const key = (target, shiftKey) => els.pop.listeners.keydown({ key: "Tab", shiftKey, target, preventDefault: () => prevented++ });
  key(els.pop, false);
  key(els.pop, true);
  assert.deepEqual([x.focused, a.focused, b.focused, prevented], [1, undefined, 1, 2]);
  // From a button inside, Tab is left to the browser (and the guards).
  key(x, false);
  assert.deepEqual([x.focused, prevented], [1, 2]);
});

test("the open detail follows the card's refreshes, its data kept until the new one comes; not a popup_card", async () => {
  const hass = makeHass();
  const card = await make("energy-ranking-card", {}, hass);
  open(card, { id: "sensor.oven_energy" });
  await settled();
  const first = card._popData;
  assert.ok(first);
  const answer = hass.callWS;
  const pending = [];
  hass.callWS = (msg) => new Promise((resolve) => pending.push(() => resolve(answer(msg))));
  card._fetch();
  await settled();
  pending.shift()(); // the card's own statistics
  await settled();
  assert.equal(pending.length, 2, "the popup's statistics asked for again");
  assert.equal(card._popData, first, "the old data shown meanwhile");
  // A second refresh before the first answer: only the last answer is kept.
  card._fetchPop(card._popToken);
  const late = pending.splice(0, 2);
  for (const f of pending.splice(0)) f();
  await settled();
  const second = card._popData;
  assert.ok(second.n > first.n);
  for (const f of late) f();
  await settled();
  assert.equal(card._popData, second, "an older answer dropped");
  hass.callWS = answer;
  // popup_card: nothing asked.
  card._closePop();
  card._embedMode = true;
  card._pop = { id: "sensor.oven_energy" };
  card._popData = second;
  const asked = hass.ws.length;
  await card._fetch();
  await settled();
  assert.equal(hass.ws.filter((m) => m.type === "recorder/statistics_during_period").length, hass.ws.slice(0, asked).filter((m) => m.type === "recorder/statistics_during_period").length + 1, "the card's own request only");
});

test("a Rest of… popup's current tile comes from the same hour-by-hour data as its chart; the ranking unchanged", async () => {
  // A plug powering a UPS powering a server; the UPS reads nothing this morning, then more than the server.
  const prefs = {
    energy_sources: [],
    device_consumption: [
      { stat_consumption: "sensor.plug", name: "Plug" },
      { stat_consumption: "sensor.ups", name: "UPS", included_in_stat: "sensor.plug" },
      { stat_consumption: "sensor.server", name: "Server", included_in_stat: "sensor.ups" },
    ],
  };
  const kwh = (id, t) => ({ "sensor.plug": 1, "sensor.ups": t >= at(11, 27) && t < at(11, 27, 7) ? 0 : 0.6, "sensor.server": 0.3 })[id];
  const card = await make("energy-ranking-card", {}, rowsHass(prefs, kwh));
  const rest = card._items.items[0].children.find((k) => k.rest);
  const ranked = rest.kwh;
  open(card, { rest: "sensor.plug" });
  assert.deepEqual(tile(card, "Today"), [card._kwh(ranked), undefined], "the card's value until the statistics come");
  await settled();
  // 14 kWh through the plug, minus 7 × 0.3 (the server, the UPS silent) and 7 × 0.6 (the UPS).
  assert.deepEqual(tile(card, "Today"), ["7.7 kWh", undefined]);
  assert.equal(card._popPeriod("day").kwh.toFixed(1), "7.7");
  assert.equal(card._items.items[0].children.find((k) => k.rest).kwh, ranked, "the ranking keeps its own numbers");
});

test("rolling periods (#16): the last 7, 30 and 365 days from midnight, against as many days before", () => {
  const week = er.erRange("week", NOW, 1, undefined, true);
  assert.deepEqual(json(week), { start: at(11, 21), end: NOW, prev: at(11, 14), prevEnd: at(11, 20, 14), rolling: 7 });
  const month = er.erRange("month", NOW, 1, undefined, true);
  assert.equal(month.start, at(10, 29));
  assert.equal(month.prev, at(9, 29));
  assert.equal(month.rolling, 30);
  const year = er.erRange("year", NOW, 1, undefined, true);
  assert.equal(year.start, at(11, 28, 0, 2025));
  assert.equal(year.prev, at(11, 28, 0, 2024));
  assert.equal(year.today, at(11, 27));
  // The day stays today
  assert.deepEqual(json(er.erRange("day", NOW, 1, undefined, true)), json(er.erRange("day", NOW, 1)));
  // Chart bars: a day each, or twelve bars of about a month over the 365 days
  assert.equal(er.erEdges("week", week.start, undefined, 7).length, 8);
  assert.equal(er.erEdges("month", month.start, undefined, 30).length, 31);
  const y = er.erEdges("year", year.start, undefined, 365);
  assert.equal(y.length, 13);
  assert.equal(y[12], at(11, 28));
});

test("rolling periods (#16): tabs, subtitle and pill say the days", async () => {
  const card = await make("energy-ranking-card", { period: "week", period_mode: "rolling" });
  const html = painted(card);
  assert.match(html, />7 days<\/button>/);
  assert.match(html, />30 days<\/button>/);
  assert.match(html, />365 days<\/button>/);
  assert.match(html, />Day<\/button>/);
  assert.match(html, /Last 7 days · /);
  assert.match(html, /vs previous 7 days/);
  const ask = card._hass.ws.find((m) => m.type === "recorder/statistics_during_period");
  assert.equal(Date.parse(ask.start_time), at(11, 14));
});

test("Now tab (#15): the devices' power from their power sensors, nested, live", async () => {
  const prefs = {
    ...PREFS,
    device_consumption: [
      { stat_consumption: "sensor.water_heater_energy", stat_rate: "sensor.water_heater_power" },
      { stat_consumption: "sensor.oven_energy", stat_rate: "sensor.oven_power" },
      { stat_consumption: "sensor.fridge_energy", stat_rate: "sensor.fridge_power", included_in_stat: "sensor.oven_energy" },
      { stat_consumption: "sensor.desk_pc_energy" },
    ],
  };
  const hass = makeHass({ prefs });
  hass.states["sensor.water_heater_power"] = { state: "2.1", attributes: { unit_of_measurement: "kW" } };
  hass.states["sensor.oven_power"] = { state: "900", attributes: { unit_of_measurement: "W" } };
  hass.states["sensor.fridge_power"] = { state: "85", attributes: { unit_of_measurement: "W" } };
  const card = await make("energy-ranking-card", { period: "now" }, hass);
  const m = card._items;
  assert.equal(m.state, "ok");
  assert.deepEqual(json(m.items.map((i) => [i.name, i.kwh])), [["Water heater", 2100], ["Oven", 900]]);
  assert.equal(m.items[1].children[0].name, "Fridge");
  assert.equal(m.total.kwh, 3000);
  assert.equal(m.other, null);
  const html = painted(card);
  assert.match(html, />Now<\/button>/);
  assert.match(html, /<span class="rkwh">2\.10 kW<\/span>/);
  assert.match(html, /<span class="rkwh">85 W<\/span>/);
  assert.match(html, /<span class="bpt">Live<\/span>/);
  assert.match(html, /Now · 3\.00 kW/);
  assert.ok(!hass.ws.some((w) => w.type === "recorder/statistics_during_period"), "no statistics for Now");
  // A total power sensor brings the Other line
  const withTotal = await make("energy-ranking-card", { period: "now", total_power_entity: "sensor.home_power" }, Object.assign(hass, { ws: [] }));
  hass.states["sensor.home_power"] = { state: "3.6", attributes: { unit_of_measurement: "kW" } };
  withTotal._sig = null;
  withTotal._render();
  assert.equal(Math.round(withTotal._items.other.kwh), 600);
});

test("Now tab (#15): offered only with power sensors; YAML `power` on entities", async () => {
  const plain = await make("energy-ranking-card");
  assert.doesNotMatch(painted(plain), />Now<\/button>/);
  const hass = makeHass();
  hass.states["sensor.oven_power"] = { state: "0", attributes: { unit_of_measurement: "W" } };
  const card = await make("energy-ranking-card", { period: "now", entities: [{ entity: "sensor.oven_energy", power: "sensor.oven_power" }] }, hass);
  assert.equal(card._items.state, "none");
  assert.match(painted(card), /No device drawing power right now/);
  const none = await make("energy-ranking-card", { period: "now" });
  assert.equal(none._items.state, "nopower");
});

test("the editor sets its schema and labels again once the language's translations are in", () => {
  // Until its file has loaded, a language reads the English texts (scripts/i18n-split.mjs).
  const tables = [er.ER_I18N, er.RC_I18N];
  const saved = tables.map((t) => ({ ...t.fr }));
  for (const t of tables) for (const k of Object.keys(t.fr)) t.fr[k] = t.en[k];
  try {
    const ed = new (er.customElements.get("energy-ranking-card-editor"))();
    const config = { type: "custom:energy-ranking-card", language: "fr" };
    ed.setConfig(config);
    ed.hass = makeHass();
    const form = ed.children[0];
    const [schema, label] = [form.schema, form.computeLabel];
    assert.equal(label({ name: "language" }), er.RC_I18N.en.ed_language ?? er.ER_I18N.en.ed_language);
    for (const [i, t] of tables.entries()) Object.assign(t.fr, saved[i]);
    // The redraw the translations loader asks for once the file is in: the same config object.
    ed.setConfig(config);
    assert.notEqual(form.schema, schema);
    assert.notEqual(form.computeLabel, label);
    assert.equal(form.computeLabel({ name: "language" }), saved[1].ed_language ?? saved[0].ed_language);
  } finally {
    for (const [i, t] of tables.entries()) Object.assign(t.fr, saved[i]);
  }
});
