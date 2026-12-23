// List creator with your collection (opts.owned): only units you own, no more copies or reinforcements than your
// models allow, bigger 40K units when you own the models; and the collection reader (parseCollection).
const assert = require("node:assert/strict");
const LC = require("../../web/list_creator.js");
const F = require("./fixtures/list_creator_rosters.js");
const copy = x => JSON.parse(JSON.stringify(x));
const used = (res, name) => res.picks.filter(p => p.unit.name === name).reduce((a, p) => a + p.models, 0);

// ---- reading a collection
{
  const P = LC.parseCollection(F.forty, "20 Bone Warriors\nHunter Pack x6\n• Cryptek Lord (80 Points)\nScouts (5 models)\n1 Grand Herald\nGate Engine 2\nOld Fort\nSomething Else\n", "40k");
  assert.deepEqual(P.owned, {"Bone Warriors": 20, "Hunter Pack": 6, "Cryptek Lord": 1, Scouts: 5, "Grand Herald": 1, "Gate Engine": 2});
  assert.deepEqual(P.missed, ["Old Fort", "Something Else"], "fortifications and unknown names are reported, not guessed");
  assert.equal(LC.parseCollection(F.forty, "2 Hunter Pack", "40k").owned["Hunter Pack"], 6, "a number below the unit's size counts units");
  assert.equal(LC.parseCollection(F.forty, "bone warrior 10", "40k").owned["Bone Warriors"], 10, "case and a missing plural are forgiven");
  const A = LC.parseCollection(F.aos, "• 10 Grave Archers (100)\n• Blood Lord (General)\nNight Knights (200)", "aos");
  assert.deepEqual(A.owned, {"Grave Archers": 10, "Blood Lord": 1, "Night Knights": 5}, "a pasted AoS list: brackets are points");
  assert.equal(LC.collectionText({"Hunter Pack": 6, "Bone Warriors": 20}), "20 Bone Warriors\n6 Hunter Pack");
  assert.equal(LC.COLL_KEY, "wh-collection-v1");
}

{
  const parse = text => LC.parseCollection(F.forty, text, "40k");
  for (const [description, count] of [
    ["Hunter Pack (2 models)", 2], ["2 models of Hunter Pack", 2],
    ["Hunter Pack (90 Points)\n  • 3x Hunter Pack", 3],
    ["Hunter Pack (3 models)\n• 3 Hunter Pack", 3],
    ["Hunter Pack (90 Points)\n  • Wargear: Teeth\n  • 6x Hunter Pack", 6],
    ["Hunter Pack (3 models)\nHunter Pack (3 models)", 6],
    ["2 units of 3 Hunter Pack", 6], ["Hunter Pack (2 units)", 6],
    ["2 units of Hunter Pack", 6], ["2x Hunter Pack (3 models)", 6],
    ["Hunter Pack\n  • 2x Hunter Pack\n  • 1x Hunter Pack", 3]
  ]) {
    const result = parse(description);
    assert.deepEqual(result.owned, {"Hunter Pack": count}, description);
    assert.deepEqual(result.ambiguous, []);
    const again = parse(LC.collectionText(result.owned, F.forty, "40k"));
    assert.deepEqual(again.owned, result.owned);
    assert.deepEqual(again.ambiguous, []);
  }
  assert.deepEqual(parse("2 Hunter Pack").ambiguous[0].choice, {individual: 2, fullUnits: 6});
  const change = LC.collectionDiff({"Hunter Pack":6}, {"Hunter Pack":3, Scouts:5});
  assert.deepEqual(change.lost,[{unit:"Hunter Pack",was:6,now:3}]);
  assert.deepEqual(change.added,[{unit:"Scouts",was:0,now:5}]);
  const built = LC.build(F.forty, "40k", {points: 2000, seed: 3});
  const reread = parse(built.text);
  for (const p of built.picks) assert.equal(reread.owned[p.unit.name], used(built, p.unit.name));
}

