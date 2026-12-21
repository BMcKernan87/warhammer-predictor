/* Army of Renown roster checks (AoS). The rules data has each Army of Renown's battle traits, enhancements and
 * lores but not which units it allows. web/aos_renown.json is our own summary of those allowances, read from the
 * Wahapedia faction pages' "roster options" boxes on 2026-12-21 (no rules text kept): per faction id, per Army of
 * Renown name,
 *   allow:     rules a unit must match, any one of them:
 *                {unit: "Name", max?}               that warscroll
 *                {kw: ["A","B"], not?: ["C"], max?} every keyword in kw and none in not
 *                ...per: "KW+KW" or ["Name", ...]  at most one such unit for each unit in the list that matches per
 *                ...faction: "OM"                   a unit from another faction's file: the page can't field it
 *   must:      units the army must include;  general: the unit that must be the general;
 *   generalIf: the unit that must be the general if it is included;  warmaster: units that gain WARMASTER;
 *   oneOf:     groups of which at most 1 unit may be included;  mustOne: groups of which 1 must be;
 *   apart:     pairs that can't be in the same regiment;  exclude: units it can't include;
 *   noRoR / noTerrain / noManifest: no Regiments of Renown, faction terrain, manifestations;
 *   notes:     extra regiment options or general choices, in our words, shown but not checked.
 */
