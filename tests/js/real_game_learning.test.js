// Real-game learning and list experiments (M10, 2026-12-19): per army version, first answers on new positions,
// results and postgame lessons; per list experiment, games with that army and with the new list. Synthetic data only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
function store() { let t = Date.UTC(2026, 11, 19, 12); const s = W.create({storage: mem(), now: () => (t += 1000)}); s.init(); s.setDay = d => { t = Date.UTC(2026, 11, d, 12); }; return s; }
const NEW = "10 Immortals\n3 Lokhust Heavy Destroyers";

test("each version: new-position first answers, results and lessons", () => {
  const s = store();
  const a = s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals\n5 Lychguard"});
  const v1 = {army: {id: a.id, v: 1}};
  s.addAttempt({game: "40k", id: "q1", source: "drill", skill: "Scoring", ok: true}, {...v1, title: "Hold the centre"});
  s.addAttempt({game: "40k", id: "q2", source: "drill", skill: "Roles", ok: false}, {...v1, title: "Screen the flank"});
  s.addAttempt({game: "40k", id: "q1", source: "drill", skill: "Scoring", ok: true}, {...v1, title: "Hold the centre"});
  const g1 = s.saveGame({game: "40k", date: "2026-12-10", opponent: "Orks", result: "win"});
  s.saveGame({game: "40k", date: "2026-12-12", opponent: "Orks", result: "loss"});
  s.bookmark(g1.id, {did: "Held back", skill: "Scoring"});
  const mark = s.games("40k").find(g => g.id === g1.id).bookmarks[0].at;
  assert.ok(s.saveGameReview(g1.id, {decisions: [mark], lesson: "Screen before scoring"}));
  const [h] = s.history(a.id);
  assert.deepEqual([h.answers, h.right, h.newAnswers, h.newRight], [3, 2, 2, 1], "the repeat of q1 is not a new position");
  assert.deepEqual(h.results, {win: 1, loss: 1, draw: 0});
  assert.deepEqual(h.lessons.map(l => l.lesson), ["Screen before scoring"]);
});

test("an experiment: games with the same army since it started, and with the new list once saved", () => {
  const s = store();
  const a = s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals\n5 Lychguard"});
  s.saveGame({game: "40k", date: "2026-12-01", opponent: "Orks", result: "loss"}); // before the experiment
  const x = s.saveExperiment({game: "40k", faction: "Necrons", hypothesis: "Destroyers trade better", before: "10 Immortals\n5 Lychguard", after: NEW});
  let r = s.experimentRecord(x.id);
  assert.equal(r.version, null);assert.equal(r.since.n, 0);assert.equal(r.enough, false);
  s.saveGame({game: "40k", date: "2026-12-19", opponent: "Tau", result: "win"}); // still v1
  s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals\n3   Lokhust Heavy Destroyers"}); // v2, whitespace differs
  assert.equal(s.saveGame({game: "40k", date: "2026-12-20", opponent: "Orks", result: "draw"}), null, "tomorrow's game has no result yet");
  assert.equal(s.experimentRecord(x.id).since.n, 1);
  s.setDay(22);
  s.saveGame({game: "40k", date: "2026-12-20", opponent: "Orks", result: "draw"});
  s.saveGame({game: "40k", date: "2026-12-21", opponent: "Orks", result: "win"});
  r = s.experimentRecord(x.id);
  assert.equal(r.army.id, a.id);assert.equal(r.version, 2);
  assert.deepEqual(r.since, {n: 3, win: 2, loss: 0, draw: 1, played: 3, scheduled: 0, graded: 0});
  assert.deepEqual(r.withList, {n: 2, win: 1, loss: 0, draw: 1, played: 2, scheduled: 0, graded: 0});
  assert.equal(r.enough, false, "two games with the list are too few");
  // another army's games are not counted
  s.saveArmy({game: "40k", faction: "Orks", text: "20 Boyz"});
  s.saveGame({game: "40k", date: "2026-12-21", opponent: "Necrons", result: "loss"});
  assert.equal(s.experimentRecord(x.id).since.n, 3);
  assert.equal(s.experimentRecord("nope"), null);
});

test("pages say how many games and when they are too few", () => {
  const src = f => require("node:fs").readFileSync(require.resolve("../../web/" + f), "utf8");
  assert.match(src("prep.js"), /Too few finished games with the new list to tell whether the change helps/);
  assert.match(src("prep.js"), /With the new list \(v\$\{T\.version\}\)/);
  assert.match(src("today.js"), /new positions: " \+ r\.newRight \+ " of " \+ r\.newAnswers/);
});

test("86: three versus five Meganobz field observations by version, separate from simulations",()=>{
  const s=store(), before="Nazdreg leading 3 Meganobz",after="Nazdreg leading 5 Meganobz";
  const x=s.saveExperiment({game:"40k",faction:"Orks",hypothesis:"Extra models reach combat",before,after});
  const save=text=>s.saveArmy({game:"40k",faction:"Orks",name:"Bully Boyz",text});
  save(before);
  const a=s.saveGame({game:"40k",result:"win"});
  save(after);
  const b=s.saveGame({game:"40k",result:"loss"}),sim=s.saveGame({game:"40k",result:"win",simulated:true});
  assert.ok(s.saveFieldTest(x.id,a.id,{order:"second",combat:"yes",job:"no",lost:"no"}));
  assert.ok(s.saveFieldTest(x.id,b.id,{order:"first",job:"yes",lost:"yes",note:"Home scorer"}));
  assert.equal(s.saveFieldTest(x.id,sim.id,{}),false);
  const t=store();assert.ok(t.importText(s.exportText()).ok);
  const [one,two]=t.experimentRecord(x.id).comparisons;
  assert.deepEqual([one.combat.yes,one.order.second,one.job.no,one.lost.no],[1,1,1,1]);
  assert.deepEqual([two.combat.unknown,two.simulated,two.rows[0].note,two.order.first,two.lost.yes],[1,1,"Home scorer",1,1]);
});
