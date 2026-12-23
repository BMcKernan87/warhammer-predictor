// Burndown batch 2 (items 11 to 18): equipment counts, shared weapon uses, saved models, and saved builds.
// Synthetic datasheets. Run: node tests/js/builds_equipment.test.js (needs jsdom)
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const vm = require("node:vm"), {JSDOM} = require("jsdom");
const F = require("./fixtures/list_creator_rosters.js"), X = require("./fixtures/ab_roster.js"), {open, web} = require("./fixtures/page.js");
const AC = require("../../web/attack_calc.js"), LC = require("../../web/list_creator.js"), LP = require("../../web/listparse.js");
const deps = {calc: require("../../web/calc.js"), rip: require("../../web/rules_in_play.js"), ab: require("../../web/army_breakdown.js"), tactics: require("../../web/tactics.js"), loadout: X.loadout};
const plain = x => JSON.parse(JSON.stringify(x));

const ur = vm.createContext({GAME: "40k", norm: s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(), console});
vm.runInContext(web("unitreview.js").replace(/^const |^let /gm, "var "), ur);
const gun = (name, type = "Ranged") => ({name, type, range: "24", A: "2", skill: "3", S: "4", AP: "0", D: "1", abilities: ""});
const terms = {name: "Terminators", composition: ["1 Sergeant", "4-9 Terminators"], weapons: [gun("Storm bolter"), gun("Assault cannon"), gun("Power fist", "Melee"), gun("Chainfist", "Melee")],
  loadout: "Every model is equipped with: storm bolter; power fist.", options: ["For every 5 models, 1 model's storm bolter can be replaced with 1 assault cannon.", "Any number of models can each have their power fist replaced with 1 chainfist."]};
const kit = (u, n, wargear) => Object.fromEntries(ur.urLoadout(u, n, {wargear}));

test("11 replaced weapons leave the default loadout; an unmentioned one stays", () => {
  assert.deepEqual(kit(terms, 5, []), {"Storm bolter": 5, "Power fist": 5});
  assert.deepEqual(kit(terms, 5, ["1x Assault cannon"]), {"Storm bolter": 4, "Power fist": 5, "Assault cannon": 1});
  assert.deepEqual(kit(terms, 5, ["1x Assault cannon", "2x Chainfist"]), {"Storm bolter": 4, "Power fist": 3, "Assault cannon": 1, "Chainfist": 2});
  assert.deepEqual(kit(terms, 5, ["5x Chainfist"]), {"Storm bolter": 5, "Chainfist": 5});
});
test("12 two profiles of one weapon can't be fired more often than there are weapons", () => {
  const plasma = {...X.gunline, name: "Plasma", weapons: [{...X.gunline.weapons[0], name: "Plasma gun – standard"}, {...X.gunline.weapons[0], name: "Plasma gun – supercharge", S: "8"}, ...X.gunline.weapons.filter(w => w.type === "Melee")], loadout: "", options: []};
  const both = {loadout: (u, n, e) => u.name === "Plasma" ? new Map(u.weapons.map(w => [w.name, n])) : X.loadout(u, n, e)}, D = {...deps, ...both};
  const att = AC.units({...X.A, found: [{unit: plasma, models: 5}], units: [plasma]}, D)[0], tgt = AC.units(X.B, D).find(u => u.name === "Boyz");
  const ps = AC.profiles(att).filter(p => !p.melee); assert.equal(ps.length, 2);
  const sel = (a, b) => ({[ps[0].key]: a, [ps[1].key]: b}), g = AC.shared(att, sel(3, 2)).find(x => !x.melee);
  assert.deepEqual([g.max, g.used, g.left], [5, 5, 0]);
  assert.equal(AC.compute(att, tgt, {mode: "ranged", sel: sel(3, 2)}, D).status, "ok");
  const bad = AC.compute(att, tgt, {mode: "ranged", sel: sel(5, 5)}, D);
  assert.equal(bad.status, "error"); assert.ok(bad.invalid); assert.match(bad.reason, /this unit has 5, and 10 are selected/); assert.equal(bad.base, undefined, "no damage result");
});
test("13 changing gear refreshes the calculator, keeps the units and never shows the old weapons", () => {
  const {window: w} = new JSDOM("<div id=x></div>"), el = w.document.getElementById("x");
  const pick = (u, n, e) => u.name === "Gunline" && e?.wargear?.length ? new Map([[u.weapons[0].name, 2]]) : X.loadout(u, n, e), D = {...deps, loadout: pick};
  const match = {A: plainMatch(X.A), B: X.B}, panel = AC.mount(el, () => ({match, names: {}, deps: D}), String);
  panel.draw();
  const before = [...el.querySelectorAll("[data-w]")].map(i => i.max);
  match.A = plainMatch(X.A); match.A.found = match.A.found.map(e => e.unit.name === "Gunline" ? {...e, wargear: ["2x changed"]} : e);
  const unit = el.querySelector("[data-k=att]").selectedOptions[0].textContent; panel.draw();
  assert.equal(el.querySelector("[data-k=att]").selectedOptions[0].textContent, unit);
  assert.notDeepEqual([...el.querySelectorAll("[data-w]")].map(i => i.max), before);
});
function plainMatch(m) { return {...m, found: m.found.map(e => ({...e}))}; }

