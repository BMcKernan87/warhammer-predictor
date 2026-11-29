/* Unit review: how well each unit in a list does the job it is there for.
 * Every unit is scored against battlefield roles (hammer, anvil, screen, ...). Each role score is the
 * unit's percentile among ALL of its faction's datasheets on measures computed from the official profiles
 * (dice maths with the exact kernel), blended with the synergy it actually gets in this list. Pip (Claude)
 * then decides which role the unit is playing in this list, judges it, and names better options.
 * Depends on index.html globals ($, esc, pct, norm, GAME, MATCH, RS, state, rulesFor, leadersOf, enhAbility,
 * frameworkText, kteBrief, PIP_PERSONA, pipSay, rosterSummary), app2.js (C, DBP) and ground.js. */
"use strict";
const UR_ROLES = {
  hammer: {label: "Hammer", job: "The damage dealer that removes the enemy's important units, usually up close.", measure: "share of a reference unit destroyed per 100 points, and in total"},
  ranged: {label: "Ranged threat", job: "Deals damage from range (24\"+ in 40K, 12\"+ in Age of Sigmar) while staying safe.", measure: "long-range damage per 100 points, and in total"},
  anvil: {label: "Anvil", job: "A durable unit that holds ground or an objective and soaks attacks while the hammer works.", measure: "standard volleys needed to destroy it, in total and per 100 points"},
  screen: {label: "Screen", job: "Cheap bodies spread out to block deep strikes, scout moves and charges, protecting better units.", measure: "models per 100 points and low cost"},
  skirmisher: {label: "Skirmisher / action unit", job: "A cheap, mobile unit that scores secondaries, does actions and takes far objectives.", measure: "low cost and mobility (Move, Deep Strike, Scouts, Infiltrators, Fly, Lone Operative, Stealth)"},
  holder: {label: "Objective holder", job: "Wins the Objective Control count on a contested objective and stays alive there.", measure: "Objective Control per 100 points and durability"},
  support: {label: "Support / force multiplier", job: "Makes other units better: leader abilities, auras, buffs, healing.", measure: "rules that affect other units, and whether it can lead"},
  transport: {label: "Transport / delivery", job: "Carries a damage or scoring unit safely across the board, then blocks or takes hits.", measure: "transport capacity, durability and Move"},
  harasser: {label: "Harasser", job: "Arrives fast or from reserve to threaten the backfield and force the opponent to screen.", measure: "mobility and damage per 100 points"},
};
const UR_SOURCES = [
  {title: "Goonhammer: Assessing army lists, part 2: real battlefield roles", url: "https://goonhammer.com/assessing-army-lists-part-2-real-battlefield-roles"},
  {title: "Bell of Lost Souls: understanding trades, baits and bricks", url: "https://www.belloflostsouls.net/2025/12/warhammer-40k-tactics-understanding-trades-baits-bricks.html"},
];
const UR = {cache: {}, pip: {}, roleSel: {}};

// ---------- reference targets and incoming attacks (real datasheets) ----------
const UR_REF = {
  "40k": [["Astra Militarum", "Cadian Shock Troops", 10], ["Space Marines", "Intercessor Squad", 5], ["Space Marines", "Terminator Squad", 5], ["Space Marines", "Predator Destructor", 1], ["Space Marines", "Land Raider", 1]],
  "aos": [["Gloomspite Gitz", "Moonclan Stabbas", 20], ["Stormcast Eternals", "Liberators", 5], ["Stormcast Eternals", "Annihilators", 3], ["Stormcast Eternals", "Stormdrake Guard", 2]],
};
const UR_INCOMING = {
  "40k": [{label: "anti-infantry volley (20 attacks, 3+ to hit, S5 AP-1 D1)", w: {name: "Anti-infantry volley", type: "Ranged", A: "20", skill: "3", S: "5", AP: "-1", D: "1", abilities: ""}},
          {label: "anti-tank volley (4 attacks, 3+ to hit, S12 AP-3 D6+1)", w: {name: "Anti-tank volley", type: "Ranged", A: "4", skill: "3", S: "12", AP: "-3", D: "D6+1", abilities: ""}}],
  "aos": [{label: "anti-infantry volley (15 attacks, 3+/3+, Rend 1, D1)", w: {name: "Anti-infantry volley", type: "MELEE", A: "15", hit: "3+", wound: "3+", rend: "-1", D: "1", abilities: ""}},
          {label: "anti-monster volley (4 attacks, 3+/2+, Rend 2, D3)", w: {name: "Anti-monster volley", type: "MELEE", A: "4", hit: "3+", wound: "2+", rend: "-2", D: "3", abilities: ""}}],
};
async function urTargets() {
  const k = "ref-" + GAME; if (UR.cache[k]) return UR.cache[k];
  const out = [];
  for (const [f, name, n] of UR_REF[GAME]) { const r = await rulesFor(f); const u = r && r.units.find(x => x.name === name); if (u) out.push({label: `${name} (${n})`, unit: u, models: n, pts: urPoints(u, n)}); }
  return (UR.cache[k] = out);
}

