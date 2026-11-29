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
    const anti = [...txt.matchAll(/anti-([a-z \-\/]+?)\s+(\d)\+/gi)].flatMap(m => m[1].split("/").map(k => ({kw: k.trim().toUpperCase(), on: +m[2]})));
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
      lethal: has(/lethal hits/i), sustained: num(/sustained hits (\d)/i, 0), mortal: has(/devastating wounds/i),
      twin: has(/twin-linked/i), torrent: has(/torrent/i), anti, blast: has(/blast/i) ? 1 : 0,
      melta: num(/melta (\d)/i, 0), rapid: num(/rapid fire (\d)/i, 0), notes: txt,
      melee: /melee/i.test(w.type || ""), heavy: has(/\bheavy\b/i), lance: has(/\blance\b/i), ignoresCover: has(/ignores cover/i),
      precision: has(/precision/i), indirect: has(/indirect fire/i),
    };
  }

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
      if (/subtract 1 from the hit roll/i.test(t)) { if (!ranged) def.hitMelee = -1; if (!melee) def.hitRanged = -1; def.notes.push("-1 to be hit" + (melee ? " in melee" : ranged ? " at range" : "")); }
      if (/subtract 1 from the wound roll/i.test(t)) { if (/strength characteristic of that attack is greater than/i.test(t)) def.woundIfStronger = -1; else def.wound = -1; def.notes.push("-1 to be wounded" + (/greater than/i.test(t) ? " by stronger attacks" : "")); }
    }
    if (def.stealth) def.notes.push("Stealth: -1 to be hit at range");
    if (game === "aos") {
      const s = unit.stats || {};
      return {name: unit.name, toughness: null, save: parseInt(s.Save) || 7, invuln: null, wounds: parseInt(s.Health) || 1,
              models: opts.models || parseInt(s.UnitSize) || 1, fnp: s.Ward ? parseInt(s.Ward) : null, dr: 0, halve: false,
              keywords: (unit.keywords || []).map(k => k.toUpperCase()), def};
    }
    const m = (unit.models || [])[0] || {};
    return {name: unit.name, toughness: parseInt(m.T), save: parseInt(m.Sv) || 7, invuln: m.inv_sv ? parseInt(m.inv_sv) : null,
            wounds: parseInt(m.W) || 1, models: opts.models || 1, fnp: fnpM ? +fnpM[1] : null, dr, halve,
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
  function weaponOutcomes(w, t, game, mods, firers) {
    const applied = [];
    let hm = mods.hit || 0, wm = mods.wound || 0;
    const d = t.def || {};
    if (!w.melee && d.stealth && game !== "aos") { hm -= 1; applied.push("Stealth -1 hit"); }
    if (!w.melee && d.hitRanged) { hm += d.hitRanged; applied.push("target -1 to be hit"); }
    if (w.melee && d.hitMelee) { hm += d.hitMelee; applied.push("target -1 to be hit in melee"); }
    if (d.wound) { wm += d.wound; applied.push("target -1 to be wounded"); }
    if (d.woundIfStronger && game !== "aos" && w.strength > t.toughness) { wm += d.woundIfStronger; applied.push("target -1 to be wounded (S>T)"); }
    if (w.heavy && mods.stationary) { hm += 1; applied.push("Heavy +1 hit (stayed still)"); }
    if (w.lance && mods.charged) { wm += 1; applied.push("Lance +1 wound (charged)"); }
    if (w.indirect && mods.indirect) { hm -= 1; applied.push("Indirect -1 hit"); }
    let pW, cW, pH, cH, woundOn = null, critW = 6;
    if (game === "aos") {
      [pH, cH] = roll(w.hit, hm, mods.rerollHits, 6);
      [pW, cW] = roll(w.wound, wm, mods.rerollWounds, 6); woundOn = w.wound;
    } else {
      let wt = woundTarget40k(w.strength, t.toughness); woundOn = wt;
      for (const a of w.anti) if (t.keywords.some(k => k.includes(a.kw))) critW = Math.min(critW, a.on);
      [pW, cW] = roll(wt, wm, w.twin ? "all" : mods.rerollWounds, critW);
      if (w.skill != null) [pH, cH] = roll(w.skill, hm, mods.rerollHits, mods.critHitOn || 6);
    }
    let coverSave = t.save;
    if (mods.cover && !w.melee && !w.ignoresCover && !(game !== "aos" && t.save <= 3 && w.ap === 0)) { coverSave = Math.max(2, t.save - 1); applied.push("target in cover +1 save"); }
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
    const blastBonus = w.blast ? Math.floor((t.models || 1) / 5) : 0;
    const shotsEach = blastBonus ? conv(one, (() => { const a = new Array(blastBonus + 1).fill(0); a[blastBonus] = 1; return a; })()) : one;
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
  function applyWound(state, dmg, W, M, spill) {
    const out = state.map(r => r.map(() => 0));
    for (let l = 0; l <= W; l++) out[M][l] += state[M][l];
    for (let dead = 0; dead < M; dead++) for (let left = 1; left <= W; left++) {
      const p = state[dead][left]; if (!p) continue;
      dmg.forEach((pd, d) => {
        if (!pd) return;
        if (!spill) {
          const rem = left - d;
          if (rem > 0) out[dead][rem] += p * pd;
          else if (dead + 1 === M) out[M][0] += p * pd; else out[dead + 1][W] += p * pd;
        } else { // mortal wounds spill over to the next model
          let dd = dead, l2 = left, r = d;
          while (r > 0 && dd < M) { if (r >= l2) { r -= l2; dd++; l2 = W; } else { l2 -= r; r = 0; } }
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
    const W = target.wounds, M = target.models || 1;
    let state = Array.from({length: M + 1}, () => new Array(W + 1).fill(0));
    state[0][Math.min(W, opts.woundsRemaining || W)] = 1;
    const steps = [];
    for (const {weapon: w0, firers, mods: em} of volley) {
      const w = {...w0};
      const mods0 = mods; mods = {...mods0, ...(em || {})};
      if (mods.halfRange && w.rapid) w.attacks = String(w.attacks).match(/^\d+$/) ? String(+w.attacks + w.rapid) : w.attacks + "+" + w.rapid;
      const m = {...mods, extraDamage: (mods.halfRange && w.melta) ? w.melta : 0};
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
      // apply: order saveable wounds then mortal (spill-over) wounds
      const maxU = Math.max(...[...unsaved.keys()].map(k => +k.split(",")[0])), maxM = Math.max(...[...unsaved.keys()].map(k => +k.split(",")[1]));
      const byU = new Map();
      let cur = state;
      const statesU = [cur];
      for (let i = 1; i <= maxU; i++) { cur = applyWound(cur, dmgN, W, M, false); statesU.push(cur); }
      let next = state.map(r => r.map(() => 0));
      for (const [k, p] of unsaved) {
        if (p < 1e-15) continue;
        const [u, mm] = k.split(",").map(Number);
        let s = statesU[u];
        for (let j = 0; j < mm; j++) s = applyWound(s, dmgM, W, M, true);
        for (let a = 0; a <= M; a++) for (let b = 0; b <= W; b++) next[a][b] += p * s[a][b];
      }
      state = next;
      steps.push({weapon: w.name, ...exp, avgDamagePerWound: mean(dmgN)});
      mods = mods0;
    }
    const dead = new Array(M + 1).fill(0), lost = new Array(M * W + 1).fill(0);
    const start = Math.min(W, opts.woundsRemaining || W), already = W - start;
    for (let d = 0; d <= M; d++) for (let l = 0; l <= W; l++) {
      const p = state[d][l]; if (!p) continue;
      dead[d] += p;
      const L = d === M ? M * W - already : d * W + (W - l) - already;
      lost[Math.max(0, L)] += p;
    }
    return {modelsDestroyed: dead, woundsLost: lost, pDestroy: dead[M], expectedDamage: mean(lost),
            expectedModels: mean(dead), steps,
            pAtLeastDamage: k => lost.slice(k).reduce((a, b) => a + b, 0),
            pAtLeastModels: k => dead.slice(k).reduce((a, b) => a + b, 0)};
  }

  // P(at least one success in n independent attempts)
  const atLeastOnce = (p, n) => 1 - Math.pow(1 - p, n);

  const api = {dicePmf, parseWeapon, parseTarget, resolve, atLeastOnce, woundTarget40k};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
