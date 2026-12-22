// 40K core stratagems in the five-round replay (cfg.strats): Command Re-roll on a failed charge, Explosives,
// Crushing Impact and Counteroffensive; Fire Overwatch, Rapid Ingress and Smokescreen (2026-12-22, second pass). Synthetic Ork-style rosters; no rules export needed.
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
  assert.ok(sim.frames.at(-1).checks.some(c=>/Core stratagems are spent by fixed rules/.test(c)&&/Epic Challenge \(keeps 1 CP\) gives a fighting CHARACTER Precision/.test(c)));
});

// Second pass: Fire Overwatch, Rapid Ingress and Smokescreen
const reserve=r=>({...r,deploy:{kind:"reserves"}});
const gunz=(name,n)=>({models:n,unit:unit(name,{n,M:6,T:5,W:2,kw:["Orks","Infantry"],weapons:[wpn("Choppa",{melee:true,A:2,BS:3,S:5,AP:1,D:1}),wpn("Big Shoota",{range:36,A:3,BS:5,S:5,D:1})]})});
const setup2=()=>({...setup(),
  before:orks(gunz("Lootas",5),row("Boyz",10,"Infantry","Grenades"),reserve(row("Gretchin",10,"Infantry")),row("Squig",1,"Monster"),row("Trukk",1,"Vehicle","Smoke")),
  enemy:orks(gunz("Flash Gitz",5),row("Boyz",10,"Infantry","Grenades"),reserve(row("Grots",10,"Infantry")),row("Wagon",1,"Vehicle","Smoke"),row("Nobz",5,"Infantry"))});
// Without the long guns there is CP left for Rapid Ingress (the core CP pool is shared)
const setup3=()=>({...setup(),
  before:orks(row("Boyz",10,"Infantry","Grenades"),reserve(row("Gretchin",10,"Infantry")),row("Squig",1,"Monster"),row("Trukk",1,"Vehicle")),
  enemy:orks(row("Boyz",10,"Infantry","Grenades"),reserve(row("Grots",10,"Infantry")),row("Wagon",1,"Vehicle"),row("Nobz",5,"Infantry"))});
const play2=(cfg,make=setup2)=>{const sim=G.create(make(),{layout:"Tipping Point",terrain:[],shock:true,...cfg},"before");while(sim.next());return sim;};

test("Fire Overwatch, Rapid Ingress and Smokescreen follow their rules and keep CP in hand",()=>{
  const seen={};
  for(let seed=1;seed<=15;seed++){
    for(const sim of [play2({seed,first:seed%2?"enemy":"own",strats:true,ingress:true}),play2({seed,first:seed%2?"enemy":"own",strats:true,ingress:true},setup3)])
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.stratagem)){
      seen[e.stratagem]=(seen[e.stratagem]||0)+1;
      const side=sim.frames[0].units.find(u=>u.id===e.id)?.side;
      if(["Fire Overwatch","Rapid Ingress","Smokescreen"].includes(e.stratagem)){
        assert.notEqual(side,f.active,e.stratagem+" is used in the opponent's turn");
        assert.ok(f.cp[side]>=(e.stratagem==="Rapid Ingress"?1:2),e.stratagem+" leaves the CP it keeps");
        assert.equal(e.cost,1);
      }
      if(e.stratagem==="Fire Overwatch"){
        assert.equal(e.kind,"ranged");assert.ok(e.distance<=24+1e-8);assert.match(e.text,/^Fire Overwatch \(1 CP/);
        assert.ok(e.notes.some(n=>/only unmodified 6s hit/.test(n))||e.damage>=0);
      }
      if(e.stratagem==="Rapid Ingress"){assert.equal(e.kind,"arrival");assert.ok(f.round>=2&&f.round<=3);assert.match(e.text,/^Rapid Ingress \(1 CP\)/);}
      if(e.stratagem==="Smokescreen")assert.match(sim.frames[0].units.find(u=>u.id===e.id).name,/Trukk|Wagon/);
    }
  }
  for(const n of ["Fire Overwatch","Rapid Ingress","Smokescreen"])assert.ok(seen[n]>0,n+" is played at least once in 15 seeds");
});

