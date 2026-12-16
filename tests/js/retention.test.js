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

test("due revisits: misses first, then longer gaps, then the oldest", () => {
  const d = RT.due(rows, now);
  assert.deepEqual(d.map(x => x.id + ":" + x.days), ["p1:30", "p4:30", "p3:7"]);
});

test("confidence and weekly new-position answers", () => {
  assert.deepEqual(RT.calibration(rows), [{level: 50, n: 1, ok: 1}, {level: 75, n: 1, ok: 0}, {level: 90, n: 2, ok: 1}]);
  const w = RT.weekly(rows, now);
  assert.equal(w.length, 6);
  assert.deepEqual(w.at(-1), {start: now - 7 * DAY, n: 1, ok: 1});
  assert.equal(w.reduce((n, x) => n + x.n, 0), 5);
  assert.match(RT.html(rows, now), /90% said: 1 of 2 right/);
  assert.equal(RT.html([]), "");
});
