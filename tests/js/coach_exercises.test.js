// The two first R1 exercises. Their answers come from the same helpers as the
// replay and the AoS tools, and the worked numbers are pinned here by hand.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const P = require("../../web/practice.js");
const C = require("../../web/round_command.js"), E = require("../../web/battle_exchange.js");
const {unit} = require("./fixtures/ab_roster.js");

const necron = {game: "40k", side: "A", ownName: "Necrons", own: [{name: "Immortals"}], enemy: [{name: "Boyz"}]};
test("the beam exercise: 1 in 3 alone and 8 in 9 with the beam, then 2 in 3 and certain", () => {
  const [a, b] = P.cases(necron).filter(q => q.skill === "Resources");
  assert.equal(a.variant, 0); assert.equal(b.variant, 1);
  assert.equal(a.title, b.title);
  assert.equal(a.choices[a.answer], "Yes · the beam makes it likely");
  assert.match(a.why, /Reanimation alone: 1 in 3\. With the beam: 8 in 9\./);
  assert.equal(b.choices[b.answer], "No · Reanimation alone is enough");
  assert.match(b.why, /Reanimation alone: 2 in 3\. With the beam: certain\./);
  // Same answer from the replay helper on the hand-built test fixture.
  const RP = ["Reanimation Protocols"];
  const g = E.units({game: "40k", match: {found: [
    {unit: unit("Technomancer", {n: 1, W: 4, OC: 1, ab: RP, kw: ["Infantry", "Character"]}), models: 1, role: "leader", group: 1},
    {unit: unit("Canoptek Wraiths", {n: 6, W: 4, OC: 2, ab: RP, kw: ["Beast"]}), models: 6, role: "bodyguard", group: 1}]}})[0];
  assert.equal(C.recoveryOdds({group: g, wounds: 15, faction: "Necrons"}).ocAtLeast(9), 2 / 3);
  assert.equal(C.recoveryOdds({group: g, wounds: 15, faction: "Necrons", beam: true}).ocAtLeast(9), 1);
});
test("the beam exercise appears only for a Necron army", () => {
  assert.equal(P.cases({...necron, ownName: "Orks"}).filter(q => q.skill === "Resources").length, 0);
  assert.equal(P.cases({...necron, game: "aos"}).filter(q => q.skill === "Resources").length, 0);
});
test("the AoS commit exercise: hold at 9 inches, charge at 7", () => {
  for (const [own, enemy, name] of [[[{name: "Gore-gruntas"}], [{name: "Deathrattle Skeletons"}], "Gore-gruntas"],
    [[{name: "Blood Knights"}], [{name: "Ardboyz"}], "Blood Knights"]]) {
    const [a, b] = P.cases({game: "aos", side: "A", own, enemy}).filter(q => q.skill === "Trading");
    assert.match(a.scene, new RegExp(name));
    // 9": need 9+ on 2D6 = 10/36. 0.2778*4 - 0.7222*3 = -1.06.
    assert.equal(a.choices[a.answer], "Hold back");
    assert.match(a.why, /needs 9\+ on 2D6.*27\.8%.*−1\.06 VP/);
    // 7": need 7+ = 21/36. 0.5833*4 - 0.4167*3 = +1.08.
    assert.equal(b.choices[b.answer], "Charge now");
    assert.match(b.why, /needs 7\+ on 2D6.*58\.3%.*\+1\.08 VP/);
  }
});
