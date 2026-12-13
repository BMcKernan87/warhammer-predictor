// Synthetic scenarios only. Verify timing, evidence and isolation from the map.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const R=require("../../web/round_review.js"),H=require("../../web/round_game.js");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const names=["Conserve CP","Insane Bravery"];
function paired(){
  const guard=unit("Guard",{n:4,OC:2,W:1,M:5,ab:["Reanimation Protocols"]});
  guard.models[0].Ld="12+";
  const foe=unit("Patrol",{n:1,OC:1,W:8,M:5,weapons:[wpn("Bolt",{range:24,A:3,BS:2,S:8,AP:5})]});
  const roster=(unit,models)=>({game:"40k",rules:{},match:{found:[{unit,models}]},names:""});
  const o={game:"40k",side:"A",first:"own",deck:require("../../web/missions_40k.json"),
    before:{...roster(guard,4),faction:"Necrons"},enemy:roster(foe,1),
    ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
    boardDeps:{DEPLOY40K:{Lane:{A:{left:true},D:{left:false},
      obj:[["Attacker home",2.5,6.5],["Centre",10.5,6.5],["Defender home",18.5,6.5]]}},
      bdGeo:()=>({W:21,H:13,er:2}),bdIn:(zone,x)=>zone.left?x<=6.5:x>=14.5}};
  return [false,true].map(bravery=>{
    const run=H.create(o,{layout:"Lane",terrain:[],seed:2,bravery});
    for(let i=0;i<4;i++)run.next();
    return run;
  });
}
test("Command review uses the pre-movement marker and repeats that award with one contribution removed",()=>{
  const runs=paired();
  runs[1].frames[3].markers=[]; // The end map alone cannot explain the difference.
  const before=JSON.stringify(runs),d=R.find(runs);
  assert.deepEqual([d.turn,d.window,d.side,d.points,d.open],[3,"command","own",[0,3],false]);
  assert.deepEqual(d.markers.map(m=>[m.id,m.owners,m.oc]),[["M2",["enemy","own"],[[0,1],[8,1]]]]);
  const [a,b]=d.markers[0].contributors;
  assert.equal(a[0].without,0); // Losing the marker does not change this side's award.
  assert.equal(b[0].name,"Guard");
  assert.equal(b[0].without,0);
  assert.equal(b[1].pivotal,false);
  const html=R.html(runs,names,4);
  assert.match(html,/^<button.*data-jump="3">First score difference .*Round 2.*your turn.*Command/);
  assert.match(html,/Conserve CP 0 VP → Insane Bravery 3 VP/);
  assert.match(html,/Guard.*your award would be 0 VP/);
  assert.equal(JSON.stringify(runs),before);
});
test("cannot see a later split, compare mismatched starts or change benchmark output",()=>{
  const runs=paired();
  assert.equal(R.find(runs,2),null);
  assert.equal(R.html(runs,names,2),"");
  assert.equal(R.html([runs[0]],names,4),"");
  assert.equal(R.html(runs,names,0),"");
  assert.equal(R.html([runs[0],runs[0]],names,4),"");
  for(const patch of [{benchmark:true},{first:"enemy"},{board:{...runs[1].board,name:"Other"}}]){
    assert.equal(R.find([runs[0],{...runs[1],...patch}]),null);
  }
});
const score=(side="own",window="own-end",points=0,open=false)=>({side,window,points,open,mission:"Review"});
function example(owner,awards){
  const tie=owner==="neutral";
  const u={id:"A1",side:"own",models:1,oc:tie?1:2,pos:[0,0],name:"Unit"};
  const enemy={...u,id:"B1",side:"enemy",oc:1};
  return {board:{name:"Demo",game:"40k"},first:"own",frames:[{turn:0},{turn:1,round:1,active:"own",
    markers:[{id:"M1",owner,ownOC:u.oc,enemyOC:1,pos:[0,0],previous:"neutral"}],units:[u,enemy],awards}]};
}
test("different holders with equal points get a control check, never a score difference",()=>{
  const runs=[example("neutral",[score()]),example("own",[score()])];
  assert.equal(R.find(runs),null);
  const s=R.html(runs,names,1);
  assert.match(s,/Different control, same award/);
  assert.match(s,/M1 · Neither → You/);
  assert.doesNotMatch(s,/First score difference/);
  runs[0].frames[1].markers[0].owner="unknown";
  assert.equal(R.html(runs,names,1),"");
});
test("opponent awards, overlapping windows and unchanged holders stay separate",()=>{
  const a=example("own",[score(),score("enemy","opponent-end",1),score("enemy","battle-end",3)]);
  const b=example("own",[score(),score("enemy","opponent-end",4),score("enemy","battle-end",0)]);
  const d=R.find([a,b]);
  assert.deepEqual([d.side,d.window,d.points,d.markers],["enemy","opponent-end",[1,4],[]]);
  const s=R.html([a,b],names,1);
  assert.match(s,/Turn end for the other player/);
  assert.match(s,/Opponent’s award/);
  assert.match(s,/mission condition/);
  assert.doesNotMatch(s,/holder would change/);
});
test("missing Command evidence never falls back to a later position",()=>{
  const runs=[example("neutral",[score("own","command")]),example("own",[score("own","command",2)])];
  assert.deepEqual(R.find(runs).markers,[]);
  assert.doesNotMatch(R.html(runs,names,1),/M1/);
});
test("partial scoring shows only a subtotal and uncertain control cannot identify a pivotal group",()=>{
  const runs=paired(),f=runs[1].frames[3];
  f.awards.find(a=>a.window==="command").open=true;
  f.command.markers[1].ownOC=null;
  const d=R.find(runs);
  assert.equal(d.open,true);
  assert.deepEqual(d.markers[0].contributors[1],[]);
  const html=R.html(runs,names,3);
  assert.match(html,/subtotal difference/);
  assert.match(html,/Scoring is incomplete/);
  assert.doesNotMatch(html,/award would be|First score difference/);
});
test("AoS tied control retains the prior holder and every roster label is escaped",()=>{
  const a=example("neutral",[score()]),b=example("own",[score("own","own-end",2)]);
  const f=b.frames[1];
  for(const r of [a,b])r.board.game="aos";
  f.units[0].name="<img onerror='bad'>";
  f.units[0].oc=1;f.markers[0].ownOC=1;
  f.units.push({...f.units[0],id:"A2"});f.markers[0].ownOC++;
  f.markers[0].previous="own";
  assert.equal(R.find([a,b]).markers[0].contributors[1][0].pivotal,false);
  f.markers[0].previous="enemy";
  const html=R.html([a,b],["<script>","Edited"],1);
  assert.match(html,/&lt;img onerror=&#39;bad&#39;&gt;/);
  assert.match(html,/&lt;script&gt;/);
  assert.doesNotMatch(html,/<img|<script/);
});

test("an unresolved earlier award for this player marks a later comparison as partial",()=>{
  const a=example("own",[score("own","own-end",0,true),score("own","battle-end",2)]);
  const b=example("own",[score("own","own-end",0),score("own","battle-end",1)]);
  assert.equal(R.find([a,b]).open,true);
  a.frames[1].awards[0].open=false;
  assert.equal(R.find([a,b]).open,false);
  b.frames[0].open={own:true,enemy:false};
  assert.equal(R.find([a,b]).open,true);
});
