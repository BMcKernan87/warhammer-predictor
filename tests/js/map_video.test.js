// Burndown 121 to 130: what a map edit says about when, history, frames, clips and the room a group needs. Synthetic games only.
"use strict";
const {test} = require("node:test"), assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom"), {open} = require("./fixtures/page.js");
const S = require("../../web/game_stepper.js"), R = require("../../web/game_record.js"), L = require("../../web/live_board.js"), F = require("../../web/game_frame_review.js");
const V = require("../../web/game_map_view.js"), pairs = require("./fixtures/frame_pairs.js")().cases, {create} = require("../../web/game_reviews.js");
const same = (a, b, m) => assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m);
const store = () => new JSDOM("", {url: "https://example.invalid"}).window.localStorage;
const ev = (n, o = {}) => ({eventId: "e" + n, round: 1 + Math.floor(n / 4), side: "A", phase: "Movement", unit: "Boyz", event: "holds", ts: "0:0" + n + ":00", spatial: {unitId: "one", ...(o.spatial || {})}, ...o, ...(o.spatial ? {spatial: {unitId: "one", ...o.spatial}} : {})});
const board = {version: 2, observations: [], width: 60, height: 44, evidence: "Synthetic table", units: [{id: "one", side: "A", name: "Boyz"}, {id: "two", side: "A", name: "Boyz"}, {id: "foe", side: "B", name: "Immortals"}], objectives: [{id: "mid", name: "Centre", pos: [30, 22], evidence: "Marked centre"}]};
const game = (events, o = {}) => ({game: "40k", id: "g", title: "Test", source_hash: "hash-g", source_url: "https://www.youtube.com/watch?v=abc", armies: {A: {faction: "Orks", list: []}, B: {faction: "Necrons", list: []}}, spatial: board, events, ...o});
const obs = (o = {}) => ({subjectId: "one", kind: "position", value: [10, 10], precision: "point", evidence: "said later", provenance: "user-observation", ...o});
async function page(g, more = {}) {
  const p = await open({db: Object.fromEntries([g, ...(more.also || [])].map(x => ["games/" + x.id, x])), hash: "#games", ...more}); await p.wait(30);
  const card = [...p.d.querySelectorAll("[data-replay-card]")].find(c => !c.hidden); card.querySelector("[data-study-game]").click();
  for (let i = 0; i < 40 && p.q("#replay-open").hidden; i++) await p.wait(10);
  return {...p, go: n => p.run(`activeReplay.go(${n})`)};
}

test("121: a move told at step eight joins step four's history and never pulls the squad back", async () => {
  const g = R.revision(game([1, 2, 3, 4, 5, 6, 7, 8].map(n => ev(n, n === 5 ? {spatial: {to: [40, 20], evidence: "ends on the right"}, event: "moves"} : {}))));
  const p = await page(g); p.go(7); const q = k => p.q("[data-map-" + k + "]");
  q("subject").value = "0"; q("subject").onchange(); q("kind").value = "point"; q("kind").onchange();
  const when = [...q("when").options].find(o => /^Step 4 /.test(o.textContent)); assert.equal(when.value, "e3");
  q("when").value = "e3"; q("when").onchange(); assert.equal(q("x").value, ""); assert.equal(q("when-note").hidden, false);
  q("x").value = "12"; q("y").value = "9"; q("evidence").value = "They had staged here first"; q("apply").click(); await p.wait(20);
  const stops = () => [...p.d.querySelectorAll("[data-trail-stop]")].map(x => x.textContent.replace(/\s+/g, " "));
  assert.equal(stops().length, 2); assert.match(stops()[0], /Step 4 · 12″, 9″ · disclosed at step 8/); assert.match(stops()[1], /Step 6 · 40″, 20″/);
  assert.match(p.q(".pip-gmap-detail").textContent, /Recorded location · 40″, 20″/);
  p.go(6); assert.equal(stops().length, 1); assert.doesNotMatch(p.q("[data-step-map]").textContent, /staged here first|disclosed/);
  p.go(3); assert.equal(stops().length, 0);
  p.go(7); assert.equal(stops().length, 2); q("undo").click(); await p.wait(10); assert.equal(stops().length, 1);
  same(p.errors, []); await p.wait(300); p.close();
});

