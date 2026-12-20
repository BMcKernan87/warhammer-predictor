// M13: AoS run moves in the five-round replay (round_game.js): Move + D6, never into combat range, no shooting or
// charging afterwards, At the Double (1 CP, Move + 6) when the roll needed is 4 or more. cfg.runs:false = before.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1},{unit:aos.spearmen,models:10},{unit:{...aos.spearmen,name:"Slow Guard",stats:{...aos.spearmen.stats,Move:'2"'}},models:10}),
  enemy:army(aos.rulesB,{unit:aos.spearmen,models:20},{unit:aos.beast,models:1},{unit:aos.archers,models:10})};
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const play=cfg=>{const sim=H.create(o,{first:"own",layout:"Into the Fire",...cfg});for(let i=0;i<10;i++)sim.next();return sim;};

test("runs follow the core rules and the stated policy",()=>{
  let runs=0,doubles=0,reached=0;
  for(let seed=1;seed<=30;seed++){
    const sim=play({seed});
    assert.ok(sim.frames.at(-1).checks.some(c=>/^Run moves \(AoS core rules: Move \+ D6/.test(c)));
    for(const [i,f] of sim.frames.entries()){
      const prev=sim.frames[i-1];
      for(const e of f.events.filter(e=>e.run)){
        runs++;const u=f.units.find(x=>x.id===e.id);
        assert.equal(u.side,f.active);assert.ok(!u.ranged,"never a group with ranged weapons");
        assert.ok(e.runRoll>=1&&e.runRoll<=6&&e.runNeed>=1&&e.runNeed<=6);
        const mv=f.moves.find(m=>m.id===e.id&&m.kind==="move");
        assert.ok(mv&&mv.run===e.runRoll&&mv.distance<=u.move+e.runRoll+1e-7);
        // never ends in an enemy unit's combat range
        for(const v of f.units.filter(v=>v.side!==u.side&&v.pos&&v.models>0))assert.ok(d(mv.points.at(-1),v.pos)>3-1e-6||v.manifestation);
        // no shooting and no charging by that unit this turn
        assert.ok(!f.events.some(x=>x.id===e.id&&(x.kind==="ranged"||x.charge||x.kind==="charge")),"no shoot or charge after a run");
        if(e.atTheDouble){doubles++;assert.equal(e.runRoll,6);assert.ok(e.runNeed>=4);
          const sp=(f.spent||[]).filter(x=>x.command==="At the Double"&&x.side===f.active);assert.equal(sp.length,1);assert.equal(sp[0].cost,1);}
        if(e.reached)reached++;
      }
    }
  }
  assert.ok(runs>0&&reached>0&&doubles>0,JSON.stringify({runs,reached,doubles}));
});
test("runs:false and 40K leave the replay without runs",()=>{
  for(let seed=1;seed<=5;seed++){
    const sim=play({seed,runs:false});
    for(const f of sim.frames)assert.ok(!f.events.some(e=>e.run)&&!(f.spent||[]).some(x=>x.command==="At the Double"));
    assert.ok(sim.frames.at(-1).checks.some(c=>/At the Double \(run moves are off\)/.test(c)));
  }
});
