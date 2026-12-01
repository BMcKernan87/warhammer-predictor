// Deployment geometry checks (hand-derived from the card measurements). Run: node tests/js/board.test.js
const fs = require("fs"), assert = require("assert");
const B = new Function("GAME", fs.readFileSync(__dirname + "/../../web/board.js", "utf8") + ";return {bdGap, bdToPoint, bdP2D6, bdUnitFacts};")("40k");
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
// Age of Sigmar: units deploy more than 9" from enemy territory, so adjacent halves start 18" apart
const A = new Function("GAME", fs.readFileSync(__dirname + "/../../web/board.js", "utf8") + ";return {bdDeployGap, bdToDeploy, bdToPoint, bdLayout, DEPLOYAOS};")("aos");
assert.strictEqual(Object.keys(A.DEPLOYAOS).length, 12, "12 battleplans");
near(A.bdDeployGap("Warped Ruins"), 18, "Warped Ruins: halves split 22\" down, 9\" back each side");
near(A.bdToPoint("Warped Ruins", "D", 30, 10), 12, "Warped Ruins: point 12\" from the defender's half");
near(A.bdToDeploy("Into the Fire", "A", 30, 22), 9, "Into the Fire: centre objective 9\" from either deployment area");
assert.strictEqual(A.bdLayout("Power of the Realms"), "Power of the Realms");
for (const [n, L] of Object.entries(A.DEPLOYAOS)) assert.strictEqual(L.A.blocks.length, L.D.blocks.length, n + ": territories are the same size");
console.log("board geometry: all checks passed");
