/* Compare holding with a bounded set of rigid advances. The only inputs
 * are the revealed formation, a marker, a trial budget and source terrain. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const detour = () => node ? require("./game_detour.js") : root.WHGameDetour;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const invalid = () => ({reason:"Unresolved. Check the formation, marker and movement allowance."});

  function compare(snapshot,objectiveId,budget,terrain = []) {
    if (!Number.isFinite(budget) || !Array.isArray(terrain) || !Array.isArray(snapshot?.objectives) ||
        snapshot.objectives.length > 12 || !objectiveId) return invalid();
    const targets = snapshot.objectives.filter(o => o?.id === objectiveId);
    if (targets.length !== 1) return invalid();
    const [objective] = targets;
    const api = detour(), board = api.prepare({own:snapshot,foes:[]},[],terrain.length ? terrain : null,[],budget);
    if (board.reason) return board;
    const {friends,terrain:walls} = board, source = models().lesson(snapshot,objectiveId);
    if (!source) return invalid();
    const centre = [0,1].map(i => friends.reduce((sum,m) => sum + m.pos[i],0) / friends.length);
    const delta = centre.map((v,i) => objective.pos[i]-v);
    const length = Math.hypot(...delta), limit = Math.min(budget,length);
    const stops = [];
    let best, blocked;
    // Ascending order breaks ties in favour of the shortest move. At most
    // 49 stops including hold and the exact centre if between half inches.
    for (let step=0;step<=Math.ceil(limit*2);step++) {
      const distance = Math.min(step/2,limit);
      const offset = delta.map(v => distance ? v*distance/length : 0);
      const positions = friends.map(m => m.pos.map((v,i) => v+offset[i]));
      // Every longer candidate contains this same segment. Test the
      // entire sweep, even if a thin rectangle lies between stops.
      if (distance) {
        for (const [i,m] of friends.entries()) {
          if (!screen().inside(positions[i],m.r)) {
            blocked = {distance,model:m.n};
            break;
          }
          for (const t of walls) {
            const fraction = api.entry(m.pos,positions[i],m.r,t);
            if (fraction !== null && (!blocked || fraction < blocked.fraction))
              blocked = {distance,model:m.n,terrain:t.n,fraction};
          }
        }
        if (blocked) break;
      }
      const living = friends.map((m,i) => ({...snapshot.models[m.n-1],pos:positions[i]}));
      const lesson = distance ? models().lesson({...snapshot,models:living},objectiveId) : source;
      if (!lesson) return invalid();
      const uncertain = lesson.rows.find(row => row.inRange === null);
      if (uncertain) return {reason:uncertain.reason};
      const rows = lesson.rows.map((row,i) => ({...friends[i],...row,pos:positions[i]}));
      const stop = {distance,rows,count:rows.filter(m => m.inRange).length};
      stops.push(stop);
      if (!best || stop.count > best.count) best = stop;
    }
    return {objective,budget,centre,terrain:walls,radius:source.radius,markerRadius:source.markerRadius,
      before:stops[0],best,stops,blocked};
  }
  if (node) module.exports = {compare};
  else root.WHGameReach = {compare};
})(typeof globalThis !== "undefined" ? globalThis : this);