(function (root) {
  "use strict";
  const VERSION = "aos-renown.v1";
  const up = s => String(s || "").toUpperCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const kws = u => (u && u.keywords || []).map(up);
  const has = (u, k) => kws(u).includes(up(k));
  const same = (a, b) => up(a) === up(b);

  function rosterFor(data, faction, aor) {
    if (!data || !data.armies || !aor) return null;
    const find = A => A && Object.keys(A).find(n => same(n, aor) || same(n.replace(/^The /, ""), String(aor).replace(/^The /, "")));
    // a combined army (Orruk Warclans) has no faction id of its own: an Army of Renown with that name in any faction
    // file is the same one (Big Waaagh!, Legions of Nagash and The Duardin Ascendant appear in several, identically)
    const f = find(data.armies[faction]) ? faction : Object.keys(data.armies).find(x => find(data.armies[x]));
    if (!f) return null;
    const k = find(data.armies[f]);
    return Object.assign({name: k, faction: f}, data.armies[f][k]);
  }
  // which allow rules a unit matches (rules for other factions' units never match this faction's warscrolls by name)
  function matchRule(r, u) {
    if (r.unit) return same(r.unit, u.name);
    if (r.kw) return r.kw.every(k => has(u, k)) && !(r.not || []).some(k => has(u, k));
    return false;
  }
  const perMatch = (per, u) => Array.isArray(per) ? per.some(n => same(n, u.name)) : String(per).split("+").every(k => has(u, k));
  const rulesFor = (R, u) => (R.allow || []).filter(r => matchRule(r, u));
  const allowed = (R, u) => !!R && !(R.exclude || []).some(n => same(n, u.name)) && rulesFor(R, u).length > 0;

  // assign each unit of a list to an allow rule with room left, so max and per limits can be counted
  function assign(R, units) {
    const used = new Map(), left = [];
    const room = r => {
      const n = used.get(r) || 0;
      if (r.max != null && n >= r.max) return false;
      if (r.per != null && n >= units.filter(x => perMatch(r.per, x)).length) return false;
      return true;
    };
    // units with fewer options first, so an open rule ("Any X") doesn't take a unit a narrow rule needed
    const order = units.map((u, i) => ({u, i, rs: rulesFor(R, u)})).sort((a, b) => a.rs.length - b.rs.length);
    for (const x of order) {
      // prefer an unlimited rule, then the one with most room
      const r = x.rs.filter(room).sort((a, b) => (a.max == null && a.per == null ? -1 : 0) - (b.max == null && b.per == null ? -1 : 0))[0];
      if (r) used.set(r, (used.get(r) || 0) + 1); else left.push(x.u);
    }
    return {ok: !left.length, left};
  }
  // can u be added to a list that already holds units (unit objects), under this roster?
  function canTake(R, units, u) {
    if (!R) return true;
    if (!allowed(R, u)) return false;
    for (const g of R.oneOf || []) if (g.some(n => same(n, u.name)) && units.some(x => g.some(n => same(n, x.name)))) return false;
    return assign(R, [...units, u]).ok;
  }

  // check a parsed AoS list (listparse found entries: {unit, warlord, regiment}) against the roster
  function check(R, found) {
    const issues = [], notes = [];
    if (!R) return {issues, notes};
    const list = (found || []).filter(e => e && e.unit), units = list.map(e => e.unit), name = R.name;
    for (const e of list) {
      const u = e.unit;
      if (R.noRoR && e.regiment === "ror") { issues.push(`${name} can't include Regiments of Renown (${u.name}).`); continue; }
      if (R.noTerrain && (has(u, "FACTION TERRAIN") || /faction terrain/i.test(u.role || ""))) { issues.push(`${name} can't include faction terrain (${u.name}).`); continue; }
      if (has(u, "MANIFESTATION") || /manifestation|endless spell/i.test(u.role || "") || has(u, "FACTION TERRAIN") || /faction terrain/i.test(u.role || "") || e.regiment === "ror") continue;
      if ((R.exclude || []).some(n => same(n, u.name))) issues.push(`${name} can't include ${u.name}.`);
      else if (!rulesFor(R, u).length) issues.push(`${u.name} is not in ${name}'s roster options.`);
    }
    const field = units.filter(u => allowed(R, u));
    const A = assign(R, field);
    for (const u of [...new Set(A.left.map(u => u.name))]) {
      const r = rulesFor(R, field.find(x => x.name === u))[0];
      issues.push(r && r.per ? `${name} allows ${u} only alongside the units it goes with (one each); the list has too many.` : `${name} allows at most ${r && r.max} ${u}; the list has more.`);
    }
    for (const n of R.must || []) if (!units.some(u => same(u.name, n))) issues.push(`${name} must include ${n}.`);
    for (const g of R.mustOne || []) if (!units.some(u => g.some(n => same(n, u.name)))) issues.push(`${name} must include one of: ${g.join(", ")}.`);
    for (const g of R.oneOf || []) if (units.filter(u => g.some(n => same(n, u.name))).length > 1) issues.push(`${name} allows only one of: ${g.join(", ")}.`);
    const gen = list.find(e => e.warlord);
    const needGen = R.general || (R.generalIf && units.some(u => same(u.name, R.generalIf)) ? R.generalIf : null);
    if (needGen && gen && !same(gen.unit.name, needGen)) issues.push(`In ${name}, ${needGen} must be your general.`);
    if (R.warmaster && R.warmaster.length && gen && !needGen) {
      const wm = list.find(e => R.warmaster.some(n => same(n, e.unit.name)));
      if (wm && !R.warmaster.some(n => same(n, gen.unit.name))) issues.push(`In ${name}, ${wm.unit.name} gains WARMASTER, so it must be your general.`);
    }
    for (const [a, b] of R.apart || []) for (const e of list) if (same(e.unit.name, a) && typeof e.regiment === "number" && list.some(x => same(x.unit.name, b) && x.regiment === e.regiment)) issues.push(`In ${name}, ${a} and ${b} can't be in the same regiment.`);
    const other = (R.allow || []).filter(r => r.faction);
    if (other.length) notes.push(`${name} can also take units from another army's warscrolls (${other.map(r => r.unit || r.kw.join(" ")).join(", ")}); the page doesn't field them here.`);
    for (const n of R.notes || []) notes.push(`${name}: ${n}`);
    return {issues, notes};
  }
  // the general rule "a WARMASTER must be your general" gives way when the Army of Renown names the general or
  // gives it WARMASTER: with more than one WARMASTER, any one of them can be the general
  function waive(R, issues, found) {
    if (!R) return issues;
    const gen = (found || []).find(e => e && e.warlord), names = [R.general, R.generalIf, ...(R.warmaster || [])].filter(Boolean);
    if (!gen || !names.some(n => same(n, gen.unit.name))) return issues;
    return issues.filter(x => !/is a WARMASTER, so it must be your general\.$/.test(x));
  }
  // "Army of Renown - X" (the creator's and the official app's header) in a list's text
  const aorInText = t => { const m = String(t || "").match(/^\s*Army of Renown\s*[-–:]\s*(.+?)\s*$/im); return m ? m[1] : null; };

  const api = {VERSION, rosterFor, allowed, canTake, assign, check, waive, aorInText, matchRule};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHRenown = api;
})(typeof window !== "undefined" ? window : globalThis);
