// Bugs reported by an outside review on 2026-12-17 and confirmed on main (PR 98). Synthetic data only.
// Run: node tests/js/review_fixes_2026_12_17.test.js
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const RU = require("../../web/round_ui.js");

test("replay 'damage dealt' counts Power Through mortal damage", () => {
  const frame = (turn, events) => ({turn, round: 1, active: "own", markers: [], units: [{id: "g1", side: "own", pos: [0, 0], models: 3, oc: 0}], events});
  const run = {board: {game: "aos"}, frames: [frame(0, []),
    frame(1, [{kind: "melee", id: "g1", damage: 4}, {kind: "command", id: "g1", command: "Power Through", damage: 2}, {kind: "command", id: "g1", command: "Rally", heal: 3}])]};
  assert.equal(RU.contribution(run, 1, "g1").damage, 6);
});

const W = require("../../web/coach_record.js"), FB = require("../../web/full_backup.js");
const memory = () => { const m = new Map(); return {m, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k),
  get length() { return m.size; }, key: i => [...m.keys()][i]}; };
function store(storage = memory(), start = Date.UTC(2026, 11, 16, 12)) {
  let t = start;
  const s = W.create({storage, now: () => (t += 1000)}); s.init();
  return s;
}

test("conflicting army versions are both kept, renumbered with their references, and reported", () => {
  const a = store(), b = store();
  a.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  const backup = JSON.parse(a.exportText());
  // the same army and version number on another device, with a different list
  const id = Object.keys(backup.record.armies)[0];
  b.importText(a.exportText());
  const other = JSON.parse(b.exportText());
  other.record.armies[id].versions.push({v: 2, saved: 1, text: "20 Necron Warriors", detachments: "", units: []});
  b.importText(JSON.stringify(other));
  a.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "3 Lokhust Heavy Destroyers"}); // a's own v2
  other.record.playbooks = {p1: {id: "p1", game: "40k", opponent: "Orks", plan: "Hold", army: {id, v: 2}, created: 1, updated: 1}};
  const r = a.importText(JSON.stringify(other));
  assert.equal(r.ok, true);
  const vs = a.armies("40k")[0].versions.map(v => [v.v, v.text]);
  assert.deepEqual(vs, [[1, "10 Immortals"], [2, "3 Lokhust Heavy Destroyers"], [3, "20 Necron Warriors"]]);
  assert.deepEqual(r.armyVersions.map(x => [x.from, x.to]), [[2, 3]]);
  assert.deepEqual(a.playbooks("40k")[0].army, {id, v: 3}, "the incoming playbook follows its list");
  assert.match(FB.message(r), /1 army version differed .* v2 → v3/);
  // importing the same backup again adds nothing
  const again = a.importText(JSON.stringify(other));
  assert.equal(a.armies("40k")[0].versions.length, 3);
  assert.deepEqual(again.armyVersions, []);
});

test("an import that could not be saved is not reported as saved", () => {
  const src = store();
  src.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals"});
  const st = memory(), s = store(st);
  st.setItem = () => { throw Error("QuotaExceededError"); };
  const r = s.importText(src.exportText());
  assert.equal(r.ok, true); assert.equal(r.saved, false);
  assert.match(FB.message(r), /could not be saved, so it lasts only until this page closes/);
  // full backup: local entries that fail to write are counted, not reported as added
  const full = JSON.parse(FB.build(src.exportText(), {length: 0, key: () => null}, null));
  // Use a valid device entry so this still exercises the write failure after preflight.
  full.local = {"rem40k-used-v1": '{"fixture":1}'};
  const p = FB.plan(JSON.stringify(full), st), r2 = FB.apply(p, st, t => s.importText(t));
  assert.equal(r2.local, 0); assert.equal(r2.failed, 1);
  assert.match(FB.message(r2), /1 could not be written on this device/);
  // a working store still reads as before
  const ok = store().importText(src.exportText());
  assert.equal(ok.saved, true); assert.doesNotMatch(FB.message(ok), /could not/);
});

