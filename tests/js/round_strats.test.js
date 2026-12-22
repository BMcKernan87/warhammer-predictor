// 40K core stratagems in the five-round replay (cfg.strats): Command Re-roll on a failed charge, Explosives,
// Crushing Impact and Counteroffensive. Synthetic Ork-style rosters; no rules export needed.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const G=require("../../web/round_game.js");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
  ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const big=kw=>kw.includes("Monster")||kw.includes("Vehicle");
const row=(name,n,...kw)=>({models:n,unit:unit(name,{n,M:8,T:big(kw)?9:5,W:kw.includes("Infantry")?1:10,kw:["Orks",...kw],
  weapons:[wpn("Choppa",{melee:true,A:3,BS:3,S:5,AP:1,D:1}),wpn("Slugga",{range:12,A:1,BS:5,S:4,D:1})]})});
const orks=(...found)=>({game:"40k",faction:"Orks",rules:{},match:{found}});
const setup=()=>({game:"40k",side:"B",boardDeps,deck:require("../../web/missions_40k.json"),ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
  before:orks(row("Boyz",10,"Infantry","Grenades"),row("Gretchin",10,"Infantry","Grenades"),row("Squig",1,"Monster"),row("Trukk",1,"Vehicle")),
  enemy:orks(row("Boyz",10,"Infantry","Grenades"),row("Grots",10,"Infantry","Grenades"),row("Wagon",1,"Vehicle"),row("Nobz",5,"Infantry"))});
const play=cfg=>{const sim=G.create(setup(),{layout:"Tipping Point",terrain:[],shock:true,...cfg},"before");while(sim.next());return sim;};
const evs=sim=>sim.frames.flatMap(f=>f.events.map(e=>({...e,turn:f.turn})));

test("off by default: no stratagem events and the same replay as before",()=>{
  for(const seed of [1,4,9]){
    const a=play({seed,first:"enemy"}),b=play({seed,first:"enemy",strats:false});
    assert.ok(!evs(a).some(e=>e.stratagem||e.kind==="stratagem"));
    assert.deepEqual(JSON.stringify(a.frames),JSON.stringify(b.frames));
  }
});

test("each stratagem follows its rule, costs CP and is used once per phase per army",()=>{
  const seen={};
  for(let seed=1;seed<=15;seed++){
    const sim=play({seed,first:seed%2?"enemy":"own",strats:true}),E=evs(sim);
    const used=new Map();
    for(const e of E.filter(e=>e.stratagem)){
      seen[e.stratagem]=(seen[e.stratagem]||0)+1;
      const side=sim.frames[0].units.find(u=>u.id===e.id)?.side;
      const key=side+"|"+e.stratagem+"|"+e.turn;assert.ok(!used.has(key),"once per phase: "+key);used.set(key,1);
      if(e.stratagem==="Explosives"){assert.equal(e.dice.length,6);assert.ok(e.damage<=e.dice.filter(d=>d>=4).length);assert.equal(e.cost,1);assert.match(e.text,/^Explosives \(1 CP\)/);}
      if(e.stratagem==="Crushing Impact"){assert.equal(e.dice.length,9,"dice equal to Toughness 9");assert.ok(e.toEnemy<=Math.min(6,e.dice.filter(d=>d>=5).length));assert.ok(e.toSelf<=Math.min(6,e.dice.filter(d=>d===1).length));}
      if(e.stratagem==="Command Re-roll"){assert.equal(e.kind,"charge");assert.equal(e.reroll.length,2);assert.ok(e.dice[0]+e.dice[1]<e.required,"only after a failed roll");assert.ok(e.required<=9,"only when 9 or less was needed");assert.equal(e.success,e.reroll[0]+e.reroll[1]>=e.required);}
      if(e.stratagem==="Counteroffensive")assert.equal(e.cost,2);
    }
    // CP never goes below zero
    for(const f of sim.frames)if(f.cp)assert.ok(f.cp.own>=0&&f.cp.enemy>=0);
  }
  for(const n of ["Explosives","Crushing Impact","Command Re-roll","Counteroffensive"])assert.ok(seen[n]>0,n+" is played at least once in 15 seeds");
});

test("only one side's stratagems with ownStrats, and the replay lists the policy",()=>{
  const sim=play({seed:1,first:"enemy",ownStrats:true});
  const sides=new Set(evs(sim).filter(e=>e.stratagem).map(e=>sim.frames[0].units.find(u=>u.id===e.id).side));
  assert.deepEqual([...sides],["own"]);
  assert.ok(sim.frames.at(-1).checks.some(c=>/Core stratagems are spent by fixed rules/.test(c)&&/Fire Overwatch, Rapid Ingress, Smokescreen and Epic Challenge are not played/.test(c)));
});
