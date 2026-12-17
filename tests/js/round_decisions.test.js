// Synthetic replay exercises. A short lane fixes the distances between the
// two front groups and an optional home defender without editing live state.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js");
const {unit,wpn}=require("./fixtures/ab_roster.js"),aos=require("./fixtures/aos_roster.js");
const lane={
  DEPLOY40K:{Lane:{A:{left:true},D:{left:false},
    obj:[["Attacker home",2.5,6.5],["Centre",10.5,6.5],["Defender home",18.5,6.5]]}},
  bdGeo:()=>({W:21,H:13,er:2}),bdIn:(zone,x)=>zone.left?x<=6.5:x>=14.5
};
function group(name,n=1,extras={}){
  return {models:n,unit:unit(name,{n,OC:1,W:8,M:5,...extras})};
}
const roster=(...found)=>({game:"40k",rules:{},match:{found},names:""});
function setup(before,enemy){
  return {game:"40k",side:"A",boardDeps:lane,deck:require("../../web/missions_40k.json"),
    ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",before,enemy};
}
function exercise(o,settings={},turns=10){
  const sim=H.create(o,{first:"own",layout:"Lane",terrain:[],seed:1,...settings});
  for(let i=0;i<turns;i++)sim.next();
  return sim.frames;
}
const slot=(frame,id)=>frame.units.find(u=>u.id===id);
const centre=frame=>frame.markers.find(m=>m.kind==="centre");
const events=(frame,kind)=>frame.events.filter(e=>e.kind===kind);
function contest(){
  const defenders=group("Guard",4,{W:1,OC:2,ab:["Reanimation Protocols"]});
  defenders.unit.models[0].Ld="12+";
  defenders.unit.faction="Necrons";
  const ranged=group("Patrol",1,{weapons:[wpn("Bolt",{range:24,A:3,BS:2,S:8,AP:5})]});
  return setup({...roster(defenders),faction:"Necrons"},roster(ranged));
}
function response(){
  const weapons=[wpn("Staff",{melee:true,A:1,BS:6,S:2})];
  return setup(roster(group("Advance",1,{weapons})),
    roster(group("Guard",1,{weapons}),group("Reserve",1,{weapons,pts:40})));
}

test("both players gain CP each turn and command snapshots precede movement",()=>{
  const frames=exercise(setup(roster(group("Left")),roster(group("Right"))));
  for(const f of frames)assert.deepEqual(f.cp,{own:f.turn,enemy:f.turn});
  const [start,first,second]=frames;
  assert.deepEqual(slot(first.command,"A1").pos,slot(start,"A1").pos);
  assert.notDeepEqual(slot(first.command,"A1").pos,slot(first,"A1").pos);
  assert.equal(centre(first.command).owner,"neutral");
  assert.equal(centre(first).owner,"own");
  assert.equal(centre(second.command).owner,"own");
  assert.equal(centre(second).owner,"neutral");
});

test("shock precedes Necron recovery and removes control before command scoring",()=>{
  const o=contest(),frames=exercise(o,{seed:2},3);
  const prior=frames[2],f=frames[3],u=slot(f.command,"A1");
  assert.equal(slot(prior,"A1").models,2);
  assert.equal(centre(prior).owner,"own");
  const [shock]=events(f,"shock"),[recovery]=events(f,"recovery");
  assert.equal(shock.id,"A1");
  assert.equal(shock.dice.length,2);
  assert.equal(recovery.id,"A1");
  assert.ok(f.events.indexOf(shock)<f.events.indexOf(recovery));
  assert.ok(recovery.restored>0&&recovery.restored<=2);
  assert.equal(u.models,2+recovery.restored);
  assert.equal(u.wounds,u.models);
  assert.equal(u.shocked,true);
  assert.equal(u.oc,0);
  assert.equal(centre(f.command).owner,"enemy");
  const award=f.awards.find(a=>a.window==="command");
  assert.equal(award.points,0);
  const score=require("../../web/round_score.js").score;
  const points=markers=>score({game:o.game,deck:o.deck,markers,...award.input}).points;
  assert.equal(points(f.command.markers),0);
  assert.equal(points(prior.markers),3);
});

test("skipping either command rule leaves the other enabled",()=>{
  const steady=exercise(contest(),{seed:2,shock:false},3)[3];
  assert.equal(events(steady,"shock").length,0);
  assert.equal(events(steady,"recovery").length,1);
  const u=slot(steady.command,"A1");
  assert.equal(u.oc,2*u.models);
  assert.equal(centre(steady.command).owner,"own");
  assert.equal(steady.awards.find(a=>a.window==="command").points,3);
  const wounded=exercise(contest(),{seed:2,reanimation:false},3)[3];
  assert.equal(events(wounded,"shock").length,1);
  assert.equal(events(wounded,"recovery").length,0);
  assert.equal(slot(wounded.command,"A1").models,2);
  assert.equal(centre(wounded.command).owner,"enemy");
});

test("recovery states exact odds before rolling, including a contested marker",()=>{
  const steady=exercise(contest(),{seed:2,shock:false},3)[3];
  const [plain]=events(steady,"recovery");
  assert.deepEqual(plain.odds,{returnChance:1,returnChanceBeam:1,beamInRange:false,marker:null});
  assert.match(plain.text,/^Odds before rolling: 100% to return a model/);
  // A stronger Patrol (OC 7) holds the centre against 2 surviving Guards (OC 4).
  const o=contest();
  o.enemy.match.found[0].unit.models[0].OC="7";
  const f=exercise(o,{seed:2,shock:false},3)[3],[rec]=events(f,"recovery");
  assert.deepEqual(rec.odds.marker,{id:centre(f).id,need:8,chance:2/3,chanceBeam:1});
  assert.match(rec.text,/needs OC 8 here\): 66\.7%, 100% with the beam/);
});

