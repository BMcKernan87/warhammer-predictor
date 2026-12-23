/* Terrain for "Moves from where the game stands" (live_board.js). The player marks rectangular blocks; each blocks sight
 * completely and has to be walked around, except by groups that may move through it (walks). Single points, seen from above:
 * no heights, windows, bases or partial cover. A block that holds a group or a marker does not block that group's own lines.
 * Exposes WHLiveGround. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const paths = () => node ? require("./field_paths.js") : root.WHFieldPaths;
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const MARGIN = .25, STEPS = 16, eps = 1e-9;
  const holds = (w, p, pad = 0) => p[0] > w.x - pad + eps && p[0] < w.x + w.w + pad - eps && p[1] > w.y - pad + eps && p[1] < w.y + w.h + pad - eps;
  // does the open segment a-b pass through the inside of a rectangle? (grazing an edge does not count)
  function crosses(w, a, b) {
    let lo = 0, hi = 1;
    for (const [i, from, to] of [[0, w.x, w.x + w.w], [1, w.y, w.y + w.h]]) {
      const d = b[i] - a[i];
      if (Math.abs(d) < eps) { if (a[i] <= from + eps || a[i] >= to - eps) return false; continue; }
      const u = (from - a[i]) / d, v = (to - a[i]) / d;
      lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
    }
    return hi - lo > 1e-7;
  }
  // "x, y, width, depth" per line
  function parse(text, width, height) {
    const rows = String(text || "").split(/\n/).map(s => s.trim()).filter(Boolean), out = [];
    for (const [i, s] of rows.entries()) {
      const v = s.split(/[,\s]+/).map(Number);
      if (v.length !== 4 || !v.every(Number.isFinite) || v[0] < 0 || v[1] < 0 || v[2] <= 0 || v[3] <= 0 || v[0] + v[2] > width + eps || v[1] + v[3] > height + eps)
        return {error: `Line ${i + 1}: use four numbers in inches (from the left, from the top, width, depth) that fit on the ${width} by ${height} table.`};
      out.push({x: v[0], y: v[1], w: v[2], h: v[3]});
    }
    return out.length > 20 ? {error: "Use up to 20 blocks."} : {blocks: out};
  }
  function make({width, height, blocks}) {
    const graphs = new Map(), memo = new Map();
    const sees = (a, b) => !blocks.some(w => !holds(w, a) && !holds(w, b) && crosses(w, a, b));
    function graph(a, b) {
      const use = blocks.filter(w => !holds(w, a, MARGIN) && !holds(w, b, MARGIN)), key = use.map(w => blocks.indexOf(w)).join();
      if (!graphs.has(key)) graphs.set(key, paths().prepare({width, height, terrain: use, clearance: MARGIN}));
      return graphs.get(key);
    }
    const clamp = p => [Math.max(MARGIN, Math.min(width - MARGIN, p[0])), Math.max(MARGIN, Math.min(height - MARGIN, p[1]))];
    // the way a group walks from a to b: {points, distance}, or null when the blocks close it off
    function path(a, b, walks) {
      if (walks) return {points: [a, b], distance: dist(a, b)};
      const p = clamp(a), q = clamp(b);
      return graph(p, q).route(p, q);
    }
    const walk = (a, b, walks) => { const r = path(a, b, walks); return r ? r.distance : Infinity; };
    /* The closest place to a target from which it can be seen, among where the group stands and points up to its Move away
     * (16 directions counted from the target's, half and full distance). null: nothing sampled sees it. */
    function firing(from, target, move, walks) {
      const key = [from, target, move, walks].join("|"); if (memo.has(key)) return memo.get(key);
      let best = sees(from, target) ? {pos: from, d: dist(from, target), moved: 0} : null;
      for (const r of move > 0 ? [move, move / 2] : []) for (let i = 0; i < STEPS; i++) {
        const turn = Math.atan2(target[1] - from[1], target[0] - from[0]) + i * 2 * Math.PI / STEPS;
        const p = [from[0] + r * Math.cos(turn), from[1] + r * Math.sin(turn)], d = dist(p, target);
        if (best && d >= best.d - eps || p[0] < MARGIN || p[1] < MARGIN || p[0] > width - MARGIN || p[1] > height - MARGIN) continue;
        if (blocks.some(w => holds(w, p, MARGIN)) || !sees(p, target)) continue;
        const moved = walk(from, p, walks);
        if (moved > move + 1e-6) continue;
        best = {pos: p, d, moved};
      }
      memo.set(key, best); return best;
    }
    /* The nearest place within r of a goal that a group can stand on: {pos, d: the way walked, at: how far from the goal}, or null.
     * Tries the straight line first, then rings round the goal. */
    function reach(from, goal, r, walks) {
      const key = ["r", from, goal, r, walks].join("|"); if (memo.has(key)) return memo.get(key);
      const turn = Math.atan2(from[1] - goal[1], from[0] - goal[0]); let best = null;
      for (const k of [1, .66, .33, 0]) for (let i = 0; i < (k ? 24 : 1); i++) {
        const a = turn + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12, p = [goal[0] + r * k * Math.cos(a), goal[1] + r * k * Math.sin(a)];
        if (p[0] < MARGIN || p[1] < MARGIN || p[0] > width - MARGIN || p[1] > height - MARGIN || blocks.some(w => holds(w, p, walks ? 0 : MARGIN))) continue;
        if (best && dist(from, p) >= best.d - eps) continue;
        const d = walk(from, p, walks); if (!best || d < best.d - eps) best = {pos: p, d, at: dist(p, goal)};
      }
      if (best && !Number.isFinite(best.d)) best = null;
      memo.set(key, best); return best;
    }
    const inside = p => blocks.some(w => holds(w, p, MARGIN));
    return {blocks, sees, path, walk, firing, reach, inside, along: (route, budget) => paths().advance(route, Math.max(0, budget))};
  }
  const api = {make, parse, crosses, holds};
  if (node) module.exports = api; else root.WHLiveGround = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
