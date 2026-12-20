// AoS manifestations (aos_manifest.js and the five-round replay with cfg.spells). Synthetic warscrolls and lore,
// made up for tests. Core rules 7.0 and 7.2: not units (never count for control), Banish Manifestation instead of a
// spell or prayer, 2D6 + 1 per enemy manifestation after the first, on the banishment value or more.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const W=require("../../web/aos_manifest.js"),H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);

const marsh={name:"Grave Marsh",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION","WARD"],
  stats:{Move:"-",Save:"5+",Control:"7",Health:"8",Ward:"6+",UnitSize:"1",Cost:""},weapons:[],abilities:[
    {name:"Clinging Mire",phase:"End of Turn",type:"Control",text:"Effect: Subtract 3 from the control scores of enemy units while they are within 6\" of this MANIFESTATION."},
    {name:"Sinking Bones",phase:"Hero Phase",type:"Damage",text:"Effect: Roll a D3 for each enemy unit within 6\" of this MANIFESTATION. On a 2+, inflict an amount of mortal damage on that enemy unit equal to the roll."},
    {name:"Strange Lights",phase:"Movement Phase",type:"Special",text:"Effect: Enemy units cannot use RUN abilities while they are within 6\" of this MANIFESTATION."}]};
const wisp={name:"The Grey Wisp",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],
  stats:{Move:'8"',Save:"6+",Control:"6",Health:"5",Ward:"6+",UnitSize:"1",Cost:""},weapons:[],abilities:[
    {name:"Gloom",phase:"Defensive reaction",type:"Defensive",text:"Effect: When this MANIFESTATION is set up, the range of this ability is 6\". Subtract 1 from hit rolls for attacks made by enemy units while they are within range of this MANIFESTATION’s ability."}]};
const lore=[
  {name:"Summon Grave Marsh",kind:"Manifestation Lore",group:"Test Manifestations",phase:"Hero Phase",points:"5",
    text:"Declare: If there is not a friendly Grave Marsh on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Grave Marsh wholly within 18\" of the caster and visible to them."},
  {name:"Summon Grey Wisp",kind:"Manifestation Lore",group:"Test Manifestations",phase:"Hero Phase",points:"6",
    text:"Declare: If there is not a friendly Grey Wisp on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Grey Wisp endless spell wholly within 12\" of and visible to the caster and more than 9\" from all enemy units."}];