test("an earlier failure persists through healing and a new turn until a successful re-test",()=>{
  const o=contest();
  o.before.match.found[0].unit.models[0].Ld="7+";
  const frames=exercise(o,{seed:54},5);
  const failed=frames[3],prior=frames[4],passed=frames[5];
  assert.equal(slot(failed.command,"A1").models,4);
  assert.equal(slot(failed.command,"A1").shocked,true);
  assert.equal(slot(prior,"A1").models,3);
  assert.equal(slot(prior,"A1").oc,0);
  assert.equal(events(prior,"shock").length,0);
  assert.equal(events(passed,"shock")[0].shocked,false);
  assert.equal(slot(passed.command,"A1").oc,8);
  assert.equal(centre(passed.command).owner,"own");
});

test("Insane Bravery protects the pivotal holder once, before rolling",()=>{
  const frames=exercise(contest(),{seed:2,bravery:true},5);
  const [first,second]=frames.flatMap(f=>events(f,"shock"));
  assert.equal(first.bravery,true);
  assert.deepEqual(first.dice,[]);
  assert.deepEqual(frames[3].cp,{own:2,enemy:3});
  assert.equal(centre(frames[3].command).owner,"own");
  assert.equal(second.bravery,false);
  assert.equal(second.dice.length,2);
  assert.deepEqual(frames[5].cp,{own:4,enemy:5});
  assert.equal(centre(frames[5].command).owner,"enemy");
});

test("missing Leadership leaves control open and missing army rules require an explicit assumption",()=>{
  const o=contest(),sheet=o.before.match.found[0].unit;
  sheet.models[0].Ld="";
  sheet.abilities=[];
  const f=exercise(o,{seed:2},3)[3];
  assert.equal(slot(f.command,"A1").shocked,null);
  assert.equal(slot(f.command,"A1").oc,null);
  assert.equal(centre(f.command).owner,"unknown");
  assert.equal(f.awards.find(a=>a.window==="command").open,true);
  assert.equal(events(f,"recovery").length,0);
  const assumed=exercise(o,{seed:2,assumeProtocols:true},3)[3];
  assert.equal(events(assumed,"recovery").length,1);
  assert.equal(centre(assumed.command).owner,"unknown");
  o.before.faction="Orks";
  assert.equal(events(exercise(o,{seed:2,assumeProtocols:true},3)[3],"recovery").length,0);
});

