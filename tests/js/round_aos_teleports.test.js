// N1/N2 (2026-12-20): manifestation part moves with damage and a charge-dice keyword, teleports, set-up bans,
// one-target-per-part damage, and the Severed Connection what-if. Synthetic warscrolls only.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const W=require("../../web/aos_manifest.js"),H=require("../../web/round_game.js"),P=require("../../web/round_plans.js"),R=require("../../web/aos_reserves.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const MP={name:"Multiple Parts",phase:"Start of Turn",type:"Special",text:"Effect: When a number of damage points equal to this MANIFESTATION's Health characteristic are allocated to it, this MANIFESTATION is destroyed and both its parts are removed from play."};
const ws=(name,abilities,stats={})=>({name,role:"Endless Spell",keywords:["ENDLESS SPELL","MANIFESTATION"],stats:{Move:"-",Save:"5+",Control:"7",Health:"8",Ward:"6+",UnitSize:"2",...stats},weapons:[],abilities:[MP,...abilities]});
const foot=ws("Big Foot",[{name:"Stomp About",phase:"Movement Phase",type:"Special",text:"Declare: Pick a part of this MANIFESTATION to be the target.\nEffect: Remove the target from the battlefield and set it up again on the battlefield wholly within 9\" of the other part of this MANIFESTATION.\nThen, roll a D3 for each enemy unit within 3\" of the target. On a 2+:\nInflict an amount of mortal damage on that unit equal to the roll.That unit has the SQUASHED keyword until the start of your next turn.Subtract 1 from the number of dice rolled when making charge rolls for SQUASHED units, to a minimum of 1."}]);
const bridge=ws("Ghost Bridge",[{name:"Crossing",phase:"Movement Phase",type:"Movement",text:"Declare: Pick a friendly unit wholly within 6\" of one part of this MANIFESTATION to be the target.\nEffect: Remove the target from the battlefield and set it up again on the battlefield wholly within 6\" of the other part of this MANIFESTATION and more than 9\" from all enemy units."}]);
const shards=ws("Glass Shards",[{name:"Soul Ward",phase:"Movement Phase",type:"Movement",text:"Effect: Each time an enemy unit uses a MOVE ability while it is within 9\" of any parts of this MANIFESTATION, the effects of the 'FLY' ability do not apply to that unit.\nEnemy units cannot be set up within 9\" of either part of this MANIFESTATION."}]);
const chains=ws("Iron Chains",[{name:"Bind",phase:"Hero Phase",type:"Special",text:"Declare: For each part of this MANIFESTATION, you can pick an enemy unit within 3\" of that part to be the targets. You cannot pick the same unit to be the target of this ability more than once per turn.\nEffect: Roll a D3 for each target. On a 2+:\nInflict an amount of mortal damage on the target equal to the roll.Subtract a number of inches equal to the roll from the target's Move characteristic for the rest of the turn."}],{UnitSize:"3"});
const lore=(m,parts,rule)=>({name:"Summon "+m.name,kind:"Manifestation Lore",group:m.name+" Lore",phase:"Hero Phase",points:"5",
  text:"Declare: If there is not a friendly "+m.name+" on the battlefield, pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: Set up a "+m.name+" wholly within 18\" of the caster and visible to them. A "+m.name+" has "+parts+" parts that must "+rule+"."});

test("N2: part moves, teleports, set-up bans and per-part damage are read",()=>{
  const f=W.read(foot),b=W.read(bridge),s=W.read(shards),c=W.read(chains);
  assert.deepEqual(f.hops,[{name:"Stomp About",gap:9,away:null,dmg:{range:3,need:2},stomp:"SQUASHED",unread:null}]);
  assert.deepEqual(b.bridge,{name:"Crossing",from:6,to:6,away:9});assert.equal(b.aim,"bridge");
  assert.deepEqual(s.noSetup,{name:"Soul Ward",range:9});assert.deepEqual(s.other,["Soul Ward (all but the set-up ban)"]);
  assert.equal(c.pulses[0].perPart,true);assert.equal(c.pulses[0].range,3);assert.deepEqual(c.other,["Bind (the Move reduction)"]);
  for(const r of [f,b,s,c])assert.ok(r.usable);
  assert.match(W.describe(f),/1 fewer charge dice/);assert.match(W.describe(b),/set up again wholly within 6"/);
  // reserves keep out of a ban
  const paths={valid:()=>true,route:(a,b)=>({distance:d(a,b)})};
  const board={width:60,height:44,zones:{own:[],enemy:[]},markers:[{id:"M1",pos:[30,22],owner:"neutral"}]};
  const free=R.place(board,"own",{kind:"edge",within:6,away:9},[],paths,{});
  const banned=R.place(board,"own",{kind:"edge",within:6,away:9},[],paths,{bans:[{pos:free.pos,range:9}]});
  assert.ok(free&&banned&&d(banned.pos,free.pos)>9);
});

const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
const mk=(m,parts,rule,foe=[{unit:aos.spearmen,models:20},{unit:aos.beast,models:1}])=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army({...aos.rulesA,units:[...aos.rulesA.units,m],faction_rules:[...aos.rulesA.faction_rules,lore(m,parts,rule)]},"Manifestation Lore - "+m.name+" Lore",
    {unit:aos.lord,models:1},{unit:aos.knights,models:5},{unit:aos.spearmen,models:10}),
  enemy:army(aos.rulesB,"",...foe)});
