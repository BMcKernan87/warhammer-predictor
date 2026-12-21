// Army of Renown roster options (web/aos_renown.js + web/aos_renown.json): matching, limits, list checks, the creator.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const RN = require("../../web/aos_renown.js");
const AL = require("../../web/aos_listcheck.js");
const LC = require("../../web/list_creator.js");
const LP = require("../../web/listparse.js");
const F = require("./fixtures/list_creator_rosters.js");

const u = (name, kw, extra = {}) => ({name, keywords: kw, stats: {UnitSize: "1", Cost: "100"}, ...extra});
const R = {name: "Test Host", allow: [
  {unit: "Lord Vex"}, {kw: ["SKELETON"], not: ["UNIQUE"]}, {unit: "Bone Giant", max: 1},
  {kw: ["GHOST"], per: "SKELETON"}, {unit: "Wolf Pack", per: ["Lord Vex"]}, {unit: "Seer A"}, {unit: "Seer B"}, {unit: "Twin A"}, {unit: "Twin B"},
  {unit: "Far Beast", faction: "XX"}],
  must: ["Lord Vex"], general: "Lord Vex", oneOf: [["Seer A", "Seer B"]], apart: [["Twin A", "Twin B"]], exclude: ["Skeleton King"],
  noRoR: true, noTerrain: true, notes: ["Ghosts can join a skeleton regiment."]};
const vex = u("Lord Vex", ["HERO", "WARMASTER"]), sk = u("Skeletons", ["SKELETON"]), king = u("Skeleton King", ["SKELETON", "HERO"]),
  uniq = u("Old Bones", ["SKELETON", "UNIQUE"]), giant = u("Bone Giant", ["MONSTER"]), ghost = u("Ghosts", ["GHOST"]),
  wolf = u("Wolf Pack", ["BEAST"]), seerA = u("Seer A", ["HERO"]), seerB = u("Seer B", ["HERO"]), bat = u("Bats", ["BEAST"]),
  wall = u("Bone Wall", ["FACTION TERRAIN"], {role: "Faction Terrain"}), wm = u("Other Warmaster", ["HERO", "WARMASTER", "SKELETON"]);

// matching
assert.ok(RN.allowed(R, vex) && RN.allowed(R, sk) && RN.allowed(R, giant));
assert.ok(!RN.allowed(R, uniq), "non-UNIQUE keyword rule leaves UNIQUE units out");
assert.ok(!RN.allowed(R, king), "an excluded unit stays out even if a keyword rule matches it");
assert.ok(!RN.allowed(R, bat));
// limits: max, per (keyword and named units), oneOf
assert.ok(RN.canTake(R, [], giant) && !RN.canTake(R, [giant], giant), "at most 1 Bone Giant");
assert.ok(!RN.canTake(R, [], ghost) && RN.canTake(R, [sk], ghost) && !RN.canTake(R, [sk, ghost], ghost), "one ghost unit per skeleton unit");
assert.ok(!RN.canTake(R, [sk], wolf) && RN.canTake(R, [vex], wolf));
assert.ok(RN.canTake(R, [], seerA) && !RN.canTake(R, [seerA], seerB), "only one of the seers");
// an open rule does not eat a unit a narrow rule needs: assign tries the narrow rules first
assert.ok(RN.assign(R, [sk, sk, ghost, ghost]).ok && !RN.assign(R, [sk, ghost, ghost]).ok);

