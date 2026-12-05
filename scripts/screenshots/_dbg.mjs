// Records the animated states into screenshots/*.gif (needs ffmpeg).
// Usage: npm install && npm run build && node scripts/screenshots/animations.mjs
// CSS animations are paused and stepped frame by frame — each one by a fraction of its own cycle, so every GIF
// loops cleanly whatever the machine's speed.
import { execFileSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { cardClip, iconsFor, launch, mountCard, openPage, root } from "./harness.mjs";
import { pageScript, setup } from "./mock.mjs";

const FPS = 20;
const WIDTH = 460;

const frameName = (i) => `f${String(i).padStart(3, "0")}.png`;

// Every decoded frame (RGBA) and its timing, as ffmpeg's per-frame MD5 list: equal lists, same animation.
const decodedFrames = (file) =>
  execFileSync("ffmpeg", ["-loglevel", "error", "-i", file, "-pix_fmt", "rgba", "-f", "framemd5", "-"], { encoding: "utf8" })
    .split("\n")
    .filter((line) => line && !line.startsWith("#"))
    .join("\n");

// A deterministic GIF: frames stepped in paused animations (never the clock), the palette computed from those frames
// only, ordered (Bayer) dithering, bit-exact muxing. The file in place is only replaced when its decoded frames differ:
// GIF bytes can still vary with the ffmpeg build, and an unchanged animation must not show up as a change to commit.
const encode = (dir, out) => {
  const gif = join(dir, "out.gif");
  execFileSync("ffmpeg", [
    "-y", "-loglevel", "error", "-framerate", String(FPS), "-i", join(dir, "f%03d.png"),
    "-vf", `scale=${WIDTH + 32}:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4`,
    "-fflags", "+bitexact", "-flags", "+bitexact", "-loop", "0", gif,
  ]);
  const target = `${process.env.OUT}/${out.split("/").pop()}`;
  const same = existsSync(target) && decodedFrames(target) === decodedFrames(gif);
  if (!same) copyFileSync(gif, target);
  console.log(`${out}${same ? " (unchanged)" : ""}`);
};

// Steps every CSS animation of the page to `frac` of its own cycle, and every SVG clock (the bubbles in the
// tank, SVG animations) to `frac` of `seconds`: a GIF of one cycle loops seamlessly.
// document.getAnimations() does not reach into shadow roots here, so the cards' trees are walked by hand.
const step = (page, frac, seconds) =>
  page.evaluate(([f, secs]) => {
    const anims = [];
    const walk = (root) => {
      for (const el of root.querySelectorAll("*")) {
        anims.push(...el.getAnimations());
        if (el.localName === "svg" && el.setCurrentTime) {
          el.pauseAnimations();
          el.setCurrentTime((3 + f) * secs);
        }
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(document);
    for (const a of anims) {
      a.pause();
      const d = a.effect.getComputedTiming().duration;
      a.currentTime = (3 + f) * d;
    }
  }, [frac, seconds]);

// One cycle of the card's CSS animations, stepped frame by frame.
const recordCycle = async (page, dir, seconds) => {
  const clip = await cardClip(page, WIDTH);
  const frames = Math.round(FPS * seconds);
  for (let i = 0; i < frames; i++) {
    await step(page, i / frames, seconds);
    const probe = () => page.evaluate(() => {
      const out = [];
      const walk = (r) => { for (const el of r.querySelectorAll("*")) { if (el.localName === "svg") out.push("t=" + el.getCurrentTime() + " paused=" + el.animationsPaused()); if (el.localName === "rect") out.push(el.y.animVal.value.toFixed(6) + "/" + el.height.animVal.value.toFixed(6)); if (el.localName === "path" && el.classList.contains("bolt")) out.push("op=" + getComputedStyle(el).opacity); if (el.shadowRoot) walk(el.shadowRoot); } };
      walk(document); return out.join(" ");
    });
    const before = await probe();
    await page.screenshot({ path: join(dir, frameName(i)), clip, animations: "allow" });
    const after = await probe();
    appendFileSync(`${dir}/probe.txt`, `${i} ${before}${before === after ? "" : " AFTER " + after}\n`);
  }
};

// ── The GIFs ─────────────────────────────────────────────────────────────────
const browser = await launch();

// The banner's animations, in both themes: <name>.gif light, <name>-dark.gif dark. The bars rise and fall in turn and
// the bolt flickers (SVG animations, one loop of 2.4 s, stepped with the page's SVG clock): the full card's four bars,
// and the mini card's narrow drawing.
for (const theme of ["light", "dark"]) {
  const dark = theme === "dark";
  const suffix = dark ? "-dark" : "";
  for (const [tag, name] of [
    ["energy-ranking-card", "er-day"],
    ["energy-ranking-mini-card", "er-mini-day"],
  ]) {
    const { hass, config } = setup({ scene: "day", theme });
    const page = await openPage(browser, { theme, width: WIDTH, icons: iconsFor([]), label: `${name}${suffix}`, ws: pageScript() });
    await mountCard(page, { tag, hass, config, dark });
    await page.waitForTimeout(400);
    const dir = mkdtempSync(join(tmpdir(), "er-frames-"));
    await recordCycle(page, dir, 2.4);
    encode(dir, `screenshots/${name}${suffix}.gif`);
    execFileSync("cp", ["-r", dir, `${process.env.OUT}/${name}${suffix}`]);
    await page.close();
  }
}

await browser.close();
