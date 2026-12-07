// Mixed-profile targets (11th edition 05.02.01, 05.03, 05.04, 06.02): the exact group kernel in calc.js
// against a literal brute-force enumeration of every dice outcome, done the way the rules read.
const assert = require("assert");
const C = require("../../web/calc.js");

// Literal rules: every weapon's wound rolls use the Toughness in force (highest T among bodyguard models
// alive, else among all alive); all its save dice are rolled together, sorted, and applied from the lowest,
// each to the first alive model in allocation order; a die fails when it is a 1 or below the model's
// need (InSv, or Sv after AP); damage dice and Feel No Pain are enumerated. Returns E[wounds lost], P(destroyed).
function brute(weapons, models) {
  let eLost = 0, pDead = 0;
  const total = models.reduce((t, m) => t + m.W, 0);
  function dmgDist(d, fnp) { // pmf of damage after FNP
    const raw = C.dicePmf(d), out = [];
    raw.forEach((p, v) => { if (!p) return; if (!fnp) { out[v] = (out[v] || 0) + p; return; }
      const q = (7 - fnp) / 6; let c = 1; for (let k = 0; k <= v; k++) { out[v - k] = (out[v - k] || 0) + p * c * Math.pow(q, k) * Math.pow(1 - q, v - k); c = c * (v - k) / (k + 1); } });
    return out;
  }
  function weapon(i, left, p) {
    if (i === weapons.length) { const lost = total - left.reduce((a, b) => a + b, 0); eLost += p * lost; if (left.every(x => x === 0)) pDead += p; return; }
    const w = weapons[i];
    const alive = models.map((m, j) => left[j] > 0 ? m : null).filter(Boolean);
    if (!alive.length) return weapon(weapons.length, left, p);
    const bg = alive.filter(m => m.bodyguard !== false), T = Math.max(...(bg.length ? bg : alive).map(m => m.T));
    const need = C.woundTarget40k(w.S, T);
    // number of wounds: Binomial(A, P(wound))
    const pw = (7 - need) / 6;
    for (let k = 0; k <= w.A; k++) {
      let c = 1; for (let j = 0; j < k; j++) c = c * (w.A - j) / (j + 1);
      const pk = c * Math.pow(pw, k) * Math.pow(1 - pw, w.A - k);
      if (pk < 1e-15) continue;
      saves(i, left, p * pk, k, []);
    }
  }
  function saves(i, left, p, k, dice) {
    if (dice.length < k) { for (let f = 1; f <= 6; f++) { if (dice.length && f < dice[dice.length - 1]) continue; // sorted multiset
        const d2 = [...dice, f]; saves(i, left, p, k, d2); } return; }
    // probability of this sorted multiset
    let cnt = {}; dice.forEach(f => cnt[f] = (cnt[f] || 0) + 1);
    let mult = 1, n = 0; for (const f in cnt) { for (let j = 1; j <= cnt[f]; j++) { n++; mult = mult * n / j; } }
    apply(i, left.slice(), p * mult * Math.pow(1 / 6, k), dice, 0);
  }
  function apply(i, left, p, dice, j) {
    const cur = left.findIndex(x => x > 0);
    if (j === dice.length || cur < 0) return weapon(i + 1, left, p);
    const m = models[cur], w = weapons[i];
    let nd = m.save + w.AP; if (m.invuln) nd = Math.min(nd, m.invuln); nd = Math.max(2, nd);
    if (dice[j] >= nd) return apply(i, left, p, dice, j + 1);
    dmgDist(w.D, m.fnp).forEach((q, d) => { if (!q) return; const l2 = left.slice(); l2[cur] = Math.max(0, l2[cur] - d); apply(i, l2, p * q, dice, j + 1); });
  }
  weapon(0, models.map(m => m.W), 1);
  return {eLost, pDead};
}
const torrent = (A, S, AP, D) => ({spec: {A, S, AP, D}, parsed: C.parseWeapon({name: "t", A: String(A), skill: "N/A", S: String(S), AP: String(-AP), D: String(D), abilities: "Torrent"}, "40k")});
const pm = (W, T, save, invuln, extra = {}) => ({W, T, save, invuln, fnp: null, dr: 0, halve: false, character: false, bodyguard: true, label: "m", group: W + "/" + save + "/" + invuln, ...extra});
function check(name, weapons, models) {
  const target = {name, toughness: Math.max(...models.map(m => m.T)), save: models[0].save, invuln: models[0].invuln, wounds: models[0].W, models: models.length,
    modelWounds: models.map(m => m.W), perModel: models, def: {}, keywords: [], fnp: null, dr: 0, halve: false};
  const r = C.resolve(weapons.map(w => ({weapon: w.parsed, firers: 1})), target, "40k", {}, {fixedOrder: true});
  const b = brute(weapons.map(w => w.spec), models);
  assert(Math.abs(r.expectedDamage - b.eLost) < 1e-9, `${name}: expected damage ${r.expectedDamage} vs brute force ${b.eLost}`);
  assert(Math.abs(r.pDestroy - b.pDead) < 1e-9, `${name}: P(destroyed) ${r.pDestroy} vs brute force ${b.pDead}`);
  return r;
}
// two groups, different saves: lowest dice go to the 3+ models first, the rest to the 5+ model
check("saves 3+ then 5+", [torrent(4, 4, 0, 1)], [pm(1, 4, 3, null), pm(1, 4, 3, null), pm(1, 4, 5, null, {group: "x"})]);
// invulnerable save on the second group, AP 2, damage 2 against W2 and W3 models
check("invuln group", [torrent(4, 5, 2, 2)], [pm(2, 4, 3, null), pm(3, 4, 4, 4, {group: "y"})]);
// random damage, Feel No Pain on one group only
check("D3 and FNP", [torrent(3, 4, 1, "D3")], [pm(2, 4, 4, null), pm(2, 4, 3, 5, {fnp: 5, group: "z"})]);
// attached unit: bodyguard T4, leader T5; the second weapon wounds on the leader's T5 only once the bodyguard is gone
const att = check("Toughness changes between weapons", [torrent(3, 5, 1, 2), torrent(3, 5, 1, 2)],
  [pm(2, 4, 3, null), pm(2, 5, 2, 4, {character: true, bodyguard: false, group: "C"})]);