test("122: an orphaned correction is confirmed one at a time, and the earlier map stays", async () => {
  const old = R.revision(game([ev(1), ev(2, {event: "advances up the left"}), ev(3), ev(4, {unit: "Immortals", side: "B", spatial: {unitId: "foe"}})]));
  const now = {...R.revision(game([ev(1), ev(2, {eventId: "n2", event: "moves up the left flank"}), ev(3), ev(4, {eventId: "n4", unit: "Immortals", side: "B", event: "moves back", spatial: {unitId: "foe"}})]), old), extracted: "2026-12-20"};
  const disk = store(), reviews = create(disk), first = reviews.session(old), at = S.steps(old);
  await first.save({board: null, observations: [obs()]}, at[2]);
  await first.save({board: null, observations: [...first.current.edits.observations, obs({subjectId: "foe", value: [50, 30]})]}, at[4]);
  const oldId = first.current.id, note = await reviews.carry(old, now); assert.match(note, /2 unmatched edits/);
  const s = reviews.session(now); assert.equal(s.current.id, "original");
  same([s.orphans(old, 1).rows.length, s.orphans(old, 1).later], [0, 2]);           // nothing later than the step on screen is named
  const all = s.orphans(old); assert.equal(all.rows.length, 2);
  const o = all.rows[0].options[0]; same([o.event.eventId, o.event.ts, o.subjects.map(x => x.id)], ["n2", "0:02:00", ["one", "two"]]);
  await s.link(all.rows[0].observation, "n2", "one", 4);
  same(S.view(s.reviewed(), 2).frame.units[0].pos, [10, 10]); same(S.view(s.reviewed(), 1).frame.units[0].pos, null);
  assert.equal(s.orphans(old).rows.length, 1);                                       // the other one is still waiting, not guessed
  assert.ok(reviews.has(R.identity(old), oldId)); same(reviews.session(old).current.id, oldId);
  await s.undo(); assert.equal(s.orphans(old).rows.length, 2); await s.redo(); assert.equal(s.orphans(old).rows.length, 1);

  // the same on the page
  const p = await page(now, {also: [old], storage: Object.fromEntries(Object.entries({...disk}).filter(([, v]) => JSON.parse(v).gameId === R.identity(old).gameId && JSON.parse(v).revisionId === R.identity(old).revisionId))});
  p.go(4); const box = () => p.q("[data-orphan-list]"); assert.match(box().querySelector("summary").textContent, /· 2$/);
  const pick = box().querySelector('[data-orphan="0"] select'); assert.match(pick.options[1].textContent, /Step 3 · R1 · Movement · 0:02:00 · 1 · Boyz/);
  pick.value = pick.options[1].value; pick.onchange(); box().querySelector('[data-orphan="0"] [data-orphan-link]').click(); await p.wait(20);
  assert.match(box().querySelector("summary").textContent, /· 1$/); box().querySelector("[data-orphan-leave]").click();
  assert.match(box().textContent, /Left on the earlier map/); assert.match(box().querySelector("summary").textContent, /· 0$/);
  same(p.errors, []); await p.wait(300); p.close();
});

