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
    let state, health, pos, status, routeStep, placementOrder;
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
      if (changes.length) routeStep = i;
      const models = changes.length ? changes[0].models : state.models;
      const current = {id:unit.id, name:unit.name, side:unit.side, models, pos, status, ...health};
      interchange().validateSimulationUnit(g.game,current,state,actor);
      placementOrder ??= models.map(m => m.id);
      state = current;
    }
    if (!state) return null;
    // Keep badge numbers stable through reordering, losses and returns.
    const byId = new Map(state.models.map(m => [m.id,m]));
    const models = placementOrder.map(id => byId.get(id)).map(({id,pos,hp,maxHp,base,path}) => ({
      id, pos:[...pos], hp, maxHp, base:{...base},
      ...(routeStep === step && path ? {path:path.map(p => [...p])} : {})
    }));
    return {models, healthRemaining:state.healthRemaining, modelsRemaining:state.modelsRemaining, modelsLost:state.modelsLost,
      ...(g.game === "aos" ? {allocatedDamage:state.allocatedDamage} : {})};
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
      return {game, step, unitId, unitName:unit.name, side:unit.side, ...state, objectives,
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
  const api = {inspect,lesson};
  if (node) module.exports = api;
  else root.WHGameModels = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
