// Board overlays (phase 2 R2): layers from recorded bases only, plain 2D6 charge
// odds from base edges, 9″ reserve rings, 3″ objective range, unsupported layers named.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const O = require("../../web/game_overlays.js");

const model = (id, x, y, mm = 25.4) => ({id, pos: [x, y], hp: 1, maxHp: 1, base: {shape: "round", widthMm: mm, heightMm: mm}});
function scene(game, gap = 8) {
  const unit = (side, unitName, models) => ({game, version: 1, step: 2, unitId: side, unitName, side, models});
  // 25.4 mm bases have a ½″ radius, so centres sit gap + 1″ apart.
  return {own: unit("A", "Warriors", [model("a1", 10, 20), model("a2", 10, 22)]),
    allies: [unit("C", "Scarabs", [model("c1", 5, 5)])],
    foes: [unit("B", "Boyz", [model("b1", 11 + gap, 20)]), unit("D", "Nobz", [model("d1", 50, 40)])]};
}

for (const game of ["40k", "aos"]) test(game + " · charge odds from base edges", () => {
  const d = O.layers(scene(game), [{id: "o", name: "Centre", pos: [30, 22]}]);
  const boyz = d.charges.find(c => c.unitId === "B");
  assert.ok(Math.abs(boyz.gap - 8) < 1e-9);
  assert.equal(boyz.need, 8);
  assert.equal(boyz.ways, 15);
  const nobz = d.charges.find(c => c.unitId === "D");
  assert.ok(nobz.need > 12);
  assert.equal(nobz.ways, 0);
  assert.equal(d.reserve, 9);
  assert.ok(Math.abs(d.control - (3 + 20 / 25.4)) < 1e-9);
  assert.equal(d.unsupported.length, 1);
});

test("touching bases and missing scenes", () => {
  const d = O.layers(scene("40k", 0));
  assert.equal(d.charges.find(c => c.unitId === "B").ways, null);
  assert.match(O.layers({reason: "No living source unit to inspect."}).reason, /No living/);
  assert.match(O.layers(null).reason, /No living/);
});

test("view toggles layers and lists odds", () => {
  const dom = new JSDOM('<div id="m"></div><div id="h"></div>');
  const doc = dom.window.document;
  global.WHGameScreen = require("../../web/game_screen.js");
  try {
    O.mount(doc.getElementById("m"), doc.getElementById("h"), scene("40k"), {objectives: [{id: "o", pos: [30, 22]}]});
    const svg = () => doc.querySelector("[data-overlay-board]").innerHTML;
    assert.match(svg(), /overlay-move/);
    assert.doesNotMatch(svg(), /overlay-screen/);
    assert.match(doc.querySelector("[data-overlay-charges]").textContent, /Boyz · 8″ edge to edge · needs 8\+ on 2D6 · 42%/);
    const box = doc.querySelector('[data-overlay="screen"]');
    box.checked = true;
    box.dispatchEvent(new dom.window.Event("change", {bubbles: true}));
    assert.match(svg(), /overlay-screen/);
    assert.match(doc.querySelector("[data-overlay-unsupported]").textContent, /Sight over or through terrain · not decided/);
  } finally { delete global.WHGameScreen; }
});

test("sight lines: clear past a footprint, undecided over one, decorative terrain ignored", () => {
  const wall = {name: "Ruin", x: 15, y: 15, w: 2, h: 12, kind: "impassable"}, at = (t, s = scene("40k", 12)) => O.layers(s, [], 6, t).sight.find(x => x.unitId === "B");
  assert.deepEqual([at([]).clear, at([]).of], [2, 2]);
  const over = at([wall]);
  assert.equal(over.clear, 0); assert.deepEqual(over.over, ["Ruin"]);
  assert.equal(at([{...wall, kind: "decorative"}]).clear, 2);
  // the footprint ends at y = 21: only the lower model sees past it
  const part = at([{...wall, h: 6}]);
  assert.equal(part.clear, 1); assert.deepEqual(part.over, []);
});

test("AoS retreat: the whole unit ends more than 3″ from every enemy, off terrain and other bases", () => {
  const s = scene("aos", 1), run = (allowance, terrain = [], sc = s) => { const d = O.layers(sc, [], allowance, terrain); return O.retreat(d.own, d.allies, d.foes, d.terrain, allowance); };
  assert.equal(O.retreat(...(d => [d.own, d.allies, d.foes, d.terrain, 6])(O.layers(scene("aos", 8)))).engaged, false);
  const r = run(6);
  assert.ok(r.engaged && r.best.l >= 2 && r.best.l <= 3, "about 2″ straight back from a 1″ gap");
  const d = O.layers(s), foes = d.foes.flatMap(f => f.discs);
  for (const e of r.ends) for (const m of d.own) for (const f of foes)
    assert.ok(Math.hypot(m.pos[0] + e.v[0] - f.pos[0], m.pos[1] + e.v[1] - f.pos[1]) - m.r - f.r > 3);
  assert.equal(run(1.5).best, null);
  // walled in on every side but the enemy's
  const box = [{name: "W", x: 7, y: 15, w: 1, h: 12}, {name: "N", x: 7, y: 17, w: 8, h: 1}, {name: "S", x: 7, y: 24, w: 8, h: 1}];
  assert.equal(run(12, box).best, null);
});

test("the retreat toggle draws the shifted bases", () => {
  const dom = new JSDOM('<div id="m"></div><div id="h"></div>'), doc = dom.window.document, $ = q => doc.querySelector(q);
  const tick = k => { const b = $('[data-overlay="' + k + '"]'); b.checked = true; b.dispatchEvent(new dom.window.Event("change", {bubbles: true})); };
  O.mount($("#m"), $("#h"), scene("40k", 1), {}, []);
  tick("retreat");
  assert.match($("[data-overlay-retreat]").textContent, /Fall back · Ordered Retreat: .*end unengaged.*cannot shoot, charge or start an action/);
  O.mount($("#m"), $("#h"), scene("aos", 1), {}, [{name: "Hill <b>", x: 12, y: 30, w: 4, h: 4}]);
  tick("retreat"); tick("sight");
  assert.equal(doc.querySelectorAll(".overlay-retreat").length, 2);
  assert.match($("[data-overlay-retreat]").textContent, /shift \d(\.5)?″ .*D3 mortal damage/);
  assert.match($("[data-overlay-sight]").textContent, /Boyz · 2 of 2 models/);
  assert.equal(doc.querySelectorAll(".overlay-terrain").length, 1);
});

test("40K fall back: 2″ engagement, round enemy models, or through them only by Desperate Escape", () => {
  const go = (sc, a, through, t = []) => { const d = O.layers(sc, [], a, t); return O.retreat(d.own, d.allies, d.foes, d.terrain, a, "40k", through); };
  assert.equal(go(scene("40k", 2.5), 6).engaged, false);
  const r = go(scene("40k", 1), 6);
  assert.ok(r.best.l >= 1 && r.best.l <= 1.5, "just over 1″ back from a 1″ gap");
  // walled in on three sides, one enemy model on the fourth
  const box = [{name: "W", x: 8, y: 15, w: 1, h: 12}, {name: "N", x: 8, y: 18, w: 8, h: 1}, {name: "S", x: 8, y: 23, w: 8, h: 1}], s = scene("40k", 1);
  assert.equal(go(s, 8, false, box).best, null);
  const out = go(s, 8, true, box).best;
  assert.ok(out && out.v[0] > 3, "straight through the enemy model");
});
