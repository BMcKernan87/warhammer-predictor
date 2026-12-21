/* List creator (40K and Age of Sigmar): finds uncommon interactions in an army's rules text and builds
 * a list around one of them, aiming for lists that are fun to play and fun to play against.
 *
 * Everything comes from the page's own rules files (rulesFor) and the unit-share counts in
 * unitfreq_<game>.json. No AI, no tournament results, no player data. Every interaction carries the rule
 * sentences it was found in, because it is found by reading text, not by a rules engine: the page shows
 * the quotes and asks the player to check the wording before relying on it.
 *
 * Interaction kinds (each a stated pattern in the rules text):
 *   names   - a rule names another unit, or another unit's ability ("a Monolith's Eternity Gate")
 *   gate    - a detachment, enhancement, stratagem, formation, lore or unit rule that works only for a
 *             narrow keyword (4 or fewer datasheets in the army)
 *   grant   - a rule gives a keyword ("has the WIZARD keyword", "as if it had PRIEST (1)") that another
 *             rule needs
 *   leader  - (40K) a Leader gives its bodyguard something the bodyguard lacks (invulnerable save,
 *             Feel No Pain, a weapon ability)
 *   crit    - a rule that scores critical hits on 5+ meets weapons whose abilities trigger on critical hits
 *
 * "Uncommon" is measured, not judged: a unit's share of real event lists in unitfreq (lower share = more
 * uncommon; a Leader pairing's share of that Leader's attachments). The fun score is a stated heuristic:
 * more interactions, more kinds of interaction and less common units score higher. It says nothing about
 * win rate. "Kind to the opponent" removes rules that match stated feel-bad patterns (can't be targeted,
 * -1 to hit, denying the opponent's stratagems or commands).
 *
 * Exposes WHListCreator: sources, interactions, build, listText, check40k, FEELBAD, mount (browser).
 */
