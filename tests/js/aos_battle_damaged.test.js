// AoS monster Battle Damaged tables (2026-12-22): "While this unit has 10 or more damage points, the Attacks
// characteristic of its X is N." Read in aos_magic.js, offered in the attack calculator (ticked by hand), and used in
// the five-round replay once a single-model unit has that many damage points. Synthetic warscrolls; no rules bundle.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const M=require("../../web/aos_magic.js"),X=require("../../web/aos_play.js"),H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const close=(a,b,msg)=>assert.ok(Math.abs(a-b)<1e-9,`${msg}: got ${a}, expected ${b}`);
const W=(name,A,hit,wound,rend,D)=>({name,type:"MELEE",range:"",A,hit,wound,rend,D,abilities:""});
const damagedText="Effect: While this unit has 10 or more damage points, the Attacks characteristic of its Crushing Jaws is 3.";
const brute={name:"Grave Brute",role:"Monster",keywords:["MONSTER"],stats:{Move:'8"',Save:"4+",Control:"5",Health:"16",Ward:"",UnitSize:"1",Cost:"300"},
  weapons:[W("Crushing Jaws","6","3+","3+","1","2"),W("Tail","2","4+","3+","0","1")],
  abilities:[{name:"Battle Damaged",phase:"Passive",type:"Special",text:damagedText}]};

test("reads the Battle Damaged shape and nothing that only looks like it",()=>{
  const c=M.readEffect(damagedText).clauses;
  assert.equal(c.length,1);assert.equal(c[0].kind,"battleDamaged");assert.equal(c[0].weapon,"Crushing Jaws");assert.equal(c[0].attacks,"3");assert.equal(c[0].damagedAt,10);
  const k=M.readEffect("Effect: While this unit has 10 or more damage points, the Attacks characteristic of The Dread Mace is 4 and this unit has a Control characteristic of 10.").clauses[0];
  assert.equal(k.weapon,"Dread Mace");assert.equal(k.control,10);
  assert.equal(M.readEffect("Effect: The Attacks characteristic of its Crushing Jaws is 3.").clauses.length,0,"no threshold: not Battle Damaged");
  // the threshold never turns another effect into an always-on one
  assert.equal(M.readEffect("Effect: While this unit has 10 or more damage points, add 1 to hit rolls for attacks made by friendly units.").clauses.length,0);
});

test("attack calculator: an option for the attacker's own table, on that weapon only",()=>{
  const U=X.unitFacts({found:[{unit:brute,models:1}]},"A")[0],T=X.unitFacts(aos.B,"B")[0];
  const op=M.options(brute,T.unit,"A",{A:{},B:{}},{}).filter(o=>o.kind==="damaged");
  assert.equal(op.length,1);assert.equal(op[0].always,false,"never ticked by default");assert.match(op[0].label,/Crushing Jaws Attacks 3 while Grave Brute has 10 or more damage points/);
  const plain=X.attack.compute(U,T,{mode:"melee"}),hurt=X.attack.compute(U,T,{mode:"melee",magic:op});
  const jaws=r=>r.withBuffs.steps.find(s=>s.weapon==="Crushing Jaws").attacks,tail=r=>r.withBuffs.steps.find(s=>s.weapon==="Tail").attacks;
  close(jaws(plain),6,"jaws before");close(jaws(hurt),3,"jaws battle damaged");close(tail(hurt),tail(plain),"the other weapon is unchanged");
  assert.ok(hurt.withBuffs.applied.some(a=>/Battle damaged: Attacks 3 \(was 6\)/.test(a)));
});

const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const army=(rules,...found)=>({game:"aos",rules,match:{found},names:""});
const rulesB={...aos.rulesB,units:[...aos.rulesB.units,brute]};
const setup=()=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1},{unit:aos.archers,models:10}),
  enemy:army(rulesB,{unit:aos.spearmen,models:20},{unit:brute,models:1})});
