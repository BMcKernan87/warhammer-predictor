// Card deck: sound palettes and pictures, fair drawing, and the tab in the real page.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = "../../web/", C = require(W + "paint_cards.js"), M = require(W + "paint_mix.js"), F = require(W + "paint_figure.js"), P = require(W + "paint.js"), L = require(W + "paint_log.js");
const {open} = require("./fixtures/page.js"), lab = h => M.toLab(M.toLinear(h));

test("260 different cards, each with five colors that stay apart and span light to dark", () => {
  assert.equal(C.CARDS.length, 260); assert.equal(new Set(C.CARDS.map(c => c.id)).size, 260); assert.equal(new Set(C.CARDS.map(c => c.name)).size, 260);
  assert.deepEqual(["F01", "F30", "F100", "S01", "S30", "S100"].map(id => C.CARDS.find(c => c.id === id).name), ["Mossy Shrine", "Pearl Diver", "Dusty Crown", "Neon Alley", "Last Light", "Last Transmission"], "numbers stay put, so kept cards stay right");
  const all = C.CARDS.map(c => c.colors.map(x => lab(x.hex))); for (let i = 0; i < 260; i++) for (let j = i + 1; j < 260; j++) assert.ok(all[i].reduce((t, l, n) => t + M.difference(l, all[j][n]), 0) / 5 > 7, `${C.CARDS[i].name} and ${C.CARDS[j].name} are too alike`);
  for (const c of C.CARDS) {
    const labs = c.colors.map(x => lab(x.hex)), L_ = labs.map(l => l[0]); assert.equal(labs.length, 5, c.name); for (const x of c.colors) assert.match(x.hex, /^#[0-9a-f]{6}$/);
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) assert.ok(M.difference(labs[i], labs[j]) > 10, `${c.name}: ${c.colors[i].hex} and ${c.colors[j].hex}`);
    assert.ok(Math.max(...L_) - Math.min(...L_) > (c.wild ? 35 : 45), `${c.name}: light to dark`); if (!c.wild) assert.equal(Math.min(...L_), L_[4], `${c.name}: the dark color is the darkest`);
  }
});

