// Measuring lessons on exact boards (web/board_lessons.js): the route kernel against
// straight lines and walls, every verdict with a safety margin larger than the grid
// error, changed facts that flip each answer, and the SVG's text description.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const B = require("../../web/board_lessons.js");

test("routes match straight lines in the open and go around walls", () => {
  const open = {w: 20, h: 10, terrain: []};
  const d = B.routes(open, {x: 2, y: 5}, 0.5).best({x: 14, y: 5}, 0);
  assert.ok(Math.abs(d - 12) < 0.05, "open " + d);
  const diag = B.routes(open, {x: 2, y: 2}, 0.5).best({x: 10, y: 7}, 0);
  assert.ok(Math.abs(diag - Math.hypot(8, 5)) / Math.hypot(8, 5) < 0.015, "diagonal " + diag);
  const wall = {w: 20, h: 10, terrain: [{x: 7, y: 0, w: 1, h: 8}]};
  const around = B.routes(wall, {x: 2, y: 5}, 0.5).best({x: 14, y: 5}, 0);
  assert.ok(around > 13.5, "around " + around);
  const sealed = {w: 20, h: 10, terrain: [{x: 7, y: 0, w: 1, h: 10}]};
  assert.equal(B.routes(sealed, {x: 2, y: 5}, 0.5).best({x: 14, y: 5}, 0), Infinity);
  // A no-go circle blocks a lane narrower than the moving base.
  const lane = B.routes(open, {x: 2, y: 5}, 0.5, [{x: 10, y: 1.5, r: 3}, {x: 10, y: 8.5, r: 3}]).best({x: 18, y: 5}, 0);
  assert.ok(Math.abs(lane - 16) < 0.05, "lane " + lane);
  assert.equal(B.routes(open, {x: 2, y: 5}, 0.5, [{x: 10, y: 2, r: 3.2}, {x: 10, y: 8, r: 3.2}]).best({x: 18, y: 5}, 0), Infinity);
  assert.equal(B.routes({w: 20, h: 8, terrain: []}, {x: 2, y: 4}, 0.5, [{x: 10, y: 1, r: 3.5}, {x: 10, y: 7, r: 3.5}]).best({x: 18, y: 4}, 0), Infinity);
});

test("every lesson verdict holds with a margin and each changed fact flips it", () => {
  for (const game of ["40k", "aos"]) {
    const L = B.lessons(game), by = k => L.filter(x => x.kind === k);
    const reach = by("reach");
    assert.deepEqual(reach.map(x => x.result.count), [2, 5]);
    for (const x of reach) assert.ok(x.result.margin >= 0.3, "reach margin " + x.result.margin);
    const screen = by("screen");
    assert.deepEqual(screen.map(x => x.result.reaches), [false, true]);
    assert.ok(screen[1].result.margin >= 0.5);
    const contact = by("contact");
    for (const x of contact) {
      assert.notEqual(x.px, x.py);
      // Every gap sits at least 0.04″ from the roll boundary of either system.
      const frac = d => Math.min(Math.abs(d - Math.round(d)), Math.abs(d - Math.round(d - 0.5) - 0.5));
      assert.ok(frac(x.gx) >= 0.04 && frac(x.gy) >= 0.04, game + " " + x.gx + " " + x.gy);
    }
    // First position: X's centre is farther but its edge is closer and it is more likely.
    assert.ok(contact[0].cx > contact[0].cy && contact[0].gx < contact[0].gy && contact[0].px > contact[0].py);
    assert.ok(contact[1].py > contact[1].px);
    const ctl = by("control");
    assert.deepEqual(ctl.map(x => x.keepOut.own > x.keepOut.enemy), [true, false]);
    assert.deepEqual(ctl.map(x => x.before.own > x.before.enemy), [true, true]);
    for (const x of ctl) for (const m of x.board.models) {
      const d = Math.hypot(m.x - x.board.marker.x, m.y - x.board.marker.y) - m.r - B.RANGE;
      assert.ok(Math.abs(d) >= 0.4, "model near the range edge " + d);
    }
  }
});

test("practice cases carry the board, a grade and plain explanations", () => {
  const out = [];
  B.cases({game: "aos", own: [{name: "Ardboyz"}], enemy: [{name: "Blood Knights"}]}, (...a) => out.push(a));
  assert.equal(out.length, 8);
  for (const a of out) {
    assert.equal(a[0], "Measuring");
    assert.ok(a[10].board && ["exact", "conditional"].includes(a[10].grade));
    assert.doesNotMatch(a[6], /NaN|undefined|Infinity/);
  }
  assert.match(out[2][2], /no closer than 3″/);
  const svg = B.svg(out[0][10].board);
  assert.match(svg, /role="img"/);
  assert.match(svg, /Solid terrain from 7, 2.5/);
  assert.doesNotMatch(B.svg({w: 2, h: 2, terrain: [], marker: {x: 1, y: 1, label: "<b>"}, models: []}), /<b>/);
});