test("destroyed groups stay out of subsequent command phases",()=>{
  const frames=exercise(contest(),{seed:8});
  assert.equal(slot(frames[4],"A1").models,0);
  for(const f of frames.slice(5)){
    assert.equal(slot(f.command,"A1").models,0);
    assert.equal(events(f,"shock").length,0);
    assert.equal(events(f,"recovery").length,0);
  }
});

test("Leap spends on the attempt and a successful responder fights among the chargers",()=>{
  for(const [seed,success] of [[1,true],[5,false]]){
    const f=exercise(response(),{seed,intervention:"leap"},1)[1];
    const [charge]=events(f,"charge"),replies=events(f,"reaction");
    assert.equal(replies.length,1);
    const [reply]=replies;
    assert.equal(charge.success,true);
    assert.equal(reply.id,"B2");
    assert.equal(reply.target,charge.id);
    assert.equal(reply.cost,1);
    assert.equal(reply.success,success);
    assert.equal(reply.required,6);
    assert.deepEqual(f.cp,{own:1,enemy:0});
    assert.equal(f.moves.some(m=>m.id===reply.id&&m.kind==="reaction"),success);
    const fights=events(f,"melee");
    assert.ok(f.events.indexOf(charge)<f.events.indexOf(reply)&&f.events.indexOf(reply)<f.events.indexOf(fights[0]));
    assert.deepEqual(fights.map(e=>e.id),success?["A1","B2","B1"]:["A1","B1"]);
  }
});

test("Leap protects the marker still held after charges and preserves scoring snapshots",()=>{
  const staff={weapons:[wpn("Staff",{melee:true,A:1,BS:6,S:2})]};
  const friends=roster(group("Reserve",1,{...staff,pts:40}),group("Scout",1,{M:6}),group("Anchor",1,{OC:2}));
  const foes=roster(group("Rush",1,staff),group("Runner",1,staff),group("Home",1,{pts:40}));
  const o=setup(friends,foes),card=lane.DEPLOY40K.Lane;
  o.boardDeps={...lane,DEPLOY40K:{Lane:{...card,obj:[...card.obj,["Flank",10.5,11.5]]}}};
  const [,opening,f]=exercise(o,{intervention:"leap"},2);
  // Both held at Command. B1 ties the nearer centre, B2 leaves the flank
  // narrowly held. The defender should prefer the longer charge to B2.
  assert.equal(centre(opening).owner,"own");
  assert.equal(centre(f.command).owner,"own");
  assert.equal(centre(f.command).enemyOC,0);
  assert.equal(centre(f).previous,"own");
  assert.equal(centre(f).owner,"neutral");
  assert.equal(f.markers.find(m=>m.id==="M4").owner,"own");
  const [reply]=events(f,"reaction");
  assert.equal(reply.target,"B2");
  assert.match(reply.text,/Defend marker M4/);
});

test("a movement order cannot suppress an earlier reaction when going second",()=>{
  const o=response();
  [o.before,o.enemy]=[o.enemy,o.before];
  const cfg={first:"enemy",seed:2,intervention:"leap"};
  const automatic=exercise(o,cfg,2);
  const order={id:"A2",round:1,goal:"hold"};
  const ordered=exercise(o,{...cfg,order},3);
  assert.equal(events(automatic[1],"reaction")[0].id,"A2");
  assert.equal(events(automatic[1],"reaction")[0].success,true);
  assert.deepEqual(ordered[1],automatic[1]);
  assert.deepEqual(ordered[2].events.filter(e=>e.order).map(e=>e.order),["followed"]);
  assert.equal(slot(ordered[2],"A2").orderedHold,true);
  assert.equal(slot(ordered[3],"A2").orderedHold,false);
  const first=exercise(o,{first:"own",order},3);
  assert.equal(slot(first[2],"A2").orderedHold,true);
  assert.equal(slot(first[3],"A2").orderedHold,false);
});

