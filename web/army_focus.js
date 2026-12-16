/* Army focus (R1a, 2026-12-16): which of your saved armies Pip is training,
 * the skills to emphasise for it, and what changed between roster versions.
 * Emphasis defaults are Pip's coaching judgment for each army's play style,
 * not a finding about your play, and you can change them. Exposes WHArmyFocus. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
  // Skills each system's practice and curriculum use (web/curriculum.js).
  const SKILLS = {
    "40k": ["Scoring", "Endgame", "Roles", "Measuring", "Reserves", "Denial", "Battle-shock", "Delivery", "Timing", "Counterplay", "Precision", "Resources"],
    aos: ["Scoring", "Roles", "Measuring", "Deployment", "Trading", "Priority", "Delivery", "Damage", "Magic", "Banish", "Movement", "Commands", "Timing"]
  };
  const DEFAULTS = {
    necrons: {game: "40k", faction: "Necrons", skills: ["Scoring", "Roles", "Resources", "Delivery"],
      why: "Durable holders, trading pieces, objective retention and when to commit the Nightbringer."},
    orks: {game: "40k", faction: "Orks", skills: ["Counterplay", "Delivery", "Timing", "Roles"],
      why: "Staging, pressure, screening and when to commit."},
    orruks: {game: "aos", faction: "Orruk Warclans", skills: ["Movement", "Priority", "Trading", "Deployment"],
      why: "Movement, choosing engagements and priority decisions."},
    soulblight: {game: "aos", faction: "Soulblight Gravelords", skills: ["Roles", "Trading", "Deployment", "Priority"],
      why: "Recursion, screening and when to commit the Blood Knights."}
  };
  function key(game, faction) {
    const f = norm(faction);
    return Object.keys(DEFAULTS).find(k => DEFAULTS[k].game === game && norm(DEFAULTS[k].faction) === f) || null;
  }
  // Emphasis for one saved army: your own choice when set, otherwise the default.
  function emphasis(army, profile) {
    if (!army) return {skills: [], own: false, why: ""};
    const own = profile?.emphasis?.[army.id];
    const k = key(army.game, army.faction), d = k ? DEFAULTS[k] : null;
    const allowed = new Set(SKILLS[army.game] || []);
    if (Array.isArray(own)) return {skills: own.filter(s => allowed.has(s)), own: true, why: d?.why || ""};
    return {skills: d ? d.skills.slice() : [], own: false, why: d?.why || ""};
  }
  // Units added and removed between two versions, by line name (counts kept).
  function changes(army, from, to) {
    const vs = army?.versions || [];
    const b = to ? vs.find(v => v.v === to) : vs[vs.length - 1];
    const a = from ? vs.find(v => v.v === from) : vs[vs.indexOf(b) - 1];
    if (!a || !b) return null;
    const count = v => { const m = new Map(); for (const u of v.units || []) m.set(u.line, (m.get(u.line) || 0) + 1); return m; };
    const ca = count(a), cb = count(b), added = [], removed = [];
    for (const [line, n] of cb) for (let i = (ca.get(line) || 0); i < n; i++) added.push(line);
    for (const [line, n] of ca) for (let i = (cb.get(line) || 0); i < n; i++) removed.push(line);
    return {from: a.v, to: b.v, added, removed, detachments: a.detachments !== b.detachments ? {from: a.detachments, to: b.detachments} : null};
  }
  // Saved plans made for an older version of this army.
  function olderPlans(army, playbooks) {
    const latest = army?.versions?.[army.versions.length - 1]?.v;
    return (playbooks || []).filter(b => b.army?.id === army?.id && Number.isFinite(b.army.v) && b.army.v < latest);
  }
  const api = {SKILLS, DEFAULTS, key, emphasis, changes, olderPlans};
  if (node) module.exports = api;
  else root.WHArmyFocus = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
