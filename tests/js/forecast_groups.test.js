// Burndown 131 to 137: which forecasts count, how often, and in which group. Made-up forecasts only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open} = require("./fixtures/page.js"), L = require("../../web/forecast_ledger.js");
const fc = (id, more = {}) => ({id, game: "40k", locked: "2026-10-01T09:00:00Z", hash: "h" + id, setup: {fa: "Orks", fb: "Necrons", rules_version: "2026-09-20"}, forecast: {p_a: .6, p_b: .37, p_draw: .03, source: "Pip, list-adjusted"},
  forecast_data: {p_a: .5, p_b: .47, p_draw: .03}, predictions: [{id: "P1", type: "winner", statement: "Orks win", probability: .6}], ...more});
const grade = (result, more = {}) => ({items: {}, outcome: {result, by: "you", at: "2026-10-02T00:00:00Z"}, timing: {start: "2026-10-01T10:00:00Z"}, ...more});
const page = async (forecasts, grades = {}) => { const db = {}; for (const f of forecasts) db["forecasts/" + f.id] = f; for (const [k, g] of Object.entries(grades)) db["grades/" + k] = g; const p = await open({db, hash: "#ledger"}); await p.wait(20); return p; };

test("131: a draw alone protects a forecast after a reload; an ungraded one can be removed and brought back", async () => {
  const p = await page([fc("f1"), fc("f2")], {f1: grade("draw")});
  assert.equal(p.run('WHForecastLedger.counted(shownGrade("f1"))'), true); assert.equal(p.run('WHForecastLedger.counted(shownGrade("f2"))'), false);
  const btn = id => p.q(`[data-saved-remove="forecasts"][data-saved-id="${id}"]`), click = async sel => { p.q(sel).click(); await p.wait(20); };
  assert.equal(btn("f1"), null); btn("f2").click(); await p.wait(5); await click("[data-saved-yes]"); assert.equal(p.db.docs["forecasts/f2"], undefined);
  await click("[data-saved-undo]"); assert.equal(p.db.docs["forecasts/f2"].id, "f2");
  // a result that arrives from another tab after the page was drawn still protects it
  btn("f2").click(); await p.wait(5); p.db.docs["grades/f2"] = grade("draw"); await click("[data-saved-yes]"); assert.ok(p.db.docs["forecasts/f2"]);
  p.close();
});

test("132: chances that cannot be right are refused, rounding is said, and a correction stays beside the locked numbers", async () => {
  assert.match(L.check({p_a: .8, p_b: .6, p_draw: .2}).error, /160%/);
  for (const bad of [false, " ", "likely"]) assert.equal(L.check({p_a: bad, p_b: .5, p_draw: .5}).p, null, String(bad));
  const near = L.check({p_a: .33, p_b: .33, p_draw: .33}); assert.match(near.note, /99%.*rounding/); assert.ok(Math.abs(near.p.A - 1 / 3) < 1e-9);
  const wrong = fc("f1", {forecast: {p_a: .8, p_b: .2, p_draw: .6, source: "Pip, list-adjusted"}}), p = await page([wrong], {f1: {items: {}, timing: {start: "2026-10-01T10:00:00Z"}}});
  assert.match(p.q('[data-fix="f1"]').textContent, /160%/);
  p.q('[data-fix-open="f1"]').click(); const form = p.q("[data-triple]"), fill = v => { [form.elements.p_a, form.elements.p_draw, form.elements.p_b].forEach((x, i) => { x.value = v[i]; }); form.dispatchEvent(new p.w.Event("submit", {bubbles: true, cancelable: true})); return p.wait(20); };
  await fill([80, 60, 20]); assert.equal(p.db.docs["grades/f1"].correction, undefined);
  await fill([70, 5, 25]);
  assert.equal(p.db.docs["grades/f1"].correction.p_a, .7); assert.equal(p.db.docs["forecasts/f1"].forecast.p_a, .8, "the locked numbers are untouched");
  p.close();
});

