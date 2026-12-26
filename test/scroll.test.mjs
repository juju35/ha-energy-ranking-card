// The page does not move when a card is drawn again (needs `npm run build`; skipped without Chromium, but not in CI):
// scrolled to its end, it stays there, although <ha-card> renders its slot after the card's own layout reads. Without the browser's scroll
// anchoring, which hides the jump in Chromium.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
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
  for (const tag of ["energy-ranking-card", "energy-ranking-mini-card"]) {
    const { hass, config } = mock.setup({ scene: "day", config: {} });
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
        const banner = el.shadowRoot.querySelector(".banner");
        update();
        const redrawn = el.shadowRoot.querySelector(".banner") !== banner;
        await frames(4);
        return { redrawn, before, after: [window.scrollY, el.offsetHeight] };
      },
      { tag, hass, config },
    );
    assert.ok(out.redrawn && out.before[0] > 0, `${tag}: drawn again, on a scrolled page`);
    assert.deepEqual(out.after, out.before, tag);
  }
  await page.close();
});
