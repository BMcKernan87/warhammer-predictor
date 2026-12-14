/* Recorded-game replay state. Rebuild only the revealed prefix; never simulate
 * a missing position, move, casualty, objective award or legal action.
 * Snapshot/SVG separation follows warhammer-vtt's spectator (see GAME_MAP.md).
 * Coordinates are inches; legacy observations use an explicitly unscaled diagram. */
(function (root) {
  "use strict";
  const array = x => Array.isArray(x) ? x : [];
  const text = (x, n = 180) => typeof x === "string" ? x.trim().slice(0, n) : "";
  const side = x => x === "A" || x === "B" ? x : null;
  const id = x => typeof x === "string" && /^[a-zA-Z0-9_.:-]{1,64}$/.test(x) ? x : null;
  const regions = new Set(["a-deployment", "left", "centre", "right", "b-deployment"]);
  const region = x => regions.has(x) ? x : null;
  const statuses = new Set(["active", "reserve", "destroyed", "unknown"]);
  const owner = x => ["A", "B", "neutral", "unknown"].includes(x) ? x : "unknown";
  const name = x => text(x, 120).replace(/^\d+\s*x?\s+/i, "").replace(/\s*\([^)]*\)$/, "").replace(/\s*[x×]\s*\d+$/i, "").trim();
  const norm = x => name(x).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  const evidence = x => text(x, 400);
  const round = x => (typeof x === "number" || typeof x === "string") && String(x).trim() !== "" && Number.isInteger(Number(x)) ? Number(x) : null;

  // Deliberately narrow legacy bridge. "Toward centre", hypothetical/failed
  // actions, an attack at a marker and left/right without a viewpoint do not
  // establish a unit's location. The displayed quote remains an inference.
  function moved(e) {
    const s = text(e?.event, 400);
    if (/\b(fail(?:s|ed)?|cannot|can't|could|would|might|attempt(?:s|ed)?|tries|try|not|don't|doesn't|didn't)\b/i.test(s + " " + text(e?.result))) return false;
    return /^(?:move[sd]?|advance[sd]?|deploy(?:s|ed)?|arrive[sd]?|land(?:s|ed)?|charge[sd]?|pile[sd]? in|consolidate[sd]?|retreat[sd]?|fall[sd]? back|fell back|teleport[sd]?|reposition[sd]?)\b/i.test(s);
  }
  function legacyRegion(e) {
    if (!moved(e) || !side(e?.side)) return null;
    const s = text(e.event, 400);
    // A later action or a negation makes a free-text sentence too ambiguous.
    if (/\b(?:then|but|and|or|if|unless|before|after|toward[s]?|off|away|near|behind|within)\b/i.test(s)) return null;
    const m = /^(?:move[sd]?|advance[sd]?|deploy(?:s|ed)?|arrive[sd]?|land(?:s|ed)?|retreat[sd]?|fall[sd]? back|fell back|teleport[sd]?|reposition[sd]?)\s+(?:\d+(?:\.\d+)?\s*(?:inches?|["″])\s+)?(?:onto|on|at|in|into)\s+(?:the\s+)?(cent(?:re|er)(?: objective)?|(?:their own|own|enemy|opponent's) deployment zone)[.!]?$/i.exec(s);
    if (!m) return null;
    if (/^cent/i.test(m[1])) return "centre";
    const own = /^(their own|own)/i.test(m[1]);
    return (own ? e.side : e.side === "A" ? "B" : "A").toLowerCase() + "-deployment";
  }

  function frame(g = {}, list = [], index = 0) {
    const limit = Math.min(array(list).length - 1, 2000);
    const at = Math.max(0, Math.min(limit, Number.isInteger(index) ? index : 0));
    const current = list[at] || {round: 0, phase: "Deployment"};
    const warnings = [], warn = s => { if (warnings.length < 16 && !warnings.includes(s)) warnings.push(s); };
    const raw = g.spatial && typeof g.spatial === "object" ? g.spatial : null;
    const spatial = raw?.version === 1 ? raw : {};
    if (raw && raw.version !== 1) warn("This map format is not supported; the record is shown as a schematic.");
    const dimension = n => typeof n === "number" && Number.isFinite(n) && n >= 8 && n <= 240;
    const measured = dimension(spatial.width) && dimension(spatial.height) && !!evidence(spatial.evidence);
    if ((spatial.width != null || spatial.height != null) && !measured) warn("Board dimensions need valid numbers and source evidence. No scale has been assumed.");
    const valid = p => measured && Array.isArray(p) && p.length === 2 && p.every(n => typeof n === "number" && Number.isFinite(n)) && p[0] >= 0 && p[1] >= 0 && p[0] <= spatial.width && p[1] <= spatial.height;
    const units = [], objectives = [];
    const ids = new Map(), objectiveIds = new Map();
    let next = 1;
    const newId = () => { let k; do { k = "seen-" + next++; } while (ids.has(k)); return k; };
    function add(u, initial = true) {
      if (units.length >= 160) { warn("Only the first 160 unit entries are shown."); return null; }
      if (!side(u.side) || !text(u.name, 120)) return null;
      const k = id(u.id) || newId();
      if (ids.has(k)) { warn("Duplicate unit IDs were left unresolved."); return null; }
      const quote = evidence(u.evidence), pos = quote && valid(u.pos) ? [...u.pos] : null;
      const r = quote ? region(u.region) : null;
      if (u.pos != null && !pos) warn("Some positions lack evidence or valid coordinates and are shown as unknown.");
      const state = quote && statuses.has(u.status) ? u.status : "active";
      const v = {id: k, side: u.side, name: text(u.name, 120), pos: state === "active" ? pos : null,
        region: state === "active" ? r : null, status: state, evidence: quote,
        observedAt: pos || r ? 0 : null, locationKind: pos || r ? "recorded" : "unknown",
        note: initial ? "" : "First mentioned at this step; earlier position unknown."};
      units.push(v); ids.set(k, v); return v;
    }
    const spatialUnits = array(spatial.units).slice(0, 160);
    const counts = new Map();
    for (const u of spatialUnits) if (u && id(u.id)) counts.set(u.id, (counts.get(u.id) || 0) + 1);
    for (const u of spatialUnits) {
      if (!u || !id(u.id) || counts.get(u.id) !== 1) { warn("Invalid or duplicate unit IDs were left unresolved."); continue; }
      add(u);
    }
    // Each roster row remains a separate unit; two identical squad names are
    // never silently merged. Explicit metadata replaces matching occurrences.
    for (const s of ["A", "B"]) {
      const remaining = new Map();
      for (const u of units.filter(u => u.side === s)) remaining.set(norm(u.name), (remaining.get(norm(u.name)) || 0) + 1);
      for (const value of array(g.armies?.[s]?.list).slice(0, 160)) {
        const n = name(value); if (!n) continue;
        if (remaining.get(norm(n))) { remaining.set(norm(n), remaining.get(norm(n)) - 1); continue; }
        add({side: s, name: n});
      }
    }
    function resolve(n, s, ref, create = false) {
      if (ref !== undefined && ref !== null && ref !== "") {
        const u = ids.get(id(ref));
        if (u && (!s || u.side === s)) return u;
        warn("A unit reference could not be matched; its position was not changed."); return null;
      }
      const key = norm(n); if (!key) return null;
      const found = units.filter(u => (!s || u.side === s) && norm(u.name) === key);
      if (found.length === 1) return found[0];
      if (found.length > 1) { warn("An action names more than one matching squad. A unit ID is needed to place it."); return null; }
      return create && side(s) ? add({side: s, name: name(n)}, false) : null;
    }
    function objective(o) {
      if (!o || objectives.length >= 40 || !id(o.id) || objectiveIds.has(o.id)) return null;
      const quote = evidence(o.evidence);
      const v = {id: o.id, name: text(o.name, 80) || o.id, pos: quote && valid(o.pos) ? [...o.pos] : null,
        region: quote ? region(o.region) : null, owner: quote ? owner(o.owner) : "unknown", evidence: quote};
      if (o.pos != null && !v.pos) warn("Some objective locations are unknown; their coordinates were not accepted.");
      objectives.push(v); objectiveIds.set(v.id, v); return v;
    }
    const objectiveCounts = new Map();
    for (const o of array(spatial.objectives).slice(0, 40)) if (o && id(o.id)) objectiveCounts.set(o.id, (objectiveCounts.get(o.id) || 0) + 1);
    for (const o of array(spatial.objectives).slice(0, 40)) if (o && objectiveCounts.get(o.id) === 1) objective(o);
    for (const r of array(g.reserves).slice(0, 160)) {
      if (!r || !side(r.side)) continue;
      const u = resolve(r.unit, r.side, r.unitId, true);
      if (u) { u.status = "reserve"; u.pos = null; u.region = null; u.locationKind = "unknown"; u.observedAt = 0; u.evidence = "Recorded as held in reserve at deployment."; }
    }
    const terrain = array(spatial.terrain).slice(0, 80).filter(t => t && evidence(t.evidence) && valid([t.x,t.y]) && typeof t.w === "number" && typeof t.h === "number" && t.w > 0 && t.h > 0 && valid([t.x + t.w,t.y + t.h]))
      .map(t => ({x:t.x,y:t.y,w:t.w,h:t.h,name:text(t.name,80)}));
    const zones = array(spatial.zones).slice(0, 8).filter(z => z && side(z.side) && evidence(z.evidence) && array(z.points).length >= 3 && z.points.length <= 32 && z.points.every(valid))
      .map(z => ({side:z.side,points:z.points.map(p => [...p])}));
    const appliedLosses = new Set();
    function applyLosses(currentRound, final = false) {
      for (const [n,d] of array(g.destroyed).slice(0,160).entries()) {
        if (appliedLosses.has(n) || !d || !side(d.side)) continue;
        const r = round(d.round), validRound = r !== null && r >= 0 && r <= 5;
        if (!(final || (validRound && r < currentRound))) continue;
        appliedLosses.add(n);
        const u = resolve(d.unit,d.side,d.unitId,true);
        if (!u || (validRound && u.statusRound > r)) continue;
        u.status = "destroyed"; u.pos = null; u.region = null; u.locationKind = "unknown";
        u.evidence = "Recorded destroyed" + (validRound ? " in round " + r : "") + "; exact step not supplied.";
        u.observedAt = null;
      }
    }
    let action = null;
    for (let step = 1; step <= at; step++) {
      const e = list[step]; if (!e || e.kind !== "event") continue;
      // Apply round-only observations at their cutoff, before this round's
      // actions. Discovery order and IDs then stay stable as the cursor moves,
      // and a later explicit return can supersede an earlier recorded death.
      applyLosses(e.round);
      const m = (!raw || raw.version === 1) && e.spatial && typeof e.spatial === "object" ? e.spatial : {};
      const quote = evidence(m.evidence);
      const actor = resolve(e.unit, side(e.side), m.unitId, true);
      const target = resolve(e.target, null, m.targetId);
      let obj = m.objectiveId ? objectiveIds.get(id(m.objectiveId)) : objectives.find(o => norm(o.name) === norm(e.objective) && norm(e.objective));
      if (!obj && text(e.objective, 80)) {
        const k = id(m.objectiveId) || "objective-" + step;
        obj = objective({id:k,name:e.objective});
      }
      if (obj && quote && ["A","B","neutral","unknown"].includes(m.owner)) { obj.owner = m.owner; obj.evidence = quote; }
      const before = actor?.pos ? [...actor.pos] : null;
      const didMove = moved(e) || m.to != null || m.region != null || array(m.path).length > 0;
      let to = null, path = [];
      if (actor && didMove) {
        const inferred = legacyRegion(e);
        to = quote && valid(m.to) ? [...m.to] : null;
        const route = array(m.path);
        if (quote && route.length >= 2 && route.length <= 100 && route.every(valid) && (!before || same(before,route[0])) && (!to || same(to,route[route.length - 1]))) {
          path = route.map(p => [...p]); to = [...path[path.length - 1]];
        } else if (route.length) warn("A movement path was incomplete or inconsistent. Only supported endpoints are shown.");
        if (m.to != null && !to) warn("A movement endpoint was invalid or lacked evidence. The new position is unknown.");
        actor.pos = to;
        actor.region = quote && region(m.region) ? m.region : inferred;
        actor.locationKind = to || (quote && region(m.region)) ? "recorded" : inferred ? "inferred" : "unknown";
        actor.evidence = quote || (inferred ? text(e.event, 400) : "");
        actor.observedAt = to || actor.region ? step : null;
        actor.note = to || actor.region ? "" : "A move was reported without a usable end position.";
        // An explicit completed arrival is enough to leave the reserve tray.
        if (/^(?:arrive[sd]?|land(?:s|ed)?|deploy(?:s|ed)?)\b/i.test(text(e.event)) && moved(e)) actor.status = "active";
      }
      function state(u, value) {
        if (!u || !quote || !statuses.has(value)) return;
        u.status = value;
        if (value !== "active") { u.pos = null; u.region = null; u.locationKind = "unknown"; }
        if (value !== "active" || u.locationKind === "unknown") { u.evidence = quote; u.observedAt = step; }
        u.statusRound = e.round;
      }
      state(actor,m.status); state(target,m.targetStatus);
      if (step === at) action = {actorId:actor?.id || null,targetId:target?.id || null,objectiveId:obj?.id || null,
        kind:didMove ? "move" : /^(shooting|fight|combat)$/i.test(text(e.phase)) ? "attack" : "action",
        from:before,to:actor?.pos ? [...actor.pos] : null,path,
        unit:text(e.unit,120),target:text(e.target,120),objective:text(e.objective,80)};
    }
    // Legacy loss summaries have no within-round timestamp. Do not use them
    // before a completed round, or at all to populate a prior deployment map.
    const final = at === list.length - 1 && at > 0;
    if (at > 0) applyLosses(current.round,final);
    if (array(list).length > 2001) warn("This map is limited to the first 2,000 recorded events.");
    return {mode:measured ? "measured" : "schematic",width:measured ? spatial.width : null,height:measured ? spatial.height : null,
      system:g.game === "40k" || g.game === "aos" ? g.game : "unknown",stepIndex:at,round:current.round,phase:current.phase,
      names:{A:text(g.armies?.A?.faction,60) || "Army A",B:text(g.armies?.B?.faction,60) || "Army B"},
      units,objectives,terrain,zones,action,warnings};
  }
  const api = {frame,legacyRegion};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameMap = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