// ---- 40K: only owned units, copies limited by models
{
  const owned = {"Cryptek Lord": 1, "Bone Warriors": 10, "Hunter Pack": 3, "Grand Herald": 1, Scouts: 5};
  for (let seed = 1; seed <= 12; seed++) {
    const r = LC.build(F.forty, "40k", {points: 2000, seed, owned});
    assert.ok(r.ok, r.reason);
    for (const p of r.picks) assert.ok(owned[p.unit.name], `${p.unit.name} is in the collection`);
    for (const n of Object.keys(owned)) assert.ok(used(r, n) <= owned[n], `no more ${n} than owned`);
    assert.equal(r.owned.fieldable, 5); assert.ok(r.owned.used >= 1 && r.owned.used <= 5);
  }
  const none = LC.build(F.forty, "40k", {points: 2000, seed: 1, owned: {"Iron Sentinels": 2}});
  assert.equal(none.ok, false); assert.match(none.reason, /matches a unit with points/);
  const narrow = LC.build(F.forty, "40k", {points: 2000, seed: 1, owned: {Scouts: 5}});
  assert.equal(narrow.ok, false); assert.match(narrow.reason, /None of the interactions found uses only models you own \(1 unit of yours/);
  const plain = LC.build(F.forty, "40k", {points: 2000, seed: 3});
  assert.equal(plain.owned, null, "no collection, no change");
  assert.equal(LC.build(F.forty, "40k", {owned: {}}).ok, false, "explicitly empty inventory never broadens");
  for (const fn of [LC.deepDive, LC.themeDive]) {
    const lists = fn(F.forty, "40k", {owned: {...owned, "Hunter Pack": 6}});
    for (const r of lists) assert.ok(r.owned && used(r, "Hunter Pack") <= 6);
  }
}

// ---- 40K: spare points buy a bigger unit you own the models for
{
  const R = copy(F.forty);
  R.units.find(u => u.name === "Bone Warriors").points.push({models: "20 models", cost: "190"});
  const r = LC.build(R, "40k", {points: 2000, seed: 1, owned: {"Cryptek Lord": 1, "Bone Warriors": 70, "Hunter Pack": 3, "Grand Herald": 1}});
  assert.ok(r.ok);
  assert.equal(used(r, "Bone Warriors"), 70, "copies first (up to the limit), then a bigger unit with the models left");
  const bw = r.picks.find(p => p.unit.name === "Bone Warriors" && p.models === 20);
  assert.ok(bw && bw.models === 20 && bw.pts === 190 && bw.upsized, "20 Bone Warriors at 190");
  assert.match(r.text, /Bone Warriors \(190 Points\)[\s\S]*?20x Bone Warriors/);
  const r10 = LC.build(R, "40k", {points: 2000, seed: 1, owned: {"Cryptek Lord": 1, "Bone Warriors": 10, "Hunter Pack": 3, "Grand Herald": 1}});
  assert.equal(r10.picks.find(p => p.unit.name === "Bone Warriors").models, 10, "not upsized without the models");
}

// ---- AoS: reinforcement needs the models too
{
  const big = {"Blood Lord": 1, "Grave King": 1, "Night Knights": 10, "Grave Archers": 10, "Bat Swarm": 3, "Wandering Band": 5};
  for (let seed = 1; seed <= 10; seed++) {
    const r = LC.build(F.aos, "aos", {points: 2000, seed, owned: big});
    if (!r.ok) continue;
    for (const n of Object.keys(big)) assert.ok(used(r, n) <= big[n], `no more ${n} than owned (seed ${seed})`);
    for (const p of r.picks.filter(p => p.reinforced)) assert.ok(big[p.unit.name] >= p.models);
  }
  const r = LC.build(F.aos, "aos", {points: 2000, seed: 1, owned: {...big, "Grave Archers": 20}});
  if (r.ok) assert.ok(used(r, "Grave Archers") <= 20);
}
console.log("list creator owned: collection reader, owned-only builds, copies, reinforcement and 40K unit sizes pass");
