// Precision and Epic Challenge in the five-round replay (battle_exchange.activate, round_game.js). The group stays one
// wound pool, so the checks are: the hand-worked odds, a CHARACTER removed while its bodyguard stands, its abilities and
// attacks leaving with it, and the pool describing one exact state afterwards. Synthetic profiles only.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const E=require("../../web/battle_exchange.js"),G=require("../../web/round_game.js"),R=require("../../web/round_command.js");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const sword=(o={})=>wpn(o.name||"Blade",{melee:true,A:1,BS:2,S:8,AP:3,D:1,...o});
const entry=(name,n,role,o={})=>({models:n,group:1,role,unit:unit(name,{n,T:4,Sv:7,W:1,OC:2,...o})});
const group=(...found)=>E.units({game:"40k",match:{found}})[0];
const duelist=(ab="",kw=["Infantry","Character"])=>group({models:1,unit:unit("Duelist",{n:1,W:4,kw,weapons:[sword({A:2,D:2,ab})]})});
const squad=(o={})=>group(entry("Guards",3,"bodyguard",{weapons:[sword()]}),entry("Hero",1,"leader",{W:4,OC:1,kw:["Infantry","Character"],weapons:[sword({A:3})],...o}));
const fight=(own,enemy,o={})=>E.activate({game:"40k",mode:"melee",first:"own",own,enemy,ownWounds:o.a??E.health(own),enemyWounds:o.w??E.health(enemy),
  roll:.5,precisionRoll:.5,charged:null,...o});

test("Precision damage lands on the CHARACTER and the bodyguard stays",()=>{
  const A=duelist("Precision"),T=squad(),pool=E.health(T);
  assert.equal(pool,7,"three 1-wound guards and a 4-wound hero");
  // 2 attacks, hit on 2+, S8 v T4 wounds on 2+, no save, damage 2: each lands 25/36. Both: (25/36)^2 = .482
  const top=fight(A,T,{precisionRoll:.999});
  assert.equal(top.status,"ok",top.reason);assert.equal(top.wounds,4);
  assert.deepEqual(top.precision,{damage:4,destroyed:["Hero"],target:"Hero"});
  assert.deepEqual(E.alive(top.group,pool-4),{models:3,oc:6},"three guards left, no hero");
  // the sampler walks the exact distribution: 0 up to (11/36)^2, 2 up to 1-(25/36)^2, then 4
  const p0=(11/36)**2,p4=(25/36)**2;
  for(const [roll,d] of [[p0-1e-6,0],[p0+1e-6,2],[1-p4-1e-6,2],[1-p4+1e-6,4]])assert.equal(fight(A,T,{precisionRoll:roll}).wounds,d,"roll "+roll);
  // the listed order is kept without Precision (an unsampled activation is the old behaviour)
  const plain=fight(A,T,{precisionRoll:null,roll:.999});
  assert.equal(plain.group,undefined);assert.equal(plain.wounds,2,"one guard per attack");
});

test("a wounded CHARACTER keeps its wounds and stays last for everyone else",()=>{
  const A=duelist("Precision"),T=squad(),hit=fight(A,T,{precisionRoll:.3});
  assert.deepEqual(hit.precision,{damage:2,destroyed:[],target:"Hero"});
  const g=hit.group,left=E.health(T)-2;
  assert.equal(E.health(g),5,"3 guards and 2 wounds on the hero");assert.equal(left,5);
  assert.deepEqual(E.alive(g,5),{models:4,oc:7});assert.deepEqual(E.alive(g,2),{models:1,oc:1},"the guards go first");
  // the next Precision attack finishes it: 2 wounds left, one hit of damage 2 is enough
  const again=fight(A,g,{w:5,precisionRoll:.5});
  assert.deepEqual(again.precision.destroyed,["Hero"]);assert.deepEqual(E.alive(again.group,5-again.wounds),{models:3-(again.wounds-2),oc:2*(3-(again.wounds-2))});
});

test("earlier casualties, leftover damage and later recovery stay exact",()=>{
  const T=squad(),A=duelist("Precision");
  // one guard already lost; the hero then dies
  const hit=fight(A,T,{w:6,precisionRoll:.999});
  assert.deepEqual(E.alive(hit.group,2),{models:2,oc:4});
  // the dead hero is behind the dead guard, so healing brings back the guard and never the hero
  const necron=g=>({...g,members:g.members.map(m=>({...m,unit:{...m.unit,faction:"Necrons",abilities:[{name:"Reanimation Protocols",text:""}]}}))});
  const r=R.recovery({group:necron(hit.group),wounds:2,faction:"Necrons",roll:3});
  assert.equal(r.wounds,3,r.reason);assert.deepEqual(E.alive(hit.group,3),{models:3,oc:6});
  // damage beyond the hero's wounds goes to the guards: 4 attacks, all through, damage 2 each = hero (2 attacks) + 2 guards
  const four=group({models:1,unit:unit("Duelist",{n:1,W:4,kw:["Infantry","Character"],weapons:[sword({A:4,D:2,ab:"Precision"})]})});
  const big=fight(four,T,{precisionRoll:.9999999});
  assert.equal(big.wounds,6);assert.deepEqual(E.alive(big.group,1),{models:1,oc:2});
});

