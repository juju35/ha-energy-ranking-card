// The page does not move when a card is drawn again (needs `npm run build`; skipped without Chromium, but not in CI):
// scrolled to its end, it stays there, although <ha-card> renders its slot after the card's own layout reads. Without the browser's scroll
// anchoring, which hides the jump in Chromium.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { after, test } from "node:test";

let harness;
let mock;
try {
  harness = await import("../scripts/screenshots/harness.mjs");
  mock = await import("../scripts/screenshots/mock.mjs");
} catch {}
const built = process.env.CI || existsSync(new URL("../dist/ha-energy-ranking-card.js", import.meta.url));
const browser = built ? await harness?.launch().catch((err) => {
  if (process.env.CI) throw err;
  return null;
}) : null;
after(() => browser?.close());

test("a redraw keeps the scroll position", { skip: !browser && "no Chromium or no build" }, async () => {
  const page = await harness.openServedPage(browser, { theme: "light", width: 460, script: mock.pageScript() });
  await page.setViewportSize({ width: 500, height: 400 });
  for (const [tag, scene] of [["energy-ranking-card", "day"], ["energy-ranking-card", "solar"], ["energy-ranking-mini-card", "day"]]) {
    const { hass, config } = mock.setup({ scene, config: {} });
    const out = await page.evaluate(
      async ({ tag, hass, config }) => {
        const frames = async (n) => {
          while (n--) await new Promise(requestAnimationFrame);
        };
        document.scrollingElement.style.overflowAnchor = "none";
        const root = document.getElementById("root");
        root.innerHTML = '<div style="height: 900px"></div>';
        const el = document.createElement(tag);
        el.setConfig({ type: `custom:${tag}`, ...config });
        const update = () => {
          el._sig = null;
          el.hass = { ...hass, themes: { darkMode: false }, callService: async () => {}, callWS: window.__ws };
        };
        update();
        root.appendChild(el);
        await frames(4);
        window.scrollTo(0, 1e6);
        await frames(2);
        const before = [window.scrollY, el.offsetHeight];
        // Drawn again in place: the same node, without the mark that no markup has.
        const banner = el.shadowRoot.querySelector(".banner");
        banner.setAttribute("data-was", "");
        update();
        const redrawn = el.shadowRoot.querySelector(".banner") === banner && !banner.hasAttribute("data-was");
        await frames(4);
        // The same data again: nothing is written.
        let idle = 0;
        const seen = new MutationObserver((list) => (idle += list.length));
        seen.observe(el.shadowRoot, { subtree: true, childList: true, attributes: true, characterData: true });
        for (let i = 0; i < 5; i++) {
          el.hass = { ...el._hass };
          await frames(1);
        }
        seen.disconnect();
        return { redrawn, idle, before, after: [window.scrollY, el.offsetHeight] };
      },
      { tag, hass, config },
    );
    assert.ok(out.redrawn && out.before[0] > 0, `${tag}: drawn again, on a scrolled page`);
    assert.deepEqual(out.after, out.before, `${tag}, ${scene}`);
    assert.equal(out.idle, 0, `${tag}, ${scene}: no redraw without a change`);
  }
  await page.close();
});

test("with the classic header, a page scrolled to its end stays there when the card is drawn", { skip: !browser && "no Chromium or no build" }, async () => {
  const page = await harness.openServedPage(browser, { theme: "light", width: 460, script: mock.pageScript() });
  await page.setViewportSize({ width: 500, height: 400 });
  for (const tag of ["energy-ranking-card", "energy-ranking-mini-card"]) {
    const { hass: data, config } = mock.setup({ scene: "day", config: {} });
    const out = await page.evaluate(
      async ({ tag, data, config }) => {
        const frames = async (n) => {
          while (n--) await new Promise(requestAnimationFrame);
        };
        document.scrollingElement.style.overflowAnchor = "none";
        const root = document.getElementById("root");
        const above = document.createElement("div");
        above.style.height = "900px";
        const hass = { ...data, callService: async () => {}, callWS: window.__ws };
        // A title as long as the row puts the pill on a line of its own, which it leaves to be measured.
        const moved = [];
        for (const width of [300, 400]) {
          for (const title of [14, 18, 20, 22, 24, 26, 28, 30, 34, 42].map((n) => "A title that is really longer than any card is wide".slice(0, n))) {
            root.style.width = `${width}px`;
            const el = document.createElement(tag);
            el.setConfig({ type: `custom:${tag}`, ...config, illustration: false, title });
            const update = (darkMode) => {
              el.hass = { ...hass, themes: { darkMode } };
            };
            update(false);
            root.replaceChildren(above, el);
            await frames(4);
            window.scrollTo(0, 1e6);
            await frames(2);
            const before = window.scrollY;
            const look = (step) => window.scrollY < before && moved.push([step, width, title.length, before - window.scrollY]);
            update(true);
            look("drawn");
            await frames(2);
            el._fitPill();
            look("measured");
            if (el.style.minHeight) moved.push("height left");
          }
        }
        return { moved, scrolled: window.scrollY > 0 };
      },
      { tag, data, config },
    );
    assert.deepEqual(out, { moved: [], scrolled: true }, tag);
  }
  await page.close();
});

