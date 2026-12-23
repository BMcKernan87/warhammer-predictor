// Synthetic checks against the actual parser, comparison, profile and dice modules.
// node --test tests/js/whatif_groups.test.js
const {test} = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), vm = require("node:vm"), path = require("node:path");
const web = name => fs.readFileSync(path.resolve(__dirname,"../../web",name),"utf8");
const html = web("index.html"), lp = require("../../web/listparse.js");
const AB = require("../../web/army_breakdown.js"), AP = require("../../web/army_profile.js");
const C = require("../../web/calc.js"), R = require("../../web/rules_in_play.js");
const X = require("./fixtures/ab_roster.js");
const run = (src, env) => vm.runInNewContext(src, env);
function context() {
  const env = {WHArmyRules:require("../../web/army_rules.js"), GAME:"40k", WHArmyBreakdown:AB, WHRulesInPlay:R, urLoadout:X.loadout,
    pct:p=>Math.round(p*100)+"%", esc:x=>String(x).replaceAll("<","&lt;"),
    RS:{a:{detachments:[{name:"Original",dp:3},{name:"Court",dp:2},{name:"Hand",dp:1}],
        enhancements:[{name:"Tools",text:"Gunline unit only. Test.",cost:15,detachment:"Hand"}]}},
    state:()=>({da:"Original",la:"Before",lb:"Opponent",fb:"Defender"}),
    MATCH:{a:X.A,b:X.B}};
  run(web("whatif.js"),env);
  return env;
}
test("40K example has no duplicated bodyguards and preserves twin killsaws",()=>{
  const ex = run(html.slice(html.indexOf("const EXAMPLES ="), html.indexOf("async function applyExample"))+'; EXAMPLES["40k"]',{});
  const army=(list,names)=>lp.parse({faction:"Sample",detachments:[],units:names.split("|").map(n=>X.unit(n))},list,"40k");
  const a=army(ex.la,"Ghazghkull Thraka|Nazdreg|Warboss|Big Mek with Shokk Attack Gun|Boyz|Gretchin|Nobz|Meganobz|Tankbustas|Stormboyz|Deffkoptas|Trukk|Battlewagon");
  const b=army(ex.lb,"C'tan Shard of the Nightbringer|C'tan Shard of the Void Dragon|Nekrosor Ammentar|Imotekh the Stormlord|Plasmancer|Skorpekh Lord|Technomancer|Hexmark Destroyer|Immortals|Canoptek Wraiths|Skorpekh Destroyers|Ophydian Destroyers|Canoptek Reanimator|Lokhust Heavy Destroyer");
  assert.deepEqual(a.missed,[]);assert.deepEqual(b.missed,[]);
  assert.equal(a.found.length,17);assert.equal(b.found.length,15);
  assert.equal(R.groups(a).length,14); assert.equal(R.groups(b).length,11);
  const boss = R.groups(a).find(g=>g.name.includes("Warboss"));
  assert.equal(boss.bodyguard.models,20,"the demo explicitly pins its Warboss to the 20 Boyz");
  assert.equal(a.found.some(e=>e.leadChoices),false);
  const g = R.groups(a).find(g=>g.name.includes("Nazdreg"));
  assert.equal(g.bodyguard.models,3);assert.deepEqual(g.bodyguard.wargear,["3x Twin Killsaws"]);
  assert.equal(R.groups(b).find(g=>g.name.includes("Immortals")).characters.length,2);
});
test("leader-first text and both group prices survive attachment order",()=>{
  const e=context(), m={found:[X.A.found[1],X.A.found[0]]};
  const facts=AP.factsBlock(AP.compute(m,{loadout:X.loadout}),"Example");
  assert.match(facts,/Leader leading Gunline/);assert.doesNotMatch(facts,/Leader leading Leader/);
  const [unit]=e.wiPackageFacts(m,X.A);
  assert.match(unit.label,/Leader \+ 5 Gunline \(180 pts, 14 wounds\)/);
  assert.match(unit.attacks.join(" "),/Gunline \+ Leader .*\/14 wounds, .* wipe/);
  const five={found:m.found.map(x=>x.role==="bodyguard"?{...x,pts:200}:x)};
  assert.match(e.wiPackageFacts(five,X.B)[0].label,/280 pts/);
});
test("same units with changed detachments use variant DP and matched upgrade",()=>{
  const e=context();
  run(web("unitreview.js"),e);e.norm=x=>x.toLowerCase();
  run(html.slice(html.indexOf("const BATTLE_SIZES ="),html.indexOf("function listCheckHtml")),e);
  const m={found:[{unit:X.gunline,models:5,pts:115,enh:"Tools"}],dets:["Court","Hand"]};
  e.MATCH.a=m;
  const c=e.wiContext("a",true,"New");
  assert.equal(c.check.dp,3); assert.equal(c.check.tot,115);
  assert.equal(c.check.issues.length,0);assert.match(c.check.notes.join(" "),/Pasted prices/);
  assert.match(e.wiContextText(c),/Court \+ Hand/);
  assert.match(e.wiContextText(c),/Gunline — Tools/);
  assert.match(e.wiFormation({...m,dets:[]},"a",true).label,/Original .*inherited/);
  assert.match(e.wiChange({add:[],rem:[]}),/detachments/);
  assert.match(e.wiContextHtml({context:c},{context:c}),/Court \+ Hand/);
});
test("profile estimates separate mean from wipe, flag mixed targets, skip protected characters",()=>{
  const e=context(), t={target:"Bodyguard",best:[{by:"Gunline",share:.83,pDestroy:.113}]};
  const rows=e.wiProfiles([{...t,attachedRole:"bodyguard"},{...t,attachedRole:"support"},{...t,attachedRole:"leader"}],"target");
  assert.equal(rows.length,1);assert.match(rows[0].target,/bodyguard only/);
  assert.match(e.wiResult(rows[0]),/83% expected wounds removed .*11.3% profile wipe/);
  assert.doesNotMatch(e.wiResult({...rows[0],warning:"mixed"}),/11.3%/);
  assert.equal(e.wiOdds(.00002),"<0.1%");assert.equal(e.wiOdds(null),"unknown");
});
test("unit-wide Stealth passes through the breakdown and current short AP wording works",()=>{
  const tech={...X.A.found[1],enhRule:{name:"Casket",text:"NECRONS model only. While the bearer is leading a unit, models in that unit have the Stealth ability."}};
  const m={found:[tech,X.A.found[0]]};
  assert.equal(AB.unitFacts(m,{loadout:X.loadout})[0].defence.target.def.stealth,true);
  assert.equal(AB.unitFacts(X.A,{loadout:X.loadout})[0].defence.target.def.stealth,false);
  const def=C.parseTarget(X.unit("Meganobz",{ab:[{name:"Arrogant Invulnerability",text:"Attacks that target this unit have -1 AP."}]}),"40k").def;
  assert.equal(def.apWorseMelee,1);assert.equal(def.apWorseRanged,1);
});
test("after a swap a reused group id cannot reuse the old attack",()=>{
  const opts={loadout:X.loadout,cache:new Map(),deck:JSON.parse(web("missions_40k.json"))};
  const setup={ma:"Take and Hold",mb:"Take and Hold",lay:"",ft:""};
  const {after}=AB.swapImpact(setup,X.A,X.B,"A",{remove:[2],add:[{unit:X.wagon,models:1}]},opts);
  assert.equal(after.A.output[1].name,"Battlewagon");
  assert.equal(after.A.output[1].vs[0].best,0);
});
test("the board recognises a whole-unit grant without counting Support twice",()=>{
  const e=context();run(web("board.js"),e);
  const leader={...X.A.found[1],role:"support",unit:X.unit("Carrier",{ab:[{name:"Grant",text:"This unit has Deep Strike."}]})};
  e.MATCH.a={found:[leader,X.A.found[0]]};
  const board=e.boardFacts({lay:run("Object.keys(DEPLOY40K)[0]",e)});
  assert.equal(board.a.length,1);assert.equal(board.a[0].dsCharge,10/36);
});
test("single volley works when optional comparison settings are omitted",()=>{
  const [a]=AB.unitFacts(X.A,{loadout:X.loadout});
  const [b]=AB.unitFacts(X.B,{loadout:X.loadout});
  const ordinary=AB.volleyDamage(a,a.members,b.defence);
  const detailed=AB.volleyDamage(a,a.members,b.defence,{collectOdds:true});
  assert.ok(ordinary.best>0);
  assert.equal(ordinary.best,detailed.best);
  assert.equal(ordinary.rangedWipe,undefined);
  assert.ok(Number.isFinite(detailed.rangedWipe));
});
