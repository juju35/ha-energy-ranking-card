// The mock home of the screenshots and animations: an Energy dashboard with six devices, a grid import and a fixed
// price, whose hourly statistics the page's callWS makes up from each device's kWh in the period and in the one
// before. The clock is fixed (Friday 27 November 2026, 14:00), so that a capture only changes when the card does.
const st = (entity_id, state, attributes = {}) => ({ entity_id, state, attributes, last_changed: "2026-11-01T00:00:00Z" });
const NOW = new Date(2026, 10, 27, 14, 0).getTime();

const NAMES = {
  "sensor.water_heater_energy": "Water heater",
  "sensor.washing_machine_energy": "Washing machine",
  "sensor.oven_energy": "Oven",
  "sensor.fridge_energy": "Fridge",
  "sensor.air_conditioner_energy": "Air conditioner",
  "sensor.desk_pc_energy": "Desk PC",
  "sensor.ups_energy": "UPS",
  "sensor.server_energy": "Server",
  "sensor.network_switch_energy": "Network switch",
  "sensor.access_points_energy": "Access points",
};

// Today: more than yesterday.
const DAY = {
  "sensor.water_heater_energy": [3.8, 3.4],
  "sensor.washing_machine_energy": [2.1, 2.1],
  "sensor.oven_energy": [1.6, 2.0],
  "sensor.fridge_energy": [1.2, 1.2],
  "sensor.air_conditioner_energy": [0.9, 1.1],
  "sensor.desk_pc_energy": [0.7, 0.6],
  "sensor.grid_import": [14.2, 12.7],
};

// `scene`: day (more than yesterday), week (less than last week), month (about the same), none (nothing measured),
// now (the devices' power at the moment).
// Each statistic: [kWh in the current stretch, kWh in the same stretch before].
const SCENES = {
  day: { period: "day", specs: DAY },
  week: {
    period: "week",
    specs: {
      "sensor.water_heater_energy": [21.4, 24.0],
      "sensor.washing_machine_energy": [9.8, 10.5],
      "sensor.oven_energy": [7.2, 8.1],
      "sensor.fridge_energy": [8.3, 8.2],
      "sensor.air_conditioner_energy": [3.1, 5.6],
      "sensor.desk_pc_energy": [4.0, 3.9],
      "sensor.grid_import": [71.5, 80.2],
    },
  },
  month: {
    period: "month",
    specs: {
      "sensor.water_heater_energy": [96.1, 94.0],
      "sensor.washing_machine_energy": [41.0, 40.2],
      "sensor.oven_energy": [33.5, 32.9],
      "sensor.fridge_energy": [34.8, 35.1],
      "sensor.air_conditioner_energy": [12.2, 11.8],
      "sensor.desk_pc_energy": [17.4, 17.0],
      "sensor.grid_import": [318.0, 312.5],
    },
  },
  // Solar panels (#34): the water heater runs at noon, the others as the day goes.
  solar: {
    period: "day",
    solar: true,
    specs: { ...DAY, "sensor.grid_import": [7.4, 7.9], "sensor.solar_production": [9.6, 7.4], "sensor.grid_export": [2.8, 2.6] },
  },
  none: { period: "day", specs: {} },
  // The Now tab (#15): each device's power sensor (W), given by the Energy dashboard (`stat_rate`); no statistics.
  now: {
    period: "now",
    specs: {},
    power: {
      "sensor.water_heater_energy": 2150,
      "sensor.washing_machine_energy": 480,
      "sensor.oven_energy": 1320,
      "sensor.fridge_energy": 86,
      "sensor.air_conditioner_energy": 0,
      "sensor.desk_pc_energy": 142,
    },
  },
  // The water heater's detail popup (#12): its own kWh for today, this week, this month and this year; its plug's switch (#24).
  detail: {
    period: "day",
    plug: "sensor.water_heater_energy",
    specs: { ...DAY, "sensor.water_heater_energy": { day: [3.8, 3.4], week: [21.4, 24.0], month: [96.1, 94.0], year: [1180, 1265] } },
  },
  // A UPS powering a server, a switch and the access points (the Energy dashboard's upstream device).
  upstream: {
    period: "day",
    devices: [
      ["sensor.ups_energy"],
      ["sensor.server_energy", "sensor.ups_energy"],
      ["sensor.network_switch_energy", "sensor.ups_energy"],
      ["sensor.access_points_energy", "sensor.ups_energy"],
      ["sensor.water_heater_energy"],
      ["sensor.oven_energy"],
    ],
    specs: {
      "sensor.ups_energy": [10, 9.4],
      "sensor.server_energy": [6.5, 6.1],
      "sensor.network_switch_energy": [1.0, 1.0],
      "sensor.access_points_energy": [0.5, 0.5],
      "sensor.water_heater_energy": [3.8, 3.4],
      "sensor.oven_energy": [1.6, 2.0],
      "sensor.grid_import": [17.0, 16.1],
    },
  },
};

