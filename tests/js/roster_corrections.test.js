"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const LP = require("../../web/listparse"), AR = require("../../web/army_rules"), RR = require("../../web/roster_review");
const AoS = require("../../web/aos_play"), checkAoS = require("../../web/aos_listcheck").check;
const kit = require("./fixtures/aos_roster");
const knights = {...kit.knights, name: "Blood Knights", stats: {...kit.knights.stats, Cost: "190"}};
const host = {...kit.rulesA, units: [knights]};
const review = (match, rules, game = "40k") => RR.build({side: "a", match, check: {cost: AR.totalOf(match.found, rules, game)}});

test("60 a conflicting reinforced size requires one decision for price, list and combat", () => {
  const read = t => LP.parse(host, t, "aos");
  const [target] = AoS.unitFacts(kit.B, "B");
  for (const text of ["5 Blood Knights (Reinforced)", "• 5 Blood Knights (380)\n  ◦ Reinforced", "5x Blood Knights (190 points)\n• Reinforced"]) {
    const m = read(text);
    assert.equal(m.found.length, 0);
    const [issue] = review(m, host, "aos").need;
    assert.deepEqual(issue.actions, ["Use 5 standard", "Use 10 reinforced"]);
    const damage = issue.actions.map((_, i) => {
      const fixed = read(RR.applyChoice(text, issue, i));
      assert.equal(fixed.found.length, 1);
      assert.equal(fixed.found[0].models, i ? 10 : 5);
      assert.equal(!!fixed.found[0].reinforced, !!i);
      assert.equal(AR.totalOf(fixed.found, host, "aos").total, i ? 380 : 190);
      assert.ok(!checkAoS(fixed.found, host).issues.some(s => /reinforced/i.test(s)));
      const [u] = AoS.unitFacts(fixed, "A");
      assert.equal(u.points, i ? 380 : 190);
      return AoS.attack.compute(u, target, {mode: "melee"}).base.expectedDamage;
    });
    assert.ok(Math.abs(damage[1] - damage[0] * 2) < 1e-9);
  }
  assert.equal(read("Blood Knights\n• Reinforced").found[0].models, 10);
  assert.ok(checkAoS([{unit: knights, models: 5, reinforced: true}], host).issues.some(s => /5 standard or 10 reinforced/.test(s)));
});

const {JSDOM} = require("jsdom");
function showReview(text, rules, game = "40k") {
  const dom = new JSDOM("<div id=review></div>"), panel = dom.window.document.querySelector("#review");
  const state = {panel, text, edits: 0, close: () => dom.window.close()};
  const refresh = () => {
    state.m = LP.parse(rules, state.text, game);
    RR.render(panel, [review(state.m, rules, game)], {edit(side, update) {
      assert.equal(side, "a");
      state.text = update(state.text);
      state.edits++;
      refresh();
    }});
  };
  refresh();
  return state;
}
test("60 the reinforcement choice in Check both lists updates the roster and total", () => {
  const page = showReview("5 Blood Knights (190)\n• Reinforced", host, "aos");
  try {
    const btn = page.panel.querySelector('[data-rr-action="a|0|1"]');
    assert.match(btn?.textContent || "", /10 reinforced/);
    btn.click();
    assert.equal(page.text, "10 Blood Knights\n• Reinforced");
    assert.equal(AR.totalOf(page.m.found, host, "aos").total, 380);
    assert.equal(page.edits, 1);
  } finally { page.close(); }
});

const {unit, wpn} = require("./fixtures/ab_roster");
const breakdown = require("../../web/army_breakdown");
test("59 paid equipment counts exactly once, uncounted options keep named subtotals", () => {
  const tank = unit("Siege Tank", {n: 1, pts: 100});
  tank.points.push({models: "per Turret", cost: "15 pts"});
  const rules = {faction: "Testers", units: [tank]};
  for (const price of ["", " (130 points)"]) for (const row of ["2x Turret", "Turrets x2", "1x Turret\n◦ 1x Turret"]) {
    const m = LP.parse(rules, "Siege Tank" + price + "\n◦ " + row);
    const cost = AR.totalOf(m.found, rules, "40k");
    assert.equal(cost.total, 130);
    assert.equal(cost.rows[0].priced, 130);
    assert.equal(cost.complete, true);
    assert.equal(breakdown.unitFacts(m, {})[0].points, 130);
  }
  for (const row of ["", "◦ Turret", "◦ ?x Turret"]) {
    const m = LP.parse(rules, "Siege Tank\n" + row);
    const cost = AR.totalOf(m.found, rules, "40k");
    assert.equal(cost.complete, false);
    assert.equal(cost.total, 100);
    assert.equal(cost.rows[0].amount, null);
    assert.match(AR.label(cost), /Siege Tank · Turret/);
    assert.match(review(m, rules).price[0].text, /100 pts subtotal.*quantity unknown for Turret/);
    assert.equal(breakdown.unitFacts(m, {})[0].points, null);
  }
  assert.equal(AR.priceOf({unit: tank, wargear:["0x Turret"]}, rules, "40k").amount, 100);
  assert.equal(AR.priceOf({unit: tank, wargear:["1x Turret"], gearSource: {n: 2}}, rules, "40k").amount, null);
});

