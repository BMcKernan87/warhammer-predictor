// Terrain blocks in "Moves from where the game stands" (web/live_ground.js, web/live_board.js).
const {test} = require("node:test"), assert = require("node:assert/strict");
const G = require("../../web/live_ground.js"), L = require("../../web/live_board.js");
const wall = {x: 10, y: 28, w: 24, h: 2}, near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const g = G.make({width: 44, height: 60, blocks: [wall]});

test("a block stops a line through it, not one along its edge or past its corner", () => {
  assert.equal(g.sees([22, 20], [22, 40]), false);
  assert.equal(g.sees([5, 20], [5, 40]), true);
  assert.equal(g.sees([10, 20], [10, 40]), true);      // along the left edge
  assert.equal(g.sees([22, 29], [22, 40]), true);      // a group standing in the block looks out of it
  assert.equal(G.crosses(wall, [8, 30], [12, 26]), false);  // touches one corner only
});
test("groups walk round a block unless they may go through it", () => {
  near(g.walk([22, 20], [22, 40], true), 20);
  const round = g.walk([22, 20], [22, 40], false);
  // by the padded corner (9.75, 27.75) and (9.75, 30.25)
  near(round, 2 * Math.hypot(12.25, 7.75) + 2.5 + (Math.hypot(12.25, 9.75) - Math.hypot(12.25, 7.75)));
  assert.equal(G.make({width: 44, height: 60, blocks: [{x: 0, y: 28, w: 44, h: 2}]}).walk([22, 20], [22, 40], false), Infinity);
});
test("a shooter looks for the closest place within its Move that sees the target", () => {
  assert.equal(g.firing([22, 20], [22, 40], 6, false), null);
  const f = g.firing([12, 26], [12, 40], 6, false);
  assert.ok(f && g.sees(f.pos, [12, 40]) && g.walk([12, 26], f.pos, false) <= 6 + 1e-6);
  const open = g.firing([5, 20], [5, 40], 6, false); near(open.d, 14);
});
test("typed blocks are checked", () => {
  assert.deepEqual(G.parse("10, 28, 24, 2\n\n1 2 3 4", 44, 60).blocks.length, 2);
  assert.match(G.parse("10, 28, 40, 2", 44, 60).error, /Line 1/); assert.match(G.parse("a, b, c, d", 44, 60).error, /four numbers/);
});

let n = 0;
const u = (name, o = {}) => ({key: "k" + (++n), name, models: 10, points: 100, holds: o.oc ?? 0, move: o.move ?? 6, single: true, defence: {wounds: 10},
  U: {lone: true, fly: o.fly, traits: o.traits, members: [{unit: {keywords: o.kw || ["VEHICLE"]}}], weapons: [{list: [{melee: true}, ...(o.range ? [{melee: false, range: o.range}] : [])]}]}, ranged: o.ranged || 0, melee: o.melee || 0});
const E = {volley: (a, t, reach) => ({ranged: reach > 24 ? 0 : a.ranged, melee: a.melee})};
const board = (x = {}) => ({er: 2, gap: 8, width: 44, height: 60, markers: [{id: "M1", name: "Far", pos: [22, 40]}], ...x}), at = pos => ({where: "table", pos});
const go = (A, B, units, b, game = "40k") => L.rank({game, E, units: {A, B}, board: b, state: {round: 2, turn: "A", score: {A: 0, B: 0}, units}});

test("no blocks: exactly the ranking without terrain", () => {
  const A = [u("Gun", {range: 24, ranged: .8, oc: 5})], B = [u("Theirs")], units = {A1: at([22, 20]), B1: at([22, 38])};
  const a = go(A, B, units, board()), b = go(A, B, units, board({blocks: []}));
  assert.deepEqual(a, b); assert.equal(a.ground, false); assert.ok(a.moves.some(m => m.kind === "attack"));
});
test("a shot through a block is not offered, and the page says who is out of sight", () => {
  const A = [u("Gun", {range: 24, ranged: .8})], B = [u("Theirs", {range: 24, ranged: .8})], units = {A1: at([22, 20]), B1: at([22, 38])};
  const r = go(A, B, units, board({blocks: [wall]}));
  assert.ok(!r.moves.some(m => /^Shoot/.test(m.label))); assert.deepEqual(r.unseen.map(x => x.unit + ">" + x.name), ["Gun>Theirs"]);
  assert.ok(!r.moves.some(m => m.kind === "keep"), "an enemy that can't see it is no danger");
  const side = go(A, B, {A1: at([11, 26]), B1: at([11, 38])}, board({blocks: [wall]})).moves.find(m => /^Shoot/.test(m.label));
  assert.match(side.why, /has to move first to see it/);
});
test("walking and charging go round, except for groups that pass through", () => {
  const units = {A1: at([22, 26]), B1: at([22, 34])}, B = [u("Theirs")], charge = r => r.moves.find(m => /^Charge/.test(m.label));
  const tank = [u("Tank", {melee: .9, oc: 5, move: 6})], foot = [u("Foot", {melee: .9, oc: 5, move: 6, kw: ["INFANTRY"]})];
  assert.ok(charge(go(tank, B, units, board()))); assert.ok(!charge(go(tank, B, units, board({blocks: [wall], dense: true}))));
  assert.match(charge(go(foot, B, units, board({blocks: [wall], dense: true}))).why, /works 100%/);
  assert.ok(!charge(go(foot, B, units, board({blocks: [wall], dense: false}))));
  const aos = f => charge(go([u("Riders", {melee: .9, fly: f})], B, units, board({blocks: [wall]}), "aos"));
  assert.ok(aos(true)); assert.ok(!aos(false));
  assert.equal(L.walksThrough({U: {members: [{unit: {keywords: ["Infantry"]}}, {unit: {keywords: ["Mounted"]}}]}}, "40k", true), false);
});
test("AoS units that roll three charge dice use them", () => {
  assert.equal(L.pCharge(7), 21 / 36); assert.equal(L.pCharge(3, 3), 1); assert.equal(L.pCharge(18, 3), 1 / 216);
  const r = go([u("Wings", {melee: .9, traits: {chargeDice: 3}})], [u("Theirs")], {A1: at([22, 10]), B1: at([22, 27])}, board({er: .5}), "aos");
  assert.match(r.moves.find(m => /^Charge/.test(m.label)).why, /on three dice that works 50%/);
});
test("a charge ends beside its target without crossing the block", () => {
  const o = {game: "40k", E, units: {A: [u("Tank", {melee: .5, move: 14})], B: [u("Theirs")]}, board: board({blocks: [wall]}), state: {round: 2, turn: "A", score: {A: 0, B: 0}, units: {A1: at([12, 26]), B1: at([12, 33])}}};
  const m = L.rank(o).moves.find(x => /^Charge/.test(x.label)), s = L.apply(o, m), G2 = G.make({width: 44, height: 60, blocks: [wall]});
  near(Math.hypot(s.units.A1.pos[0] - 12, s.units.A1.pos[1] - 33), 1, .3); assert.ok(!G2.inside(s.units.A1.pos)); assert.ok(G2.sees(s.units.A1.pos, [12, 33]));
});

