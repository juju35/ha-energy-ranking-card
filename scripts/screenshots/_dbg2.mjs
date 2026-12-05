import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { cardClip, iconsFor, mountCard, openPage } from "./harness.mjs";
import { pageScript, setup } from "./mock.mjs";
const args = (process.env.ARGS || "").split(" ").filter(Boolean);
const settle = Number(process.env.SETTLE || 0);
const twice = !!process.env.TWICE;
const runs = Number(process.env.RUNS || 4);
const step = (page, f, secs) => page.evaluate(([f, secs]) => {
  const walk = (r) => { for (const el of r.querySelectorAll("*")) { if (el.localName === "svg" && el.setCurrentTime) { el.pauseAnimations(); el.setCurrentTime((3 + f) * secs); } if (el.shadowRoot) walk(el.shadowRoot); } };
  walk(document);
}, [f, secs]);
const raf = (page, n) => page.evaluate((n) => new Promise((res) => { const go = (k) => (k ? requestAnimationFrame(() => go(k - 1)) : res()); go(n); }), n);
const out = [];
for (let r = 0; r < runs; r++) {
  const browser = await chromium.launch({ args, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const { hass, config } = setup({ scene: "day", theme: "dark" });
  const page = await openPage(browser, { theme: "dark", width: 460, icons: iconsFor([]), ws: pageScript() });
  await mountCard(page, { tag: "energy-ranking-mini-card", hass, config, dark: true });
  await page.waitForTimeout(400);
  const clip = await cardClip(page, 460);
  const h = createHash("md5"); const per = [];
  for (let i = 0; i < 26; i++) {
    await step(page, i / 48, 2.4);
    if (settle) await raf(page, settle);
    let png = await page.screenshot({ clip, animations: "allow" });
    if (twice) png = await page.screenshot({ clip, animations: "allow" });
    h.update(png); per.push(createHash("md5").update(png).digest("hex").slice(0, 4));
  }
  out.push(h.digest("hex").slice(0, 8) + " " + per.join(","));
  await browser.close();
}
console.log(`[${process.env.LABEL}] unique=${new Set(out.map((o) => o.slice(0, 8))).size}\n  ${out.join("\n  ")}`);
