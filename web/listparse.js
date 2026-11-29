/* Army list reader. Handles the common export formats (GW app / NewRecruit / Listhammer / Sigdex):
 * "Name (90 Points)" or "Name90 points" unit lines, "• 20x Poxwalker" model lines, "◦ 2x Weapon" wargear,
 * "• Attached as: Leader/Bodyguard", "Attached unit N" groups, "• Enhancement(s): X", "• Warlord"/"• General",
 * "• Reinforced", and simple hand-written lists ("10 Boyz", "Warboss leading Boyz", "Plasmancer, enhancement – X").
 * Returns {found:[{unit,line,models,wargear,enh,warlord,role,group,leads,dup}], missed, dets, disposition, faction}.
 * Exposed as window.ListParse (and module.exports for tests). */
(function (root) {
  "use strict";
  const norm = s => String(s || "").toLowerCase().replace(/[’`‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const sg = w => w.length > 3 ? w.replace(/ies$/, "y").replace(/(?<!s)s$/, "") : w;
  const STOP = new Set(["the", "of", "with", "on", "in", "and"]);
  const BULLET = /^\s*[•◦\-–*·▪]\s*/;
  const HEADER = /^(characters?|battleline|other datasheets|dedicated transports?|allied units?|attached units?|attached unit \d+|fortifications?|epic heroes|infantry|vehicles?|monsters?|units?|general's regiment|regiment \d+|auxiliary units?|faction terrain|manifestations?|spell lore|prayer lore|manifestation lore|battle tactic cards?|drops|wounds|strike force|incursion|onslaught|combat patrol|exported with|created with|app version|server version|data version|unit names link|points|total|army|detachments?|detachment points|force disposition|battle formation|general's handbook|app|data|grand alliance|roster|regiments of renown|orruk warclans|warscroll)\b/i;
  const PTS = /\s*[\(\[]?\s*\+?\s*(\d{1,2}[ ,]?\d{3}|\d{1,4})\s*(points|pts|pt|puntos|punkte)\s*\*?\s*[\)\]]?\s*\*?\s*$/i;

  function nameKey(n) { return norm(n).split(" ").filter(w => !STOP.has(w)).map(sg); }
  function buildIndex(rules) {
    const units = [...rules.units].sort((a, b) => b.name.length - a.name.length);
    const words = {};
    for (const u of units) for (const w of new Set(nameKey(u.name))) if (w.length >= 6) words[w] = (words[w] || 0) + 1;
    const models = units.map(u => ({u, names: [...new Set([u.name, ...(u.models || []).map(m => m.name)])].map(n => nameKey(n).join(" "))}));
    return {units, words, models};
  }
  function matchName(idx, raw) {
    const n = norm(raw); if (!n) return null;
    const key = nameKey(raw).join(" ");
    let u = idx.units.find(x => norm(x.name) === n) || idx.units.find(x => nameKey(x.name).join(" ") === key);
    if (u) return u;
    const lw = new Set(nameKey(raw));
    u = idx.units.find(x => { const nw = nameKey(x.name); return nw.length && nw.every(w => lw.has(w)); });
    if (u) return u;
    u = idx.units.find(x => (" " + n + " ").includes(" " + norm(x.name) + " "));
    if (u) return u;
    return idx.units.find(x => nameKey(x.name).some(w => w.length >= 6 && idx.words[w] === 1 && lw.has(w))) || null;
  }
  function isModelOf(unit, name) {
    const k = nameKey(name).join(" ");
    const comp = (unit.composition || []).map(c => String(c).replace(/^\s*[\d\-–]+\s*/, "").replace(/\*.*$/, "").trim()).filter(Boolean);
    return [unit.name, ...(unit.models || []).map(m => m.name), ...comp].some(m => { const mk = nameKey(m).join(" "); return mk === k || mk.endsWith(" " + k) || k.endsWith(" " + mk) || (k.length > 3 && mk.startsWith(k)); });
  }
  function defaultModels(u, game, reinforced) {
    if (game === "aos") return (parseInt(u.stats && u.stats.UnitSize) || 1) * (reinforced ? 2 : 1);
    return (u.points && u.points[0] && +u.points[0].models) || 1;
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
  function parse(rules, text, game = "40k", opts = {}) {
    text = deGerman(text);
    const res = {found: [], missed: [], dets: [], disposition: null, faction: null};
    if (!rules || !String(text || "").trim()) return res;
    const idx = buildIndex(rules), dn = detNames(rules, game), dispo = opts.missions || [];
    const allyIdx = (opts.allies || []).filter(Boolean).map(r => ({faction: r.faction, idx: buildIndex(r)}));
    const fac = norm(rules.faction);
    let cur = null, group = 0, inGroup = false, seen = new Set(), prevBullet = false;
    const skip = new Set((opts.skipNames || []).map(norm));
    const lines = String(text).replace(/\r/g, "").split("\n");
    const finish = () => {
      if (!cur) return;
      if (!cur.models) cur.models = cur.count || defaultModels(cur.unit, game, cur.reinforced);
      delete cur.count; res.found.push(cur); cur = null;
    };
    for (let raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      // continuation of a wargear bullet ("• 1x Plasma gun" newline "1x Power fist")
      const cont = !BULLET.test(raw) && prevBullet && cur && /^\d+\s*x\s+/i.test(line);
      const isBullet = BULLET.test(raw) || cont;
      prevBullet = isBullet;
      const body = line.replace(BULLET, "").trim();
      if (!isBullet && (/^\+|:$/.test(body) || skip.has(norm(body)) || body.length > 140)) { if (!/:$/.test(body)) finish(); continue; }
      // ----- detachments / disposition / faction lines -----
      const dhits = dn.filter(d => norm(body).includes(norm(d)));
      const bodyNoPts = norm(body.replace(PTS, "").replace(/\d+$/, ""));
      if (!isBullet && dhits.length && (/detachment|points\)|,| and /i.test(body) || dhits.some(d => norm(d) === bodyNoPts))) { for (const d of dhits) if (!res.dets.includes(d)) res.dets.push(d); if (!/^\s*\d/.test(body)) continue; }
      if (!isBullet && dispo.some(m => norm(m) === norm(body))) { res.disposition = dispo.find(m => norm(m) === norm(body)); continue; }
      if (!isBullet && (norm(body) === fac || norm(body).startsWith(fac + " ") && !/\d/.test(body))) { res.faction = rules.faction; continue; }
      if (/^attached unit\b/i.test(body)) { finish(); group++; inGroup = true; continue; }
      if (!isBullet && HEADER.test(body)) { finish(); if (!/^attached/i.test(body)) inGroup = false; continue; }
      // ----- bullets belong to the current unit -----
      if (isBullet || /^◦/.test(line)) {
        if (!cur) continue;
        const b = body;
        let m;
        if ((m = b.match(/^attached as:\s*(leader|bodyguard|support)/i))) { cur.role = m[1].toLowerCase(); continue; }
        if (/^warlord$|^general$/i.test(b)) { cur.warlord = true; continue; }
        if (/^reinforced$/i.test(b)) { cur.reinforced = true; continue; }
        if ((m = b.match(/^enhancements?:\s*(.+)$/i))) { cur.enh = m[1].trim(); continue; }
        if ((m = b.match(/^(\d+)\s*x\s+(.+)$/i)) && !/^◦/.test(line) && isModelOf(cur.unit, m[2].split(":")[0])) { cur.count = (cur.count || 0) + +m[1]; if (/:\s*(.+)$/.test(m[2])) cur.wargear.push(m[2].split(":").slice(1).join(":").trim()); continue; }
        cur.wargear.push(b.replace(/^(\d+)\s*x\s+/i, "$1x "));
        continue;
      }
      // non-bullet wargear / enhancement lines under a unit ("1 Shuriken pistol", "4 with Agent firearm", "Enhancement: X")
      if (cur && !isBullet) {
        let m2;
        if ((m2 = body.match(/^enhancements?:\s*(.+?)(\s*\(\+?\d+\s*pts?\))?$/i))) { cur.enh = m2[1].trim(); continue; }
        if (/^\d+\s+with\s+/i.test(body)) { cur.wargear.push(body); continue; }
        if ((m2 = body.match(/^(\d+)\s+(.+)$/)) && !matchName(idx, m2[2]) && (cur.unit.weapons || []).some(w => norm(m2[2]).includes(norm(w.name).split(" ")[0]))) { cur.wargear.push(m2[1] + "x " + m2[2]); continue; }
      }
      // ----- a unit line -----
      let name = body.replace(/^[A-Z]{1,4}\d*\s*:\s*/, ""), count = null, enh = null, leads = null, extraGear = null;
      const wm = name.match(/^(.+?\d+\s*(?:points|pts))\s*[-–:]\s*(.+)$/i); if (wm) { name = wm[1]; extraGear = wm[2]; }
      let pm = name.match(PTS); const pts = pm ? +pm[1].replace(/[ ,]/g, "") : null; if (pm) name = name.slice(0, pm.index).trim();
      if (pts && pts >= 500) { finish(); continue; } // army title / total line
      let ptsAos = null;
      if (!pm && game === "aos") { const am = name.match(/^(.*?[a-z)])(\d{2,3})$/i); if (am && matchName(idx, am[1])) { name = am[1]; ptsAos = +am[2]; } }
      let cm = name.match(/^(\d{1,2})\s*x?\s+(.+)$/i) || name.match(/^(.+?)\s+x\s?(\d{1,2})$/i);
      if (cm) { if (/^\d/.test(cm[1])) { count = +cm[1]; name = cm[2]; } else { name = cm[1]; count = +cm[2]; } }
      let em = name.match(/^(.+?)[,(]\s*(?:with\s+)?enhancement[s]?\s*[:–\-]?\s*(.+?)\)?$/i); if (em) { name = em[1].trim(); enh = em[2].trim(); }
      let lm = name.match(/^(.+?)\s+(?:leading|attached to|joins|joined to|\+ leads?)\s+(.+)$/i); if (lm) { name = lm[1].trim(); leads = lm[2].trim(); }
      name = name.replace(/\s*\[[^\]]*\]\s*$/, "").replace(/\s*\(\d+\)\s*$/, "").trim();
      let u = matchName(idx, name), ally = null;
      if (!u) for (const a of allyIdx) { u = matchName(a.idx, name); if (u && norm(u.name).length >= Math.min(6, norm(name).length)) { ally = a.faction; break; } u = null; }
      if (!u) { finish(); if (line.length > 2 && /[a-z]/i.test(line) && !/^https?:/i.test(line)) res.missed.push(line); continue; }
      finish();
      const dup = seen.has(u.name); seen.add(u.name);
      cur = {unit: u, line, models: null, count, wargear: extraGear ? extraGear.split(/,\s*/) : [], enh, warlord: false, role: null, group: inGroup ? group : null, leads, pts: pts || ptsAos, dup, ally};
    }
    finish();
    // simple "X leading Y" syntax: put both in a new group
    for (const e of res.found) if (e.leads && e.group == null) {
      const t = res.found.find(o => o !== e && o.group == null && (norm(o.unit.name) === norm(e.leads) || (o.line && norm(o.line).includes(norm(e.leads)))));
      if (t) { group++; e.group = t.group = group; e.role = "leader"; t.role = "bodyguard"; }
    }
    // in attached groups without explicit roles, the unit that is not a CHARACTER is the bodyguard
    const byG = {};
    res.found.forEach(e => { if (e.group != null) (byG[e.group] ||= []).push(e); });
    for (const g of Object.values(byG)) {
      if (g.some(e => e.role === "bodyguard")) continue;
      const bg = g.find(e => !(e.unit.keywords || []).some(k => /^character$/i.test(k)));
      g.forEach(e => e.role = e === bg ? "bodyguard" : (e.role || "leader"));
    }
    return res;
  }
  // canonical one-line-per-unit text for prompts
  function summary(res) {
    const byG = {}, solo = [];
    res.found.forEach(e => e.group != null ? (byG[e.group] ||= []).push(e) : solo.push(e));
    const one = e => `${e.models > 1 ? e.models + "x " : ""}${e.unit.name}${e.warlord ? " (Warlord)" : ""}${e.enh ? " [Enhancement: " + e.enh + "]" : ""}${e.wargear.length ? " — " + e.wargear.slice(0, 8).join(", ") : ""}`;
    return [
      ...Object.values(byG).map(g => "Attached unit: " + g.filter(e => e.role !== "bodyguard").map(one).join(" + ") + " leading " + g.filter(e => e.role === "bodyguard").map(one).join(" + ")),
      ...solo.map(one)
    ].join("\n");
  }
  const api = {parse, summary, norm};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ListParse = api;
})(typeof window !== "undefined" ? window : globalThis);
