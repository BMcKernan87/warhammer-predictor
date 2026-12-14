// Scenario contract (web/scenario_contract.js): every generated practice case for the
// four armies and the 40K/AoS mission sets meets the contract, malformed cases are
// dropped, accepted answers and grades behave, and positions never show the answer.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const S = require("../../web/scenario_contract.js"), P = require("../../web/practice.js");
const d40 = require("../../web/missions_40k.json"), daos = require("../../web/missions_aos.json");
const ab = n => ({unit: {name: n, abilities: [{name: "Rule " + n, text: "At the start of the phase."}]}});
const armies = [
  {game: "40k", ownName: "Necrons", deck: d40, setup: {ma: "Take and Hold", mb: "Take and Hold"}, own: ["C'tan Shard of the Nightbringer", "Immortals", "Canoptek Wraiths", "Skorpekh Destroyers", "Hexmark Destroyer"], enemy: ["Boyz"]},
  {game: "40k", ownName: "Orks", deck: d40, setup: {ma: "Take and Hold", mb: "Take and Hold"}, own: [{name: "Meganobz", leaders: ["Nazdreg"]}, "Boyz", "Gretchin"], enemy: ["Immortals"]},
  {game: "aos", ownName: "Orruk Warclans", deck: daos, battleplan: "Into the Fire", own: ["Kragnos, the End of Empires", "Gore-gruntas", "Ardboyz", "Weirdnob Shaman"], enemy: ["Blood Knights"]},
  {game: "aos", ownName: "Soulblight Gravelords", deck: daos, battleplan: "Into the Fire", own: ["Prince Vhordrai", "Blood Knights", "Deathrattle Skeletons", "Vampire Lord on Nightmare Steed"], enemy: ["Gore-gruntas"]}
];
const ctx = a => ({side: "A", ...a, own: a.own.map(x => typeof x === "string" ? {name: x} : x), enemy: a.enemy.map(name => ({name})), ownMatch: {found: [ab("A"), ab("B")]}});
const good = {id: "v1-x", skill: "Scoring", title: "T", scene: "A position.", question: "Which?", choices: ["One", "Two"], answer: 0,
  why: "Because one scores more than two in this position.", cue: "Count first.", source: "", grade: "exact"};

test("every generated case meets the contract for all four armies and every mission pairing", () => {
  const contexts = armies.map(ctx);
  for (const ma of d40.force_dispositions) for (const mb of d40.force_dispositions) contexts.push({...ctx(armies[0]), setup: {ma, mb}});
  for (const bp of Object.keys(daos.battleplans || {})) contexts.push({...ctx(armies[2]), battleplan: bp});
  let n = 0;
  for (const c of contexts) {
    const report = [];
    const items = P.cases({...c, contractReport: report});
    assert.deepEqual(report, [], c.ownName + " dropped cases");
    for (const q of items) {
      n++;
      assert.deepEqual(S.check(q), [], q.skill + " · " + q.title);
      assert.ok(S.GRADES[q.grade]);
      if (q.skill !== "Measuring") assert.equal(q.grade, S.gradeFor(q.skill));
      assert.ok(S.isRight(q, q.answer));
      // Information boundary: nothing in the shown position names the explanation or answer.
      assert.ok(!(q.scene + q.question).includes(q.why));
      assert.doesNotMatch(q.scene + " " + q.question, /correct|right answer|best answer/i);
    }
  }
  assert.ok(n > 300, "cases checked " + n);
});

test("malformed cases are dropped with plain reasons", () => {
  const bad = [
    {...good, answer: 2}, {...good, choices: ["One"]}, {...good, choices: ["One", "one"]}, {...good, why: ""},
    {...good, grade: "maybe"}, {...good, accepted: [1]}, {...good, accepted: [0, 0]}, {...good, accepted: [0, 1]},
    {...good, scene: "The correct answer is One."}, {...good, scene: "x " + good.why}, null
  ];
  for (const q of bad) assert.ok(S.check(q).length, JSON.stringify(q));
  const report = [];
  assert.deepEqual(S.filter([good, ...bad], report).map(q => q.id), ["v1-x"]);
  assert.equal(report.length, bad.length);
  // A missing grade is filled from the skill; unknown skills default to judgment.
  assert.equal(S.filter([{...good, grade: undefined}])[0].grade, "exact");
  assert.equal(S.gradeFor("Something new"), "judgment");
});

test("accepted answers: ties accept both, and counterexamples flip the answer", () => {
  const tie = {...good, accepted: [0, 1], tie: true};
  assert.deepEqual(S.check(tie), []);
  assert.ok(S.isRight(tie, 0) && S.isRight(tie, 1));
  assert.ok(S.isRight(good, 0) && !S.isRight(good, 1));
  const pri = P.cases(ctx(armies[2])).filter(q => q.skill === "Priority");
  assert.deepEqual(pri.map(q => q.answer), [1, 0, 1]);
  assert.deepEqual(pri.map(q => S.accepted(q)), [[1], [0], [0, 1]]);
  assert.match(pri[2].why, /Either answer is right/);
  assert.equal(pri[2].grade, "conditional");
});
