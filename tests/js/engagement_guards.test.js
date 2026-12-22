// Run with node --test tests/js/engagement_guards.test.js. No rules bundle required.
const assert = require("node:assert/strict");
const {test} = require("node:test");
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const C = require("../../web/calc.js"), R = require("../../web/rules_in_play.js");
const AB = require("../../web/army_breakdown.js"), T = require("../../web/tactics.js");
const {unit, wpn, gunline, tank, loadout} = require("./fixtures/ab_roster.js");
const deps = {calc:C, rip:R, tactics:T, loadout};
const infantry = {unit:gunline, models:5}, vehicle = {unit:tank, models:1};
const leads = (body, leader) => ({found:[
  {unit:body, role:"bodyguard", group:1, models:5},
  {unit:leader, role:"leader", group:1, models:1}
]});
function review(match={found:[]}, stratagems=[]) {
  const context = {C, WHRulesInPlay:R, GAME:"40k", MATCH:{a:match,b:{found:[]}},
    RS:{a:{detachments:[{name:"Bully Boyz", abilities:[]}], stratagems}, b:null},
    state:()=>({da:"Bully Boyz"}), norm:s=>s.toLowerCase(),
    leadersOf:(m,e)=>m.found.filter(x=>x.role==="leader" && x.group===e.group)};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname,"../../web/unitreview.js"),"utf8"),context);
  return context;
}

test("Armed to da Teef only grants Nobz and Meganobz unconditional re-rolls of 1", () => {
  const u=review(undefined,[{name:"Armed to da Teef", detachment:"Bully Boyz", cp:1,
    text:"TARGET: That MEGANOBZ/NOBZ unit. EFFECT: Re-roll hit rolls of 1.If your unit is riled up, re-roll hit rolls."}]);
  const buffs=u.urBuffSources("a").general;
  const ones=buffs.find(x=>x.key==="rrh1"), all=buffs.find(x=>x.key==="rrh");
  for (const name of ["Nobz","Meganobz"]) {
    assert.equal(u.urApplies(ones,infantry,true,unit(name)),true);
    assert.equal(u.urApplies(all,infantry,true,unit(name)),"situational");
  }
  for (const b of [ones,all]) assert.equal(u.urApplies(b,infantry,false,unit("Tankbustas")),false);
  assert.equal(u.urCond("Re-roll hit rolls of 1").situational,false);
});

test("Big Mek's conditional extra hits stay out of the default volley", () => {
  const leader=unit("Big Mek",{ab:[{name:"Boost", text:"This unit’s ranged attacks have [Ignores Cover]. If this unit is riled up, [Sustained Hits 1]."}]});
  const m=leads(gunline,leader), u=review(m), buffs=u.urLeaderBuffs(leader);
  assert.equal(u.urApplies(buffs.find(b=>b.key==="ic"),infantry,false,gunline),true);
  assert.equal(u.urApplies(buffs.find(b=>b.key==="sh"),infantry,false,gunline),"situational");
  assert.equal(u.urApplies(buffs.find(b=>b.key==="sh"),infantry,true,gunline),false);
  assert.match(u.urAttachText("a"),/Sustained Hits 1 when riled up/);
  const result=u.urGroupAttack(m,m.found[0],infantry,false);
  assert.equal(result.mods.ignoresCover,true);
  assert.equal(result.mods.sustained,undefined);
});

test("Nekrosor's aura excludes Monsters and Titanic units, with no assumed closest target", () => {
  const source=unit("Nekrosor Ammentar",{ab:[{name:"Boost (Aura)", text:'While a friendly NECRONS unit (excluding MONSTER and TITANIC units) is within 6", DESTROYER CULT or closest eligible target grants [Sustained Hits 1].'}]});
  const u=review({found:[{unit:source}]}), aura=u.urBuffSources("a").general[0];
  const applies=(...kw)=>u.urApplies(aura,infantry,true,unit("Attacker",{kw:["Necrons",...kw]}));
  assert.equal(applies("Monster","Destroyer Cult"),false);
  assert.equal(applies("Titanic","Destroyer Cult"),false);
  assert.equal(applies("Infantry"),false);
  assert.equal(applies("Infantry","Destroyer Cult"),"situational");
});