test("an impossible order explains the missed move and preserves the prior goal",()=>{
  const immobile=response();
  immobile.before.match.found[0].unit.models[0].M="0";
  for(const [o,round,cfg,reason] of [
    [response(),2,{},/Engaged/],
    [response(),1,{terrain:[{x:8,y:0,w:1,h:13}]},/no route/],
    [immobile,1,{},/No movement/],
    [contest(),3,{seed:8},/destroyed/]
  ]){
    const order={id:"A1",round,goal:"M3"};
    const frames=exercise(o,{...cfg,order},2*round-1);
    const decisions=frames.flatMap(f=>f.events.filter(e=>e.order));
    assert.equal(decisions.length,1);
    assert.equal(decisions[0].order,"blocked");
    assert.match(decisions[0].text,reason);
    assert.notEqual(slot(frames.at(-2),"A1").goal,"M3");
    assert.equal(slot(frames.at(-1),"A1").goal,slot(frames.at(-2),"A1").goal);
  }
});

test("approaching a marker counts a move and a group already at its destination",()=>{
  const o=response();
  o.before.match.found.push(group("Anchor",1,{pts:20,M:3}));
  for(const [id,goal,distance] of [["A1","M2",4],["A2","M1",0]]){
    const f=exercise(o,{order:{id,goal,round:1}},1)[1];
    const decisions=f.events.filter(e=>e.order);
    assert.deepEqual(decisions.map(e=>[e.id,e.order,e.distance]),[[id,"followed",distance]]);
  }
});

test("Fray waits for 2 CP, then can react to a unit that did not charge",()=>{
  const frames=exercise(response(),{intervention:"fray"},3);
  assert.equal(events(frames[1],"charge")[0].success,true);
  assert.equal(events(frames[1],"reaction").length,0);
  assert.equal(frames[1].cp.enemy,1);
  const f=frames[3],replies=events(f,"reaction");
  assert.equal(events(f,"charge").length,0);
  assert.equal(replies.length,1);
  const [reply]=replies;
  assert.equal(reply.id,"B2");
  assert.equal(reply.target,"A1");
  assert.equal(reply.cost,2);
  assert.deepEqual(f.cp,{own:3,enemy:1});
  assert.ok(reply.dice[0]+reply.dice[1]>6);
  assert.equal(reply.result,6);
  assert.equal(reply.success,true);
  assert.equal(events(f,"melee")[0].id,"B2");
});

test("40K command and reaction choices have no effect on an AoS replay",()=>{
  const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
    ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
  const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
  const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
    before:army(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1}),
    enemy:army(aos.rulesB,{unit:aos.spearmen,models:5},{unit:aos.beast,models:1})};
  const layout="Into the Fire";
  const frames=exercise(o,{layout,shock:true,reanimation:true,bravery:true,intervention:"fray"});
  assert.deepEqual(frames,exercise(o,{layout,shock:false,reanimation:false}));
  // With the AoS commands switched off no CP is tracked (round_aos_commands.test.js covers them on).
  for(const f of exercise(o,{layout,commands:false}))assert.equal(f.cp,null);
  for(const f of frames){
    assert.equal(f.command,null);
    assert.ok(!f.events.some(e=>["shock","recovery","reaction"].includes(e.kind)));
  }
});

