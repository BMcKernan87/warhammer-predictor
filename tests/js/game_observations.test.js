// Synthetic replay evidence. This tests disclosure and reconstruction, not rules.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const M = require("../../web/game_map.js");
const V = require("../../web/game_map_view.js");

function fixture(game = "40k") {
  const aos = game === "aos";
  const unit = aos ? "Blood Knights" : "Immortals";
  const events = [
    {kind:"deploy", eventId:"start", round:0, phase:"Deployment"},
    {kind:"event", eventId:"e1", round:1, phase:"Movement", side:"A", unit, event:"moves", spatial:{unitId:"u"}},
    {kind:"event", eventId:"e2", round:1, phase:aos ? "Combat" : "Fight", side:"A", unit, event:"fights", spatial:{unitId:"u"}},
    {kind:"event", eventId:"e3", round:2, phase:aos ? "Hero" : "Command", side:"A", unit, event:"holds position", spatial:{unitId:"u"}}
  ];
  const g = {game, source_hash:"hash", armies:{
    A:{faction:aos ? "Soulblight Gravelords" : "Necrons"},
    B:{faction:aos ? "Orruk Warclans" : "Orks"}},
    spatial:{version:2, width:60, height:44, evidence:"Synthetic board",
      units:[{id:"u", name:unit, side:"A", pos:[5,5], evidence:"Initial unit placement"}],
      objectives:[{id:"c", name:"Centre", pos:[30,22], evidence:"Initial objective placement"}],
      observations:[]}};
  return {g, events, at:i => M.frame(g,events,i)};
}
const observation = (id, kind, value, patch = {}) => ({
  id, subjectId:kind === "control" || kind === "objective-position" ? "c" : "u", kind, value,
  occurredAtEventId:"e1", availableAtEventId:"e1", sourceRef:"01:06", sourceHash:"hash",
  provenance:"source-observation", precision:Array.isArray(value) ? "point" : "unknown", evidence:"Proof " + id, ...patch
});
const doc = f => new JSDOM(V.render(f, {focus:"u"})).window.document;

test("legacy status and control never become position evidence, including after destruction", () => {
  const {g,events,at} = fixture();
  g.spatial.version = 1;
  delete g.spatial.observations;
  events[1].event = "holds";
  events[1].spatial = {unitId:"u", status:"active", statusEvidence:"Unit still active",
    objectiveId:"c", owner:"A", controlEvidence:"A took Centre"};
  events[2].spatial = {unitId:"u", status:"destroyed", evidence:"Unit destroyed"};
  const f = at(1), u = f.units[0], o = f.objectives[0];
  assert.equal(u.observedAt, 0);
  assert.equal(u.positionObservation.evidence, "Initial unit placement");
  assert.equal(u.statusObservation.evidence, "Unit still active");
  assert.equal(u.statusObservation.occurredAtEventId, "e1");
  assert.equal(o.positionObservation.evidence, "Initial objective placement");
  assert.equal(o.controlObservation.evidence, "A took Centre");
  assert.equal(o.controlObservation.occurredAt, 1);
  assert.equal(o.observedAt, 0);
  const d = doc(f);
  assert.match(d.querySelector(".pip-gmap-detail").textContent, /Last observed at step 1.*1 step ago/);
  assert.match(d.querySelector(".pip-gmap-objectives").textContent, /Initial objective placement.*A took Centre/);
  const dead = at(2);
  assert.equal(dead.units[0].pos, null);
  assert.equal(dead.units[0].observedAt, null);
  assert.equal(dead.units[0].positionObservation.occurredAt, 0);
  assert.match(doc(dead).querySelector(".pip-gmap-detail").textContent, /Last seen.*previous location only.*Initial unit placement.*Unit destroyed/);
});

