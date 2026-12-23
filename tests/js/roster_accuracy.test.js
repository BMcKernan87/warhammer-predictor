// Burndown batch 1 (roster accuracy) and 09: list reading, one price, one limits table, one review of both armies.
// Synthetic datasheets. Run: node tests/js/roster_accuracy.test.js
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const LP = require("../../web/listparse.js"), AR = require("../../web/army_rules.js"), RR = require("../../web/roster_review.js"), LC = require("../../web/list_creator.js");
const U = (name, pts, o = {}) => ({name, keywords: o.kw || ["Infantry"], points: pts, composition: o.comp || [], models: [{name, M: "6", T: "4", Sv: "3", W: "1", Ld: "6", OC: "1"}],
  weapons: (o.w || []).map(n => ({name: n, type: "Ranged"})), abilities: o.ab || [], leads: o.leads || [], options: [], loadout: ""});
const p = (n, c) => ({models: `${n} model${n > 1 ? "s" : ""}`, cost: String(c)});
const orks = {faction: "Orks", detachments: [{name: "Green Tide"}], enhancements: [], units: [
  U("Warboss", [p(1, 100)], {kw: ["Character"], w: ["Power klaw", "Kombi-weapon"], leads: ["Boyz"]}),
  U("Boyz", [p(10, 85), p(20, 170)], {kw: ["Infantry", "Battleline"], comp: ["1 Boss Nob", "9-19 Boyz"], w: ["Slugga", "Choppa"]}),
  U("Stompa", [p(1, 800)], {kw: ["Vehicle"]})]};
const names = r => r.found.map(e => [e.unit.name, e.models]);

