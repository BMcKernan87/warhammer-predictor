// Synthetic snapshots keep the geometry, mixed model allocation and VP caps explicit.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const {JSDOM}=require("jsdom"),control=require("../../web/round_control.js");
const scoring=require("../../web/round_score.js"),deck=require("../../web/missions_40k.json");

function award(markers,window,extras={}){
  const input={side:"own",mission:"Battlefield Dominance",round:2,window,priorTotal:0,priorRound:0,events:{},...extras};
  return {window,input,...scoring.score({...input,game:"40k",deck,markers})};
}
function run(){
  const units=[{id:"A1",side:"own",name:"Guard <unit>",models:2,wounds:4,oc:3,pos:[13,10],shocked:false}];
  const markers=[
    {id:"M1",kind:"centre",pos:[10,10],ownOC:4,enemyOC:3,owner:"own",previous:"own"},
    {id:"M2",kind:"ownHome",pos:[1,1],owner:"own"},
    {id:"M3",kind:"enemyHome",pos:[22,22],owner:"enemy"}
  ];
  const frame={units,markers,awards:[award(markers,"own-end")]};
  const models=(id,wounds)=>id==="A1"?[{name:"Guard",oc:2},{name:"Leader <b>",oc:1}].slice(wounds>2?0:1):null;
  return {board:{game:"40k",side:"A",name:"Layout"},deck,frames:[{},frame],models};
}
function place(t){
  const {window}=new JSDOM("<main></main>",{runScripts:"outside-only"});
  t.after(()=>window.close());
  return window.document.querySelector("main");
}

test("each model has its own OC, preserving teammates, source text and replay",t=>{
  const host=place(t),r=run(),before=structuredClone(r.frames);
  control.mount(host,r,1,"A1");
  assert.equal(host.querySelector("details").open,false);
  assert.equal(host.querySelector("unit,label b,[data-round]"),null);
  assert.match(host.textContent,/Guard <unit>/);
  assert.match(host.textContent,/Leader <b> · OC 1/);
  const [guard,leader]=host.querySelectorAll("input");
  assert.ok(guard.checked&&leader.checked);
  assert.match(host.textContent,/You 4 · Opponent 3 · Holder You → You/);
  leader.click();
  assert.match(host.textContent,/1 \/ 2 in range · group OC 2/);
  assert.match(host.textContent,/You 3 · Opponent 3 · Holder You → Neither/);
  assert.match(host.textContent,/Turn end · You · 2 → 0 VP/);
  leader.click();guard.click();
  assert.match(host.textContent,/You 2 · Opponent 3 · Holder You → Opponent/);
  leader.click();
  assert.match(host.textContent,/You 1 · Opponent 3/);
  assert.deepEqual(r.frames,before);
  control.mount(host,r,1,"A1");
  assert.equal(host.querySelectorAll("input:checked").length,2);
});

test("Command uses its own survivors and checks, including when wiped by turn end",t=>{
  const host=place(t),r=run(),f=r.frames[1];
  f.command=structuredClone({units:f.units,markers:f.markers});
  f.awards.unshift(award(f.command.markers,"command"));
  Object.assign(f.units[0],{models:1,wounds:1,oc:1});
  Object.assign(f.markers[0],{ownOC:2,owner:"enemy"});
  f.awards[1]=award(f.markers,"own-end",{priorRound:8,priorTotal:8});
  control.mount(host,r,1,"A1");
  const [start,end]=host.querySelectorAll("[role=group]");
  assert.equal(start.querySelectorAll("input").length,2);
  assert.equal(end.querySelectorAll("input").length,1);
  start.querySelector("input").click();
  assert.match(start.textContent,/Command · You · 8 → 3 VP/);
  assert.doesNotMatch(start.textContent,/Turn end/);
  assert.match(end.textContent,/1 \/ 1 in range · group OC 1/);
  assert.match(end.textContent,/Turn end · You · 0 → 0 VP/);
  Object.assign(f.units[0],{wounds:0,models:0});
  control.mount(host,r,1,"A1");
  assert.equal(host.querySelectorAll("[role=group]").length,1);
  assert.match(host.textContent,/Command · You · 8 → 8 VP/);
  f.awards.shift();
  control.mount(host,r,1,"A1");
  assert.equal(host.textContent,"");
});

