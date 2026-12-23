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
  // AoS Regiments of Renown this army may take: its rules file's Regiment of Renown rows that have points
  // (rules_build copies them from the regiment's home faction)
  function regimentsOfRenown(rules) {
    return (rules && rules.units || []).filter(u => /regiment of renown/i.test(u.role || "") && (cost(u, "aos") || 0) > 0);
  }
  // copy: 1 for the army's first of this unit. Some 40K units cost more from the 2nd, 3rd or 4th copy on.
  const forCopy = (u, copy) => (u.points || []).filter(p => AR.rowApplies(p, copy) !== false);
  function cost(u, game, copy = 1) {
    if (game === "aos") return num(u.stats && u.stats.Cost);
    const p = forCopy(u, copy)[0];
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
  // 40K limits come from army_rules.js, the table Matchup's list check reads. A points total the source has no
  // battle size for is built inside the next smaller size's limits, and the list says which checks stay open.
  const AR = (typeof module !== "undefined" && module.exports) ? require("./army_rules.js") : root.WHArmyRules;
  const sizeAt = pts => AR.sizeFor(pts) || (pts >= 2000 ? "Strike Force" : "Incursion");
  function maxCopies(u, game, points) {
    if (isEpic(u)) return 1;
    if (game === "aos") return 3;
    return AR.copies(u, sizeAt(points || 2000)).max;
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
        if (!r.text || r.universal) continue;
        const kind = AOS_KIND[r.kind];
        if (kind) { out.push({kind, name: r.name, scope: kind === "formation" || kind === "lore" ? r.group : null, lore: kind === "lore" ? r.kind : undefined, table: r.kind, text: r.text}); continue; }
        // an Army of Renown: its own battle traits, enhancements and lores (kind = its name, group = the table)
        const aor = aorOf(rules, r.kind), table = String(r.group || "").match(/(Battle Traits|Heroic Traits|Artefacts of Power|Monstrous Traits|Spell Lore|Prayer Lore|Manifestation Lore)$/);
        if (!aor || !table) continue;
        const k2 = AOS_KIND[table[1]];
        out.push({kind: k2, name: r.name, scope: AOR + aor, aor, lore: k2 === "lore" ? table[1] : undefined, table: table[1], text: r.text});
      }
    }
    return out;
  }
  // Armies of Renown in the AoS data: a rule kind that is not a core table and has battle traits or enhancement
  // tables of its own. Spearhead armies (with "Regiment Abilities") and Path to Glory tables are left out.
  const AOR = "Army of Renown: ";
  function armiesOfRenown(rules) {
    const by = {};
    for (const r of rules && rules.faction_rules || []) { if (AOS_KIND[r.kind]) continue; (by[r.kind] ||= new Set()).add(r.group); }
    return Object.keys(by).filter(k => !by[k].has("Regiment Abilities") && [...by[k]].some(g => /Battle Traits$/.test(g)) && [...by[k]].some(g => /(Heroic Traits|Artefacts of Power|Lore)$/.test(g))).sort();
  }
  const AOR_CACHE = new WeakMap();
  const aorOf = (rules, kind) => { if (!AOR_CACHE.has(rules)) AOR_CACHE.set(rules, new Set(armiesOfRenown(rules))); return AOR_CACHE.get(rules).has(kind) ? kind : null; };
  const KIND_WORD = {ability: "ability", detachment: "detachment rule", enhancement: "enhancement", stratagem: "stratagem", trait: "battle trait",
    formation: "battle formation", heroic: "heroic trait", artefact: "artefact", monstrous: "monstrous trait", lore: "lore"};
  const srcLabel = s => s.kind === "ability" ? `${s.owner}: ${s.name}` : s.aor ? `${s.name} (${s.aor} ${KIND_WORD[s.kind]})` : s.kind === "lore" ? `${s.scope}: ${s.name}` : `${s.name} (${KIND_WORD[s.kind]}${s.scope && s.kind !== "lore" ? ", " + s.scope : ""})`;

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

  // ---------- themes from the background: groups the rules themselves name ----------
  // The rules data has no background text, so a theme is a group of units that the rules tie together:
  //   keyword:   a sub-faction or order keyword (DEATHRATTLE, Deathwing, Speed Freeks), not a unit type or wargear;
  //   character: a named character (UNIQUE / EPIC HERO) with the units it can lead, the units its rules name, the
  //              units whose rules name it, and the units of its narrowest background keyword;
  //   renown:    an AoS Army of Renown, with the units its roster options allow (aos_renown.json).
  // Units outside the theme may fill points only when they carry no background keyword the theme's units lack.
  const GENERIC = new Set(["INFANTRY", "CHARACTER", "VEHICLE", "MONSTER", "HERO", "CAVALRY", "FLY", "BEAST", "BEASTS", "WIZARD", "PRIEST",
    "BATTLELINE", "GRENADES", "SMOKE", "EXPLOSIVES", "FRAME", "IMPERIUM", "CHAOS", "ORDER", "DEATH", "DESTRUCTION", "EPIC HERO", "UNIQUE",
    "WARMASTER", "WARD", "CHAMPION", "MUSICIAN", "STANDARD BEARER", "WALKER", "TRANSPORT", "DEDICATED TRANSPORT", "MOUNTED", "SWARM",
    "AIRCRAFT", "TITANIC", "TOWERING", "PSYKER", "FORTIFICATION", "WAR MACHINE", "BATTLESUIT", "TERMINATOR", "JUMP PACK", "JUMP PACKS",
    "GRAV-TANK", "ARTILLERY", "BIKE", "FACTION TERRAIN", "MANIFESTATION", "ENDLESS SPELL", "TACTICUS", "GRAVIS", "PHOBOS", "CENTURION",
    "MEGA ARMOUR", "ANTI-GRAV", "POWER ARMOUR", "PRIMARCH", "DAEMON", "CAPTAIN", "LIEUTENANT", "CHAPLAIN", "LIBRARIAN", "TECHMARINE",
    "APOTHECARY", "ANCIENT", "CHAPTER MASTER", "WARBOSS", "BIG MEK", "OVERLORD", "CHAOS LORD", "SORCERER", "NOBLE", "CRYPTEK",
    "CHRONOMANCER", "DREADNOUGHT", "SPEEDER", "MOBILE", "SERVITOR", "OFFICER", "COMMISSAR", "TANK", "SQUADRON", "LAND RAIDER", "WAGON",
    "MARKERLIGHT", "SYNAPSE", "HARVESTER", "TECH-PRIEST", "SUMMONED", "TRANSPORT", "GHOST ARK"]);
  function loreKeywords(rules, game) {
    const units = fieldable(rules, game), c = new Map(), fw = new Set(factionWide(rules));
    for (const u of units) for (const k of new Set(kws(u))) c.set(k, (c.get(k) || 0) + 1);
    return [...c.entries()].filter(([k, n]) => !GENERIC.has(k) && !fw.has(k) && n >= 2 && n < units.length * 0.6).map(([k]) => k);
  }
  // keywords every (or nearly every) unit in the faction carries
  function factionWide(rules) {
    const units = rules.units || [], c = new Map();
    for (const u of units) for (const k of new Set(kws(u))) c.set(k, (c.get(k) || 0) + 1);
    return [...c.entries()].filter(([, n]) => n >= units.length * 0.6).map(([k]) => k).concat([up(rules.faction)]);
  }
  const titleCase = k => k.toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  function themes(rules, game, opts = {}) {
    const units = fieldable(rules, game), lore = loreKeywords(rules, game), L = new Set(lore), out = [];
    const loreOf = u => kws(u).filter(k => L.has(k));
    const count = k => units.filter(u => has(u, k)).length;
    // AoS Armies of Renown with roster data
    const RN = opts.renownLib || root.WHRenown;
    if (game === "aos" && RN && opts.renown) for (const a of armiesOfRenown(rules)) {
      const R = RN.rosterFor(opts.renown, rules.id, a); if (!R) continue;
      const core = units.filter(u => RN.allowed(R, u)).map(u => u.name);
      if (core.length) out.push({id: "aor:" + a, kind: "renown", title: a, scope: AOR + a, core, lead: R.general || null,
        why: `${a} is an Army of Renown: only the ${core.length} warscrolls its roster options allow${R.general ? `, led by ${R.general}` : ""}.`});
    }
    for (const k of lore) {
      const core = units.filter(u => has(u, k));
      if (!core.some(u => !isChar(u, game)) || (game === "aos" && !core.some(u => has(u, "HERO")))) continue;
      // a character to lead it: from the theme, or one that brings no other background keyword
      const cl = new Set(core.flatMap(loreOf));
      if (!core.some(u => isChar(u, game)) && !units.some(u => isChar(u, game) && loreOf(u).every(x => cl.has(x)))) continue;
      out.push({id: "kw:" + k, kind: "keyword", title: titleCase(k), keyword: k, core: core.map(u => u.name),
        why: `Every key unit has the ${k} keyword (${core.length} warscroll${core.length === 1 ? "" : "s"} in the rules data).`});
    }
    const names = units.map(u => u.name).filter(n => n.length >= 6).sort((a, b) => b.length - a.length);
    const named = t => { const c = clean(t); return names.filter(n => c.includes(n)); };
    for (const u of units.filter(u => isChar(u, game) && isEpic(u))) {
      // a seasonal variant of a named character ("Scourge of Ghyran X") is the same character
      const base = u.name.replace(/^Scourge of \w+ /, ""); if (base !== u.name && units.some(x => x.name === base)) continue;
      const own = (u.abilities || []).map(a => a.text).join(" ");
      const tie = new Set([...(u.leads || []), ...named(own)]);
      for (const v of units) if (v !== u && (v.abilities || []).some(a => clean(a.text).includes(u.name))) tie.add(v.name);
      const narrow = loreOf(u).sort((a, b) => count(a) - count(b))[0];
      if (narrow) for (const v of units) if (has(v, narrow)) tie.add(v.name);
      tie.delete(u.name);
      const core = [u.name, ...[...tie].filter(n => units.some(x => x.name === n))];
      if (core.length < 3) continue;
      out.push({id: "ch:" + u.name, kind: "character", title: `${u.name}'s force`, lead: u.name, keyword: narrow || null, core,
        why: `${u.name} leads, with ${core.length - 1} units the rules tie to them: ${[(u.leads || []).length ? "units they can lead" : "", named(own).length ? "units their rules name" : "", narrow ? `${narrow} units` : ""].filter(Boolean).join(", ") || "units whose rules name them"}.`});
    }
    const order = {renown: 0, keyword: 1, character: 2};
    return out.sort((a, b) => order[a.kind] - order[b.kind] || b.core.length - a.core.length || a.title.localeCompare(b.title));
  }

  // ---------- building a list ----------
  function scopesOf(rules, game) {
    if (game === "40k") return (rules.detachments || []).map(d => d.name);
    return [...new Set((rules.faction_rules || []).filter(r => r.kind === "Battle Formations").map(r => r.group)), ...armiesOfRenown(rules).map(a => AOR + a)];
  }
  // is a rule in force under this detachment / battle formation / Army of Renown? Unit rules always are; an Army
  // of Renown replaces the faction's own battle traits, formations and enhancement tables with its own.
  const inScope = (s, scope) => !s || s.kind === "ability" || (String(scope || "").startsWith(AOR) ? s.aor === scope.slice(AOR.length) : !s.aor && (!s.scope || s.scope === scope || s.kind === "lore"));
  const scopeOK = (it, scope) => inScope(it.source, scope) && inScope(it.partner, scope);

  function build(rules, game, opts = {}) {
    const R = rng(opts.seed || 1), points = opts.points || 2000, friendly = opts.friendly !== false, rare = opts.rare == null ? 1 : opts.rare;
    let units = fieldable(rules, game), byName = new Map(units.map(u => [u.name, u]));
    const S = shareFn(opts.freq, rules.faction);
    let all = opts.interactions || interactions(rules, game, opts);
    const lock = [...new Set(opts.locked || [])], exclude = new Set(opts.excluded || []);
    const conflict = lock.find(n => !byName.has(n) || exclude.has(n));
    if (conflict) return {ok:false, reason:"Cannot lock " + conflict + ". Check exclusions and available units."};
    const minimum = lock.reduce((total, n) => total + cost(byName.get(n), game), 0);
    if (minimum > points) return {ok:false, reason:`Locked units need at least ${minimum} points. Increase the ${points} point limit or release a unit.`};
    if (exclude.size) {
      units = units.filter(u => !exclude.has(u.name));
      byName = new Map(units.map(u => [u.name, u]));
      all = all.filter(it => !it.units.some(n => exclude.has(n)));
      if (opts.seedId && !all.some(it => it.id === opts.seedId) && (opts.interactions || []).some(it => it.id === opts.seedId && it.units.some(n => exclude.has(n))) && !opts.scope)
        return {ok:false, reason:"That interaction requires an excluded unit. Choose another interaction or release the unit."};
      if (opts.theme?.lead && exclude.has(opts.theme.lead)) return {ok:false, reason:"The theme leader is excluded."};
    }
    // models you own (opts.owned: unit name -> models, from the collection): only units with at least one unit's
    // worth of models, and never more copies or reinforcements than the models allow
    // An empty stock is still a constraint (e.g. an unsaved faction in Every army).
    const own = opts.owned || null;
    if (own) {
      units = units.filter(u => (own[u.name] || 0) >= models(u, game)); byName = new Map(units.map(u => [u.name, u]));
      all = all.filter(it => it.units.every(n => byName.has(n)));
      if (!units.length) return {ok: false, reason: "None of the models in your collection for this army matches a unit with points in the rules data."};
      if (!all.length && !opts.theme) return {ok: false, reason: `None of the interactions found uses only models you own (${units.length} unit${units.length === 1 ? "" : "s"} of yours can be fielded).`};
    }
    if (friendly) all = all.filter(it => !it.feelbad.length);
    // a theme: its units, plus fill units that bring no other background keyword
    const theme = opts.theme || null, core = theme ? new Set(theme.core) : null;
    let themeSeed = null;
    if (theme) {
      const LK = new Set(loreKeywords(rules, game)), coreLore = new Set(units.filter(u => core.has(u.name)).flatMap(u => kws(u).filter(k => LK.has(k))));
      units = units.filter(u => core.has(u.name) || (!opts.themeStrict && kws(u).filter(k => LK.has(k)).every(k => coreLore.has(k))));
      byName = new Map(units.map(u => [u.name, u]));
      all = all.filter(it => it.units.every(n => byName.has(n)) && it.units.some(n => core.has(n)))
        .sort((a, b) => (b.units.every(n => core.has(n)) - a.units.every(n => core.has(n))) || b.score - a.score);
      if (!all.length || theme.lead) {
        const lead = theme.lead || theme.core.map(n => byName.get(n)).filter(u => u && isChar(u, game)).sort((a, b) => nicheOf(S, b.name) - nicheOf(S, a.name)).map(u => u.name)[0] || theme.core[0];
        const ts = {id: "theme:" + theme.id, kind: "theme", title: theme.title, why: theme.why, quotes: [], units: [lead], niche: nicheOf(S, lead), score: 0, feelbad: [], scope: theme.scope};
        themeSeed = ts; if (!all.length) all = [ts];
      }
    }
    if (!all.length) return {ok: false, reason: "No interactions were found in this army's rules text" + (friendly ? " once rules that take choices away from the opponent are left out" : "") + "."};
    const pickSeed = pool => (opts.seedId && pool.find(x => x.id === opts.seedId)) || (() => {
      const top = pool.slice(0, Math.min(pool.length, 30)), w = top.map(x => Math.max(0.05, x.score) ** 2), sum = w.reduce((a, b) => a + b, 0);
      let r = R() * sum; for (let i = 0; i < top.length; i++) { r -= w[i]; if (r <= 0) return top[i]; } return top[0];
    })();
    let seed = pickSeed(all);
    if (themeSeed && !(opts.seedId && all.some(x => x.id === opts.seedId)) && (theme.lead || all[0] === themeSeed)) seed = themeSeed;

    // detachment (40K) or battle formation (AoS): the seed's own, else the one whose rules touch the seed's units most
    // with a Regiment of Renown asked for, no Army of Renown that bars them
    const RN0 = opts.renownLib || root.WHRenown;
    const scopes = scopesOf(rules, game).filter(sc => sc === (opts.scope || (opts.theme && opts.theme.scope)) || !(game === "aos" && opts.ror && sc.startsWith(AOR) && RN0 && opts.renown && (RN0.rosterFor(opts.renown, rules.id, sc.slice(AOR.length)) || {}).noRoR));
    const wantScope = opts.scope || (theme && theme.scope);
    const seedScope = wantScope && scopes.includes(wantScope) ? wantScope : [seed.scope, ...(seed.scopes || [])].find(x => scopes.includes(x) && !(x.startsWith(AOR) && theme && !theme.scope));
    const ref = core ? [...core] : seed.units;
    const scopeScore = sc => all.filter(it => it.scope === sc && it.units.some(n => ref.includes(n))).length + R() * 0.5;
    // a theme that isn't an Army of Renown keeps to the faction's own formations
    const scope = seedScope || scopes.filter(x => !(theme && !theme.scope && x.startsWith(AOR))).sort((a, b) => scopeScore(b) - scopeScore(a))[0] || null;
    const lore = {};
    const isAor = String(scope || "").startsWith(AOR);
    // an Army of Renown's roster options (aos_renown.json): only the units it allows, and the ones it requires
    const RN = opts.renownLib || root.WHRenown;
    const roster = isAor && RN && opts.renown ? RN.rosterFor(opts.renown, rules.id, scope.slice(AOR.length)) : null;
    if (roster) {
      units = units.filter(u => RN.allowed(roster, u)); byName = new Map(units.map(u => [u.name, u]));
      all = all.filter(it => it.units.every(n => byName.has(n)));
      if (!seed.units.every(n => byName.has(n))) {
        const pool = all.filter(it => scopeOK(it, scope));
        if (!pool.length) return {ok: false, scope, reason: `None of the interactions found is among the units ${scope.slice(AOR.length)} allows.`};
        seed = pickSeed(pool);
      }
    }
    // a Regiment of Renown (AoS, core rules 3.5): opts.ror is "auto" (the tool picks one) or its name. One per army; its
    // points count. The creator keeps it to half the points so the army's own regiments carry the list.
    let ror = null, rorNote = null;
    if (game === "aos" && opts.ror) {
      const pool = regimentsOfRenown(rules).filter(u => cost(u, game) <= points / 2);
      if (roster && roster.noRoR) rorNote = `${roster.name} can't include a Regiment of Renown.`;
      else {
        const u = opts.ror === "auto" ? pool[Math.floor(R() * pool.length)] : pool.find(x => x.name === opts.ror);
        if (u) ror = {unit: u, pts: cost(u, game), models: models(u, game), reason: "Regiment of Renown", ror: true};
        else rorNote = opts.ror === "auto" ? "No Regiment of Renown in this army's rules fits in half the points." : `${opts.ror} is not a Regiment of Renown this army can take in half the points.`;
      }
    }
    if (!isAor) for (const it of [seed, ...all]) if (scopeOK(it, scope)) for (const s of [it.source, it.partner].filter(Boolean)) if (s.kind === "lore" && !lore[s.lore]) lore[s.lore] = s.scope;

    // "kind to the opponent": no unit whose own rules match a feel-bad pattern, unless the chosen interaction needs it
    // (a 40K Faction ability is the army rule every unit shares, so it is not held against one unit)
    const unkind = u => (u.abilities || []).some(a => !(game === "40k" && a.type && a.type !== "Datasheet") && feelbad(a.text).length);
    const picks = [], why = [];
    const spent = () => picks.reduce((a, p) => a + p.pts + (p.enhCost || 0), 0);
    if (ror) picks.push(ror);
    const count = n => picks.filter(p => p.unit.name === n).length;
    const ownLeft = u => own ? (own[u.name] || 0) - picks.filter(p => p.unit.name === u.name).reduce((a, p) => a + p.models, 0) : Infinity;
    const canAdd = u => u && !exclude.has(u.name) && count(u.name) < maxCopies(u, game, points) && spent() + cost(u, game, count(u.name) + 1) <= points && ownLeft(u) >= models(u, game) && (!roster || RN.canTake(roster, picks.map(p => p.unit), u));
    const addUnit = (u, reason) => { if (!canAdd(u)) return null; const p = {unit: u, pts: cost(u, game, count(u.name) + 1), models: models(u, game), reason}; picks.push(p); return p; };

    // AoS regiments: each HERO leads one; units join a HERO whose options take them
    const AL = opts.aosList || root.WHAoSList;
    const regs = [];
    const regFits = (reg, u) => {
      if (!AL) return true;
      const lim = reg.general ? 4 : 3, rest = picks.filter(p => p.reg === reg && p !== reg.hero);
      if (rest.length >= lim) return false;
      return AL.assign([...rest.map(p => p.unit), u], AL.options(reg.hero.unit), rules.faction, {partial:true}).ok;
    };
    // a HERO with regiment options can lead its own regiment, even if it could also join another as a role
    const leads = u => has(u, "HERO") && (!AL || AL.options(u).length > 0);
    const placeAoS = (u, reason) => {
      if (game !== "aos") return addUnit(u, reason);
      if (!canAdd(u)) return null;
      const joins = has(u, "HERO") && AL && AL.joinsAs(u);
      const reg = (!has(u, "HERO") || joins) ? regs.find(r => regFits(r, u)) : null;
      if (reg) { const p = addUnit(u, reason); p.reg = reg; return p; }
      if (leads(u) && regs.length < 5) {
        const p = addUnit(u, reason); const r = {hero: p}; p.reg = r; regs.push(r);
        // units its battle profile says the regiment must have ("X (required)") come with it, or the hero stays out
        for (const o of AL ? AL.options(u).filter(o => o.required) : []) {
          const z = byName.get(o.label) || (rules.units || []).find(x => x.name === o.label && !exclude.has(x.name) && !cost(x, game) && (!roster || RN.allowed(roster, x)));
          const q = z && own && ownLeft(z) < models(z, game) ? null : z && !cost(z, game) ? (picks.push({unit: z, pts: 0, models: models(z, game), reason: "comes with " + u.name, reg: r}), picks[picks.length - 1]) : z ? addUnit(z, "comes with " + u.name) : null;
          if (q) { q.reg = r; continue; }
          for (let i = picks.length - 1; i >= 0; i--) if (picks[i].reg === r) picks.splice(i, 1);
          regs.splice(regs.indexOf(r), 1); return null;
        }
        return p;
      }
      return null;
    };
    const place = game === "aos" ? placeAoS : addUnit;
    const leaderFor = n => units.filter(u => leads(u) && AL && AL.assign([byName.get(n)], AL.options(u), rules.faction, {partial:true}).ok);

    // 0. the units an Army of Renown requires (its general first)
    if (roster) for (const n of [roster.general, ...(roster.must || [])].filter((x, i, a) => x && a.indexOf(x) === i)) {
      if (picks.some(p => p.unit.name.toUpperCase() === n.toUpperCase())) continue;
      const u = units.find(x => x.name.toUpperCase() === n.toUpperCase());
      if (u) { if (!picks.some(p => p.unit === u) && !place(u, "required by " + roster.name)) return {ok: false, scope, reason: `${roster.name} must include ${n}, and it doesn't fit in ${points} points.`}; continue; }
      // a 0-point unit that comes in another unit's regiment (The Shadow Queen with Morathi-Khaine)
      const z = (rules.units || []).find(x => x.name.toUpperCase() === n.toUpperCase());
      const host = z && String(z.notes || "").match(/only be taken in (.+?)[’']s regiment/i);
      const hp = host && picks.find(p => p.unit.name.replace(/\W/g, "") === host[1].replace(/\W/g, "") && p.reg);
      if (z && hp && !cost(z, game) && !(own && ownLeft(z) < models(z, game))) { picks.push({unit: z, pts: 0, models: models(z, game), reason: "comes with " + hp.unit.name, reg: hp.reg, rider: true}); continue; }
      return {ok: false, scope, reason: `${roster.name} must include ${n}, which has no points in the rules data, so the creator can't build it.`};
    }
    if (theme && theme.lead && byName.get(theme.lead) && !picks.some(p => p.unit.name === theme.lead)) place(byName.get(theme.lead), "leads the theme");
    for (const g of roster && roster.mustOne || []) if (!picks.some(p => g.includes(p.unit.name))) { const u = units.find(x => g.includes(x.name)); if (u) place(u, "required by " + roster.name); }
    // Reserve one minimum-sized copy per lock before spending points on optional picks.
    for (const n of lock) if (!byName.has(n)) return {ok:false, reason:"Locked unit " + n + " is unavailable with this collection, theme or roster."};
    const lockedUnits = lock.map(n => byName.get(n));
    if (game === "aos") lockedUnits.sort((a,b) => Number(leads(b)) - Number(leads(a)));
    for (const u of lockedUnits) {
      if (count(u.name) || place(u, "locked by you")) continue;
      if (game === "aos" && AL && !leads(u)) {
        const candidates = leaderFor(u.name).sort((a,b) => cost(a, game) - cost(b, game));
        for (const h of candidates) if (place(h, "leads " + u.name)) break;
        if (count(u.name) || place(u, "locked by you")) continue;
      }
      return {ok:false, reason:`Cannot place ${u.name}. Locks alone need ${minimum} points. Check required units, leaders and owned models.`};
    }
    // 1. the seed's units (AoS: a HERO first, so the others have a regiment to join)
    const seedUnits = seed.units.map(n => byName.get(n)).filter(Boolean);
    if (game === "aos") {
      const heroes = seedUnits.filter(leads);
      if (!heroes.length && seedUnits.length && !(lock.length && regs.length)) { const L = leaderFor((seedUnits[0] || {}).name || "").sort((a, b) => nicheOf(S, b.name) - nicheOf(S, a.name)); if (L[0]) place(L[0], "leads the regiment for the key pieces"); }
      for (const u of heroes) if (!lock.includes(u.name)) place(u, "key piece");
    }
    for (const u of seedUnits) if (!lock.includes(u.name) && !picks.some(p => p.unit === u && p.reason === "key piece")) place(u, "key piece");
    // 40K enhancement or AoS heroic trait / artefact in the seed: put it on a character that can take it
    const enhs = [];
    const enhSource = s => s && (s.kind === "enhancement" || s.kind === "heroic" || s.kind === "artefact" || s.kind === "monstrous");
    const takeEnh = (s, note) => {
      if (!s || enhs.some(e => e.name === s.name) || (game === "40k" ? enhs.length >= AR.SIZES[sizeAt(points)].enh : enhs.some(e => e.table === s.table))) return false;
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
    // a 40K Support unit must be attached, so it is only a candidate while a unit it can join has no Support yet
    const supportHome = u => picks.filter(p => !isChar(p.unit, game) && u.leads.includes(p.unit.name)).length > picks.filter(p => isSupport(p.unit) && p.unit.leads.some(n => u.leads.includes(n))).length;
    const fill = () => { for (let guard = 0; guard < 60; guard++) {
      const have = new Set(picks.map(p => p.unit.name));
      const nChar = picks.filter(p => isChar(p.unit, game)).length, nLine = picks.filter(p => has(p.unit, "BATTLELINE") || (game === "aos" && !has(p.unit, "HERO") && models(p.unit, game) >= 10)).length;
      // a named character's force: no other WARMASTER, which would have to be the general instead (AoS)
      const cands = units.filter(u => canAdd(u) && !(friendly && unkind(u)) && !(game === "40k" && isSupport(u) && !supportHome(u)) && !(game === "aos" && theme && theme.lead && !roster && has(u, "WARMASTER") && u.name !== theme.lead) && (game !== "aos" || (leads(u) && regs.length < 5) || (!has(u, "HERO") || AL && AL.joinsAs(u)) && regs.some(r => regFits(r, u))));
      if (!cands.length) break;
      let best = null, bestScore = -1e9, bestIt = null;
      for (const u of cands) {
        let sc = rare * nicheOf(S, u.name) + R() * 0.35 + (core && core.has(u.name) ? 2.5 : 0), itHit = null;
        for (const it of all) {
          if (!active(it) || !it.units.includes(u.name) || used.includes(it)) continue;
          const others = it.units.filter(n => n !== u.name);
          if (!others.length || others.every(n => have.has(n))) { sc += 1.2; itHit = itHit || it; }
        }
        if (have.has(u.name)) sc -= 0.6 * count(u.name); // variety: a second copy has to earn its place
        if (!nChar && isChar(u, game)) sc += core ? 3 : 1.5; // a theme's own units score 2.5, and the list still needs a leader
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

    // 4. Leaders (40K): attach each character to a unit it can lead, preferring the pairings the interactions name.
    //    11th edition: one Leader and one Support unit per bodyguard (two Leaders where its datasheet says so)
    if (game === "40k") {
      const bodies = picks.filter(p => !isChar(p.unit, game));
      const chars = picks.filter(p => (p.unit.leads || []).length).sort((a, b) => isSupport(a.unit) - isSupport(b.unit));
      for (const p of chars) {
        const fits = x => x.unit.name !== p.unit.name && p.unit.leads.includes(x.unit.name) && attachRoom(p, x);
        const want = all.find(it => it.kind === "leader" && it.units[0] === p.unit.name && bodies.some(b => b.unit.name === it.units[1] && fits(b)));
        const b = (want && bodies.find(x => x.unit.name === want.units[1] && fits(x))) || bodies.find(x => !(x.attached || []).length && fits(x)) || bodies.find(fits);
        if (b) { (b.attached = b.attached || []).push(p); if (!b.ledBy) b.ledBy = p; p.leading = b; }
      }
      // a Support unit still on its own: bring the cheapest unit it can join, or leave it out
      for (const p of chars.filter(p => isSupport(p.unit) && !p.leading)) {
        const opt = p.unit.leads.map(n => byName.get(n)).filter(u => u && canAdd(u)).sort((a, b) => cost(a, game) - cost(b, game))[0];
        const b = opt && addUnit(opt, "joined by " + p.unit.name);
        if (b) { b.attached = [p]; b.ledBy = p; p.leading = b; continue; }
        picks.splice(picks.indexOf(p), 1);
        for (let i = used.length - 1; i > 0; i--) if (used[i].units.includes(p.unit.name)) used.splice(i, 1);
      }
    }
    // 5. Wargear (40K): take an optional weapon when a rule in this list names it: the unit's own or its attached
    //    characters' abilities and enhancements, or the detachment's rules and stratagems
    if (game === "40k") {
      const srcs = [];
      for (const d of (rules.detachments || []).filter(d => d.name === scope)) for (const a of d.abilities || []) if (a.text) srcs.push({by: `${a.name} (${d.name})`, text: a.text});
      for (const x of (rules.stratagems || []).filter(x => x.detachment === scope && x.text)) srcs.push({by: `${x.name} (stratagem)`, text: x.text, target: x.text});
      const enhOf = q => { const e = q.enh && (rules.enhancements || []).find(x => x.name === q.enh); return e && e.text ? [{by: `${e.name} (enhancement)`, text: e.text}] : []; };
      for (const p of picks) {
        const lo = norm(p.unit.loadout), gear = [];
        // an enhancement reaches only its bearer and the unit the bearer leads
        const own = [p, ...(p.attached || [])].flatMap(q => [...(q.unit.abilities || []).filter(a => a.text && a.type !== "Core" && a.type !== "Faction").map(a => ({by: `${q.unit.name}: ${a.name}`, text: a.text})), ...enhOf(q)]);
        const named = w => { const wn = norm(w.name), re = new RegExp(`\\b${wn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}s?\\b`); return [...own, ...srcs].find(x => re.test(norm(x.text)) && (!x.target || stratFor(x.target, p.unit))); };
        // one weapon per option line: the weapons a line offers are alternatives to each other
        for (const line of p.unit.options || []) for (const w of (p.unit.weapons || []).filter(w => norm(line).includes(norm(w.name)))) {
          const wn = norm(w.name);
          if (wn.length < 5 || lo.includes(wn) || gear.some(g => norm(g.weapon) === wn)) continue;
          const src = named(w);
          if (src) { gear.push({weapon: w.name, by: src.by}); break; }
        }
        if (gear.length) p.wargear = gear;
      }
    }
    // a Leader interaction only counts if that pairing was made
    for (let i = used.length - 1; i > 0; i--) { const it = used[i]; if (it.kind === "leader" && !picks.some(p => p.unit.name === it.units[0] && p.leading && p.leading.unit.name === it.units[1])) used.splice(i, 1); }
    // general / warlord: a character from the key pieces, else the first character
    const mustGen = (roster || (theme && theme.lead)) && [roster && roster.general, roster && roster.generalIf, ...(roster && roster.warmaster || []), theme && theme.lead].filter(Boolean);
    const general = (mustGen && picks.find(p => mustGen.includes(p.unit.name) && p.reg && p.reg.hero === p)) || picks.find(p => has(p.unit, "WARMASTER") && (game !== "aos" || p.reg && p.reg.hero === p)) || picks.find(p => isChar(p.unit, game) && p.reason === "key piece" && (game !== "aos" || p.reg && p.reg.hero === p)) || picks.find(p => isChar(p.unit, game) && (game !== "aos" || p.reg && p.reg.hero === p));
    if (general) general.warlord = true;
    if (game === "aos" && general) { const i = regs.indexOf(general.reg); if (i > 0) { regs.splice(i, 1); regs.unshift(general.reg); } general.reg.general = true; fill(); }
    // AoS: points left over once no unit fits are spent reinforcing units (double size, double cost): not a 1-model,
    // UNIQUE or HERO unit, nor one whose battle profile says it cannot be reinforced; theme and interaction units first
    if (game === "aos" && opts.reinforce !== false) {
      const inUse = new Set(used.flatMap(it => it.units));
      const can = p => !p.reinforced && !p.rider && !p.ror && !has(p.unit, "HERO") && !has(p.unit, "UNIQUE") && models(p.unit, game) > 1 && !/cannot be reinforced/i.test(p.unit.notes || "") && spent() + p.pts <= points && ownLeft(p.unit) >= p.models;
      for (let guard = 0; guard < 20; guard++) {
        const c = picks.filter(can).sort((a, b) => ((core && core.has(b.unit.name)) - (core && core.has(a.unit.name))) || (inUse.has(b.unit.name) - inUse.has(a.unit.name)) || b.pts - a.pts)[0];
        if (!c) break;
        c.reinforced = true; c.pts *= 2; c.models *= 2;
      }
    }
    // 40K, with a collection: spare points go on bigger units where you own the models (the datasheet's points rows)
    if (game === "40k" && own) {
      const inUse = new Set(used.flatMap(it => it.units));
      for (let guard = 0; guard < 20; guard++) {
        const up = picks.filter(p => !p.leading).map(p => ({p, row: forCopy(p.unit, picks.filter(x => x.unit.name === p.unit.name).indexOf(p) + 1).map(r => ({m: num(r.models), c: num(r.cost)})).filter(r => r.m > p.models && r.c != null && spent() - p.pts + r.c <= points && ownLeft(p.unit) >= r.m - p.models).sort((a, b) => a.m - b.m)[0]}))
          .filter(x => x.row).sort((a, b) => (inUse.has(b.p.unit.name) - inUse.has(a.p.unit.name)) || (b.row.c - b.p.pts) - (a.row.c - a.p.pts))[0];
        if (!up) break;
        up.p.pts = up.row.c; up.p.models = up.row.m; up.p.upsized = true;
      }
    }
    // lores (AoS): the ones an interaction uses, else the least used one in the army's rules
    // an Army of Renown's lores come with it, so none is picked
    if (game === "aos" && !isAor) for (const k of ["Spell Lore", "Prayer Lore", "Manifestation Lore"]) {
      const needs = k === "Prayer Lore" ? "PRIEST" : "WIZARD";
      const gives = enhs.some(e => { const r = (rules.faction_rules || []).find(x => x.name === e.name); return r && granted(r.text).has(needs); });
      if (!picks.some(p => kws(p.unit).some(x => x.startsWith(needs))) && !gives) continue;
      if (!lore[k]) { const g = [...new Set((rules.faction_rules || []).filter(r => r.kind === k && !r.universal).map(r => r.group))]; if (g.length) lore[k] = g[Math.floor(R() * g.length)]; }
    }
    if (game === "aos" && !regs.length) return {ok: false, scope, reason: "No HERO fits to lead a regiment" + (ror ? ` beside ${ror.unit.name}` : "") + "."};
    const res = {ok: true, version: VERSION, game, faction: rules.faction, points, seed, scope, lore, picks, enhs, regs, used, why,
      total: spent(), general: general ? general.unit.name : null, roster: roster ? roster.name : null,
      owned: own ? {fieldable: units.length, used: new Set(picks.filter(p => !p.ror).map(p => p.unit.name)).size, note: ror ? "Regiment of Renown models are not checked against your collection." : null} : null,
      ror: ror ? {name: ror.unit.name, pts: ror.pts, home: ror.unit.home || null, abilities: (ror.unit.abilities || []).map(a => a.name)} : null, rorNote};
    if (theme) { const cp = picks.filter(p => core.has(p.unit.name)).reduce((a, p) => a + p.pts + (p.enhCost || 0), 0); res.theme = {id: theme.id, kind: theme.kind, title: theme.title, why: theme.why}; res.themeShare = res.total ? +(cp / res.total).toFixed(2) : 0; }
    Object.defineProperty(res, "rules", {value: rules, writable: true, enumerable: false, configurable: true});
    if (lock.some(n => !count(n)) || picks.some(p => exclude.has(p.unit.name)))
      return {ok:false, reason:"The required attachments or roster conflict with your locks and exclusions."};
    res.text = listText(res);
    res.checkNotes = game === "aos" && points !== 2000 ? ["Custom points limit. Check format-specific regiment limits with your event pack."] : [];
    res.issues = game === "40k" ? check40k(res) : [];
    if (game === "aos" && AL?.check) {
      const entries = picks.map(p=>({unit:p.unit,models:p.models,warlord:!!p.warlord,
        regiment:p.ror ? "ror" : p.reg ? regs.indexOf(p.reg)+1 : null}));
      res.issues.push(...AL.check(entries,rules).issues);
    }
    if (roster) res.issues.push(...RN.check(roster, picks.map(p => ({unit: p.unit, warlord: !!p.warlord, regiment: p.ror ? "ror" : p.reg ? regs.indexOf(p.reg) + 1 : null}))).issues);
    return res;
  }

  // ---------- fun score: a stated heuristic, not a forecast ----------
  // each interaction in the list counts 1 plus how uncommon its units are (0-1); each different kind of
  // interaction adds 0.5. More interactions, more kinds and rarer units score higher.
  function funScore(res) {
    if (!res || !res.ok) return 0;
    // a theme is the list's starting point, not an interaction: it doesn't score
    const used = res.used.filter(it => it.kind !== "theme"), kinds = new Set(used.map(it => it.kind));
    return +(used.reduce((a, it) => a + 1 + it.niche, 0) + 0.5 * kinds.size).toFixed(2);
  }

  // ---------- deep dive: every detachment / battle formation / Army of Renown, a list for each ----------
  // For each one, builds lists around up to `tries` of the interactions in force there (its own rules first,
  // then unit rules), keeps the best by fun score, and drops lists with the same units as a better one.
  function deepDive(rules, game, opts = {}) {
    const friendly = opts.friendly !== false;
    let its = opts.interactions || interactions(rules, game, opts);
    if (friendly) its = its.filter(it => !it.feelbad.length);
    if (opts.owned) {
      const available = new Set(fieldable(rules, game).filter(u => opts.owned[u.name] >= models(u, game)).map(u => u.name));
      its = its.filter(it => it.units.every(n => available.has(n)));
    }
    const scopes = scopesOf(rules, game), out = [], seen = new Set(), tries = opts.tries || 3;
    let n = opts.seed || 1;
    for (const scope of scopes) {
      // its own rules: the detachment's / formation's / Army of Renown's, not the faction's shared tables
      const own = its.filter(it => scopeOK(it, scope) && [it.source, it.partner].some(x => x && x.scope === scope));
      const rest = its.filter(it => scopeOK(it, scope) && !own.includes(it));
      // a detachment whose own rules link to nothing still gets a list, from unit rules (a different one per detachment)
      const k = out.length % Math.max(1, rest.length);
      const seeds = own.length ? [...own.slice(0, tries), ...rest.slice(0, 1)].slice(0, tries) : [...rest.slice(k), ...rest.slice(0, k)].slice(0, Math.min(2, tries));
      let best = null;
      for (const seed of seeds) {
        const r = build(rules, game, {...opts, interactions: its, seedId: seed.id, scope, seed: n++});
        if (!r.ok || r.scope !== scope) continue;
        r.fun = funScore(r);
        if (!best || r.fun > best.fun) best = r;
      }
      if (!best) continue;
      const sig = best.picks.map(p => p.unit.name + (p.enh ? "+" + p.enh : "")).sort().join("|");
      if (seen.has(sig)) continue; seen.add(sig);
      best.own = own.length; out.push(best);
    }
    return out.sort((a, b) => b.fun - a.fun);
  }

  // a list for each theme: mostly theme units first, then the fun score
  function themeDive(rules, game, opts = {}) {
    const ts = (opts.themes || themes(rules, game, opts)).slice(0, opts.max || 30), out = [], seen = new Set();
    let n = opts.seed || 1;
    for (const t of ts) {
      const r = build(rules, game, {...opts, theme: t, scope: t.scope, seed: n++});
      if (!r.ok || r.themeShare < 0.5) continue;
      r.fun = funScore(r);
      const sig = r.picks.map(p => p.unit.name).sort().join("|");
      if (seen.has(sig)) continue; seen.add(sig); out.push(r);
    }
    return out.sort((a, b) => b.themeShare - a.themeShare || b.fun - a.fun);
  }

  // ---------- Regiments of Renown (AoS): a list for each one this army can take ----------
  function rorDive(rules, game, opts = {}) {
    if (game !== "aos") return [];
    const points = opts.points || 2000, out = [];
    let n = opts.seed || 1;
    for (const u of regimentsOfRenown(rules).filter(x => cost(x, game) <= points / 2)) {
      let best = null;
      for (let k = 0; k < (opts.tries || 2); k++) {
        const r = build(rules, game, {...opts, ror: u.name, seed: n++});
        if (!r.ok || !r.ror) continue;
        r.fun = funScore(r);
        if (!best || r.fun > best.fun) best = r;
      }
      if (best) out.push(best);
    }
    return out.sort((a, b) => b.fun - a.fun);
  }

  // ---------- list text in the layout the page's own parser reads ----------
  function listText(res) {
    const L = [];
    if (res.game === "40k") {
      // the limit and what the list spends are written apart, so reading the list back keeps both
      const size = AR.sizeFor(res.points,res.rules);
      L.push(res.faction, res.scope || "", ...(size ? [`${size} (${res.points} Points)`] : []), `Points limit: ${res.points}`, `Points used: ${res.total}`, "");
      const line = p => {
        const out = [`${p.unit.name} (${p.pts + (p.enhCost || 0)} Points)`];
        if (p.leading) out.push(`  • Attached as: ${isSupport(p.unit) ? "Support" : "Leader"}`); else if (p.ledBy) out.push("  • Attached as: Bodyguard");
        if (p.warlord) out.push("  • Warlord");
        if (p.enh) out.push(`  • Enhancements: ${p.enh}`);
        for (const g of p.wargear || []) out.push(`  • Wargear: ${g.weapon}`);
        out.push(`  • ${p.models}x ${p.unit.name}`);
        return out.join("\n");
      };
      const led = res.picks.filter(p => p.ledBy);
      if (led.length) { L.push("ATTACHED UNITS", ""); led.forEach((b, i) => { L.push(`Attached unit ${i + 1}`, ""); for (const p of b.attached || [b.ledBy]) L.push(line(p), ""); L.push(line(b), ""); }); }
      const rest = res.picks.filter(p => !p.leading && !p.ledBy);
      const sec = [["CHARACTERS", p => has(p.unit, "CHARACTER")], ["BATTLELINE", p => has(p.unit, "BATTLELINE")], ["DEDICATED TRANSPORTS", p => has(p.unit, "DEDICATED TRANSPORT")], ["OTHER DATASHEETS", () => true]];
      const done = new Set();
      for (const [h, f] of sec) { const ps = rest.filter(p => !done.has(p) && f(p)); if (!ps.length) continue; L.push(h, ""); for (const p of ps) { done.add(p); L.push(line(p), ""); } }
    } else {
      L.push(res.faction);
      if (res.scope) L.push(String(res.scope).startsWith(AOR) ? `Army of Renown - ${res.scope.slice(AOR.length)}` : `Battle Formation: ${res.scope}`);
      for (const [k, v] of Object.entries(res.lore || {})) if (v) L.push(`${k} - ${v}`);
      res.regs.forEach((reg, i) => {
        L.push(i === 0 ? "General's Regiment" : `Regiment ${i + 1}`);
        const ps = [reg.hero, ...res.picks.filter(p => p.reg === reg && p !== reg.hero)];
        for (const p of ps) {
          // the page's list reader takes "(General)" or "(points)" on a line, not both, so the general's line has no points
          L.push(`• ${p.models > 1 ? p.models + " " : ""}${p.unit.name}${p.warlord ? " (General)" : ` (${p.pts})`}`);
          if (p.reinforced) L.push("  ◦ Reinforced");
          if (p.enh) { const e = res.enhs.find(x => x.name === p.enh); L.push(`  • ${e && /Heroic/.test(e.table) ? "Heroic Trait" : e && /Monstrous/.test(e.table) ? "Monstrous Trait" : "Artefact"}: ${p.enh}`); }
        }
      });
      if (res.ror) L.push("Regiment of Renown", `• ${res.ror.name} (${res.ror.pts})`);
      L.push("", `Points limit: ${res.points}`, `Points used: ${res.total}`);
    }
    return L.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  // ---------- 40K list-building limits the builder keeps to (the AoS check is web/aos_listcheck.js) ----------
  // 11th edition attach limits, the same reading as the page's list check
  const isSupport = AR.isSupport;
  // the same unit twice on one bodyguard is allowed nowhere in this builder, even where two Leaders are
  function attachRoom(p, b, on = (b.attached || []).filter(x => x !== p)) {
    return !on.some(x => x.unit.name === p.unit.name) && AR.canJoin(b.unit, b.models, on.map(x => x.unit), p.unit);
  }

  // does a stratagem's TARGET line take this unit? Each "or" alternative's words must be the unit's keywords or name
  const TGT_SKIP = new Set(["one", "a", "an", "friendly", "unit", "units", "model", "models", "other"]);
  function stratFor(text, u) {
    const t = String(text).match(/TARGET:\s*([\s\S]*?)(?:EFFECT:|$)/i); if (!t) return true;
    const tgt = t[1].split(/from your army/i)[0], words = new Set([...(u.keywords || []), u.name].flatMap(k => norm(k).split(" ")));
    const ex = (t[1].match(/\(excluding ([^)]*)\)/i) || [])[1];
    if (ex && ex.split(/,|\bor\b|\band\b/i).map(z => norm(z).replace(/\bunits?\b/g, "").trim()).filter(Boolean).some(z => z.split(" ").every(w => words.has(w)))) return false;
    return tgt.replace(/\([^)]*\)/g, "").split(/,|\bor\b/i).some(alt => norm(alt).split(" ").filter(w => w && !TGT_SKIP.has(w)).every(w => words.has(w)));
  }

  function check40k(res) {
    const issues = [];
    if (res.total > res.points) issues.push(`${res.total} points is over the ${res.points} limit.`);
    const rows = res.picks.map(p => ({unit: p.unit, models: p.models, enh: p.enh, src: p}));
    rows.forEach(r => { r.on = r.src.leading ? rows.find(x => x.src === r.src.leading) || null : null; });
    const chk = AR.check40k(rows, {limit: res.points, rules: res.rules || null, dets: res.scope ? res.scope.split(" + ") : []});
    issues.push(...chk.issues.map(t => t + ".")); res.open = chk.open;
    if (!chk.size) res.open.unshift(`Detachment Points, enhancement and copy limits for a ${res.points}-point game`);
    if (!res.picks.some(p => p.warlord)) issues.push("No Warlord: the list has no CHARACTER.");
    return issues;
  }

  // ---------- the tool's own picks for what the user left unset ----------
  const SAVE_KEY = "wh-lc-saved-v1", SAVE_MAX = 40;
  /* Your collection: models you own per unit, per army, kept in this browser only (localStorage COLL_KEY):
   * {v: 1, armies: {"<game>|<army>": {"<unit name>": models}}, at}. One entry per army, replaced when saved. */
  const COLL_KEY = "wh-collection-v1";
  /* Reads typed or pasted lines into {owned: {unit: models}, lines: [{text, unit, models}], missed: [text]}.
   * Accepted: "20 Boyz", "20x Boyz", "Boyz x20", "Boyz (20 models)", "Boyz 20", or a name alone (one unit at its
   * smallest size). A number in brackets alone is read as points and ignored, so a pasted army list counts one
   * unit per line. Small unqualified quantities are provisional unit counts until the player answers the preview. */
  function parseCollection(rules, text, game, choices = {}) {
    const units = fieldable(rules, game), byNorm = new Map(units.map(u => [norm(u.name), u]));
    const find = name => { const n = norm(name); if (!n) return null; if (byNorm.has(n)) return byNorm.get(n);
      const sing = n.replace(/s$/, ""); for (const [k, u] of byNorm) if (k === sing || k.replace(/s$/, "") === n) return u;
      const hits = units.filter(u => norm(u.name).includes(n) || (n.length >= 6 && n.includes(norm(u.name)))); return hits.length === 1 ? hits[0] : null; };
    const owned = {}, lines = [], missed = [];
    const singular = s => norm(s).replace(/s$/, "");
    const modelNames = u => [u.name, ...(u.models || []).map(x=>x.name),
      ...(u.composition || []).map(c=>String(c).replace(/^[\s\d–-]+/, ""))].map(singular).filter(Boolean);
    let header = null;
    for (const [at,raw] of String(text || "").split(/\r?\n/).entries()) {
      let t = raw.replace(/^[\s•◦*\-–]+/, "").replace(/\s+/g, " ").trim();
      if (!t) { header = null; continue; }
      const bullet = /^\s*[•◦*\-–]/.test(raw), indent = raw.length - raw.trimStart().length;
      const child = header && (indent > header.indent || (bullet && !header.bullet));
      if (!child) header = null;
      if (child && /^(?:Attached as:|Warlord$|Enhancements?:|Wargear:)/i.test(t)) continue;
      t = t.replace(/\(\s*\+?\d+\s*(?:pts|points)?\s*\)|\[\s*\d+\s*(?:pts|points)?\s*\]|\b\d+\s*(?:pts|points)\b/gi, " ").replace(/\s+/g, " ").trim();
      let n = null, kind = "", perUnit = null, m;
      if ((m = t.match(/^(\d+)\s*[x×]\s+(.+?)\s*\((\d+)\s+models?\)$/i))) {
        n=+m[1]; t=m[2]; perUnit=+m[3]; kind="u";
      } else if ((m = t.match(/^(.+?)\s*\(?(\d+)\s+(models?|units?)(?:\s+of\s+(\d+)(?:\s+models?)?)?\)?$/i))) {
        t = m[1]; n = +m[2]; kind = m[3][0].toLowerCase(); perUnit = m[4] ? +m[4] : null;
      } else if ((m = t.match(/^(\d+)\s+(models?|units?)(?:\s+of)?(?:\s+(\d+)(?:\s+models?)?)?\s+(.+)$/i))) {
        n = +m[1]; kind = m[2][0].toLowerCase(); perUnit = m[3] ? +m[3] : null; t = m[4];
      } else if ((m = t.match(/^(\d+)\s*[x×]?\s+(.+)$/i))) { n = +m[1]; t = m[2]; }
      else if ((m = t.match(/^(.+?)\s*[x×]\s*(\d+)$/i))) { n = +m[2]; t = m[1]; }
      else if ((m = t.match(/^(.+?)\s+(\d+)$/))) { n = +m[2]; t = m[1]; }
      const name = t.replace(/\s*\((?:general|warlord)\)/i, "").replace(/:.*$/, "");
      const u = find(name);
      // Several model rows can describe the same squad. Keep its header
      // across equipment lines, but never absorb a different named squad.
      if (child && n > 0 && kind !== "u" && (!byNorm.has(norm(name)) || u === header.unit)
          && (u === header.unit || modelNames(header.unit).includes(singular(name)))) {
        const total = header.kids + n;
        if (!Number.isSafeInteger(total)) { missed.push(raw.trim()); continue; }
        header.line.models = header.kids = total;
        delete header.line.choice; delete header.line.ask;
        continue;
      }
      if (!u || n === 0 || perUnit === 0) {
        if (!child || !n || n === 0 || perUnit === 0) missed.push(raw.trim());
        continue;
      }
      const size = models(u, game);
      const uncertain = !kind && n != null && n < size;
      const mod = n == null ? size : kind === "u" || uncertain ? n * (perUnit || size) : n;
      if (!Number.isSafeInteger(mod)) { missed.push(raw.trim()); continue; }
      const line = {text: raw.trim(), unit: u.name, models: mod, at, child: !!(bullet || indent)};
      if (uncertain) {
        line.ask = {models:n, units:mod};
        if (choices[at] === n || choices[at] === mod) line.models = choices[at];
        else line.choice = {individual:n, fullUnits:mod};
      }
      lines.push(line);
      header = {line, indent, bullet, unit:u, kids:0};
    }
    for (const line of lines) owned[line.unit] = (owned[line.unit] || 0) + line.models;
    return {owned, lines, missed, ambiguous: lines.filter(l => l.choice)};
  }
  function collectionDiff(was = {}, next = {}) {
    const rows = [...new Set([...Object.keys(was || {}), ...Object.keys(next || {})])].sort()
      .map(unit => ({unit, was: was?.[unit] || 0, now: next?.[unit] || 0})).filter(r => r.was !== r.now);
    return {rows, added: rows.filter(r => r.now > r.was), lost: rows.filter(r => r.now < r.was)};
  }
  function collectionText(owned, rules, game) {
    const sizes = new Map((rules ? fieldable(rules, game) : []).map(u => [u.name, models(u, game)]));
    return Object.entries(owned || {}).sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, n]) => n < sizes.get(name) ? name + " (" + n + " models)" : n + " " + name).join("\n");
  }
  const KIND_NAME = {names: "rules that name another unit", gate: "rules for a rare keyword", grant: "keyword hand-offs", leader: "Leader gifts", crit: "critical-hit engines", any: "any"};
  // opts.kind "" = the tool picks one of the types that have an interaction it can use (in the theme, when there is one);
  // opts.theme "auto" = the tool picks one of the army's themes; "" = no theme. Seeded, so "Another list" moves on.
  function choose(its, ts, opts = {}) {
    const R = rng((opts.seed || 1) * 7919 + 13), auto = {kind: !opts.kind, theme: opts.theme === "auto"};
    const theme = auto.theme ? (ts && ts.length ? ts[Math.floor(R() * ts.length)] : null) : (ts || []).find(t => t.id === opts.theme) || null;
    let kind = opts.kind || "";
    if (auto.kind) {
      const usable = (its || []).filter(it => !(opts.friendly !== false && it.feelbad.length) && (!theme || it.units.some(n => theme.core.includes(n))) && !(opts.game === "aos" && it.kind === "leader"));
      const kinds = [...new Set(usable.map(it => it.kind))].sort();
      kind = kinds.length ? kinds[Math.floor(R() * kinds.length)] : "";
    }
    return {theme, kind, auto};
  }

  // ---------- page panel ----------
  function mount(host, ctx) {
    const st = {game: null, army: null, rules: null, its: [], seedNo: 1, kind: "", res: null, freq: {}};
    const doc = host.ownerDocument, q = id => doc.getElementById(id);
    const freq = g => st.freq[g] || (st.freq[g] = (ctx.fetch || root.fetch)("unitfreq_" + g + ".json").then(r => r.ok ? r.json() : null).catch(() => null));
    // which units each Army of Renown allows (our own summary, aos_renown.json)
    const renown = () => st.renownP || (st.renownP = (ctx.fetch || root.fetch)("aos_renown.json").then(r => r.ok ? r.json() : null).catch(() => null).then(d => (st.renown = d)));
    host.innerHTML = `
      <div class="card" id="lc-tools">
        <div class="rm-top">
          <label for="lc-f">Army<select id="lc-f"></select></label>
          <label for="lc-pts">Points<select id="lc-pts"><option>1000</option><option>1500</option><option selected>2000</option><option>2500</option></select></label>
          <label for="lc-mode">Build by<select id="lc-mode"><option value="rules">Rules interactions</option><option value="theme">Theme</option></select></label>
          <label for="lc-theme" id="lc-theme-l" hidden>Theme<select id="lc-theme"><option value="">Let the tool choose</option></select></label>
          <label for="lc-ror" id="lc-ror-l" hidden>Regiment of Renown<select id="lc-ror"><option value="">None</option></select></label>
          <label for="lc-kind">Interaction type<select id="lc-kind"><option value="">Let the tool choose</option><option value="names">Rules that name another unit</option><option value="gate">Rules for a rare keyword</option><option value="grant">Keyword hand-offs</option><option value="leader">Leader gifts (40K)</option><option value="crit">Critical-hit engines</option></select></label>
        </div>
        <div class="rm-bar">
          <label class="chk"><input type="checkbox" id="lc-friendly" checked> Kind to the opponent</label>
          <label class="chk"><input type="checkbox" id="lc-rare" checked> Prefer units rarely seen at events</label>
          <label class="chk"><input type="checkbox" id="lc-own-only"> Only models I own</label>
        </div>
        <details class="lc-coll" id="lc-coll"><summary><b>My models</b> <span class="note" id="lc-coll-n"></span></summary>
          <p class="note">Type or paste the models you own for this army, one unit per line: "20 Boyz", "Boyz x20", "3 Trukk" or a pasted army list (one unit per line). For small quantities, specify "Hunter Pack (2 models)" or "2 units of Hunter Pack". Kept in this browser only.</p>
          <label for="lc-coll-text" class="note">Models you own</label>
          <textarea id="lc-coll-text" spellcheck="false" rows="6"></textarea>
          <div class="rm-bar"><button type="button" class="go sm" id="lc-coll-save">Review changes</button><button type="button" class="lnk" id="lc-coll-clear">Clear this army</button></div>
          <p class="note" id="lc-coll-st" role="status" aria-live="polite"></p>
          <div id="lc-coll-prev"></div>
        </details>
        <div class="rm-bar">
          <button type="button" class="go sm" id="lc-go">Build a list</button>
          <button type="button" class="lnk" id="lc-again">Another list</button>
        </div>
        <details><summary>Lock or exclude units for this army</summary>
          <p class="note">Keep at least one unit across rerolls or leave it out. Changing armies clears these choices.</p>
          <label>Unit <select id="lc-unit" style="max-width:100%"></select></label>
          <button type="button" class="lnk" id="lc-lock">Lock</button>
          <button type="button" class="lnk" id="lc-exclude">Exclude</button>
          <div id="lc-locks" aria-live="polite"></div>
        </details>
        <div class="rm-bar lc-gals" role="group" aria-label="Galleries">
          <span class="note">Galleries:</span>
          <button type="button" class="lnk" id="lc-dive">Deep dive this army</button>
          <button type="button" class="lnk" id="lc-dive-all">Every army</button>
          <button type="button" class="lnk" id="lc-themes">Thematic lists</button>
          <button type="button" class="lnk" id="lc-rors" hidden>Regiments of Renown</button>
        </div>
        <p class="note">A theme keeps the list to one part of the army's background as its rules name it: a sub-faction or order keyword, a named character with the units their rules tie to them, or an Army of Renown's roster. The rules data has no background text, so themes come from those names alone.</p>
        <p class="note" id="lc-st" role="status" aria-live="polite"></p>
      </div>
      <div id="lc-gallery"></div>
      <div id="lc-out"></div>
      <div id="lc-opp"></div>
      <div id="lc-manage"></div>
      <div id="lc-saved"></div>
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
    const choices = new Map();
    function restrictions(army = q("lc-f").value) {
      if (army !== q("lc-f").value) return {};
      const names = kind => [...choices].filter(([,v]) => v === kind).map(([n]) => n);
      return {locked:names("Lock"), excluded:names("Exclude")};
    }
    function renderChoices() {
      q("lc-locks").innerHTML = [...choices].map(([name,kind]) =>
        `<div>${kind} · ${esc(name)} <button type="button" class="lnk" data-lc-release="${esc(name)}">Remove</button></div>`).join("");
    }
    async function load() {
      const g = ctx.game(), army = q("lc-f").value;
      if (st.army === g + "|" + army) return;
      resetResults(); discardReview(); st.rules = null; choices.clear(); renderChoices(); q("lc-unit").replaceChildren();
      st.army = g + "|" + army; q("lc-st").textContent = "Reading the rules…";
      const [rules, f] = await Promise.all([Promise.resolve(ctx.rulesFor(army)).catch(() => null), freq(g), g === "aos" ? renown() : null]);
      if (st.army !== g + "|" + army) return;
      st.rules = rules; st.freqData = f;
      if (!rules) { q("lc-st").textContent = "This army's rules file did not load."; q("lc-list").innerHTML = ""; return; }
      q("lc-unit").innerHTML = fieldable(rules,g).sort((a,b)=>a.name.localeCompare(b.name)).map(u =>
        `<option value="${esc(u.name)}">${esc(u.name)} (${cost(u,g)} pts)</option>`).join("");
      st.its = interactions(rules, g, {freq: f});
      st.themes = themes(rules, g, {renown: st.renown});
      const grp = (k, label) => { const ts = st.themes.filter(t => t.kind === k); return ts.length ? `<optgroup label="${label}">${ts.map(t => `<option value="${esc(t.id)}">${esc(t.title)}</option>`).join("")}</optgroup>` : ""; };
      q("lc-theme").innerHTML = `<option value="">Let the tool choose</option>${grp("renown", "Armies of Renown")}${grp("keyword", "Sub-factions and orders")}${grp("character", "Named characters")}`;
      const S = shareFn(f, rules.faction);
      q("lc-st").textContent = `${st.its.length} interaction${st.its.length === 1 ? "" : "s"} found in the ${rules.faction} rules.` + (S.known ? ` How uncommon a unit is comes from ${S.lists} event lists.` : " No event-list counts for this army, so every unit counts as equally common.");
      const rr = g === "aos" ? regimentsOfRenown(rules) : [];
      q("lc-ror").innerHTML = `<option value="">None</option>${rr.length ? `<option value="auto">Let the tool choose</option>` : ""}${rr.map(u => `<option value="${esc(u.name)}">${esc(u.name)} (${cost(u, g)})</option>`).join("")}`;
      q("lc-ror-l").hidden = q("lc-rors").hidden = !rr.length;
      st.res = null; q("lc-out").innerHTML = ""; q("lc-coll-st").textContent = ""; renderList(); renderSaved(); renderColl();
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
      const g = ctx.game(), byTheme = !seedId && q("lc-mode").value === "theme";
      // an unset theme or interaction type is picked by the tool, from this list's seed, and the list says what it picked
      const pick = choose(st.its, st.themes, {seed: st.seedNo, kind: seedId ? "" : q("lc-kind").value, theme: byTheme ? q("lc-theme").value || "auto" : "", friendly: q("lc-friendly").checked, game: g});
      const opts = {points: +q("lc-pts").value, seed: st.seedNo, seedId, friendly: q("lc-friendly").checked, rare: q("lc-rare").checked ? 1 : 0.15, freq: st.freqData, renown: st.renown, theme: pick.theme, scope: pick.theme && pick.theme.scope, ror: g === "aos" ? q("lc-ror").value : "",
        owned: stockFor(), ...restrictions()};
      let res = build(st.rules, g, {...opts, interactions: pick.kind ? st.its.filter(it => it.kind === pick.kind) : st.its});
      // a picked interaction type that can't make a list here gives way to every type
      if (!res.ok && pick.kind && pick.auto.kind) { res = build(st.rules, g, {...opts, interactions: st.its}); pick.kind = ""; }
      res.army = q("lc-f").value; res.rules = st.rules;
      res.picked = {theme: pick.auto.theme && pick.theme ? pick.theme.title : null, kind: pick.auto.kind ? pick.kind || "any" : null};
      show(res);
    }
    // ---- a fun opponent: a list built the same way for another army (seeded), and both into Matchup ----
    async function opponent() {
      const me = st.res; if (!me || !me.ok) return;
      const g = ctx.game(), others = ctx.armies().filter(a => a !== (me.army || me.faction)), R = rng(st.seedNo * 7919 + 1);
      q("lc-st").textContent = "Finding a fun opponent…";
      for (let tries = 0; tries < 6 && others.length; tries++) {
        const army = others.splice(Math.floor(R() * others.length), 1)[0];
        const rules = await Promise.resolve(ctx.rulesFor(army)).catch(() => null); if (!rules) continue;
        const its = interactions(rules, g, {freq: st.freqData});
        const r = build(rules, g, {points: me.points, seed: st.seedNo, friendly: q("lc-friendly").checked, rare: q("lc-rare").checked ? 1 : 0.15, freq: st.freqData, renown: st.renown, interactions: its});
        if (!r.ok) continue;
        r.army = army; r.rules = rules; r.fun = funScore(r); st.opp = r;
        const issues = r.issues.concat(g === "aos" && ctx.parse && root.WHAoSList ? root.WHAoSList.check(ctx.parse(rules, r.text, g).found, rules).issues : []);
        q("lc-opp").innerHTML = `<div class="card lc-res"><h3>Opponent: ${esc(army)} · ${esc(r.scope || "")} · ${r.total} / ${r.points} points</h3>
          <p class="note">Built the same way for a random army: around ${esc(r.used[0].title)}. Fun score ${r.fun}.${issues.length ? "" : " The list check found no problems."}</p>
          ${issues.length ? `<p class="warn">Check before playing: ${esc(issues.join(" "))}</p>` : ""}
          ${stockNote(r)}
          <textarea id="lc-opp-text" readonly spellcheck="false" aria-label="Opponent list">${esc(r.text)}</textarea>
          <div class="rm-bar"><button type="button" class="go sm" id="lc-play">Play these two in Matchup</button><button type="button" class="lnk" id="lc-vs-again">Another opponent</button></div></div>`;
        q("lc-st").textContent = `Opponent found: ${army}.`;
        return;
      }
      q("lc-st").textContent = "No other army built a list this time; try again.";
    }
    // ---- saved lists: kept in this browser only (localStorage), never sent anywhere ----
    const store = () => { try { const S = ctx.storage || root.localStorage; S.getItem(SAVE_KEY); return S; } catch (e) { return null; } };
    const savedAll = () => {
      try {
        const rows = JSON.parse(store().getItem(SAVE_KEY) ?? "[]");
        if (Array.isArray(rows) && rows.every(x => x && typeof x.text === "string")) return rows;
      } catch (_) {}
      return null;
    };
    function savedPut(before, after, message) {
      const status = q("lc-st");
      if (JSON.stringify(savedAll()) !== JSON.stringify(before)) {
        status.textContent = "Saved lists changed or cannot be read. Refresh and review before trying again.";
        return false;
      }
      try {
        const S = store(), text = JSON.stringify(after);
        S.setItem(SAVE_KEY, text);
        if (S.getItem(SAVE_KEY) !== text) throw Error();
      } catch (_) { status.textContent = "Storage failed. Could not confirm the change to saved lists. Try again."; return false; }
      status.textContent = message;
      q("lc-manage").replaceChildren();
      renderSaved();
      return true;
    }
    function removeSaved(i) {
      const before = st.savedRows, gone = before?.[i];
      if (!gone) return;
      const after = before.filter((_, j) => i !== j);
      if (!savedPut(before, after, "Deleted: " + gone.title + ".")) return;
      q("lc-manage").innerHTML = '<button type="button" class="lnk" id="lc-undo">Undo deletion</button>';
      q("lc-undo").onclick = () => savedPut(after, before, "Restored: " + gone.title + ".");
      q("lc-undo").focus();
    }
    // ---- your collection (COLL_KEY), per game and army ----
    function collAll() {
      try {
        const raw = store().getItem(COLL_KEY);
        if (raw === null) return {v: 1, armies: {}};
        const x = JSON.parse(raw);
        return x && x.v === 1 && x.armies && typeof x.armies === "object" && !Array.isArray(x.armies) ? x : null;
      } catch (e) { return null; }
    }
    const collFor = (g, army) => collAll()?.armies[g + "|" + army] || null;
    const stockFor = (army = q("lc-f").value) => q("lc-own-only").checked ? collFor(ctx.game(), army) || {} : null;
    function stockNote(r) {
      const stock = collFor(ctx.game(), r.army || r.faction) || {}, needs = new Map();
      for (const p of r.picks) if (!p.ror) needs.set(p.unit.name, (needs.get(p.unit.name) || 0) + p.models);
      const missing = [];
      for (const [name, count] of needs) {
        const short = count - (stock[name] || 0);
        if (short > 0) missing.push(short + " " + name);
      }
      if (r.owned && !r.ror && !missing.length) return `<p class="note lc-owned">Built only from models you own: ${r.owned.used} of the ${r.owned.fieldable} units you can field.</p>`;
      const allies = r.ror ? " Allied models not verified: " + r.ror.name + "." : "";
      const gap = missing.length ? " Missing from saved models: " + missing.join(", ") + "." : " Main army fits your collection.";
      return `<p class="note lc-exploratory">Exploratory list.${esc(allies + gap)}</p>`;
    }
    function resetResults() {
      if (q("lc-replace")) q("lc-manage").replaceChildren();
      st.gallery = []; st.res = st.opp = null; st.searchId = (st.searchId || 0) + 1;
      for (const id of ["lc-out", "lc-opp", "lc-gallery"]) q(id).replaceChildren();
    }
    function renderColl() {
      const g = ctx.game(), army = q("lc-f").value, own = collFor(g, army), n = own ? Object.keys(own).length : 0;
      q("lc-coll-text").value = own && st.rules ? collectionText(own, st.rules, g) : "";
      q("lc-coll-n").textContent = n ? `(${n} unit${n === 1 ? "" : "s"} saved)` : "(none saved)";
      q("lc-coll-save").textContent = n ? "Review changes" : "Save my models";
      q("lc-own-only").disabled = !n; if (!n) q("lc-own-only").checked = false;
    }
    function discardReview() {
      q("lc-coll-prev").replaceChildren();
      q("lc-coll-st").textContent = "";
    }
    function saveColl(owned, previous, missed = []) {
      const g = ctx.game(), army = q("lc-f").value, key = g + "|" + army;
      const status = q("lc-coll-st"), all = collAll(), n = Object.keys(owned).length;
      if (!all) { status.textContent = "Cannot read saved models. Your draft is still here."; return; }
      if (JSON.stringify(all.armies[key] || {}) !== JSON.stringify(previous)) {
        status.textContent = "Your saved models changed. Review your draft again before saving."; return;
      }
      if (n) all.armies[key] = owned;
      else delete all.armies[key];
      all.at = new Date().toISOString().slice(0, 10);
      try { store().setItem(COLL_KEY, JSON.stringify(all)); }
      catch (e) { status.textContent = "Storage failed. Your saved models and draft are unchanged."; return; }
      discardReview(); resetResults(); renderColl(); root.WHGauntlet?.refresh?.();
      q("lc-own-only").checked = n > 0;
      status.textContent = (n ? `Saved ${n} unit${n === 1 ? "" : "s"} for ${army}.` : `Cleared saved models for ${army}.`)
        + (missed.length ? " Not matched to a unit with points: " + missed.join("; ") + "." : "");
    }
    function reviewColl() {
      if (!st.rules) return;
      discardReview();
      const g = ctx.game(), army = q("lc-f").value, before = collFor(g, army) || {};
      const draft = q("lc-coll-text").value, status = q("lc-coll-st"), preview = q("lc-coll-prev");
      const parsed = parseCollection(st.rules, draft, g);
      if (!parsed.lines.length) {
        status.textContent = "No units matched. Saved models are unchanged. Check the army and names, or use Clear this army to remove them.";
        return;
      }
      if (!Object.keys(before).length && !parsed.missed.length && !parsed.ambiguous.length) {
        saveColl(parsed.owned, before);
        return;
      }
      status.textContent = "Review changes for " + army + ". Saving replaces this army’s collection.";
      preview.innerHTML = parsed.ambiguous.map((line, i) => `<div class="rm-top">
        <label for="lc-qty-${i}">${esc(line.text)}
          <select id="lc-qty-${i}" data-lc-ask="${line.at}" required>
            <option value="">Models or units?</option>
            <option value="${line.choice.individual}">${line.choice.individual} individual model${line.choice.individual === 1 ? "" : "s"}</option>
            <option value="${line.choice.fullUnits}">${line.choice.individual} full unit${line.choice.individual === 1 ? "" : "s"} (${line.choice.fullUnits} models)</option>
          </select>
        </label></div>`).join("")
        + `<p id="lc-coll-diff" aria-live="polite"></p><ul id="lc-coll-counts"></ul>
          <p class="note">Unread entries: ${esc(parsed.missed.join(", ") || "none")}.</p>
          <div class="rm-bar"><button type="button" class="go sm" id="lc-coll-yes">Save my models</button>
          <button type="button" class="lnk" id="lc-coll-no">Cancel</button></div>`;
      const apply = q("lc-coll-yes"), diff = q("lc-coll-diff");
      function compare() {
        const owned = {...parsed.owned};
        for (const [i, line] of parsed.ambiguous.entries()) {
          const choice = +q("lc-qty-" + i).value;
          if (!choice) {
            q("lc-coll-counts").replaceChildren();
            diff.textContent = "Choose models or units for each quantity to see changes.";
            return null;
          }
          owned[line.unit] += choice - line.models;
        }
        const added = [], removed = [], {rows} = collectionDiff(before, owned);
        q("lc-coll-counts").innerHTML = rows.map(r=>`<li>${esc(r.unit)}: ${r.was} to ${r.now}</li>`).join("");
        for (const {unit:name,was,now} of rows) {
          const delta = now - was;
          if (delta) (delta > 0 ? added : removed).push(Math.abs(delta) + " " + name);
        }
        diff.textContent = "Add: " + (added.join(", ") || "none") + ". Remove: " + (removed.join(", ") || "none") + ".";
        return owned;
      }
      preview.querySelectorAll("select").forEach(el => el.addEventListener("change", compare));
      q("lc-coll-no").onclick = () => { discardReview(); status.textContent = "Cancelled. Saved models are unchanged."; q("lc-coll-text").focus(); };
      apply.onclick = () => {
        if (ctx.game() !== g || q("lc-f").value !== army || q("lc-coll-text").value !== draft) { discardReview(); return; }
        const next = compare();
        if (next) saveColl(next, before, parsed.missed);
        else preview.querySelector(":invalid")?.focus();
        if (next) q("lc-coll-save").focus();
      };
      compare();
    }
    function saveCurrent() {
      const r = st.res; if (!r || !r.text) return;
      const before = savedAll();
      if (!before) { q("lc-st").textContent = "Cannot read saved lists. Your draft is unchanged."; return; }
      const xs = before.filter(x => x.game !== ctx.game() || x.text !== r.text);
      const title = [r.army || r.faction, r.theme && r.theme.title, r.ror && r.ror.name, r.scope].filter(Boolean).join(" · ");
      xs.unshift({game: ctx.game(), army: r.army || r.faction, scope: r.scope || "", title, text: r.text, total: r.total, points: r.points, fun: r.fun != null ? r.fun : funScore(r), at: new Date().toISOString().slice(0, 10)});
      const message = "Saved: " + title + ".";
      if (xs.length <= SAVE_MAX || xs.length <= before.length) return savedPut(before, xs, message);
      const box = q("lc-manage");
      box.innerHTML = `<div class="card"><label>Storage holds ${SAVE_MAX} lists across both games. Choose a list to replace
        <select id="lc-replace-row"><option value="">Select a saved list</option>${before.map((x, i) => `<option value="${i}">${i+1}. ${esc(x.game)} · ${esc(x.title)} · ${esc(x.at)} · ${esc(x.total)} pts</option>`).join("")}</select></label>
        <button class="go sm" type="button" id="lc-replace" disabled>Replace selected list</button>
        <button class="lnk" type="button" id="lc-cancel">Cancel</button></div>`;
      const select = q("lc-replace-row");
      select.onchange = () => { q("lc-replace").disabled = !select.value; };
      q("lc-replace").onclick = () => {
        if (select.value && st.res === r) savedPut(before, [xs[0], ...before.filter((_, i) => i !== +select.value)], message);
      };
      q("lc-cancel").onclick = () => { box.replaceChildren(); q("lc-st").textContent = "Cancelled. All saved lists and your draft are unchanged."; q("lc-save")?.focus(); };
      select.focus();
    }
    function renderSaved() {
      st.savedRows = savedAll();
      if (!st.savedRows) { q("lc-saved").textContent = "Cannot read saved lists."; return; }
      const g = ctx.game(), xs = st.savedRows.map((x, i) => ({...x, i})).filter(x => x.game === g);
      q("lc-saved").innerHTML = xs.length ? `<details class="card lc-saved"${st.savedOpen ? " open" : ""}><summary><b>Saved lists (${xs.length})</b></summary>
        <p class="note">Kept in this browser only. At most ${SAVE_MAX} lists for both games together.</p>
        <ol class="lc-gal">${xs.map(x => `<li class="lc-card"><b>${esc(x.title)}</b> <span class="tag">fun ${esc(x.fun)}</span><br><span class="note">${esc(x.total)} / ${esc(x.points)} points · saved ${esc(x.at)}</span><br>
          <button type="button" class="lnk" data-lc-saved-open="${x.i}">Open</button> <button type="button" class="lnk" data-lc-saved-del="${x.i}">Delete</button></li>`).join("")}</ol></details>` : "";
      const d = q("lc-saved").querySelector("details"); if (d) d.addEventListener("toggle", () => { st.savedOpen = d.open; });
    }
    function openSaved(i) {
      if (q("lc-replace")) q("lc-manage").replaceChildren();
      const x = savedAll()?.[i]; if (!x) return;
      x.text = AR.withTarget(x.text,x.points);
      st.res = {...x, ok: true, saved: true};
      q("lc-out").innerHTML = `<div class="card lc-res"><h3>${esc(x.title)} · ${esc(x.total)} / ${esc(x.points)} points</h3>
        <p class="note">A saved list, as it was built on ${esc(x.at)}. Rules changes since then aren't applied: use it in Matchup to check it against the current rules.</p>
        <textarea id="lc-text" readonly spellcheck="false" aria-label="Saved list">${esc(x.text)}</textarea>
        <div class="rm-bar"><button type="button" class="go sm" id="lc-use-a">Use as Army A in Matchup</button><button type="button" class="lnk" id="lc-use-b">Use as Army B</button><button type="button" class="lnk" id="lc-copy">Copy list</button></div></div>`;
    }
    function show(res) {
      if (q("lc-replace")) q("lc-manage").replaceChildren();
      const g = ctx.game(), rules = res.rules || st.rules;
      st.res = res; st.opp = null; q("lc-opp").innerHTML = "";
      if (!res.ok) { q("lc-out").innerHTML = `<p class="warn">${esc(res.reason)}</p>`; return; }
      let issues = res.issues.slice();
      if (g === "aos" && ctx.parse && root.WHAoSList) { const m = ctx.parse(rules, res.text, g); issues = [...new Set([...issues,...root.WHAoSList.check(m.found, rules).issues])]; }
      const RNs = root.WHRenown, rosterS = String(res.scope || "").startsWith(AOR) && RNs ? RNs.rosterFor(st.renown, rules.id, res.scope.slice(AOR.length)) : null;
      if (rosterS && ctx.parse) issues = RNs.waive(rosterS, issues, ctx.parse(rules, res.text, g).found);
      const parsed = ctx.parse ? ctx.parse(rules, res.text, g) : null, missed = parsed ? parsed.missed : [];
      const notes = [...(res.checkNotes || [])];
      if (g === "40k") notes.push(AR.SOURCE);
      if (res.open?.length) notes.push("Check with your event pack · " + res.open.join(" · "));
      if (String(res.scope || "").startsWith(AOR)) {
        const RN = root.WHRenown, roster = RN && RN.rosterFor(st.renown, rules.id, res.scope.slice(AOR.length));
        if (!roster) issues.push("Which units this Army of Renown allows is not in the page's roster data: check this list against its own rules.");
        else if (parsed) { const c = RN.check(roster, parsed.found); issues = issues.concat(c.issues.filter(x => !issues.includes(x))); notes.push(...c.notes); }
      }
      if (parsed && parsed.found.length !== res.picks.length) issues.push(`The page's list reader found ${parsed.found.length} units; the list has ${res.picks.length}.`);
      const item = it => `<li><b>${esc(it.title)}</b> ${tagNiche(it)}<br>${esc(it.why)}${quotes(it)}</li>`;
      const more = res.used.slice(1);
      q("lc-out").innerHTML = `<div class="card lc-res">
        <h3>${esc(res.army || res.faction)}${res.theme ? " · " + esc(res.theme.title) : ""} · ${esc(res.scope || (g === "aos" ? "no battle formation" : "no detachment"))} · ${res.total} / ${res.points} points</h3>
        ${res.picked && (res.picked.theme || res.picked.kind) ? `<p class="note lc-picked">Chosen for you: ${esc([res.picked.theme ? "theme " + res.picked.theme : "", res.picked.kind ? "interaction type " + (KIND_NAME[res.picked.kind] || res.picked.kind) : ""].filter(Boolean).join(", "))}. Set them yourself to choose.</p>` : ""}
        ${res.theme ? `<p class="note">Theme: ${esc(res.theme.why)} ${res.themeShare >= 1 ? "Every point is spent on theme units." : `${Math.round(100 * res.themeShare)}% of the points are theme units; the rest fill with units that bring no other background keyword.`}</p>` : ""}
        <p class="note">Fun score ${funScore(res)}: each interaction counts 1 plus how uncommon its units are, and each kind of interaction adds 0.5. A stated heuristic, not a win-rate forecast. ${res.used.length} interaction${res.used.length === 1 ? "" : "s"} in this list.</p>
        ${issues.length || missed.length ? `<p class="warn">Check before playing: ${esc([...issues, ...missed.map(x => "the page's list reader did not recognise “" + x + "”")].join(" "))}</p>` : `<p class="note">The page's own list reader recognised every line${g === "aos" ? " and the regiment check found no problems" + (String(res.scope || "").startsWith(AOR) && !issues.length ? ", nor did the Army of Renown roster check" : "") : !res.open?.length ? " and the list keeps to points, copy limits, enhancements and Leader pairings" : ". The selected points limit was checked"}.</p>`}
        ${stockNote(res)}
        ${notes.length ? `<p class="note">${esc(notes.join(" "))}</p>` : ""}
        ${res.ror ? `<p class="note lc-ror">Regiment of Renown: ${esc(res.ror.name)} (${res.ror.pts} points${res.ror.home && res.ror.home !== res.faction ? ", from " + esc(res.ror.home) : ""})${res.ror.abilities.length ? ", with " + esc(res.ror.abilities.join(", ")) : ""}. Its units come as the regiment lists them; they can't be your general, and they can't use this army's enhancements or lores unless they share its faction keyword.</p>` : ""}
        ${res.rorNote ? `<p class="note">${esc(res.rorNote)}</p>` : ""}
        ${res.picks.some(p => p.wargear) ? `<p class="note lc-gear">Wargear picks: ${esc(res.picks.filter(p => p.wargear).map(p => p.wargear.map(w => `${w.weapon} on ${p.unit.name} (named by ${w.by})`).join("; ")).join("; "))}. The list names the option; the datasheet says how many models can take it.</p>` : ""}
        <textarea id="lc-text" readonly spellcheck="false" aria-label="Generated list">${esc(res.text)}</textarea>
        <div class="rm-bar"><button type="button" class="go sm" id="lc-use-a">Use as Army A in Matchup</button><button type="button" class="lnk" id="lc-use-b">Use as Army B</button><button type="button" class="lnk" id="lc-copy">Copy list</button><button type="button" class="lnk" id="lc-save">Save list</button><button type="button" class="lnk" id="lc-vs">Find a fun opponent</button></div>
        <h4>${res.used[0].kind === "theme" ? "Theme" : "Built around"}</h4><ol class="lc-why">${item(res.used[0])}</ol>
        ${more.length ? `<details class="lc-more"><summary>${more.length} more interaction${more.length === 1 ? "" : "s"} in this list</summary><ol class="lc-why" start="2">${more.map(item).join("")}</ol></details>` : ""}
      </div>`;
    }
    // deep dive: a list for every detachment / formation / Army of Renown, best first
    const card = (r, i) => `<li class="card lc-card"><b>${esc(r.army)} · ${r.theme ? esc(r.theme.title) + " · " : ""}${r.ror ? esc(r.ror.name) + " · " : ""}${esc(r.scope)}</b> <span class="tag">fun ${r.fun}</span>
      ${r.theme ? `<span class="tag">${Math.round(100 * r.themeShare)}% theme</span>` : ""}<br><span class="note">${r.theme ? esc(r.theme.why) + " " : ""}${r.seed.kind === "theme" ? "" : `Built around ${esc(r.seed.title)}.`}${r.theme || r.own ? "" : " This one's own rules name no unit or narrow keyword, so the list comes from unit rules."} ${r.used.filter(it => it.kind !== "theme").length} interactions, ${r.total} points, units ${Math.round(100 * avgNiche(r))} uncommon on average.</span>
      ${stockNote(r)}<button type="button" class="lnk" data-lc-open="${i}">Open this list</button></li>`;
    const avgNiche = r => r.used.length ? r.used.reduce((a, it) => a + it.niche, 0) / r.used.length : 0;
    function gallery(title, lists, note) {
      st.gallery = lists;
      q("lc-gallery").innerHTML = `<h3>${esc(title)}</h3><p class="note">${esc(note)}</p>${lists.length ? `<ol class="lc-gal">${lists.map(card).join("")}</ol>` : ""}`;
      if (!lists.length && q("lc-own-only").checked) {
        st.res = st.opp = null; q("lc-out").replaceChildren(); q("lc-opp").replaceChildren();
        const stock = stockFor() || {}, game = ctx.game();
        const short = fieldable(st.rules,game).filter(u=>stock[u.name] && stock[u.name]<models(u,game))
          .map(u=>u.name+" ("+stock[u.name]+" of "+models(u,game)+")");
        q("lc-gallery").insertAdjacentHTML("beforeend", `<p>No list fits the models you saved and these settings. Check complete units and their required partners.${short.length?" Short of a full unit · "+esc(short.slice(0,6).join(", "))+".":""}</p>
          <button type="button" class="lnk" id="lc-widen">Search beyond my collection</button>`);
      }
    }
    const diveOpts = army => ({...restrictions(army), owned: stockFor(army), points: +q("lc-pts").value, friendly: q("lc-friendly").checked, rare: q("lc-rare").checked ? 1 : 0.15, seed: st.seedNo, renown: st.renown});
    async function dive() {
      if (!st.rules) return;
      const g = ctx.game(), army = q("lc-f").value, search = st.searchId;
      q("lc-st").textContent = "Deep dive: building a list for each " + (g === "aos" ? "battle formation and Army of Renown" : "detachment") + "…";
      await new Promise(r => setTimeout(r, 0));
      if (search !== st.searchId) return;
      const lists = deepDive(st.rules, g, {...diveOpts(), freq: st.freqData, interactions: st.its});
      lists.forEach(r => { r.army = army; r.rules = st.rules; });
      const all = scopesOf(st.rules, g).length;
      gallery(`Deep dive: ${army}`, lists, `${lists.length} lists from ${all} ${g === "aos" ? "battle formations and Armies of Renown" : "detachments"}: each is built around the best interactions its own rules allow, and lists with the same units are shown once. Best fun score first.`);
      q("lc-st").textContent = `Deep dive done: ${lists.length} lists.`;
      if (lists[0]) show(lists[0]);
    }
    async function themeAll() {
      if (!st.rules) return;
      const g = ctx.game(), army = q("lc-f").value, search = st.searchId;
      q("lc-st").textContent = "Thematic lists: building a list for each theme…";
      await new Promise(r => setTimeout(r, 0));
      if (search !== st.searchId) return;
      const lists = themeDive(st.rules, g, {...diveOpts(), freq: st.freqData, interactions: st.its, themes: st.themes});
      lists.forEach(r => { r.army = army; r.rules = st.rules; });
      gallery(`Thematic lists: ${army}`, lists, `${lists.length} lists from ${st.themes.length} themes in the rules data: Armies of Renown, sub-faction and order keywords, and named characters. A list is shown when theme units make up at least half its points; lists with the same units are shown once. Most on-theme first.`);
      q("lc-st").textContent = `Thematic lists done: ${lists.length} lists.`;
      if (lists[0]) show(lists[0]);
    }
    async function rorAll() {
      if (!st.rules) return;
      const g = ctx.game(), army = q("lc-f").value, search = st.searchId;
      q("lc-st").textContent = "Regiments of Renown: building a list with each one…";
      await new Promise(r => setTimeout(r, 0));
      if (search !== st.searchId) return;
      const lists = rorDive(st.rules, g, {...diveOpts(), freq: st.freqData, interactions: st.its});
      lists.forEach(r => { r.army = army; r.rules = st.rules; });
      gallery(`Regiments of Renown: ${army}`, lists, `${lists.length} lists, one for each Regiment of Renown the rules data lets ${army} take that fits in half the points. Best fun score first; the regiment's own rules don't add to the score.`);
      q("lc-st").textContent = `Regiments of Renown done: ${lists.length} lists.`;
      if (lists[0]) show(lists[0]);
    }
    async function diveAll() {
      const search = st.searchId;
      const g = ctx.game(), armies = ctx.armies(), lists = [];
      if (g === "aos") await renown();
      for (let i = 0; i < armies.length; i++) {
        if (ctx.game() !== g || search !== st.searchId) return;
        if (q("lc-own-only").checked && !collFor(g, armies[i])) continue;
        q("lc-st").textContent = `Every army: ${armies[i]} (${i + 1} of ${armies.length})…`;
        await new Promise(r => setTimeout(r, 0));
        const [rules, f] = await Promise.all([Promise.resolve(ctx.rulesFor(armies[i])).catch(() => null), freq(g)]);
        if (!rules) continue;
        const its = interactions(rules, g, {freq: f});
        const best = deepDive(rules, g, {...diveOpts(armies[i]), freq: f, interactions: its, tries: 2})[0];
        if (best) { best.army = armies[i]; best.rules = rules; lists.push(best); }
      }
      if (search !== st.searchId) return;
      lists.sort((a, b) => b.fun - a.fun);
      gallery("Deep dive: every army", lists, `The best list found for each of ${lists.length} armies, each from a deep dive through all its ${g === "aos" ? "battle formations and Armies of Renown" : "detachments"}. Best fun score first.`);
      q("lc-st").textContent = `Deep dive done: ${lists.length} ${lists.length === 1 ? "army" : "armies"}.`;
    }
    host.addEventListener("click", e => {
      const t = e.target.closest("button"); if (!t) return;
      if (["lc-dive", "lc-dive-all", "lc-themes", "lc-rors"].includes(t.id)) { st.searchId++; st.searchButton = t.id; }
      if (t.id === "lc-lock" || t.id === "lc-exclude" || t.dataset.lcRelease) {
        if (t.dataset.lcRelease) choices.delete(t.dataset.lcRelease);
        else if (q("lc-unit").value) choices.set(q("lc-unit").value, t.id === "lc-lock" ? "Lock" : "Exclude");
        resetResults(); renderChoices(); q("lc-st").textContent = "Build again to use these choices."; return;
      }
      if (t.id === "lc-widen") { q("lc-own-only").checked = false; resetResults(); q(st.searchButton).click(); return; }
      if (t.id === "lc-go") { run(null); }
      else if (t.id === "lc-dive") { st.seedNo += 1; dive(); }
      else if (t.id === "lc-dive-all") { st.seedNo += 1; diveAll(); }
      else if (t.id === "lc-themes") { st.seedNo += 1; themeAll(); }
      else if (t.id === "lc-rors") { st.seedNo += 1; rorAll(); }
      else if (t.id === "lc-save") { saveCurrent(); }
      else if (t.id === "lc-coll-save") { reviewColl(); }
      else if (t.id === "lc-coll-clear" && st.rules) { saveColl({}, collFor(ctx.game(), q("lc-f").value) || {}); }
      else if (t.id === "lc-vs" || t.id === "lc-vs-again") { st.seedNo += 1; opponent(); }
      else if (t.id === "lc-play" && st.res && st.opp && ctx.use) { (async () => { await ctx.use("a", st.res); await ctx.use("b", st.opp); })(); }
      else if (t.dataset.lcSavedOpen) { openSaved(+t.dataset.lcSavedOpen); host.querySelector("#lc-out").scrollIntoView?.({block: "start"}); }
      else if (t.dataset.lcSavedDel) removeSaved(+t.dataset.lcSavedDel);
      else if (t.dataset.lcOpen) { const r = st.gallery && st.gallery[+t.dataset.lcOpen]; if (r) { show(r); host.querySelector("#lc-out").scrollIntoView?.({block: "start"}); } }
      else if (t.id === "lc-again") { st.seedNo += 1; run(null); }
      else if (t.dataset.lcSeed) { st.seedNo += 1; run(t.dataset.lcSeed); host.querySelector("#lc-out").scrollIntoView?.({block: "start"}); }
      else if (t.id === "lc-copy") { const ta = q("lc-text"); ta.select(); (root.navigator && root.navigator.clipboard ? root.navigator.clipboard.writeText(ta.value) : Promise.reject()).then(() => { q("lc-st").textContent = "List copied."; }).catch(() => { q("lc-st").textContent = "Select the list text and copy it."; }); }
      else if ((t.id === "lc-use-a" || t.id === "lc-use-b") && st.res && ctx.use) { ctx.use(t.id.endsWith("a") ? "a" : "b", st.res); }
    });
    q("lc-f").addEventListener("change", load);
    q("lc-coll-text").addEventListener("input", discardReview);
    q("lc-own-only").addEventListener("change", resetResults);
    q("lc-kind").addEventListener("change", renderList);
    q("lc-mode").addEventListener("change", () => { q("lc-theme-l").hidden = q("lc-mode").value !== "theme"; });
    q("lc-friendly").addEventListener("change", renderList);
    return {refresh: fill, state: st};
  }

  const api = {VERSION, AOR, sources, interactions, build, deepDive, choose, themes, themeDive, loreKeywords, funScore, armiesOfRenown, scopesOf, listText, check40k, regimentsOfRenown, rorDive, gateKeywords, keywordMap, shareFn, FEELBAD, feelbad, cost, mount, parseCollection, collectionDiff, collectionText, COLL_KEY, rng};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHListCreator = api;
})(typeof window !== "undefined" ? window : globalThis);
