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

const hue = hex => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  const [x, y, z] = [(.4124 * r + .3576 * g + .1805 * b) / .9505, .2126 * r + .7152 * g + .0722 * b, (.0193 * r + .1192 * g + .9505 * b) / 1.089].map(v => v > .008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  return Math.atan2(200 * (y - z), 500 * (x - y)) * 180 / Math.PI;
};
test("every color has a Citadel and a Pro Acryl paint, and one that is off in hue says so", () => {
  assert.deepEqual(Object.keys(P.PAINTS), P.HUES.map(h => h.id));
  for (const h of P.HUES) {
    const two = P.paints(h.id);
    assert.deepEqual(two.map(p => p.brand), ["Citadel", "Pro Acryl"]);
    assert.match(two[0].code, /^(Base|Layer)$/); assert.match(two[1].code, /^(\d{3}|S\d\d)$/);
    for (const p of two) {
      const off = ((hue(p.hex) - hue(h.hex) + 540) % 360) - 180;
      assert.equal(!!p.leans, Math.abs(off) > 12, `${h.id}: ${p.name} is ${off.toFixed(0)} degrees off`);
      assert.ok(Math.abs(off) < 25, p.name);
      // Round the CIELAB circle red is about 30, green 145 and blue 280 degrees.
      if (p.leans) assert.equal(p.leans, {"red-violet": "redder", violet: "redder", "blue-green": off < 0 ? "greener" : "bluer"}[h.id], p.name);
    }
  }
  const names = Object.values(P.PAINTS).flat().map(p => p[0]); assert.equal(new Set(names).size, 24);
});

test("each brand's set runs from dark to light, and a step that shifts in hue says so", () => {
  assert.deepEqual(Object.keys(P.STEPS), P.HUES.map(h => h.id));
  const seen = {};
  for (const h of P.HUES) for (const s of P.sets(h.id)) {
    const at = `${h.id}, ${s.brand}`, [dark, main, light] = s.paints;
    assert.deepEqual(s.paints.map(p => p.role), ["Shadow", "Main", "Highlight"]);
    assert.ok(P.lightness(dark.hex) < P.lightness(main.hex) && P.lightness(main.hex) < P.lightness(light.hex), at);
    for (const p of s.paints) {
      assert.match(p.code, s.brand === "Citadel" ? /^(Base|Layer)$/ : /^(\d{3}|S\d\d)$/, at);
      // The same paint has the same number and swatch wherever it appears.
      const k = s.brand + p.name, v = p.code + p.hex; assert.equal(seen[k] ??= v, v, k);
    }
    for (const p of [dark, light]) {
      const off = ((hue(p.hex) - hue(main.hex) + 540) % 360) - 180;
      assert.equal(!!p.leans, Math.abs(off) > 25, `${at}: ${p.name} is ${off.toFixed(1)} degrees off`);
    }
  }
});

test("schemes and facts follow the traditional wheel", () => {
  const set = (id, scheme) => P.harmony(id, scheme).map(h => h.id);
  assert.deepEqual(P.SCHEMES.map(s => s.id), ["triangle", "opposite", "split", "neighbors", "square"]);
  for (const [a, b] of [["red", "green"], ["blue", "orange"], ["yellow", "violet"]]) { assert.deepEqual(set(a, "opposite"), [a, b]); assert.deepEqual(set(b, "opposite"), [b, a]); }
  assert.deepEqual(set("red", "split"), ["red", "blue-green", "yellow-green"]);
  assert.deepEqual(set("red", "neighbors"), ["red", "red-violet", "red-orange"]);
  assert.deepEqual(set("red", "square"), ["red", "blue-violet", "green", "yellow-orange"]);
  assert.equal(P.harmony("red", "nope"), null);
  assert.equal(P.facts("blue").kind, "Primary"); assert.equal(P.facts("blue").from, null);
  assert.deepEqual(P.facts("green").from, ["Blue", "Yellow"]); assert.deepEqual(P.facts("blue-green").from, ["Blue", "Green"]);
  assert.equal(P.facts("orange").warm, true); assert.equal(P.facts("blue").warm, false);
  assert.equal(P.lightness("#ffffff"), 100); assert.equal(P.lightness("#000000"), 0);
  for (const h of P.HUES) { const L = P.shades(h.hex).map(x => P.lightness(x.hex)); assert.deepEqual(L, [...L].sort((a, b) => a - b), h.id); assert.equal(P.shades(h.hex)[2].hex, h.hex); }
});

test("the page: pick by button or wheel, and the choice is remembered", async () => {
  const p = await open({hash: "#paint"}), names = () => [...p.d.querySelectorAll(".paint-chip > div > b")].map(b => b.textContent);
  assert.equal(p.q("#v-paint").hidden, false);
  assert.deepEqual(names(), ["Red", "Blue", "Yellow"]);
  p.q('button[data-paint-pick="green"]').click();
  assert.deepEqual(names(), ["Green", "Orange", "Violet"]);
  assert.deepEqual([...p.d.querySelectorAll('.paint-picks [aria-pressed="true"]')].map(b => b.dataset.paintPick), ["green"]);
  assert.deepEqual([...p.d.querySelectorAll(".paint-main .paint-names b")].map(b => b.textContent), ["Caliban Green", "Warpstone Glow", "Moot Green", "Green", "Bright Green", "Bright Yellow Green"]);
  assert.equal(p.q(".paint-tri").getAttribute("points").split(" ").length, 6);
  p.q('path[data-paint-pick="blue"]').dispatchEvent(new p.w.MouseEvent("click", {bubbles: true}));
  assert.deepEqual(names(), ["Blue", "Yellow", "Red"]);
  assert.equal(p.w.localStorage.getItem(P.KEY), "blue");
  p.q('[data-paint-scheme="square"]').click();
  assert.equal(names().length, 4); assert.equal(p.w.localStorage.getItem(P.SCHEME_KEY), "square");
  assert.match(p.q(".paint-facts").textContent, /About blue.*Primary/s);
  p.q('.paint-facts [data-paint-pick="orange"]').click();
  assert.equal(names()[0], "Orange"); assert.equal(p.d.activeElement.dataset.paintPick, "orange");
  assert.deepEqual(p.errors, []);
  const again = await open({hash: "#paint", storage: {[P.KEY]: "violet"}});
  assert.equal(again.q(".paint-main b").textContent, "Violet");
  const bad = await open({hash: "#paint", storage: {[P.KEY]: "beige"}});
  assert.equal(bad.q(".paint-main b").textContent, "Red");
});
