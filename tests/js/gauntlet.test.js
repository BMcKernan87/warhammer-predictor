// One list against every practice opponent, and one-for-one swaps (web/gauntlet.js). Synthetic units and a stand-in engine;
// the last test runs the real 40K breakdown on the synthetic roster fixture.
const {test} = require("node:test"), assert = require("node:assert/strict");
const G = require("../../web/gauntlet.js");

const unit = (name, cost, power, tough, extra = {}) => ({name, keywords: extra.kw || [], abilities: extra.ab || [], points: [{models: "5 models", cost}], power, tough, ...extra});
const RULES = {units: [unit("Weak", 100, .1, .8), unit("Strong", 110, .9, .2), unit("Dear", 400, 1, .1), unit("Boss", 100, .5, .5, {kw: ["CHARACTER"]}),
  unit("Hero of Song", 100, 1, .1, {kw: ["EPIC HERO"]}), unit("Banned", 105, 1, .1), unit("Hauler", 100, .1, .9, {kw: ["TRANSPORT"]}), unit("Scorer", 90, .1, .8, {role2: "holder"})]};
// the share one unit removes = its power times how soft the target is
const engine = {
  unitFacts: m => m.found.map((e, i) => ({id: "G" + i, name: e.unit.name, members: [e], points: +e.unit.points[0].cost, models: 5, oc: 5, move: 6, lone: true, character: e.unit.keywords.includes("CHARACTER"),
    defence: {wounds: 10, status: "exact", soft: e.unit.tough}, unit: e.unit})),
  volleyDamage: (U, _m, d) => ({share: U.unit.power * (d.soft + .2)}),
  roleCoverage: own => ({units: own.map(U => ({tags: U.unit.role2 ? {[U.unit.role2]: true} : {}}))})
};
const parse = text => ({found: text.split("\n").map(l => l.trim()).filter(l => l && !/^•/.test(l)).map(line => ({line, unit: RULES.units.find(u => u.name === line.replace(/^\d+ /, "")), models: 5})).filter(e => e.unit)});
const match = names => parse(names.join("\n"));
const opponents = [{id: "soft", plan: "Soft", faction: "F1", match: match(["Weak", "Weak"])}, {id: "hard", plan: "Hard", faction: "F2", match: match(["Dear", "Strong"])}, {id: "none", plan: "Unread", faction: "F3", match: {found: []}}];
const go = (text, m = parse(text)) => G.run({game: "40k", match: m, deps: {engine}, opponents});

test("opponents are ranked hardest first and an unread list is named, not scored", async () => {
  const r = await go("Boss\n5 Weak\n5 Strong");
  assert.deepEqual(r.rows.map(x => x.id), ["hard", "soft"]);
  assert.deepEqual(r.skipped, ["Unread · F3"]);
  assert.ok(r.rows.every(x => x.answer >= 0 && x.answer <= 1 && x.exposed >= 0 && x.exposed <= 1));
  assert.equal(r.rows[0].hardest[0].name, "Dear");
});
test("the measure is the average of the best two, weighted by points", () => {
  assert.equal(G.mean2([.2, .8, .6]), .7);
  assert.equal(G.mean2([.4]), .2);   // one unit alone has no second answer
});
test("a swap keeps the points, the list check and every covered role", async () => {
  const text = "Boss\n5 Weak\n• 5x Club\n5 Scorer\n5 Hauler\n5 Strong", m = parse(text), result = await go(text, m);
  const s = await G.swaps({game: "40k", rules: RULES, text, match: m, result, target: "all", limit: 510, total: 500, parse,
    check: x => x.found.some(e => e.unit.name === "Banned") ? ["Banned is not allowed"] : []});
  assert.ok(s.swaps.length && s.tried > s.swaps.length);
  const [w] = s.swaps;
  assert.equal(w.out, "Weak"); assert.equal(w.in, "Strong"); assert.ok(w.gain > 0);
  assert.equal(w.text, "Boss\n5 Strong\n5 Scorer\n5 Hauler\n5 Strong");
  for (const x of s.swaps) {
    assert.ok(!["Boss", "Hauler", "Scorer"].includes(x.out), x.out + " must stay");    // character, transport, only holder
    assert.ok(!["Banned", "Dear", "Hero of Song", "Boss"].includes(x.in), x.in + " must not be offered");
  }
  const owned = await G.swaps({game: "40k", rules: RULES, text, match: m, result, target: "all", limit: 510, total: 500, parse, check: () => [], owned: {Strong: 5}});
  assert.ok(owned.swaps.every(x => x.in !== "Strong"), "the five owned models are already in the list");
});
test("replaceUnit changes the right copy and drops only its own bullets", () => {
  const text = "Regiment 1\n5 Weak\n• gear a\n5 Weak\n• gear b\n\n5 Strong", f = parse(text).found.filter(e => e.line !== "Regiment 1");
  assert.equal(G.replaceUnit(text, f, 1, "New"), "Regiment 1\n5 Weak\n• gear a\nNew\n\n5 Strong");
  assert.equal(G.replaceUnit(text, [{line: "Gone"}], 0, "New"), null);
});
test("it runs on the real 40K breakdown and says what it leaves out", async () => {
  globalThis.WHCalc = require("../../web/calc.js"); globalThis.WHRulesInPlay = require("../../web/rules_in_play.js"); globalThis.WHArmyBreakdown = require("../../web/army_breakdown.js");
  const X = require("./fixtures/ab_roster.js");
  const r = await G.run({game: "40k", match: X.A, deps: {loadout: X.loadout}, opponents: [{id: "b", plan: "B", faction: "F", match: X.B}]});
  assert.equal(r.rows.length, 1); assert.ok(r.rows[0].answer > 0 && r.rows[0].answer <= 1);
  const src = require("fs").readFileSync(require("path").join(__dirname, "../../web/gauntlet.js"), "utf8");
  assert.match(src, /it is not a chance to win/); assert.match(src, /points are not checked/);
});

