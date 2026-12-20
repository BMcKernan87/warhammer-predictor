// AoS strike order in the replay's combat phase (core rule 19.0, M5). Synthetic warscrolls, made up for tests.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const quick={...aos.spearmen,name:"Quick Spears",abilities:[...(aos.spearmen.abilities||[]),{name:"Lightning Reflexes",phase:"Combat Phase",type:"Passive",text:"Effect: This unit has STRIKE-FIRST."}]};
const slow={name:"Quick Hex",kind:"Spell Lore",group:"Lore of Slowness",phase:"Hero Phase",points:"4",
  text:"Declare: Pick a friendly WIZARD to cast this spell, then make a casting roll of 2D6.\nEffect: The caster has STRIKE-FIRST for the rest of the turn."};
const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
const play=(o,cfg)=>{const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:1,...cfg});for(let i=0;i<10;i++)sim.next();return sim.frames;};
function check(frames,isFirst,isLast){
  let seen=0;
  for(const f of frames){
    const fights=f.events.filter(e=>e.kind==="melee");
    const idx=fights.map(e=>isFirst(f,e.id)?0:isLast(f,e.id)?2:1);
    for(let i=1;i<idx.length;i++)assert.ok(idx[i]>=idx[i-1]||idx[i-1]===1&&idx[i]===1,"turn "+f.turn+" order "+idx.join(""));
    if(idx.some(x=>x!==1)&&idx.length>1)seen++;
  }
  return seen;
}
test("a STRIKE-FIRST unit fights before units without it",()=>{
  let seen=0;
  const rulesB={...aos.rulesB,units:[...aos.rulesB.units,quick]};
  for(let seed=1;seed<=25;seed++){
    const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
      before:army(aos.rulesA,"",{unit:aos.knights,models:5},{unit:aos.lord,models:1}),
      enemy:army(rulesB,"",{unit:quick,models:20},{unit:aos.beast,models:1})};
    const frames=play(o,{seed});
    seen+=check(frames,(f,id)=>f.units.find(u=>u.id===id)?.name==="Quick Spears",()=>false);
    assert.ok(frames.flatMap(f=>f.events).filter(e=>e.kind==="order").every(e=>e.order==="first"));
  }
  assert.ok(seen>0);
});
test("a STRIKE-FIRST spell makes its target fight before units without it that turn",()=>{
  let seen=0,cast=0;
  const rulesA={...aos.rulesA,faction_rules:[...aos.rulesA.faction_rules,slow]};
  for(let seed=1;seed<=25;seed++){
    const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
      before:army(rulesA,"Spell Lore - Lore of Slowness",{unit:aos.knights,models:5},{unit:aos.lord,models:1}),
      enemy:army(aos.rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1})};
    const frames=play(o,{seed,spells:true,commands:false});
    for(const f of frames)for(const e of f.events.filter(e=>e.spell==="Quick Hex"&&e.cast&&!e.unbound)){
      cast++;const t=f.units.find(u=>u.id===e.target);
      if(t.models>0)assert.ok((t.magic||[]).some(m=>m.role==="order"&&m.order==="STRIKE-FIRST"));
    }
    seen+=check(frames,(f,id)=>(f.units.find(u=>u.id===id)?.magic||[]).some(m=>m.order==="STRIKE-FIRST"),()=>false);
  }
  assert.ok(cast>0&&seen>0,[cast,seen].join());
});
test("M7: charge-roll auras and spells change the charge roll, only for the units they name",()=>{
  const M=require("../../web/aos_magic.js");
  const c=M.readEffect("Effect: Add 2 to charge rolls for friendly GITMOB CAVALRY units while they are wholly within 12\" of this unit.").clauses[0];
  assert.deepEqual([c.kind,c.who.ref,c.who.kw,c.value,c.range],["charge","friendly",["GITMOB CAVALRY"],2,12]);
  const banner={...aos.lord,name:"Banner Lord",abilities:[{name:"Onward",phase:"Charge Phase",type:"Passive",text:"Effect: Add 1 to charge rolls for friendly units while they are wholly within 12\" of this unit."}]};
  const rulesA={...aos.rulesA,units:[...aos.rulesA.units,banner]};
  let mod=0,plain=0;
  for(let seed=1;seed<=25;seed++){
    const o={game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
      before:army(rulesA,"",{unit:aos.knights,models:5},{unit:banner,models:1}),
      enemy:army(aos.rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1})};
    const frames=play(o,{seed,commands:false});
    for(const [i,f] of frames.entries())for(const e of f.events.filter(e=>e.kind==="charge")){
      const u=frames[i-1].units.find(x=>x.id===e.id);
      if(e.chargeMod){mod++;assert.equal(u.side,"own");assert.equal(e.success,e.dice[0]+e.dice[1]+e.chargeMod>=e.required);assert.match(e.text,/\+1 Onward/);}
      else{plain++;assert.equal(e.success,e.dice[0]+e.dice[1]>=e.required);}
    }
  }
  assert.ok(mod>0&&plain>0,[mod,plain].join());
});
