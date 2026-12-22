// Age of Sigmar magic in web/aos_magic.js: casting, unbinding and chanting odds worked by hand from the core
// rules, the effect reader, what each army knows, auras, battle traits, and how ticked spells change the attack
// calculator (aos_play.js). Synthetic warscrolls and lores, made up for tests; no rules bundle needed.
const assert=require("node:assert/strict");
const M=require("../../web/aos_magic.js"),X=require("../../web/aos_play.js"),C=require("../../web/calc.js"),R=require("./fixtures/aos_roster.js");
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),`${msg}: got ${a}, expected ${b}`);

// ---- casting: 2D6 >= casting value; double 1 is a miscast; one unbind attempt must beat the roll
close(M.castOdds(7).cast,21/36,"cast 7");
close(M.castOdds(3,1).cast,35/36,"cast 3 at +1: everything but the double-1 miscast");
close(M.castOdds(2,5).cast,35/36,"a miscast fails whatever the modifier");
close(M.castOdds(7).miscast,1/36,"miscast");
// goes off vs one unbind: sum over rolls t>=7 of P(t) * P(2D6 <= t)
close(M.castOdds(7,0,{mod:0}).goesOff,(6*21+5*26+4*30+3*33+2*35+1*36)/1296,"cast 7 against one unbind");
close(M.castOdds(7,0,{mod:0}).unbound+M.castOdds(7,0,{mod:0}).goesOff,21/36,"cast = unbound + goes off");
assert.ok(M.castOdds(7,0,{mod:1}).goesOff<M.castOdds(7,0,{mod:0}).goesOff,"an unbind bonus lowers the chance");
assert.equal(M.castOdds(null),null,"no casting value, no odds");
close(M.atLeast(M.castOdds(7).roll,10),6/21,"roll of 10+ given a 7+ cast");
// ---- chanting: D6, an unmodified 1 fails and loses D3 points; otherwise bank the roll or add banked points
close(M.chantOdds(4).thisTurn,3/6,"chant 4");
close(M.chantOdds(6,0,3).thisTurn,4/6,"chant 6 with 3 banked points");
close(M.chantOdds(6,1).thisTurn,2/6,"chant 6 at +1");
// two turns, value 6, no points: 6 now (1/6); or bank 2..5 then make up the rest; or a 1 now then a 6
close(M.chantOdds(6,0,0,2).byTurn[1],6/36+(3+4+5+5)/36+1/36,"chant 6 within two turns");
close(M.chantOdds(4,0,0,3).byTurn[0],M.chantOdds(4).thisTurn,"turn 1 matches");
close(M.banishOdds(8),15/36,"banish 8");close(M.banishOdds(8,1),21/36,"banish 8 with one more manifestation");
assert.match(M.checkText({kind:"spell",cv:"7",mod:"0",unbind:""}),/Cast: 58%/);
assert.match(M.checkText({kind:"spell",cv:"7",mod:"0",unbind:"0"}),/goes off after the unbind attempt: 45%/);
assert.match(M.checkText({kind:"prayer",cv:"6",mod:"0",rp:"0",turns:"2"}),/within 2 turns, banking when it falls short: 67%/);
// reference table
{const T=M.oddsRows();close(T.cast[2].cast,21/36,"table cv 7");close(T.chant[1].turn1,3/6,"table chant 4");
  assert.match(M.oddsHtml(),/Casting value/);assert.match(M.oddsHtml(),/Chanting value/);}

