// Deployment geometry checks (hand-derived from the card measurements). Run: node tests/js/board.test.js
const fs = require("fs"), assert = require("assert");
const B = new Function("GAME", fs.readFileSync(__dirname + "/../../web/board.js", "utf8") + ";return {bdGap, bdToPoint, bdP2D6};")("40k");
const near = (a, b, n) => assert(Math.abs(a - b) <= 0.15, `${n}: got ${a}, expected ${b}`);
near(B.bdGap("Hammer and Anvil"), 24, "Hammer and Anvil gap (60 - 2x18)");
near(B.bdGap("Dawn of War"), 20, "Dawn of War gap (44 - 2x12)");
near(B.bdGap("Tipping Point"), 20, "Tipping Point closest gap (20-deep flank to 20-deep flank across the step)");
near(B.bdGap("Sweeping Engagement"), 16, "Sweeping Engagement closest gap (44 - 14 - 14)");
near(B.bdGap("Search and Destroy"), 12.7, "Search and Destroy (two points 90 degrees apart on the 9\" circle)");
near(B.bdGap("Crucible of Battle"), 24.8, "Crucible of Battle (parallel diagonals)");
near(B.bdToPoint("Dawn of War", "A", 22, 30), 10, "Dawn of War centre objective");
near(B.bdP2D6(9), 10 / 36, "2D6 >= 9");
console.log("board geometry: all checks passed");
