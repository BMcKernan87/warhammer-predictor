// Hand-checked expectations for the dice engine's modifiers. Run: node tests/js/calc_modifiers.test.js
const C = require("../../web/calc.js"), assert = require("assert");
const w = C.parseWeapon({name: "gun", type: "Ranged", range: "24", A: "1", skill: "3", S: "4", AP: "0", D: "1", abilities: ""}, "40k");
const t = {name: "T", toughness: 4, save: 3, invuln: null, wounds: 2, models: 10, fnp: null, dr: 0, halve: false, keywords: ["INFANTRY"], def: {}};
const r = (m, tt = t, ww = w) => C.resolve([{weapon: ww, firers: 10}], tt, "40k", m, {}).expectedDamage;
const near = (a, b, name) => assert(Math.abs(a - b) < 0.002, `${name}: got ${a.toFixed(4)}, expected ${b.toFixed(4)}`);
near(r({}), 10 * 2 / 3 * 1 / 2 * 1 / 3, "base");
near(r({ap: 1}), 10 * 2 / 3 * 1 / 2 * 1 / 2, "+1 AP");
near(r({attacks: 1}), 20 * 2 / 3 * 1 / 2 * 1 / 3, "+1 Attack");
near(r({extraDamage: 1}), 2 * 10 * 2 / 3 * 1 / 2 * 1 / 3, "+1 Damage");
near(r({strength: 1}), 10 * 2 / 3 * 2 / 3 * 1 / 3, "+1 Strength");
near(r({lethal: true}), 10 * (1 / 2 * 1 / 2 + 1 / 6) * 1 / 3, "Lethal Hits");
near(r({critHitOn: 5, lethal: true}), 10 * (1 / 3 * 1 / 2 + 1 / 3) * 1 / 3, "crit 5+ with Lethal");
near(r({rerollWounds: "ones"}), 10 * 2 / 3 * 1 / 2 * (1 + 1 / 6) * 1 / 3, "re-roll wound 1s");
near(r({}, {...t, dr: 1}, {...w, damage: "2"}), 10 * 2 / 3 * 1 / 2 * 1 / 3, "-1 Damage vs D2");
console.log("calc modifiers: all checks passed");
