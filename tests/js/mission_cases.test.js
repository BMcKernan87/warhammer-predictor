// Mission exercises (phase 2 R3): kill-or-score checks with stated numbers, in
// 40K's Command-phase scoring window and AoS's end-of-turn scoring and priority.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const MC = require("../../web/mission_cases.js");
const Practice = require("../../web/practice.js");

function collect(c) {
  const out = [];
  MC.add(c, (skill, title, scene, question, choices, answer, why, cue, variant, source, extra) => out.push({skill, title, scene, choices, answer, why, variant, source, ...extra}));
  return out;
}

test("40K: one marker play, one kill, one tie, with the arithmetic shown", () => {
  const cs = collect({game: "40k", own: [{name: "Lychguard"}], enemy: [{name: "Boyz"}]});
  assert.deepEqual(cs.map(q => q.answer), [1, 0, 2]);
  assert.match(cs[0].scene, /Lychguard can either charge Boyz/);
  assert.match(cs[0].why, /2\.5 VP.*4 VP.*Killing is the worse scoring choice/);
  assert.ok(cs.every(q => q.grade === "exact" && /Command phase/.test(q.source)));
});

test("AoS: the priority roll can make the kill worth more", () => {
  const cs = collect({game: "aos", own: [], enemy: []});
  assert.deepEqual(cs.map(q => q.answer), [1, 0, 2]);
  assert.match(cs[1].scene, /two turns in a row/);
  assert.match(cs[1].why, /= 3 VP\. Scoring now is 2 VP/);
});

test("practice includes the new cases for both systems", () => {
  for (const game of ["40k", "aos"]) {
    const items = Practice.cases({game, side: "A", own: [], enemy: []});
    assert.equal(items.filter(q => /Kill the (scorer|holder)/.test(q.title)).length, 3, game);
  }
});