test("01 a full unit name under a Warlord bullet starts a unit; wrapped weapons stay with the leader", () => {
  for (const line of ["10x Boyz", "10 Boyz"]) {
    const r = LP.parse(orks, "Warboss\n• Warlord\n" + line);
    assert.deepEqual(names(r), [["Warboss", 1], ["Boyz", 10]]);
    assert.equal(AR.totalOf(r.found, orks, "40k").total, 185);
  }
  const wrap = LP.parse(orks, "Warboss\n• 1x Power klaw\n1x Kombi-weapon\n10x Boyz");
  assert.deepEqual(wrap.found[0].wargear, ["1x Power klaw", "1x Kombi-weapon"]);
  // models of the unit being read, and indented rows, belong to that unit
  assert.deepEqual(names(LP.parse(orks, "Boyz\n• 1x Boss Nob\n9x Boyz")), [["Boyz", 10]]);
  assert.equal(LP.parse(orks, "Warboss\n• Warlord\n  10x Boyz").found.length, 1);
});
test("02 an expensive typo is reported once with its likely unit; real totals are not", () => {
  const r = LP.parse(orks, "Strike Force (2000 Points)\nWarboss\nStompaa (800 points)");
  assert.deepEqual(r.missed, ["Stompaa (800 points)"]);
  assert.deepEqual(r.missedAt, [{line: "Stompaa (800 points)", at: 2, suggest: "Stompa"}]);
  const ok = LP.parse(orks, "My Waaagh (1985 points)\nOrks\nStrike Force (2000 Points)\nWarboss\nStompa (800 points)\nTotal (900 points)");
  assert.deepEqual(ok.missed, []); assert.deepEqual(ok.found.map(e => e.pts), [null, 800]);
  assert.equal(RR.fixLine("Warboss\n2x Stompaa (800 points)", 1, null, "Stompa"), "Warboss\n2x Stompa (800 points)");
});
const aos = (name, cost, size) => ({name, keywords: ["Infantry"], stats: {Cost: cost, UnitSize: String(size || 1)}, weapons: [], abilities: []});
test("03 and 05 a printed zero is free, a missing price is named, and each group shows its own size's price", () => {
  const kn = aos("Blood Knights", "190", 5), rows = [{unit: kn, models: 5}, {unit: kn, models: 10}, {unit: kn, models: 5}, {unit: aos("Cursed Sepulchre", "0"), models: 1}];
  const t = AR.totalOf(rows, {}, "aos");
  assert.deepEqual(t.rows.map(r => r.amount), [190, 380, 190, 0]); assert.equal(t.total, 760); assert.ok(t.complete);
  assert.equal(t.rows[1].reinforce, 190);
  const gap = AR.totalOf([...rows, {unit: aos("Fell Bats", ""), models: 3}], {}, "aos");
  assert.equal(gap.total, 760); assert.deepEqual(gap.missing, ["Fell Bats"]); assert.equal(AR.label(gap), "at least 760 pts (no price for Fell Bats)");
  assert.equal(AR.priceOf({unit: orks.units[1], models: 20, pts: 160}, orks, "40k").amount, 160);
});
test("07 the limit is kept apart from the spend, for every size", () => {
  for (const [n, size] of [[1000, "Incursion"], [1500, null], [2000, "Strike Force"], [2500, null]]) {
    const res = {game: "40k", faction: "Orks", scope: "Green Tide", points: n, total: n - 25, picks: [{unit: orks.units[0], pts: 100, models: 1, warlord: true}], enhs: [], regs: []};
    const text = LC.listText(res), L = AR.limitOf(text, "40k");
    assert.deepEqual([L.limit, L.source, L.size], [n, "list", size]);
    const back = LP.parse(orks, text); assert.deepEqual(back.missed, []); assert.equal(back.found.length, 1);
    assert.equal(AR.limitOf(LC.listText({...res, game: "aos", lore: {}, regs: []}), "aos").limit, n);
  }
  assert.equal(AR.limitOf("Points limit: 1000", "40k", "1250").limit, 1250, "the page's own field wins");
  assert.equal(AR.limitOf("Warboss", "40k").source, "assumed");
  const open = AR.check40k([{unit: orks.units[0], enh: "Klaw"}], {limit: 1500}).open.join(" ");
  assert.match(open, /how many enhancements/);
});
test("08 the builder and Matchup give one verdict", () => {
  const hero = n => U("Hero " + n, [p(1, 50)], {kw: ["Character"], leads: ["Kroot", "Boyz"]});
  const E = [1, 2, 3, 4, 5].map(i => ({name: "Relic " + i, cost: "10", detachment: "D", text: "ORKS model only. x"})).concat({name: "Upgrade", cost: "10", detachment: "D", text: "BOYZ unit only. x"});
  const rules = {enhancements: E}, both = (rows, limit = 2000) => {
    const a = AR.check40k(rows, {limit, rules}).issues;
    const picks = rows.map(r => ({unit: r.unit, models: r.models || 1, enh: r.enh, warlord: true, src: r})); rows.forEach((r, i) => { if (r.on) picks[i].leading = picks[rows.indexOf(r.on)]; });
    const b = LC.check40k({points: limit, total: 0, picks, rules});
    assert.deepEqual(b, a.map(t => t + ".")); return a;
  };
  const four = [1, 2, 3, 4].map(i => ({unit: hero(i), enh: "Relic " + i}));
  assert.deepEqual(both(four), [], "four enhancements fit Strike Force");
  assert.match(both([...four, {unit: hero(5), enh: "Relic 5"}]).join(), /5 enhancements; Strike Force allows 4/);
  assert.match(both(four.slice(0, 3), 1000).join(), /Incursion allows 2/);
  const boyz = orks.units[1];
  assert.deepEqual(both([...four.slice(0, 3), {unit: boyz, enh: "Upgrade"}, {unit: boyz, enh: "Upgrade"}]), [], "an upgrade on two units is one choice");
  assert.match(both([1, 2, 3, 4].map(() => ({unit: boyz, enh: "Upgrade"}))).join(), /at most 3/);
  assert.match(both([{unit: hero(1), enh: "Relic 1"}, {unit: hero(2), enh: "Relic 1"}]).join(), /taken twice/);
  const kroot = U("Kroot", [p(10, 50), p(20, 100)], {ab: [{name: "Pack", text: "If this unit has a Starting Strength of 20, you can attach up to two Leader units to it instead of one, provided those Leaders are not duplicates."}]});
  for (const [n, bad] of [[10, true], [20, false]]) { const b = {unit: kroot, models: n}; assert.equal(both([b, {unit: hero(1), on: b}, {unit: hero(2), on: b}]).some(t => /2 Leaders/.test(t)), bad); }
});
test("06 both armies' questions sit together, advice never blocks, and a partial roster is never clean", () => {
  const r = LP.parse(orks, "Warboss\nStompaa (800 points)");
  const d = RR.build({side: "b", faction: "Orks", match: r, check: {issues: [], open: [], cost: {missing: []}}, entryIssues: [{key: "Warboss#1", text: "not attached; can lead Boyz"}]});
  assert.equal(RR.count(d), 1); assert.equal(d.advice.length, 1); assert.doesNotMatch(RR.verdict(d, 1), /nothing wrong/);
  const h = RR.html([Object.assign(d, {n: 1})]);
  assert.match(h.bodies, /data-rr-fix="b\|1\|Stompa"/); assert.match(h.bodies, /Optional advice/);
  const fixed = RR.build({side: "b", faction: "Orks", match: LP.parse(orks, "Warboss\nStompa (800 points)"), check: {issues: [], open: [], cost: {missing: []}}, entryIssues: []});
  assert.equal(RR.count(fixed), 0); assert.match(RR.verdict(fixed, 2), /nothing wrong found/);
});
test("09 a shared short name asks which weapons; gear settles it; catalog order does not matter", () => {
  const T = (v, w) => U("Aquilon Terminators with " + v, [p(3, 150)], {w: [w, "Balistus"]});
  const vs = [T("Solarite Power Talons", "Solarite Power Talon"), T("Solarite Power Gauntlets", "Solarite Power Gauntlet")];
  for (const units of [vs, [...vs].reverse()]) {
    const R = {faction: "C", detachments: [], units}, one = t => LP.parse(R, t).found[0];
    const e = one("3 Aquilon Terminators");
    assert.deepEqual(e.choose, ["Aquilon Terminators with Solarite Power Gauntlets", "Aquilon Terminators with Solarite Power Talons"]);
    assert.deepEqual(e.unit.weapons, []); assert.equal(AR.priceOf(e, R, "40k").amount, 150);
    assert.equal(one("3 Aquilon Terminators\n• 3x Solarite Power Talon").unit.name, "Aquilon Terminators with Solarite Power Talons");
    assert.equal(one("3 Aquilon Terminators\n• 3x Balistus").choose.length, 2, "shared gear settles nothing");
    assert.equal(one("Aquilon Terminators with Solarite Power Gauntlets").choose, undefined);
  }
});
