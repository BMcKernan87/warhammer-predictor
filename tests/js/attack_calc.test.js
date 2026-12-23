// Attack calculator (tactical planner): base, with buffs, after enemy debuffs, against hand-worked values
// from tests/js/fixtures/ab_roster.js. Run: node tests/js/attack_calc.test.js (no rules bundle needed)
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const AC=require("../../web/attack_calc.js"),AB=require("../../web/army_breakdown.js"),C=require("../../web/calc.js"),R=require("../../web/rules_in_play.js"),T=require("../../web/tactics.js");
const X=require("./fixtures/ab_roster.js");
const deps={calc:C,rip:R,ab:AB,tactics:T,loadout:X.loadout};
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),`${msg}: got ${a}, expected ${b}`);
const UA=AC.units(X.A,deps),UB=AC.units(X.B,deps);
const gun=UA.find(u=>u.name==="Gunline + Leader"),boyz=UB.find(u=>u.name==="Boyz");
assert.ok(gun&&boyz,"attached unit and target found");

// 10 bolter shots (5 models x A2, BS3+ S4 AP0 D1) into 20 Boyz (T5 Sv5+ W1): hit 4/6, wound 5+ = 2/6, save fails 4/6
{
  const r=AC.compute(gun,boyz,{mode:"ranged"},deps);
  assert.equal(r.status,"ok");
  close(r.base.expectedDamage,10*4/6*2/6*4/6,"base: datasheets only");
  close(r.withBuffs.expectedDamage,10*5/6*2/6*4/6,"with buffs: the Leader's +1 to hit read from its datasheet");
  assert.deepEqual(r.leader.applied,["Leader: Inspiring Command"]);
  assert.ok(r.leader.unquantified.some(x=>/Tactical Precision/.test(x)),"conditional leader ability listed, not modelled");
  close(r.full.expectedDamage,r.withBuffs.expectedDamage,"no debuffs ticked: same as with buffs");
  assert.equal(r.base.models,20);assert.equal(r.base.wounds,20);
  close(r.base.expectedModels,r.base.expectedDamage,"W1 models: models destroyed = damage");
}
// user buff +1 AP (save fails 5/6); enemy -1 to be hit cancels the +1 (cap), Worsen AP takes it back to AP 0, FNP 6+
{
  const r=AC.compute(gun,boyz,{mode:"ranged",buffs:{ap:true},debuffs:{hit:true}},deps);
  close(r.withBuffs.expectedDamage,10*5/6*2/6*5/6,"leader +1 hit and +1 AP");
  close(r.full.expectedDamage,10*4/6*2/6*5/6,"-1 to be hit cancels +1 to hit");
  assert.ok(r.full.applied.includes("target -1 to be hit"));
  const r2=AC.compute(gun,boyz,{mode:"ranged",buffs:{ap:true},debuffs:{apWorse:true,fnp:"6"}},deps);
  close(r2.full.expectedDamage,10*5/6*2/6*4/6*5/6,"AP back to 0 and FNP 6+");
  assert.ok(r2.full.applied.includes("Feel No Pain 6+")&&r2.full.applied.some(x=>/AP worsened/.test(x)));
  // worsening AP never goes below 0: no effect on an AP 0 weapon without a buff
  const r3=AC.compute(gun,boyz,{mode:"ranged",debuffs:{apWorse:true}},deps);
  close(r3.full.expectedDamage,r3.withBuffs.expectedDamage,"AP 0 stays AP 0");
  // cover is a ranged effect: BS3+ becomes 4+, and the leader's +1 to hit still applies: 3+ on the dice, 4/6
  const r4=AC.compute(gun,boyz,{mode:"ranged",debuffs:{cover:true}},deps);
  close(r4.full.expectedDamage,10*4/6*2/6*4/6,"cover: BS worsened by 1, +1 to hit still applies");
}
// melee: only the Leader's Sword (3 attacks, WS3+ S4 AP1 D1); its buff is for models in the led unit, so not applied
{
  const r=AC.compute(gun,boyz,{mode:"melee"},deps);
  close(r.base.expectedDamage,3*4/6*2/6*5/6,"sword into Boyz");
  close(r.withBuffs.expectedDamage,r.base.expectedDamage,"leader buff not applied to the leader's own attacks without the bodyguard");
  assert.equal(r.leader.idle,true);
  const r2=AC.compute(gun,boyz,{mode:"melee",buffs:{extraDamage:true},debuffs:{dr:true}},deps);
  close(r2.withBuffs.expectedDamage,r2.base.expectedDamage,"W1 target: +1 Damage changes nothing");
  close(r2.full.expectedDamage,r2.base.expectedDamage,"-1 Damage on 2 damage leaves 1");
}
// selection: models count clamps to the loadout; zero models removes a weapon; no weapons is an error, not a number
{
  const sel={};for(const p of AC.profiles(gun))sel[p.key]=p.melee?0:99;
  close(AC.compute(gun,boyz,{mode:"ranged",sel},deps).base.expectedDamage,10*4/6*2/6*4/6,"99 models clamped to 5");
  for(const k of Object.keys(sel))sel[k]=0;
  assert.equal(AC.compute(gun,boyz,{mode:"ranged",sel},deps).status,"error");
}
// weapon variants: only the best profile is selected by default
{
  const plasma=X.unit("Plasma Squad",{n:5,weapons:[X.wpn("Plasma gun – standard",{A:1,BS:3,S:7,AP:2,D:1}),X.wpn("Plasma gun – supercharge",{A:1,BS:3,S:8,AP:3,D:2})]});
  const U=AC.units({found:[{unit:plasma,models:5}]},deps)[0];
  const sel=AC.defaultSelection(U,UB.find(u=>u.name==="Battlewagon"),"ranged",deps);
  assert.deepEqual(Object.values(sel).sort(),[0,5]);
  assert.equal(sel[AC.profiles(U).find(p=>/supercharge/.test(p.name)).key],5,"Damage 2 beats Damage 1 into a Battlewagon");
}
// melee: each model fights with one melee weapon; Extra Attacks weapons come on top
{
  const hero=X.unit("Hero",{kw:["Infantry","Character"],n:1,W:6,weapons:[X.wpn("Big axe",{melee:true,A:4,BS:2,S:8,AP:2,D:2}),X.wpn("Knife",{melee:true,A:2,BS:2,S:4,D:1}),X.wpn("Bite",{melee:true,A:1,BS:2,S:4,D:1,ab:"Extra Attacks"})]});
  const U=AC.units({found:[{unit:hero,models:1}]},deps)[0],ps=AC.profiles(U),k=n=>ps.find(p=>p.name===n).key;
  const sel=AC.defaultSelection(U,boyz,"melee",deps);
  assert.equal(sel[k("Big axe")]+sel[k("Knife")],1,"one model, one weapon");
  assert.equal(sel[k("Bite")],1,"Extra Attacks on top");
  const r=AC.compute(U,boyz,{mode:"melee",sel:{[k("Big axe")]:1,[k("Knife")]:1,[k("Bite")]:1}},deps);
  assert.deepEqual(r.overMelee,["Hero"],"two weapons on one model is flagged");
  assert.equal(r.status,"error");
  assert.equal(r.full,undefined);
  assert.match(r.reason,/Extra Attacks/);
  const valid=AC.compute(U,boyz,{mode:"melee",sel},deps);
  assert.equal(valid.full.expectedDamage.toFixed(2),"2.41");
  const D=require("../../web/delivery.js"), roster={attack:AC,deps};
  close(D.engage(roster,U,boyz,sel,1).damage,valid.full.expectedDamage,"same delivery and calculator damage");
  assert.throws(()=>D.engage(roster,U,boyz,{...sel,[k("Knife")]:1},1),/More fighters/);
  // a squad: 4 models with knives and a sergeant with an axe, as the loadout gives them
  const squad=X.unit("Squad",{n:5,weapons:[X.wpn("Big axe",{melee:true,A:4,BS:2,S:8,AP:2,D:2}),X.wpn("Knife",{melee:true,A:2,BS:2,S:4,D:1})]});
  const lo=(u,n)=>new Map([["Big axe",1],["Knife",5]]);
  const V=AC.units({found:[{unit:squad,models:5}]},{...deps,loadout:lo})[0],vs=AC.defaultSelection(V,boyz,"melee",deps),pv=AC.profiles(V);
  assert.deepEqual(pv.map(p=>vs[p.key]),[1,4],"the sergeant uses the axe, the other four their knives");
}
// a tank target: chance destroyed, and merge rules for buffs
{
  const tank=UA.find(u=>u.name==="Lascannon Tank"),wagon=UB.find(u=>u.name==="Battlewagon");
  const r=AC.compute(tank,wagon,{mode:"ranged",buffs:{rerollHits:"all"}},deps);
  assert.ok(r.base.pDestroy>=0&&r.withBuffs.pDestroy>r.base.pDestroy,"re-rolling hits raises the kill chance");
  assert.deepEqual(AC.mergeBuffs({rerollHits:"ones",sustained:1},{rerollHits:"all",sustained:"2",lethal:false}),{rerollHits:"all",sustained:2});
}
// page text: three columns, applied lists, no forbidden feature name
{
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const h=AC.html(AC.compute(gun,boyz,{mode:"ranged",debuffs:{hit:true}},deps),esc);
  for(const s of ["Base attack","With buffs","With buffs and enemy debuffs","Expected damage","Chance the unit is destroyed","Leader: Inspiring Command"])assert.ok(h.includes(s),s);
  assert.ok(!/know thy enemy/i.test(h));
  assert.match(AC.html({status:"flagged",reason:"Target not resolved exactly: x"},esc),/not resolved/);
}
// a target with two allocation groups (05.03): the order used is shown; unmodelled weapon abilities are named;
// Indirect shooting (10.07): cover (BS 3+ -> 4+) but only unmodified 6s hit, or 4+ when stationary and spotted
{
  const mixed=X.unit("Vets",{n:5,W:1,Sv:4,weapons:[]});
  mixed.models=[{...mixed.models[0],name:"Vet",Sv:"4"},{...mixed.models[0],name:"Vet Sergeant",Sv:"3",W:"2"}];mixed.composition=["4 Vets","1 Vet Sergeant"];
  const mortar=X.unit("Mortar",{n:1,weapons:[X.wpn("Mortar",{A:1,BS:3,S:4,range:48,ab:"Indirect Fire, Conversion"})]});
  const UM=AC.units({found:[{unit:mortar,models:1}]},deps)[0],TV=AC.units({found:[{unit:mixed,models:5}]},deps)[0];
  assert.equal(TV.defence.status,"exact");assert.ok(TV.defence.target.perModel,"two groups");
  const r=AC.compute(UM,TV,{mode:"ranged",buffs:{indirect:true}},deps);
  assert.equal(r.status,"ok");assert.ok(r.full.allocation&&r.full.allocation.order.length===2,"allocation order reported");
  assert.deepEqual(r.notModelled.weapons,["Mortar: conversion"]);
  // S4 vs T4 wounds on 4+; base: hit 4/6. Indirect: only 6s hit (1/6). First wound goes to whichever group the
  // defender puts first; one attack, so the expected damage is P(hit) x P(wound) x P(first group's save fails)
  const p4=4/6*3/6, p6=1/6*3/6;
  const first=r.full.allocation.order[0].includes("Sergeant")?2/6:3/6;
  close(r.base.expectedDamage,p4*first,"base");close(r.withBuffs.expectedDamage,p6*first,"indirect: only 6s");
  const r2=AC.compute(UM,TV,{mode:"ranged",buffs:{indirect:true,spotted:true}},deps);
  close(r2.withBuffs.expectedDamage,(3/6)*(3/6)*first,"spotted: unmodified 4+ and BS 4+ after cover");
  const h=AC.html(r,s=>String(s));assert.match(h,/Allocation groups/);assert.match(h,/Weapon abilities not modelled: Mortar: conversion/);
}
// Epic Challenge (2026-12-22): the Leader's Sword gains Precision under "With buffs" only, against an attached CHARACTER
{
  const target=UA.find(u=>u.name==="Gunline + Leader");
  const r=AC.compute(gun,target,{mode:"melee",buffs:{epic:true}},deps);
  assert.equal(r.status,"ok",r.reason);assert.equal(r.epic,"Leader");assert.equal(r.precision,true);
  assert.equal(r.withBuffs.precisionCharacter,0,"3 Sword attacks of Damage 1 cannot kill a 4-wound CHARACTER");
  assert.equal(r.base.precisionCharacter,null,"the unbuffed column has no Precision");
  assert.match(AC.html(r,s=>String(s)),/Precision is applied/);
}
console.log("Attack calculator: base, buffed and debuffed attacks match hand-worked values");

// The two modes share five plasma guns. The carbine has its own allowance.
{
  const squad=X.unit('Squad',{weapons:['Plasma – standard','Plasma – supercharge','Carbine'].map(n=>X.wpn(n,{}))});
  const U=AC.units({found:[{unit:squad,models:5}]},deps)[0],ps=AC.profiles(U);
  const split=(a,b,c=0)=>Object.fromEntries(ps.map((p,i)=>[p.key,[a,b,c][i]]));
  const run=(a,b,c)=>AC.compute(U,boyz,{sel:split(a,b,c)},deps);
  assert.match(run(5,5).reason,/5 shared uses/);
  assert.equal(run(5,5).full,undefined);
  for(const [a,b] of [[5,0],[0,5],[2,3]])assert.equal(run(a,b,5).volley.reduce((t,p)=>t+p.firers,0),10);
  assert.match(C.profileAllowances(ps,split(1,3)).messages[0],/1 of 5 uses remaining/);
}
