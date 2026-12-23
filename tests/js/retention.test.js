// Retention (phase 2 R4): 7- and 30-day revisits, due revisits, confidence
// against correctness and weekly first answers on new positions.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const RT = require("../../web/retention.js");
const DAY = RT.DAY, now = Date.UTC(2026, 11, 16);
const a = (id, daysAgo, ok, extra = {}) => ({id, at: now - daysAgo * DAY, ok, source: "drill", skill: "Scoring", ...extra});

const rows = [
  a("p1", 40, true, {seen: "new", confidence: 90}), a("p1", 31, false, {confidence: 90}),
  a("p2", 20, false, {seen: "new", confidence: 75}), a("p2", 10, true),
  a("p3", 9, true, {seen: "new", confidence: 50}),
  a("p4", 35, false, {seen: "new"}),
  a("p5", 2, true, {seen: "new"}), a("p6", 50, true, {dispute: {status: "open"}}), a("p7", 1, null)];

test("revisits at 7 and 30 days compare first answers with the answer after the gap", () => {
  assert.deepEqual(RT.revisits(rows), [{days: 7, n: 2, firstOk: 1, laterOk: 1}, {days: 30, n: 0, firstOk: 0, laterOk: 0}]);
});

test("due revisits: misses first (1 day after the miss), then the most overdue", () => {
  const d = RT.due(rows, now, Infinity);
  // p4 missed 35 days ago, p1 missed 31 days ago; p2 right 10 days ago (7-day rung), p3 right 9 days ago; p5 too recent
  assert.deepEqual(d.map(x => x.id + ":" + x.days), ["p4:1", "p1:1", "p2:7", "p3:7"]);
  assert.deepEqual(RT.due(rows, now).map(x => x.id), ["p4", "p1", "p2"]);
});

test("M6 spaced ladder: 1 day after a miss, then 7, 30, 90 days after right answers in a row", () => {
  const ladder = list => RT.nextRevisit(list.map((ok, i) => ({ok, at: i * DAY}))).days;
  assert.equal(ladder([false]), 1);assert.equal(ladder([true]), 7);assert.equal(ladder([false, true]), 7);
  assert.equal(ladder([true, true]), 30);assert.equal(ladder([true, true, true]), 90);assert.equal(ladder([true, true, true, true]), 90);
  assert.equal(ladder([true, true, false]), 1, "a miss resets the ladder");
  // counted from the last answer: right twice (40 and 20 days ago) is due at 30 days after the second, not yet
  const two = [a("q", 40, true), a("q", 20, true)];
  assert.equal(RT.due(two, now).length, 0);assert.equal(RT.due(two, now + 11 * DAY)[0].days, 30);
  // a miss yesterday is due today; a miss an hour ago is not
  assert.equal(RT.due([a("m", 1, false)], now).length, 1);assert.equal(RT.due([a("m", 1 / 24, false)], now).length, 0);
});

test("confidence and weekly new-position answers", () => {
  assert.deepEqual(RT.calibration(rows), [{level: 50, n: 1, ok: 1}, {level: 75, n: 1, ok: 0}, {level: 90, n: 2, ok: 1}]);
  const w = RT.weekly(rows, now);
  assert.equal(w.length, 6);
  assert.deepEqual(w.at(-1), {start: now - 7 * DAY, n: 1, ok: 1});
  assert.equal(w.reduce((n, x) => n + x.n, 0), 5);
  assert.match(RT.html(rows, now), /New positions.*90% said: 1 of 1 right.*Unknown exposure.*90% said: 0 of 1 right/);
  assert.equal(RT.html([]), "");
});

test("100: one first miss stays separate from three correct retries, unknowns and challenges",()=>{
  const data=["new","retry","retry","retry","unknown","new"].map((seen,i)=>a("p",6-i,!!i,{confidence:90,seen,...(i===5?{dispute:{status:"open"}}:{})}));
  assert.deepEqual(["new","repeat","unknown"].map(group=>RT.calibration(data,group)[2]).map(x=>[x.ok,x.n]),[[0,1],[3,3],[1,1]]);
  assert.match(RT.html(data),/New positions.*0 of 1 right.*Repeats and retries.*3 of 3 right/);
});
