const assert=require("node:assert/strict");
const M=require("../../web/mission_planner.js"),deck=require("../../web/missions_40k.json");
assert.deepEqual([...M.rules].sort(),Object.keys(deck.primaries).sort());
assert.deepEqual(M.pair(deck,"Purge the Foe","Disruption").possibilities,[{a:"Purge the Foe",b:"Disruption",A:"Punishment",B:"Delaying Action"}]);
assert.equal(M.pair(deck,"","").possibilities.length,25);
assert.equal(M.pair(deck,"Purge the Foe","").possibilities.length,5);
const score=(mission,round,window,facts,priorTotal=0,priorRound=0)=>M.evaluate({mission,round,window,facts,priorTotal,priorRound});
assert.equal(score("Battlefield Dominance",2,"command",{own:3,home:1,nonHome:2}).awarded,13);
assert.equal(score("Battlefield Dominance",2,"own-end",{own:3,opp:2},13,13).awarded,2);
assert.equal(score("Battlefield Dominance",5,"command",{}).awarded,0);
assert.equal(score("Battlefield Dominance",5,"own-end",{own:3,home:1,nonHome:2},40,0).awarded,5);
assert.equal(score("Punishment",1,"opponent-end",{condemnedLeft:1}).awarded,5);
assert.equal(score("Punishment",2,"own-end",{condemnedLeft:1},12,12).awarded,3);
assert.equal(score("Punishment",5,"battle-end",{enemyHome:1},35,15).awarded,8);
assert.equal(score("Punishment",5,"battle-end",{enemyHome:1},43,15).awarded,2);
assert.equal(score("Punishment",1,"own-end",{}).awarded,null);
assert.equal(score("Punishment",1,"own-end",{condemnedLeft:0}).awarded,0);
assert.equal(score("Punishment",1,"own-end",{condemnedLeft:1},null,null).awarded,null);
assert.equal(score("Delaying Action",2,"command",{nonHomes:0}).awarded,0);
assert.equal(score("Surveil the Foe",1,"own-end",{surveilQualifying:1}).awarded,4);
assert.equal(score("Surveil the Foe",2,"own-end",{surveilQualifying:1,noEnemyMarkers:1}).awarded,9);
assert.equal(score("Consecrate",1,"own-end",{consecrated:3}).awarded,6);
assert.equal(score("Reconnaissance Sweep",1,"own-end",{quarters:4,kills:2}).awarded,8);
assert.equal(score("Triangulation",5,"own-end",{nonHome:1,triangulated:3}).awarded,14);
assert.equal(score("Outmanoeuvre",4,"command",{}).awarded,0);
assert.equal(score("Outmanoeuvre",4,"own-end",{enemyHome:1,nonHome:2}).awarded,15);
assert.equal(score("Sabotage",1,"own-end",{sabotage:2,sabotageEnemyTerritory:1}).awarded,8);
assert.equal(score("Sabotage",1,"own-end",{sabotage:1,sabotageEnemyTerritory:2}).status,"invalid");
assert.equal(score("Meatgrinder",2,"own-end",{kills:2,previousLosses:0}).awarded,null);
assert.equal(score("Meatgrinder",2,"own-end",{kills:2,previousLosses:0}).lowerBound,8);
assert.equal(score("Punishment",2,"battle-end",{}).status,"invalid");
const rows=[{id:"H1",kind:"homeA",controller:"A",startController:"A",territory:"A"},{id:"H2",kind:"homeB",controller:"B",startController:"B",territory:"B"},
{id:"C1",kind:"central",controller:"A",startController:"none",territory:"neutral"},{id:"E1",kind:"expansion",controller:"B",startController:"A",territory:"A"},{id:"E2",kind:"expansion",controller:"A",startController:"B",territory:"B"}];
const f=M.objectiveFacts(rows,"A");
assert.deepEqual(f,{own:3,opp:2,home:1,enemyHome:0,nonHome:2,nonHomes:2,central:1,expansion:1,enemyTerritory:1,newNonHome:2});
assert.equal(M.objectiveFacts(rows.map((r,i)=>i===2?{...r,controller:null}:r),"A").central,null);
const units=[{id:"B1",onTable:true,nearObjective:true,killedFriendlyPrevious:false},{id:"B2",onTable:true,nearObjective:false,killedFriendlyPrevious:false},{id:"B3",onTable:false}];
assert.equal(M.condemn(units,["B1"]).status,"eligible");
assert.equal(M.condemn(units,["B2"]).status,"invalid");
assert.equal(M.condemn(units,["B3"]).status,"invalid");
assert.equal(M.condemn(units,["B1","B1"]).status,"invalid");
const no=units.map(u=>({...u,nearObjective:false,killedFriendlyPrevious:false}));
assert.equal(M.condemn(no,["B2"]).status,"eligible");
assert.equal(M.condemn(no,["B1","B2"]).status,"invalid");
assert.equal(M.condemn(no.map((u,i)=>i===0?{...u,nearObjective:null}:u),["B2"]).status,"conditional");
assert.equal(M.compare(score("Punishment",1,"own-end",{condemnedLeft:0}),score("Punishment",1,"own-end",{condemnedLeft:1})).delta,5);
for(const m of M.rules)for(let r=1;r<=5;r++)for(const w of ["command","own-end","opponent-end",...(r===5?["battle-end"]:[])]){
  const keys=M.required(m,r,w), facts=Object.fromEntries(keys.map(k=>[k,0]));
  assert.notEqual(score(m,r,w,facts).status,"invalid",m+" "+r+" "+w);
}
// Every primary that scores an action defines it: phase, who, and when it completes (2026-12-09).
for(const m of ["Triangulation","Gather Intel","Vital Link","Extract Relic","Vanguard Operation","Sabotage"]){
  const a=deck.primaries[m].find(l=>l.when==="Action");
  assert.ok(a&&/Shooting phase/.test(a.what)&&/one unit/.test(a.what)&&/Completes at the end of your turn/.test(a.what),m+" action defined");
}
console.log("25 primary cards, timing, caps, observation gaps, and Punishment target selection passed");