// The page's clock and the card's callWS, as script source: window.Date fixed, window.__ws answering the Energy
// dashboard's settings and the statistics from the specs put on the hass object (`this.__specs`, [current, before],
// or one such pair per period), spread over the hours of each stretch along a day's profile (a morning and an
// evening peak); the stretch before goes on to the end of its period at the same pace, for the detail's dotted line.
export const pageScript = () => `(() => {
  const N = ${NOW};
  const R = Date;
  window.Date = class extends R {
    constructor(...a) { super(...(a.length ? a : [N])); }
    static now() { return N; }
  };
  const H = 3600000;
  const kindOf = (from, to) => (to - from <= 2 * 86400000 ? "day" : to - from <= 14 * 86400000 ? "week" : "month");
  const startOf = (from, to) => {
    const d = new R(to);
    const today = new R(d.getFullYear(), d.getMonth(), d.getDate());
    if (kindOf(from, to) === "day") return today.getTime();
    if (kindOf(from, to) === "week") return new R(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7)).getTime();
    return new R(d.getFullYear(), d.getMonth(), 1).getTime();
  };
  const PROFILE = [3, 2, 2, 2, 2, 3, 8, 12, 9, 5, 4, 4, 5, 4, 4, 4, 5, 8, 11, 12, 10, 7, 5, 4];
  // The sun and what follows it (the panels, their export, a water heater run at noon), and the grid at night.
  const SUN = [0, 0, 0, 0, 0, 0, 0, 0, 1, 4, 8, 11, 12, 11, 8, 4, 1, 0, 0, 0, 0, 0, 0, 0];
  const NIGHT = [6, 5, 5, 5, 5, 6, 12, 14, 9, 3, 1, 0, 0, 1, 2, 5, 8, 12, 14, 14, 12, 9, 7, 6];
  const PROFILES = { "sensor.solar_production": SUN, "sensor.grid_export": SUN, "sensor.water_heater_energy": SUN, "sensor.grid_import": NIGHT };
  const weight = (t, id) => (PROFILES[id] || PROFILE)[new R(t).getHours()];
  // \`total\` over [from, upTo), the hours on to \`to\` at the same pace.
  const spread = (from, to, total, upTo = to, id = null) => {
    const n = Math.max(1, Math.round((to - from) / H));
    const hours = Array.from({ length: n }, (_, i) => from + i * H);
    const sum = hours.filter((t) => t < upTo).reduce((s, t) => s + weight(t, id), 0) || 1;
    return hours.map((t) => ({ start: t, end: t + H, change: (total * weight(t, id)) / sum }));
  };
  // A device with one pair per period, asked for from last month's start (the detail popup's single request): the
  // stretches laid end to end — last month, this month to last week, last week, this week to yesterday, yesterday,
  // today — so that today, this week and this month each sum to their own figure, and yesterday goes on to its end.
  const nested = (v, from, to) => {
    const d = new R(to);
    const back = (d.getDay() + 6) % 7;
    const day = new R(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const yday = new R(d.getFullYear(), d.getMonth(), d.getDate() - 1).getTime();
    const week = new R(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
    const pweek = new R(d.getFullYear(), d.getMonth(), d.getDate() - back - 7).getTime();
    const month = new R(d.getFullYear(), d.getMonth(), 1).getTime();
    const sum = (rows) => rows.reduce((s, r) => s + r.change, 0);
    const lastMonth = spread(from, month, v.month[1], Math.min(month, from + (to - month)));
    const lastWeek = spread(pweek, week, v.week[1], pweek + (to - week));
    const yesterday = spread(yday, day, v.day[1], yday + (to - day));
    const today = spread(day, to, v.day[0]);
    const thisWeek = spread(week, yday, v.week[0] - v.day[0] - sum(yesterday));
    const thisMonth = spread(month, pweek, v.month[0] - v.week[0] - sum(lastWeek));
    return [...lastMonth, ...thisMonth, ...lastWeek, ...thisWeek, ...yesterday, ...today];
  };
  window.__ws = async function (msg) {
    if (msg.type === "energy/get_prefs") return this.__prefs;
    const from = R.parse(msg.start_time);
    const to = R.parse(msg.end_time);
    const start = startOf(from, to);
    const prevEnd = Math.min(start, from + (to - start));
    const out = {};
    for (const id of msg.statistic_ids) {
      const v = this.__specs[id];
      // Month by month from the start of last year (the detail's year): heavier in winter, last year whole.
      if (msg.period === "month") {
        const w = [5, 5, 4, 3, 3, 2, 2, 2, 3, 3, 4, 5];
        const y = new R(to).getFullYear();
        const m = new R(to).getMonth();
        const sum = w.slice(0, m + 1).reduce((a, b) => a + b, 0);
        if (v?.year) out[id] = [1, 0].flatMap((back) => w.slice(0, back ? 12 : m + 1).map((x, i) => ({ start: new R(y - back, i, 1).getTime(), change: (v.year[back] * x) / sum })));
        continue;
      }
      if (v && !Array.isArray(v) && kindOf(from, to) === "month") {
        out[id] = nested(v, from, to);
        continue;
      }
      const s = Array.isArray(v) ? v : v?.[kindOf(from, to)];
      if (s) out[id] = [...spread(from, start, s[1], prevEnd, this.__solar && id), ...spread(start, to, s[0], to, this.__solar && id)];
    }
    return out;
  };
})();`;

