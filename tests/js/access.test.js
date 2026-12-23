// Burndown 141 to 149 on the real page in jsdom, with the small made-up catalogue. The browser-only parts are in tools/journeys.js.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open, UNITS} = require("./fixtures/page.js"), Next = require("../../web/next_step.js"), RR = require("../../web/roster_review.js"), Prep = require("../../web/prep.js");

test("141: with one army in, the first button adds the opponent on the empty side", async () => {
  assert.equal(Next.choose({own: "Orks", enemy: ""}).key, "opponent"); assert.equal(Next.choose({own: "", enemy: "Orks"}).key, "paste");
  for (const [mine, full, empty] of [["A", "a", "b"], ["B", "b", "a"]]) {
    const p = await open({}); await p.list(empty, ""); await p.list(full, "10 Boyz"); await p.change("#f" + full, "Orks"); await p.list(full, "10 Boyz"); await p.change("#pip-side", mine); await p.wait(20);
    const b = p.q("#pip-next [data-next]"); assert.equal(b.textContent, "Add opponent"); b.click(); await p.wait(5);
    assert.equal(p.d.activeElement.id, "l" + empty); assert.equal(p.q("#l" + full).value, "10 Boyz"); p.close();
  }
});

test("142: every squad without a price has its own link, and settling one leaves the other", async () => {
  const boyz = (at, amount) => ({e: {unit: {name: "Boyz"}, models: 10, at, key: "Boyz#" + (at + 1)}, amount}), build = rows => RR.build({side: "a", faction: "Orks", match: {}, check: {cost: {rows, missing: []}}}).price;
  const two = build([boyz(0, 100), boyz(1, null), boyz(2, null)]);
  assert.deepEqual(two.map(x => [x.at, x.key]), [[1, "Boyz#2"], [2, "Boyz#3"]]); assert.match(two[0].text, /squad 2 of 3/);
  assert.deepEqual(build([boyz(0, 100), boyz(1, 90), boyz(2, null)]).map(x => x.at), [2]);
  const units = {...UNITS, ORK: UNITS.ORK.map(u => u.name === "Boyz" ? {...u, points: []} : u)}, p = await open({units});
  await p.change("#fa", "Orks"); await p.list("a", "10 Boyz (100 points)\n10 Boyz\n10 Boyz");
  const go = () => [...p.d.querySelectorAll('#roster-review [data-rr-go^="a|unit"]')];
  assert.equal(go().length, 2); go()[1].click(); const box = p.q("#la");
  assert.equal(box.value.slice(0, box.selectionStart).split("\n").length, 3, "the third line is selected");
  await p.list("a", "10 Boyz (100 points)\n10 Boyz\n10 Boyz (100 points)"); assert.equal(go().length, 1); p.close();
});

