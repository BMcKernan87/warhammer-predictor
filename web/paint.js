/* Paint: color schemes on the painter's 12-hue wheel, opening on the triangle (triadic harmony),
 * with facts, shadows, highlights and named paints for each color. The wheel is the traditional red-yellow-blue one taught in art,
 * not the screen's red-green-blue one. Each color names a close Citadel (Base or Layer) and
 * Pro Acryl (main or Signature Series) paint, matched on published swatch values, not painted samples.
 * Exposes WHPaint. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix, Shelf = node ? require("./paint_shelf.js") : root.WHPaintShelf;
  const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const everything = {sets: Mix.OWN.map(o => o.id), added: []};
  // Clockwise from the top of the wheel, in painter's order.
  const HUES = [
    ["yellow", "Yellow", "#f5d327"], ["yellow-orange", "Yellow-orange", "#f2a71e"], ["orange", "Orange", "#ec7a1c"],
    ["red-orange", "Red-orange", "#dc4a22"], ["red", "Red", "#c01f2b"], ["red-violet", "Red-violet", "#8f2466"],
    ["violet", "Violet", "#5e2f8c"], ["blue-violet", "Blue-violet", "#3d3f9f"], ["blue", "Blue", "#1f5fb0"],
    ["blue-green", "Blue-green", "#138a8f"], ["green", "Green", "#2f8f46"], ["yellow-green", "Yellow-green", "#95b92e"]
  ].map(([id, name, hex]) => ({id, name, hex}));
  // [name, range or number, published swatch, how it leans when its hue is more than 12 degrees off (CIELAB)].
  const PAINTS = {
    "yellow": [["Yriel Yellow", "Layer", "#ffd900"], ["Golden Yellow", "006", "#c8a509"]],
    "yellow-orange": [["Averland Sunset", "Base", "#fbb81c"], ["Warm Yellow", "072", "#ca8f0b"]],
    "orange": [["Troll Slayer Orange", "Layer", "#f16c23"], ["Orange", "007", "#c14b0f"]],
    "red-orange": [["Jokaero Orange", "Base", "#ed3814"], ["Orange Red", "S31", "#b31214"]],
    "red": [["Evil Sunz Scarlet", "Layer", "#c01411"], ["Bold Pyrrole Red", "003", "#9c0e11"]],
    "red-violet": [["Pink Horror", "Layer", "#8e2757"], ["Magenta", "011", "#8d1d44", "redder"]],
    "violet": [["Xereus Purple", "Layer", "#47125a"], ["Plum", "070", "#5b215c", "redder"]],
    "blue-violet": [["Altdorf Guard Blue", "Layer", "#2d4696"], ["Ultramarine", "S35", "#12307a"]],
    "blue": [["Alaitoc Blue", "Layer", "#2f4f85"], ["Faded Ultramarine", "013", "#355a94"]],
    "blue-green": [["Temple Guard Blue", "Layer", "#239489", "greener"], ["Turquoise", "054", "#097082", "bluer"]],
    "green": [["Warpstone Glow", "Layer", "#0f702a"], ["Bright Green", "S33", "#0c7332"]],
    "yellow-green": [["Ogryn Camo", "Layer", "#96a648"], ["Bright Yellow Green", "039", "#668a12"]]
  };
  const BRANDS = ["Citadel", "Pro Acryl"];
  const paints = id => (PAINTS[id] || []).map(([name, code, hex, leans], n) => ({brand: BRANDS[n], name, code, hex: n ? Mix.lift(hex) : hex, leans: leans || ""}));
  // The paint below and above each main one: [shadow, highlight] for Citadel, then for Pro Acryl.
  // The fourth value is the lean when a step is more than 25 degrees in hue from its main paint.
  const STEPS = {
    "yellow": [[["Averland Sunset", "Base", "#fbb81c"], ["Dorn Yellow", "Layer", "#fff55a"]], [["Warm Yellow", "072", "#ca8f0b"], ["Pale Yellow", "060", "#ccbc80"]]],
    "yellow-orange": [[["Zamesi Desert", "Layer", "#d89d1b"], ["Yriel Yellow", "Layer", "#ffd900"]], [["Yellow Ochre", "038", "#9b6a1b"], ["Golden Yellow", "006", "#c8a509"]]],
    "orange": [[["Jokaero Orange", "Base", "#ed3814"], ["Fire Dragon Bright", "Layer", "#f4874e"]], [["Burnt Orange", "037", "#6c1a13"], ["Warm Yellow", "072", "#ca8f0b", "yellower"]]],
    "red-orange": [[["Mephiston Red", "Base", "#960c09"], ["Troll Slayer Orange", "Layer", "#f16c23"]], [["Burnt Red", "008", "#511111"], ["Orange", "007", "#c14b0f"]]],
    "red": [[["Mephiston Red", "Base", "#960c09"], ["Wild Rider Red", "Layer", "#e82e1b"]], [["Burnt Red", "008", "#511111"], ["Orange Red", "S31", "#b31214"]]],
    "red-violet": [[["Screamer Pink", "Base", "#7a0e44"], ["Emperor's Children", "Layer", "#b74073"]], [["Dark Magenta", "S10", "#530c10"], ["Pink", "071", "#bd6f7b"]]],
    "violet": [[["Phoenician Purple", "Base", "#440052"], ["Genestealer Purple", "Layer", "#7658a5"]], [["Royal Purple", "S03", "#241132"], ["Faded Plum", "063", "#6f5d83"]]],
    "blue-violet": [[["Kantor Blue", "Base", "#02134e"], ["Teclis Blue", "Layer", "#3877bf"]], [["Dark Blue", "034", "#0c0e19"], ["Faded Ultramarine", "013", "#355a94"]]],
    "blue": [[["Night Lords Blue", "Base", "#002b5c"], ["Hoeth Blue", "Layer", "#4c78af"]], [["Blue", "005", "#0b317b"], ["Sky Blue", "012", "#1070a7"]]],
    "blue-green": [[["Sotek Green", "Layer", "#0b6371", "bluer"], ["Baharroth Blue", "Layer", "#54bdca", "bluer"]], [["Dark Turquoise", "S34", "#0c4e64"], ["Bright Pale Green", "058", "#8aaa9a", "greener"]]],
    "green": [[["Caliban Green", "Base", "#003d15"], ["Moot Green", "Layer", "#3daf44"]], [["Green", "004", "#08541b"], ["Bright Yellow Green", "039", "#668a12", "yellower"]]],
    "yellow-green": [[["Elysian Green", "Layer", "#6b8c37"], ["Krieg Khaki", "Layer", "#bcbb7e"]], [["Yellow Green", "065", "#3f4717"], ["Pale Yellow", "060", "#ccbc80"]]]
  };
  const ROLES = ["Shadow", "Main", "Highlight"];
  // Both brands' sets for a color, each from dark to light.
  const sets = id => paints(id).map((main, n) => ({brand: main.brand, paints: [STEPS[id][n][0], null, STEPS[id][n][1]].map((p, i) =>
    ({role: ROLES[i], ...(p ? {name: p[0], code: p[1], hex: n ? Mix.lift(p[2]) : p[2], leans: p[3] || ""} : {name: main.name, code: main.code, hex: main.hex, leans: main.leans})}))}));
  const leanText = p => !p.leans ? "" : ` · a bit ${p.leans} than the ${p.role === "Main" ? "wheel" : "main paint"}`;
  // only: one role, for a scheme that gives each tone its own place.
  const paintsHtml = (id, owned, only) => `<div class="paint-sets">${sets(id).map(s => `<div><h4>${s.brand}</h4><ul class="paint-names">${s.paints.filter(p => !only || p.role === only).map(p =>
    `<li><button type="button" data-paint-mix="${id}|${s.brand}|${p.role}" aria-expanded="false"><i style="background:${p.hex}"></i><span><b>${p.name}</b><span class="src">${p.role} · ${p.code}${leanText(p)}${Mix.ownedIn(s.brand, p.name, owned) ? " · you own this" : ""}</span></span></button></li>`).join("")}</ul></div>`).join("")}</div>`;
  const KEY = "wh-paint-main-v1", SCHEME_KEY = "wh-paint-scheme-v1", START = "red";
  // Steps round the wheel from the main color, one step being 30 degrees.
  const SCHEMES = [
    {id: "mono", name: "One color", term: "Monochromatic", steps: [0], about: "One hue, from deep to pale. It always looks united, but nothing stands out by hue, so push your shadows darker and your highlights lighter than usual. A metal or a neutral helps break it up."},
    {id: "neighbors", name: "Neighbors", term: "Analogous", steps: [0, 1, 11], about: "The colors next door on each side. Calm and natural looking. Use light and dark to keep areas apart, since the hues are close."},
    {id: "opposite", name: "Opposite", term: "Complementary", steps: [0, 6], about: "The color straight across the wheel. It gives the strongest clash of hue, so a small amount on a lens, gem or weapon draws the eye."},
    {id: "split", name: "Split opposite", term: "Split-complementary", steps: [0, 5, 7], about: "The two colors either side of the opposite. It keeps most of the contrast, but is easier to balance than a straight opposite."},
    {id: "triangle", name: "Triangle", term: "Triad", steps: [0, 4, 8], about: "Three colors spaced evenly round the wheel. Bold but balanced: let the main color cover most of the model, and keep the other two for smaller areas and details."},
    {id: "square", name: "Square", term: "Tetradic", steps: [0, 3, 6, 9], about: "Four colors spaced evenly. The busiest scheme: pick one to lead and use the other three sparingly."}
  ];
  // Traditional mixing on this wheel: three primaries, three secondaries, six in between.
  const PRIMARY = ["yellow", "red", "blue"], SECONDARY = {orange: ["Yellow", "Red"], violet: ["Red", "Blue"], green: ["Blue", "Yellow"]};
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const mix = (hex, other, part) => "#" + rgb(hex).map((v, i) => Math.round(v + (rgb(other)[i] - v) * part).toString(16).padStart(2, "0")).join("");
  // Lightness from 0 (black) to 100 (white), the L of CIELAB.
  function lightness(hex) {
    const [r, g, b] = rgb(hex).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4), y = .2126 * r + .7152 * g + .0722 * b;
    return Math.round(y > .008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y);
  }
  // Screen mixes that show a direction from shadow to edge highlight; they are not paint recipes.
  const SHADES = [["Deep shadow", "#0b0d1a", .6], ["Shadow", "#0b0d1a", .3], ["Main", "#000000", 0], ["Highlight", "#fff6dc", .35], ["Edge", "#fff6dc", .65]];
  const shades = hex => SHADES.map(([name, other, part]) => ({name, hex: mix(hex, other, part)}));
  function facts(id) {
    const i = find(id); if (i < 0) return null;
    const h = HUES[i], near = [HUES[(i + 11) % 12], HUES[(i + 1) % 12]], opposite = HUES[(i + 6) % 12], L = lightness(h.hex);
    const kind = PRIMARY.includes(id) ? "Primary" : SECONDARY[id] ? "Secondary" : "In-between (tertiary)";
    const from = PRIMARY.includes(id) ? null : SECONDARY[id] || near.map(n => n.name);
    return {kind, from, near, opposite, lightness: L, tone: L >= 65 ? "light" : L >= 45 ? "medium" : "dark",
      warm: i <= 5, muted: mix(h.hex, opposite.hex, .35)};
  }
  const find = id => HUES.findIndex(h => h.id === id);
  // The main color, then the colors that go with it; null for a color or scheme that does not exist.
  function harmony(id, scheme) {
    const i = find(id), set = SCHEMES.find(x => x.id === scheme);
    if (i < 0 || !set) return null;
    // One hue has no partners, so its own deep and pale versions stand in for them.
    if (set.id === "mono") { const h = HUES[i], low = h.name.toLowerCase(); return [h, {id, name: "Deep " + low, hex: mix(h.hex, "#0b0d1a", .45), role: "Shadow"}, {id, name: "Pale " + low, hex: mix(h.hex, "#fff6dc", .5), role: "Highlight"}]; }
    return set.steps.map(step => HUES[(i + step) % 12]);
  }
  const triad = id => harmony(id, "triangle");
  // Point at radius r for a place on the wheel (0 is the top, one step is 30 degrees).
  function at(step, r) {
    const a = (step * 30 - 90) * Math.PI / 180;
    return [150 + r * Math.cos(a), 150 + r * Math.sin(a)].map(n => n.toFixed(2)).join(" ");
  }
  const wedge = (i, out, inn) => `M${at(i - .5, out)}A${out} ${out} 0 0 1 ${at(i + .5, out)}L${at(i + .5, inn)}A${inn} ${inn} 0 0 0 ${at(i - .5, inn)}Z`;
  // Outside in: highlight, the color itself, shadow.
  const RINGS = [[145, 126, 3], [126, 94, 2], [94, 76, 1]], R = 66;
  // A small wheel for each scheme: an arrow from the middle to every color it uses, turned to the main color.
  const spot = (step, r) => { const a = (step * 30 - 90) * Math.PI / 180; return [32 + r * Math.cos(a), 32 + r * Math.sin(a)].map(n => +n.toFixed(1)).join(" "); };
  const slices = HUES.map((h, i) => `<path d="M${spot(i - .5, 31)}A31 31 0 0 1 ${spot(i + .5, 31)}L${spot(i + .5, 23)}A23 23 0 0 0 ${spot(i - .5, 23)}Z" fill="${h.hex}"/>`).join("");
  const mini = x => `<svg class="paint-mini" viewBox="0 0 64 64" aria-hidden="true">${slices}<g class="paint-arrows">${x.steps.map(n => `<path d="M32 32L${spot(n, 17)}"/><path d="M${spot(n, 21.5)}L${spot(n - .33, 15.5)}L${spot(n + .33, 15.5)}Z"/>`).join("")}</g></svg>`;
  const strip = hex => `<ol class="paint-shades">${shades(hex).map(x => `<li><i style="background:${x.hex}"></i><span>${x.name}</span><code>${x.hex}</code></li>`).join("")}</ol>`;
  const hueButton = h => `<button type="button" class="lnk" data-paint-pick="${h.id}">${h.name}</button>`;
  const TABS = [["colors", "Colors"], ["armies", "Armies"], ["cards", "Card deck"], ["photo", "Match a photo"], ["recipes", "Recipes"], ["preview", "Preview"], ["batches", "Batches"], ["mine", "My paints"]];
  function html() {
    return `<div class="paint-tabs" role="tablist" aria-label="Paint tools">${TABS.map(([id, name], n) => `<button type="button" role="tab" id="paint-tab-${id}" aria-controls="paint-p-${id}" aria-selected="${!n}" tabindex="${n ? -1 : 0}" data-paint-tab="${id}">${name}</button>`).join("")}</div>
    <section id="paint-p-colors" role="tabpanel" aria-labelledby="paint-tab-colors"><div class="card paint-card">
      <svg class="paint-wheel" viewBox="0 0 300 300" aria-hidden="true">
        ${HUES.map((h, i) => { const tones = shades(h.hex); return RINGS.map(([out, inn, t]) => `<path d="${wedge(i, out, inn)}" fill="${tones[t].hex}" data-paint-pick="${h.id}"><title>${h.name}</title></path>`).join(""); }).join("")}
        <polygon class="paint-tri"/>
        <g class="paint-dots"></g>
      </svg>
      <div class="paint-side">
        <h3 id="paint-pick-h">Main color</h3>
        <div class="paint-picks" role="group" aria-labelledby="paint-pick-h">
          ${HUES.map(h => `<button type="button" data-paint-pick="${h.id}" aria-pressed="false"><i style="background:${h.hex}"></i>${h.name}</button>`).join("")}
        </div>
        <h3 id="paint-scheme-h">Color scheme</h3>
        <div class="paint-schemes" role="group" aria-labelledby="paint-scheme-h">
          ${SCHEMES.map(x => `<button type="button" data-paint-scheme="${x.id}" aria-pressed="false">${mini(x)}<span><b>${x.name}</b><span class="src">${x.term}</span></span></button>`).join("")}
        </div>
        <p class="note paint-about"></p>
      </div>
      <div class="paint-out" aria-live="polite"></div>
    </div>
    <div class="card paint-facts"></div>
    <p class="note">This is the painter's wheel, built on red, yellow and blue. Its outer ring shows a highlight of each color and its inner ring a shadow. Shadows, highlights and muted tones are mixed on screen to show a direction. They are not paint recipes.</p>
    <p class="note">Tap any paint to see how to get near it with paints you own. Each color has a set from each brand: a shadow, a main paint and a highlight. The main paint is a close match to the wheel, and the other two are a darker and a lighter paint on either side of it. They were picked by published color values, not by painted samples, so check them on a model or a swatch first. The Pro Acryl color chart was recorded dark, with its white showing as grey, so its swatches are brightened here to match. Citadel matches are Base or Layer paints; Pro Acryl numbers starting with S are Signature Series.</p></section>
    ${["armies", "cards", "photo", "recipes", "preview", "batches"].map(id => `<section id="paint-p-${id}" role="tabpanel" aria-labelledby="paint-tab-${id}" hidden></section>`).join("")}
    <section id="paint-p-mine" role="tabpanel" aria-labelledby="paint-tab-mine" hidden><div class="card paint-shelf" id="paint-shelf"><h3 tabindex="-1">My paints</h3><p class="note paint-shelf-note">Mixes use only what is here, and update as you add paints.</p><div class="paint-stock"></div><h4>Add a paint</h4>${formHtml()}<p class="src paint-saved"></p></div><div id="paint-buy"></div></section>`;
  }
  function factsHtml(h) {
    const f = facts(h.id);
    return `<h3>About ${h.name.toLowerCase()}</h3>
      <dl>
        <div><dt>Type</dt><dd>${f.kind}</dd></div>
        <div><dt>Mixed from</dt><dd>${f.from ? f.from.join(" + ") : "Nothing: the others are mixed from it"}</dd></div>
        <div><dt>Temperature</dt><dd>${f.warm ? "Warm" : "Cool"}</dd></div>
        <div><dt>Lightness</dt><dd>${f.lightness} of 100, ${f.tone}</dd></div>
        <div><dt>Opposite</dt><dd>${hueButton(f.opposite)}</dd></div>
        <div><dt>Neighbors</dt><dd>${f.near.map(hueButton).join(" and ")}</dd></div>
        <div><dt>Muted</dt><dd><i style="background:${f.muted}"></i>A little ${f.opposite.name.toLowerCase()} dulls it</dd></div>
        <div><dt>Screen code</dt><dd><code>${h.hex}</code></dd></div>
      </dl>
      <h3>From shadow to highlight, on screen</h3>${strip(h.hex)}`;
  }
  // Mixing: how to get near one suggested paint with the sets marked as owned.
  const parts = n => n + (n === 1 ? " part" : " parts");
  const cameOut = r => r.drift.length ? `The estimate comes out ${r.drift.join(" and ")}.` : "";
  const RESULT = {worked: "Worked", dark: "Too dark", light: "Too light", dull: "Too dull", vivid: "Too bright"};
  const partsHtml = list => `<ul class="paint-names">${list.map(x => `<li><i style="background:${x.hex}"></i><span><b>${list.length > 1 ? parts(x.parts) + " " : ""}${esc(x.name)}</b><span class="src">${esc(x.from)}</span></span></li>`).join("")}</ul>`;
  const versus = (hex, name, back, label) => `<div class="paint-vs"><div><i style="background:${hex}"></i><span class="src">${esc(name)}</span></div><div><i style="background:${back}"></i><span class="src">${label}</span></div></div>`;
  // The ways to reach one color: a recipe of the person's own that worked, a mix, and a single coat of a Contrast-type paint.
  function waysHtml(p, owned, recipes = [], own = "") {
    const near = recipes.filter(x => x.result === "worked").map(x => ({x, d: Mix.difference(Mix.toLab(Mix.toLinear(x.hex)), Mix.toLab(Mix.toLinear(p.hex)))})).filter(o => o.d <= 2).sort((a, b) => a.d - b.d)[0]?.x;
    const r = own ? null : Mix.recipe(p.hex, owned), c = Mix.contrast(p.hex, owned), attr = `data-paint-save="${p.hex}|${esc(p.name)}"`;
    const mine = !near ? "" : `<div class="paint-tested"><h4>Your recipe · worked</h4><p class="src">Saved as ${esc(near.name)}</p>${partsHtml(near.parts)}${near.note ? `<p class="note">${esc(near.note)}</p>` : ""}</div>`;
    const mix = !r ? "" : `<div><h4>${r.parts.length > 1 ? "Mix it" : "Use what you have"} · ${r.match.toLowerCase()}</h4>${versus(p.hex, p.name, r.hex, "Estimated result")}
        ${partsHtml(r.parts)}
        <p class="note">${r.parts.length > 1 ? `Start with the ${esc(r.parts[0].name)} and add the rest a little at a time.` : "Use it straight from the bottle."} ${cameOut(r)}</p>
        <button type="button" class="paint-btn" ${attr}>Save this recipe</button> <span class="src" role="status"></span></div>`;
    const wash = !c ? "" : `<div><h4>Or use one coat · ${c.match.toLowerCase()}</h4>${versus(p.hex, p.name, `linear-gradient(90deg,${c.pool},${c.hex})`, "Recesses to raised areas")}
        <ul class="paint-names"><li><i style="background:${c.hex}"></i><span><b>${esc(c.name)}</b><span class="src">${esc(c.from)}</span></span></li></ul>
        <p class="note">One coat over a white undercoat. It pools darker in the recesses, so it won't dry to one flat color. ${cameOut(c)}</p></div>`;
    if (!mine && !mix && !wash) return own ? "" : "<p>Nothing you own is near this color yet. Add paints under My paints to see a mix.</p>";
    return `<div class="paint-ways">${mine}${mix}${wash}</div><p class="note">These are estimates worked out from color values, not tested mixes. Even published lists disagree on what color a paint is, often by as much as the step from close to near, so treat the rating as a guide. Real paints also vary in strength: mix a small amount and let a swatch dry before you use it. Paint often dries a little darker.</p>`;
  }
  function mixHtml(key, owned = everything, recipes = []) {
    const [id, brand, role] = key.split("|"), p = PAINTS[id] && sets(id).find(s => s.brand === brand)?.paints.find(x => x.role === role); if (!p) return "";
    const own = Mix.ownedIn(brand, p.name, owned);
    return `<div class="paint-mix" role="region" aria-labelledby="paint-mix-h">
      <div class="paint-mix-top"><h3 id="paint-mix-h" tabindex="-1">Make ${p.name}</h3><button type="button" class="lnk" data-paint-close>Close</button></div>
      <p class="paint-have">${own ? `<b>You already have it.</b> ${p.name} is in ${/^your/.test(own) ? own : "your " + own}.` : `Worked out from <a class="lnk" href="#paint" data-paint-shelf>my paints</a>. Bought this one? <button type="button" class="paint-btn" data-paint-bought="${esc(key)}">I own ${p.name} now</button>`}</p>
      ${waysHtml(p, owned, recipes, own)}
    </div>`;
  }
  // Paints whose color is already known here, so adding one fills in its swatch.
  const BRAND_HINTS = ["Citadel", "Pro Acryl", "Vallejo", "Army Painter", "AK Interactive", "Two Thin Coats", "Scale75", "Reaper", "P3", "Kimera"];
  function known() {
    const out = new Map(), put = (brand, name, hex, kind = "paint") => { const id = Shelf.idOf(brand, name); if (!out.has(id)) out.set(id, {brand, name, hex, kind}); };
    for (const h of HUES) for (const s of sets(h.id)) for (const p of s.paints) put(s.brand, p.name, p.hex);
    for (const s of Mix.SETS) for (const [name, hex] of s.paints) put("Pro Acryl", name, Mix.lift(hex));
    for (const [name, , hex] of Mix.CONTRAST) put("Citadel", name, hex, "wash");
    return out;
  }
  const KIND = {wash: " · contrast or wash", metal: " · metallic, not used in mixes"};
  function shelfHtml(owned) {
    return `<div class="paint-own" role="group" aria-label="Sets I own"><span class="src">Sets I own</span>${Mix.OWN.map(o => `<button type="button" class="paint-btn" data-paint-own="${o.id}" aria-pressed="${owned.sets.includes(o.id)}">${o.name}</button>`).join("")}</div>
      ${owned.added.length ? `<ul class="paint-names paint-added">${owned.added.map(p => `<li><i style="background:${p.hex}"></i><span><b>${esc(p.name)}</b><span class="src">${esc(p.brand)}${KIND[p.kind] || ""}</span></span><button type="button" class="lnk" data-paint-remove="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">Remove</button></li>`).join("")}</ul>` : '<p class="src">No single paints added yet.</p>'}`;
  }
  // The search list (web/paint_catalog.json) is only fetched once someone uses the search box.
  const plain = s => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "");
  const SHOWN = 25;
  function search(list, query) {
    const words = plain(query).split(/\s+/).filter(Boolean); if (!words.length) return [];
    const rank = p => { const n = plain(p.name), q = words.join(" "); return n === q || plain(p.number || "") === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 3; };
    return list.filter(p => { p.find ||= plain(`${p.brand} ${p.name} ${p.number || ""}`); return words.every(w => p.find.includes(w)); })
      .map(p => [rank(p), p]).sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length || a[1].brand.localeCompare(b[1].brand)).map(x => x[1]);
  }
  const foundHtml = (found, owned) => found.slice(0, SHOWN).map(p => `<li tabindex="-1" data-paint-found="${Shelf.idOf(p.brand, p.name)}"><i style="background:${p.hex}"></i><span><b>${esc(p.name)}</b><span class="src">${esc(p.brand)}${p.number ? " · " + esc(p.number) : ""}${KIND[p.kind] || ""}</span></span>${Mix.ownedIn(p.brand, p.name, owned) ? '<span class="src">You own this</span>' : `<button type="button" class="paint-btn" data-paint-add="${Shelf.idOf(p.brand, p.name)}" aria-label="Add ${esc(p.name)}, ${esc(p.brand)}">Add</button>`}</li>`).join("");
  const formHtml = () => `<label for="paint-find">Search over 8,000 paints<input type="search" id="paint-find" maxlength="60" autocomplete="off" placeholder="Name or number, any brand"></label>
    <p class="src" id="paint-find-msg" role="status"></p><ul class="paint-names paint-added paint-found"></ul>
    <details class="paint-hand"><summary>Not in the list? Add it by hand</summary><form class="paint-add" autocomplete="off">
      <label for="paint-brand">Brand<input id="paint-brand" list="paint-brands" maxlength="60" required placeholder="Any brand"></label>
      <label for="paint-name">Paint name<input id="paint-name" list="paint-known" maxlength="80" required></label>
      <label for="paint-kind">Type<select id="paint-kind"><option value="paint">Regular paint</option><option value="wash">Contrast, speed paint or wash</option><option value="metal">Metallic</option></select></label>
      <label for="paint-hex">Color code<span class="paint-color"><input type="color" id="paint-color" aria-label="Pick the color" value="#808080"><input id="paint-hex" maxlength="7" required placeholder="#1f5fb0" spellcheck="false"></span></label>
      <button type="submit" class="paint-btn">Add paint</button>
      <datalist id="paint-brands">${BRAND_HINTS.map(b => `<option value="${b}">`).join("")}</datalist><datalist id="paint-known"></datalist>
    </form>
    <p class="note" id="paint-add-msg" role="status">Pick the color to match the bottle, or paste the code from the maker's page. The closer the color, the better the mixes.</p></details>
    <p class="src">Colors in the search come from the open <a class="lnk" href="https://github.com/Arcturus5404/miniature-paints" target="_blank" rel="noopener">miniature-paints</a> list by Rick Fleuren. Sprays, primers, mediums, lacquers and enamels are left out.</p>`;
  function render(host, id, scheme = "triangle", owned = everything) {
    const set = harmony(id, scheme); if (!set) return false;
    if (!host.querySelector(".paint-card")) host.innerHTML = html();
    const places = set.map(h => find(h.id)), reach = set.map((h, n) => scheme === "mono" ? [R, 20, 43][n] : R), out = host.querySelector(".paint-out");
    host.querySelector(".paint-tri").setAttribute("points", [...places].sort((a, b) => a - b).map((p, n) => at(p, reach[n])).join(" "));
    for (const g of host.querySelectorAll(".paint-arrows")) g.setAttribute("transform", `rotate(${places[0] * 30} 32 32)`);
    host.querySelector(".paint-dots").innerHTML = set.map((h, n) => { const [x, y] = at(places[n], reach[n]).split(" "); return `<circle cx="${x}" cy="${y}" r="${n ? 9 : 13}" fill="${h.hex}"/>`; }).join("");
    for (const b of host.querySelectorAll(".paint-picks button")) b.setAttribute("aria-pressed", String(b.dataset.paintPick === id));
    for (const b of host.querySelectorAll("[data-paint-scheme]")) b.setAttribute("aria-pressed", String(b.dataset.paintScheme === scheme));
    host.querySelector(".paint-about").textContent = SCHEMES.find(x => x.id === scheme).about;
    out.style.setProperty("--n", set.length);
    out.innerHTML = set.map((h, n) =>
      `<div class="paint-chip${n ? "" : " paint-main"}"><div class="paint-tones">${shades(h.hex).map(x => `<i style="background:${x.hex}"></i>`).join("")}</div><div><span class="src">${n ? h.role ? "Same color, " + (n === 1 ? "darker" : "lighter") : "Supporting color" : "Main color"}</span><b>${h.name}</b></div>${paintsHtml(h.id, owned, scheme === "mono" ? h.role || "Main" : "")}</div>`).join("");
    host.querySelector(".paint-facts").innerHTML = factsHtml(set[0]);
    host.querySelector(".paint-stock").innerHTML = shelfHtml(owned);
    return true;
  }
  function init() {
    const host = root.document?.getElementById("paint-host"); if (!host) return;
    const load = key => { try { return root.localStorage.getItem(key); } catch { return null; } }; // storage off: open on the defaults
    const save = (key, v) => { try { root.localStorage.setItem(key, v); } catch { /* the choice lasts until the page closes */ } };
    let id = load(KEY), scheme = load(SCHEME_KEY);
    if (!harmony(id, "triangle")) id = START;
    if (!harmony(id, scheme)) scheme = "triangle";
    let store = null; try { store = root.localStorage; } catch { /* storage off: the shelf lasts until the page closes */ }
    const shelf = Shelf.create(Mix.OWN.map(o => o.id), store), catalog = known(), $ = q => host.querySelector(q);
    const log = root.WHPaintLog.create(store), tools = [];
    // The tools on the other tabs share this: the shelf, the log, the full paint list and the current scheme.
    const ctx = {host, shelf, log, esc, RESULT, HUES, shades, waysHtml, partsHtml, versus, catalog, load, save, loadList: () => loadList(), scheme: () => harmony(id, scheme), show: (tab, focus) => show(tab, focus),
      ways: p => waysHtml(p, shelf.owned(), log.list("recipe"), p.brand ? Mix.ownedIn(p.brand, p.name, shelf.owned()) : "")};
    function show(tab, focus) {
      for (const b of host.querySelectorAll("[data-paint-tab]")) { const on = b.dataset.paintTab === tab; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus({preventScroll: true}); $("#paint-p-" + b.dataset.paintTab).hidden = !on; }
      tools.forEach(t => t.shown?.(tab));
    }
    let open = null;
    const button = () => $(`[data-paint-mix="${open}"]`);
    const showMix = () => {
      $(".paint-mix")?.remove();
      host.querySelectorAll("[data-paint-mix]").forEach(b => b.setAttribute("aria-expanded", String(b.dataset.paintMix === open)));
      if (open) button().closest(".paint-chip").insertAdjacentHTML("afterend", mixHtml(open, shelf.owned(), log.list("recipe")));
    };
    // The shelf changed: redraw the paints, the stock and any open mix, and leave the form as it is.
    const update = () => { render(host, id, scheme, shelf.owned()); showMix(); $(".paint-saved").textContent = shelf.status(); tools.forEach(t => t.update?.()); };
    const say = t => { $("#paint-add-msg").textContent = t; };
    update();
    shelf.onChange(update);
    for (const [name, at] of [["WHPaintArmies", "#paint-p-armies"], ["WHPaintCards", "#paint-p-cards"], ["WHPaintPhoto", "#paint-p-photo"], ["WHPaintRecipes", "#paint-p-recipes"], ["WHPaintFigure", "#paint-p-preview"], ["WHPaintBatch", "#paint-p-batches"], ["WHPaintBuy", "#paint-buy"]]) if (root[name]) tools.push(root[name].mount($(at), ctx) || {});
    ctx.tryOn = (...a) => { tools.find(t => t.wear)?.wear(...a); show("preview", true); $("#paint-p-preview").scrollIntoView?.({block: "nearest"}); };
    log.onChange(() => tools.forEach(t => t.logged?.()));
    if (root.claude?.use) { const use = n => Promise.resolve().then(() => root.claude.use(n)).catch(() => null); const db = use("db"), user = use("user"); shelf.connect(db, user); log.connect(db, user); }
    const typed = () => catalog.get(Shelf.idOf($("#paint-brand").value, $("#paint-name").value));
    // Paints this page already has win over the list, so a paint has one color everywhere.
    let loading = null;
    const loadList = () => loading ||= Promise.resolve().then(() => root.fetch("paint_catalog.json")).then(r => { if (r.ok === false) throw Error("HTTP " + r.status); return r.json(); }).then(d => {
      for (const [name, number, hex, at] of d.paints) { const [brand, kind] = d.ranges[at], key = Shelf.idOf(brand, name), old = catalog.get(key); if (old) old.number ||= number; else catalog.set(key, {brand, name, number, hex, kind}); }
      return true;
    }).catch(() => { loading = null; return false; });
    const showFound = async () => {
      const box = $("#paint-find"), msg = $("#paint-find-msg"), out = $(".paint-found");
      if (box.value.trim().length < 2) { msg.textContent = ""; out.innerHTML = ""; return; }
      if (!loading) msg.textContent = "Loading the paint list…";
      const ok = await loadList(), found = search([...catalog.values()], box.value);
      if (box.value.trim().length < 2) return;
      msg.textContent = (ok ? "" : "The full list could not be loaded, so only the page's own paints are searched. ") + (!found.length ? "No paint found. Try fewer words, or add it by hand below." : found.length > SHOWN ? `Showing ${SHOWN} of ${found.length}. Type more to narrow it.` : `${found.length} found.`);
      out.innerHTML = foundHtml(found, shelf.owned());
    };
    host.addEventListener("focusin", e => { if (e.target.id === "paint-find") loadList(); });
    host.addEventListener("input", e => {
      if (e.target.id === "paint-find") return void showFound();
      const hex = $("#paint-hex"), pick = $("#paint-color");
      if (e.target === pick) hex.value = pick.value;
      else if (e.target === hex) { const v = hex.value.trim().replace(/^#?/, "#"); if (/^#[0-9a-f]{6}$/i.test(v)) pick.value = v.toLowerCase(); }
      else if (e.target.id === "paint-brand" || e.target.id === "paint-name") {
        if (e.target.id === "paint-brand") { const want = Shelf.idOf(e.target.value, "x"); $("#paint-known").innerHTML = [...catalog.values()].filter(p => Shelf.idOf(p.brand, "x") === want).map(p => `<option value="${esc(p.name)}">`).join(""); }
        const p = typed(); if (p) { hex.value = pick.value = p.hex; $("#paint-kind").value = p.kind; }
      }
    });
    host.addEventListener("submit", e => {
      if (!e.target.matches(".paint-add")) return;
      e.preventDefault();
      const brand = $("#paint-brand").value, name = $("#paint-name").value, owned = Mix.ownedIn(brand, name, {...shelf.owned(), added: []});
      if (owned) return say(`${name.trim()} is already in your ${owned}.`);
      const row = shelf.add({brand, name, kind: $("#paint-kind").value, hex: $("#paint-hex").value.trim().replace(/^#?/, "#")});
      if (!row) return say(shelf.paints().length >= Shelf.MAX ? `The shelf holds ${Shelf.MAX} added paints. Remove one first.` : "Give a brand, a name and a six-digit color code such as #1f5fb0.");
      update(); say(`Added ${row.name}. The mixes now use it.`); $("#paint-name").value = $("#paint-hex").value = ""; $("#paint-name").focus();
    });
    // Arrow keys move along the tabs, as in any tab list.
    host.addEventListener("keydown", e => {
      const at = TABS.findIndex(t => t[0] === e.target.dataset?.paintTab), step = {ArrowRight: 1, ArrowLeft: -1}[e.key];
      if (at >= 0 && step) { e.preventDefault(); show(TABS[(at + step + TABS.length) % TABS.length][0], true); }
    });
    host.addEventListener("click", e => {
      const m = e.target.closest?.("[data-paint-mix],[data-paint-own],[data-paint-close],[data-paint-remove],[data-paint-bought],[data-paint-add],[data-paint-shelf],[data-paint-save],[data-paint-tab]");
      if (m) {
        const d = m.dataset;
        if (d.paintTab) show(d.paintTab);
        else if (d.paintSave) {
          const cut = d.paintSave.indexOf("|"), hex = d.paintSave.slice(0, cut), name = d.paintSave.slice(cut + 1), r = Mix.recipe(hex, shelf.owned()), saved = r && log.add("recipe", {name, hex, parts: r.parts});
          m.nextElementSibling.textContent = saved ? "Saved under Recipes." : `Could not save. Recipes holds ${root.WHPaintLog.MAX}.`; if (saved) { m.disabled = true; tools.forEach(t => t.logged?.()); }
        }
        else if (d.paintShelf !== undefined) { e.preventDefault(); show("mine"); $("#paint-shelf").scrollIntoView?.({block: "start"}); $("#paint-shelf h3").focus({preventScroll: true}); }
        else if (d.paintOwn) { shelf.toggle(d.paintOwn); update(); $(`[data-paint-own="${d.paintOwn}"]`).focus({preventScroll: true}); }
        else if (d.paintAdd) {
          const p = catalog.get(d.paintAdd), row = shelf.add(p);
          if (!row) { $("#paint-find-msg").textContent = `The shelf holds ${Shelf.MAX} added paints. Remove one first.`; return; }
          update(); $(".paint-found").innerHTML = foundHtml(search([...catalog.values()], $("#paint-find").value), shelf.owned());
          $("#paint-find-msg").textContent = `Added ${row.name}. ${row.kind === "metal" ? "Metallics are kept on the shelf but not used in mixes." : "The mixes now use it."}`;
          $(`[data-paint-found="${d.paintAdd}"]`)?.focus({preventScroll: true});
        }
        else if (d.paintRemove) { shelf.remove(d.paintRemove); update(); showFound(); $("#paint-shelf h3").focus({preventScroll: true}); }
        else if (d.paintBought) {
          const [hue, brand, role] = d.paintBought.split("|"), p = sets(hue).find(x => x.brand === brand).paints.find(x => x.role === role);
          shelf.add({brand, name: p.name, hex: p.hex}); update(); $("#paint-mix-h").focus({preventScroll: true});
        } else if (d.paintMix && d.paintMix !== open) {
          open = d.paintMix; showMix(); $("#paint-mix-h").focus({preventScroll: true}); $(".paint-mix").scrollIntoView?.({block: "nearest"});
        } else { const back = button(); open = null; showMix(); back?.focus(); }
        return;
      }
      const b = e.target.closest?.("[data-paint-pick],[data-paint-scheme]"); if (!b) return;
      open = null;
      const linked = b.closest(".paint-facts");
      if (b.dataset.paintPick) save(KEY, id = b.dataset.paintPick); else save(SCHEME_KEY, scheme = b.dataset.paintScheme);
      update();
      if (linked) host.querySelector(`.paint-picks [data-paint-pick="${id}"]`).focus(); // the link that was pressed is gone
    });
  }
  const api = {HUES, KEY, SCHEME_KEY, SCHEMES, PAINTS, STEPS, sets, triad, harmony, paints, mixHtml, search, shades, facts, lightness, render, init};
  if (node) module.exports = api;
  else {
    root.WHPaint = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
