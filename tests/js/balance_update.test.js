// December 2026 balance update: the core rules summary Pip reads and the worldwide-data staleness note. Run: node tests/js/balance_update.test.js
const fs = require("fs"), vm = require("vm"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "../../web/ground.js"), "utf8");
const ctx = {console, fetch: () => Promise.resolve({ok: false}), window: {}, document: {}};
vm.createContext(ctx);
vm.runInContext(src + "\nthis.__t = {CORE_RULES_40K, worldPeriod};", ctx);
const {CORE_RULES_40K: core, worldPeriod} = ctx.__t;
for (const s of ["not the benefit of cover that Stealth gives", "more than 12\" from the enemy unit shooting", "never enemy TITANIC", "within 3\" of the transport where possible",
  "through friendly MONSTER and VEHICLE models, never enemy ones", "MOBILE models can move horizontally through dense terrain"])
  assert(core.includes(s), "core rules summary mentions: " + s);
assert(!/Ignores Cover cancels it\./.test(core), "old Ignores Cover wording is gone");
const old = {period: "Since Dataslate (Sep 30)", collected: "2026-11-29"};
assert.strictEqual(worldPeriod("40k", old), "Since Dataslate (Sep 30); collected 2026-11-29, before the December 2026 balance update, so it does not reflect those changes");
assert.strictEqual(worldPeriod("40k", {period: "Since Dataslate (Dec 9)", collected: "2026-12-20"}), "Since Dataslate (Dec 9)");
assert.strictEqual(worldPeriod("aos", {period: "Since GHB", collected: "2026-12-10"}), "Since GHB; collected 2026-12-10, before the December 2026 Battlescroll, so it does not reflect those changes");
assert.strictEqual(worldPeriod("aos", {period: "Since GHB", collected: "2026-12-17"}), "Since GHB", "the 40K update (12-09) does not mark AoS data collected after the Battlescroll");
assert.strictEqual(worldPeriod("40k", null), "since the last balance update");
// What Pip is told about the faction data depends on the export date and the factions Wahapedia had not updated
vm.runInContext("this.__d = dataNote;", ctx);
const dn = ctx.__d;
const full = dn({"40k": {last_update: "2026-12-11 22:06:35", not_yet_on_wahapedia: ["Orks", "T'au Empire"]}});
assert(full.includes("export of 2026-12-11, which includes the December 2026 balance update") && full.includes("except for Orks, T'au Empire") && full.includes("Determined Acquisition"), full);
const oldPts = dn({"40k": {last_update: "2026-11-23 01:43:36", points_update: {date: "2026-12-11 22:06:35", not_yet_on_wahapedia: ["Orks"]}}});
assert(oldPts.includes("older Wahapedia export (2026-11-23)") && oldPts.includes("POINTS") && oldPts.includes("except for Orks") && oldPts.includes("Strategic Commander"), oldPts);
const oldOnly = dn({"40k": {last_update: "2026-11-23 01:43:36"}});
assert(oldOnly.includes("not yet in the page's faction data") && !oldOnly.includes("POINTS"), oldOnly);
assert.strictEqual(dn(null), "");
// Age of Sigmar: Pip is told the AoS export predates the 16 December 2026 Battlescroll until a newer one is compiled
vm.runInContext("this.__a = aosDataNote;", ctx);
const an = ctx.__a;
const aosOld = an({aos: {last_update: "2026-11-22 21:15:57"}});
assert(aosOld.includes("export of 2026-11-22, before the December 2026 Battlescroll (2026-12-16)") && aosOld.includes("do not guess the new points"), aosOld);
assert.strictEqual(an({aos: {last_update: "2026-12-16 09:00"}}), "");
assert.strictEqual(an(null), "");
// Reported-change notes step aside for factions whose compiled data already has the update
const B = require("../../web/balance_notes.js");
const idx = {"40k": {last_update: "2026-12-11 22:06:35", not_yet_on_wahapedia: ["Orks", "Space Marines (all chapters)"]}};
assert(B.inData("Necrons", idx) && !B.inData("Orks", idx) && !B.inData("Blood Angels", idx) && !B.inData("Iron Hands", idx) && B.inData("Tau Empire", idx));
assert(!B.inData("Necrons", {"40k": {last_update: "2026-11-23"}}) && !B.inData("Necrons", null));
const both = B.promptBlock("Necrons", "Drukhari", idx);
assert(/already include it \(Wahapedia export 2026-12-11\)/.test(both) && /Mission deck/.test(both) && !/REPORTED CHANGES NOT YET/.test(both), both);
const mixed = B.promptBlock("Orks", "Necrons", idx);
assert(/REPORTED CHANGES NOT YET/.test(mixed) && /Orks:\n- Grot Shields/.test(mixed) && /Necrons:\n- already in the datasheets above/.test(mixed), mixed);
assert(/REPORTED CHANGES NOT YET/.test(B.promptBlock("Orks", "Necrons")), "no index: notes as before");
assert(/included in this page's data for Necrons/.test(B.html("Necrons", "", undefined, idx)));
assert(/Already in this page's data/.test(B.html("Orks", "Necrons", undefined, idx)) && /Grot Shields/.test(B.html("Orks", "Necrons", undefined, idx)));
console.log("balance update: all checks passed");
