// Synthetic recorded-game observations, not rules fixtures or reconstructed
// real battles. The map must preserve missing information and the time cutoff.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const M = require("../../web/game_map.js");
const S = require("../../web/game_stepper.js");

function record(system = "40k") {
  const aos = system === "aos";
  return {
    game: system,
    armies: {
      A: {faction: aos ? "Soulblight Gravelords" : "Necrons", list: aos ? ["5 Blood Knights", "10 Dire Wolves"] : ["10 Immortals", "6 Canoptek Wraiths"]},
      B: {faction: aos ? "Orruks" : "Orks", list: aos ? ["5 Brutes", "3 Gore-gruntas"] : ["20 Boyz", "3 Meganobz"]}
    },
    spatial: {
      version: 1, width: 60, height: 44, evidence: "Synthetic table: 60 by 44 inches, origin upper left.",
      units: [
        {id: "A1", side: "A", name: aos ? "Blood Knights" : "Immortals", pos: [10, 10], evidence: "Synthetic deployment at (10, 10)."},
        {id: "A2", side: "A", name: aos ? "Dire Wolves" : "Canoptek Wraiths", pos: [8, 12], evidence: "Synthetic deployment at (8, 12)."},
        {id: "B1", side: "B", name: aos ? "Brutes" : "Boyz", pos: [45, 30], evidence: "Synthetic deployment at (45, 30)."},
        {id: "B2", side: "B", name: aos ? "Gore-gruntas" : "Meganobz", pos: null}
      ],
      objectives: [{id: "C", name: "Centre", pos: [30, 22], owner: "unknown", evidence: "Synthetic marker at (30, 22)."}]
    },
    events: []
  };
}
const event = (overrides = {}) => ({round: 1, side: "A", phase: "Movement", unit: "Immortals", event: "moves", ...overrides});
const at = (g, index) => M.frame(g, S.steps(g), index);
const unit = (f, id) => f.units.find(u => u.id === id);
const byName = (f, name) => f.units.find(u => u.name === name);
function freeze(value) {
  if (value && typeof value === "object") { Object.freeze(value); Object.values(value).forEach(freeze); }
  return value;
}

test("both systems replay only the revealed prefix, deterministically and without mutating the record", () => {
  for (const system of ["40k", "aos"]) {
    const g = record(system), actor = g.spatial.units[0].name, enemy = g.spatial.units[2].name;
    g.events = [
      event({unit: actor, spatial: {unitId: "A1", to: [20, 20], evidence: "The first unit ends at (20, 20)."}}),
      event({side: "B", phase: "Shooting", unit: enemy, event: "shoots the first unit", target: actor,
        spatial: {unitId: "B1", targetId: "A1", evidence: "The second army shoots the first unit."}}),
      event({round: 2, unit: "Future sentinel", event: "arrives onto the centre objective", result: "FUTURE RESULT",
        spatial: {region: "centre", evidence: "FUTURE POSITION"}})
    ];
    g.final = {a: 99, b: 12, winner: "A", note: "FUTURE FINAL"};
    const original = JSON.stringify(g); freeze(g);
    const initial = at(g, 0), first = at(g, 1), second = at(g, 2), end = at(g, 3);
    assert.equal(initial.system, system);
    assert.equal(initial.action, null);
    assert.deepEqual(unit(initial, "A1").pos, [10, 10]);
    assert.deepEqual(unit(first, "A1").pos, [20, 20]);
    assert.deepEqual(unit(second, "A1").pos, [20, 20]);
    assert.equal(unit(first, "A1").observedAt, 1);
    assert.equal(second.action.actorId, "B1");
    assert.equal(second.action.targetId, "A1");
    assert.equal(byName(first, "Future sentinel"), undefined);
    assert.doesNotMatch(JSON.stringify(first), /FUTURE/);
    assert.equal(byName(end, "Future sentinel").region, "centre");
    assert.deepEqual(at(g, 1), first);
    assert.deepEqual(at(g, 0), initial);
    assert.equal(JSON.stringify(g), original);
  }
});

