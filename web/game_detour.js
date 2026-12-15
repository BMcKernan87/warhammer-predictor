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

  // VTT terrain.intersectsFootprint clips the centre line against a
  // rectangle expanded on both axes. Its corners are square, even with
  // round bases. Keep the same pixel scale, inclusive edges and parallel
  // tolerance, but also return where the centre first enters the box.
  function entry(a,b,r,t) {
    let first = 0, last = 1;
    for (const [axis,lo,hi] of [[0,t.x,t.x+t.w],[1,t.y,t.y+t.h]]) {
      const start = a[axis]*20, delta = b[axis]*20-start;
      const min = lo*20-r*20, max = hi*20+r*20;
      if (Math.abs(delta) < 1e-9) {
        if (start < min || start > max) return null;
        continue;
      }
      const u = (min-start)/delta, v = (max-start)/delta;
      first = Math.max(first,Math.min(u,v));
      last = Math.min(last,Math.max(u,v));
      if (first > last) return null;
    }
    return first;
  }

  function prepare(scene, foeIds, terrain = null) {
    if (scene?.reason) return {reason:scene.reason};
    if (!scene?.own || !Array.isArray(scene.foes) || scene.foes.some(u => !u) || !Array.isArray(foeIds) ||
        foeIds.length > 15 || new Set(foeIds).size !== foeIds.length) return invalid();
    if (terrain !== null) {
      if (!Array.isArray(terrain) || !terrain.length || terrain.length > 24) return invalid();
      for (const t of terrain) {
        if (!t || typeof t.name !== "string" || !t.name.trim() || t.name.length > 80 ||
            ![t.x,t.y,t.w,t.h].every(Number.isFinite) || t.x < 0 || t.y < 0 ||
            t.w <= 0 || t.h <= 0 || t.x+t.w > 60 || t.y+t.h > 44) return invalid();
      }
    }
    if (!foeIds.length && !terrain) return {reason:"Choose at least one opposing unit."};
    const formation = models().formation(scene.own);
    if (!formation || formation.reason) return formation || invalid();
    if (!formation.coherent) return {reason:"Check coherency first. This formation already has a spacing problem."};
    const enemies = [], groups = [], seen = new Set(), api = screen();
    let board = {game:scene.own.game,friends:api.discs(scene.own)};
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
    return {...board,enemies,groups,terrain:terrain?.map(({name,x,y,w,h},i) => ({name,x,y,w,h,n:i+1})) || []};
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
    if ((!board?.groups?.length && !board?.terrain?.length) || !board.friends?.length || !point(end) || !point(via) ||
        !distance(origin,end) || !distance(origin,via) || !distance(via,end)) return invalid();
    const {friends,groups,range} = board, api = screen();
    const nearer = (a,b) => !a || b.gap < a.gap ? b : a;
    let start, engaged = false;
    function segment(from,to) {
      const hits = new Set();
      const length = distance(from,to);
      let closest, obstacle;
      for (const m of friends) {
        const mover = from === origin ? m : {...m,pos:shift(m.pos,from)};
        const destination = shift(m.pos,to);
        if (!api.inside(destination,m.r))
          return {reason:"The trial base extends off the board. Shorten the line or change direction."};
        for (const t of board.terrain) {
          const fraction = entry(mover.pos,destination,m.r,t);
          if (fraction === null || (obstacle && fraction >= obstacle.fraction)) continue;
          const point = mover.pos.map((x,i) => x + fraction*(destination[i]-x));
          obstacle = {fraction,point,mover,terrain:t,distance:length*fraction};
        }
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
      return {length,obstacle,blocked:!!obstacle || !!hits.size,screened:!!hits.size,hits:[...hits],closest};
    }
    const line = segment(origin,end), first = segment(origin,via), second = segment(via,end);
    for (const leg of [line,first,second]) if (leg.reason) return leg;
    const direct = {...line,segments:[line]};
    const obstacle = first.obstacle || (second.obstacle && {...second.obstacle,distance:first.length+second.obstacle.distance});
    const detour = {obstacle,blocked:first.blocked || second.blocked,length:first.length+second.length,screened:first.screened || second.screened,
      hits:[...new Set([...first.hits,...second.hits])],closest:nearer(first.closest,second.closest),segments:[first,second]};
    return {engaged,start,direct,detour};
  }
  // Keep the same destination and check the entire selected formation.
  // Smallest absolute bend gives the shortest of these symmetric routes.
  function alternative(board,direction,length) {
    for (let size=1;size<=12;size++) for (const bend of [-size,size]) {
      const {end,via} = offsets(direction,length,bend);
      const route = compare(board,end,via).detour;
      if (route && !route.blocked) return {bend,length:route.length};
    }
    return null;
  }
  const api = {prepare,offsets,compare,alternative};
  if (node) module.exports = api;
  else root.WHGameDetour = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
