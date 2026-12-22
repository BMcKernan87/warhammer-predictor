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
// ---- themes from the background the rules name: keywords, named characters, Armies of Renown
{
  const RN = require("../../web/aos_renown.js");
  assert.deepEqual(LC.loreKeywords(F.forty, "40k"), ["WILD HUNT"], "unit types, wargear and the faction keyword are not themes");
  const ts = LC.themes(F.forty, "40k");
  assert.deepEqual(ts.map(t => t.id), ["kw:WILD HUNT", "ch:Grand Herald"], "keyword themes before named characters");
  const ch = ts[1];
  assert.equal(ch.lead, "Grand Herald");
  assert.deepEqual(ch.core.slice().sort(), ["Grand Herald", "Hunter Pack", "Iron Sentinels"], "the units its rules name and its keyword's units");
  for (const t of ts) for (let seed = 1; seed <= 4; seed++) {
    const r = LC.build(F.forty, "40k", {freq: F.freq40, theme: t, seed});
    assert.ok(r.ok && r.theme.id === t.id);
    assert.deepEqual(r.issues, []);
    if (t.lead) assert.equal(r.picks[0].unit.name, t.lead, "the named character is placed first");
    if (t.lead) assert.equal(r.general, t.lead, "a named character's force is led by them");
    const core = r.picks.filter(p => t.core.includes(p.unit.name)).reduce((a, p) => a + p.pts + (p.enhCost || 0), 0);
    assert.equal(r.themeShare, +(core / r.total).toFixed(2));
    assert.ok(r.picks.filter(p => t.core.includes(p.unit.name)).length >= 2, "the theme's own units are in the list");
    assert.equal(LC.funScore(r), LC.funScore({...r, used: r.used.filter(it => it.kind !== "theme")}), "a theme doesn't add to the fun score");
  }
  const strict = LC.build(F.forty, "40k", {freq: F.freq40, theme: ts[0], themeStrict: true, friendly: false, seed: 1});
  assert.ok(strict.picks.every(p => ts[0].core.includes(p.unit.name)), "strict: theme units only");
  // a unit with another background keyword never fills a theme
  const two = {...F.forty, units: [...F.forty.units, {...F.forty.units[6], name: "Moon Cult", keywords: ["Infantry", "Moon Cult", "Testers"]}, {...F.forty.units[6], name: "Moon Cult Elders", keywords: ["Infantry", "Moon Cult", "Testers"]}]};
  for (let seed = 1; seed <= 4; seed++) assert.ok(!LC.build(two, "40k", {freq: F.freq40, theme: LC.themes(two, "40k").find(t => t.id === "kw:WILD HUNT"), seed}).picks.some(p => /Moon Cult/.test(p.unit.name)));
  // AoS: an Army of Renown theme with roster data uses its scope and roster, and comes first
  const ta = LC.themes(F.aos, "aos", {renown: F.renown, renownLib: RN});
  assert.deepEqual(ta.map(t => t.id), ["aor:Grand Host", "kw:VAMPIRE"]);
  const ra = LC.build(F.aos, "aos", {freq: F.freqAos, theme: ta[0], seed: 2, aosList: AL, renown: F.renown, renownLib: RN});
  assert.equal(ra.scope, LC.AOR + "Grand Host"); assert.equal(ra.roster, "Grand Host"); assert.equal(ra.themeShare, 1);
  const rv = LC.build(F.aos, "aos", {freq: F.freqAos, theme: ta[1], seed: 2, aosList: AL});
  assert.ok(rv.ok && !rv.scope.startsWith(LC.AOR), "a keyword theme keeps to the faction's own formations");
  assert.ok(rv.picks.some(p => p.unit.name === "Blood Lord"));
  // a list per theme, most on-theme first, each at least half theme units
  const d = LC.themeDive(F.aos, "aos", {freq: F.freqAos, aosList: AL, renown: F.renown, renownLib: RN});
  assert.ok(d.length >= 1 && d.every(r => r.themeShare >= 0.5));
  for (let i = 1; i < d.length; i++) assert.ok(d[i - 1].themeShare >= d[i].themeShare);
}
// ---- the tool's own picks for an unset interaction type or theme
{
  const its = LC.interactions(F.forty, "40k", {freq: F.freq40}), ts = LC.themes(F.forty, "40k");
  const kinds = new Set(), picked = new Set();
  for (let seed = 1; seed <= 30; seed++) {
    const c = LC.choose(its, ts, {seed, kind: "", theme: "auto", friendly: true, game: "40k"});
    assert.ok(c.auto.kind && c.auto.theme && ts.includes(c.theme));
    assert.ok(its.some(it => it.kind === c.kind && !it.feelbad.length && it.units.some(n => c.theme.core.includes(n))), "a type with a usable interaction in the theme");
    kinds.add(c.kind); picked.add(c.theme.id);
    assert.deepEqual(LC.choose(its, ts, {seed, kind: "", theme: "auto", friendly: true}).kind, c.kind, "same seed, same pick");
  }
  assert.ok(picked.size === ts.length, "every theme gets picked over the seeds");
  assert.ok(kinds.size >= 2, "more than one type gets picked");
  const set = LC.choose(its, ts, {seed: 3, kind: "crit", theme: "ch:Grand Herald"});
  assert.deepEqual([set.kind, set.theme.id, set.auto.kind, set.auto.theme], ["crit", "ch:Grand Herald", false, false], "what the user set is kept");
  assert.equal(LC.choose(its, ts, {seed: 3, kind: "", theme: ""}).theme, null, "rules mode: no theme");
  assert.ok(!["leader"].includes(LC.choose(LC.interactions(F.aos, "aos", {freq: F.freqAos}), [], {seed: 1, kind: "", theme: "", game: "aos"}).kind), "no Leader gifts in AoS");
}
// ---- AoS: spare points go to reinforcing units (double size, double cost), never heroes or 1-model units
{
  const RN = require("../../web/aos_renown.js");
  const base = {freq: F.freqAos, seed: 2, aosList: AL, renown: F.renown, renownLib: RN, scope: LC.AOR + "Grand Host"};
  const off = LC.build(F.aos, "aos", {...base, reinforce: false}), on = LC.build(F.aos, "aos", base);
  assert.ok(off.ok && on.ok);
  assert.ok(!off.picks.some(p => p.reinforced));
  const rf = on.picks.filter(p => p.reinforced);
  assert.ok(rf.length >= 1, "the Grand Host roster runs out of units, so it reinforces");
  assert.ok(on.total > off.total && on.total <= 2000);
  for (const p of rf) {
    const size = +p.unit.stats.UnitSize, cost = +p.unit.stats.Cost;
    assert.ok(size > 1 && !p.unit.keywords.includes("HERO"));
    assert.equal(p.models, size * 2); assert.equal(p.pts, cost * 2);
  }
  assert.match(on.text, /• 20 Grave Archers \(200\)\n  ◦ Reinforced|• 10 Night Knights \(400\)\n  ◦ Reinforced/);
  const m = LP.parse(F.aos, on.text, "aos");
  assert.deepEqual(m.found.map(e => [e.unit.name, e.models, !!e.reinforced]), on.picks.map(p => [p.unit.name, p.models, !!p.reinforced]), "read back with the same sizes");
  assert.deepEqual(AL.check(m.found, F.aos).issues, [], "reinforcements pass the list check");
  assert.deepEqual(on.issues, []);
}
// ---- AoS: a Regiment of Renown, asked for by name or left to the tool; one per army, never in an Army of Renown that bars it
{
  const RN = require("../../web/aos_renown.js");
  const base = {freq: F.freqAos, seed: 2, aosList: AL, renown: F.renown, renownLib: RN};
  assert.deepEqual(LC.regimentsOfRenown(F.aos).map(u => u.name), ["Wandering Band"]);
  const r = LC.build(F.aos, "aos", {...base, ror: "Wandering Band", scope: "Night Riders"});
  assert.ok(r.ok && r.ror && r.ror.name === "Wandering Band" && r.ror.pts === 150);
  assert.ok(r.total <= 2000 && r.picks.some(p => p.ror && p.pts === 150));
  assert.match(r.text, /Regiment of Renown\n• 5 Wandering Band \(150\)|Regiment of Renown\n• Wandering Band \(150\)/);
  const m = LP.parse(F.aos, r.text, "aos"), e = m.found.find(x => x.unit.name === "Wandering Band");
  assert.ok(e && e.regiment === "ror", "read back as the Regiment of Renown");
  assert.deepEqual(AL.check(m.found, F.aos).issues, [], "passes the list check");
  assert.ok(!r.picks.some(p => p.ror && (p.reinforced || p.reg || p.warlord)), "not reinforced, in no regiment, not the general");
  const auto = LC.build(F.aos, "aos", {...base, ror: "auto", scope: "Night Riders"});
  assert.equal(auto.ror && auto.ror.name, "Wandering Band");
  const none = LC.build(F.aos, "aos", {...base, scope: "Night Riders"});
  assert.ok(none.ok && !none.ror && !/Regiment of Renown/.test(none.text), "none unless asked");
  const barred = LC.build(F.aos, "aos", {...base, ror: "auto", scope: LC.AOR + "Grand Host"});
  assert.ok(barred.ok && !barred.ror && /can't include a Regiment of Renown/.test(barred.rorNote));
  const dive = LC.rorDive(F.aos, "aos", base);
  assert.deepEqual(dive.map(x => x.ror.name), ["Wandering Band"]);
  assert.ok(!dive[0].scope.endsWith("Grand Host"), "the gallery skips Armies of Renown that bar it");
  assert.equal(LC.build(F.aos, "aos", {...base, ror: "auto", points: 250}).ror, null, "only regiments that fit in half the points");
  // list check: one per army; a unit in one can't be the general
  const two = LP.parse(F.aos, "General's Regiment\n• Blood Lord (General)\n• 10 Grave Archers (100)\nRegiment of Renown\n• Wandering Band (150)\n• Wandering Band (150)", "aos");
  assert.ok(AL.check(two.found, F.aos).issues.some(x => /2 Regiments of Renown/.test(x)));
}
console.log("list_creator ok");
