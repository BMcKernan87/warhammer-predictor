// Age of Sigmar heroic traits, artefacts and the wider effect reader (web/listparse.js, web/aos_magic.js,
// web/aos_play.js, web/calc.js) on synthetic warscrolls from tests/js/fixtures/aos_roster.js. No rules bundle.
const assert=require("node:assert/strict");
const LP=require("../../web/listparse.js"),M=require("../../web/aos_magic.js"),X=require("../../web/aos_play.js"),R=require("./fixtures/aos_roster.js");
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,`${msg}: got ${a}, expected ${b}`);
const rules={...R.rulesA,faction_rules:[...R.rulesA.faction_rules,
  {name:"Bloodfast",kind:"Heroic Traits",group:"Heroic Traits",text:"Effect: Add 1 to hit rolls for combat attacks made by this unit."},
  {name:"Grave Ring",kind:"Artefacts of Power",group:"Artefacts of Power",text:"Effect: Subtract 1 from the Rend characteristic of weapons used for attacks that target this unit. Once per battle, this unit can move 6\"."},
  {name:"Gift",kind:"Battle Formations",group:"Night Riders",text:"Declare: Pick an enemy unit in combat with a friendly VAMPIRE HERO. Effect: Roll a D3. On a 2+, inflict an amount of mortal damage on that enemy unit equal to the roll."}]};

// list parsing: "Heroic Trait: X" and a bare artefact name under the unit both become its enhancements
{
  const m=LP.parse(rules,"Testers\nBattle Formation: Night Riders\nRegiment 1\n• Blood Lord (General)\n  • Heroic Trait: Bloodfast\n  • Grave Ring\n• 5 Night Knights","aos");
  const lord=m.found.find(e=>e.unit.name==="Blood Lord");assert.deepEqual(lord.enhs,["Bloodfast","Grave Ring"]);assert.equal(lord.enh,"Bloodfast");assert.deepEqual(lord.wargear,[]);
  assert.equal(m.found.find(e=>e.unit.name==="Night Knights").enhs,undefined);
}
// "(reinforced)" on the unit's own line doubles it, like the "Reinforced" bullet; it is not the role it joins as
for(const t of ["Night Knights (reinforced)","Night Knights (Reinforced)\n  • Grave Ring","Night Knights\n  • Reinforced"]){
  const k=LP.parse(rules,"Testers\nRegiment 1\nBlood Lord\n"+t,"aos").found.find(e=>e.unit.name==="Night Knights"),size=+R.knights.stats.UnitSize;
  assert.equal(k.models,2*size,t);assert.equal(k.reinforced,true);assert.equal(k.joinAs,undefined);
}
const A={found:[{unit:R.knights,models:5},{unit:R.lord,models:1,warlord:true,enh:"Bloodfast",enhs:["Bloodfast","Grave Ring"]}]};

