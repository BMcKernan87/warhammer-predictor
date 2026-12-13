// Synthetic 40K intervention decisions on the same graph and screens as the replay.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {choose}=require("../../web/round_response.js"),{travel}=require("../../web/round_game.js");
const paths=require("../../web/field_paths.js"),exchange=require("../../web/battle_exchange.js");
const {A}=require("./fixtures/ab_roster.js");
const board=(...terrain)=>paths.prepare({width:24,height:24,clearance:.25,terrain});
function setup(change={}){
  const [group]=exchange.units({game:"40k",match:structuredClone(A)});
  const actor={id:"A1",side:"own",models:group.models,pos:[2,10],melee:group.melee,shocked:false,rapid:false};
  const foe={id:"B1",side:"enemy",models:1,pos:[8,10],charged:true};
  return {mode:"leap",cp:1,side:"own",units:[actor,foe],pieces:new Map([[actor.id,group]]),
    graph:board(),travel,markers:[],...change};
}

test("Leap requires a successful charger and 1 CP, returning the full gap but moving to contact",()=>{
  const x=setup(),foe=x.units[1];
  foe.pos=[14,10];
  const before=structuredClone({units:x.units,pieces:x.pieces});
  const plan=choose(x);
  assert.equal(plan.id,"A1");
  assert.equal(plan.target,"B1");
  assert.equal(plan.cost,1);
  assert.equal(plan.required,12);
  assert.deepEqual(plan.route,{points:[[2,10],[12,10]],distance:10,blocker:null});
  assert.deepEqual(choose(x),plan);
  assert.deepEqual({units:x.units,pieces:x.pieces},before);
  assert.equal(x.cp,1);
  assert.equal(choose({...x,cp:0}),null);
  foe.pos=[14.01,10];
  assert.equal(choose(x),null);
  foe.pos=[6.01,10];
  assert.equal(choose(x).required,5);
  for(const charged of [false,undefined]){
    foe.charged=charged;
    assert.equal(choose(x),null);
  }
});

test("Fray can respond to a non-charger from either side, within six inches for 2 CP",()=>{
  const x=setup({mode:"fray"}),[u,v]=x.units;
  v.charged=false;
  assert.equal(choose(x),null);
  x.cp=2;
  assert.equal(choose(x).required,6);
  u.side=x.side="enemy";v.side="own";
  assert.equal(choose(x).cost,2);
  v.pos=[8.01,10];
  assert.equal(choose(x),null);
  v.pos=[4,10];
  assert.equal(choose(x),null);
});

test("only an available, steady melee group can react and an explicit hold is respected",()=>{
  const x=setup(),[u,v]=x.units;
  u.hold=true;
  assert.ok(choose(x));
  for(const change of [{orderedHold:true},{melee:false},{rapid:true},{rapid:null},{shocked:true},{shocked:null},
    {pos:null},{waiting:"reserves"},{models:0},{excluded:"embarked"}]){
    assert.equal(choose({...x,units:[{...u,...change},v]}),null,JSON.stringify(change));
  }
  assert.equal(choose({...x,units:[u,{...v,models:0}]}),null);
  x.units.push({...v,id:"B2",pos:[2,12],charged:false});
  assert.equal(choose(x),null);
});

test("surviving keywords gate aircraft, fortifications and vehicles, including attached groups",()=>{
  const x=setup(),g=x.pieces.get("A1"),[guard,leader]=g.members;
  guard.unit.keywords=["Character"];
  leader.unit.keywords=["Vehicle"];
  assert.ok(choose(x));
  x.units[0].models=1;
  assert.equal(choose(x),null);
  for(const kw of [["Vehicle","walker"],["CHARACTER","VEHICLE"],["Infantry"]]){
    leader.unit.keywords=kw;
    assert.ok(choose(x));
  }
  for(const kw of [["Aircraft","Walker"],["Fortification"],["Vehicle","Walker pilot"],[],undefined]){
    leader.unit.keywords=kw;
    assert.equal(choose(x),null);
  }
  leader.unit.keywords=["Infantry"];
  g.game="aos";
  assert.equal(choose(x),null);
});

test("route length can raise the roll or rule out a charge even when the gap fits",()=>{
  const x=setup({cp:2,graph:board({x:4,y:8,w:2,h:4})});
  const plan=choose(x);
  assert.equal(plan.required,7);
  assert.ok(plan.route.distance>6&&plan.route.distance<7);
  assert.equal(choose({...x,mode:"fray"}),null);
  assert.equal(choose({...x,graph:board({x:4,y:3,w:2,h:14})}),null);
  assert.equal(choose({...x,graph:board({x:4,y:0,w:2,h:24})}),null);
});

test("a blocked final sight line or intervening enemy screen prevents contact",()=>{
  const x=setup({graph:board({x:5,y:9.5,w:2.5,h:1})});
  assert.equal(choose(x),null);
  x.graph=board();
  x.units.push({...x.units[1],id:"B2",pos:[5,10],charged:false});
  assert.equal(choose(x),null);
  x.units[2].models=0;
  assert.ok(choose(x));
});

test("protect a held marker first, then prefer the lower roll and break ties by ID",()=>{
  const x=setup(),[u,v]=x.units;
  x.units.push({...v,id:"B2",pos:[2,14]});
  assert.equal(choose(x).target,"B2");
  x.markers=[{id:"M3",pos:[11,10],owner:"own"}];
  assert.equal(choose(x).target,"B1");
  assert.match(choose(x).reason,/M3/);
  x.pieces.set("A2",x.pieces.get(u.id));
  x.units.unshift({...u,id:"A2"});
  assert.equal(choose(x).id,"A1");
  x.units[0].pos=[3,10];
  assert.equal(choose(x).id,"A2");
});

test("the browser module shares the tactics rules with the Node path",()=>{
  const root={WHTactics:require("../../web/tactics.js")};
  new Function("globalThis",fs.readFileSync(require.resolve("../../web/round_response.js"),"utf8"))(root);
  assert.deepEqual(root.WHRoundResponse.choose(setup()),choose(setup()));
});