// list check on parsed-list entries
const E = (unit, o = {}) => ({unit, ...o});
let c = RN.check(R, [E(vex, {warlord: true, regiment: 1}), E(sk, {regiment: 1})]);
assert.deepEqual(c.issues, []);
assert.ok(c.notes.some(n => /Far Beast/.test(n) && /doesn't field them/.test(n)), "units from another army's file are named as not fielded");
assert.ok(c.notes.includes("Test Host: Ghosts can join a skeleton regiment."));
c = RN.check(R, [E(sk, {warlord: true, regiment: 1}), E(bat, {regiment: 1}), E(king, {regiment: 2}), E(giant), E(giant), E(wall), E(u("Hired Swords", ["INFANTRY"]), {regiment: "ror"}), E(seerA), E(seerB)]);
const has = re => c.issues.some(x => re.test(x));
assert.ok(has(/^Bats is not in Test Host's roster options\.$/));
assert.ok(has(/^Test Host can't include Skeleton King\.$/));
assert.ok(has(/at most 1 Bone Giant/));
assert.ok(has(/^Test Host must include Lord Vex\.$/));
assert.ok(has(/can't include faction terrain \(Bone Wall\)/));
assert.ok(has(/can't include Regiments of Renown \(Hired Swords\)/));
assert.ok(has(/allows only one of: Seer A, Seer B/));
c = RN.check(R, [E(vex, {regiment: 1}), E(sk, {warlord: true, regiment: 2})]);
assert.ok(c.issues.includes("In Test Host, Lord Vex must be your general."));
c = RN.check({...R, general: null, must: [], generalIf: "Lord Vex"}, [E(vex, {regiment: 1}), E(seerA, {warlord: true, regiment: 2})]);
assert.ok(c.issues.includes("In Test Host, Lord Vex must be your general."), "generalIf applies once the unit is in the list");
c = RN.check(R, [E(vex, {warlord: true, regiment: 1}), E(u("Twin A", []), {regiment: 1}), E(u("Twin B", []), {regiment: 1})]);
assert.ok(c.issues.some(x => /Twin A and Twin B can't be in the same regiment/.test(x)));
// the WARMASTER rule gives way to the general the Army of Renown names
const gen = [E(vex, {warlord: true}), E(wm)];
const al = ["Other Warmaster is a WARMASTER, so it must be your general.", "something else"];
assert.deepEqual(RN.waive(R, al, gen), ["something else"]);
assert.deepEqual(RN.waive(R, al, [E(sk, {warlord: true})]), al);
assert.equal(RN.check(null, gen).issues.length, 0);
assert.equal(RN.aorInText("Testers\nArmy of Renown - Grand Host\nGeneral's Regiment"), "Grand Host");
assert.equal(RN.aorInText("Battle Formation: X"), null);

// rosterFor: by faction id, "The" optional, and the same Army of Renown under another faction file (combined armies)
const data = {armies: {AA: {"The Duel Host": {allow: []}}, BB: {"Big Push": {allow: [{kw: ["X"]}]}}}};
assert.equal(RN.rosterFor(data, "AA", "Duel Host").name, "The Duel Host");
assert.equal(RN.rosterFor(data, "Orruk Warclans", "Big Push").faction, "BB");
assert.equal(RN.rosterFor(data, "AA", "Nothing"), null);

// the shipped data: every Army of Renown has allow rules of a known shape; the Army of Renown names match the creator's
const D = JSON.parse(fs.readFileSync(path.join(__dirname, "../../web/aos_renown.json"), "utf8"));
const known = new Set(["allow", "must", "general", "generalIf", "warmaster", "oneOf", "mustOne", "apart", "exclude", "noRoR", "noTerrain", "noManifest", "notes"]);
let n = 0;
for (const [f, A] of Object.entries(D.armies)) for (const [name, r] of Object.entries(A)) {
  n++;
  assert.ok(Array.isArray(r.allow) && r.allow.length, `${f} ${name} allows some units`);
  for (const a of r.allow) assert.ok(a.unit || (Array.isArray(a.kw) && a.kw.length), `${f} ${name}: rule names a unit or keywords`);
  for (const k of Object.keys(r)) assert.ok(known.has(k), `${f} ${name}: field ${k}`);
  if (r.general) assert.ok((r.must || []).includes(r.general), `${f} ${name}: the named general is also required`);
}
assert.ok(n >= 60, "the roster options of every Army of Renown in the data");
assert.ok(!/Effect:|Declare:/.test(JSON.stringify(D)), "facts only, no rules text");

// aos_listcheck: "X (required)" regiment options are read, and a regiment without them is flagged
const morathi = {name: "Queen", keywords: ["HERO"], stats: {UnitSize: "1", Cost: "300"}, regiment_options: "%000000009Shadow% (required), 0-1 %000000010Matron%, Any %000000011Testers%"};
assert.deepEqual(AL.options(morathi)[0], {min: 1, max: 1, label: "Shadow", required: true});
assert.equal(AL.options(morathi).length, 3);
const shadow = {name: "Shadow", keywords: ["HERO", "TESTERS"], stats: {UnitSize: "1", Cost: "0"}, notes: "This unit can only be taken in Queen’s regiment."};
const rules = {faction: "Testers", units: [morathi, shadow]};
assert.ok(AL.check([{unit: morathi, warlord: true, regiment: 1}], rules).issues.includes("Queen's regiment must include Shadow."));
assert.ok(!AL.check([{unit: morathi, warlord: true, regiment: 1}, {unit: shadow, regiment: 1}], rules).issues.some(x => /Shadow/.test(x)));

// the creator under an Army of Renown with roster data: only allowed units, the required general leads, limits kept
const its = LC.interactions(F.aos, "aos", {freq: F.freqAos});
for (let seed = 1; seed <= 6; seed++) {
  const r = LC.build(F.aos, "aos", {freq: F.freqAos, seed, aosList: AL, renownLib: RN, renown: F.renown, scope: LC.AOR + "Grand Host", interactions: its});
  assert.ok(r.ok, r.reason); assert.equal(r.roster, "Grand Host");
  assert.ok(r.picks.every(p => RN.allowed(RN.rosterFor(F.renown, "TSA", "Grand Host"), p.unit)), "only units the roster allows");
  assert.ok(!r.picks.some(p => /Blood Lord|Bat Swarm/.test(p.unit.name)));
  assert.ok(r.picks.filter(p => p.unit.name === "Night Knights").length <= 1, "max 1 Night Knights");
  assert.equal(r.general, "Grave King");
  assert.deepEqual(r.issues, [], "the built list passes the roster check");
  const m = LP.parse(F.aos, r.text, "aos");
  assert.deepEqual(RN.check(RN.rosterFor(F.renown, "TSA", "Grand Host"), m.found).issues, [], "and so does the list read back from its text");
}
// without roster data the creator builds as before (no roster)
assert.equal(LC.build(F.aos, "aos", {freq: F.freqAos, seed: 1, aosList: AL, renownLib: RN, scope: LC.AOR + "Grand Host", interactions: its}).roster, null);
// a required unit that isn't in the rules data's points stops the build with a reason
const R2 = {armies: {TSA: {"Grand Host": {...F.renown.armies.TSA["Grand Host"], must: ["Grave King", "Missing Hero"]}}}};
const bad = LC.build(F.aos, "aos", {freq: F.freqAos, seed: 1, aosList: AL, renownLib: RN, renown: R2, scope: LC.AOR + "Grand Host", interactions: its});
assert.equal(bad.ok, false); assert.match(bad.reason, /must include Missing Hero/);
console.log("aos_renown ok");
