// Rules-change awareness (phase 2 R4): fingerprints of your units, a diff against
// the last acknowledged export, and the saved items that mention changed units.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const RW = require("../../web/rules_watch.js"), W = require("../../web/coach_record.js");

const unit = (name, cost, T = "5") => ({name, models: [{name, T}], weapons: [], abilities: [], points: [{models: "1", cost}], keywords: [name]});
const v1 = {units: [unit("Immortals", "70"), unit("Canoptek Wraiths", "110"), unit("Overlord", "85")]};
const v2 = {units: [unit("Immortals", "75"), unit("Canoptek Wraiths", "110")]};

test("names come from list lines; fingerprints change with points or profile", () => {
  assert.equal(RW.unitName("10 Immortals (140 pts)"), "Immortals");
  assert.equal(RW.unitName("• Overlord [85]"), "Overlord");
  assert.deepEqual(RW.namesIn(["10 Immortals\n• Overlord [85]\n6 Canoptek Wraiths\nNot A Unit"], v1), ["Canoptek Wraiths", "Immortals", "Overlord"]);
  assert.notEqual(RW.hash(unit("A", "70")), RW.hash(unit("A", "75")));
  assert.notEqual(RW.hash(unit("A", "70", "5")), RW.hash(unit("A", "70", "6")));
  assert.equal(RW.hash(unit("A", "70")), RW.hash(unit("A", "70")));
});

test("diff and affected items", () => {
  const old = RW.snapshot(v1, ["Immortals", "Canoptek Wraiths", "Overlord"], "s1", "2026-11-23");
  const d = RW.diff(old, v2, Object.keys(old.units));
  assert.deepEqual(d, {changed: ["Immortals"], removed: ["Overlord"]});
  const hits = RW.affected(["Immortals", "Overlord"], {
    armies: [{name: "My Necrons", versions: [{v: 2, text: "10 Immortals\nOverlord"}]}],
    playbooks: [{opponent: "Orks", plan: "Immortals hold home"}, {opponent: "Tau", plan: "Wraiths flank"}],
    experiments: [{title: "Overlord or not", target: "", hypothesis: "", before: "", after: ""}],
    notes: {"40k|necrons|immortals": {text: "Keep in cover"}, "40k|necrons|overlord": {text: ""}}});
  assert.deepEqual(hits.map(h => h.kind + ":" + h.label), ["Army:My Necrons v2", "Playbook:vs Orks", "Experiment:Overlord or not", "Unit note:Immortals"]);
  assert.equal(RW.older([{bundle: {date: "a"}}, {bundle: {date: "b"}}, {}], "b"), 1);
});

test("the record keeps acknowledged snapshots per system and faction", () => {
  const m = new Map(), s = W.create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}, now: () => 1});
  s.init();
  assert.equal(s.setRulesSeen("40k", "Necrons", {units: {Immortals: "zz"}}), true);
  assert.deepEqual(s.rulesSeen("40k", "necrons").units, {}, "non-hex fingerprints are dropped");
  s.setRulesSeen("40k", "Necrons", RW.snapshot(v1, ["Immortals"], "s1", "d1"));
  assert.equal(s.rulesSeen("40k", "Necrons").sha, "s1");
  assert.equal(s.rulesSeen("aos", "Necrons"), null);
  assert.equal(s.setRulesSeen("chess", "Necrons", {units: {}}), false);
});

test("89–90: stable stats with prior values, parsed attachments and exact versions",()=>{
  const army={id:"x",name:"Orks",game:"40k",versions:[{v:1,text:"Warboss leading 10 Boyz"},{v:2,text:"5 Meganobz"}]};
  const names=["Warboss","Boyz","Meganobz","Nobz"];
  assert.deepEqual(RW.affected(names,{armies:[army]}).map(h=>[h.id,h.v,h.units]),[["x",1,["Boyz","Warboss"]],["x",2,["Meganobz"]]]);
  for (const data of [null,{units:names.map(name=>({name}))}]) {
    assert.deepEqual(RW.affected(["Boyz"],{armies:[army],data}).map(h=>h.v),[1]);
    assert.deepEqual(RW.affected(["Nobz"],{armies:[army],data}),[]);
  }
  const stats={cost:190,move:12,control:2}, n="Blood Knights";
  const data=stats=>({game:"aos",units:[{name:n,stats}]});
  const snap=RW.snapshot(data(stats),[n]);
  assert.deepEqual(RW.diff(snap,data({move:12,control:2,cost:190}),[n]).changed,[]);
  for(const [field,to] of Object.entries({cost:210,move:10,control:3})) {
    const d=RW.diff(snap,data({...stats,[field]:to}),[n]);
    assert.deepEqual(d.details,[{name:n,field,from:stats[field],to}]);
  }
  assert.equal(snap.stats[n].cost,190);
});
