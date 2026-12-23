// Evaluates the bundled card source (test/source.mjs) and the cards in a sandbox with minimal DOM stand-ins, the way scripts/build.mjs
// concatenates them, and returns the names the tests need. No dependency, no browser.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { sources } from "./source.mjs";

const root = new URL("../src/", import.meta.url);
const read = (name) => (sources[`${name}.js`] ?? readFileSync(new URL(`${name}.js`, root), "utf8"));

// Shadow root / element stand-in: enough for the cards' render and event wiring.
export const fakeNode = () => ({
  innerHTML: "",
  hidden: false,
  style: {},
  children: [],
  className: "",
  classList: { add() {}, remove() {}, toggle() {} },
  querySelector() {
    return null;
  },
  querySelectorAll() {
    return [];
  },
  // The last listener of each type, for the tests to call (the editors' value-changed).
  addEventListener(type, fn) {
    this.listeners ||= {};
    this.listeners[type] = fn;
  },
  attrs: {},
  setAttribute(k, v) {
    this.attrs = { ...this.attrs, [k]: String(v) };
  },
  appendChild(el) {
    el.parentNode?.children && el.parentNode !== this && el.remove?.();
    if (!this.children.includes(el)) this.children.push(el);
    el.parentNode = this;
  },
  remove() {
    if (this.parentNode?.children) this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
    this.parentNode = null;
  },
  contains(el) {
    return el === this || this.children.some((c) => c === el || c.contains?.(el));
  },
});

// `now` (ms): the clock the cards see (Date.now() and new Date() without arguments).
export const load = ({ now } = {}) => {
  const registry = new Map();
  class HTMLElement {
    constructor() {
      this.style = {};
      this.isConnected = true;
      this.children = [];
    }
    appendChild(el) {
      this.children.push(el);
    }
    attachShadow() {
      this.shadowRoot = fakeNode();
      return this.shadowRoot;
    }
    dispatchEvent() {}
  }
  const sandbox = {
    HTMLElement,
    Event: class {
      constructor(type) {
        this.type = type;
      }
    },
    CustomEvent: class {
      constructor(type, init = {}) {
        this.type = type;
        this.detail = init.detail;
      }
    },
    console: { info() {} },
    customElements: { get: (t) => registry.get(t), define: (t, c) => registry.set(t, c) },
    document: {
      createElement: (t) => (registry.has(t) ? new (registry.get(t))() : fakeNode()),
      addEventListener() {},
      removeEventListener() {},
    },
    history: { pushState() {} },
    // Looked up at each call, so a test's mock timers (t.mock.timers) apply.
    setTimeout: (...a) => globalThis.setTimeout(...a),
    clearTimeout: (id) => globalThis.clearTimeout(id),
  };
  // window-level listeners (Escape on the confirmation popup), fired by hand with window.fire(type, ev).
  const winListeners = {};
  sandbox.addEventListener = (type, fn) => (winListeners[type] ||= new Set()).add(fn);
  sandbox.removeEventListener = (type, fn) => winListeners[type]?.delete(fn);
  sandbox.fire = (type, ev) => {
    for (const fn of winListeners[type] || []) fn(ev);
  };
  // Interval timers (the cards' timers) are kept, not run: fired by hand with window.tick().
  const intervals = new Map();
  let nextInterval = 0;
  sandbox.setInterval = (fn) => {
    intervals.set(++nextInterval, fn);
    return nextInterval;
  };
  sandbox.clearInterval = (id) => intervals.delete(id);
  sandbox.tick = () => {
    for (const fn of intervals.values()) fn();
  };
  sandbox.intervals = intervals;
  if (now != null) {
    const Real = Date;
    sandbox.Date = class extends Real {
      constructor(...args) {
        super(...(args.length ? args : [now]));
      }
      static now() {
        return now;
      }
    };
  }
  sandbox.window = sandbox;
  const ctx = vm.createContext(sandbox);
  const cards = ["energy-ranking-card"];
  const code = [read("shared"), ...cards.map((c) => `{\n${read(c)}}\n`)].join("\n");
  return vm.runInContext(
    `${code}
    ({ RcCard, RC_I18N, ER_I18N, rcLang, erTapAction, erPopupCard, erSwitch, erKidsOf, erDescendants, erTariff, erSettled, erRestRows, erSubst, erEdges, erBuckets, erSeries, erRange, erStep, erTz, erYearRows, erFromPrefs, erBalance, erSum, erCost, erPrices, erPriceScale, erTrend, erKind, erName, erFirstDay, customElements, window,
       cards: Object.fromEntries(${JSON.stringify([...cards, "energy-ranking-mini-card"])}.map((t) => [t, customElements.get(t)])) })`,
    ctx,
  );
};
