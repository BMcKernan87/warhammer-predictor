// Age of Sigmar list check (web/aos_listcheck.js) and regiment parsing (web/listparse.js) on synthetic warscrolls.
const assert=require("node:assert/strict");
const L=require("../../web/aos_listcheck.js"),LP=require("../../web/listparse.js"),R=require("./fixtures/aos_roster.js");
const hero=(name,opts,kw=[],notes="")=>({...R.lord,name,keywords:["HERO","INFANTRY","VAMPIRE",...kw],regiment_options:opts,notes});
const lord=hero("Blood Lord","0-1 %000000001Cavalry%, Any %000000004Infantry%");
const warm=hero("Blood King","Any %000000002Testers%",["WARMASTER","UNIQUE"]);
const squire=hero("Squire","",[],"This HERO can join an eligible regiment as a Retainer.");
const liege=hero("Liege","0-1 %000000003Retainer%, Any %000000004Infantry%");
const knights={...R.knights,keywords:[...R.knights.keywords,"TESTERS"],regiment_options:"Cavalry"};
const archers={...R.archers,keywords:[...R.archers.keywords,"TESTERS"],regiment_options:"Infantry"};
const beast={...R.beast,keywords:["MONSTER"],regiment_options:"Monster",notes:"This unit cannot be reinforced."};
const rules={game:"aos",faction:"Testers",units:[lord,warm,squire,liege,knights,archers,beast],faction_rules:[
  {name:"Bloodfast",kind:"Heroic Traits",group:"Heroic Traits",text:"Effect: Add 1 to hit rolls for combat attacks made by this unit."},
  {name:"Red Fury",kind:"Heroic Traits",group:"Heroic Traits",text:"Effect: Add 1 to wound rolls for combat attacks made by this unit."},
  {name:"Grave Ring",kind:"Artefacts of Power",group:"Artefacts of Power",text:"Effect: Heal (1) this unit."}]};
const run=t=>{const m=LP.parse(rules,t,"aos");return {m,c:L.check(m.found,rules)};};

// options: "0-1 X" and "Any X"
assert.deepEqual(L.options(lord),[{min:0,max:1,label:"Cavalry"},{min:0,max:Infinity,label:"Infantry"}]);
// a legal list: no issues; regiments read from the headers
{
  const {m,c}=run("Testers\nGeneral's Regiment\n• Blood Lord (General)\n• 5 Night Knights\n• 10 Grave Archers\nRegiment 2\n• Liege\n• Squire (Retainer)\n• 10 Grave Archers");
  assert.deepEqual(m.found.map(e=>e.regiment),[1,1,1,2,2,2]);assert.equal(m.found[4].joinAs,"Retainer");assert.equal(m.found[4].enh,null,"(Retainer) is a role, not an enhancement");
  assert.deepEqual(c.issues,[]);assert.equal(c.regiments.length,2);assert.equal(c.regiments[0].limit,4);assert.equal(c.regiments[1].limit,3);
}
// option limits, units the leader can't take, a HERO with no role, too many units
{
  const {c}=run("Testers\nRegiment 1\n• Blood Lord (General)\n• 5 Night Knights\n• 5 Night Knights\nRegiment 2\n• Liege\n• Blood Lord\n• Bone Beast");
  assert.ok(c.issues.includes("Blood Lord's regiment can take at most 1 Cavalry; the list has 2."),c.issues.join(" | "));
  assert.ok(c.issues.some(x=>/Blood Lord is a HERO in Liege's regiment/.test(x)));
  assert.ok(c.issues.includes("Bone Beast can't join Liege's regiment (it takes 0-1 Retainer, any Infantry)."));
  const big=run("Testers\nRegiment 1\n• Liege (General)\n• 10 Grave Archers\n• 10 Grave Archers\n• 10 Grave Archers\n• 10 Grave Archers\n• 10 Grave Archers").c;
  assert.ok(big.issues.includes("Regiment 1 (Liege) has 5 units; at most 4 in the general's regiment."));
}
// the general: WARMASTER, leads its regiment; UNIQUE and reinforced rules; enhancements
{
  const {c}=run("Testers\nRegiment 1\n• Blood Lord (General)\n  • Heroic Trait: Bloodfast\n  • Heroic Trait: Red Fury\nRegiment 2\n• Blood King\n  • Grave Ring\n• Bone Beast\n  • Reinforced\nAuxiliary Units\n• 10 Grave Archers\n• 10 Grave Archers\n• 10 Grave Archers");
  assert.ok(c.issues.includes("Blood King is a WARMASTER, so it must be your general."));
  assert.ok(c.issues.includes("Blood King is UNIQUE and can't be given an enhancement."));
  assert.ok(c.issues.includes("Bone Beast has a unit size of 1 and can't be reinforced."));
  assert.ok(c.issues.some(x=>/^2 heroic traits \(Bloodfast, Red Fury\)/.test(x)));
  assert.ok(c.issues.includes("Blood Lord has 2 heroic traits; a unit can't have two of the same type."));
  assert.equal(c.auxiliary,3);assert.equal(c.surcharge,60,"+20 for the 2nd, +40 for the 3rd");
}
// no regiment headers: regiment rules are skipped and said so
{
  const {c}=run("Testers\n• Blood Lord (General)\n• 5 Night Knights");
  assert.equal(c.marked,false);assert.ok(c.notes.some(x=>/Regiments are not marked/.test(x)));
}
console.log("aos_listcheck ok");

// Headerless units cannot bypass placement when the rest of the army has named regiments.
{
  const line="• 5 Night Knights", general="General's Regiment\n• Blood Lord (General)";
  const {m,c}=run(line+"\n"+general);
  assert.ok(c.issues.some(x=>/5 Night Knights.*regiment header.*Auxiliary Units/.test(x)),c.issues.join(" | "));
  assert.equal(c.auxiliary,0);
  const joined=run(general+"\n"+line).c;
  assert.deepEqual(joined.issues,[]);
  assert.deepEqual(joined.regiments[0].units,["Night Knights"]);
  const aux=run(general+"\nAuxiliary Units\n"+line+"\n"+line).c;
  assert.deepEqual(aux.issues,[]);
  assert.equal(aux.auxiliary,2);
  assert.equal(aux.surcharge,20);
  const terrain={unit:{name:"Keep",role:"Faction Terrain",keywords:["FACTION TERRAIN"]}};
  const checked=L.check([terrain,m.found[1],{...terrain,regiment:"aux"}],rules);
  assert.deepEqual(checked.issues,[]);
  assert.equal(checked.auxiliary,0);
}

// Lower and upper bounds both apply to final rosters. Each slot consumes a distinct unit.
{
  const chief=hero("Commander","1-2 %000006Night Knights%"), options=L.options(chief);
  for(let n=0;n<=3;n++){
    const entries=Array.from({length:n},()=>({unit:knights,models:5,regiment:1}));
    const c=L.check([{unit:chief,regiment:1,warlord:true},...entries],rules);
    assert.equal(c.issues.length===0,n===1||n===2,c.issues.join(" | "));
    if(!n)assert.match(c.issues[0],/at least 1 Night Knights/);
  }
  const any={label:"Testers",min:0,max:Infinity}, mixed=[any,...options];
  assert.equal(L.assign([archers],mixed,"Testers").ok,false);
  assert.equal(L.assign([archers],mixed,"Testers",{partial:true}).ok,true);
  assert.deepEqual(L.assign([knights,archers],mixed,"Testers").pick,[1,0]);
  assert.equal(L.assign([knights],[...mixed,{label:"Cavalry",min:1,max:2}],"Testers").ok,false);
}
