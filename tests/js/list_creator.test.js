// List creator (web/list_creator.js): interactions found in rules text, and lists built around them.
// Made-up armies from tests/js/fixtures/list_creator_rosters.js; no rules export needed.
const assert = require("node:assert/strict");
const LC = require("../../web/list_creator.js");
const AL = require("../../web/aos_listcheck.js");
const LP = require("../../web/listparse.js");
const F = require("./fixtures/list_creator_rosters.js");
const find = (its, kind, re) => its.find(i => i.kind === kind && re.test(i.title));

// ---- 40K interactions: one of each kind, with the sentence it came from
{
  const its = LC.interactions(F.forty, "40k", {freq: F.freq40});
  const named = find(its, "names", /Herald's Call names Hunter Pack/);
  assert.ok(named, "a datasheet rule that names another unit");
  assert.deepEqual(named.units, ["Grand Herald", "Hunter Pack"]);
  assert.match(named.quotes[0].text, /friendly Hunter Pack unit/);
  assert.ok(find(its, "names", /Portal Key .* names Gate Engine/), "an enhancement that names another unit's ability holder");
  const grant = find(its, "grant", /Murder Engine .* gives HUNTER, which Hunting Instinct/);
  assert.ok(grant, "an enhancement that gives a keyword another rule needs");
  assert.deepEqual(grant.units, ["Cryptek Lord"], "the bearer must be able to take it (CRYPTEK model only)");
  assert.equal(grant.quotes.length, 2);
  assert.ok(find(its, "crit", /Hunting Instinct .* with Hunter Pack/), "critical hits on 5+ meet a [LETHAL HITS] weapon");
  assert.ok(find(its, "gate", /If Gate .* for GATE/), "a stratagem gated on a narrow keyword");
  const lead = find(its, "leader", /Cryptek Lord leading Bone Warriors/);
  assert.ok(lead, "a Leader gives its bodyguard an invulnerable save it lacks");
  assert.match(lead.why, /4\+ invulnerable save \(it has none\)/);
  assert.match(lead.why, /10% of Cryptek Lord attachments/, "the pairing's share of that Leader's attachments");
  // not interactions
  assert.ok(!its.some(i => i.units.includes("Iron Sentinels")), "\"(excluding Iron Sentinels units)\" is an exclusion, not a reference");
  assert.ok(!its.some(i => i.kind === "grant" && i.keyword === "GATE"), "\"if your unit has the GATE keyword\" is a condition, not a grant");
  assert.ok(!its.some(i => i.source.name === "Reanimate"), "Faction abilities are shared by every unit, so they are not read");
  assert.ok(!its.some(i => i.units.includes("Old Fort")), "fortifications are left out");
  // uncommon: never-seen units score 1, a unit in 90% of lists scores low
  assert.equal(named.niche, 1);
  assert.ok(lead.niche < 0.7 && lead.niche > 0.4, "Bone Warriors are common, the pairing is rare: " + lead.niche);
  // every interaction says why and quotes the rules
  for (const i of its) { assert.ok(i.why && i.quotes.length && i.quotes.every(q => q.text && q.source), i.title); }
}

// ---- feel-bad patterns are named, and left out when building "kind to the opponent"
{
  assert.deepEqual(LC.feelbad("Each time an attack targets this unit, subtract 1 from the Hit roll."), ["-1 to hit against it"]);
  assert.deepEqual(LC.feelbad("Your opponent cannot use the Command Re-roll Stratagem."), ["denies the opponent's stratagems or commands"]);
  assert.deepEqual(LC.feelbad("Add 1 to the Hit roll."), []);
  for (let seed = 1; seed <= 6; seed++) {
    const kind = LC.build(F.forty, "40k", {freq: F.freq40, seed});
    assert.ok(!kind.picks.some(p => p.unit.name === "Iron Sentinels"), "a -1-to-hit unit is not added when kind to the opponent");
  }
  const any = [1, 2, 3, 4, 5, 6].map(seed => LC.build(F.forty, "40k", {freq: F.freq40, seed, friendly: false}));
  assert.ok(any.some(r => r.picks.some(p => p.unit.name === "Iron Sentinels")), "and can be when that option is off");
}

// ---- 40K build: legal against the limits it keeps, readable by the page's own parser, repeatable by seed
for (let seed = 1; seed <= 10; seed++) {
  for (const points of [1000, 2000]) {
    const r = LC.build(F.forty, "40k", {freq: F.freq40, seed, points});
    assert.ok(r.ok);
    assert.ok(r.total <= points, `${r.total} > ${points}`);
    assert.deepEqual(r.issues, [], r.issues.join(" | "));
    assert.equal(r.scope, "Test Host", "every interaction here is in Test Host, so that is the detachment");
    assert.ok(r.picks.filter(p => p.unit.name === "Grand Herald").length <= 1, "Epic Hero once");
    assert.ok(r.picks.filter(p => p.unit.name === "Hunter Pack").length <= 3, "rule of three");
    assert.ok(r.picks.every(p => !p.enh || p.unit.name !== "Grand Herald"), "no enhancement on an Epic Hero");
    const me = r.picks.find(p => p.enh === "Murder Engine"); if (me) assert.ok(me.unit.keywords.includes("Cryptek"), "Murder Engine only on a CRYPTEK");
    assert.ok(r.seed.units.every(n => r.picks.some(p => p.unit.name === n)), "the seed's units are in the list");
    assert.equal(r.used[0], r.seed);
    const m = LP.parse(F.forty, r.text, "40k");
    assert.deepEqual(m.missed, []); assert.equal(m.found.length, r.picks.length);
    assert.deepEqual(m.dets, ["Test Host"]);
    assert.equal(m.found.filter(e => e.warlord).length, 1);
    const sum = m.found.reduce((a, e) => a + (e.pts || 0), 0); assert.equal(sum, r.total, "line points add up to the total");
    for (const e of m.found.filter(e => e.role === "leader")) assert.ok(e.unit.leads.length);
  }
}
{
  const a = LC.build(F.forty, "40k", {freq: F.freq40, seed: 7}), b = LC.build(F.forty, "40k", {freq: F.freq40, seed: 7});
  assert.equal(a.text, b.text, "same seed, same list");
  const texts = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(seed => LC.build(F.forty, "40k", {freq: F.freq40, seed}).text));
  assert.ok(texts.size > 1, "different seeds give different lists");
  const grant = LC.interactions(F.forty, "40k", {freq: F.freq40}).find(i => i.kind === "grant");
  const r = LC.build(F.forty, "40k", {freq: F.freq40, seed: 3, seedId: grant.id});
  assert.equal(r.seed, r.used[0]); assert.equal(r.seed.id, grant.id, "a chosen interaction is the one built around");
  assert.ok(r.picks.some(p => p.enh === "Murder Engine" && p.unit.name === "Cryptek Lord"));
  // leader pairing made when both are present
  assert.ok(r.picks.some(p => p.leading && p.unit.name === "Cryptek Lord" && p.leading.unit.name === "Bone Warriors") || !r.picks.some(p => p.unit.name === "Bone Warriors"));
}
// no interactions -> a plain reason, not a list
assert.equal(LC.build({game: "40k", faction: "Empty", units: [], detachments: [], enhancements: [], stratagems: []}, "40k", {}).ok, false);

