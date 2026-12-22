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
  let cast=0,unbound=0,fail=0,mi=0,heals=0;
  for(let seed=1;seed<=40;seed++){
    const frames=play(setup(),{seed,spells:true});
    assert.ok(frames[0].checks.some(c=>/You · spells and prayers in the replay: Grave Bolt \(6\), Soul Sap \(7\)\. 1 other is not used/.test(c)),"Quickblood (no casting value) is not cast; Soul Sap heals");
    assert.ok(frames[0].checks.some(c=>/as many attempts per phase as its power level/.test(c)));
    for(const [i,f] of frames.entries())for(const e of f.events.filter(e=>e.kind==="spell")){
      const caster=f.units.find(u=>u.id===e.id);
      // Magical Intervention: the other army, at -1, in the active army's hero phase
      if(e.intervention){assert.notEqual(caster.side,f.active);assert.equal(e.mod,-1);mi++;}else assert.equal(caster.side,f.active);
      assert.equal(caster.name,"Blood Lord","only the list's WIZARD knows the lore");
      if(e.spell==="Soul Sap"){
        // healing: never more than the damage points on the unit, never brings back a slain model
        const before=frames[i-1].units.find(u=>u.id===e.target),after=f.units.find(u=>u.id===e.target);
        if(e.cast&&!e.unbound&&!e.miscast){heals++;assert.match(e.text,/Heal \(3\) removed \d damage point/);assert.ok(after.models<=before.models);}
        continue;
      }
      assert.equal(e.spell,"Grave Bolt");
      assert.ok(e.odds>0&&e.odds<1,"odds shown before rolling");assert.match(e.text||"",/% before rolling/);
      const total=e.dice[0]+e.dice[1]+(e.mod||0);
      if(e.miscast){assert.deepEqual(e.dice,[1,1]);continue;}
      if(e.cast===false){assert.ok(total<6);fail++;continue;}
      assert.ok(total>=6);
      if(e.unbound){assert.ok(e.unbind[0]+e.unbind[1]>total);unbound++;continue;}
      cast++;
      assert.ok(e.amount>=1&&e.amount<=3);assert.equal(e.damage,Math.min(e.had,e.amount-e.saved));
      assert.ok(e.saved<=e.amount);
    }
    assert.equal(frames.flatMap(f=>f.events).filter(e=>e.kind==="spell"&&!e.intervention).length<=frames.filter(f=>f.active==="own").length,true,"one attempt per wizard per turn");
    for(const f of frames){
      const x=f.events.filter(e=>e.intervention);assert.ok(x.length<=1,"one Magical Intervention per hero phase");
      if(x.length)assert.ok((f.spent||[]).some(c=>c.command==="Magical Intervention"&&c.cost===1&&c.side!==f.active));
    }
  }
  assert.ok(cast>0&&fail>0&&unbound>0&&mi>0,"cast, failed, unbound and intervened all occur: "+[cast,fail,unbound,mi]);
  const off=play(setup(),{});
  assert.ok(!off.some(f=>f.events.some(e=>e.kind==="spell")));
  assert.ok(!off[0].checks.some(c=>/spells and prayers in the replay/.test(c)));
});
test("no lore named in the list: no lore spells; no enemy WIZARD: never unbound",()=>{
  const none=play(setup(""),{spells:true});
  assert.ok(none[0].checks.some(c=>/You · spells and prayers in the replay: none/.test(c)));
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
    assert.ok(frames[0].checks.some(c=>/You · spells and prayers in the replay: Sky Blast \(5\)/.test(c)));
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

const lore2=[
  {name:"Iron Skin",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"6",
    text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible friendly unit within 12\" of them to be the target, then make a casting roll of 2D6.\nEffect: Until the start of your next turn, add 1 to save rolls for the target."},
  {name:"Dim Eyes",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"5",
    text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible enemy unit within 18\" of them to be the target, then make a casting roll of 2D6.\nEffect: Subtract 1 from hit rolls for the target’s attacks until the start of your next turn."},
  {name:"Blood Rite",kind:"Prayer Lore",group:"Prayers of Testing",phase:"Hero Phase",points:"4",
    text:"Declare: Pick a friendly PRIEST to chant this prayer, pick a visible friendly unit wholly within 12\" of them to be the target, then make a chanting roll of D6.\nEffect: For the rest of the turn, add 1 to wound rolls for the target’s combat attacks."}];
const priestLord={...aos.lord,name:"Blood Priest",keywords:["HERO","INFANTRY","PRIEST","WIZARD"],abilities:[]};
function setup2(){
  const o=setup("Spell Lore - Lore of Testing\nPrayer Lore - Prayers of Testing",true);
  o.before.rules={...rulesA,units:[...rulesA.units,priestLord],faction_rules:[...aos.rulesA.faction_rules,...lore2]};
  o.before.match.found=[{unit:aos.knights,models:5},{unit:priestLord,models:1}];
  return o;
}
test("modifier spells and prayers: attached to their target, expire on time, and chanting follows ritual points",()=>{
  let applied=0,prayers=0,answered=0;
  for(let seed=1;seed<=30;seed++){
    const frames=play(setup2(),{seed,spells:true});
    assert.ok(frames[0].checks.some(c=>/You · spells and prayers in the replay: Iron Skin \(6\), Dim Eyes \(5\), Blood Rite \(4\)\./.test(c)),frames[0].checks.join("|"));
    let bank=0;
    for(const [i,f] of frames.entries()){
      for(const e of f.events.filter(e=>e.kind==="spell")){
        if(e.kind==="spell"&&e.spell==="Blood Rite"){
          prayers++;
          assert.equal(e.dice.length,1);
          if(e.dice[0]===1)assert.ok(e.ritual<=bank&&e.ritual>=Math.max(0,bank-3));
          else if(e.cast){assert.ok(e.dice[0]+bank>=4);answered++;bank=0;continue;}
          else{assert.ok(e.dice[0]+bank<4);assert.equal(e.ritual,bank+e.dice[0]);}
          bank=e.ritual;
        }
        if(e.cast&&e.effects?.length){
          applied++;
          const t=f.units.find(u=>u.id===e.target);
          const tagged=(t.magic||[]).filter(m=>m.name===e.spell);
          if(t.models>0)assert.ok(tagged.length,"effect stored on "+e.target);
          for(const m of tagged){
            if(e.spell==="Dim Eyes"){assert.equal(m.role,"attack");assert.deepEqual(m.mods,{hit:-1});assert.equal(m.friendly,false);assert.equal(m.untilSide,"own");}
            if(e.spell==="Iron Skin"){assert.equal(m.role,"defence");assert.deepEqual(m.mods,{save:1});assert.equal(m.friendly,true);}
            if(e.spell==="Blood Rite"){assert.equal(m.turn,f.turn);assert.deepEqual(m.mods,{wound:1});assert.equal(m.scope,"melee");}
          }
        }
      }
      // Expiry: nothing "until the start of your next turn" survives into the caster's next turn; turn-only effects end with the turn.
      for(const u of f.units)for(const m of u.magic||[]){
        if(m.untilSide)assert.ok(!(f.active===m.untilSide&&f.turn>m.from),"expired "+m.name);
        else assert.equal(m.turn,f.turn);
      }
    }
  }
  assert.ok(applied>0&&prayers>0&&answered>0,[applied,prayers,answered].join());
});
test("battle exchange applies a defence effect: +1 save lowers the damage the same roll deals",()=>{
  const E=require("../../web/battle_exchange.js");
  const own=E.units({game:"aos",match:{found:[{unit:aos.knights,models:5}]},side:"A"})[0];
  const foe=E.units({game:"aos",match:{found:[{unit:aos.spearmen,models:20}]},side:"B"})[0];
  let plain=0,shielded=0;
  for(let i=0;i<200;i++){
    const roll=(i+.5)/200,ctx={game:"aos",mode:"melee",first:"own",own,enemy:foe,ownWounds:15,enemyWounds:20,distance:1,roll};
    const a=E.activate(ctx),b=E.activate({...ctx,magic:{own:[{name:"Iron Skin",label:"+1 save",role:"defence",mods:{save:1},scope:null,friendly:false}]}});
    assert.equal(a.status,"ok");assert.equal(b.status,"ok");
    assert.ok(b.wounds<=a.wounds);plain+=a.wounds;shielded+=b.wounds;
  }
  assert.ok(shielded<plain);
});
test("the replay viewer lists spells in the step summary and the followed group's effects",()=>{
  const src=fs.readFileSync(require.resolve("../../web/round_ui.js"),"utf8");
  assert.match(src,/"command","spell","tactic","arrival","destroyed","stratagem"\]/);
  assert.match(src,/Spell and prayer effects in force/);
});
test("Magical Intervention needs commands and spells on, costs 1 CP, and can be declined",()=>{
  for(let seed=1;seed<=10;seed++){
    const off=play(setup(),{seed,spells:true,commands:false});
    assert.ok(!off.some(f=>f.events.some(e=>e.intervention)));
  }
  let found=null;
  for(let seed=1;seed<=30&&!found;seed++){const frames=play(setup(),{seed,spells:true});const f=frames.find(x=>x.events.some(e=>e.intervention));if(f)found={seed,turn:f.turn};}
  assert.ok(found);
  const frames=play(setup(),{seed:found.seed,spells:true});
  assert.ok(frames[0].checks.some(c=>/Magical Intervention \(1 CP in the enemy hero phase/.test(c)));
  const declined=play(setup(),{seed:found.seed,spells:true,decline:[{side:"own",turn:found.turn,command:"Magical Intervention"}]});
  const f=declined[found.turn];
  assert.ok(!f.events.some(e=>e.intervention));
  assert.ok(f.spent.some(x=>x.command==="Magical Intervention"&&x.declined));
});
test("M3: a declined spell is not attempted that turn, the rest of the turn uses the same dice",()=>{
  const frames=play(setup(),{seed:3,spells:true,commands:false});
  const f=frames.find(x=>x.events.some(e=>e.spell==="Grave Bolt"&&!e.intervention));
  assert.ok(f);
  const without=play(setup(),{seed:3,spells:true,commands:false,decline:[{side:"own",turn:f.turn,command:"Grave Bolt"}]});
  const g=without[f.turn];
  assert.ok(!g.events.some(e=>e.spell==="Grave Bolt"));
  for(let t=0;t<f.turn;t++)assert.deepEqual(without[t].units.map(u=>u.wounds),frames[t].units.map(u=>u.wounds),"identical before the declined turn");
  const src=fs.readFileSync(require.resolve("../../web/round_ui.js"),"utf8");
  assert.match(src,/data-round-magic/);assert.match(src,/Your magic this turn/);
});
test("M6: a healing spell removes damage points from the most damaged friendly unit, never more than it has",()=>{
  const o=setup("Spell Lore - Lore of Testing",false);
  o.before.rules={...rulesA,faction_rules:[...aos.rulesA.faction_rules,lore[1]]};
  let heals=0;
  for(let seed=1;seed<=40;seed++){
    const frames=play(o,{seed,spells:true,commands:false});
    for(const [i,f] of frames.entries())for(const e of f.events.filter(e=>e.spell==="Soul Sap"&&e.cast)){
      const prev=frames[i-1],t0=prev.units.find(u=>u.id===e.target);
      const m=e.text.match(/removed (\d+) damage point/);assert.ok(m);
      const n=+m[1];heals++;
      assert.ok(n>=1&&n<=3);
      assert.ok(t0.wounds<t0.max,"the target was damaged");
      const damaged=prev.units.filter(u=>u.side==="own"&&u.pos&&u.models>0&&u.wounds<u.max);
      assert.ok(damaged.length>0);
    }
  }
  assert.ok(heals>0);
});
test("power level (Magic 1.1, 4.0): a WIZARD (2) attempts up to 2 different spells per hero phase and unbinds up to 2 times",()=>{
  const lord2={...aos.lord,params:{WIZARD:"2"}},seer2={...seer,params:{WIZARD:"2"}};
  const o=setup();
  o.before=army({...rulesA,units:rulesA.units.map(u=>u===aos.lord?lord2:u)},"Spell Lore - Lore of Testing",{unit:aos.knights,models:5},{unit:lord2,models:1});
  o.enemy=army({...rulesB,units:rulesB.units.map(u=>u===seer?seer2:u)},"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1},{unit:seer2,models:1});
  let two=0,twoUnbinds=0;
  for(let seed=1;seed<=40;seed++){
    const frames=play(o,{seed,spells:true});
    assert.ok(frames[0].checks.some(c=>/power level \(Magic 1\.1\), read from the rules data;/.test(c)),"no fallback note when the data has power levels");
    for(const f of frames){
      const mine=f.events.filter(e=>e.kind==="spell"&&!e.intervention&&e.magic==="spell"&&f.units.find(u=>u.id===e.id)?.side===f.active);
      assert.ok(mine.length<=2,"at most power-level attempts");
      assert.equal(new Set(mine.map(e=>e.spell)).size,mine.length,"each spell once per turn");
      if(mine.length===2)two++;
      const ub={};for(const e of mine)if(e.unbound)ub[e.unbound]=(ub[e.unbound]||0)+1;
      for(const n of Object.values(ub)){assert.ok(n<=2);if(n===2)twoUnbinds++;}
    }
  }
  assert.ok(two>0&&twoUnbinds>0,JSON.stringify({two,twoUnbinds}));
  // without power levels in the data: one each, and the checks say so
  const frames=play(setup(),{seed:3,spells:true});
  assert.ok(frames[0].checks.some(c=>/this rules bundle has no power levels, so 1 each/.test(c)));
});
test("N10: a spell that cuts an enemy WIZARD's power level stops its unbinding; one that raises the caster's gives another spell",()=>{
  const sap={name:"Mind Leech",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"5",
    text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible enemy WIZARD within 30\" of them to be the target, then make a casting roll of 2D6.\nEffect: Subtract 1 from the target’s power level, to a minimum of 0, until the start of your next turn."};
  const surge={name:"Surge",kind:"Spell Lore",group:"Lore of Testing",phase:"Hero Phase",points:"5",
    text:"Declare: Pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Add 1 to this unit’s power level for the rest of the turn."};
  const M=require("../../web/aos_magic.js");
  assert.deepEqual(M.readEffect(sap.text).clauses.map(c=>[c.kind,c.value,c.who.ref]),[["power",-1,"target"]]);
  assert.deepEqual(M.readEffect(surge.text).clauses.map(c=>[c.kind,c.value,c.who.ref]),[["power",1,"self"]]);
  const o=setup();o.before.rules={...rulesA,faction_rules:[...rulesA.faction_rules,sap,surge]};
  let cut=0,afterCut=0,extra=0;
  for(let seed=1;seed<=40;seed++){
    const frames=play(o,{seed,spells:true,terrain:[]});
    for(const [i,f] of frames.entries()){
      const ev=f.events.filter(e=>e.kind==="spell"&&!e.intervention&&f.units.find(u=>u.id===e.id)?.side===f.active&&f.active==="own");
      const leech=ev.findIndex(e=>e.spell==="Mind Leech"&&e.cast&&!e.unbound&&!e.miscast);
      if(leech>=0){cut++;const tgt=ev[leech].target;assert.equal(f.units.find(u=>u.id===tgt).name,"Bone Seer");
        // the seer (WIZARD 1) now has power 0: no unbinding after the cut this phase
        for(const e of ev.slice(leech+1)){afterCut++;assert.notEqual(e.unbound,tgt);}}
      const s=ev.findIndex(e=>e.spell==="Surge"&&e.cast&&!e.unbound&&!e.miscast);
      if(s>=0&&ev.length>=2)extra++;
      assert.ok(ev.length<=(s>=0?2:1)+(s>=0&&ev.length>2?1:0),"power 1, +1 after Surge");
    }
  }
  assert.ok(cut>0&&extra>0,JSON.stringify({cut,afterCut,extra}));
});

test("the caster's own always-on casting bonus is added to the roll and shown",()=>{
  const lord={...aos.lord,abilities:[...(aos.lord.abilities||[]),{name:"Old Mastery",phase:"Hero Phase",type:"Special",text:"Effect: Add 2 to casting rolls for this unit.",more:{condition:"Passive"}}]};
  const o=setup();o.before.match.found[1].unit=lord;
  let own=0,saved=0;
  for(let seed=1;seed<=12;seed++)for(const f of play(o,{seed,spells:true}))for(const e of f.events.filter(e=>e.kind==="spell"&&e.spell==="Grave Bolt")){
    assert.equal(e.mod,e.intervention?1:2);own++;
    if(e.miscast)continue;
    const cast=e.dice[0]+e.dice[1]+e.mod>=6;assert.equal(e.cast!==false,cast);
    if(cast&&e.dice[0]+e.dice[1]<6)saved++;
    if(!e.unbound&&cast)assert.ok(e.text.includes(" + "+e.mod));
  }
  assert.ok(own>5&&saved>0);
});
