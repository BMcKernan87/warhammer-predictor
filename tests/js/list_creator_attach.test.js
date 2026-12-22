// List creator (40K): one Leader and one Support per bodyguard (two Leaders where the datasheet says so),
// Support units always attached, and option weapons taken when a rule in the list names them.
// Made-up army; names and rules text are invented.
const assert = require("assert");
const LC = require("../../web/list_creator.js");
const LP = require("../../web/listparse.js");
const W = (name, type = "Ranged") => ({name, type, range: "24", A: "2", skill: "3", S: "4", AP: "0", D: "1", abilities: ""});
const u = (name, keywords, cost, models, extra = {}) => ({name, keywords: [...keywords, "Testers"], models: [{name, M: '6"', T: "4", Sv: "3+", inv_sv: "", W: "2", Ld: "6+", OC: "2"}],
  weapons: [W("Rifle")], abilities: [], points: [{models: models + (models > 1 ? " models" : " model"), cost: String(cost)}], leads: [], loadout: "Every model is equipped with: rifle.", options: [], ...extra});
const SUP = {name: "Support", type: "Core"}, LEAD = {name: "Leader", type: "Core"};
const rules = {game: "40k", faction: "Testers", id: "TST",
  units: [
    u("Captain", ["Character", "Infantry"], 80, 1, {leads: ["Line Squad", "Wide Squad"], abilities: [LEAD, {name: "Iron Will", type: "Datasheet", text: "While this model is leading a unit, models in that unit have a 4+ invulnerable save."}]}),
    u("Sergeant Major", ["Character", "Infantry"], 60, 1, {leads: ["Wide Squad"], abilities: [LEAD]}),
    u("Medic", ["Character", "Infantry"], 50, 1, {leads: ["Line Squad", "Wide Squad"], abilities: [SUP]}),
    u("Line Squad", ["Battleline", "Infantry"], 100, 10, {weapons: [W("Rifle"), W("Meltagun"), W("Plasma gun")],
      options: ["1 model's rifle can be replaced with 1 meltagun or 1 plasma gun."]}),
    u("Wide Squad", ["Infantry", "Veteran"], 120, 10, {weapons: [W("Rifle"), W("Plasma gun")], options: ["Up to 2 models' rifles can be replaced with 1 plasma gun each."],
      loadout: "Every model is equipped with: rifle.\nThis unit can have up to two Leader units attached to it."}),
    u("Tank", ["Vehicle"], 200, 1)
  ],
  detachments: [{name: "Test Host", abilities: [{name: "Melta Doctrine", text: "Each time a friendly unit makes an attack with a meltagun, re-roll the Wound roll."}]}],
  enhancements: [],
  stratagems: [{name: "Overcharge", detachment: "Test Host", cp: "1", text: "TARGET: One TESTERS INFANTRY unit from your army (excluding VETERAN units).\nEFFECT: Plasma guns equipped by models in your unit get +1 Damage."}]
};
const isSup = p => p.unit.abilities.some(a => a.name === "Support");
let twoSeen = 0, mixSeen = 0, gearSeen = 0;
// full lists spread characters over empty units first; small ones have to share a unit
for (const [seed, points] of [1, 2, 3, 4, 5, 6, 7, 8].flatMap(s => [[s, 2000], [s, 400], [s, 300]])) {
  const r = LC.build(rules, "40k", {seed, points, scope: "Test Host"});
  assert.ok(r.ok, r.reason);
  assert.deepEqual(r.issues, [], `seed ${seed}: ${r.issues.join(" ")}`);
  for (const p of r.picks.filter(isSup)) assert.ok(p.leading, "a Support unit is always attached");
  for (const b of r.picks.filter(p => p.ledBy)) {
    const on = b.attached, lead = on.filter(p => !isSup(p)), sup = on.filter(isSup);
    assert.ok(sup.length <= 1, "at most one Support");
    assert.ok(lead.length <= (b.unit.name === "Wide Squad" ? 2 : 1), `${b.unit.name}: ${lead.length} Leaders`);
    assert.equal(new Set(on.map(p => p.unit.name)).size, on.length, "no duplicate characters on one unit");
    for (const p of on) assert.ok(p.unit.leads.includes(b.unit.name));
    if (lead.length === 2) twoSeen++;
    if (lead.length && sup.length) mixSeen++;
  }
  // read back: each attached group has the bodyguard and every character on it
  const m = LP.parse(rules, r.text, "40k"), g = {};
  for (const e of m.found) if (e.group != null) (g[e.group] = g[e.group] || []).push(e.role);
  assert.deepEqual(Object.values(g).map(x => x.length).sort(), r.picks.filter(p => p.ledBy).map(b => b.attached.length + 1).sort());
  assert.ok(Object.values(g).every(x => x.filter(y => y === "bodyguard").length === 1));
  if (r.picks.some(p => isSup(p))) assert.match(r.text, /Attached as: Support/);
  // wargear: Line Squad takes the meltagun (named by the detachment rule; one weapon from its one option line);
  // Wide Squad is VETERAN, so Overcharge doesn't reach it and it keeps its rifles
  for (const p of r.picks) {
    if (p.unit.name === "Line Squad") { assert.deepEqual(p.wargear, [{weapon: "Meltagun", by: "Melta Doctrine (Test Host)"}]); gearSeen++; }
    if (p.unit.name === "Wide Squad") assert.ok(!p.wargear);
  }
  if (gearSeen) assert.match(r.text, /• Wargear: Meltagun/);
}
// one Wide Squad and two Leaders that can only lead it: both go on it
{
  const two = {...rules, units: rules.units.filter(x => ["Captain", "Sergeant Major", "Wide Squad"].includes(x.name)).map(x => x.name === "Captain" ? {...x, leads: ["Wide Squad"]} : x)};
  for (let seed = 1; seed <= 4; seed++) {
    const r = LC.build(two, "40k", {seed, points: 300, scope: "Test Host"});
    assert.ok(r.ok && !r.issues.length, r.issues && r.issues.join(" "));
    const b = r.picks.find(p => p.unit.name === "Wide Squad");
    if (b && b.attached && b.attached.length === 2) twoSeen++;
  }
  // a unit without the two-Leader line takes only one
  const one = {...two, units: two.units.map(x => x.name === "Wide Squad" ? {...x, loadout: "Every model is equipped with: rifle."} : x)};
  const r1 = LC.build(one, "40k", {seed: 1, points: 300, scope: "Test Host"});
  assert.ok(r1.picks.every(p => !p.attached || p.attached.length === 1));
}
assert.ok(twoSeen > 0, "the two-Leader unit gets two Leaders");
assert.ok(mixSeen > 0, "a Leader and a Support share a unit in some list");
assert.ok(gearSeen > 0);
// the check flags a Support left on its own, and too many characters on one unit
{
  const by = n => rules.units.find(x => x.name === n);
  const med = {unit: by("Medic"), pts: 50, models: 1}, cap = {unit: by("Captain"), pts: 80, models: 1}, maj = {unit: by("Sergeant Major"), pts: 60, models: 1}, ln = {unit: by("Line Squad"), pts: 100, models: 10};
  const res = {points: 2000, total: 290, picks: [{...cap, warlord: true}, med, ln]};
  assert.ok(LC.check40k(res).some(x => /Medic is a Support unit and must be attached/.test(x)));
  const c2 = {...cap, warlord: true}, ln2 = {...ln, attached: [c2, maj]}; c2.leading = ln2; maj.leading = ln2; ln2.ledBy = c2;
  assert.ok(LC.check40k({points: 2000, total: 240, picks: [c2, maj, ln2]}).some(x => /Line Squad has too many characters attached/.test(x) || /can't lead/.test(x)));
}
console.log("list_creator_attach ok");