test("58 same-size prices follow the copy number, even for a group reviewed in isolation", () => {
  const skiff = unit("Skiff", {n: 1});
  for (const points of [
    [{models: "1 model (first)", cost: 100}, {models: "1 model (additional)", cost: 140}],
    [{models: "1 model", condition: "Additional", cost: 140}, {models: "1 model", condition: "First copy", cost: 100}]
  ]) {
    skiff.points = points;
    const rules = {faction: "Test", units: [skiff]};
    const m = LP.parse(rules, "Skiff\nSkiff");
    assert.equal(AR.totalOf(m.found, rules, "40k").total, 240);
    assert.equal(AR.totalOf([{unit: skiff}, {unit: skiff}], rules, "40k").total, 240);
    assert.equal(AR.totalOf(m.found.slice(1), rules, "40k").total, 140);
    assert.deepEqual(breakdown.unitFacts(m, {}).map(r => r.points), [100, 140]);
    assert.equal(review(m, rules).need.length, 0);
  }
});

test("58 unknown price conditions require an explicit, persistent choice", () => {
  const skiff = unit("Skiff", {n: 1});
  skiff.points.push({models: "1 model", cost: 140});
  const rules = {faction: "Test", units: [skiff]}, page = showReview("Skiff\nSkiff", rules);
  try {
    const price = () => AR.totalOf(page.m.found, rules, "40k");
    assert.equal(price().complete, false);
    assert.equal(price().total, 0);
    assert.equal(page.panel.querySelectorAll("[data-rr-action]").length, 4);
    page.panel.querySelector('[data-rr-action="a|1|1"]').click();
    assert.equal(price().total, 140);
    page.panel.querySelector('[data-rr-action="a|0|0"]').click();
    assert.equal(price().total, 240);
    assert.equal(price().complete, true);
    assert.equal(AR.totalOf(LP.parse(rules, page.text).found, rules, "40k").total, 240);
  } finally { page.close(); }
});

const boyz = unit("Boyz", {n: 10, pts: 85, weapons: [wpn("Slugga", {A: 1})]});
boyz.points.push({models: "20 models", cost: 170});
const boss = {...unit("Warboss", {n: 1, pts: 100, kw: ["Character"]}), leads: ["Boyz"]};
const orks = {faction: "Orks", units: [boyz, boss, unit("Gretchin", {n: 11, pts: 45})]};
const parse = text => LP.parse(orks, text);
test("57 long rows preserve a known unit and price, with the remaining gear visible for inspection", () => {
  const rest = "Optional equipment marked by the owner ".repeat(4).trim();
  for (const line of [
    "10 Boyz (85 points): 10x Slugga, " + rest,
    "10 Boyz [85 pts] — 10x Slugga, " + rest,
    "10 Boyz: 10x Slugga, " + rest + " (85 pts)"
  ]) {
    const m = parse(line);
    assert.equal(m.found[0].unit.name, "Boyz");
    assert.equal(m.found[0].pts, 85);
    assert.equal(m.found[0].models, 10);
    assert.equal(m.found[0].remainder, rest);
    assert.ok(review(m, orks).price[0].text.includes(rest));
  }
  const heading = "Army notes: " + rest, unknown = "Original text with Boyz " + rest;
  const m = parse(heading + "\n" + unknown + "\nWarboss");
  assert.deepEqual(m.missed, [unknown]);
  assert.deepEqual(m.found.map(e => e.unit.name), ["Warboss"]);
});

