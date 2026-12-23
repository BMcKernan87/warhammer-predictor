// Website burndown batch 5 (items 40 to 50): forecast scoring, right game and revision, round scores, blind guessing,
// squads, map links, trimmed clips, batch import, resuming, dialog focus and loading the replay viewer late.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const {open} = require("./fixtures/page.js");
const L = require("../../web/forecast_ledger.js"), S = require("../../web/game_stepper.js"), R = require("../../web/game_record.js"),
  V = require("../../web/game_reviews.js"), F = require("../../web/game_frame_review.js"), I = require("../../web/game_import.js"), T = require("../../web/replay_loader.js");
const web = f => fs.readFileSync(path.join(__dirname, "../../web", f), "utf8");
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " vs " + b);
const storage = () => { const m = new Map(); return {get length() { return m.size; }, key: i => [...m.keys()][i] ?? null, getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };

const event = (round, side, unit, what, phase = "Movement") => ({round, side, phase, unit, event: what});
const record = (over = {}) => R.revision({game: "40k", title: "Orks vs Necrons", date: "2026-11-01", source: "file: a.md", source_hash: "hash-a", extracted: "2026-12-01T00:00:00Z",
  armies: {A: {faction: "Orks", list: ["10 Boyz", "10 Beast Snagga Boyz", "Meganobz"]}, B: {faction: "Necrons", list: ["10 Immortals", "10 Immortals", "Canoptek Wraiths"]}},
  missions: {A: "Take and Hold", B: "Take and Hold"}, deployment: "Both sides line up.", reserves: [], destroyed: [],
  events: [event(1, "A", "Boyz", "advance"), event(1, "B", "Immortals", "hold"), event(2, "A", "Meganobz", "charge", "Charge"), event(3, "B", "Canoptek Wraiths", "fight", "Fight")],
  round_vp: [{round: 1, a: 5, b: 1}], final: {a: 80, b: 60, winner: "A", verified: true}, ...over});

test("40: three outcomes, a pick that is the likeliest of them and a score that is the same from either side", () => {
  const f = {p_a: 0.48, p_draw: 0.05, p_b: 0.47}, p = L.probs(f);
  assert.equal(L.pick(p), "A");
  assert.equal(L.pick(L.probs({p_a: 0.3, p_b: 0.3, p_draw: 0.4})), "draw");
  assert.equal(L.pick(L.probs({p_a: 0.475, p_b: 0.475})), "", "a tie for first is no pick");
  const swapped = L.probs({p_a: f.p_b, p_b: f.p_a, p_draw: f.p_draw});
  for (const o of L.OUTCOMES) near(L.score(p, o), L.score(swapped, L.swap(o)));
  near(L.score({A: 1, draw: 0, B: 0}, "A"), 0); near(L.score({A: 1, draw: 0, B: 0}, "draw"), 2);
  assert.equal(L.probs({p_a: 0.5}), null);
  // a recorded draw stays a draw; a grade that only says "missed" is left out and counted
  const forecasts = [{id: "x", forecast: {...f, source: "Pip, list-adjusted"}, forecast_data: f}, {id: "y", forecast: f, predictions: [{id: "P", type: "winner"}]}];
  const out = L.outcomes(forecasts, {x: {outcome: {result: "draw"}}, y: {items: {P: {outcome: "miss"}}}});
  same(out.rows.map(r => r.outcome), ["draw"]); same(out.old, ["y"]);
  same([L.tally(out.rows, "pip").right, L.tally(out.rows, "pip").n], [0, 1]);
});

test("41: only the same system and pairing can grade a forecast, with sides mapped or asked for", () => {
  const f = {game: "40k", setup: {fa: "Orks", fb: "Necrons"}}, g = record(), army = (a, b) => ({A: {faction: a, list: []}, B: {faction: b, list: []}});
  assert.equal(L.mapping(f, g), "same");
  assert.equal(L.mapping(f, {...g, armies: army("Necrons", "Orks")}), "reversed");
  assert.equal(L.mapping(f, {...g, game: "aos"}), null);
  assert.equal(L.mapping(f, {...g, armies: army("Orks", "Aeldari")}), null);
  assert.equal(L.mapping({game: "40k", setup: {fa: "Orks", fb: "Orks"}}, {...g, armies: army("Orks", "Orks")}), "mirror");
  assert.equal(L.resultFrom(g, false), "A"); assert.equal(L.resultFrom(g, true), "B");
  assert.equal(L.resultFrom({final: {a: 80, b: 60, winner: "A", verified: false}}, false), null, "an unverified result settles nothing");
  assert.match(L.gameLabel(g, R.identity(g)), /Orks v Necrons · 2026-11-01 · Take and Hold/);
  assert.doesNotMatch(L.gameLabel(g, R.identity(g)), /80|60/);
  assert.match(L.gameLabel({...g, date: null}), /event date not stated, imported 2026-12-01/);
});

test("40 and 41 on the page: a set result is kept, and a grade names the revision it used", async () => {
  const g = record({armies: {A: {faction: "Necrons", list: ["Immortals"]}, B: {faction: "Orks", list: ["Boyz"]}}});
  const aos = R.revision({...record(), game: "aos", source_hash: "hash-aos"});
  const fc = {id: "f1", game: "40k", locked: "2026-10-01T00:00:00Z", hash: "h", setup: {fa: "Orks", fb: "Necrons"}, forecast: {p_a: 0.48, p_b: 0.47, p_draw: 0.05, source: "Pip, list-adjusted"},
    forecast_data: {p_a: 0.4, p_b: 0.57, p_draw: 0.03}, predictions: [{id: "P1", type: "winner", statement: "Orks win", probability: 0.5}]};
  const p = await open({db: {["games/" + g.id]: g, ["games/" + aos.id]: aos, "forecasts/f1": fc}, hash: "#ledger"});
  await p.wait(20);
  let prompt = "";
  p.w.askFor = async () => Object.assign(async () => ({text: ""}), {json: async x => { prompt = x; return {P1: {outcome: "miss", evidence: "stated"}}; }, limits: async () => null});
  const pick = p.q('[data-g="f1"]');
  assert.equal(pick.options.length, 2, "the AoS record isn't offered");
  assert.match(pick.options[1].textContent, /sides reversed/);
  await p.change('[data-outcome="f1"]', "draw"); await p.wait(20);
  same(p.db.docs["grades/f1"].outcome.result, "draw");
  assert.match(p.q("#lwin").textContent, /No game here is known to have been forecast before it was played.*Kept apart/s);
  await p.change('[data-start="f1"]', "2026-11-01T10:00"); await p.wait(20);
  assert.match(p.q("[data-win-main]").textContent, /Pip, adjusted for the lists10 \/ 1/);
  p.q('[data-g="f1"]').value = R.identity(g).revisionId;
  await p.run('gradeWithClaude("f1")'); await p.wait(20);
  const saved = p.db.docs["grades/f1"];
  assert.match(prompt, /Army A in the forecast is Orks, which is side B of the record/);
  same([saved.outcome.result, saved.record.revisionId, saved.record.reversed, saved.items.P1.revisionId], ["draw", g.revisionId, true, g.revisionId]);
  // a later revision doesn't take over the earlier evidence
  const next = R.revision({...g, events: g.events.slice(0, 2)}, g);
  await p.w.eval("DBP").then(db => db.doc("games/" + next.id).set(next)); await p.wait(20);
  assert.match(p.q("[data-graded-by]").textContent, /sides reversed.*Another revision of this game exists/);
  same(p.db.docs["grades/f1"].record.revisionId, g.revisionId);
  // a verified result fills in the outcome when nobody has set one
  await p.change('[data-outcome="f1"]', ""); await p.wait(20);
  assert.equal(p.db.docs["grades/f1"].outcome, undefined);
  p.q('[data-g="f1"]').value = g.revisionId; await p.run('gradeWithClaude("f1")'); await p.wait(20);
  same(p.db.docs["grades/f1"].outcome.result, "B");
  same(p.errors, []); await p.wait(300); p.close();
});

test("42: one score per round, each side on its own, conflicts for review and nothing early", () => {
  const known = (rows, step) => { const g = record({round_vp: rows}), list = S.steps(g); return S.known(g, list, step).vp; };
  const twice = known([{round: 1, a: 5, b: 1}, {round: 1, a: 5, b: 1}], 3);
  same([twice.a, twice.b, twice.rounds, twice.partial], [5, 1, 1, false]);
  const half = known([{round: 1, a: 5, b: null}], 3);
  same([half.a, half.missing.b, half.partial], [5, [1], true]);
  const split = known([{round: 1, a: 5, b: 1}, {round: 1, a: 8, b: 1}], 3);
  same([split.conflicts, split.a, split.b], [[1], 0, 1]);
  const early = known([{round: 1, a: 5, b: 1}, {round: 2, a: 9, b: 9}, {round: 2, a: 7, b: 9}], 3);
  same([early.a, early.b, early.conflicts, early.partial], [5, 1, [], false], "round 2 says nothing while it is being played");
  const show = (rows, step) => { const {window: w} = new JSDOM("<main></main>", {runScripts: "outside-only"}); w.eval(web("game_stepper.js"));
    const ui = w.WHGameStepper.render(w.document.querySelector("main"), record({round_vp: rows})); ui.go(step); return w.document.querySelector("[data-step-known]").textContent; };
  assert.match(show([{round: 1, a: 5, b: 1}, {round: 1, a: 5, b: 1}], 3), /Orks 5 · Necrons 1 after 1 round/);
  assert.match(show([{round: 1, a: 5, b: null}], 3), /Orks 5 · Necrons unknown after 1 round/);
  assert.match(show([{round: 1, a: 5, b: 1}, {round: 1, a: 8, b: 1}], 3), /Orks unknown \(round 1 recorded two ways\) · Necrons 1/);
});

function stepper(g, options) {
  const {window: w} = new JSDOM("<main></main>", {runScripts: "outside-only"});
  for (const f of ["game_map", "game_map_view", "game_record", "game_map_editor", "game_stepper"]) w.eval(web(f + ".js"));
  const el = w.document.querySelector("main"), ui = w.WHGameStepper.render(el, g, options), q = s => el.querySelector(s);
  return {w, el, ui, q, click: s => q(s).click(), fire: (s, value, type = "change") => { q(s).value = value; q(s).dispatchEvent(new w.Event(type, {bubbles: true})); }};
}
test("43: every way forward protects an unseen move, cancel keeps the draft and a skip earns nothing", () => {
  const ways = {next: x => x.click('[data-step-go="next"]'), end: x => x.click('[data-step-go="last"]'), round: x => x.click('[data-step-round="3"]'),
    phase: x => x.fire("[data-phase]", x.q("[data-phase]").lastChild.value), slider: x => x.fire("[data-step-seek]", "4", "input"), decision: x => { x.click('[data-stop="forward"]'); x.click('[data-stop="forward"]'); },
    key: x => x.q(".pip-stepper").dispatchEvent(new x.w.KeyboardEvent("keydown", {key: "End", bubbles: true}))};
  for (const [name, go] of Object.entries(ways)) {
    const x = stepper(record(), {guess: true});
    go(x);
    same([x.ui.at(), x.ui.pending()], [0, 1], name);
    assert.doesNotMatch(x.q("[data-step-body]").textContent, /advance/, name);
    assert.equal(x.q("[data-step-seek]").value, "0");
    if (name === "next") continue;
    x.q("[data-step-plan]").value = "Hold the middle"; go(x);
    assert.equal(x.q("[data-step-plan]").value, "Hold the middle", name + " again keeps what was typed");
    x.click("[data-step-cancel]");
    assert.equal(x.ui.pending(), null);
    x.click('[data-step-go="next"]');
    assert.equal(x.q("[data-step-plan]").value, "Hold the middle");
  }
  const x = stepper(record(), {guess: true});
  x.click('[data-step-go="last"]');
  assert.match(x.q("[data-step-leap]").textContent, /You asked for round 3, the end/);
  x.fire("[data-step-unit]", "Boyz"); x.click("[data-step-leap-go]");
  assert.equal(x.ui.at(), 4); same(x.ui.tally(), {tried: 0, unit: 0});
  x.ui.go("first"); x.ui.go("next");
  assert.equal(x.ui.pending(), null, "moves already shown aren't asked again");
  const free = stepper(record()); free.click('[data-step-go="last"]');
  assert.equal(free.ui.at(), 4, "Study without guessing jumps straight there");
});

test("44: a guess is graded against the squad that acted, or not at all", () => {
  assert.ok(!S.matches("Boyz", "Beast Snagga Boyz")); assert.ok(S.matches("Immortal", "10x Immortals"));
  const units = [{id: "B1", side: "B", name: "Immortals"}, {id: "B2", side: "B", name: "Immortals"}, {id: "B3", side: "B", name: "Canoptek Wraiths"}];
  const o = S.guessOptions({units}, ["Canoptek Wraiths", "Immortals"], "B");
  same(o.map(x => x.label), ["Canoptek Wraiths", "Immortals · number 1 on the map", "Immortals · number 2 on the map"]);
  const [wraiths, first, second] = o, act = (unit, unitId) => ({unit, spatial: unitId && {unitId}});
  same([S.gradeGuess(first, act("Immortals", "B2"), o).right, S.gradeGuess(second, act("Immortals", "B2"), o).right], [false, true]);
  assert.equal(S.gradeGuess(first, act("Immortals"), o).right, null, "the record doesn't say which squad");
  assert.equal(S.gradeGuess(wraiths, act("Immortals"), o).right, false);
  assert.equal(S.gradeGuess(wraiths, act("the big blob"), o).right, null, "a vague name is neither a hit nor a miss");
  assert.equal(S.gradeGuess(wraiths, act("Spooky boys"), o, {"Canoptek Wraiths": ["Spooky boys"]}).right, true);
  const x = stepper(record({spatial: {version: 1, units: units.map(u => ({...u, pos: null, region: null, evidence: "listed"}))}}), {guess: true});
  x.click('[data-step-go="next"]'); x.fire("[data-step-unit]", "Beast Snagga Boyz"); x.click("[data-step-reveal]");
  same(x.ui.tally(), {tried: 1, unit: 0});
  x.click('[data-step-go="next"]');
  assert.equal([...x.q("[data-step-unit]").options].filter(b => /Immortals · number/.test(b.textContent)).length, 2);
  x.q("[data-step-unit]").value = "unit:B1"; x.click("[data-step-reveal]");
  assert.match(x.q("[data-step-verdict]").textContent, /Not graded/); same(x.ui.tally(), {tried: 1, unit: 0});
});

test("45: a bookmark made on an undone map opens after export and restore, once", async () => {
  const g = record(), here = V.create(storage()), s = here.session(g);
  const board = {game: "40k", width: 60, height: 44, orientation: "upper-left", evidence: "Set by the player."};
  const M = require("../../web/game_map_editor.js");
  if (!M.context(board)) assert.fail("the test board isn't valid");
  await s.save({observations: [], board}, null); const boardId = s.current.id;
  await s.undo(); const undone = s.current.id;
  assert.notEqual(undone, "original");
  const text = s.backup(), box = storage(), there = V.create(box), {record: back} = await there.restore(text);
  for (const id of [boardId, undone]) assert.ok(there.has(R.identity(back), id) && there.session(back).pinned(id));
  const t = there.session(back); t.pinned(undone); assert.equal(t.reviewed().spatial?.width, undefined);
  t.pinned(boardId); assert.equal(t.reviewed().spatial.width, 60);
  assert.equal(there.heads(back).length, 1);
  const count = box.length; await there.restore(text); await there.restore(text);
  assert.equal(box.length, count, "a second restore adds nothing");
  // a backup from before every map was included
  const old = JSON.parse(text); delete old.maps;
  const older = V.create(storage()); await older.restore(JSON.stringify(old));
  assert.ok(older.session(back).pinned(undone));
  assert.throws(() => R.restore(JSON.stringify({...JSON.parse(text), maps: [{id: "map-x", edits: {}, parents: ["evil"]}]})));
});

test("46: a trimmed clip has its own clock", () => {
  const start = F.seconds("01:58:10"), step = F.seconds("02:00:10");
  assert.equal(F.clipTime(step, start), 120); assert.equal(F.clock(120), "2:00"); assert.equal(F.clock(step), "2:00:10");
  assert.ok(F.clipTime(F.seconds("01:58:00"), start) < 0, "before the clip starts");
  assert.equal(F.clipTime(step, 0), step); assert.equal(F.clipTime(null, start), null);
  assert.equal(F.sourceRef({seconds: 9, hash: "h"}), "Video 9s · SHA-256 h");
  assert.equal(F.sourceRef({seconds: 120, hash: "h"}, start), "Video 120s (recording 2:00:10) · SHA-256 h");
});

test("47: a mixed batch is previewed, every file is counted once and failures retry alone", async () => {
  for (const n of ["Necrons vs Orks.txt", "Necrons versus Orks.txt", "Necrons v Orks.md", "necrons_v._orks.md", "Necrons-VS-Orks.txt"]) assert.ok(I.isMatchup(n), n);
  for (const n of ["Scouting report.md", "Codex v2 review.txt"]) assert.ok(!I.isMatchup(n), n);
  const p = await open({db: true, hash: "#games"}), tried = [];
  let broken = true;
  const file = (name, body) => ({name, size: 9000, text: async () => body});
  const files = [file("Orks vs Necrons.md", "one"), file("Orks v Aeldari.md", "two"), file("Orks versus Tau.md", "broken"), file("League night.md", "four"), file("Copy vs Copy.md", "one"),
    file("Necrons vs Night Lords - 9FysrCdSrv0.md", "held")];
  p.w.files = files; p.w.sampler = {json: async prompt => { const body = prompt.trim().split("\n").at(-1); tried.push(body); if (body === "broken" && broken) throw {code: "timeout"}; const g = record(); return {game: "40k", title: body, armies: g.armies, events: g.events, final: {}}; }};
  const out = p.q("#gx-status"), rows = () => [...out.querySelectorAll("[data-gx-outcome]")].map(x => x.dataset.gxOutcome);
  await p.run('DBP.then(db=>runMany(sampler,db,files,1e9,$("#gx-go"),$("#gx-status")))');
  const boxes = [...out.querySelectorAll("[data-gx-pick]")];
  same([boxes.length, boxes.filter(b => b.checked).length], [5, 4]);
  assert.ok(![...out.querySelectorAll("label")].some(l => /Night Lords/.test(l.textContent)), "a private game can't be ticked");
  const start = async sel => { out.querySelector(sel).click(); for (let i = 0; i < 40 && !/new ·/.test(out.textContent); i++) await p.wait(10); };
  await start("[data-gx-start]");
  assert.match(out.querySelector("[data-gx-summary]").textContent, /^2 new · 1 unchanged · 2 skipped · 1 failed/);
  assert.equal(rows().length, 6); assert.ok(rows().every(Boolean));
  broken = false; tried.length = 0; await start("[data-gx-retry]");
  same(tried, ["broken"]); assert.match(out.textContent, /3 new · 1 unchanged · 2 skipped · 0 failed/);
  assert.ok(!out.querySelector("[data-gx-retry]"));
  same(p.errors, []); await p.wait(300); p.close();
});

test("48: find one replay among several and resume it without hearing how it ended", async () => {
  const g1 = record(), g2 = record({source_hash: "hash-b", missions: {A: "Purge the Foe", B: "Purge the Foe"}, date: "2026-11-08"}), old = R.revision({...g1, events: g1.events.slice(0, 3), extracted: "2026-11-30T00:00:00Z"});
  const aos = R.revision({...record(), game: "aos", source_hash: "hash-c", armies: {A: {faction: "Ironjawz", list: []}, B: {faction: "Kruleboyz", list: []}}});
  const p = await open({db: Object.fromEntries([g1, g2, old, aos].map(g => ["games/" + g.id, g])), hash: "#games"});
  await p.wait(30);
  const cards = () => [...p.d.querySelectorAll("[data-replay-card]")].filter(c => !c.hidden);
  assert.equal(cards().length, 3, "two versions of one game share a card");
  assert.match(p.q("#replay-menu").textContent, /Earlier versions of this game \(1\)/);
  await p.change('[data-replay-filter="game"]', "40K"); assert.equal(cards().length, 2);
  await p.change('[data-replay-filter="mission"]', "Purge the Foe"); assert.equal(cards().length, 1);
  assert.doesNotMatch(p.q("#replay-menu").textContent, /80|winner/i);
  const tap = async el => { el.click(); for (let i = 0; i < 30 && p.q("#replay-open").hidden; i++) await p.wait(10); };
  await tap(cards()[0].querySelector("[data-study-game]"));
  p.q('[data-step-go="next"]').click(); p.q('[data-step-go="next"]').click();
  p.q("[data-replay-close]").click();
  assert.equal(p.q('[data-replay-filter="mission"]').value, "Purge the Foe");
  const resume = cards()[0].querySelector("[data-resume]");
  assert.equal(resume.textContent, "Resume at move 3");
  await tap(resume);
  assert.match(p.q("[data-step-body]").textContent, /hold/); assert.doesNotMatch(p.q("[data-step-known]").textContent, /Result/);
  p.q("[data-replay-close]").click();
  // the place is on a map that isn't here
  p.w.localStorage.setItem("wh-replay-progress-v1", JSON.stringify({[g2.revisionId]: {eventId: "gone", mapRevision: "map-lost"}}));
  p.run("replayMenu()");
  assert.ok(!cards()[0].querySelector("[data-resume]"));
  assert.match(cards()[0].textContent, /starts again from deployment/); assert.doesNotMatch(cards()[0].textContent, /80/);
  await tap(cards()[0].querySelector("[data-study-game]"));
  assert.match(p.q("[data-step-body]").textContent, /Both sides line up/);
  same(p.errors, []); await p.wait(300); p.close();
});

test("49: Tab stays in the paste dialog, errors are announced and focus goes back", async () => {
  const p = await open(), d = p.d, launcher = d.createElement("button");
  launcher.id = "launch"; d.body.append(launcher);
  const key = (el, k, shiftKey) => el.dispatchEvent(new p.w.KeyboardEvent("keydown", {key: k, shiftKey, bubbles: true, cancelable: true}));
  const start = () => { launcher.focus(); launcher.click(); p.run('window.r=llmModal("prompt",true,"why").then(()=>"done",e=>e.code)'); };
  start();
  const stops = [...d.querySelectorAll(".llm-wrap button,.llm-wrap a,.llm-wrap textarea")], [first, last] = [stops[0], stops.at(-1)];
  assert.equal(d.activeElement, p.q(".llm-a"));
  last.focus(); key(last, "Tab"); assert.equal(d.activeElement, first);
  key(first, "Tab", true); assert.equal(d.activeElement, last);
  p.q("[data-ok]").click();
  const err = p.q("[data-err]");
  same([err.getAttribute("role"), err.textContent, p.q(".llm-a").getAttribute("aria-describedby")], ["alert", "Paste the answer first.", err.id]);
  assert.equal(p.q("[data-cs]").getAttribute("role"), "status");
  p.q("[data-x]").click();
  assert.equal(await p.w.r, "cancelled"); assert.equal(d.activeElement, launcher);
  // the launching button is disabled while it works: focus waits for it
  start(); launcher.disabled = true; d.activeElement.blur(); key(p.q(".llm-a"), "Escape"); await p.w.r;
  launcher.disabled = false; await p.wait(5); assert.equal(d.activeElement, launcher);
  start(); p.q(".llm-a").value = '{"a":1}'; p.q("[data-ok]").click();
  assert.equal(await p.w.r, "done"); assert.equal(d.activeElement, launcher);
  await p.wait(500); p.close();
});

test("50: a normal start leaves the viewer out, video tools wait for a transcript, and a failed file can be retried", async () => {
  const html = web("index.html"), files = Object.values(T.GROUPS).flat();
  for (const f of files) { assert.ok(!html.includes(`src="${f}.js"`), f); assert.ok(fs.existsSync(path.join(__dirname, "../../web", f + ".js")), f); }
  for (const f of T.GROUPS.frames) assert.ok(/^game_frame_/.test(f));
  const g = record(); let down = true; const asked = [];
  const p = await open({db: {["games/" + g.id]: g}, tools: async src => { asked.push(src); if (down && src === "game_reach.js") throw Error("offline"); }});
  await p.wait(30); same(asked, []); assert.equal(p.w.WHGameFrameScan, undefined);
  p.w.location.hash = "#games"; await p.wait(30);
  assert.ok(asked.includes("game_map_view.js")); assert.ok(!asked.some(f => /frame/.test(f)), "opening Games doesn't fetch video tools");
  p.q("#gx-text").value = "typed";
  p.q("[data-study-game]").click(); await p.wait(30);
  assert.ok(p.q("#replay-open").hidden); assert.match(p.q("#replay-tools").textContent, /didn't load/);
  down = false; p.q("[data-tools-retry]").click(); await p.wait(50);
  assert.ok(!p.q("#replay-open").hidden); assert.equal(p.q("#replay-tools"), null); assert.equal(p.q("#gx-text").value, "typed");
  assert.ok(p.w.WHGameFrameScan && p.w.WHGameModelView && p.q("[data-frame-review]"));
  same(p.errors, []); await p.wait(300); p.close();
});
