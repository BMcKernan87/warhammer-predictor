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
console.log("list reader: all checks passed");
