/* Pairwise VTT movement practice. Only recorded, revealed placements enter
 * the exercise. No hypothetical endpoint goes back to the replay. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
  const radius = m => m.base.widthMm / 50.8;
  const inside = ([x,y],r) => x >= r-1e-7 && x <= 60-r+1e-7 && y >= r-1e-7 && y <= 44-r+1e-7;
  const unavailable = reason => ({reason});
  function read(g,step,unitId) {
    const own = models().inspect(g,step,unitId);
    if (!own || own.reason || !["A","B"].includes(own.side) || !own.models.some(m => m.hp))
      return unavailable("No living source unit to inspect.");
    // Enumerate the revealed deltas, never the complete roster. In AoS a
    // unit may have a roster entry long before its first deployment.
    const placed = new Set();
    for (let i=0; i<=step; i++) {
      const f = i ? g.events[i-1] : g.vtt.initial;
      for (const c of f.modelChanges) {
        if (!c?.unitId) return unavailable("Unresolved source placement.");
        placed.add(c.unitId);
        if (placed.size > 16) return unavailable("Unresolved source roster.");
      }
    }
    const foes = [], allies = [];
    for (const id of placed) {
      if (id === unitId) continue;
      const u = models().inspect(g,step,id);
      if (!u || u.reason || !u.models.some(m => m.hp)) continue;
      if (u.side === own.side) allies.push(u);
      else if (u.side === "A" || u.side === "B") foes.push(u);
    }
    return {own,foes,allies,...(foes.length ? {} : unavailable("No opposing formation with a confirmed living model at this step."))};
  }

  function discs(unit) {
    return unit.models.flatMap((m,i) => m.hp > 0 ? [{id:m.id,n:i+1,pos:m.pos.slice(),r:radius(m),mm:m.base.widthMm}] : []);
  }
  function pair(scene,id) {
    if (!scene?.own || !Array.isArray(scene.foes)) return null;
    const {own} = scene, foe = scene.foes.find(u => u.unitId === id);
    if (!foe || !models().validModels(own,0) || !models().validModels(foe,0) ||
        !["A","B"].includes(own.side) || foe.unitId === own.unitId || foe.side !== (own.side === "A" ? "B" : "A") ||
        foe.game !== own.game || foe.step !== own.step) return null;
    // read() supplies both snapshots from the same source. Validate discs
    // separately from the unrelated same-unit coherency span calculation.
    const ids = new Set();
    for (const unit of [own,foe]) for (const m of unit.models) {
      if (ids.has(m.id)) return null;
      ids.add(m.id);
      if (!m.hp) continue;
      if (m.base?.shape !== "round" || m.base.widthMm !== m.base.heightMm ||
          !Number.isFinite(m.base.widthMm) || m.base.widthMm < 5 || m.base.widthMm > 300)
        return unavailable("Unresolved. Both units need round bases for every living model.");
      if (!Array.isArray(m.pos) || m.pos.length !== 2 || !m.pos.every(Number.isFinite) ||
          !inside(m.pos,radius(m))) return null;
    }
    const friends = discs(own), enemies = discs(foe), all = friends.concat(enemies);
    if (!friends.length || !enemies.length) return null;
    for (const [i,a] of all.entries()) for (const b of all.slice(i+1))
      if (distance(a.pos,b.pos) < a.r+b.r-1e-9)
        return unavailable("Unresolved. Recorded bases overlap.");
    return {game:own.game,range:own.game === "40k" ? 2 : 3,friends,enemies};
  }

  // VTT legalMovement.crossesEnemyRange projects onto the entire segment.
  // Work in exported inches. A hold has a single closest point.
  function nearest(mover, enemies, end) {
    const [x,y] = mover.pos, dx = end[0]-x, dy = end[1]-y, d2 = dx*dx+dy*dy;
    let best;
    for (const enemy of enemies) {
      const t = d2 < 1e-10/400 ? 0 : Math.max(0,Math.min(1,
        ((enemy.pos[0]-x)*dx+(enemy.pos[1]-y)*dy)/d2));
      const point = [x+t*dx,y+t*dy];
      const gap = distance(point,enemy.pos)-mover.r-enemy.r;
      if (!best || gap < best.gap) best = {gap,point,enemy,mover};
    }
    return best;
  }
  function measure(board,modelId,end) {
    if (!board || board.reason) return null;
    const {friends,enemies,range} = board, mover = friends.find(m => m.id === modelId);
    if (!mover || !Array.isArray(end) || end.length !== 2 || !end.every(Number.isFinite)) return null;
    if (!inside(end,mover.r)) return unavailable("The trial base extends off the board. Shorten the line or change direction.");
    const start = friends.map(m => nearest(m,enemies,m.pos)).reduce((a,b) => a.gap <= b.gap ? a : b);
    const moving = nearest(mover,enemies,mover.pos);
    const path = nearest(mover,enemies,end);
    const finish = nearest({...mover,pos:end},enemies,end);
    // Movement uses a strict 0.001 pixel margin at 20 pixels per inch.
    // Melee checks include a 1e-6 inch tolerance. Withhold disputed calls.
    const limit = range - 0.001/20;
    if ([start,moving,path,finish].some(p => p.gap >= limit-1e-12 && p.gap <= range+1e-6+1e-12))
      return unavailable("Too close to the practice boundary. Movement and melee checks can disagree here.");
    return {start,moving,path,finish,engaged:start.gap < limit,screened:path.gap < limit,
      endsInside:finish.gap < limit,startsInside:moving.gap < limit};
  }
  const api = {read,pair,measure,discs,inside};
  if (node) module.exports = api;
  else root.WHGameScreen = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
