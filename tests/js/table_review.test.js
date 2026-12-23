// Burndown 101 to 110: command points once per window, the game's own cue, bookmarks finished in place, a lesson
// without a bookmark, possible dice, every unfinished review, no results before play, and score trends you can narrow.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const X = require("../../web/score_sheet.js"), V = require("../../web/score_view.js"), T = require("../../web/tabletop.js"), W = require("../../web/coach_record.js"),
  PG = require("../../web/postgame.js"), RS = require("../../web/review_space.js"), P = require("./fixtures/page.js");
function store(start = Date.UTC(2026, 11, 22, 15)) {
  let t = start; const m = new Map(), storage = {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)};
  const s = W.create({storage, now: () => (t += 1000)}); s.init(); s.at = x => { t = x; }; s.storage = storage; return s;
}
const round = (a, b, c, d) => ({me: {p: a, s: b}, opp: {p: c, s: d}});

test("101: one grant per window, the extra point goes to the side picked, undo restores both totals", () => {
  let s = X.cpGrant({cp: {me: 1, opp: 2}}, "aos", 2, "your", "me");
  assert.deepEqual(s.cp, {me: 5, opp: 4});
  assert.deepEqual(X.cpGrant(s, "aos", 2, "opp", "opp").cp, {me: 5, opp: 4}, "a battle round is one window");
  assert.deepEqual(X.cpUndo(s).cp, {me: 1, opp: 2});
  s = X.cpGrant({cp: {me: 3, opp: 0}}, "40k", 1, "your"); s = X.cpGrant(s, "40k", 1, "your");
  assert.deepEqual(s.cp, {me: 4, opp: 1});
  s = X.cpGrant(s, "40k", 1, "opp");
  assert.deepEqual(s.cp, {me: 5, opp: 2}, "their Command phase is another window");
  assert.deepEqual(X.cpUndo(s).cp, {me: 4, opp: 1});
  assert.ok(X.cpGranted(X.clean(JSON.parse(JSON.stringify(X.cpUndo(s)))), "1.your"), "the paid window survives a save");
  assert.equal(X.cpUndo(X.cpUndo(s)).cpLog, undefined);
});

test("101 and 103 at the table: a second tap does nothing, and a bookmark keeps the known score", () => {
  const s = store(); s.saveArmy({game: "aos", faction: "Orruk Warclans", name: "Mine", text: "3 Gore-gruntas"}); s.saveGame({game: "aos", next: true});
  Object.assign(global, {WHRecord: s, WHScoreSheet: X, WHPrep: require("../../web/prep.js")});
  try {
    const dom = new JSDOM('<div id="h"></div>'), h = dom.window.document.getElementById("h"), g = () => s.games("aos")[0];
    T._state().round = 1; T.mount(h, "aos");
    const pick = h.querySelector("[data-tt-extra]"); pick.value = "me"; pick.dispatchEvent(new dom.window.Event("change", {bubbles: true}));
    h.querySelector("[data-tt-cp]").click();
    assert.deepEqual(g().sheet.cp, {me: 5, opp: 4});
    assert.ok(h.querySelector("[data-tt-cp]").disabled); assert.match(h.querySelector("[data-tt-cpmsg]").textContent, /round 1 are already added/);
    h.querySelector("[data-tt-cpundo]").click();
    assert.deepEqual(g().sheet.cp, {me: 0, opp: 0});
    h.querySelector("[data-tt-mark]").click();
    assert.equal(g().bookmarks[0].score, "", "no score recorded is unknown, not 0–0");
    s.saveSheet(g().id, {rounds: [{me: {p: 0, s: null}}]}); T.mount(h, "aos"); h.querySelector("[data-tt-mark]").click();
    assert.equal(g().bookmarks[1].score, "0–?");
  } finally { delete global.WHRecord; delete global.WHScoreSheet; delete global.WHPrep; }
});

test("102: each game shows its own goal, also after a reload", () => {
  const s = store(); s.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "10 Boyz"});
  const a = s.saveGame({game: "40k", opponent: "Necrons", goal: "Stage behind the ruin"}), b = s.saveGame({game: "40k", opponent: "Tau", goal: "Hold two markers"});
  const again = W.create({storage: s.storage, now: () => Date.UTC(2026, 11, 22, 16)}); again.init();
  const m = new Map(); Object.assign(global, {WHScoreSheet: X, localStorage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v)}});
  try {
    for (const R of [s, again]) for (const [g, mine, other] of [[a, "Stage behind the ruin", "Hold two markers"], [b, "Hold two markers", "Stage behind the ruin"]]) {
      m.set("wh-table-v1", JSON.stringify({chosen: {"40k": g.id}}));
      const box = JSDOM.fragment(T.html(R, "40k")).querySelector("[data-tt-chosen]");
      assert.ok(box.textContent.includes(mine)); assert.ok(!box.textContent.includes(other));
    }
  } finally { delete global.WHScoreSheet; delete global.localStorage; }
});