// ---- reading effects
const rd=t=>M.readEffect(t);
{
  let E=rd("Declare: Pick a friendly VAMPIRE WIZARD to cast this spell, pick a visible friendly VAMPIRE unit wholly within 12\" of them to be the target, then make a casting roll of 2D6.\nEffect: Add 1 to wound rolls for the target’s combat attacks for the rest of the turn.");
  assert.equal(E.declare.kind,"spell");assert.equal(E.declare.target.side,"friendly");assert.deepEqual(E.declare.target.kw,["VAMPIRE"]);assert.equal(E.declare.target.range,12);
  assert.equal(E.clauses.length,1);assert.equal(E.clauses[0].kind,"attack");assert.deepEqual(E.clauses[0].mods,{wound:1});assert.equal(E.clauses[0].scope,"melee");assert.equal(E.unread.length,0);
  E=rd("Effect: Until the start of your next turn, subtract 1 from hit rolls for the target’s attacks and subtract 1 from save rolls for the target.");
  assert.deepEqual(E.clauses.map(c=>[c.kind,c.mods]),[["attack",{hit:-1}],["defence",{save:-1}]]);
  E=rd("Effect: Until the start of your next turn: Add 2\" to the target’s Move characteristic.Add 1 to the Rend characteristic of the target’s melee weapons.");
  assert.deepEqual(E.clauses[0].mods,{ap:1});assert.equal(E.unread.length,1,"the Move change is listed, not modelled");
  E=rd("Effect: The target has WARD (5+) until the start of your next turn.");assert.deepEqual(E.clauses[0].mods,{ward:5});assert.equal(E.clauses[0].kind,"defence");
  E=rd("Effect: For the rest of the turn, subtract 1 from the Damage characteristic of the target's melee weapons.");assert.deepEqual(E.clauses[0].mods,{extraDamage:-1});
  E=rd("Effect: Roll a number of dice equal to the number of models in the target unit. For each 6, inflict 1 mortal damage on that unit. If any enemy models were slain by this spell, Heal (D3) the caster.");
  assert.equal(E.clauses[0].kind,"mortalDice");assert.equal(E.clauses[0].count,"models");assert.equal(E.clauses[1].kind,"heal");assert.equal(E.clauses[1].cond.length,1);
  E=rd("Effect: Inflict D3 mortal damage on the target. If the chanting roll was 8+, inflict 3 mortal damage instead of D3.");
  assert.equal(E.clauses.length,1);assert.deepEqual(E.clauses[0].upgrade,{roll:"chanting",at:8,amount:"3"});
  E=rd("Effect: The target has STRIKE-LAST until the start of your next turn.");assert.equal(E.clauses[0].kind,"order");
  E=rd("Effect: The target can move up to 6\".");assert.equal(E.clauses[0].kind,"move");assert.equal(E.clauses[0].distance,"6");assert.equal(M.clauseText(E.clauses[0]),'the target can move up to 6"');
  E=rd("Effect: The target can be picked to use a FIGHT ability immediately after this one.");assert.equal(E.clauses.length,0);assert.equal(E.unread.length,1,"anything else is unread");
  // 2026-12-22 shapes from the formations, artefacts and heroic traits survey
  E=rd("Effect: For the rest of the battle round, friendly BIG WAAAGH! units' melee weapons have CRIT (2 HITS) while they are wholly within 12\" of this unit.");
  assert.deepEqual(E.clauses[0].mods,{critEffect:"2hits"});assert.equal(E.clauses[0].scope,"melee");assert.equal(E.clauses[0].range,12);
  E=rd("This unit has WARD (3+) against damage inflicted by shooting attacks.");assert.deepEqual(E.clauses[0].mods,{ward:3});assert.equal(E.clauses[0].scope,"ranged");
  E=rd("For the rest of the turn, add 1 to the Attacks characteristic of friendly BALEFUL LORDS units while they are wholly within 12\" of this unit.");
  assert.deepEqual(E.clauses[0].mods,{attacks:1});assert.deepEqual(E.clauses[0].who.kw,["BALEFUL LORDS"]);assert.equal(E.clauses[0].range,12);
  E=rd("If this unit is a KHAZALITE HOLDS unit, add 2 to the Attacks characteristic of its melee weapons while it is within 3\" of any visible friendly KHARADRON OVERLORDS units.");
  assert.equal(E.clauses[0].who.ref,"self");assert.deepEqual(E.clauses[0].mods,{attacks:2});assert.equal(E.clauses[0].cond.length,2,"both conditions are kept for the table");
  E=rd("If this unit would be destroyed, before removing it from play, roll a dice. On a 3+, this unit is not destroyed and any remaining damage points inflicted on it have no effect.");
  assert.equal(E.unread.length,0);assert.equal(E.clauses[0].kind,"survive");assert.equal(E.clauses[0].need,3);
  E=rd("Each time you make an unmodified save roll of 6 for a combat attack that targets this unit, inflict 1 mortal damage on the attacking unit after the FIGHT ability has been resolved.");
  assert.equal(E.clauses[0].kind,"retaliate");assert.match(M.clauseText(E.clauses[0]),/1 mortal damage to the attacker on each unmodified save of 6 \(combat attacks\)/);
  E=rd("If this unit is not a PRIEST, it has PRIEST (1). If this unit is already a PRIEST, add 1 to chanting rolls for this unit.");
  assert.equal(E.clauses[0].kind,"grant");assert.equal(E.clauses[0].level,1);assert.equal(E.clauses[1].kind,"rollMod");assert.equal(E.clauses[1].roll,"chanting");
  E=rd("This unit can use 2 FIGHT abilities this phase.");assert.equal(E.clauses[0].kind,"fightTwice");
  E=rd("Return D3 slain models to each target unit.");assert.equal(E.clauses[0].kind,"return");assert.equal(E.clauses[0].amount,"D3");
  E=rd("Add 1 to wound rolls for combat attacks made by friendly VAMPIRE units that charged in the same turn.");
  assert.deepEqual(E.clauses[0].mods,{wound:1});assert.deepEqual(E.clauses[0].cond,["charged this turn"]);
  E=rd("Ranged weapons used by friendly HELSMITHS OF HASHUT units have Crit (2 Hits) while they have 2 or more daemonic power points.");
  assert.deepEqual(E.clauses[0].mods,{critEffect:"2hits"});assert.equal(E.clauses[0].cond.length,1);
  E=rd("Effect: Add 1 to hit rolls for combat attacks made by friendly BLOODBOUND INFANTRY units while they are wholly within 12\" of this unit.");
  assert.equal(E.clauses[0].who.ref,"friendly");assert.deepEqual(E.clauses[0].who.kw,["BLOODBOUND INFANTRY"]);assert.equal(E.clauses[0].range,12);
}

