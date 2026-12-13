// Check the paired practice summary against both replayed and hand-worked turns.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const T=require("../../web/round_trials.js"),P=require("../../web/round_plans.js"),G=require("../../web/round_game.js");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const lane={
  DEPLOY40K:{Lane:{A:{left:true},D:{left:false},
    obj:[["Attacker home",2.5,6.5],["Centre",10.5,6.5],["Defender home",18.5,6.5]]}},
  bdGeo:()=>({W:21,H:13,er:2}),bdIn:(zone,x)=>zone.left?x<=6.5:x>=14.5
};
const row=(name,n=1,extras={})=>({models:n,unit:unit(name,{n,OC:1,W:8,M:5,...extras})});
const roster=(...found)=>({game:"40k",rules:{},match:{found},names:""});
function play(before,enemy,key,overrides={},order,after){
  const o={game:"40k",side:"A",boardDeps:lane,deck:require("../../web/missions_40k.json"),before,enemy,after,
    ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance"};
  const plan=P.pair(o,{layout:"Lane",terrain:[],first:"own",seed:2,...overrides},order,key);
  return plan.configs.map((cfg,i)=>{
    const r=G.create(o,cfg,plan.builds[i]);
    while(r.next()){}
    return r;
  });
}
const key=(name="Guard",side="A",index=1)=>JSON.stringify([side,name,index]);
function sample(){
  const unit=(id,side)=>({id,name:"Guard",side,key:[id[0],"Guard",1],models:2,points:50,oc:2,pos:[2,3]});
  const frame=()=>({units:[unit("A1","own"),unit("B1","enemy")],events:[],checks:[],
    vp:{own:0,enemy:0},open:{own:false,enemy:false},
    markers:[{id:"M1",owner:"own",previous:"own",ownOC:3,enemyOC:1,pos:[2,6]}]});
  return {seed:1,first:"own",board:{game:"40k",name:"Lane"},terrain:[],frames:Array.from({length:11},frame)};
}

test("each seed is paired with both first players including at the upper limit",()=>{
  assert.deepEqual(T.schedule(999999999,"enemy"),[999999999,0,1].flatMap(seed=>
    [{seed,first:"enemy"},{seed,first:"own"}]));
  for(const seed of [-1,NaN,1.2,1000000000,"2"])assert.throws(()=>T.schedule(seed,"own"));
  assert.throws(()=>T.schedule(42,"both"));
});
test("mismatched and incomplete replays cannot count as a pair",()=>{
  for(const diff of [{seed:2},{first:"enemy"},{terrain:[{x:1}]},{board:{game:"aos",name:"Lane"}},
                     {board:{game:"40k",name:"Other"}},{frames:sample().frames.slice(0,10)}]){
    assert.throws(()=>T.summary([sample(),{...sample(),...diff}],"order"),/finished pair/);
  }
});
test("partial mission awards stay outside both players’ comparisons, separated by first player",()=>{
  const rows=T.schedule(5,"own").map(({seed,first},i)=>{
    const a=sample(),b=sample();
    a.seed=b.seed=seed;a.first=b.first=first;
    a.frames[10].vp={own:8,enemy:10};
    b.frames[10].vp={own:9-i,enemy:10+i};
    if(i===4)a.frames[10].open.enemy=true;
    return T.summary([a,b],"builds");
  });
  assert.deepEqual([rows[0].own,rows[0].enemy],[1,0]);
  assert.deepEqual([rows[4].own,rows[4].enemy],[null,null]);
  assert.deepEqual(T.counts(rows,"own"),{total:3,n:2,own:{higher:1,same:0,lower:1},enemy:{higher:1,same:1,lower:0}});
  assert.deepEqual(T.counts(rows,"enemy"),{total:3,n:3,own:{higher:0,same:1,lower:2},enemy:{higher:3,same:0,lower:0}});
});

test("reordered duplicate entries match by army, name and occurrence despite swapped IDs",()=>{
  const current=roster(row("Guard"),row("Screen"),row("Guard"),row("Removed"));
  const edited=roster(row("Screen"),row("Guard"),row("Added"),row("Guard",2));
  const runs=play(current,roster(row("Guard")),"builds",{},null,edited);
  const groups=T.groups(runs),ids=k=>groups.find(g=>g.key===k).rows.map(u=>u?.id||null);
  assert.deepEqual(ids(key()),["A1","A2"]);
  assert.deepEqual(ids(key("Guard","A",2)),["A3","A4"]);
  assert.deepEqual(ids(key("Guard","B")),["B1","B1"]);
  assert.deepEqual(ids(key("Removed")),["A4",null]);
  assert.deepEqual(ids(key("Added")),[null,"A3"]);
  assert.equal(T.initialGroup(runs,"","builds").key,key("Guard","A",2));
  assert.equal(T.initialGroup(runs,"A2","builds").key,key("Screen"));
  const d=T.differences(runs);
  assert.deepEqual(d.added,["Added"]);assert.deepEqual(d.removed,["Removed"]);assert.deepEqual(d.changed,["Guard"]);
  assert.equal(T.activity(runs[1],key("Removed")),null);
});
test("a changed deployment goal counts even if the point is unchanged",()=>{
  const a=sample(),b=sample();
  b.frames[0].units[0].goal="M2";
  assert.deepEqual(T.differences([a,b]).moved,["A1 Guard"]);
});
test("control uses the turn-end positions through round three and respects AoS tie retention",()=>{
  const run=sample();
  run.frames[6].events.push({id:"A1",kind:"ranged"});
  run.frames[7].events.push({id:"A1",kind:"melee"},{id:"A1",kind:"emergency"});
  run.frames[7].units[0].models=0;
  const saved=JSON.stringify(run);
  assert.deepEqual(T.activity(run,key()),{held:true,pivotal:true,melee:false,ranged:true,emergency:false,alive:true});
  assert.equal(JSON.stringify(run),saved);
  run.board.game="aos";
  assert.equal(T.activity(run,key()).pivotal,false);
  run.frames[4].markers[0].previous="enemy";
  assert.equal(T.activity(run,key()).pivotal,true);
});
test("unknown control, excluded groups, skipped attacks and emergency exits remain distinct",()=>{
  const a=sample(),b=sample();
  for(const f of a.frames)f.markers[0].owner="unknown";
  a.frames[1].events.push({id:"A1",kind:"skipped"});
  a.frames[2].events.push({id:"A1",kind:"melee"});
  a.frames[10].checks.push("Check the loaded profile");
  b.frames[5].events.push({id:"A1",kind:"emergency"});
  b.frames[6].units[0].excluded="Check placement";
  const x=T.activity(a,key()),y=T.activity(b,key()),s=T.summary([a,b],"timing");
  assert.deepEqual([x.held,x.pivotal,x.melee,x.ranged],[null,null,true,null]);
  assert.deepEqual([y.emergency,y.alive],[true,null]);
  assert.deepEqual([s.skipped,s.checked,s.emergencies],[true,true,[false,true]]);
  b.frames[0].units[0].excluded="No allocation";
  assert.equal(T.activity(b,key()),null);
});
test("the focus and CP check follow the friendly spender even if the enemy acted first",()=>{
  const a=sample(),b=sample();
  for(const id of ["B1","A1"]){
    b.frames[2].events.push({id,kind:"shock",bravery:true});
    b.frames[3].events.push({id,kind:"reaction",cost:2,success:true});
  }
  b.frames[4].events.push({id:"A1",kind:"reaction",cost:2,success:false});
  for(const [k,n] of [["bravery",1],["fray",2]]){
    const s=T.summary([a,b],k);
    assert.deepEqual([s.spent,s.success],[n,1]);
    assert.equal(T.initialGroup([a,b],"",k).side,"own");
  }
});
test("the engine logs an actual Bravery spend and leaves missing Leadership unresolved",()=>{
  const guard=row("Guard",4,{W:1,OC:2}),foe=row("Patrol",1,{weapons:[wpn("Bolt",{range:24,A:3,BS:2,S:8,AP:5})]});
  for(const ld of ["12+",""]){
    guard.unit.models[0].Ld=ld;
    const pair=play(roster(guard),roster(foe),"bravery",{bravery:true});
    const r=T.summary(pair,"bravery");
    assert.equal(pair[0].frames[3].cp.own,3);assert.equal(pair[1].frames[3].cp.own,2);
    assert.deepEqual([r.spent,r.success,r.partial],[1,1,!ld]);
    if(!ld)assert.deepEqual([r.own,r.enemy],[null,null]);
  }
});
test("a real intervention uses the chosen side’s override and a movement order reports execution",()=>{
  const team=(name,pts)=>row(name,1,{pts,weapons:[wpn("Staff",{melee:true,A:1,BS:6,S:2})]});
  const own=roster(team("Guard"),team("Reserve",40)),enemy=roster(team("Advance"));
  const runs=play(own,enemy,"leap",{first:"enemy"});
  const r=T.summary(runs,"leap");
  assert.ok(r.spent>=1&&r.success>=1);
  assert.equal(T.initialGroup(runs,"","leap").key,key("Reserve"));
  assert.deepEqual(runs.map(g=>g.frames[1].cp.own),[1,0]);
  for(const [round,mark] of [[1,"followed"],[2,"blocked"]]){
    const pair=play(enemy,own,"order",{seed:1},{id:"A1",round,goal:"M3"});
    assert.equal(T.summary(pair,"order").mark,mark);
  }
});