test("123: one squad's trail breaks where it was lost and shows nothing later or anyone else's", async () => {
  const g = R.revision(game([ev(1, {event: "moves", spatial: {to: [10, 10], evidence: "a"}}), ev(2, {event: "moves", spatial: {to: [20, 10], evidence: "b"}}), ev(3, {event: "moves", spatial: {unitId: "two", to: [5, 40], evidence: "other squad"}}),
    ev(4, {event: "moves"}), ev(5, {event: "moves", spatial: {to: [40, 30], evidence: "c"}}), ev(6, {event: "moves", spatial: {to: [44, 33], evidence: "d"}}), ev(7, {event: "moves", spatial: {to: [55, 40], evidence: "later"}})]));
  const frame = S.view(g, 6).frame, html = V.render(frame, {focus: "one", trace: true, jump: true});
  const d = new JSDOM(html).window.document; assert.equal(d.querySelectorAll("[data-game-map-trail] polyline").length, 2);
  assert.equal(d.querySelectorAll("[data-game-map-trail] circle").length, 4);
  same([...d.querySelectorAll(".pip-gmap-history li")].map(x => x.textContent.split(" · ")[0]), ["Step 2", "Step 3", "Step 5", "Step 6", "Step 7"]);
  assert.match(d.querySelector("[data-trail-gap]").textContent, /end position not known/); assert.doesNotMatch(d.querySelector(".pip-gmap-detail").textContent, /5″, 40″|55″/);
  const p = await page(g); p.go(6); const box = p.q("[data-game-map-trace]"); box.checked = true; box.dispatchEvent(new p.w.Event("change", {bubbles: true}));
  assert.ok(p.q('[data-game-map-trail="one"]')); assert.match(p.q("[data-trail-stop] a").href, /t=60s/);
  p.q('[data-trail-stop] [data-step-go="1"]').click(); assert.equal(p.run("activeReplay.at()"), 1); assert.equal(p.d.querySelectorAll("[data-trail-stop]").length, 1);
  same(p.errors, []); await p.wait(300); p.close();
});

test("124: a marker's history shows who held it and when, with no points", async () => {
  const say = (n, owner) => ev(n, {objective: "Centre", spatial: {objectiveId: "mid", owner, evidence: "spoken " + owner}});
  const p = await page(R.revision(game([say(1, "A"), ev(2), say(3, "unknown"), say(4, "B"), say(5, "A")]))); p.go(4);
  p.q('[data-game-map-objective="mid"]').dispatchEvent(new p.w.MouseEvent("click", {bubbles: true}));
  const h = p.q('[data-game-map-history="mid"]'); assert.equal(h.open, true); same([...h.querySelectorAll("li")].map(x => x.dataset.control), ["A", "unknown", "B"]);
  assert.equal(h.querySelectorAll("li a").length, 3); assert.match(h.textContent, /No points are worked out/); assert.doesNotMatch(h.textContent, /\d+ ?VP/);
  p.go(1); assert.equal(p.d.querySelectorAll('[data-game-map-history="mid"] li').length, 1);
  same(p.errors, []); await p.wait(300); p.close();
});

// The real frame panel on synthetic pictures.
function frames(t, o = {}) {
  const {window: w} = new JSDOM("<main></main>", {url: "https://example.invalid", runScripts: "outside-only"});
  for (const [k, v] of Object.entries(o.storage || {})) w.localStorage.setItem(k, v);
  for (const f of ["game_map", "game_map_view", "game_record", "game_reviews", "game_frame_match", "game_frame_identity", "game_frame_review", "game_frame_queue", "game_map_editor", "game_stepper"]) w.eval(fs.readFileSync(path.join(__dirname, "../../web", f + ".js"), "utf8"));
  const q = k => w.document.querySelector("[data-frame-" + k + "]"), s = k => w.document.querySelector("[data-scan-" + k + "]"), units = ["one", "two"].map(id => ({id, name: "Boyz", side: "A", evidence: "start", status: "active"}));
  const g = {game: "40k", source_hash: "synthetic", armies: {A: {faction: "Orks"}, B: {faction: "Necrons"}}, spatial: {version: 2, observations: [], units}, events: (o.times || ["10:00", "20:00"]).map((ts, i) => ({eventId: "m" + (i + 1), round: 1, phase: "Movement", ts, event: "moves", unit: "Boyz", side: "A", spatial: {unitId: "one"}}))};
  const review = w.WHGameReviews.create(w.localStorage).session(g), pic = pairs.find(p => p.game === "40k" && p.challenge === "move").previous, reads = [];
  w.WHGameFrameScan = {scan: o.scan}; const view = w.WHGameStepper.render(w.document.querySelector("main"), g, {review});
  w.WHGameFrameMedia = {open: async file => ({kind: file.video ? "video" : "image", duration: o.duration || 3000, clipId: file.clip, destroy() {}, async read(time) {
    reads.push(time); const c = w.document.createElement("canvas"); c.getBoundingClientRect = () => ({width: pic.width, height: pic.height, left: 0, top: 0});
    return {canvas: c, width: pic.width, height: pic.height, data: new Uint8ClampedArray(Buffer.from(pic.rgba, "base64")), hash: "a".repeat(64), seconds: time}; }})};
  t.after(() => { view.destroy(); w.close(); });
  const set = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("change", {bubbles: true})); };
  const load = async file => { w.document.querySelector("[data-map-editor]").open = true; q("review").open = true; Object.defineProperty(q("file"), "files", {configurable: true, value: [file]}); await q("file").onchange(); };
  const mark = (x, y) => q("photo").querySelector("canvas").dispatchEvent(new w.MouseEvent("click", {clientX: x, clientY: y, bubbles: true}));
  return {w, q, s, set, load, mark, review, view, reads, tick: () => new Promise(r => setTimeout(r, 5))};
}