const play=cfg=>{const sim=H.create(setup(),{first:"own",layout:"Into the Fire",...cfg});for(let i=0;i<10;i++)sim.next();return sim;};

test("replay: the monster's weapon drops to its damaged Attacks once it has 10 damage points; off with battleDamaged:false",()=>{
  let seen=0;
  for(let seed=1;seed<=12;seed++){
    const sim=play({seed});
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.kind==="melee"&&e.id&&(e.notes||[]).some(n=>/battle damaged/.test(n)))){
      const n=e.notes.find(n=>/battle damaged/.test(n));const pts=+n.match(/\((\d+) damage points\)/)[1];
      assert.ok(pts>=10,"only at 10 or more damage points");assert.match(n,/Crushing Jaws Attacks 3/);seen++;
    }
    const off=play({seed,battleDamaged:false});
    assert.ok(!off.frames.some(f=>f.events.some(e=>(e.notes||[]).some(n=>/battle damaged/.test(n)))));
  }
  assert.ok(seen>0,"the damaged profile is used at least once in 12 seeds");
});

test("split weapon profiles and a damaged Control characteristic",()=>{
  const c=M.readEffect("Effect: While this unit has 15 or more damage points, the Attacks characteristic of its Fortcrusha Flail is 11 for Calamitous Sweep and 4 for Crushing Blow.").clauses;
  assert.deepEqual(c.map(x=>[x.weapon,x.attacks,x.damagedAt]),[["Fortcrusha Flail: Calamitous Sweep","11",15],["Fortcrusha Flail: Crushing Blow","4",15]]);
  assert.ok(c.every(x=>x.also===undefined));
  // a brute whose table also drops its Control characteristic to 1
  const slow={...brute,name:"Slow Brute",abilities:[{name:"Battle Damaged",phase:"Passive",type:"Special",
    text:"Effect: While this unit has 10 or more damage points, the Attacks characteristic of its Crushing Jaws is 3 and this unit has a Control characteristic of 1."}]};
  const o=()=>({...setup(),enemy:army({...rulesB,units:[...rulesB.units,slow]},{unit:aos.spearmen,models:20},{unit:slow,models:1})});
  let seen=0;
  for(let seed=1;seed<=12;seed++){
    const sim=H.create(o(),{first:"own",layout:"Into the Fire",seed});for(let i=0;i<10;i++)sim.next();
    for(const f of sim.frames){const b=f.units.find(u=>u.name==="Slow Brute");if(!b||!b.models)continue;
      if(16-b.wounds>=10){assert.equal(b.oc,1,"damaged Control");seen++;}else assert.ok(b.oc==null||b.oc===5,"full Control "+b.oc);}
  }
  assert.ok(seen>0,"the brute reaches 10 damage points in some seed");
});

test("the last table shapes: a colon list with a Control line, and a caster's power level",()=>{
  const cog=M.readEffect("Effect: While this unit has 10 or more damage points:\nThe Attacks characteristic of its Crushing Iron Feet is 3.It has a Control characteristic of 5.");
  assert.deepEqual(cog.clauses.map(c=>[c.kind,c.weapon,c.attacks,c.control,c.damagedAt]),[["battleDamaged","Crushing Iron Feet","3",5,10]]);assert.equal(cog.unread.length,0);
  const seer=M.readEffect("Effect: While this unit has 10 or more damage points, subtract 3 from its power level.");
  assert.deepEqual(seer.clauses.map(c=>[c.kind,c.value,c.damagedAt]),[["damagedPower",-3,10]]);
  // without the threshold it stays unread as a passive: nothing says when it applies
  assert.deepEqual(M.readEffect("Effect: Subtract 1 from the target's power level.").clauses.map(c=>c.kind),["power"]);
  const ley=M.readEffect("Effect: While this unit has 10 or more damage points, when it uses the ‘Malfunctioning Leystone’ ability, roll 1 dice instead of 3.");
  assert.equal(ley.clauses.length,0,"still flagged");assert.equal(ley.unread.length,1);
});
