// N15: AoS step-through practice trains Magic in the hero phase and Movement in the movement phase, with tips from
// the Magic rules (power level, unbinding, Severed Connection) and the run rules; 40K is unchanged.
"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"../../web/replay_practice.js"),"utf8");
const api=require("../../web/replay_practice.js");
assert.equal(api.skillFor("Hero","aos"),"Magic");
assert.equal(api.skillFor("Movement","aos"),"Movement");
assert.equal(api.skillFor("Movement","40k"),"Counterplay");
assert.equal(api.skillFor("Combat","aos"),"Priority");
assert.equal(api.skillFor("Command"),"Timing");
assert.match(src,/Magic: "Count your casts and chants against each caster's power level/);
assert.match(src,/At the Double \(1 CP\) pays/);
assert.match(src,/filter\(k => game === "aos" \|\| !\["Magic","Movement"\]\.includes\(k\)\)/,"40K keeps its skill list");
console.log("replay practice AoS: ok");
