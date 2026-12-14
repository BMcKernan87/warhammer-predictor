// Step through an extracted game record (web/game_stepper.js): order, hidden future,
// scores and losses only from completed rounds, guess mode and keyboard. Synthetic record.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const S = require("../../web/game_stepper.js");
const g = {title: "Necrons vs Orks", game: "40k", first_turn: "A",
  armies: {A: {faction: "Necrons", list: ["10x Immortals", "Canoptek Wraiths (6)", "Hexmark Destroyer"]}, B: {faction: "Orks", list: ["20 Boyz", "Meganobz x3"]}},
  deployment: "Necrons hold the centre. Orks keep Meganobz back.", reserves: [{side: "B", unit: "Meganobz", arrived_round: 2}],
  events: [
    {round: 1, side: "A", phase: "Movement", unit: "Immortals", event: "move onto the centre objective", objective: "Centre"},
    {round: 1, side: "B", phase: "Shooting", unit: "Boyz", event: "shoot the Immortals", target: "Immortals", result: "two models lost"},
    {round: 0, side: "B", phase: "Deployment", unit: "Boyz", event: "infiltrate forward"},
    {round: 2, side: "B", phase: "Charge", unit: "Meganobz", event: "arrive and charge the Wraiths", target: "Canoptek Wraiths", ts: "41:10"},
    {round: 2, side: "A", phase: "Fight", unit: "Canoptek Wraiths", event: "fight back", result: "destroyed"},
    {side: "A", phase: "Scoring", unit: "", event: ""}
  ],
  destroyed: [{side: "A", unit: "Canoptek Wraiths", round: 2, by: "Meganobz"}],
  round_vp: [{round: 1, a: 8, b: 5}, {round: 2, a: 4, b: null}],
  final: {a: 70, b: 61, winner: "A", verified: true, note: "stated after the game"}};

test("steps keep deployment first and drop empty events", () => {
  const s = S.steps(g);
  assert.equal(s.length, 6);
  assert.deepEqual(s.map(x => x.kind === "deploy" ? "deploy" : x.unit), ["deploy", "Boyz", "Immortals", "Boyz", "Meganobz", "Canoptek Wraiths"]);
  assert.equal(s[1].event, "infiltrate forward");
  assert.equal(s[0].reserves[0].round, 2);
  assert.equal(S.steps({}).length, 1);
});

test("only completed rounds count toward score and losses; the result waits for the end", () => {
  const s = S.steps(g);
  const r1 = S.known(g, s, 2), r2 = S.known(g, s, 4), end = S.known(g, s, 5);
  assert.deepEqual([r1.vp.a, r1.vp.b, r1.vp.rounds, r1.destroyed.length, r1.final], [0, 0, 0, 0, null]);
  assert.deepEqual([r2.vp.a, r2.vp.b, r2.vp.rounds, r2.destroyed.length, r2.final], [8, 5, 1, 0, null]);
  assert.equal(end.vp.partial, true);
  assert.equal(end.destroyed[0].unit, "Canoptek Wraiths");
  assert.equal(end.final.a, 70);
});

test("unit lists strip counts; guesses match loosely", () => {
  assert.deepEqual(S.units(g, "A"), ["Canoptek Wraiths", "Hexmark Destroyer", "Immortals"]);
  assert.deepEqual(S.units(g, "B"), ["Boyz", "Meganobz"]);
  assert.ok(S.matches("Meganobz", "Meganobz with Nazdreg"));
  assert.ok(!S.matches("Boyz", "Meganobz"));
  assert.ok(!S.matches("", "Boyz"));
});

test("the stepper hides later moves, supports guessing and the keyboard", () => {
  const {window: w} = new JSDOM('<div id="h"></div>', {runScripts: "outside-only"});
  w.eval(fs.readFileSync(path.join(__dirname, "../../web/game_stepper.js"), "utf8"));
  const el = w.document.getElementById("h"), ui = w.WHGameStepper.render(el, g);
  const text = () => el.textContent;
  assert.match(text(), /Necrons hold the centre/);
  assert.doesNotMatch(text(), /arrive and charge|70|stated after the game|fight back/);
  const click = sel => el.querySelector(sel).click();
  click('[data-step-go="next"]');
  assert.match(text(), /infiltrate forward/);
  const box = el.querySelector(".pip-stepper");
  box.dispatchEvent(new w.KeyboardEvent("keydown", {key: "ArrowRight", bubbles: true}));
  assert.match(text(), /move onto the centre objective/);
  // Guess mode: the next move is withheld until revealed.
  const guess = el.querySelector("[data-step-guess]"); guess.checked = true; guess.dispatchEvent(new w.Event("change"));
  click('[data-step-go="next"]');
  assert.equal(ui.pending(), 3);
  assert.doesNotMatch(el.querySelector("[data-step-body]").textContent, /shoot the Immortals/);
  assert.match(el.querySelector("[data-step-body]").textContent, /Round 1 · Orks · Shooting/);
  el.querySelector("[data-step-unit]").value = "Boyz";
  click("[data-step-reveal]");
  assert.match(text(), /shoot the Immortals/);
  assert.match(text(), /You named the unit/);
  assert.equal(JSON.stringify(ui.tally()), JSON.stringify({tried: 1, unit: 1}));
  // Previous cancels a pending guess without skipping back.
  click('[data-step-go="next"]');
  click('[data-step-go="prev"]');
  assert.equal(ui.at(), 3);
  assert.equal(ui.pending(), null);
  click('[data-step-round="2"]');
  assert.match(text(), /arrive and charge the Wraiths/);
  assert.match(text(), /Necrons 8 · Orks 5 after 1 round/);
  click('[data-step-go="last"]');
  assert.match(text(), /Necrons 70 · Orks 61 · winner Necrons/);
  assert.ok(el.querySelector('[data-step-go="next"]').disabled);
  // Markup in a record is shown as text.
  w.WHGameStepper.render(el, {...g, deployment: '<img src=x onerror="1">'});
  assert.equal(el.querySelector("img"), null);
});
