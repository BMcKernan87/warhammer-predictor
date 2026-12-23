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
  assert.equal(ui.pending(),4);
  click("[data-step-skip]");
  assert.match(text(), /arrive and charge the Wraiths/);
  assert.match(text(), /Necrons 8 · Orks 5 after 1 round/);
  click('[data-step-go="last"]');
  assert.equal(ui.pending(),5);
  click("[data-step-skip]");
  assert.equal(ui.tally().tried,1);
  assert.match(text(), /Necrons 70 · Orks 61 · winner Necrons/);
  assert.ok(el.querySelector('[data-step-go="next"]').disabled);
  // Markup in a record is shown as text.
  w.WHGameStepper.render(el, {...g, deployment: '<img src=x onerror="1">'});
  assert.equal(el.querySelector("img"), null);
});

test("the map shares the revealed cursor, holds still during a guess, and restores previous frames", () => {
  const {window: w} = new JSDOM('<div id="h"></div>', {runScripts: "outside-only"});
  for (const file of ["game_map", "game_map_view", "game_stepper"]) w.eval(fs.readFileSync(path.join(__dirname, "../../web/" + file + ".js"), "utf8"));
  const record = {game: "aos", armies: {A: {faction: "Soulblight", list: ["5 Blood Knights"]}, B: {faction: "Orruks", list: ["5 Brutes"]}},
    spatial: {version: 1, width: 60, height: 44, evidence: "Synthetic board dimensions and origin.", units: [
      {id: "A1", side: "A", name: "Blood Knights", pos: [5, 5], evidence: "Synthetic start at (5, 5)."},
      {id: "B1", side: "B", name: "Brutes", pos: [40, 22], evidence: "Synthetic start at (40, 22)."}]},
    events: [
      {round: 1, side: "A", phase: "Movement", unit: "Blood Knights", event: "moves to the next position", spatial: {unitId: "A1", to: [15, 5], evidence: "Synthetic end at (15, 5)."}},
      {round: 1, side: "B", phase: "Combat", unit: "Brutes", target: "Blood Knights", event: "destroys the Blood Knights", spatial: {unitId: "B1", targetId: "A1", targetStatus: "destroyed", evidence: "LATER DESTRUCTION"}},
      {round: 2, side: "B", phase: "Scoring", unit: "Brutes", event: "scores"}]};
  const el = w.document.getElementById("h"), ui = w.WHGameStepper.render(el, record, {guess: true});
  const map = () => el.querySelector("[data-step-map]");
  const token = () => map().querySelector('svg [data-game-map-unit="A1"]');
  const initial = token().getAttribute("transform");
  const click = sel => el.querySelector(sel).click();
  click('[data-step-go="next"]');
  assert.equal(map().dataset.mapStep, "0");
  assert.equal(token().getAttribute("transform"), initial);
  assert.doesNotMatch(map().textContent, /LATER DESTRUCTION|15″/);
  click("[data-step-reveal]");
  const moved = token().getAttribute("transform");
  assert.notEqual(moved, initial);
  assert.equal(map().dataset.mapStep, "1");
  click('[data-step-go="next"]');
  // Changing the selected unit must not reset a partially written guess.
  el.querySelector("[data-step-plan]").value = "Hold the scoring unit";
  map().querySelector('button[data-game-map-unit="A1"]').click();
  assert.equal(el.querySelector("[data-step-plan]").value, "Hold the scoring unit");
  assert.equal(token().getAttribute("transform"), moved);
  assert.doesNotMatch(map().textContent, /LATER DESTRUCTION/);
  click("[data-step-reveal]");
  assert.equal(token(), null);
  assert.match(map().textContent, /Destroyed/);
  ui.go("prev");
  assert.equal(token().getAttribute("transform"), moved);
  ui.go("first");
  assert.equal(token().getAttribute("transform"), initial);
  const seek = el.querySelector("[data-step-seek]");
  seek.value = "1"; seek.dispatchEvent(new w.Event("input", {bubbles: true}));
  assert.equal(ui.at(), 1);
  assert.equal(map().dataset.mapStep, "1");
  assert.match(map().textContent, /Age of Sigmar/);
  token().dispatchEvent(new w.KeyboardEvent("keydown", {key: "Enter", bubbles: true}));
  assert.equal(ui.at(), 1);
  assert.match(map().querySelector(".pip-gmap-detail").textContent, /Blood Knights/);
  w.WHGameStepper.render(el, {game: "40k", armies: {A: {faction: "Necrons", list: ["Immortals"]}}, events: []});
  assert.equal(map().dataset.mapStep, "0");
  assert.doesNotMatch(map().textContent, /Blood Knights|LATER DESTRUCTION/);
  assert.match(map().textContent, /Schematic|Position unknown/);
});