test("143: an edit marks the total at once, and Analyse uses the final list even when an earlier reading ends last", async () => {
  const p = await open({}); await p.change("#fa", "Orks"); await p.list("a", "10 Boyz (100 points)"); await p.list("b", "Immortals (70 points)");
  const total = () => p.q("#pip-roster-a").textContent, type = t => { p.q("#la").value = t; p.q("#la").dispatchEvent(new p.w.Event("input", {bubbles: true})); };
  assert.match(total(), /100 \//); type("10 Boyz (110 points)"); assert.match(total(), /Updating/); assert.doesNotMatch(total(), /100/);
  // the first reading waits for a slow file; the second one doesn't
  const gates = []; p.w.eval("ufwLoad"); const real = p.w.ufwLoad; p.w.ufwLoad = () => new Promise(ok => gates.push(ok));
  const first = p.run("refreshMatches()"); type("10 Boyz (120 points)"); const second = p.run("refreshMatches()"); await p.wait(5);
  gates[1](); await p.wait(5); gates[0](); await Promise.all([first, second]); assert.equal(p.run("MATCH.a.found[0].pts"), 120); p.w.ufwLoad = real;
  let sent = ""; p.w.unitBrief = u => (u.unit || u).name; p.w.askFor = async () => async t => { sent = t; throw {code: "cancelled"}; };
  type("10 Boyz (130 points)"); type("20 Boyz (240 points)"); await p.run("runCoach()"); await p.wait(400);
  assert.match(sent, /20 Boyz \(240 points\)/); assert.doesNotMatch(sent, /130 points/); assert.match(total(), /240 \//);
  type("10 Boyz (130 points)"); type("20 Boyz (240 points)"); await p.wait(400); assert.match(total(), /240 \//, "going back to the same text brings the total back"); p.close();
});

test("148: a failed faction file is named and fetched again alone, with both lists and choices kept", async () => {
  const p = await open({storage: {}}), real = p.w.fetch, asked = []; let down = true;
  p.w.fetch = async f => { if (/rules\/40k/.test(f)) asked.push(f); if (down && f === "rules/40k/ORK.json") throw Error("offline"); return real(f); };
  p.run("for (const k of Object.keys(RULES)) delete RULES[k]");
  p.q("#la").value = "10 Boyz (100 points)"; p.q("#fa").value = "Orks"; await p.run('fillDets($("#da"), "Orks", "Bully Boyz")'); await p.change("#fb", "Necrons"); await p.list("b", "Immortals (70 points)");
  const bar = p.q("#rules-failed"); assert.equal(bar.hidden, false); assert.match(bar.textContent, /^Orks: the rules file did not download/); assert.equal(p.run("MATCH.b.found.length"), 1, "the other army is read");
  await p.list("b", "Immortals (75 points)"); assert.equal(p.run("MATCH.b.found[0].pts"), 75); assert.equal(p.run("state().da"), "Bully Boyz"); assert.equal(asked.filter(f => /ORK/.test(f)).length, 1, "not asked for again until the player says so");
  down = false; asked.length = 0; let drawn = 0; const render = p.w.render; p.w.render = (...a) => { drawn++; return render(...a); };
  p.q("#rules-retry").click(); await p.wait(60);
  assert.deepEqual(asked, ["rules/40k/ORK.json"]); assert.equal(drawn, 1); assert.equal(bar.hidden, true); assert.equal(p.run("MATCH.a.found[0].unit.name"), "Boyz"); assert.equal(p.q("#la").value, "10 Boyz (100 points)"); assert.equal(p.q("#lb").value, "Immortals (75 points)"); assert.equal(p.run("state().da"), "Bully Boyz"); p.close();
});

test("149: the printed card holds the saved plan, both openings, the scoring cue and the fallback; notes to self are optional", () => {
  const b = {game: "40k", opponent: "Necrons", plan: "Hold two", mission: "Take and Hold", firstOpen: "Boyz forward", firstReply: "They shoot", firstRevise: "Swap", secondOpen: "Hide", secondReply: "They sit", secondRevise: "Go", failure: "Score home", endgame: "Meganobz on home", unverified: "SECRET NOTE", focus: "Roles", bundle: {date: "2026-12-22"}}, army = {name: "Green Tide", pinV: 3};
  const all = Prep.printCard(b, army); for (const x of ["Green Tide v3", "2026-12-22", "Boyz forward", "Hide", "Take and Hold. Last round: Meganobz on home", "Score home", "SECRET NOTE"]) assert.ok(all.includes(x), x);
  assert.ok(!Prep.printCard(b, army, {notes: false}).includes("SECRET NOTE")); assert.match(Prep.printCard({...b, secondOpen: ""}, army), /Not written yet/);
});

// Burndown 51 to 54: the four list cases that the browser check (150) runs as well.
test("51 to 54: a priced bullet is a squad, two on a line are split when confirmed, zero is flagged, and a leader keeps the chosen squad", async () => {
  const points = (...a) => a.map(([n, c]) => ({models: n + " models", cost: String(c)})), units = {...UNITS, ORK: [{...UNITS.ORK[0], composition: ["1 Boss Nob", "9-19 Boyz"], points: points([10, 85], [20, 170])}, {...UNITS.ORK[1], name: "Warboss", leads: ["Boyz"], points: points([1, 100])}, ...UNITS.ORK.slice(3)]};
  const p = await open({units}); await p.change("#fa", "Orks"); const found = () => JSON.parse(JSON.stringify(p.run("MATCH.a.found.map(e => [e.unit.name, e.models, e.role])"))), total = () => p.run("listCheck(MATCH.a, 'a').tot"), press = async s => { p.q("#roster-review " + s).click(); await p.wait(30); };
  await p.list("a", "Warboss\n• 10x Boyz (85 points)\n  ◦ 10x Slugga"); assert.equal(total(), 185); assert.deepEqual(found().map(x => x[0]), ["Warboss", "Boyz"]);
  await p.list("a", "10 Boyz and 11 Gretchin"); assert.deepEqual(found(), []); assert.match(p.q("#roster-review").textContent, /Line 1 may contain two units/); assert.deepEqual([...p.d.querySelectorAll("#roster-review ol li")].map(x => x.textContent), ["10 Boyz", "11 Gretchin"]); await press("[data-rr-action]");
  assert.equal(p.q("#la").value, "10 Boyz\n11 Gretchin"); assert.deepEqual(found().map(x => x[1]), [10, 11]);
  await p.list("a", "Warboss\n0 Boyz"); assert.equal(total(), 100); assert.match(p.q("#roster-review").textContent, /Line 2 “0 Boyz” · Boyz has 0 models/); await p.list("a", "Boyz"); assert.match(p.q("#ua").textContent, /Size assumed: 10/);
  await p.list("a", "Warboss leading Boyz\n10 Boyz\n20 Boyz"); assert.match(p.q("#roster-review").textContent, /Which squad does Warboss lead.*10 Boyz · line 2.*20 Boyz · line 3/); await press('[data-rr-action$="|1"]');
  const led = () => found().filter(x => x[2] === "bodyguard").map(x => x[1]); assert.deepEqual(led(), [20]); assert.equal(p.q("[data-rr-action]"), null);
  await p.list("a", p.q("#la").value.split("\n").toSorted().join("\n")); assert.deepEqual(led(), [20]); assert.equal(found().length, 3); p.close();
});
