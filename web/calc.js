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
    // sums of terms, e.g. "2+D3" (Rapid Fire D3 on top of 2 attacks) or "2D6+1"
    if (/^(?:\d*D[36]|\d+)(?:\+(?:\d*D[36]|\d+))+$/.test(s)) return s.split("+").map(dicePmf).reduce(conv, [1]);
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
  // Sustained Hits as a number or a dice value: its mean, and a mixture of outcome maps over its values
  const susMean = v => !v ? 0 : typeof v === "number" ? v : mean(dicePmf(v));
  function susMix(v, f) {
    if (!v || typeof v === "number") return f(v || 0);
    const out = new Map();
    dicePmf(v).forEach((p, k) => { if (p) for (const [key, q] of f(k)) out.set(key, (out.get(key) || 0) + p * q); });
    return out;
  }

  // ---------- one roll ----------
  // Returns [P(normal success), P(critical success)] for a D6 test with reroll policy.
  // shift a pmf down by k (k < 0), keeping every non-zero value at 1 or more (AoS: characteristics can't go below 1)
  function floorShift(pmf, k) {
    const out = [];
    pmf.forEach((p, i) => { if (!p) return; const j = i > 0 ? Math.max(1, i + k) : 0; out[j] = (out[j] || 0) + p; });
    for (let i = 0; i < out.length; i++) out[i] = out[i] || 0;
    return out;
  }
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
    // Sustained Hits N, or a dice value (D3, D6) kept as dice and resolved exactly
    const susN = susP ? (susP.match(/sustained hits (\d+)\b(?!\s*d)/i) ? +susP.match(/sustained hits (\d+)/i)[1] : (susP.match(/sustained hits (\d*d[36](?:\+\d+)?)/i) || [, 1])[1].toUpperCase()) : 0;
    const rapidM = txt.match(/rapid fire (\d*d[36](?:\+\d+)?|\d+)/i);
    if (game === "aos") {
      return {
        name: w.name, attacks: w.A, hit: parseInt(w.hit) || 7, wound: parseInt(w.wound) || 7,
        rend: Math.abs(parseInt(w.rend) || 0), damage: w.D,
        // Crit (Mortal) works on the hit roll: the attack inflicts mortal damage equal to its Damage and skips
        // the wound and save rolls (critMortal). 40K's "mortal" (Devastating Wounds) is on the wound roll.
        sustained: has(/crit \(2 hits\)/i) ? 1 : 0, lethal: has(/crit \(auto-wound\)/i), mortal: false, critMortal: has(/crit \(mortal\)/i),
        // Anti-KEYWORD (+1 Rend) against a target with that keyword; Anti-charge (+1 Rend) against a unit that charged this turn
        antiRend: [...txt.matchAll(/anti-\s*([a-z][a-z \-]*?)\s*\(\+1 rend\)/gi)].map(m => m[1].trim().toUpperCase()).filter(k => k !== "CHARGE"),
        antiCharge: has(/anti-charge\s*\(\+1 rend\)/i), chargeDamage: has(/charge \(\+1 damage\)/i),
        companion: has(/\bcompanion\b/i), shootInCombat: has(/shoot in combat/i), range: parseInt(w.range) || 0,
        torrent: false, twin: false, anti: [], blast: 0, notes: txt, melee: /melee/i.test(w.type || ""),
      };
    }
    return {
      name: w.name, attacks: w.A, skill: (w.skill === "-" || w.skill === "N/A" || /torrent/i.test(txt)) ? null : parseInt(w.skill),
      strength: parseInt(w.S), ap: Math.abs(parseInt(w.AP) || 0), damage: w.D,
      lethal: !!lethalP, lethalCond: lethalP ? condOf(lethalP) : null, sustained: susN, sustainedCond: susP ? condOf(susP) : null, mortal: !!devP, mortalCond: devP ? condOf(devP) : null,
      cleave: num(/cleave (\d)/i, 0), psychic: has(/\bpsychic\b/i),
      twin: has(/twin-linked/i), torrent: has(/torrent/i), anti, blast: has(/blast/i) ? num(/blast (\d)/i, 1) : 0,
      melta: num(/melta (\d)/i, 0), rapid: rapidM ? (/d/i.test(rapidM[1]) ? rapidM[1].toUpperCase() : +rapidM[1]) : 0, notes: txt,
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
    // names: lower case, "– EPIC HERO" and "model(s)" dropped, each word singular (Guardsmen -> guardsman)
    const sing = w => w.replace(/men$/, "man").replace(/ies$/, "y").replace(/(?<!s)s$/, "");
    const key = s => String(s || "").toLowerCase().replace(/[’‘]/g,"'").replace(/\s*[–—-]\s*epic hero\s*$/i,"").replace(/\([^)]*\)/g," ").replace(/\s+models?$/i,"").replace(/[^a-z0-9' ]/g," ").replace(/\s+/g," ").trim().split(" ").map(sing).join(" ");
    const signature = p => [parseInt(p.W)||1,parseInt(p.T)||0,parseInt(p.Sv)||7,parseInt(p.inv_sv)||0,parseInt(p.OC)||0].join("/");
    if (ms.every(p => signature(p) === signature(ms[0]))) return fallback(null);
    // a profile can name several models ("Combat Servitors and Gun Servitors", "GARLON SOULEATER, KATAR GARRIX")
    const alts = ms.map(p => String(p.name || "").split(/\s*(?:,|&|\band\b)\s*/i).map(key).filter(Boolean));
    const other = ms.findIndex(p => /^other models?$/i.test(String(p.name || "").trim()));
    const items = text => String(text).split("\n")[0].replace(/:.*$/, "").split(/,\s*(?=\d)|\s+and\s+(?=\d)/).map(x => x.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?\s+(.+?)\s*$/)).filter(Boolean)
      .filter(m => !/^models? maximum$/i.test(m[3])).map(m => ({lo: +m[1], hi: +(m[2] || m[1]), name: key(m[3])}));
    function matchAll(list) {
      const found = list.map(it => {
        const by = test => ms.map((p, i) => i).filter(i => i !== other && alts[i].some(a => test(a)));
        for (const t of [a => a === it.name, a => it.name.endsWith(" " + a) || a.endsWith(" " + it.name), a => (" " + it.name + " ").includes(" " + a + " ")]) { const r = by(t); if (r.length === 1) return r[0]; if (r.length > 1) return -2; }
        return -1;
      });
      if (found.includes(-2)) return null;
      const open = found.map((f, i) => f === -1 ? i : -1).filter(i => i >= 0);
      if (open.length) {
        const unused = ms.map((p, i) => i).filter(i => i !== other && !found.includes(i));
        if (other >= 0) open.forEach(i => { found[i] = other; });
        else if (open.length === 1 && unused.length === 1) found[open[0]] = unused[0];
        else return null;
      }
      return list.map((it, i) => ({lo: it.lo, hi: it.hi, profile: ms[found[i]]}));
    }
    // "One of the following:" lists whole alternative compositions, one per line
    const lines = (unit.composition || []).map(l => String(l).trim()).filter(Boolean);
    const oneOf = lines.findIndex(l => /one of the following/i.test(l));
    const comps = (oneOf >= 0 ? lines.slice(oneOf + 1).map(l => [l]) : [lines]).map(ls => matchAll(ls.flatMap(items)));
    if (!comps.some(Boolean)) return fallback("Mixed composition could not be matched to named model profiles");
    const solutions = new Map();
    for (const comp of comps.filter(Boolean)) {
      if (comp.some(x => x.hi < x.lo)) continue;
      (function visit(i,left,acc) {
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
      })(0,n,[]);
    }
    if(solutions.size!==1)return fallback("Mixed composition is ambiguous or incompatible with the listed model count");
    return {profiles:solutions.values().next().value,issue:null};
  }
  function totalWounds(t){return t.modelWounds?t.modelWounds.reduce((a,b)=>a+b,0):t.wounds*(t.models||1);}

  /* Defensive abilities of one 40K unit (11th edition), read sentence by sentence from its datasheet and the
   * datasheets of attached leaders. Only confirmed effects are applied: Stealth, -1 to be hit / wounded (also
   * "if the Strength ... is greater than ... Toughness"), worsen AP by 1, -1 Damage, halve Damage, Feel No
   * Pain (also against mortal wounds only). "While this model is leading a unit" and "While a <KEYWORD>
   * model is leading this unit" are settled from the attached leaders. Any other effect on incoming attacks
   * (a condition, a choice, once per battle, psychic attacks only, a wargear option, one model only) is
   * listed in notModelled by name, never approximated. */
  const COND = /\b(if|unless|while|whilst|until|once per|twice per|the first time|select|roll one d6|battle-shocked|within|instead)\b/i;
  // sentences about attacks against this unit (its own attacks are the attacker's business)
  const RELEVANT = /attacks? targets? (this|that|the bearer[’']s|its) (unit|model)|is allocated to (this|that|a) model|feel no pain|benefit of cover|\bstealth\b|to be (hit|wounded)/i;
  function parseDefence(unit, opts = {}) {
    const leaders = opts.leaders || [];
    const kwOf = u => (u.keywords || []).map(k => String(k).toUpperCase());
    const ledBy = what => {
      const words = String(what).toUpperCase().replace(/[’']/g, "'").split(/\s+/).filter(w => w && w !== "MODEL" && w !== "A" && w !== "AN");
      return leaders.some(l => { const ks = kwOf(l), nm = String(l.name || "").toUpperCase(); return words.every(w => ks.includes(w) || ks.includes(w.replace(/S$/, ""))) || nm.includes(words.join(" ")); });
    };
    const def = {hitRanged: 0, hitMelee: 0, wound: 0, woundIfStronger: 0, apWorseRanged: 0, apWorseMelee: 0, stealth: false, notes: []};
    const out = {fnp: null, fnpMortal: null, dr: 0, halve: false, def, notModelled: []};
    const skip = (a, why) => { const k = (a.name || "ability") + (why && !String(a.name || "").toLowerCase().includes(why) ? " (" + why + ")" : ""); if (!out.notModelled.includes(k)) out.notModelled.push(k); };
    const sources = [...(unit.abilities || []).map(a => ({a, leader: false})), ...leaders.filter(l => l !== unit).flatMap(l => (l.abilities || []).map(a => ({a, leader: true})))];
    for (const {a, leader} of sources) {
      const name = String(a.name || "").trim(), type = String(a.type || "");
      if (!leader && /^stealth$/i.test(name)) { def.stealth = true; continue; }
      const core = name.match(/^feel no pain (\d)\+$/i);
      if (core && !leader) { out.fnp = out.fnp ? Math.min(out.fnp, +core[1]) : +core[1]; continue; }
      const text = String(a.text || "").replace(/\s+/g, " ").trim();
      if (!leader && !/wargear/i.test(type) && !/\(aura\)/i.test(name) &&
          /^attacks that target this unit have [−–-]1 AP\.?$/i.test(text)) {
        def.apWorseRanged = def.apWorseMelee = 1;
        def.notes.push("Incoming AP worsened by 1");
        continue;
      }
      if (!text || !RELEVANT.test(text)) continue;
      if (/wargear/i.test(type)) { skip(a, "wargear, only if equipped"); continue; }
      if (/\(aura\)/i.test(name)) { skip(a, "aura"); continue; }
      for (let s of text.split(/(?<=[.])\s+|(?<=[.])(?=while the bearer\b)/i)) {
        if (!RELEVANT.test(s)) continue;
        // A personal ability or a lone bearer does not confer Stealth on a bodyguard.
        if (/^while (?:the bearer|this model) is leading a unit,\s*models in that unit have the stealth ability\.?$/i.test(s)) {
          if (leader) def.stealth = true;
          continue;
        }
        let m;
        if ((m = s.match(/^while (?:this model|this unit) is leading a unit,\s*/i))) { if (!leaders.length) continue; s = s.slice(m[0].length).replace(/\bthat unit\b/gi, "this unit"); }
        else if ((m = s.match(/^while an? (.+?) (?:model )?is leading this unit,\s*/i))) { if (!ledBy(m[1])) continue; s = s.slice(m[0].length); }
        else if (leader && !/(this model[’']s|the bearer[’']s|its) unit|models in (this|that) unit/i.test(s)) continue;
        const stronger = /if the strength characteristic of that attack is greater than (?:the toughness characteristic of )?this (?:unit|model)(?:[’']s toughness characteristic)?,?\s*/i;
        const isStronger = stronger.test(s); s = s.replace(stronger, "");
        if (COND.test(s) || /psychic attack|mortal wounds? (is|are) allocated|character models? in this unit|other character|that character/i.test(s) && !/feel no pain \d\+ ability against mortal wounds\.?$|feel no pain \d\+ against mortal wounds\.?$/i.test(s)) { skip(a); continue; }
        const melee = /melee attack/i.test(s), ranged = /ranged attack/i.test(s);
        let used = false;
        if (/attack targets this (unit|model)/i.test(s)) {
          if (/subtract 1 from the hit roll|-1 to (the )?hit rolls?/i.test(s)) { if (!ranged) def.hitMelee = -1; if (!melee) def.hitRanged = -1; def.notes.push("-1 to be hit" + (melee ? " in melee" : ranged ? " at range" : "")); used = true; }
          if (/subtract 1 from the wound roll|-1 to (the )?wound rolls?/i.test(s)) { if (isStronger) def.woundIfStronger = -1; else def.wound = -1; def.notes.push("-1 to be wounded" + (isStronger ? " by stronger attacks" : "")); used = true; }
          if (/worsen the armou?r penetration characteristic of that attack by 1/i.test(s)) { if (!ranged) def.apWorseMelee = 1; if (!melee) def.apWorseRanged = 1; def.notes.push("AP worsened by 1" + (melee ? " in melee" : ranged ? " at range" : "")); used = true; }
        }
        if (/is allocated to/i.test(s) && !melee && !ranged) {
          if (/subtract 1 from (?:the damage characteristic of that attack|that attack[’']s damage characteristic)/i.test(s)) { out.dr = 1; used = true; }
          if (/halve the damage characteristic/i.test(s)) { out.halve = true; used = true; }
        }
        const f = s.match(/feel no pain (\d)\+/i);
        if (f && !isStronger) {
          if (/against mortal wounds\.?$/i.test(s)) { out.fnpMortal = out.fnpMortal ? Math.min(out.fnpMortal, +f[1]) : +f[1]; used = true; }
          else if (!/against/i.test(s)) { out.fnp = out.fnp ? Math.min(out.fnp, +f[1]) : +f[1]; used = true; }
        }
        if (!used) skip(a);
      }
    }
    if (def.stealth) def.notes.push("Stealth worsens incoming ranged BS by 1. It does not stack with terrain cover and still applies against Ignores Cover.");
    return out;
  }

  // Defensive profile from a Wahapedia unit (40K or AoS).
  function parseTarget(unit, game, opts = {}) {
    if (game === "aos") {
      const s = unit.stats || {};
      const def = {hitRanged: 0, hitMelee: 0, wound: 0, woundIfStronger: 0, stealth: false, notes: []};
      return {name: unit.name, toughness: null, save: parseInt(s.Save) || 7, invuln: null, wounds: parseInt(s.Health) || 1,
              models: opts.models || parseInt(s.UnitSize) || 1, fnp: s.Ward ? parseInt(s.Ward) : null, dr: 0, halve: false,
              keywords: (unit.keywords || []).map(k => k.toUpperCase()), def};
    }
    const D = parseDefence(unit, opts);
    const n=opts.models||1,starting=opts.startingModels||n;
    const allocation=modelAllocation(unit,game,starting);
    const keywords=(unit.keywords || []).map(k => k.toUpperCase()), isChar=keywords.includes("CHARACTER");
    // Keywords are listed per datasheet. In a CHARACTER unit with several model profiles (Saint Celestine and
    // her Geminae Superia) only the EPIC HERO model, or the model named like the unit, is a CHARACTER model.
    const nk=x=>String(x||"").toLowerCase().replace(/\s*[–—-]\s*epic hero\s*$/i,"").replace(/[^a-z0-9]/g,"");
    const heroes=(unit.composition||[]).filter(l=>/epic hero/i.test(l)).map(l=>nk(String(l).replace(/^\s*\d+(?:\s*[-–—]\s*\d+)?\s+/,"")));
    const named=(unit.models||[]).filter(m=>heroes.includes(nk(m.name))||nk(unit.name).includes(nk(m.name))&&nk(m.name));
    const charModel=p=>isChar&&((unit.models||[]).length<2||!named.length||named.includes(p));
    const prof=p=>({W:parseInt(p.W)||1,T:parseInt(p.T)||0,save:parseInt(p.Sv)||7,invuln:p.inv_sv&&parseInt(p.inv_sv)?parseInt(p.inv_sv):null,
      fnp:D.fnp,fnpMortal:D.fnpMortal,dr:D.dr,halve:D.halve,character:charModel(p),bodyguard:true,label:p.name||unit.name});
    // 05.03: one allocation group per CHARACTER model, one for all other models with the same W, Sv and InSv
    let pm=allocation.profiles.map(prof);
    const gkey=(p,i)=>p.character?"C"+i:p.W+"/"+p.save+"/"+(p.invuln||0);
    pm.forEach((p,i)=>{p.group=gkey(p,i);});
    pm=pm.map((p,i)=>[p,i]).sort((a,b)=>(a[0].character-b[0].character)||(a[0].W-b[0].W)||String(a[0].group).localeCompare(String(b[0].group))||(a[0].T-b[0].T)||(a[1]-b[1])).map(x=>x[0]);
    const profiles=starting>=n?pm.slice(starting-n):pm;
    const m=profiles[0]||{};
    const mixed=new Set(profiles.map(p=>p.group)).size>1||profiles.some(p=>p.T!==m.T);
    const t={name:unit.name,toughness:Math.max(...profiles.map(p=>p.T)),save:m.save||7,invuln:m.invuln||null,
            wounds:m.W||1,models:n,modelWounds:profiles.map(p=>p.W),
            compositionIssue:allocation.issue||(starting<n?"Remaining models exceed starting models":null),mixedDefense:false,
            fnp:D.fnp,fnpMortal:D.fnpMortal,dr:D.dr,halve:D.halve,notModelled:D.notModelled,
            keywords, def:D.def};
    if(mixed)t.perModel=profiles;
    return t;
  }

  /* An attached unit as one target (19.02, 05.03): bodyguard models first, then one allocation group per
   * CHARACTER model. Wound rolls use the highest Toughness among bodyguard models still on the battlefield. */
  function expandProfile(t, extra){
    if(t.perModel)return t.perModel.map(p=>({...p,bodyguard:extra.bodyguard!==false,group:(extra.prefix||"")+p.group}));
    const character=(t.keywords||[]).includes("CHARACTER");
    return (t.modelWounds||Array(t.models||1).fill(t.wounds)).map(W=>({W,T:t.toughness,save:t.save,invuln:t.invuln||null,fnp:t.fnp||null,fnpMortal:t.fnpMortal||null,dr:t.dr||0,halve:!!t.halve,
      character,bodyguard:extra.bodyguard!==false,label:t.name,group:(extra.prefix||"")+(character?"C":W+"/"+t.save+"/"+(t.invuln||0))}));
  }
  function attachedTarget(bodyguard, characters){
    const bg=expandProfile(bodyguard,{bodyguard:true,prefix:"B:"});
    const ch=characters.flatMap((c,i)=>expandProfile(c,{bodyguard:false,prefix:"L"+i+":"}).map((p,j)=>({...p,group:p.character?p.group+":"+j:p.group})));
    // 05.03: CHARACTER groups come last; non-CHARACTER models of a leader unit (Geminae Superia) are ordinary groups
    const perModel=[...bg,...ch.filter(p=>!p.character),...ch.filter(p=>p.character)];
    return {...bodyguard,name:bodyguard.name,models:perModel.length,modelWounds:perModel.map(p=>p.W),perModel,
      toughness:Math.max(...bg.map(p=>p.T)),notModelled:[...new Set([...(bodyguard.notModelled||[]),...characters.flatMap(c=>c.notModelled||[])])]};
  }

  function saveFail(save, ap, invuln) {
    let need = save + ap;
    if (invuln) need = Math.min(need, invuln);
    need = Math.max(need, 2);
    return need > 6 ? 1 : (need - 1) / 6;
  }

  // ---------- one weapon: distributions of (saveable wounds, unsaveable wounds) ----------
  // Returns {pmf: 2D array [normalUnsaved][mortal]} flattened as list of {n, m, p}.
  // Tankbustas restrict these profiles in a unit rule, not in each weapon's
  // keywords. Keep the restriction narrow: other units may name a profile Hunter.
  function profileEligible(weapon, target, game) {
    if (game === "aos" || !/^(?:Busta Rokkit Launcha|Smash Hammer)\s*[-–—:]\s*Hunter$/i.test(weapon.name || "")) return true;
    return kwMatch(target, {kws: ["MONSTER", "VEHICLE"]});
  }
  function kwMatch(t, c) { const ks = (t.keywords || []).map(k => k.toUpperCase()); const has = c.kws ? c.kws.some(k => ks.includes(k) || ks.some(x => x === k.replace(/S$/, ""))) : ks.some(x => x.includes(c.kw)); return c.neg ? !has : has; }
  function weaponOutcomes(w, t, game, mods, firers) {
    const applied = [];
    w = {...w};
    // weapon buffs passed as modifiers (stratagems, leader and detachment abilities)
    if (mods.ap && game !== "aos") { w.ap = (w.ap || 0) + mods.ap; applied.push(`AP improved by ${mods.ap}`); }
    if (mods.ap && game === "aos") { const r0 = w.rend || 0; w.rend = Math.max(0, r0 + mods.ap); applied.push(mods.ap > 0 ? `Rend +${mods.ap}` : `Rend ${mods.ap}${r0 + mods.ap < 0 ? " (Rend cannot go below 0)" : ""}`); }
    // AoS: "subtract N from the Rend characteristic of [melee|ranged] weapons used for attacks that target this unit" (Rend can't go below 0)
    const rendMinus = game === "aos" ? ((t.def || {})[w.melee ? "rendMinusMelee" : "rendMinusRanged"] || 0) : 0;
    if (rendMinus && (w.rend || 0) > 0) { const r0 = w.rend; w.rend = Math.max(0, r0 - rendMinus); applied.push(`target: Rend −${rendMinus}${r0 - rendMinus < 0 ? " (Rend cannot go below 0)" : ""}`); }
    if (mods.strength && game !== "aos") { w.strength = (w.strength || 0) + mods.strength; applied.push(`+${mods.strength} Strength`); }
    if (mods.ignoresCover) w.ignoresCover = true;
    if (mods.lethal && !w.lethal) { w.lethal = true; w.lethalCond = null; applied.push("Lethal Hits"); }
    if (mods.sustained && susMean(w.sustained) < susMean(mods.sustained)) { w.sustained = mods.sustained; w.sustainedCond = null; applied.push(`Sustained Hits ${mods.sustained}`); }
    if (mods.dev && !w.mortal) { w.mortal = true; w.mortalCond = null; applied.push("Devastating Wounds"); }
    const apWorse = game !== "aos" ? ((t.def || {})[w.melee ? "apWorseMelee" : "apWorseRanged"] || 0) + (mods.apWorse || 0) : 0;
    if (apWorse && w.ap > 0) { w.ap = Math.max(0, w.ap - apWorse); applied.push(`AP worsened by ${apWorse} (AP cannot be worse than 0)`); }
    if (w.lethal && w.lethalCond && !kwMatch(t, w.lethalCond)) w.lethal = false;
    if (mods.lethalRoll) w.lethal = false;
    if (w.mortal && w.mortalCond && !kwMatch(t, w.mortalCond)) w.mortal = false;
    if (w.sustained && w.sustainedCond && !kwMatch(t, w.sustainedCond)) w.sustained = 0;
    let hm = mods.hit || 0, wm = mods.wound || 0;
    const d = t.def || {};
    // 11th edition: cover and Stealth both give the "benefit of cover", which worsens the attacker's BS by 1 (not a save bonus; not cumulative).
    // December 2026 balance update: Ignores Cover no longer removes the benefit of cover that Stealth gives; it still removes terrain and Indirect Fire cover.
    let skillAdj = 0;
    const terrainCover = !w.ignoresCover && (mods.cover || (w.indirect && mods.indirect));
    const coverBenefit = game !== "aos" && !w.melee && w.skill != null && (d.stealth || terrainCover);
    if (coverBenefit) { skillAdj += 1; applied.push(d.stealth && !terrainCover ? (w.ignoresCover ? "Stealth: benefit of cover, BS worsened by 1 (Ignores Cover no longer removes it)" : "Stealth: benefit of cover, BS worsened by 1") : "benefit of cover: BS worsened by 1"); }
    if (game !== "aos" && !w.melee && mods.plunging && w.skill != null) { skillAdj -= 1; applied.push("Plunging Fire: BS improved by 1"); }
    // Age of Sigmar cover: -1 to hit rolls for attacks that target the unit, unless it charged this turn or has FLY
    if (game === "aos" && mods.cover) {
      if (mods.targetCharged || (t.keywords || []).includes("FLY")) applied.push("no cover (target " + (mods.targetCharged ? "charged this turn" : "has FLY") + ")");
      else { hm -= 1; applied.push("cover: −1 to hit"); }
    }
    if (!w.melee && d.hitRanged) { hm += d.hitRanged; applied.push(`target ${d.hitRanged} to be hit`); }
    if (w.melee && d.hitMelee) { hm += d.hitMelee; applied.push(`target ${d.hitMelee} to be hit in melee`); }
    if (d.wound) { wm += d.wound; applied.push(`target ${d.wound} to be wounded`); }
    if (d.woundIfStronger && game !== "aos" && w.strength > t.toughness) { wm += d.woundIfStronger; applied.push("target -1 to be wounded (S>T)"); }
    if (w.heavy && mods.stationary) { hm += 1; applied.push("Heavy +1 hit (stayed still)"); }
    if (w.lance && mods.charged) { wm += 1; applied.push("Lance +1 wound (charged)"); }
    let indirectMin = null;
    if (game !== "aos" && w.indirect && mods.indirect) { indirectMin = mods.spotted ? 4 : 7; applied.push(mods.spotted ? "Indirect Fire (stationary, target spotted): unmodified 1-3 miss, no hit re-rolls" : "Indirect Fire: only unmodified 6s hit, no hit re-rolls"); }
    if (w.psychic && game !== "aos" && (hm < 0 || skillAdj > 0)) { hm = Math.max(hm, 0); skillAdj = Math.min(skillAdj, 0); applied.push("Psychic: negative hit/BS modifiers ignored"); }
    let pW, cW, pH, cH, woundOn = null, critW = 6;
    if (game === "aos") {
      for (const k of w.antiRend || []) if (kwMatch(t, {kws: [k]})) { w.rend = (w.rend || 0) + 1; applied.push(`Anti-${k} +1 Rend`); }
      if (w.antiCharge && mods.targetCharged) { w.rend = (w.rend || 0) + 1; applied.push("Anti-charge +1 Rend (target charged)"); }
      if (w.chargeDamage && mods.charged) applied.push("Charge +1 Damage (charged)");
      if (mods.critHitOn && mods.critHitOn < 6) applied.push(`critical hits on ${mods.critHitOn}+`);
      if (mods.critEffect && !w.sustained && !w.lethal && !w.critMortal) {
        if (mods.critEffect === "2hits") w.sustained = 1; else if (mods.critEffect === "auto") w.lethal = true; else if (mods.critEffect === "mortal") w.critMortal = true;
        applied.push({"2hits": "Crit (2 Hits)", auto: "Crit (Auto-wound)", mortal: "Crit (Mortal)"}[mods.critEffect]);
      }
      [pH, cH] = roll(w.hit, hm, mods.rerollHits, mods.critHitOn || 6);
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
        // Fire Overwatch snap shooting (core stratagem): only unmodified 6s hit, they are not critical hits, and hit rolls can't be re-rolled
        if (mods.snap) { pH = 1 / 6; cH = 0; applied.push("Fire Overwatch: only unmodified 6s hit (not critical hits), no hit re-rolls"); }
      } else if (mods.snap) applied.push("Fire Overwatch: Torrent still hits automatically");
    }
    const coverSave = t.save;
    if (Math.abs(hm) > 1 || Math.abs(wm) > 1) applied.push("modifiers capped at ±1");
    // AoS: Rend and save bonuses are modifiers to the save roll; the net modifier is never better than +1
    const saveBonus = game === "aos" ? (d.save || 0) + (mods.saveBonus || 0) : 0;
    const aosSaveMod = game === "aos" ? Math.max(-1, (w.rend || 0) - saveBonus) : 0;
    if (game === "aos" && saveBonus) applied.push(saveBonus - (w.rend || 0) > 1 ? `+${saveBonus} to save (net save modifier capped at +1)` : `+${saveBonus} to save`);
    const pSaveFail = game === "aos" ? saveFail(coverSave, aosSaveMod, null) : saveFail(coverSave, w.ap, t.invuln);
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
      if (game === "aos" && w.critMortal) critD = new Map([["0,1", 1]]);
      else if (w.lethal) {
        critD = new Map([["1,0", 1]]);
        const extra = susMix(w.sustained, k => woundRolls(k));
        const nd = new Map();
        for (const [k1, p1] of critD) for (const [k2, p2] of extra) { const [a, b] = k1.split(",").map(Number), [c, d] = k2.split(",").map(Number); add(nd, p1, a + c, b + d, p2); }
        critD = nd;
      } else critD = susMix(w.sustained, k => woundRolls(1 + k));
      for (const [k, p] of critD) per.set(k, (per.get(k) || 0) + cH * p);
    }
    // attacks distribution
    let atk = [1];
    // AoS Battle Damaged (2026-12-22): the weapon's Attacks characteristic is set while the unit has N+ damage points
    if (mods.attacksSet != null) applied.push(`Battle damaged: Attacks ${mods.attacksSet} (was ${w.attacks})`);
    const one = dicePmf(mods.attacksSet != null ? String(mods.attacksSet) : w.attacks);
    const blastBonus = (w.blast || w.cleave) ? Math.floor((t.models || 1) / 5) * ((w.blast || 0) + (w.cleave || 0)) : 0;
    const bonusA = blastBonus + (mods.attacks || 0);
    // a negative modifier (AoS spells): characteristics cannot be modified below 1
    const shotsEach = bonusA > 0 ? conv(one, (() => { const a = new Array(bonusA + 1).fill(0); a[bonusA] = 1; return a; })()) : bonusA < 0 ? floorShift(one, bonusA) : one;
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
    const saveNeed = game === "aos" ? coverSave + aosSaveMod : (t.invuln ? Math.min(coverSave + w.ap, t.invuln) : coverSave + w.ap);
    return {dist: total, pSaveFail, probs: {critMortal: !!w.critMortal, rend: game === "aos" ? w.rend : undefined, hit: auto ? 1 : pH + cH, critHit: auto ? 0 : cH, wound: pW + cW, critWound: cW,
      woundOn, critWoundOn: critW, saveNeed, ap: game === "aos" ? w.rend : w.ap, toughness: t.toughness, applied, blastBonus, sustained: susMean(w.sustained), sustainedSpec: w.sustained, lethal: !!w.lethal, mortal: !!w.mortal, twin: !!w.twin, auto,
      attacksMean: mean(atk)}};
  }

  // Damage pmf of one wound after damage modifiers and FNP / ward.
  function damagePmf(w, t, mods, ignoreDr, mortal) {
    if (mortal && t.fnpMortal && (!t.fnp || t.fnpMortal < t.fnp)) t = {...t, fnp: t.fnpMortal};
    let raw = dicePmf(w.damage);
    if (mods.extraDamage > 0) raw = new Array(mods.extraDamage).fill(0).concat(raw);
    else if (mods.extraDamage < 0) raw = floorShift(raw, mods.extraDamage);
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

  // Apply one damaging attack to the target state matrix [dead][woundsLeftOnCurrent]. dmg is one damage pmf,
  // or one pmf per model in allocation order; fails(dead) says whether the attack inflicts damage on the
  // model currently being allocated to (default: always), so a save roll can depend on the allocation group.
  function applyWound(state, dmg, caps, W, M, spill, fails) {
    const per = Array.isArray(dmg[0]);
    const out = state.map(r => r.map(() => 0));
    for (let l = 0; l <= W; l++) out[M][l] += state[M][l];
    for (let dead = 0; dead < M; dead++) {
      if (fails && !fails(dead)) { for (let l = 0; l <= W; l++) out[dead][l] += state[dead][l]; continue; }
      const dm = per ? dmg[dead] : dmg;
      for (let left = 1; left <= W; left++) {
        const p = state[dead][left]; if (!p) continue;
        dm.forEach((pd, d) => {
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
    }
    return out;
  }
  const zeroState = (M, W) => Array.from({length: M + 1}, () => new Array(W + 1).fill(0));
  const addInto = (a, b, k) => { for (let i = 0; i < a.length; i++) for (let j = 0; j < a[i].length; j++) a[i][j] += k * b[i][j]; };
  const aliveMass = (s, M) => { let t = 0; for (let i = 0; i < M; i++) for (const x of s[i]) t += x; return t; };

  /* ---------- units whose models differ (11th edition 05.02.01, 05.03, 05.04, 06.02) ----------
   * target.perModel lists every model in allocation order with its W, T, Sv, InSv, Feel No Pain and damage
   * modifiers, its allocation group and whether it is a CHARACTER or a bodyguard model. Exact rules:
   * - wound rolls use the highest T among bodyguard models on the battlefield (attached unit), otherwise the
   *   highest T among the unit's models: each weapon is resolved separately for each Toughness the target
   *   can have at that moment;
   * - all save rolls of a weapon are made together and applied from the lowest result to the highest, each to
   *   the current allocation group (a die fails if it is below that group's InSv and below its Sv after AP);
   *   the next group becomes current when every model in the current group is destroyed. This is computed by
   *   going through the faces 1..6 in turn: with r dice left (all showing at least f), the number showing f is
   *   Binomial(r, 1/(7-f));
   * - mortal wounds (Devastating Wounds) are applied after the normal damage, to the same model sequence:
   *   non-CHARACTER models first, CHARACTER models last.
   * The order of the groups is the defender's choice: resolve() tries every order allowed (wounded group
   * first, CHARACTER groups last) and keeps the one with the least expected damage, fixed for the activation. */
  function toughAt(pm) {
    const out = [];
    for (let d = 0; d < pm.length; d++) { const alive = pm.slice(d), bg = alive.filter(p => p.bodyguard !== false); out.push(Math.max(...(bg.length ? bg : alive).map(p => p.T))); }
    return out;
  }
  const needOf = (p, ap) => { let n = p.save + ap; if (p.invuln) n = Math.min(n, p.invuln); return Math.min(7, Math.max(2, n)); };
  function modelProfile(target, M, caps) {
    const pm = target.perModel;
    if (!pm) return null;
    if (pm.length !== M || pm.some((p, i) => p.W !== caps[i])) throw new Error("Per-model profile does not match the model order");
    // models that differ only in W: one save, Toughness and damage profile, so the single-profile kernel is exact
    const k = p => [p.T, p.save, p.invuln || 0, p.fnp || 0, p.fnpMortal || 0, p.dr || 0, !!p.halve].join("/");
    if (pm.every(p => k(p) === k(pm[0]))) return null;
    return pm;
  }
  // Saves for one weapon from state S: dist over (saveable, mortal) counts -> new state and expected failed saves.
  // Works on flat arrays (row = models destroyed, column = wounds left) from the first occupied row down, since
  // damage never moves a target back up.
  function groupSaves(S, dist, needAt, dmgAt, dmgMAt, caps, W, M) {
    const lo = Math.min(...needAt), hi = Math.max(...needAt), Z = W + 1, size = (M + 1) * Z;
    let top = 0;
    while (top < M && S[top].every(x => !x)) top++;
    const hits = pmfs => pmfs.map(pmf => { const o = []; pmf.forEach((p, d) => { if (p) o.push(d, p); }); return o; });
    const normal = hits(dmgAt), mortal = hits(dmgMAt), hpt = top * Z, end = M * Z;
    const blank = () => new Float64Array(size);
    const add = (a, b, k) => { for (let i = hpt; i < size; i++) a[i] += k * b[i]; };
    const alive = s => { let t = 0; for (let i = hpt; i < end; i++) t += s[i]; return t; };
    // one attack that gets through on the models where need > face (face null: on every model); no spill
    const wound = (s, dmg, face) => {
      const out = blank();
      for (let l = 0; l < Z; l++) out[end + l] = s[end + l];
      for (let d = top; d < M; d++) {
        const row = d * Z;
        if (face != null && !(face < needAt[d])) { for (let l = 0; l < Z; l++) out[row + l] += s[row + l]; continue; }
        const dm = dmg[d], over = d + 1 === M ? end : row + Z + caps[d + 1];
        for (let left = 1; left <= W; left++) {
          const p = s[row + left]; if (!p) continue;
          for (let i = 0; i < dm.length; i += 2) out[left > dm[i] ? row + left - dm[i] : over] += p * dm[i + 1];
        }
      }
      return out;
    };
    const byN = new Map();
    let maxN = 0;
    for (const [k, p] of dist) { if (p < 1e-15) continue; const [n, mm] = k.split(",").map(Number); maxN = Math.max(maxN, n); const r = byN.get(n) || byN.set(n, new Map()).get(n); r.set(mm, (r.get(mm) || 0) + p); }
    // faces below every group's need: always damage
    const s0 = blank();
    for (let d = top; d <= M; d++) for (let l = 0; l < Z; l++) s0[d * Z + l] = S[d][l];
    const chain = [s0], fails = [0];
    for (let c = 1; c <= maxN; c++) { fails.push(fails[c - 1] + alive(chain[c - 1])); chain.push(wound(chain[c - 1], normal)); }
    let T = new Map(); // dice left and mortal wounds -> {r, mm, s, f}
    const put = (map, r, mm, s, k, f) => { const key = r * 100003 + mm; let e = map.get(key); if (!e) map.set(key, e = {r, mm, s: blank(), f: 0}); add(e.s, s, k); e.f += f; };
    for (const [n, mms] of byN) binom(n, (lo - 1) / 6).forEach((b, c) => { if (b < 1e-15) return; for (const [mm, p] of mms) put(T, n - c, mm, chain[c], p * b, p * b * fails[c]); });
    for (let f = lo; f < hi; f++) {
      const N = new Map();
      for (const e of T.values()) {
        const bn = binom(e.r, 1 / (7 - f));
        let cur = e.s, acc = 0;
        for (let c = 0; c <= e.r; c++) {
          if (bn[c] > 1e-15) put(N, e.r - c, e.mm, cur, bn[c], bn[c] * e.f + bn[c] * acc);
          if (c < e.r) { for (let d = top; d < M; d++) if (f < needAt[d]) for (let l = 0; l < Z; l++) acc += cur[d * Z + l]; cur = wound(cur, normal, f); }
        }
      }
      T = N;
    }
    // remaining dice pass; then mortal wounds
    const out = blank(), byMM = new Map();
    let failed = 0;
    for (const e of T.values()) { failed += e.f; const s = byMM.get(e.mm) || byMM.set(e.mm, blank()).get(e.mm); add(s, e.s, 1); }
    for (const [mm, s1] of byMM) { let s = s1; for (let j = 0; j < mm; j++) s = wound(s, mortal); add(out, s, 1); }
    return {state: Array.from({length: M + 1}, (_, d) => Array.from(out.subarray(d * Z, d * Z + Z))), failed};
  }
  // One weapon against a perModel target from state: split by the Toughness in force, saves by group.
  function mixedStep(state, w, target, game, mods, firers, pm, caps, W, M, cache) {
    const tAt = cache.tAt || (cache.tAt = toughAt(pm));
    const next = zeroState(M, W);
    for (let l = 0; l <= W; l++) next[M][l] = state[M][l];
    const parts = new Map();
    for (let d = 0; d < M; d++) { const T = tAt[d]; if (!parts.has(T)) parts.set(T, zeroState(M, W)); parts.get(T)[d] = state[d].slice(); }
    const total = aliveMass(state, M);
    let stats = null, failed = 0, mortal = 0, wounds = 0, wsum = 0;
    for (const [T, S] of parts) {
      const mass = aliveMass(S, M);
      let o = cache.out && cache.out.get(T);
      if (!o) {
        o = weaponOutcomes(w, {...target, toughness: T}, game, mods, firers);
        const needAt = pm.map(p => needOf(p, o.probs.ap));
        const dmgAt = pm.map(p => damagePmf(w, {...target, ...p}, mods, false)), dmgMAt = pm.map(p => damagePmf(w, {...target, ...p}, mods, false, true));
        o = {...o, needAt, dmgAt, dmgMAt};
        if (cache.out) cache.out.set(T, o);
      }
      if (!stats || T === tAt[0]) stats = o;
      if (mass < 1e-300) continue;
      const r = groupSaves(S, o.dist, o.needAt, o.dmgAt, o.dmgMAt, caps, W, M);
      addInto(next, r.state, 1);
      const k = total > 0 ? mass / total : 0;
      failed += r.failed; wsum += k;
      for (const [key, p] of o.dist) { const [n, mm] = key.split(",").map(Number); wounds += k * (n + mm) * p; mortal += k * mm * p; }
    }
    return {state: next, stats, failed, mortal, wounds};
  }
  // Allocation orders the defender may choose (05.03): the wounded group first, non-CHARACTER groups before
  // CHARACTER groups, otherwise any order. Returns index permutations of perModel (at most 120).
  function allocationOrders(target, firstWounded) {
    const pm = target.perModel; if (!pm) return null;
    const segs = [];
    pm.forEach((p, i) => { const s = segs[segs.length - 1]; if (s && s.group === p.group) s.idx.push(i); else segs.push({group: p.group, character: !!p.character, idx: [i]}); });
    if (segs.length < 2) return null;
    const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms([...a.slice(0, i), ...a.slice(i + 1)]).map(r => [x, ...r]));
    const fixed = firstWounded ? [segs[0]] : [];
    const rest = segs.slice(fixed.length), nc = rest.filter(s => !s.character), ch = rest.filter(s => s.character);
    const fact = k => k <= 1 ? 1 : k * fact(k - 1), count = fact(nc.length) * fact(ch.length);
    if (count > 120) return {orders: [pm.map((_, i) => i)], limited: true};
    // orders that differ only by swapping identical groups give the same result: keep one of each
    const sig = s => s.idx.map(i => { const p = pm[i]; return [p.W, p.T, p.save, p.invuln || 0, p.fnp || 0, p.fnpMortal || 0, p.dr || 0, !!p.halve, p.bodyguard !== false].join("/"); }).join(",");
    const out = [], seen = new Set();
    for (const a of perms(nc)) for (const b of perms(ch)) {
      const segsInOrder = [...fixed, ...a, ...b], k = segsInOrder.map(sig).join("|");
      if (seen.has(k)) continue; seen.add(k);
      out.push(segsInOrder.flatMap(s => s.idx));
    }
    return {orders: out, limited: false};
  }
  function reorderTarget(target, order) {
    const perModel = order.map(i => target.perModel[i]);
    return {...target, perModel, modelWounds: perModel.map(p => p.W)};
  }
  const groupLabel = p => `${p.label} (W${p.W}, Sv ${p.save}+${p.invuln ? ", " + p.invuln + "++" : ""}${p.character ? ", CHARACTER" : ""})`;
  function orderSummary(t) {
    const out = [];
    t.perModel.forEach(p => { const last = out[out.length - 1]; if (last && last.group === p.group) last.models++; else out.push({group: p.group, label: groupLabel(p), models: 1}); });
    return out.map(g => g.models + "× " + g.label);
  }

  /**
   * Resolve a volley: weapons [{weapon (parsed), firers}] against target.
   * mods: {hit, wound, rerollHits, rerollWounds, critHitOn, extraDamage, halfRange}
   * opts: {woundsRemaining} on the first model, {models} alive. {firstWounded}: the first model already carries its
   * remaining wounds in perModel, so its group keeps the front place in the allocation order.
   */
  function resolve(volley, target, game, mods = {}, opts = {}) {
    if (precisionApplies(volley, target, game, mods, opts)) return resolvePrecision(volley, target, game, mods, opts);
    const A = game !== "aos" && !opts.fixedOrder ? allocationOrders(target, opts.firstWounded || opts.woundsRemaining && opts.woundsRemaining < (target.modelWounds || [target.wounds])[0]) : null;
    if (!A) { const r = resolveFixed(volley, target, game, mods, opts); if (target.perModel) r.allocation = {order: orderSummary(target), chosen: "only one allocation order"}; return r; }
    let best = null;
    for (const o of A.orders) {
      const t = reorderTarget(target, o), r = resolveFixed(volley, t, game, mods, opts);
      if (!best || r.expectedDamage < best.r.expectedDamage - 1e-12) best = {r, t};
    }
    best.r.allocation = {order: orderSummary(best.t), chosen: A.limited ? "listed order (too many groups to compare)" : A.orders.length > 1 ? "defender's order with the least expected damage, of " + A.orders.length : "only one allocation order"};
    return best.r;
  }
  // Precision (40K, 2026-12-22): a weapon with Precision (or mods.precision on its volley entry, Epic Challenge) may
  // allocate its attacks to a CHARACTER model in the target. Exact: the Precision weapons are resolved first, with the
  // CHARACTER models at the front of the allocation order; then, for every (models destroyed, wounds left) outcome,
  // the other weapons are resolved against what is left (defender's order, CHARACTER models still last). Resolving the
  // Precision weapons first is the attacker's choice of order. Assumes the CHARACTER is visible to every firer.
  const isPrecise = (v, mods) => !!(v.weapon.precision || (v.mods && v.mods.precision) || mods.precision);
  function precisionApplies(volley, target, game, mods, opts) {
    const pm = target.perModel;
    return game !== "aos" && !opts.noPrecision && !opts.woundsRemaining && Array.isArray(pm) && pm.some(p => p.character) && pm.some(p => !p.character) &&
      volley.some(v => isPrecise(v, mods));
  }
  function resolvePrecision(volley, target, game, mods, opts) {
    const pm = target.perModel, ch = [], bg = [];
    pm.forEach((p, i) => (p.character ? ch : bg).push(i));
    const P = volley.filter(v => isPrecise(v, mods)), R = volley.filter(v => !isPrecise(v, mods));
    const tP = reorderTarget(target, [...ch, ...bg]), caps = tP.modelWounds, M = caps.length, nC = ch.length;
    const prefix = [0]; for (const w of caps) prefix.push(prefix[prefix.length - 1] + w);
    const total = prefix[M], noP = {...mods}; delete noP.precision;
    const a = resolveFixed(P, tP, game, noP, {...opts, keepState: true});
    const lost = new Array(total + 1).fill(0), dead = new Array(M + 1).fill(0);
    let pChar = 0, pFirst = 0, pBody = 0, mass = 0;
    const rest = [];
    for (let d = 0; d <= M; d++) for (let l = 0; l < a.state[d].length; l++) {
      const p = a.state[d][l]; if (!(p > 1e-15)) continue;
      const lostA = d === M ? total : prefix[d] + (caps[d] - l);
      if (d === M || !R.length) { lost[lostA] += p; dead[d] += p; if (d >= nC) pChar += p; if (d >= 1) pFirst += p; if (d === M) pBody += p; continue; }
      let t, o = {...opts, noPrecision: true};
      if (d > nC) delete o.firstWounded;
      if (d < nC) {
        // the bodyguard is untouched; CHARACTER model d has l wounds left, the ones before it are destroyed
        const left = [...bg.map(i => pm[i]), {...pm[ch[d]], W: l}, ...ch.slice(d + 1).map(i => pm[i])];
        t = {...target, perModel: left, modelWounds: left.map(x => x.W), models: left.length};
      } else {
        // every CHARACTER model is destroyed: the bodyguard from model d - nC on, that one with l wounds left
        const left = bg.slice(d - nC).map(i => pm[i]);
        t = {...target, perModel: left, modelWounds: left.map(x => x.W), models: left.length};
        if (l < left[0].W) o.woundsRemaining = l;
      }
      const r = resolve(R, t, game, noP, o);
      rest.push({p, r});mass += p;
      r.woundsLost.forEach((q, k) => { if (q) lost[Math.min(total, lostA + k)] += p * q; });
      r.modelsDestroyed.forEach((q, k) => { if (q) dead[Math.min(M, d + k)] += p * q; });
      pChar += d >= nC ? p : p * r.pDestroy;
      pFirst += d >= 1 ? p : p * r.pDestroy;
      pBody += p * (d >= nC ? r.pDestroy : r.pAtLeastModels(bg.length));
    }
    const note = "Precision: attacks allocated to the CHARACTER first (assumed visible)";
    const steps = a.steps.map(x => ({...x, probs: {...x.probs, applied: [...(x.probs.applied || []), note]}}));
    if (rest.length) {
      // the other weapons: expected values averaged over the Precision outcomes
      R.forEach((_, i) => {
        const avg = k => rest.reduce((t, x) => t + x.p * (x.r.steps[i][k] || 0), 0) / mass;
        steps.push({...rest[0].r.steps[i], attacks: avg("attacks"), hits: avg("hits"), wounds: avg("wounds"), unsaved: avg("unsaved"), mortal: avg("mortal")});
      });
    }
    return {modelsDestroyed: dead, woundsLost: lost, pDestroy: dead[M], expectedDamage: mean(lost), expectedModels: mean(dead), steps,
      pAtLeastDamage: k => lost.slice(k).reduce((x, y) => x + y, 0), pAtLeastModels: k => dead.slice(k).reduce((x, y) => x + y, 0),
      precision: {weapons: P.map(v => v.weapon.name), pCharacterDestroyed: pChar, pFirstCharacterDestroyed: pFirst, pBodyguardDestroyed: pBody},
      allocation: {order: orderSummary(tP), chosen: "Precision weapons first, CHARACTER models first for them; then the defender's order for the rest"}};
  }
  function resolveFixed(volley, target, game, mods = {}, opts = {}) {
    const M=target.models||1,caps=target.modelWounds||Array(M).fill(target.wounds);
    if(caps.length!==M||caps.some(w=>!Number.isSafeInteger(w)||w<1))throw new Error("Invalid model wound allocation");
    const pm=game==="aos"?null:modelProfile(target,M,caps);
    const W=Math.max(...caps),prefix=[0];
    for(const w of caps)prefix.push(prefix[prefix.length-1]+w);
    let state=Array.from({length:M+1},()=>new Array(W+1).fill(0));
    state[0][Math.min(caps[0],opts.woundsRemaining||caps[0])]=1;
    const steps = [];
    const lostMean = st => { let e = 0; for (let d = 0; d <= M; d++) for (let l = 0; l <= W; l++) { const p = st[d][l]; if (p) e += p * (d === M ? prefix[M] : prefix[d] + (caps[d] - l)); } return e; };
    function oneWeapon(state, w, m, firers) {
      if (pm) {
        const r = mixedStep(state, w, target, game, m, firers, pm, caps, W, M, {});
        const probs = r.stats.probs;
        return {state: r.state, step: {weapon: w.name, attacks: probs.attacksMean, hits: probs.attacksMean * (probs.hit + probs.critHit * probs.sustained), wounds: r.wounds,
          unsaved: r.failed, mortal: r.mortal, probs: {...probs, saveNeed: Math.min(...r.stats.needAt), saveNeeds: [...new Set(r.stats.needAt)], mixedSaves: new Set(r.stats.needAt).size > 1},
          firers: firers || 1, avgDamagePerWound: mean(r.stats.dmgAt[0]), mixed: true}};
      }
      const {dist, pSaveFail, probs} = weaponOutcomes(w, target, game, m, firers);
      // saveable wounds -> unsaved via binomial; mortal wounds unsaveable
      const dmgN = damagePmf(w, target, m, false), dmgM = damagePmf(w, target, m, false, true);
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
      const maxU = Math.max(...[...unsaved.keys()].map(k => +k.split(",")[0]));
      let cur = state;
      const statesU = [cur];
      // AoS damage points always carry over to the next model; 40K normal damage does not
      for (let i = 1; i <= maxU; i++) { cur = applyWound(cur, dmgN, caps, W, M, game === "aos"); statesU.push(cur); }
      const next = state.map(r => r.map(() => 0));
      for (const [k, p] of unsaved) {
        if (p < 1e-15) continue;
        const [u, mm] = k.split(",").map(Number);
        let s = statesU[u];
        for (let j = 0; j < mm; j++) s = applyWound(s, dmgM, caps, W, M, game === "aos");
        for (let a = 0; a <= M; a++) for (let b = 0; b <= W; b++) next[a][b] += p * s[a][b];
      }
      return {state: next, step: {weapon: w.name, ...exp, avgDamagePerWound: mean(dmgN)}};
    }
    for (const {weapon: w0, firers, mods: em} of volley) {
      const w = {...w0};
      const mods0 = mods; mods = {...mods0, ...(em || {})};
      if (mods.halfRange && w.rapid) w.attacks = String(w.attacks).match(/^\d+$/) ? String(+w.attacks + w.rapid) : w.attacks + "+" + w.rapid;
      const m = {...mods, extraDamage: (mods.extraDamage || 0) + ((mods.halfRange && w.melta) ? w.melta : 0) + (game === "aos" && mods.charged && w.chargeDamage ? 1 : 0)};
      // [LETHAL HITS] is a choice (24.23): with [DEVASTATING WOUNDS] a rolled wound can become mortal
      // wounds, so both choices are resolved and the one with more expected damage is kept
      const lethalChoice = game !== "aos" && w.lethal && w.mortal;
      let pick = oneWeapon(state, w, m, firers);
      if (lethalChoice) {
        const alt = oneWeapon(state, w, {...m, lethalRoll: true}, firers);
        if (lostMean(alt.state) > lostMean(pick.state) + 1e-12) { alt.step.probs = {...alt.step.probs, applied: [...(alt.step.probs.applied || []), "Lethal Hits not used: rolling to wound for Devastating Wounds does more damage"]}; pick = alt; }
      }
      state = pick.state; steps.push(pick.step);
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
            expectedModels: mean(dead), steps, ...(opts.keepState ? {state} : {}),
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
  // Army breakdown, the list profile and swap checks ask for the same pairs again and again: keep the answers.
  const KEPT = new Map(), KEEP = 6000;
  function toDestroy(weapon, target, game, mods = {}, opts = {}) {
    const key = JSON.stringify([weapon, target, game, mods, opts]);
    let r = KEPT.get(key);
    if (!r) {
      r = toDestroyNow(weapon, target, game, mods, opts);
      if (KEPT.size >= KEEP) KEPT.delete(KEPT.keys().next().value);
      KEPT.set(key, r);
    }
    return {...r};
  }
  function toDestroyNow(weapon, target, game, mods, opts) {
    if (game !== "aos" && weapon.lethal && weapon.mortal && !mods.lethalRoll && !opts.noLethalChoice) {
      // [LETHAL HITS] is a choice (24.23): keep whichever destroys the target sooner
      const a = toDestroyNow(weapon, target, game, mods, {...opts, noLethalChoice: true}), b = toDestroyNow(weapon, target, game, {...mods, lethalRoll: true}, {...opts, noLethalChoice: true});
      return b.expected < a.expected - 1e-9 ? {...b, lethalHitsUsed: false} : a;
    }
    const A = game !== "aos" && !opts.fixedOrder ? allocationOrders(target, false) : null;
    if (!A || A.orders.length < 2) return toDestroyFixed(weapon, target, game, mods, opts);
    // the defender's order: the one with the least expected damage from one activation of this weapon
    // (resolve() picks it the same way), kept for every step
    const r0 = resolve([{weapon, firers: opts.per === "activation" ? (opts.firers || 1) : 1}], target, game, mods, {});
    const order = A.orders.find(o => orderSummary(reorderTarget(target, o)).join("|") === r0.allocation.order.join("|")) || A.orders[0];
    const t = reorderTarget(target, order), r = toDestroyFixed(weapon, t, game, mods, opts);
    r.allocation = {order: orderSummary(t), chosen: "defender's order with the least expected damage from one activation, of " + A.orders.length};
    return r;
  }
  /* Repeat one attack or activation until the target is dead (alive <= tol) or maxSteps. A step is linear in
   * the state, so after a few direct steps the same step is run once from each live (models destroyed, wounds
   * left) state and kept as a sparse table; every later step only multiplies by that table. The result is the
   * same chain, not an approximation. "stuck": the first step left a full-strength target untouched. */
  function runChain(state, step, caps, W, M, tol, maxSteps) {
    const live = caps.reduce((t, c) => t + c, 0), direct = Math.max(1, Math.ceil(live / 3));
    let expected = 0, alive = 1, steps = 0, median = null;
    const count = a => { alive = a; steps++; if (median == null && alive <= 0.5) median = steps; };
    while (alive > tol && steps < Math.min(direct, maxSteps)) {
      expected += alive;
      state = step(state);
      const a = aliveMass(state, M);
      if (steps === 0 && a > 1 - 1e-15 && state[0][caps[0]] > 1 - 1e-15) return {stuck: true};
      count(a);
    }
    if (!(alive > tol && steps < maxSteps)) return {expected, alive, steps, median};
    // states in the order damage moves through them: fewer destroyed first, then more wounds left
    const at = [], id = new Map();
    for (let d = 0; d < M; d++) for (let l = caps[d]; l >= 1; l--) { id.set(d + "," + l, at.length); at.push([d, l]); }
    const from = [], to = [], prob = [];
    at.forEach(([d, l], i) => {
      const one = zeroState(M, W); one[d][l] = 1;
      const r = step(one);
      for (let e = d; e < M; e++) for (let k = caps[e]; k >= 1; k--) if (r[e][k]) { from.push(i); to.push(id.get(e + "," + k)); prob.push(r[e][k]); }
    });
    const n = prob.length, F = Int32Array.from(from), T = Int32Array.from(to), P = Float64Array.from(prob);
    let cur = Float64Array.from(at, ([d, l]) => state[d][l]), next = new Float64Array(at.length);
    while (alive > tol && steps < maxSteps) {
      expected += alive;
      next.fill(0);
      for (let i = 0; i < n; i++) next[T[i]] += cur[F[i]] * P[i];
      [cur, next] = [next, cur];
      let a = 0;
      for (const x of cur) a += x;
      count(a);
    }
    return {expected, alive, steps, median};
  }
  function toDestroyFixed(weapon, target, game, mods = {}, opts = {}) {
    const per = opts.per === "activation" ? "activation" : "attack";
    if (game === "aos" && mods.charged && weapon.chargeDamage) mods = {...mods, extraDamage: (mods.extraDamage || 0) + 1};
    if ((weapon.blast || weapon.cleave) && game !== "aos") return {status: "flagged", reason: "Blast/Cleave: the number of attacks depends on the target's current model count"};
    const firers = per === "attack" ? 1 : (opts.firers || 1);
    if (!Number.isSafeInteger(firers) || firers < 1) throw new Error("Invalid number of firing models");
    const w = per === "attack" ? {...weapon, attacks: "1"} : {...weapon};
    const M = target.models || 1, caps = target.modelWounds || Array(M).fill(target.wounds);
    if (caps.length !== M || caps.some(x => !Number.isSafeInteger(x) || x < 1)) throw new Error("Invalid model wound allocation");
    const W = Math.max(...caps), maxSteps = opts.maxSteps || (per === "attack" ? 20000 : 3000), tol = opts.tol ?? 1e-12;
    const pm = game === "aos" ? null : modelProfile(target, M, caps);
    if (pm) {
      // mixed profiles: saves and Toughness change as models die, so each step runs the group kernel; the
      // "effective wounds" shortcut (Wald's identity) needs a constant step, so it is not reported here
      const cache = {out: new Map()};
      let state = zeroState(M, W); state[0][caps[0]] = 1;
      const run = runChain(state, st => mixedStep(st, w, target, game, mods, firers, pm, caps, W, M, cache).state, caps, W, M, tol, maxSteps);
      if (run.stuck) return {status: "impossible", reason: "This weapon cannot damage the target", per, expected: Infinity};
      const {expected, alive, steps, median} = run, any = steps > 0;
      const done = alive <= tol;
      return {status: done ? "exact" : "lower-bound", per, firers, expected, median, steps, aliveAfterCap: done ? 0 : alive, perStepDamage: null, effectiveWounds: null, mixed: any};
    }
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
    const {expected, alive, steps, median} = runChain(state, st => {
      const chain = [st];
      for (let i = 1; i <= maxU; i++) chain.push(applyWound(chain[i - 1], dmg, caps, W, M, spill));
      const next = st.map(r => r.map(() => 0));
      for (const o of outcomes) {
        let s = chain[o.u];
        for (let j = 0; j < o.mm; j++) s = applyWound(s, dmg, caps, W, M, spill);
        addInto(next, s, o.p);
      }
      return next;
    }, caps, W, M, tol, maxSteps);
    const done = alive <= tol;
    return {status: done ? "exact" : "lower-bound", per, firers, expected, median, steps, aliveAfterCap: done ? 0 : alive,
            perStepDamage, effectiveWounds: expected * perStepDamage};
  }

  /* Weapon abilities (11th edition, section 24) and how the calculators treat them. Anything not listed
   * here is named in notModelled() so the page can say so; nothing is approximated. */
  const WEAPON_KNOWN = [/^rapid fire\b/, /^(pistol|close-quarters)$/, /^blast\b/, /^sustained hits\b/, /^twin-linked$/, /^devastating wounds\b/, /^torrent$/, /^ignores cover$/,
    /^assault$/, /^heavy$/, /^lethal hits\b/, /^psychic$/, /^melta\b/, /^anti-/, /^precision$/, /^extra attacks$/, /^indirect fire$/, /^cleave\b/, /^lance$/];
  // abilities that do not change the damage of one activation against the target
  const WEAPON_NO_EFFECT = {hazardous: "hazard rolls hit the attacker after its attacks (06.03)", "one shot": "can be used once per battle"};
  function notModelled(w) {
    const out = [];
    for (const part of String(w.notes || "").split(/,(?![^()]*\))/).map(x => x.trim().toLowerCase()).filter(Boolean)) {
      const tok = part.replace(/:.*$/, "").trim();
      if (WEAPON_KNOWN.some(re => re.test(tok))) continue;
      if (WEAPON_NO_EFFECT[tok]) continue;
      out.push(tok);
    }
    return out;
  }

  // P(at least one success in n independent attempts)
  const atLeastOnce = (p, n) => 1 - Math.pow(1 - p, n);

  // All modes of one weapon share the physical copies on this member of an attached unit.
  // A separate weapon (or a second member with the same weapon) keeps its own allowance.
  function profileAllowances(profiles, selection) {
    const groups = new Map(), counts = {}, messages = [];
    let error = "";
    for (const p of profiles) {
      const key = JSON.stringify([p.member, p.melee, p.base || p.name]);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
      counts[p.key] = Math.max(0, Math.min(p.max, Math.floor(+selection[p.key] || 0)));
    }
    for (const modes of groups.values()) {
      if (modes.length < 2) continue;
      const capacity = Math.max(...modes.map(p => p.max));
      const used = modes.reduce((sum, p) => sum + counts[p.key], 0);
      const name = [modes[0].unit, modes[0].base].filter(Boolean).join(" · ");
      if (used > capacity) {
        error = error || name + " has " + capacity + " shared uses. Reduce the selected profiles by " + (used - capacity) + ".";
      } else {
        messages.push(name + " · " + (capacity - used) + " of " + capacity + " uses remaining across profiles.");
      }
    }
    return {counts, error, messages};
  }

  const api = {profileAllowances, dicePmf, parseWeapon, profileEligible, parseTarget, parseDefence, attachedTarget, notModelled, resolve, toDestroy, atLeastOnce, woundTarget40k, modelAllocation, totalWounds};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
