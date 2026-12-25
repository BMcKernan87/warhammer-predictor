/* Unit review: how well each unit in a list does the job it is there for.
 * Every unit is scored against battlefield roles (hammer, anvil, screen, ...). Each role score is the
 * unit's percentile among ALL of its faction's datasheets on measures computed from the official profiles
 * (dice maths with the exact kernel), blended with the synergy it actually gets in this list. Pip (Claude)
 * then decides which role the unit is playing in this list, judges it, and names better options.
 * Depends on index.html globals ($, esc, pct, norm, GAME, MATCH, RS, state, rulesFor, leadersOf, enhAbility,
 * frameworkText, kteBrief, PIP_PERSONA, pipSay, rosterSummary), app2.js (C, DBP) and ground.js. */
"use strict";
const UR_ROLES = {
  hammer: {label: "Hammer", job: "The damage dealer that removes the enemy's important units, usually up close.", measure: "mean wound share removed per 100 points, and in total"},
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
// Catalog and pasted prices are separate. An export's amount already includes
// equipment and upgrades. A missing price must never turn into a free unit.
function urCost(e, rules, game = GAME) {
  const p = WHArmyRules.priceOf(e,rules,game);
  return {...p,single:p.base,n:e.models||p.size||1,extra:p.upgrade,
    multiplier:game==="aos"?Math.max(e.reinforced?2:1,Math.ceil((e.models||p.size)/p.size)):1,
    base:p.base==null?null:p.base+p.reinforce};
}
function urCostDetail(entry,rules) {
  const c=urCost(entry,rules);
  const fmt=v=>v==null?"unknown":v+" pts";
  const parts=["Base "+fmt(c.single)];
  if(c.multiplier>1)parts.push("Reinforced ×"+c.multiplier);
  if(c.multiplier===1&&c.base!==c.single)parts.push("Selected size "+fmt(c.base));
  if(entry.enh&&GAME==="40k")parts.push("Upgrade "+fmt(c.extra));
  if(c.supplied){
    parts.push("Pasted "+fmt(c.amount));
    if(c.priced!=null&&c.priced!==c.amount)
      parts.push("Catalog "+fmt(c.priced)+" · difference "+(c.amount>c.priced?"+":"")+(c.amount-c.priced)+" pts");
  }
  const price=c.amount==null&&c.subtotal!=null?fmt(c.subtotal)+" subtotal · "+esc(c.equipment.missing.join(", "))+" unresolved":fmt(c.amount);
  return '<details class="unit-cost"><summary>'+c.n+' model'+(c.n===1?'':'s')+' · '+price+(entry.defaultedModels?' · default size':'')+'</summary>'+
    '<span class="src">'+parts.join(" · ")+(c.notes.length?" · "+esc(c.notes.join(" · ")):"")+'</span></details>';
}
function urPoints(u,n,entry) {
  // Review callers without a rules pack need just the unit price.
  return urCost({...(entry||{}),unit:u,models:n,enh:null}).amount;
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
  const base = w => norm(String(w.name).split(/\s+[–-]\s+|:\s+/)[0]);
  const exact = ws.filter(w => base(w) === nm || norm(w.name) === nm);
  if (exact.length) return exact;
  const near = ws.filter(w => base(w) && (nm.includes(base(w)) || base(w).includes(nm))).sort((a, b) => Math.abs(base(a).length - nm.length) - Math.abs(base(b).length - nm.length));
  return near.length ? near.filter(w => base(w) === base(near[0])) : null;
}
function urLoadout(u, n, entry) {
  const ws = u.weapons || [], counts = new Map();
  if (GAME === "aos") { ws.forEach(w => counts.set(w.name, n)); return counts; } // AoS profiles are per model
  // one count per weapon name: a weapon with a ranged and a melee profile of the same name (Guardian Spear, Talon of Horus) is one item
  const add = (list, c, max) => [...new Set((list || []).map(w => w.name))].forEach(nm => counts.set(nm, max ? Math.max(counts.get(nm) || 0, c) : (counts.get(nm) || 0) + c));
  // wargear named in the list; anything it doesn't mention keeps the datasheet loadout (merged below)
  const listed = new Map();
  for (const g of (entry && entry.wargear) || []) { const m = String(g).match(/^\s*(\d+)\s*x?\s+(.+)$/i); for (const nm of new Set((urWeaponFor(ws, m ? m[2] : g) || []).map(w => w.name))) listed.set(nm, (listed.get(nm) || 0) + (m ? +m[1] : 1)); }
  {
    // "1 Nob and 9 Boyz models", "1 Szarekh – EPIC HERO", "2 Triarchal Menhirs"
    const comp = (u.composition || []).map(c => { const m = String(c).replace(/\s*[–—-]\s*(?:EPIC HERO|[A-Z][A-Z ]+)$/, "").match(/^\s*(\d+)(?:\s*-\s*(\d+))?\s+(.+?)(?:\s+models?)?\s*$/i); return m ? {lo: +m[1], hi: +(m[2] || m[1]), name: norm(m[3])} : null; }).filter(Boolean);
    const countFor = subj => {
      // "1 other Cadian Veteran Guardsman is equipped with": the datasheet states the number itself
      const own = subj.trim().match(/^(\d+|one|two)\s+/i); if (own) return Math.min(n, {one: 1, two: 2}[own[1].toLowerCase()] || +own[1]);
      if (/\b(this|every|each) model\b/i.test(subj) || !comp.length) return /\bthis model\b/i.test(subj) ? 1 : n;
      if (/\s+and\s+/.test(subj) && !/\band\b/i.test(comp.map(c => c.name).join("|"))) return Math.min(n, subj.replace(/^(every|each|the|all)\s+/i, "").split(/\s+and\s+/).reduce((t, part) => t + countFor(part), 0));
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
  if (!counts.size && !listed.size) ws.forEach(w => counts.set(w.name, n));
  if (listed.size) {
    // Work in equipment slots, then project the resolved quantity onto every profile.
    // A listed default is the quantity remaining after swaps. Never subtract swaps twice.
    const base = x => norm(String(x).split(/\s+[–-]\s+|:\s+/)[0]);
    const slots = new Map();
    for (const w of ws) {
      const key = base(w.name);
      if (!slots.has(key)) slots.set(key, {names: new Set(), initial: 0, named: 0, removed: 0, ranged: false, per: 1});
      const slot = slots.get(key);
      slot.names.add(w.name);
      if (!urIsMelee(w)) slot.ranged = true;
      slot.initial = Math.max(slot.initial, counts.get(w.name) || 0);
      slot.named = Math.max(slot.named, listed.get(w.name) || 0);
    }
    // The compiled rules run list items together: "one of the following:1 fusion pistol1 neuro disruptor".
    const options = (u.options || []).map(raw => String(raw).replace(/\s+/g, " ").replace(/([a-z’'*).:])(\d+ )/g, "$1 $2"));
    const swapOf = option => option.match(/^(.*?)\breplaced with:?\s+(.+)$/i) || option.match(/\breplace\s+(.+?)\s+with:?\s+(.+)$/i);
    // Shields and similar kit have no profile but still take a weapon's place, so they get a slot without a name.
    for (const option of options) for (const item of String((swapOf(option) || [])[2] || "").split(/,|\band\b|\s(?=\d+ )/)) {
      const key = norm(item.replace(/^\s*\d+\s+/, "")); if (!key || slots.has(key) || slots.has(key.replace(/s$/, ""))) continue;
      const named = ((entry && entry.wargear) || []).reduce((t, g) => { const m = String(g).match(/^\s*(\d+)\s*x?\s+(.+)$/i); return norm(m ? m[2] : g) === key ? t + (m ? +m[1] : 1) : t; }, 0);
      if (named) slots.set(key, {names: new Set(), initial: 0, named, removed: 0, ranged: null, per: 1});
    }
    // Match whole weapon names, longest first, so "heavy rifle" does not also consume "rifle".
    const keys = [...slots.keys()].filter(Boolean).sort((a,b) => b.length - a.length);
    const mentions = text => {
      let rest = " " + norm(text) + " ";
      return keys.filter(key => {
        const phrase = [" " + key + " ", " " + key + "s "].find(s => rest.includes(s));
        if (!phrase) return false;
        rest = rest.replaceAll(phrase, " ");
        return true;
      });
    };
    const copiesOf = (key, text) => { const m = (" " + norm(text) + " ").match(new RegExp(" ([1-6]) " + key + "s? ")); return m ? +m[1] : 1; };
    const swaps = []; // one entry per alternative: what comes off, and what goes on in its place
    for (const option of options) {
      const m = swapOf(option);
      // A swap can give a model several copies of one gun, for example two lascannons.
      const supplied = m ? m[2] : option;
      for (const key of mentions(supplied)) slots.get(key).per = Math.max(slots.get(key).per, copiesOf(key, supplied));
      if (!m) continue; // Equipment carried in addition leaves the default slot intact.
      const off = mentions(m[1]).filter(key => slots.get(key).initial).map(key => [key, copiesOf(key, m[1])]);
      if (off.length) for (const alt of supplied.split(/(?<!\band)\s+(?=\d+ )/i)) {
        const on = mentions(alt).map(key => [key, copiesOf(key, alt)]);
        if (on.length) swaps.push({off, on});
      }
    }
    for (const slot of slots.values()) {
      // Single vehicles often list multiple copies of a ranged weapon explicitly.
      const cap = n === 1 && slot.ranged ? 6 : n * slot.per;
      slot.named = Math.min(slot.named, Math.max(slot.initial, cap));
      slot.need = Math.max(0, slot.named - slot.initial);
    }
    // A gun offered in several places takes a slot the list has not already accounted for,
    // so settle the guns with the fewest possible places first.
    const room = key => { const x = slots.get(key); return Math.max(0, x.initial - x.removed - x.named); };
    const places = key => swaps.filter(x => x.on.some(([k]) => k === key));
    const settle = () => {
      for (const key of [...slots.keys()].filter(k => slots.get(k).need).sort((a,b) => places(a).length - places(b).length)) {
        for (const {off, on} of places(key)) {
          const copies = on.find(([k]) => k === key)[1];
          const times = Math.min(Math.ceil(slots.get(key).need / copies), Math.max(...off.map(([k,c]) => Math.ceil(room(k) / c))));
          if (!times) continue;
          for (const [k,c] of off) slots.get(k).removed += Math.min(times * c, room(k));
          for (const [k,c] of on) slots.get(k).need = Math.max(0, slots.get(k).need - times * c);
        }
      }
    };
    settle();
    // Some exports name the full squad's default beside the swap. Both can't be right; the swap is.
    if (n > 1) for (const [key, slot] of slots) if (slot.need && slot.need < n)
      for (const {off} of places(key)) for (const [k] of off) { const x = slots.get(k); if (x.named === n && x.initial === n) x.named = 0; }
    settle();
    const extras = [...slots.values()].filter(x => !x.initial && x.named);
    for (const {names, initial, named, removed, ranged} of slots.values()) {
      // Some exports list only one model's defaults. Reduce a default only for a linked
      // replacement or an explicit count which accounts for the whole slot.
      const other = extras.filter(x => x.ranged === ranged).reduce((t,x) => t + x.named, 0);
      const quantity = n > 2 && named && named === initial - 1 ? named : removed ? Math.max(named, initial - removed) : // the list's own count of a default is what is left
        named && named + other === initial ? named : Math.max(named, initial);
      for (const name of names) counts.set(name, quantity);
    }
    for (const [w, c] of [...counts]) if (!c) counts.delete(w);
  }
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
    if (!C.profileEligible(pw, tgt.unit, GAME)) continue;
    const base = String(w.name).split(/\s+[–-]\s+|:\s+/)[0];
    (groups.get(base) || groups.set(base, []).get(base)).push({weapon: pw, firers: c});
  }
  const target=urTargetOf(tgt),total=C.totalWounds(target);
  let dmg = 0;
  for (const opts of groups.values()) {
    let best = 0; for (const v of opts) { try { best = Math.max(best, C.resolve([v], target, GAME, {}, {}).expectedDamage); } catch (e) {} }
    dmg += best;
  }
  return Math.min(1, dmg / total);
}
function urDurability(u, n, leaders) {
  const target=C.parseTarget(u,GAME,{models:n,leaders}),total=C.totalWounds(target);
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
  if(benchmarkMode())return null;
  const x = metaFor(f, META_SYNC[GAME]); if (!x) return null;
  // A substring hit would count Meganobz as Nobz. Keep word boundaries even
  // in exports that run the end of a name straight into the point cost.
  const needle = " " + norm(name) + " ";
  const n = x.lists.filter(L => (" " + norm((L.text||"").replace(/(\d+)\s*(?:pts|points)\b/ig, " ")) + " ").includes(needle)).length;
  return {n, of:x.lists.length, period:x.stats?.range || META_SYNC[GAME]?.collected || "date unknown"};
}

// A great role match and an independent backup are different questions. Keep
// member ratings, but count a led unit just once when discussing available groups.
function urGroups(rows, rules) {
  const groups = new Map();
  for (const [i,r] of rows.entries()) {
    const key = r.e?.group == null ? "row-"+i : "group-"+r.e.group;
    if (!groups.has(key)) groups.set(key,{members:[], pts:0, priced:true});
    const group = groups.get(key);
    group.members.push(r);
    // Review rows include upgrades. A caller supplying only a base price
    // can still price an upgrade from the selected rules snapshot.
    group.pts += r.pts ?? 0;
    if (r.pts == null) group.priced = false;
    if (!r.price && GAME==="40k" && r.e?.enh && r.e.pts==null) {
      const {extra}=urCost({...r.e,unit:r.e.unit||{}},rules);
      if (extra==null) group.priced=false;
      else group.pts+=extra;
    }
  }
  const labels = new Map();
  return [...groups.values()].map(g => {
    const names = g.members.map(r=>r.name).join(" + ");
    const n = (labels.get(names)||0) + 1;
    labels.set(names,n);
    return {...g, name:names+(n>1?" #"+n:"")};
  });
}
function urCoverage(rows, rules) {
  const groups = urGroups(rows, rules);
  return urRoleKeys().map(role => {
    const scores = groups.map(g => ({name:g.name, score:Math.max(...g.members.map(x=>x.pcts[role]||0))}))
      .sort((a,b) => b.score - a.score);
    const candidates = scores.filter(x => role==="transport" ? x.score>0 : x.score>=60);
    const top = scores[0]?.score || 0, depth = candidates.length;
    const lvl = role==="transport" ? (depth>=2?"Good":depth?"Adequate":"None")
      : (scores[1]?.score>=75 || top>=92)?"Good":top>=60?"Adequate":top>=40?"Thin":"None";
    return {role,lvl,depth,best:candidates.slice(0,3).map(x=>x.name)};
  });
}

// ---------- review one list ----------
async function urReview(side, opts = {}) { // opts.ref: score against the reference units even when the other list is pasted (Compare to winning lists)
  const s = state(), m = side === "a" ? MATCH.a : MATCH.b, f = side === "a" ? s.fa : s.fb;
  const rules = side === "a" ? RS.a : RS.b, other = side === "a" ? MATCH.b : MATCH.a, ors = side === "a" ? RS.b : RS.a;
  if (!m || !m.found.length) return {error: "Paste a list for this army in Lists and analysis first."};
  if (!rules) return {error: "Official rules for this army aren't loaded yet."};
  await loadMeta();
  let targets, tkey, tdesc;
  if (!opts.ref && other && other.found.length) {
    const seen = new Set();
    targets = other.found.filter(o => (o.group==null || o.role==="bodyguard") &&
        !(o.unit.keywords || []).some(k => /^(faction terrain|fortification)$/i.test(k)))
      .map(o => {
        const models = o.models || urDefaultModels(o.unit);
        const leaders = leadersOf(other,o).map(l => {const en = enhAbility(ors,l); return {...l.unit, abilities:[...(l.unit.abilities||[]), ...(en ? [en]:[])]};});
        const label = o.unit.name+" ("+models+")"+(leaders.length?" · bodyguard only, led by "+leaders.map(l=>l.name).join(" + "):"");
        return {label, unit:o.unit, entry:o, models, leaders};
      })
      .filter(t=>!seen.has(t.label) && seen.add(t.label))
      .sort((a,b) => urPoints(b.unit,b.models,b.entry)-urPoints(a.unit,a.models,a.entry)).slice(0,8);
    tkey = "vs:" + JSON.stringify(targets.map(t=>[t.label,t.leaders,t.entry?.wargear,t.unit.name,s[side==="a"?"fb":"fa"]])); tdesc = `the opponent's list (${targets.map(t => t.label).join(", ")})`;
  } else { targets = await urTargets(); tkey = "ref"; tdesc = `reference units (${targets.map(t => t.label).join(", ")})`; }
  const pool = await urPool(f, rules, targets, tkey);
  const rows = [];
  for (const [i, e] of m.found.entries()) {
    const n = e.models || urDefaultModels(e.unit), price = urCost(e,rules), pts = price.amount;
    const lead = leadersOf(m, e).map(l => { const en = enhAbility(rules, l); return {...l.unit, abilities: [...(l.unit.abilities || []), ...(en ? [en] : [])]}; });
    const me = urMeasure(e.unit, n, pts, e, targets, lead);
    if (GAME === "40k" && e.role === "bodyguard" && lead.length) targets.forEach((t, k) => { for (const ml of [false, true]) { const g = urGroupAttack(m, e, t, ml); if (g) me.perT[k][ml ? "melee" : "ranged"] = Math.max(me.perT[k][ml ? "melee" : "ranged"], g.share); } });
    const pcts = Object.fromEntries(urRoleKeys().map(r => [r, urPct(pool, r, me.raw[r])]));
    const syn = urSynergy(m, e, rules);
    const score = r => Math.round(0.75 * pcts[r] + 0.25 * syn.score);
    const ranked = urRoleKeys().sort((a, b) => pcts[b] - pcts[a]);
    const better = r => pool.filter(p => p.name !== e.unit.name && p.pts <= Math.max(pts, 1) * 1.25 && urPct(pool, r, p.m.raw[r]) >= pcts[r] + 10)
      .map(p => ({name: p.name, pts: p.pts, pct: urPct(pool, r, p.m.raw[r]), leadable: m.found.some(o => (o.unit.leads || []).some(x => norm(x) === norm(p.name)))}))
      .sort((a, b) => b.pct - a.pct).slice(0, 3);
    rows.push({i, e, name: e.unit.name, n, pts, price, me, pcts, syn, score, ranked, better, seen: urInLists(f, e.unit.name)});
  }
  const coverage = urCoverage(rows,rules);
  // what a typical faction unit scores in its best role, with neutral synergy: the yardstick for "average pick"
  const bestOf = m => Math.max(...urRoleKeys().map(r => urPct(pool, r, m.raw[r])));
  const base = Math.round(pool.reduce((t, p) => t + 0.75 * bestOf(p.m) + 0.25 * 50, 0) / Math.max(1, pool.length));
  return {side, f, rows, coverage, tdesc, base, pool, targets, poolN: pool.length, key: GAME + "|" + side + "|" + f + "|" + JSON.stringify([s.da,s.db,s.ma,s.mb,s.ft,s.lay,s.fa,s.fb]) + "|" + !!s.benchmark + "|" + JSON.stringify(m.found.map(x=>[x.unit.name,x.models,x.group,x.role,x.enh,x.wargear,x.pts])) + "|" + tkey};
}



// ---------- attached units: leader + bodyguard (+ support) fight as one unit ----------
// buffs a leader gives the unit it leads (11th edition datasheets say "this unit" for the combined unit)
// "Pick one" rules: buffs inside one ability that offers a choice are alternatives, and when a datasheet says to
// "select one ... ability" (e.g. Abaddon's Warmaster), its (Aura) abilities are alternatives too. excl = choice group.
function urLeaderBuffs(lu) {
  const out = [], abs = lu.abilities || [];
  const pickAuras = abs.some(a => /select one\b[^.]{0,40}\babilit/i.test(String(a.text || "")));
  for (const a of abs) {
    const t = String(a.text || ""); if (!t || /^(leader|support|invulnerable save|deep strike|feel no pain)$/i.test(a.name || "")) continue;
    const aura = /\(aura\)/i.test(a.name || "");
    if (!aura && (!/(leading|this unit|this model.s unit|that unit|bodyguard)/i.test(t) || /this model.s (melee|ranged) attacks|^this model has/i.test(t))) continue;
    const hits = UR_BUFFS.filter(b => b.re.test(t));
    const choice = hits.length > 1 && /(select|choose|pick) one|one of the following|either\b|\bor\b/i.test(t);
    for (const b of hits) out.push({...b, cond: urCond(t, b), scope: urScope(t), from: `${lu.name}: ${a.name}`, excl: aura && pickAuras ? lu.name + ":aura" : choice ? lu.name + ":" + a.name : null});
  }
  return out;
}
function urGroupMembers(m, e) { return [e, ...leadersOf(m, e)]; }
// one combined volley from every member, with the leaders' unit-wide buffs applied (exact, resolved together)
function urGroupAttack(m, e, tgt, melee, extra = {}) {
  const mem = urGroupMembers(m, e), all = mem.slice(1).flatMap(l => urLeaderBuffs(l.unit)).filter(b => urApplies(b, tgt, melee, e.unit) === true);
  // always-on buffs, plus the best option from each pick-one group for this target
  const own = urOwnAlways(e.unit, mem[0].models || urDefaultModels(e.unit), tgt, melee);
  let buffs = [...own, ...all.filter(b => !b.excl)];
  for (const g of [...new Set(all.filter(b => b.excl).map(b => b.excl))]) {
    let best = null;
    for (const o of all.filter(b => b.excl === g)) { const r = urGroupResolve(mem, tgt, melee, [...buffs, o], extra); if (r && (!best || r.share > best.r.share)) best = {o, r}; }
    if (best) buffs = [...buffs, {...best.o, from: best.o.from + " (picked)"}];
  }
  const r = urGroupResolve(mem, tgt, melee, buffs, extra);
  if (r && own.length) r.applied = [...new Set([...r.applied, ...own.map(b => `${b.label} (${b.from})`)])];
  return r;
}
function urGroupResolve(mem, tgt, melee, buffs, extra) {
  const mods = Object.assign({}, ...buffs.map(b => b.mods || {}), extra), tw = buffs.filter(b => b.tweak).map(b => b.tweak);
  const tweak = tw.length ? w => tw.reduce((x, f) => f(x), w) : null;
  const vol = [], weapons = [];
  for (const x of mem) { const a = urAttackCounts(x.unit, urLoadout(x.unit, x.models || urDefaultModels(x.unit), x), tgt, melee, mods, tweak); if (a) { vol.push(...a.vol); weapons.push(...a.weapons); } }
  if (!vol.length) return null;
  const target = urTargetOf(tgt); let r; try { r = C.resolve(vol, target, GAME, mods, {}); } catch (er) { return null; }
  const total = C.totalWounds(target);
  return {exp: r.expectedDamage, share: Math.min(1, r.expectedDamage / total), pDestroy: r.pDestroy, total, mods, vol, weapons, applied: [...new Set((r.steps || []).flatMap(x => (x.probs && x.probs.applied) || []))], buffs: buffs.map(b => `${b.label} (${b.from})`)};
}
const urBest = (f) => { const a = f(false), b = f(true); return b && (!a || b.share > a.share) ? {...b, mode:"melee"} : a && {...a, mode:"shooting"}; };
// "Together" box under an attached unit: what the leaders add, and what the combined unit does to the opponent's biggest units
function urTogether(side, m, e) {
  const ls = leadersOf(m, e), lines = [];
  for (const l of ls) for (const a of [...(l.unit.abilities || []), ...(l.enhRule ? [l.enhRule] : [])]) {
    const t = String(a.text || ""); if (!t || /^(leader|support|invulnerable save|deep strike|feel no pain|scouts|infiltrators)$/i.test(a.name || "")) continue;
    if (/(leading|this unit|this model.s unit|that unit|bodyguard)/i.test(t)) lines.push(`<li><b>${esc(l.unit.name)}: ${esc(a.name)}</b> <span class="src">${esc(clip(t.replace(/\s+/g, " "), 220))}</span></li>`);
  }
  const om = MATCH[side === "a" ? "b" : "a"]; let maths = "";
  if (om && om.found.length && GAME === "40k") {
    const seen = new Set(), tg = om.found.filter(o => (o.group == null || o.role === "bodyguard") && !seen.has(o.unit.name) && seen.add(o.unit.name)).sort((x, y) => urPoints(y.unit, y.models || 1) - urPoints(x.unit, x.models || 1)).slice(0, 3)
      .map(o => ({label: o.unit.name, unit: o.unit, entry: o, models: o.models || urDefaultModels(o.unit), leaders: leadersOf(om, o).map(l => l.enhRule ? {...l.unit, abilities:[...(l.unit.abilities || []), l.enhRule]} : l.unit)}));
    const rows = tg.map(t => { const alone = urBest(ml => urAttack(e.unit, e.models || urDefaultModels(e.unit), e, t, ml)), both = urBest(ml => urGroupAttack(m, e, t, ml));
      return both ? `<li>vs ${esc(t.label)}: <b>${pct(both.share)}</b> of wounds removed on average${t.entry.group != null ? " (bodyguard only)" : ""} <span class="src">(${esc(e.unit.name)} alone ${pct(alone ? alone.share : 0)}, ${both.mode})</span></li>` : ""; }).join("");
    if (rows) maths = `<div class="src" style="margin-top:4px"><b>Together, in one activation</b> (leader weapons added, unit-wide buffs applied; enemy leaders protect their unit)</div><ul>${rows}</ul>`;
  }
  return `<div class="tog"><div class="src"><b>What the attached unit${ls.length > 1 ? "s add" : " adds"}</b></div>${lines.length ? `<ul>${lines.slice(0, 6).join("")}</ul>` : `<p class="src">No abilities that affect the unit it joins.</p>`}${maths}</div>`;
}
// best bodyguard for each leader in the list, by average share of the opponent's units destroyed together
function urAttachSuggest(R) {
  const m = MATCH[R.side]; if (!m || GAME !== "40k" || !R.targets || !R.targets.length) return [];
  const out = [], tg = R.targets.slice(0, 4);
  const score = (B, L) => { const fake = {found: m.found.map(x => x === L ? {...x, group: -7, role: "leader"} : x === B ? {...x, group: -7, role: "bodyguard"} : x.group === -7 ? {...x, group: null} : x)};
    const bb = fake.found[m.found.indexOf(B)]; return tg.reduce((t, x) => { const a = urBest(ml => urGroupAttack(fake, bb, x, ml)); return t + (a ? a.share : 0); }, 0) / tg.length; };
  for (const L of m.found.filter(x => (x.unit.leads || []).length && x.role !== "bodyguard")) {
    const opts = m.found.filter(b=>canAttach(m,L,b));
    if (!opts.length) continue;
    const cur = L.group != null ? m.found.find(b => b.group === L.group && b.role === "bodyguard") : null;
    const scored = opts.map(b => {
      const taken = leadersOf(m, b).filter(x => x !== L && isSupport(x.unit) === isSupport(L.unit)).length;
      return {b, v: score(b, L), taken};
    }).sort((x, y) => y.v - x.v);
    const best = scored.find(x => canAttach(m,L,x.b)), now = cur ? scored.find(x => x.b === cur) : null;
    if (!best) continue;
    const FQ = urFreqFor(R.f), uses = FQ && FQ.leaderUses ? FQ.leaderUses[L.unit.name] || 0 : 0, real = b => uses >= 3 && FQ.pairs[L.unit.name] ? {n: FQ.pairs[L.unit.name][b] || 0, of: uses} : null;
    const pop = uses >= 3 && FQ.pairs[L.unit.name] ? Object.entries(FQ.pairs[L.unit.name]).filter(([b]) => opts.some(o => o.unit.name === b)).sort((a, b) => b[1] - a[1])[0] : null;
    if (!cur) out.push({leader: L.unit.name, to: best.b.unit.name, v: best.v, now: null, taken: best.taken, real: real(best.b.unit.name), pop: pop && pop[0] !== best.b.unit.name ? {to: pop[0], n: pop[1], of: uses} : null});
    else if (best.b !== cur && best.v > (now ? now.v : 0) + 0.05) out.push({leader: L.unit.name, to: best.b.unit.name, v: best.v, now: now ? now.v : 0, from: cur.unit.name, taken: best.taken, real: real(best.b.unit.name), cur: real(cur.unit.name)});
  }
  return out.slice(0, 4);
}
// ---------- when no single unit answers a target: wargear options, buffs in the army, two activations ----------
const UR_NUM = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6};
// parse the datasheet's "Wargear options" into swaps the maths can try
function urOptions(u, n) {
  if (GAME === "aos") return [];
  const lines = (u.options || []).map(String), foot = lines.find(l => /cannot select the same weapon/i.test(l)) || "";
  const cap = /more than twice/i.test(foot) ? 2 : /more than once/i.test(foot) ? (/unless this unit contains (\d+) models/i.test(foot) && n >= +RegExp.$1 ? 2 : 1) : 99;
  const out = [];
  for (const l of lines) {
    if (/^\*|cannot select the same weapon/i.test(l)) continue;
    const num = w => UR_NUM[String(w).toLowerCase()] || +w || 1;
    let k = 1, m;
    if ((m = l.match(/for every (\d+) models[^,]*,\s*up to (\w+)/i))) k = Math.floor(n / +m[1]) * num(m[2]);
    else if ((m = l.match(/^up to (\w+)/i))) k = Math.min(n, num(m[1]));
    else if (/^(any number|all|every|each)\b/i.test(l)) k = n;
    let rep = null;
    if ((m = l.match(/have (?:their|its) (.+?) replaced with/i)) || (m = l.match(/[’']s? (.+?) can be replaced with/i))) rep = m[1];
    else if (!/can be equipped with/i.test(l)) continue;
    const body = l.replace(/\*/g, "").split(/following:?|replaced with|equipped with/i).pop();
    const choices = [];
    for (const part of (body.match(/\d+\s+[^\d]+/g) || [body]).map(x => x.trim().replace(/\.$/, ""))) {
      const ws = part.split(/\s+and\s+/).map(x => { const mm = x.trim().match(/^(\d+)?\s*(.+)$/); const w = urWeaponFor(u.weapons || [], mm[2].replace(/s$/, "")); return w ? {names: w.map(z => z.name), per: +mm[1] || 1} : null; }).filter(Boolean);
      if (ws.length) choices.push({label: part, ws});
    }
    if (choices.length) out.push({line: l, k, rep: rep ? (urWeaponFor(u.weapons || [], rep) || []).map(z => z.name) : [], choices, capped: /\*/.test(l) ? cap : 99});
  }
  return out;
}
// greedy best wargear for one target: try each option line, fill its slots with the best choice (respecting "not more than twice")
function urBestWargear(u, n, entry, tgt) {
  const opts = urOptions(u, n); if (!opts.length) return null;
  const score = c => Math.max(...[false, true].map(ml => { const a = urAttackCounts(u, c, tgt, ml); return a ? a.share : 0; }));
  let counts = new Map(urLoadout(u, n, entry)), best = score(counts), base = best; const picks = [];
  for (const o of opts) {
    const used = new Map();
    for (let slot = 0; slot < o.k; slot++) {
      let top = null;
      for (const ch of o.choices) {
        if ((used.get(ch.label) || 0) >= o.capped) continue;
        const c = new Map(counts);
        if (o.rep.length) { if (!o.rep.some(r => (c.get(r) || 0) > 0)) continue; o.rep.forEach(r => c.set(r, Math.max(0, (c.get(r) || 0) - 1))); }
        ch.ws.forEach(w => w.names.forEach(nm => c.set(nm, (c.get(nm) || 0) + w.per)));
        const v = score(c); if (v > best + 0.005 && (!top || v > top.v)) top = {v, c, ch};
      }
      if (!top) break;
      counts = top.c; best = top.v; used.set(top.ch.label, (used.get(top.ch.label) || 0) + 1);
    }
    for (const [lbl, c] of used) picks.push(c > 1 ? `${c}x ${lbl.replace(/^1\s+/, "")}` : lbl.replace(/^1\s+/, ""));
  }
  return picks.length ? {share: best, base, picks, counts} : null;
}
// buffs this army actually has: selected detachment rules and stratagems, and abilities of units in the list
const UR_BUFFS = [
  {key: "rrh", label: "re-roll hits", re: /re-?roll (?:(?:the|that) hit roll|hit rolls)\b(?!\s+of\s+1\b)/i, mods: {rerollHits: "all"}},
  {key: "rrh1", label: "re-roll hit rolls of 1", re: /re-?roll (?:a |the |that )?hit rolls? of 1\b/i, mods: {rerollHits: "ones"}},
  {key: "rrw", label: "re-roll wounds", re: /re-?roll (the|that) wound roll|re-?roll wound rolls/i, mods: {rerollWounds: "all"}},
  {key: "rrw1", label: "re-roll wound rolls of 1", re: /re-?roll a wound roll of 1/i, mods: {rerollWounds: "ones"}},
  {key: "h1", label: "+1 to hit", re: /add 1 to (the )?hit rolls?|\+1 to (the )?hit rolls?/i, mods: {hit: 1}},
  {key: "w1", label: "+1 to wound", re: /add 1 to (the )?wound rolls?|\+1 to (the )?wound rolls?/i, mods: {wound: 1}},
  {key: "ap", label: "+1 AP", re: /improve the armou?r penetration characteristic[^.]{0,40}by 1|add 1 to the armou?r penetration|improve the rend characteristic[^.]{0,30}by 1|\+1 AP\b/i, mods: {ap: 1}},
  {key: "str", label: "+1 Strength", re: /add 1 to the strength characteristic|\+1 S\b(?!['’])/i, mods: {strength: 1}},
  {key: "atk", label: "+1 Attack", re: /add 1 to the attacks characteristic|\+1 A\b(?!['’])/i, mods: {attacks: 1}},
  {key: "lh", label: "Lethal Hits", re: /\[?lethal hits\]?/i, mods: {lethal: true}},
  {key: "sh", label: "Sustained Hits 1", re: /\[?sustained hits 1\]?/i, mods: {sustained: 1}},
  {key: "dev", label: "Devastating Wounds", re: /\[?devastating wounds\]?/i, mods: {dev: true}},
  {key: "c5", label: "critical hits on 5+", re: /critical hit on (an unmodified )?(hit roll of )?5\+|unmodifi?ed hit roll of 5\+[^.]{0,30}critical/i, mods: {critHitOn: 5}},
  {key: "ic", label: "Ignores Cover", re: /\[?ignores cover\]?/i, mods: {ignoresCover: true}},
  {key: "dmg", label: "+1 Damage", re: /add 1 to the damage characteristic|improve the damage characteristic[^.]{0,40}by 1|\+1 D\b(?!['’])/i, mods: {extraDamage: 1}},
  // Age of Sigmar wording
  {key: "rend", label: "+1 Rend", re: /add 1 to the rend characteristic/i, mods: {ap: 1}},
  {key: "c2", label: "Crit (2 Hits)", re: /crit \(2 hits\)/i, mods: {sustained: 1}},
  {key: "cm", label: "Crit (Mortal)", re: /crit \(mortal\)/i, mods: {dev: true}},
  {key: "caw", label: "Crit (Auto-wound)", re: /crit \(auto-?wound\)/i, mods: {lethal: true}}];
// what a rule needs before it applies: target keywords and charging/stationary are checked; anything else is "situational"
function urCond(t, buff) {
  t = String(t || ""); const c = {kw: null, charged: false, stationary: false, situational: false};
  // The two Green Tide clauses name different recipients and triggers.
  const tide = t.match(/(friendly BOYZ units[’']? melee attacks have \[?sustained hits 1\]?\.?)\s*[^.]*?(if a friendly ORKS INFANTRY unit made a charge move this turn[^.]+)/i);
  if (tide && buff) t = buff.key === "sh" ? tide[1] : tide[2];
  if (/if a friendly ORKS INFANTRY unit made a charge move/i.test(t)) c.akw = "ORKS INFANTRY";
  if (/while a NECRONS CHARACTER model is leading this unit/i.test(t)) c.ledByNecrons = true;
  // A rule may give one unconditional effect and a second effect when riled up.
  // Check the text before this effect, so the later condition cannot gate both.
  if (/\briled up\b/i.test(buff ? t.slice(0, t.search(buff.re)) : t)) c.riled = c.situational = true;
  if (/\bdestroyer cult\b/i.test(t) && /\bclosest eligible target\b/i.test(t)) c.closestUnlessCult = true;
  const kw = t.match(/(?:targets?|against|attacks? (?:that )?target)\s+(?:an?\s+|one\s+)?(?:enemy\s+)?((?:monster|vehicle|infantry|character|titanic|fly|psyker|walker|mounted|beast)(?:\s+or\s+(?:monster|vehicle|infantry|character|titanic|fly|psyker|walker|mounted|beast))*)\b/i);
  if (kw) c.kw = kw[1].toUpperCase().split(/\s+OR\s+/);
  if (/made a charge move|charged this turn|that charged|after it charges|if it charged/i.test(t)) c.charged = true;
  if (/remained stationary|did not move|has not moved/i.test(t)) c.stationary = true;
  if (/within (\d+|half)|below (its )?(starting|half)|objective|battle-shocked|wholly within|first time|if your army|onslaught|while this unit is (not )?in|is engaged|controlled by/i.test(t)) c.situational = true;
  // who may use it: "TARGET: One friendly ADEPTUS ASTARTES VEHICLE unit (excluding WALKER units)", "each time a DREADNOUGHT model makes an attack"
  const tg = t.match(/TARGET:\s*(?:one|that|up to \w+|each)?\s*(?:other\s+)?(?:friendly\s+)?([A-Za-z'’\- \/]+?)\s+units?\b(?:[^(\n]*?\(excluding ([^)]+)\))?/i)
    || t.match(/while (?:an? )?friendly ([A-Za-z'’\- \/]+?) units?\s*\(excluding ([^)]+)\)/i)
    || t.match(/when an? friendly ([A-Za-z'’\- \/]+?) unit\s*(?:\(excluding ([^)]+)\)\s*)?is selected to (?:fight|shoot)/i);
  if (tg && tg[1].includes("/")) c.anames = tg[1].split("/").map(x => x.trim().toUpperCase().replace(/S$/, "")).filter(Boolean);
  else if (tg && !/^(?:one|that|your|this|the|selected|enemy)$/i.test(tg[1].trim())) c.akw = tg[1].trim().toUpperCase();
  if (tg && tg[2]) c.anot = tg[2].toUpperCase().replace(/\bUNITS?\b/g, "").split(/\s*(?:\/|,|\bOR\b|\bAND\b)\s*/).map(x => x.trim().replace(/S$/, "")).filter(Boolean);
  const em = t.match(/each time an? ([A-Z][A-Z'\- ]+[A-Z]) model (?:in this unit |from your army )?makes an? (?:\w+ )?attack/);
  if (em) c.akw = em[1];
  // "Attacks made by friendly Blood Claws/Thunderwolf Cavalry/Wulfen units have ..."
  const an = t.match(/(?:attacks made by|each time (?:a model in )?an?|^|\.\s+)\s*friendly ([A-Za-z'’\- \/]+?) (?:units?|models?)\b/i);
  if (an && /\//.test(an[1])) c.anames = an[1].split("/").map(x => x.trim().toUpperCase().replace(/S$/, "")).filter(Boolean);
  else if (an) c.akw = c.akw || an[1].trim().toUpperCase();
  // "[Lethal Hits: Character/Monster/Vehicle]" only counts against those targets; "non-Monster/Vehicle" excludes them
  const kl = t.match(/\[(?:lethal hits|sustained hits \d|devastating wounds)\s*:\s*(non-)?([A-Za-z\/ ]+)\]/i);
  if (kl && kl[1]) c.tnot = kl[2].toUpperCase().split("/").map(x => x.trim().replace(/S$/, ""));
  else if (kl && !c.kw) c.kw = kl[2].toUpperCase().split("/").map(x => x.trim());
  // which targets it can't be used against: "targets an enemy unit (excluding MONSTERS)"
  const tx = t.match(/target(?:s|ing)? (?:an? |one )?(?:enemy )?units?\s*\(excluding ([^)]+)\)/i);
  if (tx) c.tnot = tx[1].toUpperCase().replace(/\bUNITS?\b/g, "").split(/\s*(?:\/|,|\bOR\b|\bAND\b)\s*/).map(x => x.trim().replace(/S$/, "")).filter(Boolean);
  return c;
}
// does the attacking unit carry every keyword the buff asks for ("ADEPTUS ASTARTES VEHICLE") and none it excludes?
function urAttackerOk(c, att) {
  if (!att) return true;
  if (c.ledByNecrons && !att.ledByNecrons) return false;
  const kws = [...(att.keywords || []), ...(att.faction_keywords || []), att.name || "", ...(att.faction ? [att.faction] : [])].map(k => String(k).toUpperCase().replace(/[’`]/g, "'")).sort((a, b) => b.length - a.length);
  const has = k => kws.some(x => x === k || x.replace(/S$/, "") === k);
  // No board distances are available to establish a closest eligible target.
  if (c.closestUnlessCult && !has("DESTROYER CULT")) return false;
  if (c.anot && c.anot.some(has)) return false;
  if (c.anames && !c.anames.some(n => has(n) || String(att.name || "").toUpperCase().replace(/S$/, "") === n || String(att.name || "").toUpperCase().startsWith(n))) return false;
  if (c.akw) {
    let rest = " " + c.akw.replace(/[’]/g, "'") + " ";
    for (const k of kws) if (k) rest = rest.split(" " + k + " ").join(" ").split(" " + k.replace(/S$/, "") + " ").join(" ");
    rest = rest.replace(/\b(FRIENDLY|UNIT|UNITS|MODEL|MODELS|OTHER|YOUR|ARMY)\b/g, "").trim();
    if (rest && /[A-Z]/.test(rest)) return false;
  }
  return true;
}
// does a buff apply to this attack? true, false, or "situational"
function urApplies(b, tgt, melee, att) {
  const c = b.cond || {};
  if (c.kw && !c.kw.some(k => (tgt.unit.keywords || []).map(x => x.toUpperCase()).includes(k))) return false;
  if (c.tnot && c.tnot.some(k => (tgt.unit.keywords || []).map(x => x.toUpperCase().replace(/S$/, "")).includes(k))) return false;
  if (!urAttackerOk(c, att)) return false;
  if (c.charged && !melee) return false;
  if (c.stationary && melee) return false;
  if (/melee/i.test(b.scope || "") && !melee) return false;
  if (/ranged|shoot/i.test(b.scope || "") && melee) return false;
  return c.situational || c.charged || c.stationary ? "situational" : true;
}
const urScope = t => /\bmelee (attack|weapon)/i.test(t) && !/ranged/i.test(t) ? "melee" : /\branged (attack|weapon)|shooting phase/i.test(t) && !/melee|fight phase/i.test(t) ? "ranged" : "";
// a stratagem used in only one of the two phases can't help in the other, whatever its effect text says
const urPhaseScope = x => /^\s*fight phase\s*$/i.test(x.phase || "") ? "melee" : /^\s*shooting phase\s*$/i.test(x.phase || "") ? "ranged" : "";
// defensive effects a target's stratagem can add
const UR_DEFS = [
  {label: "-1 Damage", re: /subtract 1 from the damage characteristic|-1 D\b(?!['’])/i, d: {dr: 1}},
  {label: "-1 to be wounded", re: /subtract 1 from the wound roll|-1 to (the )?wound rolls?/i, d: {wound: -1}},
  {label: "-1 to be hit", re: /subtract 1 from the hit roll|-1 to (the )?hit rolls?/i, d: {hit: -1}},
  {label: "Feel No Pain", re: /feel no pain (\d)\+(?!(?: ability)? against (?:mortal|psychic|attacks))/i, d: m => ({fnp: +m[1]})},
  {label: "invulnerable save", re: /(\d)\+ invulnerable save/i, d: m => ({invuln: +m[1]})},
  {label: "benefit of cover", re: /benefit of cover/i, d: {cover: true}},
  {label: "worse AP", re: /worsen the armou?r penetration characteristic[^.]{0,40}by 1/i, d: {ap: -1}},
  {label: "+1 save", re: /add 1 to save rolls/i, d: {ap: -1}},
  {label: "ward", re: /ward \((\d)\+\)/i, d: m => ({fnp: +m[1]})}];
// AoS core abilities every army can use (Warhammer Age of Sigmar core rules, 4th edition)
const AOS_CORE_DEF = [{name: "All-out Defence", cp: "1", text: "Add 1 to save rolls for the target."}];
const AOS_CORE_ATK = [{name: "All-out Attack", cp: "1", text: "Add 1 to hit rolls for the target's attacks."}];
function urDefend(target, d) {
  const t = {...target, def: {...(target.def || {})}};
  if (d.dr) t.dr = Math.max(t.dr || 0, d.dr);
  if (d.fnp) t.fnp = t.fnp ? Math.min(t.fnp, d.fnp) : d.fnp;
  if (d.invuln) t.invuln = t.invuln ? Math.min(t.invuln, d.invuln) : d.invuln;
  if (d.wound) t.def.wound = Math.min(t.def.wound || 0, d.wound);
  if (d.hit) { t.def.hitRanged = Math.min(t.def.hitRanged || 0, d.hit); t.def.hitMelee = Math.min(t.def.hitMelee || 0, d.hit); }
  return t;
}
// defensive auras in the defending army ("while a friendly X unit is within 6" of this model ... subtract 1 from the
// hit roll"). They need the target to be in range, so they are reported as a conditional figure, never assumed.
function urDefAuras(side, tgt, att) {
  const m = MATCH[side]; if (!m || !tgt || !tgt.unit) return [];
  const kws = (tgt.unit.keywords || []).map(k => norm(k)), akws = ((att && att.keywords) || []).map(k => norm(k)), out = [];
  for (const e of m.found || []) for (const a of e.unit.abilities || []) {
    const t = String(a.text || ""), rng = t.match(/(wholly )?within (\d+)"/);
    if (!rng || !(/\(aura\)/i.test(a.name || "") || /while an? (friendly|enemy)\b/i.test(t))) continue;
    if (/battle-shocked|afflicted|contagion range|psychic attack|mortal wounds/i.test(t)) continue;
    const enemy = /while an enemy unit/i.test(t);
    if (enemy) {
      // the aura weakens attackers near it: the attacker must be in range (and not excluded, e.g. MONSTERS and VEHICLES)
      const ex = t.match(/enemy unit \(excluding ([^)]+)\)/i);
      if (ex && ex[1].split(/\s*(?:,|and|or|\/)\s*/).some(w => akws.some(k => k.includes(norm(w).replace(/s$/, ""))))) continue;
    } else {
      if (!/friendly\b/i.test(t)) continue;
      const kwm = t.match(/friendly ([A-Za-z’' \-]+?) (?:units?|models?) (?:\(|is|are|that|within|while)/i);
      if (kwm) { const words = kwm[1].replace(/\b(other|another|of your|your)\b/gi, "").trim(); if (words && !words.split(/\s+/).every(w => kws.some(k => k.includes(norm(w).replace(/s$/, ""))))) continue; }
      if (e.unit === tgt.unit && /\bother\b|another/i.test(t)) continue;
    }
    const d = {}, labels = [];
    for (const D of UR_DEFS) { const mm = t.match(D.re); if (mm) { Object.assign(d, typeof D.d === "function" ? D.d(mm) : D.d); labels.push(D.label); } }
    if (/invulnerable save against ranged/i.test(t) || /ranged attack/i.test(t)) d.rangedOnly = true;
    if (labels.length) out.push({name: `${e.unit.name}: ${String(a.name).replace(/\s*\(aura\)\s*/i, "")}`, range: +rng[2], wholly: !!rng[1], enemy, d, labels,
      scope: /melee attack/i.test(t) ? "melee" : d.rangedOnly ? "ranged" : urScope(t)});
  }
  return out;
}
// the defending army's stratagems usable in the attacker's turn, with the defensive effects they give
function urDefStrats(side) {
  const rs = RS[side], det = state()["d" + side]; if (!rs) return [];
  const out = [];
  // Age of Sigmar: the core All-out Defence plus defensive battle traits and the chosen battle formation
  const pool = GAME === "aos" ? [...AOS_CORE_DEF, ...(rs.faction_rules || []).filter(x => x.kind === "Battle Traits" || x.group === det).map(x => ({name: x.name, cp: "rule", text: x.text}))]
    : String(det || "").split(" + ").flatMap(n => (rs.stratagems || []).filter(z => z.detachment === n));
  for (const x of pool) {
    if (/^your turn/i.test(x.turn || "")) continue;
    const t = String(x.text || ""), d = {}, labels = [];
    for (const D of UR_DEFS) { const m = t.match(D.re); if (m) { Object.assign(d, typeof D.d === "function" ? D.d(m) : D.d); labels.push(D.label); } }
    if (labels.length) out.push({name: x.name, cp: x.cp, d, labels, cond: urCond(t), scope: urPhaseScope(x) || urScope(t)});
  }
  return out;
}
function urBuffSources(side) {
  const rs = RS[side], s = state(), det = s["d" + side], m = MATCH[side], found = {};
  const add = (b, src) => ((found[b.key] ||= {...b, from: []}).from.includes(src) || found[b.key].from.push(src));
  const scan = (txt, src, strat = false, phase = "") => { for (const b of UR_BUFFS) if (b.re.test(String(txt || ""))) { const k = b.key + "|" + src; found[k] = {...b, from: [src], cond: urCond(txt, b), scope: phase || urScope(txt), strat}; } };
  if (rs && GAME !== "aos") {
    for (const n of String(det || "").split(" + ")) { const d = (rs.detachments || []).find(x => x.name === n); if (!d) continue;
      d.abilities.forEach(a => scan(a.text, `${d.name} rule`));
      (rs.stratagems || []).filter(x => x.detachment === n && !/^opponent/i.test(x.turn || "")).forEach(x => scan(x.text, `${x.name} (${x.cp} CP)`, true, urPhaseScope(x))); }
  } else if (rs) { (rs.faction_rules || []).filter(x => x.kind === "Battle Traits" || x.group === det).forEach(x => scan(x.text, x.name)); AOS_CORE_ATK.forEach(x => scan(x.text, `${x.name} (${x.cp} CP)`, true)); }
  // unit abilities: army-wide or "friendly unit" effects help anyone; otherwise only the unit itself (or the unit its leader joins)
  const own = [];
  for (const e of (m && m.found) || []) for (const a of e.unit.abilities || []) if (a && a.text && !/^(invulnerable save|deep strike|scouts|leader|feel no pain)/i.test(a.name || "")) {
    if (/\(aura\)/i.test(a.name || "") && /friendly\b/i.test(a.text) || /friendly\b.*\bunits?\b/i.test(a.text) && !/^while this model is leading|this unit\b(?![^.]*friendly)/i.test(a.text)) scan(a.text, `${e.unit.name}: ${a.name}`);
    else for (const b of UR_BUFFS) if (b.re.test(a.text)) own.push({...b, cond: urCond(a.text, b), scope: urScope(a.text), unit: e.unit.name, group: e.group, from: [`${e.unit.name}: ${a.name} (own unit)`]});
  }
  return {general: Object.values(found), own};
}
// what the list could do to one enemy target beyond its best single unit
function urBeyondOne(R, tgt) {
  const side = R.side, rows = [], done = new Set();
  const mm = MATCH[side];
  for (const r of R.rows) { if (done.has(r.name + r.n) || (r.e.group != null && r.e.role !== "bodyguard")) continue; done.add(r.name + r.n);
    const grp = mm && r.e.role === "bodyguard" && leadersOf(mm, r.e).length;
    for (const melee of [false, true]) { const a = grp ? urGroupAttack(mm, r.e, tgt, melee) : urAttack(r.e.unit, r.n, r.e, tgt, melee); if (a) rows.push({r: grp ? {...r, name: [r.name, ...leadersOf(mm, r.e).map(l => l.unit.name)].join(" + ")} : r, melee, a}); } }
  rows.sort((x, y) => y.a.share - x.a.share);
  const out = {single: rows[0] ? {by: rows[0].r.name, share: rows[0].a.share, mode: rows[0].melee ? "melee" : "shooting"} : null};
  // 1. wargear options on units already in the list (only when the list didn't name their wargear)
  const gear = [];
  for (const r of R.rows) { if (((r.e.wargear || []).length && !r.e.gearSource) || done.has("g" + r.name)) continue; done.add("g" + r.name);
    const g = urBestWargear(r.e.unit, r.n, r.e, tgt); if (g && g.share > g.base + 0.08) gear.push({by: r.name, n: r.n, ...g}); }
  out.gear = gear.sort((a, b) => b.share - a.share).slice(0, 2);
  // 2. two activations into the same target (exact, both volleys resolved together; a unit can't be used twice)
  const top = rows.filter((x, i, a) => a.findIndex(y => y.r.e === x.r.e) === i).slice(0, 5), target = urTargetOf(tgt);
  let pair = null;
  for (let i = 0; i < top.length; i++) for (let j = i + 1; j < top.length; j++) {
    let res; try { res = C.resolve([...top[i].a.vol, ...top[j].a.vol], target, GAME, {}, {}); } catch (e) { continue; }
    const sh = Math.min(1, res.expectedDamage / (C.totalWounds(target)));
    if (!pair || res.pDestroy > pair.p || (res.pDestroy === pair.p && sh > pair.share)) pair = {a: top[i], b: top[j], p: res.pDestroy, share: sh};
  }
  out.pair = pair && {by: [pair.a.r.name + (pair.a.melee ? " (melee)" : ""), pair.b.r.name + (pair.b.melee ? " (melee)" : "")], share: pair.share, p: pair.p};
  // 3. buffs the army has, applied to its best single attacker
  const buffs = [];
  const BS = urBuffSources(side), att = rows[0] && rows[0].r;
  const mine = att ? BS.own.filter(b => b.unit === att.name || (att.e.group != null && b.group === att.e.group)) : [];
  if (rows[0]) for (const b of [...BS.general, ...mine]) {
    const ok = urApplies(b, tgt, rows[0].melee, rows[0].r.e.unit); if (!ok) continue;
    const a = urAttackCounts(rows[0].r.e.unit, urLoadout(rows[0].r.e.unit, rows[0].r.n, rows[0].r.e), tgt, rows[0].melee, b.mods || {});
    if (a && a.share > rows[0].a.share + 0.04) buffs.push({label: b.label + (b.cond.riled ? " when riled up" : ok === "situational" ? " (situational)" : ""), from: b.from.slice(0, 2), share: a.share, by: rows[0].r.name});
  }
  out.buffs = buffs.sort((a, b) => b.share - a.share).slice(0, 3);
  return out;
}


// ---------- what this army's mission rewards (from the scoring text it will actually play) ----------
const UR_MISSION_CUES = [
  {re: /control|hold|contest|objective/i, roles: {holder: 1, anvil: 0.6}, why: "holding objectives"},
  {re: /destroy|destroyed|slain|kill/i, roles: {hammer: 1, ranged: 0.8}, why: "destroying units"},
  {re: /action|sabotage|perform|search|recover|extract|nugget|sliver|base camp/i, roles: {skirmisher: 1, screen: 0.7}, why: "actions with cheap units"},
  {re: /opponent's (territory|deployment|home)|enemy territory|enemy deployment|table quarter|battlefield quarter|corner|wholly outside your territory/i, roles: {harasser: 1, skirmisher: 0.6}, why: "reaching enemy or distant areas"},
  {re: /more (objectives|units)|than your opponent/i, roles: {holder: 0.5, screen: 0.5}, why: "out-numbering on objectives"},
  {re: /hero|character|general/i, roles: {support: 0.5}, why: "using heroes"}];
function urMissionText(side) {
  const d = typeof deck === "function" ? deck() : null, s = state(); if (!d) return null;
  if (d.battleplans) {
    const bp = typeof aosPlan === "function" ? aosPlan(s.lay) : null, cards = typeof aosCards === "function" ? aosCards(s["m" + side]) : [];
    const parts = [...(bp ? d.battleplans[bp].scoring.map(l => l.what) : []), ...cards.flatMap(c => d.battle_tactics[c].tactics.map(t => t[2]))];
    return parts.length ? {name: [bp, ...cards].filter(Boolean).join(" + "), text: parts} : null;
  }
  const p = typeof primaryFor === "function" ? primaryFor(s["m" + side], s["m" + (side === "a" ? "b" : "a")]) : null;
  return p && d.primaries[p] ? {name: p, text: d.primaries[p].map(l => `${l.what} (${l.vp} VP)`)} : null;
}
function urMissionNeeds(side) {
  const M = urMissionText(side); if (!M) return null;
  // VP-weighted cue counts per role; the two strongest roles are what this mission mainly rewards
  const raw = Object.fromEntries(urRoleKeys().map(r => [r, 0])), why = new Map();
  for (const line of M.text) { const vp = parseInt(String(line).match(/\((\d+)/) ? RegExp.$1 : "") || 4;
    for (const c of UR_MISSION_CUES) if (c.re.test(line)) { why.set(c.why, (why.get(c.why) || 0) + vp); for (const [r, v] of Object.entries(c.roles)) if (r in raw) raw[r] += v * vp; } }
  const mx = Math.max(...Object.values(raw), 1e-9), w = Object.fromEntries(Object.entries(raw).map(([r, v]) => [r, 1 + 0.6 * v / mx]));
  const top = Object.entries(raw).filter(([, v]) => v >= 0.6 * mx && v > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([r]) => r);
  return {name: M.name, weights: w, top, why: [...why.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k).slice(0, 3)};
}
// ---------- suggested units (maths on official datasheets, plus how often real lists take them) ----------
function urSuggest(R, S, m) {
  if (!R || !R.pool) return null;
  const inList = new Set(R.rows.map(r => r.name));
  const epic = u => (u.keywords || []).some(k => /^epic hero$/i.test(k));
  // how often real tournament lists for this army take each unit (Tabletop Herald, 11th edition)
  const FQ = urFreqFor(R.f), seen = {};
  const freq = n => (seen[n] ??= FQ ? {n: FQ.units[n] || 0, of: FQ.lists} : urInLists(R.f, n));
  const tag = p => { const q = freq(p.name); return {name: p.name, pts: p.pts, n: p.m.n, lists: q && q.of ? q : null, have: inList.has(p.name)}; };
  const share = x => x.lists ? x.lists.n / x.lists.of : 0;
  // with enough real lists, only suggest units that competitive players actually take
  const played = p => !FQ || FQ.lists < 15 || (FQ.units[p.name] || 0) / FQ.lists >= 0.03;
  const usable = R.pool.filter(p => !(epic(p.unit) && inList.has(p.name)) && played(p));
  const rank = (a, b) => (b.score - a.score) / 10 + (share(b) - share(a)) * 8 || b.score - a.score;
  // 1. better units for each weak pick, in the role it was scored in, at up to 25% more points
  const swaps = S.weak.slice(0, 4).map(w => {
    const r = R.rows.find(x => x.name === w.name), role = w.role;
    const ins = usable.filter(p => p.name !== w.name && p.pts <= Math.max(w.pts, 1) * 1.25 && urPct(R.pool, role, p.m.raw[role]) >= (r ? r.pcts[role] : 0) + 15)
      .map(p => ({...tag(p), score: urPct(R.pool, role, p.m.raw[role])})).sort(rank).slice(0, 3);
    return {out: w.name, outPts: w.pts, role, ins};
  }).filter(x => x.ins.length);
  // 2. units that fill thin or missing roles (top of the faction for that role, real-list favourites first among near-equals)
  const need = urMissionNeeds(R.side), wt = r => need ? need.weights[r] || 1 : 1;
  const roles = R.coverage.filter(c => c.role !== "transport" && (c.lvl === "None" || c.lvl === "Thin" || (need && need.top.includes(c.role) && c.lvl !== "Good")))
    .sort((a, b) => wt(b.role) - wt(a.role)).slice(0, 3).map(c => {
    const ins = usable.filter(p => urPct(R.pool, c.role, p.m.raw[c.role]) >= 75)
      .map(p => ({...tag(p), score: urPct(R.pool, c.role, p.m.raw[c.role])}))
      .sort(rank).slice(0, 3);
    return {role: c.role, lvl: c.lvl, ins, mission: need && need.top.includes(c.role) ? need.name : null};
  });
  // 3. answers to enemy units nothing in the list can deal with
  const answers = S.answers.map((a, k) => ({a, k})).filter(x => x.a.lvl !== "Answered").slice(0, 3).map(({a, k}) => {
    const ins = usable.map(p => ({p, v: Math.max(p.m.perT[k] ? p.m.perT[k].melee : 0, p.m.perT[k] ? p.m.perT[k].ranged : 0)}))
      .filter(x => x.v >= Math.max(0.4, a.v + 0.15) && x.p.pts <= 320)
      .map(x => ({...tag(x.p), v: x.v, eff: x.v * 100 / x.p.pts}))
      .sort((x, y) => (y.eff - x.eff) * 2 + (share(y) - share(x)) || y.v - x.v).slice(0, 3);
    let beyond = null;
    if (!ins.length || a.lvl === "No answer") { const t = R.targets && R.targets[k]; if (t) try { beyond = urBeyondOne(R, t); } catch (e) { beyond = null; } }
    return {target: a.target, lvl: a.lvl, now: a.v, ins, beyond};
  });
  let attach = []; try { attach = urAttachSuggest(R); } catch (e) { attach = []; }
  // points: does each suggestion fit what's left under the battle size?
  let chk = null; try { chk = typeof listCheck === "function" ? listCheck(MATCH[R.side], R.side) : null; } catch (e) { chk = null; }
  const room = chk ? chk.limit - chk.tot : null;
  if (room != null) {
    for (const sw of swaps) for (const x of sw.ins) x.fit = {need: x.pts - sw.outPts, room};
    for (const g of [...roles, ...answers]) for (const x of g.ins) x.fit = {need: x.pts, room};
  }
  // AoS: what real lists put in each hero's regiment, and how often they reinforce the units in this list
  let regs = [];
  if (GAME === "aos" && FQ) {
    const m = MATCH[R.side], mine = new Set(R.rows.map(r => r.name));
    for (const h of [...new Set((m ? m.found : []).map(e => e.unit.name))].filter(n => (FQ.leaderUses || {})[n] >= 3)) {
      const P = FQ.pairs[h] || {}, of = FQ.leaderUses[h];
      regs.push({hero: h, of, with: Object.entries(P).slice(0, 4).map(([u, n]) => ({u, n, have: mine.has(u)}))});
    }
    regs = regs.slice(0, 4);
    const rf = [...mine].filter(n => FQ.reinforced && FQ.reinforced[n] && FQ.reinforced[n][1] >= 5).map(n => ({u: n, r: FQ.reinforced[n][0], of: FQ.reinforced[n][1]}));
    if (rf.length) regs.reinforced = rf;
  }
  return {swaps, roles, answers, attach, need, room, limit: chk ? chk.limit : null, regs, form: GAME === "aos" && FQ ? {top: Object.entries(FQ.formations || {}).slice(0, 3), of: FQ.lists} : null};
}
function urAttachText(side) {
  const m = MATCH[side]; if (!m || GAME !== "40k") return "n/a";
  const groups = m.found.filter(e => e.role === "bodyguard" && leadersOf(m, e).length).map(e => `${leadersOf(m, e).map(l => l.unit.name).join(" + ")} leading ${e.unit.name}${(() => { const bs = leadersOf(m, e).flatMap(l => urLeaderBuffs(l.unit)), on = [...new Set(bs.filter(x => !x.excl).map(x => x.label + (x.cond.riled ? " when riled up" : x.cond.situational ? " (conditional)" : "")))], groups = [...new Set(bs.filter(x => x.excl).map(x => x.excl))].map(g => "one of " + [...new Set(bs.filter(x => x.excl === g).map(x => x.label))].join(" / ") + " (" + g.split(":").pop() + ")"); return on.length || groups.length ? ` (gives the unit ${[on.join(", "), ...groups].filter(Boolean).join("; ")})` : ""; })()}`);
  const iss = Object.entries(m.issues || {}).flatMap(([k, v]) => v.map(t => `${k.split("#")[0]}: ${t}`));
  return (groups.join("; ") || "none") + (iss.length ? `. Checks: ${iss.join("; ")}` : "");
}
function urBeyondText(B) {
  const p = [];
  for (const g of B.gear || []) p.push(`wargear: ${g.by} with ${g.picks.join(", ")} removes an average of ${pct(g.share)} (default ${pct(g.base)})`);
  if (B.pair) p.push(`two activations ${B.pair.by.join(" + ")} remove an average of ${pct(B.pair.share)} (${pct(B.pair.p)} to finish)`);
  for (const b of B.buffs || []) p.push(`${b.by} with ${b.label} (from ${b.from.join("; ")}) removes an average of ${pct(b.share)}`);
  return p.length ? "; beyond one unit: " + p.join("; ") : "; nothing in the list gets clearly further";
}
function urSuggestText(G) {
  if (!G) return "";
  const u = x => `${x.name} (${x.pts} pts${x.lists ? `, in ${x.lists.n} of ${x.lists.of} real tournament lists` : ""})`;
  const none = "no commonly played unit clearly better";
  const ms = G.need ? `mission ${G.need.name} rewards ${G.need.why.join(", ")}${G.need.top.length ? " (most: " + G.need.top.join(", ") + ")" : ""}; ` : "";
  const rg = (G.regs || []).length ? "real-list regiments: " + G.regs.map(r => `${r.hero} (${r.of} lists) usually with ${r.with.map(w => `${w.u} ${w.n}`).join(", ")}`).join("; ") + "; " : "";
  const rf = G.regs && G.regs.reinforced ? "reinforced in real lists: " + G.regs.reinforced.map(x => `${x.u} ${x.r} of ${x.of} times`).join(", ") + "; " : "";
  const fm = G.form && G.form.top.length ? `battle formations in ${G.form.of} real lists: ${G.form.top.map(([f, n]) => `${f} ${n}`).join(", ")}; ` : "";
  return ms + fm + rg + rf + [...(G.attach || []).map(a => a.from ? `move ${a.leader} from ${a.from} to ${a.to} (${pct(a.v)} vs ${pct(a.now)} of the biggest enemy units together)` : `attach ${a.leader} to ${a.to} (${pct(a.v)} of the biggest enemy units together)`), ...G.swaps.map(s => `replace ${s.out} (${s.role}) with ${s.ins.map(u).join(" or ")}`), ...G.roles.map(r => `${UR_ROLES[r.role].label} (${r.lvl}): ${r.ins.map(u).join(", ") || none}`), ...G.answers.map(a => `vs ${a.target}: ${a.ins.map(x => u(x) + " removes an average of " + pct(x.v)).join(", ") || none}${a.beyond ? urBeyondText(a.beyond) : ""}`)].join("; ") || "no automatic suggestions";
}
function urSuggestHtml(G) {
  if (!G || !(G.swaps.length + G.roles.length + G.answers.length + (G.attach || []).length + (G.regs || []).length)) return `<p class="src" style="margin-top:8px">No automatic swaps found. Check attached units, delivery and mission roles before deciding.</p>`;
  const u = x => `<li><b>${esc(x.name)}</b> <span class="src">${x.n > 1 ? x.n + " models, " : ""}${x.pts} pts${x.v != null ? ` · removes an average of ${pct(x.v)} in one activation` : x.score != null ? ` · ${x.score}th percentile` : ""}${x.lists ? ` · in ${Math.round(100 * x.lists.n / x.lists.of)}% of ${x.lists.of} real lists` : ""}${x.have ? " · already in your list" : ""}${x.fit ? (x.fit.need <= x.fit.room ? ` · fits your ${x.fit.room} spare pts` : ` · needs ${x.fit.need - Math.max(0, x.fit.room)} more pts than you have spare`) : ""}</span></li>`;
  const by = B => {
    if (!B) return "";
    const li = [];
    for (const g of B.gear || []) li.push(`<li><b>Wargear:</b> ${esc(g.by)} with ${esc(g.picks.join(", "))} <span class="src">removes an average of ${pct(g.share)} (default wargear ${pct(g.base)})</span></li>`);
    if (B.pair) li.push(`<li><b>Two activations:</b> ${esc(B.pair.by.join(" + "))} <span class="src">destroy ${pct(B.pair.share)} on average, ${pct(B.pair.p)} chance to finish it</span></li>`);
    for (const b of B.buffs || []) li.push(`<li><b>Buff in your army:</b> ${esc(b.by)} with ${esc(b.label)} <span class="src">removes an average of ${pct(b.share)}; from ${esc(b.from.join("; "))} (check when it applies)</span></li>`);
    return li.length ? `<ul class="plan" style="margin:4px 0 0">${li.join("")}</ul>` : `<p class="src" style="margin:4px 0 0">Nothing in this list gets clearly further: no useful wargear options, no matching buffs found in your detachment or units, and no pair of units does much better. Plan to screen it, score around it or trade it late.</p>`;
  };
  const blk = (h, xs, B) => `<div style="margin-top:8px"><div class="src"><b>${h}</b></div>${xs.length ? `<ul class="plan" style="margin:4px 0 0">${xs.map(u).join("")}</ul>` : ""}${B ? by(B) : ""}${!xs.length && !B ? `<p class="src" style="margin:4px 0 0">No commonly played unit does clearly better on its own at default wargear.</p>` : ""}</div>`;
  return `<details class="sugg" open style="margin-top:10px"><summary><b>Suggested units</b> <span class="src">from the faction's datasheets at default size and wargear</span></summary>
    ${(G.attach || []).length ? `<div style="margin-top:8px"><div class="src"><b>Attachments</b></div><ul class="plan" style="margin:4px 0 0">${G.attach.map(a => `<li>${a.from ? `Move <b>${esc(a.leader)}</b> from ${esc(a.from)} to <b>${esc(a.to)}</b>` : `Attach <b>${esc(a.leader)}</b> to <b>${esc(a.to)}</b>`} <span class="src">removes an average of ${pct(a.v)} of wounds on the largest targets together${a.now != null ? ` (now ${pct(a.now)})` : ""}${a.real ? `; real lists: ${a.leader} leads it in ${a.real.n} of ${a.real.of}${a.cur ? `, ${a.from} in ${a.cur.n}` : ""}` : ""}${a.pop ? `; most real lists put it on ${esc(a.pop.to)} instead (${a.pop.n} of ${a.pop.of})` : ""}${a.taken ? "; that unit already has a leader of this type, so check it can take two" : ""}</span></li>`).join("")}</ul><p class="src">Set attachments with the "Leads" menus in the unit list above.</p></div>` : ""}
    ${(G.regs || []).length || G.form ? `<div style="margin-top:8px"><div class="src"><b>What real lists do</b>${G.form ? ` <span class="src">(${G.form.of} tournament lists for this army)</span>` : ""}</div><ul class="plan" style="margin:4px 0 0">${G.form && G.form.top.length ? `<li>Battle formations: ${G.form.top.map(([f, n]) => `${esc(f)} <span class="src">${n}</span>`).join(", ")}</li>` : ""}${(G.regs || []).map(r => `<li><b>${esc(r.hero)}</b>'s regiment usually holds ${r.with.map(w => `${w.have ? "<b>" : ""}${esc(w.u)}${w.have ? "</b>" : ""} <span class="src">${w.n} of ${r.of}</span>`).join(", ")}</li>`).join("")}${G.regs && G.regs.reinforced ? `<li>Reinforced: ${G.regs.reinforced.map(x => `${esc(x.u)} <span class="src">${x.r} of ${x.of} times</span>`).join(", ")}</li>` : ""}</ul></div>` : ""}
    ${G.swaps.map(s => blk(`Instead of ${esc(s.out)} (${s.outPts} pts, ${esc(UR_ROLES[s.role].label.toLowerCase())})`, s.ins)).join("")}
    ${G.need ? `<p class="src" style="margin-top:8px"><b>Your mission:</b> ${esc(G.need.name)} rewards ${esc(G.need.why.join(", ") || "general play")}${G.need.top.length ? `, so ${esc(G.need.top.map(r => UR_ROLES[r].label.toLowerCase()).join(" and "))} ${G.need.top.length > 1 ? "matter" : "matters"} most` : ""}.</p>` : `<p class="src" style="margin-top:8px">Pick the missions above to weight these suggestions by what your mission scores.</p>`}
    ${G.roles.map(r => blk(`For the ${r.lvl.toLowerCase()} ${esc(UR_ROLES[r.role].label.toLowerCase())} role${r.mission ? " (your mission rewards it)" : ""}`, r.ins)).join("")}
    ${G.answers.map(a => blk(`To answer ${esc(a.target)} (best now: ${pct(a.now)})`, a.ins, a.beyond)).join("")}
    <p class="src" style="margin-top:6px">Measured with the page's dice maths against the opponent's pasted units (or reference targets), without buffs, cover, detachment rules or stratagems. "Real lists" counts ${GAME === "aos" ? "2026-27 season" : "11th-edition"} tournament lists for this army that include the unit${UR.freqs[GAME] ? " (Tabletop Herald events)" : ""}; units almost no one takes are left out when there are enough lists. Check points and legality before changing your list.</p></details>`;
}

// ---------- Pip's judgement ----------
function urPrompt(R) {
  const s = typeof WHOutgoing !== "undefined" ? WHOutgoing.strip(state(), MATCH) : state(), side = R.side, fo = side === "a" ? s.fb : s.fa, list = side === "a" ? s.la : s.lb;
  const lines = R.rows.map(r => `#${r.i} ${r.name} (${r.n} model${r.n > 1 ? "s" : ""}, ${r.pts ?? "unknown"} pts)${r.e.enh ? " [Enhancement " + r.e.enh + "]" : ""}
  role percentiles within ${R.f}'s ${R.poolN} datasheets: ${Object.entries(r.pcts).map(([k, v]) => `${k} ${v}`).join(", ")}
  measured: melee ${pct(r.me.mel)} and ranged ${pct(r.me.rng)} of target wounds removed on average; ${fx(r.me.vol[0], 1)} anti-infantry / ${fx(r.me.vol[1], 1)} anti-tank volleys to destroy it; OC ${r.me.oc}; mobility ${Object.entries(r.me.mob.f).filter(([, v]) => v).map(([k]) => k).join(", ") || "none"} (Move ${urMove(r.e.unit)}); buffs others: ${r.me.sup.names.join(", ") || "none"}
  synergy in this list ${r.syn.score}/100: ${r.syn.notes.join("; ") || "none found"}
  name in sampled ${R.f} winners: ${r.seen ? `${r.seen.n} of ${r.seen.of} (${r.seen.period})` : "no data"}
  faction units scoring higher in its best role (${r.ranked[0]}) at similar points: ${r.better(r.ranked[0]).map(b => `${b.name} ${b.pct} (${b.pts} pts${b.leadable ? ", a leader in this list can lead it" : ""})`).join("; ") || "none"}`).join("\n");
  return `You are Pip. ${PIP_PERSONA}
${GAME==="40k"?"Start with each attached unit as one investment. Check delivery, target eligibility, conditional buffs and CP before recommending cuts. Identify the scoring task a replacement must preserve. Distinguish expected wounds from wipe probability.":""}
Review each unit in this ${R.f} list${fo ? ` for its game against ${fo}` : ""}. For each unit decide which battlefield role it is playing IN THIS LIST (given what else the list has and the opponent), then judge how well it does that job, using the measured numbers below, the official rules, and the evaluation method from real expert games.

BATTLEFIELD ROLES (definitions):
${urRoleKeys().map(k => `- ${k}: ${UR_ROLES[k].label}. ${UR_ROLES[k].job}`).join("\n")}

LIST AS WRITTEN:
${list || "(none)"}

PARSED ROSTER:
${rosterSummary(side === "a" ? MATCH.a : MATCH.b)}

MEASURED BY THE PAGE (exact dice maths against ${R.tdesc}; percentile = share of the faction's datasheets this unit beats on that role's measure; synergy from this list's leaders, enhancements and buffs):
${lines}

LIST ROLE COVERAGE: ${R.coverage.map(c => `${c.role} ${c.lvl} (${c.depth} independent candidates)`).join(", ")}
Count an attached group once. Name a practical backup for a thin job, the opening cost of moving it and the condition that would leave that job uncovered. A role score out of 100 is a rating, independent of the chance to succeed.

${benchmarkNotice(s)}
${promptScouting(s,[R.f])}
WORLDWIDE RESULTS AND REAL WINNING LISTS FOR ${R.f}:
${promptMeta(s,R.f,{lists:3})}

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
  const request = UR.request = (UR.request||0)+1;
  UR.last = null;
  el.innerHTML = `<p class="note">Measuring every unit against every ${esc(GAME === "aos" ? "warscroll" : "datasheet")} in the faction…</p>`;
  let R; try { R = await urReview(side); } catch (e) { if (request!==UR.request) return; el.innerHTML = `<p class="miss">Couldn't measure this list (${esc(e.message || e)}).</p>`; return; }
  if (request!==UR.request) return;
  if (R.error) { el.innerHTML = `<p class="empty">${esc(R.error)}</p>`; return; }
  UR.last = R;
  const P = UR.pip[R.key];
  const groups = urGroups(R.rows,RS[side]);
  const cov = `<div class="card"><h3>Role coverage <span class="gtag t-maths">Maths</span></h3><div class="urcov">${R.coverage.map(c => `<div class="lvl-${c.lvl.toLowerCase()}"><b>${esc(UR_ROLES[c.role].label)}</b><span>${c.lvl}</span><small>${c.depth>1 ? (c.depth-1)+" possible backup"+(c.depth>2?"s":"") : c.depth?"No independent backup":"No candidate"}</small><small>${esc(c.best.join(", "))}</small></div>`).join("")}</div>
    <p class="src">Each attached group counts once using its strongest member’s role percentile. Good means two groups at 75+ or one at 92+. Adequate starts at 60 and thin at 40. Backups need 60+ or transport capacity for delivery. Check location, eligibility and competing jobs before using a backup.</p></div>`;
  const rows = R.rows.map(r => {
    const {cur, html} = urRoleSel(R, r), pu = P && P.units.find(x => x.i === r.i), sc = r.score(cur);
    const group = groups.find(g=>g.members.includes(r));
    const label = group.members.length>1 ? r.name : group.name;
    return `<details class="card urrow"><summary><span class="urname"><b>${esc(label)}</b> <span class="src">${r.n} model${r.n > 1 ? "s" : ""} · ${r.pts ?? "?"} pts${group.members.length>1 ? " · "+(group.priced ? group.pts+" pts together" : "group cost incomplete") : ""}</span></span>
      <span class="urscore"><b>${sc}/100</b> ${urBar(sc)} <small>role score · ${esc(UR_ROLES[cur].label)}</small></span></summary>
      <div class="urgrid">
        <div><label>Role in this list ${html}</label>
          <p class="src">${esc(UR_ROLES[cur].job)}</p>
          ${group.members.length>1 ? `<p class="src">One commitment · ${esc(group.name)}. Moving this group commits every attached model. Check enhancements and wargear prices.</p>` : ""}
          <p><b>${sc}/100</b> = 75% × role percentile <b>${r.pcts[cur]}</b> <span class="gtag t-maths">Maths</span> + 25% × synergy <b>${r.syn.score}</b> <span class="gtag t-list">List</span></p>
          <p class="src">Percentiles compare positive values for ${esc(UR_ROLES[cur].measure)} in the ${esc(R.f)} pool. Ties count half.</p>
          <p class="src">Synergy: ${esc(r.syn.notes.join("; ") || "no leader, enhancement or keyword buff found in this list")}.</p>
          ${r.seen ? `<p class="src">Name appears in ${r.seen.n} of ${r.seen.of} sampled ${esc(R.f)} winning lists · ${esc(r.seen.period)} <span class="gtag t-data">Data</span></p>` : ""}
        </div>
        <div><table class="urroles"><tbody>${r.ranked.map(k => `<tr${k === cur ? ' class="cur"' : ""}><td>${esc(UR_ROLES[k].label)}</td><td class="num">${r.score(k)}/100</td><td>${urBar(r.score(k))}</td></tr>`).join("")}</tbody></table>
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
    <p class="src" style="margin-top:12px">This rating combines measured role fit within a faction and synergy. Use it to identify potential jobs. Win probabilities are separate. Assumptions: units at the size listed (or their smallest size), weapons from the list's wargear lines or the datasheet's default loadout, no detachment rules or stratagems, and no terrain. Role definitions: ${UR_SOURCES.map(x => `<a href="${x.url}" target="_blank" rel="noopener">${esc(x.title)}</a>`).join("; ")}.</p>`;
  el.querySelectorAll("[data-urrole]").forEach(sel => sel.addEventListener("change", () => { UR.roleSel[R.key + "|" + sel.dataset.urrole] = sel.value; const open = [...el.querySelectorAll("details.urrow")].map(d => d.open); urRender().then(() => el.querySelectorAll("details.urrow").forEach((d, i) => d.open = open[i])); }));
}
async function urAsk() {
  const st = $("#ur-st"), b = $("#ur-go");
  const sample = await askFor(); if (!sample) { st.textContent = "Claude isn't available in this view."; return; }
  await urRender(); const R = UR.last; if (!R || R.error) return;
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
function urRoleOf(R, r) { if(benchmarkMode())return r.ranked[0]; const pu = UR.pip[R.key] && UR.pip[R.key].units.find(x => x.i === r.i); return UR.roleSel[R.key + "|" + r.i] || (pu && UR_ROLES[pu.role] ? pu.role : r.ranked[0]); }
function urListStats(R) {
  const tot = R.rows.reduce((t, r) => t + r.pts, 0) || 1;
  const eff = R.rows.reduce((t, r) => t + r.pts * r.score(urRoleOf(R, r)), 0) / tot;
  const weak = R.rows.filter(r => r.score(urRoleOf(R, r)) < Math.min(40, R.base - 25)).map(r => ({name: r.name, pts: r.pts, role: urRoleOf(R, r), sc: r.score(urRoleOf(R, r))}));
  const weakPts = weak.reduce((t, w) => t + w.pts, 0);
  // answers to each enemy unit: the best single unit against it, and how many units can hurt it badly
  const groups = urGroups(R.rows);
  const answers = (R.rows[0] ? R.rows[0].me.perT : []).map((t, k) => {
    const opts = groups.map(g => {
      const main = g.members.find(r=>r.e?.role==="bodyguard") || g.members[0];
      return {name:g.name, v:Math.max(main.me.perT[k].melee,main.me.perT[k].ranged),mode:main.me.perT[k].melee>main.me.perT[k].ranged?"melee":"ranged"};
    }).sort((a,b) => b.v-a.v);
    const best = opts[0] || {name: "", v: 0}, n = opts.filter(o => o.v >= 0.25).length;
    return {target: t.t, best: best.name, mode: best.mode, v: best.v, n, lvl: best.v >= 0.5 ? "Answered" : best.v >= 0.25 ? "Partial" : "No answer"};
  });
  return {tot, eff: Math.round(eff), base: R.base, reviewed: !benchmarkMode() && !!UR.pip[R.key], weak, weakPts, answers, gaps: R.coverage.filter(c => c.role !== "transport" && (c.lvl === "None" || c.lvl === "Thin")).map(c => UR_ROLES[c.role].label)};
}
// real-list counts per game (40K: unitfreq_40k.json; AoS: unitfreq_aos.json), loaded once per game
UR.freqs = {};
async function urFreqLoad() { const g = GAME; if (UR.freqs[g] === undefined) UR.freqs[g] = fetch(`unitfreq_${g}.json`).then(r => r.json()).catch(() => null).then(j => (UR.freqs[g] = j)); UR.freq = UR.freqs[g]; return UR.freq; }
function urFreqFor(f) { if(benchmarkMode())return null; const F0 = UR.freqs[GAME], F = F0 && !F0.then ? F0 : null; if (!F) return null; const k = Object.keys(F.factions).find(x => norm(x) === norm(f)); return k ? F.factions[k] : null; }
async function urBoth() {
  await urFreqLoad();
  if (!MATCH.a || !MATCH.b || !MATCH.a.found.length || !MATCH.b.found.length || !RS.a || !RS.b) return null;
  const [a, b] = [await urReview("a"), await urReview("b")];
  if (a.error || b.error) return null;
  UR.both = {a, b, sa: urListStats(a), sb: urListStats(b)};
  try { UR.both.ga = urSuggest(a, UR.both.sa); UR.both.gb = urSuggest(b, UR.both.sb); } catch (e) { UR.both.ga = UR.both.gb = null; }
  return UR.both;
}
function urCompositionText(X) {
  if (!X) return "LIST COMPOSITION REVIEW: not available (both lists must be pasted and matched).";
  const s = state(), side = (R, S, f, G) => `${f}: points-weighted role score ${S.eff}/100 against a faction average of ${S.base}/100 for a typical unit in its best role (${S.reviewed ? "roles as Pip assigned them for this list" : "each unit scored in its best role; Pip has not yet reviewed which job each unit does here"}). Weak picks (well below average): ${S.weak.map(w => `${w.name} ${w.sc}/100 as ${w.role}, ${w.pts} pts`).join("; ") || "none"}${S.weak.length ? ` = ${S.weakPts} of ${S.tot} pts` : ""}. Thin or missing roles: ${S.gaps.join(", ") || "none"}.
  Answers to the opponent's biggest units (best independent group, mean wound share in one activation with no optional buffs; number removing 25%+ on average): ${S.answers.map(a => `${a.target}: ${a.best} ${pct(a.v)} (${a.n} unit${a.n === 1 ? "" : "s"} remove 25%+ on average) ${a.lvl}`).join("; ")}.
  Attached units: ${urAttachText(R.side)}.
  Suggested units (maths only, default wargear, unvalidated): ${s.benchmark?"Excluded; evaluate only the submitted roster.":urSuggestText(G)}.`;
  return `LIST COMPOSITION REVIEW (conditional dice estimates; not measured access, not calibrated win probabilities):
${side(X.a, X.sa, s.fa, X.ga)}
${side(X.b, X.sb, s.fb, X.gb)}
Unit-by-unit role scores:
A: ${X.a.rows.map(r => `${r.name} ${r.score(urRoleOf(X.a, r))}/100 ${urRoleOf(X.a, r)}`).join(", ")}
B: ${X.b.rows.map(r => `${r.name} ${r.score(urRoleOf(X.b, r))}/100 ${urRoleOf(X.b, r)}`).join(", ")}`;
}
async function urRenderComposition() {
  const el = $("#listcomp"); if (!el) return;
  const rev=JSON.stringify([GAME,state()]);
  let X; try { X = await urBoth(); if (X) UR.keys = urKeyMaths(X); } catch (e) { X = null; }
  if (rev!==JSON.stringify([GAME,state()])) return;
  urRenderListAdj();
  if (!X) { el.innerHTML = ""; return; }
  const s = state(), lv = l => `<span class="anslvl ${l === "Answered" ? "ok" : l === "Partial" ? "mid" : "no"}">${l}</span>`;
  const col = (S, f, other, G, side) => `<div class="card"><h3>${esc(f)}</h3>
    <div class="stat"><div>${S.eff}/100<small>Role score (faction avg ${S.base}/100)</small></div><div>${S.weak.length}<small>Weak picks (${S.weakPts} pts)</small></div><div>${S.answers.filter(a => a.lvl === "No answer").length}<small>Enemy units with no answer</small></div></div>
    ${S.gaps.length ? `<p class="src">Thin or missing roles: ${esc(S.gaps.join(", "))}</p>` : ""}
    <div class="scroll"><table><thead><tr><th>${esc(other)} unit</th><th>Best answer</th><th class="num">Mean wounds removed</th><th></th><th><span class="sr">Test it</span></th></tr></thead><tbody>${S.answers.map(a => `<tr><td>${esc(a.target)}</td><td>${esc(a.best)}${a.n > 1 ? ` <span class="src">+${a.n - 1} more</span>` : ""}</td><td class="num">${pct(a.v)}</td><td>${lv(a.lvl)}</td><td>${a.v ? `<button type="button" class="lnk" data-trade="${side}" data-att="${esc(a.best)}" data-tgt="${esc(a.target)}" data-mode="${a.mode}" aria-label="Test this trade: ${esc(a.best)} into ${esc(a.target)}">Test this trade</button>` : ""}</td></tr>`).join("")}</tbody></table></div>${urSuggestHtml(G)}</div>`;
  el.innerHTML = `<p class="src">How well each list's units do their jobs (points-weighted, compared with a typical unit from the same faction; until Pip reviews a list, each unit is scored in its best role), and mean wound share from one activation, without optional buffs or cover. Attached groups count once in the answer table. An Answered label means at least half the target wounds on average. Partial starts at a quarter. Neither estimates a wipe or confirms access: “Test this trade” checks that. These numbers inform tactical coaching, not the tested data forecast; any separate Pip adjustment is experimental. <a href="#units">Unit-by-unit review →</a></p>
    <div class="grid2">${col(X.sa, s.fa, s.fb, X.ga, "A")}${col(X.sb, s.fb, s.fa, X.gb, "B")}</div>`;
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
    const base = String(w.name).split(/\s+[–-]\s+|:\s+/)[0];
    (groups.get(base) || groups.set(base, []).get(base)).push({weapon: pw, firers: c, name: w.name});
  }
  return [...groups.values()];
}
// The attacking unit's own rule, only in the plain shape "Each time a model in this unit makes a melee attack [that
// targets a MONSTER or VEHICLE unit], <effect>." with nothing else in the text: no "if", choice or limit to check.
const UR_OWN_ALWAYS = /^each time (?:a model in this unit|this model) makes an? (?:melee |ranged )?attack(?: that targets an? (?:monster|vehicle|infantry|character|titanic|fly|psyker|walker|mounted|beast)(?: or (?:monster|vehicle|infantry|character|titanic|fly|psyker|walker|mounted|beast))* unit)?,(?: until the end of the phase,)? (?!.*\b(?:if|or|once|unless|within|while|below|objective)\b)[^.]+\.$/i;
function urOwnAlways(att, n, tgt, melee) {
  const out = []; if (GAME !== "40k") return out;
  for (const a of (att && att.abilities) || []) {
    const t = String(a.text || "").trim(); if (!UR_OWN_ALWAYS.test(t) || (/^each time this model/i.test(t) && n > 1)) continue;
    for (const b of UR_BUFFS) if (b.re.test(t)) out.push({...b, cond: urCond(t, b), scope: urScope(t), from: `its own ${a.name}`});
  }
  return out.filter(b => urApplies(b, tgt, melee, att) === true);
}
function urAttack(u, n, entry, tgt, melee, mods = {}) {
  const own = urOwnAlways(u, n, tgt, melee), r = urAttackCounts(u, urLoadout(u, n, entry), tgt, melee, own.length ? Object.assign({}, ...own.map(b => b.mods), mods) : mods);
  if (r && own.length) r.applied = [...new Set([...(r.applied || []), ...own.map(b => `${b.label} (${b.from})`)])];
  return r;
}
// units whose models have different profiles ("1 Szarekh – EPIC HERO", "2 Triarchal Menhirs"): add each model's wounds
function urTotalWounds(u, n) {
  const ms = u.models || []; if (GAME === "aos" || ms.length < 2) return null;
  const comp = (u.composition || []).map(c => { const m = String(c).replace(/\s*[–—-]\s*(?:EPIC HERO|[A-Z][A-Z ]+)$/, "").match(/^\s*(\d+)(?:\s*-\s*(\d+))?\s+(.+?)(?:\s+models?)?\s*$/i); return m ? {lo: +m[1], hi: +(m[2] || m[1]), name: norm(m[3]).replace(/s$/, "")} : null; }).filter(Boolean);
  if (comp.length < 2) return null;
  const wOf = c => { const p = ms.find(x => norm(x.name).split(/,\s*|\s+and\s+/).some(k => k.replace(/s$/, "") === c.name || k.includes(c.name) || c.name.includes(k.replace(/s$/, "")))) ; return p ? parseInt(p.W) || 0 : 0; };
  if (comp.some(c => !wOf(c))) return null;
  const main = comp.reduce((a, b) => b.hi > a.hi ? b : a);
  let left = n, tot = 0;
  for (const c of comp) if (c !== main) { tot += c.lo * wOf(c); left -= c.lo; }
  return tot + Math.max(0, left) * wOf(main);
}
// Wargear that changes a model's Wounds (storm shields, relic shields, slabshields): how many models carry it,
// from the list's wargear lines when it names them, otherwise from the datasheet's default loadout.
function urWoundGear(u, n, entry) {
  if (GAME === "aos" || !u) return [];
  const out = [];
  for (const a of u.abilities || []) {
    if (!/wargear/i.test(a.type || "")) continue;
    const m = String(a.text || "").match(/Wounds characteristic of (\d+)|\+(\d) W\b/i); if (!m) continue;
    const key = norm(a.name || ""); if (!key) continue;
    let k = 0;
    for (const g of (entry && entry.wargear) || []) { const mm = String(g).match(/^\s*(\d+)\s*x?\s+(.+)$/i); if (norm(mm ? mm[2] : g).includes(key)) k += mm ? +mm[1] : 1; }
    if (!k) for (const line of String(u.loadout || "").split(/\n/)) if (norm(line).includes(key)) k += /^\s*this model\b/i.test(line) ? 1 : n;
    if (k) out.push({name: a.name, k: Math.min(k, n), abs: m[1] ? +m[1] : null, add: m[2] ? +m[2] : 0});
  }
  return out;
}
// does this unit carry a named piece of wargear? (the list's wargear lines, else the datasheet's default loadout)
function urHasGear(u, entry, name) {
  const key = norm(name || ""); if (!key) return false;
  if (((entry && entry.wargear) || []).some(g => norm(g).includes(key))) return true;
  return norm(u.loadout || "").includes(key);
}
// abilities that are really in play: wargear abilities count only when the unit carries that wargear
function urAbilitiesOn(u, entry) {
  return (u.abilities || []).filter(a => !/wargear/i.test(a.type || "") || urHasGear(u, entry, a.name));
}
// optional wargear abilities this unit could have but the list doesn't show (for stated assumptions)
function urGearAbilitiesOff(u, entry) {
  return (u.abilities || []).filter(a => /wargear/i.test(a.type || "") && !urHasGear(u, entry, a.name));
}
function urApplyWoundGear(t, gear) {
  if (!gear.length || !t.modelWounds) return t;
  const mw = t.modelWounds.slice(), used = new Set(), notes = [];
  for (const g of gear) { let c = 0;
    for (let i = mw.length - 1; i >= 0 && c < g.k; i--) { if (used.has(i)) continue; used.add(i); mw[i] = g.abs != null ? Math.max(mw[i], g.abs) : mw[i] + g.add; c++; }
    notes.push(`${g.k}x ${g.name} (${g.abs != null ? "W" + g.abs : "+" + g.add + " W"})`); }
  // the allocation order is lower-W first, so models with the extra wounds are taken last
  const idx = mw.map((w, i) => [w, i]).sort((a, b) => a[0] - b[0]).map(x => x[1]), order = idx.map(i => mw[i]);
  if (t.perModel) { // models with more wounds form their own allocation group (05.03)
    const pm = idx.map(i => ({...t.perModel[i], W: mw[i], group: t.perModel[i].character ? t.perModel[i].group : mw[i] + "/" + t.perModel[i].save + "/" + (t.perModel[i].invuln || 0)}));
    pm.sort((a, b) => (a.character - b.character) || (a.W - b.W) || String(a.group).localeCompare(String(b.group)));
    return {...t, perModel: pm, modelWounds: pm.map(p => p.W), wounds: pm[0].W, woundGear: notes};
  }
  return {...t, modelWounds: order, wounds: order[0], woundGear: notes};
}
function urTargetOf(tgt) {
  const t = C.parseTarget(tgt.unit,GAME,{models:tgt.models,leaders:tgt.leaders||[]});
  return urApplyWoundGear(t, urWoundGear(tgt.unit, tgt.models, tgt.entry));
}
// tweak: optional function that edits each parsed weapon (e.g. give it Lethal Hits) before resolving
function urAttackCounts(u, counts, tgt, melee, mods = {}, tweak = null) {
  const groups = urVolley(u, counts, melee).map(g => tweak ? g.map(v => ({...v, weapon: tweak({...v.weapon})})) : g);
  if (!groups.length) return null;
  const target = urTargetOf(tgt);
  // pick each group's best profile against this target, then resolve the whole volley exactly
  const vol = groups.map(opts => opts.filter(v => C.profileEligible(v.weapon, target, GAME)).reduce((best, v) => { let e = 0; try { e = C.resolve([v], target, GAME, mods, {}).expectedDamage; } catch (er) {} return !best || e > best.e ? {...v, e} : best; }, null)).filter(v => v && v.e > 0);
  if (!vol.length) return null;
  let r; try { r = C.resolve(vol.map(v => ({weapon: v.weapon, firers: v.firers})), target, GAME, mods, {}); } catch (er) { return null; }
  const total = C.totalWounds(target);
  return {exp: r.expectedDamage, share: Math.min(1, r.expectedDamage / total), pDestroy: r.pDestroy, total, mods, vol: vol.map(v => ({weapon: v.weapon, firers: v.firers})), weapons: vol.map(v => `${v.firers}x ${v.name}`), applied: [...new Set((r.steps || []).flatMap(x => (x.probs && x.probs.applied) || []))]};
}
function urKeyMaths(X) {
  if (!X) return null;
  const out = {};
  for (const [me, them] of [["a", "b"], ["b", "a"]]) {
    const R = X[me], O = X[them], mm = me === "a" ? MATCH.a : MATCH.b, om = them === "a" ? MATCH.a : MATCH.b, ors = them === "a" ? RS.a : RS.b;
    const seen = new Set();
    const targets = O.rows.filter(r => (r.e.group==null || r.e.role==="bodyguard") && !seen.has(r.name) && seen.add(r.name)).sort((x, y) => y.pts - x.pts).slice(0, 6).map(r => ({label: `${r.name} (${r.n})`, unit: r.e.unit, entry: r.e, models: r.n, pts: r.pts,
      leaders: leadersOf(om, r.e).map(l => { const en = enhAbility(ors, l); return {...l.unit, abilities: [...(l.unit.abilities || []), ...(en ? [en] : [])]}; })}));
    out[me] = targets.map(t => {
      const tries = [];
      const done = new Set();
      for (const r of R.rows) { if (done.has(r.name + r.n) || (r.e.group != null && r.e.role !== "bodyguard")) continue; done.add(r.name + r.n);
        const grp = r.e.role === "bodyguard" && leadersOf(mm, r.e).length, by = grp ? [r.name, ...leadersOf(mm, r.e).map(l => l.unit.name)].join(" + ") : r.name;
        const ledByNecrons = GAME === "40k" && grp && leadersOf(mm, r.e).some(l => {
          const keys = [...(l.unit.keywords || []), ...(l.unit.faction_keywords || []), l.unit.faction || RS[me]?.faction].map(k=>String(k).toUpperCase());
          return keys.includes("CHARACTER") && keys.includes("NECRONS");
        });
        for (const melee of [false, true]) { const a = grp ? urGroupAttack(mm, r.e, t, melee) : urAttack(r.e.unit, r.n, r.e, t, melee); if (a) tries.push({by, ledByNecrons, n: r.n, pts: r.pts, mode: melee ? "melee" : "shooting", ...a, att: r.e.unit}); } }
      tries.sort((x, y) => y.share - x.share);
      const b0 = tries[0];
      if (b0) { try { Object.assign(b0, urBoostAndDefend(me, them, b0, t)); } catch (er) {} }
      const profile=urTargetOf(t);
      return {target:t.label,tpts:t.pts,attachedRole:t.entry.group!=null?t.entry.role:null,best:tries.slice(0,3),gear:profile.woundGear||null,warning:profile.compositionIssue||(profile.mixedDefense?"Mixed defensive profiles: first-profile approximation":null)};
    });
  }
  return out;
}
function urRosterFacts(R) {
  const pts = R.rows.reduce((t, r) => t + (r.pts || 0), 0);
  const oc = R.rows.map(r => ({name: r.name, n: r.n, oc: r.me.oc})).sort((a, b) => b.oc - a.oc);
  // attached leaders and support units form one unit with their bodyguard
  return {pts, oc, models: R.rows.reduce((t, r) => t + r.n, 0), units: R.rows.filter(r => !(r.e.group != null && r.e.role !== "bodyguard")).length};
}

// best attack with the army's own always-on buffs (plus at most one stratagem), and the defender's best defensive stratagem
function urBoostAndDefend(me, them, b0, t) {
  const melee = b0.mode === "melee", target = urTargetOf(t), total = C.totalWounds(target), out = {};
  const att = b0.ledByNecrons ? {...b0.att, ledByNecrons:true} : b0.att;
  const BS = urBuffSources(me), app = [...BS.general].filter(b => urApplies(b, t, melee, att) === true);
  const rules = app.filter(b => !b.strat), strats = app.filter(b => b.strat);
  const res = (mods, tg) => { try { const r = C.resolve(b0.vol, tg, GAME, mods, {}); return {share: Math.min(1, r.expectedDamage / total), p: r.pDestroy}; } catch (e) { return null; } };
  // the volley's weapons were already chosen; re-resolve it with modifiers
  const baseMods = Object.assign({}, b0.mods || {}, ...rules.map(b => b.mods || {}));
  let best = {mods: baseMods, used: rules.map(b => `${b.label} (${b.from[0]})`)}, bestR = res(baseMods, target);
  for (const sx of strats) { const mm = {...baseMods, ...sx.mods}, r = res(mm, target); if (r && bestR && r.share > bestR.share + 0.01) { best = {mods: mm, used: [...rules.map(b => `${b.label} (${b.from[0]})`), `${sx.label} (${sx.from[0]})`]}; bestR = r; } }
  if (bestR && best.used.length && bestR.share > b0.share + 0.01) out.boosted = {...bestR, used: best.used};
  // an offensive aura from another unit in this army (e.g. a warlord's +1 to hit within 6"), if the attacker is in range
  let oa = null;
  const auraSrc = new Map();
  for (const x of BS.general.filter(x => !x.strat && x.from.some(f => /\(aura\)/i.test(f)) && urApplies(x, t, melee, b0.att) === "situational")) {
    const k = x.from[0], g = auraSrc.get(k) || {mods: {}, labels: []}; Object.assign(g.mods, x.mods || {}); g.labels.push(x.label); auraSrc.set(k, g); }
  for (const [k, g] of auraSrc) {
    const r = res({...baseMods, ...g.mods}, target);
    if (r && (!oa || r.share > oa.share)) oa = {...r, name: k.replace(/\s*\(aura\)\s*/i, ""), label: g.labels.join(", ")};
  }
  const ref = out.boosted ? out.boosted.share : b0.share;
  if (oa && oa.share > ref + 0.01) out.auraAtk = oa;
  // defender's reply: the stratagem that cuts the damage most (applies in this phase)
  let def = null;
  for (const d of urDefStrats(them)) {
    if ((d.scope === "melee" && !melee) || (d.scope === "ranged" && melee) || d.cond.kw || d.cond.riled || !urAttackerOk(d.cond, t.unit)) continue;
    const tg = urDefend(target, d.d), r = res({...(b0.mods || {}), ...(d.d.ap ? {ap: ((b0.mods || {}).ap || 0) + d.d.ap} : {}), ...(d.d.cover && !melee ? {cover: true} : {})}, tg);
    if (r && (!def || r.share < def.share)) def = {...r, name: d.name, cp: d.cp, labels: d.labels, situational: d.cond.situational};
  }
  if (def && def.share < b0.share - 0.01) out.defended = def;
  // a defensive aura from another unit in the defender's army, if the target stands in range
  let aura = null;
  for (const d of urDefAuras(them, t, b0.att)) {
    if ((d.scope === "melee" && !melee) || (d.scope === "ranged" && melee)) continue;
    const r = res({...(b0.mods || {}), ...(d.d.ap ? {ap: ((b0.mods || {}).ap || 0) + d.d.ap} : {})}, urDefend(target, d.d));
    if (r && (!aura || r.share < aura.share)) aura = {...r, name: d.name, range: d.range, wholly: d.wholly, enemy: d.enemy, labels: d.labels};
  }
  if (aura && aura.share < b0.share - 0.01) out.aura = aura;
  return out;
}
function urMathsText(X, K) {
  if (!X || !K) return "";
  const s = state(), side = me => {
    const R = X[me], F = urRosterFacts(R), f = me === "a" ? s.fa : s.fb;
    return `${f}: ${F.units} units on the table (attached leaders counted with their unit), ${F.models} models, about ${F.pts} pts from the datasheet points at the listed sizes. Objective Control (models x OC, before casualties and attached leaders): ${F.oc.map(o => `${o.name} (${o.n}) ${o.oc}`).join(", ")}.
${f}'s best single-activation attacks into the opponent's most expensive units (conditional estimates, default or listed wargear, no detachment rules, stratagems or cover unless listed):
${K[me].map(t => `  - into ${t.target}${t.attachedRole?" [bodyguard only]":""}${t.gear?" [counts "+t.gear.join(", ")+"]":""}${t.warning?" [Unverified: "+t.warning+"]":""}: ${t.best.map(b => `${b.by} (${b.n}) ${b.mode} with ${b.weapons.join(" + ")}: ${b.exp.toFixed(1)} of ${b.total} wounds expected (${Math.round(b.share * 100)}%), ${b.pDestroy < 0.005 ? "<1" : Math.round(b.pDestroy * 100)}% chance to destroy it${b.applied.length ? " [applied: " + b.applied.join(", ") + "]" : ""}${b.boosted ? `; with this army's own rules (${b.boosted.used.join("; ")}): ${Math.round(b.boosted.share * 100)}%, ${Math.round(b.boosted.p * 100)}% to destroy` : ""}${b.defended ? `; if the defender uses ${b.defended.name} (${b.defended.cp} CP, ${b.defended.labels.join(", ")}${b.defended.situational ? ", situational" : ""}): ${Math.round(b.defended.share * 100)}%` : ""}${b.auraAtk ? `; if the attacker is within range of ${b.auraAtk.name} (aura, ${b.auraAtk.label}): ${Math.round(b.auraAtk.share * 100)}%, ${Math.round(b.auraAtk.p * 100)}% to destroy` : ""}${b.aura ? `; if the ${b.aura.enemy ? "attacker" : "target"} is ${b.aura.wholly ? "wholly " : ""}within ${b.aura.range}" of ${b.aura.name} (aura, ${b.aura.labels.join(", ")}): ${Math.round(b.aura.share * 100)}%` : ""}`).join("; ") || "no unit can damage it meaningfully"}`).join("\n")}`;
  };
  return `KEY ENGAGEMENT MATHS (conditional dice calculations: fixed lower-W-first allocation order; mixed defense or ambiguous composition uses a first-profile approximation, not validated exact odds; check these limitations before relying on results. Use [Maths] only for supported, stated assumptions; otherwise [Judgement]):
${side("a")}
${side("b")}`;
}

// ---------- page-drawn panels: engagement cards and Objective Control ----------
function urPanelsHtml(X, K) {
  if (!X || !K) return "";
  const s = state(), pc = v => v < 0.005 ? "<1%" : Math.round(v * 100) + "%";
  const eng = me => K[me].map(t => {
    const b = t.best[0];
    return `<div class="card engc"><small class="src">${esc(me === "a" ? s.fa : s.fb)} into</small><h4>${esc(t.target)}${t.attachedRole?" · bodyguard only":""}</h4>
      ${b ? `<div class="engbig"><b>${pc(b.share)}</b><small>of wounds removed on average by ${esc(b.by)} (${b.mode})</small></div>
      <div class="urbar wide"><span style="width:${Math.max(2, Math.round(b.share * 100))}%"></span></div>
      <p class="src">${b.exp.toFixed(1)} of ${b.total} wounds expected · ${pc(b.pDestroy)} chance to destroy it in one activation</p>
      ${t.best.slice(1).map(o => `<p class="src">Also: ${esc(o.by)} ${o.mode} ${pc(o.share)} (${pc(o.pDestroy)} to destroy)</p>`).join("")}
      ${b.applied.length ? `<p class="src">Applied: ${esc(b.applied.join(", "))}</p>` : ""}
      ${b.boosted ? `<p class="src"><b>${pc(b.boosted.share)}</b> with this army's rules: ${esc(b.boosted.used.join("; "))}</p>` : ""}
      ${b.defended ? `<p class="src"><b>${pc(b.defended.share)}</b> if they use ${esc(b.defended.name)} (${esc(b.defended.cp)} CP: ${esc(b.defended.labels.join(", "))}${b.defended.situational ? "; has conditions" : ""})</p>` : ""}
      ${b.auraAtk ? `<p class="src"><b>${pc(b.auraAtk.share)}</b> if the attacker is in range of ${esc(b.auraAtk.name)} (aura: ${esc(b.auraAtk.label)})</p>` : ""}
      ${b.aura ? `<p class="src"><b>${pc(b.aura.share)}</b> if ${b.aura.enemy ? "the attacker is" : "it stands"} ${b.aura.wholly ? "wholly " : ""}within ${b.aura.range}" of ${esc(b.aura.name)} (aura: ${esc(b.aura.labels.join(", "))})</p>` : ""}` : `<p class="miss">No unit in this list damages it meaningfully in one activation.</p>`}</div>`;
  }).join("");
  const F = {a: urRosterFacts(X.a), b: urRosterFacts(X.b)};
  const mx = Math.max(...[...F.a.oc, ...F.b.oc].map(o => o.oc), 1);
  const ocb = (me, col) => F[me].oc.filter(o => o.oc > 0).slice(0, 10).map(o => `<div class="ocrow"><span>${esc(o.name)} (${o.n})</span><span class="ocbar"><span style="width:${Math.round(o.oc / mx * 100)}%;background:var(--${col})"></span></span><b>${o.oc}</b></div>`).join("");
  return `<section class="mathpanel"><h2>Key engagements <span class="gtag t-maths">Maths</span></h2>
    <p class="src">Calculated by the page with exact dice maths from the official profiles: each side's best single activation into the other's most expensive units, at the listed, common or default wargear. Attached leaders are included. Below the headline: the same attack with the army's own detachment rules and at most one stratagem whose conditions are met, and the defender's best defensive stratagem. Pip's analysis should match these numbers.</p>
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

// ---------- deployment and reserves: what the user says, and what the analysis would otherwise be assuming ----------
const UR_GENERIC = new Set(["squad", "squads", "unit", "units", "with", "the", "and", "space", "marine", "marines", "chaos", "model", "models", "team", "band", "mob", "lord", "captain"]);
function urDeployWhere(cl, m) {
  if (/deep strike|teleport|strategic reserves?|\breserves?\b|off[ -]?(the )?table|tunnel|not deployed|held back/i.test(cl)) return {kind: "reserves", text: /deep strike|teleport/i.test(cl) ? "Deep Strike" : "reserves"};
  const tr = (m.found || []).filter(e => e.unit.transport);
  const inT = cl.match(/\b(?:in|inside|embarked (?:in|on)|riding (?:in|on)|aboard)\s+(?:the |an? |each |both |its |their )?([a-z0-9’' \-]+?)\s*$/i);
  if (inT) { const t = tr.find(e => urNameHit(inT[1], e.unit.name)); if (t || /rhino|raider|impulsor|repulsor|razorback|trukk|wagon|wave serpent|devilfish|chimera|venom|raider|transport|pod|harbinger|kapricus|sagitaur|hekaton/i.test(inT[1])) return {kind: "embarked", text: "embarked in " + (t ? t.unit.name : inT[1].trim()), t: t && t.unit.name}; }
  if (/on (the )?(table|board|battlefield)|deployed|on foot|starts? on|infiltrat|scouts? (move|forward)/i.test(cl)) return {kind: "table", text: "on the table"};
  return null;
}
function urNameHit(text, name) {
  const t = " " + norm(text).replace(/ies\b/g, "y").replace(/s\b/g, "") + " ";
  const words = norm(name).split(/\s+/).filter(w => w.length > 3 && !UR_GENERIC.has(w)).map(w => w.replace(/ies$/, "y").replace(/s$/, ""));
  return words.length && words.some(w => t.includes(" " + w + " ") || t.includes(" " + w));
}
function urDeployPlan(side) {
  const m = MATCH[side], s = typeof SENDING !== "undefined" && SENDING || state(), txt = String(s["r" + side] || ""); if (!m || !m.found) return null;
  const stated = new Map();
  for (const raw of txt.split(/[;\n]+|\.\s+/).map(x => x.trim()).filter(Boolean)) {
    const where = urDeployWhere(raw, m); if (!where) continue;
    for (const e of m.found) {
      if (where.t && e.unit.name === where.t) continue;
      const subj = where.kind === "embarked" ? raw.replace(/\b(in|inside|embarked|riding|aboard)\b.*$/i, "") : raw;
      if ((new RegExp("\\b"+side.toUpperCase()+":U"+(m.found.indexOf(e)+1)+"\\b","i")).test(subj) || (m.found.filter(x=>norm(x.unit.name)===norm(e.unit.name)).length===1 && (" "+norm(subj)+" ").includes(" "+norm(e.unit.name)+" ") && !m.found.some(x=>x!==e&&norm(x.unit.name).length>norm(e.unit.name).length&&norm(x.unit.name).includes(norm(e.unit.name))&&(" "+norm(subj)+" ").includes(" "+norm(x.unit.name)+" ")))) { stated.set(e, where); for (const L of leadersOf(m, e)) stated.set(L, where); if (e.group != null && e.role !== "bodyguard") { const B = m.found.find(x => x.group === e.group && x.role === "bodyguard"); if (B && !stated.has(B)) stated.set(B, where); } }
    }
  }
  const transports = m.found.filter(e => e.unit.transport);
  const out = {stated: [], assumed: [], gear: []}, seen = new Set();
  for (const e of m.found) {
    e.deploy = stated.get(e) || null;
    if (e.group != null && e.role !== "bodyguard") continue;
    const nm = [e.unit.name, ...leadersOf(m, e).map(l => l.unit.name)].join(" + "), key = nm + (e.deploy ? e.deploy.text : "");
    if (e.deploy) { if (!seen.has(key)) { seen.add(key); out.stated.push(`${nm}: ${e.deploy.text}`); } continue; }
    const ab = urAbilitiesOn(e.unit, e).map(a => a.name + " " + a.text).join(" ");
    const opts = [];
    const members = urGroupMembers(m, e).map(x => ({unit: {abilities: urAbilitiesOn(x.unit, x)}}));
    const deep = GAME === "40k" && typeof WHRulesInPlay !== "undefined" ? WHRulesInPlay.hasDeepStrike({members}) : /deep strike/i.test(ab);
    if (deep) opts.push("Deep Strike");
    // AoS (2026-12-19): reserve set-ups from the warscroll or the army's battle traits and formation (aos_reserves.js).
    if (GAME === "aos" && typeof WHAoSReserves !== "undefined") {
      const fr = (RS[side] && RS[side].faction_rules) || [], a = WHAoSReserves.arrival(e.unit, fr, s["d" + side] || null);
      if (a.reserve) opts.push("in reserve (" + a.reserve.name + (a.status === "read" ? "; arrives with " + a.name + ", " + WHAoSReserves.describeShape(a.shape) : "; arrival needs a table check") + ")");
    }
    if (/infiltrators/i.test(ab)) opts.push("Infiltrators");
    const kw = (e.unit.keywords || []).map(k => k.toLowerCase());
    if (kw.includes("infantry") && transports.length) opts.push("embarked in " + [...new Set(transports.map(t => t.unit.name))].join(" or "));
    if (opts.length && !seen.has(nm)) { seen.add(nm); out.assumed.push(`${nm}: not stated; could start on the table, ${opts.join(", ")}`); }
  }
  for (const e of m.found) {
    if (GAME === "aos" || (e.wargear || []).length) continue;
    const off = urGearAbilitiesOff(e.unit, e).filter(a => a.text && !/Wounds characteristic|\+\d W\b/.test(a.text));
    const opt = (e.unit.options || []).length;
    if ((off.length || opt) && !out.gear.some(g => g.startsWith(e.unit.name + ":"))) out.gear.push(`${e.unit.name}: no wargear in the list, default loadout assumed${off.length ? `; options it may carry instead: ${off.map(a => `${a.name} (${String(a.text).replace(/\s+/g, " ").slice(0, 60)})`).join(", ")}` : ""}`);
  }
  return out;
}
function urDeployText() {
  const P = {a: urDeployPlan("a"), b: urDeployPlan("b")}, s = state();
  const side = (k, f) => { const p = P[k]; if (!p) return `${f}: no list.`;
    return `${f}:
  Stated by the user: ${p.stated.length ? p.stated.join("; ") : "nothing"}
  Not stated (evaluate alternative branches, do not guess): ${p.assumed.length ? p.assumed.slice(0, 10).join("; ") : "none"}${GAME === "aos" ? "" : `
  Wargear not in the list: ${p.gear.length ? p.gear.slice(0, 8).join("; ") : "none"}`}`; };
  return `DEPLOYMENT, RESERVES AND WARGEAR ASSUMPTIONS (free-text placements are parsed hints, not independently validated; resolve ambiguous names or duplicate units before relying on them. Everything unstated is an alternative branch):
${side("a", s.fa)}
${side("b", s.fb)}${GAME === "aos" && typeof WHAoSReserves !== "undefined" ? "\n" + WHAoSReserves.CORE : ""}`;
}