test("a reserve point clears every screen, the table edge and terrain, with a footprint check", () => {
  const A = [u("Reserve", {oc: 5})], B = [u("Screen")], units = {A1: {where: "reserve"}, B1: at([16, 40])};
  const boxed = go(A, [...B, u("Second")], {...units, B2: at([28, 40])}, board());
  assert.equal(boxed.moves.length, 0); assert.match(boxed.checkReserve, /measure the full footprint/);
  const open = go(A, B, units, board()).moves[0];
  assert.deepEqual(open.act.to, [25, 40]); assert.match(open.why, /Footprint unknown/);
  assert.equal(go(A, [...B, u("Unknown")], units, board()).moves.length, 0);
  assert.equal(go(A, B, units, board({width: 23})).moves.length, 0);
  assert.equal(go(A, B, units, board({blocks: [{x: 23, y: 37, w: 3, h: 6}]})).moves.length, 0);
});

test("the shot, marker loss and return fire share a 6-inch firing move", () => {
  const o = {game: "40k", E, board: board({markers: [{id:"M1", name: "Home", pos: [22, 10]}]}),
    units: {A: [u("Gun", {range:24, ranged:1, oc:1})], B: [u("Target"), u("Reply", {range:24, ranged:.4, move:0})]},
    state: {turn: "A", units: {A1: at([22,10]), B1: at([22,40]), B2: at([22,40])}}};
  const shot = L.rank(o).moves.find(x => x.act.target === "B1");
  assert.deepEqual(shot.act.to, [22,16]); assert.equal(shot.act.distance,24);
  assert.match(shot.why,/Move 6.*Reply/); assert.ok(shot.factors.some(f=>f.label.includes("gives up Home")));
  assert.deepEqual(L.apply(o,shot).units.A1.pos, [22,16]);
  const reply=L.reply(o,shot);
  assert.equal(reply.markers[0].holder,null);
  assert.ok(reply.moves.some(m=>m.act.how==="shoot" && m.id==="B2"));
  o.state.units.B1.pos=[22,34];
  assert.match(L.rank(o).moves.find(x=>x.act.target==="B1").why,/Stay at/);
  o.units.A[0].U.weapons[0].list.push({range:18});
  o.E={volley:(a,t,d)=>({ranged:a.name==="Gun" && d>18 ? .6 : a.ranged, melee:0})};
  assert.match(L.rank(o).moves.find(x=>x.act.target==="B1").why,/Standing still.*60%/);
});

test("control, risk and the response use a reachable endpoint on the disk", () => {
  const o = {game: "40k", E, board:board(), units: {A: [u("Tank", {oc:2})], B: [u("Gun", {range:10, ranged:1, move:0})]},
    state: {turn:"A", units:{A1:at([22,31]), B1:at([22,49])}}};
  const m = L.rank(o).moves.find(x=>x.kind==="marker");
  assert.deepEqual(m.act.to,[22,37]); assert.equal(m.act.moved,6);
  assert.equal(m.factors.some(f=>/Gun/.test(f.label)),false);
  assert.deepEqual(L.apply(o,m).units.A1.pos,[22,37]);
  const reply = L.reply(o,m);
  assert.equal(reply.markers[0].holder,"A");
  assert.equal(reply.moves.some(x=>x.act.how==="shoot"),false);
  o.board = board({blocks:[{x:21,y:36,w:2,h:2}]});
  const detour=L.rank(o).moves.find(x=>x.kind==="marker");
  assert.ok(detour.act.conditional && detour.act.moved>6);
  assert.notDeepEqual(detour.act.to,[22,37]);
  assert.ok(!G.make(o.board).inside(detour.act.to));
  assert.match(detour.why,/advance/);
  o.board = board({blocks:[{x:0,y:34,w:44,h:2}]});
  assert.equal(L.rank(o).moves.some(x=>x.kind==="marker"),false);
});
