// Burndown 141 to 149 on the real page in jsdom, with the small made-up catalogue. The browser-only parts are in tools/journeys.js.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open, rulesFor, UNITS} = require("./fixtures/page.js"), Next = require("../../web/next_step.js"), RR = require("../../web/roster_review.js"), Prep = require("../../web/prep.js");
const key = (w, el, k, o = {}) => el.dispatchEvent(new w.KeyboardEvent("keydown", {key: k, bubbles: true, cancelable: true, ...o}));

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

async function board() {
  const p = await open({}); await p.change("#fa", "Orks"); await p.list("a", "10 Boyz (100 points)\n10 Gretchin (40 points)"); await p.change("#fb", "Necrons"); await p.list("b", "Immortals (70 points)");
  p.q("#lv-wrap").open = true; p.run("lvRender()"); await p.wait(5); const q = s => p.q("#lv-panel " + s);
  return {...p, q, S: () => JSON.parse(JSON.stringify(p.run("LV.state()"))), click: async s => { q(s).click(); await p.wait(2); }, set: async (s, v) => { const x = q(s); x.value = v; x.dispatchEvent(new p.w.Event("change", {bubbles: true})); await p.wait(2); }};
}
const place = async (b, x, y) => { b.q('[data-lv-xy="0"]').value = x; b.q('[data-lv-xy="1"]').value = y; b.q("[data-lv-place]").dispatchEvent(new b.w.Event("submit", {bubbles: true, cancelable: true})); await b.wait(2); };
test("144: a group is placed in inches from the keyboard", async () => {
  const b = await board(); await b.click('[data-lv-pick="A1"]'); await place(b, "10.5", "20");
  assert.deepEqual(b.S().units.A1.pos, [10.5, 20]); assert.equal(b.d.activeElement.dataset.lvPick, "A1"); assert.match(b.q("").parentNode.querySelector("p.sr").textContent, /A1 is now 10.5" from the left and 20" from the top/);
  const x = b.q('[data-lv-xy="0"]'); key(b.w, x, "ArrowUp"); assert.equal(x.value, "10.75"); key(b.w, x, "ArrowDown"); key(b.w, x, "ArrowDown"); assert.equal(x.value, "10.25"); assert.deepEqual(b.S().units.A1.pos, [10.5, 20], "nothing moves before it is confirmed");
  for (const bad of [["-1", "20"], ["999", "20"], ["", "20"]]) { await place(b, ...bad); assert.match(b.q("#lv-place-e").textContent, /has not moved/); assert.deepEqual(b.S().units.A1.pos, [10.5, 20]); }
  b.close();
});
test("145: board edits come undone in reverse, exactly, and only on this board", async () => {
  const b = await board(), other = {id: "g2", label: "Another game", side: "A"}; b.run("LV").game(other); await b.wait(2);
  await b.click('[data-lv-pick="A1"]'); await place(b, "5", "5"); const elsewhere = JSON.stringify(b.S().units); b.run("LV").game(null); await b.wait(2);
  const states = [b.S().units]; await b.click('[data-lv-pick="A1"]'); await place(b, "10", "10"); states.push(b.S().units);
  await b.set('[data-lv-left="A1"]', "4"); states.push(b.S().units); await b.set('[data-lv-where="A1"]', "reserve");
  await b.click("[data-lv-go]"); assert.match(b.q("[data-lv-res]").textContent, /moves to look at|No move/);
  assert.match(b.q("[data-lv-undo]").textContent, /A1 status/); await b.click("[data-lv-undo]"); assert.equal(b.q("[data-lv-res]").textContent, "", "the old ranking is gone");
  assert.deepEqual(b.S().units.A1, states[2].A1); await b.click("[data-lv-undo]"); assert.deepEqual(b.S().units.A1, states[1].A1); await b.click("[data-lv-undo]"); assert.deepEqual(b.S().units, states[0]); assert.equal(b.q("[data-lv-undo]"), null);
  b.run("LV").game(other); await b.wait(2); assert.equal(JSON.stringify(b.S().units), elsewhere); b.close();
});

test("146: on a phone Tab stays in the More sheet; closing returns to More and a link lands on its section", async () => {
  const p = await open({}), more = p.q(".nav-more"), sum = p.q(".nav-more>summary"), last = p.q(".nav-more-close"), links = [...p.d.querySelectorAll(".nav-more-list a")], phone = v => { p.w.matchMedia = () => ({matches: v, addEventListener() {}}); };
  phone(true); const show = async () => { more.open = true; more.dispatchEvent(new p.w.Event("toggle")); await p.wait(10); };
  await show(); assert.ok(links.includes(p.d.activeElement)); last.focus(); key(p.w, last, "Tab"); assert.equal(p.d.activeElement, links[0]); key(p.w, links[0], "Tab", {shiftKey: true}); assert.equal(p.d.activeElement, last);
  key(p.w, last, "Escape"); assert.equal(more.open, false); assert.equal(p.d.activeElement, sum); await show(); last.click(); assert.equal(p.d.activeElement, sum);
  await show(); const a = links.find(x => x.dataset.view === "tactics"); a.click(); await p.wait(30); await p.wait(30); assert.ok(p.q("#v-tactics").contains(p.d.activeElement));
  phone(false); sum.focus(); await show(); assert.equal(p.d.activeElement, sum); last.focus(); const e = new p.w.KeyboardEvent("keydown", {key: "Tab", bubbles: true, cancelable: true}); last.dispatchEvent(e); assert.equal(e.defaultPrevented, false); p.close();
});

test("147: a screen left before the page was ready doesn't open later, and coming back opens it once", async () => {
  const p = await open({}), start = p.q("#pip-start"), opened = [], go = async h => { p.w.location.hash = h; await p.wait(20); };
  p.w.WHLearning.open = a => { opened.push(a); }; start.hidden = true;
  await go("#practice"); await go("#review"); start.hidden = false; await p.wait(600); assert.deepEqual(opened, ["review"]);
  start.hidden = true; await go("#practice"); await go("#review"); await go("#practice"); start.hidden = false; await p.wait(600); assert.deepEqual(opened, ["review", "practice"]); p.close();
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
