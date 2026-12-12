// December 2026 balance update: the core rules summary Pip reads and the worldwide-data staleness note. Run: node tests/js/balance_update.test.js
const fs = require("fs"), vm = require("vm"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../../web/ground.js"), "utf8");
const ctx = {console, fetch: () => Promise.resolve({ok: false}), window: {}, document: {}};
vm.createContext(ctx);
vm.runInContext(src + "\nthis.__t = {CORE_RULES_40K, worldPeriod};", ctx);
const {CORE_RULES_40K: core, worldPeriod} = ctx.__t;
for (const s of ["not the benefit of cover that Stealth gives", "more than 12\" from the enemy unit shooting", "never enemy TITANIC", "within 3\" of the transport where possible",
  "through friendly MONSTER and VEHICLE models, never enemy ones", "MOBILE models can move horizontally through dense terrain", "Strategic Commander", "Determined Acquisition"])
  assert(core.includes(s), "core rules summary mentions: " + s);
assert(!/Ignores Cover cancels it\./.test(core), "old Ignores Cover wording is gone");
const old = {period: "Since Dataslate (Sep 30)", collected: "2026-11-29"};
assert.strictEqual(worldPeriod("40k", old), "Since Dataslate (Sep 30); collected 2026-11-29, before the December 2026 balance update, so it does not reflect those changes");
assert.strictEqual(worldPeriod("40k", {period: "Since Dataslate (Dec 9)", collected: "2026-12-20"}), "Since Dataslate (Dec 9)");
assert.strictEqual(worldPeriod("aos", old), "Since Dataslate (Sep 30)", "the 40K update does not mark Age of Sigmar data");
assert.strictEqual(worldPeriod("40k", null), "since the last balance update");
// Points newer than the rules text are named for Pip, with the factions Wahapedia had not updated
vm.runInContext("this.__p = pointsNote;", ctx);
const pn = ctx.__p({"40k": {points_update: {date: "2026-12-11 22:06:35", not_yet_on_wahapedia: ["Orks", "T'au Empire"]}}});
assert(pn.includes("export of 2026-12-11") && pn.includes("except for Orks, T'au Empire") && pn.includes("still from the older export"), pn);
assert.strictEqual(ctx.__p({"40k": {}}), "", "no points note without a points update");
assert.strictEqual(ctx.__p(null), "");
console.log("balance update: all checks passed");
