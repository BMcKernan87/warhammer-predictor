// AoS coaching parity: Mission fit from the battle tactic cards (web/coaching.js) and the AoS framework lines
// Pip gets (web/index.html frameworkText). Uses the committed missions_aos.json summary; no rules bundle.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const C=require("../../web/coaching.js"),deck=require("../../web/missions_aos.json");
const P=n=>({units:Array.from({length:n},(_,i)=>({name:"U"+i})),reach:{fast:["U0"],fly:[],reserves:["U1"]}});
// Siege of Ashes: Form a Wall (2 units), Outpost Resupply (one that didn't move + another that charged), Repel the Attackers (3 units)
{
  const D=C.aosTacticDemand(deck,["Siege of Ashes"]);assert.equal(D.tactics.length,3);
  assert.deepEqual(D.tactics.map(t=>t.units),[2,2,3]);assert.deepEqual(D.tactics.map(t=>t.control),[false,true,false]);
  const small=C.aosIntentCheck(P(6),deck,["Siege of Ashes","Blazing Onslaught"]);
  assert.equal(small.tactics,6);assert.equal(small.multi,3);assert.equal(small.maxUnits,3);assert.equal(small.kill,2);assert.equal(small.flag,true);
  assert.match(small.text,/This list has 6 units, 1 with Move 10"\+, 0 with FLY and 1 that can set up from reserve\./);
  assert.equal(C.aosIntentCheck(P(12),deck,["Siege of Ashes","Blazing Onslaught"]).flag,false,"a 12-unit army is not flagged");
  assert.equal(C.aosIntentCheck(P(6),deck,[]),null,"no cards, no check");
  assert.match(C.checksHtml([],small),/Mission fit/);
}
// every battle tactic card in the summary can be read
for(const c of Object.keys(deck.battle_tactics))assert.ok(C.aosTacticDemand(deck,[c]).tactics.length===3,c);
// Pip's AoS framework: priority roll, CP and battle tactics lines
{
  const html=fs.readFileSync(path.join(__dirname,"../../web/index.html"),"utf8");
  const i=html.indexOf('if (GAME === "aos") existing.push('),block=html.slice(i,html.indexOf(");",i));
  for(const k of ["[Priority]","double turn","[Underdog and CP]","4 CP","[Battle tactics]"])assert.ok(block.includes(k),k);
  assert.match(html,/C\.aosIntentCheck\(P, typeof deck === "function"/);
}
console.log("aos_coaching ok");
