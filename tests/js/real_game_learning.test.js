// Real-game learning and list experiments (M10, 2026-12-19): per army version, first answers on new positions,
// results and postgame lessons; per list experiment, games with that army and with the new list. Synthetic data only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
function store() { let t = Date.UTC(2026, 11, 19, 12); const s = W.create({storage: mem(), now: () => (t += 1000)}); s.init(); return s; }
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
  s.saveGame({game: "40k", date: "2026-12-14", opponent: "Tau", result: "win"}); // still v1
  s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals\n3   Lokhust Heavy Destroyers"}); // v2, whitespace differs
  s.saveGame({game: "40k", date: "2026-12-15", opponent: "Orks", result: "draw"});
  s.saveGame({game: "40k", date: "2026-12-16", opponent: "Orks", result: "win"});
  r = s.experimentRecord(x.id);
  assert.equal(r.army.id, a.id);assert.equal(r.version, 2);
  assert.deepEqual(r.since, {n: 3, win: 2, loss: 0, draw: 1});
  assert.deepEqual(r.withList, {n: 2, win: 1, loss: 0, draw: 1});
  assert.equal(r.enough, false, "two games with the list are too few");
  // another army's games are not counted
  s.saveArmy({game: "40k", faction: "Orks", text: "20 Boyz"});
  s.saveGame({game: "40k", date: "2026-12-17", opponent: "Necrons", result: "loss"});
  assert.equal(s.experimentRecord(x.id).since.n, 3);
  assert.equal(s.experimentRecord("nope"), null);
});

test("pages say how many games and when they are too few", () => {
  const src = f => require("node:fs").readFileSync(require.resolve("../../web/" + f), "utf8");
  assert.match(src("prep.js"), /Too few games to tell whether the change helps/);
  assert.match(src("prep.js"), /The new list is saved as v\$\{T\.version\}/);
  assert.match(src("today.js"), /new positions: " \+ r\.newRight \+ " of " \+ r\.newAnswers/);
});

test("future fixtures, other builds and unfinished games never satisfy the experiment threshold", () => {
  const s=store(), game="40k", faction="Orks", text="10 Boyz";
  const army=s.saveArmy({game,faction,text,detachments:"Green Tide"});
  s.saveArmy({game,faction,text,detachments:"Bully Boyz"});
  const x=s.saveExperiment({game,faction,hypothesis:"Fight sooner",before:"20 Boyz",after:text,detachments:"Bully Boyz"});
  const read=()=>s.experimentRecord(x.id);
  for(let i=0;i<5;i++) s.saveGame({game,date:"2026-12-30"});
  assert.equal(read().scheduled,5);
  assert.equal(read().enough,false);
  assert.equal(read().withList.n,0);
  s.saveGame({game,result:"win"});
  s.saveGame({game,result:"loss",army:{id:army.id,v:1}});
  s.saveSheet(s.saveGame({game}).id,{rounds:[{me:{p:3}}]});
  assert.deepEqual(read().withList,{n:1,win:1,loss:0,draw:0});
  assert.equal(read().played,2);
  assert.equal(read().since.n,2);
  assert.equal(read().enough,false);
  for(let i=0;i<4;i++) s.saveGame({game,result:"loss"});
  assert.equal(read().enough,true);
});
