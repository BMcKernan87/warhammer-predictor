// Prep session (phase 2 R3): eight steps from opponent to battle card; practice
// chosen in the plan's skills, unseen first; the playbook keeps mission, key units
// and threats, and the battle card prints them.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const PS = require("../../web/prep_session.js"), PF = require("../../web/portfolio.js"), PR = require("../../web/prep.js");
const W = require("../../web/coach_record.js");

const items = [
  {id: "a", skill: "Reserves", title: "R1"}, {id: "b", skill: "Reserves", title: "R2", variant: 1},
  {id: "c", skill: "Measuring", title: "M1"}, {id: "d", skill: "Denial", title: "D1"}, {id: "e", skill: "Scoring", title: "S1"},
  {id: "f", skill: "Measuring", title: "focus", focus: "scoring"}];

test("practice picks three in the plan's skills, one per skill, unseen first", () => {
  const p = PF.byId("p40-reserves");
  assert.deepEqual(PS.practiceFor(items, p.practise).map(q => q.id), ["a", "c", "d"]);
  assert.deepEqual(PS.practiceFor(items, p.practise, new Set(["a"])).map(q => q.id), ["b", "c", "d"]);
  assert.deepEqual(PS.practiceFor(items, ["Magic"]), []);
});

test("a finished session becomes a complete playbook and battle card", () => {
  const d = {opponentId: "p40-reserves", mission: "Take and Hold", keyUnits: ["Paladin Squad", "Nemesis Dreadknight"],
    theirPlan: "Teleport onto my back marker", threats: "Dreadknight threatens my Immortals", firstOpen: "Screen wide", secondOpen: "Hide deep",
    contingency: "Wraiths take the centre", factsVerified: true, plan: "Hold two, deny one"};
  assert.deepEqual(PS.missing(d), []);
  assert.deepEqual(PS.missing({}), ["an opponent", "your plan", "both turn-order openings", "their reply in each branch", "a failure plan", "verification of the facts"]);
  const pb = PS.toPlaybook(d, "40k", {id: "army-1", v: 2});
  assert.equal(pb.opponent, "Reserves and deep strike · Grey Knights");
  assert.equal(pb.firstReply, "Teleport onto my back marker");
  assert.equal(pb.focus, "Reserves");
  let t = Date.UTC(2026, 11, 16);
  const m = new Map(), s = W.create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}, now: () => t});
  s.init();
  const saved = s.savePlaybook(pb);
  assert.equal(saved.mission, "Take and Hold");
  assert.equal(saved.keyUnits, "Paladin Squad, Nemesis Dreadknight");
  const card = PR.cardText(saved, {unrecorded: true});
  assert.match(card, /MISSION: Take and Hold/);
  assert.match(card, /KEY UNITS: Paladin Squad, Nemesis Dreadknight/);
  assert.match(card, /THEY THREATEN: Dreadknight threatens my Immortals/);
});

test("the flow walks eight steps and requires a plan before saving a draft", () => {
  const dom = new JSDOM('<div id="h"></div>'), doc = dom.window.document;
  global.WHPortfolio = PF;
  try {
    const host = doc.getElementById("h"), saved = [], practised = [];
    PS.mount(host, {game: "40k", branches: PR.BRANCH["40k"], items, seen: new Set(), canLoad: false},
      {save: d => (saved.push(structuredClone(d)), "pb-1"), practise: id => practised.push(id)});
    const next = () => host.querySelector("[data-ps-next]").click();
    host.querySelector('[data-ps="opponentId"]').value = "p40-reserves";
    next();
    assert.match(host.querySelector("h3").textContent, /step 2 of 8 · Their plan/);
    next();
    for (const box of [...host.querySelectorAll("[data-ps-key]")].slice(0, 4)) box.checked = true;
    next(); next(); next(); next();
    assert.match(host.querySelector("h3").textContent, /Three practice decisions/);
    host.querySelector("[data-ps-practise]").click();
    assert.deepEqual(practised, ["a"]);
    next();
    host.querySelector("[data-ps-finish]").click();
    assert.equal(saved.length, 0);
    assert.match(host.querySelector("[data-ps-msg]").textContent, /your plan/);
    host.querySelector('[data-ps="plan"]').value = "Hold two";
    host.querySelector("[data-ps-back]").click(); host.querySelector("[data-ps-back]").click();
    host.querySelector('[data-ps="contingency"]').value = "Fall back";
    host.querySelector("[data-ps-back]").click();
    host.querySelector('[data-ps="firstOpen"]').value = "Screen"; host.querySelector('[data-ps="secondOpen"]').value = "Hide";
    next(); next(); next();
    host.querySelector("[data-ps-finish]").click();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].keyUnits.length, 3, "at most three key units");
    assert.equal(saved[0].plan, "Hold two");
  } finally { delete global.WHPortfolio; }
});

test("92 · a preset owns its selected units after leaving manual input and going back", () => {
  const host = new JSDOM('<div></div>').window.document.querySelector("div");
  const state = PS.mount(host, {game:"40k", branches: PR.BRANCH["40k"], items, seen:new Set()}, {});
  const click = key => host.querySelector("[data-ps-" + key + "]").click();
  click("next"); click("next");
  host.querySelector('[data-ps="keyText"]').value = "Manual, Old";
  click("back"); click("back");
  host.querySelector('[data-ps="opponentId"]').value = "p40-reserves";
  click("next"); click("next");
  const chosen = [...host.querySelectorAll("[data-ps-key]")].slice(0,2);
  for (const b of chosen) b.checked = true;
  click("next"); click("next"); click("back"); click("back");
  assert.deepEqual([...host.querySelectorAll("[data-ps-key]:checked")].map(x=>x.value), chosen.map(x=>x.value));
  for(let i=0;i<5;i++) click("next");
  assert.equal(PS.toPlaybook(state.d, "40k").keyUnits, chosen.map(x=>x.value).join(", "));
});

test("93 · the guided check, saved draft and ready card agree on replies and verification", () => {
  const host = new JSDOM('<div></div>').window.document.querySelector("div");
  const s = W.create({storage:null}); s.init();
  const d = {opponent:"Necrons", plan:"Stage", firstOpen:"Hide", secondOpen:"Wait", theirPlan:"Advance", contingency:"Retreat", unverified:"Reach"};
  PS.mount(host, {game:"40k"}, {save:x=>s.savePlaybook(PS.toPlaybook(x,"40k")).id}, {i:7,d});
  host.querySelector("[data-ps-finish]").click();
  const draft=s.playbooks()[0];
  assert.deepEqual(PS.missing(d), ["their reply in each branch", "verification of the facts"]);
  assert.equal(host.querySelector("[data-ps-check]").textContent, PR.readiness(draft));
  assert.ok(PR.cardText(draft).includes(PR.readiness(draft)));
  Object.assign(d, {secondReply:"Hide", factsVerified:true, unverified:""});
  const ready = s.savePlaybook({...PS.toPlaybook(d,"40k"),id:draft.id});
  assert.deepEqual(PS.missing(d), []);
  assert.match(PR.cardText(ready), /Ready · Complete/);
});