test("legacy records get an unscaled map and unknown positions, with only narrow inferred destinations", () => {
  const g = record(); delete g.spatial;
  g.events = [
    event({event: "moves onto the centre objective", objective: "Centre"}),
    event({side: "B", phase: "Shooting", unit: "Boyz", event: "shoots the Immortals on the centre objective", target: "Immortals", objective: "Centre"})
  ];
  const initial = at(g, 0), first = at(g, 1), second = at(g, 2);
  assert.equal(initial.mode, "schematic");
  assert.equal(initial.width, null); assert.equal(initial.height, null);
  assert.ok(initial.units.every(u => u.pos === null && u.region === null));
  const moved = byName(first, "Immortals");
  assert.equal(moved.region, "centre");
  assert.equal(moved.locationKind, "inferred");
  assert.equal(moved.evidence, "moves onto the centre objective");
  assert.equal(moved.pos, null);
  assert.equal(byName(second, "Boyz").region, null);
  assert.equal(second.objectives[0].owner, "unknown");
  assert.equal(second.objectives[0].pos, null);
});

test("a target location, direction, failed move or conditional sentence is not a completed destination", () => {
  for (const prose of [
    "moves toward the centre objective", "moves near the centre objective", "moves within 3 inches of the centre objective",
    "shoots a unit on the centre objective", "charges Boyz on the centre objective", "fails to move onto the centre objective",
    "moves onto the centre objective if the roll succeeds", "moves onto the centre objective or the right flank",
    "moves a screen for the unit on the centre objective", "moves onto the centre-left objective",
    "moves onto the centre objective then retreats", "moves onto the left flank"
  ]) assert.equal(M.legacyRegion(event({event: prose})), null, prose);
  assert.equal(M.legacyRegion(event({event: "moves onto the center objective"})), "centre");
  assert.equal(M.legacyRegion(event({event: "deploys in own deployment zone", side: "B"})), "b-deployment");
  assert.equal(M.legacyRegion(event({event: "advances into enemy deployment zone", side: "B"})), "a-deployment");
  assert.equal(M.legacyRegion(event({event: "moves onto the centre objective", result: "failed"})), null);
});

test("a reported move with no endpoint clears stale coordinates; attacks with null map placeholders do not", () => {
  const g = record();
  g.events = [
    event({phase: "Shooting", event: "shoots Boyz", target: "Boyz", spatial: {unitId: "A1", targetId: "B1", to: null, region: null, path: [], evidence: "Shoots Boyz."}}),
    event({event: "moves toward the centre", spatial: {unitId: "A1"}})
  ];
  assert.deepEqual(unit(at(g, 1), "A1").pos, [10, 10]);
  assert.equal(at(g, 1).action.kind, "attack");
  const moving = unit(at(g, 2), "A1");
  assert.equal(moving.pos, null); assert.equal(moving.region, null);
  assert.equal(moving.locationKind, "unknown");
  assert.match(moving.note, /without a usable end position/i);
});

test("coordinates require finite numeric bounds and evidence, and zero is a valid observed coordinate", () => {
  for (const invalid of [null, undefined, [null, 3], ["5", 3], [NaN, 3], [Infinity, 3], [-1, 3], [61, 3], [3, 45], [3]]) {
    const g = record(); g.spatial.units[0].pos = invalid;
    assert.equal(unit(at(g, 0), "A1").pos, null, String(invalid));
  }
  for (const pos of [[0, 0], [60, 44]]) {
    const g = record(); g.spatial.units[0].pos = pos;
    assert.deepEqual(unit(at(g, 0), "A1").pos, pos);
  }
  const noEvidence = record(); noEvidence.spatial.units[0].evidence = "";
  assert.equal(unit(at(noEvidence, 0), "A1").pos, null);
  for (const dimensions of [[null, 44], [60, 0], [60, Infinity], ["60", 44], [241, 44]]) {
    const g = record(); [g.spatial.width, g.spatial.height] = dimensions;
    const f = at(g, 0);
    assert.equal(f.mode, "schematic");
    assert.ok(f.units.every(u => u.pos === null));
  }
  const noBoardEvidence = record(); delete noBoardEvidence.spatial.evidence;
  assert.equal(at(noBoardEvidence, 0).mode, "schematic");
});

