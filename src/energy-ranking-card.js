/**
 * energy-ranking-card / energy-ranking-mini-card: the devices that use the most energy over the day, the week, the
 * month or the year, with their kWh, their cost and how they compare with the period before, and what the devices do not measure.
 * https://github.com/juju35/ha-energy-ranking-card
 */

// The statistics are fetched again this often while the card is on screen (ms), and at once for a new period.
const ER_REFRESH = 5 * 60 * 1000;
// Sooner when the Energy dashboard's settings could not be read (Home Assistant starting): the first wait, doubled at
// each failure up to ER_REFRESH.
const ER_RETRY = 15 * 1000;
// With a battery, the hourly statistics are read from this long before the period: what it holds went in earlier.
const ER_BATTERY_LEAD = 7 * 24 * 60 * 60 * 1000;
// One loop of the banner's animation (s): the appliances bob once, the bolt flickers once.
const ER_LOOP = 2.4;
// The colour of each status: more than the period before, less, about the same (or nothing before), nothing yet.
const ER_COLORS = { up: "#c77700", down: "#2f9e44", flat: "#1c7ed6", none: "#8a929c" };

// The dialogs that take Escape for themselves when they open over the card's detail popup (#12).
const ER_DIALOGS = /^(ha-dialog|ha-md-dialog|ha-adaptive-dialog|ha-more-info-dialog|dialog)$/i;

// The status pill's place, decided by measurement after each render and each new width (the same rule on every
// card): on the title row, right after the title, only when the whole title and the pill's whole label fit there;
// otherwise on its own line under the subtitle (clamped to one line). When the label is still cut there, or the text
// block leaves the banner or runs over its ground strip, the pill keeps its dot alone, on the title row (its label
// stays in title and aria-label). A card of 200 px or less shows the dot alone anyway (CSS), beside the title.
// A text's whole width (px, fractional), cut or not: its text measured by a range, which neither the ellipsis nor the
// box clips — scrollWidth and clientWidth are whole pixels, so a text cut by less than one went unseen.
const erTextWidth = (el) => {
  let w = 0;
  try {
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    w = range.getBoundingClientRect().width;
  } catch {
    // No range (an old engine): the box's measures below.
  }
  return Math.max(w, el.scrollWidth > el.clientWidth ? el.scrollWidth : el.getBoundingClientRect().width);
};
const erPlacePill = (head, row, ground) => {
  if (!head) return;
  head.removeAttribute("data-wrap");
  head.removeAttribute("data-dot");
  const pill = row.querySelector(":scope > .bpill, :scope > .pill");
  const text = pill?.querySelector(".bpt, .pt");
  if (!text?.getBoundingClientRect || text.getBoundingClientRect().width <= 1) return;
  const name = row.querySelector(".title");
  const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
  const title = name ? erTextWidth(name) + gap : 0;
  if (title + pill.getBoundingClientRect().width <= row.getBoundingClientRect().width + 0.05) return;
  head.setAttribute("data-wrap", "");
  const box = row.parentElement.getBoundingClientRect();
  const frame = head.getBoundingClientRect();
  const out = ground && (box.bottom > ground.getBoundingClientRect().top + 0.5 || box.top < frame.top - 0.5);
  if (erTextWidth(text) > text.getBoundingClientRect().width + 0.05 || out) {
    head.removeAttribute("data-wrap");
    head.setAttribute("data-dot", "");
  }
};

// The element that scrolls `el`: its closest scrolling ancestor (shadow roots crossed), else the page.
const erScroller = (el) => {
  for (let n = el.assignedSlot || el.parentNode || el.host; n; n = n.assignedSlot || n.parentNode || n.host) {
    if (n.nodeType === 1 && n !== document.body && n.scrollHeight > n.clientHeight && /auto|scroll/.test(getComputedStyle(n).overflowY)) return n;
  }
  return document.scrollingElement;
};

// A price of the config: a number (or a numeric string) per kWh, `{ value }`, or a price entity's id; null otherwise.
const erPriceOf = (p) => {
  if (p == null || p === "") return null;
  if (typeof p === "string" && /^[a-z_]+\.[a-z0-9_]+$/i.test(p.trim())) return { entity: p.trim() };
  const n = Number(typeof p === "string" ? p.replace(",", ".") : p);
  return Number.isFinite(n) ? { value: n } : null;
};

// A statistics row's start in ms (recent Home Assistant sends numbers, older versions ISO strings).
const erStartOf = (r) => (typeof r.start === "number" ? r.start : Date.parse(r.start));

// A statistics answer with every row's start in ms.
const erNorm = (stats) => Object.fromEntries(Object.entries(stats || {}).map(([id, rows]) => [id, (rows || []).map((r) => ({ ...r, start: erStartOf(r) }))]));

// The bars of a device's chart: the period so far, the bar of the moment in gold, the whole period before dotted over
// them (an SVG stretched to the chart's width; the dots keep their size).
const erChart = ({ cur, prev, now }) => {
  const n = Math.max(cur.length, prev.length, 1);
  const top = Math.max(...cur.filter((v) => v != null), ...prev, 0) || 1;
  const w = 300;
  const h = 84;
  const bw = w / n;
  const y = (v) => (h - 2 - (v / top) * (h - 8)).toFixed(1);
  const bars = cur
    .map((v, i) => {
      if (v == null) return "";
      const bh = Math.max(1.5, (v / top) * (h - 8));
      return `<rect${i === now ? ' class="now"' : ""} x="${(i * bw + bw * 0.12).toFixed(1)}" y="${(h - 2 - bh).toFixed(1)}" width="${(bw * 0.76).toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5"/>`;
    })
    .join("");
  const line = prev.length ? `<polyline points="${prev.map((v, i) => `${((i + 0.5) * bw).toFixed(1)},${y(v || 0)}`).join(" ")}"/>` : "";
  return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">${bars}${line}</svg>`;
};

// ── Card ─────────────────────────────────────────────────────────────────────
class EnergyRankingCard extends RcCard {
  static tag = "energy-ranking-card";
  static i18n = ER_I18N;
  static defaults = {
    illustration: true,
    illustration_theme: "auto",
    show_subtitle: true,
    animations: true,
    period: "day",
    period_mode: "calendar",
    max_items: 5,
    show_tabs: true,
    show_other: true,
    show_cost: true,
    show_solar: true,
    tap_action: "details",
  };

  // The Energy dashboard's devices are read by default: nothing to set.
  static getStubConfig() {
    return {};
  }

  getCardSize() {
    return 6;
  }

  connectedCallback() {
    super.connectedCallback?.();
    this._timer ??= setInterval(() => this._onScreen() && this._fetch(), ER_REFRESH);
    // The statistics are only asked for once the card is on screen (a card in a hidden view or far down the page waits).
    if (typeof IntersectionObserver === "function") {
      this._io ??= new IntersectionObserver((entries) => {
        const was = this._visible;
        this._visible = entries.at(-1).isIntersecting;
        // Out of sight (scrolled away, another view, a hidden card): the detail popup closes, doing nothing else, and no
        // statistics are asked for until the card is back.
        if (!this._visible) this._leavePop();
        else if (!was) this._render();
      });
      this._io.observe(this);
    }
    // A new width: the status pill is fitted again (in the next frame, and only for a new width).
    if (typeof ResizeObserver !== "function") return;
    this._resize ??= new ResizeObserver((entries) => {
      // The exact width: a CSS breakpoint crossed by a fraction of a pixel changes the header too.
      const w = entries.at(-1).contentRect.width;
      if (w === this._fitWidth) return;
      this._fitWidth = w;
      cancelAnimationFrame(this._fitFrame);
      this._fitFrame = requestAnimationFrame(() => this._fitPill());
    });
    this._resize.observe(this);
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    this._closePop();
    clearInterval(this._timer);
    this._timer = undefined;
    this._io?.disconnect();
    this._io = undefined;
    this._visible = false;
    this._resize?.disconnect();
    this._fitWidth = undefined;
    if (this._fitFrame) cancelAnimationFrame(this._fitFrame);
  }

  // A new config closes the detail popup (its device may be gone).
  setConfig(config) {
    this._closePop();
    super.setConfig(config);
  }

  // The card shown in the detail popup (`popup_card`) follows Home Assistant too, even while a press holds the card.
  set hass(hass) {
    super.hass = hass;
    if (this._embed) this._embed.hass = hass;
  }

  // On screen once seen; always without IntersectionObserver (nothing tells then).
  _onScreen() {
    return this._visible || typeof IntersectionObserver !== "function";
  }

  // `period_mode: rolling` (#16): the last 7, 30 and 365 days instead of this week, month and year.
  _rolling() {
    return this._config.period_mode === "rolling";
  }

  // The range of period `p` up to `now` (erRange), in the card's period mode.
  _range(p, now) {
    const h = this._hass;
    return erRange(p, now, erFirstDay(h), erTz(h), this._rolling());
  }

  // A string of period `p` (`base`: p, sub, vs, was, chart, prev): the period's own, or with rolling periods the
  // "{d} days" one (`chart_days_y` for the year's chart, month by month).
  _tp(base, p, vars = {}) {
    const days = this._rolling() ? ER_ROLLING_DAYS[p] : 0;
    if (!days) return this._t(`${base}_${p}`, vars);
    return this._t(base === "chart" && p === "year" ? "chart_days_y" : `${base}_days`, { ...vars, d: days });
  }

  // The period shown: the tab picked, else the config's.
  _period() {
    const p = this._tab || this._config.period;
    return p === ER_NOW || ER_PERIODS.includes(p) ? p : "day";
  }

  // The tabs: Now first when a device has a power sensor (#15, or `period: now`), then the periods.
  _periods() {
    const src = this._data?.src;
    const now = src?.devices.some((d) => d.power) || this._config.period === ER_NOW;
    return now ? [ER_NOW, ...ER_PERIODS] : ER_PERIODS;
  }

  // The devices, the grid import, the home's consumption (`plus` − `minus`), the price and the devices' own prices
  // (`device_prices`: sensor → price per kWh or price entity): the config's, else the Energy dashboard's.
  _sources(prefs) {
    const c = this._config;
    const listed = (c.entities || [])
      .map((e) =>
        typeof e === "string" ? { stat: e, name: "", parent: null, power: null } : { stat: e?.entity, name: e?.name || "", parent: e?.included_in || null, power: e?.power || null },
      )
      .filter((e) => e.stat);
    const from = erFromPrefs(prefs);
    const devices = listed.length ? listed : from.devices;
    const grid = c.total_entity ? [c.total_entity] : from.grid;
    const plus = c.total_entity ? [c.total_entity] : from.plus;
    const minus = c.total_entity ? [] : from.minus;
    // Where it comes from (erSun): not told by a single meter.
    const { solar, panels, charge, discharge } = c.total_entity ? {} : from;
    const price = erPriceOf(c.price) || (c.price_entity ? { entity: c.price_entity } : from.price);
    const own = {};
    for (const [stat, p] of Object.entries(c.device_prices && typeof c.device_prices === "object" ? c.device_prices : {})) {
      const v = erPriceOf(p);
      if (v) own[stat] = v;
    }
    return { devices, grid, plus, minus, solar: !!solar, panels, charge, discharge, price, own };
  }

