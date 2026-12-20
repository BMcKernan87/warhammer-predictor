// Enhancements that give other units Deep Strike, and bracketed wargear on non-CHARACTER units
// (both found grading Pip on a new Imperial Agents game, 2026-12-20). Run: node tests/js/enhancement_grants.test.js
"use strict";
const assert = require("node:assert/strict");
const LP = require("../../web/listparse.js"), RIP = require("../../web/rules_in_play.js");
const unit = (name, keywords, extra = {}) => ({name, keywords, points: [{models: "1 model", cost: "50"}], composition: [], leads: [], weapons: [], abilities: [], models: [{M: "6\"", W: "3"}], ...extra});
const rules = {game: "40k", faction: "Test Agents", id: "TA", detachments: [{name: "Fleet"}], stratagems: [],
  enhancements: [{name: "Combat Landers", cost: "10", detachment: "Fleet", text: "VOIDFARERS model only. At the start of the Declare Battle Formations step, you can select up to three VOIDFARERS units from your army - those units gain the Deep Strike ability."},
    {name: "Digital Weapons", cost: "15", detachment: "Fleet", text: "Improve the bearer's melee weapons."}],
  units: [unit("Trader Entourage", ["Character", "Infantry", "Voidfarers"], {leads: ["Navy Breachers"]}),
    unit("Navy Breachers", ["Infantry", "Battleline", "Voidfarers"]),
    unit("Inquisitor Hunter", ["Character", "Infantry", "Inquisitor"], {leads: ["Navy Breachers"]}),
    unit("Battle Tank", ["Vehicle"]), unit("Inquisitor", ["Character", "Infantry"])]};
const list = "Trader Entourage (Combat Landers enhancement) leading 10x Navy Breachers\nInquisitor Hunter leading 10x Navy Breachers\nBattle Tank (twin multi-melta)\nInquisitor (Digital Weapons enhancement)";
const m = LP.parse(rules, list, "40k");
assert.deepEqual(m.grants, [{source: "Combat Landers", ability: "Deep Strike", keyword: "VOIDFARERS", max: 3}], "grant read from the enhancement text");
const tank = m.found.find(e => e.unit.name === "Battle Tank");
assert.equal(tank.enh, null, "a bracket on a non-CHARACTER that names no enhancement is not an enhancement");
assert.ok(tank.wargear.includes("twin multi-melta"), "it is kept as wargear");
assert.equal(m.found.find(e => e.unit.name === "Inquisitor").enh, "Digital Weapons enhancement", "a CHARACTER's bracket is still its enhancement");
const G = RIP.groups(m);
const byName = n => G.find(g => g.name === n);
assert.equal(RIP.hasDeepStrike(byName("Trader Entourage + Navy Breachers"), m), true, "every model VOIDFARERS: Deep Strike granted");
assert.equal(RIP.hasDeepStrike(byName("Inquisitor Hunter + Navy Breachers"), m), false, "a non-VOIDFARERS leader: not a full grant");
assert.equal(RIP.hasDeepStrike(byName("Trader Entourage + Navy Breachers")), false, "without the match there is no grant (old behaviour)");
// without the enhancement nothing is granted
assert.equal(LP.parse(rules, "Trader Entourage leading 10x Navy Breachers", "40k").grants, undefined, "no enhancement, no grant");
console.log("enhancement_grants tests passed");