test("only explicit, bounded terrain and deployment shapes appear", () => {
  const g = record();
  g.spatial.terrain = [
    {x: 0, y: 0, w: 4, h: 6, name: "Observed wall", evidence: "Synthetic wall at origin."},
    {x: 59, y: 0, w: 4, h: 6, evidence: "Outside table."},
    {x: 8, y: 8, w: NaN, h: 6, evidence: "Invalid."},
    {x: 8, y: 8, w: 4, h: 6}
  ];
  g.spatial.zones = [
    {side: "A", points: [[0, 0], [10, 0], [10, 44], [0, 44]], evidence: "Synthetic zone."},
    {side: "B", points: [[50, 0], [65, 0], [65, 44]], evidence: "Outside table."},
    {side: "B", points: [[50, 0], [60, 0], [60, 44]]}
  ];
  const f = at(g, 0);
  assert.deepEqual(f.terrain, [{x: 0, y: 0, w: 4, h: 6, name: "Observed wall"}]);
  assert.deepEqual(f.zones, [{side: "A", points: [[0, 0], [10, 0], [10, 44], [0, 44]]}]);
  assert.deepEqual(at(record(), 0).terrain, []);
  assert.deepEqual(at(record(), 0).zones, []);
});

test("recorded routes retain their waypoints, while inconsistent routes never become invented paths", () => {
  const path = [[10, 10], [10, 20], [20, 20]];
  const g = record();
  g.events = [event({spatial: {unitId: "A1", to: [20, 20], path, evidence: "Synthetic route through three observed points."}})];
  const f = at(g, 1);
  assert.deepEqual(f.action.path, path); assert.deepEqual(f.action.from, [10, 10]); assert.deepEqual(f.action.to, [20, 20]);
  for (const bad of [
    [[0, 0], [20, 20]], [[10, 10], [61, 20], [20, 20]], [[10, 10], [19, 20]], [[10, 10], ["20", 20]], [[10, 10]]
  ]) {
    g.events[0].spatial.path = bad;
    const invalid = at(g, 1);
    assert.deepEqual(invalid.action.path, []);
    assert.deepEqual(unit(invalid, "A1").pos, [20, 20]);
    assert.match(invalid.warnings.join(" "), /path.*incomplete|path.*inconsistent/i);
  }
  delete g.events[0].spatial.to; g.events[0].spatial.path = path;
  assert.deepEqual(unit(at(g, 1), "A1").pos, [20, 20]);
  delete g.events[0].spatial.evidence;
  assert.equal(unit(at(g, 1), "A1").pos, null);
  assert.deepEqual(at(g, 1).action.path, []);
});

test("duplicate squad names stay separate and an explicit ID selects exactly one of them", () => {
  const g = record();
  g.armies.A.list = ["10 Immortals", "10 Immortals"];
  g.spatial.units[1].name = "Immortals";
  g.events = [
    event({spatial: {to: [20, 20], evidence: "One Immortals squad moves; which one is unstated."}}),
    event({spatial: {unitId: "A2", to: [20, 20], evidence: "The second Immortals squad moves to (20, 20)."}})
  ];
  const ambiguous = at(g, 1);
  assert.equal(ambiguous.units.filter(u => u.side === "A").length, 2);
  assert.deepEqual(unit(ambiguous, "A1").pos, [10, 10]);
  assert.deepEqual(unit(ambiguous, "A2").pos, [8, 12]);
  assert.equal(ambiguous.action.actorId, null);
  assert.match(ambiguous.warnings.join(" "), /more than one matching squad/i);
  assert.deepEqual(unit(at(g, 2), "A2").pos, [20, 20]);
  assert.deepEqual(unit(at(g, 2), "A1").pos, [10, 10]);
  const legacy = record(); delete legacy.spatial; legacy.armies.A.list = ["10 Immortals", "10 Immortals"];
  assert.equal(at(legacy, 0).units.filter(u => u.name === "Immortals").length, 2);
});

