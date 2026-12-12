// Age of Sigmar tools in web/aos_play.js (attack calculator, Army breakdown, Rules in play, list profile,
// tactical checks) against hand-worked values from tests/js/fixtures/aos_roster.js. No rules bundle needed.
const assert=require("node:assert/strict");
const X=require("../../web/aos_play.js"),C=require("../../web/calc.js"),R=require("./fixtures/aos_roster.js");
const close=(a,b,msg,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(b)),`${msg}: got ${a}, expected ${b}`);
const UA=X.unitFacts(R.A,"A"),UB=X.unitFacts(R.B,"B");
const [knights,lord,archers]=UA,[spears,beast]=UB;

// units: points (a unit of 50 from a 10-model warscroll costs 5x), Health, ward, passive defensive rules
assert.equal(knights.points,200);assert.equal(spears.points,500);
assert.equal(spears.defence.target.fnp,6,"Ward 6+");assert.deepEqual(spears.defence.read,["Shield Wall"]);
assert.equal(spears.defence.target.def.hitRanged,-1);assert.equal(spears.defence.target.def.hitMelee||0,0);
assert.deepEqual(lord.traits.strikeFirst,["Quickblood"]);assert.deepEqual(lord.traits.redeploy,["Mist Form"]);
assert.deepEqual(beast.traits.reserve,["Lurk"]);assert.deepEqual(beast.traits.heal,["Regrow"]);

// battle formations: exact shapes are applied, anything with another condition is listed
{
  const F=X.formationEffects(R.rulesA,"Night Riders");
  assert.equal(F.effects.length,1);assert.deepEqual(F.effects[0].mods,{wound:1});assert.equal(F.effects[0].charged,true);assert.equal(F.effects[0].kw,"VAMPIRE");
  const G=X.formationEffects(R.rulesA,"Ghost March");assert.equal(G.effects.length,0);assert.equal(G.unquantified.length,1);
  // an Army of Renown: its battle traits are listed once each, never applied
  const AR=X.formationEffects(R.rulesB,"Grand Host");assert.equal(AR.renown,true);assert.equal(AR.effects.length,0);assert.equal(AR.unquantified.length,1);
  const H=X.formationEffects(R.rulesA,"Bat Swarm");assert.equal(H.effects[0].mods.critEffect,"mortal");assert.equal(H.effects[0].melee,true);
}

