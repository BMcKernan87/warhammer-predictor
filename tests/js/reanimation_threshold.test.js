// Synthetic entries only. Checks a worked scoring example against the
// Command-phase recovery helper: three Canoptek Wraiths (OC 2, W 4) and a
// Technomancer (OC 1, W 4) survive, one Wraith is missing 2 wounds and the
// opponent has 8 OC. Reanimation must restore 3 wounds to return a fourth
// Wraith and reach 9 OC before the end-of-Command-phase primary check.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const E=require("../../web/battle_exchange.js"),C=require("../../web/round_command.js");
const {unit}=require("./fixtures/ab_roster.js");
const RP=["Reanimation Protocols"];
function wraithGroup(){
  const techno=unit("Technomancer",{n:1,W:4,OC:1,ab:RP,kw:["Infantry","Character"]});
  const wraiths=unit("Canoptek Wraiths",{n:6,W:4,OC:2,ab:RP,kw:["Beast"]});
  return E.units({game:"40k",match:{found:[
    {unit:techno,models:1,role:"leader",group:1},
    {unit:wraiths,models:6,role:"bodyguard",group:1}]}})[0];
}
// Exact chance over every D3 (and optional beam D3) that the group's OC reaches the target.
function chance(g,wounds,target,beam){
  let hits=0,total=0;
  for(const roll of [1,2,3])for(const bonus of beam?[1,2,3]:[0]){
    const r=C.recovery({group:g,wounds,faction:"Necrons",roll,bonus});
    assert.equal(r.eligible,true);
    total++;if(E.alive(g,r.wounds).oc>=target)hits++;
  }
  return hits/total;
}
test("the worked example starts at 7 OC against 8",()=>{
  const g=wraithGroup();
  assert.equal(E.health(g),28);
  assert.deepEqual(E.alive(g,14),{models:4,oc:7}); // 3 Wraiths (one on 2 W) + Technomancer
  assert.deepEqual(E.alive(g,17),{models:5,oc:9}); // 3 wounds: repair, then return a Wraith on 1 W
  assert.deepEqual(E.alive(g,16),{models:4,oc:7});
});
test("reaching 9 OC is 1 in 3 without the Reanimator beam and 8 in 9 with it",()=>{
  const g=wraithGroup();
  assert.equal(chance(g,14,9,false),1/3);
  assert.equal(chance(g,14,9,true),8/9);
});
test("recoveryOdds gives the same answer the page shows before rolling",()=>{
  const g=wraithGroup(),args={group:g,wounds:14,faction:"Necrons"};
  const plain=C.recoveryOdds(args),beam=C.recoveryOdds({...args,beam:true});
  assert.deepEqual(plain.start,{models:4,oc:7});
  assert.equal(plain.outcomes.length,3);
  assert.equal(beam.outcomes.length,9);
  assert.equal(plain.ocAtLeast(9),1/3);
  assert.equal(beam.ocAtLeast(9),8/9);
  assert.equal(plain.returnChance,1/3);
  assert.equal(C.recoveryOdds({...args,faction:"Orks"}),null);
  assert.equal(C.recoveryOdds({...args,wounds:99}),null);
});