export const setup = (s) => {
  const v = SCENES[s.scene];
  const states = Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [id, st(id, "100", { friendly_name: `${name} Energy`, unit_of_measurement: "kWh", device_class: "energy" })]));
  // A power sensor beside each energy sensor of the scene that has one (sensor.oven_energy → sensor.oven_power).
  const powerOf = (id) => id.replace(/_energy$/, "_power");
  for (const [id, w] of Object.entries(v.power || {})) {
    states[powerOf(id)] = st(powerOf(id), String(w), { friendly_name: `${NAMES[id]} Power`, unit_of_measurement: "W", device_class: "power" });
  }
  const rate = (id) => (v.power && id in v.power ? { stat_rate: powerOf(id) } : {});
  const entities = Object.fromEntries(Object.keys(NAMES).map((id) => [id, { entity_id: id, device_id: `dev_${id}` }]));
  if (v.plug) {
    const id = v.plug.replace(/^sensor\.(.*)_energy$/, "switch.$1");
    states[id] = st(id, "on", { friendly_name: NAMES[v.plug], device_class: "outlet" });
    entities[id] = { entity_id: id, device_id: `dev_${v.plug}` };
  }
  const devices = Object.fromEntries(Object.entries(NAMES).map(([id, name]) => [`dev_${id}`, { name }]));
  return {
    hass: {
      language: "en",
      locale: { language: "en" },
      config: { currency: "EUR" },
      entities,
      devices,
      states,
      __prefs: {
        energy_sources: [{ type: "grid", flow_from: [{ stat_energy_from: "sensor.grid_import", number_energy_price: 0.1952 }], flow_to: v.solar ? [{ stat_energy_to: "sensor.grid_export" }] : [] }, ...(v.solar ? [{ type: "solar", stat_energy_from: "sensor.solar_production" }] : [])],
        device_consumption: v.devices
          ? v.devices.map(([stat_consumption, included_in_stat]) => ({ stat_consumption, ...(included_in_stat ? { included_in_stat } : {}) }))
          : Object.keys(NAMES).slice(0, 6).map((stat_consumption) => ({ stat_consumption, ...rate(stat_consumption) })),
      },
      __specs: v.specs,
      __solar: !!v.solar,
    },
    config: { period: v.period, ...s.config },
    open: s.open,
  };
};
