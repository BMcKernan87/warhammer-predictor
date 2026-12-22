// The repeated-attack chain (WHCalc.toDestroy) switches to a sparse table after a few direct steps, and the
// breakdown can do its slow part in slices. Neither may change a number.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const C = require("../../web/calc.js"), AB = require("../../web/army_breakdown.js");
const gun = x => C.parseWeapon({name: "Gun", range: "24", A: "2", skill: "3+", BS: "3+", S: "5", AP: "-1", D: "1", type: "Ranged", ...x}, "40k");
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), a + " vs " + b);

// The plain definition: repeat resolve-like steps by hand for a single-profile, one-damage weapon.
function byHand(pKill, wounds) { return wounds / pKill; }

test("one wound at a time: expected attacks are wounds / chance, long chains included", () => {
  const w = gun({}), t = {toughness: 5, save: 4, wounds: 1, models: 20, keywords: []};
  const r = C.toDestroy(w, t, "40k", {}, {per: "attack"});
  const p = (4 / 6) * (3 / 6) * (4 / 6); // hit 3+, wound 4+, save 4+ at AP-1 fails on 1-4
  near(r.expected, byHand(p, 20));
  assert.equal(r.status, "exact");
  assert.ok(r.steps > 40, "long enough to use the table");
});

test("a mixed unit gives the same chain as repeating resolve()'s own step", () => {
  const pm = [...Array(4)].map(() => ({W: 2, T: 4, save: 3, group: "body", label: "Body"})).concat([{W: 5, T: 4, save: 2, invuln: 4, group: "boss", label: "Boss", character: true, bodyguard: false}]);
  pm.slice(0, 4).forEach(p => { p.bodyguard = true; });
  const t = {toughness: 4, save: 3, wounds: 2, models: 5, modelWounds: pm.map(p => p.W), perModel: pm, keywords: []}, w = gun({D: "2", S: "8", AP: "-2"});
  const r = C.toDestroy(w, t, "40k", {}, {per: "activation", firers: 1});
  // P(alive after k activations) from resolve() with k identical volleys: E[N] is their sum.
  let sum = 0;
  for (let k = 0; k < 200; k++) {
    const alive = k ? 1 - C.resolve(Array(k).fill({weapon: w, firers: 1}), t, "40k", {}, {fixedOrder: true}).pDestroy : 1;
    sum += alive; if (alive < 1e-12) break;
  }
  near(r.expected, sum, 1e-8);
});

test("a weapon that cannot hurt the target stays impossible, and answers are copies", () => {
  const t = {toughness: 4, save: 4, wounds: 1, models: 3, keywords: []};
  assert.equal(C.toDestroy(gun({D: "0"}), t, "40k", {}, {per: "attack"}).status, "impossible");
  const a = C.toDestroy(gun({}), t, "40k", {}, {per: "attack"}); a.expected = -1;
  assert.ok(C.toDestroy(gun({}), t, "40k", {}, {per: "attack"}).expected > 0);
});

test("the breakdown warm-up yields, reports progress, and stops when the lists change", async () => {
  const unit = (name, w) => ({name, keywords: ["Infantry"], models: [{name, T: "4", Sv: "4+", W: "1", M: '6"', OC: "2", Ld: "7+"}], weapons: [{name: "Rifle", range: "24", A: "2", skill: "3+", BS: "3+", S: String(w), AP: "0", D: "1", type: "Ranged"}], abilities: [], composition: ["10 " + name]});
  const m = (n, s) => ({found: [{unit: unit(n, s), models: 10}]});
  const seen = [];
  const deps = {loadout: null};
  assert.equal(await AB.warm(m("Alpha", 4), m("Beta", 5), deps, {slice: 0, progress: (n, t) => seen.push([n, t])}), true);
  assert.deepEqual(seen.at(-1)[0], seen.at(-1)[1]);
  assert.equal(await AB.warm(m("Alpha", 4), m("Beta", 5), deps, {slice: 0, stop: () => true}), seen.at(-1)[1] ? false : true);
});
