// The coaching course (web/curriculum.js): every module's skills exist as practice for
// all four armies, twelve families per system, evidence states follow their stated rule,
// the quick check routes without grading, and the new families pin their numbers.
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const K = require("../../web/curriculum.js"), P = require("../../web/practice.js");
const d40 = require("../../web/missions_40k.json"), daos = require("../../web/missions_aos.json");
const ab = n => ({unit: {name: n, abilities: [{name: "Rule " + n, text: "At the start of the phase."}]}});
const armies = {
  Necrons: {game: "40k", ownName: "Necrons", deck: d40, setup: {ma: "Take and Hold", mb: "Take and Hold"}, own: ["C'tan Shard of the Nightbringer", "Immortals", "Canoptek Wraiths", "Skorpekh Destroyers", "Hexmark Destroyer"], enemy: ["Boyz"]},
  Orks: {game: "40k", ownName: "Orks", deck: d40, setup: {ma: "Take and Hold", mb: "Take and Hold"}, own: [{name: "Meganobz", leaders: ["Nazdreg"]}, "Boyz", "Gretchin"], enemy: ["Immortals"]},
  "Orruk Warclans": {game: "aos", ownName: "Orruk Warclans", deck: daos, battleplan: "Into the Fire", own: ["Kragnos, the End of Empires", "Gore-gruntas", "Ardboyz", "Weirdnob Shaman"], enemy: ["Blood Knights"]},
  "Soulblight Gravelords": {game: "aos", ownName: "Soulblight Gravelords", deck: daos, battleplan: "Into the Fire", own: ["Prince Vhordrai", "Blood Knights", "Deathrattle Skeletons", "Vampire Lord on Nightmare Steed"], enemy: ["Gore-gruntas"]}
};
const ctx = a => ({side: "A", ...a, own: a.own.map(x => typeof x === "string" ? {name: x} : x), enemy: a.enemy.map(name => ({name})), ownMatch: {found: [ab("A"), ab("B")]}});
const families = items => new Set(items.filter(q => !q.focus).map(q => q.skill + "|" + q.title));

test("twelve families per system, each with a changed fact and a source, for all four armies", () => {
  const per = {"40k": new Set(), aos: new Set()};
  for (const [name, a] of Object.entries(armies)) {
    const items = P.cases(ctx(a));
    for (const f of families(items)) per[a.game].add(f);
    for (const f of families(items)) {
      const [skill, title] = f.split("|");
      const pair = items.filter(q => q.skill === skill && q.title === title);
      assert.ok(pair.some(q => !q.variant) && pair.some(q => q.variant), name + " " + f + " has both positions");
      assert.ok(pair.every(q => q.source && q.cue && q.why), name + " " + f + " has a source, cue and explanation");
    }
    assert.ok(families(items).size >= (a.game === "aos" ? 12 : 10), name + " gets most of the course: " + families(items).size);
  }
  assert.ok(per["40k"].size >= 12, "40K families " + per["40k"].size);
  assert.ok(per.aos.size >= 12, "AoS families " + per.aos.size);
});

test("every module's skills are offered for every army of its system", () => {
  for (const a of Object.values(armies)) {
    const skills = new Set(P.cases(ctx(a)).map(q => q.skill));
    for (const m of K.COURSES[a.game]) for (const s of m.skills)
      if (!(s === "Resources" && a.ownName !== "Necrons")) assert.ok(skills.has(s), a.ownName + " lacks " + s + " for " + m.title);
    assert.equal(K.COURSES[a.game].length, 8);
    assert.deepEqual(new Set(K.COURSES[a.game].map(m => m.c)).size >= 6, true);
  }
  for (const m of [...K.COURSES["40k"], ...K.COURSES.aos]) if (m.pre) assert.ok([...K.COURSES["40k"], ...K.COURSES.aos].some(x => x.id === m.pre));
});

test("evidence states: introduced, practised, needs more, independent, table, rules changed", () => {
  const mod = K.COURSES["40k"][0]; // Scoring, Endgame
  const day = d => Date.UTC(2026, 11, d, 12);
  const row = (id, fam, ok, d, extra = {}) => ({id, family: fam, skill: "Scoring", source: "drill", ok, at: day(d), seen: "new", bundle: {date: "2026-12-11"}, ...extra});
  assert.equal(K.evidence(mod, []).state, "none");
  assert.equal(K.evidence(mod, [row("a", "f1", true, 1)]).state, "introduced");
  const three = [row("a", "f1", true, 1), row("b", "f2", true, 1), row("c", "f3", true, 1)];
  assert.equal(K.evidence(mod, three).state, "practised", "one date is not enough");
  const spread = [row("a", "f1", true, 1), row("b", "f2", true, 2), row("c", "f3", true, 2)];
  assert.equal(K.evidence(mod, spread).state, "independent");
  assert.equal(K.evidence(mod, [...spread, row("d", "f1", false, 3, {seen: "familiar"})]).state, "more", "a latest miss reopens it");
  assert.equal(K.evidence(mod, spread.map(r => ({...r, seen: "retry"}))).state, "practised", "retries are not first answers");
  assert.equal(K.evidence(mod, spread.map(r => ({...r, legacy: true}))).state, "practised", "older practice can't show independence");
  assert.equal(K.evidence(mod, spread, [{skill: "Scoring", done: {ok: true}}]).state, "table");
  assert.equal(K.evidence(mod, spread, [], {date: "2026-12-20"}).changed, true);
  assert.equal(K.evidence(mod, spread, [], {date: "2026-12-11"}).changed, false);
});