test("unmatched IDs do not silently fall back to a plausible name or another army", () => {
  const g = record();
  for (const ref of ["missing", "B1", "<script>"]) {
    g.events = [event({spatial: {unitId: ref, to: [20, 20], evidence: "An unresolved observation."}})];
    const f = at(g, 1);
    assert.equal(f.action.actorId, null);
    assert.deepEqual(unit(f, "A1").pos, [10, 10]);
    assert.deepEqual(unit(f, "B1").pos, [45, 30]);
  }
  g.spatial.units[1].id = "A1";
  assert.equal(at(g, 0).units.some(u => u.id === "A1"), false);
  assert.match(at(g, 0).warnings.join(" "), /duplicate unit IDs/i);
});

test("reserve arrival and explicitly timed destruction appear only at their observed steps", () => {
  const g = record();
  g.reserves = [{side: "B", unit: "Meganobz", arrived_round: 2}];
  g.events = [
    event({side: "B", unit: "Meganobz", phase: "Command", event: "uses an ability while held in reserve", spatial: {unitId: "B2"}}),
    event({round: 2, side: "B", unit: "Meganobz", event: "arrives from reserve", spatial: {unitId: "B2", to: [45, 22], status: "active", evidence: "Synthetic reserve arrival at (45, 22)."}}),
    event({round: 2, phase: "Shooting", event: "destroys the Meganobz", target: "Meganobz", spatial: {unitId: "A1", targetId: "B2", targetStatus: "destroyed", evidence: "Synthetic observation: Meganobz destroyed at this step."}})
  ];
  assert.equal(unit(at(g, 0), "B2").status, "reserve");
  assert.doesNotMatch(JSON.stringify(at(g, 0)), /arrived_round|arrives round|reserve arrival/i);
  assert.equal(unit(at(g, 1), "B2").status, "reserve");
  const arrived = unit(at(g, 2), "B2");
  assert.equal(arrived.status, "active"); assert.deepEqual(arrived.pos, [45, 22]);
  const destroyed = unit(at(g, 3), "B2");
  assert.equal(destroyed.status, "destroyed"); assert.equal(destroyed.pos, null);
  assert.equal(unit(at(g, 2), "B2").status, "active");
});

test("round-only loss summaries wait for a completed round and do not invent a within-round death step", () => {
  const g = record();
  g.destroyed = [{side: "A", unit: "Canoptek Wraiths", round: 1}, {side: "B", unit: "Future casualty", round: 2}];
  g.events = [
    event({phase: "Fight", event: "fights Boyz", target: "Boyz"}),
    event({phase: "Scoring", event: "scores points"}),
    event({round: 2, phase: "Command", event: "starts the next round"}),
    event({round: 2, phase: "Scoring", event: "ends the game"})
  ];
  assert.equal(unit(at(g, 1), "A2").status, "active");
  assert.equal(unit(at(g, 2), "A2").status, "active");
  const next = unit(at(g, 3), "A2");
  assert.equal(next.status, "destroyed"); assert.equal(next.observedAt, null);
  assert.match(next.evidence, /exact step not supplied/i);
  assert.equal(byName(at(g, 3), "Future casualty"), undefined);
  assert.equal(byName(at(g, 4), "Future casualty").status, "destroyed");
  assert.equal(unit(at(g, 2), "A2").status, "active");
});

test("newly mentioned units cannot take the identity of an earlier completed-round casualty", () => {
  const g = {game: "40k", armies: {A: {list: ["Immortals"]}, B: {list: ["Boyz"]}},
    destroyed: [{side: "B", unit: "Unlisted casualties", round: 1}],
    events: [
      event({event: "holds position"}),
      event({round: 2, event: "holds position"}),
      event({round: 2, side: "B", unit: "New observer", event: "holds position"}),
      event({round: 3, event: "holds position"})
    ]};
  const before = at(g, 2), after = at(g, 3);
  const casualty = byName(before, "Unlisted casualties");
  assert.ok(casualty);
  assert.equal(byName(after, "Unlisted casualties").id, casualty.id);
  assert.notEqual(byName(after, "New observer").id, casualty.id);
  assert.deepEqual(after.units.slice(0, before.units.length).map(u => u.id), before.units.map(u => u.id));
});