test("every picture uses only its card's colors, and differs from the others", () => {
  const seen = new Set();
  for (const c of C.CARDS) { const svg = C.art(c); assert.ok(!/NaN|undefined/.test(svg), c.name); const own = new Set(c.colors.map(x => x.hex)), used = new Set(svg.match(/#[0-9a-f]{6}/g)); assert.ok([...used].every(h => own.has(h)), c.name); assert.equal(used.size, 5, `${c.name} shows all five`); assert.equal(C.art(c), svg); seen.add(svg); }
  assert.equal(seen.size, 260); assert.deepEqual([...new Set(C.CARDS.map(c => c.scene))].sort(), Object.keys(C.SCENES).sort(), "every scene is used");
});

test("drawing goes through the whole pile before repeating", () => {
  const next = C.pile(), ten = C.CARDS.slice(0, 10), got = []; let last = ""; for (let i = 0; i < 10; i++) { last = next(ten, last).id; got.push(last); }
  assert.equal(new Set(got).size, 10); assert.notEqual(next(ten, last).id, last); assert.equal(next([], ""), null); assert.equal(C.pile()([ten[0]], ten[0].id).id, ten[0].id);
  for (const f of ["knight", "brute"]) { const start = F.start(f, P.harmony("red", "triangle")); assert.deepEqual(Object.keys(C.dress(f, ten[0], start)).sort(), Object.keys(start).sort()); }
  assert.equal(L.clean({id: "paintlog-card-x1", type: "card", card: "F01"}).card, "F01"); assert.equal(L.clean({id: "paintlog-card-x1", type: "card", card: "S100"}).card, "S100"); assert.equal(L.clean({id: "paintlog-card-x1", type: "card", card: "<b>"}), null);
  const cat = require(W + "paint_catalog.json"), list = cat.paints.map(p => ({name: p[0], hex: p[2], brand: cat.ranges[p[3]][0], kind: cat.ranges[p[3]][1]})); for (const m of Object.keys(C.MAKERS)) assert.ok(C.ofMaker(list, m).length > 40, m);
  assert.ok(C.ofMaker(list, "AK").every(x => x.brand.endsWith("(3rd Gen)") && !/Air|AFV/.test(x.brand))); assert.ok(Object.keys(C.MAKERS).every(m => C.ofMaker(list, m).every(x => !/fluor|neon/i.test(x.name))));
});

test("at least forty regular cards have three strong colors and no near-black", () => {
  const rich = C.CARDS.filter(c => { const v = c.colors.map(x => C.lch(x.hex)); return !c.wild && v.every(x => x[0] >= 24) && v.filter(x => x[1] >= 35).length >= 3; });
  for (const d of ["F", "S"]) assert.ok(rich.filter(c => c.deck === d).length >= 20, `${d}: ${rich.filter(c => c.deck === d).length}`);
});

test("every color has cards, and the chosen color takes the main job without losing any other", () => {
  for (const t of Object.keys(C.TONES)) assert.ok(C.CARDS.filter(c => c.colors.some(x => x.tone === t)).length >= 20, t);
  assert.ok(C.CARDS.every(c => c.colors.every(x => C.TONES[x.tone])));
  for (const [hex, t] of [["#f5c518", "yellow"], ["#f5d327", "yellow"], ["#c9a566", "tan"], ["#7a4f32", "brown"], ["#c01f2b", "red"], ["#1f5fb0", "blue"], ["#138a8f", "teal"], ["#2f8f46", "green"], ["#5e2f8c", "purple"], ["#ec7a1c", "orange"], ["#101014", "grey"], ["#f4f2ea", "light"]]) assert.equal(C.tone(hex), t, hex);
  for (const c of C.CARDS) for (const t of new Set(c.colors.map(x => x.tone))) { const l = C.led(c, t); assert.equal(l.colors[0].tone, t); assert.deepEqual(l.colors.map(x => x.hex).sort(), c.colors.map(x => x.hex).sort()); assert.deepEqual(l.colors.map(x => x.role), c.colors.map(x => x.role)); assert.ok(!/undefined|NaN/.test(C.why(l, P.HUES).text)); }
});

test("wild cards break the rule they name", () => {
  const wild = C.CARDS.filter(c => c.deck === "W"); assert.equal(wild.length, 60); assert.ok(C.CARDS.every(c => (c.deck === "W") === !!C.WILD[c.wild]));
  for (const c of wild) {
    const v = c.colors.map(x => C.lch(x.hex)), hue = (i, j) => C.turn(v[i][2], v[j][2]);
    if (c.wild === "clash") assert.ok(v[0][1] >= 35 && v[1][1] >= 35 && hue(0, 1) >= 15 && hue(0, 1) <= 75, `${c.name} ${hue(0, 1)}`);
    if (c.wild === "flip") assert.ok(v[0][0] > 70 && v.every((x, i) => i === 3 || x[0] > v[3][0] + 15), c.name);
    if (c.wild === "loud") assert.ok(v.every(x => x[1] >= 25), `${c.name} ${v.map(x => x[1].toFixed(0))}`);
    if (c.wild === "mono") assert.ok([1, 2, 4].every(i => hue(0, i) <= 40 && v[i][1] >= 8) && hue(0, 3) >= 90, `${c.name} ${[1, 2, 4, 3].map(i => hue(0, i).toFixed(0))}`);
  }
});

test("each card explains its accent, and twists move colors without losing any", () => {
  const say = name => C.why(C.CARDS.find(c => c.name === name), P.HUES); for (const c of C.CARDS) assert.ok(!/undefined|NaN/.test(Object.values(C.why(c, P.HUES)).join()), c.name);
  const made = (...h) => ({colors: h.map(hex => ({hex, label: "x"}))}), hue = id => P.HUES.find(h => h.id === id).hex;
  for (const [a, b, name] of [["blue", "orange", "Opposite"], ["red", "yellow", "Triangle"], ["red", "red-orange", "Neighbors"], ["blue", "yellow-orange", "Split opposite"], ["green", "yellow-orange", "Square"]]) assert.equal(C.why(made(hue(a), "#888888", "#eeeeee", hue(b), "#111111"), P.HUES).name, name, a + " " + b);
  assert.equal(say("Graphite").name, "Neutral with a pop"); assert.equal(say("Bone and Ink").name, "Light against dark");
  for (const t of C.TWISTS) { const c = C.CARDS[0], w = C.twisted(c, t); assert.deepEqual(w.colors.map(x => x.hex).sort(), c.colors.map(x => x.hex).sort()); assert.deepEqual(w.colors.map(x => x.role), c.colors.map(x => x.role)); }
  assert.equal(new Set(C.TWISTS.map(t => t.text)).size, 24);
});

test("the page: twists change the card, its matches and the figure", async () => {
  const p = await open({hash: "#paint"}); p.q('[data-paint-tab="cards"]').click(); await p.wait(60); assert.match(p.q(".paint-why").textContent, /accent is .* the wheel/);
  for (let i = 0; i < 24 && !/Swap the main and the accent/.test(p.q(".paint-twist")?.textContent || ""); i++) p.q("[data-c-twist]").click(); await p.wait(60);
  assert.match(p.q(".paint-twist").textContent, /Swap the main and the accent.*moved/); assert.equal(p.d.activeElement.dataset.cTwist, ""); assert.match(p.q(".paint-card-now .paint-names li").textContent, /Main: .*#d9542b.*Pro Acryl bottle/); p.q('[data-c-try="knight"]').click(); assert.match(p.q(".paint-fig").getAttribute("style"), /--armor-m:#d9542b/);
  p.q('[data-paint-tab="cards"]').click(); p.q("[data-c-plain]").click(); assert.equal(p.q(".paint-twist"), null); assert.match(p.q(".paint-card-now .paint-names li").textContent, /#5f7d3a/);
  p.change("#paint-which", "W"); assert.match(p.q(".paint-browse").textContent, /Wild · 60 cards/); p.q('[data-c-show="W03"]').click(); await p.wait(60); assert.match(p.q(".paint-card-now").textContent, /W03 · Wild.*Dark accent.*Detail:/s); assert.deepEqual(p.errors, []);
});

test("the page: draw, keep, match bottles, mix and try on", async () => {
  const p = await open({hash: "#paint"}), box = "#paint-p-cards"; assert.equal(p.q(box).innerHTML, "", "nothing is drawn until the tab opens"); p.q('[data-paint-tab="cards"]').click(); await p.wait(60);
  assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 48); p.q("[data-c-more]").click(); assert.equal(p.d.activeElement.dataset.cShow, "F49"); while (p.q("[data-c-more]")) p.q("[data-c-more]").click(); assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 260); assert.equal(p.q("[data-c-more]"), null); assert.match(p.q(".paint-card-now").textContent, /Mossy Shrine.*Pro Acryl bottle/s);
  p.q("[data-c-draw]").click(); await p.wait(60); const name = p.q(".paint-card-now h3").textContent; assert.notEqual(name, "Mossy Shrine"); assert.equal(p.d.activeElement.dataset.cDraw, "");
  p.q("[data-c-keep]").click(); p.q("#paint-which").focus(); p.change("#paint-which", "kept"); assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 1); assert.equal(p.d.activeElement.id, "paint-which"); p.q("[data-c-keep]").click(); assert.match(p.q(box).textContent, /No cards kept yet/); assert.equal(p.q("[data-c-draw]").disabled, true);
  p.change("#paint-which", "S"); assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 48); assert.match(p.q(".paint-browse").textContent, /100 cards/);
  p.q('[data-c-tint="yellow"]').click(); await p.wait(60); assert.equal(p.d.activeElement.dataset.cTint, "yellow"); const count = () => +p.q(".paint-browse").textContent.match(/(\d+) cards?$/)[1], all = count();
  assert.equal(all, C.CARDS.filter(c => c.deck === "S" && c.colors.some(x => x.tone === "yellow")).length); const mainHex = () => p.q(".paint-card-now .paint-names code").textContent; assert.equal(C.tone(mainHex()), "yellow");
  for (let i = 0; i < 12; i++) { p.q("[data-c-draw]").click(); assert.equal(C.tone(mainHex()), "yellow"); }
  p.q('[data-c-show="S01"]')?.click(); const moved = C.CARDS.find(c => c.deck === "S" && c.tone !== "yellow" && c.colors.some(x => x.tone === "yellow")); while (!p.q(`[data-c-show="${moved.id}"]`)) p.q("[data-c-more]").click(); p.q(`[data-c-show="${moved.id}"]`).click(); assert.match(p.q(".paint-card-now").textContent, /Yellow in charge.*trades places/s);
  const yellow = mainHex(); p.q('[data-c-try="ork"]').click(); assert.ok(p.q(".paint-fig").getAttribute("style").includes("--armor-m:" + yellow)); assert.match(p.q(".paint-fig").getAttribute("style"), /--skin-m:#4f8a2f/); p.q('[data-paint-tab="cards"]').click();
  p.q("#paint-only").checked = true; p.q("#paint-only").dispatchEvent(new p.w.Event("change", {bubbles: true})); assert.equal(count(), C.CARDS.filter(c => c.deck === "S" && c.tone === "yellow").length); p.q('[data-c-tint=""]').click(); assert.equal(p.q("#paint-only"), null); assert.equal(count(), 100);
  p.change("#paint-maker", "Vallejo"); await p.wait(60); assert.match(p.q(".paint-card-now").textContent, /Vallejo bottle/);
  p.q('[data-c-show="S01"]').click(); await p.wait(60); p.q('[data-c-mix="0"]').click(); assert.match(p.q(box + " .paint-mix").textContent, /Neon Alley: main/); p.q('[data-c-try="knight"]').click(); assert.equal(p.q("#paint-p-preview").hidden, false); assert.match(p.q(".paint-fig").getAttribute("style"), /--armor-m:#3a2f6b/);
  assert.deepEqual(p.errors, []);
});
