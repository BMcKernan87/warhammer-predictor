/* Compare two translations of one VTT formation. All living centres follow
 * the same offsets, so every internal gap and coherency link stays fixed. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const traffic = () => node ? require("./game_traffic.js") : root.WHGameTraffic;
  const invalid = () => ({reason:"Unresolved. Check the selected formations at this step."});
  const validBudget = n => Number.isFinite(n) && n >= .5 && n <= 24 && Number.isInteger(n*2);
  const budgetError = () => ({reason:"Choose a movement budget from 0.5″ to 24″ in half-inch steps."});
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

  function prepare(scene, foeIds, terrain = null, allyIds = [], budget = null) {
    if (budget !== null && !validBudget(budget)) return budgetError();
    return boardFor(scene,foeIds,terrain,allyIds,budget);
  }

  function boardFor(scene, foeIds, terrain, allyIds, budget) {
    if (scene?.reason) return {reason:scene.reason};
    if (!scene?.own || !Array.isArray(scene.foes) || scene.foes.some(u => !u) || !Array.isArray(foeIds) ||
        !Array.isArray(allyIds) || foeIds.length+allyIds.length > 15 ||
        new Set([...foeIds,...allyIds]).size !== foeIds.length+allyIds.length) return invalid();
    if (terrain !== null) {
      if (!Array.isArray(terrain) || !terrain.length || terrain.length > 24) return invalid();
      for (const t of terrain) {
        if (!t || typeof t.name !== "string" || !t.name.trim() || t.name.length > 80 ||
            ![t.x,t.y,t.w,t.h].every(Number.isFinite) || t.x < 0 || t.y < 0 ||
            t.w <= 0 || t.h <= 0 || t.x+t.w > 60 || t.y+t.h > 44) return invalid();
      }
    }
    if (!foeIds.length && !allyIds.length && !terrain) {
      if (scene.foes.length) return {reason:"Choose at least one opposing unit."};
      if (budget === null) return budgetError();
    }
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
    const selected = allyIds.length ? traffic().prepare(scene,allyIds) : {allies:[]};
    if (selected.reason) return selected;
    const {allies} = selected;
    if (allyIds.length && enemies.length) {
      // The two pair checks cannot catch collisions across opposing blockers.
      for (const u of scene.allies) if (allyIds.includes(u?.unitId) && u.models.some(m => seen.has(m.id))) return invalid();
      for (const a of allies) for (const b of enemies)
        if (distance(a.pos,b.pos) < a.r+b.r-1e-9) return {reason:"Unresolved. Friendly and opposing bases overlap."};
    }
    return {...board,enemies,groups,allies,terrain:terrain?.map(({name,x,y,w,h},i) => ({name,x,y,w,h,n:i+1})) || []};
  }

  // Clockwise from up, in the export's upper-left coordinate system.
  const k = Math.SQRT1_2, vectors = [[0,-1],[k,-k],[1,0],[k,k],[0,1],[-k,k],[-1,0],[-k,-k]];
  function translation(direction,length) {
    if (!Number.isInteger(direction) || direction < 0 || direction > 7 ||
        !Number.isInteger(length) || length < 1 || length > 12) return invalid();
    const [x,y] = vectors[direction];
    return {end:[x*length,y*length]};
  }
  // A positive bend turns right relative to the direction of travel.
  function offsets(direction,length,bend) {
    const {end} = translation(direction,length);
    if (!end || !Number.isInteger(bend) || !bend || Math.abs(bend) > 12) return invalid();
    const [x,y] = vectors[direction];
    return {end,via:[end[0]/2-y*bend,end[1]/2+x*bend]};
  }

  function compare(board,end,via,budget = null) {
    if (budget !== null && !validBudget(budget)) return budgetError();
    return paths(board,end,via,budget,"both");
  }

  // A single committed order checks every revealed unit but only its own
  // route. A disputed or off-board *other* route cannot invalidate it.
  function order(scene,terrain,end,via,budget) {
    const own = scene?.own, foes = scene?.foes, allies = scene?.allies ?? [];
    const recorded = own?.version === 2 && budget === own.movement?.allowance &&
      Number.isFinite(budget) && budget > 0 && budget <= 1006;
    if (budget !== 0 && !recorded && !validBudget(budget))
      return {invalid:true,reason:"Use a practice allowance from 0″ to 24″ in half-inch steps or the recorded allowance."};
    if (!Array.isArray(terrain) || terrain.length > 24 || !Array.isArray(foes) ||
        !Array.isArray(allies) || foes.length + allies.length > 15) return {...invalid(),invalid:true};
    const ids = units => units.map(u => u?.unitId);
    const board = boardFor({own,foes,allies},ids(foes),terrain.length ? terrain : null,ids(allies),budget);
    if (board.reason) return {...board,invalid:true};
    if (via === null && end?.[0] === 0 && end?.[1] === 0) return {length:0,remaining:budget,blocked:false};
    if (own.version === 2) board.terrain = board.terrain.filter(t => terrain[t.n-1].kind !== "decorative");
    const kind = via === null ? "direct" : "detour";
    const result = paths(board,end,via,budget,kind);
    return result.reason ? result : result[kind];
  }

  function paths(board,end,via,budget,kind) {
    if (board?.reason) return {reason:board.reason};
    const point = p => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
    const origin = [0,0];
    if (!Array.isArray(board?.groups) || !Array.isArray(board.terrain) || !board.friends?.length ||
        (!board.groups.length && !board.terrain.length && !board.allies?.length && budget === null) ||
        !point(end) || !distance(origin,end) ||
        (kind !== "direct" && (!point(via) || !distance(origin,via) || !distance(via,end)))) return invalid();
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
          return {offBoard:true,reason:"The trial base extends off the board. Shorten the line or change direction."};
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
      const collision = board.allies?.length ? traffic().segment(board,from,to) : null;
      if (collision?.reason) return collision;
      return {length,obstacle,traffic:collision,blocked:!!obstacle || !!hits.size || !!collision,
        screened:!!hits.size,hits:[...hits],closest};
    }
    const line = kind !== "detour" && segment(origin,end);
    const first = kind !== "direct" && segment(origin,via);
    const second = kind !== "direct" && segment(via,end);
    for (const leg of [line,first,second]) if (leg.reason) return leg;
    // VTT aiFormationMovement allows 0.001 px on the full polyline at
    // 20 px/in. Preserve the signed difference, even inside that tolerance.
    function route(trial) {
      const overBudget = budget !== null && trial.length*20 > budget*20+.001;
      return {...trial,blocked:trial.blocked || overBudget,overBudget,
        remaining:budget === null ? null : budget-trial.length};
    }
    const direct = line && route({...line,segments:[line]});
    if (kind === "direct") return {direct};
    const obstacle = first.obstacle || (second.obstacle && {...second.obstacle,distance:first.length+second.obstacle.distance});
    const detour = route({obstacle,traffic:first.traffic || second.traffic,blocked:first.blocked || second.blocked,
      length:first.length+second.length,screened:first.screened || second.screened,
      hits:[...new Set([...first.hits,...second.hits])],closest:nearer(first.closest,second.closest),segments:[first,second]});
    return {engaged,start,direct,detour};
  }
  // Keep the same destination and check the entire selected formation.
  // Smallest absolute bend gives the shortest of these symmetric routes.
  function shortest(board,direction,length,budget,includeDirect) {
    for (let size=1;size<=12;size++) for (const bend of [-size,size]) {
      const {end,via} = offsets(direction,length,bend);
      const trial = compare(board,end,via,budget);
      if (trial.reason) continue;
      // Even a direct suggestion needs a gradable bend so reopening it
      // in the comparison never presents an off-board or disputed pair.
      const route = includeDirect && !trial.direct.blocked ? "direct" : "detour";
      const result = trial[route];
      if (!result.blocked) return {length,bend,route,distance:result.length,remaining:result.remaining};
      if (result.overBudget || trial.engaged) return null;
    }
    return null;
  }
  function alternative(board,direction,length) {
    const best = shortest(board,direction,length,null,false);
    return best && {bend:best.bend,length:best.distance};
  }
  function recommendation(board,direction,length,budget) {
    if (!board || board.reason || !validBudget(budget) || translation(direction,length).reason) return null;
    // No path can be shorter than the direct line. Never extend the
    // requested distance or change direction to claim a clear route.
    for (let n=Math.min(length,Math.floor(budget));n>=1;n--) {
      const best = shortest(board,direction,n,budget,true);
      if (best) return best;
    }
    return null;
  }
  const api = {prepare,translation,offsets,compare,alternative,recommendation,entry,order};
  if (node) module.exports = api;
  else root.WHGameDetour = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
