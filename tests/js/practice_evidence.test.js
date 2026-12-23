// Website burndown 30 to 39: practice names and counts, matchup credit, experiments, kept plans, the Review page,
// score gaps, and what the forecast explanation and calibration table may say. Synthetic data only.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {open} = require("./fixtures/page.js");
const W = require("../../web/coach_record.js"), K = require("../../web/curriculum.js"), SP = require("../../web/skill_profile.js"),
  MP = require("../../web/matchup_practice.js"), X = require("../../web/score_sheet.js"), F = require("../../web/forecast_explain.js"), PG = require("../../web/postgame.js");
const mem = () => { const m = new Map(); return {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}; };
const DAY = 864e5;
function store(at = Date.UTC(2026, 11, 20, 12)) { const clock = {t: at}, s = W.create({storage: mem(), now: () => (clock.t += 1000)}); s.init(); s.clock = clock; return s; }

test("30: every practice position has its own name in both sample armies", async () => {
  const p = await open({hash: "#practice"});
  try {
    for (const g of ["40k", "aos"]) {
      await p.run(`setGame("${g}")`); await p.run('WHLearning.open("practice")'); await p.wait(20);
      const opts = [...p.d.querySelectorAll('.pip-drill select[name="position"] option')], names = opts.map(o => o.textContent);
      assert.ok(names.length > 20, g);
      assert.equal(new Set(names).size, names.length, g + " has a repeated name");
      assert.ok(opts.every(o => o.parentElement.tagName === "OPTGROUP" && o.parentElement.label));
      if (g !== "40k") continue;
      const home = opts.find(o => /leave home\? · first position/.test(o.textContent));
      assert.equal(home.parentElement.label, "Scoring");
      await p.change('.pip-drill select[name="position"]', home.value);
      assert.match(p.q(".pip-drill h3").textContent, /Should you leave home/);
    }
    assert.deepEqual(p.errors, []);
  } finally { await p.wait(500); p.close(); } // let the page's late panels finish
});

test("31: the quick check counts only what these lists offer and keeps earlier answers", () => {
  const mods = K.COURSES["40k"].filter(m => m.skills.length), items = mods.filter(m => m.id !== "m40-resources").map(m => ({id: m.id, skill: m.skills[0], title: m.title}));
  const ans = q => ({id: q.id, source: "drill", ok: true, at: 1}), tally = (its, at) => K.quickTally(K.quickCheck("40k", its, at));
  let t = tally(items, []);
  assert.deepEqual([t.answered, t.available, t.unavailable, t.done], [0, 6, 1, false]);
  assert.match(t.locked[0].how, /Load Necrons/);
  t = tally(items, items.map(ans));
  assert.deepEqual([t.answered, t.available, t.done], [6, 6, true]);
  const necrons = [...items, {id: "res", skill: "Resources", title: "Beam"}];
  t = tally(necrons, items.map(ans));
  assert.deepEqual([t.answered, t.available, t.unavailable], [6, 7, 0]);
  t = tally(items, necrons.map(ans));
  assert.deepEqual([t.answered, t.available], [6, 6], "the seventh answer is kept but not counted here");
});