// attack calculator: 5 Night Knights fight 50 Shield Spearmen (Save 4+, Ward 6+, INFANTRY)
{
  const F=X.formationEffects(R.rulesA,"Night Riders");
  const r=X.attack.compute(knights,spears,{mode:"melee",buffs:{charged:true},formation:F});
  assert.equal(r.status,"ok");
  // base: Lance 15 attacks 3+/3+, Rend 1 + 1 (Anti-INFANTRY) -> 6+ save; hooves 10 attacks 5+/3+, 4+ save; Ward 6+ on every point
  close(r.base.expectedDamage,15*4/6*4/6*5/6*5/6+10*2/6*4/6*3/6*5/6,"base");
  // with buffs: charged (Charge +1 Damage on the Lance) and the formation's +1 to wound for VAMPIRE units that charged
  close(r.withBuffs.expectedDamage,15*4/6*5/6*5/6*2*5/6+10*2/6*5/6*3/6*5/6,"with buffs");
  assert.ok(r.withBuffs.applied.some(x=>/Thirst/.test(x)));assert.deepEqual(r.notModelled.attacker,["Ride Down"]);
  // debuff: +1 to save (Lance 6+ becomes 5+, hooves 4+ becomes 3+)
  const d=X.attack.compute(knights,spears,{mode:"melee",buffs:{charged:true},debuffs:{save:true},formation:F});
  close(d.full.expectedDamage,15*4/6*5/6*4/6*2*5/6+10*2/6*5/6*2/6*5/6,"after +1 save");
  // the formation needs the charge: without it, no +1 to wound and no Charge +1 Damage
  close(X.attack.compute(knights,spears,{mode:"melee",formation:F}).withBuffs.expectedDamage,r.base.expectedDamage,"no charge, no formation effect");
}
// Crit (Mortal) on the hit roll: Blood Lord (6 attacks 3+/3+ Rend 2 D2) fights the Bone Beast (Save 4+, Health 12)
{
  const r=X.attack.compute(lord,beast,{mode:"melee"});
  close(r.base.expectedDamage,6*(1/6*2+3/6*4/6*5/6*2),"Crit (Mortal)");
}
// variants: the better of "Bow: Volley" and "Bow: Aimed" is used, and Shield Wall's -1 to hit applies to shooting
{
  const sel=X.attack.defaultSelection(archers,spears,"ranged");
  assert.equal(sel["r:Bow: Aimed"],10);assert.equal(sel["r:Bow: Volley"],0);
  // CHAMPION: the champion's weapons have +1 Attacks, so 10 models make 11 aimed shots
  close(X.attack.compute(archers,spears,{mode:"ranged"}).base.expectedDamage,11*2/6*3/6*4/6*5/6,"Shield Wall -1 to hit, champion");
}
// Companion weapons ignore friendly hit-roll modifiers; cover is -1 to hit unless the target charged or has FLY
{
  const steed={...R.knights,weapons:[{...R.knights.weapons[1],abilities:"Companion"}]};
  const K=X.unitFacts({found:[{unit:steed,models:5}]},"A")[0];
  const r=X.attack.compute(K,spears,{mode:"melee",buffs:{hit:true,wound:true}});
  close(r.withBuffs.expectedDamage,10*2/6*5/6*3/6*5/6,"Companion: +1 to wound applies, +1 to hit does not");
  assert.ok(r.withBuffs.applied.some(x=>/Companion/.test(x)));
  const c=X.attack.compute(lord,beast,{mode:"melee",debuffs:{cover:true}});
  close(c.full.expectedDamage,6*(1/6*2+2/6*4/6*5/6*2),"cover -1 to hit (a 6 is still a critical hit)");
  close(X.attack.compute(lord,beast,{mode:"melee",buffs:{targetCharged:true},debuffs:{cover:true}}).full.expectedDamage,6*(1/6*2+3/6*4/6*5/6*2),"no cover for a unit that charged");
}
// Army breakdown: kill pieces, durability (effective wounds before wards) and turn-1 charge odds
{
  const F=X.ab.compute({},R.A,R.B,{deployGap:14,battleplan:"Test Plan"});
  const lordOut=F.A.output.find(o=>o.name==="Blood Lord").vs.find(v=>v.target===beast.id);
  close(lordOut.best,6*(1/6*2+3/6*4/6*5/6*2),"breakdown uses the same kernel",1e-3);
  assert.ok(F.A.killPieces.some(k=>k.name==="Blood Lord"&&k.kills.includes("Bone Beast")),"Blood Lord removes 44% of the Bone Beast");
  const bu=F.B.units.find(u=>u.name==="Bone Beast"),su=F.B.units.find(u=>u.name==="Shield Spearmen");
  close(bu.absorbs.inf.value,12,"Damage 1 attacks: 12 effective wounds for 12 Health",1e-6);
  close(su.absorbs.inf.value,50*6/5,"Ward 6+: 1.2 damage through saves per model",1e-6);
  // Night Knights Move 12 across 14": need 2 on 2D6 after the move, minus the 1/2" -> certain
  assert.equal(F.A.units.find(u=>u.name==="Night Knights").turn1.charge,1);
  // Blood Lord Move 6: 8" left, needs 8 (ending within 1/2" of 8 = 7.5 -> 8): 15/36
  close(F.A.units.find(u=>u.name==="Blood Lord").turn1.charge,15/36,"turn-1 charge",1e-3);
  assert.ok(F.A.roles.find(r=>r.role==="monsterKiller").units.includes("Blood Lord"));
  assert.ok(F.B.roles.find(r=>r.role==="screen").units.includes("Shield Spearmen"));
  assert.match(X.ab.factsBlock(F,{A:"Testers",B:"Others"}),/ARMY BREAKDOWN \(Age of Sigmar/);
  assert.ok(X.ab.html(F,{A:"Testers",B:"Others"}).includes("Night Knights"));
  // claim checks
  const flags=X.ab.checkClaims({analysis:"Testers have no monster hunters. The Blood Lord can't hurt the Bone Beast."},F,{A:"Testers",B:"Others"});
  assert.deepEqual(flags.map(f=>f.kind).sort(),["damage","role"]);
  // swap: removing the Blood Lord loses its points and damage
  const S=X.ab.swapImpact({},R.A,R.B,"A",{remove:[1],add:[]},{before:F});
  assert.equal(S.after.points,S.before.points-150);assert.ok(S.after.damage<S.before.damage);
  assert.ok(X.ab.swapHtml(S,{A:"Testers",B:"Others"}).includes("Blood Lord"));
}
// Rules in play
{
  const deck={structure:["Seizing the initiative: the player who went second last round wins priority."],battleplans:{"Test Plan":{twist:["Both armies: a twist."],scoring:[{when:"End of your turn",what:"Control at least 1 objective",vp:"3"}]}},battle_tactics:{"Card":{tactics:[["Affray","Hit","Do a thing."]]}}};
  const F=X.rip.compute({ft:"B"},R.A,R.B,{deck,battleplan:"Test Plan",deployGap:14,formation:{A:X.formationEffects(R.rulesA,"Night Riders"),B:null},cards:{A:["Card"],B:[]}});
  const txt=X.rip.factsBlock(F,{A:"Testers",B:"Others"});
  for(const re of [/STRIKE-FIRST from Blood Lord \(Quickblood\)/,/Crit \(Mortal\) weapons Blood Lord: Cursed Blade/,/enemy wards to get through: Shield Spearmen 6\+/,/redeployment Blood Lord \(Mist Form\)/,/reserves or deep-strike style set-up Bone Beast \(Lurk\)/,/Healing or returning models Bone Beast|healing or returning models Bone Beast/,/battle formation Night Riders: applied in the attack calculator: Thirst/,/Test Plan: Control at least 1 objective 3 VP/,/Card \(Hit: Do a thing\.\)/,/Seizing the initiative/,/First turn: Army B/,/Counter-charge \(2 CP/])
    assert.match(txt,re);
  const flags=X.rip.checkClaims({analysis:"The Night Knights strike first. Grave Archers deep strike from reserve. The Blood Lord has a ward."},F,{A:R.A,B:R.B});
  assert.equal(flags.length,3);
}
// list profile ("How this list functions")
{
  const P=X.profile.compute(R.A);
  assert.equal(P.totals.points,450);assert.equal(P.general,"Blood Lord");
  const t=C.parseTarget({name:"ref",keywords:["MONSTER"],stats:{Save:"4+",Health:"16",UnitSize:"1"}},"aos",{});
  close(P.units.find(u=>u.name==="Blood Lord").dmg.monster.best,C.resolve([{weapon:C.parseWeapon(R.lord.weapons[0],"aos"),firers:1}],t,"aos").expectedDamage,"profile vs reference monster",1e-3);
  assert.ok(P.rangedShare>0&&P.rangedShare<0.5);
  assert.match(X.profile.factsBlock(P,"Testers"),/LIST PROFILE: Testers \(Age of Sigmar/);
  assert.deepEqual(X.profile.checkIdentity({summary:"A gunline that wins by shooting.",engine:[{unit:"Space Wolves",job:"x"}]},P,{opponent:"Others",own:"Testers"}).map(f=>f.kind).sort(),["lean","unit"]);
}
// tactical checks: charge odds and battleplan scoring
{
  close(X.chargeChance(7.5),21/36,"2D6 for 7");close(X.chargeChance(12.5),1/36,"2D6 for 12");assert.equal(X.chargeChance(13),0);
  close(X.chargeChance(12.5,3),X.chargeChance(12.5,3),"3D6");
  let n=0;for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)for(let c=1;c<=6;c++)if(a+b+c>=12)n++;close(X.chargeChance(12.5,3),n/216,"3D6 for 12");
  const sc=[{what:"Control at least 1 objective",vp:"3"},{what:"Control 2 or more objectives",vp:"3"},{what:"Control more objectives than your opponent",vp:"4"},{what:"Control the Golden Lions objective",vp:"3"}];
  const r=X.tactics.compareScoring(sc,{mine:1,theirs:2,tactics:1},{mine:3,theirs:2,tactics:0});
  assert.equal(r.A.vp,3+5);assert.equal(r.B.vp,3+3+4);assert.equal(r.status,"conditional");assert.equal(r.A.unresolved.length,1);
  assert.equal(r.difference,null);assert.equal(r.A.maxVP,null);
  const objectiveOnly=sc.slice(0,3), first={mine:2,theirs:1,tactics:0};
  for(const tactics of [undefined,null,"",NaN,-1,0.5,3]){
    const u=X.tactics.compareScoring(objectiveOnly,first,{mine:2,theirs:2,tactics});
    assert.equal(u.status,"conditional");assert.equal(u.difference,null);
    assert.equal(u.A.vp,10);assert.equal(u.B.vp,6);assert.equal(u.B.maxVP,16);
    assert.match(u.B.unresolved.join(" "),/battle tactics/i);
  }
  for(const [tactics,delta] of [[0,-4],[1,1],[2,6]]){
    const x=X.tactics.compareScoring(objectiveOnly,first,{mine:2,theirs:2,tactics});
    assert.equal(x.difference,delta);assert.equal(x.B.vp,x.B.maxVP);
    assert.equal(x.status,delta>0?"option 2 scores more":"option 1 scores more");
  }
  assert.match(X.tactics.promptBlock({ft:""},{a:R.A,b:R.B},{battleplans:{"Test Plan":{scoring:sc}}},"Test Plan"),/TACTICAL DECISION CONTRACT \(Age of Sigmar/);
}
console.log("aos_play: ok");
