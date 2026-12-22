// Deployment geometry checks (hand-derived from the card measurements). Run: node tests/js/board.test.js
const fs = require("fs"), assert = require("assert");
const B = new Function("GAME", fs.readFileSync(__dirname + "/../../web/board.js", "utf8") + ";return {bdGap, bdToPoint, bdP2D6, bdUnitFacts, bdAdvCharge, bdMoveBonus};")("40k");
const near = (a, b, n) => assert(Math.abs(a - b) <= 0.15, `${n}: got ${a}, expected ${b}`);
near(B.bdGap("Hammer and Anvil"), 24, "Hammer and Anvil gap (60 - 2x18)");
near(B.bdGap("Dawn of War"), 20, "Dawn of War gap (44 - 2x12)");
near(B.bdGap("Tipping Point"), 20, "Tipping Point closest gap (20-deep flank to 20-deep flank across the step)");
near(B.bdGap("Sweeping Engagement"), 16, "Sweeping Engagement closest gap (44 - 14 - 14)");
near(B.bdGap("Search and Destroy"), 12.7, "Search and Destroy (two points 90 degrees apart on the 9\" circle)");
near(B.bdGap("Crucible of Battle"), 24.8, "Crucible of Battle (parallel diagonals)");
near(B.bdToPoint("Dawn of War", "A", 22, 30), 10, "Dawn of War centre objective");
near(B.bdP2D6(9), 10 / 36, "2D6 >= 9");
const ds={unit:{name:"Fixture",models:[{M:"6"}],abilities:[{name:"Deep Strike"}],weapons:[]}};
assert.strictEqual(B.bdUnitFacts(ds,14,null).charge1,15/36,"8-inch target needs an 8+ roll, not 6+");
assert.strictEqual(B.bdUnitFacts(ds,14,null).dsCharge,10/36,"Deep Strike needs 9+");
assert.strictEqual(B.bdUnitFacts({...ds,deploy:{kind:"embarked",text:"Transport"}},14,null).charge1,null);
// advance and charge: the unit's own rule is applied, one that needs a choice or condition is named, others are ignored
const T = "When this unit is selected to make an advance move, that advance move does not prevent this unit from being eligible to declare a charge.";
const doctrine = {name: "Combat Doctrines", text: "At the start of your Command phase, you can select one combat doctrine listed below.\nASSAULT DOCTRINE" + T + "\nDEVASTATOR DOCTRINERanged attacks have [ASSAULT]."};
assert.deepStrictEqual(B.bdAdvCharge([doctrine, {name: "Spear", text: "This unit's ranged attacks have [Assault]." + T}]), {always: true, source: "Spear"});
assert.deepStrictEqual(B.bdAdvCharge([doctrine]), {always: false, source: "Assault doctrine"});
assert.deepStrictEqual(B.bdAdvCharge([{name: "Leap", text: "This unit is eligible to declare a charge in a turn in which it Advanced."}]), {always: true, source: "Leap"});
assert.deepStrictEqual(B.bdAdvCharge([{name: "Rush", text: "In addition, once per battle, this model is eligible to declare a charge in a turn in which it Advanced."}]), {always: false, source: "Rush"});
assert.strictEqual(B.bdAdvCharge([{name: "Quick", text: "This unit has +1 to advance rolls and charge rolls."}]), null);
{
  const bike = (...abilities) => ({unit: {name: "Bikes", keywords: ["Adeptus Astartes", "Mounted"], models: [{M: '12"'}], abilities, weapons: [{type: "Melee"}]}});
  let hit = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) if (b + c >= Math.max(3, 8 - a)) hit++;
  const f = B.bdUnitFacts(bike(doctrine), 20, null);
  assert.ok(Math.abs(f.advance.p - hit / 216) < 1e-12, "D6 advance then 2D6 across 8\""); assert.strictEqual(f.charge1, 15 / 36);
  assert.strictEqual(B.bdUnitFacts(bike(), 20, null).advance, undefined);
  const D = t => [{name: "Test Force", abilities: [{name: "Fast", text: t}]}];
  const up = B.bdUnitFacts(bike(), 20, null, null, D('Friendly Adeptus Astartes Mounted/Speeder units have +2" M.'));
  assert.strictEqual(up.M, 14); assert.deepStrictEqual(up.moveUp, {n: 2, source: "Fast"}); assert.strictEqual(up.charge1, 26 / 36);
  assert.strictEqual(B.bdMoveBonus(bike().unit, D('Friendly Adeptus Astartes Speeder units have +2" M.')).n, 0);
  assert.strictEqual(B.bdMoveBonus(bike().unit, D('Your unit has +2" M until the end of the phase.')).n, 0);
}
// Age of Sigmar: units deploy more than 9" from enemy territory, so adjacent halves start 18" apart
const A = new Function("GAME", fs.readFileSync(__dirname + "/../../web/board.js", "utf8") + ";return {bdDeployGap, bdToDeploy, bdToPoint, bdLayout, DEPLOYAOS};")("aos");
assert.strictEqual(Object.keys(A.DEPLOYAOS).length, 12, "12 battleplans");
near(A.bdDeployGap("Warped Ruins"), 18, "Warped Ruins: halves split 22\" down, 9\" back each side");
near(A.bdToPoint("Warped Ruins", "D", 30, 10), 12, "Warped Ruins: point 12\" from the defender's half");
near(A.bdToDeploy("Into the Fire", "A", 30, 22), 9, "Into the Fire: centre objective 9\" from either deployment area");
assert.strictEqual(A.bdLayout("Power of the Realms"), "Power of the Realms");
for (const [n, L] of Object.entries(A.DEPLOYAOS)) assert.strictEqual(L.A.blocks.length, L.D.blocks.length, n + ": territories are the same size");
console.log("board geometry: all checks passed");
