// Burndown 111 to 120: usable scores, running or per-round totals, hidden results on summaries, held-out games on every
// route, War Room re-runs, long reports in parts, caption files, video links, older revisions and quote checks.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const {open} = require("./fixtures/page.js");
const S = require("../../web/game_stepper.js"), R = require("../../web/game_record.js"), I = require("../../web/game_import.js"), C = require("../../web/captions.js"),
  J = require("../../web/game_join.js"), Q = require("../../web/quote_check.js");
const web = f => fs.readFileSync(path.join(__dirname, "../../web", f), "utf8");
const same = (a, b, m) => assert.equal(JSON.stringify(a), JSON.stringify(b), m);
const event = (round, side, unit, what, over = {}) => ({round, side, phase: "Movement", unit, event: what, ...over});
const record = (over = {}) => R.revision({game: "40k", title: "Orks vs Necrons", source: "file: a.md", source_hash: "hash-a", extracted: "2026-12-01T00:00:00Z",
  armies: {A: {faction: "Orks", list: ["10 Boyz"]}, B: {faction: "Necrons", list: ["10 Immortals"]}}, missions: {A: "Take and Hold", B: "Take and Hold"}, deployment: "Both sides line up.", reserves: [], destroyed: [],
  events: [event(1, "A", "Boyz", "advance"), event(2, "B", "Immortals", "hold"), event(3, "A", "Boyz", "charge")], round_vp: [], final: {a: 80, b: 60, winner: "A", verified: true}, ...over});
function show(g, options) {
  const {window: w} = new JSDOM("<main></main>", {runScripts: "outside-only", url: "https://x.invalid/"});
  for (const f of ["game_map", "game_map_view", "game_record", "game_map_editor", "game_stepper"]) w.eval(web(f + ".js"));
  const el = w.document.querySelector("main"), ui = w.WHGameStepper.render(el, g, options);
  return {w, el, ui, q: s => el.querySelector(s)};
}
const vp = (g, i = 3) => S.known(g, S.steps(g), i).vp;

test("111: a real zero stays, everything that isn't a whole score is set aside, the other side is kept", () => {
  for (const bad of [" ", "", false, true, -4, 0.3, "-4", "0.3", [], "ten"]) assert.equal(S.vpValue(bad), null, String(bad));
  same([S.vpValue(0), S.vpValue("0"), S.vpValue(" 12 "), S.vpValue(15)], [0, 0, 12, 15]);
  const k = vp(record({vp_basis: "round", round_vp: [{round: 1, a: 0, b: false}, {round: 2, a: -4, b: 7}]}));
  same([k.a, k.b, k.invalid], [0, 7, {a: [2], b: [1]}]);
  const x = show(record({round_vp: [{round: 1, a: 0.3, b: 7}]})); x.ui.go(3);
  assert.match(x.q("[data-step-known]").textContent, /Orks unknown \(rounds 2, 3 unknown; round 1 not a usable score\).*Necrons 7/);
  same(S.known(record({final: {a: " ", b: 0}}), S.steps(record()), 3).final.a, null);
});

test("112: 10 then 25 is 25 on a running board, 35 as increments, and is asked about once when unknown", () => {
  const rows = [{round: 1, a: 10, b: 5}, {round: 2, a: 25, b: 9}];
  same([vp(record({round_vp: rows, vp_basis: "running"})).a, vp(record({round_vp: rows, vp_basis: "round"})).a], [25, 35]);
  const open_ = vp(record({round_vp: rows}));
  same([open_.withheld, open_.a, open_.partial], [true, null, true]);
  same(vp(record({round_vp: [{round: 1, a: 10, b: 5}, {round: 2, a: 4, b: 9}]})).a, 14, "a number that goes down can't be a running score");
  same(vp(record({round_vp: rows, vp_basis: "running"}), 2).a, 10, "only finished rounds count");
  const gap = vp(record({vp_basis: "running", round_vp: [{round: 1, a: null, b: 5}, {round: 2, a: 25, b: 9}]}));
  same([gap.a, gap.missing.a.filter(r => r < 2)], [25, []], "a later reading covers an earlier gap");
  const g = record({round_vp: rows}), x = show(g); x.ui.go(3);
  assert.match(x.q("[data-step-known]").textContent, /No total yet.*round 1 Orks 10/); assert.doesNotMatch(x.q("[data-step-known]").textContent, /35/);
  x.q('[data-basis="running"]').click();
  assert.match(x.q("[data-step-known]").textContent, /Orks 25/); assert.ok(!x.q("[data-basis]"));
  x.ui.go(1); x.ui.go(3); assert.ok(!x.q("[data-basis]"), "asked once");
  assert.match(x.w.localStorage.getItem("wh-replay-vp-basis-v1"), /running/);
});

