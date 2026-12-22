// 40K Advance moves in the five-round replay (2026-12-22): a group without ranged weapons adds a D6 when that can put it in
// control range of a marker its army doesn't hold and no enemy is near enough to charge; no charge or Explosives after it.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const G=require("../../web/round_game.js");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const row=(name,n,M,...w)=>({models:n,unit:unit(name,{n,M,T:5,W:1,kw:["Orks","Infantry","Grenades"],weapons:[wpn("Choppa",{melee:true,A:3,BS:3,S:5,AP:1,D:1}),...w]})});
const gun=wpn("Shoota",{range:18,A:2,BS:5,S:4,D:1}),orks=(...found)=>({game:"40k",faction:"Orks",rules:{},match:{found}});
const setup=()=>({game:"40k",side:"B",boardDeps,deck:require("../../web/missions_40k.json"),ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
  before:orks(row("Boyz",10,5),row("Shootas",10,5,gun),row("Kommandos",5,6),row("Nobz",5,5)),enemy:orks(row("Gitz",10,5),row("Lootas",10,5,gun),row("Mob",5,6),row("Ladz",5,5))});
const play=cfg=>{const sim=G.create(setup(),{layout:"Tipping Point",terrain:[],shock:true,strats:true,...cfg},"before");while(sim.next());return sim;};

test("Advance: Move + D6 toward a marker, only without ranged weapons, and no charge or Explosives that turn",()=>{
  let n=0,reached=0;
  for(let seed=1;seed<=10;seed++){
    const sim=play({seed,first:seed%2?"own":"enemy"});
    assert.ok(sim.frames.at(-1).checks.some(c=>/^Advance moves \(Move \+ D6; no charge that turn\)/.test(c)));
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.run)){
      n++;reached+=e.reached?1:0;
      const u=f.units.find(x=>x.id===e.id);
      assert.ok(!/Shootas|Lootas/.test(u.name),"never a unit that could shoot");
      assert.ok(e.runRoll>=1&&e.runRoll<=6);assert.ok(e.distance<=u.move+e.runRoll+1e-6);assert.equal(e.atTheDouble,false);
      assert.match(e.text,/Advances: Move \d+″ \+ D6, rolled \d \(needed \d to reach control range\), (?:in|short of) control range; no charge this turn/);
      assert.ok(!f.events.some(x=>x.id===e.id&&(x.kind==="charge"||x.stratagem==="Explosives")),"no charge or Explosives after it");
    }
  }
  assert.ok(n>0&&reached>0,JSON.stringify({n,reached}));
});
test("runs:false plays the replay without Advance moves",()=>{
  for(let seed=1;seed<=4;seed++){const sim=play({seed,first:"own",runs:false});assert.ok(!sim.frames.some(f=>f.events.some(e=>e.run)));assert.ok(!sim.frames.at(-1).checks.some(c=>/Advance moves/.test(c)));}
});