assert(att.steps.every(s => s.mixed), "mixed steps are marked");

// parseTarget builds allocation groups; resolve picks the defender's order with the least expected damage
const unit = {name: "Mixed squad", keywords: ["INFANTRY"], composition: ["4 Troopers", "1 Veteran"],
  models: [{name: "Trooper", M: "6\"", T: "4", Sv: "4+", W: "1", OC: "1"}, {name: "Veteran", M: "6\"", T: "4", Sv: "2+", inv_sv: "4", W: "2", OC: "1"}],
  abilities: [{name: "Feel No Pain 6+", type: "Core", text: ""}]};
const t = C.parseTarget(unit, "40k", {models: 5});
assert.equal(t.mixedDefense, false); assert(t.perModel && t.perModel.length === 5, "per-model profile");
assert.deepEqual(t.perModel.map(p => p.save), [4, 4, 4, 4, 2]);
assert.equal(t.fnp, 6);
const w = torrent(6, 4, 1, 1).parsed;
const r = C.resolve([{weapon: w, firers: 1}], t, "40k");
const alt = C.resolve([{weapon: w, firers: 1}], {...t, perModel: [t.perModel[4], ...t.perModel.slice(0, 4)], modelWounds: [2, 1, 1, 1, 1]}, "40k", {}, {fixedOrder: true});
const asListed = C.resolve([{weapon: w, firers: 1}], t, "40k", {}, {fixedOrder: true});
assert(Math.abs(r.expectedDamage - Math.min(alt.expectedDamage, asListed.expectedDamage)) < 1e-12, "defender's best order");
assert(/least expected damage, of 2/.test(r.allocation.chosen), r.allocation.chosen);
// attachedTarget: leaders become their own CHARACTER groups after the bodyguard
const lead = C.parseTarget({name: "Captain", keywords: ["INFANTRY", "CHARACTER"], models: [{name: "Captain", T: "4", Sv: "2+", inv_sv: "4", W: "5"}], abilities: []}, "40k", {models: 1});
const A = C.attachedTarget(t, [lead]);
assert.equal(A.models, 6); assert(A.perModel[5].character && A.perModel[5].bodyguard === false);
// toDestroy with mixed profiles runs the same kernel (no Wald shortcut)
const td = C.toDestroy(w, t, "40k", {}, {per: "attack"});
assert.equal(td.status, "exact"); assert.equal(td.effectiveWounds, null); assert(td.expected > 5);

// datasheet defensive abilities: conditional effects are listed, unconditional ones applied
const D = C.parseDefence({name: "X", abilities: [
  {name: "Aegis", type: "Faction", text: "Friendly Adeptus Custodes units with this ability have Feel No Pain 5+ against mortal wounds."},
  {name: "Shield", type: "Datasheet", text: "Each time a ranged attack targets this model, if this model has the Benefit of Cover against that attack, subtract 1 from the Damage characteristic of that attack."},
  {name: "Hard", type: "Datasheet", text: "Each time a ranged attack targets this unit, worsen the Armour Penetration characteristic of that attack by 1."},
  {name: "Gauntlet", type: "Wargear", text: "Models in the bearer’s unit have the Feel No Pain 6+ ability."}]});
