// What came over from the second burndown build (docs/DATA.md "Second burndown build merged"): the page as a whole.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const P = require("./fixtures/page.js"), L = require("../../web/live_board.js"), M = require("../../web/matchup_practice.js"), F = require("../../web/forecast_explain.js");
const ORKS = "Nazdreg\n10 Boyz\n5 Meganobz";

test("the version you train with is kept: it loads, labels Today and is given to a new game", async () => {
  const x = await P.open(), {w, q} = x, R = w.WHRecord;
  try {
    const a = R.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: ORKS}); R.saveArmy({game: "40k", faction: "Orks", name: "Mob", text: "Nazdreg\n10 Boyz"});
    assert.equal(R.active("40k").current, 2);
    w.location.hash = "#today"; await x.wait(20);
    q('[data-today-loadv="1"]').click(); await x.wait(40);
    assert.equal(q("#la").value, ORKS);
    assert.equal(R.active("40k").current, 1, "loading an older version of the army you train switches to it");
    assert.equal(R.saveGame({game: "40k", opponent: "Necrons"}).army.v, 1);
    assert.match(q("#pip-session").textContent, /version 1 .*the latest is v2/);
    assert.equal(R.armies("40k").find(y => y.id === a.id).versions.length, 2);
    assert.deepEqual(x.errors, []);
  } finally { x.close(); }
});
test("a question left open comes back on the side it was asked for", async () => {
  const x = await P.open({storage: {"wh-open-drill-v1": {"40k": {id: "x", title: "Hold the centre", at: 5, side: "B"}}}}), {w, q} = x;
  try {
    w.WHLearning.refresh();
    const b = q('#pip-next [data-next="drill"]'); assert.ok(b, q("#pip-next").textContent);
    b.click(); await x.wait(10);
    assert.equal(q("#pip-side").value, "B"); assert.equal(w.location.hash, "#practice");
  } finally { x.close(); }
});
test("a pasted list that disagrees with setup asks, and kept settings reach the prompt without the pasted headers", async () => {
  const x = await P.open(), {w, q} = x;
  try {
    await x.change("#fa", "Orks"); await x.list("a", ORKS);
    w.eval("setMission($('#ma'),'Take and Hold')");
    for (const i of q("#da").querySelectorAll("input")) i.checked = i.value === "Green Tide";
    await x.list("a", "Detachment: Bully Boyz\n" + ORKS);
    assert.match(q("#import-a").textContent, /current Green Tide.*pasted Bully Boyz/);
    q('#import-a [data-paste="keep"]').click(); await x.wait(20);
    assert.equal(q("#import-a").hidden, true);
    assert.equal(w.eval('state().da'), "Green Tide");
    assert.doesNotMatch(w.eval('promptList(state(),"a")'), /Bully Boyz/);
    assert.match(q("#la").value, /Bully Boyz/, "the pasted text is left alone");
    assert.deepEqual(x.errors, []);
  } finally { x.close(); }
});
test("no landing is offered while an enemy group is off the map or the terrain can't be read", () => {
  const u = (name, o = {}) => ({name, models: 5, points: 100, move: 6, holds: 5, single: true, defence: {wounds: 1}, U: {weapons: [], members: []}, ...o});
  const E = {volley: () => ({ranged: 0, melee: 0})}, units = {A: [u("Reserve")], B: [u("Screen"), u("Lost sight")]};
  const board = {width: 44, height: 60, gap: 9, er: 1, markers: [{id: "M1", name: "Centre", pos: [22, 30]}]};
  const state = {round: 2, turn: "A", score: {A: 0, B: 0}, units: {A1: {where: "reserve"}, B1: {where: "table", pos: [22, 58]}, B2: {where: "table", pos: [2, 58]}}};
  const go = (b = {}, s = {}) => L.rank({game: "40k", E, units, board: {...board, ...b}, state: {...state, units: {...state.units, ...s}}});
  assert.ok(go().moves.some(m => m.kind === "arrive"));
  const off = go({}, {B2: {where: "table"}});
  assert.ok(!off.moves.some(m => m.kind === "arrive")); assert.match(off.blocked[0].blind, /Lost sight is not placed/);
  assert.match(go({terrainError: "Line 1"}).blocked[0].blind, /terrain/);
  assert.ok(go({}, {B2: {where: "reserve"}}).moves.some(m => m.kind === "arrive"), "an enemy in reserve blocks nothing");
});
test("practice counts toward a game only against the whole faction name, in its own system, with every line read", () => {
  const mu = {game: {game: "40k"}, army: {faction: "Necrons", v: 1, text: "10 Immortals"}, opponent: "Chaos Space Marines", mission: ""};
  const c = (fb, more = {}) => ({game: "40k", k: "a", opp: "b", setup: {fa: "Necrons", la: "10 Immortals", fb, lb: "5 Legionaries"}, ...more});
  assert.equal(M.readiness(mu, c("Chaos Space Marines")).ok, true);
  assert.equal(M.readiness(mu, c("Space Marines")).ok, false);
  assert.match(M.readiness(mu, c("Chaos Space Marines", {game: "aos"})).why[0], /Age of Sigmar/);
  assert.match(M.readiness(mu, c("Chaos Space Marines", {match: {A: {missed: []}, B: {missed: ["5 Legionares"]}}})).why.join(" "), /1 line of Army B/);
});
test("the likeliest of win, draw and loss is the pick, and a band's own average is used", async () => {
  const x = await P.open();
  try { assert.match(x.run('forecastText({p_a:.3,p_b:.3,p_draw:.4},{fa:"Orks",fb:"Necrons"})'), /draw 40%/); } finally { x.close(); }
  assert.equal(F.calibration([{band: "0.55-0.60", n: 100, accuracy: .5, mean_pred: .58}]).rows[0].mean, .58);
});