test("32: a planned game is credited only while both armies, the detachment and the mission match", () => {
  const s = store(), deck = require("../../web/missions_40k.json");
  const a = s.saveArmy({game: "40k", faction: "Necrons", detachments: "Awakened Dynasty", text: "10 Immortals"});
  const [d1, d2] = deck.force_dispositions, mission = deck.matrix[d1][d2];
  const other = deck.force_dispositions.flatMap(x => deck.force_dispositions.map(y => [x, y])).find(([x, y]) => deck.matrix[x][y] !== mission && deck.matrix[y][x] !== mission);
  const g = s.saveGame({game: "40k", date: "2026-12-24", opponent: "Orks", mission, army: {id: a.id, v: 1}, next: true});
  const good = {fa: "Necrons", la: "10 Immortals", da: "Awakened Dynasty", fb: "Orks", lb: "20 Boyz", db: "", ma: d1, mb: d2, lay: ""};
  const c = {game: "40k", k: "a", opp: "b", deck, setup: {...good}}, why = ch => { c.setup = {...good, ...ch}; return MP.readiness(s.matchup(g.id), c); };
  assert.deepEqual(why({}).why, []);
  assert.match(why({fb: "", lb: ""}).why.join(), /opponent in setup is empty, not Orks/);
  assert.match(why({lb: ""}).why.join(), /no opponent list/);
  assert.match(why({fa: "Orks"}).why.join(), /Your side in setup is Orks, not Necrons/);
  assert.match(why({da: "Hypercrypt Legion"}).why.join(), /detachment in setup is Hypercrypt Legion, not Awakened Dynasty/);
  assert.match(why({ma: other[0], mb: other[1]}).why.join(), new RegExp("not " + mission));
  assert.match(why({ma: "", mb: ""}).why.join(), /not chosen/);
  const items = ["Scoring", "Roles"].map(x => ({id: x, skill: x, title: x}));
  assert.match(MP.html(s, g.id, items, c), /general practice, not toward this game/);
  assert.match(MP.html(s, g.id, items, c), /Start general practice/);
  MP.activate("40k", g.id, ["Scoring"], () => MP.readiness(s.matchup(g.id), c).ok);
  assert.equal(MP.tagFor("40k", "Scoring"), null);
  c.setup = {...good};
  assert.equal(MP.tagFor("40k", "Scoring"), g.id);
  MP.clear();
});

test("33: answers with no record of being new stay visible and never earn a mastery label", () => {
  const rows = seen => [0, 1, 2].map(i => ({attemptId: "a" + i, game: "40k", skill: "Scoring", source: "drill", id: "q" + i, family: "f" + i, ok: true, seen, at: Date.UTC(2026, 11, 1 + i)}));
  const read = seen => SP.profile(rows(seen), {skills: ["Scoring"]})[0], labels = r => r.patterns.map(p => p.id);
  const unknown = read("unknown"), fresh = read("new");
  assert.ok(!labels(unknown).includes("holding"));
  assert.deepEqual([unknown.answers, unknown.unknown, unknown.firstNew], [3, 3, 0]);
  assert.ok(labels(fresh).includes("holding"));
  const mod = {skills: ["Scoring"]};
  assert.notEqual(K.evidence(mod, rows("unknown")).state, "independent");
  assert.equal(K.evidence(mod, rows("unknown")).attempts, 3);
  assert.equal(K.evidence(mod, rows("new")).state, "independent");
  const s = store();
  s.addAttempt({game: "40k", id: "x", source: "drill", skill: "Scoring", ok: true}); // no title, so nothing says it was new
  const p = s.progress("40k").skills[0];
  assert.deepEqual([p.newN, p.unknownN, p.unknownOk], [0, 1, 1]);
});

test("34: an experiment counts finished games with the tested list, never fixtures or other builds", () => {
  const s = store();
  s.saveArmy({game: "40k", faction: "Necrons", text: "10 Immortals"});
  const a = s.saveArmy({game: "40k", faction: "Necrons", text: "20 Immortals"});
  const x = s.saveExperiment({game: "40k", faction: "Necrons", hypothesis: "More bodies", before: "10 Immortals", after: "20 Immortals"});
  for (let i = 1; i <= 5; i++) s.saveGame({game: "40k", date: "2026-12-2" + (3 + i), opponent: "Orks", army: {id: a.id, v: 2}});
  let r = s.experimentRecord(x.id);
  assert.deepEqual([r.withList.n, r.withList.scheduled, r.enough], [0, 5, false]);
  s.saveGame({game: "40k", date: "2026-12-20", opponent: "Orks", result: "win", army: {id: a.id, v: 2}});
  s.saveGame({game: "40k", date: "2026-12-20", opponent: "Orks", result: "loss", army: {id: a.id, v: 1}});
  s.saveGame({game: "40k", date: "2026-11-02", opponent: "Orks", result: "loss", army: {id: a.id, v: 2}}); // logged now, played before the change
  r = s.experimentRecord(x.id);
  assert.deepEqual([r.withList.n, r.withList.win, r.since.n, r.enough], [1, 1, 2, false]);
});