// A card drawn and loaded under 900 px of page, its next statistics 200 ms away; `act` runs in the page.
const loaded = async (config, act) => {
  const page = await harness.openServedPage(browser, { theme: "light", width: 460, script: mock.pageScript() });
  await page.setViewportSize({ width: 500, height: 400 });
  const { hass } = mock.setup({ scene: "day", config: {} });
  await page.evaluate(
    async ({ hass, config }) => {
      const ms = (t) => new Promise((r) => setTimeout(r, t));
      document.scrollingElement.style.overflowAnchor = "none";
      const el = document.createElement("energy-ranking-card");
      let delay = 0;
      const callWS = async (msg) => {
        await ms(delay);
        return window.__ws.call(hass, msg);
      };
      el.setConfig({ type: "custom:energy-ranking-card", ...config });
      el.hass = { ...hass, themes: { darkMode: false }, callService: async () => {}, callWS };
      const above = document.createElement("div");
      above.style.height = "900px";
      const below = document.createElement("div");
      document.getElementById("root").replaceChildren(above, el, below);
      window.scrollTo(0, 900);
      while (!el.shadowRoot.querySelector(".row[data-id]")) await ms(20);
      delay = 200;
      window.t = { el, below, ms };
    },
    { hass, config },
  );
  const out = await page.evaluate(act);
  await page.close();
  return out;
};

test("another tab keeps the page where it is while its statistics load", { skip: !browser && "no Chromium or no build" }, async () => {
  const out = await loaded({}, async () => {
    const { el, ms } = window.t;
    window.scrollTo(0, 1e6);
    await ms(50);
    const look = () => [window.scrollY, el.offsetHeight];
    const before = look();
    el.shadowRoot.querySelector('.tab[data-p="week"]').click();
    await ms(50);
    const busy = !!el.shadowRoot.querySelector(".list.busy[inert]");
    const during = look();
    await ms(400);
    return { before, busy, during, after: look(), done: !el.shadowRoot.querySelector(".list.busy, .list[inert]") && el._items.state === "ok" };
  });
  assert.ok(out.busy && out.done);
  assert.deepEqual(out.during, out.before);
  assert.deepEqual(out.after, out.before);
});

test("a popup closed because the card left the screen by the top does not move the page", { skip: !browser && "no Chromium or no build" }, async () => {
  const out = await loaded({ max_items: 1, show_other: false }, async () => {
    const { el, below, ms } = window.t;
    below.style.height = "2000px";
    el.shadowRoot.querySelector(".row[data-id]").click();
    await ms(400);
    const tall = el.offsetHeight;
    window.scrollTo(0, el.offsetTop + tall + 40);
    const y = below.getBoundingClientRect().top;
    await ms(200);
    return { closed: !el._pop, shrunk: tall - el.offsetHeight, moved: Math.round(below.getBoundingClientRect().top - y) };
  });
  assert.ok(out.closed && out.shrunk > 100);
  assert.equal(out.moved, 0);
});

test("a drawing in place keeps the nodes and the focus, and binds each listener once", { skip: !browser && "no Chromium or no build" }, async () => {
  const source = readFileSync(new URL("../src/shared/in-place-redraw.js", import.meta.url), "utf8");
  const code = source.match(/\/\/ ── In-place redraw ──[\s\S]*?rcMorphChildren\(el, next\.content\);\n\};/)[0].replace(/^export /gm, "");
  const page = await browser.newPage();
  await page.addScriptTag({ content: `${code}\nwindow.rc = { rcMorph, rcOn };` });
  const out = await page.evaluate(() => {
    const { rcMorph, rcOn } = window.rc;
    const card = document.body;
    let taps = 0;
    const draw = (rows) => {
      rcMorph(card, rows.map(([id, text]) => `<button data-id="${id}">${text}</button>`).join(""));
      for (const el of card.querySelectorAll("button:not([data-rc-own])")) rcOn(el, "click", () => (taps += 1));
    };
    draw([["a", 1], ["b", 2]]);
    const b = card.querySelector('[data-id="b"]');
    b.focus();
    const own = document.createElement("button");
    own.setAttribute("data-rc-own", "");
    card.append(own);
    draw([["a", 1], ["b", 3]]);
    draw([["c", 0], ["a", 1], ["b", 4]]);
    const focused = document.activeElement === b;
    b.click();
    return { taps, focused, kept: b.isConnected, own: own.isConnected, text: [...card.children].map((el) => el.textContent).join() };
  });
  assert.deepEqual(out, { taps: 1, focused: true, kept: true, own: true, text: "0,1,4," });
  await page.close();
});