test("113: a summary keeps its result until it is asked for", () => {
  const x = show(record({events: [], round_vp: [{round: 1, a: 12, b: 3}], destroyed: [{side: "B", unit: "Immortals", round: 1}]}));
  assert.match(x.el.textContent, /Summary only/); assert.doesNotMatch(x.el.innerHTML, /\b80\b|\b60\b|winner|\b12\b|Destroyed in/);
  assert.equal(x.ui.steps.length, 1); same(S.view(record({events: []})).known.final, null);
  x.q("[data-reveal-result]").click();
  assert.match(x.q("[data-step-known]").textContent, /Orks 80 · Necrons 60 · winner Orks/); assert.match(x.q("[data-step-known]").textContent, /Orks 12/);
});

test("114: a held-out game is skipped by title, link, text and metadata before anything is read by the model", async () => {
  const id = "TESTheld001"; I.HELD_OUT.add(id);
  try {
    assert.ok(I.heldOutIn("a", null, {source_url: "https://youtu.be/" + id})); assert.ok(!I.heldOutIn("Orks vs Necrons", {title: "x"}));
    const p = await open({hash: "#games"}); p.w.WHGameImport.HELD_OUT.add(id);
    const calls = []; p.w.askFor = async () => ({limits: async () => null, json: async t => { calls.push(t); const g = record(); return {game: "40k", title: "t", armies: g.armies, events: g.events, final: {}}; }});
    const words = "[00:00:01] The Orks take on the Necrons. ".repeat(20), go = async (o = {}) => { for (const k of ["title", "url", "text"]) p.q("#gx-" + k).value = o[k] || ""; await p.run("runExtract()"); return p.q("#gx-status").textContent; };
    assert.match(await go({text: words, title: "Orks " + id}), /kept private/); assert.match(await go({text: words, url: "https://youtu.be/" + id}), /kept private/);
    assert.match(await go({text: "URL: https://www.youtube.com/watch?v=" + id + "\n" + words}), /kept private/);
    p.w.f = {name: "renamed.md", size: 9000, text: async () => "Video ID: " + id + "\n" + words};
    await p.run("runExtract({file: f})"); assert.match(p.q("#gx-status").textContent, /kept private/);
    assert.equal(calls.length, 0);
    await p.run(`restoreReplay({target: {files: [{name: "b.json", size: 10, text: async () => ${JSON.stringify(JSON.stringify({record: {title: id}}))}}]}})`);
    assert.match(p.q("#gx-restore-status").textContent, /kept private/);
    assert.doesNotMatch(await go({text: words, title: "Clean"}), /private|failed/); assert.equal(calls.length, 1, "a clean control still imports");
    // a record saved before the rule doesn't reach coaching or grading
    p.w.old = record({title: id, source_hash: "hash-z"}); await p.run("GAMES.push(old)"); assert.equal(await p.run("replayRecords().filter(g => g.source_hash === 'hash-z').length"), 0);
    await p.wait(300); p.close();
  } finally { I.HELD_OUT.delete(id); }
});