const sweep=(o,cfg,fn,n=25)=>{for(let seed=1;seed<=n;seed++){const sim=H.create(o,{first:"own",layout:"Into the Fire",seed,spells:true,...cfg});for(let i=0;i<10;i++)sim.next();fn(sim);}};

test("N2: a part moves next to the enemy and stomps; stomped units charge with one dice until its owner's next turn",()=>{
  let hops=0,dealt=0,stompedCharges=0,marked=0;
  const o=mk(foot,2,"be set up within 9\" of each other",[{unit:aos.beast,models:1},{unit:aos.beast,models:1},{unit:aos.archers,models:10}]);
  o.before.match.found=o.before.match.found.filter(x=>x.unit!==aos.knights);
  sweep(o,{severed:false},sim=>{
    for(const [i,f] of sim.frames.entries())for(const e of f.events){
      if(e.spell==="Stomp About"){hops++;dealt+=e.damage;assert.equal(f.active,"own");
        const m=f.manifestations.find(x=>x.id===e.manifestation);assert.ok(d(m.parts[0],m.parts[1])<=9+1e-6,"within 9 of the other part");}
      if(/SQUASHED \(1 fewer charge dice/.test(e.text||"")){marked++;assert.ok(f.units.some(u=>u.stomped&&u.stomped.name==="SQUASHED"&&u.stomped.from===f.turn));}
      if(e.stomped){stompedCharges++;assert.equal(e.dice.length,1);assert.equal(f.active,"enemy");}
      else if(e.kind==="charge"&&e.dice)assert.equal(e.dice.length,2);
    }
  });
  assert.ok(hops>0&&dealt>0&&marked>0,JSON.stringify({hops,dealt,marked,stompedCharges}));
});
test("N2: a teleport moves one friendly unit by the other part, clear of enemy units, with no normal move after",()=>{
  let jumps=0;
  sweep(mk(bridge,2,"be set up within 9\" of each other"),{severed:false},sim=>{
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.spell==="Crossing")){
      jumps++;const m=f.manifestations.find(x=>x.id===e.manifestation),u=f.units.find(x=>x.id===e.target);
      assert.ok(m.parts.some(q=>d(q,e.pos)<=5+1e-6),"wholly within 6 of a part");
      for(const v of f.units.filter(v=>v.side!==u.side&&v.pos&&v.models>0&&!v.manifestation))assert.ok(d(e.pos,v.pos)>9-1e-6||v.arrived===f.turn);
      assert.ok(!f.moves.some(mv=>mv.id===u.id&&mv.kind==="move"),"no normal move after the teleport");
      assert.ok(e.gain>u.move);
    }
  });
  assert.ok(jumps>0,"some teleports");
});
test("N2: one enemy unit near each part takes D3 on a 2+ (each unit once)",()=>{
  let hits=0,ev=0;
  sweep(mk(chains,3,"each be set up within 3\" of at least 1 other part"),{},sim=>{
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.spell==="Bind")){assert.equal(new Set(e.targets).size,e.targets.length);assert.ok(e.targets.length<=3);ev++;hits+=e.damage;
      for(const [i,t] of e.targets.entries())assert.ok(f.units.some(u=>u.id===t));}
  });
  assert.ok(ev>0&&hits>0,JSON.stringify({ev,hits}));
});
test("Severed Connection (Magic 7.1) removes a manifestation when its caster dies; cfg.severed:false keeps it; offered as a comparison",()=>{
  let removed=0;
  const o=mk(foot,2,"be set up within 9\" of each other",[{unit:aos.spearmen,models:30},{unit:aos.beast,models:1},{unit:aos.beast,models:1}]);
  sweep(o,{},sim=>{
    assert.ok(sim.frames.at(-1).checks.some(c=>/until the unit that summoned it is destroyed, Severed Connection, Magic 7\.1/.test(c)));
    for(const f of sim.frames)for(const e of f.events.filter(e=>e.magic==="severed")){removed++;
      assert.ok(!(f.manifestations||[]).some(m=>m.id===e.manifestation));const c=f.units.find(u=>u.id===e.caster);assert.ok(!(c.models>0));}
  },40);
  sweep(o,{severed:false},sim=>{assert.ok(sim.frames.at(-1).checks.some(c=>/what-if: it stays when its caster is destroyed/.test(c)));
    for(const f of sim.frames)assert.ok(!f.events.some(e=>e.magic==="severed"));},10);
  assert.ok(removed>0,"caster died in some runs");
  const src=fs.readFileSync(require.resolve("../../web/round_plans.js"),"utf8");assert.match(src,/add\("severed"/);
});