test("reading summon spells and manifestation warscrolls",()=>{
  assert.deepEqual(W.summonOf(lore[0].text),{name:"Grave Marsh",range:18,away:null,parts:1,layout:null,firstOnly:false,visible:true});
  assert.deepEqual(W.summonOf(lore[1].text),{name:"Grey Wisp",range:12,away:9,parts:1,layout:null,firstOnly:false,visible:true});
  assert.equal(W.summonOf("Effect: Set up the first part of the Warp Thing within 18\" of the caster and visible to them.").name,"Warp Thing");
  assert.equal(W.warscroll("Grey Wisp",{units:[],manifestations:[wisp]}),wisp,"universal manifestations, leading 'The' ignored");
  assert.equal(W.warscroll("Grey Wisp",{units:[{...wisp,keywords:[]}]}),null,"only MANIFESTATION warscrolls");
  const m=W.read(marsh);
  assert.equal(m.move,0);assert.equal(m.banish,7);assert.equal(m.health,8);assert.equal(m.aim,"enemy");
  assert.deepEqual(m.auras.map(a=>[a.kind,a.side,a.range,a.value]),[["control","enemy",6,-3]]);
  assert.deepEqual(m.pulses.map(p=>[p.sides,p.range,p.need,p.amount,p.when??null]),[[3,6,2,"ROLL",null]]);
  assert.deepEqual(m.other,["Strange Lights"]);
  const w=W.read(wisp);
  assert.equal(w.move,8);
  assert.deepEqual(w.auras.map(a=>[a.kind,a.side,a.range,JSON.stringify(a.mods)]),[["attack","enemy",6,'{"hit":-1}']]);
  // the pick-each shape with its summoned/not-set-up condition
  const bolt=W.read({name:"Bolt Pylon",keywords:["MANIFESTATION"],stats:{Move:"-",Control:"7"},abilities:[{name:"Zap",phase:"Hero Phase",
    text:"Declare: If this MANIFESTATION was not set up this turn, pick each enemy unit within 6\" of this MANIFESTATION to be the targets.\nEffect: Roll a dice for each target. On a 4+, inflict D3 mortal damage on the target."}]});
  assert.deepEqual(bolt.pulses.map(p=>[p.when,p.sides,p.need,p.amount]),[["old",6,4,"D3"]]);
});
test("auras and control changes reach only the units they name, within range",()=>{
  const fits=()=>true,mans=[{id:"Am1",side:"own",pos:[10,10],man:W.read(wisp)},{id:"Am2",side:"own",pos:[30,10],man:W.read(marsh)}];
  const foeNear={side:"enemy",pos:[14,10]},foeFar={side:"enemy",pos:[20,10]},friend={side:"own",pos:[11,10]};
  assert.deepEqual(W.auraEntries(mans,foeNear,friend,fits).map(e=>[e.role,JSON.stringify(e.mods),e.friendly]),[["attack",'{"hit":-1}',false]]);
  assert.equal(W.auraEntries(mans,foeFar,friend,fits).length,0,"out of range");
  assert.equal(W.auraEntries(mans,friend,foeNear,fits).length,0,"friendly attackers are not affected by an enemy aura");
  assert.deepEqual(W.controlChange(mans,{side:"enemy",pos:[33,10]},fits),{value:-3,from:["Grave Marsh"]});
  assert.equal(W.controlChange(mans,{side:"own",pos:[33,10]},fits).value,0);
});
test("placement: wholly within range of the caster, visible, clear of enemy units by the stated distance",()=>{
  const graph={valid:p=>p[0]>=0&&p[1]>=0&&p[0]<=60&&p[1]<=44,visible:()=>true};
  const enemies=[{pos:[30,30]}],friends=[{pos:[10,10]}];
  const p=W.place({caster:[10,10],range:12,away:9,enemies,friends,markers:[],graph,aim:"enemy",reach:6,side:"own"});
  assert.ok(d(p,[10,10])<=11+1e-8);assert.ok(d(p,[30,30])>9);
  assert.ok(d(p,[30,30])<=d([10,10],[30,30])-10,"moved toward the enemy");
  assert.equal(W.place({caster:[10,10],range:12,away:9,enemies:[{pos:[12,12]}],friends,markers:[],graph:{...graph,valid:q=>d(q,[10,10])<4},aim:"enemy",reach:6,side:"own"}),null,"no legal point");
});

const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
const seer={name:"Bone Seer",role:"Infantry Hero",keywords:["HERO","INFANTRY","WIZARD"],stats:{Move:'6"',Save:"5+",Control:"2",Health:"5",Ward:"",UnitSize:"1",Cost:"120"},
  weapons:[{name:"Staff",type:"MELEE",range:"",A:"2",hit:"4+",wound:"4+",rend:"-",D:"1",abilities:""}],abilities:[]};
const rulesA={...aos.rulesA,units:[...aos.rulesA.units,marsh],faction_rules:[...aos.rulesA.faction_rules,...lore],manifestations:[wisp]};
const rulesB={...aos.rulesB,units:[...aos.rulesB.units,seer]};
const setup=(list="Manifestation Lore - Test Manifestations",foeWizard=true)=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(rulesA,list,{unit:aos.knights,models:5},{unit:aos.lord,models:1}),
  enemy:army(rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1},...(foeWizard?[{unit:seer,models:1}]:[]))});
const play=(o,cfg)=>{const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:1,...cfg});for(let i=0;i<10;i++)sim.next();return sim.frames;};