test("35: the plan a game was played with survives edits and deletion of its playbook", () => {
  const s = store(); global.WHRecord = s;
  try {
    const pb = s.savePlaybook({game: "40k", opponent: "Orks", plan: "Plan A", firstOpen: "Screen first", firstReply: "They rush", failure: "Fall back", endgame: "Hold home", mission: "Purge"});
    const g = s.saveGame({game: "40k", date: "2026-12-20", playbookId: pb.id}), read = id => PG.planHTML(s.games("40k").find(x => x.id === id));
    s.savePlaybook({...pb, plan: "Plan A2"}); // before the game: the plan is still being written
    s.saveGame({...s.games("40k")[0], result: "win"});
    s.savePlaybook({...pb, plan: "Plan B"});
    let h = read(g.id);
    for (const t of ["Your plan going in", "Plan A2", "Screen first", "They rush", "Fall back", "Purge", "Hold home"]) assert.ok(h.includes(t), t);
    assert.match(h, /Playbook edited since this game[\s\S]*Plan B/);
    const later = s.saveGame({game: "40k", date: "2026-12-22", playbookId: pb.id});
    assert.equal(s.matchup(later.id).playbook.plan, "Plan B");
    s.removePlaybook(pb.id);
    h = read(g.id);
    assert.match(h, /Plan A2/); assert.doesNotMatch(h, /Plan B/); assert.match(h, /since been deleted/);
    // the copy travels in a backup
    const t = store(); t.importText(s.exportText());
    assert.equal(t.matchup(g.id).plan.kept.plan, "Plan A2");
    // a game from before copies were kept
    const old = JSON.parse(s.exportText()), p2 = s.savePlaybook({game: "40k", opponent: "Orks", plan: "Now"});
    const data = JSON.parse(s.exportText()); delete data.record.games[g.id].plan; data.record.games[g.id].playbookId = p2.id;
    const u = store(); u.importText(JSON.stringify(data)); global.WHRecord = u;
    assert.match(PG.planHTML(u.games("40k").find(x => x.id === g.id)), /No copy of the plan was kept/);
    assert.ok(old);
  } finally { delete global.WHRecord; }
});
test("35: a playbook edited the day after the game keeps that day's plan, and a late link says so", () => {
  const s = store(), pb = s.savePlaybook({game: "40k", opponent: "Orks", plan: "Plan A"});
  const g = s.saveGame({game: "40k", date: "2026-12-20", playbookId: pb.id});
  s.clock.t += DAY; s.savePlaybook({...pb, plan: "Plan B"});
  s.saveGame({...s.games("40k").find(x => x.id === g.id), result: "loss"});
  assert.equal(s.matchup(g.id).plan.kept.plan, "Plan A");
  const h = s.saveGame({game: "40k", date: "2026-12-19", result: "win"});
  s.linkPlaybook(h.id, pb.id);
  assert.equal(s.matchup(h.id).plan.late, true);
});