  // The settings of the Energy dashboard, then the statistics of the period and of the one before it (hourly; daily for
  // the year, with today and the same day last year hourly).
  async _fetch() {
    const h = this._hass;
    if (!h?.callWS || this._busy) return;
    this._busy = true;
    const period = this._period();
    let failed = false;
    try {
      if (!this._config.entities?.length && !this._prefs)
        this._prefs = await Promise.resolve(h.callWS({ type: "energy/get_prefs" })).catch((err) => {
          // No Energy dashboard set up is an answer, not a failure: asked again with the next refresh only.
          failed = err?.code !== "not_found";
          return null;
        });
      const wait = failed ? Math.min(ER_REFRESH, this._data?.failed ? this._data.wait * 2 : ER_RETRY) : ER_REFRESH;
      const src = this._sources(this._prefs);
      const range = this._range(period, Date.now());
      const prices = [src.price, ...Object.values(src.own)].map((p) => p?.entity).filter(Boolean);
      const ids = [...new Set([...src.devices.map((d) => d.stat), ...src.plus, ...src.minus, ...prices])];
      const ask = (from, to, step) => this._ask(ids, from, to, step);
      let stats = {};
      if (period === ER_NOW) {
        // The Now tab reads the power sensors' states: no statistics to ask for. Still after the render that asked
        // (_collect), not inside it, so that the render of the data is the last one.
        await null;
      } else if (src.devices.length && period === "year") {
        stats = await this._askYear(ids, range, range.prevEnd);
      } else if (src.devices.length) stats = await ask(this._since(range, src), range.end, erStep(period));
      this._data = { period, key: this._key(), at: Date.now(), failed, wait, range, src, stats: erNorm(stats) };
    } finally {
      this._busy = false;
    }
    this._render();
    // The built-in detail open: its other periods and its chart follow the card's data (a new hour, a new day).
    if (this._pop && !this._embedMode && this._popData) this._fetchPop(this._popToken);
  }

  // Where the hourly statistics of `range` are read from (ER_BATTERY_LEAD).
  _since(range, src) {
    return range.prev - (src.charge?.length ? ER_BATTERY_LEAD : 0);
  }

  // The year's statistics (and those of the year before), day by day, but today and the same day last year hour by hour,
  // the latter up to `dayEnd`: both years stop at the same time of day.
  async _askYear(ids, range, dayEnd) {
    const asks = [this._ask(ids, range.prev, range.end, erStep("year")), this._ask(ids, range.prevDay[0], dayEnd, "hour"), this._ask(ids, range.today, range.end, "hour")];
    const [daily, last, today] = (await Promise.all(asks)).map(erNorm);
    return Object.fromEntries(ids.map((id) => [id, erYearRows(daily[id], [...(last[id] || []), ...(today[id] || [])], range)]));
  }

  // The statistics of `ids` over [from, to), by `step` (hour, day, month); nothing when the request fails.
  _ask(ids, from, to, step) {
    return Promise.resolve(
      this._hass.callWS({
        type: "recorder/statistics_during_period",
        start_time: new Date(from).toISOString(),
        end_time: new Date(to).toISOString(),
        statistic_ids: ids,
        period: step,
        types: ["change", "mean"],
        units: { energy: "kWh" },
      }),
    ).catch(() => ({}));
  }

  // A price ({ value } or { entity }) as the hourly prices of `stats` and the price now (a price entity's state, scaled).
  _pricing(p, stats) {
    const h = this._hass;
    const pe = p?.entity;
    const scale = pe ? erPriceScale(h.states?.[pe]?.attributes?.unit_of_measurement) : 1;
    const stateNow = pe ? Number(h.states?.[pe]?.state) * scale : NaN;
    return { prices: erPrices(pe ? stats?.[pe] : null, scale), fixed: p?.value ?? (Number.isFinite(stateNow) ? stateNow : undefined) };
  }

  // What the statistics depend on: a change of period or of sources asks for them again.
  _key() {
    const c = this._config;
    return JSON.stringify([this._period(), c.period_mode, c.entities, c.total_entity, c.total_power_entity, c.price, c.price_entity, c.device_prices]);
  }