test("v2 occurrence, availability, source and import times are independent in both systems", () => {
  for (const game of ["40k","aos"]) {
    const {g,events,at} = fixture(game);
    g.extracted = "2030-01-01";
    const later = {availableAtEventId:"e2", sourceRef:"LATER REFERENCE"};
    g.spatial.observations = [
      observation("LATER-location", "position", [18,14], later),
      observation("LATER-health", "health", {modelsLost:2, modelsRemaining:3, allocatedDamage:1, healthRemaining:7}, later),
      observation("LATER-control", "control", "B", later),
      observation("LATER-status", "status", "active", later),
      observation("LATER-objective", "objective-position", [26,18], later)
    ];
    const before = structuredClone({g,events});
    assert.doesNotMatch(JSON.stringify(at(1)) + V.render(at(1)), /LATER|2030/);
    assert.equal(at(1).units[0].pos, null, "An unsupported move clears the initial placement");
    const visible = at(2), u = visible.units[0];
    assert.deepEqual(u.pos, [18,14]);
    assert.equal(u.positionObservation.occurredAt, 1);
    assert.equal(u.positionObservation.availableAt, 2);
    assert.equal(u.statusObservation.evidence, "Proof LATER-status");
    assert.equal(visible.objectives[0].owner, "B");
    assert.deepEqual(visible.objectives[0].pos, [26,18]);
    assert.equal(u.healthObservation.value.modelsRemaining, 3);
    assert.equal(u.healthObservation.value.allocatedDamage, 1);
    const detail = doc(visible).querySelector(".pip-gmap-detail").textContent;
    assert.match(detail, /step 2 · disclosed at step 3 · LATER REFERENCE/);
    assert.match(detail, /Models lost 2 · Models remaining 3 · Allocated damage 1 · Health remaining 7/);
    assert.deepEqual({g,events}, before);
    assert.deepEqual(at(2), visible);
    assert.doesNotMatch(JSON.stringify(at(1)), /LATER/);
    events[2].event = "moves";
    events[2].spatial = {unitId:"u", to:[32,32], evidence:"New movement"};
    assert.deepEqual(at(2).units[0].pos, [32,32], "A retrospective reference must not displace a newer observation");
  }
});

test("a correction replaces the endpoint only at its step and invalidates inconsistent paths", () => {
  const {g,events,at} = fixture();
  events[1].spatial = {unitId:"u", path:[[5,5],[20,20]], to:[20,20], evidence:"Source route"};
  g.spatial.observations = [observation("edit","position",[21,22], {provenance:"user-estimate", evidence:"Estimate <img src=x>"}),
    observation("loss","health",{modelsLost:5})];
  assert.deepEqual(at(0).units[0].pos,[5,5]);
  const f = at(1), d = doc(f);
  assert.deepEqual(f.action.to,[21,22]);
  assert.deepEqual(f.action.path,[]);
  assert.match(d.querySelector(".pip-gmap-detail").textContent,/Estimated location/);
  assert.match(d.querySelector("figcaption").textContent,/estimated endpoint/);
  assert.match(d.querySelector("[data-game-map-unit].pip-gmap-token").getAttribute("aria-label"),/Estimated location/);
  assert.equal(d.querySelector("img"), null);
  assert.equal(f.units[0].status,"active", "Model losses alone do not establish destruction");
  assert.deepEqual(at(2).units[0].pos,[21,22]);
  g.spatial.observations.push(observation("unknown","position",null,{occurredAtEventId:"e2", availableAtEventId:"e2"}));
  assert.equal(at(2).units[0].pos,null);
  assert.equal(at(2).units[0].status,"active");
  assert.deepEqual(at(1).units[0].pos,[21,22]);
});

test("an explicit return is necessary to restore active status, and it does not revive a stale position", () => {
  const {g,at} = fixture("aos");
  g.spatial.observations = [
    observation("dead","status","destroyed"),
    observation("loc","position","left",{precision:"region"}),
    observation("back","status","active",{occurredAtEventId:"e2", availableAtEventId:"e2"})
  ];
  assert.equal(at(1).units[0].region,null);
  assert.equal(at(1).units[0].status,"destroyed");
  assert.equal(at(2).units[0].status,"active");
  assert.equal(at(2).units[0].region,null);
  g.spatial.observations.push(observation("here","position","right",{precision:"region", occurredAtEventId:"e2", availableAtEventId:"e2"}));
  assert.equal(at(2).units[0].region,"right");
});

test("invalid observations, duplicate IDs and unsupported versions fail closed", () => {
  const {g,at} = fixture();
  const o = observation("sample","position",[1,1]);
  assert.equal(M.validObservation(o,g.spatial),true);
  const invalid = [{value:[61,1]},{value:[NaN,1]}, {value:["1",2]}, {value:"north", precision:"region"},
    {precision:"unknown"}, {kind:"missing"}, {subjectId:"ab c"}, {sourceHash:""}, {sourceRef:""}, {evidence:"   "},
    {provenance:"measured"}, {occurredAtEventId:null}, {availableAtEventId:undefined}];
  for (const patch of invalid) assert.equal(M.validObservation({...o,...patch},g.spatial), false, JSON.stringify(patch));
  for (const value of [{modelsLost:1.5}, {}, {allocatedDamage:-1}, {modelsRemaining:"3"}, {damage:7}, null])
    assert.equal(M.validObservation(observation("h","health",value),g.spatial),false);
  for (const rows of [[o,o], [{...o,sourceHash:"wrong"}], [{...o,subjectId:"missing"}], [{...o,availableAtEventId:"start"}]]) {
    g.spatial.observations = rows;
    assert.equal(at(1).units[0].pos, null);
    assert.ok(at(1).warnings.length);
  }
  g.spatial.version = 3;
  assert.equal(at(0).mode,"schematic");
  assert.equal(at(0).units.length,0);
});

