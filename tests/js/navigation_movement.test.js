// Burndown batch 3 (items 19 to 28): next step, addresses, saved armies, pairings, movement on the live board, trades.
// Synthetic datasheets. Run: node tests/js/navigation_movement.test.js (needs jsdom)
"use strict";
const test = require("node:test"), assert = require("node:assert/strict"), {JSDOM} = require("jsdom");
const {open, web} = require("./fixtures/page.js");
const N = require("../../web/next_step.js"), L = require("../../web/live_board.js"), TT = require("../../web/tabletop.js"), CR = require("../../web/coach_record.js");
const TR = require("../../web/trade_test.js"), PT = require("../../web/paired_test.js"), LP = require("../../web/listparse.js");
const plain = x => JSON.parse(JSON.stringify(x));
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ""} ${a} is not ${b}`);

test("19 the opening screen has one next step, chosen from what is on screen", () => {
  const base = {own: "Orks", enemy: "Necrons", sample: true, today: "2026-12-23"};
  assert.equal(N.choose(base).label, "Try the sample");
  assert.equal(N.choose({...base, sample: false, issues: 2}).label, "Review two list issues");
  assert.equal(N.choose({...base, own: "", sample: false}).key, "paste");
  const back = N.choose({...base, sample: false, army: {name: "My Orks", v: 2}, drill: {id: "q1", title: "One reply", at: 50}, games: [{id: "g", date: "2026-12-20", updated: 10, opponent: "Necrons"}, {id: "h", date: "2027-01-02", updated: 99}]});
  assert.equal(back.label, "Resume practice"); assert.match(N.html(back), /My Orks<\/b> v2/); assert.match(N.html(back), /One reply/);
  assert.equal((N.html(back).match(/class="go"/g) || []).length, 1); assert.match(N.html(back), /Paste my list[\s\S]*Local tools[\s\S]*optional AI/);
});
test("20, 21 and 22 on the page: addresses, saved armies and the pairing agree with what is shown", async () => {
  const P = await open(), {w, d, q, run, wait, change} = P;
  const at = () => ({hash: w.location.hash, setup: !q("#pip-setup").hidden, tabs: [...d.querySelectorAll("nav [aria-current=page]")].map(a => a.getAttribute("href"))});
  const go = async h => { w.location.hash = h; await wait(20); };
  assert.equal(q("#pip-next").hidden, false); q("[data-next=sample]").click(); await wait(20);
  assert.deepEqual(at(), {hash: "#matchup", setup: false, tabs: ["#prepare"]}); assert.match(q("#pip-title").textContent, /Prepare a matchup/);
  await go("#prepare"); q('#pip-stage [data-pip="close"]').click(); await wait(20);
  assert.deepEqual(at(), {hash: "#predict", setup: true, tabs: ["#predict"]});
  await run('setGame("aos")'); await wait(30); assert.deepEqual(at(), {hash: "#predict", setup: true, tabs: ["#predict"]}, "a system switch stays on setup");
  await run('setGame("40k")'); await wait(30);
  await go("#practice"); await run('setGame("aos")'); await wait(30); assert.equal(at().setup, false); assert.equal(at().hash, "#practice"); await run('setGame("40k")'); await wait(30);
  // 22: the pairing first, and it turns round with the side
  await go("#prepare"); assert.match(q("#pip-pair h3").textContent, /^Orks into Necrons$/); assert.ok(q("#pip-session").firstElementChild === q("#pip-pair"));
  q("#pip-pair [data-pip=swap]").click(); await wait(20); assert.equal(q("#pip-pair h3").textContent, "Necrons into Orks");
  q("#pip-pair [data-pip=prepare]").click(); await wait(20); assert.match(q("#pip-session h3").textContent, /Necrons into Orks/);
  q("#pip-side").value = "A"; await change("#pip-side"); const keep = q("#lb").value; await P.list("b", ""); await go("#prepare");
  assert.match(q("#pip-pair").textContent, /No opponent on the table yet/); assert.equal(q("#pip-pair .go"), null);
  await P.list("b", keep);
  // 21: a saved Necron version opens on my side; the other side stays, and nothing is saved by itself
  assert.equal(run('WHRecord.armies("40k").length'), 0); await go("#armies"); assert.match(q(".pip-armies").textContent, /sample, not saved|not saved as your army/); assert.equal(run('WHRecord.armies("40k").length'), 0);
  run('WHRecord.saveArmy({game:"40k",faction:"Necrons",name:"Tomb",text:"Immortals",detachments:"Awakened Dynasty"});WHRecord.saveArmy({game:"40k",faction:"Necrons",name:"Tomb",text:"Canoptek Wraiths",detachments:"Awakened Dynasty"})');
  await go("#predict"); await go("#armies"); run("WHLearning.refresh()");
  const pick = q("[data-army-pick]"); assert.equal(pick.options.length, 2); pick.value = [...pick.options].find(o => /v1/.test(o.textContent)).value;
  q("[data-army-open]").click(); await wait(60);
  assert.equal(q("#fa").value, "Necrons"); assert.equal(q("#la").value, "Immortals"); assert.equal(q("#lb").value, keep); assert.equal(w.location.hash, "#armies"); assert.ok(q("#pip-jobs")); assert.equal(run("WHLearning.context(state()).army.v"), 1);
  await wait(100); assert.deepEqual(P.errors, []); P.close();
});

const orks = {faction: "Orks", detachments: [], enhancements: [], units: ["Nazdreg", "Meganobz", "Warboss", "Nobz", "Gretchin"].map(name => ({name, keywords: ["Infantry"], points: [], models: [{name, M: "5"}], weapons: [], abilities: [], leads: [], options: [], composition: [], loadout: ""}))};
test("23 the Nazdreg builds: every edit, the size change apart from the rest, and a reason to change back", () => {
  const w = {}; new Function("window", web("builds.js"))(w);
  const [a, b] = PT.BUILDS.map(id => w.WHBuilds.find(x => x.id === id)), A = LP.parse(orks, a.text), B = LP.parse(orks, b.text), X = PT.ledger(A, B);
  assert.deepEqual(X.rows.map(r => [r.unit, r.delta]), [["Meganobz", 80], ["Nobz", -110], ["Gretchin", 45], ["Warboss", -10]]);
  assert.deepEqual([X.size, X.rest, X.net], [80, -75, 5]);
  const mid = LP.parse(orks, PT.sizeOnly(a.text, A, b.text, B)), Y = PT.ledger(A, mid); assert.deepEqual(Y.rows.map(r => [r.unit, r.delta]), [["Meganobz", 80]], "the middle list changes only the squad");
  const T = PT.tradeoff(X, {oc: 141, actions: 10}, {oc: 148, actions: 10}); assert.match(T.text, /paid for with Nobz/); assert.match(T.text, /\+7 Objective Control/); assert.match(T.reversal, /Go back to three Meganobz if/);
});

let n = 0;
const u = (name, o = {}) => ({key: "k" + (++n), name, models: 10, points: 100, holds: o.oc ?? 10, move: o.move ?? 6, single: true, defence: {wounds: 10}, U: {lone: true, weapons: [{list: [{melee: true}, ...(o.range ? [{melee: false, range: o.range}] : [])]}]}, ranged: o.ranged || 0, melee: o.melee || 0, reach: o.range || 0});
const E = {volley: (a, t, d) => ({ranged: d > a.reach + 1e-6 ? 0 : a.ranged, melee: a.melee})};
const at = (...pos) => ({where: "table", pos}), board = (o = {}) => ({er: 2, gap: 8, width: 60, height: 44, markers: [{id: "M1", name: "Centre", pos: [30, 22]}], ...o});
const O = (A, B, units, b, x = {}) => ({game: "40k", E, units: {A, B}, board: b, state: {round: 2, turn: "A", score: {A: 0, B: 0}, units, ...x}});
test("24 a unit stops on the edge of the control area, and a wall there moves the point", () => {
  const o = O([u("Mine")], [u("Far")], {A1: at(21, 22), B1: at(58, 42)}, board()), m = L.rank(o).moves.find(x => x.kind === "marker");
  assert.deepEqual(m.act.to, [27, 22]); assert.deepEqual(L.apply(o, m).units.A1.pos, [27, 22]); assert.match(m.why, /stops 6" .* 3" from the marker/);
  const wall = O([u("Mine", {move: 8})], [u("Far")], {A1: at(21, 22), B1: at(58, 42)}, board({blocks: [{x: 26, y: 21, w: 2, h: 2}]})), k = L.rank(wall).moves.find(x => x.kind === "marker");
  assert.ok(Math.hypot(k.act.to[0] - 27, k.act.to[1] - 22) > .5, "another point"); assert.ok(Math.hypot(k.act.to[0] - 30, k.act.to[1] - 22) <= 3 + 1e-6);
  const slow = L.rank({...wall, units: {A: [u("Mine")], B: wall.units.B}}).moves.find(x => x.kind === "marker"); assert.ok(slow.act.run); assert.match(slow.why, /needs to advance/, "or it depends on advancing");
});
test("25 the reply starts from the firing point, and a blocked line stops the shot", () => {
  const o = O([u("Gun", {range: 24, ranged: .8, oc: 0})], [u("Target", {range: 18, ranged: .5})], {A1: at(10, 40), B1: at(40, 40)}, board({markers: []})), m = L.rank(o).moves.find(x => x.kind === "attack");
  assert.match(m.label, /^Shoot Target/); near(m.act.to[0], 16); near(m.act.to[1], 40); assert.match(m.why, /moves 6" and shoots from 24"/); assert.match(m.why, /Nothing reaches from where it stands/);
  near(L.apply(o, m).units.A1.pos[0], 16); assert.ok(m.factors.some(f => /can then remove/.test(f.label) && f.pts < 0), "stepping out has a cost");
  const still = L.rank({...o, state: {...o.state, units: {A1: at(10, 40), B1: at(30, 40)}}}).moves.find(x => x.kind === "attack"); assert.equal(still.act.to, undefined, "in range already: it stays");
  assert.ok(!L.rank({...o, board: board({markers: [], blocks: [{x: 25, y: 24, w: 2, h: 20}]})}).moves.some(x => /^Shoot/.test(x.label)));
});
test("26 a landing has to clear every enemy", () => {
  const res = {where: "reserve"}, mk = B => O([u("Drop")], B.map((_, i) => u("Screen" + i)), {A1: res, ...Object.fromEntries(B.map((p, i) => ["B" + (i + 1), at(...p)]))}, board());
  const two = L.rank(mk([[24, 22], [36, 22]])); assert.ok(!two.moves.some(m => m.kind === "arrive")); assert.equal(two.blocked[0].marker, "Centre");
  const one = L.rank(mk([[24, 22]])).moves.find(m => m.kind === "arrive"); assert.ok(one); assert.ok(Math.hypot(one.act.to[0] - 24, one.act.to[1] - 22) > 8); assert.ok(Math.hypot(one.act.to[0] - 30, one.act.to[1] - 22) <= 3 + 1e-6);
  assert.match(one.why, /doesn't know bases[\s\S]*measure it at the table/);
});
test("27 a suggested answer opens as the same pair, with what is still unknown", () => {
  const q = TR.check({mode: "ranged", game: "40k", move: 6, range: 24, dist: null, sees: "", share: .5}); assert.deepEqual(q.missing, ["the distance between the two units", "whether it can see the target"]); assert.equal(q.p, null);
  assert.match(TR.check({mode: "ranged", game: "40k", move: 6, range: 24, dist: 31, sees: "yes"}).blocked, /out of reach/);
  assert.match(TR.check({mode: "ranged", game: "40k", move: 6, range: 24, dist: 10, sees: "no"}).blocked, /can’t see/);
  const c = TR.check({mode: "melee", game: "40k", move: 8, dist: 15, share: .6}); near(c.p, 21 / 36); near(c.delivered, .6 * 21 / 36);
  const X = require("./fixtures/ab_roster.js"), AC = require("../../web/attack_calc.js"), {window: w} = new JSDOM("<div id=x></div>"), el = w.document.getElementById("x"), deps = {calc: require("../../web/calc.js"), rip: require("../../web/rules_in_play.js"), ab: require("../../web/army_breakdown.js"), tactics: require("../../web/tactics.js"), loadout: X.loadout};
  const P = AC.mount(el, () => ({match: {A: X.A, B: X.B}, names: {}, deps}), String);
  assert.ok(P.pick({side: "A", att: "Gunline + Leader", tgt: "Boyz (20)", mode: "ranged"})); const v = P.view(); assert.deepEqual(v.names, {att: "Gunline + Leader", tgt: "Boyz"}); assert.equal(v.mode, "ranged"); assert.ok(v.range > 0);
  const open_ = TR.mean(v.result).share; P.cover(true); assert.ok(TR.mean(P.view().result).share < open_, "cover changes the odds");
  assert.ok(!/worldForecast|predict\(/.test(web("trade_test.js")));
});
test("28 two games on one day keep their own side, round, score, lists and board", async () => {
  const m = new Map(), store = {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k)}, had = Object.getOwnPropertyDescriptor(global, "localStorage"); Object.defineProperty(global, "localStorage", {value: store, configurable: true, writable: true}); global.WHGauntlet = {engine: () => ({...E, units: x => x.units})};
  try {
    const R = CR.create({storage: store}); R.init(); global.WHRecord = R; const day = R.today();
    R.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "Boyz"}); const g1 = R.saveGame({game: "40k", date: day, opponent: "Necrons"}), g2 = R.saveGame({game: "40k", date: day, opponent: "Tau"});
    const {window: w} = new JSDOM("<div id=t></div><div id=b></div>"), t = w.document.getElementById("t"), choose = async id => { const s = t.querySelector("[data-tt-game]"); s.value = id; s.dispatchEvent(new w.Event("change", {bubbles: true})); };
    TT.mount(t, "40k"); await choose(g1.id); t.querySelector('[data-tt-round="1"]').click(); t.querySelector('[data-tt-round="1"]').click(); t.querySelector('[data-tt-turn="opp"]').click();
    const X = require("../../web/score_sheet.js"); R.saveSheet(g1.id, X.put(X.clean(null), "0.me.p", 12)); R.saveSheet(g2.id, X.put(X.clean(null), "0.opp.p", 7));
    await choose(g2.id); assert.equal(TT._state().round, 1); assert.equal(TT._state().turn, "your"); await choose(g1.id); assert.equal(TT._state().round, 3); assert.equal(t.querySelector("[data-open-live]").dataset.liveGame, g1.id);
    let setup = {fa: "Orks", fb: "Necrons", la: "Boyz", lb: "N list"}; const B = [u("B")], A = [u("A")];
    const P = L.mount(w.document.getElementById("b"), () => ({game: "40k", key: setup.lb, esc: String, names: {A: setup.fa, B: setup.fb}, match: {A: {found: [1], units: A}, B: {found: [1], units: B}}, layouts: ["One", "Two"], layout: "One", board: () => ({...board(), zones: {A: {poly: [[0, 0]]}, B: {poly: [[0, 0]]}}}), inside: () => true, setup: () => ({...setup}), loadSetup: async x => { setup = {...x}; }}));
    const info = (g, side) => TT.liveInfo(R, "40k", g.id, side), b = w.document.getElementById("b");
    P.game(info(g1, "A")); assert.equal(P.state().round, 3); assert.equal(P.state().turn, "B"); assert.equal(P.state().score.A, 12);
    assert.equal(P.state().score.B,null); assert.equal(b.querySelector("[data-lv-set=B]").value,"");
    assert.deepEqual(plain(info(g1,"A").score),{me:12,opp:null});
    R.saveSheet(g1.id,X.put(R.games("40k").find(g=>g.id===g1.id).sheet,"0.opp.p",0));
    P.game(info(g1,"A")); assert.deepEqual(plain(P.state().score),{A:12,B:0});
    P.state().units.A1 = at(5, 5); b.querySelector("[data-lv-set=lay]").value = "Two"; b.querySelector("[data-lv-set=lay]").dispatchEvent(new w.Event("change", {bubbles: true})); P.state().units.A1 = at(5, 5); b.querySelector("[data-lv-set=A]").dispatchEvent(new w.Event("change", {bubbles: true}));
    setup = {...setup, fb: "Tau", lb: "T list"}; P.game(info(g2, "A")); assert.equal(P.state().round, 1); assert.ok(!P.state().units.A1?.pos); assert.equal(P.state().score.B, 7); assert.equal(P.state().lay, "One");
    P.game(info(g1, "A")); assert.match(b.textContent, /not the ones in setup now/, "it asks before replacing the setup"); assert.equal(setup.fb, "Tau");
    b.querySelector('[data-lv-ask="load"]').click(); await new Promise(r => setTimeout(r, 5)); assert.equal(setup.fb, "Necrons"); assert.deepEqual([P.state().round, P.state().turn, P.state().lay, P.state().score.A], [3, "B", "Two", 12]); assert.deepEqual(plain(P.state().units.A1), at(5, 5));
  } finally { delete global.WHRecord; delete global.WHGauntlet; if (had) Object.defineProperty(global, "localStorage", had); else delete global.localStorage; }
});
