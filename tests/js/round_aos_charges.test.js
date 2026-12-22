// AoS charge rules in the five-round replay (2026-12-22): a third charge dice, arrival bonuses, auras that start when
// their bearer has charged. Synthetic warscrolls, made up for tests.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js"),M=require("../../web/aos_magic.js"),R=require("../../web/aos_reserves.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const army=(rules,...found)=>({game:"aos",rules,list:"",match:{found},names:""});
const ab=(name,text,condition="Passive",phase="Charge Phase")=>({name,phase,type:"Passive",text,more:{condition}});
const many=(unit,n)=>Array.from({length:n},()=>({unit,models:5}));
const slow=u=>({...u,stats:{...u.stats,Move:'6"'}});
const DIE="Add 1 to the number of dice rolled when making charge rolls for this unit, to a maximum of 3.";
const withAb=(u,name,...abilities)=>({...u,name,abilities});
function charges(own,cfg={},seeds=20){
  const out=[];
  for(let seed=1;seed<=seeds;seed++){
    const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
      before:army({...aos.rulesA,units:[...aos.rulesA.units,...own.map(x=>x.unit)]},...own),
      enemy:army(aos.rulesB,...Array(5).fill({unit:aos.spearmen,models:20}),{unit:aos.beast,models:1})};
    const sim=H.create(o,{first:"own",layout:"Into the Fire",seed,commands:false,...cfg});for(let i=0;i<10;i++)sim.next();
    for(const f of sim.frames)for(const e of f.events)if(e.kind==="charge")out.push({...e,turn:f.turn,seed,unit:f.units.find(u=>u.id===e.id)});
  }
  return out;
}
test("the reader takes one more or one fewer charge dice, with its limit",()=>{
  const one=t=>M.readEffect(t).clauses[0];
  assert.deepEqual([one("Effect: "+DIE).kind,one("Effect: "+DIE).who.ref,one("Effect: "+DIE).value],["chargeDice","self",1]);
  const less=one("Effect: Until the start of your next turn, subtract 1 from the number of dice rolled when making charge rolls for the target, to a minimum of 1.");
  assert.deepEqual([less.kind,less.who.ref,less.value],["chargeDice","target",-1]);
  const aura=one("Effect: For the rest of the turn, add 1 to the number of dice rolled when making charge rolls for friendly TESTERS units while they are wholly within 12\" of this unit, to a maximum of 3.");
  assert.deepEqual([aura.kind,aura.who.ref,aura.who.kw,aura.range],["chargeDice","friendly",["TESTERS"],12]);
  assert.match(M.clauseText(less),/1 fewer charge dice \(minimum 1\)/);
});
test("arrival bonuses are read with their size, and not when a condition comes first",()=>{
  assert.equal(R.arrivalCharge("Effect: Set up this unit more than 9\" from all enemy units. Then, add 1 to charge rolls for this unit for the rest of the turn."),1);
  assert.equal(R.arrivalCharge("Effect: Set up that unit. For the rest of the turn, add 2 to charge rolls for that unit."),2);
  assert.equal(R.arrivalCharge("Effect: Set up this unit. If it is dark, add 1 to charge rolls for this unit for the rest of the turn."),0);
});
test("a unit with a third dice rolls three, needs them to reach, and can start from beyond 12 inches",()=>{
  const fast=withAb(slow(aos.knights),"Winged Knights",ab("Wings","Effect: "+DIE));
  const now=charges(many(fast,4)),old=charges(many(fast,4),{chargeRules:false});
  const mine=now.filter(e=>e.unit?.side==="own");
  assert.ok(mine.length>0);
  for(const e of mine){assert.equal(e.dice.length,3);assert.equal(e.success,e.dice.reduce((a,b)=>a+b,0)>=e.required);assert.match(e.text,/three dice: Wings/);}
  assert.ok(mine.some(e=>e.required>12),"a charge a 2D6 roll could not make");
  assert.ok(old.every(e=>e.dice.length===2&&e.required<=12));
});
test("a once per turn (army) dice goes to one unit, and only in your own charge phase when it says so",()=>{
  const beast=withAb(slow(aos.knights),"Stampeders",ab("Stampede","Effect: For the rest of the turn, "+DIE.replace("Add","add"),"Once Per Turn (Army), Your Charge Phase"));
  const all=charges(many(beast,6),{},40).filter(e=>e.unit?.side==="own"),by={};
  for(const e of all)(by[e.seed+"|"+e.turn]||=[]).push(e.dice.length);
  assert.ok(Object.values(by).some(x=>x.length===2));
  for(const x of Object.values(by))assert.ok(x.filter(n=>n===3).length<=1);
  assert.ok(all.some(e=>e.dice.length===3));
});
test("an aura that needs its bearer to have charged counts only after that charge",()=>{
  const lord=withAb(aos.lord,"Charging Lord",ab("Follow Me","Effect: If this unit charged this turn, for the rest of the turn, add 1 to charge rolls for friendly units while they are wholly within 12\" of this unit."));
  const all=charges([...many(slow(lord),4).map(x=>({...x,models:1})),...many(slow(aos.knights),4)],{},40).filter(e=>e.unit?.side==="own");
  const boosted=all.filter(e=>/Follow Me/.test(e.text));
  assert.ok(boosted.length>0);
  for(const e of boosted)assert.ok(all.some(x=>x.seed===e.seed&&x.turn===e.turn&&x.unit.name==="Charging Lord"&&x.success&&x.id!==e.id));
});
test("an arrival ability's bonus is added on the turn the unit arrives",()=>{
  const lurk={...aos.knights,name:"Shadow Riders",abilities:[
    ab("Lurk","Declare: Pick this unit if it has not been deployed.\nEffect: Set up this unit in reserve in the shadows. It has now been deployed.","Deployment Phase","Start of Turn"),
    ab("Strike","Declare: Pick this unit if it is in reserve in the shadows.\nEffect: Set up this unit anywhere on the battlefield more than 9\" from all enemy units. Then, add 1 to charge rolls for this unit for the rest of the turn.","Your Movement Phase","Movement Phase")]};
  const own=[{unit:lurk,models:5,deploy:{kind:"reserves"}},{unit:aos.lord,models:1}];
  const now=charges(own,{ingress:true},40).filter(e=>/\+1 Strike/.test(e.text));
  assert.ok(now.length>0);
  for(const e of now){assert.equal(e.unit.arrived,e.turn);assert.equal(e.success,e.dice[0]+e.dice[1]+1>=e.required);}
  assert.equal(charges(own,{ingress:true,chargeRules:false},40).filter(e=>/Strike/.test(e.text)).length,0);
});
