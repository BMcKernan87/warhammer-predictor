// AoS core commands in the five-round replay (round_game.js). CP each round (4, +1 underdog on VP, +1 for the
// side with fewer auxiliary units, unspent lost), each command once per army per phase, optional commands keep
// 1 CP in reserve, and the eight played commands follow their rules: Rally, Redeploy, Covering Fire,
// Counter-charge, Forward to Victory, All-out Attack, All-out Defence, Power Through (with its move).
// commands:false leaves the replay as before. Synthetic warscrolls (fixtures/aos_roster.js), seed sweeps.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+
  ";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
const setup=(own=[],enemy=[],spear=5)=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1},...own),
  enemy:army(aos.rulesB,{unit:aos.spearmen,models:spear},{unit:aos.beast,models:1},...enemy)});
function play(o,cfg={}){
  const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:1,...cfg});
  for(let i=0;i<10;i++)sim.next();
  return sim.frames;
}
const HEALTH={"Night Knights":3,"Blood Lord":6,"Shield Spearmen":1,"Bone Beast":12,"Grave Archers":1};
const MOVE={"Night Knights":12,"Blood Lord":6,"Shield Spearmen":5,"Bone Beast":8,"Grave Archers":5};
const OPTIONAL=new Set(["Rally","Redeploy","Covering Fire","All-out Attack","All-out Defence"]);
const fixtures=[setup(),setup([{unit:aos.archers,models:10}],[],30)];
const runs=[];
for(const o of fixtures)for(let seed=1;seed<=30;seed++)runs.push({seed,frames:play(o,{seed})});
const other=k=>k==="own"?"enemy":"own";

test("CP: 4 a round, +1 underdog, spent as recorded, never negative, optional commands keep 1",()=>{
  for(const {seed,frames} of runs){
    for(let i=1;i<frames.length;i++){
      const f=frames[i],prev=frames[i-1],first=i%2===1;
      for(const k of ["own","enemy"]){
        const start=first?4+(prev.vp[k]<prev.vp[other(k)]?1:0):prev.cp[k];
        const spent=f.spent.filter(x=>x.side===k);
        assert.equal(f.cp[k]+spent.reduce((t,x)=>t+x.cost,0),start,"seed "+seed+" turn "+f.turn+" "+k);
        let left=start;
        for(const x of spent){left-=x.cost;assert.ok(left>=0);if(OPTIONAL.has(x.command))assert.ok(left>=1,x.command+" keeps 1 CP");}
      }
      const keys=f.spent.map(x=>x.side+x.command+x.phase);
      assert.equal(new Set(keys).size,keys.length,"each command once per army per phase");
    }
  }
});

