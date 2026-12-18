// List reader regressions found while testing the page. Run: node tests/js/listparse.test.js
const LP = require("../../web/listparse.js"), assert = require("assert"), R = require("./fixtures/mini_rules.json");
const parse = t => LP.parse(R, t, "40k").found;
// a unit with no count gets its datasheet size ("10 models"), not 1
assert.deepStrictEqual(parse("Kasrkin").map(e => e.models), [10], "default model count");
// "X leading 5 Y" creates the bodyguard and attaches the leader
let f = parse("Abaddon the Despoiler leading 5 Chosen");
assert.deepStrictEqual(f.map(e => [e.unit.name, e.role]), [["Abaddon The Despoiler", "leader"], ["Chosen", "bodyguard"]], "inline bodyguard");
// without a count it links to the unit listed elsewhere instead of creating a second one
f = parse("Abaddon the Despoiler leading Chosen\n5 Chosen");
assert.strictEqual(f.length, 2, "no duplicate bodyguard");
// "(General)" marks the warlord
assert.strictEqual(parse("Abaddon the Despoiler (General)")[0].warlord, true, "(General)");
// a line count plus model bullets is not counted twice
assert.strictEqual(parse("5 Intercessor Squad\n• 5x Intercessor\n• 4x Bolt rifle")[0].models, 5, "no double count");
// bullet-style unit lines under headings (AoS app style) are units, not wargear
assert.deepStrictEqual(parse("Regiment 1\n• Captain (General)\n• 5 Intercessor Squad").map(e => e.unit.name), ["Captain", "Intercessor Squad"], "bullet units");
// an enhancement before "leading" still creates the bodyguard (found in the Tabletop Titans validation, 2026-11-30)
f = parse("Captain (Enhancement: Imperium's Sword) leading 5 Intercessor Squad");
assert.deepStrictEqual(f.map(e => [e.unit.name, e.role, e.enh || null]), [["Captain", "leader", "Imperium's Sword"], ["Intercessor Squad", "bodyguard", null]], "enhancement then leading");
// two characters leading one unit both join it
f = parse("Captain and Abaddon the Despoiler leading 5 Chosen");
assert.deepStrictEqual(f.map(e => [e.unit.name, e.role, e.group]), [["Captain", "leader", 1], ["Chosen", "bodyguard", 1], ["Abaddon The Despoiler", "leader", 1]], "two leaders");
// "A (Enhancement: X) and B leading N Unit": the enhancement stays on A and B still joins
f = parse("Captain (Enhancement: Imperium's Sword) and Abaddon the Despoiler leading 5 Chosen");
assert.deepStrictEqual(f.map(e => [e.unit.name, e.enh || null, e.group]), [["Captain", "Imperium's Sword", 1], ["Chosen", null, 1], ["Abaddon The Despoiler", null, 1]], "enhancement then second leader");
// "Ancient (supporting Squad)" joins that squad as its Support character
f = parse("Captain leading 5 Intercessor Squad\nAbaddon the Despoiler (supporting Intercessor Squad)");
assert.deepStrictEqual(f.map(e => [e.unit.name, e.role, e.group]), [["Captain", "leader", 1], ["Intercessor Squad", "bodyguard", 1], ["Abaddon The Despoiler", "support", 1]], "support character");
// expensive single models are units, not army totals (outside review 2026-12-17: 500+ points were dropped silently)
for (const p of [499, 500, 620, 800, 1200])
  assert.deepStrictEqual(LP.parse(R, `Test Army\nStrike Force (2000 points)\nCaptain (${p} points)\n1x Kasrkin (${p} pts)`, "40k").found.map(e => [e.unit.name, e.pts]),
    [["Captain", p], ["Kasrkin", p]], "expensive unit at " + p);
// army titles and totals at 500+ are still not units
assert.deepStrictEqual(LP.parse(R, "My Kasrkin list (2000 points)\nTotal (1995 pts)\nCaptain (80 points)", "40k").found.map(e => e.unit.name), ["Captain"], "titles skipped");
const AR = {faction: "Test Host", units: [{name: "Mega-Gargant", stats: {UnitSize: "1"}, keywords: ["Monster"]}, {name: "Ardboyz", stats: {UnitSize: "10"}, keywords: []}], faction_rules: []};
assert.deepStrictEqual(LP.parse(AR, "Test Host (2000 points)\nGeneral's Regiment\nMega-Gargant (620 points)\nArdboyz (150 points)", "aos").found.map(e => [e.unit.name, e.pts]),
  [["Mega-Gargant", 620], ["Ardboyz", 150]], "AoS expensive unit");
console.log("list reader: all checks passed");
