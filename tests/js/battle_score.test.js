// Post-exchange control and scoring. Inputs are hypothetical snapshots.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const score=require("../../web/battle_score.js").evaluate;
const deck=require("../../web/missions_40k.json"),book=require("../../web/missions_aos.json");
const base=Object.freeze({game:"40k",round:3,deck,first:"enemy",marker:"centre",prior:"enemy",
  ownHome:true,enemyHome:true,ownOther:0,enemyOther:0,ownPrior:0,enemyPrior:0,ownRound:0,enemyRound:0,
  ownOC:8,enemyOC:7,ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance"});
const aos=Object.freeze({...base,game:"aos",deck:book,ownMission:"Into the Fire",enemyMission:"Into the Fire",
  ownTactics:0,enemyTactics:0});
function check(c,control,own,enemy){
  const r=score(c);
  assert.deepEqual([r.control,r.own,r.enemy],[control,own,enemy],r.notes.join(" "));
  for(const side of ["own","enemy"]){
    if(r[side]!=null){
      assert.equal(r[side+"Lower"],r[side]);
      assert.equal(r[side+"Upper"],r[side]);
    }
  }
  return r;
}
assert.equal(check(base,"own",8,3).ownWindow,"command");
check({...base,first:"unknown",ownOther:1,enemyOther:1},"own",13,8);
check({...base,ownOC:4,enemyOC:8},"enemy",3,8);
check({...base,ownOC:7},"neutral",3,3);
check({...base,ownOC:0,enemyOC:0},"neutral",3,3);
check({...base,ownOC:7,secured:"own"},"own",8,3);
check({...base,ownOC:7,secured:"enemy"},"enemy",3,8);
check({...base,ownOC:null},"unknown",null,null);
check({...base,enemyOC:""},"unknown",null,null);
check({...base,enemyOC:-1},"unknown",null,null);
check({...base,marker:"enemyHome",enemyHome:true,ownOther:1},"own",13,0);
check({...base,marker:"home",ownHome:false,ownOther:2},"own",13,3);
check({...base,marker:"home",ownHome:true,ownOther:2,enemyOC:9},"enemy",6,8);
check({...base,marker:"home",ownHome:true,ownOther:2,enemyOC:8},"neutral",6,3);
check({...base,marker:"expansion",ownHome:false,ownOther:1},"own",6,3);
check({...base,ownOther:2,enemyOther:1},"own",null,null);
check({...base,centres:2,ownOther:2,enemyOther:1},"own",15,8);
for(const patch of [{round:0},{round:6},{round:1.5},{ownHome:null},{ownOther:-1},{enemyOther:null},{marker:"unknown"}]){
  check({...base,...patch},"own",null,null);
}
check({...base,ownPrior:43,ownRound:0,enemyPrior:35,enemyRound:14},"own",2,1);
check({...base,ownPrior:45,ownRound:15},"own",0,3);
check({...base,ownPrior:null,ownRound:0},"own",null,3);
check({...base,ownPrior:1,ownRound:2},"own",null,3);
check({...base,ownPrior:46,ownRound:0},"own",null,3);
check({...base,ownMission:"Not selected"},"own",null,3);
check({...base,ownMission:"Immovable Object",enemyMission:"Unstoppable Force"},"own",5,0);
check({...base,round:1},"own",2,0);
assert.equal(check({...base,round:5},"own",8,3).enemyWindow,"own-end");
// No territory, action or kill assumptions inferred from surviving OC alone.
const partial=check({...base,round:5,ownMission:"Unstoppable Force",ownPrior:36},"own",null,3);
assert.equal(partial.ownLower,4);assert.equal(partial.ownUpper,9);
assert.match(partial.notes.join(" "),/destroyed/i);
check({...base,ownMission:"Determined Acquisition"},"own",null,3);
check({...base,marker:"enemyHome",ownMission:"Determined Acquisition"},"own",9,0);
check({...base,ownMission:"Vital Link",marker:"expansion",ownOther:1},"own",null,3);
check({...base,ownMission:"Vital Link",marker:"centre",ownOther:1},"own",8,3);
for(const mission of Object.keys(deck.primaries)){
  for(let round=1;round<=5;round++){
    const s=score({...base,round,ownMission:mission});
    if(s.own!=null)assert.ok(s.own>=0&&s.own<=15,mission);
    else assert.ok(s.notes.length);
  }
}

check(aos,"own",10,3);
check({...aos,ownOC:7,prior:"enemy"},"enemy",3,10);
check({...aos,ownOC:0,enemyOC:0,prior:"own"},"own",10,3);
check({...aos,ownOC:7,prior:"neutral"},"neutral",3,3);
check({...aos,ownOC:7,prior:null},"unknown",null,null);
const blank=check({...aos,ownTactics:null,enemyOther:1},"own",null,6);
assert.equal(blank.ownLower,6);assert.equal(blank.ownUpper,16);
check({...aos,ownTactics:1,enemyOther:1},"own",11,6);
check({...aos,ownTactics:2,enemyOther:1},"own",16,6);
check({...aos,ownTactics:"",enemyOther:1},"own",null,6);
check({...aos,ownMission:"",enemyMission:""},"own",null,null);
check({...aos,enemyMission:"Warped Ruins"},"own",null,null);
const byName=(name,extra)=>({...aos,ownMission:name,enemyMission:name,...extra});
check(byName("Bloodstained Coasts",{round:1}),"own",10,3);
check(byName("Bloodstained Coasts",{round:3}),"own",null,null);
const incomplete=check(byName("Caverns of Slaughter"),"own",null,null);
assert.equal(incomplete.ownLower,6);assert.equal(incomplete.ownUpper,null);
assert.match(incomplete.notes.join(" "),/pair of objectives/);
check(byName("Caverns of Slaughter",{ownOther:1,enemyOther:1}),"own",null,null);
for(const name of Object.keys(book.battleplans)){
  const s=score(byName(name));
  if(s.own!=null)assert.ok(s.own>=0&&s.own<=10,name);
  else assert.ok(s.notes.length);
}

// No browser setup needed. Confirm the map count fallback matches board.js.
const script=name=>fs.readFileSync(require.resolve("../../web/"+name+".js"),"utf8");
const ctx={WHMission:require("../../web/mission_planner.js"),WHAoS:require("../../web/aos_play.js")};
vm.runInNewContext(script("board")+"\nglobalThis.maps = DEPLOYAOS;",ctx);
vm.runInNewContext(script("battle_score"),ctx);
assert.equal(ctx.WHBattleScore.evaluate(base).own,8);
assert.equal(ctx.WHBattleScore.evaluate(aos).own,10);
for(const [name,map] of Object.entries(ctx.maps)){
  const config=byName(name,{ownOther:map.obj.length-3});
  assert.doesNotMatch(score(config).notes.join(" "),/exceed this map/);
  assert.match(score({...config,enemyOther:1}).notes.join(" "),/exceed this map/);
}
console.log("Battle scoring passed · control, separate windows, 25 primaries, 12 battleplans, missing facts and caps.");
