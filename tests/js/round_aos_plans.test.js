// AoS magic comparisons in the replay (round_plans.js, M4 and M15): your magic off vs on, and each other lore your
// army can take. Synthetic lores, made up for tests.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs");
const P=require("../../web/round_plans.js"),H=require("../../web/round_game.js"),aos=require("./fixtures/aos_roster.js");
global.WHMagic=require("../../web/aos_magic.js");
const boardDeps=new Function(fs.readFileSync(require.resolve("../../web/board.js"),"utf8")+";return {DEPLOY40K,DEPLOYAOS,bdGeo,bdIn}")();
const lore=(name,group,cv,eff)=>({name,kind:"Spell Lore",group,phase:"Hero Phase",points:String(cv),
  text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible enemy unit within 24\" of them to be the target, then make a casting roll of 2D6.\nEffect: "+eff});
const rulesA={...aos.rulesA,faction_rules:[...aos.rulesA.faction_rules,lore("Small Bolt","Lore of Sparks",5,"Inflict 1 mortal damage on the target."),
  lore("Big Bolt","Lore of Storms",6,"Inflict D6 mortal damage on the target.")]};
const army=(rules,list,...found)=>({game:"aos",rules,list,match:{found},names:""});
const setup=()=>({game:"aos",side:"B",boardDeps,deck:require("../../web/missions_aos.json"),
  before:army(rulesA,"Spell Lore - Lore of Sparks",{unit:aos.knights,models:5},{unit:aos.lord,models:1}),
  enemy:army(aos.rulesB,"",{unit:aos.spearmen,models:20},{unit:aos.beast,models:1})});
const play=(o,cfg)=>{const sim=H.create(o,{first:"own",layout:"Into the Fire",seed:1,...cfg});for(let i=0;i<10;i++)sim.next();return sim.frames;};

test("magic comparisons are offered only with spells on, one per other lore",()=>{
  assert.ok(!P.choices(setup(),{}).some(c=>/magic|lore/i.test(c.label)));
  const c=P.choices(setup(),{spells:true});
  assert.ok(c.some(x=>x.key==="magic"&&x.label==="Your magic off vs on"));
  assert.deepEqual(c.filter(x=>x.key.startsWith("lore:")).map(x=>x.label),["Your spell lore: Lore of Sparks vs Lore of Storms"]);
  const pair=P.pair(setup(),{spells:true},null,"lore:Spell Lore:Lore of Storms");
  assert.deepEqual(pair.configs[1].lores,{own:{"Spell Lore":"Lore of Storms"}});
  assert.equal(pair.configs[0].lores,undefined);
});
test("the replay casts from the lore it is given, and casts nothing of yours with your magic off",()=>{
  let small=0,big=0;
  for(let seed=1;seed<=10;seed++){
    for(const e of play(setup(),{seed,spells:true}).flatMap(f=>f.events))if(e.spell==="Small Bolt")small++;else if(e.spell==="Big Bolt")assert.fail("not in the list");
    for(const e of play(setup(),{seed,spells:true,lores:{own:{"Spell Lore":"Lore of Storms"}}}).flatMap(f=>f.events))if(e.spell==="Big Bolt")big++;else if(e.spell==="Small Bolt")assert.fail("replaced");
    const off=play(setup(),{seed,spells:true,ownMagic:false});
    assert.ok(!off.some(f=>f.events.some(e=>e.kind==="spell")));
    assert.ok(off[0].checks.some(c=>/You · magic switched off/.test(c)));
  }
  assert.ok(small>0&&big>0);
  assert.throws(()=>H.create(setup(),{first:"own",layout:"Into the Fire",seed:1,spells:true,lores:{own:{"Spell Lore":"Lore of Nothing"}}}),/Choose a spell lore this army can take/);
});