test("Nazdreg grants Deep Strike to the attached unit, a personal keyword alone does not", () => {
  const m=leads(unit("Meganobz"),unit("Nazdreg",{ab:["Deep Strike",{name:"Boss",text:"This unit has Deep Strike. This unit ignores cover."}]}));
  m.found[0].pts=115;
  m.found.push({...vehicle,pts:300});
  const r=R.reserveTable(m,"A",{},deps).rows[0];
  assert.ok(r.methods.includes("deep-strike"));
  assert.equal(r.points,215);
  assert.equal(r.charge.base,10/36);
  assert.equal(AB.unitFacts(m,deps)[0].deepStrike,true);
  assert.match(review(m).urDeployPlan("a").assumed[0], /Meganobz \+ Nazdreg.*Deep Strike/);
  m.found[1].unit.abilities.pop();
  assert.equal(R.hasDeepStrike(R.groups(m)[0]),false);
  m.found[0].unit.abilities.push({name:"Check",text:"If selected, this unit has Deep Strike."});
  assert.equal(R.hasDeepStrike(R.groups(m)[0]),false);
  m.found[0].unit.abilities.push({name:"Deep Strike"});
  assert.equal(R.hasDeepStrike(R.groups(m)[0]),true);
});

test("Tankbusta Hunter profile eligibility in unit review, breakdown and durability", () => {
  const u=review();
  for (const melee of [false,true]) {
    const name=melee?"Smash Hammer":"Busta Rokkit Launcha";
    const std=wpn(name+" - Standard",{melee}), hunter=wpn(name+" - Hunter",{melee,A:3,S:12,AP:3,D:3});
    const a=unit("Tankbustas",{n:1,weapons:[std,hunter]}), counts=loadout(a,1);
    const strike=t=>u.urAttackCounts(a,counts,t,melee);
    assert.equal(strike(infantry).vol[0].weapon.name,std.name);
    assert.equal(strike(vehicle).vol[0].weapon.name,hunter.name);
    assert.equal(C.profileEligible(hunter,{keywords:["Monster"]},"40k"),true);
    assert.equal(C.profileEligible(hunter,gunline,"aos"),true);
    assert.equal(C.profileEligible({name:"Other - Hunter"},gunline,"40k"),true);
    assert.equal(u.urDamage(a,counts,infantry,melee),strike(infantry).share);
    const [attacker]=AB.unitFacts({found:[{unit:a,models:1}]},deps);
    const targets=AB.unitFacts({found:[infantry,vehicle]},deps);
    const damage=targets.map(t=>AB.volleyDamage(attacker,attacker.members,t.defence,deps).best);
    assert.deepEqual(damage,[strike(infantry).exp,strike(vehicle).exp]);
    const rows=AB.durability(targets,[attacker],deps);
    assert.equal(rows[0].rows.some(w=>w.weapon===hunter.name),false);
    assert.equal(rows[1].rows.some(w=>w.weapon===hunter.name),true);
  }
});