test("every played command occurs across the sweep",()=>{
  const seen=new Set(runs.flatMap(r=>r.frames.flatMap(f=>f.spent||[]).map(x=>x.command)));
  for(const c of ["Rally","Redeploy","Covering Fire","Counter-charge","Forward to Victory","All-out Attack","All-out Defence","Power Through"])
    assert.ok(seen.has(c),c);
  assert.ok(!seen.has("Magical Intervention"));
  assert.ok(runs[0].frames.at(-1).checks.some(c=>/At the Double \(1 CP\) on a run that needs a 4 or more\. Magical Intervention \(the replay casts no spells/.test(c)));
});

test("charge commands: Forward to Victory only after a failed roll; Counter-charge by the other side for 2 CP",()=>{
  for(const {frames} of runs)for(const f of frames){
    for(const e of f.events.filter(e=>e.command==="Forward to Victory")){
      assert.ok(e.dice[0]+e.dice[1]<e.required);
      assert.equal(e.success,e.reroll[0]+e.reroll[1]>=e.required);
    }
    for(const e of f.events.filter(e=>e.counter)){
      const u=f.units.find(x=>x.id===e.id);
      assert.notEqual(u.side,f.active);assert.match(e.text,/^Counter-charge \(2 CP\)/);
      assert.ok(f.spent.some(x=>x.command==="Counter-charge"&&x.side===u.side&&x.cost===2));
    }
  }
});

test("shooting and combat commands: Covering Fire, All-out Attack and All-out Defence",()=>{
  let aoa=0;
  for(const {frames} of runs)for(const f of frames){
    for(const e of f.events.filter(e=>e.commands?.includes("Covering Fire"))){
      assert.equal(e.kind,"ranged");assert.notEqual(f.units.find(x=>x.id===e.id).side,f.active);
      assert.match(e.text,/^Covering Fire \(1 CP, −1 to hit\)/);
    }
    for(const e of f.events.filter(e=>e.commands?.includes("All-out Attack"))){aoa++;assert.match(e.text,/\+1 to hit, −1 save for the rest of the turn/);}
    for(const e of f.events.filter(e=>e.commands?.includes("All-out Defence")))assert.match(e.text,/All-out Defence \(1 CP, (you|opponent)\): \+1 to save/);
    const logged=f.spent.filter(x=>x.command==="All-out Attack").length;
    assert.equal(f.events.filter(e=>e.commands?.includes("All-out Attack")).length,logged);
  }
  assert.ok(aoa>0);
});

test("Redeploy, Rally and Power Through follow their rules",()=>{
  const moves={moved:0,stayed:0};
  for(const {frames} of runs)for(const f of frames){
    for(const e of f.events.filter(e=>e.command==="Redeploy")){
      assert.ok(e.distance<=e.roll+1e-9&&e.roll>=1&&e.roll<=6);
      assert.notEqual(f.units.find(x=>x.id===e.id).side,f.active,"in the enemy movement phase");
    }
    for(const e of f.events.filter(e=>e.command==="Rally")){
      const u=f.units.find(x=>x.id===e.id);
      assert.equal(e.points,e.dice.filter(d=>d>=4).length);
      assert.ok(e.heal+e.returned*HEALTH[u.name]<=e.points);
    }
    for(const e of f.events.filter(e=>e.command==="Power Through")){
      const u=f.units.find(x=>x.id===e.id),v=f.units.find(x=>x.id===e.target);
      assert.ok(HEALTH[v.name]<HEALTH[u.name]);
      assert.ok(e.roll>=1&&e.roll<=3&&e.damage<=e.roll);
      assert.ok(f.events.some(x=>x.kind==="charge"&&x.id===e.id&&x.success),"the unit charged this turn");
      assert.ok(e.moved<=MOVE[u.name]);
      assert.match(e.text,/Moved|Stays in place|does not move/);
      moves[/Moved/.test(e.text)?"moved":"stayed"]++;
    }
  }
  assert.ok(moves.moved>0&&moves.stayed>0,"Power Through both moves and stays in the sweep");
});

test("Auxiliary units: the side with fewer gets 1 more CP",()=>{
  const frames=play(setup([],[{unit:aos.spearmen,models:5,regiment:"aux"}]),{seed:3});
  const f=frames[1];
  assert.equal(f.cp.own+f.spent.filter(x=>x.side==="own").reduce((t,x)=>t+x.cost,0),5);
  assert.equal(f.cp.enemy+f.spent.filter(x=>x.side==="enemy").reduce((t,x)=>t+x.cost,0),4);
});

test("commands:false: no CP, no command events",()=>{
  for(const seed of [2,7]){
    const frames=play(setup(),{seed,commands:false});
    for(const f of frames){assert.equal(f.cp,null);assert.equal(f.spent,undefined);assert.ok(!f.events.some(e=>e.command||e.commands||e.counter));}
  }
});

test("a unit is picked for at most 1 command per phase",()=>{
  for(const {frames} of runs)for(const f of frames)for(const e of f.events){
    const own=[...(e.commands||[])].filter(c=>c!=="All-out Defence");
    assert.ok(own.length<=1,e.text);
    if(e.counter)assert.ok(!e.reroll,"a counter-charging unit cannot also use Forward to Victory");
  }
});

// M9 (2026-12-19): decline one of your commands in one turn; everything else (dice, other turns before it) is the same
test("declining a command: logged at 0 CP, CP kept, earlier turns identical",()=>{
  let checked=0;
  for(const o of fixtures)for(let seed=1;seed<=30&&checked<6;seed++){
    const base=play(o,{seed});
    const f=base.find(x=>x.turn&&(x.spent||[]).some(s=>s.side==="own"&&!s.declined));
    if(!f)continue;
    const s=f.spent.find(x=>x.side==="own"),alt=play(o,{seed,decline:[{side:"own",turn:f.turn,command:s.command}]});
    const g=alt[f.turn];
    assert.ok(g.spent.some(x=>x.side==="own"&&x.command===s.command&&x.declined&&x.cost===0),"logged as declined");
    assert.ok(!g.spent.some(x=>x.side==="own"&&x.command===s.command&&!x.declined),"not spent that turn");
    for(let i=0;i<f.turn;i++)assert.deepEqual(alt[i].vp,base[i].vp,"turn "+i+" unchanged");
    assert.deepEqual(alt[f.turn-1].units.map(u=>[u.id,u.models,u.wounds]),base[f.turn-1].units.map(u=>[u.id,u.models,u.wounds]));
    // the CP ledger still adds up: CP before the turn minus what was spent this turn
    const spentOwn=fr=>fr.spent.filter(x=>x.side==="own").reduce((n,x)=>n+x.cost,0);
    if(f.turn%2===0)assert.equal(g.cp.own,alt[f.turn-1].cp.own-spentOwn(g),"same round: CP carried minus spent");
    checked++;
  }
  assert.ok(checked>=3,"enough seeds with a command to decline: "+checked);
  // the opponent's commands are not touched by your decline
  const base=play(fixtures[0],{seed:1}),f=base.find(x=>x.turn&&(x.spent||[]).some(s=>s.side==="enemy"));
  if(f){const s=f.spent.find(x=>x.side==="enemy"),alt=play(fixtures[0],{seed:1,decline:[{side:"own",turn:f.turn,command:s.command}]});
    assert.ok(alt[f.turn].spent.some(x=>x.side==="enemy"&&x.command===s.command&&!x.declined));}
});