test("125: two squads in one picture are checked one by one and saved as one change", async t => {
  const x = frames(t); x.view.go(1); await x.load({});
  const fill = (id, px, py) => { x.set(x.q("unit"), id); x.mark(px, py); x.set(x.q("orientation"), "normal"); };
  fill("one", 40, 60); assert.equal(x.q("more").disabled, true);           // both squads share a name, so each needs its own check
  x.q("verify").click(); x.q("confirm").click(); assert.equal(x.q("more").disabled, false); x.q("more").click();
  assert.equal(x.q("confirm").checked, false); assert.equal(x.q("save").textContent, "Save 1 squad as one change"); assert.equal([...x.q("unit").options].find(o => o.value === "one").disabled, true);
  fill("two", 41, 61); x.q("verify").click(); x.q("confirm").click(); assert.equal(x.q("save").disabled, true); assert.match(x.q("change").textContent, /already marked/);
  fill("two", 200, 60); assert.equal(x.q("save").disabled, true); x.q("verify").click(); x.q("confirm").click(); assert.match(x.q("save").textContent, /Save 2 squads/);
  x.q("save").click(); await x.tick();
  const rows = x.review.current.edits.observations; same(rows.map(r => [r.subjectId, r.value]), [["one", "left"], ["two", "right"]]); assert.equal(rows[0].sourceRef, rows[1].sourceRef);
  assert.ok(!/data:|rgba|base64/.test(JSON.stringify({...x.w.localStorage}))); assert.ok(JSON.stringify(rows).length < 1500);
  await x.review.undo(); assert.equal(x.review.current.edits.observations.length, 0);
});

test("126: a clip with its break cut out maps both ways and never shows what was removed", async t => {
  const cuts = F.parseCuts("45:00-58:00", 600), T = F.timeline(600, cuts);
  same(cuts, [[2700, 3480]]); same([T.toClip(700), T.toClip(2699), T.toClip(2700), T.toClip(3000), T.toClip(3480), T.toClip(3600)], [100, 2099, null, null, 2100, 2220]);
  same([T.toRecording(100), T.toRecording(2099), T.toRecording(2100), T.toRecording(2220)], [700, 2699, 3480, 3600]); same([T.limit(3000), T.limit(3600), T.limit(300)], [2099.999, 2220, -300]);
  for (const bad of ["58:00-45:00", "5:00-6:00", "45:00", "45:00-58:00, 50:00-59:00"]) assert.equal(F.parseCuts(bad, 600), null);
  const asked = [], x = frames(t, {times: ["12:00", "16:00", "24:00"], scan: async o => { asked.push([o.start, o.end, o.limit, o.cuts]); return {candidates: [], samples: 1, skipped: 0}; }});
  x.view.go(3); await x.load({video: true, clip: "c"}); x.set(x.q("cuts"), "15:00-20:00"); assert.equal(x.q("time").value, String(19 * 60)); assert.match(x.q("sync").textContent, /24:00 in the recording and 19:00 in this clip/);
  await x.q("read").onclick(); assert.equal(x.reads.at(-1), 1140); x.s("confirm").closest("details").open = true; x.s("confirm").click(); await x.s("run").onclick(); same(asked[0].slice(2), [1140, [900]]); assert.match(x.s("guide").textContent, /24:00 in the recording/);
  const y = frames(t, {times: ["12:00", "16:00"]}); y.view.go(2); await y.load({video: true}); y.set(y.q("cuts"), "15:00-20:00");
  assert.equal(y.q("time").value, ""); assert.match(y.q("sync").textContent, /inside a part removed/); y.q("time").value = "15:30"; await y.q("read").onclick(); assert.equal(y.reads.length, 0); assert.match(y.q("message").textContent, /before the join at 14:59/);
  y.q("time").value = "14:00"; await y.q("read").onclick(); same(y.reads, [840]);
});