// enhancements are read and offered only for the unit that carries them
{
  const E=M.enhancementsOf(rules,A);assert.equal(E.length,2);
  assert.equal(E[0].kind,"Heroic Trait");assert.deepEqual(E[0].clauses.map(M.clauseText),["+1 to hit rolls for combat attacks by this unit"]);
  assert.equal(E[1].kind,"Artefact of Power");assert.deepEqual(E[1].unreadKinds,{movement:1});
  const MG=M.compute({A:{rules,match:A,lores:{},formation:null},B:{rules:R.rulesB,match:R.B,lores:{}}},{A:X.unitFacts(A,"A"),B:X.unitFacts(R.B,"B")});
  const UA=X.unitFacts(A,"A"),UB=X.unitFacts(R.B,"B"),[knights,lord]=UA,[spears]=UB;
  const opt=(U,T,s)=>M.options(U,T,s,MG.sides).map(o=>o.name);
  assert.ok(opt(lord,spears,"A").includes("Bloodfast"),"the Blood Lord's own trait");
  assert.ok(!opt(knights,spears,"A").includes("Bloodfast"),"not for another unit");
  assert.ok(opt(spears,lord,"B").includes("Grave Ring"),"the artefact protects its bearer");
  assert.ok(!opt(spears,knights,"B").includes("Grave Ring"),"and only its bearer");
  const L=M.lines(MG,{A:"Testers",B:"Others"}).join("\n");
  assert.match(L,/Testers enhancements in the list: Bloodfast \(Heroic Trait on Blood Lord; \+1 to hit/);assert.match(L,/Grave Ring \(Artefact of Power on Blood Lord; −1 Rend for attacks that target this unit; not modelled: 1 movement\)/);
  // a name that isn't in the faction rules is flagged, not guessed
  const bad=M.enhancementsOf(rules,{found:[{unit:R.lord,enh:"Made Up"}]});assert.equal(bad[0].found,false);
}
// the reader: a D3 roll then "mortal damage equal to the roll" on 2+ averages (2+3)/3 per target
{
  const E=M.readEffect(rules.faction_rules.find(x=>x.name==="Gift").text);assert.equal(E.unread.length,0);
  const c=E.clauses[0];assert.equal(c.sides,3);close(M.mortalExpected(c,{models:1,health:5}),5/3,"D3 roll, equal to the roll on 2+");
  assert.deepEqual(M.readEffect("Effect: Subtract 1 from charge rolls for enemy units while they are within 12\" of this unit.").clauses.map(M.clauseText),["−1 to charge rolls for enemy units (within 12\")"]);
  assert.deepEqual(M.unreadKinds(["Set up this unit anywhere on the battlefield more than 9\" from all enemy units.","Spend 1 rage dice.","It can move into combat."]),{"set-up":1,resources:1,movement:1});
}
// kernel: Rend reduction on the target. Lance (Rend 1, Anti-INFANTRY +1 = 2) into Save 4+ INFANTRY: 6+ to save; with -1 Rend: 5+
{
  const spearsRend={...R.spearmen,abilities:[{name:"Interlocked",phase:"Passive",type:"Defensive",text:"Effect: Subtract 1 from the Rend characteristic of weapons used for attacks that target this unit."}]};
  const T=X.unitFacts({found:[{unit:spearsRend,models:10}]},"B")[0];
  assert.equal(T.defence.target.def.rendMinusMelee,1);assert.equal(T.defence.target.def.rendMinusRanged,1);assert.ok(T.defence.read.includes("Interlocked"));
  const plain=X.unitFacts({found:[{unit:R.spearmen,models:10}]},"B")[0],K=X.unitFacts({found:[{unit:R.knights,models:5}]},"A")[0];
  const a=X.attack.compute(K,plain,{mode:"melee"}),b=X.attack.compute(K,T,{mode:"melee"});
  const lance=r=>r.base.steps.find(s=>s.weapon==="Lance");
  assert.equal(lance(a).saveNeed,6);assert.equal(lance(b).saveNeed,5);
  assert.ok(lance(b).applied.some(x=>/target: Rend −1/.test(x)));
}
// more sentence shapes (2026-12-18): battle-round durations, keywords with "!", "While X:" conditions,
// a D3 per target, a D3 against an enemy unit in combat with the target, "On a 2+:" with a colon
{
  const M=require("../../web/aos_magic.js");
  const one=t=>{const e=M.readEffect("Effect: "+t);assert.deepEqual(e.unread,[],t);return e.clauses;};
  let c=one('For the rest of the battle round, add 1 to wound rolls for combat attacks made by friendly IRONJAWZ WAAAGH! units while they are wholly within 12" of this unit.');
  assert.equal(c[0].kind,"attack");assert.deepEqual(c[0].mods,{wound:1});assert.equal(c[0].dur,"for the rest of the battle round");assert.equal(c[0].range,12);
  assert.deepEqual(c[0].who.kw,["IRONJAWZ WAAAGH!"]);
  c=one("While this unit is within the combat range of a friendly non-HERO unit: This unit has WARD (5+).");
  assert.equal(c[0].kind,"defence");assert.deepEqual(c[0].mods,{ward:5});assert.equal(c[0].who.ref,"self");
  assert.match(c[0].cond[0],/^While this unit is within the combat range/);
  c=one("Then, pick an enemy unit in combat with the target and roll a D3. On a 2+, inflict an amount of mortal damage on that enemy unit equal to the roll.");
  assert.equal(c[0].kind,"mortalDice");assert.equal(c[0].sides,3);assert.equal(c[0].amount,"ROLL");assert.equal(c[0].need,2);
  c=one("Roll a D3 for each target. On a 2+: Inflict an amount of mortal damage on the target equal to the roll.");
  assert.equal(c[0].kind,"mortalDice");assert.equal(c[0].sides,3);
  // D3, 2+ for the roll: (2+3)/3 = 5/3 expected
  assert.ok(Math.abs(M.mortalExpected(c[0],{})-5/3)<1e-9||Math.abs(M.mortalExpected(c[0])-5/3)<1e-9);
  c=one("Add 1 to save rolls for this unit, for the rest of the battle round.");assert.equal(c[0].dur,"for the rest of the battle round");
}
// M4 (2026-12-19): two Blood Lords, only the second carries Bloodfast; the calculator passes the list entries
{
  const l1={unit:R.lord,models:1},l2={unit:R.lord,models:1,enh:"Bloodfast",enhs:["Bloodfast"]},A2={found:[l1,l2]};
  const E=M.enhancementsOf(rules,A2);assert.equal(E.length,1);assert.equal(E[0].unit,"Blood Lord (2nd)");assert.equal(E[0].entry,l2);
  const UA=X.unitFacts(A2,"A"),UB=X.unitFacts(R.B,"B");
  const MG=M.compute({A:{rules,match:A2,lores:{},formation:null},B:{rules:R.rulesB,match:R.B,lores:{}}},{A:UA,B:UB});
  const opt=(U,T)=>M.options(U.unit,T.unit,"A",MG.sides,{att:U.e,tgt:T.e}).map(o=>o.name);
  assert.ok(opt(UA[1],UB[0]).includes("Bloodfast"),"the bearer");
  assert.ok(!opt(UA[0],UB[0]).includes("Bloodfast"),"not the other Blood Lord");
  // without entries (older callers) it falls back to the unit name, as before
  assert.ok(M.options(UA[0],UB[0],"A",MG.sides).map(o=>o.name).includes("Bloodfast"));
  assert.match(M.lines(MG,{A:"Testers",B:"Others"}).join("\n"),/Bloodfast \(Heroic Trait on Blood Lord \(2nd\)/);
  // mirror match: the opponent's Blood Lord does not get A's Grave Ring
  const A3={found:[{unit:R.lord,models:1,enhs:["Grave Ring"],enh:"Grave Ring"}]},B3={found:[{unit:R.lord,models:1}]};
  const M3=M.compute({A:{rules,match:A3,lores:{},formation:null},B:{rules,match:B3,lores:{},formation:null}},{A:X.unitFacts(A3,"A"),B:X.unitFacts(B3,"B")});
  const a=X.unitFacts(A3,"A")[0],b=X.unitFacts(B3,"B")[0];
  assert.ok(M.options(a.unit,b.unit,"A",M3.sides,{att:a.e,tgt:b.e}).every(o=>o.name!=="Grave Ring"),"A's artefact doesn't protect B's Blood Lord");
  assert.ok(M.options(b.unit,a.unit,"B",M3.sides,{att:b.e,tgt:a.e}).some(o=>o.name==="Grave Ring"),"it protects A's own");
}
console.log("aos_enhancements ok");
