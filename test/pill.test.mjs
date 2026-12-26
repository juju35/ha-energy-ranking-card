// The status pill in Chromium (needs `npm run build`; skipped without Chromium, but not in CI), in en, fr, de,
// hu, el and ru, from 190 to 500 px, on the full card (banner and classic header) and the mini card (compact and expanded): on the title
// row only with the whole title beside it; else on its own line under the subtitle, its label whole; or its dot
// alone (always at 190 px). Nothing below the top of the banner's ground strip or out of the banner. The mini card's
// expand / collapse button is a 24 px round button 5 px from the banner's top right corner.
// Cards are drawn by the dozen, side by side in time: most of a run is spent waiting for frames.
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

const VARIANTS = [
  ["energy-ranking-card", false, true],
  ["energy-ranking-mini-card", false, true],
  ["energy-ranking-mini-card", true, true],
  ["energy-ranking-card", false, false],
];

test("status pill: whole title beside it, whole label or dot alone, inside the banner; zoom button at the corner", { skip: !browser && "no Chromium or no build" }, async () => {
  const failures = [];
  const page = await harness.openServedPage(browser, { theme: "light", width: 500, script: mock.pageScript() });
  try {
    for (const width of [190, 245, 300, 400, 460, 500]) {
      for (const language of ["en", "fr", "de", "hu", "el", "ru"]) {
        const cases = ["day", "week", "none"].flatMap((scene) =>
          VARIANTS.flatMap(([tag, zoom, ill]) =>
            [undefined, "A very long name for the energy ranking of the house"].map((title) => ({
              tag,
              zoom,
              ill,
              ...mock.setup({ scene, theme: "light", config: { animations: false, ...(ill ? {} : { illustration: false }), ...(title ? { title } : {}) } }),
              label: `${language} ${tag}${zoom ? " zoomed" : ""}${ill ? "" : " classic"} ${scene} ${width}px${title ? " long title" : ""}`,
            })),
          ),
        );
        const out = await page.evaluate(
          async ({ cases, width, language }) => {
            const frames = (n) => new Promise((r) => {
              const step = () => (n-- > 0 ? requestAnimationFrame(step) : r());
              step();
            });
            const root = document.getElementById("root");
            root.innerHTML = "";
            root.style.width = `${width}px`;
            // Every case at once, each card in a box of its own.
            const cards = cases.map(({ tag, hass, config }) => {
              const el = document.createElement(tag);
              el.setConfig({ type: `custom:${tag}`, ...config });
              el.hass = { ...hass, language, locale: { language }, themes: { darkMode: false }, callService: async () => {}, callWS: window.__ws };
              const box = document.createElement("div");
              box.appendChild(el);
              root.appendChild(box);
              return el;
            });
            await frames(2);
            // The first cards in a language fetch its translations, then draw again.
            if (!window.__langs?.has(language)) {
              (window.__langs ??= new Set()).add(language);
              await new Promise((r) => setTimeout(r, 300));
              await frames(2);
            }
            cases.forEach(({ zoom }, i) => {
              if (zoom) cards[i].shadowRoot.querySelector(".zoom").dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, detail: 1 }));
            });
            await frames(4);
            const look = ({ tag, zoom, ill }, el) => {
              if (!!el._zoomed !== zoom) return ["not expanded, or folded back by another card"];
              const r = el.shadowRoot;
              const res = [];
              // Cut, even by less than a pixel: the text's whole width (a range) over its box's.
              const cut = (el) => {
                const range = document.createRange();
                range.selectNodeContents(el);
                return range.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.05;
              };
              const head = r.querySelector(ill ? ".banner" : ".head");
              const pill = head?.querySelector(ill ? ".bpill" : ".pill");
              if (!pill) return ["no pill"];
              const txt = pill.querySelector(".bpt, .pt");
              const dotOnly = txt.getBoundingClientRect().width <= 1;
              if (width <= 200 && !dotOnly) res.push("label shown");
              if (!dotOnly && (cut(txt) || !txt.clientWidth)) res.push("label cut");
              const name = head.querySelector(".title");
              const nb = name.getBoundingClientRect();
              const pb = pill.getBoundingClientRect();
              const onRow = Math.abs(pb.top + pb.height / 2 - (nb.top + nb.height / 2)) < 3;
              if (onRow && !dotOnly && cut(name)) res.push("title cut beside the pill");
              if (!onRow && dotOnly) res.push("dot alone off the title row");
              if (!onRow && pb.top < nb.bottom - 0.5) res.push("pill over the title");
              const row = name.parentElement.getBoundingClientRect();
              if (!onRow && width > 200 && name.scrollWidth + 8 + pb.width <= row.right - nb.left - 1) res.push("pill under the subtitle although it fits beside the title");
              const bb = head.getBoundingClientRect();
              if (pb.right > bb.right + 0.5) res.push("pill out of the header");
              if (ill) {
                const floor = head.querySelector(".ground").getBoundingClientRect().top;
                for (const [what, e] of [["title", name], ["pill", pill], ["subtitle", head.querySelector(".subt, .rs")]]) {
                  const b = e?.getBoundingClientRect();
                  if (b && (b.bottom > floor + 0.5 || b.top < bb.top - 0.5)) res.push(`${what} out of the banner or over its ground strip`);
                }
                const z = head.querySelector(".zoom")?.getBoundingClientRect();
                if (tag.includes("mini") && !z) res.push("no zoom button");
                if (z && (Math.round(z.width) !== 24 || Math.round(z.height) !== 24 || Math.round(z.top - bb.top) !== 5 || Math.round(bb.right - z.right) !== 5))
                  res.push(`zoom ${Math.round(z.width)}x${Math.round(z.height)} at ${Math.round(z.top - bb.top)}/${Math.round(bb.right - z.right)}`);
              }
              return res;
            };
            return cases.flatMap((c, i) => look(c, cards[i]).map((f) => `${c.label}: ${f}`));
          },
          { cases, width, language },
        );
        failures.push(...out);
      }
    }
  } finally {
    await page.close();
  }
  assert.deepEqual(failures, []);
});