test("126: a scan never joins a move across the cut", async () => {
  const src = fs.readFileSync(path.join(__dirname, "../../web/game_frame_scan.js"), "utf8"); assert.match(src, /cuts\.some\(c=>c>start\+i-1 && c<=seconds\)\) frames\.length=0/);
});

const many = n => Array.from({length: n}, (_, i) => ({start: 10 + i * 10, end: 14 + i * 10, from: [.2, .5], to: [.6, .5]}));
async function queue(t, o = {}) {
  const x = frames(t, {times: ["8:00", "9:00"], scan: async () => ({candidates: many(35), samples: 360, skipped: 0}), ...o}); x.view.go(o.step || 1);
  await x.load({video: true, clip: o.clip || "clip-a"}); await x.q("read").onclick(); x.s("confirm").closest("details").open = true; return x;
}
test("127: all 35 candidates are reachable once, and what was dismissed stays dismissed", async t => {
  const x = await queue(t); x.s("confirm").click(); await x.s("run").onclick();
  const seen = new Set(), label = () => x.s("select").selectedOptions[0].textContent.split(" ")[0];
  assert.match(x.s("left").textContent, /35 left to check of 35 · page 1 of 4/); assert.equal(x.s("select").options.length, 10);
  for (let i = 0; i < 35; i++) { seen.add(label()); assert.equal(x.s("pair").querySelectorAll("canvas").length, 2); if (i < 34) await x.s("next").onclick(); } assert.equal(seen.size, 35); assert.equal(x.s("next").disabled, true);
  await x.s("page-prev").onclick(); await x.s("page-prev").onclick(); assert.equal(label(), "11"); await x.s("dismiss").onclick(); assert.equal(label(), "12");
  await x.s("page-prev").onclick(); await x.s("page-next").onclick(); assert.equal(label(), "12"); assert.match(x.s("left").textContent, /34 left to check of 35/);
});

test("128: the same clip carries on where it stopped; another clip and a later pair do not", async t => {
  const x = await queue(t); x.s("confirm").click(); await x.s("run").onclick(); for (let i = 0; i < 4; i++) await x.s("dismiss").onclick();
  const kept = {"wh-frame-queue-v1": x.w.localStorage.getItem("wh-frame-queue-v1")}; assert.ok(kept["wh-frame-queue-v1"].length < 6000); assert.ok(!/canvas|data|name|unit/i.test(kept["wh-frame-queue-v1"]));
  const y = await queue(t, {storage: kept}); assert.match(y.s("saved").textContent, /31 of 35 left/); await y.s("resume").onclick(); assert.match(y.s("select").selectedOptions[0].textContent, /^5 \/ 35/); same(y.reads.slice(-2), [50, 54]);
  const z = await queue(t, {storage: kept, clip: "clip-b"}); assert.match(z.s("saved").textContent, /different clip/); assert.equal(z.s("resume"), null);
  const early = await queue(t, {storage: kept, times: ["1:30", "9:00"]}); await early.s("resume").onclick(); assert.match(early.s("left").textContent, /4 left to check of 35 · 27 later pairs stay hidden/); assert.ok(early.reads.every(n => n <= 90));
});