// ---------- profile helpers ----------
const urNum = v => parseInt(String(v || "").replace(/[^\d]/g, "")) || 0;
function urPoints(u, n, entry) {
  if (entry && entry.pts) return +entry.pts;
  if (GAME === "aos") return urNum(u.stats && u.stats.Cost) * (entry && entry.reinforced ? 2 : 1) || 0;
  const ps = (u.points || []).filter(p => /model/i.test(p.models));
  const hit = ps.find(p => urNum(p.models) === n) || ps.find(p => urNum(p.models) >= n) || ps[ps.length - 1];
  return hit ? urNum(hit.cost) : 0;
}
function urDefaultModels(u) {
  if (GAME === "aos") return urNum(u.stats && u.stats.UnitSize) || 1;
  const ps = (u.points || []).filter(p => /model/i.test(p.models)); return ps.length ? urNum(ps[0].models) || 1 : 1;
}
function urWounds(u) { return GAME === "aos" ? urNum(u.stats && u.stats.Health) || 1 : Math.max(...(u.models || [{W: 1}]).map(m => urNum(m.W) || 1)); }
function urOC(u) { return GAME === "aos" ? urNum(u.stats && u.stats.Control) : urNum((u.models || [{}])[0].OC); }
function urMove(u) { return GAME === "aos" ? urNum(u.stats && u.stats.Move) : urNum((u.models || [{}])[0].M); }
const urRoleKeys = () => Object.keys(UR_ROLES).filter(k => !(GAME === "aos" && k === "transport"));
const urIsMelee = w => /melee/i.test(w.type || "") || /^melee$/i.test(w.range || "");
const urRange = w => urNum(w.range);
function urMobility(u) {
  const ab = (u.abilities || []).map(a => (a.name || "") + " " + (a.text || "")).join(" ");
  const kw = (u.keywords || []).map(k => k.toUpperCase());
  const f = {deep: /deep strike/i.test(ab) || /set up .{0,60}anywhere on the battlefield more than 9/i.test(ab), scouts: /\bscouts\b/i.test(ab), infil: /infiltrators/i.test(ab),
             fly: kw.includes("FLY"), lone: /lone operative/i.test(ab), stealth: /\bstealth\b/i.test(ab)};
  const score = urMove(u) + (f.deep ? 6 : 0) + (f.scouts ? 4 : 0) + (f.infil ? 4 : 0) + (f.fly ? 3 : 0) + (f.lone ? 3 : 0) + (f.stealth ? 2 : 0);
  return {score, f};
}
function urCapacity(u) { const t = String(u.transport || ""); if (!t) return 0; const m = t.match(/capacity of (\d+)|transport (?:up to )?(\d+)/i); return m ? +(m[1] || m[2]) : 0; }
function urSupport(u) {
  const ab = (u.abilities || []).filter(a => a.type !== "Faction" && a.type !== "Core");
  const t = a => String(a.text || "");
  const buffs = ab.filter(a => /friendly [^.]*?units?['’]? (attacks|have|gain|can|models|is|are)|(select|each|one|other) friendly|this model['’]?s unit|bearer['’]?s unit|while this model is leading|unit (it is )?leading/i.test(t(a)) && !/^while (this model|each model in this unit) is within \d+"? of a friendly[^.]*?, (this model|this unit) has/i.test(t(a).trim()));
  const debuffs = ab.filter(a => !buffs.includes(a) && /enemy unit[^.]*?(subtract|-1|worsen|battle-shock|busted|cannot|halve)/i.test(t(a)));
  return {score: buffs.length * 10 + debuffs.length * 5 + ((u.leads || []).length ? 10 : 0), names: [...buffs.map(a => a.name), ...debuffs.map(a => a.name + " (debuff)")]};
}
// weapons the unit actually carries: from the list's wargear lines when given, otherwise the datasheet loadout
function urWeaponFor(ws, name) { // exact base name first, then the closest containing match
  const nm = norm(name); if (!nm) return null;
  const base = w => norm(String(w.name).split(/\s+[–-]\s+/)[0]);
  const exact = ws.filter(w => base(w) === nm || norm(w.name) === nm);
  if (exact.length) return exact;
  const near = ws.filter(w => base(w) && (nm.includes(base(w)) || base(w).includes(nm))).sort((a, b) => Math.abs(base(a).length - nm.length) - Math.abs(base(b).length - nm.length));
  return near.length ? near.filter(w => base(w) === base(near[0])) : null;
}
function urLoadout(u, n, entry) {
  const ws = u.weapons || [], counts = new Map();
  if (GAME === "aos") { ws.forEach(w => counts.set(w.name, n)); return counts; } // AoS profiles are per model
  const add = (list, c, max) => (list || []).forEach(w => counts.set(w.name, max ? Math.max(counts.get(w.name) || 0, c) : (counts.get(w.name) || 0) + c));
  for (const g of (entry && entry.wargear) || []) { const m = String(g).match(/^\s*(\d+)\s*x?\s+(.+)$/i); add(urWeaponFor(ws, m ? m[2] : g), m ? +m[1] : 1); }
  if (!counts.size) {
    const comp = (u.composition || []).map(c => { const m = String(c).match(/(\d+)(?:\s*-\s*(\d+))?\s+(.+?)\s+models?/i); return m ? {lo: +m[1], hi: +(m[2] || m[1]), name: norm(m[3])} : null; }).filter(Boolean);
    const countFor = subj => {
      if (/\b(this|every|each) model\b/i.test(subj) || !comp.length) return /\bthis model\b/i.test(subj) ? 1 : n;
      const sn = norm(subj.replace(/^(every|each|the|all)\s+/i, "")).replace(/s$/, "");
      const e = comp.find(c => c.name === sn || c.name.replace(/s$/, "") === sn || c.name.includes(sn) || sn.includes(c.name)); if (!e) return n;
      if (comp.length === 1) return n;
      const main = comp.reduce((a, b) => b.hi > a.hi ? b : a);
      if (e !== main) return e.lo;
      return Math.max(0, n - comp.filter(c => c !== e).reduce((t, c) => t + c.lo, 0));
    };
    for (const seg of String(u.loadout || "").split(/\n|(?<=\.)\s+(?=[A-Z])/)) {
      const mm = seg.match(/^(.*?)\s+(?:is|are)\s+equipped with:?\s*(.*)$/i); if (!mm) continue;
      const mult = countFor(mm[1]);
      for (const item of mm[2].split(/;|,/)) { const im = item.trim().replace(/\.$/, "").match(/^(\d+)?\s*(.+)$/); if (im) add(urWeaponFor(ws, im[2]), (+im[1] || 1) * mult, false); }
    }
  }
  if (!counts.size) ws.forEach(w => counts.set(w.name, n));
  return counts;
}
// expected share of a target destroyed by one weapon group (variants such as "– strike"/"– sweep": best profile)
function urDamage(u, counts, tgt, melee, minRange = 0) {
  const groups = new Map();
  for (const w of u.weapons || []) {
    if (urIsMelee(w) !== melee) continue;
    if (!melee && minRange && urRange(w) < minRange) continue;
    if (!melee && /pistol|close-quarters/i.test(w.abilities || "") && (u.weapons || []).some(x => !urIsMelee(x) && !/pistol|close-quarters/i.test(x.abilities || ""))) continue;
    const c = counts.get(w.name) || 0; if (!c) continue;
    const pw = C.parseWeapon(w, GAME); if (GAME !== "aos" && isNaN(pw.strength)) continue;
    const base = String(w.name).split(/\s+[–-]\s+/)[0];
    (groups.get(base) || groups.set(base, []).get(base)).push({weapon: pw, firers: c});
  }
  const target = C.parseTarget(tgt.unit, GAME, {models: tgt.models, leaders: tgt.leaders || []});
  target.wounds = urWounds(tgt.unit);
  const total = target.wounds * tgt.models;
  let dmg = 0;
  for (const opts of groups.values()) {
    let best = 0; for (const v of opts) { try { best = Math.max(best, C.resolve([v], target, GAME, {}, {}).expectedDamage); } catch (e) {} }
    dmg += best;
  }
  return Math.min(1, dmg / total);
}
function urDurability(u, n, leaders) {
  const target = C.parseTarget(u, GAME, {models: n, leaders}); target.wounds = urWounds(u);
  const total = target.wounds * n;
  return UR_INCOMING[GAME].map(x => { let e = 0; try { e = C.resolve([{weapon: C.parseWeapon(x.w, GAME), firers: 1}], target, GAME, {}, {}).expectedDamage; } catch (er) {} return e > 0 ? total / e : 50; });
}

// ---------- raw measures for one unit ----------
function urMeasure(u, n, pts, entry, targets, leaders = []) {
  const counts = urLoadout(u, n, entry);
  const dm = targets.map(t => urDamage(u, counts, t, true)), dr = targets.map(t => urDamage(u, counts, t, false)), dl = targets.map(t => urDamage(u, counts, t, false, GAME === "aos" ? 12 : 24));
  const avg = a => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  const mel = avg(dm), rng = avg(dr), lng = avg(dl), best = Math.max(mel, rng);
  const vol = urDurability(u, n, leaders), dur = Math.sqrt(vol[0] * vol[1]);
  const mob = urMobility(u), sup = urSupport(u), p = Math.max(1, pts), oc = urOC(u) * n;
  return {n, pts, mel, rng, lng, best, vol, dur, mob, sup, oc, perT: targets.map((t, i) => ({t: t.label, melee: dm[i], ranged: dr[i]})),
    raw: {
      hammer: 0.6 * best * 100 / p + 0.4 * best,
      ranged: 0.6 * lng * 100 / p + 0.4 * lng,
      anvil: 0.6 * Math.log(1 + dur) + 0.4 * Math.log(1 + dur * 100 / p),
      screen: 0.6 * (n * 100 / p) + 0.4 * (100 / p),
      skirmisher: 0.6 * mob.score / 20 + 0.4 * (100 / p),
      holder: 0.5 * (oc * 100 / p) / 5 + 0.5 * Math.log(1 + dur),
      support: sup.score,
      transport: urCapacity(u) ? Math.log(1 + urCapacity(u)) * (1 + Math.log(1 + dur)) * (urMove(u) / 10) : 0,
      harasser: (0.5 * mob.score / 20 + 0.5 * best * 100 / p) * (mob.f.deep || mob.f.scouts || mob.f.infil || urMove(u) >= 10 ? 1 : 0.6),
    }};
}
// every datasheet of the faction at its default size and loadout: the comparison pool for percentiles
async function urPool(f, rules, targets, tkey) {
  const k = GAME + "|" + f + "|" + tkey; if (UR.cache[k]) return UR.cache[k];
  const pool = [];
  for (const u of rules.units) {
    const n = urDefaultModels(u), pts = urPoints(u, n); if (!pts) continue;
    try { pool.push({name: u.name, unit: u, pts, m: urMeasure(u, n, pts, null, targets)}); } catch (e) {}
    if (pool.length % 8 === 0) await new Promise(r => setTimeout(r));
  }
  return (UR.cache[k] = pool);
}
function urPct(pool, role, v) { if (!(v > 1e-9)) return 0; const xs = pool.map(p => p.m.raw[role]).filter(x => x > 1e-9); if (!xs.length) return 50; const below = xs.filter(x => x < v - 1e-9).length, eq = xs.filter(x => Math.abs(x - v) <= 1e-9).length; return Math.round(100 * (below + eq / 2) / xs.length); }

// ---------- synergy in this list ----------
function urSynergy(m, e, rules) {
  const notes = []; let s = 50;
  const u = e.unit, kws = (u.keywords || []).map(k => k.toUpperCase());
  const leaders = leadersOf(m, e);
  if (e.role === "bodyguard" && leaders.length) { s += 15 * Math.min(2, leaders.length); notes.push(`led by ${leaders.map(l => l.unit.name).join(" and ")}`); }
  if (e.group != null && e.role !== "bodyguard") { const bg = m.found.find(o => o !== e && o.group === e.group && o.role === "bodyguard"); if (bg) { s += 20; notes.push(`leads ${bg.unit.name}`); } }
  else if ((u.leads || []).length && GAME !== "aos") {
    const can = m.found.filter(o => (u.leads || []).some(x => norm(x) === norm(o.unit.name)));
    if (can.length) { s -= 10; notes.push(`not attached, but could lead ${[...new Set(can.map(o => o.unit.name))].join(" or ")}`); }
    else { s -= 25; notes.push(`no unit in this list it can lead (it leads ${(u.leads || []).join(", ")})`); }
  }
  if (e.role !== "bodyguard" && !e.group && GAME !== "aos") {
    const could = m.found.filter(o => o !== e && (o.unit.leads || []).some(x => norm(x) === norm(u.name)) && o.group == null);
    if (could.length) notes.push(`could be led by ${[...new Set(could.map(o => o.unit.name))].join(" or ")}`);
  }
  if (e.enh) { s += 10; notes.push(`carries ${e.enh}`); }
  // auras/buffs in the list that name this unit's keywords (excluding faction-wide ones)
  const factionKw = new Set((rules.units || []).flatMap(x => x.keywords || []).map(k => k.toUpperCase()).filter(k => (rules.units || []).filter(x => (x.keywords || []).map(y => y.toUpperCase()).includes(k)).length > rules.units.length * 0.6));
  const buffers = [];
  for (const o of m.found) {
    if (o === e) continue;
    for (const a of o.unit.abilities || []) {
      if (a.type === "Faction" || a.type === "Core") continue;
      const t = String(a.text || ""), mm = t.match(/friendly ([A-Z][A-Z \-'’]+?) (?:units?|models?)/);
      if (mm) { const k = mm[1].trim().replace(/’/g, "'"); if (!factionKw.has(k) && kws.some(x => x.replace(/’/g, "'") === k)) buffers.push(`${o.unit.name}'s ${a.name}`); }
    }
  }
  const ub = [...new Set(buffers)];
  if (ub.length) { s += 8 * Math.min(3, ub.length); notes.push(`buffed by ${ub.slice(0, 3).join(", ")}`); }
  return {score: Math.max(0, Math.min(100, s)), notes};
}
function urInLists(f, name) {
  const x = metaFor(f, META_SYNC[GAME]); if (!x) return null;
  const n = x.lists.filter(L => norm(L.text).includes(norm(name))).length;
  return {n, of: x.lists.length};
}

// ---------- review one list ----------
async function urReview(side) {
  const s = state(), m = side === "a" ? MATCH.a : MATCH.b, f = side === "a" ? s.fa : s.fb;
  const rules = side === "a" ? RS.a : RS.b, other = side === "a" ? MATCH.b : MATCH.a, ors = side === "a" ? RS.b : RS.a;
  if (!m || !m.found.length) return {error: "Paste a list for this army on the Matchup tab first."};
  if (!rules) return {error: "Official rules for this army aren't loaded yet."};
  await loadMeta();
  let targets, tkey, tdesc;
  if (other && other.found.length) {
    const seen = new Set();
    targets = other.found.filter(o => !seen.has(o.unit.name) && seen.add(o.unit.name))
      .map(o => ({label: `${o.unit.name} (${o.models || urDefaultModels(o.unit)})`, unit: o.unit, models: o.models || urDefaultModels(o.unit), leaders: leadersOf(other, o).map(l => { const en = enhAbility(ors, l); return {...l.unit, abilities: [...(l.unit.abilities || []), ...(en ? [en] : [])]}; })}))
      .sort((a, b) => urPoints(b.unit, b.models) - urPoints(a.unit, a.models)).slice(0, 8);
    tkey = "vs:" + targets.map(t => t.label).join(","); tdesc = `the opponent's list (${targets.map(t => t.label).join(", ")})`;
  } else { targets = await urTargets(); tkey = "ref"; tdesc = `reference units (${targets.map(t => t.label).join(", ")})`; }
  const pool = await urPool(f, rules, targets, tkey);
  const rows = [];
  for (const [i, e] of m.found.entries()) {
    const n = e.models || urDefaultModels(e.unit), pts = urPoints(e.unit, n, e);
    const lead = leadersOf(m, e).map(l => { const en = enhAbility(rules, l); return {...l.unit, abilities: [...(l.unit.abilities || []), ...(en ? [en] : [])]}; });
    const me = urMeasure(e.unit, n, pts, e, targets, lead);
    const pcts = Object.fromEntries(urRoleKeys().map(r => [r, urPct(pool, r, me.raw[r])]));
    const syn = urSynergy(m, e, rules);
    const score = r => Math.round(0.75 * pcts[r] + 0.25 * syn.score);
    const ranked = urRoleKeys().sort((a, b) => pcts[b] - pcts[a]);
    const better = r => pool.filter(p => p.name !== e.unit.name && p.pts <= Math.max(pts, 1) * 1.25 && urPct(pool, r, p.m.raw[r]) >= pcts[r] + 10)
      .map(p => ({name: p.name, pts: p.pts, pct: urPct(pool, r, p.m.raw[r]), leadable: m.found.some(o => (o.unit.leads || []).some(x => norm(x) === norm(p.name)))}))
      .sort((a, b) => b.pct - a.pct).slice(0, 3);
    rows.push({i, e, name: e.unit.name, n, pts, me, pcts, syn, score, ranked, better, seen: urInLists(f, e.unit.name)});
  }
  // role coverage for the list (None / Thin / Adequate / Good)
  const coverage = urRoleKeys().map(r => {
    const xs = rows.map(x => x.pcts[r]).sort((a, b) => b - a);
    const nT = rows.filter(x => x.pcts.transport > 0).length;
    const lvl = r === "transport" ? (nT >= 2 ? "Good" : nT ? "Adequate" : "None") : (xs[1] >= 75 || xs[0] >= 92) ? "Good" : xs[0] >= 60 ? "Adequate" : xs[0] >= 40 ? "Thin" : "None";
    return {role: r, lvl, best: [...new Set(rows.filter(x => x.pcts[r] >= 60).sort((a, b) => b.pcts[r] - a.pcts[r]).map(x => x.name))].slice(0, 3)};
  });
  // what a typical faction unit scores in its best role, with neutral synergy: the yardstick for "average pick"
  const bestOf = m => Math.max(...urRoleKeys().map(r => urPct(pool, r, m.raw[r])));
  const base = Math.round(pool.reduce((t, p) => t + 0.75 * bestOf(p.m) + 0.25 * 50, 0) / Math.max(1, pool.length));
  return {side, f, rows, coverage, tdesc, base, poolN: pool.length, key: side + "|" + f + "|" + m.found.map(x => x.unit.name + x.models).join(",") + "|" + tkey};
}

// ---------- Pip's judgement ----------
function urPrompt(R) {
  const s = state(), side = R.side, fo = side === "a" ? s.fb : s.fa, list = side === "a" ? s.la : s.lb;
  const lines = R.rows.map(r => `#${r.i} ${r.name} (${r.n} model${r.n > 1 ? "s" : ""}, ${r.pts} pts)${r.e.enh ? " [Enhancement " + r.e.enh + "]" : ""}
  role percentiles within ${R.f}'s ${R.poolN} datasheets: ${Object.entries(r.pcts).map(([k, v]) => `${k} ${v}`).join(", ")}
  measured: melee ${pct(r.me.mel)} and ranged ${pct(r.me.rng)} of a target unit destroyed on average; ${fx(r.me.vol[0], 1)} anti-infantry / ${fx(r.me.vol[1], 1)} anti-tank volleys to destroy it; OC ${r.me.oc}; mobility ${Object.entries(r.me.mob.f).filter(([, v]) => v).map(([k]) => k).join(", ") || "none"} (Move ${urMove(r.e.unit)}); buffs others: ${r.me.sup.names.join(", ") || "none"}
  synergy in this list ${r.syn.score}/100: ${r.syn.notes.join("; ") || "none found"}
  in recent winning ${R.f} lists: ${r.seen ? `${r.seen.n} of ${r.seen.of}` : "no data"}
  faction units scoring higher in its best role (${r.ranked[0]}) at similar points: ${r.better(r.ranked[0]).map(b => `${b.name} ${b.pct} (${b.pts} pts${b.leadable ? ", a leader in this list can lead it" : ""})`).join("; ") || "none"}`).join("\n");
  return `You are Pip. ${PIP_PERSONA}
Review each unit in this ${R.f} list${fo ? ` for its game against ${fo}` : ""}. For each unit decide which battlefield role it is playing IN THIS LIST (given what else the list has and the opponent), then judge how well it does that job, using the measured numbers below, the official rules, and the evaluation method from real expert games.

BATTLEFIELD ROLES (definitions):
${urRoleKeys().map(k => `- ${k}: ${UR_ROLES[k].label}. ${UR_ROLES[k].job}`).join("\n")}

LIST AS WRITTEN:
${list || "(none)"}

PARSED ROSTER:
${rosterSummary(side === "a" ? MATCH.a : MATCH.b)}

MEASURED BY THE PAGE (exact dice maths against ${R.tdesc}; percentile = share of the faction's datasheets this unit beats on that role's measure; synergy from this list's leaders, enhancements and buffs):
${lines}

LIST ROLE COVERAGE: ${R.coverage.map(c => `${c.role} ${c.lvl}`).join(", ")}

${kteBrief(R.f) || ""}
WORLDWIDE RESULTS AND REAL WINNING LISTS FOR ${R.f}:
${metaBrief(R.f, META_SYNC[GAME], {lists: 3})}

EVALUATION METHOD (from real expert games):
${frameworkText()}

${missionBlock(s)}

${coreRules()}

${GROUND_RULES}

Rules for your answer:
- "role" must be one of: ${urRoleKeys().join(", ")}. Choose the job the list needs from this unit, which may not be the role it scores best in; say so when it is miscast.
- "verdict": 2-3 sentences on how well it does that job here and why, citing the measured numbers [Maths], rules [Rule], the list [List] or data [Data]; tag your own reasoning [Judgement].
- "better": a unit from ${R.f}'s datasheets that would do this job better in this list (prefer the candidates measured above; say why: synergy, points, role score), or null if it is already the right choice.
- "synergy_tip": one concrete way to get more from it in this list (attach a leader, an enhancement, pair it with a unit), or null.
- "list_gaps": 1-3 jobs the list is missing or thin on, and what would fix them.
- Never mention or quote real people.
Reply with only JSON: {"units":[{"i":0,"role":"hammer","secondary":"<role or null>","verdict":"","better":{"unit":"","why":""}|null,"synergy_tip":""|null}],"list_gaps":[""],"summary":"<one or two sentences on the list's shape>"}`;
}

// ---------- page ----------
function urRoleSel(R, r) {
  const cur = UR.roleSel[R.key + "|" + r.i] || (UR.pip[R.key] && (UR.pip[R.key].units.find(x => x.i === r.i) || {}).role) || r.ranked[0];
  return {cur, html: `<select data-urrole="${r.i}" aria-label="Role for ${esc(r.name)}">${urRoleKeys().map(k => [k, UR_ROLES[k]]).map(([k, v]) => `<option value="${k}"${k === cur ? " selected" : ""}>${esc(v.label)}</option>`).join("")}</select>`};
}
const urBar = v => `<span class="urbar" aria-hidden="true"><span style="width:${Math.max(2, v)}%"></span></span>`;
async function urRender() {
  const el = $("#ur-body"), side = $("#ur-side").value;
  el.innerHTML = `<p class="note">Measuring every unit against every ${esc(GAME === "aos" ? "warscroll" : "datasheet")} in the faction…</p>`;
  let R; try { R = await urReview(side); } catch (e) { el.innerHTML = `<p class="miss">Couldn't measure this list (${esc(e.message || e)}).</p>`; return; }
  if (R.error) { el.innerHTML = `<p class="empty">${esc(R.error)}</p>`; return; }
  UR.last = R;
  const P = UR.pip[R.key];
  const cov = `<div class="card"><h3>Role coverage <span class="gtag t-maths">Maths</span></h3><div class="urcov">${R.coverage.map(c => `<div class="lvl-${c.lvl.toLowerCase()}"><b>${esc(UR_ROLES[c.role].label)}</b><span>${c.lvl}</span><small>${esc(c.best.join(", ") || "no unit scores 60+")}</small></div>`).join("")}</div>
    <p class="src">Based on role scores within the faction. Good: two different units score 75+ (or one scores 92+). Adequate: one scores 60+. Thin: the best is 40-59. None: below 40. Method adapted from the role-coverage approach in the sources below.</p></div>`;
  const rows = R.rows.map(r => {
    const {cur, html} = urRoleSel(R, r), pu = P && P.units.find(x => x.i === r.i), sc = r.score(cur);
    return `<details class="card urrow"><summary><span class="urname"><b>${esc(r.name)}</b> <span class="src">${r.n} model${r.n > 1 ? "s" : ""} · ${r.pts} pts</span></span>
      <span class="urscore"><b>${sc}%</b> ${urBar(sc)} <small>effective as ${esc(UR_ROLES[cur].label)}</small></span></summary>
      <div class="urgrid">
        <div><label>Role in this list ${html}</label>
          <p class="src">${esc(UR_ROLES[cur].job)}</p>
          <p><b>${sc}%</b> = 75% × role score <b>${r.pcts[cur]}</b> <span class="gtag t-maths">Maths</span> + 25% × synergy <b>${r.syn.score}</b> <span class="gtag t-list">List</span></p>
          <p class="src">Role score: better than ${r.pcts[cur]}% of ${esc(R.f)}'s ${R.poolN} datasheets on ${esc(UR_ROLES[cur].measure)}.</p>
          <p class="src">Synergy: ${esc(r.syn.notes.join("; ") || "no leader, enhancement or keyword buff found in this list")}.</p>
          ${r.seen ? `<p class="src">In ${r.seen.n} of ${r.seen.of} recent winning ${esc(R.f)} lists <span class="gtag t-data">Data</span></p>` : ""}
        </div>
        <div><table class="urroles"><tbody>${r.ranked.map(k => `<tr${k === cur ? ' class="cur"' : ""}><td>${esc(UR_ROLES[k].label)}</td><td class="num">${r.score(k)}%</td><td>${urBar(r.score(k))}</td></tr>`).join("")}</tbody></table>
          <p class="src">Damage: ${pct(r.me.mel)} melee / ${pct(r.me.rng)} ranged of a target unit on average. Durability: ${fx(r.me.vol[0], 1)} and ${fx(r.me.vol[1], 1)} standard volleys to destroy. OC ${r.me.oc}. <span class="gtag t-maths">Maths</span></p></div>
      </div>
      ${r.better(cur).length ? `<p class="src"><b>Faction units that score higher as ${esc(UR_ROLES[cur].label)} at up to ${Math.round(r.pts * 1.25)} pts:</b> ${r.better(cur).map(b => `${esc(b.name)} ${b.pct} (${b.pts} pts${b.leadable ? ", a leader in your list can lead it" : ""})`).join(" · ")} <span class="gtag t-maths">Maths</span></p>` : ""}
      ${pu ? pipSay(`${esc(pu.verdict)}${pu.better ? `<br><b>Better here:</b> ${esc(pu.better.unit)}. ${esc(pu.better.why)}` : ""}${pu.synergy_tip ? `<br><b>More synergy:</b> ${esc(pu.synergy_tip)}` : ""}${pu.role !== cur ? `<br><span class="src">Pip reads it as ${esc((UR_ROLES[pu.role] || {}).label || pu.role)} in this list.</span>` : ""}`) : ""}
      <details class="urdet"><summary class="src">Damage against each target</summary><table><thead><tr><th>Target</th><th class="num">Melee</th><th class="num">Ranged</th></tr></thead><tbody>${r.me.perT.map(t => `<tr><td>${esc(t.t)}</td><td class="num">${pct(t.melee)}</td><td class="num">${pct(t.ranged)}</td></tr>`).join("")}</tbody></table></details>
    </details>`;
  }).join("");
  el.innerHTML = `${TAG_LEGEND()}<p class="src">${esc(R.f)} · damage measured against ${esc(R.tdesc)} · incoming fire: ${UR_INCOMING[GAME].map(x => esc(x.label)).join(" and ")}.</p>
    ${P ? pipSay(`${esc(P.summary || "")}${P.list_gaps && P.list_gaps.length ? `<br><b>Gaps:</b> ${P.list_gaps.map(esc).join(" · ")}` : ""}`) : ""}
    ${cov}<div style="display:grid;gap:8px;margin-top:10px">${rows}</div>
    <p class="src" style="margin-top:12px">The percentage is a score, not a chance of winning: it compares this unit with its own faction's options on measurable things, then adds how much the rest of this list helps it. Assumptions: units at the size listed (or their smallest size), weapons from the list's wargear lines or the datasheet's default loadout, no detachment rules or stratagems, and no terrain. Role definitions: ${UR_SOURCES.map(x => `<a href="${x.url}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join("; ")}.</p>`;
  el.querySelectorAll("[data-urrole]").forEach(sel => sel.addEventListener("change", () => { UR.roleSel[R.key + "|" + sel.dataset.urrole] = sel.value; const open = [...el.querySelectorAll("details.urrow")].map(d => d.open); urRender().then(() => el.querySelectorAll("details.urrow").forEach((d, i) => d.open = open[i])); }));
}
async function urAsk() {
  const st = $("#ur-st"), b = $("#ur-go");
  const sample = await askFor(); if (!sample) { st.textContent = "Claude isn't available in this view."; return; }
  if (!UR.last) await urRender(); const R = UR.last; if (!R || R.error) return;
  b.disabled = true; st.textContent = "Pip is reviewing each unit… (about a minute)";
  try {
    const j = await sample.json(urPrompt(R), {modelTier: "default"});
    if (!j || !Array.isArray(j.units)) throw {message: "unexpected reply"};
    UR.pip[R.key] = j; st.textContent = llmSourceNote(); await urRender();
  } catch (e) { st.textContent = "Pip couldn't finish the review (" + (e.code || e.message || "error") + ")."; }
  finally { b.disabled = false; }
}
function initUnitReview() {
  $("#ur-side").addEventListener("change", urRender);
  $("#ur-go").addEventListener("click", urAsk);
  $("#ur-measure").addEventListener("click", urRender);
}

// ---------- list composition: how both lists compare, for the matchup forecast ----------
function urRoleOf(R, r) { const pu = UR.pip[R.key] && UR.pip[R.key].units.find(x => x.i === r.i); return UR.roleSel[R.key + "|" + r.i] || (pu && UR_ROLES[pu.role] ? pu.role : r.ranked[0]); }
function urListStats(R) {
  const tot = R.rows.reduce((t, r) => t + r.pts, 0) || 1;
  const eff = R.rows.reduce((t, r) => t + r.pts * r.score(urRoleOf(R, r)), 0) / tot;
  const weak = R.rows.filter(r => r.score(urRoleOf(R, r)) < Math.min(40, R.base - 25)).map(r => ({name: r.name, pts: r.pts, role: urRoleOf(R, r), sc: r.score(urRoleOf(R, r))}));
  const weakPts = weak.reduce((t, w) => t + w.pts, 0);
  // answers to each enemy unit: the best single unit against it, and how many units can hurt it badly
  const answers = (R.rows[0] ? R.rows[0].me.perT : []).map((t, k) => {
    const opts = R.rows.map(r => ({name: r.name, v: Math.max(r.me.perT[k].melee, r.me.perT[k].ranged)})).sort((a, b) => b.v - a.v);
    const best = opts[0] || {name: "", v: 0}, n = opts.filter(o => o.v >= 0.25).length;
    return {target: t.t, best: best.name, v: best.v, n, lvl: best.v >= 0.5 ? "Answered" : best.v >= 0.25 ? "Partial" : "No answer"};
  });
  return {tot, eff: Math.round(eff), base: R.base, reviewed: !!UR.pip[R.key], weak, weakPts, answers, gaps: R.coverage.filter(c => c.role !== "transport" && (c.lvl === "None" || c.lvl === "Thin")).map(c => UR_ROLES[c.role].label)};
}
async function urBoth() {
  if (!MATCH.a || !MATCH.b || !MATCH.a.found.length || !MATCH.b.found.length || !RS.a || !RS.b) return null;
  const [a, b] = [await urReview("a"), await urReview("b")];
  if (a.error || b.error) return null;
  UR.both = {a, b, sa: urListStats(a), sb: urListStats(b)};
  return UR.both;
}
function urCompositionText(X) {
  if (!X) return "LIST COMPOSITION REVIEW: not available (both lists must be pasted and matched).";
  const s = state(), side = (R, S, f) => `${f}: points-weighted unit effectiveness ${S.eff}% against a faction average of ${S.base}% for a typical unit in its best role (${S.reviewed ? "roles as Pip assigned them for this list" : "each unit scored in its best role; Pip has not yet reviewed which job each unit does here"}). Weak picks (well below average): ${S.weak.map(w => `${w.name} ${w.sc}% as ${w.role}, ${w.pts} pts`).join("; ") || "none"}${S.weak.length ? ` = ${S.weakPts} of ${S.tot} pts` : ""}. Thin or missing roles: ${S.gaps.join(", ") || "none"}.
  Answers to the opponent's biggest units (best single unit, share of the target destroyed in one activation, no buffs; how many units destroy 25%+): ${S.answers.map(a => `${a.target}: ${a.best} ${pct(a.v)} (${a.n} unit${a.n === 1 ? "" : "s"} destroy 25%+) ${a.lvl}`).join("; ")}.`;
  return `LIST COMPOSITION REVIEW (measured by the page with exact dice maths; tag [Maths]):
${side(X.a, X.sa, s.fa)}
${side(X.b, X.sb, s.fb)}
Unit-by-unit role scores:
A: ${X.a.rows.map(r => `${r.name} ${r.score(urRoleOf(X.a, r))}% ${urRoleOf(X.a, r)}`).join(", ")}
B: ${X.b.rows.map(r => `${r.name} ${r.score(urRoleOf(X.b, r))}% ${urRoleOf(X.b, r)}`).join(", ")}`;
}
async function urRenderComposition() {
  const el = $("#listcomp"); if (!el) return;
  let X; try { X = await urBoth(); if (X) UR.keys = urKeyMaths(X); } catch (e) { X = null; }
  urRenderListAdj();
  if (!X) { el.innerHTML = ""; return; }
  const s = state(), lv = l => `<span class="anslvl ${l === "Answered" ? "ok" : l === "Partial" ? "mid" : "no"}">${l}</span>`;
  const col = (S, f, other) => `<div class="card"><h3>${esc(f)}</h3>
    <div class="stat"><div>${S.eff}%<small>Unit effectiveness (faction avg ${S.base}%)</small></div><div>${S.weak.length}<small>Weak picks (${S.weakPts} pts)</small></div><div>${S.answers.filter(a => a.lvl === "No answer").length}<small>Enemy units with no answer</small></div></div>
    ${S.gaps.length ? `<p class="src">Thin or missing roles: ${esc(S.gaps.join(", "))}</p>` : ""}
    <div class="scroll"><table><thead><tr><th>${esc(other)} unit</th><th>Best answer</th><th class="num">Destroys</th><th></th></tr></thead><tbody>${S.answers.map(a => `<tr><td>${esc(a.target)}</td><td>${esc(a.best)}${a.n > 1 ? ` <span class="src">+${a.n - 1} more</span>` : ""}</td><td class="num">${pct(a.v)}</td><td>${lv(a.lvl)}</td></tr>`).join("")}</tbody></table></div></div>`;
  el.innerHTML = `<h3 style="margin-top:14px">List composition <span class="gtag t-maths">Maths</span></h3>
    <p class="src">How well each list's units do their jobs (points-weighted, compared with a typical unit from the same faction; until Pip reviews a list, each unit is scored in its best role), and whether each list has a unit that can deal with the other's biggest threats in one activation, without buffs or cover. Pip's forecast starts from the tournament data above and adjusts for this. <a href="#units">Unit-by-unit review →</a></p>
    <div class="grid2">${col(X.sa, s.fa, s.fb)}${col(X.sb, s.fb, s.fa)}</div>`;
}

// ---------- exact engagement maths for prompts and the page ----------
function urVolley(u, counts, melee, minRange = 0) { // best profile of each weapon group, as one volley
  const groups = new Map();
  for (const w of u.weapons || []) {
    if (urIsMelee(w) !== melee) continue;
    if (!melee && minRange && urRange(w) < minRange) continue;
    if (!melee && /pistol|close-quarters/i.test(w.abilities || "") && (u.weapons || []).some(x => !urIsMelee(x) && !/pistol|close-quarters/i.test(x.abilities || ""))) continue;
    const c = counts.get(w.name) || 0; if (!c) continue;
    const pw = C.parseWeapon(w, GAME); if (GAME !== "aos" && isNaN(pw.strength)) continue;
    const base = String(w.name).split(/\s+[–-]\s+/)[0];
    (groups.get(base) || groups.set(base, []).get(base)).push({weapon: pw, firers: c, name: w.name});
  }
  return [...groups.values()];
}
function urAttack(u, n, entry, tgt, melee, mods = {}) {
  const counts = urLoadout(u, n, entry), groups = urVolley(u, counts, melee);
  if (!groups.length) return null;
  const target = C.parseTarget(tgt.unit, GAME, {models: tgt.models, leaders: tgt.leaders || []}); target.wounds = urWounds(tgt.unit);
  // pick each group's best profile against this target, then resolve the whole volley exactly
  const vol = groups.map(opts => opts.reduce((best, v) => { let e = 0; try { e = C.resolve([v], target, GAME, mods, {}).expectedDamage; } catch (er) {} return !best || e > best.e ? {...v, e} : best; }, null)).filter(v => v && v.e > 0);
  if (!vol.length) return null;
  let r; try { r = C.resolve(vol.map(v => ({weapon: v.weapon, firers: v.firers})), target, GAME, mods, {}); } catch (er) { return null; }
  const total = target.wounds * tgt.models;
  return {exp: r.expectedDamage, share: Math.min(1, r.expectedDamage / total), pDestroy: r.pDestroy, total, weapons: vol.map(v => `${v.firers}x ${v.name}`), applied: [...new Set((r.steps || []).flatMap(x => (x.probs && x.probs.applied) || []))]};
}
function urKeyMaths(X) {
  if (!X) return null;
  const out = {};
  for (const [me, them] of [["a", "b"], ["b", "a"]]) {
    const R = X[me], O = X[them], mm = me === "a" ? MATCH.a : MATCH.b, om = them === "a" ? MATCH.a : MATCH.b, ors = them === "a" ? RS.a : RS.b;
    const seen = new Set();
    const targets = O.rows.filter(r => !seen.has(r.name) && seen.add(r.name)).sort((x, y) => y.pts - x.pts).slice(0, 6).map(r => ({label: `${r.name} (${r.n})`, unit: r.e.unit, models: r.n, pts: r.pts,
      leaders: leadersOf(om, r.e).map(l => { const en = enhAbility(ors, l); return {...l.unit, abilities: [...(l.unit.abilities || []), ...(en ? [en] : [])]}; })}));
    out[me] = targets.map(t => {
      const tries = [];
      const done = new Set();
      for (const r of R.rows) { if (done.has(r.name + r.n)) continue; done.add(r.name + r.n);
        for (const melee of [false, true]) { const a = urAttack(r.e.unit, r.n, r.e, t, melee); if (a) tries.push({by: r.name, n: r.n, pts: r.pts, mode: melee ? "melee" : "shooting", ...a}); } }
      tries.sort((x, y) => y.share - x.share);
      return {target: t.label, tpts: t.pts, best: tries.slice(0, 3)};
    });
  }
  return out;
}
function urRosterFacts(R) {
  const pts = R.rows.reduce((t, r) => t + (r.pts || 0), 0);
  const oc = R.rows.map(r => ({name: r.name, n: r.n, oc: r.me.oc})).sort((a, b) => b.oc - a.oc);
  return {pts, oc, models: R.rows.reduce((t, r) => t + r.n, 0), units: R.rows.length};
}
function urMathsText(X, K) {
  if (!X || !K) return "";
  const s = state(), side = me => {
    const R = X[me], F = urRosterFacts(R), f = me === "a" ? s.fa : s.fb;
    return `${f}: ${F.units} units, ${F.models} models, about ${F.pts} pts from the datasheet points at the listed sizes. Objective Control (models x OC, before casualties and attached leaders): ${F.oc.map(o => `${o.name} (${o.n}) ${o.oc}`).join(", ")}.
${f}'s best single-activation attacks into the opponent's most expensive units (exact dice maths, default or listed wargear, no detachment rules, stratagems or cover unless listed):
${K[me].map(t => `  - into ${t.target}: ${t.best.map(b => `${b.by} (${b.n}) ${b.mode} with ${b.weapons.join(" + ")}: ${b.exp.toFixed(1)} of ${b.total} wounds expected (${Math.round(b.share * 100)}%), ${b.pDestroy < 0.005 ? "<1" : Math.round(b.pDestroy * 100)}% chance to destroy it${b.applied.length ? " [applied: " + b.applied.join(", ") + "]" : ""}`).join("; ") || "no unit can damage it meaningfully"}`).join("\n")}`;
  };
  return `KEY ENGAGEMENT MATHS (computed exactly by the page from the official profiles; use these numbers and tag them [Maths]; if you need a number that isn't here, show the arithmetic and tag it [Maths] only if it follows these rules exactly, otherwise [Judgement]):
${side("a")}
${side("b")}`;
}

// ---------- page-drawn panels: engagement cards and Objective Control ----------
function urPanelsHtml(X, K) {
  if (!X || !K) return "";
  const s = state(), pc = v => v < 0.005 ? "<1%" : Math.round(v * 100) + "%";
  const eng = me => K[me].map(t => {
    const b = t.best[0];
    return `<div class="card engc"><small class="src">${esc(me === "a" ? s.fa : s.fb)} into</small><h4>${esc(t.target)}</h4>
      ${b ? `<div class="engbig"><b>${pc(b.share)}</b><small>of it destroyed by ${esc(b.by)} (${b.mode})</small></div>
      <div class="urbar wide"><span style="width:${Math.max(2, Math.round(b.share * 100))}%"></span></div>
      <p class="src">${b.exp.toFixed(1)} of ${b.total} wounds expected · ${pc(b.pDestroy)} chance to destroy it in one activation</p>
      ${t.best.slice(1).map(o => `<p class="src">Also: ${esc(o.by)} ${o.mode} ${pc(o.share)} (${pc(o.pDestroy)} to destroy)</p>`).join("")}
      ${b.applied.length ? `<p class="src">Applied: ${esc(b.applied.join(", "))}</p>` : ""}` : `<p class="miss">No unit in this list damages it meaningfully in one activation.</p>`}</div>`;
  }).join("");
  const F = {a: urRosterFacts(X.a), b: urRosterFacts(X.b)};
  const mx = Math.max(...[...F.a.oc, ...F.b.oc].map(o => o.oc), 1);
  const ocb = (me, col) => F[me].oc.filter(o => o.oc > 0).slice(0, 10).map(o => `<div class="ocrow"><span>${esc(o.name)} (${o.n})</span><span class="ocbar"><span style="width:${Math.round(o.oc / mx * 100)}%;background:var(--${col})"></span></span><b>${o.oc}</b></div>`).join("");
  return `<section class="mathpanel"><h2>Key engagements <span class="gtag t-maths">Maths</span></h2>
    <p class="src">Calculated by the page with exact dice maths from the official profiles: each side's best single activation into the other's most expensive units, at the listed or default wargear, without detachment rules, stratagems or cover. Pip's analysis should match these numbers.</p>
    <div class="enggrid">${eng("a")}${eng("b")}</div>
    <h2>Objective Control <span class="gtag t-maths">Maths</span></h2>
    <p class="src">Models × OC per unit at full strength, before casualties, battle-shock or attached leaders. ${esc(s.fa)}: ${F.a.oc.reduce((t, o) => t + o.oc, 0)} total; ${esc(s.fb)}: ${F.b.oc.reduce((t, o) => t + o.oc, 0)} total.</p>
    <div class="grid2"><div>${ocb("a", "a")}</div><div>${ocb("b", "b")}</div></div></section>`;
}
function renderBattleCards(root) {
  root.querySelectorAll("pre > code.language-battlecard").forEach(code => {
    let j; try { j = JSON.parse(code.textContent); } catch (e) { return; }
    const li = a => (Array.isArray(a) ? a : []).map(x => `<li>${esc(x)}</li>`).join("");
    const card = document.createElement("div"); card.className = "card bcard " + (j.army === "B" ? "b" : "a");
    card.innerHTML = `<small class="src">Battle card</small><h3>${esc(j.title || "")}</h3>
      <p><b>Win condition:</b> ${esc(j.win_condition || "")}</p>
      <b>Three highest-priority decisions</b><ol>${li(j.decisions)}</ol>
      <b>Checklist</b> <span class="src" data-cnt></span><div class="bcheck">${(j.checklist || []).map((c, i) => `<label><input type="checkbox"> ${esc(c)}</label>`).join("")}</div>
      <b>Rules to remember</b><ul>${li(j.reminders)}</ul>
      <p><b>Main failure:</b> ${esc(j.failure || "")}</p><p><b>Endgame:</b> ${esc(j.endgame || "")}</p>
      <button type="button" class="lnk" data-copycard>Copy battle card</button> <span class="src" data-cs></span>`;
    const upd = () => { const b = card.querySelectorAll(".bcheck input"); card.querySelector("[data-cnt]").textContent = `${[...b].filter(x => x.checked).length}/${b.length}`; };
    card.querySelectorAll(".bcheck input").forEach(x => x.addEventListener("change", upd)); upd();
    card.querySelector("[data-copycard]").addEventListener("click", () => {
      const t = `${j.title}\nWin condition: ${j.win_condition}\nDecisions:\n${(j.decisions || []).map((d, i) => `${i + 1}. ${d}`).join("\n")}\nChecklist:\n${(j.checklist || []).map(c => "[ ] " + c).join("\n")}\nRules to remember:\n${(j.reminders || []).map(r => "- " + r).join("\n")}\nMain failure: ${j.failure}\nEndgame: ${j.endgame}`;
      navigator.clipboard.writeText(t).then(() => card.querySelector("[data-cs]").textContent = "Copied.").catch(() => card.querySelector("[data-cs]").textContent = "Couldn't copy; select the text instead.");
    });
    code.parentElement.replaceWith(card);
  });
}

// ---------- list-adjusted estimate (page-computed, NOT yet validated against games) ----------
// Starts from the tested army-matchup forecast and shifts it (on the log-odds scale) for what these two lists measure.
// Weights are deliberately modest judgement calls; the Ledger records this number so it can be tested.
const UR_ADJ_W = {eff: 0.012, answers: 0.6, oc: 0.15, cap: 0.45};
function urListAdjust(X, K, pA) {
  if (!X || !K || pA == null) return null;
  const lg = p => Math.log(p / (1 - p)), sg = x => 1 / (1 + Math.exp(-x));
  const S = {a: urListStats(X.a), b: urListStats(X.b)}, F = {a: urRosterFacts(X.a), b: urRosterFacts(X.b)};
  const ans = me => { const T = K[me]; const tot = T.reduce((t, x) => t + (x.tpts || 0), 0) || 1; return T.filter(x => !x.best[0] || x.best[0].share < 0.25).reduce((t, x) => t + (x.tpts || 0), 0) / tot; };
  const effA = S.a.eff - S.a.base, effB = S.b.eff - S.b.base;
  const ocA = F.a.oc.reduce((t, o) => t + o.oc, 0), ocB = F.b.oc.reduce((t, o) => t + o.oc, 0);
  const s = state();
  const f = [
    {label: "Unit effectiveness vs each faction's typical unit", detail: `${s.fa} ${effA >= 0 ? "+" : ""}${effA}, ${s.fb} ${effB >= 0 ? "+" : ""}${effB} points`, x: UR_ADJ_W.eff * (effA - effB)},
    {label: "Enemy points with no good answer (<25% in one activation)", detail: `${s.fa} can't answer ${Math.round(ans("a") * 100)}% of ${s.fb}'s top units by points; ${s.fb} can't answer ${Math.round(ans("b") * 100)}%`, x: UR_ADJ_W.answers * (ans("b") - ans("a"))},
    {label: "Objective Control at full strength", detail: `${ocA} vs ${ocB}`, x: UR_ADJ_W.oc * Math.log(Math.max(1, ocA) / Math.max(1, ocB))},
  ];
  const raw = f.reduce((t, x) => t + x.x, 0), tot = Math.max(-UR_ADJ_W.cap, Math.min(UR_ADJ_W.cap, raw));
  const p = sg(lg(Math.min(0.99, Math.max(0.01, pA))) + tot);
  f.forEach(x => x.pts = (sg(lg(pA) + x.x) - pA) * 100);
  return {p, base: pA, factors: f, capped: raw !== tot};
}
// Tested 2026-11-29 on 3,476 German games with both players' full lists (tools/list_fit.py, tools/unit_presence.py):
// neither these list measures nor the specific units chosen improved on the army-matchup forecast, so the page no longer
// shifts the odds for list contents. The factors are still shown, as information about the matchup.
const LIST_TEST = {games: 3476, scored: 3027, world_acc: 0.5487, fitted_acc: 0.5537, brier_world: 0.2462, brier_fitted: 0.2469, brier_hand: 0.2479, units_later_half: {n: 1447, acc: 0.583, acc_world: 0.590}};
async function urRenderListAdj() {
  const el = $("#listadj"); if (!el) return;
  const s = state(), wfc = worldForecast(s.fa, s.fb);
  let base = null; if (wfc && WORLD_CHECK[GAME]) base = wfc.A / (wfc.A + wfc.B); else if (D.factions[s.fa] && D.factions[s.fb] && D.model) { const r = predict(features(s)); base = r.p.A / (r.p.A + r.p.B); }
  const X = UR.both; if (!X || base == null) { el.innerHTML = X ? "" : `<p class="src">Paste both lists to see what they change on the table.</p>`; UR.listAdj = null; return; }
  const K = UR.keys || (UR.keys = urKeyMaths(X)), r = urListAdjust(X, K, base); UR.listAdj = null;
  if (!r) { el.innerHTML = ""; return; }
  const T = LIST_TEST;
  el.innerHTML = `<div class="listadj"><div><small class="src">What these two lists change</small>
      <p>The odds above stay the same whatever the lists contain. <b>We tested it:</b> on ${T.games.toLocaleString()} German games where both players' full lists are known, neither list strength nor the specific units chosen predicted the winner better than the army matchup alone (${pct(T.fitted_acc)} vs ${pct(T.world_acc)} of winners, and a worse Brier score). Player skill and decisions swamp list differences. <span class="gtag t-data">Data</span></p></div>
    <table class="adjt"><tbody>${r.factors.map(x => `<tr><td>${esc(x.label)}<div class="src">${esc(x.detail)}</div></td></tr>`).join("")}</tbody></table>
    <p class="src">These still matter for how to play the game (see List composition and Key engagements below); they just don't shift who is likely to win in tournament results.</p></div>`;
}