test("115: a re-run is offered once when its original is too short, and never for a held-out game", () => {
  const f = (name, size) => ({name, size}), V = " Competitive Battle Report";
  const rows = I.plan([f("Orks vs Necrons" + V + " - aaaaaaaaaaa.md", 4300), f("Orks vs Necrons" + V + " (War Room) - bbbbbbbbbbb.md", 6500), f("Orks vs Necrons" + V + " (War Room) - ccccccccccc.md", 6400)]);
  same(rows.map(r => [r.file.size, r.ask, !!r.skip]).sort(), [[4300, false, true], [6400, false, true], [6500, true, true]]);
  const both = I.plan([f("Orks vs Necrons" + V + " - aaaaaaaaaaa.md", 9000), f("Orks vs Necrons" + V + " (War Room) - bbbbbbbbbbb.md", 9500)]);
  same(both.map(r => [r.file.size, r.ask, !!r.skip]).sort(), [[9000, false, false], [9500, false, true]]);
  const held = [...I.HELD_OUT][0], out = I.plan([f("Tau vs Orks" + V + " - " + held + ".md", 4000), f("Tau vs Orks" + V + " (War Room) - bbbbbbbbbbb.md", 9500)]);
  assert.ok(out.every(r => r.skip === "kept private for the blind evaluation" && !r.ask));
});

test("116: overlapping parts become one game with one side mapping; only a failed part is read again", async () => {
  const lines = Array.from({length: 40}, (_, i) => `[00:${String(i).padStart(2, "0")}:00] line ${i} ${"word ".repeat(8)}`), text = lines.join("\n"), parts = J.split(text, 1500, 200);
  assert.ok(parts.length > 1); assert.ok(parts.slice(1).every((p, i) => p.overlap && parts[i].text.endsWith(p.overlap) && p.text.startsWith(p.overlap)));
  assert.ok(lines.every(l => parts.some(p => p.text.includes(l)))); assert.ok(parts.every(p => new TextEncoder().encode(p.text).length <= 1500));
  const army = (a, b) => ({A: {faction: a, list: []}, B: {faction: b, list: []}}), shared = event(2, "A", "Boyz", "charge the Immortals on the centre", {ts: "0:30"});
  const one = {game: "40k", armies: army("Orks", "Necrons"), events: [event(1, "A", "Boyz", "advance"), shared], vp_basis: "round", round_vp: [{round: 1, a: 5, b: 2}], destroyed: [{side: "B", unit: "Immortals", round: 2}], final: {a: 1, b: 1, winner: "A"},
    spatial: {version: 1, units: [{id: "A1", side: "A", name: "Boyz", pos: null, evidence: "q"}]}};
  const two = {game: "40k", armies: army("Necrons", "Orks"), events: [{...shared, side: "B", event: "charge into the Immortals on the centre"}, event(3, "A", "Immortals", "fall back", {spatial: {unitId: "A1", evidence: "z"}})],
    vp_basis: "round", round_vp: [{round: 1, a: 2, b: 5}, {round: 2, a: 9, b: 4}], destroyed: [{side: "A", unit: "Immortals", round: 2}], final: {a: 60, b: 80, winner: "B", verified: true}, spatial: {version: 1, units: [{id: "A1", side: "A", name: "Immortals", evidence: "q"}]}};
  let fail = true; const asked = [], ask = async (t, brief) => { const n = +/part (\d+) of/.exec(brief)[1]; asked.push([n, /Side A is Orks/.test(brief)]); if (n === 2 && fail) throw {code: "timeout"}; return structuredClone(n === 1 ? one : two); };
  const half = lines.slice(0, 20).join("\n"), max = 700, total = J.split(half, max).length; assert.equal(total, 2);
  await assert.rejects(J.run("k", half, max, ask), e => { same(e.failed, [2]); assert.doesNotMatch(e.message, /80|winner/); return true; });
  fail = false; asked.length = 0; const g = await J.run("k", half, max, ask);
  same(asked, [[2, true]], "part 1 isn't read twice");
  same(g.events.map(e => [e.round, e.side, e.unit]), [[1, "A", "Boyz"], [2, "A", "Boyz"], [3, "B", "Immortals"]]);
  same([g.armies.A.faction, g.destroyed.length, g.round_vp, g.final.a, g.final.winner], ["Orks", 1, [{round: 1, a: 5, b: 2}, {round: 2, a: 4, b: 9}], 80, "A"]);
  assert.equal(g.events[2].spatial, undefined, "a squad id used for two different squads isn't trusted");
  R.validate(R.revision({...g, source_hash: "h"}));
  assert.equal(J.sides(one, {armies: army("Aeldari", "Orks")}), null);
});

