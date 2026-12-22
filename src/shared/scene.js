// ---------------------------------------------------------------------------
// The illustrated header's picture: the podium of the top consumers
// ---------------------------------------------------------------------------

// 230 × 80, drawn to the banner's right edge (x 200 to 430): the washing machine, the water heater and the oven on a podium,
// the first step in the status' colour (`color`), and a lightning bolt, or a green arrow when less was used than before
// (`down`). The three bob in turn and the bolt flickers. `mini`: the winner alone, clear of the zoom button. `loop`: one loop
// of the animations (s), 0 without them.
export const podiumScene = ({ night, color, down, mini, loop }) => {
  const k = (day, dark) => (night ? dark : day);
  const step = color;
  const bob = (i) => (loop ? `<animateTransform attributeName="transform" type="translate" values="0 0;0 -2;0 0" dur="${loop}s" begin="${((-i * loop) / 3).toFixed(2)}s" repeatCount="indefinite"/>` : "");
  const flicker = loop ? `<animate attributeName="opacity" values="1;1;.35;1;.6;1" keyTimes="0;.55;.62;.7;.78;1" dur="${loop}s" repeatCount="indefinite"/>` : "";
  const first = `<rect x="312" y="46" width="36" height="34" rx="2" fill="${step}"/>
      <rect x="312" y="46" width="36" height="3" rx="1.5" fill="#fff" opacity=".4"/>
      <text x="330" y="75" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">1</text>
      <g><rect x="321.5" y="13" width="17" height="31" rx="5" fill="${k("#e9edf2", "#768296")}" stroke="${k("#b9c4d0", "#59667a")}"/>
      <path d="M324.5 29q3 -2.5 5.5 0t5.5 0V38q0 3 -3 3h-5q-3 0 -3 -3Z" fill="#ff8a3c"/>
      <circle cx="330" cy="21" r="3" fill="#fff" stroke="#8b98a8" stroke-width=".8"/>
      <path d="M330 21l1.5 -1.5" stroke="#e5484d"/>
      <path d="M325.5 44v2M334.5 44v2" stroke="#7b8794" stroke-width="2"/>${bob(0)}</g>`;
  const others = `<rect x="268" y="56" width="36" height="24" rx="2" fill="${k("#d5ab68", "#635033")}"/>
      <rect x="268" y="56" width="36" height="3" rx="1.5" fill="#fff" opacity=".4"/>
      <text x="286" y="75" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">2</text>
      <g><g><rect x="275" y="31" width="22" height="25" rx="2" fill="${k("#fff", "#a9b4c2")}" stroke="${k("#c3ccd6", "#78859a")}"/><path d="M275 36.5h22" stroke="#c3ccd6"/><circle cx="279" cy="34" r="1" fill="#2f9bff"/><circle cx="286" cy="46" r="7" fill="#8fa3b8"/><circle cx="286" cy="46" r="5" fill="${k("#cfeafb", "#24384f")}"/><path d="M281.5 47.5q2.5 -2.2 4.5 0t4.5 0a5 5 0 0 1 -9 0Z" fill="#3aa0ea"/></g>${bob(1)}</g>
      <rect x="356" y="61" width="36" height="19" rx="2" fill="${k("#d5ab68", "#635033")}"/>
      <rect x="356" y="61" width="36" height="3" rx="1.5" fill="#fff" opacity=".4"/>
      <text x="374" y="75" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">3</text>
      <g><g><rect x="361" y="42" width="26" height="19" rx="2" fill="#39424e"/><rect x="363.5" y="47" width="21" height="11.5" rx="1" fill="#ffb347"/><path d="M364 54.5h20" stroke="#7a4a12"/><circle cx="366" cy="44.5" r="1" fill="#ff5a4a"/><circle cx="370" cy="44.5" r="1" fill="#cbd5df"/><path d="M365 49h18" stroke="#fff" opacity=".6"/></g>${bob(2)}</g>`;
  const sign = down
    ? `<g><g transform="translate(408 24)"><path d="M-9 -13h18v12h8l-17 17l-17 -17h8Z" fill="#2fae54" stroke="#fff" stroke-width="1.5"/><path d="M0 -8v13" stroke="#fff" stroke-width="0.01" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>${bob(1)}</g>`
    : `<g class="bolt"><path d="M409 12L396 34h9l-5 18l17 -24h-9.5l6 -16Z" fill="#ffc531" stroke="${k("#d99a00", "#8a5f0c")}" stroke-width="1" stroke-linejoin="round"/>${flicker}</g>`;
  if (mini) return `<g transform="translate(38)">${first}</g><g transform="translate(-71 4)">${sign}</g>`;
  return `<g stroke="${k("#c08a35", "#fff")}" opacity=".18" stroke-dasharray="3 4"><path d="M226 62H424M226 46H424M226 30H424"/></g>
      ${others}
      ${first}
      ${sign}`;
};

// The picture fades in right of the header's text, whatever its length and the card's width: --sf0 and --sf1 are where
// the fade starts and ends in the picture. `limit`: the share of the picture the text may cover at most.
export const fitScene = (root, text, limit) => {
  const banner = root?.querySelector?.(".banner");
  const box = banner?.querySelector?.(".room")?.getBoundingClientRect?.();
  if (!box?.width || !banner.style?.setProperty) return;
  let end = 0;
  for (const n of banner.querySelectorAll(text)) {
    const range = document.createRange();
    range.selectNodeContents(n);
    end = Math.max(end, Math.min(n.getBoundingClientRect().right, range.getBoundingClientRect().right));
  }
  const from = Math.round(Math.min(Math.max(end - box.left - 4, 0), box.width * limit));
  banner.style.setProperty("--sf0", `${from}px`);
  banner.style.setProperty("--sf1", `${from + Math.round(box.width * 0.15)}px`);
};
