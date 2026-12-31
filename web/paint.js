/* Paint: color schemes on the painter's 12-hue wheel, opening on the triangle (triadic harmony),
 * with facts, shadows, highlights and named paints for each color. The wheel is the traditional red-yellow-blue one taught in art,
 * not the screen's red-green-blue one. Each color names a close Citadel (Base or Layer) and
 * Pro Acryl (main or Signature Series) paint, matched on published swatch values, not painted samples.
 * Exposes WHPaint. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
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
  const paints = id => (PAINTS[id] || []).map(([name, code, hex, leans], n) => ({brand: BRANDS[n], name, code, hex, leans: leans || ""}));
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
    ({role: ROLES[i], ...(p ? {name: p[0], code: p[1], hex: p[2], leans: p[3] || ""} : {name: main.name, code: main.code, hex: main.hex, leans: main.leans})}))}));
  const leanText = p => !p.leans ? "" : ` · a bit ${p.leans} than the ${p.role === "Main" ? "wheel" : "main paint"}`;
  const paintsHtml = id => `<div class="paint-sets">${sets(id).map(s => `<div><h4>${s.brand}</h4><ul class="paint-names">${s.paints.map(p =>
    `<li><i style="background:${p.hex}"></i><div><b>${p.name}</b><span class="src">${p.role} · ${p.code}${leanText(p)}</span></div></li>`).join("")}</ul></div>`).join("")}</div>`;
  const KEY = "wh-paint-main-v1", SCHEME_KEY = "wh-paint-scheme-v1", START = "red";
  // Steps round the wheel from the main color, one step being 30 degrees.
  const SCHEMES = [
    {id: "triangle", name: "Triangle", steps: [0, 4, 8], about: "Three colors spaced evenly round the wheel. Bold but balanced: let the main color cover most of the model, and keep the other two for smaller areas and details."},
    {id: "opposite", name: "Opposite", steps: [0, 6], about: "The color straight across the wheel. It gives the strongest clash of hue, so a small amount on a lens, gem or weapon draws the eye."},
    {id: "split", name: "Split opposite", steps: [0, 5, 7], about: "The two colors either side of the opposite. It keeps most of the contrast, but is easier to balance than a straight opposite."},
    {id: "neighbors", name: "Neighbors", steps: [0, 1, 11], about: "The colors next door on each side. Calm and natural looking. Use light and dark to keep areas apart, since the hues are close."},
    {id: "square", name: "Square", steps: [0, 3, 6, 9], about: "Four colors spaced evenly. The busiest scheme: pick one to lead and use the other three sparingly."}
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
    return i < 0 || !set ? null : set.steps.map(step => HUES[(i + step) % 12]);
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
  const strip = hex => `<ol class="paint-shades">${shades(hex).map(x => `<li><i style="background:${x.hex}"></i><span>${x.name}</span><code>${x.hex}</code></li>`).join("")}</ol>`;
  const hueButton = h => `<button type="button" class="lnk" data-paint-pick="${h.id}">${h.name}</button>`;
  function html() {
    return `<div class="card paint-card">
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
          ${SCHEMES.map(x => `<button type="button" data-paint-scheme="${x.id}" aria-pressed="false">${x.name}</button>`).join("")}
        </div>
        <p class="note paint-about"></p>
      </div>
      <div class="paint-out" aria-live="polite"></div>
    </div>
    <div class="card paint-facts"></div>
    <p class="note">This is the painter's wheel, built on red, yellow and blue. Its outer ring shows a highlight of each color and its inner ring a shadow. Shadows, highlights and muted tones are mixed on screen to show a direction. They are not paint recipes.</p>
    <p class="note">Each color has a set from each brand: a shadow, a main paint and a highlight. The main paint is a close match to the wheel, and the other two are a darker and a lighter paint on either side of it. They were picked by published color values, not by painted samples, so check them on a model or a swatch first. The Pro Acryl swatches look darker partly because of how they were recorded. Citadel matches are Base or Layer paints; Pro Acryl numbers starting with S are Signature Series.</p>`;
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
  function render(host, id, scheme = "triangle") {
    const set = harmony(id, scheme); if (!set) return false;
    if (!host.querySelector(".paint-card")) host.innerHTML = html();
    const places = set.map(h => find(h.id)), out = host.querySelector(".paint-out");
    host.querySelector(".paint-tri").setAttribute("points", [...places].sort((a, b) => a - b).map(p => at(p, R)).join(" "));
    host.querySelector(".paint-dots").innerHTML = set.map((h, n) => { const [x, y] = at(places[n], R).split(" "); return `<circle cx="${x}" cy="${y}" r="${n ? 9 : 13}" fill="${h.hex}"/>`; }).join("");
    for (const b of host.querySelectorAll(".paint-picks button")) b.setAttribute("aria-pressed", String(b.dataset.paintPick === id));
    for (const b of host.querySelectorAll("[data-paint-scheme]")) b.setAttribute("aria-pressed", String(b.dataset.paintScheme === scheme));
    host.querySelector(".paint-about").textContent = SCHEMES.find(x => x.id === scheme).about;
    out.style.setProperty("--n", set.length);
    out.innerHTML = set.map((h, n) =>
      `<div class="paint-chip${n ? "" : " paint-main"}"><div class="paint-tones">${shades(h.hex).map(x => `<i style="background:${x.hex}"></i>`).join("")}</div><div><span class="src">${n ? "Supporting color" : "Main color"}</span><b>${h.name}</b></div>${paintsHtml(h.id)}</div>`).join("");
    host.querySelector(".paint-facts").innerHTML = factsHtml(set[0]);
    return true;
  }
  function init() {
    const host = root.document?.getElementById("paint-host"); if (!host) return;
    const load = key => { try { return root.localStorage.getItem(key); } catch { return null; } }; // storage off: open on the defaults
    const save = (key, v) => { try { root.localStorage.setItem(key, v); } catch { /* the choice lasts until the page closes */ } };
    let id = load(KEY), scheme = load(SCHEME_KEY);
    if (!harmony(id, "triangle")) id = START;
    if (!harmony(id, scheme)) scheme = "triangle";
    render(host, id, scheme);
    host.addEventListener("click", e => {
      const b = e.target.closest?.("[data-paint-pick],[data-paint-scheme]"); if (!b) return;
      const linked = b.closest(".paint-facts");
      if (b.dataset.paintPick) save(KEY, id = b.dataset.paintPick); else save(SCHEME_KEY, scheme = b.dataset.paintScheme);
      render(host, id, scheme);
      if (linked) host.querySelector(`.paint-picks [data-paint-pick="${id}"]`).focus(); // the link that was pressed is gone
    });
  }
  const api = {HUES, KEY, SCHEME_KEY, SCHEMES, PAINTS, STEPS, sets, triad, harmony, paints, shades, facts, lightness, render, init};
  if (node) module.exports = api;
  else {
    root.WHPaint = api;
    if (root.document?.readyState === "loading") root.document.addEventListener("DOMContentLoaded", init); else init();
  }
})(typeof globalThis !== "undefined" ? globalThis : this);