test("status pill: a title cut by less than a pixel sends it under the subtitle", { skip: !browser && "no Chromium or no build" }, async () => {
  const page = await harness.openServedPage(browser, { theme: "light", width: 400, script: mock.pageScript() });
  const failures = [];
  for (const [scene, title] of [["day", "Top consumers"], ["week", "Energy use"]]) {
    const { hass, config } = mock.setup({ scene, theme: "light", config: { animations: false, title } });
    // The card's width a quarter of a pixel at a time: the title ends within a pixel of the room the pill leaves it
    // at a few of them.
    const out = await page.evaluate(
      async ({ hass, config }) => {
        const frames = (n) => new Promise((r) => {
          const step = () => (n-- > 0 ? requestAnimationFrame(step) : r());
          step();
        });
        const root = document.getElementById("root");
        root.innerHTML = "";
        // Two dozen cards, each one resized over its share of the widths.
        const cards = Array.from({ length: 24 }, () => {
          const el = document.createElement("energy-ranking-mini-card");
          el.setConfig({ type: "custom:energy-ranking-mini-card", ...config });
          el.hass = { ...hass, themes: { darkMode: false }, callService: async () => {}, callWS: window.__ws };
          const box = document.createElement("div");
          box.appendChild(el);
          root.appendChild(box);
          return { el, box };
        });
        await frames(4);
        const bad = [];
        const look = (el, w) => {
          const head = el.shadowRoot.querySelector(".banner");
          const name = head.querySelector(".title");
          const range = document.createRange();
          range.selectNodeContents(name);
          const cut = range.getBoundingClientRect().width > name.getBoundingClientRect().width + 0.05;
          // Its label shown beside the title (a narrow card shows the dot alone by its CSS).
          const label = head.querySelector(".bpt")?.getBoundingClientRect().width > 1;
          const beside = label && !head.hasAttribute("data-wrap") && !head.hasAttribute("data-dot");
          if (cut && beside) bad.push(Math.round(w * 100) / 100);
          return beside;
        };
        // The widths at which the pill stays beside the title.
        const sweep = async (from, to, step) => {
          const widths = [];
          for (let w = from; w <= to; w += step) widths.push(w);
          const share = Math.ceil(widths.length / cards.length);
          const beside = [];
          for (let n = 0; n < share; n++) {
            const now = cards.map((c, i) => [c, widths[i * share + n]]).filter(([, w]) => w != null);
            for (const [{ box }, w] of now) box.style.width = `${w}px`;
            await frames(3);
            for (const [{ el }, w] of now) if (look(el, w)) beside.push(w);
          }
          return beside;
        };
        // A quarter of a pixel at a time, then a fiftieth over the pixel and a half before the pill first stays
        // beside the title.
        const beside = await sweep(220, 340, 0.25);
        if (beside.length) await sweep(Math.min(...beside) - 1.5, Math.min(...beside), 0.02);
        return bad;
      },
      { hass, config },
    );
    if (out.length) failures.push(`${title}: title cut beside the pill at ${out.join(", ")} px`);
  }
  await page.close();
  assert.deepEqual(failures, []);
});