test("133: an even split at the top picks nobody and is not a wrong pick", () => {
  assert.equal(L.pick({A: .49, draw: .02, B: .49}), "");
  const rows = L.outcomes([fc("f1", {forecast: {p_a: .49, p_b: .49, p_draw: .02, source: "Pip, list-adjusted"}})], {f1: grade("A")}).rows, t = L.tally(rows, "pip");
  assert.deepEqual([t.n, t.none, t.picks, t.right], [1, 1, 0, 0]); assert.ok(t.score > 0, "its score still counts");
});

test("134: two calls on one battle are one game with a trail; two games between the same armies stay two", async () => {
  const twice = [fc("f1"), fc("f2", {locked: "2026-10-01T09:30:00Z"}), fc("f3")], g = {f1: grade("A", {battle: "f1"}), f2: grade("A", {battle: "f1"}), f3: grade("B")};
  const games = L.battles(L.outcomes(twice, g).rows);
  assert.deepEqual(games.map(r => [r.f.id, r.also.map(x => x.f.id)]), [["f2", ["f1"]], ["f3", []]]);
  const p = await page(twice, g); assert.match(p.q("[data-win-trail]").textContent, /3 forecasts on 2 games.*Counted: f2.*f1/s); assert.match(p.q("[data-win-main]").textContent, /Pip, adjusted for the lists2/); p.close();
});

test("135: a refused save changes no total, and one retry saves it once", async () => {
  const p = await page([fc("f1")]), real = p.db.doc; let writes = 0, broken = true;
  p.db.doc = id => { const r = real(id); return id.startsWith("grades/") ? {...r, set: async v => { writes++; if (broken) throw {code: "offline"}; return r.set(v); }} : r; };
  await p.change('[data-start="f1"]', "2026-11-01T10:00"); await p.wait(20); await p.change('[data-outcome="f1"]', "A"); await p.wait(20);
  assert.match(p.q('[data-pending="f1"]').textContent, /Not saved \(offline\)/); assert.equal(p.q('[data-outcome="f1"]').value, "A", "the choice is kept"); assert.equal(p.q("[data-win-main]"), null); assert.equal(p.db.docs["grades/f1"], undefined);
  broken = false; writes = 0; p.q('[data-retry-grade="f1"]').click(); await p.wait(20);
  assert.equal(writes, 1); assert.equal(p.db.docs["grades/f1"].outcome.result, "A"); assert.ok(p.q("[data-win-main]")); assert.equal(p.q("[data-pending]"), null);
  p.close();
});

test("136: periods are kept apart, small ones say so and undated ones are named", async () => {
  const p = await page([fc("f1"), fc("f2", {setup: {fa: "Orks", fb: "Necrons", rules_version: "2026-08-01"}}), fc("f3", {setup: {fa: "Orks", fb: "Necrons"}})], {f1: grade("A"), f2: grade("B"), f3: grade("A")});
  assert.match(p.q("[data-win-periods]").textContent, /2026-09-20.*2026-08-01.*no rules date recorded/s); assert.match(p.q("#lwin").textContent, /few/i);
  await p.change("[data-win-pick]", "40k|2026-08-01"); await p.wait(5);
  assert.match(p.q("[data-win-main]").textContent, /0 \/ 1/); assert.equal(p.q("[data-win-periods] tbody").rows.length, 1);
  p.close();
});

test("137: only forecasts known to be made before play count as predictions", () => {
  const f = fc("f"), at = g => L.timing(f, g);
  assert.equal(at(grade("A")), "before"); assert.equal(at(grade("A", {timing: {start: "2026-10-01T08:00:00Z"}})), "after");
  assert.equal(at(grade("A", {timing: {start: "2026-10-01T10:00:00Z", seen: "yes"}})), "after"); assert.equal(at({outcome: {result: "A"}}), "unknown");
  assert.equal(at({record: {date: "2026-10-01"}}), "unknown", "the day alone doesn't settle a same-day game"); assert.equal(at({record: {date: "2026-10-03"}}), "before");
});