  _fmt(n, digits) {
    return erIntl(Intl.NumberFormat, this._lang(), { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(n);
  }

  // kWh: two decimals under 1, one under 100, none above.
  _kwh(v) {
    return `${this._fmt(v, v < 1 ? 2 : v < 100 ? 1 : 0)} kWh`;
  }

  // An amount in the currency, two decimals (up to four for a price per kWh: `max`).
  _money(v, max = 2) {
    const currency = this._config.currency || this._hass.config?.currency || "EUR";
    try {
      return erIntl(Intl.NumberFormat, this._lang(), { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: max }).format(v);
    } catch {
      return `${this._fmt(v, 2)} ${currency}`;
    }
  }

  // A change ("+12%"), or a share ("22%", `sign` false).
  _pct(p, sign = true) {
    return erIntl(Intl.NumberFormat, this._lang(), { style: "percent", maximumFractionDigits: 0, signDisplay: sign ? "exceptZero" : "auto" }).format(p);
  }

  // Where the home's consumption comes from, hour by hour, from `stats` (erSun, #34); null without solar panels or a
  // battery in the Energy dashboard.
  _sun(src, stats, parentOf) {
    if (!src.solar) return null;
    const after = this._config.solar_after_home;
    return erSun(stats, src, (Array.isArray(after) ? after : []).filter((id) => src.devices.some((d) => d.stat === id)), parentOf, this._pricing(src.price, stats));
  }

  // What the ranking is read from besides its statistics: the config, the names and icons, the prices of the moment.
  _inputs(d) {
    const h = this._hass;
    const states = d.src.devices.flatMap(({ stat }) => [h.states?.[stat]?.attributes?.friendly_name, h.states?.[stat]?.attributes?.icon]);
    const prices = [d.src.price, ...Object.values(d.src.own)].filter((p) => p?.entity).flatMap(({ entity: id }) => [h.states?.[id]?.state, h.states?.[id]?.attributes?.unit_of_measurement]);
    return [d, this._config, this._period(), this._lang(), h.entities, h.devices, ...states, ...prices];
  }

  // The ranking: each device's kWh, cost and trend over the period, the "other" line and the totals. Home Assistant
  // sets `hass` several times a second: worked out again only when something it is read from changed.
  _collect() {
    const h = this._hass;
    const d = this._data;
    const period = this._period();
    const stale = !d || d.key !== this._key() || Date.now() - d.at > d.wait;
    if (this._onScreen() && stale && h.callWS && !this._busy) this._fetch();
    if (!d || d.period !== period || period === ER_NOW) return this._ranking(d);
    const inputs = this._inputs(d);
    if (inputs.length !== this._readFrom?.length || inputs.some((v, i) => v !== this._readFrom[i])) {
      this._readFrom = inputs;
      this._result = this._ranking(d);
    }
    return this._result;
  }

  _ranking(d) {
    const c = this._config;
    const period = this._period();
    const base = { period, name: c.title || this._t("title"), items: [], other: null, total: null, trend: erTrend(0, 0) };
    if (!d || d.period !== period) return { ...base, state: "loading" };
    const { range, src, stats } = d;
    if (!src.devices.length) return { ...base, state: "nosource" };
    if (period === ER_NOW) return this._collectNow(base, src);
    const pricingOf = (p) => this._pricing(p, stats);
    const pricing = pricingOf(src.price);
    const fixed = pricing.fixed;
    const variable = pricing.prices.size > 0;
    const show = c.show_cost !== false;
    const measureRows = (rows, at = pricing) => {
      const kwh = erSum(rows, range.start, range.end);
      const prev = erSum(rows, range.prev, range.prevEnd);
      return { kwh, prev, cost: show ? erCost(rows, range.start, range.end, at) : null, trend: erTrend(kwh, prev) };
    };
    // Upstream devices (the Energy dashboard's `included_in_stat`): their downstream devices are inside their meter (#3).
    const { parentOf, upstream } = erNesting(src.devices);
    const kidsOf = erKidsOf(parentOf);
    // A device's own price (`device_prices`, #10): its own, else the closest upstream device's, else the grid's.
    const tariffOf = (id) => erTariff(id, parentOf, src.own, src.price);
    const pricings = new Map();
    const sun = this._sun(src, stats, parentOf);
    // `cost_basis: solar` (#34): what the sun and the battery supplied costs nothing.
    const net = c.cost_basis === "solar" ? sun : null;
    const netOf = (id, at) => (net ? { ...at, sun: net.of(id) } : at);
    const pricingFor = (id) => {
      const p = tariffOf(id);
      if (!pricings.has(p)) pricings.set(p, p === src.price ? pricing : pricingOf(p));
      return netOf(id, pricings.get(p));
    };
    // What the detail popup needs to read its device's other periods the same way (#12).
    this._ctx = { parentOf, kidsOf, tariffOf, src, net: !!net };
    const all = src.devices.map((dev) => ({ ...this._device(dev), ...measureRows(stats[dev.stat] || [], pricingFor(dev.stat)) }));
    // An upstream device's cost counts each downstream device at the downstream device's own price (erSettled).
    if (show) for (const i of all) i.cost = erSettled(i.id, stats, range.start, range.end, kidsOf, pricingFor);
    // The solar share of each device: its kWh less those the sun did not supply (a price of 1 on them alone), each downstream
    // device at its own share.
    if (sun && c.show_solar !== false)
      for (const i of all) {
        const bought = erSettled(i.id, stats, range.start, range.end, kidsOf, (id) => ({ fixed: 1, kwh: true, sun: sun.of(id) }));
        if (i.kwh > 0) i.solar = Math.min(1, Math.max(0, 1 - bought / i.kwh));
      }
    const hide = c.hide_upstream === true;
    const ranked = this._ranked(all, upstream, null);
    const rows = this._ranked(all, upstream, parentOf);
    // Each row's rank in the period before, for its detail popup: by the kWh of the same stretch, none without any,
    // among every device that would have been a row then — those with nothing used this period too (a dryer run
    // yesterday only), but not one inside another device counted already.
    const pool = all.filter((i) => !(hide && upstream.has(i.id)));
    const shown = new Set(ranked.map((i) => i.id));
    const listed = new Set(pool.map((i) => i.id));
    const top = pool.filter((i) => !erHasAncestor(i.id, shown.has(i.id) ? shown : listed, parentOf));
    const before = top.filter((i) => i.prev > 0).sort((a, b) => b.prev - a.prev || a.name.localeCompare(b.name)).map((i) => i.id);
    for (const r of rows) r.prevRank = before.indexOf(r.id) + 1 || null;
    const items = rows.slice(0, Math.max(1, Math.round(Number(c.max_items) || 5)));
    const sum = (list, k) => list.reduce((s, i) => s + (i[k] || 0), 0);
    // The total: the home's consumption as the Energy dashboard counts it — grid import, plus solar production and
    // battery discharge, minus grid export and battery charge (#10) — or `total_entity`; never less than the devices
    // that no other listed device already counts, which are the total without a grid meter.
    const roots = all.filter((i) => !parentOf.has(i.id));
    const devs = { kwh: sum(roots, "kwh"), prev: sum(roots, "prev"), cost: show && roots.every((i) => i.cost != null) ? sum(roots, "cost") : null };
    let total = devs;
    // The devices with a price of their own change the total cost by what they cost minus the same kWh at the main
    // price; with `cost_basis: grid`, the total cost is instead what the grid import costs (the bill).
    const delta = roots.reduce((d, i) => {
      const atMain = erSettled(i.id, stats, range.start, range.end, kidsOf, (id) => netOf(id, pricing));
      return i.cost != null && atMain != null ? d + i.cost - atMain : d;
    }, 0);
    const billed = c.cost_basis === "grid";
    if (src.plus.length) {
      const home = measureRows(erBalance(stats, src.plus, src.minus), net ? { ...pricing, sun: net.home } : pricing);
      const bill = billed ? measureRows(erBalance(stats, src.grid, [])).cost : null;
      const cost = billed ? bill : home.cost != null ? home.cost + delta : null;
      total = {
        kwh: Math.max(home.kwh, devs.kwh),
        prev: Math.max(home.prev, devs.prev),
        cost: !billed && cost != null && devs.cost != null ? Math.max(cost, devs.cost) : cost,
      };
    }
    // What the devices do not measure, the ones beyond `max_items` included: the total minus the devices listed, each
    // counted once — a device shown with its upstream device already inside it. No cost when the total is the bill.
    const shownIds = new Set(items.map((i) => i.id));
    const covered = items.filter((i) => !erHasAncestor(i.id, shownIds, parentOf));
    const shownKwh = sum(covered, "kwh");
    let other = null;
    if (c.show_other !== false && total.kwh - shownKwh > 0.005) {
      const cost = !billed && total.cost != null && covered.every((i) => i.cost != null) ? Math.max(0, total.cost - sum(covered, "cost")) : null;
      other = { kwh: total.kwh - shownKwh, cost };
    }
    return {
      ...base,
      state: items.length ? "ok" : "none",
      items,
      // Beyond `max_items`, and with nothing used: for the detail popup moved to this period (_popTarget).
      rows,
      pool: all,
      other,
      total,
      trend: erTrend(total.kwh, total.prev),
      variable,
      price: fixed,
    };
  }

  // The Now tab (#15): each device's power at the moment from its power sensor (in `kwh`, read in watts there), the
  // same tree under the upstream devices, the total from `total_power_entity` (with Other then), else the devices'
  // sum. No cost and no trend: it is the moment, not a period.
  _collectNow(base, src) {
    const c = this._config;
    const h = this._hass;
    const powered = src.devices.filter((d) => d.power);
    if (!powered.length) return { ...base, state: "nopower" };
    const { parentOf, upstream } = erNesting(src.devices);
    const kidsOf = erKidsOf(parentOf);
    this._ctx = { parentOf, kidsOf, tariffOf: (id) => erTariff(id, parentOf, src.own, src.price) };
    const none = { dir: "none", pct: 0 };
    const all = powered.map((dev) => ({ ...this._device(dev), power: dev.power, kwh: Math.max(0, erWatts(h.states?.[dev.power]) || 0), cost: null, trend: none }));
    const rows = this._ranked(all, upstream, parentOf);
    const items = rows.slice(0, Math.max(1, Math.round(Number(c.max_items) || 5)));
    const sum = (list) => list.reduce((s, i) => s + (i.kwh || 0), 0);
    const powers = new Set(all.map((i) => i.id));
    const devs = sum(all.filter((i) => !erHasAncestor(i.id, powers, parentOf)));
    const measured = c.total_power_entity ? erWatts(h.states?.[c.total_power_entity]) : null;
    const total = Math.max(devs, measured || 0);
    const shownIds = new Set(items.map((i) => i.id));
    const covered = sum(items.filter((i) => !erHasAncestor(i.id, shownIds, parentOf)));
    const other = measured != null && c.show_other !== false && total - covered > 0.5 ? { kwh: total - covered, cost: null } : null;
    return { ...base, state: items.length ? "ok" : "none", items, other, total: { kwh: total, cost: null }, trend: none, variable: false, price: undefined };
  }

  // A device of the sources as the ranking shows it: its entity, name, icon and colour.
  _device(dev) {
    const h = this._hass;
    const name = erName(h, dev.stat, dev.name);
    const kind = erKind(`${name} ${dev.stat}`);
    const icon = h.states?.[dev.stat]?.attributes?.icon || h.entities?.[dev.stat]?.icon || kind.icon;
    return { id: dev.stat, name, icon, color: kind.color };
  }

  // The devices with something used (or drawn), largest first, the upstream ones left out with `hide_upstream`. With
  // `parentOf` (and without `hide_upstream`) as rows: a downstream device hangs under its upstream one instead of
  // ranking on its own, the upstream row closing its group with the part none of them measures (erNest). max_items
  // counts the rows of the ranking, not what hangs under them.
  _ranked(all, upstream, parentOf) {
    const hide = this._config.hide_upstream === true;
    const ranked = all.filter((i) => i.kwh > 0 && !(hide && upstream.has(i.id))).sort((a, b) => b.kwh - a.kwh || a.name.localeCompare(b.name));
    return parentOf && !hide ? erNest(ranked, parentOf) : ranked;
  }

  // A value of the ranking: kWh over a period, watts on the Now tab.
  _amount(v) {
    return this._period() === ER_NOW ? this._watts(v) : this._kwh(v);
  }

  // Watts: W under 1 kW (one decimal under 10 W), else kW with two decimals under 10, one under 100.
  _watts(v) {
    if (v < 1000) return `${this._fmt(v, v < 10 ? 1 : 0)} W`;
    const kw = v / 1000;
    return `${this._fmt(kw, kw < 10 ? 2 : kw < 100 ? 1 : 0)} kW`;
  }

  _night() {
    const theme = this._config.illustration_theme;
    if (theme === "night" || theme === "day") return theme === "night";
    return this._dark();
  }

  _dark() {
    return !!this._hass.themes?.darkMode;
  }

  _animate() {
    if (this._config.animations === false) return false;
    try {
      return !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return true;
    }
  }

  // The status's colour: up, down, flat (stable, or nothing to compare with), none (no data yet).
  _level(m) {
    if (m.state !== "ok") return "none";
    return m.trend.dir === "up" ? "up" : m.trend.dir === "down" ? "down" : "flat";
  }

  // The status pill: the change since the period before ("+12% vs yesterday"), else what the card is waiting for.
  _status(m) {
    if (m.state === "loading") return this._t("loading");
    if (m.state !== "ok") return this._t("st_none");
    if (m.period === ER_NOW) return this._t("st_live");
    if (m.trend.dir === "new") return this._t("st_new");
    return `${this._pct(m.trend.pct)} ${this._tp("vs", m.period)}`;
  }

  // "Today · 14.2 kWh · €2.77".
  _sub(m) {
    if (this._config.show_subtitle === false) return "";
    const parts = [this._tp("sub", m.period)];
    if (m.state === "ok") parts.push(this._amount(m.total.kwh));
    if (m.state === "ok" && m.total.cost != null) parts.push(this._money(m.total.cost));
    return `<div class="subt">${rcEsc(parts.join(" · "))}</div>`;
  }

  // The illustrated header: the badge, the title, `sub` and the pill on the left, the podium and the bolt at the right, a
  // 10 px ground strip edge to edge. `mini`: the mini card's narrow drawing.
  _banner(m, sub, pill, mini = false) {
    const c = this._config;
    const nav = c.navigation_path;
    const night = this._night();
    const chip = pill ? `<span class="bpill" title="${rcEsc(pill)}" aria-label="${rcEsc(pill)}"><span class="bdot"></span><span class="bpt">${rcEsc(pill)}</span></span>` : "";
    const level = this._level(m);
    const scene = podiumScene({ night, color: ER_COLORS[level], down: level === "down", mini, loop: this._animate() ? ER_LOOP : 0 });
    return `
      <div class="banner${night ? " night" : ""}">
        <div class="head${nav ? " nav" : ""}"${nav ? ' role="link" tabindex="0"' : ""}>
          <div class="badge"><ha-icon icon="mdi:flash"></ha-icon></div>
          <div class="tt"><div class="trow"><div class="title">${rcEsc(m.name)}</div>${chip}</div>${sub}</div>
        </div>
        <svg class="room" viewBox="200 0 230 80" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">${scene}</svg>
        <div class="ground"></div>
      </div>`;
  }

  // The classic header (`illustration: false`): the badge, the title and the pill, the subtitle under them.
  _classic(m, sub, pill) {
    const nav = this._config.navigation_path;
    return `<div class="head${nav ? " nav" : ""}"${nav ? ' role="link" tabindex="0"' : ""}>
      <div class="badge"><ha-icon icon="mdi:flash"></ha-icon></div>
      <div class="tt"><div class="trow"><div class="title">${rcEsc(m.name)}</div><span class="pill" title="${rcEsc(pill)}"><span class="pt">${rcEsc(pill)}</span></span></div>${sub}</div>
    </div>`;
  }

  // A pill on a line of its own leaves it for a moment to be measured: the card keeps the height it had before the
  // drawing meanwhile, or a page scrolled to its end would move up.
  _fitPill() {
    const { style } = this;
    if (style) style.minHeight = `${this._fitHeight || 0}px`;
    this._measurePill();
    if (!style) return;
    style.minHeight = "";
    this._fitHeight = this.offsetHeight;
  }

  // The status pill's place, on the banner and on the classic header (see erPlacePill).
  _measurePill() {
    for (const row of this.shadowRoot?.querySelectorAll?.(".trow") || []) {
      const banner = row.closest(".banner");
      erPlacePill(banner || row.closest(".head"), row, banner?.querySelector(".ground"));
    }
    fitScene(this.shadowRoot, ".trow > .title, .subt, .bpill", 0.62);
  }

  // The tabs (day, week, month) and the price on the right.
  _tabs(m) {
    const c = this._config;
    // Another period's statistics on their way: the price stays, as the list does (_body).
    const price = m.state === "loading" && this._shownPrice ? this._shownPrice : c.show_cost === false || m.state !== "ok" ? "" : m.variable ? this._t("price_variable") : Number.isFinite(m.price) ? this._t("price_fixed", { price: this._money(m.price, 4) }) : "";
    const tabs =
      c.show_tabs === false
        ? ""
        : this._periods().map((p) => `<button class="tab${p === m.period ? " on" : ""}" data-p="${p}" aria-pressed="${p === m.period}">${rcEsc(this._tp("p", p))}</button>`).join("");
    this._shownPrice = price;
    if (!tabs && !price) return "";
    return `<div class="tabs">${tabs}${price ? `<span class="price">${rcEsc(price)}</span>` : ""}</div>`;
  }

  // The solar share of a device, beside its cost ("☀ 42%", #34).
  _solar(i) {
    if (i.solar == null) return "";
    const p = this._pct(i.solar, false);
    return `<span class="sun" title="${rcEsc(this._t("solar_share", { p }))}"><ha-icon icon="mdi:white-balance-sunny"></ha-icon>${rcEsc(p)}</span>`;
  }

  // One device: its rank, icon, name and bar, its kWh, solar share, cost and trend.
  _row(i, rank, max) {
    const width = max > 0 ? Math.max(2, Math.round((i.kwh / max) * 100)) : 0;
    const dir = i.trend.dir;
    const arrow = dir === "up" ? "mdi:arrow-up" : dir === "down" ? "mdi:arrow-down" : dir === "flat" ? "mdi:equal" : "";
    const tip = dir === "up" || dir === "down" || dir === "flat" ? `${this._pct(i.trend.pct)} ${this._tp("vs", this._period())}` : "";
    const cost = i.cost != null ? this._money(i.cost) : "";
    return `<button class="row${rank === 1 ? " first" : ""}" data-id="${rcEsc(i.id)}" style="--t:${i.color}" title="${rcEsc([i.name, tip].filter(Boolean).join(" · "))}">
      <span class="rk">${rank}</span>
      <span class="ri"><ha-icon icon="${rcEsc(i.icon)}"></ha-icon></span>
      <span class="rt"><span class="rn">${rcEsc(i.name)}</span><span class="bar"><span style="width:${width}%"></span></span></span>
      <span class="rv"><span class="rkwh">${rcEsc(this._amount(i.kwh))}</span><span class="rc">${this._solar(i)}${rcEsc(cost)}${arrow ? `<ha-icon class="tr tr-${dir}" icon="${arrow}"></ha-icon>` : ""}</span></span>
    </button>`;
  }

  // What an upstream device powers, under its row: name, a bar against the upstream device, kWh and cost; then the rest.
  _kids(parent, depth = 1) {
    if (!parent.children?.length) return "";
    const rows = parent.children.map((k) => {
      const width = parent.kwh > 0 ? Math.max(2, Math.round((k.kwh / parent.kwh) * 100)) : 0;
      const cost = k.cost != null ? this._money(k.cost) : "";
      const value = `<span class="rv"><span class="rkwh">${rcEsc(this._amount(k.kwh))}</span><span class="rc">${this._solar(k)}${rcEsc(cost)}</span></span>`;
      // The rest opens its own detail (the upstream device minus what hangs under it); no more-info: it has no entity.
      const label = `<span class="rn">${rcEsc(this._t("kid_rest", { name: k.name }))}</span>${value}`;
      if (k.rest) return this._tap() === "details" ? `<button class="kid rest" data-rest="${rcEsc(parent.id)}">${label}</button>` : `<div class="kid rest">${label}</div>`;
      return `<button class="kid" data-id="${rcEsc(k.id)}" style="--t:${k.color}" title="${rcEsc(k.name)}"><span class="rt"><span class="rn">${rcEsc(k.name)}</span><span class="bar"><span style="width:${width}%"></span></span></span>${value}</button>${this._kids(k, depth + 1)}`;
    });
    return `<div class="kids${depth > 1 ? " deep" : ""}">${rows.join("")}</div>`;
  }

  _otherRow(o) {
    return `<div class="row other">
      <span class="rk"></span>
      <span class="ri"><ha-icon icon="mdi:dots-horizontal"></ha-icon></span>
      <span class="rt"><span class="rn">${rcEsc(this._t("other"))}</span></span>
      <span class="rv"><span class="rkwh">${rcEsc(this._amount(o.kwh))}</span><span class="rc">${rcEsc(o.cost != null ? this._money(o.cost) : "")}</span></span>
    </div>`;
  }

  // While another period loads, the list shown stays, dimmed: a card gone short for a moment would move the page up.
  _body(m) {
    if (m.state === "loading" && this._shownList) return `<div class="list busy" aria-busy="true" inert>${this._shownList}</div>`;
    this._shownList = m.state === "ok" ? this._rows(m) : "";
    if (m.state === "loading") return `<div class="box none">${rcEsc(this._t("loading"))}</div>`;
    if (m.state === "nosource") return `<div class="box none">${rcEsc(this._t("no_source"))}</div>`;
    if (m.state === "nopower") return `<div class="box none">${rcEsc(this._t("no_power"))}</div>`;
    if (m.state === "none") return `<div class="box none">${rcEsc(this._t(m.period === ER_NOW ? "nothing_now" : "nothing"))}</div>`;
    return `<div class="list">${this._shownList}</div>`;
  }

  _rows(m) {
    const max = m.items[0]?.kwh || 0;
    return `${m.items.map((i, n) => this._row(i, n + 1, max) + this._kids(i)).join("")}${m.other ? this._otherRow(m.other) : ""}`;
  }

  _draw(m) {
    const c = this._config;
    const dark = this._dark();
    const night = this._night();
    if (this._changed([m, dark, night, this._periods(), this._hass.config?.currency])) {
      const level = this._level(m);
      const pill = this._status(m);
      const head = c.illustration !== false ? this._banner(m, this._sub(m), pill) : this._classic(m, this._sub(m), pill);
      this._paint(level, head + this._tabs(m) + this._body(m), "", `${dark ? " dk" : ""}${this._tap() === "none" ? " notap" : ""}`);
      this._fitPill();
    }
    this._drawPop(m);
  }

  // What a tap on a device does (`tap_action`): details (the popup), more-info or none.
  _tap() {
    return erTapAction(this._config.tap_action);
  }

  _bindAfter(root) {
    const tap = this._tap();
    if (tap !== "none")
      for (const b of root.querySelectorAll(".row[data-id], .kid[data-id]") || [])
        rcOn(b, "click", (ev) => (tap === "details" ? this._openPop({ id: b.dataset.id }, ev?.detail > 0) : rcMoreInfo(this, b.dataset.id)));
    for (const b of root.querySelectorAll(".kid[data-rest]") || []) rcOn(b, "click", (ev) => this._openPop({ rest: b.dataset.rest }, ev?.detail > 0));
    for (const b of root.querySelectorAll(".tab[data-p]") || [])
      rcOn(b, "click", (ev) => {
        ev.stopPropagation();
        this._closePop();
        this._tab = b.dataset.p;
        this._sig = null;
        this._render();
      });
  }

  // ── Detail popup (#12) ─────────────────────────────────────────────────────
  // A tap on a device opens its detail at the top of the card, over a veil: its rank, share and trend, its Today /
  // This week / This month, a chart of the period against the one before and its share of the home — or the card of
  // `popup_card` with the device put in. It closes on ✕, the veil, Escape, a tab, a new config, and as soon as the
  // card leaves the screen, doing nothing else. It lives in a layer beside ha-card in the shadow root, which the
  // card's redraws never touch (_paintTarget): an embedded card stays connected, the popup keeps its scroll and focus.

  // Where _paint writes the card: a box of its own (display: contents), so that the popup's layer, its sibling,
  // outlives every redraw.
  _paintTarget() {
    const sr = this.shadowRoot;
    if (!this._box || this._box.parentNode !== sr) {
      sr.innerHTML = "";
      this._box = document.createElement("div");
      this._box.className = "paint";
      sr.appendChild(this._box);
      if (this._popEl) sr.appendChild(this._popEl);
    }
    return this._box;
  }

  // `pointer`: opened by a mouse click or a tap (no focus ring on ✕ then: the dialog itself takes the focus).
  _openPop(target, pointer = false) {
    this._closePop();
    this._pop = target;
    const token = (this._popToken = (this._popToken || 0) + 1);
    // Escape anywhere closes it, unless a dialog opened over it (another card's more-info…) takes the key for itself;
    // Escape inside it is handled by the layer (_makeLayer).
    this._onPopKey ??= (ev) => {
      if (ev.key !== "Escape" || !this._pop || ev.defaultPrevented) return;
      if ((ev.composedPath?.() || []).some((n) => ER_DIALOGS.test(n?.localName || ""))) return;
      this._closePop(true);
    };
    window.addEventListener("keydown", this._onPopKey);
    const found = target.id && this._popTarget(this._items);
    const conf = found && erPopupCard(this._config, target.id);
    this._embedMode = !!conf;
    if (conf) this._makeEmbed(erSubst(conf, { entity: target.id, name: found.item.name }), token);
    else this._fetchPop(token);
    this._drawPop(this._items);
    const els = this._popEls;
    if (!els) return;
    this._fitLayer();
    // Modal: the card under the veil leaves the focus order (the popup keeps Tab inside it too, see _makeLayer).
    if (this._box) this._box.inert = true;
    // Anchored at the top of the card, and brought on screen when the card is taller than it (a low row on a phone).
    els.pop.scrollIntoView?.({ block: "nearest" });
    (pointer ? els.pop : els.head.querySelector?.(".x"))?.focus?.({ preventScroll: true });
  }

  // The popup closed because the card left the screen. A short card is taller while it is open: gone above, it would pull
  // the page up as it shrinks, so the page is scrolled by as much where the browser does not do it (no scroll anchoring).
  _leavePop() {
    if (!this._pop) return;
    const bottom = () => this.getBoundingClientRect?.().bottom ?? 0;
    const before = bottom();
    this._closePop();
    const moved = before - bottom();
    if (!(moved > 0)) return;
    const scroller = erScroller(this);
    const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
    const anchor = getComputedStyle(scroller).overflowAnchor;
    if (before <= top + 1 && (!anchor || anchor === "none")) scroller.scrollTop -= moved;
  }

  // `restore`: dismissed (✕, the veil, Escape), the focus goes back to the device's line.
  _closePop(restore = false) {
    if (this._onPopKey) window.removeEventListener("keydown", this._onPopKey);
    if (!this._pop && !this._popEl) return;
    const was = this._pop;
    this._pop = null;
    this._popData = null;
    this._popToken = (this._popToken || 0) + 1;
    this._embed?.remove?.();
    this._embed = null;
    this._embedMode = false;
    this._popEl?.remove?.();
    this._popEl = null;
    this._popEls = null;
    this._detail = null;
    if (this._box) this._box.inert = false;
    this.toggleAttribute?.("popped", false);
    if (!restore || !was) return;
    const lines = this.shadowRoot?.querySelectorAll?.(".row[data-id], .kid[data-id], .kid[data-rest]") || [];
    [...lines].find((b) => (was.rest ? b.dataset.rest === was.rest : b.dataset.id === was.id))?.focus?.({ preventScroll: true });
  }

  // The device of the popup in the ranking: its row (or the rest of an upstream device, `rest`), its rank among the
  // rows, its upstream device; null once it is no longer shown — but a period picked in the popup (`keep`, #27) keeps
  // the device there, ranked beyond `max_items` or with nothing used.
  _popTarget(m) {
    const pop = this._pop;
    if (!pop || (m?.state !== "ok" && !(pop.keep && m?.state === "none"))) return null;
    const find = (list, parent) => {
      for (const [n, i] of list.entries()) {
        if (i.rest) continue;
        if (pop.id && i.id === pop.id) return { item: i, rank: parent ? null : n + 1, parent, rest: false };
        if (pop.rest && i.id === pop.rest) {
          const rest = i.children?.find((k) => k.rest);
          return rest ? { item: { ...rest, name: this._t("kid_rest", { name: i.name }), icon: "mdi:dots-horizontal", color: "#8a929c" }, rank: null, parent: i, rest: true } : null;
        }
        const deep = find(i.children || [], i);
        if (deep) return deep;
      }
      return null;
    };
    const shown = find(m.items, null);
    if (shown || !pop.keep) return shown;
    const item = pop.id && m.pool?.find((i) => i.id === pop.id);
    return find(m.rows || [], null) || (item ? { item, rank: null, parent: null, rest: false } : null);
  }

  // The statistics of the popup's device, in one request hour by hour from the earliest stretch before (last month's
  // start): the day, the week, the month and the stretch before each, so that its cost follows an hourly price; and one
  // month by month from last year, for the year. With every device under it and their prices, read as the card reads them:
  // a device counts those under it at their own price (#10), the rest of an upstream device is the upstream device
  // minus all of them, whatever the ranking shows of them now.
  async _fetchPop(token) {
    const h = this._hass;
    const t = this._popTarget(this._items);
    const ctx = this._ctx;
    if (!h?.callWS || !t || !ctx) return;
    const root = t.rest ? t.parent.id : t.item.id;
    const tree = [root, ...erDescendants(root, ctx.kidsOf)];
    const prices = [...new Set((t.rest ? [root] : tree).map((id) => ctx.tariffOf(id)?.entity).filter(Boolean))];
    // `cost_basis: solar`: with what tells the part of the sun, too.
    const home = ctx.net ? [...ctx.src.plus, ...ctx.src.minus, ...ctx.src.devices.map((dev) => dev.stat)] : [];
    const ids = [...new Set([...tree, ...prices, ...home])];
    const now = Date.now();
    const at = (p) => this._range(p, now);
    const ranges = { day: at("day"), week: at("week"), month: at("month"), year: at("year") };
    const from = Math.min(...["day", "week", "month"].map((p) => this._since(ranges[p], ctx.src)));
    const recent = this._ask(ids, from, now, "hour");
    // `cost_basis: solar`: the year day by day, as the Year tab reads it, or the same year would have two costs.
    const year = ctx.net ? this._askYear(ids, ranges.year, ranges.year.prevDay[1]) : this._ask(ids, ranges.year.prev, now, this._rolling() ? "day" : "month");
    const asks = [recent, year];
    const ask = (this._popAsk = (this._popAsk || 0) + 1);
    const [hourly, monthly] = (await Promise.all(asks)).map(erNorm);
    // Dropped once the popup closed or moved on, or when a later request (a refresh) was sent; the data shown until then.
    if (token !== this._popToken || ask !== this._popAsk) return;
    this._popN = (this._popN || 0) + 1;
    this._popData = { n: this._popN, root, rest: t.rest, prices, ranges, hourly, monthly };
    this._drawPop(this._items);
  }

  // The statistics of _popData that the tab of period `p` reads: what a battery holds depends on how far back they go, and
  // a period has one cost.
  _popStats(p) {
    const d = this._popData;
    const range = d.ranges[p];
    const from = this._since(range, this._ctx.src);
    const read = p === "year" ? (t) => t < range.prevEnd || t >= range.prevDay[1] : (t) => t >= from;
    return Object.fromEntries(Object.entries(p === "year" ? d.monthly : d.hourly).map(([id, rows]) => [id, rows.filter((r) => read(r.start))]));
  }

  // The popup's device over period `p` of _popData: its rows, its kWh and (`withCost`) its cost — a device with those
  // under it at their own prices, the rest of an upstream device at the upstream device's price.
  _popPeriod(p, withCost) {
    const d = this._popData;
    const ctx = this._ctx;
    const range = d?.ranges[p];
    if (!range || !ctx) return null;
    const stats = p === "year" ? d.monthly : d.hourly;
    const rows = d.rest ? erRestRows(stats, d.root, ctx.kidsOf) : stats[d.root] || [];
    let cost = null;
    if (withCost && this._config.show_cost !== false) {
      const read = ctx.net ? this._popStats(p) : stats;
      const sun = ctx.net ? this._sun(ctx.src, read, ctx.parentOf) : null;
      const pricingFor = (id) => ({ ...this._pricing(ctx.tariffOf(id), read), sun: sun?.of(id) });
      cost = d.rest ? erCost(rows, range.start, range.end, pricingFor(d.root)) : erSettled(d.root, read, range.start, range.end, ctx.kidsOf, pricingFor);
    }
    return { range, rows, kwh: erSum(rows, range.start, range.end), cost };
  }

  // The card of `popup_card`, made by Home Assistant's card helpers (its error card when the type is not installed),
  // made again when Home Assistant asks (a custom card defined later). Outside Home Assistant (no card helpers), the
  // built-in detail instead.
  async _makeEmbed(conf, token) {
    let el = null;
    try {
      const helpers = await window.loadCardHelpers?.();
      el = helpers?.createCardElement ? await helpers.createCardElement(conf) : null;
    } catch (_e) {
      el = null;
    }
    if (token !== this._popToken) return;
    if (!el) {
      this._embedMode = false;
      this._fetchPop(token);
      this._drawPop(this._items);
      return;
    }
    el.addEventListener?.("ll-rebuild", (ev) => {
      ev.stopPropagation();
      if (token !== this._popToken) return;
      this._embed?.remove?.();
      this._embed = null;
      this._makeEmbed(conf, token);
    });
    el.hass = this._hass;
    this._embed = el;
    this._drawPop(this._items);
  }

  // The layer inside ha-card's border, its corners rounded as ha-card's are drawn (a theme, card-mod), read at open;
  // the stylesheet's variables otherwise.
  _fitLayer() {
    const card = this._box?.querySelector?.("ha-card");
    const cs = card && window.getComputedStyle?.(card);
    const st = this._popEl?.style;
    if (!cs || !st) return;
    const px = (v) => parseFloat(v);
    const sides = ["Top", "Right", "Bottom", "Left"].map((k) => (cs[`border${k}Style`] === "none" ? 0 : px(cs[`border${k}Width`]) || 0));
    st.inset = sides.map((v) => `${v}px`).join(" ");
    const corner = (k, a, b) => {
      const v = String(cs[`border${k}Radius`] || "");
      const r = /^[\d.]+px$/.test(v) ? px(v) : NaN; // a percentage or an ellipse: the stylesheet's
      return Number.isFinite(r) ? `${Math.max(0, r - Math.max(a, b))}px` : null;
    };
    const [t, r, b, l] = sides;
    const radii = [corner("TopLeft", t, l), corner("TopRight", t, r), corner("BottomRight", b, r), corner("BottomLeft", b, l)];
    if (radii.every(Boolean)) st.borderRadius = radii.join(" ");
  }

  // The popup's layer: the veil, then the dialog — its header, its body (the built-in detail or the card of
  // popup_card) and its buttons, between two focus guards that keep Tab inside it.
  _makeLayer() {
    const div = (cls, attrs = {}) => {
      const e = document.createElement("div");
      e.className = cls;
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
      return e;
    };
    const els = { pop: div("pop", { role: "dialog", "aria-modal": "true", tabindex: "-1" }), head: div("pop-h"), body: div("pop-b"), acts: div("acts") };
    const first = div("guard", { tabindex: "0" });
    const last = div("guard", { tabindex: "0" });
    rcOn(first, "focus", () => [...els.acts.querySelectorAll("button")].at(-1)?.focus());
    rcOn(last, "focus", () => els.head.querySelector(".x")?.focus());
    for (const e of [first, els.head, els.body, els.acts, last]) els.pop.appendChild(e);
    // The dialog itself focused (opened by a pointer): Tab goes to ✕, Shift+Tab to the last button, not past a guard.
    rcOn(els.pop, "keydown", (ev) => {
      if (ev.key !== "Tab" || ev.target !== els.pop) return;
      ev.preventDefault();
      (ev.shiftKey ? [...els.acts.querySelectorAll("button")].at(-1) : els.head.querySelector(".x"))?.focus();
    });
    const layer = div("layer");
    layer.appendChild(div("scrim", { "data-close": "" }));
    layer.appendChild(els.pop);
    rcOn(layer, "click", (ev) => this._popClick(ev));
    // Escape inside the popup closes it, and only it (not a dialog the card sits in, such as the card editor's).
    rcOn(layer, "keydown", (ev) => {
      if (ev.key !== "Escape") return;
      ev.stopPropagation();
      this._closePop(true);
    });
    this._popEl = layer;
    this._popEls = els;
  }

  // The popup put (back) beside the card, each part rewritten only when it changed.
  _drawPop(m) {
    if (!this._pop) return;
    const t = this._popTarget(m);
    // Another period picked in the popup: what it shows stays until the statistics of that period are in.
    if (!t && m?.state === "loading" && this._popEl) return;
    if (!t) {
      this._closePop();
      return;
    }
    if (!this._popEl) this._makeLayer();
    const els = this._popEls;
    this._popEl.className = `layer${this._dark() ? " dk" : ""}`;
    const parts = this._popParts(m, t);
    els.pop.setAttribute("aria-label", parts.label);
    this._popPart(els.head, parts.head);
    this._popPart(els.body, parts.body);
    this._popPart(els.acts, parts.acts);
    const slot = this._embed && els.body.querySelector(".embed");
    if (slot && this._embed.parentNode !== slot) slot.appendChild(this._embed);
    this.toggleAttribute?.("popped", true);
    if (this._popEl.parentNode !== this.shadowRoot) this.shadowRoot.appendChild(this._popEl);
  }

  // A part of the popup rewritten when its markup changed, the focus kept on its button (✕, History, More info).
  _popPart(el, html) {
    if (el.erHtml === html) return;
    const active = this.shadowRoot.activeElement;
    const key = active && el.contains?.(active) ? (active.dataset?.act ?? (active.hasAttribute?.("data-close") ? "" : null)) : null;
    el.erHtml = html;
    el.innerHTML = html;
    if (key != null) el.querySelector(key ? `[data-act="${key}"]` : "[data-close]")?.focus({ preventScroll: true });
  }

  _popClick(ev) {
    const el = ev.target?.closest?.("[data-close], [data-act]");
    if (!el) return;
    ev.stopPropagation();
    const act = el.dataset.act;
    const t = this._popTarget(this._items);
    // Turn off / Turn on (#24): the popup stays open, the button follows the switch's state.
    if (act === "switch") {
      const sw = t && this._popSwitch(t);
      if (sw) rcCall(this._hass, "homeassistant", sw.on ? "turn_off" : "turn_on", { entity_id: sw.id });
      return;
    }
    // A tile: the card and its popup move to that period, the popup stays open (#27).
    if (act?.startsWith("period-")) {
      this._pop = { ...this._pop, keep: true };
      this._tab = act.slice(7);
      this._sig = null;
      this._render();
      return;
    }
    this._closePop(!act);
    if (!t || !act) return;
    if (act === "more") rcMoreInfo(this, t.item.id);
    if (act === "history") {
      const ids = t.rest ? [t.parent.id, ...(this._ctx?.kidsOf.get(t.parent.id) || [])] : [t.item.id];
      rcNavigate(`/history?entity_id=${encodeURIComponent(ids.join(","))}&start_date=${encodeURIComponent(new Date(this._data?.range?.start ?? Date.now()).toISOString())}`);
    }
  }

  // The switch of the popup's device and whether it is on (erSwitch); null without one, or while it is unavailable. The
  // rest of an upstream device has none.
  _popSwitch(t) {
    const id = t.rest ? null : erSwitch(this._hass, this._config, t.item.id);
    const state = id && this._hass.states?.[id]?.state;
    return state === "on" || state === "off" ? { id, on: state === "on" } : null;
  }

  // The popup's parts: its header, the card of `popup_card` or the built-in detail, then its buttons: Turn off / Turn on
  // when the device has a switch, History and More info.
  _popParts(m, t) {
    const { item, rank } = t;
    const share = m.total?.kwh > 0 ? item.kwh / m.total.kwh : 0;
    const sub = [rank ? `#${rank}` : "", this._t("share_of", { p: this._pct(share, false) }), this._tp("sub", m.period)].filter(Boolean).join(" · ");
    const icon = (name) => `<ha-icon icon="${name}"></ha-icon>`;
    const head = `<span class="ri" style="--t:${item.color}">${icon(rcEsc(item.icon))}</span>
      <div class="tt"><div class="title">${rcEsc(item.name)}</div><div class="subt">${rcEsc(sub)}</div></div>
      <button class="x" data-close title="${rcEsc(this._t("close"))}" aria-label="${rcEsc(this._t("close"))}">${icon("mdi:close")}</button>`;
    const sw = this._popSwitch(t);
    const power = sw ? `<button class="act sw" data-act="switch">${icon("mdi:power")}${rcEsc(this._t(sw.on ? "turn_off" : "turn_on"))}</button>` : "";
    const acts = `${power}<button class="act" data-act="history">${icon("mdi:history")}${rcEsc(this._t("history"))}</button>${
      t.rest ? "" : `<button class="act" data-act="more">${icon("mdi:information-outline")}${rcEsc(this._t("more_info"))}</button>`
    }`;
    const body = this._embedMode && !t.rest ? '<div class="embed"></div>' : this._popDetail(m, t, share);
    return { label: item.name, head, body, acts };
  }

  // The built-in detail: chips (trend, rank before, upstream device), the tiles of the periods (each a button that moves the card to it, #27), the chart, the share bar. Built
  // again only when what it shows changed, not on each update of Home Assistant.
  _popDetail(m, t, share) {
    const { item, rank, parent } = t;
    const period = m.period;
    const c = this._config;
    const h = this._hass;
    const d = this._popData;
    const key = JSON.stringify([
      d?.n,
      d?.prices.map((id) => h.states?.[id]?.state),
      item.kwh,
      item.cost,
      item.trend,
      item.prevRank,
      rank,
      parent?.name,
      t.rest,
      period,
      m.total?.kwh,
      this._lang(),
      c.show_cost,
      c.currency,
      h.config?.currency,
    ]);
    if (this._detail?.key === key) return this._detail.html;
    const chip = (color, ic, text) => `<span class="chip" style="--k:${color}"><ha-icon icon="${ic}"></ha-icon>${rcEsc(text)}</span>`;
    const dir = item.trend?.dir;
    const chips = [
      dir === "up" || dir === "down" || dir === "flat"
        ? chip(ER_COLORS[dir], dir === "up" ? "mdi:arrow-up" : dir === "down" ? "mdi:arrow-down" : "mdi:equal", `${this._pct(item.trend.pct)} ${this._tp("vs", period)}`)
        : dir === "new"
          ? chip(ER_COLORS.flat, "mdi:new-box", this._t("st_new"))
          : "",
      rank && item.prevRank ? chip(ER_COLORS.flat, "mdi:podium", this._tp("was", period, { n: item.prevRank })) : "",
      parent && !t.rest ? chip(ER_COLORS.none, "mdi:file-tree", this._t("inside", { name: parent.name })) : "",
    ].join("");
    const tiles = ER_PERIODS
      .map((p) => {
        // The current period of a rest from its hour-by-hour statistics once loaded, as its chart and other tiles are.
        const v = p === period && !(t.rest && d) ? item : this._popPeriod(p, true);
        const s = v?.cost != null ? `<div class="s">${rcEsc(this._money(v.cost))}</div>` : "";
        return `<button class="ptile${p === period ? " on" : ""}" data-act="period-${p}" aria-pressed="${p === period}"><div class="k">${rcEsc(this._tp("sub", p))}</div><div class="v">${v ? rcEsc(this._kwh(v.kwh)) : "…"}</div>${s}</button>`;
      })
      .join("");
    // On the Now tab, the chart of today (#15).
    const span = period === ER_NOW ? "day" : period;
    const cur = this._popPeriod(span, false);
    const series = cur && erSeries(span, cur.rows, cur.range, erTz(h));
    const chart = series ? `${erChart(series)}<div class="ax">${this._axis(span, series.edges)}</div>` : `<div class="cl">${rcEsc(this._t("loading"))}</div>`;
    const total = m.total?.kwh || 0;
    const html = `${chips ? `<div class="chips">${chips}</div>` : ""}<div class="ptiles">${tiles}</div>
      <div class="chart"><div class="ch"><span>${rcEsc(this._tp("chart", span))}</span><span class="pv">${rcEsc(this._tp("prev", span))}</span></div>${chart}</div>
      <div class="share"><div class="sl"><span>${rcEsc(this._t("share_home"))}</span><span>${rcEsc(`${this._pct(share, false)} · ${this._amount(total)}`)}</span></div><div class="sb"><span style="width:${Math.min(100, Math.max(0, Math.round(share * 100)))}%"></span></div></div>`;
    this._detail = { key, html };
    return html;
  }

  // The chart's labels, under the bars: every 6 hours, every day of a week, every 7th day of a month, every month.
  _axis(period, edges) {
    const n = edges.length - 1;
    const tz = erTz(this._hass);
    const opts = period === "day" ? { hour: "numeric" } : period === "week" ? { weekday: "narrow" } : period === "month" ? { day: "numeric" } : { month: "narrow" };
    let f;
    try {
      f = erIntl(Intl.DateTimeFormat, this._lang(), { ...opts, timeZone: tz });
    } catch (_e) {
      f = erIntl(Intl.DateTimeFormat, this._lang(), opts); // a time zone the browser does not know: its own
    }
    const step = period === "day" ? 6 : period === "month" ? 7 : 1;
    const out = [];
    for (let i = 0; i < n; i += step) out.push(`<span style="left:${(((i + 0.5) / n) * 100).toFixed(2)}%">${rcEsc(f.format(new Date(edges[i])))}</span>`);
    return out.join("");
  }

  static styles = `
    ha-card { --c: ${ER_COLORS.none}; }
    ha-card.lvl-up { --c: ${ER_COLORS.up}; } ha-card.lvl-down { --c: ${ER_COLORS.down}; }
    ha-card.lvl-flat { --c: ${ER_COLORS.flat}; } ha-card.lvl-none { --c: ${ER_COLORS.none}; }
    .tt { flex: 1 1 0; min-width: 5ch; display: flex; flex-direction: column; }
    .tt .title { flex: none; }
    .subt { font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    :host([hide-title]) .head .tt { visibility: hidden; }
    .box { margin-top: 10px; border-radius: 12px; padding: 10px 12px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .none { font-size: 13px; color: var(--secondary-text-color); }
    /* Periods: outlined pills on a see-through face (ha-* charter, never a filled button); the period shown with an
       accent outline and its text mixed with the accent. */
    .tabs { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 12px; }
    .tab { all: unset; cursor: pointer; box-sizing: border-box; min-height: 30px; padding: 5px 12px; border-radius: 18px; font-size: 13px;
           font-weight: 500; color: var(--primary-text-color); border: 1px solid color-mix(in srgb, var(--primary-text-color, #212121) 18%, transparent); }
    .tab:hover { background: color-mix(in srgb, #c77700 8%, transparent); border-color: color-mix(in srgb, #c77700 40%, transparent); }
    .tab.on { color: color-mix(in srgb, #c77700 40%, var(--primary-text-color, #212121)); border-color: color-mix(in srgb, #c77700 60%, transparent); }
    .tab:focus-visible, .row:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .price { margin-left: auto; font-size: 12px; color: var(--secondary-text-color); white-space: nowrap; }
    .list { display: flex; flex-direction: column; gap: 6px; margin-top: 10px; }
    .list.busy { opacity: .5; }
    /* A device: a calm tile (neutral background, a round tinted icon), its bar under the name. */
    .row { all: unset; box-sizing: border-box; width: 100%; display: grid; grid-template-columns: 18px 32px minmax(0, 1fr) auto;
           align-items: center; gap: 10px; padding: 8px 10px; border-radius: 10px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .row[data-id] { cursor: pointer; }
    .row[data-id]:hover { background: color-mix(in srgb, var(--t) 8%, var(--secondary-background-color, transparent)); }
    .row.other { background: none; --t: var(--rc-idle); }
    .rk { font-size: 13px; font-weight: 700; color: var(--secondary-text-color); text-align: center; }
    .row.first .rk { color: color-mix(in srgb, #c77700 75%, var(--primary-text-color, #212121)); }
    .ri { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; color: var(--t);
          background: color-mix(in srgb, var(--t) 14%, transparent); }
    .ri ha-icon { --mdc-icon-size: 18px; }
    .rt { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
    .rn { font-size: 13.5px; font-weight: 600; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .row.other .rn { font-weight: 500; color: var(--secondary-text-color); }
    .bar { display: block; height: 6px; border-radius: 3px; background: color-mix(in srgb, var(--rc-idle) 16%, transparent); overflow: hidden; }
    .bar > span { display: block; height: 100%; border-radius: 3px; background: #c77700; }
    .row:not(.first) .bar > span { background: color-mix(in srgb, #c77700 45%, var(--card-background-color, #fff)); }
    .rv { display: flex; flex-direction: column; align-items: flex-end; gap: 1px; white-space: nowrap; }
    .rkwh { font-size: 13.5px; font-weight: 700; color: var(--primary-text-color); }
    .row.other .rkwh { font-weight: 600; color: var(--secondary-text-color); }
    .rc { display: inline-flex; align-items: center; gap: 2px; font-size: 12px; color: var(--secondary-text-color); }
    .sun { display: inline-flex; align-items: center; gap: 2px; margin-right: 6px; font-weight: 600; color: color-mix(in srgb, #2f9e44 75%, var(--primary-text-color, #212121)); }
    .sun ha-icon { --mdc-icon-size: 12px; }
    /* Downstream devices: smaller, on a gold rail under their upstream row; the part nothing measures closes the group. */
    .kids { display: flex; flex-direction: column; gap: 2px; margin: -2px 0 2px 38px; padding-left: 12px;
            border-left: 2px solid color-mix(in srgb, #c77700 35%, transparent); }
    .kids.deep { margin: 0 0 0 10px; }
    .kid { all: unset; box-sizing: border-box; width: 100%; display: flex; align-items: center; gap: 10px; padding: 5px 8px; border-radius: 10px; }
    .kid[data-id] { cursor: pointer; }
    .kid[data-id]:hover { background: color-mix(in srgb, var(--t) 8%, transparent); }
    .kid:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .kid .rt { flex: 1 1 0; gap: 4px; }
    .kid .rn { font-size: 13px; font-weight: 500; }
    .kid .bar { height: 4px; }
    .kid .bar > span { background: color-mix(in srgb, #c77700 45%, var(--card-background-color, #fff)); }
    .kid .rkwh { font-size: 13px; font-weight: 600; }
    .kid .rv { min-width: 64px; }
    .kid.rest .rn { flex: 1 1 0; min-width: 0; font-weight: 400; color: var(--secondary-text-color); }
    .kid.rest .rkwh { font-weight: 500; color: var(--secondary-text-color); }
    .tr { --mdc-icon-size: 14px; }
    .tr-up { color: ${ER_COLORS.up}; } .tr-down { color: ${ER_COLORS.down}; } .tr-flat { color: var(--rc-idle); }
    .kid.rest[data-rest] { cursor: pointer; }
    .kid.rest[data-rest]:hover { background: color-mix(in srgb, var(--rc-idle) 8%, transparent); }
    ha-card.notap .row[data-id], ha-card.notap .kid[data-id] { cursor: default; }
    ha-card.notap .row[data-id]:hover { background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    ha-card.notap .kid[data-id]:hover { background: none; }
    /* Detail popup (#12): at the top of the card (never centred), over a veil on the card; as tall as the card at
       most, scrolling inside, the card a little taller while it is open when it is short. Its layer sits beside ha-card
       (out of what a redraw rewrites), over the host — whose own stacking context (isolation) keeps it under Home
       Assistant's header, buttons and tabs; its inset and corners follow ha-card's as drawn (_fitLayer). */
    :host { position: relative; isolation: isolate; }
    .paint { display: contents; }
    :host([popped]) ha-card { min-height: 490px; }
    .layer { position: absolute; inset: var(--ha-card-border-width, 1px); z-index: 5; overflow: hidden; container-type: inline-size;
             border-radius: calc(var(--ha-card-border-radius, var(--ha-border-radius-lg, 12px)) - var(--ha-card-border-width, 1px)); }
    .scrim { position: absolute; inset: 0; background: color-mix(in srgb, #000 28%, transparent);
             -webkit-backdrop-filter: blur(1.5px); backdrop-filter: blur(1.5px); }
    .layer.dk .scrim { background: color-mix(in srgb, #000 50%, transparent); }
    .pop { position: absolute; z-index: 1; top: 8px; left: 8px; right: 8px; max-height: calc(100% - 16px); overflow: auto; box-sizing: border-box;
           padding: 12px; border-radius: 14px; background: var(--card-background-color, #fff); color: var(--primary-text-color);
           box-shadow: 0 10px 30px rgba(0,0,0,.22), 0 0 0 1px var(--divider-color, rgba(127,127,127,.25)); animation: er-pop .18s ease-out; }
    .pop:focus { outline: none; }
    .guard { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    @keyframes er-pop { from { transform: translateY(-8px); opacity: 0; } }
    @media (prefers-reduced-motion: reduce) { .pop { animation: none; } }
    .pop-h { display: flex; align-items: center; gap: 10px; }
    .pop-h .ri { flex: none; width: 40px; height: 40px; }
    .pop-h .ri ha-icon { --mdc-icon-size: 22px; }
    .pop-h .tt { min-width: 0; }
    .pop-h .title { font-size: 15px; font-weight: 600; }
    .x, .act { all: unset; box-sizing: border-box; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
    .x { flex: none; width: 32px; height: 32px; border-radius: 50%; color: var(--secondary-text-color); border: 1px solid color-mix(in srgb, var(--primary-text-color, #212121) 18%, transparent); }
    .x ha-icon { --mdc-icon-size: 18px; }
    .x:hover { color: var(--primary-text-color); background: color-mix(in srgb, #c77700 8%, transparent); border-color: color-mix(in srgb, #c77700 40%, transparent); }
    .x:focus-visible, .act:focus-visible, .kid.rest:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
    .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 500;
            background: color-mix(in srgb, var(--k) 14%, transparent); color: color-mix(in srgb, var(--k) 55%, var(--primary-text-color, #212121)); }
    .chip ha-icon { --mdc-icon-size: 13px; }
    .ptiles { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-top: 10px; }
    .ptile { all: unset; box-sizing: border-box; cursor: pointer; min-width: 0; padding: 8px 10px; border-radius: 10px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .ptile.on { background: color-mix(in srgb, #c77700 10%, var(--secondary-background-color, transparent)); box-shadow: inset 0 0 0 1px color-mix(in srgb, #c77700 40%, transparent); }
    .ptile:hover { box-shadow: inset 0 0 0 1px color-mix(in srgb, #c77700 40%, transparent); }
    .ptile:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; }
    .ptile .k, .ptile .s { font-size: 11px; color: var(--secondary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ptile .v { margin-top: 2px; font-size: 15px; font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .chart { margin-top: 10px; padding: 8px 10px 6px; border-radius: 12px; background: var(--secondary-background-color, rgba(127,127,127,.08)); }
    .chart .ch { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; font-size: 11.5px; color: var(--secondary-text-color); }
    .chart .pv { white-space: nowrap; }
    .chart .pv::before { content: ""; display: inline-block; width: 14px; margin-right: 5px; vertical-align: middle; border-top: 1.5px dashed currentColor; }
    .chart svg { display: block; width: 100%; height: 84px; }
    .chart rect { fill: color-mix(in srgb, #c77700 45%, var(--card-background-color, #fff)); }
    .chart rect.now { fill: #c77700; }
    .chart polyline { fill: none; stroke: var(--secondary-text-color); stroke-opacity: .6; stroke-width: 1.3; stroke-dasharray: 3 3; vector-effect: non-scaling-stroke; }
    .chart .ax { position: relative; height: 14px; margin-top: 2px; font-size: 10px; color: var(--secondary-text-color); }
    .chart .ax span { position: absolute; top: 0; transform: translateX(-50%); white-space: nowrap; }
    .chart .cl { height: 100px; display: grid; place-items: center; font-size: 12px; color: var(--secondary-text-color); }
    .share { margin-top: 10px; }
    .share .sl { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; font-size: 12px; color: var(--secondary-text-color); }
    .share .sl span:last-child { white-space: nowrap; }
    .share .sb { display: flex; height: 8px; border-radius: 4px; overflow: hidden; background: color-mix(in srgb, var(--rc-idle) 16%, transparent); }
    .share .sb span { background: #c77700; }
    /* The card of popup_card: no border or shadow of its own inside the popup. */
    .embed { margin-top: 10px; --ha-card-border-width: 0; --ha-card-box-shadow: none; --ha-card-background: var(--secondary-background-color, transparent); }
    .acts { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; margin-top: 12px; }
    .act { gap: 6px; min-height: 30px; padding: 4px 12px; border-radius: 18px; font-size: 13px; font-weight: 500;
           color: var(--primary-text-color); border: 1px solid color-mix(in srgb, var(--primary-text-color, #212121) 18%, transparent); }
    .act ha-icon { --mdc-icon-size: 15px; color: #c77700; }
    .act.sw { margin-right: auto; }
    .act:hover { background: color-mix(in srgb, #c77700 8%, transparent); border-color: color-mix(in srgb, #c77700 40%, transparent); }
    @container (max-width: 340px) { .ptile { padding: 6px 7px; } .ptile .v { font-size: 13.5px; } }
    @container (max-width: 340px) {
      .row { grid-template-columns: 14px 28px minmax(0, 1fr) auto; gap: 8px; padding: 7px 8px; }
      .ri { width: 28px; height: 28px; } .ri ha-icon { --mdc-icon-size: 16px; }
      .price { flex-basis: 100%; margin-left: 0; }
    }
    /* Illustrated header (banner): 90 px, edge to edge, the title on a warm wall, the bars and the bolt at the right, a
       10 px ground strip at the bottom. The badge's icon is in the status colour, by day and night. */
    .banner { position: relative; display: flex; height: 90px; margin: -12px -12px 0; overflow: hidden;
              background: repeating-linear-gradient(90deg, rgba(255,255,255,.28) 0 8px, transparent 8px 16px), linear-gradient(180deg, #fff3d9, #fde0ae);
              --bt: #0d2a45; --bs: #3b5b78; --ic: color-mix(in srgb, var(--c) 85%, #10283f); --sw: min(180px, 46%); }
    .banner.night { background: repeating-linear-gradient(90deg, rgba(255,255,255,.03) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a2f1f, #4a3b25); --bt: #fff; --bs: rgba(255,255,255,.78); --ic: color-mix(in srgb, var(--c) 72%, #fff); }
    .banner .head { position: relative; z-index: 1; flex: 1; min-width: 0; height: 80px; box-sizing: border-box;
                    padding: 0 calc(var(--sw) + 4px) 0 14px; flex-wrap: nowrap; }
    .banner .head::after { content: none; }
    .banner .badge { position: relative; color: var(--ic); background: rgba(255,255,255,.7); box-shadow: inset 0 0 0 1px rgba(13,42,69,.12); }
    .banner.night .badge { background: rgba(255,255,255,.12); box-shadow: inset 0 0 0 1px rgba(255,255,255,.14); }
    .banner .title { color: var(--bt); }
    .banner .subt { color: var(--bs); font-size: 13px; }
    .banner .room { position: absolute; right: 0; bottom: 10px; width: calc(230px * var(--sk, 1)); height: calc(80px * var(--sk, 1));
                    -webkit-mask-image: linear-gradient(90deg, transparent var(--sf0, 0px), #000 var(--sf1, 34px)); mask-image: linear-gradient(90deg, transparent var(--sf0, 0px), #000 var(--sf1, 34px)); }
    .banner .ground { position: absolute; left: 0; right: 0; bottom: 0; height: 10px; background: linear-gradient(#b98a5c, #b98a5c) 0 0 / 100% 1px no-repeat, repeating-linear-gradient(90deg, #dcb077 0 40px, #c79a5f 40px 41px); }
    .banner.night .ground { background: linear-gradient(#6b5335, #6b5335) 0 0 / 100% 1px no-repeat, repeating-linear-gradient(90deg, #5b4630 0 40px, #4a3825 40px 41px); }
    /* The mini card's expand / collapse button: 24 px, frosted, 5 px from the banner's top right corner. */
    .banner .zoom { position: absolute; z-index: 2; top: 5px; right: 5px; width: 24px; height: 24px; margin: 0; color: #33506b;
                    background: rgba(255,255,255,.55); box-shadow: inset 0 0 0 1px rgba(255,255,255,.7); backdrop-filter: blur(4px); }
    .banner.night .zoom { color: #fff; background: rgba(255,255,255,.12); box-shadow: inset 0 0 0 1px rgba(255,255,255,.2); }
    .banner .zoom:hover { background: rgba(255,255,255,.75); color: #33506b; }
    .banner.night .zoom:hover { background: rgba(255,255,255,.22); color: #fff; }
    .banner .tt { min-width: 0; flex: 1 1 auto; }
    /* Status pill right after the title (see erPlacePill). */
    .trow { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .trow > .title { flex: 0 1 auto; min-width: 0; }
    .trow > .bpill, .trow > .pill { flex: none; max-width: none; }
    :host([hide-title]) .trow .title { visibility: hidden; }
    .head:has(.trow) { flex-wrap: nowrap; }
    .head:has(.trow)::after { content: none; }
    .bpill { display: inline-flex; align-items: center; gap: 4px; min-width: 0; box-sizing: border-box; overflow: hidden;
             white-space: nowrap; padding: 1px 8px; border-radius: 12px; font-size: 11px; font-weight: 500; line-height: 16px;
             background: color-mix(in srgb, var(--c) 18%, rgba(255,255,255,.78)); color: color-mix(in srgb, var(--c) 45%, #0d2a45); }
    .banner.night .bpill { background: color-mix(in srgb, var(--c) 30%, rgba(8,18,38,.55)); color: color-mix(in srgb, var(--c) 35%, #ffffff); }
    .bdot { width: 7px; height: 7px; border-radius: 50%; background: var(--c); flex: none; }
    .bpt { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    [data-wrap] .trow { display: contents; }
    [data-wrap] .trow > .bpill, [data-wrap] .trow > .pill { order: 9; align-self: flex-start; max-width: 100%; margin-top: 3px; }
    .banner[data-wrap] .trow > .bpill { max-width: calc(100cqw - 80px); }
    [data-wrap] .subt { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    [data-dot] .bpill { padding: 0; background: none; }
    [data-dot] .bpt, [data-dot] .trow > .pill .pt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    [data-dot] .trow > .pill { padding: 0; width: 18px; height: 18px; justify-content: center; background: none; }
    [data-dot] .trow > .pill::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
    @container (max-width: 200px) {
      .bpill { padding: 0; background: none; }
      .bpt, .trow > .pill .pt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
      .trow > .pill { padding: 0; width: 18px; height: 18px; justify-content: center; background: none; }
      .trow > .pill::before { content: ""; width: 8px; height: 8px; border-radius: 50%; background: var(--c); }
    }
    /* The mini card: the banner alone. */
    ha-card.bn { padding: 0; }
    ha-card.bn > .banner { margin: 0; --sw: 86px; }
    /* Narrower cards: the bars are drawn smaller (75 %, 62 %, then 50 % of their height, their left part cropped). */
    @container (max-width: 420px) { .banner { --sw: 136px; } }
    @container (max-width: 340px) { .banner { --sw: 100px; --sk: .62; } }
    @container (max-width: 260px) { .banner { --sw: 64px; --sk: .5; } }
    /* The mini card's drawing stays whole, clear of the zoom button; under 340 px the text needs the room. */
    @container (max-width: 340px) { ha-card.bn > .banner .room { display: none; } ha-card.bn > .banner .head { padding-right: 34px; } }
    /* The mini card's second line: the device in the lead, plain text cut with an ellipsis. */
    .banner .evt { all: unset; display: block; min-width: 0; color: var(--bs); font-size: 13px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .banner .evt[data-id] { cursor: pointer; }
    .banner .evt:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 4px; }
  `;
}

// ── Editor ───────────────────────────────────────────────────────────────────
const erSchema = (booleans) => (lang) => [
  { name: "title", selector: { text: {} } },
  { name: "navigation_path", selector: { navigation: {} } },
  { name: "period", selector: { select: { mode: "dropdown", options: [ER_NOW, ...ER_PERIODS].map((value) => ({ value, label: rcT(ER_I18N, lang, `p_${value}`) })) } } },
  {
    name: "period_mode",
    selector: { select: { mode: "dropdown", options: ["calendar", "rolling"].map((value) => ({ value, label: rcT(ER_I18N, lang, `ed_period_${value}`) })) } },
  },
  { name: "entities", selector: { entity: { domain: "sensor", device_class: "energy", multiple: true } } },
  { name: "total_entity", selector: { entity: { domain: "sensor", device_class: "energy" } } },
  { name: "total_power_entity", selector: { entity: { domain: "sensor", device_class: "power" } } },
  { name: "max_items", selector: { number: { min: 1, max: 20, step: 1, mode: "box" } } },
  { name: "tap_action", selector: { select: { mode: "dropdown", options: ER_TAPS.map((value) => ({ value, label: rcT(ER_I18N, lang, `ed_tap_${value.replace("-", "_")}`) })) } } },
  { name: "price", selector: { number: { min: 0, max: 10, step: 0.0001, mode: "box" } } },
  { name: "price_entity", selector: { entity: { domain: ["sensor", "input_number", "number"] } } },
  { name: "currency", selector: { text: {} } },
  {
    name: "cost_basis",
    selector: { select: { mode: "dropdown", options: ["consumption", "solar", "grid"].map((value) => ({ value, label: rcT(ER_I18N, lang, `ed_cost_basis_${value}`) })) } },
  },
  ...rcBooleans(...booleans),
  {
    name: "illustration_theme",
    selector: { select: { mode: "dropdown", options: ["auto", "day", "night"].map((value) => ({ value, label: rcT(ER_I18N, lang, `ed_theme_${value}`) })) } },
  },
  ...rcAdvanced(ER_I18N, lang, "language"),
];

const ER_HELPERS = ["title", "entities", "total_entity", "total_power_entity", "max_items", "price", "price_entity", "currency", "zoom", "language"];
const ER_BOOLEANS = ["show_title", "show_subtitle", "show_tabs", "show_other", "show_cost", "show_solar", "hide_upstream", "illustration", "animations"];

const EnergyRankingCardEditor = rcEditor({ card: EnergyRankingCard, helpers: ER_HELPERS, schema: erSchema(ER_BOOLEANS) });

rcRegister(EnergyRankingCard, EnergyRankingCardEditor, "Energy Ranking Card", "The devices that use the most energy today, this week or this month: kWh, cost, trend, and what they do not measure");

// ── Mini card ────────────────────────────────────────────────────────────────
// The ranking on two lines: the title and the trend, then the device in the lead with its share and the total cost;
// the zoom button opens the full card in place.
class EnergyRankingMiniCard extends rcMini(
  EnergyRankingCard,
  "energy-ranking-mini-card",
  `
    /* \`illustration: false\`: the line under the title, written like a chip of the plain mini card. */
    .mini .evt { all: unset; display: block; min-width: 0; max-width: 100%; box-sizing: border-box; padding: 0 5px 0 4px; font-size: 12px; font-weight: 500;
                 line-height: 24px; color: var(--primary-text-color); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .mini .evt[data-id] { cursor: pointer; }
    .mini .evt:focus-visible { outline: 2px solid var(--primary-color); outline-offset: 2px; border-radius: 4px; }
  `,
) {
  getCardSize() {
    return this._zoomed ? super.getCardSize() : 1;
  }

  // The compact view has no room for the detail popup: a tap on its line opens more-info (nothing with `tap_action: none`).
  _drawMini(m) {
    this._closePop();
    const night = this._night();
    const dark = this._dark();
    if (!this._changed(["mini", m, night, dark])) return;
    const top = m.items[0];
    const text =
      m.state !== "ok"
        ? this._t(m.state === "loading" ? "loading" : m.state === "nosource" ? "no_source" : m.state === "nopower" ? "no_power" : m.period === ER_NOW ? "nothing_now" : "nothing")
        : [this._t("leads", { name: top.name }), this._t("of_total", { v: this._amount(top.kwh), t: this._amount(m.total.kwh) }), m.total.cost != null ? this._money(m.total.cost) : ""]
            .filter(Boolean)
            .join(" · ");
    const line = `<button class="subt evt"${top ? ` data-id="${rcEsc(top.id)}"` : ""} title="${rcEsc(text)}">${rcEsc(text)}</button>`;
    const c = this._config;
    // `illustration: false`: the plain mini card, like the full card's classic header.
    const banner = c.illustration !== false;
    if (banner) this._fill(`lvl-${this._level(m)} bn${dark ? " dk" : ""}`, this._banner(m, line, this._status(m), true));
    else this._paintMini({ level: this._level(m), icon: "mdi:flash", status: this._status(m), chips: line, cls: dark ? " dk" : "" });
    const root = this.shadowRoot;
    if (banner && c.navigation_path) rcBindNav(root.querySelector(".head"), c.navigation_path);
    if (this._tap() !== "none") for (const el of root.querySelectorAll(".evt[data-id]")) rcOn(el, "click", () => rcMoreInfo(this, el.dataset.id));
    this._fitPill();
  }
}

const EnergyRankingMiniCardEditor = rcEditor({ card: EnergyRankingMiniCard, helpers: ER_HELPERS, schema: erSchema([...ER_BOOLEANS, "zoom"]) });

rcRegister(EnergyRankingMiniCard, EnergyRankingMiniCardEditor, "Energy Ranking Mini Card", "The device using the most energy on two lines, with the trend and the total cost, and a zoom to the full card");