test("102: a practice cue is shown on its own game with the lesson it came from", async () => {
  const p = await P.open();
  try {
    const S = p.w.WHRecord, C = p.w.WHGameCourse;
    S.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "Nazdreg\n10 Boyz"});
    const deck = C.deck(C.identify("40k", "Orks")), text = [];
    for (const [i, q] of deck.slice(0, 2).entries()) {
      C.commit(S, q, 0);
      const at = S.attempts("40k").at(-1).attemptId;
      const g = S.saveGame({game: "40k", date: S.today(), opponent: "Foe " + i, next: true, lessonId: at});
      assert.ok(g?.tableLesson, "the cue is linked"); text.push([g.id, q]);
    }
    for (const [id, q] of text) {
      p.w.localStorage.setItem("wh-table-v1", JSON.stringify({chosen: {"40k": id}}));
      const box = JSDOM.fragment(p.w.WHTabletop.html(S, "40k")).querySelector("[data-tt-chosen]");
      assert.ok(box.textContent.includes(q.cue)); assert.ok(box.textContent.includes("Army practice · Orks · " + q.title), box.textContent);
    }
  } finally { await p.wait(300); p.close(); }
});

test("103: details fill in the same bookmark and its one follow-up", () => {
  const s = store(), g = s.saveGame({game: "40k", opponent: "Orks"});
  s.bookmark(g.id, {round: "2", phase: "Movement", did: "Bookmarked at the table", skill: "Scoring", quick: true});
  const b = s.games()[0].bookmarks[0];
  assert.ok(b.quick);
  const e = s.editBookmark(g.id, b.at, {did: "Left home", alternative: "Stay", unknown: "Their reserves", skill: "Roles"});
  assert.deepEqual([e.at, e.quick, e.round, e.alternative, e.skill], [b.at, undefined, "2", "Stay", "Roles"]);
  assert.equal(s.games()[0].bookmarks.length, 1);
  assert.deepEqual(s.assignments().map(a => [a.note, a.skill]), [["Left home", "Roles"]]);
  assert.equal(s.editBookmark(g.id, b.at, {did: ""}), null); assert.equal(s.editBookmark(g.id, 5, {did: "x"}), null);
});

test("104: a lesson needs no bookmark and is found under the army version", () => {
  const s = store(), a = s.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "10 Boyz"}), g = s.saveGame({game: "40k", opponent: "Necrons", result: "loss"});
  global.WHRecord = s;
  try {
    const h = new JSDOM('<div id="h"></div>').window.document.getElementById("h");
    PG.mount(h, s.games()[0], [], new Set());
    h.querySelector('[data-pg="lesson"]').value = "Stage the second wave behind cover"; h.querySelector("[data-pg-save]").click();
    assert.match(h.querySelector("[data-pg-msg]").textContent, /Lesson saved/);
    assert.deepEqual(s.history(a.id)[0].lessons.map(l => l.lesson), ["Stage the second wave behind cover"]);
    assert.deepEqual([s.games()[0].bookmarks.length, s.games()[0].review.decisions.length, s.assignments().length], [0, 0, 0]);
  } finally { delete global.WHRecord; }
});

test("105: impossible rolls are refused, modifiers stay apart, an unknown roll gets no verdict", () => {
  const s = store(), g = s.saveGame({game: "40k"}); s.bookmark(g.id, {did: "Charged", skill: "Timing", round: "2"}); global.WHRecord = s;
  try {
    const at = s.games()[0].bookmarks[0].at, h = new JSDOM('<div id="h"></div>').window.document.getElementById("h");
    PG.mount(h, s.games()[0], [], new Set());
    const put = o => { for (const [k, v] of Object.entries(o)) h.querySelector(`[data-pg-${k}="${at}"]`).value = v; h.querySelector("[data-pg-save]").click(); return h.querySelector("[data-pg-msg]").textContent; };
    h.querySelector('[data-pg="lesson"]').value = "Wait a turn";
    assert.match(put({dice: "1", need: "4", rolled: "9"}), /9 is not possible on 1D6/); assert.equal(s.games()[0].review, undefined);
    assert.match(put({dice: "2", need: "9", rolled: "9"}), /saved/);
    assert.match(put({dice: "2", need: "9", rolled: "7", mod: "+2"}), /saved/);
    assert.deepEqual(s.games()[0].review.dice, [{at, dice: 2, need: 9, rolled: 7, mod: 2}]);
    assert.match(PG.diceNote(s.games()[0].review.dice[0]), /2D6 \+2 \(58%, 21\/36\) · rolled 7 \+2 = 9 · made it/);
    assert.match(put({dice: "2", need: "9", rolled: "", mod: ""}), /saved/);
    assert.match(PG.diceNote(s.games()[0].review.dice[0]), /not recorded, so nothing is said about luck/);
    assert.equal(s.saveGameReview(g.id, {lesson: "x", dice: [{at, dice: 1, need: 4, rolled: 9}]}).dice.length, 0, "the record refuses it too");
    assert.match(PG.diceNote({dice: 1, need: 4, rolled: 9}), /not possible/);
  } finally { delete global.WHRecord; }
});

