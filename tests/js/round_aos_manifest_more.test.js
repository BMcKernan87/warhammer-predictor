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

// M9: manifestations with several parts
const flock={name:"Raven Flock",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:'8"',Save:"5+",Control:"7",Health:"6",Ward:"6+",UnitSize:"3"},
  weapons:[{name:"Beaks",type:"MELEE",range:"",A:"3",hit:"4+",wound:"4+",rend:"-",D:"1",abilities:""}],
  abilities:[{name:"Multiple Parts",phase:"Start of Turn",type:"Special",text:"Effect: When a number of damage points equal to this MANIFESTATION's Health characteristic are allocated to it, this MANIFESTATION is destroyed and all of its parts are removed from play.\nEach time this MANIFESTATION moves, each of its parts must end within 1\" of at least 1 other part.\nEach part of this MANIFESTATION is armed with Beaks."}]};
const flockLore={name:"Summon Raven Flock",kind:"Manifestation Lore",group:"Flock Lore",phase:"Hero Phase",points:"5",
  text:"Declare: If there is not a friendly Raven Flock on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Raven Flock wholly within 18\" of the caster and more than 9\" from all enemy units. A Raven Flock has 3 parts that must each be set up within 1\" of at least 1 other part."};
const twin={name:"Twin Gloom",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:'6"',Save:"6+",Control:"7",Health:"6",UnitSize:"2"},weapons:[],
  abilities:[{name:"Multiple Parts",phase:"Start of Turn",type:"Special",text:"Effect: When a number of damage points equal to this MANIFESTATION's Health characteristic are allocated to it, this MANIFESTATION is destroyed and both its parts are removed from play."},
    {name:"Gloom",phase:"Passive",text:"Effect: Subtract 1 from hit rolls for attacks made by enemy units while they are within 6\" of this unit."}]};
const twinLore={name:"Summon Twin Gloom",kind:"Manifestation Lore",group:"Twin Lore",phase:"Hero Phase",points:"5",
  text:"Declare: If there is not a friendly Twin Gloom on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Twin Gloom wholly within 18\" of the caster and visible to them. A Twin Gloom has 2 parts that must be set up within 9\" of each other."};
const vortex="Effect: Set up the first part of the Storm Ring within 18\" of the caster and visible to them, then set up the second and third parts exactly 7\" from the first part and exactly 7\" from each other so that they form a triangle.";

