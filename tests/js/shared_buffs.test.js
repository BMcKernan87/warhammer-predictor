// Buffs shared by the Damage odds table and the Attack calculator (web/shared_buffs.js): the table's steps and
// the calculator's fields map both ways, values with no table step stay the calculator's own, games are separate.
const assert=require("node:assert/strict");
const SB=require("../../web/shared_buffs.js"),OT=require("../../web/odds_table.js");
const AC=require("../../web/attack_calc.js"),AOS=require("../../web/aos_play.js");
// every mapped step is a real odds-table step, every mapped field a real calculator field with that value
for(const [game,defs] of [["40k",AC],["aos",AOS.attack]]){
  const steps=new Set(OT.STEPS[game].map(s=>s.key)),seen=new Set();
  for(const m of SB.MAP[game]){
    const f=(m.side==="b"?defs.BUFFS:defs.DEBUFFS).find(x=>x.key===m.field);
    assert.ok(f,game+" calculator has "+m.side+"."+m.field);
    for(const [v,k] of m.values){
      assert.ok(steps.has(k),game+" odds step "+k);assert.ok(!seen.has(k),"step mapped once: "+k);seen.add(k);
      if(f.type==="bool")assert.equal(v,true);else assert.ok(f.opts.some(([o])=>o===v),game+" "+m.field+" offers "+v);
    }
  }
  // every odds-table step has a calculator field (nothing ticked in the table is lost in the calculator)
  for(const s of OT.STEPS[game])assert.ok(seen.has(s.key),game+" step "+s.key+" carries over");
}
{
  const s=SB.create();let told=0;s.subscribe(()=>told++);
  // table -> calculator
  s.setKeys("40k",["hit+","rrw1","fnp6","sv"]);
  assert.deepEqual(s.view("40k"),{buffs:{hit:true,rerollWounds:"ones"},debuffs:{fnp:"6",apWorse:true}});
  // overlapping steps: the calculator gets the better one, the table keeps both
  s.setKeys("40k",["rrh1","rrh","fnp6","fnp5"]);
  assert.deepEqual(s.view("40k"),{buffs:{rerollHits:"all"},debuffs:{fnp:"5"}});
  assert.deepEqual(s.keys("40k"),["rrh1","rrh","fnp6","fnp5"]);
  // calculator -> table: replaces the family's steps
  s.setCalc("40k","b","rerollHits","ones");assert.deepEqual(s.keys("40k"),["fnp6","fnp5","rrh1"]);
  s.setCalc("40k","b","rerollHits","");assert.deepEqual(s.keys("40k"),["fnp6","fnp5"]);
  s.setCalc("40k","d","fnp","");s.setCalc("40k","b","hit",true);s.setCalc("40k","d","hit",true);
  assert.deepEqual(s.keys("40k"),["hit+","hit-"]);
  // no table step: kept as the calculator's own and listed
  s.setCalc("40k","b","sustained","2");s.setCalc("40k","b","strength",true);s.setCalc("40k","d","fnp","4");
  assert.deepEqual(s.keys("40k"),["hit+","hit-"]);
  assert.deepEqual(s.view("40k").buffs,{sustained:"2",strength:true,hit:true});assert.equal(s.view("40k").debuffs.fnp,"4");
  assert.equal(s.extras("40k").length,3);
  // a table step for the same field replaces the calculator's own value
  s.setKeys("40k",[...s.keys("40k"),"sus1","fnp5"]);
  assert.equal(s.view("40k").buffs.sustained,"1");assert.equal(s.view("40k").debuffs.fnp,"5");
  assert.deepEqual(s.extras("40k").map(x=>x.field),["strength"]);
  s.setCalc("40k","b","strength",false);assert.equal(s.extras("40k").length,0);
  // AoS is separate
  assert.deepEqual(s.keys("aos"),[]);
  s.setCalc("aos","b","critEffect","mortal");s.setCalc("aos","d","save",true);s.setCalc("aos","d","ward","4");
  assert.deepEqual(s.keys("aos"),["critM","sv"]);assert.deepEqual(s.view("aos").debuffs,{ward:"4",save:true});
  assert.ok(told>10);
  s.clear("aos");assert.deepEqual(s.view("aos"),{buffs:{},debuffs:{}});
  assert.equal(SB.stepFor("40k","d","fnp","5"),"fnp5");assert.equal(SB.stepFor("40k","b","sustained","2"),null);
}
// the shared steps give the calculator the same change the table shows: +1 to hit on a 4+ is +33% in both
{
  const C=require("../../web/calc.js");
  const w=C.parseWeapon({name:"Gun",A:"10",skill:"4",S:"4",AP:"0",D:"1",abilities:"",type:"Ranged"},"40k");
  const t={name:"T",toughness:4,save:7,invuln:null,wounds:20,models:20,modelWounds:Array(20).fill(1),fnp:null,dr:0,halve:false,keywords:[],def:{}};
  const s=SB.create();s.setKeys("40k",["hit+"]);
  const base=C.resolve([{weapon:w,firers:1}],t,"40k",{}).expectedDamage,up=C.resolve([{weapon:w,firers:1}],t,"40k",{hit:s.view("40k").buffs.hit?1:0}).expectedDamage;
  assert.ok(Math.abs(up/base-1-(OT.perAttack("40k",4,4,7,["hit+"])/OT.perAttack("40k",4,4,7,null)-1))<1e-9);
}
console.log("shared_buffs: ok");
