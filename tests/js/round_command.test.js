// Synthetic entries only. Dice are supplied by the replay.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm");
const E=require("../../web/battle_exchange.js"),C=require("../../web/round_command.js");
const {unit}=require("./fixtures/ab_roster.js");
function entry(name,n,wounds,ld,ab=[],role){
  const sheet=unit(name,{n,W:wounds,ab,kw:role==="leader"?["Character"]:["Infantry"]});
  sheet.models[0].Ld=ld;
  return {unit:sheet,models:n,...(role?{role,group:1}:{})};
}
function group(...found){
  return E.units({game:"40k",match:{found}})[0];
}
const RP=["Reanimation Protocols"];
const escort=()=>group(entry("Captain",1,4,"5+",RP,"leader"),entry("Escort",3,2,7,RP,"bodyguard"));
const recover=(g,hp,extra)=>C.recovery({group:g,wounds:hp,faction:"Necrons",roll:2,...extra});
const testAt=(g,hp,extra)=>C.shock({group:g,wounds:hp,dice:[2,3],...extra});

test("attached unit uses its original model count and the best surviving Leadership",()=>{
  const g=escort();
  assert.equal(E.health(g),10);
  assert.equal(testAt(g,7).required,false); // 3 of 4 models, including a wounded escort
  const half=testAt(g,6); // 2 of 4 models, despite 6 of 10 wounds
  assert.deepEqual([half.required,half.ld,half.passed,half.shocked],[true,5,true,false]);
  assert.equal(testAt(g,4).required,true); // full health Captain on his own
  assert.equal(testAt(g,4,{dice:[1,3]}).shocked,true);
  const second=group(entry("Captain",1,4,"8+",[],"leader"),entry("Escort",3,2,"6+",[],"bodyguard"));
  assert.equal(C.leadership(second,5),6);
  assert.equal(C.leadership(second,4),8);
  assert.equal(C.leadership(second,0),null);
});
test("one model uses wounds, odd squads use models, wiped groups never test",()=>{
  for(const [max,hp,required] of [[10,6,false],[10,5,true],[9,5,false],[9,4,true]]){
    assert.equal(testAt(group(entry("Tank",1,max,"7+")),hp).required,required);
  }
  const g=group(entry("Squad",5,3,6));
  assert.equal(testAt(g,7).required,false);
  assert.equal(testAt(g,6).required,true);
  assert.equal(testAt(g,0,{shocked:true}).required,false);
});
test("a previous failure requires another roll above half and cannot use Insane Bravery",()=>{
  const g=escort();
  const failed=testAt(g,6,{dice:[1,1]});
  assert.equal(failed.shocked,true);
  const hp=recover(g,6).wounds;
  assert.equal(hp,8);
  const retest=testAt(g,hp,{shocked:failed.shocked,dice:[2,2],bravery:true});
  assert.deepEqual([retest.required,retest.shocked,retest.passed],[true,true,false]);
  assert.equal(testAt(g,hp,{shocked:true}).shocked,false);
  const auto=testAt(g,6,{bravery:true,dice:null});
  assert.equal(auto.passed,true);
  assert.match(auto.reason,/Insane Bravery/);
  assert.equal(testAt(g,hp,{shocked:null}).shocked,null);
});
test("missing or invalid inputs never silently grant a successful test",()=>{
  const g=escort();
  for(const dice of [null,1,[3,4,1],[3],[1,0],[6,7],[1,"6"],[2,3.5],Array(2)]){
    assert.equal(testAt(g,5,{dice}).passed,null);
  }
  for(const ld of [null,undefined,"","7+ reroll",0,"+6",13,"6.5",true]){
    const partial=group(entry("Captain",1,4,"5+",RP,"leader"),entry("Escort",3,2,ld,RP,"bodyguard"));
    const result=testAt(partial,5);
    assert.deepEqual([result.required,result.ld,result.shocked,result.passed],[true,null,null,null]);
    assert.equal(testAt(partial,4).ld,5); // unknown stat is irrelevant once that model dies
  }
  for(const hp of [-1,0.5,11,NaN])assert.equal(testAt(g,hp).passed,null);
  assert.equal(testAt({...g,game:"aos"},4).required,false);
  assert.equal(C.leadership({...g,allocation:null},4),null);
  assert.equal(C.leadership({...g,members:[]},4),null);
});
test("unit recovery fills a wound before reviving in reverse casualty order",()=>{
  const g=escort(),before=JSON.stringify(g);
  for(const [roll,wounds,models] of [[1,4,1],[2,5,2],[3,6,2]]){
    const result=recover(g,3,{roll});
    assert.equal(result.eligible,true);
    assert.equal(result.wounds,wounds);
    assert.equal(result.restored,roll);
    assert.equal(E.alive(g,wounds).models,models);
  }
  const beam=recover(g,5,{roll:3,bonus:3});
  assert.deepEqual([beam.wounds,beam.restored],[10,5]);
  assert.equal(recover(g,10).restored,0);
  assert.equal(recover(g,0,{assume:true}).eligible,false);
  assert.equal(recover(g,0,{bonus:3}).wounds,0);
  for(const bad of [{roll:0},{roll:4},{roll:1.5},{roll:"2"},{bonus:4},{bonus:-1},{bonus:null}]){
    const result=recover(g,3,bad);
    assert.equal(result.eligible,null);
    assert.equal(result.wounds,3);
  }
  assert.equal(JSON.stringify(g),before);
  g.allocation[2].index=100;
  assert.equal(recover(g,3,{assume:true}).eligible,null);
  assert.equal(recover(g,3,{assume:true}).wounds,3);
});
test("a surviving leader can return a bodyguard but unit healing cannot return a Character",()=>{
  const g=group(entry("Captain",1,4,6,RP,"leader"),entry("Advisor",1,4,6,RP,"leader"),
    entry("Escort",3,2,7,RP,"bodyguard"));
  const escortBack=recover(g,8,{roll:1}); // both Characters standing
  assert.deepEqual([escortBack.wounds,E.alive(g,escortBack.wounds).models],[9,3]);
  const injured=recover(g,3,{roll:3}); // one wounded Character, one destroyed
  assert.deepEqual([injured.eligible,injured.restored,injured.wounds],[true,1,4]);
  assert.match(injured.reason,/cannot revive a Character.*manually/);
  assert.equal(recover(g,4,{roll:3,bonus:3,assume:true}).restored,0);
});
test("only a surviving recipient or an explicit Necron assumption can reanimate",()=>{
  const g=group(entry("Captain",1,4,6,[{name:"Other",text:"Reanimation Protocols"}],"leader"),
    entry("Escort",3,2,7,RP,"bodyguard"));
  assert.equal(recover(g,5).eligible,true);
  const absent=recover(g,4);
  assert.deepEqual([absent.eligible,absent.restored],[null,0]);
  assert.match(recover(g,4,{assume:true}).reason,/Assumed/);
  assert.equal(recover(g,4,{assume:true}).wounds,6);
  for(const faction of ["Orks","Necron allies","",null])
    assert.equal(recover(g,4,{faction,assume:true}).eligible,false);
  assert.equal(recover({...g,game:"aos"},4,{assume:true}).eligible,false);
  g.members[0].ally="Other";
  assert.equal(recover(g,5,{assume:true}).eligible,false);
  delete g.members[0].ally;
  g.members[0].unit.faction="Other";
  assert.equal(recover(g,5,{assume:true}).eligible,false);
});
test("Reanimator beam requires an exact unit and ability and cannot come from an ally",()=>{
  const g=group(entry("Canoptek Reanimator",1,6,7,["Nanoscarab Reanimation Beam (Aura)"]));
  assert.ok(C.reanimator(g));
  const m=g.members[0];
  m.ally="Other";assert.equal(C.reanimator(g),false);delete m.ally;
  m.unit.name="Other";assert.equal(C.reanimator(g),false);
  m.unit.name="Canoptek Reanimator";
  m.unit.abilities=[];assert.equal(C.reanimator(g),false);
  m.unit.abilities=[{name:"Nanoscarab Projector"}];assert.equal(C.reanimator(g),false);
  m.unit.abilities=[{name:"Nanoscarab Reanimation Beam"}];assert.ok(C.reanimator(g));
});
test("browser global works without imports and matches the CommonJS helper",()=>{
  const ctx={WHBattleExchange:E};
  vm.runInNewContext(fs.readFileSync(require.resolve("../../web/round_command.js"),"utf8"),ctx);
  const g=escort();
  assert.equal(ctx.WHRoundCommand.leadership(g,6),5);
  assert.equal(ctx.WHRoundCommand.shock({group:g,wounds:6,dice:[2,2]}).passed,false);
  assert.equal(ctx.WHRoundCommand.recovery({group:g,wounds:3,faction:"Necrons",roll:2}).wounds,5);
});
