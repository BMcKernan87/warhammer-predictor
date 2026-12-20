// M8 (more manifestation abilities) and M10 (ward-roll modifiers): synthetic warscrolls only.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const W=require("../../web/aos_manifest.js"),M=require("../../web/aos_magic.js"),H=require("../../web/round_game.js"),E=require("../../web/battle_exchange.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();

const sun={name:"Dim Sun",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:'8"',Save:"6+",Control:"7",Health:"6",Ward:"6+",UnitSize:"1"},weapons:[],
  abilities:[{name:"Glare",phase:"Passive",text:"Effect: Subtract 1 from save rolls for friendly and enemy units while they are within 6\" of this unit."}]};
const tithe={name:"Tithe Stone",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:"-",Control:"7",Health:"6",UnitSize:"1"},weapons:[],
  abilities:[{name:"Drain",phase:"Passive",text:"Effect: Subtract 1 from ward rolls for friendly and enemy units while they are within 12\" of this unit."}]};
const wheel={name:"Grinding Wheel",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:'10"',Save:"5+",Control:"7",Health:"6",Ward:"6+",UnitSize:"1"},
  weapons:[{name:"Spokes",type:"MELEE",range:"",A:"4",hit:"4+",wound:"3+",rend:"1",D:"1",abilities:""}],
  abilities:[{name:"Crush",phase:"End of Turn",text:"Declare: Pick an enemy unit in combat with this unit to be the target.\nEffect: Inflict D3 mortal damage on the target."}]};

test("M8: friendly-and-enemy save and ward modifiers read as one aura per side",()=>{
  const s=W.read(sun),t=W.read(tithe);
  assert.deepEqual(s.auras.map(a=>[a.side,a.kind,a.range,a.mods]),[["friendly","defence",6,{save:-1}],["enemy","defence",6,{save:-1}]]);
  assert.deepEqual(t.auras.map(a=>[a.side,a.mods]),[["friendly",{wardRoll:-1}],["enemy",{wardRoll:-1}]]);
  assert.ok(s.usable&&t.usable);assert.match(W.describe(t),/−1 to ward rolls for enemy units \(within 12"\)/);
  // a unit of either army within range gets the modifier; a manifestation is not affected by its own army's aura
  const fits=()=>true,mans=[{id:"Am1",side:"own",pos:[10,10],man:s}];
  const foe={side:"enemy",pos:[14,10]},mine={side:"own",pos:[12,10]},far={side:"enemy",pos:[30,10]},att={side:"own",pos:[0,0]};
  assert.deepEqual(W.auraEntries(mans,att,foe,fits).map(e=>[e.role,e.mods,e.friendly]),[["defence",{save:-1},false]]);
  assert.deepEqual(W.auraEntries(mans,{side:"enemy",pos:[0,0]},mine,fits).map(e=>[e.mods,e.friendly]),[[{save:-1},true]]);
  assert.equal(W.auraEntries(mans,att,far,fits).length,0);
  assert.equal(W.auraEntries(mans,{side:"enemy",pos:[0,0]},{...mine,manifestation:true},fits).length,0);
});
test("M8: end-of-turn mortal damage on an enemy unit in combat is read only for one that fights",()=>{
  const w=W.read(wheel);
  assert.deepEqual(w.pulses,[{name:"Crush",phase:"end",combat:true,amount:"D3"}]);
  assert.ok(w.fights&&w.usable);assert.match(W.describe(w),/end of turn: D3 mortal damage on an enemy unit in combat with it/);
  const stone=W.read({...wheel,stats:{...wheel.stats,Move:"-"},weapons:[]});
  assert.equal(stone.fights,false);assert.equal(stone.usable,false);
});
test("M10: ward-roll clauses read, and a -1 ward roll removes a 6+ ward in the exact kernel",()=>{
  const c=JSON.stringify(M.readEffect("Subtract 1 from ward rolls for the target."));
  assert.match(c,/"kind":"defence"/);assert.match(c,/"wardRoll":-1/);
  const own=E.units({game:"aos",match:{found:[{unit:aos.knights,models:5}]},side:"A"})[0];
  const foe=E.units({game:"aos",match:{found:[{unit:aos.spearmen,models:10}]},side:"B"})[0];
  let plain=0,cut=0;
  for(let i=0;i<200;i++){
    const roll=(i+.5)/200,ctx={game:"aos",mode:"melee",first:"own",own,enemy:foe,ownWounds:15,enemyWounds:10,distance:1,roll};
    const a=E.activate(ctx),b=E.activate({...ctx,magic:{own:[{name:"Drain",label:"−1 ward",role:"defence",mods:{wardRoll:-1},scope:null,friendly:false}]}});
    assert.equal(a.status,"ok");assert.equal(b.status,"ok");assert.ok(b.wounds>=a.wounds);plain+=a.wounds;cut+=b.wounds;
  }
  assert.ok(cut>plain,[plain,cut].join());
});
test("M8: the replay resolves end-of-turn damage only on an enemy unit in combat with the manifestation",()=>{
  const lore={name:"Summon Grinding Wheel",kind:"Manifestation Lore",group:"Wheel Lore",phase:"Hero Phase",points:"5",
    text:"Declare: If there is not a friendly Grinding Wheel on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Grinding Wheel wholly within 12\" of the caster, visible to them and more than 9\" from all enemy units."};
  const rulesA={...aos.rulesA,units:[...aos.rulesA.units,wheel],faction_rules:[...aos.rulesA.faction_rules,lore]};
  const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
  const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
    before:army(rulesA,"Manifestation Lore - Wheel Lore",{unit:aos.lord,models:1},{unit:aos.knights,models:5},{unit:aos.archers,models:10}),
    enemy:army(aos.rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1})};
  let ends=0,dealt=0;
  for(let seed=1;seed<=30;seed++){
    const sim=H.create(o,{first:"own",layout:"Into the Fire",seed,spells:true});for(let i=0;i<10;i++)sim.next();
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.spell==="Crush")){
      ends++;assert.equal(f.active,"own");
      if(e.targets.length){assert.equal(e.targets.length,1);assert.ok(e.damage>=0&&e.damage<=3);dealt+=e.damage;}
      else assert.match(e.text||"",/no enemy unit in combat/);
    }
  }
  assert.ok(ends>0&&dealt>0,[ends,dealt].join());
});
