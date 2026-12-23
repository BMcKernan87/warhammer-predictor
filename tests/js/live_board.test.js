// Moves from the board as it stands (web/live_board.js), on a stand-in damage engine and a small board.
const {test} = require("node:test"), assert = require("node:assert/strict");
const L = require("../../web/live_board.js"), G = require("../../web/gauntlet.js");
let n = 0;
const u = (name, o = {}) => ({key: "k" + (++n), name, models: o.models ?? 10, points: o.points ?? 100, holds: o.oc ?? 10, move: o.move ?? 6, single: true,
  defence: {wounds: o.wounds ?? 10}, U: {lone: true, weapons: [{list: [{melee: true}, ...(o.range ? [{melee: false, range: o.range}] : [])]}]}, ranged: o.ranged || 0, melee: o.melee || 0});
const E = {volley: (a, t, reach) => ({ranged: reach > 24 ? 0 : a.ranged, melee: a.melee, best: Math.max(a.ranged, a.melee)})};
const board = {er: 2, gap: 8, markers: [{id: "M1", name: "Centre", pos: [22, 30]}, {id: "M2", name: "Home", pos: [22, 10]}]};
const at = (pos, x = {}) => ({where: "table", pos, ...x});
const go = (A, B, units, x = {}) => L.rank({game: "40k", E, units: {A, B}, board, state: {round: 2, turn: "A", score: {A: 0, B: 0}, units, ...x}});

