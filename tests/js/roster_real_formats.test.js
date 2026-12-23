// Shapes seen in real tournament exports that the made-up lists of burndown 51 to 60 do not cover. Units and prices are made up.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const LP = require("../../web/listparse"), AR = require("../../web/army_rules"), RR = require("../../web/roster_review"), LC = require("../../web/list_creator");
const {unit, wpn} = require("./fixtures/ab_roster");
const row = (n, cost, more = {}) => ({models: n + (n === 1 ? " model" : " models"), cost: String(cost), ...more});
const tank = {...unit("Siege Tank", {n: 1}), points: [row(1, 100, {copies: "1-2"}), row(1, 125, {copies: "3+"})]};
const agent = {...unit("Agent", {n: 1}), points: [row(1, 90, {when: "AGENTS OF THE IMPERIUM Detachment"}), row(1, 100, {when: "Assigned Agent"})]};
const guard = {...unit("Hearth Guard", {n: 10, weapons: [wpn("Ion blaster", {}), wpn("Rotary cannon", {})]}), points: [row(10, 90)]};
const boyz = {...unit("Boyz", {n: 10, weapons: [wpn("Slugga", {})]}), points: [row(10, 85), row(20, 170)]};
const boss = {...unit("Warboss", {n: 1, pts: 100, kw: ["Character"]}), leads: ["Boyz"]};
const rules = {faction: "Testers", units: [tank, agent, guard, boyz, boss]};
const parse = t => LP.parse(rules, t), total = m => AR.totalOf(m.found, rules, "40k");
const need = m => RR.build({side: "a", match: m, check: {cost: total(m)}}).need;

test("the third copy pays the third-copy price, with nothing to ask", () => {
  const m = parse("Siege Tank\nSiege Tank\nSiege Tank"), c = total(m);
  assert.deepEqual(c.rows.map(r => r.amount), [100, 100, 125]); assert.equal(c.complete, true); assert.deepEqual(need(m), []);
});

test("copies printed in any order match their own prices", () => {
  assert.deepEqual(total(parse("Siege Tank (125 points)\nSiege Tank (100 points)\nSiege Tank (100 points)")).rows.map(r => r.priced), [125, 100, 100]);
});

test("a paid weapon missing from a written loadout is not taken; with no loadout it is unknown", () => {
  const car = {...unit("Car", {n: 1, weapons: [wpn("Flamer", {}), wpn("Melta", {})]}), points: [row(1, 100), {models: "per Melta", cost: "15"}]}, r = {...rules, units: [car]};
  const price = t => AR.totalOf(LP.parse(r, t).found, r, "40k").rows[0];
  assert.equal(price("Car\n• 1x Flamer").amount, 100); assert.equal(price("Car\n• 1x Melta").amount, 115); assert.equal(price("Car").amount, null); assert.equal(price("Car\n• 1x Flamer\n• Melta").amount, null);
});

test("an Agent costs more in another army", () => {
  assert.equal(AR.priceOf({unit: agent}, rules, "40k").amount, 90); assert.equal(AR.priceOf({unit: agent, ally: "Agents"}, rules, "40k").amount, 100);
});

test("a pasted price stands even when the rules file does not say which of two prices applies", () => {
  const old = {...tank, points: tank.points.map(({copies, ...p}) => p)}, r = {...rules, units: [old]}, m = LP.parse(r, "Siege Tank (125 points)\nSiege Tank (130 points)");
  const c = AR.totalOf(m.found, r, "40k"); assert.equal(c.total, 255); assert.equal(c.complete, true); assert.deepEqual(c.rows.map(x => x.priced), [125, 100]);
  assert.equal(AR.totalOf(LP.parse(r, "Siege Tank").found, r, "40k").complete, false, "without a price it is still asked");
});

test("a squad whose special models have no number is not shrunk to its counted rows", () => {
  const m = parse("Hearth Guard (90 points)\n• Hearth Guard w/ rotary cannon\n• Rotary cannon\n• 7x Hearth Guard w/ ion blaster\n• 7x Ion blaster");
  assert.equal(m.found[0].models, 10);
  assert.equal(parse("10x Hearth Guard (90 points)\n• 9x Armsman\n• 1x Hearth Guard").found[0].models, 10, "a name the datasheet lacks is not a wrong count");
});

test("an option taken by nobody does not remove the squad", () => {
  const m = parse("Hearth Guard (90 points)\n• 10x Hearth Guard\n• 0x Hearth Guard with rotary cannon"); assert.equal(m.found[0].models, 10); assert.deepEqual(m.missed, []);
});

test("two priced squads of one datasheet stay two squads", () => {
  const m = parse("10x Boyz85 pts\n• 9x Boyz\n• 1x Boyz\n10x Boyz85 pts\n• 9x Boyz\n• 1x Boyz\n1x Siege Tank100 pts: Big gun\n1x Siege Tank100 pts: Big gun");
  assert.deepEqual(m.found.map(e => [e.unit.name, e.models]), [["Boyz", 10], ["Boyz", 10], ["Siege Tank", 1], ["Siege Tank", 1]]); assert.equal(total(m).total, 370);
});

test("a list named after a unit is a title, and a long description is not an unread unit", () => {
  const m = parse("Boyz (2000 points) - Season Handbook\n\"" + "A great green tide rolls over the hills and into the valley below, ".repeat(3) + "\"\nWarboss");
  assert.deepEqual(m.found.map(e => e.unit.name), ["Warboss"]); assert.deepEqual(m.missed, []);
});

test("one price on two units is dropped by the split, not given to the second", () => {
  const text = "10 Boyz and Siege Tank (185 points)", m = parse(text), [x] = need(m);
  assert.match(x.text, /price covers both/); assert.equal(RR.applyChoice(text, x, 0), "10 Boyz\nSiege Tank");
});

test("a leader asks only when the squads differ, and 'the 20 Boyz' names one by size", () => {
  const led = t => parse(t).found.filter(e => e.role === "bodyguard").map(e => e.models);
  assert.deepEqual(need(parse("Warboss leading Boyz\n10 Boyz\n10 Boyz")), []); assert.deepEqual(led("Warboss leading Boyz\n10 Boyz\n10 Boyz"), [10]);
  assert.equal(need(parse("Warboss leading Boyz\n10 Boyz\n20 Boyz")).length, 1); assert.deepEqual(led("Warboss leading the 20 Boyz\n10 Boyz\n20 Boyz"), [20]);
  assert.match(need(parse("Warboss leading the 20 Boyz\n10 Boyz"))[0].text, /Which squad/);
});

test("the list creator prices a further copy at its own price", () => {
  assert.deepEqual([1, 2, 3].map(n => LC.cost(tank, "40k", n)), [100, 100, 125]);
});