// ---- a synthetic matchup: Testers (Blood Lord is a WIZARD) against Others with a priest and an aura
const lore=[
  {name:"Blood Rage",kind:"Spell Lore",group:"Night Lore",points:"6",phase:"Hero Phase",text:"Declare: Pick a friendly VAMPIRE WIZARD to cast this spell, pick a visible friendly VAMPIRE unit wholly within 12\" of them to be the target, then make a casting roll of 2D6.\nEffect: Add 1 to wound rolls for the target’s combat attacks for the rest of the turn."},
  {name:"Withering",kind:"Spell Lore",group:"Night Lore",points:"7",phase:"Hero Phase",text:"Declare: Pick a friendly WIZARD to cast this spell, pick a visible enemy unit within 18\" of them to be the target, then make a casting roll of 2D6.\nEffect: Roll a number of dice equal to the number of models in the target unit. For each 5+, inflict 1 mortal damage on the target."}];
const rulesA={...R.rulesA,faction_rules:[...R.rulesA.faction_rules,...lore,{name:"Hunger",kind:"Battle Traits",group:"",text:"Effect: Add 1 to hit rolls for combat attacks made by friendly VAMPIRE units while they are wholly within 6\" of a terrain feature."}]};
const priest={name:"Bone Priest",role:"Infantry Hero",keywords:["HERO","INFANTRY","PRIEST"],stats:{Move:'5"',Save:"4+",Control:"2",Health:"5",Ward:"",UnitSize:"1",Cost:"100"},weapons:[],
  abilities:[{name:"Dread Hymn",phase:"Hero Phase",type:"Special",text:"Declare: Pick a visible enemy unit within 12\" of this unit to be the target, then make a chanting roll of D6.\nEffect: Subtract 1 from the Damage characteristic of the target’s melee weapons until the start of your next turn."},
    {name:"Bone Shield",phase:"Passive",type:"Defensive",text:"Effect: Add 1 to save rolls for friendly INFANTRY units while they are wholly within 12\" of this unit."}]};