test("M9: part layouts are read from the SUMMON spell, and parts are placed by them",()=>{
  assert.deepEqual([W.summonOf(flockLore.text),W.summonOf(twinLore.text),W.summonOf(vortex)].map(x=>[x.parts,x.layout,x.firstOnly]),
    [[3,{rule:"any",gap:1},false],[2,{rule:"each",gap:9},false],[3,{rule:"exact",gap:7},true]]);
  const graph={valid:p=>p[0]>=0&&p[0]<=60&&p[1]>=0&&p[1]<=44,visible:()=>true},d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const base={caster:[20,20],range:18,away:9,enemies:[{pos:[50,20]}],friends:[{pos:[20,20]}],markers:[],graph,aim:"enemy",reach:0,side:"own"};
  const three=W.placeAll({...base,parts:3,layout:{rule:"any",gap:1}});
  assert.equal(three.length,3);
  for(const [i,p] of three.entries()){assert.ok(d(p,base.caster)<=17+1e-8);assert.ok(d(p,[50,20])>9);if(i)assert.ok(three.slice(0,i).some(q=>d(p,q)<=1+1e-8&&d(p,q)>=1-1e-8));}
  const tri=W.placeAll({...base,away:null,parts:3,layout:{rule:"exact",gap:7},firstOnly:true});
  assert.ok(Math.abs(d(tri[0],tri[1])-7)<=.5&&Math.abs(d(tri[0],tri[2])-7)<=.5&&Math.abs(d(tri[1],tri[2])-7)<=.5);
  // ranges are measured to the closest part
  assert.equal(W.dist({pos:[0,0],parts:[[0,0],[10,0]]},[12,0]),2);
  const aura=W.read(twin),mans=[{id:"Am1",side:"own",pos:[0,0],parts:[[0,0],[9,0]],man:aura}];
  assert.equal(W.auraEntries(mans,{side:"enemy",pos:[14,0]},{side:"own",pos:[0,0]},()=>true).length,1);
  assert.equal(W.auraEntries(mans,{side:"enemy",pos:[16,0]},{side:"own",pos:[0,0]},()=>true).length,0);
  // each part armed: Attacks summed over the parts
  const r=W.read(flock);assert.ok(r.parts&&r.armedParts&&r.fights);
  assert.deepEqual(W.armParts(flock,3).weapons.map(w=>w.A),["3+3+3"]);
  assert.deepEqual(W.armParts({weapons:[{A:"D6"}]},2).weapons.map(w=>w.A),["D6+D6"]);
});
test("M9: the replay sets up, moves and draws every part, keeping the stated spacing",()=>{
  const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
  const rulesA={...aos.rulesA,units:[...aos.rulesA.units,flock,twin],faction_rules:[...aos.rulesA.faction_rules,flockLore,twinLore]};
  const mk=list=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
    before:army(rulesA,list,{unit:aos.lord,models:1},{unit:aos.knights,models:5}),enemy:army(aos.rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1})});
  const dd=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  let seen={flock:0,twin:0},moved=0,fought=0,drawn=0;const M=require("../../web/round_map.js");
  for(const [list,name,gap,rule] of [["Manifestation Lore - Flock Lore","Raven Flock",1,"any"],["Manifestation Lore - Twin Lore","Twin Gloom",9,"each"]])
    for(let seed=1;seed<=20;seed++){
      const sim=H.create(mk(list),{first:"own",layout:"Into the Fire",seed,spells:true});for(let i=0;i<10;i++)sim.next();
      let last=null;
      for(const f of sim.frames){
        for(const e of f.events.filter(e=>e.summon))assert.equal(e.parts.length,name==="Raven Flock"?3:2);
        for(const m of (f.manifestations||[]).filter(m=>m.name===name)){
          seen[name==="Raven Flock"?"flock":"twin"]++;
          assert.equal(m.parts.length,name==="Raven Flock"?3:2);assert.deepEqual(m.parts[0],m.pos);
          for(const [i,p] of m.parts.entries())if(i)assert.ok(rule==="any"?m.parts.some((q,j)=>j!==i&&dd(p,q)<=gap+1e-6):dd(p,m.parts[0])<=gap+1e-6,"spacing kept");
          if(last&&dd(last,m.pos)>0)moved++;last=m.pos;
        }
        if(name==="Raven Flock")fought+=f.events.filter(e=>e.kind==="melee"&&f.units.find(u=>u.id===e.id)?.manifestation).length;
      }
      const f=sim.frames.find(f=>(f.manifestations||[]).length);
      if(f){const svg=M.render({...sim.board,...f});drawn+=(svg.match(/data-part="/g)||[]).length;}
    }
  assert.ok(seen.flock>0&&seen.twin>0&&moved>0&&fought>0&&drawn>0,JSON.stringify({seen,moved,fought,drawn}));
});

test("M11: Rules in play and Pip's block describe each summonable manifestation as the replay reads it",()=>{
  const X=require("../../web/aos_play.js");
  const rulesA={...aos.rulesA,units:[...aos.rulesA.units,flock],faction_rules:[...aos.rulesA.faction_rules,{...flockLore,cv:"7"},
    {name:"Summon Lost Thing",kind:"Manifestation Lore",group:"Flock Lore",phase:"Hero Phase",points:"6",text:"Declare: Pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Lost Thing wholly within 12\" of the caster."}]};
  const A={found:[{unit:aos.lord,models:1},{unit:aos.knights,models:5}]},B={found:[{unit:aos.spearmen,models:20}]};
  const MG=M.compute({A:{rules:rulesA,match:A,lores:M.loresInList(rulesA,"Manifestation Lore - Flock Lore"),formation:null},B:{rules:aos.rulesB,match:B,lores:{},formation:null}},{A:[],B:[]});
  const fl=MG.A.spells.find(x=>x.name==="Summon Raven Flock");
  assert.ok(fl&&fl.manifest&&fl.manifest.found,"summon spell carries its warscroll reading");
  assert.equal(fl.manifest.parts,3);assert.equal(fl.manifest.banish,7);assert.equal(fl.manifest.banishers,0);
  assert.ok(Math.abs(fl.manifest.banishOdds-21/36)<1e-9);
  const text=M.lines(MG,{A:"You",B:"Opponent"}).join("\n");
  assert.match(text,/You manifestations it can summon: Raven Flock \(.*banishment 7\+ \(one enemy attempt 58%, no enemy WIZARD or PRIEST to try\); moves 8"; 3 parts; in the replay: attacks with its weapons \(Beaks\)/);
  assert.match(text,/Lost Thing, whose warscroll is not in the rules data/);
  assert.match(text,/never count for objective control/);
  assert.doesNotMatch(text,/manifestation warscrolls are not modelled/);
  const RIP=X.rip.compute({},A,B,{magic:MG});assert.match(X.rip.factsBlock(RIP),/Raven Flock \(/);
});

test("M12: manifestation auras are calculator options weighted by the summon chance; banish odds in the odds table and Rule checks",()=>{
  const gloomLore={name:"Summon Gloom",kind:"Manifestation Lore",group:"Gloom Lore",phase:"Hero Phase",points:"6",
    text:"Declare: If there is not a friendly Gloom on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Gloom wholly within 12\" of the caster."};
  const gloom={...twin,name:"Gloom",abilities:[twin.abilities[1]]};
  const rulesA={...aos.rulesA,units:[...aos.rulesA.units,gloom],faction_rules:[...aos.rulesA.faction_rules,gloomLore]};
  const A={found:[{unit:aos.lord,models:1},{unit:aos.knights,models:5}]},B={found:[{unit:aos.spearmen,models:20}]};
  const sides={A:{rules:rulesA,match:A,lores:M.loresInList(rulesA,"Manifestation Lore - Gloom Lore"),formation:null},B:{rules:aos.rulesB,match:B,lores:{},formation:null}};
  const MG=M.compute(sides,{A:[],B:[]});
  // B's spearmen attack A's knights: A's Gloom gives -1 to hit for attacks by enemy units (a debuff on the attacker)
  const opt=M.options(aos.spearmen,aos.knights,"B",MG.sides).filter(x=>x.kind==="manifestation");
  assert.equal(opt.length,1);assert.equal(opt[0].side,"A");assert.equal(opt[0].role,"attack");assert.deepEqual(opt[0].mods,{hit:-1});
  assert.ok(Math.abs(opt[0].p-M.castOdds(6).cast)<1e-9,"no enemy WIZARD: the cast chance");
  // A attacking B: the aura does not apply to A's own attacks
  assert.equal(M.options(aos.knights,aos.spearmen,"A",MG.sides).filter(x=>x.kind==="manifestation").length,0);
  assert.equal(M.scenarios(opt).length,2,"weighted over whether it is summoned");
  const R=M.oddsRows();assert.ok(Math.abs(R.banish.find(r=>r.bv===7).one-21/36)<1e-9);assert.ok(Math.abs(R.banish.find(r=>r.bv===7).two-26/36)<1e-9);
  assert.match(M.oddsHtml(),/Banish Manifestation: chance one attempt/);
  assert.match(M.checkText({kind:"banish",cv:"8",mans:"2"}),/^Banished: 58% \(2D6 \+ 1 for the other enemy manifestation needs 8\+\)/);
  assert.match(M.checkText({kind:"banish",cv:""}),/Enter the banishment value/);
  assert.match(fs.readFileSync(require.resolve("../../web/tactics_ui.js"),"utf8"),/Banish Manifestation \(2D6\)/);
});

test("M14: Pip's magic claims are checked against the page's exact magic facts",()=>{
  const X=require("../../web/aos_play.js");
  const prayer={name:"Blessing of Iron",kind:"Prayer Lore",group:"Iron Prayers",phase:"Hero Phase",points:"4",
    text:"Declare: Pick a friendly PRIEST to chant this prayer, pick a visible friendly unit within 12\" of them to be the target, then make a chanting roll of D6.\nEffect: Add 1 to save rolls for the target until the start of your next turn."};
  const rulesA={...aos.rulesA,units:[...aos.rulesA.units,flock],faction_rules:[...aos.rulesA.faction_rules,flockLore,prayer]};
  const A={found:[{unit:aos.lord,models:1},{unit:aos.knights,models:5}]},B={found:[{unit:aos.spearmen,models:20}]};
  const MG=M.compute({A:{rules:rulesA,match:A,lores:M.loresInList(rulesA,"Manifestation Lore - Flock Lore\nPrayer Lore - Iron Prayers"),formation:null},B:{rules:aos.rulesB,match:B,lores:{},formation:null}},{A:[],B:[]});
  const F=X.rip.compute({},A,B,{magic:MG}),match={A,B};
  const cast=Math.round(M.castOdds(5).cast*100);
  const flags=plan=>X.rip.checkClaims(plan,F,match).map(f=>f.fact);
  assert.ok(flags({summary:"Summon Raven Flock goes off 40% of the time."}).some(f=>/exact odds for Summon Raven Flock: \d+%/.test(f)));
  assert.equal(flags({summary:`Summon Raven Flock goes off ${cast}% of the time.`}).length,0);
  assert.ok(flags({summary:"Park the Raven Flock on the centre objective to hold it."}).some(f=>/never counts for objective control/.test(f)));
  assert.equal(flags({summary:"The Raven Flock never counts for objective control."}).length,0);
  assert.ok(flags({summary:"Expect them to unbind Blessing of Iron."}).some(f=>/can't be unbound/.test(f)));
  assert.ok(flags({summary:"Banishing the Raven Flock works 90% of the time."}).some(f=>/succeeds 58% of the time/.test(f)));
  assert.ok(flags({summary:"Night Knights banish the Raven Flock."}).some(f=>/Night Knights has neither WIZARD nor PRIEST/.test(f)));
  assert.equal(flags({summary:"Blood Lord banishes the Raven Flock."}).length,0);
});