const SRT = "1\r\n00:00:01,250 --> 00:00:03,000\r\nthe boys move up\r\n\r\n2\r\n00:00:03,000 --> 00:00:05,000\r\nthe boys move up\r\nand hold the middle\r\n\r\n3\r\n01:58:10,500 --> 01:58:12,000\r\n<i>the boys move up</i>\r\n";
test("117: both caption formats keep their times, lose the scrolling repeats and aren't taken for a simulation", () => {
  same(C.lines(SRT), [{at: 1.25, text: "the boys move up"}, {at: 3, text: "and hold the middle"}, {at: 7090.5, text: "the boys move up"}]);
  assert.match(C.toText(SRT), /^\[00:00:01\.250\] the boys move up\n\[00:00:03\] and hold the middle\n\[01:58:10\.500\]/);
  const vtt = "WEBVTT\nKind: captions\n\nNOTE a comment\n\n00:01.250 --> 00:03.000 align:start\n<v Some Name>the<00:00:01.500><c> boys</c>\n\n00:03.000 --> 00:04.000\nthe boys move up\n\n00:04.000 --> 00:05.000\nthe boys move up\nfish &amp; chips\n";
  same(C.lines(vtt), [{at: 1.25, text: "the boys move up"}, {at: 4, text: "fish & chips"}]);
  same([C.kind(SRT), C.kind(vtt), C.kind('{"format":"coach-replay"}'), C.kind("[00:01] hello"), C.kind("Orks vs Necrons")], ["srt", "webvtt", "simulation", "transcript", "transcript"]);
  same([C.seconds("[1:58:10.250]"), C.seconds("12:03"), C.seconds("soon")], [7090.25, 723, null]);
  same(C.lines("0:12\nhello there\n[00:01:00] next"), [{at: 12, text: "hello there"}, {at: 60, text: "next"}]);
  same([I.videoId("Orks vs Tau - aaaaaaaaaaa.srt"), I.isMatchup("Orks vs Tau - aaaaaaaaaaa.vtt")], ["aaaaaaaaaaa", true]);
});

test("118: a revealed move opens the video at its time; a later one doesn't, and no link is fine", () => {
  const events = [event(1, "A", "Boyz", "advance", {ts: "1:58:10.250"}), event(2, "B", "Immortals", "hold", {ts: "[2:00:00]"})], x = show(record({events, source_url: I.videoUrl("https://youtu.be/aaaaaaaaaaa?si=x")}));
  assert.ok(!x.q("[data-video-jump]")); x.ui.go(1);
  assert.equal(x.q("[data-video-jump]").href, "https://www.youtube.com/watch?v=aaaaaaaaaaa&t=7090s"); assert.equal(x.el.querySelectorAll("[data-video-jump]").length, 1); assert.doesNotMatch(x.el.innerHTML, /7200s/);
  const y = show(record({events})); y.ui.go(1); assert.ok(!y.q("[data-video-jump]")); assert.match(y.el.textContent, /1:58:10/);
  same([I.videoUrl("https://m.youtube.com/live/aaaaaaaaaaa"), I.videoUrl("https://evil.example/watch?v=aaaaaaaaaaa"), I.videoUrl("javascript:alert(1)"), I.statedUrl("# T\n\nURL: https://www.youtube.com/watch?v=aaaaaaaaaaa\n")],
    ["https://www.youtube.com/watch?v=aaaaaaaaaaa", null, null, "https://www.youtube.com/watch?v=aaaaaaaaaaa"]);
});

