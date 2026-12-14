/* Compare two translations of one VTT formation. All living centres follow
 * the same offsets, so every internal gap and coherency link stays fixed. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const invalid = () => ({reason:"Unresolved. Check the selected formations at this step."});
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const shift = (point,delta) => [point[0]+delta[0],point[1]+delta[1]];

  function prepare(scene, foeIds) {
    if (scene?.reason) return {reason:scene.reason};
    if (!scene?.own || !Array.isArray(scene.foes) || scene.foes.some(u => !u) || !Array.isArray(foeIds) ||
        foeIds.length > 15 || new Set(foeIds).size !== foeIds.length) return invalid();
    if (!foeIds.length) return {reason:"Choose at least one opposing unit."};
    const formation = models().formation(scene.own);
    if (!formation || formation.reason) return formation || invalid();
    if (!formation.coherent) return {reason:"Check coherency first. This formation already has a spacing problem."};
    const enemies = [], groups = [], seen = new Set(), api = screen();
    let board;
    for (const id of foeIds) {
      const selected = scene.foes.filter(u => u.unitId === id);
      if (!id || selected.length !== 1) return invalid();
      const [foe] = selected;
      board = api.pair(scene,id);
      if (!board || board.reason) return board || invalid();
      // A single pair cannot catch duplicate IDs or overlaps between foes.
      for (const m of foe.models) {
        if (seen.has(m.id)) return invalid();
        seen.add(m.id);
      }
      for (const a of board.enemies) for (const b of enemies)
        if (distance(a.pos,b.pos) < a.r+b.r-1e-9) return {reason:"Unresolved. Opposing bases overlap."};
      const group = board.enemies.map(m => ({...m,unitId:id,unitName:foe.unitName}));
      enemies.push(...group);
      groups.push(group);
    }
    return {...board,enemies,groups};
  }

  // Clockwise from up, in the export's upper-left coordinate system.
  // A positive bend turns right relative to the direction of travel.
  function offsets(direction,length,bend) {
    if (![direction,length,bend].every(Number.isInteger) || direction < 0 || direction > 7 ||
        length < 1 || length > 12 || !bend || Math.abs(bend) > 12) return invalid();
    const k = Math.SQRT1_2, [x,y] = [[0,-1],[k,-k],[1,0],[k,k],[0,1],[-k,k],[-1,0],[-k,-k]][direction];
    return {end:[x*length,y*length],via:[x*length/2-y*bend,y*length/2+x*bend]};
  }

  function compare(board,end,via) {
    if (board?.reason) return {reason:board.reason};
    const point = p => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
    const origin = [0,0];
    if (!board?.groups?.length || !board.friends?.length || !point(end) || !point(via) ||
        !distance(origin,end) || !distance(origin,via) || !distance(via,end)) return invalid();
    const {friends,groups,range} = board, api = screen();
    const nearer = (a,b) => !a || b.gap < a.gap ? b : a;
    let start, engaged = false;
    function segment(from,to) {
      const hits = new Set();
      let closest;
      for (const m of friends) {
        const mover = from === origin ? m : {...m,pos:shift(m.pos,from)};
        const destination = shift(m.pos,to);
        for (const enemies of groups) {
          // Keep per-foe results even when a closer screen hides another one.
          // Each leg uses the same closed-line, endpoint and tolerance checks.
          const trial = api.measure({friends:[mover],enemies,range},m.id,destination);
          if (!trial || trial.reason) return trial || invalid();
          if (from === origin) {
            start = nearer(start,trial.start);
            engaged ||= trial.engaged;
          }
          closest = nearer(closest,trial.path);
          if (trial.screened) hits.add(trial.path.enemy.unitId);
        }
      }
      return {length:distance(from,to),screened:!!hits.size,hits:[...hits],closest};
    }
    const line = segment(origin,end), first = segment(origin,via), second = segment(via,end);
    for (const leg of [line,first,second]) if (leg.reason) return leg;
    const direct = {...line,segments:[line]};
    const detour = {length:first.length+second.length,screened:first.screened || second.screened,
      hits:[...new Set([...first.hits,...second.hits])],closest:nearer(first.closest,second.closest),segments:[first,second]};
    return {engaged,start,direct,detour};
  }
  const api = {prepare,offsets,compare};
  if (node) module.exports = api;
  else root.WHGameDetour = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
