/* Army list reader. Handles the common export formats (GW app / NewRecruit / Listhammer / Sigdex):
 * "Name (90 Points)" or "Name90 points" unit lines, "• 20x Poxwalker" model lines, "◦ 2x Weapon" wargear,
 * "• Attached as: Leader/Bodyguard", "Attached unit N" groups, "• Enhancement(s): X", "• Warlord"/"• General",
 * "• Reinforced", and simple hand-written lists ("10 Boyz", "Warboss leading Boyz", "Plasmancer, enhancement – X").
 * Returns {found:[{unit,line,at,models,wargear,enh,warlord,role,group,leads,dup,choose}], missed, missedAt:[{line,at,suggest}],
 * dets, disposition, faction}. `at` is the line's number in the text; `choose` lists the datasheets a short name could mean.
 * ambiguous holds the same choices with their original name and zero-based lineIndex for inline editing.
 * Exposed as window.ListParse (and module.exports for tests). */
(function (root) {
  "use strict";
  const norm = s => String(s || "").toLowerCase().replace(/[’`‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const sg = w => w.length > 3 ? w.replace(/ies$/, "y").replace(/(?<!s)s$/, "") : w;
  const STOP = new Set(["the", "of", "with", "on", "in", "and"]);
  const BULLET = /^\s*[•◦\-–*·▪]\s*/;
  const HEADER = /^(characters?|battleline|other datasheets|dedicated transports?|allied units?|attached units?|attached unit \d+|fortifications?|epic heroes|infantry|vehicles?|monsters?|units?|general's regiment|regiment \d+|auxiliary units?|regiments? of renown|faction terrain|manifestations?|spell lore|prayer lore|manifestation lore|battle tactic cards?|drops|wounds|strike force|incursion|onslaught|combat patrol|exported with|created with|app version|server version|data version|unit names link|points|total|army|detachments?|detachment points|force disposition|battle formation|general's handbook|app|data|grand alliance|roster|regiments of renown|orruk warclans|warscroll)\b/i;
  const PTS = /\s*[\(\[]?\s*\+?\s*(\d{1,2}[ ,]?\d{3}|\d{1,4})\s*(points|pts|pt|puntos|punkte)\s*\*?\s*[\)\]]?\s*\*?\s*$/i;

  function nameKey(n) { return norm(n).split(" ").filter(w => !STOP.has(w)).map(sg); }
  function buildIndex(rules) {
    const units = [...rules.units].sort((a, b) => b.name.length - a.name.length);
    const words = {};
    for (const u of units) for (const w of new Set(nameKey(u.name))) if (w.length >= 6) words[w] = (words[w] || 0) + 1;
    const models = units.map(u => ({u, names: [...new Set([u.name, ...(u.models || []).map(m => m.name)])].map(n => nameKey(n).join(" "))}));
    // A split datasheet uses the same short name for several loadouts.
    const variants = new Map();
    for (const unit of units) {
      const parts = unit.name.split(/\s+with\s+/i);
      if (parts.length < 2) continue;
      const key = nameKey(parts[0]).join(" ");
      if (!variants.has(key)) variants.set(key, []);
      if (!variants.get(key).some(v => v.name === unit.name)) variants.get(key).push(unit);
    }
    for (const choices of variants.values()) choices.sort((a,b) => a.name.localeCompare(b.name));
    return {units, words, models, variants};
  }
  function variantsOf(idx, raw) {
    return idx.variants.get(nameKey(raw).join(" ")) || [];
  }
  // the one variant the written gear points to, or null: gear that names a weapon (or the words after "with") of just one
  function variantByGear(vs, gear) {
    const own = v => [norm(v.name).split(" with ").slice(1).join(" with "), ...(v.weapons || []).map(w => norm(String(w.name).split(/\s+[–-]\s+|:\s+/)[0]))].filter(Boolean).map(x => nameKey(x).join(" "));
    const has = new Map(vs.map(v => [v, own(v)])), lines = gear.map(g => " " + nameKey(String(g).replace(/^\d+\s*x?\s+/i, "")).join(" ") + " ");
    const hit = vs.filter(v => has.get(v).some(w => !vs.some(o => o !== v && has.get(o).includes(w)) && lines.some(l => l.includes(" " + w + " "))));
    return hit.length === 1 ? hit[0] : null;
  }
  // Which variant is unknown: keep what they share, give no weapons, so nothing exact is worked out from a guess.
  function undecided(vs) {
    const same = f => vs.every(v => JSON.stringify(f(v)) === JSON.stringify(f(vs[0])));
    return {...vs[0], name: vs[0].name.split(/ with /i)[0], weapons: [], loadout: "", options: [], points: same(v => v.points) ? vs[0].points : [], variants: vs.map(v => v.name)};
  }
  // edit distance with neighbouring swaps, stopped early above `max`
  function distance(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p1 = Array.from({length: b.length + 1}, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const row = [i];
      for (let j = 1; j <= b.length; j++) {
        row[j] = Math.min(p1[j] + 1, row[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], p2[j - 2] + 1);
      }
      p2 = p1; p1 = row;
    }
    return p1[b.length];
  }
  // the unit a misspelt name most likely means, only when one datasheet is clearly closest
  function suggest(idx, raw) {
    const n = norm(String(raw).replace(PTS, "").replace(/^\d{1,2}\s*x?\s+/i, "").replace(/(\s*\([^()]*\))+\s*$/, "")); if (n.length < 4) return null;
    const max = Math.max(1, Math.min(3, Math.floor(n.length / 5))), hits = new Map();
    for (const u of idx.units) { const d = distance(n, norm(u.name), max); if (d <= max && (!hits.has(u.name) || d < hits.get(u.name))) hits.set(u.name, d); }
    const best = [...hits].sort((a, b) => a[1] - b[1]);
    return best.length && (best.length === 1 || best[0][1] < best[1][1]) ? best[0][0] : null;
  }
  // info.loose is set when the name was read only by one distinctive word (M1, 2026-12-19): the caller reports it.
  function matchName(idx, raw, info) {
    const n = norm(raw); if (!n) return null;
    const key = nameKey(raw).join(" ");
    let u = idx.units.find(x => norm(x.name) === n) || idx.units.find(x => nameKey(x.name).join(" ") === key);
    if (u) return u;
    const variants = variantsOf(idx, raw);
    if (variants.length === 1) return variants[0];
    if (variants.length) {
      if (info) info.variants = variants;
      return null;
    }
    const lw = new Set(nameKey(raw));
    u = idx.units.find(x => { const nw = nameKey(x.name); return nw.length && nw.every(w => lw.has(w)); });
    if (u) return u;
    u = idx.units.find(x => (" " + n + " ").includes(" " + norm(x.name) + " "));
    if (u) return u;
    u = idx.units.find(x => nameKey(x.name).some(w => w.length >= 6 && idx.words[w] === 1 && lw.has(w))) || null;
    if (u && info) info.loose = true;
    return u;
  }
  // a strict datasheet match, after dropping a model count and trailing brackets ("1x Stompa (Warlord)")
  const COUNT_PREFIX = /^(\d{1,2})(?:\s+x\s+|x\s*|\s+)/i;
  function exactUnit(idx, raw) {
    const nm = String(raw).replace(COUNT_PREFIX, "").replace(/(\s*\([^()]*\))+\s*$/, "").trim(), n = norm(nm), key = nameKey(nm).join(" ");
    return !!n && (idx.variants.has(key) || idx.units.some(x => norm(x.name) === n || nameKey(x.name).join(" ") === key));
  }
  function splitProposal(text, catalogs) {
    // Only offer a split when both halves are independent datasheets. Test
    // the full title first, including pairs whose official name contains and.
    const known = row => catalogs.some(index => exactUnit(index, row.replace(PTS, "")));
    if (known(text)) return null;
    for (const join of text.matchAll(/\s+(?:and|&)\s+/ig)) {
      const left = text.slice(0, join.index), right = text.slice(join.index + join[0].length);
      // One price at the end covers both units, so neither row can keep it.
      if (known(left) && known(right)) return PTS.test(right) && !PTS.test(left) ? {rows: [left, right.replace(PTS, "")], priced: true} : {rows: [left, right]};
    }
    return null;
  }
  // Read loadouts on either side of the price. A long paragraph can mention
  // several units, so require a datasheet at the start before harvesting gear.
  function longRow(raw, catalogs) {
    const pm = raw.match(PTS), text = pm ? raw.slice(0, pm.index).trim() : raw;
    const prefix = text.match(/^(?:[A-Z]{1,4}\d*\s*:\s*)?(?:\d{1,2}\s*x?\s+)?/)[0];
    const rest = text.slice(prefix.length);
    for (const index of catalogs) for (const unit of index.units) {
      const end = unit.name.length, tail = rest.slice(end);
      if (!/^(?:\s|[,:;–—-])/.test(tail) || norm(rest.slice(0, end)) !== norm(unit.name)) continue;
      if (/^\s+(?:leading|attached to|supporting|joins|joined to)\b/i.test(tail)) return null;
      return {header: text.slice(0, prefix.length + end) + (pm?.[0] || ""),
        gear: tail.replace(/^[\s,:;–—-]*(?:with\s+)?/i, "").trim()};
    }
    return null;
  }
  function unparsedGear(unit, tokens) {
    const known = new Set([...(unit.weapons || []).map(w => w.name),
      ...(Array.isArray(unit.points) ? unit.points : []).filter(p => /^per /i.test(p.models)).map(p => p.models.slice(4))]
      .map(n => nameKey(n).join(" ")));
    return tokens.filter(t => !known.has(nameKey(t.replace(/^\d+\s*x?\s+/i, "")).join(" ")));
  }
  function isModelOf(unit, name) {
    const k = nameKey(name).join(" ");
    // A weapon suffix in the model name is still equipment when listed on its own.
    if ((unit.weapons || []).some(w => nameKey(w.name).join(" ") === k)) return false;
    const comp = (unit.composition || []).map(c => String(c).replace(/^\s*[\d\-–]+\s*/, "").replace(/\*.*$/, "").trim()).filter(Boolean);
    return [unit.name, ...(unit.models || []).map(m => m.name), ...comp].some(m => { const mk = nameKey(m).join(" "); return mk === k || mk.endsWith(" " + k) || k.endsWith(" " + mk) || (k.length > 3 && mk.startsWith(k)); });
  }
  function modelRow(unit, text) {
    const m = text.match(/^(\d+)\s*x\s+(.+)$/i);
    if (!m) return null;
    const [name, ...details] = m[2].split(":");
    const specialist = name.match(/^(.+?)\s+(?:with\s+|w\/\s*|armed with\s+)(.+)$/i) || name.match(/^(.+?)\s+\((.+)\)$/);
    const stem = specialist?.[1] || name;
    if (!isModelOf(unit, stem) && !(specialist && isModelOf(unit, name))) return null;
    const weapon = specialist && (unit.weapons || []).find(w => norm(w.name.split(/\s+[–-]\s+|:\s+/)[0]) === norm(specialist[2]));
    return {count: +m[1], detail: details.join(":").trim(), special: !!specialist, weapon: weapon && specialist[2].trim()};
  }
  // Some exports repeat the weapon named on the specialist as a sub-bullet.
  // Infer it only when missing from that model's own equipment block.
  function specialistWeapons(cur) {
    const added = [];
    cur.children.forEach((child, i) => {
      if (!child.weapon) return;
      const gear = cur.wargear.slice(child.gearStart, cur.children[i + 1]?.gearStart);
      const present = gear.some(g => norm(g.replace(/^\d+\s*x?\s+/i, "")) === norm(child.weapon));
      if (!present) added.push(`${child.count}x ${child.weapon}`);
    });
    cur.wargear.push(...added);
  }
  const alike = e => JSON.stringify([e.models, e.wargear, e.enh || null, e.pts ?? null, e.selectedTier ?? null, e.squad ?? null]);
  function defaultModels(u, game, reinforced) {
    if (game === "aos") return (parseInt(u.stats && u.stats.UnitSize) || 1) * (reinforced ? 2 : 1);
    // points rows read like "10 models"; fall back to the composition ("1 Kasrkin Sergeant", "9 Kasrkin Troopers")
    const p = u.points && u.points[0] && parseInt(u.points[0].models);
    if (p) return p;
    const c = (u.composition || []).map(x => parseInt(String(x).match(/^(\d+)(?:-\d+)?\s/) ? String(x) : "")).filter(n => n > 0);
    return c.length ? c.reduce((a, b) => a + b, 0) : 1;
  }
  function detNames(rules, game) {
    if (game === "aos") return [...new Set((rules.faction_rules || []).filter(x => x.kind === "Battle Formations").map(x => x.group))];
    return (rules.detachments || []).map(d => d.name);
  }

  // German app exports (Tabletop Herald, German app language) use translated labels; map them to the English ones.
  function deGerman(t) {
    return String(t || "")
      .replace(/Angeschlossene Einheiten/g, "Attached Units").replace(/Angeschlossene Einheit\s+(\d+)/g, "Attached unit $1")
      .replace(/Angeschlossen als:\s*Anführer[^\n]*/g, "Attached as: Leader").replace(/Angeschlossen als:\s*Leibwächter[^\n]*/g, "Attached as: Bodyguard")
      .replace(/Angeschlossen als:\s*Unterstützung[^\n]*/g, "Attached as: Support")
      .replace(/Verbesserung(en)?:/g, "Enhancement:").replace(/^(\s*[•◦]?\s*)Kriegsherr\s*$/gm, "$1Warlord").replace(/^(\s*[•◦]?\s*)Verstärkt\s*$/gm, "$1Reinforced")
      .replace(/Kontingentspunkte/g, "Detachment Points").replace(/(\d)\s*Punkte\b/g, "$1 Points").replace(/\((\d+)\.(\d{3}) Points\)/g, "($1$2 Points)")
      .replace(/^(Charaktermodelle|Charaktere)$/gm, "Characters").replace(/^Linientruppen$/gm, "Battleline").replace(/^Andere Datenblätter$/gm, "Other Datasheets")
      .replace(/^Angeschlossene Transportfahrzeuge$|^Transportfahrzeuge$|^Dedizierte Transportfahrzeuge$/gm, "Dedicated Transports").replace(/^Verbündete Einheiten$/gm, "Allied Units")
      .replace(/ und (?=[A-Z][^\n]*\(\d+ Detachment Points\))/g, " and ");
  }
  // a 40K enhancement this list names, matched loosely ("Combat Landers enhancement" names Combat Landers)
  function enh40k(rules, name) {
    const k = norm(String(name).replace(/\benhancements?\b/ig, ""));
    return k ? (rules.enhancements || []).find(z => norm(z.name) === k || (norm(z.name).length > 3 && k.includes(norm(z.name)))) || null : null;
  }
  // Enhancements that give other units Deep Strike, e.g. Combat Landers: "select up to three VOIDFARERS units from your army - those units gain the Deep Strike ability."
  const NUM = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6};
  function deepStrikeGrants(rules, found) {
    const out = [];
    for (const e of found) {
      const x = e.enh && enh40k(rules, e.enh); if (!x || out.some(g => g.source === x.name)) continue;
      const m = String(x.text || "").match(/select up to (\w+) ([A-Z][A-Z’' -]*[A-Z]) units? from your army\W+(?:those|that|each) units? gains? the deep strike ability/i);
      if (m) out.push({source: x.name, ability: "Deep Strike", keyword: m[2].trim(), max: NUM[m[1].toLowerCase()] || parseInt(m[1]) || null});
    }
    return out;
  }
  function parse(rules, text, game = "40k", opts = {}) {
    // Keep source line numbers intact. A translated label mustn't absorb the blank lines next to it.
    text = String(text || "").split("\n").map(deGerman).join("\n");
    const res = {game, found: [], missed: [], missedAt: [], loose: [], dets: [], disposition: null, faction: null};
    if (!rules || !String(text || "").trim()) return res;
    const idx = buildIndex(rules), dn = detNames(rules, game), dispo = opts.missions || [];
    const allyIdx = (opts.allies || []).filter(Boolean).map(r => ({faction: r.faction, idx: buildIndex(r)}));
    const catalogs = [idx, ...allyIdx.map(a => a.idx)];
    const fac = norm(rules.faction);
    let regiment = null, regCount = 0;
    // AoS enhancements (heroic traits, artefacts of power, monstrous traits), also an Army of Renown's own, by name
    const AOS_ENH = /^(Heroic Traits|Artefacts of Power|Monstrous Traits)$/;
    const aosEnh = game === "aos" ? new Map((rules.faction_rules || []).filter(x => AOS_ENH.test(x.kind) || AOS_ENH.test(x.group || "")).map(x => [norm(x.name), x.name])) : new Map();
    const addEnh = (u, name) => { const k = norm(String(name).replace(PTS, "").replace(/\s*\(\+?\d+\s*pts?\)\s*$/i, "")), n = aosEnh.get(k) || String(name).trim(); (u.enhs ||= []); if (!u.enhs.includes(n)) u.enhs.push(n); if (!u.enh) u.enh = n; };
    const ENH_LINE = /^(?:enhancements?|heroic traits?|artefacts?(?: of power)?|monstrous traits?)\s*[:–-]\s*(.+)$/i;
    let cur = null, group = 0, inGroup = false, seen = new Set(), prevBullet = false;
    const skip = new Set((opts.skipNames || []).map(norm));
    const lines = String(text).replace(/\r/g, "").split("\n");
    const unresolved = (line, name, lineIndex, variants) => {
      (res.ambiguous ||= []).push({line, name, lineIndex, choices: variants.map(u => u.name)});
    };
    const miss = (line, at, suggestion, problem) => {
      res.missed.push(line);
      res.missedAt.push({line, at, suggest:suggestion, ...(problem ? {problem} : {})});
      if (suggestion) (res.suggestions ||= []).push({line,suggestion});
    };
    const pendingUnits = new Set();
    const finish = () => {
      if (!cur) return;
      // "0x Veteran with xenophase blade" beside counted rows is an option nobody took. On its own it leaves no squad.
      if (cur.children?.some(c => c.count > 0)) cur.children = cur.children.filter(c => c.count > 0);
      const zero = cur.count === 0 ? cur : cur.children?.find(c => c.count === 0);
      if (zero) {
        miss(zero.line, zero.at, null, {kind: "zero", name: cur.unit.name});
        pendingUnits.add(cur.unit.name);
        cur = null;
        return;
      }
      if (cur.children?.length) {
        const n = cur.children.reduce((sum, row) => sum + row.count, 0);
        if (cur.count != null && cur.count !== n && !cur.looseRows && cur.headerChoice !== cur.count) {
          miss(cur.line, cur.at, null, {kind: "count", count: cur.count, childCount: n, children: cur.children});
          pendingUnits.add(cur.unit.name);
          cur = null;
          return;
        }
        // Some rows have no number ("Hearthkyn Warrior w/ rotary cannon") or a name the datasheet lacks ("9x Navis Armsman"), so the counted ones are not the whole squad.
        if (!cur.looseRows || n >= defaultModels(cur.unit, game, cur.reinforced)) cur.count ??= n;
        specialistWeapons(cur);
        delete cur.children;
      }
      // Price and attacks must both use the confirmed warscroll size. Leave the
      // entire row pending, including its pasted points, until the player picks.
      if (game === "aos" && cur.reinforced && cur.count != null && cur.count > 0) {
        const base = parseInt(cur.unit.stats?.UnitSize);
        if (base > 1 && cur.count !== 2 * base) {
          miss(cur.line, cur.at, null, {kind: "reinforcement", base, count: cur.count, markedAt: cur.markedAt, name: cur.unit.name});
          cur = null;
          return;
        }
      }
      if (cur.variants) {
        const chosen = variantByGear(cur.variants, cur.wargear);
        if (chosen) cur.unit = chosen;
        else {
          unresolved(cur.line, cur.unit.name, cur.at, cur.variants);
          cur.unit = undecided(cur.variants);
          cur.choose = cur.unit.variants;
        }
        delete cur.variants;
        cur.dup = seen.has(cur.unit.name);
        seen.add(cur.unit.name);
      }
      if (cur.count == null) cur.defaultedModels = true;
      cur.models = cur.count ?? defaultModels(cur.unit, game, cur.reinforced);
      delete cur.count; delete cur.lineCount; delete cur.looseRows; res.found.push(cur); cur = null;
    };
    const extraLeaders = [];
    const startsUnit = (cur, line) => {
      const row = line.replace(/(\d\s*(?:points|pts?)\b[\])]?)\s*[-–—:,;].*$/i, "$1"), nm = row.replace(PTS, "").replace(/^\d+\s*x\s+/i, "");
      if (!(exactUnit(idx, nm) || allyIdx.some(a=>exactUnit(a.idx,nm))) || (cur.unit.weapons || []).some(w => norm(w.name) === norm(nm))) return false;
      return PTS.test(row) || !isModelOf(cur.unit, nm) || !!cur.lineCount; // a price makes it a second squad, not more models
    };
    for (const [lineIndex,raw] of lines.entries()) {
      const line = raw.trim();
      if (!line) continue;
      // continuation of a wargear bullet ("• 1x Plasma gun" newline "1x Power fist"). An unindented line that names
      // another datasheet in full ("10x Boyz" under the Warboss's "• Warlord") starts that unit instead.
      const wrapped = !BULLET.test(raw) && prevBullet && cur && /^\d+\s*x\s+/i.test(line);
      const cont = wrapped && (/^\s/.test(raw) || !startsUnit(cur, line));
      const isBullet = BULLET.test(raw) || cont;
      prevBullet = isBullet;
      // curly apostrophes ("General’s Regiment") read as straight ones; the original line is kept for display
      let body = line.replace(BULLET, "").trim().replace(/[’‘`]/g, "'");
      const markers = {};
      body = body.replace(/\s*\[(tier|bodyguard tier|use header|squad|leads squad):\s*(\d+)\]/ig, (_, kind, n) => {
        markers[kind.toLowerCase()] = +n;
        return "";
      }).trim();
      // "Battle Formation: X" / "Detachment: X" / "Faction Terrain: X" (AoS and app exports)
      const pre = body.match(/^(battle formation|detachments?|faction terrain)\s*:\s*(.+)$/i);
      if (pre && !isBullet) { if (/terrain/i.test(pre[1])) body = pre[2].trim(); else { const d = dn.find(x => norm(x) === norm(pre[2].replace(PTS, ""))); if (d) { if (!res.dets.includes(d)) res.dets.push(d); (res.setupLines ||= []).push(line); continue; } } }
      const long = line.length > 140;
      let inlineGear = "";
      if (long) body = body.replace(/\s+/g, " ");
      if (!/^◦/.test(line) && /\s+(?:and|&)\s+/i.test(body) && !/\b(?:leading|joined to|joins|attached to|supporting)\b/i.test(body)) {
        const split = splitProposal(body, catalogs);
        if (split) {
          finish();
          miss(line, lineIndex, null, {kind: "split", ...split});
          continue;
        }
      }
      const pricedGear = body.match(/^(.+?\d{1,4}\s*(?:points|pts?)\b[\])]?)\s*[-–—:,;]\s*(\S.*)$/i)
        || (long && body.match(/^(.+?\d{1,4}\s*(?:points|pts?)\b[\])]?)\s+(\S.*)$/i));
      if (pricedGear) { body = pricedGear[1].trim(); inlineGear = pricedGear[2]; }
      else if (long && !/^◦/.test(line)) {
        const row = longRow(body, catalogs);
        if (row) { body = row.header; inlineGear = row.gear; }
      }
      if (!isBullet && (/^\+|:$/.test(body) || skip.has(norm(body)))) { if (!/:$/.test(body)) finish(); continue; }
      // ----- detachments / disposition / faction lines -----
      // old names that a codex renamed count as the detachment they became (rules.detAliases: old -> current)
      const dhits = [...new Set([...dn.filter(d => norm(body).includes(norm(d))),
        ...Object.entries(rules.detAliases || {}).filter(([o, n]) => dn.includes(n) && norm(body).includes(norm(o))).map(([, n]) => n)])];
      const bodyNoPts = norm(body.replace(PTS, "").replace(/\d+$/, ""));
      // a unit line whose name holds a detachment's ("Terminator Assault Squad" holds "Terminator Assault") stays a unit
      if (!isBullet && dhits.length && !(dhits.every(d => norm(d) !== bodyNoPts) && exactUnit(idx, body.replace(PTS, ""))) && (/detachment|points\)|,| and /i.test(body) || dhits.some(d => norm(d) === bodyNoPts))) { for (const d of dhits) if (!res.dets.includes(d)) res.dets.push(d); if (!/^\s*\d/.test(body)) { (res.setupLines ||= []).push(line); continue; } }
      const mission = !isBullet && dispo.find(m => norm(m) === norm(body.replace(/^(?:force disposition|mission)\s*:\s*/i, "")));
      if (mission) { res.disposition = mission; (res.setupLines ||= []).push(line); continue; }
      if (!isBullet && (norm(body) === fac || norm(body).startsWith(fac + " ") && !/\d/.test(body))) { res.faction = rules.faction; continue; }
      if (/^attached unit\b/i.test(body)) { finish(); group++; inGroup = true; continue; }
      // AoS regiments: "General's Regiment" / "Regiment 2", "Auxiliary Units", "Regiments of Renown"; anything else ends them
      if (!isBullet && game === "aos" && HEADER.test(body)) { regiment = /^(general's regiment|regiment \d+)/i.test(body) ? (regCount += 1) : /^auxiliary units?/i.test(body) ? "aux" : /^regiments? of renown/i.test(body) ? "ror" : null; }
      if (!isBullet && HEADER.test(body)) { finish(); if (!/^attached/i.test(body)) inGroup = false; continue; }
      // ----- bullets belong to the current unit -----
      // A priced, named squad can be a solid bullet even with an "Nx" count ("• 10x Boyz (85 points)").
      // Preserve model rows and wrapped gear. Hollow bullets never start units, nor does a weapon of the unit above with the same name.
      const bare = norm(body.replace(PTS, "").replace(/^\d+\s*x\s+/i, ""));
      const unitBullet = isBullet && !cont && !/^◦/.test(line) &&
        !/^(attached as|enhancements?|warlord|general|reinforced)\b/i.test(body) &&
        (!cur || !/^\d+\s*x\s+/i.test(body) || PTS.test(body) && !(cur.unit.weapons || []).some(w => norm(w.name) === bare)) &&
        catalogs.some(index => exactUnit(index, body.replace(PTS, "")));
      if ((isBullet || /^◦/.test(line)) && !unitBullet) {
        if (!cur) continue;
        const b = body;
        let m;
        if ((m = b.match(/^attached as:\s*(leader|bodyguard|support)/i))) { cur.role = m[1].toLowerCase(); continue; }
        if (/^warlord$|^general$/i.test(b)) { cur.warlord = true; continue; }
        if (/^reinforced$/i.test(b)) { cur.reinforced = true; cur.markedAt = lineIndex; continue; }
        if (game === "aos" && ((m = b.match(ENH_LINE)) || aosEnh.has(norm(b.replace(PTS, ""))))) { addEnh(cur, m ? m[1] : b); continue; }
        if ((m = b.match(/^enhancements?:\s*(.+)$/i))) { cur.enh = m[1].trim(); continue; }
        if (!/^◦/.test(line) && (m = modelRow(cur.unit, b))) {
          cur.lineCount = false;
          (cur.children ||= []).push({...m, at: lineIndex, line, gearStart: cur.wargear.length});
          if (m.detail) cur.wargear.push(m.detail);
          continue;
        }
        // a model row without a number, or a numbered row that is neither a model nor a weapon this datasheet names
        const item = norm(b.replace(/^\d+\s*x\s+/i, "").split(":")[0]);
        if (!/^◦/.test(line) && (/^\d+\s*x\s/i.test(b) ? !(cur.unit.weapons || []).some(w => norm(w.name.split(/\s+[–-]\s+/)[0]) === item) : modelRow(cur.unit, "1x " + b)?.special)) cur.looseRows = true;
        cur.wargear.push(b.replace(/^(\d+)\s*x\s+/i, "$1x "));
        continue;
      }
      // non-bullet wargear / enhancement lines under a unit ("1 Shuriken pistol", "4 with Agent firearm", "Enhancement: X")
      if (cur && !isBullet) {
        let m2;
        if (game === "aos" && ((m2 = body.match(ENH_LINE)) || aosEnh.has(norm(body.replace(PTS, ""))))) { addEnh(cur, m2 ? m2[1] : body); continue; }
        if ((m2 = body.match(/^enhancements?:\s*(.+?)(\s*\(\+?\d+\s*pts?\))?$/i))) { cur.enh = m2[1].trim(); continue; }
        if (/^\d+\s+with\s+/i.test(body)) { cur.wargear.push(body); continue; }
        if ((m2 = body.match(/^(\d+)\s+(.+)$/)) && !matchName(idx, m2[2]) && (cur.unit.weapons || []).some(w => norm(m2[2]).includes(norm(w.name).split(" ")[0]))) { cur.wargear.push(m2[1] + "x " + m2[2]); continue; }
      }
      // ----- a unit line -----
      let joinAs = null, name = body.replace(/^[A-Z]{1,4}\d*\s*:\s*/, ""), count = null, enh = null, leads = null, extraGear = inlineGear;
      let pm = name.match(PTS); const pts = pm ? +pm[1].replace(/[ ,]/g, "") : null; if (pm) name = name.slice(0, pm.index).trim();
      // A spend or format header can include a unit name. Do not infer a
      // heading from its price. Large unknown units need a visible correction.
      if (pm && (!name || norm(name) === fac || /\d[\d,]*\s*\/\s*$/.test(name) ||
          /\bcombined arms\s*[-–—:]\s*$/i.test(name) || (/\b(?:army|roster|list|total)\s*$/i.test(name) && !exactUnit(idx,name)))) {
        finish();
        continue;
      }
      // "Pyregheists (2000 points)" on the first line is a list named after a unit: no such unit costs that much.
      if (pts >= 1000 && pts % 500 === 0 && !cur && !res.found.length) {
        const u = matchName(idx, name), top = u && Math.max(0, ...[u.stats?.Cost, ...(Array.isArray(u.points) ? u.points : []).map(p => p.cost)].map(c => parseInt(c) || 0));
        if (u && top * 2 < pts) continue;
      }
      if (pts >= 500 && !exactUnit(idx, name) && !allyIdx.some(a => exactUnit(a.idx, name))) {
        // A close spelling takes precedence over title heuristics. Keep unknown high-cost rows visible.
        const suggestion = suggest(idx, name);
        if (suggestion) { finish(); miss(line,lineIndex,suggestion); continue; }
        // A whole army's points, or a "## Vehicle [610 pts]" subtotal, is a title. It is not a unit we failed to read.
        if (pts >= 950 || /^#+\s/.test(line) || (!cur && !res.found.length && /^my\s+/i.test(name))) { finish(); continue; }
      }
      let ptsAos = null;
      // AoS app lines give points in brackets with no unit: "Kragnos, the End of Empires (580)"
      if (!pm && game === "aos") { const bm = name.match(/^(.+?)\s*\((\d{1,4})\)\s*$/); if (bm && matchName(idx, bm[1])) { name = bm[1]; ptsAos = +bm[2]; } }
      if (!pm && ptsAos == null && game === "aos") { const am = name.match(/^(.*?[a-z)])(\d{2,3})$/i); if (am && matchName(idx, am[1])) { name = am[1]; ptsAos = +am[2]; } }
      const cm = name.match(COUNT_PREFIX), suffix = !cm && name.match(/^(.+?)\s+x\s?(\d{1,2})$/i);
      if (cm) { count = +cm[1]; name = name.slice(cm[0].length); }
      else if (suffix) { name = suffix[1]; count = +suffix[2]; }
      // "X (Enhancement: Y) leading 10 Z": split off what the character leads first, then its enhancement
      let lm = name.match(/^(.+?)\s+(?:leading|attached to|joins|joined to|\+ leads?)\s+(.+)$/i), support = false; if (lm) { name = lm[1].trim(); leads = lm[2].trim(); }
      // 40K: "leading 10x Sternguard Veteran Squad (Furious Assault enhancement)": the enhancement is the led unit's own
      let leadsEnh = null;
      if (leads && game === "40k") { const le = leads.match(/^(.+?)\s*\(([^()]+)\)\s*$/); if (le && enh40k(rules, le[2])) { leads = le[1].trim(); leadsEnh = enh40k(rules, le[2]).name; } }
      // "Hospitaller (supporting Sacresants)" / "Ancient supporting 10 Crusader Squad": a Support character in that unit
      if (!lm && (lm = name.match(/^(.+?)\s*[(,]?\s*supporting\s+([^)]+?)\)?\s*$/i))) { name = lm[1].trim(); leads = lm[2].trim().replace(/^\d{1,2}\s*x?\s+/i, ""); support = true; }
      // two characters leading one unit ("Overlord and Orikan leading 20 Necron Warriors"): the second one joins the same unit
      const fullU = leads ? matchName(idx, name.replace(/\s*\([^()]*\)\s*$/, "")) : null;
      if (leads && /\s(?:and|&|\+)\s/.test(name) && !(fullU && norm(fullU.name) === norm(name.replace(/\s*\([^()]*\)\s*$/, "")))) {
        // split on the last " and " outside brackets, so "Overlord (Enhancement: X) and Orikan" keeps the enhancement on the Overlord
        let depth = 0, cut = -1; for (let i = 0; i < name.length; i++) { const ch = name[i]; if (ch === "(" || ch === "[") depth++; else if (ch === ")" || ch === "]") depth--; else if (!depth && /^\s+(?:and|&|\+)\s+/.test(name.slice(i)) && /\s/.test(ch)) cut = i; }
        const parts = cut < 0 ? [name] : [name.slice(0, cut), name.slice(cut).replace(/^\s+(?:and|&|\+)\s+/, "")];
        if (parts.length === 2 && matchName(idx, parts[0].replace(/\s*\([^()]*\)\s*$/, "").trim()) && matchName(idx, parts[1].replace(/\s*\([^()]*\)\s*$/, "").trim())) {
          name = parts[0].trim(); extraLeaders.push({name: parts[1].trim(), leads: leads.replace(/^\d{1,2}\s*x?\s+/i, "")});
        }
      }
      let em = name.match(/^(.+?)[,(]\s*(?:with\s+)?enhancement[s]?\s*[:–\-]?\s*(.+?)\)?$/i); if (em) { name = em[1].trim(); enh = em[2].trim(); }
      let enhParen = false;
      name = name.replace(/\s*\[[^\]]*\]\s*$/, "").replace(/\s*\(\d+\)\s*$/, "").trim();
      let isGeneral = false, lineReinforced = false;
      // a warscroll whose own name ends in brackets ("Pusgoyle Blightlords (1 model)") keeps them
      const bracketName = idx.units.some(x => /\)\s*$/.test(x.name) && norm(x.name) === norm(name));
      for (let k = 0, pm2; !bracketName && k < 2 && (pm2 = name.match(/^(.+?)\s*\(([^()]+)\)\s*$/)) && (matchName(idx, pm2[1].trim()) || variantsOf(idx, pm2[1].trim()).length); k++) {
        if (/^(general|warlord)$/i.test(pm2[2].trim())) isGeneral = true;
        else if (game === "aos" && /^reinforced$/i.test(pm2[2].trim())) lineReinforced = true;
        // AoS: "(Headstompa)" names the role a HERO joins a regiment as; only a known enhancement name is an enhancement
        else if (game === "aos" && !aosEnh.has(norm(pm2[2])) && !joinAs) joinAs = pm2[2].trim();
        else if (!enh) { enh = pm2[2].trim(); enhParen = true; } else break;
        name = pm2[1].trim();
      }
      const how = {};
      if (long && !leads && !exactUnit(idx, name) && !allyIdx.some(a => exactUnit(a.idx, name))) {
        finish();
        // A long line with no price and no datasheet in it is a description, not a unit we failed to read.
        if (pts != null || catalogs.some(c => c.units.some(x => (" " + norm(body) + " ").includes(" " + norm(x.name) + " ")))) miss(line, lineIndex, suggest(idx, name));
        continue;
      }
      let u = matchName(idx, name, how), ally = null;
      if (!u && !how.variants) for (const a of allyIdx) { u = matchName(a.idx, name, how); if (how.variants) { ally = a.faction; break; } if (u && norm(u.name).length >= Math.min(6, norm(name).length)) { ally = a.faction; break; } u = null; }
      // Keep reading the following equipment lines. Only finish() can admit a variant to found.
      if (how.variants) u = {name, weapons: how.variants.flatMap(v => v.weapons || []), models: how.variants.flatMap(v => v.models || [])};
      // a Regiment of Renown is not one of the faction's own warscrolls: only an exact name counts there
      if (u && how.loose && regiment === "ror") u = null;
      if (!u) {
        finish();
        if (line.length > 2 && /[a-z]/i.test(line) && !/^https?:/i.test(line)) {
          miss(line,lineIndex,suggest(idx,name));
        }
        continue;
      }
      if (how.loose) res.loose.push({line, unit: u.name});
      // 40K: "Immolator (twin multi-melta)": a bare bracket on a non-CHARACTER that names no known enhancement is wargear
      if (game === "40k" && enhParen && enh && !(u.keywords || []).some(k => /^character$/i.test(k)) && !enh40k(rules, enh)) { extraGear = extraGear ? extraGear + ", " + enh : enh; enh = null; }
      finish();
      const dup = seen.has(u.name); if (!how.variants) seen.add(u.name);
      cur = {unit: u, line, at:lineIndex, models: null, count, wargear: extraGear ? extraGear.split(/,\s*/) : [], enh, warlord: isGeneral, ...(game === "aos" ? {regiment, ...(joinAs ? {joinAs} : {}), ...(lineReinforced ? {reinforced: true} : {}), ...(enh ? {enhs: [enh]} : {})} : {}), lineCount: count != null, role: null, group: inGroup ? group : null, leads, leadsEnh: leadsEnh || undefined, pts: pts ?? ptsAos, dup, ally, joinLead: support || undefined, support: support || undefined};
      if (long && extraGear) {
        const rest = unparsedGear(u, cur.wargear);
        if (rest.length) cur.remainder = rest.join(", ");
      }
      if (markers.tier != null) cur.selectedTier = markers.tier;
      if (markers["bodyguard tier"] != null) cur.bodyguardTier = markers["bodyguard tier"];
      if (markers["use header"]) cur.headerChoice = markers["use header"];
      if (markers.squad) cur.squad = markers.squad;
      if (markers["leads squad"]) cur.leadsSquad = markers["leads squad"];
      if (how.variants) cur.variants = how.variants;
      for (const x of extraLeaders.splice(0)) {
        let xe = null, xn = x.name; const xm = xn.match(/^(.+?)\s*\(([^()]+)\)\s*$/); if (xm) { xn = xm[1].trim(); xe = xm[2].replace(/^enhancements?\s*[:–\-]?\s*/i, "").trim(); }
        const xu = matchName(idx, xn); if (!xu) continue;
        finish(); seen.add(xu.name);
        cur = {unit: xu, line, at:lineIndex, models: null, count: null, wargear: [], enh: xe, warlord: false, lineCount: false, role: null, group: null, leads: x.leads, pts: null, dup: false, ally: null, joinLead: true};
      }
    }
    finish();
    // simple "X leading Y" syntax: put both in a new group
    // The bodyguard may be listed on its own line or only named inline ("Abaddon leading 5 Chosen").
    for (const e of [...res.found]) if (e.leads && e.group == null) {
      // The second character in "A and B leading ..." shares the first
      // character's choice, including while that choice is still pending.
      if (e.joinLead && !e.support) {
        const first = res.found.find(o => o.at === e.at && o.leads && !o.joinLead);
        if (first) {
          if (first.group != null) { e.group = first.group; e.role = "leader"; }
          continue;
        }
      }
      // "leading the 20 Boyz" points at a squad listed elsewhere by its size, wherever it stands in the list
      const the = e.leads.match(/^the\s+(\d{1,2})\s*x?\s+(.+)$/i);
      const lc = !the && e.leads.match(COUNT_PREFIX), lname = the ? the[2].trim() : lc ? e.leads.slice(lc[0].length).trim() : e.leads, lcount = lc ? +lc[1] : null;
      if (lcount === 0) {
        miss(e.line, e.at, null, {kind: "zero", name: lname});
        continue;
      }
      const info = {};
      let lu = matchName(idx, lname, info);
      if (info.variants) {
        lu = variantByGear(info.variants, e.wargear);
        if (!lu) {
          const listed = res.found.filter(o => info.variants.includes(o.unit) || o.choose && norm(o.unit.name) === norm(lname));
          if (!lcount && listed.length === 1) lu = listed[0].unit;
          else { unresolved(e.line, lname, e.at, info.variants); lu = undecided(info.variants); }
        }
      }
      // a model count after "leading" defines the bodyguard here; without one, it refers to a unit listed elsewhere
      const candidates = lcount != null ? [] : res.found.filter(o => o !== e && o.group == null && !o.leads &&
        (lu ? o.unit === lu : norm(o.unit.name) === norm(lname)));
      const pinned = e.leadsSquad || the;
      let options = e.leadsSquad ? candidates.filter(o => o.squad === e.leadsSquad) : the ? candidates.filter(o => o.models === +the[1]) : candidates;
      // Squads written the same way are interchangeable, so there is nothing to ask.
      if (!e.leadsSquad && options.length > 1 && new Set(options.map(alike)).size === 1) options = options.slice(0, 1);
      // A reference to a particular written row must never turn into an
      // invented inline squad when that row is deleted or becomes ambiguous.
      if (options.length > 1 || (pinned && options.length !== 1)) {
        e.leadChoices = candidates.map(o => ({at: o.at, models: o.models, name: o.unit.name}));
        continue;
      }
      let t = options[0];
      if (!t && lu && e.joinLead) { const g = res.found.find(o => o !== e && o.group != null && o.role === "bodyguard" && o.unit === lu); if (g) { e.group = g.group; e.role = e.support ? "support" : "leader"; continue; } }
      if (!t && lu && !lcount && pendingUnits.has(lu.name)) continue;
      if (!t && lu) {
        t = {unit: lu, line: e.leads, at:e.at, ...(lu.variants ? {choose:lu.variants} : {}), models: lcount ?? defaultModels(lu, game, false), defaultedModels: lcount == null, wargear: [], enh: null, warlord: false, role: null, group: null, leads: null, pts: null, dup: seen.has(lu.name), ally: null};
        t.inlineBodyguard = true;
        if (e.bodyguardTier != null) t.selectedTier = e.bodyguardTier;
        seen.add(lu.name); res.found.splice(res.found.indexOf(e) + 1, 0, t);
      }
      if (t) { group++; e.group = t.group = group; e.role = e.support ? "support" : "leader"; t.role = "bodyguard"; if (e.leadsEnh && !t.enh) t.enh = e.leadsEnh; }
      // wargear written under "X leading 10 Unit" that the character can't carry belongs to the unit
      if (t && e.wargear.length && t.wargear && !t.wargear.length) {
        const own = w => (e.unit.weapons || []).some(x => norm(x.name).includes(norm(String(w).replace(/^\d+\s*x?\s+/i, "")).split(" ")[0]) || norm(String(w).replace(/^\d+\s*x?\s+/i, "")).includes(norm(x.name).split(" ")[0]));
        const move = e.wargear.filter(w => !own(w)); if (move.length) { t.wargear = move; e.wargear = e.wargear.filter(w => own(w)); }
      }
    }
    // in attached groups without explicit roles, the unit that is not a CHARACTER is the bodyguard
    const byG = {};
    res.found.forEach(e => { if (e.group != null) (byG[e.group] ||= []).push(e); });
    for (const g of Object.values(byG)) {
      if (g.some(e => e.role === "bodyguard")) continue;
      const bg = g.find(e => !(e.unit.keywords || []).some(k => /^character$/i.test(k)));
      g.forEach(e => e.role = e === bg ? "bodyguard" : (e.role || "leader"));
    }
    if (game === "40k") {
      const counts = new Map();
      for (const e of res.found) {
        e.copyNumber = (counts.get(e.unit.name) || 0) + 1;
        counts.set(e.unit.name, e.copyNumber);
      }
      const gr = deepStrikeGrants(rules, res.found); if (gr.length) res.grants = gr;
    }
    return res;
  }
  // canonical one-line-per-unit text for prompts
  function summary(res) {
    const byG = {}, solo = [];
    res.found.forEach(e => e.group != null ? (byG[e.group] ||= []).push(e) : solo.push(e));
    const one = e => `${e.models > 1 ? e.models + "x " : ""}${e.unit.name}${e.warlord ? (res.game === "aos" ? " (General)" : " (Warlord)") : ""}${e.enh ? " [Enhancement: " + e.enh + "]" : ""}${e.wargear.length ? " — " + e.wargear.slice(0, 8).join(", ") : ""}`;
    return [
      ...Object.values(byG).map(g => "Attached unit: " + g.filter(e => e.role !== "bodyguard").map(one).join(" + ") + " leading " + g.filter(e => e.role === "bodyguard").map(one).join(" + ")),
      ...solo.map(one)
    ].join("\n");
  }
  // Datasheets_leader exports exact unit names, not keyword/substring matches.
  function canLead(leader,bodyguard){
    const name=norm(bodyguard?.name);
    return !!name&&(leader?.leads||[]).some(x=>norm(x)===name);
  }
  const api = {parse, summary, norm, canLead, suggest: (rules, raw) => suggest(buildIndex(rules), raw)};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ListParse = api;
})(typeof window !== "undefined" ? window : globalThis);
