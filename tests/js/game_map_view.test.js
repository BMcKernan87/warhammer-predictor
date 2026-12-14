"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const V = require("../../web/game_map_view.js");
const doc = (f, opts) => new JSDOM(V.render(f, opts)).window.document;
const unit = (id, patch = {}) => ({id, name: "Unit " + id, side: "A", pos: [12, 10], region: "centre", status: "active", evidence: "Position recorded", observedAt: 0, locationKind: "recorded", note: "", ...patch});
const frame = patch => ({mode: "measured", width: 60, height: 44, system: "40k", stepIndex: 2, round: 1, phase: "Movement", names: {A: "Faction A", B: "Faction B"}, units: [], objectives: [], terrain: [], zones: [], action: {}, warnings: [], ...patch});

test("measured mode plots only supplied positions and separates reserve, destroyed and unknown units", () => {
  const f = frame({units: [unit("a"), unit("b", {side: "B", pos: null, region: "left"}), unit("c", {status: "reserve"}), unit("d", {status: "destroyed"}), unit("e", {pos: [61, 10]})], objectives: [{id: "o1", name: "Centre", pos: [30, 22], owner: "unknown"}, {id: "o2", name: "Left", region: "left", owner: "B"}], action: {actorId: "a", kind: "move"}});
  const d = doc(f);
  assert.equal(d.querySelectorAll("svg .pip-gmap-token").length, 1);
  assert.equal(d.querySelector("svg .pip-gmap-token").getAttribute("data-game-map-unit"), "a");
  assert.equal(d.querySelectorAll(".is-unknown-tray button").length, 2);
  assert.equal(d.querySelector(".is-reserve-tray button").getAttribute("data-game-map-unit"), "c");
  assert.equal(d.querySelector(".is-destroyed-tray button").getAttribute("data-game-map-unit"), "d");
  assert.equal(d.querySelectorAll("svg .pip-gmap-objective").length, 1);
  assert.match(d.querySelector(".pip-gmap-objectives").textContent, /O2 · Left · Control recorded for Faction B · Position unknown/);
  assert.match(d.querySelector(".pip-gmap-detail").textContent, /Last observed at step 1/);
  assert.equal(d.querySelector(".is-destroyed-tray .pip-gmap-badge").textContent, "4");
  assert.match(d.querySelector("figcaption").textContent, /size does not represent model bases/);
});

test("schematic slots require a named region and never use raw coordinates as invented diagram positions", () => {
  const f = frame({mode: "schematic", width: null, height: null, units: [unit("a"), unit("b", {region: null}), unit("c", {region: "right", pos: null, locationKind: "inferred"})]});
  const d = doc(f, {focus: "c"});
  assert.equal(d.querySelectorAll("svg .pip-gmap-region").length, 5);
  assert.equal(d.querySelectorAll("svg .pip-gmap-token").length, 2);
  assert.equal(d.querySelector(".is-unknown-tray button").getAttribute("data-game-map-unit"), "b");
  assert.match(d.querySelector("figcaption").textContent, /Token slots are not tabletop coordinates/);
  assert.match(d.querySelector(".pip-gmap-detail").textContent, /Inferred location · Right region/);
  assert.equal(d.querySelector('svg [data-game-map-unit="c"] text').textContent, "3");
  assert.equal(d.querySelector('button[data-game-map-unit="c"] .pip-gmap-badge').textContent, "3");
  assert.equal(d.querySelector(".pip-gmap-scale"), null);
});

test("known board size is required for measured geometry; non-finite data never enters SVG attributes", () => {
  for (const patch of [{width: null}, {height: 0}, {width: Infinity}, {width: 1e-300, height: 1e300}]) {
    const s = V.render(frame({...patch, units: [unit("a", {pos: [NaN, Infinity], region: null})]}));
    assert.match(s, /Schematic regions/);
    assert.doesNotMatch(s, /(?:="[^"<>]*)(?:NaN|Infinity)/);
  }
  assert.doesNotThrow(() => V.render(null));
});