test("a destroyed leader takes its attacks and its protection with it",()=>{
  const fnp=[{name:"Shield",text:"While this model is leading a unit, models in that unit have the Feel No Pain 4+ ability."}];
  const T=squad({ab:fnp}),hero=fight(duelist("Precision"),T,{precisionRoll:.9999});
  assert.equal(T.defence.target.perModel[0].fnp,4,"the guards have the leader's Feel No Pain while it lives");
  if(!hero.precision.destroyed.length)assert.fail("the sampled top outcome destroys the hero");
  const g=hero.group,w=E.health(T)-hero.wounds,brute=duelist();
  const after=fight(brute,g,{w,precisionRoll:null,roll:.6});
  assert.ok(after.notes.some(n=>/a leader is destroyed\. Its abilities no longer protect the unit/.test(n)),after.notes.join("|"));
  // no Feel No Pain: both attacks land 25/36 each, so P(2 guards) = .482; with it the chance would be 25/36*(1/2+...) lower
  assert.equal(fight(brute,g,{w,precisionRoll:null,roll:1-(25/36)**2+1e-6}).wounds,2);
  assert.equal(fight(brute,g,{w,precisionRoll:null,roll:1-(25/36)**2-1e-6}).wounds,1);
  // the reply comes from the guards alone
  const reply=E.activate({game:"40k",mode:"melee",first:"enemy",own:brute,enemy:g,ownWounds:4,enemyWounds:w,roll:.5,charged:null});
  assert.equal(reply.status,"ok",reply.reason);assert.ok(reply.notes.some(n=>/× Blade/.test(n)));assert.ok(!reply.notes.some(n=>/1× Blade, |, 1× Blade/.test(n)),"no hero profile: "+reply.notes.join("|"));
});

test("Epic Challenge odds: only a CHARACTER, only a target with one, and the exact chance",()=>{
  const ctx=(own,enemy)=>({game:"40k",mode:"melee",first:"own",own,enemy,ownWounds:E.health(own),enemyWounds:E.health(enemy),charged:null});
  const T=squad(),o=E.epicOdds(ctx(duelist(),T));
  assert.equal(o.name,"Duelist");assert.ok(Math.abs(o.chance-(25/36)**2)<1e-9,"both attacks must land: "+o.chance);
  assert.equal(E.epicOdds(ctx(duelist("",["Infantry"]),T)),null,"not a CHARACTER");
  assert.equal(E.epicOdds(ctx(duelist("Precision"),T)),null,"the weapon already has it");
  assert.equal(E.epicOdds(ctx(duelist(),duelist())),null,"nothing to choose against a lone CHARACTER");
  assert.equal(E.epicOdds({...ctx(duelist(),T),mode:"ranged",distance:5}),null,"melee only");
  // the stratagem applies to that model only
  const hit=fight(duelist(),T,{epic:0,precisionRoll:.999});
  assert.deepEqual(hit.precision.destroyed,["Hero"]);
});

// The whole replay
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const orks=(...found)=>({game:"40k",faction:"Orks",rules:{},match:{found}});
const mob=(g,name)=>[{models:10,group:g,role:"bodyguard",unit:unit(name,{n:10,M:9,T:5,Sv:5,W:1,kw:["Orks","Infantry"],weapons:[sword({name:"Choppa",A:2,BS:3,S:4,AP:0})]})},
  {models:1,group:g,role:"leader",unit:unit(name+" boss",{n:1,M:9,T:5,Sv:5,W:4,OC:1,kw:["Orks","Infantry","Character"],weapons:[sword({name:"Klaw",A:5,D:2})]})}];
const setup=()=>({game:"40k",side:"B",boardDeps,deck:require("../../web/missions_40k.json"),ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
  before:orks(...[1,2,3,4].flatMap(i=>mob(i,"Boyz "+"ABCD"[i-1]))),enemy:orks(...[1,2,3,4].flatMap(i=>mob(i,"Gitz "+"ABCD"[i-1])))});
const play=cfg=>{const sim=G.create(setup(),{layout:"Tipping Point",terrain:[],shock:true,...cfg},"before");while(sim.next());return sim;};

test("the replay plays Epic Challenge, removes the CHARACTER and keeps every frame's models right",()=>{
  let used=0,killed=0;
  for(let seed=1;seed<=12;seed++){
    const sim=play({seed,first:seed%2?"enemy":"own",strats:true});
    for(const f of sim.frames){
      for(const e of f.events.filter(e=>e.stratagem==="Epic Challenge")){
        used++;assert.equal(e.kind,"melee");assert.equal(e.cost,1);assert.ok(e.chance>=.25);assert.match(e.text,/Epic Challenge \(1 CP, .* to destroy .*\): \d+ of it on the CHARACTER/);
        killed+=e.precision.destroyed.length;
      }
      for(const u of f.units.filter(u=>u.models)){
        const rows=sim.models(u.id,u.wounds,u.layout);
        assert.equal(rows.length,u.models,"turn "+f.turn+" "+u.id);
        if(!u.shocked&&u.oc!=null)assert.equal(rows.reduce((n,m)=>n+m.oc,0),u.oc);
      }
      if(f.cp)assert.ok(f.cp.own>=0&&f.cp.enemy>=0);
    }
  }
  assert.ok(used>0&&killed>0,"played "+used+", destroyed "+killed);
  // off, and no Precision weapons in the lists: identical to a replay that ignores Precision
  const a=play({seed:3,first:"own"}),b=play({seed:3,first:"own",precision:false});
  assert.deepEqual(a.frames.map(f=>f.events),b.frames.map(f=>f.events));
});
