// Synthetic fixture PMFs. Both directions, model-based replies and roster identities.
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const E=require("../../web/battle_exchange.js");
const X=require("./fixtures/ab_roster.js");
const A=require("./fixtures/aos_roster.js");
const S=require("../../web/aos_play.js");
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" != "+b);
const mass=(branches,condition=()=>true)=>branches.filter(condition).reduce((t,b)=>t+b.p,0);
const knife=X.wpn("Knife",{melee:true,A:1,BS:4,S:4,AP:0,D:1});
function tiny(n,extra={},side="A"){
  const unit=X.unit(side+" line",{n,W:1,Sv:4,OC:2,weapons:[knife],...extra});
  return E.units({game:"40k",side,match:{found:[{unit,models:n}]}})[0];
}
const fight=(own,enemy,opts={})=>{
  const result=E.resolve({game:"40k",first:"own",reply:true,mode:"melee",own,enemy,...opts});
  assert.equal(result.status,"ok",result.reason);near(mass(result.branches),1);
  assert.ok(result.branches.every(b=>b.p>0&&b.ownLeft>=0&&b.enemyLeft>=0));
  return result.branches;
};
test("a wiped target cannot respond, reversing activation swaps the survival chances",()=>{
  const a=tiny(1),b=tiny(1,{},"B");
  const p=1/8; // hit, wound and unsaved each 1/2
  const branches=fight(a,b);
  near(mass(branches,x=>x.enemyLeft===0),p);
  near(mass(branches,x=>x.ownLeft===0),(1-p)*p);
  near(mass(branches,x=>!x.ownLeft&&!x.enemyLeft),0);
  const second=fight(a,b,{first:"enemy"});
  near(mass(second,x=>x.ownLeft===0),p);
  near(mass(second,x=>x.enemyLeft===0),(1-p)*p);
  near(mass(fight(a,b,{reply:false}),x=>x.ownLeft===0),0);
});
test("surviving defenders respond with exactly the remaining models",()=>{
  const a=tiny(1),b=tiny(2,{},"B"),r=fight(a,b),p=1/8;
  near(mass(r,x=>x.enemyLeft===1&&x.ownLeft===0),p*p);
  near(mass(r,x=>x.enemyLeft===2&&x.ownLeft===0),(1-p)*(1-(1-p)**2));
  assert.ok(r.every(x=>x.ownOC===2*x.ownLeft&&x.enemyOC===2*x.enemyLeft));
  near(mass(fight(a,b,{buffs:{own:{hit:true}},reply:false}),x=>x.enemyLeft===1),1/6);
  near(mass(fight(a,b,{debuffs:{enemy:{hit:true}},reply:false}),x=>x.enemyLeft===1),1/12);
});
function squad(n){
  const leader={unit:X.unit("Nazdreg",{kw:["Character"],W:1,Sv:4,n:1,OC:1,weapons:[knife]}),group:1,models:1,role:"leader"};
  const body={unit:X.unit("Meganobz",{W:1,Sv:4,n,OC:2,weapons:[knife]}),group:1,models:n,role:"bodyguard"};
  return E.units({game:"40k",side:"B",match:{found:[leader,body]}})[0];
}
test("bodyguards first even if the leader was listed first, then recheck detachment bonuses",()=>{
  const b=squad(1),p=1/8,r=fight(tiny(1),b,{ledBuffs:{enemy:{hit:true}}});
  assert.equal(b.oc,3);
  near(mass(r,x=>x.enemyOC===1&&x.ownLeft===0),p*p);
  near(mass(r,x=>x.enemyOC===3&&x.ownLeft===0),(1-p)*(1-(1-1/6)**2));
  // The bodyguard supplied a detachment keyword. Keep only modifiers the
  // surviving character qualifies for after removing the final bodyguard.
  const solo=fight(tiny(1),b,{buffs:{enemy:{sustained:1}},ledBuffs:{enemy:{hit:true}},soloBuffs:{enemy:{}}});
  near(mass(solo,x=>x.enemyOC===1&&x.ownLeft===0),p*p);
  const native=fight(tiny(1),b,{ledBuffs:{enemy:{wound:true}},soloBuffs:{enemy:{hit:true}}});
  near(mass(native,x=>x.enemyOC===1&&x.ownLeft===0),p/6);
  const before=squad(3),after=squad(5),snapshot=JSON.stringify(before);
  assert.equal(before.models,4);assert.equal(after.models,6);
  near(mass(fight(before,tiny(1)),x=>!x.enemyLeft),1-(1-p)**4);
  near(mass(fight(after,tiny(1)),x=>!x.enemyLeft),1-(1-p)**6);
  assert.equal(JSON.stringify(before),snapshot);
});
test("a surviving leader keeps its own leading modifier and never fires dead bodyguards' profiles",()=>{
  const body=X.unit("Screen",{n:1,W:1,Sv:4,weapons:[knife]});
  for(const armed of [true,false]){
    const leader={...X.leader,weapons:armed?[knife]:[]};
    const match={found:[{unit:leader,models:1,group:1,role:"leader"},{unit:body,models:1,group:1,role:"bodyguard"}]};
    const [group]=E.units({game:"40k",side:"B",match});
    const r=fight(tiny(1),group);
    // 1/8 to lose the bodyguard, then 1/6 with Inspiring Command.
    near(mass(r,x=>x.enemyLeft===1&&x.ownLeft===0),armed?1/48:0);
  }
});
test("one surviving model cannot fire every profile from a split loadout",()=>{
  const weapon=name=>X.wpn(name,{A:1,BS:4,S:4,D:1});
  const unit=X.unit("Split",{n:2,W:1,Sv:4,weapons:[weapon("One"),weapon("Two")]});
  const [group]=E.units({game:"40k",side:"B",match:{found:[{unit,models:2}]},
    deps:{loadout:()=>new Map([["One",1],["Two",1]])}});
  const r=fight(tiny(1,{weapons:[weapon("Volley")]}),group,{mode:"ranged",distance:15});
  near(mass(r,x=>x.enemyLeft===1&&x.ownLeft===0),1/64);
});
test("ranged eligibility and half range are per weapon, including when the reply is out of range",()=>{
  const bow=range=>X.wpn("Bow "+range,{range,A:1,BS:4,S:4,D:1,ab:"Rapid Fire 1"});
  const a=tiny(1,{weapons:[bow(12),bow(24)]}),b=tiny(1,{weapons:[bow(12)]},"B");
  const shots=distance=>fight(a,b,{mode:"ranged",distance});
  assert.equal(a.maxRange,24);
  near(mass(shots(12),x=>x.enemyLeft===0),1-(7/8)**3);
  near(mass(shots(13),x=>x.enemyLeft===0),1/8);
  near(mass(shots(13),x=>x.ownLeft===0),0);
  near(mass(shots(25),x=>x.enemyLeft===0),0);
  const hunter=tiny(1,{weapons:[{...bow(24),name:"Busta Rokkit Launcha – Hunter"}]});
  near(mass(fight(hunter,b,{mode:"ranged",distance:10}),x=>!x.enemyLeft),0);
});
test("AoS uses formation, champion and remaining model control in its own kernel",()=>{
  const units=(side,unit,models)=>E.units({game:"aos",side,match:{found:[{unit,models}]}})[0];
  const a=units("A",A.knights,2), b=units("B",A.spearmen,4);
  const formation=S.formationEffects(A.rulesA,"Night Riders");
  const r=fight(a,b,{game:"aos",charged:"own",formations:{own:formation}});
  const direct=S.attack.compute(a,b,{mode:"melee",buffs:{charged:true},formation});
  near(mass(r,x=>!x.enemyLeft),direct.full.pDestroy);
  assert.ok(r.every(x=>x.ownOC===x.ownLeft&&x.enemyOC===x.enemyLeft));
  const archers=units("A",A.archers,4),archerTarget=units("B",A.spearmen,5);
  const ranged=fight(archers,archerTarget,{game:"aos",mode:"ranged",distance:21});
  const aimed=S.attack.compute(archers,archerTarget,{mode:"ranged",sel:{"r:Bow: Aimed":4}});
  near(mass(ranged,x=>!x.enemyLeft),aimed.full.pDestroy);
});
test("missing control stays unknown and unsupported or oversized inputs never become fake wipes",()=>{
  const a=tiny(1),b=tiny(1,{},"B");
  const bad=X.unit("Unpriced",{n:1});delete bad.models[0].OC;
  const [missing]=E.units({game:"40k",match:{found:[{unit:bad,models:1}]}});
  assert.equal(missing.oc,null);
  assert.ok(fight(a,missing).some(x=>x.enemyOC===null));
  for(const extra of [{distance:null,mode:"ranged"},{game:"aos"},{mode:"none"},{enemy:{...b,allocation:null}},
    {own:tiny(51)},{own:tiny(8,{weapons:[{...knife,A:"100"}]})}]){
    const r=E.resolve({game:"40k",own:a,enemy:b,mode:"melee",...extra});
    assert.equal(r.status,"unknown");assert.equal(r.branches.length,0);assert.ok(r.reason);
  }
});