function delivery(){
  const trukk=group("Trukk",1,{M:8,kw:["Orks","Transport","Vehicle"]});
  const passengers=n=>group("Meganobz",n,{kw:["Orks","Mega Armour","Infantry"],weapons:[
    wpn("Club",{melee:true,A:2,S:5})]});
  const guard=group("Stay home",1,{M:3,pts:20});
  const o=setup(roster(guard,trukk,passengers(3)),roster(group("Red"),group("Anchor")));
  o.after=roster(passengers(5),guard,trukk);
  o.before.faction=o.after.faction="Orks";
  return o;
}
const ride={carrier:"A2",passenger:"A3",mode:"rapid",round:1};
test("a rapid exit follows the carrier, skips movement and charge, and never enters from reserves",()=>{
  const [start,f,reply]=exercise(delivery(),{ride,ingress:true},3);
  assert.equal(slot(start,"A3").pos,null);
  assert.equal(events(start,"embark")[0].used,6);
  assert.equal(slot(f.command,"A3").waiting,"embarked");
  const exit=events(f,"exit")[0],rider=slot(f,"A3");
  assert.equal(exit.rapid,true);
  assert.deepEqual(rider.pos,exit.pos);
  const [x,y]=slot(f,"A2").pos;
  assert.ok(Math.hypot(rider.pos[0]-x,rider.pos[1]-y)<=3.000001);
  assert.ok(!f.events.some(e=>e.id==="A3"&&["move","charge","arrival"].includes(e.kind)));
  assert.equal(rider.noCharge,true);
  assert.equal(slot(reply,"A3").noCharge,false);
});
test("a tactical exit permits normal movement and a charge, including a carrier ordered to stay still",()=>{
  for(const plan of [{ride:{...ride,mode:"tactical"}},{ride,order:{id:"A2",round:1,goal:"hold"}}]){
    const [,f]=exercise(delivery(),plan,1);
    assert.equal(events(f,"exit")[0].rapid,false);
    assert.equal(slot(f,"A3").noCharge,false);
    assert.ok(f.events.some(e=>e.kind==="move"&&e.id==="A3"));
    assert.ok(f.events.some(e=>e.kind==="charge"&&e.id==="A3"));
  }
});
test("an edited build preserves both group identities and rechecks capacity, deployment and missing units",()=>{
  const o=delivery(),cfg={ride,layout:"Lane",first:"own",terrain:[]};
  const run=()=>H.create(o,cfg,"after");
  assert.equal(slot(run().frames[0],"A1").carrier,"A3");
  assert.equal(events(run().frames[0],"embark")[0].used,10);
  assert.equal(events(run().next(),"exit")[0].id,"A1");
  const rider=o.after.match.found[0];
  rider.deploy={kind:"reserves"};
  assert.throws(run,/outside reserves/);
  rider.deploy={kind:"embarked"};
  assert.equal(slot(run().frames[0],"A1").waiting,"embarked");
  rider.models=7;rider.unit.composition=["7 Meganobz"];
  assert.throws(run,/capacity/);
  o.after.match.found.shift();
  assert.throws(run,/present in each build/);
});
test("a destroyed carrier releases shocked passengers once and they retest at Command",()=>{
  const o=delivery();
  o.enemy.match.found=[group("Opposing group",1,{weapons:[wpn("Test",{range:72,A:20,S:20,D:10,BS:2,AP:6})]})];
  const frames=exercise(o,{ride:{...ride,round:3},seed:9,ingress:true},6);
  const f=frames[2],u=slot(f,"A3"),e=events(f,"emergency")[0];
  assert.equal(e.dice.length,3);
  assert.equal(e.damage,e.dice.filter(x=>x<=2).length);
  assert.equal(u.wounds,u.max-e.damage);
  assert.equal(u.shocked,true);assert.equal(u.oc,0);
  assert.ok(u.pos&&u.noCharge&&!u.waiting);
  assert.equal(events(frames[3],"shock").filter(e=>e.id==="A3").length,1);
  assert.equal(frames.flatMap(x=>x.events).filter(e=>e.id==="A3"&&["arrival","exit","emergency"].includes(e.kind)).length,1);
});