test("56 resolving conflicting counts reprices once and keeps one set of fighters", () => {
  const original = "10 Boyz\n• 3x Boyz\n  ◦ 10x Slugga";
  const page = showReview(original, orks);
  try {
    const q = page.panel;
    assert.match(q.textContent, /Line 1 “10 Boyz”.*line 2 “• 3x Boyz”.*difference of 7/);
    assert.match(q.querySelector("[data-rr-go]").dataset.rrGo, /^a\|count\|1/);
    assert.equal(page.m.found.length, 0);
    q.querySelector("[data-rr-action]").click();
    assert.equal(page.edits, 1);
    for (const corrected of [page.text, original.replace("3x", "10x")]) {
      const m = parse(corrected), [group] = breakdown.unitFacts(m, {});
      assert.equal(review(m, orks).need.length, 0);
      assert.equal(m.found.length, 1);
      assert.equal(AR.totalOf(m.found, orks, "40k").total, 85);
      assert.equal(group.weapons[0].list[0].firers, 10);
      assert.deepEqual(m.found[0].wargear, ["10x Slugga"]);
    }
    assert.equal(parse("Warboss leading Boyz\n" + original).found.length, 1, "no inline copy of a pending squad");
  } finally { page.close(); }
});

test("55 mixed Kabalites count specialists once, including their nested weapons", () => {
  const special = ["Blaster", "Dark lance", "Shredder", "Splinter cannon"];
  const squad = unit("Kabalite Warriors", {n: 10, weapons: special.map(w => wpn(w, {}))});
  const rules = {faction: "Drukhari", units: [squad]};
  const text = [
    "Kabalite Warriors (100 points)",
    "• 6x Kabalite Warrior",
    "  ◦ 6x Splinter rifle",
    "• 1x Kabalite Warrior with Blaster",
    "  ◦ 1x Blaster",
    "  ◦ 1x Close combat weapon",
    "• 1x Kabalite Warrior w/ Dark lance",
    "  ◦ 1x Dark lance",
    "• 1x Kabalite Warrior (Shredder)",
    "  ◦ 1x Shredder",
    "• 1x Kabalite Warrior with Splinter cannon"
  ].join("\n");
  const m = LP.parse(rules, text);
  assert.equal(m.found.length, 1);
  const [s] = m.found;
  assert.equal(s.models, 10);
  for (const name of special) assert.equal(s.wargear.filter(w => w === "1x " + name).length, 1);
  assert.equal(AR.totalOf(m.found, rules, "40k").total, 100);
  assert.equal(LP.parse(rules, "Kabalite Warriors\n• 6x Kabalite Warrior\n• 1x Blaster").found[0].models, 6);
});

test("54 the chosen bodyguard follows the written squad through reordering, saving and reloading", () => {
  const page = showReview("Warboss leading Boyz\n10 Boyz\n20 Boyz", orks);
  try {
    assert.ok(page.m.found.every(e => e.group == null));
    const choices = page.panel.querySelectorAll("[data-rr-action]");
    assert.deepEqual(Array.from(choices, b => b.textContent), ["10 Boyz · line 2", "20 Boyz · line 3"]);
    choices[1].click();
    const [leader, small, large] = page.text.split("\n");
    const saved = JSON.stringify({text: [leader, large, small].join("\n")});
    for (const t of [page.text, JSON.parse(saved).text]) {
      const m = parse(t), [l] = m.found;
      assert.equal(m.found.length, 3);
      assert.equal(l.role, "leader");
      assert.equal(m.found.find(e => e.role === "bodyguard" && e.group === l.group).models, 20);
      assert.equal(AR.totalOf(m.found, orks, "40k").total, 355);
      assert.equal(review(m, orks).need.length, 0);
    }
    const deleted = parse([leader, small].join("\n"));
    assert.equal(deleted.found.length, 2);
    assert.equal(deleted.found[0].group, null);
    assert.equal(review(deleted, orks).need.length, 1);
    const sameSize = parse([leader, large.replace("20", "10"), small].join("\n"));
    assert.equal(sameSize.found[1].role, "bodyguard");
    assert.equal(sameSize.found[2].role, null);
  } finally { page.close(); }
});

test("53 zero models are excluded while omitted counts still show the default size", () => {
  for (const row of ["0 Boyz (85 pts)", "0x Boyz", "Boyz x0", "0xBoyz", "Boyz\n• 0x Boyz"]) {
    const m = parse("Warboss\n" + row);
    assert.equal(m.found.length, 1);
    assert.equal(AR.totalOf(m.found, orks, "40k").total, 100);
    assert.equal(breakdown.unitFacts(m, {}).length, 1);
    assert.match(review(m, orks).need[0].text, /Line [23].*0 models.*excluded/);
  }
  assert.equal(parse("Warboss leading 0 Boyz").found.length, 1);
  assert.equal(parse("Warboss leading Boyz\n0 Boyz").found.length, 1);
  const e = parse("Boyz").found[0];
  assert.equal(e.models, 10);
  assert.equal(e.defaultedModels, true);
  assert.equal(AR.priceOf(e, orks, "40k").amount, 85);
  const ctx = {GAME: "40k", WHArmyRules: AR};
  require("node:vm").runInNewContext(require("node:fs").readFileSync(require.resolve("../../web/unitreview"), "utf8"), ctx);
  assert.match(ctx.urCostDetail(e, orks), /10 models · 85 pts · default size/);
  assert.doesNotMatch(ctx.urCostDetail(parse("10 Boyz").found[0], orks), /default size/);
});