test("movement paths and endpoint-only displacement have different claims, and invalid routes are not plotted", () => {
  const f = frame({units: [unit("a", {pos: [14, 10]})], action: {kind: "move", actorId: "a", from: [12, 10], to: [14, 10], path: []}});
  let d = doc(f);
  assert.ok(d.querySelector(".pip-gmap-link.is-endpoints"));
  assert.match(d.querySelector("figcaption").textContent, /recorded endpoints only; route unknown/);
  f.action.path = [[12, 10], [12, 12], [14, 10]];
  d = doc(f);
  assert.ok(d.querySelector(".pip-gmap-link.is-route"));
  assert.equal(d.querySelector(".pip-gmap-link.is-endpoints"), null);
  assert.match(d.querySelector("figcaption").textContent, /supplied movement path/);
  f.action.path = [[12, 10], [70, 10]];
  f.action.from = null;
  d = doc(f);
  assert.equal(d.querySelector(".pip-gmap-link"), null);
});

test("current action remains readable without locations and focus works from accessible map and roster controls", () => {
  const f = frame({units: [unit("a", {pos: null, region: null}), unit("b", {side: "B", pos: null, region: null})], action: {kind: "attack", actorId: "a", targetId: "b"}});
  const d = doc(f, {focus: "b"});
  assert.match(d.querySelector(".pip-gmap-action").textContent, /Attack.*Unit a.*Unit b/);
  assert.match(d.querySelector(".pip-gmap-detail").textContent, /2 · Unit b/);
  assert.equal(d.querySelector('.is-unknown-tray [data-game-map-unit="b"]').getAttribute("aria-pressed"), "true");
  const map = doc(frame({units: [unit("a")], action: {actorId: "a"}}));
  assert.equal(map.querySelector("svg").getAttribute("role"), "group");
  const token = map.querySelector("svg [data-game-map-unit]");
  assert.equal(token.getAttribute("role"), "button");
  assert.equal(token.getAttribute("tabindex"), "0");
  assert.equal(token.getAttribute("aria-pressed"), "true");
  assert.match(token.getAttribute("aria-label"), /Select unit details/);
  assert.equal(map.querySelector("svg animate, svg animateTransform"), null);
});

test("all record strings and identifiers are escaped in text and attributes", () => {
  const bad = '\"><img src=x onerror="throw 1"><script>throw 2</script>';
  const f = frame({units: [unit(bad, {name: bad, evidence: bad, note: bad})], names: {A: bad, B: bad}, phase: bad, action: {actorId: bad, target: bad}, objectives: [{id: "o", name: bad, evidence: bad, pos: [30, 20], owner: "A"}], terrain: [{x: 2, y: 2, w: 3, h: 4, name: bad}], warnings: [bad]});
  const d = doc(f, {focus: bad});
  assert.equal(d.querySelector("script,img,[onerror]"), null);
  assert.equal(d.querySelector("svg [data-game-map-unit]").getAttribute("data-game-map-unit"), bad);
  assert.ok(d.querySelector(".pip-gmap-detail").textContent.includes(bad));
  assert.ok(d.querySelector(".pip-gmap-notes").textContent.includes(bad));
});

test("crowded measured points keep their coordinates while every numbered badge stays distinct", () => {
  const f = frame({units: [unit("a"), unit("b", {side: "B"}), unit("c", {pos: [12.5, 10]})], action: {kind: "move", actorId: "a", targetId: "b", from: [8, 10], to: [12, 10]}});
  const original = JSON.stringify(f), d = doc(f);
  assert.equal(JSON.stringify(f), original, "label placement cannot alter the frame");
  assert.equal(d.querySelectorAll("svg .pip-gmap-token").length, 3);
  assert.equal(d.querySelectorAll("svg .pip-gmap-pin").length, 3);
  assert.deepEqual([...d.querySelectorAll(".pip-gmap-pin")].map(p => p.getAttribute("data-game-map-position")), ["12,10", "12,10", "12.5,10"]);
  const points = [...d.querySelectorAll(".pip-gmap-token")].map(t => t.getAttribute("transform").match(/[-\d.]+/g).map(Number));
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++)
    assert.ok(Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]) > 87.9, "badge labels must not overlap");
  const endpoint = d.querySelector(".is-endpoints polyline").getAttribute("points").split(" ").at(-1);
  assert.equal(endpoint, "216.8,185.333", "move overlay must still end at the supplied position");
  assert.match(d.querySelector("figcaption").textContent, /Small pins mark crowded positions/);
  assert.doesNotMatch(d.querySelector(".pip-gmap-action").textContent, /toward/);
});