const rulesB={...R.rulesB,units:[...R.rulesB.units,priest]};
const A={found:[...R.A.found]},B={found:[...R.B.found,{unit:priest,models:1}]};
const la="Testers\nBattle Formation: Night Riders\nSpell Lore - Night Lore\nRegiment 1\n• Blood Lord (General)\n• 5 Night Knights";
assert.deepEqual(M.loresInList(rulesA,la),{"Spell Lore":"Night Lore"});
assert.deepEqual(M.loresInList(rulesA,"Spell Lore: Night Lore (0 points)"),{"Spell Lore":"Night Lore"});
assert.deepEqual(M.loresInList(rulesA,"Prayer Lore - Night Lore"),{},"a lore is only read under its own kind");
const F=X.formationEffects(rulesA,"Night Riders");
const UA=X.unitFacts(A,"A"),UB=X.unitFacts(B,"B"),[knights,lord]=UA,[spears,beast]=UB;
const MG=M.compute({A:{rules:rulesA,match:A,lores:M.loresInList(rulesA,la),formation:F},B:{rules:rulesB,match:B,lores:{},formation:null}},{A:UA,B:UB});
{
  const sp=MG.A.spells.map(x=>x.name);
  assert.deepEqual(sp,["Quickblood","Blood Rage","Withering"],"warscroll spell plus the named lore");
  const q=MG.A.spells.find(x=>x.name==="Quickblood");assert.equal(q.cv,null,"warscroll casting values are not in the data");
  const br=MG.A.spells.find(x=>x.name==="Blood Rage");assert.equal(br.cv,6);assert.deepEqual(br.casters,["Blood Lord"]);
  close(br.odds.cast,26/36,"Blood Rage cast");assert.equal(br.vsUnbind,null,"Others have no WIZARD to unbind");
  // Withering on 50 spearmen (Ward 6+): 50 dice, a third score, each point negated on a 6
  const wi=MG.A.spells.find(x=>x.name==="Withering");assert.equal(wi.mortal.unit,"Shield Spearmen");close(wi.mortal.v,50/3*5/6,"Withering expected mortal damage");
  assert.equal(MG.B.unbinders,1,"Testers have one WIZARD that can unbind");
  assert.equal(MG.B.auras.length,1);assert.equal(MG.B.auras[0].range,12);
  assert.deepEqual(MG.A.traits.map(t=>t.name),["Hunger"]);
  const L=M.lines(MG,{A:"Testers",B:"Others"}).join("\n");
  assert.match(L,/casting value not in the rules data/);assert.match(L,/Blood Rage \(spell, Night Lore; casting value 6: cast 72%/);
  assert.match(L,/Bone Shield/);assert.match(L,/power level not in this rules bundle/);
  // Rules in play carries the lines into Pip's facts
  const RIP=X.rip.compute({},A,B,{magic:MG});assert.match(X.rip.factsBlock(RIP).replace(/\n/g," "),/Blood Rage/);
}
// ---- options for one attack and the calculator
{
  const op=M.options(knights.unit,spears.unit,"A",MG.sides,{});
  const names=op.map(o=>o.side+":"+o.name);
  assert.ok(names.includes("A:Blood Rage"),"a friendly buff spell for a VAMPIRE attacker");
  assert.ok(names.includes("A:Hunger"),"a conditional battle trait");
  assert.ok(names.includes("B:Bone Shield"),"the defender's aura for an INFANTRY target");
  assert.ok(names.includes("B:Dread Hymn"),"the defender's prayer against the attacker");
  assert.ok(!names.includes("A:Withering"),"mortal damage spells are not attack modifiers");
  assert.ok(!op.find(o=>o.name==="Hunger").always,"a trait with a condition is never ticked by default");
  // archers are not VAMPIRES: no Blood Rage for them
  assert.ok(!M.options(UA[2].unit,spears.unit,"A",MG.sides,{}).some(o=>o.name==="Blood Rage"));
  // Bone Shield only for INFANTRY: not when the Bone Beast is attacked
  assert.ok(!M.options(knights.unit,beast.unit,"A",MG.sides,{}).some(o=>o.name==="Bone Shield"));

  const br=op.find(o=>o.name==="Blood Rage");close(br.p,26/36,"chance Blood Rage goes off (no enemy WIZARD)");
  const r=X.attack.compute(knights,spears,{mode:"melee",magic:[br]});
  // Lance 15 attacks 3+/3+ Rend 2 (Anti-INFANTRY) vs 4+ save; +1 wound: 2+; hooves 10 attacks 5+/3+ -> 2+; Ward 6+
  const withSpell=15*4/6*5/6*5/6*5/6+10*2/6*5/6*3/6*5/6;
  close(r.withBuffs.expectedDamage,withSpell,"Blood Rage under With buffs");
  close(r.weighted.expectedDamage,26/36*withSpell+10/36*r.base.expectedDamage,"weighted by the cast chance");
  assert.ok(r.withBuffs.applied.some(x=>/Blood Rage/.test(x)));
  // the defender's prayer (−1 Damage, chanted at value given by the user) and aura (+1 save) only in the last column
  const dh=op.find(o=>o.name==="Dread Hymn"),bs=op.find(o=>o.name==="Bone Shield");
  assert.equal(dh.p,null,"no chanting value in the data: no chance");
  const r2=X.attack.compute(knights,spears,{mode:"melee",magic:[bs]});
  close(r2.withBuffs.expectedDamage,r2.base.expectedDamage,"a defender's aura is not a buff");
  close(r2.full.expectedDamage,15*4/6*4/6*4/6*5/6+10*2/6*4/6*2/6*5/6,"Bone Shield: +1 save");
  const r3=X.attack.compute(knights,spears,{mode:"melee",magic:[dh]});
  assert.equal(r3.weighted.status,"missing");assert.deepEqual(r3.weighted.missing,["Dread Hymn"]);
  const dh2=M.options(knights.unit,spears.unit,"A",MG.sides,{cv:{[dh.src]:4}}).find(o=>o.name==="Dread Hymn");close(dh2.p,3/6,"typed chanting value 4");
  assert.match(X.attack.html(X.attack.compute(knights,spears,{mode:"melee",magic:[br,dh2]})),/Weighted by the chance/);
}
// ---- kernel: characteristics can't be modified below 1 (Rend below 0)
{
  const t={name:"t",toughness:null,save:7,invuln:null,wounds:10,models:1,modelWounds:[10],fnp:null,dr:0,halve:false,keywords:[],def:{}};
  const w=C.parseWeapon({name:"w",type:"MELEE",A:"1",hit:"2+",wound:"2+",rend:"-",D:"D3",abilities:""},"aos");
  close(C.resolve([{weapon:w,firers:1,mods:{extraDamage:-1}}],t,"aos",{}).expectedDamage,25/36*(1+1+2)/3,"D3 −1 Damage: 1, 1, 2");
  close(C.resolve([{weapon:w,firers:1,mods:{attacks:-1}}],t,"aos",{}).expectedDamage,25/36*2,"1 Attack −1 stays 1");
  const t4={...t,save:4},w2=C.parseWeapon({name:"w",type:"MELEE",A:"1",hit:"2+",wound:"2+",rend:"1",D:"1",abilities:""},"aos");
  close(C.resolve([{weapon:w2,firers:1,mods:{ap:-2}}],t4,"aos",{}).expectedDamage,25/36*3/6,"Rend 1 −2 is Rend 0");
}
// ---- claim check: casting or chanting by a unit without the keyword
{
  const F2=X.rip.compute({},A,B,{magic:MG});
  const fl=X.rip.checkClaims({analysis:"Night Knights cast Blood Rage on themselves. Blood Lord casts Withering. Bone Priest chants Dread Hymn. Shield Spearmen chant loudly."},F2,{A,B});
  assert.deepEqual(fl.map(f=>f.fact),["Night Knights has no WIZARD keyword, so it can't cast or unbind spells.","Shield Spearmen has no PRIEST keyword, so it can't chant prayers."]);
}
// ---- an Army of Renown knows its own lores (kind = its name, group = the lore type), with no lore line in the list
{
  const ar={...R.rulesB,faction_rules:[...R.rulesB.faction_rules,{name:"War Drums",kind:"Grand Host",group:"Prayer Lore",points:"5",text:"Declare: Pick a friendly GRAND HOST PRIEST to chant this prayer, pick a visible friendly unit wholly within 12\" of them to be the target, then make a chanting roll of D6.\nEffect: Add 1 to hit rolls for the target's combat attacks for the rest of the turn."}],units:[...R.rulesB.units,priest]};
  const K=M.known(ar,B,{},"Grand Host");const wd=K.spells.find(x=>x.name==="War Drums");
  assert.ok(wd,"Army of Renown prayer known");assert.equal(wd.kind,"prayer");assert.equal(wd.cv,5);
  assert.deepEqual(wd.casters,["Bone Priest"],"a keyword the Army of Renown grants is not on the warscroll: any PRIEST");
  assert.ok(!M.known(ar,B,{},null).spells.some(x=>x.name==="War Drums"),"not known without the Army of Renown");
}
assert.ok(!/know thy enemy/i.test(M.lines(MG).join(" ")));
console.log("aos_magic: ok");
// ---- 2026-12-20 bundles: warscroll spell casting values (ability cv) and power levels (unit params)
{
  const wiz={name:"Glow Mage",keywords:["HERO","WIZARD"],params:{WIZARD:"2"},abilities:[{name:"Glow",phase:"Hero Phase",type:"Offensive",cv:"7",cost_type:"Spell",
    text:"Declare: Pick a visible enemy unit within 18\" of this unit to be the target, then make a casting roll of 2D6.\nEffect: Inflict D3 mortal damage on the target."}]};
  const k=M.known({faction_rules:[]},{found:[{unit:wiz,models:1}]});
  assert.equal(k.spells.find(s=>s.name==="Glow").cv,7);
  assert.equal(k.casters[0].power,2);
}
// ---- a caster's own always-on bonus is in its odds; a conditional or limited one is not
{
  const spell={name:"Glow",phase:"Hero Phase",type:"Offensive",cv:"7",cost_type:"Spell",text:"Declare: Pick a visible enemy unit within 18\" of this unit to be the target, then make a casting roll of 2D6.\nEffect: Inflict D3 mortal damage on the target."};
  const mage=(...abs)=>({name:"Glow Mage",keywords:["HERO","WIZARD"],params:{WIZARD:"2"},abilities:[spell,...abs]});
  const ab=(text,condition="Passive")=>({name:"Old Mastery",phase:"Hero Phase",type:"Special",text,more:{condition}});
  const of=u=>M.known({faction_rules:[]},{found:[{unit:u,models:1}]}).spells[0];
  const plus=mage(ab("Effect: Add 2 to casting rolls for this unit. In addition, add 1 to casting rolls for other friendly WIZARDS while they are wholly within 12\" of this unit."));
  assert.equal(of(plus).mod,2);assert.equal(of(plus).modFrom,"Glow Mage, Old Mastery");
  for(const u of [mage(),mage(ab("Effect: Add 1 to casting rolls for this unit when it uses a SUMMON ability.")),
    mage(ab("Effect: Add 2 to casting rolls for this unit while it has not miscast any spells this turn.")),
    mage(ab("Effect: Add 1 to casting rolls for this unit.","Once Per Turn (Army), Your Hero Phase")),mage(ab("Effect: Add 1 to chanting rolls for this unit."))])assert.equal(of(u).mod,0);
  const m=M.compute({A:{rules:{faction_rules:[]},match:{found:[{unit:plus,models:1}]}},B:{rules:{faction_rules:[]},match:{found:[]}}});
  assert.ok(Math.abs(m.A.spells[0].odds.cast-30/36)<1e-12,"7 on 2D6 + 2 is 5 or more");
  assert.match(M.lines(m).join(" "),/cast 83%.*with \+2 from Glow Mage, Old Mastery/);
}
// ---- "Roll a dice. On a 3+, <effect>" (2026-12-22): the effect is read, kept as a condition, weighted by its chance
{
  let E=rd("Effect: Roll a dice. On a 3+, add 1 to hit rolls for combat attacks made by friendly units for the rest of the turn.");
  assert.equal(E.unread.length,0,"both sentences read");
  assert.equal(E.clauses.length,1);const c=E.clauses[0];
  assert.equal(c.kind,"attack");assert.deepEqual(c.mods,{hit:1});assert.deepEqual(c.onRoll,{need:3,sides:6,p:4/6});
  assert.match(c.cond[0],/^on a 3\+ on the dice \(67%\)$/);assert.equal(c.dur,"for the rest of the turn");
  E=rd("Effect: Roll a D3. On a 2+: The target has STRIKE-LAST for the rest of the turn.");
  assert.equal(E.clauses[0].kind,"order");close(E.clauses[0].onRoll.p,2/3,"2+ on a D3");
  // a condition on the roll sentence carries to the effect, mortal damage included
  E=rd("Effect: If this unit is in combat, roll a dice. On a 3+, inflict D3 mortal damage on the target.");
  assert.ok(E.clauses[0].cond.some(x=>/in combat/.test(x)),"the roll's condition is kept");
  E=rd("Effect: Roll a dice. On a 4+, inflict 2 mortal damage on the target.");
  assert.equal(E.clauses[0].kind,"mortalDice");
  // without a stated roll it stays unread
  E=rd("Effect: On a 3+, add 1 to hit rolls for combat attacks made by friendly units.");
  assert.equal(E.clauses.length,0);assert.equal(E.unread.length,1);
  // a heroic trait read this way is not always on, and its chance enters the weighted mixture
  const tr={id:"t",name:"Lucky",unit:false,clauses:rd("Effect: Roll a dice. On a 3+, add 1 to wound rolls for attacks made by friendly units.").clauses,source:"Heroic Traits"};
  const U={name:"Spears",keywords:["INFANTRY"]},T={name:"Foes",keywords:["INFANTRY"]};
  const op=M.options(U,T,"A",{A:{traits:[tr]},B:{}},{});
  assert.equal(op.length,1);close(op[0].p,4/6,"trait weighted by its roll");assert.equal(op[0].always,false);
  const sc=M.scenarios(op);close(sc.reduce((a,x)=>a+x.p,0),1,"mixture sums to 1");close(sc.find(x=>x.on.length===1).p,4/6,"on 4/6 of the time");
}