test("losses change control and what a unit removes", () => {
  const A = [u("Mine", {melee: .4})], B = [u("Theirs")];
  const full = go(A, B, {A1: at([22, 30]), B1: at([22, 32])}).markers[0];
  assert.deepEqual([full.A, full.B, full.holder], [10, 10, null]);
  const hurt = go(A, B, {A1: at([22, 30], {left: 4}), B1: at([22, 32])}).markers[0];
  assert.deepEqual([hurt.A, hurt.B, hurt.holder], [4, 10, "B"]);
  const X = L.unit({...A[0], i: 1}, "A", at([0, 0], {left: 5}), "40k"), T = L.unit({...B[0], i: 1}, "B", at([0, 0], {left: 5}), "40k");
  assert.equal(L.hit(E, X, T, "melee"), .4);             // half the attacks into half a target
  const one = L.unit({...u("Tank", {models: 1, wounds: 12}), i: 1}, "A", at([0, 0], {left: 3}), "40k");
  assert.deepEqual([one.guns, one.body, one.oc], [1, .25, 10]);   // a wounded single model keeps its attacks
});
test("a marker in reach is offered, one out of reach is not, and leaving a marker costs", () => {
  const near = go([u("Mine")], [u("Theirs")], {A1: at([22, 22]), B1: at([40, 58])});
  assert.match(near.moves[0].label, /Move Mine onto Centre/);
  assert.ok(!go([u("Mine")], [u("Theirs")], {A1: at([22, 58]), B1: at([40, 58])}).moves.some(m => /Home/.test(m.label)));
  const leave = go([u("Mine", {move: 20})], [u("Theirs", {move: 20})], {A1: at([22, 30]), B1: at([22, 50])}).moves.find(m => /Home/.test(m.label));
  assert.ok(!leave || leave.factors.some(f => /gives up Centre/.test(f.label) && f.pts < 0));
});
test("shooting uses range, charging uses its odds", () => {
  const A = [u("Gun", {range: 24, ranged: .8, move: 6, oc: 0}), u("Axe", {melee: .9, move: 6, oc: 0})], B = [u("Theirs")];
  const r = go(A, B, {A1: at([0, 0]), A2: at([0, 43]), B1: at([0, 30])});
  assert.ok(r.moves.some(m => m.label === "Shoot Theirs with Gun"));
  assert.match(r.moves.find(m => m.label === "Charge Theirs with Axe").why, /works 58% of the time/);   // 13" less a 6" move leaves 7: 21 of 36
});
test("the score changes the weight of markers late in the game, and reserves wait for round 2", () => {
  const units = {A1: at([22, 22]), A2: {where: "reserve"}, B1: at([40, 58])}, A = [u("Mine"), u("Reserve", {move: 6})], B = [u("Theirs")];
  const level = go(A, B, units, {round: 5}), behind = go(A, B, units, {round: 5, score: {A: 10, B: 30}});
  const partial = go(A,B,units,{round:5,score:{A:12,B:null}});
  assert.equal(partial.lead,null);
  assert.deepEqual(partial.mood,[]);
  assert.equal(partial.moves[0].score,level.moves[0].score);
  assert.equal(go(A,B,units,{round:5,score:{A:12,B:0}}).lead,12);
  assert.ok(behind.moves[0].score > level.moves[0].score); assert.match(behind.mood[0], /20 VP behind/);
  assert.ok(level.moves.some(m => /Bring Reserve in/.test(m.label)));
  assert.ok(!go(A, B, units, {round: 1}).moves.some(m => /Bring/.test(m.label)));
});
test("groups with no place are left out and counted", () => {
  const r = go([u("Mine"), u("Nowhere")], [u("Theirs")], {A1: at([22, 22]), B1: at([40, 58])});
  assert.deepEqual(r.unplaced, ["A2"]); assert.ok(r.moves.every(m => m.unit !== "Nowhere"));
  const t = L.text(r, {names: {A: "X", B: "Y"}, units: {A: [u("Mine"), u("Nowhere")], B: [u("Theirs")]}, state: {score: {A: 0, B: 0}, units: {A1: at([22, 22])}}});
  assert.match(t, /Nowhere \(not placed/); assert.match(t, /not a prediction/);
});
test("the engine drops ranged weapons that do not reach", () => {
  const seen = [], eng = {unitFacts: m => m.map(x => x), volleyDamage: U => { seen.push(U.weapons[0].list.length); return {ranged: 1, melee: 0, share: .1}; }};
  const en = G.engine("40k", {engine: eng}), [a] = en.units([{name: "a", members: [{}], lone: true, defence: {wounds: 10}, weapons: [{list: [{melee: true}, {range: 12}, {range: 36}]}]}]);
  en.volley(a, a); en.volley(a, a, 20); assert.deepEqual(seen, [3, 2]);
});
test("a reply is worked out on the board the move leaves", () => {
  const A = [u("Mine", {move: 10}), u("Axe", {melee: .5, move: 8})], B = [u("Theirs", {move: 12, oc: 30})], state = {round: 2, turn: "A", score: {A: 0, B: 0}, units: {A1: at([22, 20]), A2: at([10, 40]), B1: at([22, 44])}};
  const o = {game: "40k", E, units: {A, B}, board: {...board, width: 44, height: 60}, state}, r = L.rank(o), go1 = r.moves.find(m => /Move Mine onto Centre/.test(m.label)), copy = JSON.stringify(state);
  const s2 = L.apply(o, go1); assert.deepEqual(s2.units.A1.pos, [22, 27]); assert.equal(s2.turn, "B"); assert.equal(JSON.stringify(state), copy);
  const rep = L.reply(o, go1); assert.match(rep.moves[0].label, /Move Theirs onto Centre/); assert.equal(rep.net, Math.round((go1.score - rep.moves[0].score) * 10) / 10);
  const axe = L.rank({...o, state: {...state, units: {...state.units, A2: at([22, 40])}}}).moves.find(m => /^Charge Theirs with Axe/.test(m.label));
  const s3 = L.apply({...o, state: {...state, units: {...state.units, A2: at([22, 40])}}}, axe); assert.equal(s3.units.B1.left, 5); assert.deepEqual(s3.units.A2.pos, [22, 43]);
});
test("a practice position is repeatable, offers choices, and never marks an answer in the record", () => {
  const zone = y => ({poly: [[0, y], [44, y], [44, y + 14], [0, y + 14]]}), inside = (z, x, y) => y >= z.poly[0][1] && y <= z.poly[2][1];
  const mk = () => Array.from({length: 6}, (_, i) => u("U" + i, {move: 6 + i, melee: .1 * i, ranged: i % 2 ? .5 : 0, range: i % 2 ? 24 : 0, points: 60 + 20 * i}));
  const o = {game: "40k", E, units: {A: mk(), B: mk()}, board: {...board, width: 44, height: 60, zones: {A: zone(0), B: zone(46)}}};
  const x = L.exercise(o, "A", 7, inside), y = L.exercise(o, "A", 7, inside);
  assert.ok(x && x.options.length >= 3); assert.deepEqual(x, y);
  assert.equal(new Set(x.options.map(m => m.id)).size, x.options.length); assert.ok(x.options.every(m => m.reply.moves.length >= 2 && m.reply.net <= x.best.reply.net));
  const src = require("fs").readFileSync(require("path").join(__dirname, "../../web/live_board.js"), "utf8");
  assert.doesNotMatch(src, /WHRecord|recordAttempt/);
});