(function (root) {
  "use strict";
  const VERSION = "list-creator-1";
  const norm = s => String(s || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const up = s => String(s || "").toUpperCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ").trim();
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const num = x => { const v = parseInt(String(x ?? "").replace(/[^\d]/g, ""), 10); return Number.isFinite(v) ? v : null; };
  const kws = u => (u && u.keywords || []).map(up);
  const has = (u, k) => kws(u).includes(up(k));

  // ---------- small seeded random source, so "Another list" is repeatable from its seed ----------
  function rng(seed) {
    let a = Math.imul((seed >>> 0) || 1, 2654435761) ^ 0x9E3779B9;
    return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // ---------- units: cost, size, what can be fielded ----------
  function cost(u, game) {
    if (game === "aos") return num(u.stats && u.stats.Cost);
    const p = (u.points || [])[0];
    return p ? num(p.cost) : null;
  }
  function models(u, game) {
    if (game === "aos") return num(u.stats && u.stats.UnitSize) || 1;
    const p = (u.points || [])[0];
    return p ? num(p.models) || 1 : 1;
  }
  const isStatic = u => /faction terrain|manifestation|endless spell/i.test(u && u.role || "") || has(u, "FACTION TERRAIN") || has(u, "MANIFESTATION");
  const isChar = (u, game) => game === "aos" ? has(u, "HERO") : has(u, "CHARACTER");
  const isEpic = u => has(u, "EPIC HERO") || has(u, "UNIQUE");
  function fieldable(rules, game) {
    // 40K fortifications are left out: most are once-per-army terrain pieces the builder can't place sensibly
    // Regiments of Renown are taken whole, under their own rules, not as single units
    return (rules && rules.units || []).filter(u => !isStatic(u) && !(game === "40k" && has(u, "FORTIFICATION")) && !/regiment of renown/i.test(u.role || "") && (cost(u, game) || 0) > 0);
  }
  function maxCopies(u, game) {
    if (isEpic(u)) return 1;
    if (game === "aos") return 3;
    return has(u, "BATTLELINE") || has(u, "DEDICATED TRANSPORT") ? 6 : 3;
  }

  // ---------- how often a unit appears in real lists (unitfreq) ----------
  function shareFn(freq, faction) {
    const F = freq && freq.factions && (freq.factions[faction] || freq.factions[String(faction).replace("'", "’")] || freq.factions[String(faction).replace("’", "'")]);
    if (!F || !F.lists) return {known: false, unit: () => null, pair: () => null};
    const U = {}; for (const [k, v] of Object.entries(F.units || {})) U[norm(k)] = v;
    const P = {}; for (const [k, v] of Object.entries(F.pairs || {})) P[norm(k)] = Object.fromEntries(Object.entries(v).map(([b, n]) => [norm(b), n]));
    const L = {}; for (const [k, v] of Object.entries(F.leaderUses || {})) L[norm(k)] = v;
    return {
      known: true, lists: F.lists,
      unit: name => Math.min(1, (U[norm(name)] || 0) / F.lists),
      pair: (lead, body) => { const uses = L[norm(lead)] || 0; return uses ? ((P[norm(lead)] || {})[norm(body)] || 0) / uses : 0; }
    };
  }
  // 1 = never seen in the lists, 0 = in every list; 0.5 when the faction has no counts
  const nicheOf = (S, name) => S.known ? 1 - Math.sqrt(S.unit(name)) : 0.5;

  // ---------- every rule with text, as one flat list ----------
  const AOS_KIND = {"Battle Traits": "trait", "Battle Formations": "formation", "Heroic Traits": "heroic", "Artefacts of Power": "artefact",
    "Monstrous Traits": "monstrous", "Spell Lore": "lore", "Prayer Lore": "lore", "Manifestation Lore": "lore"};
  function sources(rules, game) {
    const out = [];
    for (const u of fieldable(rules, game)) for (const a of u.abilities || []) {
      if (!a || !a.text) continue;
      if (game === "40k" && a.type && a.type !== "Datasheet") continue; // Core and Faction abilities are shared by every unit
      out.push({kind: "ability", name: a.name, owner: u.name, scope: null, text: a.text});
    }
    if (game === "40k") {
      for (const d of rules.detachments || []) for (const a of d.abilities || []) if (a.text) out.push({kind: "detachment", name: a.name, scope: d.name, text: a.text});
      for (const e of rules.enhancements || []) if (e.text && e.detachment) out.push({kind: "enhancement", name: e.name, scope: e.detachment, cost: num(e.cost) || 0, text: e.text});
      for (const s of rules.stratagems || []) if (s.text && s.detachment) out.push({kind: "stratagem", name: s.name, scope: s.detachment, cp: s.cp, text: s.text});
    } else {
      for (const r of rules.faction_rules || []) {
        const kind = AOS_KIND[r.kind]; if (!kind || !r.text || r.universal) continue;
        out.push({kind, name: r.name, scope: kind === "formation" || kind === "lore" ? r.group : null, lore: kind === "lore" ? r.kind : undefined, table: r.kind, text: r.text});
      }
    }
    return out;
  }
  const KIND_WORD = {ability: "ability", detachment: "detachment rule", enhancement: "enhancement", stratagem: "stratagem", trait: "battle trait",
    formation: "battle formation", heroic: "heroic trait", artefact: "artefact", monstrous: "monstrous trait", lore: "lore"};
  const srcLabel = s => s.kind === "ability" ? `${s.owner}: ${s.name}` : s.kind === "lore" ? `${s.scope}: ${s.name}` : `${s.name} (${KIND_WORD[s.kind]}${s.scope && s.kind !== "lore" ? ", " + s.scope : ""})`;

  // ---------- keywords: which units each keyword picks out ----------
  const NOT_KW = new Set(["WHEN", "TARGET", "EFFECT", "RESTRICTIONS", "DECLARE", "CP", "OC", "AND", "OR", "THE", "OF", "A", "IN", "TO", "D", "D3", "D6", "2D6", "I", "II", "WARD", "STRIKE-FIRST", "STRIKE-LAST", "UNIQUE", "WARMASTER", "EPIC HERO", "EPIC"]);
  function keywordMap(units) {
    const M = new Map();
    for (const u of units) for (const k of kws(u)) { if (!M.has(k)) M.set(k, []); M.get(k).push(u); }
    return M;
  }
  // upper-case keyword phrases in a rule ("DESTROYER CULT/FLAYED ONES", "friendly BIG or LITTLE units"), matched longest-first
  // rules text with markup and curly quotes removed
  const clean = t => String(t || "").replace(/<[^>]*>/g, "").replace(/[’‘`]/g, "'");
  // does the match at idx describe our own units ("friendly X", "X units from your army", "X model only"),
  // rather than an exclusion ("excluding X") or the enemy ("attacks that target a X unit")?
  function ours(t, idx, len) {
    const before = t.slice(Math.max(0, idx - 60), idx), after = t.slice(idx + len, idx + len + 70);
    if (/\((?:excluding|except)[^)]*$/i.test(before) || /(?:excluding|except|non-|enemy|other than|target an?|targets? an?|against an?)\s*(?:[\w'\-]+\s+){0,2}$/i.test(before)
      || /\b(?:has|have|gains?|contains (?:an?|one|the)(?: [\w'\-]+)?)\s*$/i.test(before)) return false;
    return /(?:friendly|your|this (?:unit|model)(?: is| has)?|bearer(?:'s unit)? is|includes|if it is|is leading|led by|pick an?|one|up to \w+)\s+(?:[\w'\-/]+\s+){0,5}$/i.test(before)
      || /^[^.]{0,60}(?:from your army|models? only)/i.test(after);
  }
  // upper-case keyword phrases in a rule ("DESTROYER CULT/FLAYED ONES", "friendly BIG or LITTLE units"), matched longest-first
  function gateKeywords(text, M, all) {
    const found = new Set(), t = clean(text);
    for (const m of t.matchAll(/\b[A-Z][A-Z'\-]+(?:[ /][A-Z][A-Z'\-]+)*\b/g)) {
      if (!all && !ours(t, m.index, m[0].length)) continue;
      const words = m[0].split(/[ /]/).filter(w => w && !NOT_KW.has(w));
      for (let i = 0; i < words.length;) {
        let hit = 0;
        for (let n = Math.min(4, words.length - i); n >= 1; n--) { const k = words.slice(i, i + n).join(" "); if (M.has(k)) { found.add(k); hit = n; break; } }
        i += hit || 1;
      }
    }
    return [...found];
  }

  // ---------- patterns ----------
  const CRIT_RULE = /critical hits? on (?:an? )?(?:unmodified )?(?:hit rolls? of )?5\+|unmodified (?:hit|wound) rolls? of 5\+|critical (?:hit|wound) on a 5\+|scores? a critical (?:hit|wound) on (?:a |an )?(?:unmodified )?5\+/i;
  const CRIT_WEAPON = game => game === "aos" ? /\bcrit \(/i : /sustained hits|lethal hits|devastating wounds/i;
  const GRANT = [/\b(?:has|have|gains?) the ([A-Z][A-Z'\- ]*[A-Z]) keywords?/g, /as if it (?:had|has|were an?) ([A-Z]{3,})(?: \(\d\))?/g, /[Pp]ick either the ([A-Z]{3,}) \(\d\) or ([A-Z]{3,}) \(\d\) keyword/g];
  // "if your unit has the X keyword" is a condition, not a grant
  const CONDITION = /\b(?:if|while|unless|not|whether|each|every model in your army|that has|that have|with)\b[^.:]{0,40}$/i;
  function granted(text) {
    const t = String(text || "").replace(/[’‘`]/g, "'"), out = new Set();
    for (const re of GRANT) { re.lastIndex = 0; let m; while ((m = re.exec(t))) { if (CONDITION.test(t.slice(Math.max(0, m.index - 50), m.index))) continue; for (const g of m.slice(1)) if (g) out.add(up(g)); } }
    return out;
  }
  // patterns that tend to take choices away from the opponent; shown by name when a rule is left out for them
  const FEELBAD = [
    [/cannot be targeted|can only be targeted|can't be targeted|not visible to/i, "can't be targeted"],
    [/subtract 1 from the hit roll|subtract 1 from hit rolls for (?:shooting |combat )?attacks that target|-1 to hit/i, "-1 to hit against it"],
    [/your opponent cannot use|cannot use (?:the )?(?:command re-roll|stratagems|commands)|increase the cost of (?:that|the) stratagem/i, "denies the opponent's stratagems or commands"],
    [/cannot be (?:fought|charged)|cannot (?:declare a charge|charge|shoot|fight) (?:against|targeting)/i, "stops the opponent acting"]
  ];
  const feelbad = text => FEELBAD.filter(([re]) => re.test(text || "")).map(([, why]) => why);
  // "CRYPTEK model only." / "T'au Empire Battlesuit model only." at the start of an enhancement
  const restrict = s => { const m = String(s && s.text || "").replace(/[’‘`]/g, "'").match(/^([A-Z][A-Za-z' \-]+?) models? only/); return m ? up(m[1]) : null; };
  const fitsRestrict = (u, need) => !need || need.split(/\s+or\s+|\s*\/\s*/).some(alt => alt.split(" ").every(w => kws(u).some(k => k.split(" ").includes(w))));
  // the first sentence of a rule that mentions the thing we matched, so the page can quote it
  function quote(text, needle, grant) {
    const t = clean(text).replace(/\s+/g, " ").trim(), parts = t.split(/(?<=[.!?])\s+(?=[A-Z(])/);
    const n = norm(needle);
    const hit = n ? parts.find(p => norm(p).includes(n) && (!grant || /keyword|as if it/i.test(p))) || parts.find(p => norm(p).includes(n)) : null;
    const s = hit || parts.find(p => !/^(when|target|declare):?$/i.test(p)) || t;
    return s.length > 260 ? s.slice(0, 257) + "…" : s;
  }

  // ---------- interactions ----------
  function interactions(rules, game, opts = {}) {
    const units = fieldable(rules, game), byName = new Map(units.map(u => [u.name, u]));
    const S = shareFn(opts.freq, rules && rules.faction);
    const M = keywordMap(units), total = units.length || 1;
    // faction-wide keywords pick out nothing in particular
    const narrow = k => { const n = (M.get(k) || []).length; return n > 0 && n <= Math.max(4, Math.round(total * 0.08)) && n < total * 0.6; };
    const srcs = sources(rules, game), out = [], seen = new Set();
    const add = it => {
      const key = it.kind + "|" + srcLabel(it.source) + "|" + it.units.slice().sort().join("+");
      if (seen.has(key)) return; seen.add(key);
      it.id = it.kind + ":" + (out.length + 1);
      it.feelbad = [...new Set([...(it.quotes || []).flatMap(q => feelbad(q.full || q.text))])];
      const ns = it.units.map(n => nicheOf(S, n)), avg = ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0.5;
      it.niche = it.pairNiche != null ? (avg + it.pairNiche) / 2 : avg;
      it.score = +(it.niche * 2 + (it.kind === "grant" || it.kind === "names" ? 0.6 : it.kind === "crit" || it.kind === "leader" ? 0.4 : 0.2)).toFixed(3);
      out.push(it);
    };
    const Q = (s, needle, grant) => ({source: srcLabel(s), text: quote(s.text, needle, grant), full: s.text});
    // where a unit rule applies: "while this model is leading a unit" -> the units it can lead
    const leadScope = s => s.kind === "ability" && /while this model is leading a unit|models in that unit|the unit it is leading/i.test(s.text) ? (byName.get(s.owner)?.leads || []).filter(n => byName.has(n)) : null;

    // names: a rule mentions another datasheet or another datasheet's own ability
    const names = units.map(u => u.name).filter(n => norm(n).includes(" ") ? norm(n).length >= 6 : norm(n).length >= 6).sort((a, b) => b.length - a.length);
    const kwSet = new Set([...M.keys()].map(norm));
    const abil = new Map();
    for (const u of units) for (const a of u.abilities || []) {
      if (!a || !a.name || (game === "40k" && a.type && a.type !== "Datasheet")) continue;
      const k = norm(a.name); if (k.split(" ").length < 2 || k.length < 8 || kwSet.has(k)) continue;
      if (!abil.has(k)) abil.set(k, {name: a.name, owners: new Set()}); abil.get(k).owners.add(u.name);
    }
    for (const s of srcs) {
      const raw = clean(s.text);
      let t = " " + norm(s.text) + " ";
      const hits = [];
      for (const n of names) {
        // variants of the same warscroll ("Scourge of Ghyran X" and "X") are not a reference to another unit
        if (n === s.owner || s.owner && (norm(s.owner).includes(norm(n)) || norm(n).includes(norm(s.owner)))) continue;
        // a one-word name ("Lord", "Boyz") must appear capitalised, as a name and not a common word
        const re = new RegExp("\\b" + clean(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+") + "(?:'s|s)?\\b", n.includes(" ") ? "gi" : "g");
        const m = [...raw.matchAll(re)].find(x => ours(raw, x.index, x[0].length));
        if (!m) continue;
        hits.push(n); t = t.split(" " + norm(n) + " ").join(" # ");
      }
      for (const [k, a] of abil) {
        if (a.owners.size > 3 || a.owners.has(s.owner) || norm(s.name) === k || !t.includes(" " + k + " ")) continue;
        // abilities named after a weapon the rule's owner also carries are about that weapon, not the other unit
        if (s.owner && (byName.get(s.owner)?.weapons || []).some(w => norm(w.name).startsWith(k) || k.startsWith(norm(w.name).split(":")[0]))) continue;
        for (const o of a.owners) if (!hits.includes(o)) hits.push(o + "|" + a.name);
      }
      for (const h of hits.slice(0, 4)) {
        const [unit, ability] = h.split("|"), us = [s.owner, unit].filter(Boolean);
        if (new Set(us).size < us.length) continue;
        add({kind: "names", source: s, units: us, scope: s.scope, title: ability ? `${srcLabel(s)} uses ${unit}'s ${ability}` : `${srcLabel(s)} names ${unit}`,
          why: ability ? `This rule only does something when ${unit}'s ${ability} is used, so the two belong in the same list.` : `This rule refers to ${unit} by name, so it only works when ${unit} is in the list.`,
          quotes: [Q(s, ability || unit)]});
      }
    }

    // gate: a rule only for a narrow keyword
    const gatesOf = new Map();
    for (const s of srcs) {
      const ks = gateKeywords(s.text, M).filter(narrow);
      gatesOf.set(s, ks);
      for (const k of ks) {
        const scope = leadScope(s);
        let who = (M.get(k) || []).map(u => u.name).filter(n => n !== s.owner && (!scope || scope.includes(n)));
        if (!who.length) continue;
        who = who.sort((a, b) => nicheOf(S, b) - nicheOf(S, a));
        const pick = who[0];
        if (out.some(x => x.kind === "names" && x.source === s && x.units.includes(pick))) continue;
        add({kind: "gate", source: s, units: [s.owner, pick].filter(Boolean), scope: s.scope, keyword: k, alt: who.slice(1),
          title: `${srcLabel(s)} for ${k}`,
          why: `This rule works only for ${k} units, and only ${M.get(k).length} datasheet${M.get(k).length > 1 ? "s" : ""} in the army ${M.get(k).length > 1 ? "have" : "has"} that keyword (${(M.get(k) || []).map(u => u.name).slice(0, 4).join(", ")}).`,
          quotes: [Q(s, k)]});
      }
    }

    // grant: a rule hands out a keyword that another rule asks for
    const allGate = new Map(); for (const s of srcs) for (const k of gateKeywords(s.text, new Map([...M, ...["WIZARD", "PRIEST", "FLY", "CHARACTER", "HERO", "MONSTER", "VEHICLE", "INFANTRY", "BATTLELINE", "PSYKER"].map(x => [x, []])]))) { if (!allGate.has(k)) allGate.set(k, []); allGate.get(k).push(s); }
    for (const s of srcs) {
      const given = granted(s.text);
      for (const k of given) {
        const users = (allGate.get(k) || []).filter(x => x !== s && !(x.kind === "ability" && x.owner === s.owner) && !granted(x.text).has(k));
        if (!users.length) continue;
        // who receives it: the owner (or the unit it leads), or for an enhancement any eligible character without the keyword
        const need = restrict(s);
        let recv = s.owner ? [s.owner] : units.filter(u => isChar(u, game) && !isEpic(u) && !has(u, k) && fitsRestrict(u, need)).map(u => u.name).sort((a, b) => nicheOf(S, b) - nicheOf(S, a)).slice(0, 1);
        const scope = leadScope(s); if (scope) recv = [s.owner, scope.filter(n => !has(byName.get(n), k))[0]].filter(Boolean);
        if (recv.some(n => has(byName.get(n), k)) && !scope) continue;
        for (const u of users.slice(0, 2)) {
          const us = [...new Set([...recv, u.owner].filter(Boolean))];
          add({kind: "grant", source: s, partner: u, units: us, scope: s.scope || u.scope, scopes: [s.scope, u.scope].filter(Boolean), keyword: k,
            title: `${srcLabel(s)} gives ${k}, which ${srcLabel(u)} needs`,
            why: `${recv[recv.length - 1] || "The bearer"} does not normally have ${k}. This rule gives it ${k}, and ${srcLabel(u)} asks for a ${k} unit, so the first rule opens up the second.`,
            quotes: [Q(s, k, true), Q(u, k)]});
        }
      }
    }

    // leader (40K): the Leader lends its bodyguard something the bodyguard lacks
    if (game === "40k") for (const u of units) {
      if (!(u.leads || []).length) continue;
      for (const a of u.abilities || []) {
        if (!a.text || a.type !== "Datasheet" || !/while this model is leading a unit/i.test(a.text)) continue;
        const inv = (a.text.match(/(\d)\+ invulnerable save/i) || [])[1], fnp = (a.text.match(/feel no pain (\d)\+/i) || [])[1];
        const wk = [...a.text.matchAll(/\[([A-Z][A-Z \-]+(?: \d\+?)?)\]/g)].map(m => m[1].trim());
        for (const b of (u.leads || []).map(n => byName.get(n)).filter(Boolean)) {
          const gifts = [];
          const bInv = Math.min(...(b.models || []).map(m => num(m.inv_sv) || 7));
          if (inv && +inv < bInv) gifts.push(`a ${inv}+ invulnerable save (${bInv > 6 ? "it has none" : "it has " + bInv + "+"})`);
          if (fnp && !(b.abilities || []).some(x => /feel no pain/i.test((x.name || "") + " " + (x.text || "")))) gifts.push(`Feel No Pain ${fnp}+`);
          const bw = (b.weapons || []).map(w => up(w.abilities));
          for (const w of wk) if (!bw.some(x => x.includes(up(w).replace(/ \d\+?$/, "")))) gifts.push(`[${w}]`);
          if (!gifts.length) continue;
          const pairShare = S.known ? S.pair(u.name, b.name) : null;
          add({kind: "leader", source: {kind: "ability", name: a.name, owner: u.name, text: a.text}, units: [u.name, b.name], scope: null,
            pairNiche: pairShare == null ? null : 1 - Math.sqrt(pairShare),
            title: `${u.name} leading ${b.name}: ${a.name}`,
            why: `${b.name} gains ${gifts.join(" and ")} from ${u.name}.${pairShare != null ? ` In the event lists, ${Math.round(pairShare * 100)}% of ${u.name} attachments were to ${b.name}.` : ""}`,
            quotes: [Q({kind: "ability", name: a.name, owner: u.name, text: a.text}, "leading")]});
        }
      }
    }

    // crit: a 5+ critical rule meets weapons that care about critical hits
    const CW = CRIT_WEAPON(game);
    for (const s of srcs) {
      if (!CRIT_RULE.test(s.text)) continue;
      const scope = leadScope(s), ks = gateKeywords(s.text, M).filter(k => (M.get(k) || []).length < total * 0.9);
      // a unit's own ability with no "friendly"/"other" wording applies to that unit itself
      const self = s.kind === "ability" && !scope && !/\bfriendly\b|\banother\b|\bother\b/i.test(s.text);
      let who = self ? units.filter(u => u.name === s.owner && (u.weapons || []).some(w => CW.test(w.abilities || "")))
        : units.filter(u => (u.weapons || []).some(w => CW.test(w.abilities || "")) && u.name !== s.owner && (!scope || scope.includes(u.name)) && (!ks.length || ks.some(k => has(u, k))));
      if (!who.length) continue;
      who = who.map(u => u.name).sort((a, b) => nicheOf(S, b) - nicheOf(S, a));
      const w = byName.get(who[0]).weapons.find(x => CW.test(x.abilities || ""));
      add({kind: "crit", source: s, units: [...new Set([s.owner, who[0]].filter(Boolean))], scope: s.scope, alt: who.slice(1),
        title: self ? `${srcLabel(s)} with its own ${byName.get(who[0]).weapons.find(x => CW.test(x.abilities || "")).name}` : `${srcLabel(s)} with ${who[0]}`,
        why: `This rule makes critical hits come on a 5+, and ${who[0]}'s ${w.name} has ${(w.abilities.match(game === "aos" ? /crit \([^)]*\)/i : /sustained hits \d|sustained hits|lethal hits|devastating wounds/i) || [""])[0]}, which triggers on critical hits, so it triggers more often.`,
        quotes: [Q(s, "critical")]});
    }
    out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    // variety: each earlier interaction on the same units or keyword lowers the next one's score
    const seenU = {};
    for (const it of out) {
      const k = it.keyword || it.units.slice().sort().join("+");
      it.score = +(it.score - 0.25 * (seenU[k] || 0)).toFixed(3); seenU[k] = (seenU[k] || 0) + 1;
    }
    return out.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  }

  // ---------- building a list ----------
  const scopeOK = (it, scope) => !it.scope && !(it.scopes || []).length || (it.scopes && it.scopes.length ? it.scopes.every(x => x === scope || isLoreScope(it, x)) : it.scope === scope || it.source.kind === "lore");
  const isLoreScope = (it, x) => it.source.kind === "lore" && it.source.scope === x || it.partner && it.partner.kind === "lore" && it.partner.scope === x;

  function build(rules, game, opts = {}) {
    const R = rng(opts.seed || 1), points = opts.points || 2000, friendly = opts.friendly !== false, rare = opts.rare == null ? 1 : opts.rare;
    const units = fieldable(rules, game), byName = new Map(units.map(u => [u.name, u]));
    const S = shareFn(opts.freq, rules.faction);
    let all = opts.interactions || interactions(rules, game, opts);
    if (friendly) all = all.filter(it => !it.feelbad.length);
    if (!all.length) return {ok: false, reason: "No interactions were found in this army's rules text" + (friendly ? " once rules that take choices away from the opponent are left out" : "") + "."};
    const seed = (opts.seedId && all.find(x => x.id === opts.seedId)) || (() => {
      const top = all.slice(0, Math.min(all.length, 30)), w = top.map(x => Math.max(0.05, x.score) ** 2), sum = w.reduce((a, b) => a + b, 0);
      let r = R() * sum; for (let i = 0; i < top.length; i++) { r -= w[i]; if (r <= 0) return top[i]; } return top[0];
    })();

    // detachment (40K) or battle formation (AoS): the seed's own, else the one whose rules touch the seed's units most
    const scopes = game === "40k" ? (rules.detachments || []).map(d => d.name) : [...new Set((rules.faction_rules || []).filter(r => r.kind === "Battle Formations").map(r => r.group))];
    const seedScope = [seed.scope, ...(seed.scopes || [])].find(x => scopes.includes(x));
    const scopeScore = sc => all.filter(it => it.scope === sc && it.units.some(n => seed.units.includes(n))).length + R() * 0.5;
    const scope = seedScope || scopes.slice().sort((a, b) => scopeScore(b) - scopeScore(a))[0] || null;
    const lore = {};
    for (const it of [seed, ...all]) for (const s of [it.source, it.partner].filter(Boolean)) if (s.kind === "lore" && !lore[s.lore]) lore[s.lore] = s.scope;

    // "kind to the opponent": no unit whose own rules match a feel-bad pattern, unless the chosen interaction needs it
    // (a 40K Faction ability is the army rule every unit shares, so it is not held against one unit)
    const unkind = u => (u.abilities || []).some(a => !(game === "40k" && a.type && a.type !== "Datasheet") && feelbad(a.text).length);
    const picks = [], why = [];
    const spent = () => picks.reduce((a, p) => a + p.pts + (p.enhCost || 0), 0);
    const count = n => picks.filter(p => p.unit.name === n).length;
    const canAdd = u => u && count(u.name) < maxCopies(u, game) && spent() + cost(u, game) <= points;
    const addUnit = (u, reason) => { if (!canAdd(u)) return null; const p = {unit: u, pts: cost(u, game), models: models(u, game), reason}; picks.push(p); return p; };

    // AoS regiments: each HERO leads one; units join a HERO whose options take them
    const AL = opts.aosList || root.WHAoSList;
    const regs = [];
    const regFits = (reg, u) => {
      if (!AL) return true;
      const lim = reg.general ? 4 : 3, rest = picks.filter(p => p.reg === reg && p !== reg.hero);
      if (rest.length >= lim) return false;
      return AL.assign([...rest.map(p => p.unit), u], AL.options(reg.hero.unit), rules.faction).ok;
    };
    // a HERO with regiment options can lead its own regiment, even if it could also join another as a role
    const leads = u => has(u, "HERO") && (!AL || AL.options(u).length > 0);
    const placeAoS = (u, reason) => {
      if (game !== "aos") return addUnit(u, reason);
      if (!canAdd(u)) return null;
      const joins = has(u, "HERO") && AL && AL.joinsAs(u);
      const reg = (!has(u, "HERO") || joins) ? regs.find(r => regFits(r, u)) : null;
      if (reg) { const p = addUnit(u, reason); p.reg = reg; return p; }
      if (leads(u) && regs.length < 5) { const p = addUnit(u, reason); const r = {hero: p}; p.reg = r; regs.push(r); return p; }
      return null;
    };
    const place = game === "aos" ? placeAoS : addUnit;
    const leaderFor = n => units.filter(u => leads(u) && AL && AL.assign([byName.get(n)], AL.options(u), rules.faction).ok);

    // 1. the seed's units (AoS: a HERO first, so the others have a regiment to join)
    const seedUnits = seed.units.map(n => byName.get(n)).filter(Boolean);
    if (game === "aos") {
      const heroes = seedUnits.filter(leads);
      if (!heroes.length) { const L = leaderFor((seedUnits[0] || {}).name || "").sort((a, b) => nicheOf(S, b.name) - nicheOf(S, a.name)); if (L[0]) place(L[0], "leads the regiment for the key pieces"); }
      for (const u of heroes) place(u, "key piece");
    }
    for (const u of seedUnits) if (!picks.some(p => p.unit === u && p.reason === "key piece")) place(u, "key piece");
    // 40K enhancement or AoS heroic trait / artefact in the seed: put it on a character that can take it
    const enhs = [];
    const enhSource = s => s && (s.kind === "enhancement" || s.kind === "heroic" || s.kind === "artefact" || s.kind === "monstrous");
    const takeEnh = (s, note) => {
      if (!s || enhs.some(e => e.name === s.name) || (game === "40k" ? enhs.length >= 3 : enhs.some(e => e.table === s.table))) return false;
      const need = restrict(s), ok = p => isChar(p.unit, game) && !isEpic(p.unit) && !p.enh && fitsRestrict(p.unit, need) && (s.kind !== "monstrous" || has(p.unit, "MONSTER"));
      let host = picks.find(ok);
      if (!host) {
        const c = units.filter(u => ok({unit: u})).sort((a, b) => nicheOf(S, b.name) - nicheOf(S, a.name))[0];
        if (c && spent() + cost(c, game) + (s.cost || 0) <= points) host = place(c, "carries " + s.name);
      }
      if (!host || spent() + (s.cost || 0) > points) return false;
      host.enh = s.name; host.enhCost = s.cost || 0; enhs.push({name: s.name, table: s.table, host: host.unit.name}); if (note) why.push(note); return true;
    };
    for (const s of [seed.source, seed.partner]) if (enhSource(s)) takeEnh(s);

    // 2. fill: favour units that join an interaction already in the list, then uncommon units, then the gaps a list needs
    const active = it => scopeOK(it, scope) && it !== seed;
    const linked = new Set(seed.units), used = [seed];
    const fill = () => { for (let guard = 0; guard < 60; guard++) {
      const have = new Set(picks.map(p => p.unit.name));
      const nChar = picks.filter(p => isChar(p.unit, game)).length, nLine = picks.filter(p => has(p.unit, "BATTLELINE") || (game === "aos" && !has(p.unit, "HERO") && models(p.unit, game) >= 10)).length;
      const cands = units.filter(u => canAdd(u) && !(friendly && unkind(u)) && (game !== "aos" || (leads(u) && regs.length < 5) || (!has(u, "HERO") || AL && AL.joinsAs(u)) && regs.some(r => regFits(r, u))));
      if (!cands.length) break;
      let best = null, bestScore = -1e9, bestIt = null;
      for (const u of cands) {
        let sc = rare * nicheOf(S, u.name) + R() * 0.35, itHit = null;
        for (const it of all) {
          if (!active(it) || !it.units.includes(u.name) || used.includes(it)) continue;
          const others = it.units.filter(n => n !== u.name);
          if (!others.length || others.every(n => have.has(n))) { sc += 1.2; itHit = itHit || it; }
        }
        if (have.has(u.name)) sc -= 0.6 * count(u.name); // variety: a second copy has to earn its place
        if (!nChar && isChar(u, game)) sc += 1.5;
        if (nLine < 2 && points >= 1000 && (has(u, "BATTLELINE") || game === "aos" && !has(u, "HERO") && models(u, game) >= 10)) sc += 0.8;
        if (game === "aos" && leads(u) && !regs.some(r => (!AL || AL.joinsAs(u)) && regFits(r, u)) && regs.length && regs.some(r => cands.some(c => !has(c, "HERO") && regFits(r, c)))) sc -= 1.5; // fill regiments before opening another
        if (sc > bestScore) { bestScore = sc; best = u; bestIt = itHit; }
      }
      const p = place(best, bestIt ? "joins: " + bestIt.title : "fills points");
      if (!p) { if (opts.debug) console.log("stop at", best && best.name, spent()); break; }
      if (bestIt) { used.push(bestIt); bestIt.units.forEach(n => linked.add(n)); for (const s of [bestIt.source, bestIt.partner]) if (enhSource(s)) takeEnh(s); }
    } };
    fill();
    // 3. enhancements that are part of an active interaction among the chosen units
    for (const it of all) { if (!active(it)) continue; const s = [it.source, it.partner].find(enhSource); if (s && it.units.every(n => picks.some(p => p.unit.name === n)) && takeEnh(s)) used.push(it); }

    // 4. Leaders (40K): attach each character to a unit it can lead, preferring the pairings the interactions name
    if (game === "40k") {
      const bodies = picks.filter(p => !isChar(p.unit, game));
      for (const p of picks.filter(p => (p.unit.leads || []).length)) {
        const want = all.find(it => it.kind === "leader" && it.units[0] === p.unit.name && bodies.some(b => !b.ledBy && b.unit.name === it.units[1]));
        const b = (want && bodies.find(x => !x.ledBy && x.unit.name === want.units[1])) || bodies.find(x => !x.ledBy && p.unit.leads.includes(x.unit.name));
        if (b) { b.ledBy = p; p.leading = b; }
      }
    }
    // a Leader interaction only counts if that pairing was made
    for (let i = used.length - 1; i > 0; i--) { const it = used[i]; if (it.kind === "leader" && !picks.some(p => p.unit.name === it.units[0] && p.leading && p.leading.unit.name === it.units[1])) used.splice(i, 1); }
    // general / warlord: a character from the key pieces, else the first character
    const general = picks.find(p => has(p.unit, "WARMASTER") && (game !== "aos" || p.reg && p.reg.hero === p)) || picks.find(p => isChar(p.unit, game) && p.reason === "key piece" && (game !== "aos" || p.reg && p.reg.hero === p)) || picks.find(p => isChar(p.unit, game) && (game !== "aos" || p.reg && p.reg.hero === p));
    if (general) general.warlord = true;
    if (game === "aos" && general) { const i = regs.indexOf(general.reg); if (i > 0) { regs.splice(i, 1); regs.unshift(general.reg); } general.reg.general = true; fill(); }
    // lores (AoS): the ones an interaction uses, else the least used one in the army's rules
    if (game === "aos") for (const k of ["Spell Lore", "Prayer Lore", "Manifestation Lore"]) {
      const needs = k === "Prayer Lore" ? "PRIEST" : "WIZARD";
      const gives = enhs.some(e => { const r = (rules.faction_rules || []).find(x => x.name === e.name); return r && granted(r.text).has(needs); });
      if (!picks.some(p => kws(p.unit).some(x => x.startsWith(needs))) && !gives) continue;
      if (!lore[k]) { const g = [...new Set((rules.faction_rules || []).filter(r => r.kind === k && !r.universal).map(r => r.group))]; if (g.length) lore[k] = g[Math.floor(R() * g.length)]; }
    }
    const res = {ok: true, version: VERSION, game, faction: rules.faction, points, seed, scope, lore, picks, enhs, regs, used, why,
      total: spent(), general: general ? general.unit.name : null};
    res.text = listText(res);
    res.issues = game === "40k" ? check40k(res) : [];
    return res;
  }

  // ---------- list text in the layout the page's own parser reads ----------
  function listText(res) {
    const L = [];
    if (res.game === "40k") {
      L.push(res.faction, res.scope || "", `Strike Force (${res.total} Points)`, "");
      const line = p => {
        const out = [`${p.unit.name} (${p.pts + (p.enhCost || 0)} Points)`];
        if (p.leading) out.push("  • Attached as: Leader"); else if (p.ledBy) out.push("  • Attached as: Bodyguard");
        if (p.warlord) out.push("  • Warlord");
        if (p.enh) out.push(`  • Enhancements: ${p.enh}`);
        out.push(`  • ${p.models}x ${p.unit.name}`);
        return out.join("\n");
      };
      const pairs = res.picks.filter(p => p.leading);
      if (pairs.length) { L.push("ATTACHED UNITS", ""); pairs.forEach((p, i) => L.push(`Attached unit ${i + 1}`, "", line(p), "", line(p.leading), "")); }
      const rest = res.picks.filter(p => !p.leading && !p.ledBy);
      const sec = [["CHARACTERS", p => has(p.unit, "CHARACTER")], ["BATTLELINE", p => has(p.unit, "BATTLELINE")], ["DEDICATED TRANSPORTS", p => has(p.unit, "DEDICATED TRANSPORT")], ["OTHER DATASHEETS", () => true]];
      const done = new Set();
      for (const [h, f] of sec) { const ps = rest.filter(p => !done.has(p) && f(p)); if (!ps.length) continue; L.push(h, ""); for (const p of ps) { done.add(p); L.push(line(p), ""); } }
    } else {
      L.push(res.faction);
      if (res.scope) L.push(`Battle Formation: ${res.scope}`);
      for (const [k, v] of Object.entries(res.lore || {})) if (v) L.push(`${k} - ${v}`);
      res.regs.forEach((reg, i) => {
        L.push(i === 0 ? "General's Regiment" : `Regiment ${i + 1}`);
        const ps = [reg.hero, ...res.picks.filter(p => p.reg === reg && p !== reg.hero)];
        for (const p of ps) {
          // the page's list reader takes "(General)" or "(points)" on a line, not both, so the general's line has no points
          L.push(`• ${p.models > 1 ? p.models + " " : ""}${p.unit.name}${p.warlord ? " (General)" : ` (${p.pts})`}`);
          if (p.enh) { const e = res.enhs.find(x => x.name === p.enh); L.push(`  • ${e && /Heroic/.test(e.table) ? "Heroic Trait" : e && /Monstrous/.test(e.table) ? "Monstrous Trait" : "Artefact"}: ${p.enh}`); }
        }
      });
      L.push("", `${res.total} points`);
    }
    return L.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  // ---------- 40K list-building limits the builder keeps to (the AoS check is web/aos_listcheck.js) ----------
  function check40k(res) {
    const issues = [], c = {};
    if (res.total > res.points) issues.push(`${res.total} points is over the ${res.points} limit.`);
    for (const p of res.picks) c[p.unit.name] = (c[p.unit.name] || 0) + 1;
    for (const [n, k] of Object.entries(c)) { const u = res.picks.find(p => p.unit.name === n).unit, m = maxCopies(u, "40k"); if (k > m) issues.push(`${n} ×${k}: at most ${m}.`); }
    const e = res.picks.filter(p => p.enh);
    if (e.length > 3) issues.push(`${e.length} enhancements: at most 3.`);
    if (new Set(e.map(p => p.enh)).size < e.length) issues.push("The same enhancement is taken twice.");
    for (const p of e) if (isEpic(p.unit)) issues.push(`${p.unit.name} is an Epic Hero and can't take an enhancement.`);
    if (!res.picks.some(p => p.warlord)) issues.push("No Warlord: the list has no CHARACTER.");
    for (const p of res.picks) if (p.leading && !(p.unit.leads || []).includes(p.leading.unit.name)) issues.push(`${p.unit.name} can't lead ${p.leading.unit.name}.`);
    return issues;
  }

  // ---------- page panel ----------
  function mount(host, ctx) {
    const st = {game: null, army: null, rules: null, its: [], seedNo: 1, kind: "", res: null, freq: {}};
    const doc = host.ownerDocument, q = id => doc.getElementById(id);
    const freq = g => st.freq[g] || (st.freq[g] = (ctx.fetch || root.fetch)("unitfreq_" + g + ".json").then(r => r.ok ? r.json() : null).catch(() => null));
    host.innerHTML = `
      <div class="card" id="lc-tools">
        <div class="rm-top">
          <label for="lc-f">Army<select id="lc-f"></select></label>
          <label for="lc-pts">Points<select id="lc-pts"><option>1000</option><option>1500</option><option selected>2000</option><option>2500</option></select></label>
          <label for="lc-kind">Interaction type<select id="lc-kind"><option value="">Any</option><option value="names">Rules that name another unit</option><option value="gate">Rules for a rare keyword</option><option value="grant">Keyword hand-offs</option><option value="leader">Leader gifts (40K)</option><option value="crit">Critical-hit engines</option></select></label>
        </div>
        <div class="rm-bar">
          <label class="chk"><input type="checkbox" id="lc-friendly" checked> Kind to the opponent</label>
          <label class="chk"><input type="checkbox" id="lc-rare" checked> Prefer units rarely seen at events</label>
          <button type="button" class="go sm" id="lc-go">Build a list</button>
          <button type="button" class="lnk" id="lc-again">Another list</button>
        </div>
        <p class="note" id="lc-st" role="status" aria-live="polite"></p>
      </div>
      <div id="lc-out"></div>
      <h3>Interactions in this army's rules</h3>
      <p class="note">Found by reading the rules text for five stated patterns. Pick one to build a list around it. Check the quoted wording before you rely on it: a text match is not a rules ruling.</p>
      <div id="lc-list"></div>`;
    const fill = () => {
      const g = ctx.game(); if (st.game === g) return; st.game = g;
      const armies = ctx.armies();
      q("lc-f").innerHTML = armies.map(a => `<option>${esc(a)}</option>`).join("");
      const mine = ctx.preferred && ctx.preferred(); if (mine && armies.includes(mine)) q("lc-f").value = mine;
      q("lc-kind").querySelector('option[value="leader"]').hidden = g === "aos";
      st.army = null; load();
    };
    async function load() {
      const g = ctx.game(), army = q("lc-f").value;
      if (st.army === g + "|" + army) return;
      st.army = g + "|" + army; q("lc-st").textContent = "Reading the rules…";
      const [rules, f] = await Promise.all([Promise.resolve(ctx.rulesFor(army)).catch(() => null), freq(g)]);
      if (st.army !== g + "|" + army) return;
      st.rules = rules; st.freqData = f;
      if (!rules) { q("lc-st").textContent = "This army's rules file did not load."; q("lc-list").innerHTML = ""; return; }
      st.its = interactions(rules, g, {freq: f});
      const S = shareFn(f, rules.faction);
      q("lc-st").textContent = `${st.its.length} interaction${st.its.length === 1 ? "" : "s"} found in the ${rules.faction} rules.` + (S.known ? ` How uncommon a unit is comes from ${S.lists} event lists.` : " No event-list counts for this army, so every unit counts as equally common.");
      st.res = null; q("lc-out").innerHTML = ""; renderList();
    }
    const quotes = it => it.quotes.map(x => `<blockquote class="lc-q"><b>${esc(x.source)}</b> “${esc(x.text)}”</blockquote>`).join("");
    const tagNiche = it => `<span class="tag" title="1 minus the square root of the units' share of event lists">uncommon ${Math.round(it.niche * 100)}</span>`;
    function renderList() {
      const k = q("lc-kind").value, friendly = q("lc-friendly").checked;
      const rows = st.its.filter(it => (!k || it.kind === k) && (!friendly || !it.feelbad.length)).slice(0, 40);
      q("lc-list").innerHTML = rows.length ? rows.map(it => `<details class="card lc-it"><summary><b>${esc(it.title)}</b> ${tagNiche(it)}${it.feelbad.length ? ` <span class="tag">${esc(it.feelbad.join(", "))}</span>` : ""}</summary>
        <p>${esc(it.why)}</p>${quotes(it)}<button type="button" class="lnk" data-lc-seed="${esc(it.id)}">Build a list around this</button></details>`).join("")
        : `<p class="note">No interactions of this type${friendly ? " once rules that take choices away from the opponent are left out" : ""}.</p>`;
    }
    function run(seedId) {
      if (!st.rules) return;
      const g = ctx.game(), k = q("lc-kind").value;
      const pool = st.its.filter(it => !k || it.kind === k);
      const res = build(st.rules, g, {points: +q("lc-pts").value, seed: st.seedNo, seedId, friendly: q("lc-friendly").checked, rare: q("lc-rare").checked ? 1 : 0.15, freq: st.freqData, interactions: pool});
      st.res = res; res.army = q("lc-f").value;
      if (!res.ok) { q("lc-out").innerHTML = `<p class="warn">${esc(res.reason)}</p>`; return; }
      let issues = res.issues.slice();
      if (g === "aos" && ctx.parse && root.WHAoSList) { const m = ctx.parse(st.rules, res.text, g); issues = issues.concat(root.WHAoSList.check(m.found, st.rules).issues); }
      const parsed = ctx.parse ? ctx.parse(st.rules, res.text, g) : null, missed = parsed ? parsed.missed : [];
      if (parsed && parsed.found.length !== res.picks.length) issues.push(`The page's list reader found ${parsed.found.length} units; the list has ${res.picks.length}.`);
      const item = it => `<li><b>${esc(it.title)}</b> ${tagNiche(it)}<br>${esc(it.why)}${quotes(it)}</li>`;
      const more = res.used.slice(1);
      q("lc-out").innerHTML = `<div class="card lc-res">
        <h3>${esc(res.faction)} · ${esc(res.scope || (g === "aos" ? "no battle formation" : "no detachment"))} · ${res.total} / ${res.points} points</h3>
        <p class="note">Fun score is a stated heuristic (more interactions, more kinds, less common units), not a win-rate forecast. ${res.used.length} interaction${res.used.length === 1 ? "" : "s"} in this list.</p>
        ${issues.length || missed.length ? `<p class="warn">Check before playing: ${esc([...issues, ...missed.map(x => "the page's list reader did not recognise “" + x + "”")].join(" "))}</p>` : `<p class="note">The page's own list reader recognised every line${g === "aos" ? " and the regiment check found no problems" : " and the list keeps to points, copy limits, enhancements and Leader pairings"}.</p>`}
        <textarea id="lc-text" readonly spellcheck="false" aria-label="Generated list">${esc(res.text)}</textarea>
        <div class="rm-bar"><button type="button" class="go sm" id="lc-use-a">Use as Army A in Matchup</button><button type="button" class="lnk" id="lc-use-b">Use as Army B</button><button type="button" class="lnk" id="lc-copy">Copy list</button></div>
        <h4>Built around</h4><ol class="lc-why">${item(res.used[0])}</ol>
        ${more.length ? `<details class="lc-more"><summary>${more.length} more interaction${more.length === 1 ? "" : "s"} in this list</summary><ol class="lc-why" start="2">${more.map(item).join("")}</ol></details>` : ""}
      </div>`;
    }
    host.addEventListener("click", e => {
      const t = e.target.closest("button"); if (!t) return;
      if (t.id === "lc-go") { run(null); }
      else if (t.id === "lc-again") { st.seedNo += 1; run(null); }
      else if (t.dataset.lcSeed) { st.seedNo += 1; run(t.dataset.lcSeed); host.querySelector("#lc-out").scrollIntoView?.({block: "start"}); }
      else if (t.id === "lc-copy") { const ta = q("lc-text"); ta.select(); (root.navigator && root.navigator.clipboard ? root.navigator.clipboard.writeText(ta.value) : Promise.reject()).then(() => { q("lc-st").textContent = "List copied."; }).catch(() => { q("lc-st").textContent = "Select the list text and copy it."; }); }
      else if ((t.id === "lc-use-a" || t.id === "lc-use-b") && st.res && ctx.use) { ctx.use(t.id.endsWith("a") ? "a" : "b", st.res); }
    });
    q("lc-f").addEventListener("change", load);
    q("lc-kind").addEventListener("change", renderList);
    q("lc-friendly").addEventListener("change", renderList);
    return {refresh: fill, state: st};
  }

  const api = {VERSION, sources, interactions, build, listText, check40k, gateKeywords, keywordMap, shareFn, FEELBAD, feelbad, cost, mount, rng};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHListCreator = api;
})(typeof window !== "undefined" ? window : globalThis);
