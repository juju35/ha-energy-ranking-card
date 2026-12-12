// ha-* charter: no filled button (an outline on a see-through face; the period shown with an accent outline), tiles
// with a 10 px radius and the detail popup at the top of the card.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sources } from "./source.mjs";

const css = [...Object.values(sources), readFileSync(new URL("../src/energy-ranking-card.js", import.meta.url), "utf8")].join("\n");
// The declarations of every CSS rule with this exact selector.
const rule = (sel) => [...css.matchAll(new RegExp(`(?:^|[\\s}])${sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`, "g"))].map((m) => m[1]).join(";");

test("charter: no filled button", () => {
  for (const sel of [".tab", ".tab.on", ".act", ".x"]) {
    assert.ok(rule(sel), `${sel} is styled`);
    assert.doesNotMatch(rule(sel), /background/, sel);
    assert.match(rule(sel), /border(-color)?: /, sel);
  }
  for (const sel of [".tab", ".act", ".x"]) assert.match(rule(sel), /var\(--primary-text-color, #212121\) 18%, transparent/, sel);
  assert.match(rule(".tab.on"), /border-color: color-mix\(in srgb, #c77700 60%, transparent\)/);
  for (const sel of [".tab", ".act"]) assert.match(rule(sel), /border-radius: 18px/, sel);
});

test("charter: tiles with a 10 px radius, the popup at the top of the card", () => {
  for (const sel of [".row", ".ptile", ".tile"]) assert.match(rule(sel), /border-radius: 10px/, sel);
  assert.match(rule(".pop"), /top: 8px/);
});