test("Green Tide distinguishes the Boyz rule from a conditional Infantry charge",()=>{
  const r=review();
  r.RS.a.detachments[0].abilities=[{name:"Green Tide",text:"Friendly BOYZ units’ melee attacks have [Sustained Hits 1]. If a friendly ORKS INFANTRY unit made a charge move this turn, that unit’s melee attacks have [Lethal Hits: non-Monster/Vehicle]."}];
  const xs=r.urBuffSources("a").general;
  const sh=xs.find(b=>b.key==="sh"), lh=xs.find(b=>b.key==="lh");
  const meganobz=unit("Meganobz",{kw:["Orks","Infantry"]});
  assert.equal(r.urApplies(sh,vehicle,true,unit("Boyz")),true);
  assert.equal(r.urApplies(sh,infantry,true,meganobz),false);
  assert.equal(r.urApplies(lh,infantry,true,meganobz),"situational");
  assert.equal(r.urApplies(lh,vehicle,true,meganobz),false);
  assert.equal(r.urApplies(lh,infantry,true,unit("Trukk",{kw:["Orks","Vehicle"]})),false);
});
test("Awakened requires a leader and the Plasmancer affects ranged attacks only",()=>{
  const r=review();
  r.RS.a.detachments[0].abilities=[{name:"Command Protocols",text:"While a NECRONS CHARACTER model is leading this unit, each time a model in this unit makes an attack, add 1 to the Hit roll."}];
  const x=r.urBuffSources("a").general.find(b=>b.key==="h1");
  assert.equal(r.urApplies(x,infantry,true,unit("C’tan")),false);
  assert.equal(r.urApplies(x,infantry,true,{...unit("Wraiths"),ledByNecrons:true}),true);
  for (const word of ["unmodifed","unmodified"]) {
    const l=unit("Plasmancer",{ab:[{name:"Harbinger",text:"While this model is leading a unit, each time a model in that unit makes a ranged attack, a successful "+word+" Hit roll of 5+ scores a Critical Hit."}]});
    assert.equal(AB.leaderBuffs(l).ranged.critHitOn,5);
    assert.equal(AB.leaderBuffs(l).melee.critHitOn,undefined);
    assert.equal(r.urLeaderBuffs(l).find(b=>b.key==="c5").scope,"ranged");
  }
});

test("a rule that excludes Epic Heroes, or belongs to the other phase, is not applied", () => {
  const u=review();
  const wrath={key:"ap",re:/\+1 AP/,mods:{ap:1}};
  const b={...wrath,cond:u.urCond("When a friendly WORLD EATERS CHARACTER unit (excluding EPIC HERO units) is selected to fight, that unit's CHARACTER models' melee attacks can have:\n[CLEAVE 1].Or: +1 AP.",wrath)};
  assert.equal(u.urApplies(b,vehicle,true,unit("Angron",{kw:["World Eaters","Character","Epic Hero"]})),false);
  assert.equal(u.urApplies(b,vehicle,true,unit("Slaughterbound",{kw:["World Eaters","Character"]})),true);
  const D=(phase,text)=>{const c=review(undefined,[{name:"S",detachment:"Bully Boyz",cp:1,turn:"Either player's turn",phase,text}]);return c.urDefStrats("a");};
  const less="TARGET: One World Eaters unit. EFFECT: subtract 1 from the Damage characteristic of that attack.";
  assert.equal(D("Fight phase",less)[0].scope,"melee"); assert.equal(D("Shooting phase",less)[0].scope,"ranged"); assert.equal(D("Shooting or Fight phase",less)[0].scope,"");
  assert.equal(D("Any phase","EFFECT: Your unit has Feel No Pain 4+ against mortal wounds.").length,0);
  assert.equal(D("Any phase","EFFECT: Your unit has Feel No Pain 5+.")[0].d.fnp,5);
});

test("a unit's own plain attack rule is in its figures, a conditional one is not", () => {
  const u=review(), rule=text=>unit("Ex",{abilities:[{name:"Rend and Tear",text}]});
  const T1="Each time a model in this unit makes a melee attack that targets a MONSTER or VEHICLE unit, until the end of the phase, improve the Damage characteristic of that attack by 1.";
  const keys=(text,tgt,melee)=>Array.from(u.urOwnAlways({...rule(text),abilities:[{name:"Rend and Tear",text}]},3,tgt,melee),b=>b.key);
  assert.deepEqual(keys(T1,vehicle,true),["dmg"]); assert.deepEqual(keys(T1,infantry,true),[]); assert.deepEqual(keys(T1,vehicle,false),[]);
  assert.deepEqual(keys("Each time a model in this unit makes an attack that targets an Afflicted unit, add 1 to the Wound roll.",vehicle,true),[]);
  assert.deepEqual(keys("Each time a model in this unit makes an attack, if it is within 12\", add 1 to the Hit roll.",vehicle,true),[]);
  assert.deepEqual(keys("Each time this model makes an attack, you can re-roll the Wound roll.",vehicle,true),[]);
});