test("weapon swaps are read from run-together option text, into the slot the list has not filled", () => {
  const X = require("./fixtures/ab_roster"), vm = require("node:vm"), fs = require("node:fs");
  const page = {GAME: "40k", norm: s => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim()};
  vm.runInNewContext(fs.readFileSync(require.resolve("../../web/unitreview"), "utf8"), page);
  const load = (weapons, loadout, options, n, wargear, extra = {}) => {
    const unit = {...X.unit("Thing", {weapons: weapons.map(w => X.wpn(w, {}))}), loadout, options, ...extra};
    return Object.fromEntries(page.urLoadout(unit, n, {unit, models: n, wargear}));
  };
  // the compiled rules have no space between the items of a list
  assert.deepEqual(load(["Pistol", "Fusion gun", "Disruptor"], "This model is equipped with: pistol.",
    ["This model’s pistol can be replaced with one of the following:1 fusion gun1 disruptor"], 1, ["1x Fusion gun"]), {"Fusion gun": 1});
  // one gun, two possible places: the launcher goes because the list still names the flamer
  const legs = ["This model’s flamer can be replaced with one of the following:1 lascannon1 whip", "This model’s launcher can be replaced with one of the following:1 lascannon1 whip"];
  assert.deepEqual(load(["Flamer", "Launcher", "Lascannon", "Whip"], "This model is equipped with: flamer; launcher.", legs, 1, ["1x Flamer", "1x Whip"]), {Flamer: 1, Whip: 1});
  assert.deepEqual(load(["Flamer", "Launcher", "Lascannon", "Whip"], "This model is equipped with: flamer; launcher.", legs, 1, ["2x Lascannon"]), {Lascannon: 2});
  // a shield has no profile but still takes the gun's place
  assert.deepEqual(load(["Bolter", "Sword"], "Every model is equipped with: bolter; sword.",
    ["Any number of models can each have their bolter replaced with 1 storm shield."], 5, ["3x Storm Shield", "5x Sword"]), {Bolter: 2, Sword: 5});
  // a count the datasheet states itself is not the whole squad
  assert.deepEqual(load(["Rifle", "Pistol"], "The Captain is equipped with: pistol.\n1 Veteran is equipped with: rifle.\n1 other Veteran is equipped with: rifle; pistol.", [], 3, ["2x Rifle"],
    {composition: ["1 Captain", "2 Veterans"]}), {Pistol: 2, Rifle: 2});
});

test("an army title with points is not an unread unit; an expensive misspelling still is", () => {
  const X = require("./fixtures/ab_roster"), L = require("../../web/listparse.js");
  const rules = {faction: "Test", units: [X.unit("Hive Colossus", {}), X.unit("Line Squad", {})]};
  const read = t => L.parse(rules, t, "40k");
  for (const title of ["Clown Town (1,995 Points)", "(Before the nerf) (2000 points)", "## Vehicle [610 pts]"])
    assert.deepEqual([...read(title + "\nLine Squad (100 points)").missed], [], title);
  assert.equal(read("Line Squad (100 points)\nHive Colosus (1000 points)").missed.length, 1);
});
