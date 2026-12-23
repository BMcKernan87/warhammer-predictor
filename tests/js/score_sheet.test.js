// Score sheet: blank is not zero, patterns only use rounds recorded for both sides,
// and tabletop mode edits the sheet, command points and once-per-battle ticks of today's game.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const X = require("../../web/score_sheet.js"), T = require("../../web/tabletop.js"), W = require("../../web/coach_record.js");
const side = (p, s) => ({p, s}), game = (id, rounds) => ({id, game: "40k", date: "2026-12-2" + id, sheet: X.clean({rounds})});

test("clean keeps whole numbers in range and drops the rest", () => {
  const s = X.clean({rounds: [{me: {p: "5", s: 61}, opp: {p: 1.5, s: null}, why: "constructor"}], cp: {me: 3}, used: ["a", "a", 4]});
  assert.deepEqual(s.rounds[0], {me: side(5, null), opp: side(null, null), why: ""});
  assert.deepEqual([s.cp, s.used, s.rounds.length], [{me: 3, opp: 0}, ["a"], 5]);
});
test("the pattern averages gaps, names the worst round and says when games are few", () => {
  const games = [game(1, [{me: side(5, 5), opp: side(5, 5)}, {me: side(5, 0), opp: side(10, 5), why: "marker"}]),
    game(2, [{me: side(5, 5), opp: side(0, 5)}, {me: side(5, 4), opp: side(5, 8), why: "marker"}, {me: side(9, null), opp: side(0, null)}])];
  const P = X.pattern(games, "40k");
  assert.deepEqual([P.n, P.enough, P.worst.round, P.worst.gap], [2, false, 2, -7]);
  assert.equal(P.byRound[0].gap, 2.5);
  assert.equal(P.byRound[2].n, 0, "half a round is not a round");
  assert.deepEqual(P.reasons, [{id: "marker", label: "Lost a marker", n: 2}]);
  assert.match(X.summary(P, "40k"), /round 2: −7 points.*secondary: −4\.5 a game.*lost a marker \(2\)/);
  assert.match(X.patternHtml(games, "40k"), /Fewer than 5/);
  assert.match(X.patternHtml([], "aos"), /No scores recorded yet/);
});
test("over 15 in a 40K round is questioned; AoS has no such check", () => {
  const s = X.put({}, "0.me.s", "16");
  assert.match(X.checks(s, "40k")[0], /secondary is over 15/);
  assert.deepEqual(X.checks(s, "aos"), []);
});
for (const g of ["40k", "aos"]) test("tabletop: score, command points, ticks and phase rules · " + g, async () => {
  let t = Date.UTC(2026, 11, 22, 15);
  const m = new Map(), s = W.create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}, now: () => (t += 1000)});
  s.init(); s.saveArmy({game: g, faction: "Test", name: "Mine", text: "10 Troops"});
  const asked = [];
  Object.assign(global, {WHRecord: s, WHPrep: require("../../web/prep.js"), WHScoreSheet: X, WHReminders: {atTable: async (a, phase, turn) => { asked.push([a.text, phase, turn]); return [{id: "x|Big rule", name: "Big rule", src: "Troops", text: "Do it <now>", tag: "Unit", once: true, step: "", timed: true}]; }}});
  try {
    const dom = new JSDOM('<div id="h"></div>'), host = dom.window.document.getElementById("h"), wait = () => new Promise(r => setTimeout(r, 5));
    const fire = (el, v) => { if (v !== undefined) el.value = v; el.dispatchEvent(new dom.window.Event("change", {bubbles: true})); };
    T._state().round = 1;
    T.mount(host, g);
    host.querySelector("[data-tt-start]").click();
    host.querySelector('[data-tt-add="0.me.p"][data-by="1"]').click();
    fire(host.querySelector('[data-tt-set="0.opp.s"]'), "8");
    fire(host.querySelector("[data-tt-why]"), "dice");
    host.querySelector("[data-tt-cp]").click();
    host.querySelector('[data-tt-add="cp.me"][data-by="-1"]').click();
    host.querySelector('[data-tt-turn="opp"]').click();
    await wait();
    assert.deepEqual(asked.at(-1), ["10 Troops", T.PHASES[g][0], "opp"]);
    assert.match(host.querySelector("[data-tt-now]").textContent, /Big rule.*Do it <now>/);
    const box = host.querySelector("[data-tt-used]"); box.checked = true; fire(box);
    await wait();
    assert.ok(host.querySelector("li.is-used"));
    const sheet = s.games(g)[0].sheet;
    assert.deepEqual([sheet.rounds[0].me.p, sheet.rounds[0].opp.s, sheet.rounds[0].why, sheet.used], [1, 8, "dice", ["x|Big rule"]]);
    assert.deepEqual(sheet.cp, g === "aos" ? {me: 3, opp: 4} : {me: 0, opp: 1});
    assert.match(host.querySelector(".tt-total").textContent, /You 1 – 8 them/);
    assert.equal(s.openGame(g), null, "a game with a score has started");
    const again = s.saveGame({...s.games(g)[0], result: "loss"});
    assert.equal(again.sheet.rounds[0].opp.s, 8, "saving the result keeps the sheet");
  } finally { for (const k of ["WHRecord", "WHPrep", "WHScoreSheet", "WHReminders"]) delete global[k]; }
});

test("only paired games enter each category, with partial rounds visible", () => {
  const games = [game(1, [{me: side(0, null), opp: side(10, null)}]),
    ...[2, 3, 4, 5].map(i => game(i, [{me: side(null, 0), opp: side(null, 0)}]))];
  const P = X.pattern(games, "40k");
  assert.deepEqual(P.columns, {p: -10, s: 0});
  assert.deepEqual(P.counts, {p: 1, s: 4});
  assert.equal(P.enough, false);
  assert.deepEqual(P.byRound[0], {round: 1, n: 0, gap: null, partial: 5});
  assert.match(X.patternHtml(games, "40k"), /primary: −10 a game \(1 game · small sample\).*5 partial/s);
  games[0].sheet.rounds[1].me.p = 3;
  assert.equal(X.pattern(games, "40k").columns.p, -10);
  games[0].sheet.rounds[1].opp.p = 0;
  assert.equal(X.pattern(games, "40k").columns.p, -7);
});