test("15 collection lines: exact models, bullets under a unit, and unclear counts", () => {
  const own = (t, c) => LC.parseCollection(F.forty, t, "40k", c).owned;
  assert.deepEqual(own("Hunter Pack (2 models)"), {"Hunter Pack": 2}, "an explicit model count is never multiplied");
  assert.deepEqual(own("2 units of Hunter Pack"), {"Hunter Pack": 6});
  assert.deepEqual(own("3 Hunter Pack\n3 Hunter Pack"), {"Hunter Pack": 6});
  assert.deepEqual(own("Hunter Pack\n• 3x Hunter Pack\n  • 3x Claws\nScouts\n• 5x Scouts"), {"Hunter Pack": 3, Scouts: 5}, "child rows set the count, they don't add to it");
  assert.deepEqual(own("• 10 Bone Warriors\n• 3 Hunter Pack"), {"Bone Warriors": 10, "Hunter Pack": 3}, "a bulleted list of units is still units");
  const P = LC.parseCollection(F.forty, "2 Hunter Pack", "40k");
  assert.deepEqual(P.lines[0].ask, {models: 2, units: 6}); assert.deepEqual(own("2 Hunter Pack", {0: 2}), {"Hunter Pack": 2});
});
async function creator() {
  const {window: w} = new JSDOM(`<div id="host"></div>`, {url: "https://example.org/", runScripts: "outside-only"}), tick = () => new Promise(r => setTimeout(r, 0));
  for (const f of ["aos_listcheck.js", "aos_renown.js", "army_rules.js", "list_creator.js"]) w.eval(web(f));
  const p = w.WHListCreator.mount(w.document.getElementById("host"), {game: () => "40k", armies: () => ["Testers"], rulesFor: async () => F.forty, parse: (r, t, g) => LP.parse(r, t, g), fetch: async u => ({ok: true, json: async () => /renown/.test(u) ? F.renown : F.freq40}), use() {}});
  p.refresh(); await tick(); await tick();
  const q = id => w.document.getElementById(id), stock = () => JSON.parse(w.localStorage.getItem("wh-collection-v1") || "{}").armies?.["40k|Testers"];
  return {w, q, stock, tick, save: t => { q("lc-coll-text").value = t; q("lc-coll-save").click(); }};
}
test("14 a paste that loses models or can't be read changes nothing until it is confirmed", async () => {
  const {q, stock, save} = await creator(), first = {"Bone Warriors": 10, Scouts: 5};
  save("10 Bone Warriors\n5 Scouts"); assert.deepEqual(stock(), first, "a first save goes straight in");
  save("complete nonsense\nmore of it"); assert.deepEqual(stock(), first); assert.equal(q("lc-coll-text").value, "complete nonsense\nmore of it", "the draft stays");
  assert.match(q("lc-coll-st").textContent, /unchanged/);
  save("20 Bone Warriors\nMystery"); assert.deepEqual(stock(), first);
  const box = q("lc-coll-prev").textContent; assert.match(box, /Bone Warriors: 10 to 20/); assert.match(box, /Scouts: 5 to 0/); assert.match(box, /Mystery/);
  q("lc-coll-no").click(); assert.deepEqual(stock(), first);
  save("20 Bone Warriors\nMystery"); q("lc-coll-yes").click(); assert.deepEqual(stock(), {"Bone Warriors": 20});
  q("lc-coll-clear").click(); assert.equal(stock(), undefined, "Clear is deliberate and still clears");
  save("2 Hunter Pack"); assert.equal(stock(), undefined); q("lc-coll-prev").querySelector("select").value = "2"; q("lc-coll-yes").click(); assert.deepEqual(stock(), {"Hunter Pack": 2});
});
test("16 galleries keep to the models you own, and say so when they can't", async () => {
  const owned = {"Cryptek Lord": 1, "Bone Warriors": 10, "Hunter Pack": 3, "Grand Herald": 1, Scouts: 5}, freq = F.freq40.factions.Testers;
  for (const lists of [LC.deepDive(F.forty, "40k", {freq, points: 2000, seed: 1, owned}), LC.themeDive(F.forty, "40k", {freq, points: 2000, seed: 1, owned})]) {
    for (const r of lists) for (const p of r.picks) assert.ok(r.picks.filter(x => x.unit.name === p.unit.name).reduce((t, x) => t + x.models, 0) <= (owned[p.unit.name] || 0), p.unit.name);
  }
  assert.ok(LC.deepDive(F.forty, "40k", {freq, points: 2000, seed: 1, owned}).length > 0);
  const {q, save, tick} = await creator();
  save("5 Scouts"); assert.equal(q("lc-own-only").checked, true);
  q("lc-dive").click(); for (let i = 0; i < 30 && !q("lc-widen"); i++) await tick();
  assert.match(q("lc-gallery").textContent, /No list fits the models you saved/);
  q("lc-widen").click(); for (let i = 0; i < 60 && !/Deep dive done: [1-9]/.test(q("lc-st").textContent); i++) await tick();
  assert.equal(q("lc-own-only").checked, false); assert.match(q("lc-st").textContent, /Deep dive done: [1-9]/);
});