test("36: Review logs yesterday's game and finds and corrects the earliest of five", async () => {
  const p = await open({hash: "#review"});
  try {
    await p.run('WHLearning.open("review")'); await p.wait(20);
    const S = p.w.WHRecord, submit = async f => { f.dispatchEvent(new p.w.Event("submit", {bubbles: true, cancelable: true})); await p.wait(5); };
    const day = n => new Date(Date.now() - n * DAY).toISOString().slice(0, 10);
    let f = p.q("[data-review-new]");
    f.elements.date.value = day(1); f.elements.opponent.value = "Orks"; f.elements.result.value = "win"; await submit(f);
    assert.equal(S.games("40k").map(g => [g.date, g.opponent, g.result].join()).join("|"), day(1) + ",Orks,win");
    assert.match(p.q("[data-review-msg]").textContent, /Game logged/);
    assert.ok(p.q("[data-review-game]"), "the logged game opens for its review");
    f = p.q("[data-review-new]"); f.elements.date.value = new Date(Date.now() + 3 * DAY).toISOString().slice(0, 10); await submit(f);
    assert.equal(S.games("40k").length, 1); assert.match(p.q("[data-review-msg]").textContent, /not come yet/);
    for (const [n, o] of [[40, "Tyranids"], [30, "Necrons"], [20, "Orks"], [10, "Orks"]]) S.saveGame({game: "40k", date: day(n), opponent: o, result: "loss"});
    const first = S.games("40k").at(-1);
    S.saveSheet(first.id, {rounds: [{me: {p: 0, s: 0}, opp: {p: 5, s: 5}}]});
    S.bookmark(first.id, {round: "1", phase: "Movement", did: "Ran early", skill: "Scoring"});
    await p.run('WHLearning.open("today")'); await p.run('WHLearning.open("review")'); await p.wait(20);
    const box = p.q("[data-review-search]"); box.value = "tyranid"; box.dispatchEvent(new p.w.Event("input", {bubbles: true}));
    let hits = p.d.querySelectorAll("[data-review-list] [data-review-open]");
    assert.equal(hits.length, 1);
    hits[0].click(); await p.wait(5);
    f = p.q("[data-review-fix]"); f.elements.opponent.value = "Aeldari"; f.elements.result.value = "win"; await submit(f);
    assert.equal(S.games("40k").length, 5);
    const e = S.games("40k").at(-1); assert.equal([e.opponent, e.result, e.bookmarks.length].join(), "Aeldari,win,1");
    hits = [...p.d.querySelectorAll("[data-review-list] [data-review-open]")].map(b => b.textContent);
    assert.equal(hits.length, 5); assert.equal(hits.filter(t => /Aeldari · Win/.test(t)).length, 1); assert.ok(!hits.some(t => /Tyranids/.test(t)));
    const loss = p.d.querySelectorAll("[data-today-loss]");
    assert.equal(loss.length, 1); assert.match(loss[0].textContent, /into Aeldari/); assert.match(loss[0].textContent, /1 game with a score/);
    assert.match(p.q("[data-review-todo]").textContent, /1 follow-up/);
    assert.deepEqual(p.errors, []);
  } finally { await p.wait(500); p.close(); } // let the page's late panels finish
});

