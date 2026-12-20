// N8: army commands with a CP cost (warscroll and faction-rule abilities whose cost_type is "Command", as in
// bundles compiled from the 2026-12-20 export) listed in AoS Rules in play. Synthetic rules, made up for tests.
"use strict";
const assert=require("node:assert/strict");
const X=require("../../web/aos_play.js"),R=require("./fixtures/aos_roster.js");
const lordC={...R.lord,abilities:[...(R.lord.abilities||[]),{name:"Grim Order",phase:"Combat Phase",type:"Command",cost:"1",cost_type:"Command",text:"Effect: Add 1 to hit rolls."}]};
const rulesA={...R.rulesA,faction_rules:[...R.rulesA.faction_rules,
  {name:"Old Hunger",kind:"Battle Traits",group:"Battle Traits",phase:"Hero Phase",points:"2",cost_type:"Command",text:"Effect: Heal (3)."},
  {name:"Shield Wall",kind:"Battle Formations",group:"Iron Ring",phase:"Combat Phase",points:"1",cost_type:"Command",text:"Effect: Ward 6+."},
  {name:"Other Way",kind:"Battle Formations",group:"Other Ring",phase:"Combat Phase",points:"1",cost_type:"Command",text:"Effect: none."},
  {name:"Gold Crown",kind:"Artefacts of Power",group:"Artefacts",phase:"Any Phase",points:"1",cost_type:"Command",text:"Effect: none."}]};
const A={found:[{unit:R.knights,models:5},{unit:lordC,models:1}]};
const F=X.rip.compute({},A,R.B,{rules:{A:rulesA,B:R.rulesB},formationName:{A:"Iron Ring",B:null}});
assert.deepEqual(F.A.commands.map(c=>[c.name,c.cp,c.from]),[["Grim Order",1,R.lord.name],["Old Hunger",2,"battle trait"],["Shield Wall",1,"Iron Ring"]]);
assert.deepEqual(F.B.commands,[]);
const L=X.rip.lines(F,{A:"Testers",B:"Others"}).join("\n");
assert.match(L,/Testers army commands \(command point cost from the rules data; they share the round's CP with the core commands\): Grim Order \(1 CP, Combat Phase; Blood Lord\); Old Hunger \(2 CP, Hero Phase; battle trait\); Shield Wall \(1 CP, Combat Phase; Iron Ring\)\./);
assert.doesNotMatch(L,/Others army commands/);
// without the rules (older callers) only the warscroll commands are listed
assert.equal(X.rip.compute({},A,R.B,{}).A.commands.length,1);
// N11: an artefact the list gives the Blood Lord, when it is a command, is listed with its bearer
const A2={found:[{unit:R.knights,models:5},{unit:lordC,models:1,enhs:["Gold Crown"]}]};
const F2=X.rip.compute({},A2,R.B,{rules:{A:rulesA,B:R.rulesB},formationName:{A:null,B:null}});
assert.deepEqual(F2.A.commands.map(c=>[c.name,c.from]),[["Grim Order",R.lord.name],["Old Hunger","battle trait"],["Gold Crown",R.lord.name+", artefact of power"]]);
assert.ok(!F.A.commands.some(c=>c.name==="Gold Crown"),"not listed when the list does not take it");
console.log("aos army commands: ok");
