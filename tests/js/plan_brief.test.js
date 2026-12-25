// The matchup plan opens with five plain lines picked from both lists.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const L = require("../../web/learning.js");
const own = [{name: "Boyz", oc: 40, outputShare: .1, tags: [], move: 6}, {name: "Meganobz", oc: 6, outputShare: .5, tags: [], move: 5},
  {name: "Gretchin", oc: 20, points: 40, tags: ["screen"], move: 6}];
const enemy = [{name: "Immortals", oc: 22, outputShare: .1, tags: [], move: 5}, {name: "C'tan", oc: 4, outputShare: .3, tags: [], move: 10}];

test("names what to deal with first, protect and score with, their play and your answer", () => {
  const b = Object.fromEntries(L.brief({game: "40k", own, enemy}));
  assert.deepEqual(Object.keys(b), ["Deal with first", "Protect", "Score with", "Their best play", "Your answer"]);
  assert.match(b["Deal with first"], /^C'tan\..*30%/); assert.match(b.Protect, /^Meganobz\..*50%/); assert.match(b["Score with"], /^Boyz\. It brings 40 OC\.$/);
  assert.equal(b["Their best play"], "Contest your marker with Immortals (22 OC). Send C'tan round the side (Move 10″).");
  assert.equal(b["Your answer"], "Screen with Gretchin. Hold Meganobz back, then hit C'tan when it commits.");
});
test("a stronger reserve is named, and nothing is invented for what was not measured", () => {
  const b = Object.fromEntries(L.brief({game: "aos", own, enemy: [...enemy, {name: "Wraiths", oc: 9, outputShare: .6, deploy: "reserves", tags: []}]}));
  assert.match(b["Deal with first"], /C'tan/); assert.match(b["Their best play"], /Bring in Wraiths \(60% of their damage\) from reserve/); assert.match(b["Score with"], /40 Control/);
  assert.deepEqual(L.brief({game: "40k", own: [{name: "A", tags: []}], enemy: [{name: "B", tags: []}]}), []);
  const one = Object.fromEntries(L.brief({game: "40k", own: [{name: "Solo", oc: 5, outputShare: 1, tags: []}], enemy}));
  assert.match(one["Score with"], /Solo.*also your hardest hitter/);
});
