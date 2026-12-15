/* Model inspection is a read-only projection of the imported simulation.
 * A corrected group marker, transcript position or hypothetical order cannot
 * place a model. Validate the selected unit again when reading a saved copy. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const interchange = () => node ? require("./game_interchange.js") : root.WHGameInterchange;
  const map = () => node ? require("./game_map.js") : root.WHGameMap;
  const rows = (a, max) => Array.isArray(a) && a.length <= max;
  const point = p => rows(p,2) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) &&
    p[0] >= 0 && p[0] <= 60 && p[1] >= 0 && p[1] <= 44;
  const valid = condition => { if (!condition) throw new Error("Incomplete source model data."); };

  // coachReplay.modelRoute emits centre paths for these commands, only for
  // models alive both before and after the action. A return is a placement.
  function suppliesRoutes(game, {kind,phase}) {
    if (kind === "tactical") return phase === "movement";
    if (kind === "charge-end") return phase === "charge";
    if (game === "40k") return phase === "fight" && kind === "40k-melee-move";
    if (phase === "charge") return kind === "aos-counter-charge";
    if (phase === "end") return kind === "aos-power-through";
    return phase === "movement" && ["aos-run-move","aos-retreat","aos-at-the-double","aos-redeploy"].includes(kind);
  }

  function sourceUnit(g, step, unit) {
    const facts = new Map();
    for (let i = 0; i <= step; i++) facts.set(i ? "f"+i : "start", {});
    for (const o of g.spatial.observations) {
      if (o?.subjectId !== unit.id || o.provenance !== "simulation" || !facts.has(o.availableAtEventId) ||
          !["position","status","health"].includes(o.kind)) continue;
      const eventId = o.availableAtEventId, frame = eventId === "start" ? "f0" : eventId, row = facts.get(eventId);
      valid(o.occurredAtEventId === eventId && o.sourceHash === g.source_hash && o.sourceRef === g.source_hash+"/"+frame &&
        o.id === [frame,o.kind,unit.id].join(":") && !(o.kind in row) && map().validObservation(o,g.spatial));
      row[o.kind] = o.value;
    }

    // Health can change without a model delta (AoS damage on the unit).
    // Conversely, models can move without changing their group centre.
    let state, health, pos, status, placementOrder, startingModels;
    for (let i = 0; i <= step; i++) {
      const f = i ? g.events[i-1] : g.vtt.initial, eventId = i ? "f"+i : "start";
      valid(f?.eventId === eventId && f.sourceFrame === "f"+i && rows(f.modelChanges,16));
      const changes = f.modelChanges.filter(c => c?.unitId === unit.id), actor = f.spatial?.unitId;
      const row = facts.get(eventId);
      valid(changes.length <= 1);
      if (!state) {
        const placed = f.kind !== "deployment" || actor === unit.id;
        valid(placed === !!changes.length);
        if (!placed) { valid(!Object.keys(row).length); continue; }
        valid(f.kind === "deployment" || (i === 0 && f.kind === "opening"));
      }
      if (!changes.length && !Object.keys(row).length) continue;
      if ("health" in row) health = row.health;
      if ("position" in row) pos = row.position;
      if ("status" in row) status = row.status;
      const models = changes.length ? changes[0].models : state.models;
      const current = {id:unit.id, name:unit.name, side:unit.side, models, pos, status, ...health};
      interchange().validateSimulationUnit(g.game,current,state,actor);
      if (i === step && changes.length && state && suppliesRoutes(g.game,f))
        startingModels = new Set(state.models.filter(m => m.hp > 0).map(m => m.id));
      placementOrder ??= models.map(m => m.id);
      state = current;
    }
    if (!state) return null;
    // Keep badge numbers stable through reordering, losses and returns.
    const byId = new Map(state.models.map(m => [m.id,m]));
    const models = placementOrder.map(id => byId.get(id)).map(({id,pos,hp,maxHp,base,path}) => ({
      id, pos:[...pos], hp, maxHp, base:{...base},
      ...(path && hp > 0 && startingModels?.has(id) ? {path:path.map(p => [...p])} : {})
    }));
    return {models, healthRemaining:state.healthRemaining, modelsRemaining:state.modelsRemaining, modelsLost:state.modelsLost,
      ...(g.game === "aos" ? {allocatedDamage:state.allocatedDamage} : {})};
  }

  function validModels(snapshot, firstStep) {
    if (!snapshot || snapshot.reason || !interchange().matchesVersion(snapshot.game,snapshot) ||
        !Number.isInteger(snapshot.step) || snapshot.step < firstStep || snapshot.step > 816 ||
        !rows(snapshot.models,snapshot.game === "40k" ? 5 : 20)) return false;
    const ids = new Set();
    for (const m of snapshot.models) {
      if (typeof m?.id !== "string" || !/^[a-zA-Z0-9_.:-]{1,64}$/.test(m.id) || ids.has(m.id)) return false;
      ids.add(m.id);
      if (!Number.isInteger(m.maxHp) || m.maxHp < 1 || m.maxHp > 1000 ||
          !Number.isInteger(m.hp) || m.hp < 0 || m.hp > m.maxHp) return false;
    }
    return true;
  }

  // VTT aiFormationMovement.modelRouteDistance sums every segment. The v1
  // export already converted its offsets to absolute board points in inches.
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  function routes(snapshot) {
    if (!validModels(snapshot,1)) return [];
    const measured = [];
    for (const m of snapshot.models) {
      if (!m.hp || m.path === undefined) continue;
      if (!point(m.pos) || !rows(m.path,51) || m.path.length < 2) return [];
      const path = [];
      for (const p of m.path) {
        if (!point(p)) return [];
        path.push([...p]);
      }
      if (distance(path.at(-1),m.pos) !== 0) return [];
      const segments = path.slice(1).map((p,i) => distance(p,path[i]));
      const length = segments.reduce((total,n) => total+n,0);
      const direct = distance(path[0],path.at(-1));
      measured.push({id:m.id,path,length,direct,extra:Math.max(0,length-direct),segments});
    }
    return measured;
  }

  // Round only the totals. Absorb floating-point noise at half a hundredth
  // so distances like 1.005″ stay consistent after coordinate subtraction.
  const hundredths = n => Math.round((n + 1e-12) * 100);
  const roundInches = n => hundredths(n) / 100;
  function compareRoutes(snapshot, firstId, secondId) {
    if (firstId === secondId) return null;
    const measured = routes(snapshot);
    const first = measured.find(m => m.id === firstId), second = measured.find(m => m.id === secondId);
    if (!first || !second) return null;
    const delta = hundredths(first.length) - hundredths(second.length);
    return {first, second, winner:delta > 0 ? "first" : delta < 0 ? "second" : "tie", difference:Math.abs(delta) / 100};
  }

  function inspect(g, step, unitId) {
    if (g?.simulation !== true || !g.vtt) return null;
    const {game, vtt, spatial:s} = g;
    const unavailable = reason => ({game, step, unitId, models:[], objectives:[], reason});
    if (!interchange().matchesVersion(game,vtt))
      return unavailable("This VTT practice version has no verified model lesson.");
    try {
      valid(/^vtt-[0-9a-f]{8}$/.test(vtt.recordingId) && vtt.recordingId === g.source_hash &&
        s?.version === 2 && s.provenance === "simulation" && s.width === 60 && s.height === 44 &&
        rows(s.observations,50000) && rows(s.units,16) && rows(s.objectives,12) && s.objectives.length &&
        rows(g.events,816) && Number.isInteger(step) && step >= 0 && step <= g.events.length);
      const units = s.units.filter(u => u?.id === unitId);
      if (!units.length) return unavailable("Select a unit to inspect its recorded models.");
      valid(units.length === 1);
      const [unit] = units;
      const state = sourceUnit(g,step,unit);
      if (!state) return unavailable("No placement recorded yet.");
      const objectives = s.objectives.map(({id,name,pos},i) => {
        valid(id === "o"+(i+1) && typeof name === "string" && name.trim() && name.length <= 80 && point(pos));
        return {id,name,pos:[...pos]};
      });
      const extra = vtt.version === 2 ? {movementVersion:vtt.movementVersion,
        movement:interchange().movementAt(g,step,unit)} : {};
      valid(!extra.movement || state.modelsRemaining || extra.movement.allowance === null);
      return {game, step, unitId, unitName:unit.name, side:unit.side, ...state, objectives,...extra,
        version:vtt.version, rulesVersion:vtt.rulesVersion, domainVersion:vtt.domainVersion};
    } catch (_) {
      return unavailable("Unresolved model data. Check the original VTT board, bases, routes and health.");
    }
  }

  // VTT #312 scoring.modelOnObjective and terrain.approximateBaseGap, restricted
  // to round discs. The export already uses inches. Both pinned practice paths
  // measure to the edge of a 40 mm marker, with a 1e-6 inch boundary tolerance.
  function lesson(snapshot, objectiveId) {
    if (!snapshot || snapshot.reason || !interchange().matchesVersion(snapshot.game,snapshot) ||
        !rows(snapshot.objectives,12) || !rows(snapshot.models,20)) return null;
    const objective = snapshot.objectives.find(o => o?.id === objectiveId);
    if (!point(objective?.pos) || !snapshot.models.every(m => Number.isInteger(m?.hp) && m.hp >= 0)) return null;
    const radius = 3, markerRadius = 20 / 25.4, threshold = radius + 1e-6;
    const checks = [snapshot.game === "40k" ?
      "Check whether the marker is active this round and which surviving models can contribute OC." :
      "Check the battleplan, priority and which units can contribute Control at the scoring step.",
      "Measure the closest surviving base again after losses. The unit centre can give a different answer."];
    const results = snapshot.models.filter(m => m.hp > 0).map(({id,base,pos}) => {
      if (!point(pos) || base?.shape !== "round" || !Number.isFinite(base.widthMm) ||
          base.widthMm < 5 || base.widthMm > 300 || base.widthMm !== base.heightMm)
        return {id,gap:null,inRange:null,reason:"Unresolved. This check requires a verified round base and position."};
      const centres = Math.hypot(pos[0]-objective.pos[0],pos[1]-objective.pos[1]);
      const gap = Math.max(0,centres - base.widthMm / 50.8 - markerRadius);
      // At the tolerance boundary itself the VTT's pixel-to-inch conversion
      // can flip the comparison by a few ulps. The ordinary 3″ tie is inside.
      if (Math.abs(gap-threshold) <= 1e-12)
        return {id,gap:null,inRange:null,reason:"Unresolved. Coordinate rounding can change the result at the practice tolerance."};
      return {id,gap,inRange:gap <= threshold,reason:""};
    });
    return {radius,markerRadius,rows:results,checks};
  }
  // Two internally linked clusters can still split the unit. Keep each
  // component in badge order even if the path through it doubles back.
  function linkedGroups(members) {
    const remaining = new Map(members.map(m => [m.id,m.neighbors])), groups = [];
    for (const {id} of members) {
      if (!remaining.has(id)) continue;
      const group = new Set([id]);
      // Set iteration visits each newly added neighbour once.
      for (const current of group) {
        for (const next of remaining.get(current)) group.add(next);
        remaining.delete(current);
      }
      groups.push(members.filter(m => group.has(m.id)).map(m => m.id));
    }
    return groups;
  }

  // VTT #312 terrain.coherencyError, restricted to round bases within one
  // revealed unit. A hypothetical loss changes the count and the links,
  // never the source health, damage allocation, positions or removal order.
  function formation(snapshot, omitId = null) {
    if (!validModels(snapshot,0)) return null;
    const living = snapshot.models.filter(m => m.hp > 0);
    if ((snapshot.modelsRemaining !== undefined && snapshot.modelsRemaining !== living.length) ||
        (snapshot.modelsLost !== undefined && snapshot.modelsLost !== snapshot.models.length-living.length)) return null;
    if (omitId !== null && !living.some(m => m.id === omitId)) return null;
    const members = living.filter(m => m.id !== omitId).map(m => ({id:m.id,neighbors:[],contacts:[]}));
    if (!members.length) return null;
    const byId = new Map(members.map(m => [m.id,m]));
    const is40k = snapshot.game === "40k";
    const near = is40k ? 2 : 0.5;
    const required = members.length === 1 ? 0 : !is40k && members.length >= 7 ? 2 : 1;
    // Check the whole recorded formation before trying a removal. Dropping
    // a model must never hide an unsupported base or an overlap.
    for (const {pos,base} of living) {
      if (!point(pos) || !Number.isFinite(base?.widthMm) || base.widthMm < 5 || base.widthMm > 300) return null;
      if (base.shape === "oval") return {reason:"Unresolved. Every living model needs a round base for this check."};
      if (base.shape !== "round" || base.widthMm !== base.heightMm) return null;
      const r = base.widthMm / 50.8;
      if (pos[0] < r-1e-7 || pos[0] > 60-r+1e-7 || pos[1] < r-1e-7 || pos[1] > 44-r+1e-7) return null;
    }
    const pairs = [];
    let widest = null;
    for (let i=0; i<living.length; i++) for (let j=i+1; j<living.length; j++) {
      const first = living[i], second = living[j], a = first.id, b = second.id;
      const raw = distance(first.pos,second.pos) - first.base.widthMm / 50.8 - second.base.widthMm / 50.8;
      if (raw < -1e-9) return {reason:"Unresolved. Living bases overlap in the recorded formation."};
      // Pixel conversion can flip a comparison right at these boundaries.
      if (Math.abs(raw-(near+1e-6)) <= 1e-12 || (is40k && Math.abs(raw-9) <= 1e-12))
        return {reason:"Unresolved. Coordinate rounding can change the result at the practice boundary."};
      if (a === omitId || b === omitId) continue;
      const touching = Math.abs(raw) <= 1e-9, gap = touching ? 0 : raw, linked = gap <= near+1e-6;
      pairs.push({a,b,gap,touching,linked});
      if (!widest || gap > widest.gap) widest = {a,b,gap};
      if (linked) { byId.get(a).neighbors.push(b); byId.get(b).neighbors.push(a); }
      if (touching) { byId.get(a).contacts.push(b); byId.get(b).contacts.push(a); }
    }
    const groups = linkedGroups(members), overSpan = is40k && widest?.gap > 9;
    const coherent = !overSpan && groups.length === 1 && members.every(m => m.neighbors.length >= required);
    return {near,required,coherent,groups,rows:members,pairs,widest,overSpan};
  }
  const api = {inspect,lesson,routes,roundInches,compareRoutes,formation,validModels};
  if (node) module.exports = api;
  else root.WHGameModels = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
