// Today panel (web/today.js) in jsdom: a recommendation with its reason starts the
// exercise, my army saves and loads, a bookmark becomes a follow-up, user text is
// escaped, a bad backup changes nothing, and erase asks twice without a dialog.
"use strict";
const assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const dom = new JSDOM('<!doctype html><div id="s"></div>', {url: "https://example.test/"});
const g = globalThis;
g.window = dom.window; g.document = dom.window.document; g.Event = dom.window.Event;
g.addEventListener = dom.window.addEventListener.bind(dom.window); g.dispatchEvent = dom.window.dispatchEvent.bind(dom.window);
const W = require("../../web/coach_record.js");
const mem = () => { const m = new Map(); return {getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
g.WHRecord = Object.assign(W.create({storage: mem()}), {lib: W}); g.WHRecord.init();
g.WHPractice = require("../../web/practice.js");
const T = require("../../web/today.js");
const deck = require("../../web/missions_40k.json");
const el = document.getElementById("s");
const c = {game: "40k", side: "A", k: "a", opp: "b", deck, ownName: "Necrons", enemyName: "Orks",
  setup: {fa: "Necrons", fb: "Orks", la: "10 Immortals\nTechnomancer", lb: "20 Boyz", da: "Awakened Dynasty", db: "", ma: "Take and Hold", mb: "Take and Hold"},
  own: [{name: "Immortals"}, {name: "Canoptek Wraiths"}], enemy: [{name: "Boyz"}]};
const calls = [];
const h = {start: id => calls.push(["start", id]), loadArmy: (side, army) => calls.push(["load", side, army.faction]), open: m => calls.push(["open", m])};
const click = sel => el.querySelector(sel).dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
const submit = form => form.dispatchEvent(new dom.window.Event("submit", {bubbles: true, cancelable: true}));

T.render(el, c, h);
const items = g.WHPractice.cases(c);
assert.ok(items.some(q => q.skill === "Resources"), "the Necron beam exercise is offered");
const first = el.querySelector("[data-today-start]");
assert.ok(first, "a Start button");
assert.match(el.querySelector(".pip-today-main li .src").textContent, /^New position type: /);
click("[data-today-start]");
assert.deepEqual(calls.pop(), ["start", first.dataset.todayStart]);
// session length changes how many are listed
click('[data-today-length="15"]');
assert.equal(el.querySelectorAll(".pip-today-main li").length, 3);
click('[data-today-length="5"]');
assert.equal(el.querySelectorAll(".pip-today-main li").length, 1);

// course and quick check
globalThis.WHCurriculum = require("../../web/curriculum.js");
T.render(el, c, h);
assert.match(el.textContent, /My course · 40K/);
assert.match(el.textContent, /Quick check · 0 of 8 answered/);
assert.equal(el.querySelectorAll(".pip-course > li").length, 8);
assert.match(el.querySelector(".pip-course > li").textContent, /Mission literacy · Not started/);
assert.match(el.textContent, /Expected value/, "glossary");
el.querySelector("[data-today-open]").dispatchEvent(new dom.window.MouseEvent("click", {bubbles: true}));
assert.equal(calls.pop()[0], "open");
// my army
click('[data-today-save="a"]');
assert.match(el.querySelector("[data-today-msg]").textContent, /Saved My Necrons · version 1/);
assert.equal(g.WHRecord.active("40k").versions[0].detachments, "Awakened Dynasty");
click('[data-today-load="b"]');
assert.deepEqual(calls.pop(), ["load", "b", "Necrons"]);

// next game with an unsafe opponent name, then a bookmark
const form = el.querySelector("[data-today-game]");
form.elements.opponent.value = '<img src=x onerror="alert(1)">';
form.elements.goal.value = T.GOALS[1];
submit(form);
assert.equal(el.querySelector("img"), null, "text from the record is escaped");
assert.match(el.textContent, /Goal · Before one major commitment, predict the strongest reply/);
const mark = el.querySelector("[data-today-mark]");
mark.elements.did.value = "Moved the Wraiths off the centre";
mark.elements.skill.value = "Resources";
submit(mark);
assert.equal(g.WHRecord.assignments("40k").length, 1);
assert.match(el.querySelector(".pip-today-main li .src").textContent, /^Follow-up from your game on \d{4}-\d\d-\d\d: Moved the Wraiths off the centre\.$/);
assert.equal(items[items.findIndex(q => q.id === el.querySelector("[data-today-start]").dataset.todayStart)].skill, "Resources");
const empty = el.querySelector("[data-today-mark]"); submit(empty);
assert.equal(g.WHRecord.assignments("40k").length, 1, "an empty bookmark is ignored");

// progress shows denominators
g.WHRecord.addAttempt({game: "40k", id: items[0].id, source: "drill", skill: items[0].skill, ok: false, confidence: 90}, {title: items[0].title, variant: items[0].variant});
T.render(el, c, h);
const row = [...el.querySelectorAll("[data-today-progress] tbody tr")].map(r => [...r.children].map(x => x.textContent).join(" "));
assert.deepEqual(row, [items[0].skill + " 0 / 1 – 0 1"]);
assert.match(el.querySelector(".pip-today-main li .src").textContent, /Follow-up/);

// erase asks twice and uses no browser dialog
dom.window.confirm = () => { throw new Error("no dialogs"); };
click("[data-today-erase]");
assert.ok(el.querySelector("[data-today-erase-yes]"));
click("[data-today-erase-yes]");
assert.equal(g.WHRecord.attempts("40k").length, 0);
assert.equal(g.WHRecord.active("40k"), null);
assert.match(el.querySelector("[data-today-msg]").textContent, /erased/);

// Reuse a revealed Games cue without turning a self-report into a drill mark.
let now = +new Date(2026, 11, 14, 12);
const S = g.WHRecord = W.create({storage: mem(), now: () => now++});
S.init();
const necrons = S.saveArmy({game:"40k", faction:"Necrons", text:c.setup.la});
const orks = S.saveArmy({game:"40k", faction:"Orks", text:c.setup.lb});
function cue(game, text, faction, army) {
  const ref = {gameId:game + "-abc", sourceHash:"abc", revisionId:"v1", mapRevision:"map1",
    eventId:"event", cutoffId:"start", faction};
  const {attemptId} = S.addAttempt({game, ...S.replayPin(game, ref), source:"game", skill:"Scoring"},
    {army, bundle:{game, sha:"old-rules"}});
  S.revealReplay(attemptId);
  S.replayLesson(attemptId, text, "keep");
  return attemptId;
}
const oldCue = cue("40k", "Remember a fallback");
const currentCue = cue("40k", "Check <img src=x> before moving", "Necrons", {id:necrons.id, v:1});
const otherCue = cue("aos", "Check priority", "Soulblight Gravelords");
const beforeReview = S.progress("40k");
g.WHPractice = {cases: () => items};
S.pinLesson("40k", currentCue);
S.pinLesson("aos", otherCue);
const plan = () => el.querySelector("[data-today-game]");
const review = () => el.querySelector("[data-today-result]");
const counts = () => el.querySelector("[data-today-lessons]").textContent;
const choose = id => {
  const select = plan().elements.lessonId;
  select.value = id;
  select.dispatchEvent(new Event("change", {bubbles:true}));
};
T.render(el, c, h);
assert.equal(S.active("40k").id, orks.id);
assert.match(el.textContent, /different saved army/);
assert.ok(!el.textContent.includes("before moving") && !el.textContent.includes("Check priority"));
assert.equal(plan().elements.lessonId.value, "");
assert.equal(plan().elements.opponent.value, "", "the active army is not suggested as its own opponent");
S.setActive("40k", necrons.id);
T.render(el, c, h);
assert.equal(plan().elements.lessonId.value, currentCue);
assert.match(el.querySelector("[data-today-preview]").textContent, /Pinned · Retry · Necrons/);
assert.ok(S.dispute(currentCue,{reason:"missing"}));
T.render(el, c, h);
assert.match(el.textContent, /pinned cue has an open challenge/);
assert.ok(!el.textContent.includes("before moving"));
assert.ok(S.withdraw(currentCue));
T.render(el, c, h);
assert.equal(plan().elements.lessonId.value,currentCue);
assert.equal(el.querySelector("img"), null);
plan().elements.custom.value = "Guard home";
choose(oldCue);
click("[data-today-pin]");
assert.equal(S.pinnedLesson("40k").attemptId, oldCue);
click("[data-today-unpin]");
assert.equal(S.pinnedLesson("40k"), null);
assert.equal(S.pinnedLesson("aos").attemptId, otherCue);
assert.equal(plan().elements.custom.value, "Guard home", "changing a pin keeps form edits");
g.IDX = {"40k":{snapshot_sha256:"new-rules"}};
submit(plan());
delete g.IDX;
assert.equal(el.querySelector("[data-today-lessons]"), null);
S.pinLesson("40k", currentCue);
g.retryTableLesson = (...args) => { calls.push(args); return "Restore the original replay."; };
T.render(el, c, h);
click("[data-today-link]");
assert.equal(S.games("40k").length, 1, "linking an existing plan must not duplicate it");
assert.equal(S.games("40k")[0].goal, "Guard home");
assert.equal(S.pinnedLesson("40k"), null);
assert.match(review().textContent, /different exports/);
assert.match(counts(), /Unrated 1 · Used 0/);
assert.ok(review().querySelector("button[type=submit].go"));
assert.equal(review().elements.lessonNote.rows, 2);
click("[data-today-retry]");
assert.deepEqual(calls.pop(), ["40k", currentCue]);
assert.match(review().textContent, /Restore the original replay/);
const note = 'Before moving\n</textarea><img src=x>';
const originalCalls = calls.length;
for (const [field, value] of [["lessonNote", note], ["lessonOutcome", "missed"], ["goalMet", "no"], ["result", "loss"]]) {
  review().elements[field].value = value;
  click("[data-today-retry]");
  assert.equal(calls.length, originalCalls, "retry leaves the unsaved review alone");
  assert.match(review().textContent, /Save your changes before retrying/);
  assert.equal(review().elements[field].value, value);
  review().elements[field].value = "";
}
review().elements.result.value = "win";
review().elements.goalMet.value = "yes";
review().elements.lessonNote.value = note;
submit(review());
assert.match(counts(), /Unrated 1 · Used 0/, "result, goal and note do not imply use");
assert.equal(el.querySelector("img"), null);
assert.equal(review().elements.lessonNote.value, note);
click("[data-today-retry]");
assert.deepEqual(calls.pop(), ["40k", currentCue], "saved notes permit a retry");
delete g.retryTableLesson;
review().elements.lessonOutcome.value = "missed";
submit(review());
assert.match(counts(), /Used 0 · Missed 1/);
assert.equal(S.games("40k")[0].goalMet, "yes");
assert.equal(S.progress("40k").total, beforeReview.total);
assert.deepEqual(S.progress("40k").skills, beforeReview.skills);
// A record sync can update the stored review without repainting an open form.
S.saveGame({...S.games("40k")[0], lessonOutcome:"used", lessonNote:"Changed on another device"});
review().elements.result.value = "draw";
submit(review());
assert.match(review().textContent, /has changed/);
assert.equal(S.games("40k")[0].tableLesson.note, "Changed on another device");
assert.equal(review().elements.lessonNote.value, note, "keep the open form on a stale write");

// The standalone panel has neither a drill deck nor a bookmark workflow.
T.renderTable(el, "aos");
assert.equal(plan().elements.lessonId.value, otherCue);
assert.ok(!el.textContent.includes("Necrons"));
plan().elements.date.value = "2026-12-13";
submit(plan());
assert.equal(S.games("aos").length, 0);
assert.match(plan().textContent, /Choose today/);
plan().elements.date.value = "2026-12-15";
submit(plan());
assert.equal(review().elements.lessonOutcome, undefined);
assert.equal(el.querySelector("[data-today-mark]"), null);
assert.match(counts(), /Unrated 0 .*Upcoming 1/);
now += 86400000;
T.renderTable(el, "aos");
review().elements.lessonOutcome.value = "no-chance";
submit(review());
assert.match(counts(), /Used 0 · Missed 0 · No chance 1/);
for (let i = 0; i < 3; ++i) S.saveGame({game:"aos", next:true});
T.renderTable(el, "aos");
assert.match(el.textContent, /Earlier games with cues/);
const older = el.querySelector("[name=lessonOutcome]");
older.value = "used";
submit(older.form);
assert.match(counts(), /Used 1 · Missed 0 · No chance 0/);
assert.equal(el.querySelector("[name=lessonOutcome]").closest("details").open, true);

// 98: a direct recommendation opens its exact record, even when another game is newer.
const named = S.saveGame({game:"40k",opponent:"First opponent"});
S.saveGame({game:"40k",opponent:"Second opponent"});
T.renderReview(el,c,{gameId:named.id});
assert.equal(el.querySelector("[data-review-game]").dataset.reviewGame,named.id);
T.renderReview(el,c,{gameId:"no-longer-here"});
assert.match(el.textContent,/no longer saved/);
// benchmark mode hides personal history
T.render(el, {...c, benchmark: true}, h);
assert.match(el.textContent, /off in benchmark mode/);
console.log("today_ui ok");