test("37: a score gap uses only games that recorded that column for both sides", () => {
  const g = (id, r) => ({id: "g" + id, game: "40k", date: "2026-12-0" + id, sheet: X.clean({rounds: [r]})});
  const sec = i => g(i, {me: {s: 5}, opp: {s: 5}});
  const P = X.pattern([g(1, {me: {p: 0}, opp: {p: 10}}), sec(2), sec(3), sec(4), sec(5)], "40k");
  assert.deepEqual([P.columns.p, P.samples.p.n, P.columns.s, P.samples.s.n], [-10, 1, 0, 4]);
  assert.match(X.summary(P, "40k"), /primary: −10 a game \(1 game, too few to call a habit\)/);
  assert.equal(P.byRound[0].partial, 5);
  const html = X.patternHtml([g(1, {me: {p: 0}, opp: {p: 10}}), sec(2)], "40k");
  assert.match(html, /primary −10 over 1 game \(1 with fewer than five rounds/); assert.match(html, /2 partly filled, left out/);
  assert.equal(X.pattern([g(1, {me: {p: 0}, opp: {p: null}})], "40k").columns.p, null, "a blank is not a zero");
  assert.equal(X.pattern([g(1, {me: {p: 0}, opp: {p: 0}})], "40k").columns.p, 0);
});

test("38: the explanation follows the model behind the headline and ends on its number", () => {
  const f = {A: .582, B: .388, draw: .03, pf: .55, p0: .57, a: {name: "Orks", wr: .53, games: 900}, b: {name: "Necrons", wr: .48, games: 800}, h: {wr: .6, games: 60}, sk: {la: "strong", lb: "typical"}}, names = {A: "Orks", B: "Necrons"};
  const steps = F.worldSteps(f, names);
  assert.deepEqual(steps.map(s => s.label), ["Overall win rates", "Their head-to-head", "Player skill you set", "Draws taken out"]);
  assert.equal(steps.at(-1).value, f.A);
  assert.ok(Math.abs(steps.at(-2).value * (1 - f.draw) - f.A) < 1e-9);
  const h = F.worldHtml(f, names, "Dec 2026"); assert.match(h, /Detachments and lists are not in it/); assert.doesNotMatch(h, /Detachment choice/);
  const x = {p: {A: .5, B: .47, draw: .03}, base: 0, contrib: [{f: "a", t: .1}, {f: "b", t: -.04}]};
  const l = F.localSteps(x, {a: "Faction", b: "Detachment"});
  assert.ok(Math.abs(l[2].value - 1 / (1 + Math.exp(-.06))) < 1e-12); assert.equal(l.at(-1).value, .5);
});
test("38: on the page a detachment change leaves the worldwide explanation alone, and the fallback names its cohort", async () => {
  const side = (wr, vs, h) => ({wr, games: 900, matchups: [{vs, wr: h, games: 60}]});
  const world = {period: "test", events: 12, factions: {Orks: side(.53, "Necrons", .6), Necrons: side(.48, "Orks", .4)}};
  const p = await open({}), why = () => p.q('#whybox [data-why="world"]')?.outerHTML;
  try {
    p.run(`WORLD_SYNC["40k"]=${JSON.stringify(world)};$("#fa").value="Orks";$("#fb").value="Necrons"`);
    await p.run('fillDets($("#da"),"Orks")'); p.run("render()");
    const before = why(), last = p.q('#whybox [data-why="world"] tbody tr:last-child .num').textContent;
    assert.ok(before);
    assert.equal(Math.round(parseFloat(last)) + "%", p.q("#bar .pa").textContent);
    p.d.querySelectorAll("#da input").forEach((x, i) => { x.checked = i === 1; }); assert.ok(p.run('state().da')); p.run("render()");
    assert.equal(why(), before);
    assert.ok(p.q("#whybox [data-why-compare] [data-why='local']"), "the local model sits in its own section");
    p.run('WORLD_SYNC["40k"]=null;render()');
    assert.equal(why(), undefined);
    assert.match(p.q("#whybox").textContent, /German Tabletop Herald 40K results through/);
    assert.deepEqual(p.errors, []);
  } finally { await p.wait(500); p.close(); } // let the page's late panels finish
});

test("39: calibration needs its own evidence", () => {
  const bold = F.calibration([{band: "0.70-1.00", n: 200, accuracy: .6, mean: .9}, {band: "0.60-0.70", n: 0, accuracy: null}, {band: "0.55-0.60", n: 12, accuracy: 1}]);
  assert.deepEqual(bold.rows.map(r => r.verdict), ["over", "empty", "few"]);
  assert.match(bold.note, /not reliable/); assert.equal(bold.ok, false);
  assert.match(F.rowsHtml(bold), /Overconfident/); assert.match(F.rowsHtml(bold), /No games/);
  assert.match(F.calibration([{band: "0.50-0.55", n: 5, accuracy: 1}]).note, /too few games/);
  const d = require("../../web/data.json"), C = F.calibration(d.walk.bands);
  assert.match(C.note, /under 60%/); assert.match(C.note, /not enough games to judge calls of 70% to 100%/);
  const src = require("node:fs").readFileSync(require.resolve("../../web/index.html"), "utf8");
  assert.doesNotMatch(src, /are well calibrated/);
});