test("invalid loss timing cannot reveal a casualty at deployment or an earlier round", () => {
  for (const invalidRound of [-1, false, "", "tomorrow"]) {
    const g = record();
    g.destroyed = [{side: "A", unit: "Canoptek Wraiths", round: invalidRound}];
    g.events = [event({event: "holds position"}), event({round: 2, event: "ends the game"})];
    assert.equal(unit(at(g, 0), "A2").status, "active", String(invalidRound));
    assert.equal(unit(at(g, 1), "A2").status, "active", String(invalidRound));
    assert.equal(unit(at(g, 2), "A2").status, "destroyed", "The final summary may show a known loss with unknown timing.");
  }
});

test("an earlier round loss summary cannot overwrite a later explicit returned-unit observation", () => {
  const g = record("aos");
  g.destroyed = [{side: "A", unit: "Dire Wolves", round: 1}];
  g.events = [
    event({side: "B", phase: "Combat", unit: "Brutes", target: "Dire Wolves", event: "destroys the Dire Wolves",
      spatial: {unitId: "B1", targetId: "A2", targetStatus: "destroyed", evidence: "Synthetic wolves destruction in round one."}}),
    event({round: 2, phase: "Hero", unit: "Dire Wolves", event: "returns to the battlefield",
      spatial: {unitId: "A2", to: [6, 6], status: "active", evidence: "Synthetic explicit return at (6, 6) in round two."}}),
    event({round: 2, unit: "Blood Knights", event: "holds position"})
  ];
  assert.equal(unit(at(g, 1), "A2").status, "destroyed");
  const returned = unit(at(g, 2), "A2");
  assert.equal(returned.status, "active");
  assert.deepEqual(returned.pos, [6, 6]);
  assert.equal(unit(at(g, 3), "A2").status, "active");
});

test("objective control comes from its own observation, never proximity, a named objective or the score", () => {
  const g = record();
  g.round_vp = [{round: 1, a: 15, b: 0}]; g.final = {a: 99, b: 0, winner: "A"};
  g.events = [
    event({event: "moves onto the centre objective", objective: "Centre", spatial: {unitId: "A1", objectiveId: "C", to: [30, 22], evidence: "At the centre marker."}}),
    event({round: 2, phase: "Scoring", event: "scores points", objective: "Centre", spatial: {unitId: "A1", objectiveId: "C", owner: "A"}}),
    event({round: 2, side: "B", unit: "Boyz", phase: "Scoring", event: "controls the centre marker", objective: "Centre", spatial: {unitId: "B1", objectiveId: "C", owner: "B", evidence: "Synthetic observation: Army B controls Centre."}})
  ];
  assert.equal(at(g, 0).objectives[0].owner, "unknown");
  assert.equal(at(g, 1).objectives[0].owner, "unknown");
  assert.equal(at(g, 2).objectives[0].owner, "unknown");
  assert.equal(at(g, 3).objectives[0].owner, "B");
});

test("the record's system and explicit board dimensions do not depend on the page's selected system", () => {
  const previous = global.GAME;
  try {
    for (const [system, selected, dimensions] of [["aos", "40k", [44, 60]], ["40k", "aos", [60, 44]]]) {
      global.GAME = selected;
      const g = record(system); [g.spatial.width, g.spatial.height] = dimensions;
      const f = at(g, 0);
      assert.equal(f.system, system);
      assert.deepEqual([f.width, f.height], dimensions);
      assert.equal(f.mode, "measured");
    }
  } finally { if (previous === undefined) delete global.GAME; else global.GAME = previous; }
});
