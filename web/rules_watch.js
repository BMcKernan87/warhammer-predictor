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
  function hash(u) {
    const text = JSON.stringify([u.models, u.weapons, u.abilities, u.points, u.keywords, u.composition, u.options]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16);
  }
  const unitName = line => String(line || "").replace(/^[•\-\s]*\d+\s*[x×]?\s+/i, "").replace(/^[•\-\s]+/, "").replace(/\s*[\[(].*$/, "").trim();
  // Datasheets named in your saved army lists, matched by exact name.
  function namesIn(texts, data) {
    const byName = new Map((data?.units || []).map(u => [norm(u.name), u.name]));
    const out = new Set();
    for (const t of texts) for (const line of String(t || "").split("\n")) {
      const n = byName.get(norm(unitName(line)));
      if (n) out.add(n);
    }
    return [...out].sort();
  }
  function snapshot(data, names, sha, date) {
    const units = {};
    for (const u of data?.units || []) if (names.includes(u.name)) units[u.name] = hash(u);
    return {sha: sha || "", date: date || "", units};
  }
  // changed: fingerprint differs; removed: no longer in the export.
  function diff(old, data, names) {
    const now = snapshot(data, names);
    const changed = [], removed = [];
    for (const [n, h] of Object.entries(old?.units || {})) {
      if (!(n in now.units)) removed.push(n);
      else if (now.units[n] !== h) changed.push(n);
    }
    return {changed, removed};
  }
  // Saved items that mention any of the units.
  function affected(units, {armies = [], playbooks = [], experiments = [], notes = {}} = {}) {
    const hit = text => units.filter(u => norm(text).includes(norm(u)));
    const out = [];
    for (const a of armies) { const v = a.versions?.at(-1); const h = hit(v?.text); if (h.length) out.push({kind: "Army", label: (a.name || a.faction) + " v" + v.v, units: h}); }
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
