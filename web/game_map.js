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
  const owners = new Set(["A", "B", "neutral", "unknown"]);
  const name = x => text(x, 120).replace(/^\d+\s*x?\s+/i, "").replace(/\s*\([^)]*\)$/, "").replace(/\s*[x×]\s*\d+$/i, "").trim();
  const norm = x => name(x).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const same = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
  const evidence = x => text(x, 400);
  const round = x => (typeof x === "number" || typeof x === "string") && String(x).trim() !== "" && Number.isInteger(Number(x)) ? Number(x) : null;

  const origins = new Set(["source-observation", "user-observation", "user-estimate", "inference", "simulation"]);
  const healthKeys = new Set(["modelsRemaining", "modelsLost", "healthRemaining", "allocatedDamage"]);
  const reference = x => typeof x === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(x);
  const dimension = n => Number.isFinite(n) && n >= 8 && n <= 240;
  const board = s => dimension(s?.width) && dimension(s?.height) && !!evidence(s?.evidence);
  const inBounds = (s, p) => board(s) && Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) &&
    p[0] >= 0 && p[1] >= 0 && p[0] <= s.width && p[1] <= s.height;
  const precision = value => Array.isArray(value) ? "point" : region(value) ? "region" : "unknown";
  const quote = (row, key) => evidence(row[key + "Evidence"] ?? row.evidence);

  // Shape only. The record validator checks entity references, uniqueness and
  // chronological order against the complete revision before accepting imports.
  function validObservation(o, spatial) {
    if (!o || !id(o.subjectId) || !reference(o.id) || !reference(o.sourceHash) ||
        !reference(o.occurredAtEventId) || !reference(o.availableAtEventId) ||
        !origins.has(o.provenance) || !evidence(o.evidence) || o.evidence.length > 400 ||
        !evidence(o.sourceRef) || o.sourceRef.length > 400) return false;
    const v = o.value;
    if (o.kind === "position" || o.kind === "objective-position")
      return o.precision === precision(v) && (v === null || !!region(v) || inBounds(spatial, v));
    if (o.precision !== "unknown") return false;
    if (o.kind === "control") return owners.has(v);
    if (o.kind === "status") return statuses.has(v);
    return o.kind === "health" && !!v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length > 0 &&
      Object.entries(v).every(([k, n]) => healthKeys.has(k) && Number.isSafeInteger(n) && n >= 0);
  }

  // Only already disclosed facts enter reconstruction. Replay each at its
  // occurrence so a later reference to an old position never overwrites a move.
  function observationsByStep(spatial, list, at, sourceHash, warn) {
    const groups = new Map();
    if (spatial.version !== 2) return groups;
    const steps = new Map([["start", 0]]);
    for (let i = 1; i <= at; i++) {
      const key = list[i]?.eventId;
      if (reference(key)) steps.set(key, steps.has(key) ? null : i);
    }
    const visible = spatial.observations.filter(o => o && steps.get(o.availableAtEventId) != null && steps.get(o.occurredAtEventId) != null);
    const seen = new Set(), duplicates = new Set();
    for (const o of visible) { if (seen.has(o.id)) duplicates.add(o.id); seen.add(o.id); }
    for (const o of visible) {
      const occurredAt = steps.get(o.occurredAtEventId), availableAt = steps.get(o.availableAtEventId);
      if (duplicates.has(o.id) || availableAt < occurredAt || !validObservation(o, spatial) || (sourceHash && o.sourceHash !== sourceHash)) {
        warn("An observation had invalid evidence, timing or data and was left unresolved.");
        continue;
      }
      const {id, subjectId, kind, occurredAtEventId, availableAtEventId, sourceRef, provenance, precision, evidence} = o;
      const value = Array.isArray(o.value) ? [...o.value] : kind === "health" ? {...o.value} : o.value;
      if (!groups.has(occurredAt)) groups.set(occurredAt, new Map());
      // A reviewed amendment can supersede an extracted fact at the same
      // event and only for the same subject and aspect of the observation.
      groups.get(occurredAt).set(kind + "/" + subjectId, {id, subjectId, kind, value, occurredAtEventId, availableAtEventId,
        sourceRef, sourceHash:o.sourceHash, provenance, precision, evidence, occurredAt, availableAt});
    }
    return groups;
  }

  // Fallback IDs must not depend on unrelated insertions into an old roster.
  // A repeated name has occurrence IDs within its revision only.
  function fallbackId(prefix, label, taken) {
    const slug = (norm(label) || "unnamed").replace(/ /g, "-").slice(0, 35);
    let hash = 2166136261;
    for (const c of label.toLowerCase()) hash = Math.imul(hash ^ c.codePointAt(0), 16777619);
    const stem = prefix + "-" + slug + "-" + (hash >>> 0).toString(36);
    let n = 1;
    while (taken.has(stem + "-" + n)) n++;
    return stem + "-" + n;
  }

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
    const supported = !raw || raw.version === 1 || (raw.version === 2 && Array.isArray(raw.observations));
    const spatial = supported && raw ? raw : {};
    if (!supported) warn("This map format is not supported; the record is shown as a schematic.");
    const measured = board(spatial);
    if ((spatial.width != null || spatial.height != null) && !measured) warn("Board dimensions need valid numbers and source evidence. No scale has been assumed.");
    const valid = p => inBounds(spatial, p);
    const units = [], objectives = [];
    const ids = new Map(), objectiveIds = new Map();
    const recordedDeaths = new Map();
    const sourceHash = text(g.source_hash, 128) || null;
    const observations = observationsByStep(spatial, list, at, sourceHash, warn);
    const origin = g.simulation === true ? "simulation" : origins.has(spatial.provenance) ? spatial.provenance : "source-observation";

    // Normalize v1 and legacy observations in memory. Only exact times get
    // occurrence IDs. A round summary has a disclosure step but no action time.
    function fact(subject, kind, value, step, proof, provenance = origin) {
      const eventId = step === 0 ? "start" : list[step]?.eventId || null;
      return {id:[kind, subject.id, eventId || step].join(":"), subjectId:subject.id, kind, value,
        occurredAtEventId:eventId, availableAtEventId:eventId, occurredAt:step, availableAt:step,
        sourceRef:text(list[step]?.ts, 20) || (step ? "Step " + (step + 1) : "Deployment"),
        sourceHash, provenance, precision:precision(value), evidence:proof};
    }
    // Every disclosed sighting in the order it happened, and every point where the thread is lost (#123, #124).
    // A fact learned late takes its place in this history without moving the unit from a later known position.
    function trace(rows, stop) {
      if (!rows || stop.at === null) return;
      const last = rows.at(-1);
      if (last?.at === stop.at) { rows[rows.length - 1] = stop; return; }
      if (stop.gap && (!last || last.gap)) return;
      rows.push(stop);
    }
    function clearLocation(u) {
      u.pos = null; u.region = null; u.observedAt = null; u.locationKind = "unknown";
    }
    function observe(u, o) {
      if (o.kind === "control") {
        u.owner = o.value; u.controlObservation = o;
        trace(u.control, {at: o.occurredAt, owner: o.value, observation: o});
      } else if (o.kind === "status") {
        u.status = o.value; u.statusObservation = o;
        u.statusRound = o.occurredAt === null ? o.round : list[o.occurredAt]?.round;
        if (o.value === "destroyed" && o.occurredAt != null) {
          if (!recordedDeaths.has(u)) recordedDeaths.set(u, new Set());
          recordedDeaths.get(u).add(u.statusRound);
        }
        if (o.value !== "active") {
          clearLocation(u);
          trace(u.trail, {at: o.occurredAt ?? o.availableAt, gap: o.value});
        }
        // Legacy consumers use this field for loss summaries. The viewer
        // always cites the separate observations, including last-seen data.
        if (u.observedAt === null) u.evidence = o.evidence;
      } else if (o.kind === "health") {
        u.healthObservation = o;
      } else {
        if (o.value === null && u.positionObservation?.value) u.lastPositionObservation = u.positionObservation;
        u.positionObservation = o;
        clearLocation(u);
        u.evidence = o.evidence;
        trace(u.trail, o.value === null ? {at: o.occurredAt, gap: "unknown"} : {at: o.occurredAt, observation: o});
        if (o.value === null) return;
        delete u.lastPositionObservation;
        u.pos = o.precision === "point" ? [...o.value] : null;
        u.region = region(o.value);
        u.locationKind = o.provenance === "inference" ? "inferred" : o.provenance === "user-estimate" ? "estimated" :
          o.provenance === "simulation" ? "simulated" : "recorded";
        u.observedAt = o.occurredAt;
        u.note = "";
      }
    }
    function inline(u, kind, value, step, proof, provenance) {
      if (!u || !proof || observations.get(step)?.has(kind + "/" + u.id)) return;
      observe(u, fact(u, kind, value, step, proof, provenance));
    }
    function applyObservations(step) {
      const rows = observations.get(step);
      if (!rows) return;
      for (const o of rows.values()) {
        const subjects = o.kind === "control" || o.kind === "objective-position" ? objectiveIds : ids;
        const u = subjects.get(o.subjectId);
        if (u) observe(u, o);
        else warn("An observation could not be matched to an entity at its recorded step.");
      }
      // A reported placement alone cannot resurrect a destroyed unit.
      for (const u of units) if (u.status !== "active") clearLocation(u);
    }
    function add(u, initial = true) {
      if (units.length >= 160) { warn("Only the first 160 unit entries are shown."); return null; }
      if (!side(u.side) || !text(u.name, 120)) return null;
      const k = id(u.id) || fallbackId("unit-" + u.side, u.name, ids);
      if (ids.has(k)) { warn("Duplicate unit IDs were left unresolved."); return null; }
      const v = {id: k, side: u.side, name: text(u.name, 120), status: "active", evidence: "",
        note: initial ? "" : "First mentioned at this step; earlier position unknown.", trail: []};
      clearLocation(v);
      const pos = valid(u.pos) ? [...u.pos] : region(u.region);
      if (u.pos != null && (!valid(u.pos) || !quote(u, "position"))) warn("Some positions lack evidence or valid coordinates and are shown as unknown.");
      if (pos) inline(v, "position", pos, 0, quote(u, "position"));
      if (statuses.has(u.status)) inline(v, "status", u.status, 0, quote(u, "status"));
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
      const v = {id: o.id, name: text(o.name, 80) || o.id, owner: "unknown", evidence: "", template:o.template === true, control: []};
      clearLocation(v);
      const pos = valid(o.pos) ? [...o.pos] : region(o.region);
      if (pos) inline(v, "objective-position", pos, 0, quote(o, "position"), v.template ? "inference" : origin);
      if (!v.template && owners.has(o.owner)) inline(v, "control", o.owner, 0, quote(o, "control"));
      if (o.pos != null && (!valid(o.pos) || !quote(o, "position"))) warn("Some objective locations are unknown; their coordinates were not accepted.");
      objectives.push(v); objectiveIds.set(v.id, v); return v;
    }
    const objectiveCounts = new Map();
    for (const o of array(spatial.objectives).slice(0, 40)) if (o && id(o.id)) objectiveCounts.set(o.id, (objectiveCounts.get(o.id) || 0) + 1);
    for (const o of array(spatial.objectives).slice(0, 40)) if (o && objectiveCounts.get(o.id) === 1) objective(o);
    for (const r of array(g.reserves).slice(0, 160)) {
      if (!r || !side(r.side)) continue;
      const u = resolve(r.unit, r.side, r.unitId, true);
      inline(u, "status", "reserve", 0, "Recorded as held in reserve at deployment.");
    }
    applyObservations(0);
    const terrain = array(spatial.terrain).slice(0, 80).filter(t => t && evidence(t.evidence) && valid([t.x,t.y]) && typeof t.w === "number" && typeof t.h === "number" && t.w > 0 && t.h > 0 && valid([t.x + t.w,t.y + t.h]))
      .map(t => ({x:t.x,y:t.y,w:t.w,h:t.h,name:text(t.name,80)}));
    const zones = array(spatial.zones).slice(0, 8).filter(z => z && side(z.side) && evidence(z.evidence) && array(z.points).length >= 3 && z.points.length <= 32 && z.points.every(valid))
      .map(z => ({side:z.side,points:z.points.map(p => [...p])}));
    const appliedLosses = new Set();
    function applyLosses(currentRound, step, final = false) {
      for (const [n,d] of array(g.destroyed).slice(0,160).entries()) {
        if (appliedLosses.has(n) || !d || !side(d.side)) continue;
        const r = round(d.round), validRound = r !== null && r >= 0 && r <= 5;
        if (!(final || (validRound && r < currentRound))) continue;
        appliedLosses.add(n);
        const u = resolve(d.unit,d.side,d.unitId,true);
        if (!u || (validRound && u.statusRound > r)) continue;
        // A summary of an already observed loss must not kill a returning
        // unit a second time, even when the return is in the very same round.
        const deaths = recordedDeaths.get(u);
        if (deaths && (!validRound || deaths.has(r))) continue;
        if (u.status === "destroyed" && u.statusObservation) continue;
        if (u.statusObservation?.occurredAt === step && u.statusObservation.provenance.startsWith("user-")) {
          warn("A status correction at this step differs from a loss summary. Check the source timing.");
          continue;
        }
        const proof = "Recorded destroyed" + (validRound ? " in round " + r : "") + "; exact step not supplied.";
        observe(u, {...fact(u, "status", "destroyed", step, proof), sourceRef:"Loss summary", round:validRound ? r : null,
          occurredAt:null, occurredAtEventId:null});
      }
    }
    const first = at === 0 && g.simulation && current.kind === "opening" && ids.get(current.spatial?.unitId);
    let action = first ? {actorId:first.id,unit:first.name,kind:"action",path:[]} : null;
    for (let step = 1; step <= at; step++) {
      const e = list[step]; if (!e || e.kind !== "event") continue;
      // Apply round-only observations at their cutoff, before this round's
      // actions. Discovery order and IDs then stay stable as the cursor moves,
      // and a later explicit return can supersede an earlier recorded death.
      applyLosses(e.round, step);
      const m = supported && e.spatial && typeof e.spatial === "object" ? e.spatial : {};
      const proof = quote(m, "position");
      const actor = resolve(e.unit, side(e.side), m.unitId, true);
      const target = resolve(e.target, null, m.targetId);
      const named = norm(e.objective) ? objectives.filter(o => !o.template && norm(o.name) === norm(e.objective)) : [];
      let obj = m.objectiveId ? objectiveIds.get(id(m.objectiveId)) : named.length === 1 ? named[0] : null;
      if (!obj && text(e.objective, 80)) {
        if (m.objectiveId ? (!id(m.objectiveId) || objectiveCounts.has(m.objectiveId)) : named.length > 1)
          warn("An objective reference could not be matched unambiguously.");
        else obj = objective({id:id(m.objectiveId) || fallbackId("objective", e.objective, objectiveIds), name:e.objective});
      }
      if (!obj?.template && owners.has(m.owner)) inline(obj, "control", m.owner, step, quote(m, "control"));
      const before = actor?.pos ? [...actor.pos] : null;
      const startKind = actor?.locationKind;
      // A VTT snapshot already resolves movement and status. Its event text
      // may describe an attempted action or a decision that did not execute.
      const proseMove = origin !== "simulation" && moved(e);
      const didMove = proseMove || m.to != null || m.region != null || array(m.path).length > 0;
      let to = null, path = [];
      if (actor && didMove) {
        const inferred = proseMove && legacyRegion(e);
        to = proof && valid(m.to) ? [...m.to] : null;
        const route = array(m.path);
        if (proof && route.length >= 2 && route.length <= 100 && route.every(valid) && (!before || same(before,route[0])) && (!to || same(to,route[route.length - 1]))) {
          path = route.map(p => [...p]); to = [...path[path.length - 1]];
        } else if (route.length) warn("A movement path was incomplete or inconsistent. Only supported endpoints are shown.");
        if (m.to != null && !to) warn("A movement endpoint was ignored because it was invalid or lacked evidence.");
        const destination = to || (proof && region(m.region));
        if (destination) inline(actor, "position", destination, step, proof);
        else if (inferred) inline(actor, "position", inferred, step, text(e.event, 400), "inference");
        else {
          clearLocation(actor);
          trace(actor.trail, {at: step, gap: "moved"});
          actor.note = "A move was reported without a usable end position.";
        }
        // An explicit completed arrival is enough to leave the reserve tray.
        if (/^(?:arrive[sd]?|land(?:s|ed)?|deploy(?:s|ed)?)\b/i.test(text(e.event)) && proseMove)
          inline(actor, "status", "active", step, text(e.event, 400), "inference");
      }
      if (statuses.has(m.status)) inline(actor, "status", m.status, step, quote(m, "status"));
      if (statuses.has(m.targetStatus)) inline(target, "status", m.targetStatus, step, quote(m, "targetStatus"));
      applyObservations(step);
      if (actor && actor.status !== "active") clearLocation(actor);
      if (path.length && !same(actor?.pos, path.at(-1))) path = [];
      if (step === at) action = {actorId:actor?.id || null,targetId:target?.id || null,objectiveId:obj?.id || null,
        kind:didMove ? "move" : /^(shooting|fight|combat)$/i.test(text(e.phase)) ? "attack" : "action",
        from:before,to:actor?.pos ? [...actor.pos] : null,path,
        estimated:startKind === "estimated" || actor?.locationKind === "estimated",
        unit:text(e.unit,120),target:text(e.target,120),objective:text(e.objective,80)};
    }
    // Legacy loss summaries have no within-round timestamp. Do not use them
    // before a completed round, or at all to populate a prior deployment map.
    const final = at === list.length - 1 && at > 0;
    if (at > 0) applyLosses(current.round,at,final);
    if (array(list).length > 2001) warn("This map is limited to the first 2,000 recorded events.");
    return {mode:measured ? "measured" : "schematic",width:measured ? spatial.width : null,height:measured ? spatial.height : null,
      system:g.game === "40k" || g.game === "aos" ? g.game : "unknown",stepIndex:at,round:current.round,phase:current.phase,
      names:{A:text(g.armies?.A?.faction,60) || "Army A",B:text(g.armies?.B?.faction,60) || "Army B"},
      simulation:origin === "simulation", units,objectives,terrain,zones,action,warnings};
  }
  const api = {frame,legacyRegion,validObservation};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameMap = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