test("the replay summons, banishes and applies manifestations by the stated rules",()=>{
  let summoned=0,banishTries=0,banished=0,pulses=0,cut=0;
  for(let seed=1;seed<=30;seed++){
    const frames=play(setup(),{seed,spells:true});
    assert.ok(frames[0].checks.some(c=>/You · manifestations in the replay: Grave Marsh \(5\).*Grey Wisp \(6\)/.test(c)),frames[0].checks.join("|"));
    assert.ok(frames[0].checks.some(c=>/never count towards objective control/.test(c)&&/Severed Connection, Magic 7.1/.test(c)));
    for(const [i,f] of frames.entries()){
      const prev=frames[i-1];
      assert.ok(!f.units.some(u=>/Grave Marsh|Grey Wisp/.test(u.name)),"manifestations are not units");
      // one of each name per side on the battlefield
      for(const n of ["Grave Marsh","Grey Wisp"])assert.ok((f.manifestations||[]).filter(m=>m.name===n&&m.side==="own").length<=1);
      for(const e of f.events.filter(e=>e.kind==="spell")){
        if(e.summon){
          summoned++;
          const caster=prev.units.find(u=>u.id===e.id),m=f.manifestations.find(x=>x.id===e.summon)||{pos:e.pos};
          assert.equal(caster.side,"own");assert.equal(f.active,e.intervention?"enemy":"own","own hero phase, or the enemy's with Magical Intervention");
          const how=e.spell==="Summon Grave Marsh"?{range:18,away:null}:{range:12,away:9};
          assert.ok(d(e.pos,caster.pos)<=how.range-1+1e-6,"wholly within range");
          if(how.away)for(const v of prev.units.filter(v=>v.side==="enemy"&&v.pos&&v.models>0))assert.ok(d(e.pos,v.pos)>9);
          assert.ok(!(prev.manifestations||[]).some(x=>x.name===m.name&&x.side==="own"),"not while one is on the battlefield");
        }
        if(e.magic==="banish"){
          banishTries++;
          assert.equal(f.active,e.intervention?"own":"enemy");
          const target=prev.manifestations.find(m=>m.id===e.target)||frames[i-2]?.manifestations?.find(m=>m.id===e.target);
          assert.ok(target,"banished a manifestation on the battlefield");
          const caster=prev.units.find(u=>u.id===e.id);
          assert.ok(d(caster.pos,target.pos)<=30+1e-6);
          assert.equal(e.banished,e.dice[0]+e.dice[1]+e.bonus>=target.banish);
          if(e.banished){banished++;assert.ok(!(f.manifestations||[]).some(m=>m.id===e.target),"removed from play");}
          // used instead of the seer's one spell: no other spell attempt by that caster this turn
          assert.equal(f.events.filter(x=>x.kind==="spell"&&x.id===e.id).length,1);
        }
        if(e.magic==="manifestation"&&e.targets){
          pulses++;
          assert.equal(f.active,"own");
          const m=prev.manifestations.find(x=>x.id===e.manifestation)||f.manifestations.find(x=>x.id===e.manifestation);
          for(const id of e.targets){const v=prev.units.find(u=>u.id===id);assert.ok(d(v.pos,m.pos)<=6+1e-6);}
        }
      }
      // control: each marker's totals are the units' control scores less the reductions, never below 0
      for(const mk of f.markers)for(const k of ["own","enemy"]){
        const team=f.units.filter(u=>u.side===k&&u.pos&&u.models>0&&d(u.pos,mk.pos)<=3+1e-8);
        if(team.some(u=>u.oc==null))continue;
        const sum=team.reduce((t,u)=>t+Math.max(0,u.oc+(u.ocCut||0)),0);
        if(team.some(u=>u.ocCut))cut++;
        // recorded at turn end; the frame's units are the same positions
        assert.equal(mk[k+"OC"],sum,"marker "+mk.id+" "+k);
        if(k==="own")assert.ok(team.every(u=>!u.ocCut),"the marsh lowers only enemy units");
      }
    }
  }
  assert.ok(summoned>0&&banishTries>0&&banished>0&&pulses>0&&cut>0,[summoned,banishTries,banished,pulses,cut].join());
});
test("off when spells are off, when cfg.manifestations is false, or when the lore is not in the list",()=>{
  for(const [o,cfg] of [[setup(),{}],[setup(),{spells:true,manifestations:false}],[setup(""),{spells:true}]]){
    const frames=play(o,cfg);
    assert.ok(!frames.some(f=>f.events.some(e=>e.summon||e.magic==="banish")));
    assert.ok(!frames.some(f=>(f.manifestations||[]).length));
  }
});
test("a manifestation with a Move moves toward the enemy and never ends in their combat range",()=>{
  let moved=0;
  for(let seed=1;seed<=20;seed++){
    const frames=play(setup(),{seed,spells:true});
    for(const [i,f] of frames.entries())for(const mv of f.moves.filter(x=>x.kind==="manifestation")){
      moved++;
      const end=mv.points.at(-1);
      assert.ok(mv.distance<=8+1e-6);
      // enemy units have not moved yet this turn when the manifestation moves (it moves before Redeploy)
      for(const v of frames[i-1].units.filter(v=>v.side!==f.active&&v.pos&&v.models>0))assert.ok(d(end,v.pos)>3-.05,"outside combat range of "+v.id);
      const m=f.manifestations.find(m=>m.id===mv.id); // gone when its caster died later that turn (Severed Connection)
      if(m)assert.equal(m.pos.join(),end.join());else assert.ok(f.events.some(e=>e.magic==="severed"&&e.manifestation===mv.id));
    }
  }
  assert.ok(moved>0);
});
test("the page loads the universal manifestation lores and warscrolls for every AoS army",()=>{
  const html=fs.readFileSync(require.resolve("../../web/index.html"),"utf8");
  assert.match(html,/rules\/aos\/EnS\.json/);
  assert.match(html,/manifestations:/);
  assert.match(html,/<script src="aos_manifest\.js"><\/script>/);
});
test("the map draws manifestations as diamonds, and the viewer lists them",()=>{
  const map=require("../../web/round_map.js");
  const frames=(()=>{for(let seed=1;seed<=30;seed++){const f=play(setup(),{seed,spells:true});if(f.some(x=>x.manifestations?.length))return f;}})();
  const f=frames.find(x=>x.manifestations?.length);
  const svg=map.render({...H.create(setup(),{first:"own",layout:"Into the Fire",seed:1}).board,...f});
  assert.match(svg,new RegExp('data-round-manifestation="'+f.manifestations[0].id+'"'));
  assert.match(svg,/Diamonds marked M are manifestations/);
  const src=fs.readFileSync(require.resolve("../../web/round_ui.js"),"utf8");
  assert.match(src,/Manifestations on the battlefield/);
  assert.match(fs.readFileSync(require.resolve("../../web/round_control.js"),"utf8"),/A manifestation changes this group’s control score/);
});

