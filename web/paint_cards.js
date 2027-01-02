/* Card deck: sixty five-color palettes to draw at random or browse, each with a small scene drawn from its own
 * colors. The palettes, names and scenes were made for this page. Every card is worked out in the person's own
 * paints, matched to bottles of a chosen brand, and ready to try on a figure. Exposes WHPaintCards. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const Mix = node ? require("./paint_mix.js") : root.WHPaintMix, Data = node ? require("./paint_armies_data.js") : root.WHPaintArmiesData, Armies = node ? require("./paint_armies.js") : root.WHPaintArmies;
  const KEY = "wh-paint-cards-v1", ROLES = ["Main", "Second", "Third", "Accent", "Dark"];
  // name | scene | main, second, third, accent, dark. Order is fixed: a kept card is remembered by its number.
  const TEXT = {F: `
Mossy Shrine|forest|5f7d3a,8a8f86,c9b98a,d9542b,26342a
Dragon's Hoard|cavern|a81f2b,c9922e,5b2a1e,2fa39a,1f1518
Frost Witch|peaks|a9cfe0,5b7fa6,ece8f2,b5306a,27304d
Swamp Lantern|forest|55683a,7c6a45,a9b98a,f2b53a,20302e
Royal Hunt|keep|2c5a3c,7a3b22,d8c292,c3262e,1d2420
Moonlit Thief|keep|34406b,6d6f86,a7b4d0,e8c65a,16182a
Ember Priest|cavern|d4551f,6b2430,e9cf9c,5aa7b5,241a20
Mermaid's Bargain|sea|1f8c8a,7fc7b0,e6d3b3,e0607a,123a4a
Old Battlefield|peaks|7b6a55,9b9a8c,d3c4a6,9e2b25,332c28
Fey Court|forest|8c5fb0,79b98a,f0c9da,f2d24b,33264d
Grave Garden|forest|5d7a74,8f86a3,cfd3bf,b7d93f,25282f
Harvest Moon|peaks|c9752d,7d4a2a,ecd49a,4d5fa0,2f2430
Salt and Iron|sea|4c6a80,8b7a6a,d5dcd6,cf5a2a,1c2a36
Gilded Saint|keep|ece3cc,c79a3a,8d2f3c,3f78b8,3c2f2a
Thornwood|forest|6a3f4f,4f6b45,b89f7c,e6456a,1f2422
Desert Caravan|dunes|d49a55,2f7f8c,f0dcb0,b8322f,4b2f2a
Storm Giant|peaks|5a7fa8,9fb0bb,3f4a5f,f4d65a,1e2433
Alchemist|cavern|7a8f2f,8a5a34,dcc9a0,a83fa0,2a2b26
Crow Court|keep|3b3d49,6f5a78,b9b2b5,d13a3a,17161c
Spring Knight|keep|7fb24a,f1ecd9,4f86b5,f08a3c,2d4030
Basilisk|dunes|4f8f6a,c7b45a,8a5a3c,e2433a,1f302c
Candle Library|keep|8a5a33,5b2f3f,e2c893,f6a63a,2a1d22
Kraken Hunters|sea|2f4f6f,b5562f,c8c3a8,62c9b8,161f2c
Winter Wolf|peaks|8797a6,d9e2e6,5a4b44,c98a2b,2b3340
Blood Orchard|forest|8e1f33,5a7040,e3b98c,f2a93b,2b1a22
Jade Temple|keep|3f9a7a,d9c7a0,a33a2a,f0b83a,1d3833
Nightshade|cavern|5b3c8c,2f6f6a,b3a3cf,e7e04f,1d1730
Copper Golem|cavern|b5683a,4fa08f,7d5240,f4e0a8,2d2624
Autumn Duel|forest|b3432a,d9a03c,6e5a3c,3f8fa3,2c211f
Pearl Diver|sea|6fb3c8,f0e6dc,3f6f9a,f07a5a,1f3550`, S: `
Neon Alley|city|3a2f6b,1f9bb5,8a8fb0,ff4f9a,14132a
Rust Fleet|ship|a8532a,5f6f78,cdb894,3fd0c4,2a2426
Deep Salvage|hall|2f6f78,8a7a5a,b9cfc9,f5a02f,14282f
Solar Clergy|planet|e8b23a,f2e8d2,9a3b26,3f7fd0,3a2620
Xeno Reef|cavern|2fa58f,d45f8a,f0d9a5,7a4fd0,1e2f45
Arctic Outpost|dunes|dfe8ec,7f96a8,4b5a68,e8702a,1f2a36
Toxic Refinery|city|6f7f2f,8b8f8a,4a4038,c9f03a,1e221c
Red Planet Patrol|dunes|b5482e,d9a070,5a6a74,5fd3e8,331d1f
Void Corsair|ship|2b3050,8a3550,9aa0ae,f2c23f,12121f
Clean Room|hall|eef0ec,9fb4bf,3f9fb0,e23b4e,34404a
Hazard Crew|hall|f0b41f,3d4046,a9a79c,2f8fd0,1c1c20
Synth Garden|planet|4fa05a,c4a3d9,e6e9cf,f0568a,22303a
Plasma Cult|hall|4a2f7a,7f7f95,c8b8e0,4ff0e0,1a1330
Jungle Drop|planet|3f6b3f,8a7a4a,b8c79a,e8542a,1b2a22
Dust Ronin|dunes|8a3030,c9b08a,4b4a55,57b5a5,241c20
Ice Moon|planet|8fc4dc,4a5f9a,e9f2f5,b04fd0,1f2648
Old Surplus|city|6b7048,a08f68,c9c4ad,c8402f,2a2c22
Magnetar|ship|2f5fc0,7a3fa0,b9c4e6,ffb03a,131633
Hive Market|city|b5702f,3f6f7a,d8c09a,e03f6f,2b2226
Ghost Signal|ship|6f8a92,b5c9c4,3f4c5c,8cff9a,172027
Crimson Armada|ship|a3202c,d6d3cc,5a5f6b,f0b73a,201a22
Coral Station|hall|ee8a72,f3dcc6,3f8f95,5f4bb0,3a2b3d
Lab Breach|hall|8fae9a,d9dccf,7a4f5f,d8f04a,27322f
Midnight Courier|city|22365f,5f7390,c2ccd6,ff6a3a,0f1526
Gold Standard|planet|b98a35,2f3a4a,e8dcbc,4fc0e0,1c1b22
Sandstorm Walker|dunes|c99f62,8f5a3a,e9d9b5,4a63c0,3a2a24
Ultraviolet|city|6a35b5,c04fb0,a9a3d8,d9f25a,1c1238
Graphite|hall|55595f,8d9196,c9cbc9,ff5a2a,1b1c1f
Tidal Engine|ship|1f7f9a,d0b37a,a9d3d6,f0503a,13293a
Last Light|planet|7a4f6f,d98a5f,f2d3a8,5fd6c0,2a1d33`};
  const lab = h => Mix.toLab(Mix.toLinear(h)), NAMES = Object.entries(Data.COLORS).filter(([k, c]) => !c[2] && !/^glow|skin$/.test(k)).map(([, c]) => [c[0], lab(c[1])]);
  const nameOf = hex => { const t = lab(hex); return NAMES.map(([n, l]) => [n, Mix.difference(t, l)]).sort((a, b) => a[1] - b[1])[0][0]; };
  const CARDS = Object.entries(TEXT).flatMap(([deck, text]) => text.trim().split("\n").map((line, i) => { const [name, scene, hexes] = line.split("|");
    return {id: deck + String(i + 1).padStart(2, "0"), deck, name, scene, colors: hexes.split(",").map((h, n) => ({role: ROLES[n], hex: "#" + h, label: nameOf("#" + h)}))}; }));
  const byId = new Map(CARDS.map(c => [c.id, c]));

  // ---- scenes: flat shapes in the card's five colors, varied by the card's number ----
  function random(text) { let h = 2166136261; for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ h >>> 15, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; }; }
  const n1 = n => +n.toFixed(1), path = (d, fill, more = "") => `<path d="${d}" fill="${fill}"${more}/>`, disc = (x, y, r, fill, more = "") => `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(r)}" fill="${fill}"${more}/>`, box = (x, y, w, h, fill) => `<rect x="${n1(x)}" y="${n1(y)}" width="${n1(w)}" height="${n1(h)}" fill="${fill}"/>`;
  // A ridge line across the picture, closed along the bottom.
  const ridge = (r, y, rough, steps) => { let d = `M0 200L0 ${n1(y + (r() - .5) * rough)}`; for (let i = 1; i <= steps; i++) d += `L${n1(300 * i / steps)} ${n1(y + (r() - .5) * rough * (i % 2 ? 2 : 1))}`; return d + "L300 200Z"; };
  const wave = (r, y, amp) => { const a = amp * (.6 + r() * .6); return `M0 200L0 ${n1(y)}Q75 ${n1(y - a)} 150 ${n1(y)}T300 ${n1(y)}L300 200Z`; };
  // c: dark, two middles from dark to light, light, accent.
  const SCENES = {
    peaks: (r, [d, m, n, l, a]) => box(0, 0, 300, 200, l) + disc(60 + r() * 180, 52, 24, a) + path(ridge(r, 96, 46, 7), n) + path(ridge(r, 128, 44, 6), m) + path(ridge(r, 164, 26, 9), d),
    forest: (r, [d, m, n, l, a]) => { const tree = (x, y, h, f) => path(`M${n1(x)} ${n1(y - h)}L${n1(x + h * .24)} ${n1(y - h * .45)}L${n1(x + h * .14)} ${n1(y - h * .45)}L${n1(x + h * .32)} ${y}L${n1(x - h * .32)} ${y}L${n1(x - h * .14)} ${n1(y - h * .45)}L${n1(x - h * .24)} ${n1(y - h * .45)}Z`, f); let s = box(0, 0, 300, 200, l) + disc(90 + r() * 120, 84, 26, a);
      for (const [y, h, f, k] of [[150, 84, n, 11], [172, 100, m, 8], [200, 118, d, 5]]) { for (let i = 0; i < k; i++) s += tree(300 * (i + .2 + r() * .6) / k, y, h * (.75 + r() * .4), f); s += box(0, y - 2, 300, 202 - y, f); } return s; },
    keep: (r, [d, m, n, l, a]) => { const x = 90 + r() * 60, lit = (px, py) => path(`M${n1(px - 4)} ${py + 12}L${n1(px - 4)} ${py + 4}Q${n1(px)} ${py - 4} ${n1(px + 4)} ${py + 4}L${n1(px + 4)} ${py + 12}Z`, a), tower = (tx, w, top, f) => box(tx, top, w, 200 - top, f) + [0, 1, 2].map(i => box(tx - 4 + i * (w + 8) * .4, top - 9, (w + 8) * .2, 10, f)).join("");
      return box(0, 0, 300, 200, n) + disc(40 + r() * 220, 46, 20, l) + path(ridge(r, 120, 30, 6), m) + tower(x, 42, 62, d) + tower(x + 52, 62, 104, d) + tower(x + 122, 30, 80, d) + path(`M${n1(x - 6)} 54L${n1(x + 21)} 16L${n1(x + 48)} 54Z`, a) + lit(x + 21, 84) + lit(x + 82, 128) + lit(x + 137, 102) + path(ridge(r, 180, 12, 8), d); },
    cavern: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, m) + path(`M40 200Q20 60 150 34Q280 60 260 200Z`, n) + path(`M90 200Q84 96 150 74Q216 96 210 200Z`, l); const gem = (x, y, h, t, f) => `<g transform="translate(${n1(x)} ${y}) rotate(${n1(t)})">${path(`M-${n1(h * .16)} 0L-${n1(h * .16)} -${n1(h * .7)}L0 -${n1(h)}L${n1(h * .16)} -${n1(h * .7)}L${n1(h * .16)} 0Z`, f)}</g>`;
      for (const x of [110, 190]) for (let i = 0; i < 4; i++) s += gem(x + (r() - .5) * 46, 186, 34 + r() * 44, (i - 1.5) * 16, i % 2 ? a : m); s += path(ridge(r, 184, 14, 9), d); for (let i = 0; i < 9; i++) { const x = i * 36 + r() * 12, h = 24 + r() * 46; s += path(`M${n1(x - 20)} 0L${n1(x + 20)} 0L${n1(x)} ${n1(h)}Z`, d); } return s; },
    sea: (r, [d, m, n, l, a]) => { const x = 110 + r() * 80; return box(0, 0, 300, 200, l) + disc(x + (r() > .5 ? 76 : -76), 62, 22, a) + path(wave(r, 116, 14), n) + box(x - 2, 46, 4, 86, d) + path(`M${n1(x + 5)} 52Q${n1(x + 48)} 84 ${n1(x + 44)} 118L${n1(x + 5)} 118Z`, a) + path(`M${n1(x - 5)} 62Q${n1(x - 34)} 92 ${n1(x - 32)} 118L${n1(x - 5)} 118Z`, m) + path(`M${n1(x - 48)} 124L${n1(x + 58)} 124L${n1(x + 38)} 148L${n1(x - 32)} 148Z`, d) + path(wave(r, 146, 16), m) + path(wave(r, 172, 12), d); },
    dunes: (r, [d, m, n, l, a]) => { const x = 60 + r() * 150; return box(0, 0, 300, 200, l) + disc(60 + r() * 180, 50, 26, a) + path(wave(r, 112, 30), n) + [0, 26, 48].map((g, i) => path(`M${n1(x + g)} 142L${n1(x + g + 5)} ${100 + i * 12}L${n1(x + g + 11)} ${100 + i * 12}L${n1(x + g + 16)} 142Z`, d)).join("") + path(wave(r, 142, -26), m) + path(wave(r, 174, 18), d); },
    city: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, m) + disc(60 + r() * 180, 62, 34, l); for (const [f, top, k] of [[n, 70, 9], [d, 100, 7]]) for (let i = 0; i < k; i++) { const w = 300 / k, h = top + r() * 52, x = i * w; s += box(x, h, w * (.72 + r() * .3), 200 - h, f); if (r() > .5) s += box(x + w * .3, h - 16, 3, 18, f); if (f === d) for (let j = 0; j < 7; j++) if (r() > .35) s += box(x + 5 + (j % 3) * w * .24, h + 9 + Math.floor(j / 3) * 20, 5, 9, a); } return s + box(0, 186, 300, 14, d) + box(0, 184, 300, 3, a); },
    planet: (r, [d, m, n, l, a]) => { const x = 110 + r() * 80; let s = box(0, 0, 300, 200, d); for (let i = 0; i < 34; i++) s += disc(r() * 300, r() * 150, .7 + r() * 1.3, l); return s + disc(x, 84, 56, n) + path(`M${n1(x - 52)} 64Q${n1(x)} 92 ${n1(x + 50)} 58L${n1(x + 55)} 76Q${n1(x)} 112 ${n1(x - 56)} 82Z`, l) + path(`M${n1(x + 30)} 36A56 56 0 0 1 ${n1(x - 20)} 136A70 70 0 0 0 ${n1(x + 30)} 36Z`, m) + `<ellipse cx="${n1(x)}" cy="88" rx="92" ry="17" fill="none" stroke="${a}" stroke-width="5" transform="rotate(-14 ${n1(x)} 88)" stroke-dasharray="172 92 400" stroke-dashoffset="-8"/>` + path(ridge(r, 172, 20, 7), m) + path(ridge(r, 188, 10, 9), n); },
    ship: (r, [d, m, n, l, a]) => { const y = 84 + r() * 24; let s = box(0, 0, 300, 200, d) + path(`M0 ${n1(150 - r() * 40)}Q90 60 170 110T300 40L300 120Q210 150 150 150T0 200Z`, m, ' opacity=".55"'); for (let i = 0; i < 40; i++) s += disc(r() * 300, r() * 200, .7 + r() * 1.3, l);
      return s + path(`M14 ${n1(y - 7)}L66 ${n1(y - 13)}L66 ${n1(y + 21)}L14 ${n1(y + 15)}Z`, a) + path(`M62 ${n1(y - 22)}L160 ${n1(y - 26)}L268 ${n1(y + 6)}L160 ${n1(y + 24)}L62 ${n1(y + 28)}Z`, n) + path(`M62 ${n1(y + 6)}L268 ${n1(y + 6)}L160 ${n1(y + 24)}L62 ${n1(y + 28)}Z`, m) + path(`M92 ${n1(y - 24)}L112 ${n1(y - 50)}L150 ${n1(y - 50)}L160 ${n1(y - 26)}Z`, l) + box(120, y - 44, 24, 7, a) + path(`M78 ${n1(y + 26)}L60 ${n1(y + 56)}L120 ${n1(y + 30)}Z`, l); },
    hall: (r, [d, m, n, l, a]) => { let s = box(0, 0, 300, 200, d); [[10, m], [46, n], [78, l]].forEach(([i, f]) => { s += path(`M${i} 200L${i} ${n1(20 + i * .5)}L${n1(i + 24)} ${n1(4 + i * .5)}L${n1(276 - i)} ${n1(4 + i * .5)}L${300 - i} ${n1(20 + i * .5)}L${300 - i} 200Z`, f) + path(`M${i + 16} 200L${i + 16} ${n1(30 + i * .5)}L${n1(i + 34)} ${n1(18 + i * .5)}L${n1(266 - i)} ${n1(18 + i * .5)}L${284 - i} ${n1(30 + i * .5)}L${284 - i} 200Z`, d); });
      const k = 10 + r() * 8; return s + disc(150, 112, 26 + k / 2, a) + disc(150, 112, 15 + k / 3, l) + path("M94 200L128 152L172 152L206 200Z", m) + box(147, 152, 6, 48, a) + path(`M136 156L140 128Q150 116 160 128L164 156Z`, d) + disc(150, 118, 7, d); }
  };
  function art(card) {
    const [a] = card.colors.slice(3, 4), rest = card.colors.filter(c => c !== a).map(c => c.hex).sort((x, y) => lab(x)[0] - lab(y)[0]);
    return `<svg class="paint-art" viewBox="0 0 300 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${SCENES[card.scene](random(card.id + card.name), [...rest, a.hex])}</svg>`;
  }
  // ---- drawing: no card comes up twice until the whole pile has been seen ----
  function pile(pick = Math.random) {
    let left = [], from = "";
    return function next(cards, last) {
      const key = cards.map(c => c.id).join(); if (key !== from) { from = key; left = []; }
      if (!left.length) { left = cards.slice(); if (left.length > 1) left = left.filter(c => c.id !== last); }
      return left.length ? left.splice(Math.floor(pick() * left.length), 1)[0] : null;
    };
  }
  // Where a card's colors go on each figure.
  const WEAR = {knight: {armor: 0, cloak: 1, shield: 2, tabard: 3, leather: 4}, brute: {skin: 0, armor: 1, cloth: 2, metal: 3, leather: 4}};
  const dress = (figure, card, start) => ({...start, ...Object.fromEntries(Object.entries(WEAR[figure]).map(([area, i]) => [area, card.colors[i].hex]))});
  const MAKERS = ["Pro Acryl", "Citadel", "Vallejo", "Army Painter", "AK", "Two Thin Coats", "P3", "Scale75", "Reaper"];
  const ofMaker = (list, maker) => list.filter(p => p.kind === "paint" && (p.brand === maker || p.brand.startsWith(maker + " ")));
  const WHICH = {all: "Both decks", F: "Fantasy", S: "Sci-fi", kept: "Cards I kept"};
  function mount(el, ctx) {
    const {esc, log} = ctx, next = pile();
    let now = CARDS[0].id, which = "all", maker = "Pro Acryl", mixing = -1, matches = [], turned = false;
    try { const k = JSON.parse(ctx.load(KEY)); if (byId.has(k?.now)) now = k.now; if (WHICH[k?.which]) which = k.which; if (MAKERS.includes(k?.maker)) maker = k.maker; } catch { /* nothing kept */ }
    const keep = () => ctx.save(KEY, JSON.stringify({now, which, maker}));
    const rows = id => log.list("card").filter(r => r.card === id), kept = () => new Set(log.list("card").map(r => r.card));
    const shown = () => { const k = which === "kept" ? kept() : null; return CARDS.filter(c => which === "all" || c.deck === which || k?.has(c.id)); };
    const strip = c => `<div class="paint-bands" aria-hidden="true">${c.colors.map((x, i) => `<i style="background:${x.hex};flex:${[5, 3, 2, 1, 2][i]}"></i>`).join("")}</div>`;
    function face(c) {
      const owned = ctx.shelf.owned(), plans = c.colors.map(x => Armies.plan(x, owned)), near = plans.filter(p => p.have && /close|near/.test(p.match || "")).length, mine = rows(c.id).length > 0;
      return `<article class="card paint-card-now${turned ? " is-new" : ""}" aria-label="${esc(c.name)}"><div class="paint-card-front">${art(c)}${strip(c)}<div class="paint-mix-top"><h3 tabindex="-1" data-key="card">${esc(c.name)}</h3><span class="paint-tag">${c.id} · ${c.deck === "F" ? "Fantasy" : "Sci-fi"}</span></div></div>
        <div><p class="src">${near === 5 ? "You can get near all five colors with what you own." : `You can get near ${near} of the 5 colors with what you own.`}</p>
        <ul class="paint-names">${c.colors.map((x, i) => `<li><i style="background:${x.hex}"></i><span><b>${x.role}: ${x.label.toLowerCase()} <code>${x.hex}</code></b><span class="src">${esc(plans[i].text)}${plans[i].match ? " · " + plans[i].match.toLowerCase() : ""}</span>${matches[i] ? `<span class="src">${esc(maker)} bottle: ${esc(matches[i].name)}${matches[i].number ? " " + esc(matches[i].number) : ""} · ${matches[i].match.toLowerCase()}</span>` : ""}</span><button type="button" class="lnk" data-c-mix="${i}" data-key="c-mix-${i}" aria-expanded="${mixing === i}" aria-label="How to mix the ${x.role.toLowerCase()} color">Mix</button></li>`).join("")}</ul>
        <div class="paint-bar"><button type="button" class="paint-btn" data-c-keep data-key="keep" aria-pressed="${mine}">${mine ? "Kept" : "Keep this card"}</button><button type="button" class="paint-btn" data-c-try="knight">Try on knight</button><button type="button" class="paint-btn" data-c-try="brute">Try on brute</button></div>
        <div class="paint-bar"><label for="paint-maker">Bottle matches from<select id="paint-maker">${MAKERS.map(m => `<option${m === maker ? " selected" : ""}>${m}</option>`).join("")}</select></label></div></div>
        ${mixing >= 0 ? `<div class="paint-mix"><div class="paint-mix-top"><h4>${esc(c.name)}: ${c.colors[mixing].role.toLowerCase()}</h4><button type="button" class="lnk" data-c-close>Close</button></div>${ctx.ways({hex: c.colors[mixing].hex, name: `${c.name}: ${c.colors[mixing].role}`})}</div>` : ""}</article>`;
    }
    function draw(key) {
      const list = shown(), k = kept();
      el.innerHTML = `<div class="paint-bar"><button type="button" class="paint-btn paint-draw" data-c-draw data-key="draw"${list.length ? "" : " disabled"}>Draw a card</button><label for="paint-which">From<select id="paint-which">${Object.entries(WHICH).map(([v, t]) => `<option value="${v}"${v === which ? " selected" : ""}>${t}</option>`).join("")}</select></label></div>
        <p role="status" id="paint-card-msg"></p>${face(byId.get(now))}
        <h3 class="paint-browse">${WHICH[which]} · ${list.length} ${list.length === 1 ? "card" : "cards"}</h3>${list.length ? "" : '<p>No cards kept yet. Draw one you like and choose <b>Keep this card</b>.</p>'}
        <div class="paint-hand-of">${list.map(c => `<button type="button" data-c-show="${c.id}" data-key="show-${c.id}" aria-pressed="${c.id === now}" aria-label="${c.id}, ${esc(c.name)}${k.has(c.id) ? ", kept" : ""}">${art(c)}${strip(c)}<span><b>${esc(c.name)}</b><span class="src">${c.id}${k.has(c.id) ? " · kept" : ""}</span></span></button>`).join("")}</div>
        <p class="note">Use the main color on the largest areas and save the accent for small, important ones, such as eyes, gems or one weapon. These palettes were chosen by eye and checked for light and dark contrast. They have not been tested on painted models. Bottle matches are by published color values.</p>`;
      turned = false; if (key) [...el.querySelectorAll("[data-key]")].find(x => x.dataset.key === key)?.focus({preventScroll: true});
    }
    const held = () => el.contains(root.document.activeElement) ? root.document.activeElement.dataset.key || root.document.activeElement.id : "";
    // Bottle matches need the full list, which loads on first use of this tab.
    let turn = 0, here = false;
    async function match() {
      const my = ++turn, id = now, m = maker; matches = []; if (!here || !await ctx.loadList() || my !== turn) return;
      const list = ofMaker([...ctx.catalog.values()], m); matches = byId.get(id).colors.map(c => Mix.nearest(c.hex, list, 1)[0]); redraw();
    }
    const redraw = () => { const h = held(); draw(h); if (/^paint-/.test(h)) el.querySelector("#" + h)?.focus({preventScroll: true}); };
    const go = (id, key) => { now = id; mixing = -1; matches = []; turned = true; keep(); draw(key); match(); };
    el.addEventListener("change", e => { if (e.target.id === "paint-which") { which = e.target.value; keep(); redraw(); } else if (e.target.id === "paint-maker") { maker = e.target.value; keep(); match(); } });
    el.addEventListener("click", e => {
      const d = e.target.closest("button")?.dataset; if (!d) return; const c = byId.get(now);
      if (d.cDraw !== undefined) { const n = next(shown(), now); if (n) { go(n.id, "draw"); el.querySelector("#paint-card-msg").textContent = `Drew ${n.name}.`; } }
      else if (d.cShow) { go(d.cShow, "card"); el.querySelector(".paint-card-now").scrollIntoView?.({block: "start"}); }
      else if (d.cKeep !== undefined) { const r = rows(now); if (r.length) r.forEach(x => log.remove(x.id)); else log.add("card", {card: now}); draw("keep"); }
      else if (d.cTry) ctx.tryOn?.(d.cTry, start => dress(d.cTry, c, start), c.colors.map(x => [`${c.name}: ${x.role.toLowerCase()}`, x.hex]));
      else if (d.cMix) { mixing = mixing === +d.cMix ? -1 : +d.cMix; draw(d.key); if (mixing >= 0) el.querySelector(".paint-mix").scrollIntoView?.({block: "nearest"}); }
      else if (d.cClose !== undefined) { const k = "c-mix-" + mixing; mixing = -1; draw(k); }
    });
    // The tab is drawn when it is first opened, so sixty pictures do not slow the rest of the page.
    return {shown(tab) { const was = here; here = tab === "cards"; if (here) { if (!was) draw(); if (!matches.length) match(); } }, update: () => { if (here) redraw(); }, logged: () => { if (here) redraw(); }};
  }
  const api = {KEY, CARDS, SCENES, MAKERS, art, pile, dress, ofMaker, mount};
  if (node) module.exports = api; else root.WHPaintCards = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
