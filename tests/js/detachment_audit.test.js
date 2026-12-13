"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {audit,diff}=require("../../web/detachment_audit.js");
const unit=(name,keywords=[],x={})=>({unit:{name,keywords},...x});
const det=(name,dp,text)=>({name,dp,abilities:[{name:name+" rule",text}]});
const body={group:1,role:"bodyguard"},leader={group:1,role:"leader"};
const orks={
  game:"40k",faction:"Orks",
  detachments:[
    det("Green Tide","1 DP","Friendly BOYZ units’ melee attacks have [Sustained Hits 1]. If a friendly ORKS INFANTRY unit made a charge move this turn, that unit’s melee attacks have [Lethal Hits: non-Monster/Vehicle]."),
    det("Bully Boyz",1,"Friendly NOBZ/MEGANOBZ units’ melee attacks have [Sustained Hits 1]."),
    det("Brute Bosses",1,"If a Warboss is destroyed, check the fight timing."),
    det("Runt Swarm",1,"Gretchin gain Battleline and can start actions after they Advanced or Fell Back.")
  ],
  stratagems:[
    {detachment:"Bully Boyz",cp:"1",name:"Armed to Da Teef",phase:"Fight phase",text:"TARGET: That MEGANOBZ/NOBZ unit. EFFECT: Re-roll hit rolls of 1.If your unit is riled up, re-roll hit rolls."},
    {detachment:"Bully Boyz",cp:"1",name:"Shield",phase:"Fight phase",text:"TARGET: One friendly Orks Infantry unit (excluding Character units). EFFECT: other effect."}
  ],
  enhancements:[
    {name:"Blitzboss",detachment:"Brute Bosses",cost:"20",text:"WARBOSS model only. While the bearer is embarked in a transport, check the carrier."},
    {name:"Minefield Detail",detachment:"Runt Swarm",cost:10,text:"GRETCHIN unit only. Scouts 6″ if not embarked."},
    {name:"Extra Sneaky",detachment:"Runt Swarm",cost:10,text:"GRETCHIN unit only. Check placement."}
  ]};
const orkMatch={found:[unit("Nazdreg",["Character","Epic Hero","Warboss","Infantry"],leader),
  unit("Meganobz",["Infantry"],body),unit("Boyz",["Infantry"]),unit("Stormboyz",["Infantry"]),
  unit("Gretchin",["Infantry"]),unit("Gretchin",["Infantry"]),unit("Warboss",["Character","Warboss","Infantry"],{enh:"Blitzboss"})]};
