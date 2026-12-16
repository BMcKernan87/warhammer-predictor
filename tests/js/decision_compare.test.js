// Side-by-side comparison of saved alternatives (phase 2 R2). Measured rows only
// where the frame has measured markers; the rest are labelled as judgment.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const DC = require("../../web/decision_compare.js");
const Stepper = require("../../web/game_stepper.js");

function source(game, mode = "measured") {
  const unit = (id, name, side, pos) => ({id, name, side, pos, status: "active", evidence: "Fixture"});
  const g = {game, source_hash: "cmp", armies: {A: {faction: "A", list: ["Warriors"]}, B: {faction: "B", list: ["Boyz"]}},
    spatial: {version: 1, width: 60, height: 44, evidence: "Fixture", units: [unit("a", "Warriors", "A", [10, 10]), unit("b", "Boyz", "B", [20, 10])],
      objectives: [{id: "o", name: "Centre", pos: [12, 10], owner: "A", evidence: "Fixture"}]},
    events: [{eventId: "e1", round: 1, phase: "Movement", side: "A", unit: "Warriors", event: "moves"}], final: {}};
  if (mode !== "measured") for (const u of g.spatial.units) { u.region = "centre"; u.pos = null; }
  return g;
}
const rows = [
  {id: "b1", plan: {kind: "move", unitId: "a", destination: {pos: [12, 10]}, objectiveId: "o"}},
  {id: "b2", plan: {kind: "hold", unitId: "a"}}
];

test("2D6 ways match the dice", () => {
  assert.equal(DC.twoD6(2), 36);
  assert.equal(DC.twoD6(7), 21);
  assert.equal(DC.twoD6(12), 1);
});

for (const game of ["40k", "aos"]) test(game + " · measured rows from markers, judgment rows from counterplay answers", () => {
  const view = Stepper.view(source(game), 0);
  const t = DC.table(view, rows, "A", id => id === "b2" ? {answers: {flexible: "Keeps the screen", failure: "Fall back"}} : null);
  assert.equal(t.columns.length, 2);
  const row = label => t.rows.find(r => r.label === label).cells;
  assert.deepEqual(row("Scoring now").map(c => c.measured), [true, false]);
  assert.match(row("Scoring now")[0].text, /Centre · 0″/);
  assert.equal(row("Scoring now")[1].text, "No objective named");
  assert.match(row("Exposure")[0].text, /^8″ to Boyz/);
  assert.match(row("Exposure")[1].text, /^10″ to Boyz/);
  // 8″ markers: 40K needs 8 (15/36); AoS subtracts ½″ and rounds up to 8 as well.
  assert.match(row("Charge on you")[0].text, /needs at most 8 on 2D6 · at least 42% \(15\/36\)/);
  assert.match(row("Charge on you")[1].text, game === "aos" ? /at most 10 .*6\/36/ : /at most 10 .*6\/36/);
  assert.equal(row("Flexibility")[1].text, "Your note · Keeps the screen");
  assert.equal(row("Recovery")[1].text, "Your note · Fall back");
  assert.equal(row("Flexibility")[0].text, "Your judgment");
  assert.ok(row("Screening").every(c => !c.measured));
  assert.match(DC.html(t), /data-measured="yes"/);
});

test("needs two usable alternatives; unmeasured frames give no measured rows", () => {
  const view = Stepper.view(source("40k"), 0);
  assert.equal(DC.table(view, rows.slice(0, 1), "A"), null);
  const regions = Stepper.view(source("40k", "regions"), 0);
  const t = DC.table(regions, [{id: "x", plan: {kind: "hold", unitId: "a"}}, {id: "y", plan: {kind: "activate", unitId: "a"}}], "A");
  assert.ok(t.rows.every(r => r.cells.every(c => !c.measured)));
});