test("opponent allocation and scoring use relative sides with round caps",t=>{
  const host=place(t),r=run(),f=r.frames[1];
  r.board.side="B";
  f.units[0].side="enemy";
  Object.assign(f.markers[0],{ownOC:3,enemyOC:4,owner:"enemy"});
  f.awards=[award(f.markers,"own-end",{side:"enemy",priorTotal:20,priorRound:14})];
  control.mount(host,r,1,"A1");
  host.querySelector("input").click();
  assert.match(host.textContent,/You 3 · Opponent 2 · Holder Opponent → You/);
  assert.match(host.textContent,/Opponent · 1 → 0 VP/);
});

test("changing a final turn award frees game allowance for battle end at the same position",t=>{
  const host=place(t),r=run(),f=r.frames[1];
  f.markers[0].kind="expansion";
  f.markers.push({id:"M4",kind:"centre",pos:[1,20],owner:"own",previous:"own"});
  const extra={round:5,mission:"Unstoppable Force",events:{kills:0}};
  f.awards=[award(f.markers,"own-end",{...extra,priorTotal:36}),
    award(f.markers,"battle-end",{...extra,priorTotal:44,priorRound:8})];
  control.mount(host,r,1,"A1");
  host.querySelector("input").click();
  assert.match(host.textContent,/Turn end · You · 8 → 4 VP/);
  assert.match(host.textContent,/Battle end · You · 1 → 5 VP/);
});

test("inactive groups and modes clear the panel, unresolved and shocked groups cannot be edited",t=>{
  const host=place(t),r=run(),f=r.frames[1],u=f.units[0],m=f.markers[0];
  const show=()=>control.mount(host,r,1,"A1");
  for(const patch of [{pos:[13.01,10]},{pos:null},{waiting:"embarked"},{excluded:"Profile"},{models:0},{wounds:0}]){
    f.units[0]={...u,...patch};show();assert.equal(host.textContent,"");
  }
  f.units[0]=u;
  u.shocked=true;show();
  assert.match(host.textContent,/Battle-shocked/);
  assert.equal(host.querySelector("input"),null);
  u.shocked=null;show();assert.equal(host.querySelector("input"),null);
  u.shocked=false;m.owner="unknown";show();assert.equal(host.querySelector("input"),null);
  m.owner="own";r.models=()=>[{oc:null},{oc:1}];show();assert.equal(host.querySelector("input"),null);
  assert.match(host.textContent,/Check model allocation/);
  control.mount(host,r,0,"A1");assert.equal(host.textContent,"");
  r.benchmark=true;show();assert.equal(host.textContent,"");
  r.benchmark=false;r.board.game="aos";show();assert.equal(host.textContent,"");
});

test("browser export avoids new point claims without a resolved scoring check",t=>{
  const host=place(t),w=host.ownerDocument.defaultView,r=run(),f=r.frames[1];
  w.WHRoundScore=scoring;
  w.eval(fs.readFileSync(require.resolve("../../web/round_control.js"),"utf8"));
  const show=()=>w.WHRoundControl.mount(host,r,1,"A1");
  f.awards=[];show();assert.match(host.textContent,/No VP check/);
  f.awards=[{window:"own-end"}];show();assert.match(host.textContent,/unavailable/);
  f.awards=[award(f.markers,"own-end",{mission:"Consecrate"})];show();
  host.querySelector("input").click();
  assert.match(host.textContent,/VP unresolved/);
  assert.doesNotMatch(host.textContent,/→ \d+ VP/);
});
