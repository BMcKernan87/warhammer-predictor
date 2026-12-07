// Age of Sigmar 4th edition dice maths in calc.js, checked against values worked by hand.
const assert = require("assert");
const C = require("../../web/calc.js");
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
const W = (o) => C.parseWeapon({name: "w", type: "MELEE", range: "", A: "10", hit: "4+", wound: "3+", rend: "1", D: "1", abilities: "", ...o}, "aos");
const T = (o = {}, kw = ["INFANTRY"]) => C.parseTarget({name: "t", keywords: kw, stats: {Save: "4+", Health: "1", UnitSize: "10", Ward: "-", ...o}}, "aos", {});

// 1. plain: 10 attacks x 1/2 hit x 2/3 wound x 2/3 failed save (4+ with Rend 1 = 5+)
near(C.resolve([{weapon: W(), firers: 1}], T(), "aos").expectedDamage, 10 * 0.5 * (2 / 3) * (2 / 3), "plain volley");

// 2. Crit (Mortal) is on the hit roll: an unmodified 6 to hit inflicts mortal damage equal to Damage, no wound or save roll
{
  const w = W({A: "6", hit: "3+", wound: "3+", rend: "-", D: "2", abilities: "Crit (Mortal)"});
  const t = T({Save: "3+", Health: "20", UnitSize: "1"}, ["MONSTER"]);
  near(C.resolve([{weapon: w, firers: 1}], t, "aos").expectedDamage, 6 * (1 / 6 * 2 + 3 / 6 * 4 / 6 * 2 / 6 * 2), "Crit (Mortal)");
  // Ward 6+ is rolled for every damage point, mortal damage included
  const tw = T({Save: "3+", Health: "20", UnitSize: "1", Ward: "6+"}, ["MONSTER"]);
  near(C.resolve([{weapon: w, firers: 1}], tw, "aos").expectedDamage, 6 * (1 / 6 * 2 + 3 / 6 * 4 / 6 * 2 / 6 * 2) * 5 / 6, "Ward 6+");
  // critical hits on 5+ (e.g. Venom-Encrusted Weapons): hit 4+ gives crit 2/6, normal 1/6
  const w2 = W({A: "6", hit: "4+", wound: "3+", rend: "-", D: "2", abilities: "Crit (Mortal)"});
  near(C.resolve([{weapon: w2, firers: 1}], t, "aos", {critHitOn: 5}).expectedDamage, 6 * (2 / 6 * 2 + 1 / 6 * 4 / 6 * 2 / 6 * 2), "crit on 5+");
}
// 3. Crit (2 Hits): an unmodified 6 scores 2 hits, each rolls to wound
{
  const w = W({A: "6", hit: "4+", wound: "4+", rend: "-", abilities: "Crit (2 Hits)"});
  const t = T({Save: "-", Health: "1", UnitSize: "20"});
  near(C.resolve([{weapon: w, firers: 1}], t, "aos").expectedDamage, 6 * (2 / 6 + 2 / 6) * 0.5, "Crit (2 Hits)");
}
// 4. Crit (Auto-wound): an unmodified 6 to hit wounds without a wound roll; the save is still made
{
  const w = W({A: "6", hit: "4+", wound: "5+", rend: "-", abilities: "Crit (Auto-wound)"});
  const t = T({Save: "4+", Health: "1", UnitSize: "20"});
  near(C.resolve([{weapon: w, firers: 1}], t, "aos").expectedDamage, 6 * (2 / 6 * 2 / 6 + 1 / 6) * 0.5, "Crit (Auto-wound)");
}
// 5. Anti-INFANTRY (+1 Rend) only against INFANTRY; Anti-charge only against a unit that charged
{
  const w = W({A: "6", hit: "3+", wound: "3+", rend: "-", abilities: "Anti-INFANTRY (+1 Rend), Anti-charge (+1 Rend)"});
  const inf = T({Save: "3+", Health: "1", UnitSize: "20"}), cav = T({Save: "3+", Health: "1", UnitSize: "20"}, ["CAVALRY"]);
  near(C.resolve([{weapon: w, firers: 1}], inf, "aos").expectedDamage, 6 * 4 / 6 * 4 / 6 * 3 / 6, "Anti-INFANTRY vs infantry");
  near(C.resolve([{weapon: w, firers: 1}], cav, "aos").expectedDamage, 6 * 4 / 6 * 4 / 6 * 2 / 6, "Anti-INFANTRY vs cavalry");
  near(C.resolve([{weapon: w, firers: 1}], cav, "aos", {targetCharged: true}).expectedDamage, 6 * 4 / 6 * 4 / 6 * 3 / 6, "Anti-charge");
}
// 6. Charge (+1 Damage) only when the attacker charged
{
  const w = W({A: "4", hit: "3+", wound: "3+", rend: "-", D: "1", abilities: "Charge (+1 Damage)"});
  const t = T({Save: "4+", Health: "10", UnitSize: "1"}, ["MONSTER"]);
  near(C.resolve([{weapon: w, firers: 1}], t, "aos").expectedDamage, 4 * 4 / 6 * 4 / 6 * 3 / 6, "no charge");
  near(C.resolve([{weapon: w, firers: 1}], t, "aos", {charged: true}).expectedDamage, 4 * 4 / 6 * 4 / 6 * 3 / 6 * 2, "charged");
}
// 7. Save bonuses: the net save modifier is never better than +1 (4+ save, +2 bonus, no Rend -> 3+)
{
  const w = W({A: "6", hit: "2+", wound: "2+", rend: "-"});
  const t = T({Save: "4+", Health: "1", UnitSize: "20"});
  near(C.resolve([{weapon: w, firers: 1}], t, "aos", {saveBonus: 2}).expectedDamage, 6 * 5 / 6 * 5 / 6 * 2 / 6, "save cap");
  // with Rend 1 the +1 bonus cancels it: 4+
  near(C.resolve([{weapon: W({A: "6", hit: "2+", wound: "2+", rend: "1"}), firers: 1}], t, "aos", {saveBonus: 1}).expectedDamage, 6 * 5 / 6 * 5 / 6 * 3 / 6, "save bonus vs rend");
}
// 8. Damage carries over to the next model (3 damage against 2-Health models kills one and wounds the next)
{
  const w = W({A: "1", hit: "2+", wound: "2+", rend: "-", D: "3"});
  const t = T({Save: "-", Health: "2", UnitSize: "3"});
  const r = C.resolve([{weapon: w, firers: 1}], t, "aos");
  near(r.expectedDamage, 25 / 36 * 3, "spill damage");
  near(r.expectedModels, 25 / 36, "spill models");
  // two such attacks destroy 3 models only when both connect (6 damage = 3 x 2 Health)
  near(C.resolve([{weapon: W({A: "2", hit: "2+", wound: "2+", rend: "-", D: "3"}), firers: 1}], t, "aos").pDestroy, (25 / 36) ** 2, "spill destroys");
}
// 9. hit and wound modifiers are capped at +1/-1
{
  const w = W({A: "6", hit: "4+", wound: "4+", rend: "-"});
  const t = T({Save: "-", Health: "1", UnitSize: "20"});
  near(C.resolve([{weapon: w, firers: 1}], t, "aos", {hit: 2}).expectedDamage, 6 * 4 / 6 * 3 / 6, "hit cap");
}
// 10. toDestroy agrees with resolve on the expected damage per attack
{
  const w = W({A: "1", hit: "3+", wound: "3+", rend: "1", D: "2", abilities: "Crit (Mortal)"});
  const t = T({Save: "4+", Health: "4", UnitSize: "1"}, ["HERO"]);
  const r = C.toDestroy(w, t, "aos", {}, {per: "attack"});
  near(r.perStepDamage, 1 / 6 * 2 + 3 / 6 * 4 / 6 * 4 / 6 * 2, "toDestroy per attack");
  assert.equal(r.status, "exact");
}
console.log("aos_calc: ok");