test("practice with another army does not close a game's follow-up", () => {
  const s = store();
  const nec = s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  const g = s.saveGame({game: "40k", date: "2026-12-16", opponent: "Orks"});
  assert.equal(g.army.id, nec.id);
  s.bookmark(g.id, {round: "2", phase: "Movement", did: "Left the marker", skill: "Scoring"});
  const ork = s.saveArmy({game: "40k", faction: "Orks", name: "My Orks", text: "20 Boyz"});
  const drill = (n, meta) => s.addAttempt({game: "40k", id: "q" + n, source: "drill", skill: "Scoring", ok: true, at: Date.UTC(2026, 11, 16, 13) + n}, meta);
  drill(1, {army: {id: ork.id, v: 1}, title: "T1"});
  drill(2, {faction: "Orks", title: "T2"}); // an unsaved Orks list
  let [f] = s.assignments("40k");
  assert.equal(f.done, null, "Orks practice leaves the Necrons follow-up open");
  assert.equal(f.tries, undefined, "and does not count as a try");
  drill(3, {army: {id: nec.id, v: 1}, title: "T3"});
  [f] = s.assignments("40k");
  assert.ok(f.done, "Necrons practice closes it");
});

test("a self-described opponent still gets three practice decisions", () => {
  const PS = require("../../web/prep_session.js");
  const items = ["Scoring", "Scoring", "Roles", "Delivery", "Timing"].map((skill, i) => ({id: "i" + i, skill, title: "t" + i}));
  const got = PS.practiceFor(items, [], new Set(["i0"]));
  assert.equal(got.length, 3);
  assert.equal(new Set(got.map(q => q.skill)).size, 3, "different skills");
  assert.ok(!got.some(q => q.id === "i0"), "unseen first");
});

test("revisits due for other lists cannot hide today's due revisit", () => {
  const RT = require("../../web/retention.js"), DAY = RT.DAY, now = Date.UTC(2026, 11, 17);
  const att = [];
  for (let i = 0; i < 8; i++) att.push({id: "other" + i, source: "drill", ok: false, at: now - 40 * DAY + i, skill: "Scoring"});
  att.push({id: "mine", source: "drill", ok: true, at: now - 8 * DAY, skill: "Roles"});
  assert.ok(!RT.due(att, now, 6).some(d => d.id === "mine"), "the old limit-then-filter dropped it");
  const src = require("node:fs").readFileSync(require.resolve("../../web/today.js"), "utf8");
  assert.match(src, /RT\.due\(R\(\)\.attempts\(c\.game\), Date\.now\(\), Infinity\)\.filter\(d => ids\.has\(d\.id\)\)/);
  assert.ok(RT.due(att, now, Infinity).filter(d => d.id === "mine").length === 1);
});

test("the table view shows the battle card for today's game, not the newest playbook", () => {
  const T = require("../../web/tabletop.js"), s = store(memory(), Date.now() - 3600e3);
  const nec = s.saveArmy({game: "40k", faction: "Necrons", name: "My Necrons", text: "10 Immortals"});
  s.savePlaybook({game: "40k", opponent: "Orks", plan: "Hold two", army: {id: nec.id, v: 1}});
  const ork = s.saveArmy({game: "40k", faction: "Orks", name: "My Orks", text: "20 Boyz"});
  s.savePlaybook({game: "40k", opponent: "Necrons", plan: "Rush", army: {id: ork.id, v: 1}}); // newest, other army
  s.setActive("40k", nec.id);
  s.saveGame({game: "40k", date: s.today(), opponent: "Orks", next: true});
  assert.equal(T.playbookFor(s, "40k", T.todaysGame(s, "40k")).pb.plan, "Hold two");
  // a game against an opponent with no playbook says so instead of showing another card
  const g2 = s.saveGame({game: "40k", date: s.today(), opponent: "Tyranids", next: true});
  const r = T.playbookFor(s, "40k", T.todaysGame(s, "40k"));
  assert.equal(T.todaysGame(s, "40k").id, g2.id);
  assert.equal(r.pb, null); assert.match(r.note, /No playbook matches today's game against Tyranids/);
});
