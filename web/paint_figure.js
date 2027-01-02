/* Preview: try colors on a simple figure before painting. Both figures are this page's own generic drawings.
 * Every area has three tones, shadow, main and highlight, taken from its color. Exposes WHPaintFigure. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const KEY = "wh-paint-figure-v1";
  // Neutrals and metals to go with the scheme; plain examples of a color, not named paints.
  const PLAIN = [["Black", "#1c1d21"], ["Dark grey", "#4a4d52"], ["Light grey", "#a9adb0"], ["White", "#f1efe8"], ["Bone", "#d9c79c"], ["Leather brown", "#7a4a28"], ["Dark brown", "#43291b"], ["Earth", "#6f5a41"], ["Tan skin", "#d09a72"], ["Dark skin", "#7d4d35"], ["Green skin", "#5f8f3a"], ["Steel", "#8b939a"], ["Gold", "#c2932f"], ["Bronze", "#8f6236"]];
  // [area, tone, svg]. Tones: m main, s shadow, h highlight, l a highlight line; "-" is a fixed dark, such as an eye slit.
  const P = d => `<path d="${d}"/>`, C = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`, E = (x, y, a, b) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}"/>`;
  const FIGURES = {
    knight: {name: "Knight", areas: {armor: ["Armor", 0], cloak: ["Cloak", 1], tabard: ["Tabard and plume", 2], shield: ["Shield", 1], metal: ["Metal", "#8b939a"], leather: ["Leather and wood", "#7a4a28"], base: ["Base", "#6f5a41"]}, art: [
      ["base", "s", E(150, 356, 104, 19)], ["base", "m", E(150, 349, 104, 18)], ["base", "h", E(112, 345, 16, 4) + E(196, 354, 20, 4)],
      ["cloak", "m", P("M110 118C82 176 72 262 70 330Q92 342 112 332L190 332Q212 342 230 328C226 260 216 172 190 118Z")], ["cloak", "s", P("M110 150C98 210 92 280 94 336Q104 338 112 332L118 200ZM190 150C200 210 206 280 206 336Q196 336 190 332L182 200Z")], ["cloak", "l", P("M100 160C86 220 79 280 78 326M200 160C214 220 220 280 221 322")],
      ["leather", "m", P("M106 330Q106 316 122 316L144 316 146 344Q122 352 100 344ZM156 316L180 316Q196 316 198 332L202 344Q178 352 156 344Z")], ["leather", "s", P("M100 338Q122 346 146 338L146 344Q122 352 100 344ZM156 338Q178 346 201 338L202 344Q178 352 156 344Z")],
      ["armor", "m", P("M114 236L146 236 146 318Q130 324 112 318ZM156 236L188 236 190 318Q172 324 156 318Z")], ["armor", "s", P("M136 240L146 240 146 318Q140 321 134 321ZM156 240L164 240 166 321Q160 320 156 318ZM113 274Q130 284 146 276L146 284Q130 292 113 282ZM156 276Q172 284 189 274L190 282Q172 292 156 284Z")], ["armor", "l", P("M119 292L118 312M181 292L183 312M118 262Q128 256 138 262M164 262Q174 256 184 262")],
      ["armor", "m", P("M106 132Q150 108 194 132L188 216 112 216Z")], ["armor", "s", P("M150 122L156 122 156 216 112 216 109 184Q134 204 150 190ZM170 200L189 192 188 216 160 216Z")], ["armor", "l", P("M114 140Q130 128 146 128M156 128Q174 128 188 140M113 160Q128 178 148 168M156 168Q174 178 188 160")],
      ["tabard", "m", P("M126 212L174 212 182 304 166 296 150 312 134 296 118 304Z")], ["tabard", "s", P("M150 214L158 214 160 302 150 312ZM126 214L133 214 126 300 118 304Z")], ["tabard", "l", P("M140 220L136 288M170 220L174 292")],
      ["leather", "m", P("M110 206L190 206 191 222 109 222Z")], ["leather", "s", P("M109 217L191 217 191 222 109 222Z")], ["metal", "m", P("M139 202L161 202 161 226 139 226Z")], ["metal", "l", P("M142 205L158 205M142 205L142 222")],
      ["leather", "m", P("M67 40L75 40 75 346 67 346Z")], ["leather", "s", P("M72 40L75 40 75 346 72 346Z")], ["metal", "m", P("M71 2L86 44 71 62 56 44Z")], ["metal", "s", P("M71 2L86 44 71 62Z")], ["metal", "l", P("M68 14L59 43")],
      ["armor", "m", P("M88 140L116 146 104 196 88 226 70 214 82 184Z")], ["armor", "s", P("M108 146L116 146 104 196 88 226 82 222 98 190Z")], ["armor", "l", P("M90 152L84 186M78 202L88 208")], ["leather", "m", P("M58 206Q72 198 88 210L86 234Q70 240 57 230Z")], ["leather", "s", P("M58 222Q72 230 87 222L86 234Q70 240 57 230Z")],
      ["armor", "m", P("M74 156Q70 118 104 114Q130 116 128 142Q124 162 100 168Q82 168 74 156Z")], ["armor", "s", P("M74 156Q100 162 128 142Q124 162 100 168Q82 168 74 156Z")], ["armor", "l", P("M82 138Q88 122 106 121")],
      ["armor", "m", P("M226 156Q230 118 196 114Q170 116 172 142Q176 162 200 168Q218 168 226 156Z")], ["armor", "s", P("M226 156Q200 162 172 142Q176 162 200 168Q218 168 226 156Z")], ["armor", "l", P("M184 126Q196 118 212 128")],
      ["tabard", "m", P("M144 44C132 8 184 -4 208 34Q214 52 206 74Q200 46 178 42Q164 42 158 56Z")], ["tabard", "s", P("M158 50Q176 30 200 44Q210 54 206 74Q200 46 178 42Q164 42 158 56Z")], ["tabard", "l", P("M152 34Q162 14 186 20")],
      ["armor", "m", P("M120 96Q116 46 150 44Q184 46 180 96L174 118Q150 130 126 118Z")], ["armor", "s", P("M150 88L158 88 160 124Q140 126 126 118L122 104Q136 112 150 108ZM170 60Q184 72 180 96L174 118 164 122Q174 92 170 60Z")], ["armor", "l", P("M128 80Q128 56 146 52")], ["metal", "m", P("M117 80L183 80 182 88 118 88ZM146 48L154 48 154 122 146 122Z")], ["-", "m", P("M124 90L145 90 143 98 126 97ZM155 90L176 90 174 97 157 98Z")],
      ["metal", "m", C(222, 226, 50)], ["metal", "s", P("M175 244A50 50 0 0 0 271 236A50 44 0 0 1 175 244Z")], ["shield", "m", C(222, 226, 42)], ["shield", "s", P("M182 238A42 42 0 0 0 263 235Q224 262 182 238Z")], ["shield", "l", P("M187 212A38 38 0 0 1 214 189")], ["tabard", "m", P("M216 185L228 185 228 267 216 267ZM181 220L263 220 263 232 181 232Z")], ["metal", "m", C(222, 226, 13)], ["metal", "s", P("M210 231A13 13 0 0 0 235 229Q222 238 210 231Z")], ["metal", "h", C(218, 221, 4)]]},
    brute: {name: "Brute", areas: {skin: ["Skin", 0], armor: ["Armor", 1], cloth: ["Trousers and wraps", 2], bone: ["Teeth and horn", "#d9c79c"], metal: ["Metal", "#8b939a"], leather: ["Leather and wood", "#7a4a28"], base: ["Base", "#6f5a41"]}, art: [
      ["base", "s", E(150, 356, 112, 19)], ["base", "m", E(150, 349, 112, 18)], ["base", "h", E(104, 346, 18, 4) + E(206, 353, 18, 4)],
      ["leather", "m", P("M80 342Q80 316 100 312L132 314 134 344Q106 354 80 342ZM168 314L200 312Q220 316 220 342Q194 354 166 344Z")], ["leather", "s", P("M80 336Q106 346 134 337L134 344Q106 354 80 342ZM166 337Q194 346 220 336L220 342Q194 354 166 344Z")],
      ["cloth", "m", P("M88 226L212 226 208 318Q188 326 166 318L152 262 146 262 134 318Q112 326 92 318Z")], ["cloth", "s", P("M128 240L172 240 168 318 152 262 146 262 134 318 124 320ZM92 306Q112 314 135 306L134 318Q112 326 92 318ZM165 306Q188 314 208 306L208 318Q188 326 166 318Z")], ["cloth", "l", P("M100 244L99 298M200 244L201 298")],
      ["skin", "m", P("M78 132Q96 92 150 92Q204 92 222 132L212 236Q150 254 88 236Z")], ["skin", "s", P("M94 190Q124 210 150 190Q176 210 206 190L210 236Q150 254 90 236ZM144 130L156 130 153 188 147 188Z")], ["skin", "h", P("M98 142Q120 128 142 142Q138 172 116 176Q98 172 98 142ZM158 142Q180 128 202 142Q202 172 184 176Q162 172 158 142Z")], ["skin", "l", P("M122 212L142 208M158 208L178 212M124 224L142 221M158 221L176 224")],
      ["leather", "m", P("M84 224Q150 242 216 224L214 246Q150 264 86 246ZM196 112L212 122 112 232 96 226Z")], ["leather", "s", P("M86 238Q150 256 215 238L214 246Q150 264 86 246Z")], ["metal", "m", C(150, 243, 17)], ["metal", "s", P("M134 249A17 17 0 0 0 166 247Q150 260 134 249Z")], ["metal", "l", P("M140 237Q146 230 154 231")],
      ["leather", "m", P("M243 60L253 60 253 344 243 344Z")], ["leather", "s", P("M249 60L253 60 253 344 249 344Z")], ["metal", "m", P("M242 48Q206 36 192 70Q194 106 242 104ZM254 58L278 48 278 100 254 92Z")], ["metal", "s", P("M242 84Q214 92 196 88Q206 106 242 104ZM254 80L278 86 278 100 254 92Z")], ["metal", "l", P("M197 72Q208 48 236 52")],
      ["skin", "m", P("M78 126Q50 146 48 184Q42 214 54 236L82 232Q90 206 92 178Z")], ["skin", "s", P("M80 150Q72 190 66 235L82 232Q90 206 92 178ZM49 192Q62 200 86 194L84 202Q62 208 48 202Z")], ["skin", "l", P("M62 154Q54 168 54 184M53 212L56 226")], ["cloth", "m", P("M48 212Q64 220 86 214L82 236Q66 242 53 236Z")], ["cloth", "s", P("M50 226Q66 234 84 227L82 236Q66 242 53 236Z")], ["skin", "m", P("M50 236Q66 242 84 236Q92 256 82 270Q66 278 52 268Q44 252 50 236Z")], ["skin", "s", P("M52 258Q66 268 85 260L82 270Q66 278 52 268Z")], ["skin", "l", P("M56 246L55 256M66 248L66 258M76 247L77 256")],
      ["skin", "m", P("M222 126Q250 142 252 172Q254 190 262 200L236 218Q214 206 208 178Z")], ["skin", "s", P("M214 160Q222 196 244 212L236 218Q214 206 208 178Z")], ["skin", "l", P("M234 144Q243 156 244 174")], ["skin", "m", P("M234 196Q250 186 266 196Q272 214 264 226Q248 232 234 224Q228 210 234 196Z")], ["skin", "s", P("M232 214Q248 224 268 214L264 226Q248 232 234 224Z")], ["skin", "l", P("M238 202L262 202")],
      ["armor", "m", P("M42 148Q40 104 82 96Q116 100 114 132Q102 162 70 166Q50 164 42 148Z")], ["armor", "s", P("M42 148Q76 154 114 132Q102 162 70 166Q50 164 42 148Z")], ["armor", "l", P("M52 130Q58 110 82 104")], ["metal", "m", C(60, 144, 4) + C(80, 144, 4) + C(99, 135, 4)], ["bone", "m", P("M58 108L46 72 74 100Z")], ["bone", "s", P("M64 105L46 72 74 100Z")],
      ["skin", "m", P("M108 74Q106 34 150 32Q194 34 192 74Q196 104 178 118Q150 130 122 118Q104 104 108 74Z")], ["skin", "s", P("M110 92Q150 104 190 92Q190 108 178 118Q150 130 122 118Q110 108 110 92ZM118 66Q134 76 146 70L146 78Q130 84 118 76ZM154 70Q166 76 182 66L182 76Q170 84 154 78Z")], ["skin", "h", P("M120 60Q134 58 146 66L144 70Q130 68 118 68ZM154 66Q166 58 180 60L182 68Q170 68 156 70ZM142 84Q150 78 158 84L160 94 140 94Z")], ["skin", "m", P("M108 66L88 54 100 86ZM192 66L212 54 200 86Z")], ["skin", "l", P("M126 44Q148 36 170 42")],
      ["-", "m", P("M124 104Q150 98 176 104L172 112Q150 108 128 112Z") + C(133, 75, 3.6) + C(167, 75, 3.6)], ["bone", "m", P("M126 110L130 88 139 109ZM174 110L170 88 161 109ZM144 107L148 100 151 107ZM153 107L156 101 159 108Z")]]}
  };
  const areasOf = f => Object.entries(FIGURES[f].areas).map(([id, [name, from]]) => ({id, name, from}));
  // Starting colors: numbers point into the color scheme, so the main color takes the largest area.
  const start = (f, scheme) => Object.fromEntries(areasOf(f).map(a => [a.id, typeof a.from === "number" ? scheme[a.from % scheme.length].hex : a.from]));
  const isHex = x => typeof x === "string" && /^#[0-9a-f]{6}$/.test(x);
  function svg(f, colors, shades, chosen) {
    const css = areasOf(f).map(a => { const t = shades(colors[a.id]); return `--${a.id}-s:${t[1].hex};--${a.id}-m:${t[2].hex};--${a.id}-h:${t[3].hex}`; }).join(";");
    return `<svg class="paint-fig" viewBox="24 -8 262 386" style="${css}" role="img" aria-label="${FIGURES[f].name} in your colors">${FIGURES[f].art.map(([a, t, d]) => a === "-" ? `<g fill="#15161a">${d}</g>` :
      `<g data-fig-area="${a}"${a === chosen ? ' class="is-chosen"' : ""} ${t === "l" ? `fill="none" stroke="var(--${a}-h)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"` : `fill="var(--${a}-${t})"${t === "m" ? ` stroke="#15161a" stroke-width="1.6" stroke-linejoin="round"` : ""}`}>${d}</g>`).join("")}</svg>`;
  }
  function mount(el, ctx) {
    const {esc} = ctx, scheme = () => ctx.scheme();
    let f = "knight", colors = {}, area = "", own = false, mixing = "", dress = [];
    try { const kept = JSON.parse(ctx.load(KEY)); if (FIGURES[kept?.f]) { f = kept.f; own = !!kept.own; if (Array.isArray(kept.dress)) dress = kept.dress.filter(x => typeof x?.[0] === "string" && isHex(x[1])).slice(0, 8).map(x => [x[0].slice(0, 80), x[1]]); for (const k of Object.keys(FIGURES)) { const c = kept.colors?.[k]; if (c && areasOf(k).every(a => isHex(c[a.id]))) colors[k] = Object.fromEntries(areasOf(k).map(a => [a.id, c[a.id]])); } } } catch { /* nothing kept: start from the scheme */ }
    const now = () => own && colors[f] || start(f, scheme());
    const keep = () => ctx.save(KEY, JSON.stringify({f, own, colors, dress}));
    const swatch = ([name, hex], at) => `<button type="button" data-fig-color="${hex}" data-key="${esc(at)}" title="${esc(name)}" aria-label="${esc(name)}" aria-pressed="${now()[area] === hex}" style="background:${hex}"></button>`;
    function draw(key) {
      const c = now(), list = areasOf(f), chosen = list.find(a => a.id === area) || list[0]; area = chosen.id;
      const groups = [["From the scheme you tried", dress], ["Your color scheme", scheme().flatMap(h => { const s = ctx.shades(h.hex); return [[h.name + ", shadow", s[1].hex], [h.name, h.hex], [h.name + ", highlight", s[3].hex]]; })], ["Wheel", ctx.HUES.map(h => [h.name, h.hex])], ["Neutrals and metals", PLAIN], ["Paints I added", ctx.shelf.paints().map(p => [`${p.name}, ${p.brand}`, p.hex])]];
      const nameOf = hex => groups.flatMap(g => g[1]).find(x => x[1] === hex)?.[0] || hex;
      el.innerHTML = `<div class="card paint-try"><div class="paint-stage">${svg(f, c, ctx.shades, area)}</div>
        <div><h3>Try your colors</h3><div class="paint-bar" role="group" aria-label="Figure">${Object.entries(FIGURES).map(([id, x]) => `<button type="button" class="paint-btn" data-fig="${id}" data-key="fig-${id}" aria-pressed="${id === f}">${x.name}</button>`).join("")}</div>
        <p class="note">Pick an area here or tap it on the figure, then choose a color. It starts from your scheme under Colors.</p>
        <ul class="paint-names paint-areas">${list.map(a => `<li><button type="button" data-fig-pick="${a.id}" data-key="area-${a.id}" aria-pressed="${a.id === area}"><i style="background:${c[a.id]}"></i><span><b>${a.name}</b><span class="src">${esc(nameOf(c[a.id]))}</span></span></button><button type="button" class="lnk" data-fig-mix="${a.id}" data-key="mix-${a.id}" aria-expanded="${mixing === a.id}" aria-label="How to mix ${a.name}">Mix</button></li>`).join("")}</ul>
        <h4>Color for ${chosen.name.toLowerCase()}</h4>${groups.filter(g => g[1].length).map(([t, items], n) => `<p class="src">${t}</p><div class="paint-swatches">${items.map((x, i) => swatch(x, `c${n}-${i}`)).join("")}</div>`).join("")}
        <div class="paint-bar"><label class="paint-any" for="paint-fig-any">Any color<input type="color" id="paint-fig-any" value="${c[area]}"></label><button type="button" class="paint-btn" data-fig-swap data-key="swap">Swap scheme colors</button>${own ? '<button type="button" class="paint-btn" data-fig-reset data-key="reset">Back to my scheme</button>' : ""}</div></div>
        ${mixing ? `<div class="paint-mix"><div class="paint-mix-top"><h3>Mix for ${FIGURES[f].areas[mixing][0].toLowerCase()}</h3><button type="button" class="lnk" data-fig-close>Close</button></div>${/^(metal)$/.test(mixing) ? '<p class="note">For a shiny finish use a metallic paint. This mix gives a flat color, for painted-metal effects.</p>' : ""}${ctx.ways({hex: c[mixing], name: `${FIGURES[f].name}: ${FIGURES[f].areas[mixing][0]}`})}</div>` : ""}</div>`;
      if (key) [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key)?.focus({preventScroll: true});
    }
    const set = (id, hex) => { colors[f] = {...now(), [id]: hex}; own = true; keep(); };
    el.addEventListener("click", e => {
      const g = e.target.closest("[data-fig-area]"); if (g) { area = g.dataset.figArea; draw("area-" + area); return; }
      const b = e.target.closest("button"), d = b?.dataset; if (!d) return;
      if (d.fig) { f = d.fig; mixing = ""; if (own && !colors[f]) own = false; keep(); }
      else if (d.figPick) area = d.figPick;
      else if (d.figColor) set(area, d.figColor);
      else if (d.figMix) mixing = mixing === d.figMix ? "" : d.figMix;
      else if (d.figClose !== undefined) { const back = "mix-" + mixing; mixing = ""; draw(back); return; }
      else if (d.figReset !== undefined) { own = false; colors = {}; dress = []; keep(); draw("swap"); return; }
      else if (d.figSwap !== undefined) { // the areas that take scheme colors pass them round
        const ids = areasOf(f).filter(a => typeof a.from === "number").map(a => a.id), c = now(), uniq = [...new Set(ids.map(i => c[i]))], turn = Object.fromEntries(uniq.map((h, i) => [h, uniq[(i + 1) % uniq.length]]));
        colors[f] = {...c, ...Object.fromEntries(ids.map(i => [i, turn[c[i]]]))}; own = true; keep();
      } else return;
      draw(d.key); if (d.figMix && mixing) el.querySelector(".paint-mix").scrollIntoView?.({block: "nearest"});
    });
    el.addEventListener("change", e => { if (e.target.id === "paint-fig-any") { set(area, e.target.value); draw(); el.querySelector("#paint-fig-any").focus({preventScroll: true}); } });
    draw();
    const here = () => el.contains(root.document.activeElement) ? root.document.activeElement.dataset.key : "";
    // Put on a whole scheme from elsewhere. make(start) returns the color of every area.
    const wear = (figure, make, names) => { f = figure; mixing = ""; area = ""; colors[f] = make(start(f, scheme())); own = true; dress = names; keep(); draw(); };
    return {wear, update: () => draw(here()), logged: () => { if (mixing) draw(here()); }};
  }
  const api = {FIGURES, KEY, areasOf, start, svg, mount};
  if (node) module.exports = api; else root.WHPaintFigure = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