test("129: a missed guess can be planned from the position before, as something already seen", async () => {
  const p = await page(R.revision(game([ev(1, {unit: "Immortals", side: "B", spatial: {unitId: "foe"}}), ev(2, {event: "storms the middle", unit: "Boyz"}), ev(3)], {spatial: {...board, units: [board.units[0], {id: "nob", side: "A", name: "Nobz"}, board.units[2]]}})));
  p.go(1); await p.change("[data-step-guess]", true); p.q('[data-step-go="next"]').click();
  const sel = p.q("[data-step-unit]"), pick = n => { sel.value = [...sel.options].find(o => o.textContent.includes(n)).value; };
  pick("Nobz"); p.q("[data-step-reveal]").click(); assert.match(p.q("[data-miss]").textContent, /not a mistake in play/); assert.match(p.q("[data-step-info]")?.textContent || p.q("#replay-open").textContent, /unit right 0 of 1/);
  p.q("[data-miss-practise]").click(); await p.wait(20);
  assert.match(p.q("[data-decision-missed]").textContent, /does not change your guess count/); assert.doesNotMatch(p.q("#replay-open").textContent, /storms the middle/);
  const f = p.q("[data-decision-plan]"); assert.equal(f.elements.reply.required, true); for (const [k, v] of Object.entries({choice: "Hold", reason: "Centre", reply: "They shoot", fallback: "Gretchin"})) f.elements[k].value = v;
  f.dispatchEvent(new p.w.Event("submit", {bubbles: true, cancelable: true})); assert.match(p.q("[data-decision-review]").textContent, /Previously seen/); assert.doesNotMatch(p.q("#replay-open").textContent, /storms the middle/);
  p.q("[data-decision-reveal]").click(); assert.match(p.q("[data-decision-compare]").textContent, /storms the middle/);
  same(p.errors, []); await p.wait(300); p.close();
});

test("130: a middle that fits can still leave a base off the table, on terrain or too close", () => {
  const U = {base: 32, models: 10, name: "Boyz"}, b = {width: 44, height: 60, gap: 8, blocks: []}, one = {...U, models: 1};
  assert.equal(L.footprint(b, one, [1, 30], []).bad.length, 0); const f = L.footprint(b, U, [1, 30], []); assert.ok(f.bad.length > 0 && f.bad.length < 10); assert.match(f.bad[0].why, /over the edge/);
  const wall = {...b, blocks: [{x: 21, y: 30.5, w: 6, h: 2}]}; assert.equal(L.footprint(wall, one, [20, 30], []).bad.length, 0); assert.match(L.footprint(wall, U, [20, 30], []).bad[0].why, /terrain/);
  const foe = {name: "Warriors", models: 1, base: null, pos: [20, 39]}; assert.equal(L.footprint(b, one, [20, 30], [foe]).bad.length, 0); const near = L.footprint(b, U, [20, 30], [foe]); assert.match(near.bad[0].why, /within 8" of Warriors/); same(near.open, ["Warriors"]);
  assert.equal(L.footprint(b, {models: 10, base: null}, [20, 30], []).known, false);
  const xs = L.formation(10, 32, [20, 30]); for (const [i, p] of xs.entries()) for (const q of xs.slice(i + 1)) assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) >= 32 / 25.4 - 1e-9);
  const unit = (name, n) => ({key: name, name, models: n, points: 100, holds: n, move: 6, single: true, defence: {wounds: 10}, U: {lone: true, weapons: []}});
  const go = (base, foePos) => L.rank({game: "40k", E: {volley: () => ({ranged: 0, melee: 0})}, units: {A: [unit("Boyz", 20)], B: [unit("Warriors", 5)]}, board: {...b, er: 2, markers: [{id: "M", name: "Corner", pos: [3, 3]}]},
    state: {round: 2, turn: "A", score: {A: 0, B: 0}, units: {A1: {where: "reserve", ...(base ? {base} : {})}, B1: {where: "table", pos: foePos}}}});
  assert.match(go(0, [3, 13]).moves[0].why, /Footprint unknown/);
  const r = go(40, [3, 13]); assert.equal(r.moves.length, 0); assert.ok(r.blocked[0].foot.bad.length); assert.match(r.blocked[0].why, /Warriors|edge/);
  const ok = go(25, [40, 55]); assert.match(ok.moves[0].why, /All 20 25 mm bases fit/); assert.equal(ok.moves[0].act.foot.bad.length, 0);
});
