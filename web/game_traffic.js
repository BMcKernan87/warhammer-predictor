/* Stationary friendly formations in a ground-movement exercise. No keywords
 * are exported, so these checks never assume FLY or an ability to pass. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const invalid = () => ({reason:"Unresolved. Check the selected friendly formations at this step."});
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);

  function prepare(scene,allyIds) {
    if (scene?.reason) return {reason:scene.reason};
    const own = scene?.own;
    if (!own || !["A","B"].includes(own.side) || !Array.isArray(scene.allies) || scene.allies.some(u => !u) ||
        !Array.isArray(allyIds) || !allyIds.length || allyIds.length > 15 ||
        new Set(allyIds).size !== allyIds.length) return invalid();
    const selected = [own];
    for (const id of allyIds) {
      const matches = scene.allies.filter(u => u.unitId === id);
      if (typeof id !== "string" || !id || id === own.unitId || matches.length !== 1) return invalid();
      selected.push(matches[0]);
    }
    const seen = new Set(), placed = [], allies = [];
    for (const unit of selected) {
      if (unit.game !== own.game || unit.step !== own.step || unit.side !== own.side) return invalid();
      // Validate living bases and stable badge numbers. Stationary units
      // need a known footprint even if casualties broke their coherency.
      const formation = models().formation(unit);
      if (!formation || formation.reason) return formation || invalid();
      for (const m of unit.models) {
        if (seen.has(m.id)) return invalid();
        seen.add(m.id);
      }
      const discs = screen().discs(unit);
      for (const a of discs) for (const b of placed)
        if (distance(a.pos,b.pos) < a.r+b.r-1e-9) return {reason:"Unresolved. Recorded friendly bases overlap."};
      placed.push(...discs);
      if (unit !== own) allies.push(...discs.map(m => ({...m,unitId:unit.unitId,unitName:unit.unitName})));
    }
    return {allies};
  }

  // VTT legalMovement.sweptModelCollision checks every leg's destination
  // against a 0.01-inch overlap. 40K can pass through a friendly. AoS
  // ground movement also checks the closed segment with a 0.01-PIXEL margin.
  const endTolerance = .01, sweepTolerance = .01/20;
  const boundary = () => ({reason:"Unresolved. Too close to the friendly-base practice boundary."});
  function segment(board,from,to) {
    const dx = to[0]-from[0], dy = to[1]-from[1], length2 = dx*dx+dy*dy;
    for (const mover of board.friends) {
      const start = [mover.pos[0]+from[0],mover.pos[1]+from[1]];
      const end = [mover.pos[0]+to[0],mover.pos[1]+to[1]];
      for (const ally of board.allies) {
        const radius = mover.r+ally.r;
        const finish = distance(end,ally.pos)-radius;
        if (board.game === "40k") {
          if (Math.abs(finish+endTolerance) <= 1e-12) return boundary();
          if (finish < -endTolerance) return {ally,mover,point:end,gap:finish};
          continue;
        }
        const t = length2 < 1e-10/400 ? 0 : Math.max(0,Math.min(1,
          ((ally.pos[0]-start[0])*dx+(ally.pos[1]-start[1])*dy)/length2));
        const point = [start[0]+dx*t,start[1]+dy*t];
        const gap = distance(point,ally.pos)-radius;
        // Only the second leg can start inside an ally. The first leg
        // remains blocked even if the second heads directly out again.
        if (t <= 1e-7) {
          const initial = distance(start,ally.pos)-radius;
          if (Math.abs(initial+endTolerance) <= 1e-12 || Math.abs(finish+endTolerance) <= 1e-12)
            return boundary();
          if (initial < -endTolerance && finish >= -endTolerance) continue;
        }
        if (Math.abs(gap+sweepTolerance) <= 1e-12) return boundary();
        if (gap < -sweepTolerance) return {ally,mover,point,gap};
      }
    }
    return null;
  }
  const api = {prepare,segment};
  if (node) module.exports = api;
  else root.WHGameTraffic = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