test("106: game 15 opens from the unfinished queue and 14 remain", async () => {
  const p = await P.open({hash: "#review"});
  try {
    await p.run('WHLearning.open("review")'); await p.wait(20);
    const S = p.w.WHRecord;
    for (let i = 1; i <= 15; i++) S.saveGame({game: "40k", date: "2026-10-" + String(i).padStart(2, "0"), opponent: "Foe " + i});
    await p.run('WHLearning.open("today")'); await p.run('WHLearning.open("review")'); await p.wait(20);
    const todo = () => p.d.querySelectorAll("[data-review-todo] [data-review-open]");
    assert.equal(todo().length, 12);
    p.q("[data-review-alltodo]").click(); assert.equal(todo().length, 15);
    const box = p.q("[data-review-search]"); box.value = "foe"; box.dispatchEvent(new p.w.Event("input", {bubbles: true}));
    todo()[14].click(); await p.wait(5);
    const f = p.q("[data-review-game] [data-today-result]"); f.elements.result.value = "loss"; f.dispatchEvent(new p.w.Event("submit", {bubbles: true, cancelable: true})); await p.wait(5);
    assert.equal(todo().length, 14); assert.match(p.q("[data-review-todo] h3").textContent, /14/); assert.equal(p.q("[data-review-search]").value, "foe");
  } finally { await p.wait(300); p.close(); }
});

test("107: no result before the player's own day", () => {
  const s = store(new Date(2026, 11, 22, 23, 58).getTime()), old = s.saveGame({game: "40k", date: "2026-12-21", result: "win"});
  const g = s.saveGame({game: "40k", date: "2026-12-23", opponent: "Orks", next: true});
  assert.ok(g, "tomorrow's pairing is saved as planned");
  assert.equal(s.saveGame({...g, result: "loss"}), null); assert.equal(s.saveSheet(g.id, {rounds: [round(1, 1, 1, 1)]}), null);
  assert.equal(s.bookmark(g.id, {did: "x", skill: "Scoring"}), null); assert.equal(s.saveGame({...old, date: "2026-12-23"}), null, "a played game can't move to tomorrow");
  assert.deepEqual(s.games().map(x => [x.date, x.result]), [["2026-12-23", ""], ["2026-12-21", "win"]]);
  s.at(new Date(2026, 11, 23, 0, 1).getTime());
  assert.equal(s.saveGame({...g, result: "loss"}).result, "loss");
});

test("108 and 109: filters recompute; a concession and a full game are also compared per round", () => {
  const s = store(), v1 = s.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "10 Boyz"});
  const put = (date, opponent, mission, rounds) => { const g = s.saveGame({game: "40k", date, opponent, mission}); s.saveSheet(g.id, {rounds}); return g; };
  put("2026-12-01", "Necrons", "Purge", [round(5, 0, 5, 2), round(5, 0, 5, 2)]);
  s.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "20 Boyz"});
  put("2026-12-02", "Necrons", "Purge", Array.from({length: 5}, () => round(5, 3, 5, 5)));
  put("2026-12-03", "Tau", "Hold", [round(10, 0, 0, 0)]);
  const F = f => V.pick(V.played(s, "40k"), {...V.blank(), ...f}), all = X.pattern(F({opponent: "necrons"}), "40k").samples.all;
  assert.deepEqual([all.n, all.rounds, all.gap, all.perRound], [2, 7, -7, -2]);
  assert.equal(F({army: v1.id + "|1"}).length, 1); assert.equal(F({army: v1.id}).length, 3); assert.equal(F({finished: true}).length, 1); assert.equal(F({mission: "purge", opponent: "tau"}).length, 0);
  const h = V.html(s, "40k", {...V.blank(), opponent: "necrons"});
  assert.match(h, /2 of 3 scored games match/); assert.match(h, /Per paired round/); assert.match(h, /2 recorded for both sides/); assert.doesNotMatch(h, /into Tau/);
  assert.match(V.html(s, "40k"), /All 3 scored games/);
});

test("110: a weak round opens its bookmark and a related decision, or a general drill without a cause", () => {
  const s = store(), g = s.saveGame({game: "40k", date: "2026-12-01", opponent: "Necrons"});
  s.saveSheet(g.id, {rounds: [round(5, 5, 5, 5), round(0, 5, 10, 5)]});
  const items = [{id: "t", skill: "Timing", title: "Wait?"}, {id: "s", skill: "Scoring", title: "Hold?"}];
  let h = JSDOM.fragment(V.html(s, "40k", undefined, items)).querySelector("[data-loss-round]");
  assert.match(h.textContent, /round 2 · primary −10, secondary 0/); assert.match(h.textContent, /don't say why/); assert.equal(h.querySelector("[data-today-start]").dataset.todayStart, "s");
  s.bookmark(g.id, {round: "2", did: "Charged early", skill: "Timing"});
  h = JSDOM.fragment(V.html(s, "40k", undefined, items)).querySelector("[data-loss-round]");
  assert.equal(h.querySelector("[data-loss-mark]").dataset.lossMark, String(s.games()[0].bookmarks[0].at)); assert.equal(h.querySelector("[data-today-start]").dataset.todayStart, "t");
});
