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
// M1 lossless imports (2026-12-19): AoS app exports with curly apostrophes, bracketed points, regiment headers,
// auxiliary units and Regiments of Renown; a name read by one word is reported, and never accepted for a Regiment of Renown
{
  const IJ = {faction: "Ironjawz", units: ["Kragnos, the End of Empires", "Ardboyz", "Megaboss on Maw-Krusha", "Brutes", "Gore-gruntas", "Bossrokk Tower", "Maw-grunta with Hakkin’ Krew"]
    .map(name => ({name, stats: {UnitSize: name === "Ardboyz" ? "10" : name === "Brutes" ? "5" : name === "Gore-gruntas" ? "3" : "1"}, keywords: []})), faction_rules: []};
  const r = LP.parse(IJ, "Big Waaagh 1940/2000 pts\nGeneral’s Handbook 2025-26\nGeneral’s Regiment\nKragnos, the End of Empires (580)\n• General\nArdboyz (150)\nREGIMENT 2\nMegaboss on Maw-Krusha (460)\nMaw-grunta with Hakkin' Krew (150)\nRegiment Of Renown\nBossrokk Boyz (280)\nAuxiliary Unit\nGore-gruntas (190)\nFaction Terrain\nBossrokk Tower", "aos");
  assert.deepStrictEqual(r.found.map(e => [e.unit.name, e.regiment ?? null, e.pts ?? null]),
    [["Kragnos, the End of Empires", 1, 580], ["Ardboyz", 1, 150], ["Megaboss on Maw-Krusha", 2, 460], ["Maw-grunta with Hakkin’ Krew", 2, 150], ["Gore-gruntas", "aux", 190], ["Bossrokk Tower", null, null]], "AoS app export");
  assert.deepStrictEqual(r.missed, ["Bossrokk Boyz (280)"], "a Regiment of Renown that is not a warscroll here is reported, not guessed");
  const loose = LP.parse(IJ, "Bossrokk Boyz (280)", "aos");
  assert.deepStrictEqual(loose.loose, [{line: "Bossrokk Boyz (280)", unit: "Bossrokk Tower"}], "a one-word read is reported");
  assert.deepStrictEqual(LP.parse(IJ, "Ardboyz (150)", "aos").loose, [], "an exact name is not");
}
// a unit whose name holds a detachment's name ("Terminator Assault Squad" / "Terminator Assault") is still a unit
{
  const TA = {faction: "Testers", units: [{name: "Terminator Assault Squad", keywords: ["Infantry"], points: [{models: "5 models", cost: "170"}]}], detachments: [{name: "Terminator Assault"}]};
  const m = LP.parse(TA, "Testers\nTerminator Assault\nStrike Force (2000 Points)\n\nTerminator Assault Squad (170 Points)\n  • 5x Terminator Assault Squad", "40k");
  assert.deepStrictEqual(m.found.map(e => [e.unit.name, e.models]), [["Terminator Assault Squad", 5]], "unit read");
  assert.deepStrictEqual(m.dets, ["Terminator Assault"], "detachment still read from its own line");
}
// a warscroll named with brackets is not read as its bracket-less twin plus a role, and reinforced is read
{
  const PB = {faction: "Rot", units: [{name: "Pusgoyle Blightlords", keywords: ["CAVALRY"], stats: {UnitSize: "2", Cost: "180"}}, {name: "Pusgoyle Blightlords (1 model)", keywords: ["CAVALRY"], stats: {UnitSize: "1", Cost: "110"}}, {name: "Nurglings", keywords: ["INFANTRY"], stats: {UnitSize: "3", Cost: "100"}}]};
  const m = LP.parse(PB, "Rot\nGeneral's Regiment\n• Pusgoyle Blightlords (1 model) (110)\n• Pusgoyle Blightlords (180)\n• 6 Nurglings (200)\n  ◦ Reinforced", "aos");
  assert.deepStrictEqual(m.found.map(e => [e.unit.name, e.models, !!e.reinforced]), [["Pusgoyle Blightlords (1 model)", 1, false], ["Pusgoyle Blightlords", 2, false], ["Nurglings", 6, true]]);
}
// an enhancement written after "leading 10 X" is the led unit's own (found grading a White Scars game, 2026-12-22)
{
  const R = {faction: "Marines", enhancements: [{name: "Furious Assault", text: "Infantry unit only."}], units: [
    {name: "Khan", keywords: ["CHARACTER"], models: [{}], weapons: [], composition: ["1 Khan"], points: []},
    {name: "Sternguard Squad", keywords: ["INFANTRY"], models: [{}], weapons: [], composition: ["5-10 Sternguard"], points: []}]};
  const enh = t => LP.parse(R, t, "40k").found.map(e => [e.unit.name, e.models, e.enh || null]);
  assert.deepStrictEqual(enh("Khan (Warlord) leading 10x Sternguard Squad (Furious Assault enhancement)"), [["Khan", 1, null], ["Sternguard Squad", 10, "Furious Assault"]]);
  assert.deepStrictEqual(enh("Khan leading 10x Sternguard Squad").map(x => x[2]), [null, null]);
}
console.log("list reader: all checks passed");