assert.equal(D.fnp, null); assert.equal(D.fnpMortal, 5); assert.equal(D.dr, 0); assert.equal(D.def.apWorseRanged, 1); assert.equal(D.def.apWorseMelee, 0);
assert(D.notModelled.some(x => /Shield/.test(x)) && D.notModelled.some(x => /Gauntlet/.test(x)));
const led = {name: "Farseer", keywords: ["CHARACTER", "PSYKER", "FARSEER"], abilities: []};
const ward = {name: "Guardians", abilities: [{name: "Fate", type: "Datasheet", text: "While a Farseer model is leading this unit, each time an attack targets this unit, subtract 1 from the Wound roll."}]};
assert.equal(C.parseDefence(ward).def.wound, 0, "not led: no effect");
assert.equal(C.parseDefence(ward, {leaders: [led]}).def.wound, -1, "led by a Farseer");
console.log("calc_groups: ok");

// composition matching: plural words, profiles naming several models, OTHER MODELS, "One of the following"
{
  const M = (name, W, Sv) => ({name, M: "6\"", T: "3", Sv, W, OC: "1"});
  const alloc = (u, n) => C.modelAllocation(u, "40k", n);
  let r = alloc({composition: ["1 Cadian Commander", "4 Cadian Veteran Guardsmen"], models: [M("CADIAN COMMANDER", "3", "5+"), M("CADIAN VETERAN GUARDSMAN", "1", "5+")]}, 5);
  assert.equal(r.issue, null); assert.deepEqual(r.profiles.map(p => p.W), ["1", "1", "1", "1", "3"]);
  r = alloc({composition: ["1 Servitor Underseer", "2 Gun Servitors", "6 Combat Servitors"], models: [M("Servitor Underseer", "2", "4+"), M("Combat Servitors and Gun Servitors", "1", "4+")]}, 9);
  assert.equal(r.issue, null); assert.equal(r.profiles.filter(p => p.W === "1").length, 8);
  r = alloc({composition: ["1 Rogue Trader", "1 Death Cult Assassin", "1 Lectro-Maester"], models: [M("ROGUE TRADER", "4", "4+"), M("OTHER MODELS", "2", "4+")]}, 3);
  assert.equal(r.issue, null); assert.deepEqual(r.profiles.map(p => p.W), ["2", "2", "4"]);
  r = alloc({composition: ["One of the following:", "1 Grenadier Sergeant and 9 Grenadiers", "1 Grenadier Sergeant, 7 Grenadiers and 1 Heavy Weapons Team"], models: [M("GRENADIER", "1", "4+"), M("HEAVY WEAPONS TEAM", "2", "4+")]}, 10);
  assert.equal(r.issue, null); assert.ok(r.profiles.every(p => p.W === "1"), "only the first option has 10 models");
  r = alloc({composition: ["1 Kroot Kill-broker", "9 Kroot Farstalkers", "2 Kroot Hounds"], models: [M("FARSTALKERS & KILL-BROKER", "1", "6+"), {...M("KROOT HOUNDS", "1", "6+"), T: "4"}]}, 12);
  assert.equal(r.issue, null); assert.equal(r.profiles.filter(p => p.T === "4").length, 2);
  // a genuinely ambiguous range stays flagged
  r = alloc({composition: ["0-1 Exarch", "5-10 Spectres"], models: [M("SPECTRE", "1", "3+"), M("EXARCH", "2", "3+")]}, 10);
  assert.ok(/ambiguous/.test(r.issue));
}
// Lethal Hits is a choice (24.23): with Devastating Wounds and Anti-VEHICLE 4+, rolling to wound turns a
// critical hit into mortal wounds half the time (3/6), against 1/6 for an auto-wound that must pass a 2+ save
{
  const ld = C.parseWeapon({name: "ld", A: "1", skill: "4", S: "3", AP: "0", D: "1", type: "Ranged", abilities: "Lethal Hits, Devastating Wounds, Anti-Vehicle 4+"}, "40k");
  const tgt = {name: "Knight", toughness: 12, save: 2, invuln: null, wounds: 30, models: 1, modelWounds: [30], def: {}, keywords: ["VEHICLE"]};
  const r = C.resolve([{weapon: ld, firers: 6}], tgt, "40k");
  // per attack: hits on 4/5 (2/6) wound only as critical 4+ (3/6, mortal); critical hit (1/6) rolled: 3/6 mortal
  assert(Math.abs(r.expectedDamage - 6 * (2 / 6 * 3 / 6 + 1 / 6 * 3 / 6)) < 1e-12, "rolled: " + r.expectedDamage);
  assert.ok(r.steps[0].probs.applied.some(x => /Lethal Hits not used/.test(x)));
  // without the Anti keyword the auto-wound is as good or better, so Lethal Hits is used
  const r2 = C.resolve([{weapon: ld, firers: 6}], {...tgt, keywords: []}, "40k");
  assert(Math.abs(r2.expectedDamage - 6 * (2 / 6 * 1 / 6 + 1 / 6 * 1 / 6)) < 1e-12, "auto: " + r2.expectedDamage);
  assert.ok(!r2.steps[0].probs.applied.some(x => /Lethal Hits not used/.test(x)));
}
// weapon abilities the kernel does not model are named
assert.deepEqual(C.notModelled({notes: "conversion, sustained hits d3, Hazardous, One Shot"}), ["conversion"]);
console.log("calc_groups extras: ok");
