/* Rules-change awareness (phase 2 R4, review item 12, WC-052). When a new rules
 * export is loaded, compare each unit in your saved armies with the fingerprint
 * kept when you last acknowledged the export, and list the saved armies,
 * playbooks, experiments and unit notes that mention a changed unit. A first
 * visit only records a baseline. Old results keep their own bundle date; this
 * module never rewrites them. Exposes WHRulesWatch. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const norm = s => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  // 32-bit FNV-1a over the rule-bearing fields of a datasheet.
  const ordered = x => JSON.stringify(x, (_,v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
  function hash(u, legacy = false) {
    const fields = [u.models, u.weapons, u.abilities, u.points, u.keywords, u.composition, u.options];
    const text = legacy ? JSON.stringify(fields) : ordered([...fields,u.stats]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  }
  const unitName = line => String(line || "").replace(/^[•\-\s]*\d+\s*[x×]?\s+/i, "").replace(/^[•\-\s]+/, "").replace(/\s*[\[(].*$/, "").trim();
  // Datasheets named in your saved army lists, matched by exact name.
  function namesIn(texts, data) {
    const byName = new Map((data?.units || []).map(u => [norm(u.name), u.name]));
    const out = new Set();
    const parser = node ? require("./listparse.js") : root.ListParse;
    for (const t of texts) {
      for (const row of parser?.parse(data, t, data.game || "40k")?.found || []) {
        if (!row.choose && byName.has(norm(row.unit?.name))) out.add(row.unit.name);
      }
    }
    // A removed leader may be absent from the new catalog. Keep the other half
    // of an explicit attachment independently addressable by exact name.
    for (const t of texts) for (const line of String(t || "").split(/\n|\s+leading\s+|\s+led by\s+/i)) {
      const n = byName.get(norm(unitName(line)));
      if (n) out.add(n);
    }
    return [...out].sort();
  }
  function snapshot(data, names, sha, date) {
    const units = {}, stats = {};
    for (const u of data?.units || []) if (names.includes(u.name)) {
      units[u.name] = hash(u);
      if (u.stats) stats[u.name] = JSON.parse(ordered(u.stats));
    }
    return {sha:sha || "",date:date || "",units,stats};
  }
  function diff(old, data, names) {
    const now = snapshot(data,names), changed = [], removed = [], details = [];
    for (const [n,h] of Object.entries(old?.units || {})) {
      if (!(n in now.units)) { removed.push(n); continue; }
      const same = old.stats ? now.units[n] === h : hash(data.units.find(u => u.name === n), true) === h;
      if (same) continue;
      changed.push(n);
      const before = old.stats?.[n] || {}, after = now.stats[n] || {};
      for (const key of new Set([...Object.keys(before),...Object.keys(after)])) {
        if (ordered(before[key]) !== ordered(after[key])) details.push({name:n,field:key,from:before[key],to:after[key]});
      }
    }
    return {changed,removed,...(details.length ? {details} : {})};
  }
  // Saved items that mention any of the units.
  function affected(units, {armies = [], playbooks = [], experiments = [], notes = {}, data = null} = {}) {
    const words = text => " " + norm(text).replace(/[^\p{L}\p{N}]+/gu," ") + " ";
    const hit = text => units.filter(u => words(text).includes(words(u)));
    const out = [];
    // Parse against the entire faction even if just one half of a group changed.
    const catalog = new Map((data?.units || []).map(u=>[u.name,u]));
    for (const name of units) if (!catalog.has(name)) catalog.set(name,{name});
    const roster = {...data,units:[...catalog.values()]};
    for (const a of armies) for (const v of a.versions || []) {
      const names = namesIn([v.text],{...roster,game:a.game,faction:a.faction}).filter(n=>units.includes(n));
      if (names.length) out.push({kind:"Army",label:(a.name || a.faction) + " v" + v.v,units:names,id:a.id,v:v.v});
    }
    for (const b of playbooks) { const h = hit(Object.values(b).filter(x => typeof x === "string").join(" ")); if (h.length) out.push({kind: "Playbook", label: "vs " + b.opponent, units: h}); }
    for (const x of experiments) { const h = hit([x.title, x.target, x.hypothesis, x.before, x.after].join(" ")); if (h.length) out.push({kind: "Experiment", label: x.title, units: h}); }
    for (const [k, n] of Object.entries(notes || {})) { const unit = k.split("|")[2]; const h = units.filter(u => norm(u) === unit); if (h.length && n.text) out.push({kind: "Unit note", label: h[0], units: h}); }
    return out;
  }
  // Items made with an older rules export than the one loaded now.
  function older(rows, date) { return date ? rows.filter(r => r?.bundle?.date && r.bundle.date !== date).length : 0; }
  const api = {hash, unitName, namesIn, snapshot, diff, affected, older};
  if (node) module.exports = api;
  else root.WHRulesWatch = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
