// Card deck: sound palettes and pictures, fair drawing, and the tab in the real page.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = "../../web/", C = require(W + "paint_cards.js"), M = require(W + "paint_mix.js"), F = require(W + "paint_figure.js"), P = require(W + "paint.js"), L = require(W + "paint_log.js");
const {open} = require("./fixtures/page.js"), lab = h => M.toLab(M.toLinear(h));

test("sixty different cards, each with five colors that stay apart and span light to dark", () => {
  assert.equal(C.CARDS.length, 60); assert.equal(new Set(C.CARDS.map(c => c.id)).size, 60); assert.equal(new Set(C.CARDS.map(c => c.name)).size, 60);
  for (const c of C.CARDS) {
    const labs = c.colors.map(x => lab(x.hex)), L_ = labs.map(l => l[0]); assert.equal(labs.length, 5, c.name); for (const x of c.colors) assert.match(x.hex, /^#[0-9a-f]{6}$/);
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) assert.ok(M.difference(labs[i], labs[j]) > 10, `${c.name}: ${c.colors[i].hex} and ${c.colors[j].hex}`);
    assert.ok(Math.max(...L_) - Math.min(...L_) > 45, `${c.name}: light to dark`); assert.equal(Math.min(...L_), L_[4], `${c.name}: the dark color is the darkest`);
  }
});

test("every picture uses only its card's colors, and differs from the others", () => {
  const seen = new Set();
  for (const c of C.CARDS) { const svg = C.art(c); assert.ok(!/NaN|undefined/.test(svg), c.name); const own = new Set(c.colors.map(x => x.hex)), used = new Set(svg.match(/#[0-9a-f]{6}/g)); assert.ok([...used].every(h => own.has(h)), c.name); assert.equal(used.size, 5, `${c.name} shows all five`); assert.equal(C.art(c), svg); seen.add(svg); }
  assert.equal(seen.size, 60);
});

test("drawing goes through the whole pile before repeating", () => {
  const next = C.pile(), ten = C.CARDS.slice(0, 10), got = []; let last = ""; for (let i = 0; i < 10; i++) { last = next(ten, last).id; got.push(last); }
  assert.equal(new Set(got).size, 10); assert.notEqual(next(ten, last).id, last); assert.equal(next([], ""), null); assert.equal(C.pile()([ten[0]], ten[0].id).id, ten[0].id);
  for (const f of ["knight", "brute"]) { const start = F.start(f, P.harmony("red", "triangle")); assert.deepEqual(Object.keys(C.dress(f, ten[0], start)).sort(), Object.keys(start).sort()); }
  assert.equal(L.clean({id: "paintlog-card-x1", type: "card", card: "F01"}).card, "F01"); assert.equal(L.clean({id: "paintlog-card-x1", type: "card", card: "<b>"}), null);
  const cat = require(W + "paint_catalog.json"), list = cat.paints.map(p => ({name: p[0], hex: p[2], brand: cat.ranges[p[3]][0], kind: cat.ranges[p[3]][1]})); for (const m of C.MAKERS) assert.ok(C.ofMaker(list, m).length > 40, m);
});

test("the page: draw, keep, match bottles, mix and try on", async () => {
  const p = await open({hash: "#paint"}), box = "#paint-p-cards"; assert.equal(p.q(box).innerHTML, "", "nothing is drawn until the tab opens"); p.q('[data-paint-tab="cards"]').click(); await p.wait(60);
  assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 60); assert.match(p.q(".paint-card-now").textContent, /Mossy Shrine.*Pro Acryl bottle/s);
  p.q("[data-c-draw]").click(); await p.wait(60); const name = p.q(".paint-card-now h3").textContent; assert.notEqual(name, "Mossy Shrine"); assert.equal(p.d.activeElement.dataset.cDraw, "");
  p.q("[data-c-keep]").click(); p.q("#paint-which").focus(); p.change("#paint-which", "kept"); assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 1); assert.equal(p.d.activeElement.id, "paint-which"); p.q("[data-c-keep]").click(); assert.match(p.q(box).textContent, /No cards kept yet/); assert.equal(p.q("[data-c-draw]").disabled, true);
  p.change("#paint-which", "S"); assert.equal(p.d.querySelectorAll(box + " .paint-hand-of button").length, 30); p.change("#paint-maker", "Vallejo"); await p.wait(60); assert.match(p.q(".paint-card-now").textContent, /Vallejo bottle/);
  p.q('[data-c-show="S01"]').click(); await p.wait(60); p.q('[data-c-mix="0"]').click(); assert.match(p.q(box + " .paint-mix").textContent, /Neon Alley: main/); p.q('[data-c-try="knight"]').click(); assert.equal(p.q("#paint-p-preview").hidden, false); assert.match(p.q(".paint-fig").getAttribute("style"), /--armor-m:#3a2f6b/);
  assert.deepEqual(p.errors, []);
});
