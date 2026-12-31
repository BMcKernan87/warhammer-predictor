// Paint: the color triangle on the painter's wheel, alone and in the real page.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const P = require("../../web/paint.js"), {open} = require("./fixtures/page.js");
const ids = id => P.triad(id).map(h => h.id);

test("the triangles are the ones taught in art", () => {
  assert.deepEqual(ids("red"), ["red", "blue", "yellow"]);
  assert.deepEqual(ids("orange"), ["orange", "violet", "green"]);
  assert.deepEqual(ids("yellow-orange"), ["yellow-orange", "red-violet", "blue-green"]);
  assert.deepEqual(ids("red-orange"), ["red-orange", "blue-violet", "yellow-green"]);
  assert.equal(P.triad("beige"), null); assert.equal(P.triad(null), null);
});

test("every corner of a triangle gives the same triangle", () => {
  assert.equal(new Set(P.HUES.map(h => h.id)).size, 12);
  for (const h of P.HUES) for (const other of ids(h.id)) assert.deepEqual(ids(other).sort(), ids(h.id).sort());
});

test("the page: pick by button or wheel, and the choice is remembered", async () => {
  const p = await open({hash: "#paint"}), names = () => [...p.d.querySelectorAll(".paint-chip b")].map(b => b.textContent);
  assert.equal(p.q("#v-paint").hidden, false);
  assert.deepEqual(names(), ["Red", "Blue", "Yellow"]);
  p.q('button[data-paint-pick="green"]').click();
  assert.deepEqual(names(), ["Green", "Orange", "Violet"]);
  assert.deepEqual([...p.d.querySelectorAll('.paint-picks [aria-pressed="true"]')].map(b => b.dataset.paintPick), ["green"]);
  assert.equal(p.q(".paint-tri").getAttribute("points").split(" ").length, 6);
  p.q('path[data-paint-pick="blue"]').dispatchEvent(new p.w.MouseEvent("click", {bubbles: true}));
  assert.deepEqual(names(), ["Blue", "Yellow", "Red"]);
  assert.equal(p.w.localStorage.getItem(P.KEY), "blue");
  assert.deepEqual(p.errors, []);
  const again = await open({hash: "#paint", storage: {[P.KEY]: "violet"}});
  assert.equal(again.q(".paint-main b").textContent, "Violet");
  const bad = await open({hash: "#paint", storage: {[P.KEY]: "beige"}});
  assert.equal(bad.q(".paint-main b").textContent, "Red");
});
