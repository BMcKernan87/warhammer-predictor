// AoS spells in the five-round replay (round_game.js, cfg.spells). Synthetic warscrolls and lore, made up for
// tests. Casting 2D6 >= value, double 1 miscasts (D3 mortal to the caster), one enemy WIZARD within 30" may unbind
// by beating the roll; mortal damage rolled from the effect reader, ward per point; replay policies in the checks.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const lore=[
  {name:"Grave Bolt",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"6",
    text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible enemy unit within 18\" of them to be the target, then make a casting roll of 2D6.\nEffect: Inflict D3 mortal damage on the target."},
  {name:"Soul Sap",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"7",
    text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible friendly unit within 12\" of them to be the target, then make a casting roll of 2D6.\nEffect: Heal (3) the target."}];
const rulesA={...aos.rulesA,faction_rules:[...aos.rulesA.faction_rules,...lore]};
const seer={name:"Bone Seer",role:"Infantry Hero",keywords:["HERO","INFANTRY","WIZARD"],stats:{Move:'6"',Save:"5+",Control:"2",Health:"5",Ward:"",UnitSize:"1",Cost:"120"},
  weapons:[{name:"Staff",type:"MELEE",range:"",A:"2",hit:"4+",wound:"4+",rend:"-",D:"1",abilities:""}],abilities:[]};
const rulesB={...aos.rulesB,units:[...aos.rulesB.units,seer]};
const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
const setup=(list="Spell Lore - Lore of Testing",foeWizard=true)=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(rulesA,list,{unit:aos.knights,models:5},{unit:aos.lord,models:1}),
  enemy:army(rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1},...(foeWizard?[{unit:seer,models:1}]:[]))});
const play=(o,cfg)=>{const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:1,...cfg});for(let i=0;i<10;i++)sim.next();return sim.frames;};

test("spells are cast only when switched on, by a WIZARD of the active army, with the rules followed",()=>{
  let cast=0,unbound=0,fail=0;
  for(let seed=1;seed<=40;seed++){
    const frames=play(setup(),{seed,spells:true});
    assert.ok(frames[0].checks.some(c=>/You · spells in the replay: Grave Bolt \(6\)\. 2 other spells not cast/.test(c)),"Quickblood (no casting value) and Soul Sap (friendly target) are not cast");
    assert.ok(frames[0].checks.some(c=>/one attempt per WIZARD/.test(c)));
    for(const [i,f] of frames.entries())for(const e of f.events.filter(e=>e.kind==="spell")){
      const caster=f.units.find(u=>u.id===e.id);
      assert.equal(caster.side,f.active);assert.equal(caster.name,"Blood Lord","only the list's WIZARD knows the lore");
      assert.equal(e.spell,"Grave Bolt");
      const total=e.dice[0]+e.dice[1];
      if(e.miscast){assert.deepEqual(e.dice,[1,1]);continue;}
      if(e.cast===false){assert.ok(total<6);fail++;continue;}
      assert.ok(total>=6);
      if(e.unbound){assert.ok(e.unbind[0]+e.unbind[1]>total);unbound++;continue;}
      cast++;
      assert.ok(e.amount>=1&&e.amount<=3);assert.equal(e.damage,Math.min(e.had,e.amount-e.saved));
      assert.ok(e.saved<=e.amount);
    }
    assert.equal(frames.flatMap(f=>f.events).filter(e=>e.kind==="spell").length<=frames.filter(f=>f.active==="own").length,true,"one attempt per wizard per turn");
  }
  assert.ok(cast>0&&fail>0&&unbound>0,"cast, failed and unbound all occur: "+[cast,fail,unbound]);
  const off=play(setup(),{});
  assert.ok(!off.some(f=>f.events.some(e=>e.kind==="spell")));
  assert.ok(!off[0].checks.some(c=>/spells in the replay/.test(c)));
});
test("no lore named in the list: no lore spells; no enemy WIZARD: never unbound",()=>{
  const none=play(setup(""),{spells:true});
  assert.ok(none[0].checks.some(c=>/You · spells in the replay: none/.test(c)));
  for(let seed=1;seed<=15;seed++){
    const frames=play(setup(undefined,false),{seed,spells:true});
    assert.ok(!frames.some(f=>f.events.some(e=>e.unbound)));
  }
});
test("a 'closest visible enemy unit' spell takes the closest visible target at any range",()=>{
  const blast={name:"Sky Blast",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"5",
    text:"Declare: Pick a friendly WIZARD to cast this spell, then pick the closest visible enemy unit to them that has not been picked to be the target of this ability this turn to be the target. Then, make a casting roll of 2D6.\nEffect: Inflict D3 mortal damage on the target."};
  const o=setup();o.before.rules={...rulesA,faction_rules:[...aos.rulesA.faction_rules,blast]};
  let seen=0;
  for(let seed=1;seed<=20;seed++){
    const frames=play(o,{seed,spells:true,terrain:[]}); // open board: every unit is visible
    assert.ok(frames[0].checks.some(c=>/You · spells in the replay: Sky Blast \(5\)/.test(c)));
    for(const [i,f] of frames.entries())for(const e of f.events.filter(e=>e.kind==="spell")){
      const prev=frames[i-1],u=prev.units.find(x=>x.id===e.id);
      const d=v=>Math.hypot(v.pos[0]-u.pos[0],v.pos[1]-u.pos[1]);
      const foes=prev.units.filter(v=>v.side!==u.side&&v.pos&&v.models>0);
      if(!u.pos||!foes.length)continue;
      const t=prev.units.find(v=>v.id===e.target);
      assert.ok(d(t)<=Math.min(...foes.map(d))+1e-6,"closest target");
      seen++;
    }
  }
  assert.ok(seen>0);
});