test("legacy identity survives unrelated insertions and ambiguous objectives do not acquire control", () => {
  const {g,events,at} = fixture();
  delete g.spatial;
  g.armies.A.list = ["Immortals","Wraiths","Wraiths"];
  events[1].spatial = {};
  events[1].objective = "Central marker";
  const first = at(1);
  assert.equal(new Set(first.units.map(u => u.id)).size,3);
  g.armies.A.list.unshift("Flayed Ones");
  events.splice(1,0,{kind:"event", eventId:"other", phase:"Movement", round:1, event:"holds", objective:"Different marker"});
  const next = at(2);
  assert.deepEqual(first.units.map(u => u.id), next.units.slice(1).map(u => u.id));
  assert.equal(first.objectives[0].id,next.objectives[1].id);
  g.spatial = {version:2, observations:[], objectives:[{name:"Central marker",id:"a"},{name:"Central marker",id:"b"}]};
  events[2].spatial = {owner:"A", evidence:"One marker held"};
  assert.deepEqual(at(2).objectives.map(o => o.owner), ["unknown","unknown","unknown"]);
});

test("simulation and template provenance are visible, and template markers have no inferred control", () => {
  const {g,events,at} = fixture();
  g.spatial.provenance = "simulation";
  Object.assign(g.spatial.objectives[0],{template:true, owner:"A"});
  events[1].spatial = {objectiveId:"c", owner:"A", evidence:"Synthetic action"};
  const initial = at(0), d = doc(initial);
  assert.match(d.querySelector(".pip-gmap-heading").textContent,/Simulation/);
  assert.doesNotMatch(d.querySelector(".pip-gmap-heading").textContent,/Deployment · Deployment/);
  assert.match(d.querySelector(".pip-gmap-detail").textContent,/Simulated location/);
  assert.match(d.querySelector(".pip-gmap-objectives").textContent,/Template assumption/);
  assert.equal(at(1).objectives[0].owner,"unknown");
});

test("simulation text cannot override resolved board observations", () => {
  const {g,events,at} = fixture();
  g.simulation = true;
  events[1].event = "moves onto the centre objective";
  assert.deepEqual(at(1).units[0].pos,[5,5]);
  assert.equal(at(1).units[0].region,null);
  assert.equal(at(1).units[0].positionObservation.provenance,"simulation");
  events[2].spatial = {unitId:"u", to:[12,10], evidence:"Resolved simulation movement"};
  assert.equal(at(2).action.kind,"move");
  assert.deepEqual(at(2).action.to,[12,10]);
});

test("a summary cannot repeat a known loss after a same-round return, but a later round can report another loss", () => {
  const {g,events,at} = fixture("aos");
  g.destroyed = [{round:1, side:"A", unitId:"u", unit:"Blood Knights"}];
  g.spatial.observations = [
    observation("removed","status","destroyed"),
    observation("restored","status","active",{occurredAtEventId:"e2", availableAtEventId:"e2"})
  ];
  assert.equal(at(1).units[0].status,"destroyed");
  assert.equal(at(2).units[0].status,"active");
  assert.equal(at(3).units[0].status,"active");
  g.destroyed.push({...g.destroyed[0],round:2});
  assert.equal(at(3).units[0].status,"destroyed");
  g.spatial.observations.push(observation("correct","status","active",{occurredAtEventId:"e3", availableAtEventId:"e3",
    provenance:"user-observation"}));
  assert.equal(at(3).units[0].status,"active");
  assert.match(at(3).warnings.join(" "),/status correction/);
});

test("an estimated owner is labelled in the objective list and SVG title", () => {
  const {g,at} = fixture();
  g.spatial.observations = [observation("ownership","control","A",{provenance:"user-estimate"})];
  const d = doc(at(1));
  for (const selector of [".pip-gmap-objective title",".pip-gmap-objectives"]) {
    assert.match(d.querySelector(selector).textContent,/Estimated control for Necrons/);
  }
});