const check=(context={},extras={})=>audit({game:"40k",rules:orks,match:orkMatch,names:"Green Tide + Bully Boyz + Brute Bosses",context,...extras});
const fight={mode:"melee",charged:true,targetKeywords:["Infantry"]};
test("members, charge gates, explicit target and separate duplicate squads",()=>{
  const old=JSON.stringify(orkMatch),o=check(fight);
  assert.equal(o.dp,3);assert.equal(o.enhCost,20);
  assert.equal(o.groups.length,6);
  assert.deepEqual(o.groups.slice(3,5).map(x=>x.name),["Gretchin #1","Gretchin #2"]);
  assert.deepEqual(o.groups[0].mods,{sustained:1,lethal:true});
  assert.deepEqual(o.groups[0].soloMods,{lethal:true});
  assert.deepEqual(o.groups[0].unledMods,{sustained:1,lethal:true});
  assert.equal(o.groups[1].mods.sustained,1);
  assert.equal(o.groups[2].mods.sustained,undefined);
  assert.equal(o.rows.find(r=>r.det==="Brute Bosses").conditional.length,2);
  assert.equal(o.rows.find(r=>r.name==="Shield").details[0].status,"blocked");
  for(const extra of [{charged:false},{targetKeywords:["Monster"]},{targetKeywords:["Vehicle"]},{targetKeywords:null},{targetKeywords:[]}]){
    assert.equal(check({...fight,...extra}).groups[0].mods.lethal,undefined);
  }
  assert.deepEqual(check({...fight,mode:"ranged"}).groups[0].mods,{});
  assert.equal(JSON.stringify(orkMatch),old);
});
test("paid modifiers only on the selected group with all checks passed",()=>{
  const ctx={...fight,groupId:"G1",selected:["Armed to da Teef"],cp:1,phase:"Fight",riled:true};
  const o=check(ctx);
  assert.equal(o.cpRemaining,0);
  assert.equal(o.groups[0].mods.rerollHits,"all");
  assert.equal(check({...ctx,riled:false}).groups[0].mods.rerollHits,"ones");
  for(const x of [{phase:"Shooting"},{cp:null},{groupId:"G2"},{selected:[]},{selected:["Armed to Da Teef","Shield"]}]){
    assert.ok(check({...ctx,...x}).groups.every(g=>!g.mods.rerollHits));
  }
  assert.match(check({...ctx,selected:[...ctx.selected,"Shield"]}).issues.join(" "),/exceed/);
});
test("swap highlights lost recipients, transport dependency, enhancement mismatch and costs",()=>{
  const match=structuredClone(orkMatch);
  match.found[4].enh="Minefield Detail";match.found[5].enh="Extra Sneaky";delete match.found[6].enh;
  const names=["Green Tide","Bully Boyz","Runt Swarm"];
  const b=check({advanced:true,embarked:false},{names,match});
  assert.equal(b.enhCost,20);
  assert.deepEqual(b.rows.find(r=>r.name==="Minefield Detail").available,["Gretchin #1"]);
  assert.deepEqual(b.rows.find(r=>r.name==="Extra Sneaky").available,["Gretchin #2"]);
  const d=diff(check(),b);
  assert.ok(d.lost.some(x=>x.includes("Blitzboss")));
  assert.ok(d.gained.some(x=>x.includes("Battleline")));
  assert.ok(check({},{names,dpLimit:2}).issues.some(x=>x.includes("Brute Bosses")));
  assert.ok(check({},{names,dpLimit:2}).issues.some(x=>x.includes("DP")));
  match.found[0].enh="Blitzboss";
  assert.match(check({},{match}).issues.join(" "),/Epic Hero/);
});
test("leader benefit drops with the character and the Power Matrix reroll replaces ones only",()=>{
  const rules={game:"40k",faction:"Necrons",detachments:[
    det("Awakened Dynasty",3,"While a NECRONS CHARACTER model is leading this unit, each time a model in this unit makes an attack, add 1 to the Hit roll."),
    det("Canoptek Court",2,"Friendly CRYPTEK or CANOPTEK units re-roll hit rolls of 1. Wholly within the Power Matrix, re-roll hit rolls instead."),
    det("Hand of the Dynasty",1,"IMMORTALS can shoot when they Advance.")
  ],enhancements:[
    {detachment:"Hand of the Dynasty",name:"Tools of Dominion",cost:15,text:"Immortals unit only. Check half range."},
    {detachment:"Awakened Dynasty",name:"Nether-realm Casket",cost:20,text:"Necrons model only. While the bearer is leading a unit, this unit has Stealth."}
  ]};
  const match={found:[unit("Plasmancer",["Character","Cryptek"],{group:1,role:"support"}),unit("Immortals",["Infantry"],body),
    unit("Wraiths",["Canoptek"]),unit("C’tan",["Monster","Character"])]};
  const run=(names,context)=>audit({game:"40k",rules,match,names,context});
  match.found[0].enh="Nether-realm Casket";
  const a=run("Awakened Dynasty");
  assert.deepEqual(a.groups[0].ledMods,{hit:1});
  assert.deepEqual(a.groups[0].unledMods,{});
  // A surviving attached Plasmancer still leads. A separate Character never did.
  assert.deepEqual(a.groups[0].soloMods,{hit:1});
  assert.deepEqual(a.groups[2].mods,{});
  assert.deepEqual(a.rows[1].available,["Plasmancer + Immortals"]);
  delete match.found[0].enh;match.found[1].enh="Tools of Dominion";
  const names="Canoptek Court + Hand of the Dynasty";
  const b=run(names,{matrix:true,halfRange:true,mode:"ranged"});
  assert.equal(b.groups[0].mods.rerollHits,"all");
  assert.equal(b.groups[1].mods.rerollHits,"all");
  assert.deepEqual(b.groups[0].unledMods,{});
  assert.deepEqual(b.groups[2].mods,{});
  assert.equal(run(names,{}).groups[0].mods.rerollHits,"ones");
  assert.deepEqual(b.groups[0].soloMods,{rerollHits:"all"});
  match.found.push(unit("Imotekh",["Character"],leader));
  assert.deepEqual(run(names,{matrix:true}).groups[0].soloMods,{});
  assert.equal(b.enhCost,15);
  assert.deepEqual(b.rows.find(r=>r.kind==="enhancement").available,["Plasmancer + Immortals"]);
});
test("unknown or changed text and absent costs give no silent gains",()=>{
  const rules={game:"40k",faction:"Orks",detachments:[det("Green Tide",null,"If within an objective, add 1 to hit.")]};
  const r=check(fight,{names:"Green Tide + Missing",rules});
  assert.equal(r.dp,null);assert.equal(r.enhCost,null);
  assert.ok(r.groups.every(g=>!Object.keys(g.mods).length));
  assert.ok(r.rows[0].unresolved.length);
  assert.ok(r.unknown.length);
});
test("AoS forms use the AoS resolver and never spend 40K CP",()=>{
  const {rulesA}=require("./fixtures/aos_roster.js");
  const match={found:[unit("Blood Knights",["VAMPIRE"]),unit("Dogs",["BEAST"])]};
  const a=context=>audit({game:"aos",rules:rulesA,names:"Night Riders",match,context});
  assert.equal(a({}).dp,null);
  assert.deepEqual(a({}).rows[0].conditional,["Blood Knights"]);
  assert.deepEqual(a({charged:true,mode:"melee"}).rows[0].available,["Blood Knights"]);
  assert.deepEqual(a({charged:false,mode:"melee"}).rows[0].available,[]);
  assert.deepEqual(a({charged:true,mode:"melee"}).groups[0].mods,{});
});

