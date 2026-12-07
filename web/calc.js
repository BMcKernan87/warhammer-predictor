/* Exact dice calculator for Warhammer 40K (11th) and Age of Sigmar (4th) attacks.
 * Port of whpredict/combat.py, extended with weapon keywords parsed from
 * Wahapedia profiles. Everything is computed exactly by convolution: no sampling.
 * Exposes window.WHCalc (and module.exports under Node for tests). */
(function (root) {
  "use strict";

  // ---------- dice ----------
  function dicePmf(spec) {
    const s = String(spec ?? "0").trim().toUpperCase().replace(/\s+/g, "");
    if (/^\d+$/.test(s)) { const v = +s, a = new Array(v + 1).fill(0); a[v] = 1; return a; }
    const m = s.match(/^(\d*)D(3|6)(?:\+(\d+))?$/);
    if (!m) throw new Error("Unsupported dice value: " + spec);
    const n = +(m[1] || 1), sides = +m[2], plus = +(m[3] || 0);
    let pmf = [1];
    const one = [0, ...new Array(sides).fill(1 / sides)];
    for (let i = 0; i < n; i++) pmf = conv(pmf, one);
    return new Array(plus).fill(0).concat(pmf);
  }
  function conv(a, b) {
    const out = new Array(a.length + b.length - 1).fill(0);
    for (let i = 0; i < a.length; i++) if (a[i]) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
    return out;
  }
  function binom(n, p) {
    const out = new Array(n + 1).fill(0);
    let c = 1;
    for (let k = 0; k <= n; k++) { out[k] = c * Math.pow(p, k) * Math.pow(1 - p, n - k); c = c * (n - k) / (k + 1); }
    return out;
  }
  const mean = pmf => pmf.reduce((t, p, i) => t + p * i, 0);

  // ---------- one roll ----------
  // Returns [P(normal success), P(critical success)] for a D6 test with reroll policy.
  function roll(target, mod, reroll, critOn = 6) {
    mod = Math.max(-1, Math.min(1, mod || 0));
    const crit = (7 - critOn) / 6;
    let normal = 0;
    for (let f = 2; f < critOn; f++) if (f + mod >= target) normal += 1 / 6;
    const fail = 1 - crit - normal;
    const rr = reroll === "all" ? fail : reroll === "ones" ? 1 / 6 : 0;
    return [normal + rr * normal, crit + rr * crit];
  }

  function woundTarget40k(s, t) {
    if (s >= 2 * t) return 2; if (s > t) return 3; if (s === t) return 4; if (2 * s <= t) return 6; return 5;
  }

  // ---------- keyword parsing (Wahapedia weapon "abilities" text) ----------
  function parseWeapon(w, game) {
    const txt = String(w.abilities || "");
    const has = re => re.test(txt);
    const num = (re, d = 0) => { const m = txt.match(re); return m ? +m[1] : d; };
    // 11th edition: "ABILITY: KW1/KW2" applies only against units with one of those keywords; "non-KW1/KW2" only against units with none of them.
    const parts = txt.split(/,(?![^()]*\))/).map(x => x.trim()).filter(Boolean);
    const condOf = p => { const m = p.match(/:\s*(non-)?([A-Za-z \/\-']+)$/); return m ? {neg: !!m[1], kws: m[2].split("/").map(k => k.trim().toUpperCase())} : null; };
    const part = re => parts.find(p => re.test(p.split(":")[0]));
    const anti = [...txt.matchAll(/anti-(non-)?([a-z \-\/]+?)\s+(\d)\+/gi)].map(m => ({neg: !!m[1], kws: m[2].split("/").map(k => k.trim().toUpperCase()), on: +m[3], kw: m[2].trim().toUpperCase()}));
    const lethalP = part(/lethal hits/i), devP = part(/devastating wounds/i), susP = part(/sustained hits/i);
    const susN = susP ? (susP.match(/sustained hits (\d)/i) ? +susP.match(/sustained hits (\d)/i)[1] : /sustained hits d3/i.test(susP) ? 2 : /sustained hits d6/i.test(susP) ? 3.5 : 1) : 0;
    if (game === "aos") {
      return {
        name: w.name, attacks: w.A, hit: parseInt(w.hit) || 7, wound: parseInt(w.wound) || 7,
        rend: Math.abs(parseInt(w.rend) || 0), damage: w.D,
        sustained: has(/crit \(2 hits\)/i) ? 1 : 0, lethal: has(/crit \(auto-wound\)/i), mortal: has(/crit \(mortal\)/i),
        torrent: false, twin: false, anti: [], blast: 0, notes: txt, melee: /melee/i.test(w.type || ""),
      };
    }
    return {
      name: w.name, attacks: w.A, skill: (w.skill === "-" || w.skill === "N/A" || /torrent/i.test(txt)) ? null : parseInt(w.skill),
      strength: parseInt(w.S), ap: Math.abs(parseInt(w.AP) || 0), damage: w.D,
      lethal: !!lethalP, lethalCond: lethalP ? condOf(lethalP) : null, sustained: susN, sustainedCond: susP ? condOf(susP) : null, mortal: !!devP, mortalCond: devP ? condOf(devP) : null,
      cleave: num(/cleave (\d)/i, 0), psychic: has(/\bpsychic\b/i),
      twin: has(/twin-linked/i), torrent: has(/torrent/i), anti, blast: has(/blast/i) ? num(/blast (\d)/i, 1) : 0,
      melta: num(/melta (\d)/i, 0), rapid: num(/rapid fire (\d)/i, 0), notes: txt,
      melee: /melee/i.test(w.type || ""), heavy: has(/\bheavy\b/i), lance: has(/\blance\b/i), ignoresCover: has(/ignores cover/i),
      precision: has(/precision/i), indirect: has(/indirect fire/i),
    };
  }

  // Fixed defender allocation order (lower-W models first). Does not optimise
  // allocation groups or simulate different saves within an activation.
  function modelAllocation(unit, game, n) {
    n = Number(n);
    if (!Number.isSafeInteger(n) || n < 1 || n > 100) throw new Error("Invalid model count");
    if (game === "aos") return {profiles: Array.from({length:n}, () => ({W: parseInt(unit.stats?.Health) || 1})), issue:null};
    const ms = unit.models || [];
    const fallback = issue => ({profiles:Array.from({length:n}, () => ms[0] || {W:1}), issue});
    if (!ms.length) return fallback("No model profile");
    if (ms.length === 1) return fallback(null);
    const key = s => String(s || "").toLowerCase().replace(/[’‘]/g,"'").replace(/\s*[–—-]\s*epic hero\s*$/i,"").replace(/\s+models?$/i,"").replace(/[^a-z0-9' ]/g," ").replace(/\s+/g," ").trim().replace(/ies$/,"y").replace(/(?<!s)s$/,"");
    const signature = p => [parseInt(p.W)||1,parseInt(p.T)||0,parseInt(p.Sv)||7,parseInt(p.inv_sv)||0,parseInt(p.OC)||0].join("/");
    if (ms.every(p => signature(p) === signature(ms[0]))) return fallback(null);
    const comp = (unit.composition || []).map(line => {
      const m = String(line).trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?\s+(.+?)\s*$/);
      if (!m) return null;
      const matches = ms.filter(p => key(p.name) === key(m[3]));
      return matches.length === 1 ? {lo:+m[1],hi:+(m[2]||m[1]),profile:matches[0]} : null;
    });
    if (!comp.length || comp.some(x => !x || x.hi < x.lo)) return fallback("Mixed composition could not be matched to named model profiles");
    const solutions = new Map();
    function visit(i,left,acc) {
      if(solutions.size>1)return;
      if(i===comp.length){
        if(left===0){
          const ordered=acc.slice().sort((a,b)=>(parseInt(a.W)||1)-(parseInt(b.W)||1));
          solutions.set(ordered.map(signature).join("|"),ordered);
        }
        return;
      }
      const x=comp[i], rest=comp.slice(i+1);
      const minRest=rest.reduce((s,c)=>s+c.lo,0),maxRest=rest.reduce((s,c)=>s+c.hi,0);
      for(let k=Math.max(x.lo,left-maxRest);k<=Math.min(x.hi,left-minRest);k++)visit(i+1,left-k,acc.concat(Array(k).fill(x.profile)));
    }
    visit(0,n,[]);
    if(solutions.size!==1)return fallback("Mixed composition is ambiguous or incompatible with the listed model count");
    return {profiles:solutions.values().next().value,issue:null};
  }
  function totalWounds(t){return t.modelWounds?t.modelWounds.reduce((a,b)=>a+b,0):t.wounds*(t.models||1);}

  // Defensive profile from a Wahapedia unit (40K or AoS).
  function parseTarget(unit, game, opts = {}) {
    // Attached leaders: their abilities that affect "this model's unit" / "that unit" apply to the bodyguard too.
    const leaderAb = (opts.leaders || []).flatMap(l => (l.abilities || []).filter(x => /unit/i.test(x.text || "")).map(x => ({...x, text: String(x.text).replace(/attack targets that unit/gi, "attack targets this unit")})));
    const abil = [...(unit.abilities || []), ...leaderAb].map(a => (a.name || "") + " " + (a.text || "")).join(" \n ");
    const fnpM = abil.match(/feel no pain (\d)\+/i);
    const dr = /subtract 1 from the damage characteristic/i.test(abil) || /-1 d\b/i.test(abil) ? 1 : 0;
    const halve = /halve the damage/i.test(abil);
    // Defensive hit/wound penalties written as "each time a (melee/ranged) attack targets this unit/model ... subtract 1 from the Hit/Wound roll".
    const sentences = abil.split(/(?<=[.:])\s+|\n/);
    const def = {hitRanged: 0, hitMelee: 0, wound: 0, woundIfStronger: 0, stealth: (unit.abilities || []).some(a => /^stealth$/i.test((a.name || "").trim())), notes: []};
    for (const t of sentences) {
      if (!/attack targets (this|that) (unit|model)/i.test(t)) continue;
      if (/\bif this unit has\b|\bwithin \d|battle-shocked|once per|the first time/i.test(t)) continue;
      const melee = /melee attack targets/i.test(t), ranged = /ranged attack targets/i.test(t);
      if (/subtract 1 from the hit roll|-1 to (the )?hit rolls?/i.test(t)) { if (!ranged) def.hitMelee = -1; if (!melee) def.hitRanged = -1; def.notes.push("-1 to be hit" + (melee ? " in melee" : ranged ? " at range" : "")); }
      if (/subtract 1 from the wound roll|-1 to (the )?wound rolls?/i.test(t)) { if (/strength characteristic of that attack is greater than/i.test(t)) def.woundIfStronger = -1; else def.wound = -1; def.notes.push("-1 to be wounded" + (/greater than/i.test(t) ? " by stronger attacks" : "")); }
    }
    if (def.stealth) def.notes.push("Stealth: -1 to be hit at range");
    if (game === "aos") {
      const s = unit.stats || {};
      return {name: unit.name, toughness: null, save: parseInt(s.Save) || 7, invuln: null, wounds: parseInt(s.Health) || 1,
              models: opts.models || parseInt(s.UnitSize) || 1, fnp: s.Ward ? parseInt(s.Ward) : null, dr: 0, halve: false,
              keywords: (unit.keywords || []).map(k => k.toUpperCase()), def};
    }
    const n=opts.models||1,starting=opts.startingModels||n;
    const allocation=modelAllocation(unit,game,starting);
    const profiles=starting>=n?allocation.profiles.slice(starting-n):allocation.profiles;
    const m=profiles[0]||{};
    const defense=p=>[parseInt(p.T)||0,parseInt(p.Sv)||7,parseInt(p.inv_sv)||0].join("/");
    return {name:unit.name,toughness:parseInt(m.T),save:parseInt(m.Sv)||7,invuln:m.inv_sv?parseInt(m.inv_sv):null,
            wounds:parseInt(m.W)||1,models:n,modelWounds:profiles.map(p=>parseInt(p.W)||1),
            compositionIssue:allocation.issue||(starting<n?"Remaining models exceed starting models":null),mixedDefense:profiles.some(p=>defense(p)!==defense(m)),
            fnp:fnpM?+fnpM[1]:null,dr,halve,
            keywords: (unit.keywords || []).map(k => k.toUpperCase()), def};
  }

  function saveFail(save, ap, invuln) {
    let need = save + ap;
    if (invuln) need = Math.min(need, invuln);
    need = Math.max(need, 2);
    return need > 6 ? 1 : (need - 1) / 6;
  }

  // ---------- one weapon: distributions of (saveable wounds, unsaveable wounds) ----------
  // Returns {pmf: 2D array [normalUnsaved][mortal]} flattened as list of {n, m, p}.
  function kwMatch(t, c) { const ks = (t.keywords || []).map(k => k.toUpperCase()); const has = c.kws ? c.kws.some(k => ks.includes(k) || ks.some(x => x === k.replace(/S$/, ""))) : ks.some(x => x.includes(c.kw)); return c.neg ? !has : has; }
  function weaponOutcomes(w, t, game, mods, firers) {
    const applied = [];
    w = {...w};
    // weapon buffs passed as modifiers (stratagems, leader and detachment abilities)
    if (mods.ap && game !== "aos") { w.ap = (w.ap || 0) + mods.ap; applied.push(`AP improved by ${mods.ap}`); }
    if (mods.ap && game === "aos") { w.rend = (w.rend || 0) + mods.ap; applied.push(`Rend +${mods.ap}`); }
    if (mods.strength && game !== "aos") { w.strength = (w.strength || 0) + mods.strength; applied.push(`+${mods.strength} Strength`); }
    if (mods.ignoresCover) w.ignoresCover = true;
    if (mods.lethal && !w.lethal) { w.lethal = true; w.lethalCond = null; applied.push("Lethal Hits"); }
    if (mods.sustained && (w.sustained || 0) < mods.sustained) { w.sustained = mods.sustained; w.sustainedCond = null; applied.push(`Sustained Hits ${mods.sustained}`); }
    if (mods.dev && !w.mortal) { w.mortal = true; w.mortalCond = null; applied.push("Devastating Wounds"); }
    if (w.lethal && w.lethalCond && !kwMatch(t, w.lethalCond)) w.lethal = false;
    if (w.mortal && w.mortalCond && !kwMatch(t, w.mortalCond)) w.mortal = false;
    if (w.sustained && w.sustainedCond && !kwMatch(t, w.sustainedCond)) w.sustained = 0;
    let hm = mods.hit || 0, wm = mods.wound || 0;
    const d = t.def || {};
    // 11th edition: cover and Stealth both give the "benefit of cover", which worsens the attacker's BS by 1 (not a save bonus; not cumulative)
    let skillAdj = 0;
    const coverBenefit = game !== "aos" && !w.melee && !w.ignoresCover && w.skill != null && (d.stealth || mods.cover || (w.indirect && mods.indirect));
    if (coverBenefit) { skillAdj += 1; applied.push(d.stealth && !mods.cover ? "Stealth: benefit of cover, BS worsened by 1" : "benefit of cover: BS worsened by 1"); }
    if (game !== "aos" && !w.melee && mods.plunging && w.skill != null) { skillAdj -= 1; applied.push("Plunging Fire: BS improved by 1"); }
    if (game === "aos" && mods.cover) applied.push("cover not modelled for Age of Sigmar");
    if (!w.melee && d.hitRanged) { hm += d.hitRanged; applied.push("target -1 to be hit"); }
    if (w.melee && d.hitMelee) { hm += d.hitMelee; applied.push("target -1 to be hit in melee"); }
    if (d.wound) { wm += d.wound; applied.push("target -1 to be wounded"); }
    if (d.woundIfStronger && game !== "aos" && w.strength > t.toughness) { wm += d.woundIfStronger; applied.push("target -1 to be wounded (S>T)"); }
    if (w.heavy && mods.stationary) { hm += 1; applied.push("Heavy +1 hit (stayed still)"); }
    if (w.lance && mods.charged) { wm += 1; applied.push("Lance +1 wound (charged)"); }
    let indirectMin = null;
    if (game !== "aos" && w.indirect && mods.indirect) { indirectMin = mods.spotted ? 4 : 7; applied.push(mods.spotted ? "Indirect Fire (stationary, target spotted): unmodified 1-3 miss, no hit re-rolls" : "Indirect Fire: only unmodified 6s hit, no hit re-rolls"); }
    if (w.psychic && game !== "aos" && (hm < 0 || skillAdj > 0)) { hm = Math.max(hm, 0); skillAdj = Math.min(skillAdj, 0); applied.push("Psychic: negative hit/BS modifiers ignored"); }
    let pW, cW, pH, cH, woundOn = null, critW = 6;
    if (game === "aos") {
      [pH, cH] = roll(w.hit, hm, mods.rerollHits, 6);
      [pW, cW] = roll(w.wound, wm, mods.rerollWounds, 6); woundOn = w.wound;
    } else {
      let wt = woundTarget40k(w.strength, t.toughness); woundOn = wt;
      for (const a of w.anti) if (kwMatch(t, a)) critW = Math.min(critW, a.on);
      [pW, cW] = roll(wt, wm, w.twin ? "all" : mods.rerollWounds, critW);
      if (w.skill != null) {
        const bs = Math.min(6, Math.max(2, w.skill + skillAdj));
        if (indirectMin === 7) { pH = 0; cH = 1 / 6; }
        else if (indirectMin) { const m = Math.max(-1, Math.min(1, hm)), co = mods.critHitOn || 6; cH = (7 - co) / 6; pH = 0; for (let f = indirectMin; f < co; f++) if (f + m >= bs) pH += 1 / 6; }
        else [pH, cH] = roll(bs, hm, mods.rerollHits, mods.critHitOn || 6);
      }
    }
    const coverSave = t.save;
    if (Math.abs(hm) > 1 || Math.abs(wm) > 1) applied.push("modifiers capped at ±1");
    const pSaveFail = game === "aos" ? saveFail(coverSave, w.rend, null) : saveFail(coverSave, w.ap, t.invuln);
    // per wound roll: [fail], normal wound -> saveable, crit wound -> mortal (if dev) or saveable
    const wRoll = {none: 1 - pW - cW, norm: pW, crit: cW};
    const toN = wRoll.norm + (w.mortal ? 0 : wRoll.crit), toM = w.mortal ? wRoll.crit : 0;
    // A "wound roll" produces: nothing, a saveable wound, or a mortal (unsaveable) wound.
    const W = {0: wRoll.none, n: toN, m: toM};
    // per attack outcome as list over (saveable wounds count, mortal count)
    const add = (dist, k, n, m, p) => { const key = n + "," + m; dist.set(key, (dist.get(key) || 0) + p * k); };
    const per = new Map();
    const woundRolls = (count) => { // distribution over (n,m) from `count` wound rolls
      let d = new Map([["0,0", 1]]);
      for (let i = 0; i < count; i++) {
        const nd = new Map();
        for (const [key, p] of d) { const [n, m] = key.split(",").map(Number);
          add(nd, p, n, m, W[0]); add(nd, p, n + 1, m, W.n); add(nd, p, n, m + 1, W.m); }
        d = nd;
      }
      return d;
    };
    if (w.skill == null && game !== "aos") {
      for (const [k, p] of woundRolls(1)) per.set(k, p);
    } else {
      const miss = 1 - pH - cH;
      per.set("0,0", miss);
      for (const [k, p] of woundRolls(1)) per.set(k, (per.get(k) || 0) + pH * p);
      // critical hit: lethal => auto-wound (saveable), plus sustained extra hits rolling to wound
      let critD;
      if (w.lethal) {
        critD = new Map([["1,0", 1]]);
        const extra = woundRolls(w.sustained);
        const nd = new Map();
        for (const [k1, p1] of critD) for (const [k2, p2] of extra) { const [a, b] = k1.split(",").map(Number), [c, d] = k2.split(",").map(Number); add(nd, p1, a + c, b + d, p2); }
        critD = nd;
      } else critD = woundRolls(1 + w.sustained);
      for (const [k, p] of critD) per.set(k, (per.get(k) || 0) + cH * p);
    }
    // attacks distribution
    let atk = [1];
    const one = dicePmf(w.attacks);
    const blastBonus = (w.blast || w.cleave) ? Math.floor((t.models || 1) / 5) * ((w.blast || 0) + (w.cleave || 0)) : 0;
    const bonusA = blastBonus + (mods.attacks || 0);
    const shotsEach = bonusA ? conv(one, (() => { const a = new Array(bonusA + 1).fill(0); a[bonusA] = 1; return a; })()) : one;
    for (let i = 0; i < (firers || 1); i++) atk = conv(atk, shotsEach);
    // combine: for each number of attacks, convolve per-attack outcome
    const total = new Map();
    let cur = new Map([["0,0", 1]]);
    for (let a = 0; a < atk.length; a++) {
      if (a > 0) {
        const nd = new Map();
        for (const [k1, p1] of cur) for (const [k2, p2] of per) { if (!p2) continue; const [n1, m1] = k1.split(",").map(Number), [n2, m2] = k2.split(",").map(Number); add(nd, p1, n1 + n2, m1 + m2, p2); }
        cur = nd;
      }
      if (atk[a] > 1e-15) for (const [k, p] of cur) total.set(k, (total.get(k) || 0) + p * atk[a]);
    }
    const auto = (w.skill == null && game !== "aos");
    const saveNeed = game === "aos" ? coverSave + w.rend : (t.invuln ? Math.min(coverSave + w.ap, t.invuln) : coverSave + w.ap);
    return {dist: total, pSaveFail, probs: {hit: auto ? 1 : pH + cH, critHit: auto ? 0 : cH, wound: pW + cW, critWound: cW,
      woundOn, critWoundOn: critW, saveNeed, applied, blastBonus, sustained: w.sustained, lethal: !!w.lethal, mortal: !!w.mortal, twin: !!w.twin, auto,
      attacksMean: mean(atk)}};
  }

  // Damage pmf of one wound after damage modifiers and FNP / ward.
  function damagePmf(w, t, mods, ignoreDr) {
    let raw = dicePmf(w.damage);
    if (mods.extraDamage) raw = new Array(mods.extraDamage).fill(0).concat(raw);
    const out = [];
    raw.forEach((p, d) => {
      if (!p) return;
      let e = d;
      if (t.halve && e > 0) e = Math.ceil(e / 2);
      if (!ignoreDr && t.dr && e > 0) e = Math.max(1, e - t.dr);
      if (t.fnp) { binom(e, 1 - (7 - t.fnp) / 6).forEach((q, k) => out[k] = (out[k] || 0) + p * q); }
      else out[e] = (out[e] || 0) + p;
    });
    for (let i = 0; i < out.length; i++) out[i] = out[i] || 0;
    return out;
  }

  // Apply damage to the target state matrix [dead][woundsLeftOnCurrent]
  function applyWound(state, dmg, caps, W, M, spill) {
    const out = state.map(r => r.map(() => 0));
    for (let l = 0; l <= W; l++) out[M][l] += state[M][l];
    for (let dead = 0; dead < M; dead++) for (let left = 1; left <= W; left++) {
      const p = state[dead][left]; if (!p) continue;
      dmg.forEach((pd, d) => {
        if (!pd) return;
        if (!spill) {
          const rem = left - d;
          if (rem > 0) out[dead][rem] += p * pd;
          else if (dead + 1 === M) out[M][0] += p * pd; else out[dead + 1][caps[dead + 1]] += p * pd;
        } else { // mortal wounds spill over to the next model
          let dd = dead, l2 = left, r = d;
          while (r > 0 && dd < M) { if (r >= l2) { r -= l2; dd++; l2 = caps[dd] || 0; } else { l2 -= r; r = 0; } }
          if (dd >= M) out[M][0] += p * pd; else out[dd][l2] += p * pd;
        }
      });
    }
    return out;
  }

  /**
   * Resolve a volley: weapons [{weapon (parsed), firers}] against target.
   * mods: {hit, wound, rerollHits, rerollWounds, critHitOn, extraDamage, halfRange}
   * opts: {woundsRemaining} on the first model, {models} alive.
   */
  function resolve(volley, target, game, mods = {}, opts = {}) {
    const M=target.models||1,caps=target.modelWounds||Array(M).fill(target.wounds);
    if(caps.length!==M||caps.some(w=>!Number.isSafeInteger(w)||w<1))throw new Error("Invalid model wound allocation");
    const W=Math.max(...caps),prefix=[0];
    for(const w of caps)prefix.push(prefix[prefix.length-1]+w);
    let state=Array.from({length:M+1},()=>new Array(W+1).fill(0));
    state[0][Math.min(caps[0],opts.woundsRemaining||caps[0])]=1;
    const steps = [];
    for (const {weapon: w0, firers, mods: em} of volley) {
      const w = {...w0};
      const mods0 = mods; mods = {...mods0, ...(em || {})};
      if (mods.halfRange && w.rapid) w.attacks = String(w.attacks).match(/^\d+$/) ? String(+w.attacks + w.rapid) : w.attacks + "+" + w.rapid;
      const m = {...mods, extraDamage: (mods.extraDamage || 0) + ((mods.halfRange && w.melta) ? w.melta : 0)};
      const {dist, pSaveFail, probs} = weaponOutcomes(w, target, game, m, firers);
      // saveable wounds -> unsaved via binomial; mortal wounds unsaveable
      const dmgN = damagePmf(w, target, m, false), dmgM = damagePmf(w, target, m, false);
      const unsaved = new Map();
      for (const [k, p] of dist) {
        const [n, mm] = k.split(",").map(Number);
        binom(n, pSaveFail).forEach((q, u) => { const kk = u + "," + mm; unsaved.set(kk, (unsaved.get(kk) || 0) + p * q); });
      }
      const exp = {attacks: probs.attacksMean, unsaved: 0, mortal: 0, wounds: 0, probs, firers: firers || 1};
      for (const [k, p] of dist) { const [n, mm] = k.split(",").map(Number); exp.wounds += (n + mm) * p; }
      exp.hits = probs.attacksMean * (probs.hit + probs.critHit * probs.sustained);
      for (const [k, p] of unsaved) { const [u, mm] = k.split(",").map(Number); exp.unsaved += u * p; exp.mortal += mm * p; }
      // 40K Devastating Wounds are limited to one model per critical wound; AoS mortal damage spills.
      const maxU = Math.max(...[...unsaved.keys()].map(k => +k.split(",")[0])), maxM = Math.max(...[...unsaved.keys()].map(k => +k.split(",")[1]));
      const byU = new Map();
      let cur = state;
      const statesU = [cur];
      for (let i = 1; i <= maxU; i++) { cur = applyWound(cur, dmgN, caps, W, M, false); statesU.push(cur); }
      let next = state.map(r => r.map(() => 0));
      for (const [k, p] of unsaved) {
        if (p < 1e-15) continue;
        const [u, mm] = k.split(",").map(Number);
        let s = statesU[u];
        for (let j = 0; j < mm; j++) s = applyWound(s, dmgM, caps, W, M, game === "aos");
        for (let a = 0; a <= M; a++) for (let b = 0; b <= W; b++) next[a][b] += p * s[a][b];
      }
      state = next;
      steps.push({weapon: w.name, ...exp, avgDamagePerWound: mean(dmgN)});
      mods = mods0;
    }
    const dead=new Array(M+1).fill(0),lost=new Array(prefix[M]+1).fill(0);
    const start=Math.min(caps[0],opts.woundsRemaining||caps[0]),already=caps[0]-start;
    for (let d = 0; d <= M; d++) for (let l = 0; l <= W; l++) {
      const p = state[d][l]; if (!p) continue;
      dead[d] += p;
      const L=d===M?prefix[M]-already:prefix[d]+(caps[d]-l)-already;
      lost[Math.max(0, L)] += p;
    }
    return {modelsDestroyed: dead, woundsLost: lost, pDestroy: dead[M], expectedDamage: mean(lost),
            expectedModels: mean(dead), steps,
            pAtLeastDamage: k => lost.slice(k).reduce((a, b) => a + b, 0),
            pAtLeastModels: k => dead.slice(k).reduce((a, b) => a + b, 0)};
  }

  /**
   * Expected number of attacks (per: "attack") or full activations (per: "activation", with opts.firers)
   * of one weapon profile needed to destroy a full-strength target, by the same exact kernel as resolve():
   * a Markov chain over (models destroyed, wounds left on the current model), one step per attack or volley.
   * E[N] = sum over k >= 0 of P(target still alive after k steps). Each step is independent of the target's
   * state, so by Wald's identity the expected damage that gets through saves (before Feel No Pain) until it dies
   * is E[N] x E[damage per step] ("effective wounds", overkill included). Blast/Cleave are refused: their attack count depends on the
   * target's current size. Stops at opts.maxSteps and then reports a lower bound.
   */
  function toDestroy(weapon, target, game, mods = {}, opts = {}) {
    const per = opts.per === "activation" ? "activation" : "attack";
    if ((weapon.blast || weapon.cleave) && game !== "aos") return {status: "flagged", reason: "Blast/Cleave: the number of attacks depends on the target's current model count"};
    const firers = per === "attack" ? 1 : (opts.firers || 1);
    if (!Number.isSafeInteger(firers) || firers < 1) throw new Error("Invalid number of firing models");
    const w = per === "attack" ? {...weapon, attacks: "1"} : {...weapon};
    const M = target.models || 1, caps = target.modelWounds || Array(M).fill(target.wounds);
    if (caps.length !== M || caps.some(x => !Number.isSafeInteger(x) || x < 1)) throw new Error("Invalid model wound allocation");
    const W = Math.max(...caps), maxSteps = opts.maxSteps || (per === "attack" ? 20000 : 3000), tol = opts.tol ?? 1e-12;
    const {dist, pSaveFail} = weaponOutcomes(w, target, game, mods, firers);
    // effective wounds count damage that gets through saves, before Feel No Pain
    const dmg = damagePmf(w, target, mods, false), meanDmg = mean(damagePmf(w, {...target, fnp: null}, mods, false));
    const unsaved = new Map();
    for (const [k, p] of dist) {
      const [n, mm] = k.split(",").map(Number);
      binom(n, pSaveFail).forEach((q, u) => { const kk = u + "," + mm; unsaved.set(kk, (unsaved.get(kk) || 0) + p * q); });
    }
    const outcomes = [...unsaved].map(([k, p]) => { const [u, mm] = k.split(",").map(Number); return {u, mm, p}; }).filter(o => o.p > 1e-15);
    const perStepDamage = outcomes.reduce((t, o) => t + o.p * (o.u + o.mm), 0) * meanDmg;
    if (!(perStepDamage > 0)) return {status: "impossible", reason: "This weapon cannot damage the target", per, expected: Infinity};
    const maxU = Math.max(...outcomes.map(o => o.u)), spill = game === "aos";
    let state = Array.from({length: M + 1}, () => new Array(W + 1).fill(0));
    state[0][caps[0]] = 1;
    let expected = 0, alive = 1, steps = 0, median = null;
    while (alive > tol && steps < maxSteps) {
      expected += alive;
      const chain = [state];
      for (let i = 1; i <= maxU; i++) chain.push(applyWound(chain[i - 1], dmg, caps, W, M, false));
      const next = state.map(r => r.map(() => 0));
      for (const o of outcomes) {
        let s = chain[o.u];
        for (let j = 0; j < o.mm; j++) s = applyWound(s, dmg, caps, W, M, spill);
        for (let a = 0; a <= M; a++) for (let b = 0; b <= W; b++) next[a][b] += o.p * s[a][b];
      }
      state = next; steps++;
      alive = 1 - state[M].reduce((x, y) => x + y, 0);
      if (median == null && alive <= 0.5) median = steps;
    }
    const done = alive <= tol;
    return {status: done ? "exact" : "lower-bound", per, firers, expected, median, steps, aliveAfterCap: done ? 0 : alive,
            perStepDamage, effectiveWounds: expected * perStepDamage};
  }

  // P(at least one success in n independent attempts)
  const atLeastOnce = (p, n) => 1 - Math.pow(1 - p, n);

  const api = {dicePmf, parseWeapon, parseTarget, resolve, toDestroy, atLeastOnce, woundTarget40k, modelAllocation, totalWounds};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