test("52 previewing two units leaves the text untouched until confirmation", () => {
  for (const rows of [["10 Boyz", "11 Gretchin"], ["10x Boyz (85 pts)", "11x Gretchin (45 pts)"]]) {
    const text = rows.join(" and "), page = showReview(text, orks);
    try {
      assert.equal(page.text, text);
      assert.equal(page.m.found.length, 0);
      assert.deepEqual(Array.from(page.panel.querySelectorAll("ol li"), el => el.textContent), rows);
      page.panel.querySelector("[data-rr-action]").click();
      assert.equal(page.text, rows.join("\n"));
      assert.equal(page.edits, 1);
      assert.deepEqual(page.m.found.map(e => e.models), [10, 11]);
      assert.equal(AR.totalOf(page.m.found, orks, "40k").total, 130);
    } finally { page.close(); }
  }
  const duo = unit("Boyz and Gretchin", {n: 10, pts: 100});
  const whole = LP.parse({...orks, units: [...orks.units, duo]}, "10 Boyz and Gretchin (100 pts)");
  assert.equal(whole.found[0].unit.name, duo.name);
  assert.deepEqual(whole.missed, []);
});

test("51 the priced bulleted squad counts alongside its leader, nested gear does not", () => {
  for (const prefix of ["", "• "]) {
    const m = parse("Warboss\n" + prefix + "10x Boyz (85 points)\n  ◦ 10x Slugga");
    assert.deepEqual(m.found.map(e => [e.unit.name, e.models]), [["Warboss", 1], ["Boyz", 10]]);
    assert.deepEqual(m.found[1].wargear, ["10x Slugga"]);
    assert.equal(AR.totalOf(m.found, orks, "40k").total, 185);
    assert.equal(review(m, orks).need.length, 0);
  }
  assert.equal(parse("Boyz\n• 10x Boyz").found.length, 1);
  assert.equal(parse("• 0x Boyz").missedAt[0].problem.kind, "zero");
});

test("53, 58–60 raw saved entries also defer unresolved counts and conditional prices", () => {
  assert.equal(AR.priceOf({unit: boyz, models: 0, pts: 85}, orks, "40k").amount, null);
  assert.equal(AR.priceOf({unit: knights, models: 5, reinforced: true, pts: 380}, host, "aos").amount, null);
  const tank = unit("Siege Tank", {n: 1, pts: 100});
  tank.points.push({models: "1 model", condition: "additional units", cost: 140}, {models: "per turret", cost: 15});
  tank.points[0].condition = "first two copies";
  const entry = {unit: tank, wargear: ["2x Turret (+15 pts)"]};
  assert.equal(AR.priceOf(entry, orks, "40k").amount, null);
  tank.points[0].condition = "first copy";
  assert.equal(AR.totalOf([entry, entry], orks, "40k").total, 300);
});

test("54 two named leaders resolve one shared squad, including after moving it", () => {
  const rules = {...orks, units: [...orks.units, {...boss, name: "Big Mek"}]};
  const text = "Warboss and Big Mek leading Boyz\n10 Boyz\n20 Boyz";
  const m = LP.parse(rules, text);
  const issues = review(m, rules).need;
  assert.equal(issues.length, 1);
  const [leaders, small, large] = RR.applyChoice(text, issues[0], 1).split("\n");
  const resolved = LP.parse(rules, [large, leaders, small].join("\n"));
  assert.deepEqual(resolved.found.map(e => [e.role, e.group]), [["bodyguard", 1], ["leader", 1], ["leader", 1], [null, null]]);
});

test("58 choosing a price for an inline bodyguard leaves the leader's tier untouched", () => {
  const alt = {...boyz, points: [...boyz.points, {models: "10 models", cost: 95}]};
  const rules = {...orks, units: [boss, alt]};
  const text = "Warboss leading 10 Boyz";
  const [issue] = review(LP.parse(rules, text), rules).need;
  const result = LP.parse(rules, RR.applyChoice(text, issue, 1));
  assert.equal(result.found[0].selectedTier, undefined);
  assert.equal(result.found[1].selectedTier, 95);
  assert.equal(AR.totalOf(result.found, rules, "40k").total, 195);
});
