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
  assert.equal(d.unsupported.length, 2);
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
    assert.match(doc.querySelector("[data-overlay-unsupported]").textContent, /Line of sight · not modelled/);
  } finally { delete global.WHGameScreen; }
});