// ---- AoS interactions
{
  const its = LC.interactions(F.aos, "aos", {freq: F.freqAos});
  assert.ok(find(its, "names", /King's Call names Night Knights/));
  const grant = find(its, "grant", /Moon Lantern .* gives WIZARD, which Lore of Night: Night Bolt needs/);
  assert.ok(grant, "an artefact that makes the bearer a WIZARD opens up a spell lore");
  assert.deepEqual(grant.units, ["Blood Lord"], "the bearer is a HERO that is not UNIQUE and not already a WIZARD");
  assert.ok(find(its, "crit", /Thirst .* with Night Knights/), "5+ crits meet a Crit (Mortal) weapon");
  assert.ok(find(its, "gate", /Thirst .* for CAVALRY/));
  const veil = its.find(i => i.source.name === "Veil"); if (veil) assert.ok(veil.feelbad.length);
  const rr = its.find(i => i.source.name === "Renown Rule");
  assert.ok(rr && rr.source.aor === "Grand Host", "Army of Renown rules are read, scoped to that Army of Renown");
  assert.ok(!its.some(i => i.units.includes("Wandering Band") || i.units.includes("Grave Wall")), "Regiments of Renown and faction terrain are left out");
}
// ---- AoS build: regiments pass the page's own regiment check
for (let seed = 1; seed <= 10; seed++) {
  const r = LC.build(F.aos, "aos", {freq: F.freqAos, seed, aosList: AL});
  assert.ok(r.ok); assert.ok(r.total <= 2000);
  const m = LP.parse(F.aos, r.text, "aos");
  assert.deepEqual(m.missed, []); assert.equal(m.found.length, r.picks.length);
  assert.deepEqual(AL.check(m.found, F.aos).issues, [], r.text);
  const gen = m.found.filter(e => e.warlord);
  assert.equal(gen.length, 1);
  if (r.picks.some(p => p.unit.name === "Grave King")) assert.equal(gen[0].unit.name, "Grave King", "a WARMASTER must be the general");
  assert.ok(r.picks.every(p => !p.enh || !p.unit.keywords.includes("UNIQUE")), "no enhancement on a UNIQUE hero");
  if (r.picks.some(p => p.enh === "Moon Lantern")) assert.equal(r.lore["Spell Lore"], "Lore of Night", "the lore the artefact opens up is picked");
  assert.ok(!r.picks.some(p => p.enh === "Veil"), "no feel-bad heroic trait");
  assert.match(r.text, /^Testers\n(Battle Formation: |Army of Renown - )/);
}
// ---- Armies of Renown (AoS): their own rules, no battle formation, no extra lore; Spearhead and Path to Glory tables are not armies
{
  assert.deepEqual(LC.armiesOfRenown(F.aos), ["Grand Host"], "Spear Host has Regiment Abilities (Spearhead); Old Scars has no battle traits");
  assert.deepEqual(LC.scopesOf(F.aos, "aos"), ["Night Riders", "Shield Line", LC.AOR + "Grand Host"]);
  const its = LC.interactions(F.aos, "aos", {freq: F.freqAos});
  const aor = its.find(i => /Moonlit Charge \(Grand Host heroic trait\) names Grave Archers/.test(i.title));
  assert.ok(aor, "an Army of Renown heroic trait is read"); assert.equal(aor.scope, LC.AOR + "Grand Host");
  assert.ok(!its.some(i => /Spear|Old Scars/.test(i.source.name)));
  const r = LC.build(F.aos, "aos", {freq: F.freqAos, seed: 2, seedId: aor.id, aosList: AL});
  assert.equal(r.scope, LC.AOR + "Grand Host");
  assert.match(r.text, /^Testers\nArmy of Renown - Grand Host\nGeneral's Regiment/, "no battle formation and no lore lines");
  assert.ok(r.picks.some(p => p.enh === "Moonlit Charge"));
  assert.ok(r.used.every(it => !it.source.aor || it.source.aor === "Grand Host") && !r.used.some(it => /Thirst/.test(it.title)), "the faction's own formations don't apply in an Army of Renown");
  const m = LP.parse(F.aos, r.text, "aos"); assert.deepEqual(m.missed, []); assert.deepEqual(AL.check(m.found, F.aos).issues, []);
  // and a formation build never uses Army of Renown rules
  for (let seed = 1; seed <= 6; seed++) { const b = LC.build(F.aos, "aos", {freq: F.freqAos, seed, aosList: AL}); if (!b.scope.startsWith(LC.AOR)) assert.ok(!b.used.some(it => it.source.aor) && !b.picks.some(p => p.enh === "Moonlit Charge")); }
}

// ---- deep dive: one list per detachment / formation / Army of Renown whose own rules link to units, best first
{
  const d = LC.deepDive(F.aos, "aos", {freq: F.freqAos, aosList: AL});
  assert.deepEqual(d.map(r => r.scope).sort(), ["Army of Renown: Grand Host", "Night Riders", "Shield Line"], "a list for every formation and Army of Renown");
  assert.equal(d.find(r => r.scope === "Shield Line").own, 0, "Shield Line's rule names no unit or keyword, so its list comes from unit rules");
  assert.ok(d.find(r => r.scope === "Night Riders").own > 0);
  for (let i = 1; i < d.length; i++) assert.ok(d[i - 1].fun >= d[i].fun, "sorted by fun score");
  assert.equal(new Set(d.map(r => r.picks.map(p => p.unit.name + (p.enh ? "+" + p.enh : "")).sort().join("|"))).size, d.length, "no two lists with the same units and enhancements");
  for (const r of d) { assert.equal(r.fun, LC.funScore(r)); const m = LP.parse(F.aos, r.text, "aos"); assert.deepEqual(AL.check(m.found, F.aos).issues, []); }
  const d40 = LC.deepDive(F.forty, "40k", {freq: F.freq40});
  assert.deepEqual(d40.map(r => r.scope).sort(), ["Other Host", "Test Host"]);
  assert.equal(d40.find(r => r.scope === "Other Host").own, 0, "Other Host's rule links to nothing");
  assert.equal(d40[0].scope, "Test Host", "the detachment whose rules link up scores higher");
  assert.deepEqual(d40[0].issues, []);
  // fun score as stated: sum of (1 + uncommon) per interaction, plus 0.5 per kind
  const r = d40[0], kinds = new Set(r.used.map(i => i.kind)).size;
  assert.equal(r.fun, +(r.used.reduce((a, i) => a + 1 + i.niche, 0) + 0.5 * kinds).toFixed(2));
}
console.log("list_creator ok");