const swirl={name:"Blade Swirl",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION","WARD"],
  stats:{Move:'10"',Save:"5+",Control:"7",Health:"6",Ward:"6+",UnitSize:"1",Cost:""},
  weapons:[{name:"Whirling Blades",type:"MELEE",range:"",A:"6",hit:"3+",wound:"3+",rend:"1",D:"1",abilities:""}],
  abilities:[{name:"Edge",phase:"Combat Phase",type:"Special",text:"Declare: If this MANIFESTATION charged this turn, pick an enemy unit in combat with it to be the target.\nEffect: Roll a dice. On a 3+, the target has STRIKE-LAST for the rest of the turn."}]};
const swirlLore={name:"Summon Blade Swirl",kind:"Manifestation Lore",group:"Swirl Lore",phase:"Hero Phase",points:"5",
  text:"Declare: If there is not a friendly Blade Swirl on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Blade Swirl wholly within 12\" of the caster, visible to them and more than 9\" from all enemy units."};
test("a manifestation with weapons charges and fights, can be destroyed, and never controls or takes commands",()=>{
  const r=W.read(swirl);
  assert.ok(r.fights);assert.equal(r.aim,"enemy");assert.match(W.describe(r),/attacks with its weapons \(Whirling Blades\)/);
  const o=setup("Manifestation Lore - Swirl Lore");
  o.before.rules={...rulesA,units:[...rulesA.units,swirl],faction_rules:[...aos.rulesA.faction_rules,swirlLore]};
  let fought=0,hitBack=0,destroyed=0;
  for(let seed=1;seed<=30;seed++){
    const frames=play(o,{seed,spells:true});
    for(const [i,f] of frames.entries()){
      for(const t of f.units.filter(u=>u.manifestation)){assert.equal(t.oc,0);assert.equal(t.points,0);}
      for(const e of f.events){
        const mine=f.units.find(u=>u.id===e.id)?.manifestation,theirs=f.units.find(u=>u.id===e.target)?.manifestation;
        if(mine&&e.kind==="melee")fought++;
        if(theirs&&["melee","ranged"].includes(e.kind))hitBack++;
        if(mine&&e.kind==="command")assert.fail("a manifestation was picked for a command");
        if(e.destroyed&&e.magic==="manifestation"){destroyed++;assert.ok(!(f.manifestations||[]).some(m=>m.id===e.id));}
      }
      for(const mv of f.moves.filter(x=>x.kind==="manifestation")){
        // it was already on the battlefield at the start of this turn: not set up this turn
        assert.ok((frames[i-1].manifestations||[]).some(x=>x.id===mv.id&&x.summoned<f.turn),"no move in the turn it was set up");
      }
      // marker totals never include a manifestation
      for(const mk of f.markers){
        const near=f.units.filter(u=>u.manifestation&&u.pos&&u.models>0&&d(u.pos,mk.pos)<=3);
        if(near.length){const team=f.units.filter(u=>!u.manifestation&&u.side===near[0].side&&u.pos&&u.models>0&&d(u.pos,mk.pos)<=3&&u.oc!=null);
          assert.equal(mk[near[0].side+"OC"],team.reduce((t,u)=>t+Math.max(0,u.oc+(u.ocCut||0)),0));}
      }
    }
  }
  assert.ok(fought>0&&hitBack>0&&destroyed>0,[fought,hitBack,destroyed].join());
});
test("M6: manifestation healing is read and heals a damaged friendly unit within range",()=>{
  const swarm={name:"Green Swarm",role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:'8"',Save:"6+",Control:"7",Health:"5",Ward:"6+",UnitSize:"1"},weapons:[],
    abilities:[{name:"Mend",phase:"Movement Phase",text:"Declare: Pick a friendly unit within 6\" of this MANIFESTATION to be the target.\nEffect: Heal (3) the target."},
      {name:"Regrow",phase:"End of Turn",text:"Effect: Heal (3) this MANIFESTATION."}]};
  const r=W.read(swarm);
  assert.deepEqual(r.heals.map(h=>[h.phase,h.range??null,h.amount,h.self]),[["movement",6,"3",false],["end",null,"3",true]]);
  assert.ok(r.usable);assert.equal(r.aim,"friendly");
  const sumLore={name:"Summon Green Swarm",kind:"Manifestation Lore",group:"Swarm Lore",phase:"Hero Phase",points:"4",
    text:"Declare: If there is not a friendly Green Swarm on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a Green Swarm wholly within 12\" of the caster and visible to them."};
  const o=setup("Manifestation Lore - Swarm Lore");
  o.before.rules={...rulesA,units:[...rulesA.units,swarm],faction_rules:[...aos.rulesA.faction_rules,sumLore]};
  let healed=0;
  for(let seed=1;seed<=30;seed++)for(const [i,f] of play(o,{seed,spells:true,commands:false}).entries())for(const e of f.events.filter(e=>e.manifestation&&e.healed!=null)){
    healed++;assert.ok(e.healed>=1&&e.healed<=3);assert.equal(f.active,"own");
  }
  assert.ok(healed>0);
});