test("opening the replay does not announce future reserve arrival rounds", () => {
  const {window: w} = new JSDOM('<div id="h"></div>', {runScripts: "outside-only"});
  w.eval(fs.readFileSync(path.join(__dirname, "../../web/game_stepper.js"), "utf8"));
  const el = w.document.getElementById("h");
  w.WHGameStepper.render(el, g);
  assert.doesNotMatch(el.querySelector("[data-step-body]").textContent, /arrives round/);
});

test("a guess uses a visible squad badge and ambiguous transcript actors are ungraded",t=>{
  assert.equal(S.matches("Boyz","Beast Snagga Boyz"),false);
  assert.equal(S.matches("Warboss","Warboss in Mega Armour"),false);
  const {window:w}=new JSDOM("<div id='h'></div>",{runScripts:"outside-only"});
  t.after(()=>w.close());
  for (const file of ["game_map","game_stepper"]) w.eval(fs.readFileSync(path.join(__dirname,"../../web/"+file+".js"),"utf8"));
  const el=w.document.querySelector("#h");
  const row={round:1,event:"moves",unit:"Immortals",side:"A"};
  const record={game:"40k",armies:{A:{list:["Immortals","Immortals"]}},spatial:{version:1,
    units:["left","right"].map(id=>({id,name:"Immortals",side:"A"}))},
    events:[row,{...row,spatial:{unitId:"right"}},{...row,spatial:{unitId:"left"}}]};
  const ui=w.WHGameStepper.render(el,record,{guess:true});
  const choose=()=>{
    ui.go("next");
    const picker=el.querySelector("[data-step-unit]");
    assert.deepEqual([...picker.options].slice(1,3).map(o=>o.textContent),["#1 · Immortals","#2 · Immortals"]);
    picker.value="right";
    el.querySelector("[data-step-reveal]").click();
  };
  choose();assert.equal(ui.tally().tried,0);assert.match(el.textContent,/Ungraded/);
  choose();assert.equal(ui.tally().unit,1);
  choose();assert.equal(ui.tally().tried,2);assert.equal(ui.tally().unit,1);
});

test("forward jumps protect the next answer, preserve drafts on cancel and skip ungraded",t=>{
  const {window:w}=new JSDOM("<main></main>",{runScripts:"outside-only"});
  t.after(()=>w.close());
  w.eval(fs.readFileSync(path.join(__dirname,"../../web/game_stepper.js"),"utf8"));
  const q=sel=>w.document.querySelector(sel);
  const ui=w.WHGameStepper.render(q("main"),g,{guess:true});
  ui.go("next");
  q("[data-step-plan]").value="Protect the screen";
  const jump=(sel,event)=>{
    q(sel).value="5";
    q(sel).dispatchEvent(new w.Event(event,{bubbles:true}));
  };
  for (const action of [()=>q('[data-step-go="last"]').click(),()=>jump("[data-phase]","change"),
    ()=>q('[data-step-round="2"]').click(),()=>jump("[data-step-seek]","input"),
    ()=>q(".pip-stepper").dispatchEvent(new w.KeyboardEvent("keydown",{key:"End",bubbles:true}))]) {
    action();
    assert.equal(ui.pending(),1);
    assert.equal(ui.at(),0);
    assert.doesNotMatch(q("main").textContent,/fight back|infiltrate forward|stated after the game/);
    q("[data-step-cancel]").click();
    assert.equal(q("[data-step-plan]").value,"Protect the screen");
  }
  ui.go("last");q("[data-step-skip]").click();
  assert.equal(ui.at(),5);assert.equal(ui.tally().tried,0);
  assert.match(q("main").textContent,/fight back/);
});

test("duplicate, disputed and partial round scores stay scoped to the revealed rounds",t=>{
  const row={round:1,a:5,b:1};
  const record={...g,round_vp:[row,row,{round:2,a:6,b:1},{round:2,a:9,b:1}]};
  const steps=S.steps(record);
  const {vp}=S.known(record,steps,4);
  assert.deepEqual(vp,{a:5,b:1,rounds:1,partial:false});
  assert.deepEqual(S.known(record,steps,5).vp,{a:5,b:2,rounds:2,partial:true,conflicts:[2]});
  const {window:w}=new JSDOM("<main></main>",{runScripts:"outside-only"});
  t.after(()=>w.close());
  w.eval(fs.readFileSync(path.join(__dirname,"../../web/game_stepper.js"),"utf8"));
  const el=w.document.querySelector("main");
  const ui=w.WHGameStepper.render(el,{...record,round_vp:[{round:1,a:5,b:null},...record.round_vp.slice(2)]});
  ui.go(4);
  assert.match(el.textContent,/Necrons 5 · Orks — after 1 round/);
  assert.doesNotMatch(el.textContent,/conflicting scores/);
  ui.go("last");assert.match(el.textContent,/Review conflicting scores for round 2/);
});
