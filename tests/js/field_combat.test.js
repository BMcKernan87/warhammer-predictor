// Synthetic profiles only. One basic attack has a 1/2 chance to hit, 1/2 to
// wound and 1/2 to beat the save. Sample quantiles are chosen by hand.
"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const E=require("../../web/battle_exchange.js");
const X=require("./fixtures/ab_roster.js");
const A=require("./fixtures/aos_roster.js");

const attack=(D=1,opts={})=>X.wpn("Strike",{melee:true,A:1,BS:4,S:4,D,...opts});
const sheet=(name,n,opts={})=>X.unit(name,{n,W:2,Sv:4,OC:2,weapons:[attack()],...opts});
const group=(side,found,game="40k")=>E.units({game,side,match:{found}})[0];
const squad=(side,n=1,extra={})=>group(side,[{unit:sheet(side+" squad",n,extra),models:n}]);
function context(own,enemy){
  return {game:own.game,mode:"melee",first:"own",own,enemy,ownWounds:E.health(own),enemyWounds:E.health(enemy),roll:.94};
}
function run(ctx,changes={}){
  const r=E.activate({...ctx,...changes});
  assert.equal(r.status,"ok",r.reason);
  assert.ok(Number.isSafeInteger(r.wounds)&&r.wounds>=0);
  return r;
}
function attached(more=[]){
  const body=sheet("Escort",1,{kw:["Vehicle"]});
  const leader=sheet("Captain",1,{kw:["Character"],W:3,T:8,Sv:2,OC:1,ab:[
    {name:"Field",text:"While this model is leading a unit, models in that unit have the Feel No Pain 4+ ability."},
    {name:"Orders",text:"While this model is leading a unit, each time a model in that unit makes an attack, add 1 to the Hit roll."}
  ]});
  return group("B",[{unit:leader,role:"leader",group:1,models:1},
    {unit:body,role:"bodyguard",group:1,models:1},...more]);
}

test("remaining wounds deterministically recover bodyguards, leader and objective control",()=>{
  const u=attached();
  assert.equal(E.health(u),5);
  for(const hp of [5,4])assert.deepEqual(E.alive(u,hp),{models:2,oc:3});
  for(const hp of [3,2,1])assert.deepEqual(E.alive(u,hp),{models:1,oc:1});
  assert.deepEqual(E.alive(u,0),{models:0,oc:0});
  for(const hp of [-1,.5,6,null,undefined,"1",NaN])assert.equal(E.alive(u,hp),null);
  const missing=sheet("Incomplete",1);delete missing.models[0].W;
  assert.equal(E.health(group("A",[{unit:missing,models:1}])),null);
  assert.equal(E.health({...u,allocation:null}),null);
});

test("40K tracks exactly the new damage, preserving a wounded front model without overkill spill",()=>{
  const ctx=context(squad("A",1,{weapons:[attack(2)]}),squad("B",2,{W:3}));
  const saved=JSON.stringify(ctx);
  assert.equal(run(ctx,{roll:.87}).wounds,0);
  let hp=6;
  for(const expected of [2,1,2,1]){
    const hit=run(ctx,{enemyWounds:hp});
    assert.equal(hit.wounds,expected);
    hp-=hit.wounds;
    assert.equal(E.alive(ctx.enemy,hp).models,Math.ceil(hp/3));
  }
  assert.equal(hp,0);
  assert.equal(JSON.stringify(ctx),saved);
  assert.deepEqual(run(ctx),run(ctx));
});

test("a damaged group rolls once per survivor, including when activating from the other side",()=>{
  const ctx=context(squad("A",2),squad("B",1,{W:1}));
  // P(no damage) = (7/8)^2 for both models, 7/8 for the last survivor.
  for(const hp of [4,3,2,1]){
    const expected=hp>2?1:0;
    assert.equal(run(ctx,{roll:.82,ownWounds:hp}).wounds,expected);
    assert.equal(run(context(ctx.enemy,ctx.own),{first:"enemy",roll:.82,enemyWounds:hp}).wounds,expected);
  }
});

test("leaders retain their own Orders and Field but lose the destroyed escort's Vehicle keyword",()=>{
  const ctx=context(squad("A"),attached());
  // With escort, P(damage) = 1/16 including the 4+ save and leader's 4+ prevention.
  assert.equal(run(ctx,{enemyWounds:4,roll:.92}).wounds,0);
  assert.equal(run(ctx,{enemyWounds:4,roll:.96}).wounds,1);
  // Captain alone, P(damage) = 1/2 × 1/6 × 1/6 × 1/2 with Field.
  assert.equal(run(ctx,{enemyWounds:3,roll:.99}).wounds,0);
  assert.equal(run(ctx,{enemyWounds:3,roll:.995}).wounds,1);
  assert.equal(run(ctx,{first:"enemy",enemyWounds:3,roll:.86}).wounds,1);
  assert.equal(run(ctx,{first:"enemy",enemyWounds:3,roll:.82}).wounds,0);
  const hunter=squad("A",1,{weapons:[X.wpn("Busta Rokkit Launcha – Hunter",{BS:4,S:4,D:1})]});
  const shot={...context(hunter,ctx.enemy),mode:"ranged",distance:6,roll:.999};
  assert.equal(run(shot).wounds,1);
  assert.equal(run(shot,{enemyWounds:3}).wounds,0);
});

