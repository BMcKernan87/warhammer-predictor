/* Paint mixes: how to get near a suggested paint with the paints already on the desk.
 * Searches mixes of one to three owned Pro Acryl paints and the closest owned Contrast paint.
 * The blend is the Kubelka-Munk mixing rule on the red, green and blue of published swatches, so it
 * is an estimate: real pigments differ in strength. Nothing here was checked against painted mixes.
 * Exposes WHPaintMix. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const SETS = [
    {id: "base", name: "Pro Acryl Base Set", short: "Base Set", paints: [
      ["Bold Titanium White", "#cbcbcb"], ["Coal Black", "#0f0f0f"], ["Bold Pyrrole Red", "#9c0e11"], ["Green", "#08541b"], ["Blue", "#0b317b"], ["Golden Yellow", "#c8a509"],
      ["Orange", "#c14b0f"], ["Burnt Red", "#511111"], ["Mahogany", "#1d0e0e"], ["Purple", "#4f224d"], ["Magenta", "#8d1d44"], ["Sky Blue", "#1070a7"],
      ["Faded Ultramarine", "#355a94"], ["Dark Grey Blue", "#0d1231"], ["Bright Warm Grey", "#99a18e"], ["Dark Warm Grey", "#1f2024"], ["Golden Brown", "#a37d3f"], ["Light Umber", "#40281c"],
      ["Dark Umber", "#241412"], ["Camo Green", "#24311d"], ["Jade", "#093333"], ["Bright Ivory", "#c7c3ae"], ["Ivory", "#b3a999"], ["Tan Flesh", "#ad8474"]]},
    {id: "vince", name: "Vince Venturella set", short: "Vince Venturella set", paints: [
      ["Dark Jade", "#10181e"], ["Payne's Grey", "#202c3a"], ["Royal Purple", "#241132"], ["White Blue", "#91b4b8"], ["Beige Red", "#7e544b"], ["Dark Yellow Green", "#272b12"]]}
  ];
  // Citadel Contrast: how each looks where it pools, then where it runs thin on a raised area.
  const CONTRAST = [
    ["Aeldari Emerald", "#005959", "#008973"], ["Aethermatic Blue", "#006d83", "#82bcc8"], ["Aggaros Dunes", "#554c36", "#d0bf6d"], ["Akhelian Green", "#004354", "#007b9b"],
    ["Apothecary White", "#8fadc8", "#f6fbff"], ["Asurmen Blue", "#00325f", "#0083ca"], ["Baal Red", "#c01823", "#d51c29"], ["Bad Moon Yellow", "#fbad18", "#ffe100"],
    ["Basilicanum Grey", "#000000", "#989897"], ["Black Legion", "#000000", "#434345"], ["Black Templar", "#000000", "#6a6a69"], ["Blood Angels Red", "#76080b", "#c11519"],
    ["Briar Queen Chill", "#4394a8", "#91bdca"], ["Celestium Blue", "#003c77", "#275996"], ["Creed Camo", "#004e1b", "#5d9272"], ["Cygor Brown", "#2f0d0a", "#754a47"],
    ["Dark Angels Green", "#000000", "#004e45"], ["Darkoath Flesh", "#87524f", "#d89987"], ["Doomfire Magenta", "#a70063", "#ec008c"], ["Dreadful Visage", "#896f8e", "#e4d3df"],
    ["Flesh Tearers Red", "#3a0100", "#880e0b"], ["Frostheart", "#003b54", "#006ea0"], ["Fyreslayer Flesh", "#5d4231", "#bd7866"], ["Garaghak's Sewer", "#4f4135", "#8d6019"],
    ["Gore-Grunta Fur", "#543927", "#8f4001"], ["Gryph-Charger Grey", "#004e74", "#aac9da"], ["Gryph-Hound Orange", "#7c2303", "#e96134"], ["Guilliman Flesh", "#912d20", "#d1a194"],
    ["Gutrippa Flesh", "#145f1f", "#94b18e"], ["Hexwraith Flame", "#00a237", "#00a237"], ["Imperial Fist", "#f9a01b", "#fdba12"], ["Ironjawz Yellow", "#ab7709", "#ffcf62"],
    ["Iyanden Yellow", "#d26b04", "#fbc827"], ["Karandras Green", "#004b20", "#00a850"], ["Kroxigor Scales", "#005a70", "#0099aa"], ["Leviadon Blue", "#000000", "#002d59"],
    ["Leviathan Purple", "#07074e", "#27004b"], ["Luxion Purple", "#27004b", "#431e75"], ["Magmadroth Flame", "#d64a28", "#f26524"], ["Magos Purple", "#662357", "#c2a7c3"],
    ["Mantis Warriors Green", "#2b621d", "#8fb15d"], ["Militarum Green", "#5f6d00", "#989c4d"], ["Nazdreg Yellow", "#4e3700", "#d99a00"], ["Nighthaunt Gloom", "#4c838a", "#4c838a"],
    ["Ork Flesh", "#004e1b", "#00832b"], ["Plaguebearer Flesh", "#596b02", "#c8cea3"], ["Pylar Glacier", "#009ede", "#74c0eb"], ["Ratling Grime", "#3e3b39", "#8e8684"],
    ["Shyish Purple", "#1f0137", "#573f6a"], ["Sigvald Burgundy", "#590048", "#810054"], ["Skeleton Horde", "#918158", "#ebe2c2"], ["Snakebite Leather", "#554431", "#b26b0c"],
    ["Space Wolves Grey", "#002c51", "#8fadc8"], ["Stormfiend", "#00416b", "#00628f"], ["Striking Scorpion Green", "#004e1e", "#12b259"], ["Talassar Blue", "#002c59", "#0073c2"],
    ["Terradon Turquoise", "#00494f", "#008da5"], ["Ultramarines Blue", "#000a37", "#294f86"], ["Volupus Pink", "#530011", "#8f0243"], ["Warp Lightning", "#004e1b", "#00964e"],
    ["Wyldwood", "#381d17", "#6a504b"]
  ];
  const OWN = [...SETS.map(s => ({id: s.id, name: s.name})), {id: "contrast", name: "Citadel Contrast"}];

  const toLinear = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const toHex = lin => "#" + lin.map(v => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, "0"); }).join("");
  // The Pro Acryl chart was recorded dark: its white is #cbcbcb. Scale it so that white is white.
  const WHITE = toLinear("#cbcbcb")[0], lift = hex => toHex(toLinear(hex).map(v => v / WHITE));
  function toLab(lin) {
    const [r, g, b] = lin, f = v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116;
    const x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // CIEDE2000: about 2 is hard to see side by side, 10 is plainly different.
  function difference([L1, a1, b1], [L2, a2, b2]) {
    const rad = Math.PI / 180, C = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2, G = 1.5 - .5 * Math.sqrt(C ** 7 / (C ** 7 + 25 ** 7));
    a1 *= G; a2 *= G;
    const c1 = Math.hypot(a1, b1), c2 = Math.hypot(a2, b2), deg = (a, b) => (Math.atan2(b, a) / rad + 360) % 360, h1 = deg(a1, b1), h2 = deg(a2, b2);
    const dh = c1 * c2 ? ((h2 - h1 + 540) % 360) - 180 : 0, dH = 2 * Math.sqrt(c1 * c2) * Math.sin(dh / 2 * rad), L = (L1 + L2) / 2, c = (c1 + c2) / 2, h = h1 + dh / 2;
    const T = 1 - .17 * Math.cos((h - 30) * rad) + .24 * Math.cos(2 * h * rad) + .32 * Math.cos((3 * h + 6) * rad) - .2 * Math.cos((4 * h - 63) * rad);
    const l = (L2 - L1) / (1 + .015 * (L - 50) ** 2 / Math.sqrt(20 + (L - 50) ** 2)), s = (c2 - c1) / (1 + .045 * c), t = dH / (1 + .015 * c * T);
    const hh = ((h + 360) % 360 - 275) / 25, R = -2 * Math.sqrt(c ** 7 / (c ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-hh * hh) * rad);
    return Math.sqrt(Math.max(0, l * l + s * s + t * t + R * s * t));
  }
  // Kubelka-Munk: absorption over scatter adds up by parts; reflectance does not.
  const FLOOR = .012, ks = r => { r = Math.max(FLOOR, Math.min(.98, r)); return (1 - r) ** 2 / (2 * r); }, unks = k => 1 + k - Math.sqrt(k * k + 2 * k);
  // Yellow is a weak color in a mix: it takes several parts to turn a blue green. Set by judgment, not measured.
  const hueOf = lab => (Math.atan2(lab[2], lab[1]) * 180 / Math.PI + 360) % 360, chroma = lab => Math.hypot(lab[1], lab[2]);
  const pull = lab => lab[0] > 65 && chroma(lab) > 55 && hueOf(lab) > 72 && hueOf(lab) < 112 ? .35 : 1;
  const ink = (name, hex, from) => { const lin = toLinear(hex), lab = toLab(lin); return {name, from, hex, lab, ks: lin.map(ks), pull: pull(lab)}; };
  const inks = SETS.map(s => s.paints.map(([name, raw]) => ({...ink(name, lift(raw), s.short), set: s.id}))).flat();
  const blendKs = (paints, parts) => { const n = paints.reduce((t, p, j) => t + p.pull * parts[j], 0); return [0, 1, 2].map(i => unks(paints.reduce((t, p, j) => t + p.ks[i] * p.pull * parts[j], 0) / n)); };
  const blend = (names, parts) => toHex(blendKs(names.map(n => inks.find(p => p.name === n)), parts));
  const PAIRS = [[1, 1], [2, 1], [1, 2], [3, 1], [1, 3], [4, 1], [1, 4], [6, 1], [1, 6]];
  const TRIOS = [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2], [3, 1, 1], [1, 3, 1], [1, 1, 3], [2, 2, 1], [2, 1, 2], [1, 2, 2], [3, 2, 1], [3, 1, 2], [2, 3, 1], [1, 3, 2], [2, 1, 3], [1, 2, 3], [4, 1, 1], [1, 4, 1], [1, 1, 4], [4, 2, 1], [4, 1, 2], [2, 4, 1], [1, 4, 2], [2, 1, 4], [1, 2, 4]];
  const rate = d => d <= 5 ? "Should be close" : d <= 10 ? "Should be near" : d <= 16 ? "Rough match" : "Not close";
  // How the result differs from the target, in words.
  function drift(from, to) {
    const words = [], dL = to[0] - from[0], c1 = Math.hypot(from[1], from[2]), dC = Math.hypot(to[1], to[2]) - c1;
    if (Math.abs(dL) >= 4) words.push(dL > 0 ? "lighter" : "darker");
    if (Math.abs(dC) >= 8) words.push(dC > 0 ? "more vivid" : "duller");
    return words;
  }
  // Red, green and blue are too few to judge a mix of opposites, which goes muddy in the pot. So a colored paint has to be
  // near the target in hue; greens may also be built from yellow and blue. Near-greys, whites and blacks are always allowed.
  function belongs(paint, target) {
    if (chroma(paint.lab) <= 12) return true;
    const h = hueOf(paint.lab), t = hueOf(target), off = Math.abs((h - t + 540) % 360 - 180);
    return off <= 50 || (t >= 100 && t <= 225 && h >= 80 && h <= 300);
  }
  // owned is {sets: ids of the sets above, added: paints from the shelf (web/paint_shelf.js)}.
  const all = {sets: OWN.map(o => o.id), added: []};
  const stockOf = owned => [...inks.filter(p => owned.sets.includes(p.set)), ...owned.added.filter(p => p.kind === "paint").map(p => ink(p.name, p.hex, p.brand))];
  // The best mix of owned paints: an extra paint has to earn its place by a clearly closer color.
  // Third paints are only tried on the best pairs, so a big shelf stays quick.
  function recipe(hex, owned = all) {
    const target = toLab(toLinear(hex)), have = stockOf(owned).filter(p => belongs(p, target)), pairs = []; let best = null;
    const look = (paints, parts, cost) => { const lab = toLab(blendKs(paints, parts)), d = difference(target, lab), score = d + cost; if (!best || score < best.score) best = {paints, parts, d, score, lab}; return d; };
    have.forEach((a, i) => { look([a], [1], 0); for (const b of have.slice(i + 1)) pairs.push({a, b, d: Math.min(...PAIRS.map(p => look([a, b], p, 1)))}); });
    for (const {a, b} of pairs.sort((x, y) => x.d - y.d).slice(0, 40)) for (const c of have) if (c !== a && c !== b) for (const p of TRIOS) look([a, b, c], p, 3);
    if (!best) return null;
    const parts = best.paints.map((p, i) => ({name: p.name, hex: p.hex, from: p.from, parts: best.parts[i]})).sort((a, b) => b.parts - a.parts);
    return {parts, hex: toHex(blendKs(best.paints, best.parts)), difference: best.d, match: rate(best.d), drift: drift(target, best.lab)};
  }
  // The owned Contrast or similar paint whose raised areas look most like the target, over a white undercoat.
  function contrast(hex, owned = all) {
    const target = toLab(toLinear(hex)), washes = [...(owned.sets.includes("contrast") ? CONTRAST.map(([name, pool, thin]) => ({name, pool, hex: thin, from: "Citadel Contrast"})) : []),
      ...owned.added.filter(p => p.kind === "wash").map(p => ({name: p.name, hex: p.hex, from: p.brand, pool: toHex(toLinear(p.hex).map(v => v * .2))}))];
    if (!washes.length) return null;
    const best = washes.map(w => ({...w, difference: difference(target, toLab(toLinear(w.hex)))})).sort((a, b) => a.difference - b.difference)[0];
    return {...best, match: rate(best.difference), drift: drift(target, toLab(toLinear(best.hex)))};
  }
  // What a list of {hex, parts} should come out as, and how far that is from a target.
  function estimate(list, target) {
    const lab = toLab(blendKs(list.map(p => ink(p.name, p.hex, p.from)), list.map(p => p.parts))), t = toLab(toLinear(target)), d = difference(t, lab);
    return {hex: toHex(blendKs(list.map(p => ink(p.name, p.hex, p.from)), list.map(p => p.parts))), difference: d, match: rate(d), drift: drift(t, lab)};
  }
  // A real mix came out too dark, light, dull or vivid: which owned paint, added to it, should move it the other way.
  // Works from the estimate of that mix, so it corrects the direction even where the estimate itself was off.
  const MOVES = {dark: [5, 1], light: [-5, 1], dull: [0, 1.25], vivid: [0, .78]};
  function fix(list, result, owned = all) {
    const move = MOVES[result]; if (!move) return null;
    const now = list.map(p => ink(p.name, p.hex, p.from)), amounts = list.map(p => p.parts), from = toLab(blendKs(now, amounts));
    const goal = [Math.min(98, Math.max(4, from[0] + move[0])), from[1] * move[1], from[2] * move[1]], start = difference(goal, from); let best = null;
    const total = amounts.reduce((a, b) => a + b, 0);
    for (const p of [...now, ...stockOf(owned).filter(p => !now.some(n => same(n.name, p.name) && n.hex === p.hex))]) {
      if (!belongs(p, goal)) continue;
      for (const n of [.5, 1, 2, 3]) {
        if (n > total * 1.5) continue;
        const lab = toLab(blendKs([...now, p], [...amounts, n])), raw = difference(goal, lab), d = raw + n * .3 + (now.includes(p) ? 0 : .4);
        // It has to move the right way, not only land nearer.
        const right = result === "dark" ? lab[0] > from[0] + 1 : result === "light" ? lab[0] < from[0] - 1 : result === "dull" ? chroma(lab) > chroma(from) + 1 : chroma(lab) < chroma(from) - 1;
        if (right && (!best || d < best.d)) best = {d, raw, add: n, name: p.name, from: p.from, hex: p.hex};
      }
    }
    return best && best.raw < start * 1.3 ? best : null; // half a part can overshoot a small mix a little; adding it slowly takes care of that
  }
  // Buying advice. prepare() scores a target with what is owned; gain() is how much closer or simpler it gets with one more paint.
  function prepare(hex, owned = all) {
    const lab = toLab(toLinear(hex)), have = stockOf(owned).filter(p => belongs(p, lab)), pairs = []; let score = 40;
    const look = (paints, amounts, cost) => { const s = difference(lab, toLab(blendKs(paints, amounts))) + cost; if (s < score) score = s; return s; };
    have.forEach((a, i) => { look([a], [1], 0); for (const b of have.slice(i + 1)) pairs.push({a, b, s: Math.min(...PAIRS.map(p => look([a, b], p, 1)))}); });
    pairs.sort((x, y) => x.s - y.s);
    for (const {a, b} of pairs.slice(0, 12)) for (const c of have) if (c !== a && c !== b) for (const p of TRIOS) look([a, b, c], p, 3);
    return {hex, lab, have, pairs: pairs.slice(0, 3), score};
  }
  function gain(t, paint) {
    const p = paint.ks ? paint : ink(paint.name, paint.hex, paint.brand); if (!belongs(p, t.lab)) return 0;
    let score = difference(t.lab, p.lab);
    const look = (paints, amounts, cost) => { const s = difference(t.lab, toLab(blendKs(paints, amounts))) + cost; if (s < score) score = s; };
    for (const h of t.have) for (const n of PAIRS) look([p, h], n, 1);
    for (const {a, b} of t.pairs) for (const n of TRIOS) look([p, a, b], n, 3);
    return Math.max(0, t.score - score);
  }
  // The nearest paints of a list to a color.
  function nearest(hex, list, n = 3) {
    const t = toLab(toLinear(hex));
    return list.map(p => ({...p, difference: difference(t, toLab(toLinear(p.hex)))})).sort((a, b) => a.difference - b.difference).slice(0, n).map(p => ({...p, match: rate(p.difference)}));
  }
  const same = (a, b) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");
  // Where this very paint is owned: a set's name, "your added paints", or "".
  function ownedIn(brand, name, owned = all) {
    if (owned.added.some(p => same(p.brand, brand) && same(p.name, name))) return "your added paints";
    if (same(brand, "Citadel")) return owned.sets.includes("contrast") && CONTRAST.some(c => same(c[0], name)) ? "Citadel Contrast" : "";
    return (same(brand, "Pro Acryl") && SETS.find(s => owned.sets.includes(s.id) && s.paints.some(p => same(p[0], name)))?.name) || "";
  }
  const api = {SETS, CONTRAST, OWN, lift, blend, difference, toLab, toLinear, recipe, contrast, ownedIn, estimate, fix, ink, prepare, gain, nearest, rate};
  if (node) module.exports = api; else root.WHPaintMix = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