test("the quick check offers one first position per module and only routes", () => {
  const items = P.cases(ctx(armies["Orruk Warclans"]));
  const q = K.quickCheck("aos", items, []);
  assert.equal(q.length, 8, "the list-change module includes its swap drill");
  assert.ok(q.every(x => x.result === "open" && !items[x.index].variant));
  const first = items[q[0].index];
  const r = K.quickCheck("aos", items, [{id: first.id, source: "drill", ok: false, at: 1}]);
  assert.equal(r[0].result, "missed");
  assert.equal(K.pickFor(K.COURSES.aos[5], items, () => false) >= 0, true);
});

test("new family numbers", () => {
  const n = P.cases(ctx(armies.Orks)), a = P.cases(ctx(armies["Soulblight Gravelords"]));
  const get = (items, skill, v) => items.find(q => q.skill === skill && q.variant === v);
  // Battle-shock: Ld 7+ fails on 2-6 = 15/36; 5 VP x 0.417 = 2.08 > 2. Ld 6+: 10/36 -> 1.39 < 2.
  assert.match(get(n, "Battle-shock", 0).why, /15 of 36 rolls, 41\.7%.*2\.08 VP/);
  assert.equal(get(n, "Battle-shock", 0).answer, 0);
  assert.match(get(n, "Battle-shock", 1).why, /10 of 36 rolls, 27\.8%.*1\.39 VP/);
  assert.equal(get(n, "Battle-shock", 1).answer, 1);
  assert.equal(get(n, "Reserves", 0).answer, 0); assert.equal(get(n, "Reserves", 1).answer, 1);
  assert.equal(get(n, "Precision", 0).answer, 0); assert.equal(get(n, "Precision", 1).answer, 1);
  assert.equal(get(n, "Endgame", 0).answer, 0); assert.equal(get(n, "Endgame", 1).answer, 1);
  // Cast 7 into an unbinder: 21/36 cast, then unbound when their 2D6 beats yours.
  assert.match(get(a, "Magic", 0).why, /cast 58\.3%.*takes effect 44\.8%/);
  assert.equal(get(a, "Magic", 0).choices[get(a, "Magic", 0).answer], "About 1 in 2");
  assert.equal(get(a, "Magic", 1).choices[get(a, "Magic", 1).answer], "About 2 in 3");
  // Banish 8+ = 15/36 vs cast 7+ = 21/36; banish 6+ = 26/36.
  assert.equal(get(a, "Banish", 0).choices[get(a, "Banish", 0).answer], "Cast");
  assert.equal(get(a, "Banish", 1).choices[get(a, "Banish", 1).answer], "Banish");
  // 18" - 10" move = 8" left: 8+ = 41.7%. 22": 12+ = 2.8%.
  assert.match(get(a, "Deployment", 0).why, /8\+ on 2D6: 41\.7%/);
  assert.match(get(a, "Deployment", 1).why, /12\+ on 2D6: 2\.8%/);
  // Re-roll a 9: 27.8% x 4 = 1.11 > 1. A 10: 16.7% x 4 = 0.67 < 1.
  assert.equal(get(a, "Commands", 0).choices[get(a, "Commands", 0).answer], "Re-roll now");
  assert.equal(get(a, "Commands", 1).choices[get(a, "Commands", 1).answer], "Keep the point");
  assert.equal(get(a, "Movement", 0).answer, 1); assert.equal(get(a, "Movement", 1).answer, 0);
  // 3+/3+ rend 0 vs 4+/3+ rend 1: against 3+ save 0.148 vs 0.167; against 6+ save 0.370 vs 0.333.
  assert.match(get(a, "Damage", 0).why, /option one 0\.148 damage, option two 0\.167/);
  assert.equal(get(a, "Damage", 0).answer, 1);
  assert.match(get(a, "Damage", 1).why, /option one 0\.370 damage, option two 0\.333/);
  assert.equal(get(a, "Damage", 1).answer, 0);
});

test("83 · both courses let players compare two swaps, lose and repair a job under the cap", () => {
  const {JSDOM}=require("jsdom");
  for(const army of [armies.Orks, armies["Soulblight Gravelords"]]){
    const c=ctx(army), items=P.cases(c), mod=K.COURSES[c.game].find(m=>m.c==="construction");
    const first=items[K.pickFor(mod,items)];
    assert.equal(first.skill,"Construction");
    const dom=new JSDOM('<div></div>'), host=dom.window.document.querySelector("div");
    const q=s=>host.querySelector(s);
    const change=(key,value)=>{
      const select=q('[data-swap="'+key+'"]');
      select.value=String(value);
      select.dispatchEvent(new dom.window.Event("change",{bubbles:true}));
    };
    for(const v of [0,1]){
      P.render(host,c,"id:"+first.id);
      if(v)change("change",1);
      assert.match(host.textContent,/1930 of 2000/);
      assert.equal(q('[data-swap="change"]').options.length,2);
      change("lost",v);
      change("repair",0);
      if(!v)assert.match(q("[data-budget]").textContent,/10 points over/);
      change("repair",1-v);
      assert.match(q("[data-budget]").textContent,/5 points left/);
      q('button[type="submit"]').click();
      assert.match(q(".pip-feedback").textContent,/Score 2\/2.*1995.*5 points/);
    }
    dom.window.close();
  }
});