test("an average improvement discloses the worst decline and the paired sample", async () => {
  const text = "5 Weak", m = parse(text);
  const polar = {...engine, volleyDamage: (u, _, t) => ({share: u.name === "Strong" ? (t.soft > .5 ? 1 : 0) : .2})};
  const result = await G.run({game: "40k", match: m, deps: {engine: polar}, opponents: opponents.map(p => p.id === "hard" ? {...p, match: match(["Dear","Dear"])} : p)});
  const s = await G.swaps({game:"40k", rules:RULES, text, match:m, result, target:"all", limit:110, total:100, parse, check:()=>[]});
  const [x] = s.swaps;
  assert.equal(x.in, "Strong");
  assert.deepEqual(x.matchups.map(r => r.id), ["soft","hard"]);
  assert.ok(x.gain > 0 && x.worst.delta < 0);
  assert.equal(x.worst.id, "hard");
  assert.ok(Math.abs(x.matchups.reduce((sum,r) => sum + r.after - r.before, 0)/2 - x.gain) < 1e-9);
  const html = G.swapsHtml(s, "40k", String);
  assert.match(html, /across 2 opponents/);
  assert.match(html, /Worst drop against Hard/);
  assert.match(html, /<th>Before<\/th><th>After/);
  assert.doesNotMatch(html, /Unread/);
});

test("changes invalidate displayed and in-flight swaps even with identical roster text", async () => {
  const {JSDOM} = require("jsdom"), dom = new JSDOM("<main></main>"), host = dom.window.document.querySelector("main");
  const text = "5 Weak", m = parse(text), stock = {Weak: 5};
  let limit = 110;
  const ctx = {game:()=>"40k", text:()=>text, faction:()=>"Test", match:()=>m, deps:()=>({engine}), rules:()=>RULES,
    opponents:async()=>opponents, limit:()=>limit, total:()=>100, owned:()=>stock, parse:(_,t)=>parse(t), check:()=>[], esc:String};
  const panel = G.mount(host, ctx), query = k => host.querySelector("[data-gl-"+k+"]");
  await panel.go("run");
  await panel.go("swaps");
  assert.ok(query("try"));
  query("owned").click();
  assert.ok(!query("try"));
  await panel.go("swaps");
  assert.ok(!query("try"));
  stock.Strong = 5;
  G.refresh(); await panel.go("swaps");
  assert.ok(query("try"));
  stock.Strong = 0; G.refresh();
  assert.ok(!query("try"));
  stock.Strong = 5;
  for (const change of [()=>limit--, ()=>stock.Strong++, ()=>query("owned").click(), ()=>m.found[0].group=1]) {
    const pending = panel.go("swaps");
    change();
    await pending;
    assert.ok(!query("try"));
    assert.ok(!query("run").disabled);
  }
  assert.ok(!query("swaps"), "leader changes invalidate the original unit facts too");
  dom.window.close();
});

test("same-unit upgrades release exactly the outgoing copy and never mutate stock", async () => {
  const u = unit("Immortals",100,.1,.5,{points:[{models:"5 models",cost:100},{models:"10 models",cost:200}]});
  const parse = text => ({found: text.split("\n").map(line=>({line, unit:u, models:parseInt(line)}))});
  const owned = Object.freeze({Immortals:10});
  const preview = async text => {
    const match = parse(text), count = match.found.length;
    const E = {units:m=>m.found.map(entry=>({name:u.name, models:entry.models, entry, single:true, points:entry.models*20})),
      share:a=>a.models/10, tags:()=>({})};
    const result = await G.run({E, match, opponents:[{id:"other",plan:"Enemy",match:parse("5 Immortals")}]});
    return G.swaps({result,game:"40k",rules:{units:[u]},text,match,parse,check:()=>[],owned,total:100*count,limit:100*(count+1)});
  };
  const single = await preview("5 Immortals");
  assert.equal(single.swaps[0].text,"10 Immortals");
  const pair = await preview("5 Immortals\n5 Immortals");
  assert.deepEqual(pair.swaps,[]);
  assert.deepEqual(owned,{Immortals:10});
});
