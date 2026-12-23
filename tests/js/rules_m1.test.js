// Milestone 1 (rules accuracy) regressions, 2026-11-30. Run: node tests/js/rules_m1.test.js
const C = require("../../web/calc.js"), LP = require("../../web/listparse.js"), assert = require("assert");
// 11th-edition shorthand "-1 to hit roll" on a unit's own ability is a defensive modifier
const unit = {name: "Veil", models: [{name: "Veil", M: "6", T: "4", Sv: "3", W: "2", Ld: "6", OC: "1"}], keywords: ["Infantry"],
  abilities: [{name: "Shroud", text: "Each time a ranged attack targets this unit, -1 to Hit roll."}]};
assert.strictEqual(C.parseTarget(unit, "40k", {models: 5}).def.hitRanged, -1, "shorthand -1 to hit");
// A bare name can identify a unit family but cannot determine its weapon.
const R = {units: [{name: "Aquilon Terminators with Solarite Power Talons", models: [], composition: ["3-6 Aquilon Terminators"], points: [{models: "3", cost: "150"}]},
  {name: "Aquilon Terminators with Solarite Power Gauntlets", models: [], composition: ["3-6 Aquilon Terminators"], points: [{models: "3", cost: "150"}]}], detachments: [{name: "Blitz Brigade"}]};
const pending = LP.parse(R, "3 Aquilon Terminators", "40k");
assert.strictEqual(pending.found.length, 0, "an unknown weapon must not enter the attack pool");
assert.deepStrictEqual(pending.ambiguous[0].choices.slice().sort(), R.units.map(u=>u.name).sort());
for (const unit of R.units) {
  const selected = LP.parse(R, "3 " + unit.name, "40k");
  assert.strictEqual(selected.found[0].unit.name, unit.name, "full name selects the exact variant");
  assert.strictEqual(selected.found[0].models, 3);
}
// a renamed detachment in the list header resolves to its codex name
const res = LP.parse({...R, detAliases: {"Rollin' Deff": "Blitz Brigade"}}, "Orks\nRollin' Deff, Bully Boyz\n3 Aquilon Terminators", "40k");
assert.deepStrictEqual(res.dets, ["Blitz Brigade"], "detachment alias");
// the supplement file is valid and every alias points somewhere
const X = require("../../web/rules_extra_40k.json");
assert.ok(X.factions.ORK.detachments.length && X.factions.SM.detachments.length, "supplement detachments");
for (const f of Object.values(X.factions)) for (const s of f.stratagems) assert.ok(f.detachments.some(d => d.name === s.detachment), "stratagem detachment " + s.name);
console.log("rules_m1 ok");