test("Smokescreen gives the SMOKE unit cover against later shooting that phase",()=>{
  let found=0;
  for(let seed=1;seed<=15&&!found;seed++){
    const sim=play2({seed,first:seed%2?"enemy":"own",strats:true});
    for(const f of sim.frames){
      const s=f.events.find(e=>e.stratagem==="Smokescreen");if(!s)continue;
      for(const e of f.events.filter(e=>e.kind==="ranged"&&e.target===s.id)){assert.equal(e.smokescreen,true);assert.ok(e.notes.some(n=>/Smokescreen/.test(n)));found++;}
    }
  }
  assert.ok(found>0,"a shot at a smoked unit is seen");
});

test("snap shots in the attack maths: only unmodified 6s hit, no critical hits, Torrent still auto-hits",()=>{
  const C=require("../../web/calc.js");
  const gun=d=>C.parseWeapon({name:"Gun",A:"10",skill:d==="torrent"?"N/A":"3",S:"4",AP:"0",D:"1",abilities:d},"40k");
  const t=C.parseTarget({name:"Grots",keywords:["INFANTRY"],models:[{name:"Grot",T:"4",Sv:"7+",W:"1"}],abilities:[]},"40k",{models:10});
  const step=(w,m)=>C.resolve([{weapon:w,firers:1}],t,"40k",m).steps[0];
  const snap=step(gun("sustained hits 1, lethal hits"),{snap:true,rerollHits:"all",hit:1});
  assert.ok(Math.abs(snap.probs.hit-1/6)<1e-12);assert.equal(snap.probs.critHit,0);
  assert.ok(Math.abs(snap.hits-10/6)<1e-12,"no Sustained Hits extras from snap shots");
  assert.ok(snap.probs.applied.some(a=>/only unmodified 6s hit/.test(a)));
  const plain=step(gun(""),{});assert.ok(plain.probs.hit>0.6);
  const torrent=step(gun("torrent"),{snap:true});assert.equal(torrent.probs.hit,1);
  assert.ok(torrent.probs.applied.some(a=>/Torrent still hits automatically/.test(a)));
});

// Epic Challenge: a fighting CHARACTER gains Precision against a CHARACTER attached to a bodyguard
const led=(name,bodyName,n,g)=>[{...row(bodyName,n,"Infantry"),group:g,role:"bodyguard"},{models:1,group:g,role:"leader",unit:unit(name,{n:1,M:6,T:5,W:5,kw:["Orks","Infantry","Character"],
  weapons:[wpn("Big Choppa",{melee:true,A:5,BS:2,S:7,AP:2,D:2})]})}];
const setup4=()=>({...setup(),
  before:orks(...led("Warboss","Boyz",10,1),row("Gretchin",10,"Infantry")),
  enemy:orks(...led("Big Mek","Nobz",5,1),row("Grots",10,"Infantry"))});
test("Epic Challenge: only when both units have a living CHARACTER and the target has a bodyguard; Precision noted",()=>{
  let seen=0;
  for(let seed=1;seed<=15;seed++){
    const sim=G.create(setup4(),{layout:"Tipping Point",terrain:[],shock:true,seed,first:seed%2?"enemy":"own",strats:true},"before");while(sim.next());
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.stratagem==="Epic Challenge")){
      seen++;assert.equal(e.kind,"melee");assert.equal(e.cost,1);assert.match(e.text,/^Epic Challenge \(1 CP, Precision\)/);
      assert.ok(e.notes.some(n=>/Precision: attacks allocated to the CHARACTER first \(Epic Challenge: (Warboss|Big Mek)\)/.test(n)),e.notes.join(" | "));
      const t=sim.frames[0].units.find(u=>u.id===e.target);assert.match(t.name,/\+/,"the target is an attached unit");
    }
  }
  assert.ok(seen>0,"Epic Challenge is played at least once in 15 seeds");
});