const LIST = "Nazdreg\nMeganobz\nMeganobz";
test("17 saved lists keep detachments, leader pairings, notes and their own identity; old saves still load", async () => {
  const old = {name: "Old list", game: "40k", faction: "Orks", detachments: "Green Tide", text: "Gretchin", saved: "2026-12-01"};
  const P = await open({db: {"lists/orks-12345678": old}});
  const {q, run, change, wait} = P, lists = () => Object.entries(P.db.docs).filter(([k]) => k.startsWith("lists/"));
  const click = async id => { q(id).click(); for (let i = 0; i < 40; i++) await wait(1); };
  await change("#fa", "Orks"); await wait(20); await P.list("a", LIST);
  const lead = () => q('[data-lead^="a|"]'), pairs = [...lead().options].map(o => o.value).filter(Boolean);
  assert.ok(pairs.length >= 1, "the page offers pairings"); await change(lead(), pairs.at(-1));
  q("#ra").value = "Meganobz deep strike"; const attached = plain(run("ATTACH.a"));
  await click("#sa"); assert.equal(lists().length, 2);
  await click("#sa"); assert.equal(lists().length, 2, "the same build is not saved twice");
  await change("#ra", "All on the table"); await click("#sa"); assert.equal(lists().length, 3, "same text, other notes: two builds");
  const made = lists().slice(1); assert.notEqual(made[0][0], made[1][0]); assert.notEqual(made[0][1].name, made[1][1].name);
  await run(`loadSavedList("a", ${JSON.stringify(made[0][0].slice(6))})`);
  assert.equal(q("#ra").value, "Meganobz deep strike"); assert.deepEqual(plain(run("ATTACH.a")), attached);
  assert.equal(q("#sa-up").hidden, false); await change("#ra", "Changed"); await click("#sa-up");
  assert.equal(lists().length, 3); assert.equal(P.db.docs[made[0][0]].reserves, "Changed"); assert.equal(P.db.docs[made[1][0]].reserves, "All on the table");
  await run(`loadSavedList("a", "orks-12345678")`); assert.equal(q("#la").value, "Gretchin"); assert.equal(q("#ra").value, ""); assert.deepEqual(plain(run("ATTACH.a")), {});
  await wait(150); assert.deepEqual(P.errors, []); P.close();
});
test("18 practice goes to the saved version in use, and to none when two can't be told apart", () => {
  const m = new Map(), R = require("../../web/coach_record.js").create({storage: {getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k)}}); R.init();
  const text = "Boyz\nNazdreg", put = (faction, detachments) => R.saveArmy({game: "40k", faction, text, detachments});
  const id = put("Orks", "Green Tide").id; put("Orks", "Bully Boyz");
  const at = o => R.armyFor("40k", "Orks", text, o);
  assert.deepEqual(at({detachments: "Green Tide"}), {id, v: 1}); assert.deepEqual(at({detachments: "Bully Boyz"}), {id, v: 2});
  assert.deepEqual(at({active: {id, v: 1}}), {id, v: 1}, "the version loaded wins while it still matches");
  assert.deepEqual(at({detachments: "Bully Boyz", active: {id, v: 1}}), {id, v: 2}, "and gives way once the setup is another build");
  assert.equal(at(), null, "unclear stays unassigned"); assert.equal(R.armiesFor("40k", "Orks", text).length, 2);
  put("Orks", "Green Tide"); assert.deepEqual(at({detachments: "Green Tide"}), {id, v: 3}, "the same build saved again is one build");
});
test("18 on the page: the loaded version gets the credit, and an unclear one is asked about", async () => {
  const P = await open(), {q, run, change, wait} = P;
  await change("#fa", "Orks"); await wait(20); await P.list("a", "Gretchin");
  run(`WHRecord.saveArmy({game:"40k",faction:"Orks",text:"Gretchin",detachments:"Green Tide"});WHRecord.saveArmy({game:"40k",faction:"Orks",text:"Gretchin",detachments:"Bully Boyz"})`);
  const army = () => plain(run(`WHLearning.context(state()).army`)), dets = async x => { await run(`fillDets($("#da"),"Orks",${JSON.stringify(x)}).then(()=>WHLearning.refresh())`); await wait(5); };
  await dets("Green Tide"); assert.equal(army().v, 1); await dets("Bully Boyz"); assert.equal(army().v, 2);
  await run(`(()=>{for(const o of $("#da").querySelectorAll("option,input")){o.selected=false;o.checked=false;}})()`);
  if (!run(`state().da`)) {
    assert.equal(army(), null, "two versions fit and nothing settles it");
    await run(`WHLearning.open("today")`); await wait(5);
    const pick = P.d.querySelector("[data-today-which]"); assert.ok(pick, "the page asks which version is on screen"); assert.equal(pick.options.length, 3);
    await change(pick, pick.options[1].value); assert.equal(army().v, 1); assert.equal(P.d.querySelector("[data-today-which]"), null);
  } else assert.fail("the test could not clear the detachments");
  await wait(150); assert.deepEqual(P.errors, []); P.close();
});