test("119: an old mission finds the revision that had it, at the place that revision was left", async () => {
  const g1 = record({missions: {A: "Purge", B: "Purge"}}), g2 = {...R.revision({...record({missions: {A: "Scour", B: "Scour"}}), extracted: "2026-12-05T00:00:00Z"}, g1)}, other = record({source_hash: "hash-o"});
  const p = await open({db: Object.fromEntries([g1, g2, other].map(g => ["games/" + g.id, g])), hash: "#games"}); await p.wait(30);
  const cards = () => [...p.d.querySelectorAll("[data-replay-card]")].filter(c => !c.hidden), step = R.identity(g1).revisionId;
  p.w.localStorage.setItem("wh-replay-progress-v1", JSON.stringify({[step]: {eventId: S.steps(g1)[2].eventId, mapRevision: "original"}})); p.run("replayMenu()");
  await p.change('[data-replay-filter="mission"]', "Purge");
  assert.equal(cards().length, 1); assert.match(cards()[0].querySelector(".src").textContent, /earlier version/);
  const b = cards()[0].querySelector("[data-resume]"); assert.equal(b.textContent, "Resume at move 3");
  b.click(); for (let i = 0; i < 40 && p.q("#replay-open").hidden; i++) await p.wait(10);
  assert.match(p.q("[data-step-body]").textContent, /hold/); assert.equal(p.run("activeReplay.at()"), 2);
  p.q("[data-replay-close]").click(); await p.change('[data-replay-filter="mission"]', "");
  assert.ok(!p.q("[data-older-match]")); assert.equal(cards().length, 2);
  await p.wait(300); p.close();
});

test("120: quotes are found, asked about or held back, and the transcript isn't kept", () => {
  const text = "[0:01:00] The Boyz’ push takes the middle marker.\n[0:02:00] we hold it here\n[0:03:00] and again we hold it here\n[0:09:00] he had moved the warriors behind the ruin", T = Q.load(text);
  same([Q.check(T, "boyz push takes the middle").status, Q.check(T, "we hold it here").status, Q.check(T, "never said at all").status], ["unique", "repeated", "missing"]);
  const c = Q.check(T, "we hold it here", {time: 185}); same([c.status, c.passage.at], ["chosen", 180]); assert.equal(Q.check(T, "we hold it here", {time: 500}).nothing, true);
  const later = Q.check(T, "moved the warriors behind the ruin", {until: 200}); same(later, {status: "later"});
  const quote = q => ({spatial: {unitId: "A1", evidence: q}});
  const g = record({spatial: {version: 1, units: [{id: "A1", side: "A", name: "Boyz"}]}, events: [event(1, "A", "Boyz", "advance", {ts: "0:01:00", ...quote("push takes the middle marker")}), event(1, "A", "Boyz", "x", {ts: "0:02:30", ...quote("moved the warriors behind the ruin")}), event(2, "B", "Immortals", "y", {ts: "0:08:00"}), event(2, "B", "Immortals", "z", {ts: "0:09:00"})]});
  const list = S.steps(g), at = i => Q.html(T, g, list, i);
  assert.match(at(1), /<mark>push takes the middle marker<\/mark>/); assert.doesNotMatch(at(1), /warriors/);
  assert.match(at(2), /stay hidden until you get there/); assert.doesNotMatch(at(2), /warriors/); assert.match(at(4), /<mark>moved the warriors behind the ruin<\/mark>/);
});

test("120 on the page: the right file is needed and nothing is stored", async () => {
  const text = "[0:01:00] The Orks push takes the middle marker.", hash = require("node:crypto").createHash("sha256").update(text).digest("hex");
  const g = record({source_hash: hash, spatial: {version: 1, units: [{id: "A1", side: "A", name: "Boyz"}]}, events: [event(1, "A", "Boyz", "advance", {ts: "0:01:00", spatial: {unitId: "A1", evidence: "push takes the middle"}})]});
  const p = await open({db: {["games/" + g.id]: g}, hash: "#games"}); await p.wait(30);
  p.q("[data-study-game]").click(); for (let i = 0; i < 40 && p.q("#replay-open").hidden; i++) await p.wait(10);
  const put = async t => { const el = p.q("[data-quote-source]"); Object.defineProperty(el, "files", {value: [{text: async () => t}], configurable: true}); await el.onchange({target: el}); };
  await put("something else"); assert.match(p.q("[data-quote-status]").textContent, /not the transcript/);
  await put(text); assert.match(p.q("[data-quote-list]").textContent, /No quotes/);
  p.q('[data-step-go="next"]').click(); assert.equal(p.q("[data-quote-list] mark").textContent, "push takes the middle");
  assert.ok(!Object.values({...p.w.localStorage}).some(v => /push takes the middle marker/.test(v))); assert.ok(!JSON.stringify(p.db.docs).includes("middle marker"));
  same(p.errors, []); await p.wait(300); p.close();
});
