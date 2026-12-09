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
console.log("balance update: all checks passed");
