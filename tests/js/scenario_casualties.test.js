// Scenario casualty order (2026-12-22): which weapons the survivors keep. "datasheet" (the default) is the loadout for
// that many models, as before; "keep" and "lose" start from the full unit's loadout and remove the most common or the
// rarest weapons first. Synthetic squad: 4 bolters and 1 plasma gun on 5 models.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const S=require("../../web/scenario.js"),AC=require("../../web/attack_calc.js"),AB=require("../../web/army_breakdown.js"),C=require("../../web/calc.js"),R=require("../../web/rules_in_play.js");
const X=require("./fixtures/ab_roster.js");
const squad=X.unit("Squad",{n:5,pts:90,W:1,Sv:3,weapons:[X.wpn("Bolter",{A:2,BS:3,S:4,range:24}),X.wpn("Plasma gun",{A:1,BS:3,S:8,AP:3,D:2,range:24})]});
// the squad's real loadout: one plasma gun, the rest bolters; any other unit: every model has every weapon
const loadout=(u,n)=>u.name==="Squad"?new Map([["Bolter",Math.max(0,n-1)],["Plasma gun",Math.min(1,n)]]):new Map((u.weapons||[]).map(w=>[w.name,n]));
const deps={calc:C,rip:R,ab:AB,ac:AC,loadout};
const spec=c=>({game:"40k",attacker:{unit:X.boyz,models:20},target:{unit:squad,models:5},attack:"charge",reply:"ranged",casualties:c});
const at=(r,n)=>r.second.parts.find(p=>p.survivors===n);

test("keep the special weapon, lose it first, or the datasheet loadout",()=>{
  const keep=S.run(spec("keep"),deps),lose=S.run(spec("lose"),deps),sheet=S.run(spec("datasheet"),deps);
  assert.equal(keep.casualties,"keep");assert.equal(lose.casualties,"lose");assert.equal(sheet.casualties,"datasheet");
  // full strength: the same reply whatever the choice
  assert.ok(Math.abs(at(keep,5).expectedDamage-at(lose,5).expectedDamage)<1e-12);
  // 3 survivors: keep = 2 bolters + the plasma gun; lose = 3 bolters
  const UB=v=>S.unitOf("40k",squad,3,"B",{...deps,loadout:v}),UA=S.unitOf("40k",X.boyz,20,"A",deps);
  const kept=S.strike("40k",UB(()=>new Map([["Bolter",2],["Plasma gun",1]])),UA,"ranged",{},deps);
  const lost=S.strike("40k",UB(()=>new Map([["Bolter",3],["Plasma gun",0]])),UA,"ranged",{},deps);
  assert.ok(Math.abs(at(keep,3).expectedDamage-kept.expectedDamage)<1e-12,"keep: 2 bolters and the plasma gun");
  assert.ok(Math.abs(at(lose,3).expectedDamage-lost.expectedDamage)<1e-12,"lose: 3 bolters");
  assert.ok(keep.notes.some(n=>/survivors keep the special weapons/.test(n)));assert.ok(lose.notes.some(n=>/remove the special weapons first/.test(n)));
  assert.ok(!sheet.notes.some(n=>/special weapons/.test(n)));
});

test("AoS and no-reply scenarios ignore the choice",()=>{
  const r=S.run({...spec("lose"),reply:"none"},deps);assert.equal(r.status,"ok");
  const a=S.run({game:"aos",attacker:{unit:require("./fixtures/aos_roster.js").knights,models:5},target:{unit:require("./fixtures/aos_roster.js").spearmen,models:10},attack:"charge",reply:"melee",casualties:"lose"},{calc:C,aos:require("../../web/aos_play.js")});
  assert.equal(a.casualties,"datasheet");
});
