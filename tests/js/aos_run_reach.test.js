// N7: run reach in the AoS tools (web/aos_play.js): run and run-then-charge odds against brute-force dice, the
// threat fields, and the Army breakdown / Rules in play lines. Synthetic roster (fixtures/aos_roster.js).
"use strict";
const assert=require("node:assert/strict");
const X=require("../../web/aos_play.js"),R=require("./fixtures/aos_roster.js");
const T=X.tactics;
const atLeast=(n,dice)=>{let c=0,t=0;const go=(k,s)=>{if(!k){t++;if(s>=n)c++;return;}for(let f=1;f<=6;f++)go(k-1,s+f);};go(dice,0);return c/t;};
for(let b=0;b<=8;b+=0.5){const need=Math.ceil(b);assert.equal(T.runChance(b),need<=1?1:need>6?0:(7-need)/6,"run "+b);assert.equal(T.runChance(b,true),need>6?0:1);}
for(let d=0;d<=20;d+=0.5){
  const need=Math.ceil(d-0.5);
  assert.ok(Math.abs(T.runChargeChance(d)-(need<=3?1:atLeast(need,3)))<1e-12,"run + 2D6 at "+d);
  assert.ok(Math.abs(T.runChargeChance(d,2,0,true)-T.chargeChance(Math.max(0,d-6),2,0))<1e-12);
}
assert.ok(Math.abs(T.runChargeChance(11)-0.5)<1e-12,"D6 + 2D6 of 11 or more is half");
// threat fields
const runner={...R.knights,abilities:[...(R.knights.abilities||[]),{name:"Headlong",phase:"Movement Phase",type:"Passive",text:"This unit can use a RUN ability and still use CHARGE abilities later in the turn."}]};
const facts=X.unitFacts({found:[{unit:runner,models:5},{unit:R.knights,models:5}]},"A",{});
const [a,b]=facts.map(X.threatOf);
assert.equal(a.run50,a.move+4);assert.equal(a.runDouble,a.move+6);assert.equal(a.runCharge50,a.move+11.5);assert.ok(a.notes.includes("can run and charge"));
assert.equal(b.runCharge50,null);assert.equal(b.run50,b.move+4);
// Army breakdown and Rules in play carry them (turn-1 run-and-charge only for the runner)
const A={found:[{unit:runner,models:5},{unit:R.knights,models:5}]};
const ab=X.ab.compute({},A,R.B,{deployGap:24});
const ua=ab.A.units.find(u=>u.name===runner.name&&u.turn1.runCharge!=null);
assert.ok(ua,"runner has a turn-1 run-and-charge chance");
assert.ok(Math.abs(ua.turn1.runCharge-T.runChargeChance(24-ua.threat.move))<1e-3);
assert.ok(ab.A.units.some(u=>u.turn1&&u.turn1.runCharge==null));
const block=X.ab.factsBlock(ab,{A:"Testers",B:"Others"});
assert.match(block,/run \d+" \(50%\) \/ \d+" At the Double/);assert.match(block,/run and charge \d+(\.5)?"/);assert.match(block,/running first, \d+(\.\d)?% with At the Double/);
const rip=X.rip.compute({lay:"Into the Fire"},A,R.B,{deployGap:24,deck:require("../../web/missions_aos.json"),battleplan:"Into the Fire"});
const lines=X.rip.lines(rip,{A:"Testers",B:"Others"}).join("\n");
assert.match(lines,/turn-1 charge across 24".*running first/);
console.log("aos run reach: ok");
