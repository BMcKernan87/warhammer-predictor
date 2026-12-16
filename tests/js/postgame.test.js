// Postgame review (phase 2 R4): bookmarks become a short review; dice are
// described only from a recorded need and roll; saved on the game record.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const PG = require("../../web/postgame.js"), W = require("../../web/coach_record.js");

function store() {
  let t = Date.UTC(2026, 11, 16, 12);
  const m = new Map(), s = W.create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}, now: () => (t += 1000)});
  s.init();
  return s;
}

test("dice odds are exact and the note only reads the recorded roll", () => {
  assert.deepEqual(PG.chance(8, 2), {ok: 15, all: 36, p: 15 / 36});
  assert.equal(PG.chance(4, 1).ok, 3);
  assert.equal(PG.chance(9, 3).ok, 160);
  assert.match(PG.diceNote({dice: 2, need: 8, rolled: 5}), /42%, 15\/36.*missed.*more likely to fail/);
  assert.match(PG.diceNote({dice: 2, need: 5, rolled: 3}), /83%.*A likely roll missed/);
  assert.match(PG.diceNote({dice: 2, need: 7, rolled: 9}), /made it\. $/);
});

test("review saves up to three decisions, valid dice and one lesson", () => {
  const s = store();
  const g = s.saveGame({game: "40k", date: "2026-12-15", opponent: "Orks"});
  for (const did of ["Charged early", "Held home", "Spent CP"]) s.bookmark(g.id, {did, skill: "Timing", round: "2", phase: "Charge"});
  s.bookmark(g.id, {did: "Moved to centre", skill: "Scoring", round: "3", phase: "Movement"});
  const marks = s.games("40k")[0].bookmarks;
  assert.equal(s.saveGameReview(g.id, {decisions: [marks[0].at]}), null, "a lesson is required");
  const r = s.saveGameReview(g.id, {decisions: marks.map(b => b.at), lesson: "Screen first", dice: [{at: marks[0].at, dice: 2, need: 9, rolled: 4}, {at: 1, dice: 2, need: 9, rolled: 4}, {at: marks[1].at, dice: 7, need: 2, rolled: 1}]});
  assert.equal(r.decisions.length, 3);
  assert.equal(r.dice.length, 1);
  assert.equal(s.games("40k")[0].review.lesson, "Screen first");
  assert.deepEqual(W.validate(JSON.parse(s.exportText()).record), {ok: true});
});

test("exercises follow the chosen decisions' skills; the form saves", () => {
  const items = [{id: "t1", skill: "Timing", title: "A"}, {id: "t2", skill: "Timing", title: "B"}, {id: "s1", skill: "Scoring", title: "C"}];
  assert.deepEqual(PG.exercises(items, ["Timing", "Scoring"]).map(q => q.id), ["t1", "s1"]);
  assert.deepEqual(PG.exercises(items, ["Timing"], new Set(["t1"])).map(q => q.id), ["t2", "t1"]);
  const s = store();
  const g = s.saveGame({game: "aos", date: "2026-12-15"});
  s.bookmark(g.id, {did: "Charged", skill: "Timing", round: "1", phase: "Charge"});
  const dom = new JSDOM('<div id="h"></div>'), host = dom.window.document.getElementById("h");
  global.WHRecord = s;
  try {
    PG.mount(host, s.games("aos")[0], items, new Set());
    assert.equal(host.querySelectorAll("[data-today-start]").length, 2);
    host.querySelector("[data-pg-save]").click();
    assert.match(host.querySelector("[data-pg-msg]").textContent, /lesson/);
    const at = s.games("aos")[0].bookmarks[0].at;
    host.querySelector('[data-pg="lesson"]').value = "Check priority first";
    host.querySelector(`[data-pg-dice="${at}"]`).value = "2";
    host.querySelector(`[data-pg-need="${at}"]`).value = "7";
    host.querySelector(`[data-pg-rolled="${at}"]`).value = "6";
    host.querySelector("[data-pg-save]").click();
    assert.equal(host.querySelector("[data-pg-msg]").textContent, "Review saved.");
    assert.match(host.querySelector("[data-pg-note]").textContent, /Needed 7\+ on 2D6 \(58%/);
    assert.deepEqual(s.games("aos")[0].review.exercises, ["t1", "t2"]);
  } finally { delete global.WHRecord; }
});