test("an unsupported qualification cannot silently turn into a passive grant",()=>{
  for(const [name,text] of [
    ["Green Tide","Only near the home marker, friendly BOYZ units’ melee attacks have [Sustained Hits 1]."],
    ["Bully Boyz","Enemy NOBZ/MEGANOBZ units’ melee attacks have [Sustained Hits 1]."],
    ["Green Tide","If a friendly Orks Infantry unit made a charge move this turn and has a second trigger, that unit’s melee attacks have [Lethal Hits: non-Monster/Vehicle]."]
  ]){
    const rules={...orks,detachments:[det(name,1,text)],stratagems:[]};
    const r=check(fight,{rules,names:name});
    assert.ok(r.groups.every(g=>!Object.keys(g.mods).length));
    assert.ok(r.unknown.length);
  }
});
test("generic passives honour stationary requirement, exclusions and allies",()=>{
  const rules={faction:"Example",game:"40k",detachments:[
    det("Focus",1,"Friendly INFANTRY units (excluding CHARACTER units) ranged attacks have [Lethal Hits] if they remained stationary this turn.")
  ]};
  const match={found:[unit("One",["Infantry"]),unit("Two",["Infantry","Character"]),unit("Three",["Infantry"],{ally:"Other"})]};
  const run=context=>audit({game:"40k",rules,match,names:"Focus",context});
  const r=run({mode:"ranged",stationary:true});
  assert.ok(r.groups[0].mods.lethal);
  assert.deepEqual(r.rows[0].blocked,["Two"]);
  assert.deepEqual(r.rows[0].unresolved,["Three"]);
  assert.deepEqual(run({mode:"ranged"}).rows[0].conditional,["One"]);
  assert.equal(run({mode:"melee",stationary:true}).groups[0].mods.lethal,undefined);
});
test("bare recipient phrases are unknown, explicit keywords survive and additional conditions stay open",()=>{
  const [a]=orks.stratagems;
  const run=(target,inline=false)=>{
    const ability=inline?{...a,text:a.text.replace("That MEGANOBZ/NOBZ unit.",target)}:{...a,target};
    const rules={...orks,stratagems:[ability]};
    const match={found:[...orkMatch.found,unit("Sky",["Aircraft"])]};
    const result=check({...fight,cp:1,phase:"Fight",selected:[a.name],groupId:"G1"},{rules,match});
    assert.ok(result.groups.every(g=>!g.mods.rerollHits));
    return result.rows.find(x=>x.kind==="stratagem");
  };
  for(const target of ["One unit.","One of your units.","A friendly unit.","That unit.","This model.",
    "One unit within 6 inches.","One enemy unit.","Up to two friendly units.","One Battle-shocked unit."]){
    for(const inline of [true,false]){
      const row=run(target,inline);
      assert.equal(row.blocked.length,0,target);
      assert.equal(row.unresolved.length,row.details.length,target);
    }
  }
  assert.deepEqual(run("Aircraft unit.").conditional,["Sky"]);
  for(const inline of [true,false]){
    const row=run("One of your MEGANOBZ/NOBZ units that is within 6 inches.",inline);
    assert.deepEqual(row.conditional,["Nazdreg + Meganobz"]);
    assert.match(row.details[0].reason,/additional target restrictions/);
    assert.ok(row.blocked.includes("Boyz"));
  }
});
test("conditional attack bonuses require the right target, scope, mode and movement",()=>{
  const rules={game:"40k",faction:"Orks",detachments:[{name:"Practice",dp:"1 DP",abilities:[
    {name:"Hold",text:"Friendly ORKS INFANTRY units ranged attacks have [Lethal Hits: Character/Monster/Vehicle] if they remained stationary this turn."},
    {name:"Hunt",text:"Each time a model in a friendly ORKS INFANTRY unit makes a ranged attack that targets an enemy Monster unit, add 1 to the wound roll if the target is within half range."},
    {name:"Sprint",text:"Each time a model in a friendly BOYZ unit makes a melee attack, you can re-roll a wound roll of 1 if that unit charged this turn."},
    {name:"Roar",text:"Friendly BOYZ units melee attacks have [Devastating Wounds: non-vehicle] if that unit is Riled Up."}
  ]}]};
  const run=ctx=>check(ctx,{rules,names:"Practice"});
  const ctx={mode:"ranged",stationary:true,halfRange:true,targetKeywords:["Monster"]};
  assert.deepEqual(run(ctx).groups[1].mods,{lethal:true,wound:1});
  assert.deepEqual(run({...ctx,stationary:false}).groups[1].mods,{wound:1});
  assert.deepEqual(run({...ctx,targetKeywords:["Vehicle"]}).groups[1].mods,{lethal:true});
  assert.deepEqual(run({...ctx,targetKeywords:null}).groups[1].mods,{});
  assert.deepEqual(run({...ctx,halfRange:null}).groups[1].mods,{lethal:true});
  const conflict=run({...ctx,advanced:true});
  assert.deepEqual(conflict.groups[1].mods,{});
  assert.match(conflict.issues.join(" "),/Movement phase/);
  assert.deepEqual(run({...fight,riled:true}).groups[1].mods,{rerollWounds:"ones",dev:true});
  assert.deepEqual(run({...fight,riled:true,targetKeywords:["Vehicles"]}).groups[1].mods,{rerollWounds:"ones"});
  assert.deepEqual(run({...fight,riled:true}).groups[2].mods,{});
});
test("keyword exclusions, unverified supplements and added limitations never turn into silent bonuses",()=>{
  const resolve=(d,keywords=[])=>check({...fight,mode:"ranged",matrix:true},{
    names:d.name,match:{found:[unit("Boyz",keywords)]},rules:{...orks,detachments:[d]}}).groups[0].mods;
  assert.deepEqual(resolve(det("Gate",1,"Friendly Boyz units (excluding Character units) ranged attacks have [Lethal Hits].")),{});
  assert.deepEqual(resolve({...det("Unknown",1,"Friendly Boyz units ranged attacks have [Lethal Hits]."),source:"summary"}),{});
  assert.deepEqual(resolve(det("Gate",1,"Friendly Boyz units ranged attacks have [Lethal Hits: non-contraption].")),{});
  assert.deepEqual(resolve(det("Canoptek Court",1,"Friendly CRYPTEK or CANOPTEK units re-roll hit rolls of 1. Wholly within the Power Matrix, re-roll hit rolls instead. This benefit requires the first battle round."),["Cryptek"]),{});
  const d=det("Awakened Dynasty",3,"While a Necrons Character model is leading this unit, +1 to hit rolls.");
  const match={found:[unit("Plasmancer",["Character"],leader),unit("Immortals",["Infantry"],body)]};
  const r=audit({game:"40k",rules:{faction:"Necrons",detachments:[d]},names:d.name,match});
  assert.deepEqual(r.groups[0].ledMods,{hit:1});
});
test("phase and card wording, dimensions of costs, repeated names and bearer restrictions",()=>{
  const a=orks.stratagems[0],ctx={...fight,cp:"1 CP",phase:"Fight",selected:[a.name],groupId:"G1"};
  const pay=x=>check(ctx,{rules:{...orks,stratagems:[{...a,...x}]}});
  assert.equal(pay({detachment:"",type:"Bully Boyz Stratagem"}).groups[0].mods.rerollHits,"ones");
  for(const x of [{cp:"1 DP"},{when:"At the start of the Fight phase."},{when:"Your opponent’s Fight phase."},
    {text:a.text+" RESTRICTIONS: Once per battle."},{text:a.text.replace("Re-roll","Do not re-roll")},
    {phase:"Shooting phase"}, {text:a.text.replace("NOBZ unit","NOBZ model")}]){
    assert.equal(pay(x).groups[0].mods.rerollHits,undefined,JSON.stringify(x));
  }
  const named=check({},{names:"Bully Boyz + bully boyz"});
  assert.equal(named.dp,1);
  assert.match(named.issues.join(" "),/Repeated detachment/);
  const rules={...orks,detachments:[det("Test","3 CP","Unclear.")],
    enhancements:[{name:"Rank",detachment:"Test",text:"Orks model only.",cost:"10 DP"}]};
  const out=check({},{rules,names:"Test",match:{found:[unit("Boyz",["Infantry"],{enh:"Rank"})]}});
  assert.equal(out.dp,null);assert.equal(out.enhCost,null);
  assert.match(out.issues.join(" "),/non-Character/);
});
test("packaged Reminders index filters turn and step and never supplies combat grants",()=>{
  const {timingCheck}=require("../../web/detachment_audit.js"),timings=require("../../web/timings_40k.json");
  const r=check(),old=JSON.stringify(r);
  const find=c=>timingCheck(r,"Orks",timings,c).entries.find(x=>x.name==="Armed to Da Teef");
  assert.deepEqual(find({}).recipients,["Nazdreg + Meganobz"]);
  assert.ok(find({phase:"Shooting",turn:"Your turn"}).matches.length);
  assert.deepEqual(find({phase:"Shooting",turn:"Opponent's turn"}).matches,[]);
  assert.ok(find({phase:"Fight",turn:"Opponent's turn",step:"during"}).matches.length);
  assert.deepEqual(find({phase:"Fight",turn:"Opponent's turn",step:"start"}).matches,[]);
  assert.equal(JSON.stringify(r),old);
  assert.equal(timingCheck(r,"Elsewhere",timings),null);
  const rule={name:"Solar Pulse",detachment:"Canoptek Court",text:"Check the target."};
  const n=audit({game:"40k",names:"Canoptek Court",match:{found:[unit("Wraiths",["Canoptek"])]},
    rules:{faction:"Necrons",detachments:[det("Canoptek Court",2,"")],stratagems:[rule]}});
  const windows=timingCheck(n,"Necrons",timings,{phase:"Shooting",turn:"Your turn",step:"start"});
  assert.equal(windows.entries[0].recipients,null);
  assert.equal(windows.entries[0].matches.length,1);
});
test("AoS formation access uses actual keywords rather than the unit name",()=>{
  const {rulesA}=require("./fixtures/aos_roster.js");
  const report=audit({game:"aos",rules:rulesA,names:"Night Riders",match:{found:[unit("Vampire",["HERO"])]},
    context:{charged:true,mode:"melee"}});
  assert.deepEqual(report.rows[0].blocked,["Vampire"]);
});
