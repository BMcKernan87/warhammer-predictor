// How Pip coaches (coaching.js) and the December 2026 reported changes (balance_notes.js). Run: node tests/js/coaching.test.js
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const C=require("../../web/coaching.js"),B=require("../../web/balance_notes.js");
const deck=JSON.parse(fs.readFileSync(path.join(__dirname,"../../web/missions_40k.json"),"utf8"));

// five principles, phrased as general advice and never attributed to a person
assert.deepEqual(C.PRINCIPLES.map(p=>p.area),["Intent","Macro","Tempo","Micro","Preparation"]);
assert.equal(C.frameworkLines().length,5);
assert.ok(C.frameworkLines().every(l=>/^- \[\w+\] /.test(l)));
for(const t of [C.SOURCE,...C.PRINCIPLES.map(p=>p.principle),C.PACE_SPEC,C.PREP_SPEC,C.CHECKLIST_SPEC])
  assert.ok(!/know thy enemy|art of war|\bI\b|\bmy\b/i.test(t),"no attribution or first person: "+t.slice(0,60));
assert.match(C.PACE_SPEC,/course correction/);assert.match(C.PACE_SPEC,/proactive, reactive or mixed/);
assert.match(C.CHECKLIST_SPEC,/micro checks/);

// plan checks: archetype, course correction, every unit given a job, archetype against the measured profile
const P={units:[{name:"Intercessor Squad"},{name:"Captain + Terminator Squad"},{name:"Gladiator Lancer"}],totals:{units:3},rangedShare:0.8,
  reach:{fast:[],reserves:[],prePlaced:[]},board:{actionDoers:["Intercessor Squad"]}};
const good={identity:{archetype:"reactive",tempo:"hold until round 3",engine:[{unit:"Intercessor Squad",job:"score"},{unit:"Terminator Squad",job:"anvil"},{unit:"Gladiator Lancer",job:"kill armour"}]},if_behind:"If no armour is dead by round 2, commit the Terminators."};
assert.deepEqual(C.checkPlan(good,P),[]);
const bad=C.checkPlan({identity:{archetype:"proactive",engine:[{unit:"Gladiator Lancer",job:"kill armour"}]}},P);
assert.deepEqual(bad.map(f=>f.kind),["tempo","intent","lean"]);
assert.match(bad[1].text,/Intercessor Squad, Captain \+ Terminator Squad/);
assert.match(bad[2].fact,/Shooting supplies 80%/);
assert.equal(C.checkPlan({identity:{archetype:"aggro"},if_behind:"x"},null)[0].kind,"archetype");
assert.equal(C.checkPlan({identity:{},if_behind:"x"},null)[0].text,"No archetype given.");
assert.equal(C.checkPlan({identity:{archetype:"reactive"},if_behind:"x"},{...P,rangedShare:0.2})[0].kind,"lean","a reactive call on a melee list is questioned");

// mission fit from our own mission summary: action primaries per Force Disposition
assert.deepEqual(C.actionDemand(deck,"Priority Assets").withActions,["Vital Link","Extract Relic","Vanguard Operation","Sabotage"]);
assert.equal(C.actionDemand(deck,"Take and Hold").withActions.length,0);
assert.equal(C.actionDemand(deck,"Nonsense"),null);
const small=C.intentCheck(P,deck,"Priority Assets");
assert.equal(small.flag,true);assert.match(small.text,/4 of its 5 possible primaries use actions/);assert.match(small.text,/10 units or fewer/);
assert.equal(C.intentCheck({...P,totals:{units:14}},deck,"Priority Assets").flag,false);
assert.equal(C.intentCheck(P,deck,"Take and Hold").flag,false);
assert.equal(C.intentCheck(P,deck,""),null);
const h=C.checksHtml(bad,small);assert.match(h,/Coaching check: 3 points/);assert.match(h,/Mission fit/);
assert.match(C.checksHtml([],null),/all given/);
assert.match(C.archetypeHtml({archetype:"Mixed",tempo:"half-push"}),/Archetype:<\/b> Mixed · <b>Tempo:<\/b> half-push/);
assert.equal(C.archetypeHtml({}),"");

// reported December changes: per faction, chapters inherit the Space Marine notes, no points values, tagged Unverified
assert.ok(B.forFaction("Necrons").some(n=>/Reanimation Protocols now happen in the Command phase/.test(n.text)));
assert.ok(B.forFaction("Blood Angels").some(n=>n.faction==="Space Marines"),"chapters get the general Space Marine notes");
assert.ok(B.forFaction("Iron Hands").some(n=>/Medusa's Wrath/.test(n.text)),"codex chapters map to Space Marines");
assert.ok(B.forFaction("Tau Empire").length>0);
assert.deepEqual(B.forFaction("Squats of Nowhere"),[]);
for(const [f,notes] of Object.entries(B.FACTIONS))for(const t of notes)
  assert.ok(!/\b\d+\s*(?:pts|points)\b|\bpoints?\s+(?:up|down)\s+\d/i.test(t),"no points values: "+f+": "+t);
const block=B.promptBlock("Orks","Necrons");
assert.match(block,/REPORTED CHANGES/);assert.match(block,/\[Unverified\]/);assert.match(block,/never state a points value/);
assert.match(block,/Orks:\n- Grot Shields/);assert.match(block,/Necrons:\n/);assert.match(block,/Strategic Commander/);
assert.match(B.promptBlock("Squats of Nowhere"),/nothing reported for this faction/);
const bh=B.html("Orks","Iron Hands");assert.match(bh,/December update: reported changes/);assert.match(bh,/\(all Space Marines\)/);assert.match(bh,/t-unverified/);
assert.equal(B.html("",""),"");
for(const t of [B.SOURCE,...B.CORE,...Object.values(B.FACTIONS).flat()])assert.ok(!/know thy enemy/i.test(t));
console.log("coaching principles, plan checks, mission fit and reported December changes: all checks passed");
