// AoS core commands in the five-round replay (round_game.js): CP each round (4, +1 underdog on VP, +1 for the
// side with fewer auxiliary units), Forward to Victory re-rolls only a failed charge, Power Through hits a
// lower-Health unit in combat with a unit that charged, each command once per army per phase, CP never
// negative, and commands:false leaves the replay as before. Synthetic warscrolls (fixtures/aos_roster.js).
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
  ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
const setup=(own=[],enemy=[])=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1},...own),
  enemy:army(aos.rulesB,{unit:aos.spearmen,models:5},{unit:aos.beast,models:1},...enemy)});
function play(o,cfg={}){
  const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:1,...cfg});
  for(let i=0;i<10;i++)sim.next();
  return sim.frames;
}
const health=u=>({"Night Knights":3,"Blood Lord":6,"Shield Spearmen":1,"Bone Beast":12})[u.name];

test("CP each round: 4, +1 for the underdog, never negative",()=>{
  for(const seed of [1,2,3,4,5,6,7,8]){
    const frames=play(setup(),{seed});
    for(const f of frames.slice(1)){
      assert.ok(f.cp.own>=0&&f.cp.enemy>=0);
      assert.ok(f.cp.own<=5&&f.cp.enemy<=5);
    }
    // the side behind on VP at the start of a round gets 5
    for(let i=1;i<frames.length;i+=2){
      const before=frames[i-1].vp,f=frames[i];
      const spent=k=>f.events.filter(e=>e.cost&&(f.active===k)).length;
      for(const k of ["own","enemy"]){
        const other=k==="own"?"enemy":"own";
        assert.equal(f.cp[k]+spent(k),4+(before[k]<before[other]?1:0),"round "+f.round+" "+k+" seed "+seed);
      }
    }
  }
});

test("Forward to Victory re-rolls only a failed charge, once per army per phase",()=>{
  let seen=0;
  for(const seed of [1,2,3,4,5,6,7,8]){
    for(const f of play(setup(),{seed})){
      const ftv=f.events.filter(e=>e.command==="Forward to Victory");
      assert.ok(ftv.length<=1);
      for(const e of ftv){
        seen++;
        assert.ok(e.dice[0]+e.dice[1]<e.required,"first roll failed");
        assert.equal(e.success,e.reroll[0]+e.reroll[1]>=e.required);
        assert.match(e.text,/Forward to Victory \(1 CP\): re-rolled/);
      }
      for(const e of f.events.filter(e=>e.kind==="charge"&&!e.reroll&&!e.success))
        assert.ok(f.events.some(x=>x.command==="Forward to Victory"),"a failed charge keeps its roll only after the army used the command");
    }
  }
  assert.ok(seen>=4,"the fixture produces re-rolls");
});

test("Power Through: charged unit, lower-Health target, D3 mortal damage",()=>{
  const frames=play(setup(),{seed:7});
  const pt=frames.flatMap(f=>f.events.filter(e=>e.command==="Power Through").map(e=>({f,e})));
  assert.equal(pt.length,1);
  const {f,e}=pt[0],u=f.units.find(x=>x.id===e.id),v=f.units.find(x=>x.id===e.target);
  assert.ok(health(v)<health(u));
  assert.ok(e.roll>=1&&e.roll<=3&&e.damage<=e.roll);
  assert.ok(f.events.some(x=>x.kind==="charge"&&x.id===e.id&&x.success),"the unit charged this turn");
  assert.match(e.text,/Follow-up move not modelled/);
});

test("Auxiliary units: the side with fewer gets 1 more CP",()=>{
  const frames=play(setup([],[{unit:aos.spearmen,models:5,regiment:"aux"}]),{seed:3});
  const f=frames[1];
  assert.equal(f.cp.own+f.events.filter(e=>e.cost&&f.active==="own").length,5);
});

test("commands:false: no CP, no command events",()=>{
  for(const seed of [2,7]){
    const frames=play(setup(),{seed,commands:false});
    for(const f of frames){assert.equal(f.cp,null);assert.ok(!f.events.some(e=>e.command));}
  }
});