test("surviving characters remain one target, losing a fallen leader's defensive and attack grants",()=>{
  const extra={unit:sheet("Medic",1,{kw:["Character"],W:1}),role:"leader",group:1,models:1};
  const ctx=context(squad("A",1,{weapons:[attack(5,{A:20,S:20,BS:2,AP:6})]}),attached([extra]));
  const hit=run(ctx,{enemyWounds:4,roll:.9});
  assert.equal(hit.wounds,4);
  assert.match(hit.notes.join(" "),/remain one unit/);
  assert.equal(run(ctx,{enemyWounds:1,roll:.9}).wounds,1);
  const ordinary=context(squad("A"),ctx.enemy);
  // Medic alone. Its 1/8 damage chance on either side excludes the dead
  // Captain's Feel No Pain 4+ (1/16) and Orders +1 to hit (1/6).
  assert.equal(run(ordinary,{enemyWounds:1,roll:.9}).wounds,1);
  assert.equal(run(ordinary,{first:"enemy",enemyWounds:1,roll:.86}).wounds,0);
});

test("use the highest surviving leader Toughness and combine only living keyword sources",()=>{
  const extra={unit:sheet("Medic",1,{kw:["Character","Monster"],W:1,T:12}),role:"leader",group:1,models:1};
  const enemy=attached([extra]),ctx=context(squad("A",1,{weapons:[attack(1,{S:5})]}),enemy);
  // The first surviving leader has T8 but the second raises the group to
  // T12. P(damage) = 1/144 instead of 1/72. Captain still saves first.
  assert.equal(run(ctx,{enemyWounds:4,roll:.99}).wounds,0);
  assert.equal(run(ctx,{enemyWounds:4,roll:.995}).wounds,1);
  assert.deepEqual(new Set(enemy.defence.target.keywords),new Set(["CHARACTER","VEHICLE","MONSTER"]));
  const hunter=squad("A",1,{weapons:[X.wpn("Busta Rokkit Launcha – Hunter",{BS:4,S:4,D:1})]});
  const shot={...context(hunter,enemy),mode:"ranged",distance:6,roll:.999};
  assert.equal(run(shot,{enemyWounds:4}).wounds,1); // Medic grants Monster after the Vehicle dies
  assert.equal(run(shot,{enemyWounds:1}).wounds,1);
});

test("a Stealth grant remains on its leader only if originally attached",()=>{
  const leader=sheet("Guide",1,{kw:["Character"],ab:[
    {name:"Conceal",text:"While this model is leading a unit, models in that unit have the Stealth ability."}
  ]});
  const escort=sheet("Escort",1),shooter=squad("A",1,{weapons:[X.wpn("Bow",{BS:4,S:4,A:1,D:1})]});
  const linked=group("B",[{unit:leader,models:1,role:"leader",group:1},{unit:escort,models:1,role:"bodyguard",group:1}]);
  const alone=group("B",[{unit:leader,models:1}]);
  const shot={...context(shooter,linked),mode:"ranged",distance:6,roll:.9};
  // With Stealth P(damage) = 1/12. Without it P(damage) = 1/8.
  assert.equal(run(shot).wounds,0);
  assert.equal(run(shot,{enemyWounds:2}).wounds,0);
  assert.equal(run(shot,{enemy:alone,enemyWounds:2}).wounds,1);
});

test("mixed defenders use the surviving model's actual stats for later activations",()=>{
  const unit=sheet("Mixed",2);
  unit.models=[sheet("Worker",1,{W:1,OC:1}).models[0],sheet("Veteran",1,{W:3,T:8,Sv:2,OC:3}).models[0]];
  unit.composition=["1 Worker","1 Veteran"];
  const ctx=context(squad("A"),group("B",[{unit,models:2}]));
  assert.equal(E.health(ctx.enemy),4);
  assert.deepEqual(E.alive(ctx.enemy,2),{models:1,oc:3});
  // The highest Toughness applies throughout. The leading save changes.
  assert.equal(run(ctx,{roll:.97}).wounds,1);
  assert.equal(run(ctx,{enemyWounds:3,roll:.97}).wounds,0);
  assert.equal(run(ctx,{enemyWounds:2,roll:.99}).wounds,1);
});

test("AoS damage spills across the surviving models, with champion and formation effects",()=>{
  const aos=(side,n,kw,D)=>group(side,[{models:n,unit:{...A.spearmen,keywords:kw,
    stats:{...A.spearmen.stats,Health:"2",Ward:""},abilities:[],
    weapons:[{...A.spearmen.weapons[0],D:String(D)}]}}],"aos");
  const own=aos("A",2,["VAMPIRE"],3),enemy=aos("B",3,[],1);
  const ctx={...context(own,enemy),ownWounds:2,enemyWounds:3};
  assert.equal(E.health(enemy),6);
  assert.deepEqual(E.alive(enemy,3),{models:2,oc:2});
  assert.equal(run(ctx).wounds,3);
  assert.equal(run(ctx,{roll:.82}).wounds,0);
  assert.equal(run(ctx,{roll:.82,own:aos("A",2,["CHAMPION"],3)}).wounds,3);
  const formations={own:require("../../web/aos_play.js").formationEffects(A.rulesA,"Night Riders")};
  assert.equal(run(ctx,{roll:.86,formations}).wounds,0);
  assert.equal(run(ctx,{roll:.86,formations,charged:"own"}).wounds,3);
});

test("invalid wounds, missing groups, unsupported modes and invalid samples have no numeric outcome",()=>{
  const ctx=context(squad("A"),squad("B"));
  for(const bad of [{ownWounds:0},{enemyWounds:0},{enemyWounds:3},{ownWounds:1.5},{ownWounds:undefined},
    {roll:1},{roll:-.1},{roll:NaN},{roll:undefined},{mode:"ranged"},{enemy:{...ctx.enemy,static:true}},
    {first:"A"},{mode:"unknown"},{game:"aos"},{enemy:null},{own:squad("A",51)}]){
    const r=E.activate({...ctx,...bad});
    assert.equal(r.status,"unknown");assert.ok(r.reason);assert.equal(r.wounds,undefined);
  }
});
