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
// Charge rules read from warscrolls: hindering an enemy's charge or counting the dice of a charge roll is not a charge
// rule for this unit; an unconditional extra die is applied (3D6), one behind a condition is only listed.
const ab1=(name,text,condition)=>({name,phase:"Charge Phase",type:"",text,more:{condition}});
const mk=(name,...abs)=>({unit:{...R.knights,name,abilities:abs},models:5});
const DIE="add 1 to the number of dice rolled when making charge rolls for this unit, to a maximum of 3.";
const C={found:[
  mk("Slower",ab1("Bolas","Declare: Pick an enemy unit to be the target.\nEffect: Roll a dice. On a 3+, until the start of your next turn, subtract 1 from the number of dice rolled when making charge rolls for the target, to a minimum of 1.")),
  mk("Impact",ab1("Slam","Effect: Roll a number of dice equal to the unmodified charge roll. For each 5+, inflict 1 mortal damage on the target.")),
  mk("Brute",ab1("Brute Charge","Effect: For the rest of the turn, "+DIE,"Once Per Turn (Army), Your Charge Phase")),
  mk("Winged",ab1("On Wings","Effect: Add"+DIE.slice(3),"Passive")),
  mk("Maybe",ab1("If Angry","Declare: Pick this unit if it is damaged.\nEffect: "+DIE[0].toUpperCase()+DIE.slice(1)))]};
const cf=X.unitFacts(C,"A",{});
assert.deepEqual(cf.map(u=>u.traits.chargeMods.length),[0,0,1,1,1]);
assert.deepEqual(cf.map(u=>u.traits.chargeDice),[2,2,3,3,2]);
assert.deepEqual(cf.map(u=>u.traits.chargeOnce),[false,false,true,false,false]);
const mv=cf[0].move,gap=mv+9;
const cab=X.ab.compute({},C,R.B,{deployGap:gap});
assert.ok(Math.abs(cab.A.units.find(u=>u.name==="Brute").turn1.charge-atLeast(9,3))<1e-3);
assert.ok(Math.abs(cab.A.units.find(u=>u.name==="Slower").turn1.charge-atLeast(9,2))<1e-3);
// battle traits that let a unit run and charge, or strike first, are named with their conditions left open
const TR={faction_rules:[
  {kind:"Battle Traits",name:"Star Rays",text:"Declare: You can only use this ability if you have witnessed the asterism.\nEffect: For the rest of the turn, the target can still use SHOOT and/or CHARGE abilities even if it used a RUN ability in the same turn."},
  {kind:"Battle Traits",name:"Sworn Wrath",text:"Effect: If a target is INFANTRY, it has STRIKE-FIRST if it charged in the same turn."},
  {kind:"Battle Traits",name:"Tunnels",text:"Effect: Remove the targets from the battlefield and set them up again wholly within 6\" of a terrain feature and more than 9\" from all enemy units."},
  {kind:"Heroic Traits",name:"Not This",text:"Effect: This unit has STRIKE-FIRST."}]};
const deps={deployGap:gap,rules:{A:TR}},rt=X.rip.compute({},C,R.B,deps),out=X.rip.lines(rt,{A:"Testers",B:"Others"}).join("\n");
assert.deepEqual(rt.A.traitGrants,{runCharge:["Star Rays"],strikeFirst:["Sworn Wrath"],redeploy:["Tunnels"]});
assert.match(out,/Testers turn-1 charge with the battle trait Star Rays \(one chosen unit can run and still charge; only if the trait's conditions are met\): .*Slower [\d.]+% running first/);
assert.match(out,/the battle trait Sworn Wrath can also give it \(check its conditions\)/);
assert.match(out,/redeployment .*by the battle trait Tunnels \(check its conditions\)/);
assert.match(out,/Brute [\d.]+% on 3D6 \(one such charge a turn\)/);assert.match(out,/Winged [\d.]+% on 3D6 \[/);
assert.doesNotMatch(out,/Others turn-1 charge with the battle trait|charge rule: (Bolas|Slam)|Not This/);
console.log("aos run reach: ok");
