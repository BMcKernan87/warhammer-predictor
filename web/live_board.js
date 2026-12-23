/* Moves from the game as it stands (22 December list, item 10). You say where each group is, what it has lost, the round,
 * whose turn it is and the score; the page ranks moves for the player whose turn it is.
 *
 * What it uses: the same damage maths as the Army breakdown (via WHGauntlet.engine), scaled to what is left of each group,
 * the deployment card's markers, Move, ranged reach, charge odds and Objective Control / Control.
 * Terrain is open ground unless the player marks blocks (live_ground.js): those stop sight and are walked around.
 * What it leaves out, and says so: a group is one point, no heights or cover, losses are spread evenly over a group's weapons, and only one group moves at a time. The order is a stated points
 * heuristic (every factor is shown), not a prediction. Exposes WHLive. */
(function (root) {
  "use strict";
  const VERSION = "live-board-3";
  const CONTROL = 3;          // a marker is contested from within 3" in both games
  const KEY = "wh-live-v1";
  const W = {take: 4, deny: 2, leave: 4, damage: 5, clear: 3, keep: 6, arrive: 3, exposed: 2};
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const pct = v => Math.round(v * 100) + "%", r1 = v => Math.round(v * 10) / 10;
  const other = s => s === "A" ? "B" : "A";
  const LG = () => typeof module !== "undefined" && module.exports ? require("./live_ground.js") : root.WHLiveGround;
  // the board's terrain, prepared once per board object; null on open ground
  const grounds = new WeakMap();
  const groundOf = b => { if (!b.blocks || !b.blocks.length || !LG()) return null; if (!grounds.has(b)) grounds.set(b, LG().make({width: b.width, height: b.height, blocks: b.blocks})); return grounds.get(b); };
  // chance that n dice reach a number (some AoS units roll three for a charge)
  const pCharge = (need, n = 2) => { if (n === 2) return p2d6(need); let c = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let d = 1; d <= 6; d++) if (a + b + d >= need) c++; return c / 216; };
  /* Groups that move through blocks: AoS FLY; in 40K, when the blocks are dense terrain, groups whose every model is INFANTRY,
   * BEASTS, SWARM or MOBILE (core rules, December 2026 update). */
  function walksThrough(x, game, dense) {
    if (game === "aos") return !!x.U.fly;
    const kw = (x.U.members || []).map(m => ((m.unit || m).keywords || []).map(k => String(k).toUpperCase()));
    return !!dense && kw.length > 0 && kw.every(k => k.some(v => /^(INFANTRY|BEASTS?|SWARMS?|MOBILE)$/.test(v)));
  }
  const p2d6 = need => { if (need <= 2) return 1; if (need > 12) return 0; let c = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) c++; return c / 36; };
  const pD6 = need => need <= 0 ? 1 : need > 6 ? 0 : (7 - Math.max(1, Math.ceil(need))) / 6;

  function rangesOf(x, game) {
    const ws = game === "aos" ? x.U.weapons : x.U.weapons.flatMap(w => w.list);
    return Math.max(0, ...ws.filter(w => !w.melee).map(w => w.range || 0));
  }
  /* One group on the board. left: models left, or wounds left for a single model. Attacks scale with models only:
   * a wounded single model still attacks in full (its damaged profile is not read here). */
  function unit(x, side, st, game) {
    const single = x.models === 1, full = single ? x.defence.wounds : x.models;
    const left = st && st.where === "lost" ? 0 : Math.max(0, Math.min(full, st && st.left != null ? st.left : full));
    return {x, id: side + x.i, side, name: x.name, single, full, left, body: left / full, guns: single ? (left > 0 ? 1 : 0) : left / full,
      models: single ? (left > 0 ? 1 : 0) : left, oc: x.holds != null ? x.holds * (single ? (left > 0 ? 1 : 0) : left / full) : 0,
      move: x.move, range: rangesOf(x, game), points: x.points || 0, character: !x.single && x.U.lone !== false,
      dice: game === "aos" && x.U.traits && x.U.traits.chargeDice === 3 ? 3 : 2,
      pos: st && st.where === "table" && Array.isArray(st.pos) ? st.pos : null, reserve: !!(st && st.where === "reserve"), gone: left <= 0};
  }
  // expected share of what is left of T that one activation of U removes
  // (shooting: only the weapons that reach that far after a normal move)
  function hit(E, U, T, how, d = 0) {
    const v = E.volley(U.x, T.x, how === "ranged" ? Math.max(0, d - 1e-9) : 0)[how];
    return T.body > 0 ? Math.max(0, Math.min(1, v * U.guns / T.body)) : 0;
  }
  const coordinates = p => "(" + p.map(v => Math.round(v * 100) / 100).join(", ") + ') inches';
  // A sample can establish a possible point, never that an entire group fits.
  function* onMarker(board, g, centre, angle = 0) {
    const valid = p => p[0] >= 0 && p[1] >= 0 && p[0] <= (board.width ?? Infinity) && p[1] <= (board.height ?? Infinity) && !g?.inside(p);
    if (valid(centre)) yield centre;
    for (const radius of [CONTROL, CONTROL * .75, CONTROL * .5, CONTROL * .25]) for (let i = 0; i < 32; i++) {
      const a = angle + i * Math.PI / 16;
      const p = [centre[0] + radius * Math.cos(a), centre[1] + radius * Math.sin(a)];
      if (valid(p)) yield p;
    }
  }
  function approach(board, g, U, centre, way) {
    if (dist(U.pos, centre) > U.move + 6 + CONTROL) return null;
    const angle = Math.atan2(U.pos[1] - centre[1], U.pos[0] - centre[0]);
    let best;
    for (const to of onMarker(board, g, centre, angle)) {
      const straight = dist(U.pos, to);
      if (straight > U.move + 6 || best && straight >= best.d) continue;
      const d = Math.max(straight, way(U, to));
      if (d <= U.move + 1e-9) return {to, d};
      if (d <= U.move + 6 && (!best || d < best.d)) best = {to, d};
    }
    return best;
  }
  function landing(board, g, m, foes) {
    let best;
    for (const to of onMarker(board, g, m.pos)) {
      const gap = Math.min(Infinity, ...foes.map(t => dist(t.pos, to)));
      if (gap > board.gap + 1e-9 && (!best || gap > best.gap)) best = {to, gap};
    }
    return best;
  }
  function control(markers, units) {
    return markers.map(m => {
      const near = s => units.filter(u => u.side === s && u.pos && !u.gone && dist(u.pos, m.pos) <= CONTROL + 1e-9);
      const sum = s => Math.round(near(s).reduce((t, u) => t + u.oc, 0) * 10) / 10, A = sum("A"), B = sum("B");
      return {...m, A, B, holder: A === B ? null : A > B ? "A" : "B", near: {A: near("A"), B: near("B")}};
    });
  }
  /* The best one enemy activation could do to U standing at p next turn, among enemies on the table:
   * shooting after a normal move, or a charge weighted by its chance. */
  function danger(E, U, p, foes, game, er, g) {
    let best = null;
    for (const T of foes) {
      if (T.move == null) continue;
      const {d, seen} = aim(g, T, p), shoot = seen && T.range && d <= T.range + 1e-9 ? hit(E, T, U, "ranged", d) : 0;
      const pc = pCharge(chargeNeed((g ? g.walk(T.pos, p, T.walks) : dist(T.pos, p)) - T.move, game, er), T.dice), fight = pc * hit(E, T, U, "melee"), v = Math.max(shoot, fight);
      if (v > 0 && (!best || v > best.v)) best = {v, by: T.name, from: T.pos};
    }
    return best;
  }
  // 40K charge odds elsewhere on the page use the full gap; AoS ends within 1/2"
  const chargeNeed = (gap, game, er) => Math.max(0, Math.ceil((game === "aos" ? gap - er : gap) - 1e-9));

  // All distances here are measured from the actual firing point.
  function aim(g, U, p) {
    const d = dist(U.pos, p), move = U.move || 0;
    if (g) {
      const f = g.firing(U.pos, p, move, U.walks);
      return f ? {...f, seen: true, stay: g.sees(U.pos, p)} : {seen: false, d: Math.max(0, d - move)};
    }
    const moved = Math.max(0, Math.min(move, d));
    return {pos: U.pos.map((v, i) => v + (p[i] - v) * moved / (d || 1)), d: d - moved, seen: true, moved, stay: true};
  }
  // Prefer staying put if all the same damage is available. On an open
  // table stop as soon as the shortest contributing weapon can fire.
  function firePlan(g, U, T, E, look, share, game) {
    const from = dist(U.pos, T.pos);
    const stay = look.stay && from <= U.range ? hit(E, U, T, "ranged", from) : 0;
    if (stay >= share) return {to: U.pos, moved: 0, distance: from, stay};
    if (!g) {
      const guns = game === "aos" ? U.x.U.weapons : U.x.U.weapons.flatMap(w => w.list);
      const ranges = new Set(guns.filter(w => !w.melee && w.range >= look.d - 1e-9 && w.range < from).map(w => w.range));
      for (const d of [...ranges].sort((a, b) => b - a)) if (hit(E, U, T, "ranged", d) >= share) {
        return {to: U.pos.map((v, i) => v + (T.pos[i] - v) * (from - d) / from), moved: from - d, distance: d, stay};
      }
    }
    return {to: look.pos, moved: look.moved, distance: look.d, stay};
  }
  /* o: {game, E, units: {A: [engine units], B: [...]}, board: {markers: [{id, name, pos}], gap, er}, state} */
  function rank(o) {
    const {game, E, board, state: S} = o, side = S.turn === "B" ? "B" : "A", foe = other(side), round = Math.max(1, Math.min(5, S.round || 1)), g = groundOf(board), unseen = [];
    const all = ["A", "B"].flatMap(s => o.units[s].map((x, i) => ({...unit({...x, i: i + 1}, s, S.units && S.units[s + (i + 1)], game), walks: !!g && walksThrough(x, game, board.dense)})));
    const way = (U, p) => g ? g.walk(U.pos, p, U.walks) : dist(U.pos, p), bends = (U, p) => way(U, p) > dist(U.pos, p) + .05 ? " round the terrain" : "";
    const mine = all.filter(u => u.side === side && !u.gone), foes = all.filter(u => u.side === foe && !u.gone && u.pos);
    const marks = control(board.markers, all), out = [], total = all.filter(u => u.side === side).reduce((t, u) => t + u.points, 0) || 1;
    const lead = (S.score && S.score[side] || 0) - (S.score && S.score[foe] || 0), late = round >= 4;
    const push = lead < 0 && late ? 1.5 : 1, guard = lead > 0 && late ? 1.5 : 1;
    const mood = lead < 0 && late ? [`you are ${-lead} VP behind with ${6 - round} round${round === 5 ? "" : "s"} to score, so markers count half as much again`] : lead > 0 && late ? [`you are ${lead} VP ahead late on, so keeping units counts half as much again`] : [];
    const add = (kind, U, label, why, factors, act) => {
      const score = r1(factors.reduce((t, f) => t + f.pts, 0));
      if (score > .5) out.push({kind, unit: U.name, id: U.id, label, why, factors: factors.filter(f => Math.abs(f.pts) >= .05).map(f => ({...f, pts: r1(f.pts)})), score, act: {id: U.id, ...act}});
    };
    const run = game === "aos" ? "run" : "advance";
    for (const U of mine.filter(u => u.pos)) {
      const standing = marks.find(m => dist(U.pos, m.pos) <= CONTROL), here = danger(E, U, U.pos, foes, game, board.er, g);
      const losing = standing && standing.holder === side && standing[side] - U.oc <= standing[foe];
      // 1. onto a marker
      if (U.oc > 0 && U.move) for (const m of marks) {
        if (dist(U.pos, m.pos) <= CONTROL) continue;
        const now = m[side], then = now + U.oc; if (m.holder === side || then < m[foe]) continue;
        const endpoint = approach(board, g, U, m.pos, way); if (!endpoint) continue;
        const {to, d} = endpoint, normal = d <= U.move + 1e-9;
        const p = normal ? 1 : pD6(d - U.move - 1e-9); if (p < .3) continue;
        const takes = then > m[foe], f = [];
        f.push({label: takes ? `takes ${m.name}: ${r1(then)} against ${r1(m[foe])}` : `contests ${m.name}: ${r1(then)} each`, pts: (takes ? W.take : W.deny) * p * push});
        if (m.holder === foe && takes) f.push({label: "the other side holds it now", pts: W.deny * p * push});
        if (losing && dist(to, standing.pos) > CONTROL + 1e-9) f.push({label: `gives up ${standing.name}`, pts: -W.leave * push});
        const at = danger(E, U, to, foes, game, board.er, g); if (at) f.push({label: `${at.by} can then remove about ${pct(at.v)} of it`, pts: -at.v * W.exposed * guard});
        const step = `${r1(d)}″${bends(U, to)} to ${coordinates(to)}, ${r1(dist(to, m.pos))}″ from the marker.`;
        add("marker", U, `Move ${U.name} onto ${m.name}`, step + (normal ? ` Within a ${U.move}″ move.` : ` Needs to ${run}, which gets there ${pct(p)} of the time, and then it can't normally shoot or charge.`), f, {to, moved: d, p, conditional: !normal});
      }
      // 2. at an enemy group
      for (const T of foes) {
        const look = aim(g, U, T.pos), d = look.d, far = way(U, T.pos), gap = far - (U.move || 0), can = U.range && d <= U.range + 1e-9 ? hit(E, U, T, "ranged", d) : 0, sh = look.seen ? can : 0;
        if (can >= .15 && !look.seen) unseen.push({id: U.id, unit: U.name, target: T.id, name: T.name});
        const pc = U.move ? pCharge(chargeNeed(gap, game, board.er), U.dice) : 0, fi = pc * hit(E, U, T, "melee"), v = Math.max(sh, fi); if (v < .15) continue;
        const shoot = sh >= fi, m = marks.find(k => dist(T.pos, k.pos) <= CONTROL), f = [];
        f.push({label: `removes about ${pct(shoot ? sh : hit(E, U, T, "melee"))} of what is left${shoot ? "" : `, if the charge works (${pct(pc)})`}`, pts: v * W.damage});
        if (T.points) f.push({label: `${T.name} is ${T.points} points`, pts: v * T.points / 100});
        if (m && m.holder === foe && m[foe] - T.oc <= m[side]) f.push({label: `clearing it frees ${m.name}`, pts: v * W.clear * push});
        const action = {target: T.id, how: shoot ? "shoot" : "charge", share: shoot ? sh : hit(E, U, T, "melee"), p: shoot ? 1 : pc, near: shoot ? null : T.pos};
        let why;
        if (shoot) {
          const {to, moved, distance, stay} = firePlan(g, U, T, E, look, sh, game);
          Object.assign(action, {to, moved, distance, stationaryShare: stay});
          why = `${moved ? 'Move ' + r1(moved) + '″ to ' : 'Stay at '}${coordinates(to)} and fire from ${r1(distance)}″.`;
          if (!look.stay) why += " It has to move first to see it past the terrain.";
          if (stay && moved) why += ` Standing still would remove about ${pct(stay)} instead.`;
          if (moved) {
            if (losing && dist(to, standing.pos) > CONTROL + 1e-9) f.push({label: `gives up ${standing.name}`, pts: -W.leave * push});
            const survivors = foes.filter(t => t !== T || sh < 1).map(t => t !== T || t.single ? t : {...t, guns: t.guns * (1 - sh)});
            const risk = danger(E, U, to, survivors, game, board.er, g);
            if (risk) {
              why += ` From here ${risk.by} can remove about ${pct(risk.v)} in reply.`;
              f.push({label: `exposed to ${risk.by} from the firing point`, pts: -risk.v * W.exposed * guard});
            }
          }
        } else {
          if (losing) f.push({label: `gives up ${standing.name}`, pts: -W.leave * pc});
          why = `${r1(far)}" away${bends(U, T.pos)}: a ${U.move}" move, then a charge${U.dice === 3 ? " on three dice" : ""} that works ${pct(pc)} of the time.`;
        }
        add("attack", U, `${shoot ? "Shoot" : "Charge"} ${T.name} with ${U.name}`, why, f, action);
      }
      // 3. out of danger
      if (here && here.v >= .5 && !losing && U.move && U.points / total >= .08)
        add("keep", U, `Get ${U.name} out of ${here.by}'s reach`, `${here.by} can remove about ${pct(here.v)} of what is left of it next turn where it stands.`,
          [{label: `it is ${pct(U.points / total)} of your army`, pts: here.v * U.points / total * 10 * W.keep / 6 * guard}], {away: here.from});
    }
    // 4. reserves
    const reserves = round >= 2 ? mine.filter(u => u.reserve && u.oc > 0) : [], landings = [];
    if (reserves.length && !board.terrainError && !all.some(u => u.side === foe && !u.gone && !u.reserve && !u.pos)) {
      for (const m of marks) {
        const point = m.holder !== side && landing(board, g, m, foes);
        if (point) landings.push({m, ...point});
      }
    }
    const checkReserve = reserves.length && !landings.length ? "No reserve point verified. Place all opposing groups, check terrain and measure the full footprint at the table." : "";
    for (const {m, to, gap} of landings) for (const U of reserves) {
      const then = m[side] + U.oc; if (then <= m[foe]) continue;
      add("arrive", U, `Bring ${U.name} in near ${m.name} if it fits`, `The gold diamond at ${coordinates(to)} ${foes.length ? "clears every enemy point by more than " + board.gap + '″ (nearest ' + r1(gap) + '″)' : "has no enemies on the table"}. Footprint unknown. Measure every base against the table edge, terrain and enemy models, and check arrival rules before placing.`,
        [{label: `takes ${m.name} if it fits, ${r1(then)} against ${r1(m[foe])}`, pts: W.arrive * push}, ...(m.holder === foe ? [{label: "the other side holds it now", pts: W.deny * push}] : [])], {to, conditional: true});
    }
    out.sort((a, b) => b.score - a.score);
    // the best option of each group first, at most two about one group
    const seen = {}, moves = out.filter(c => (seen[c.id] = (seen[c.id] || 0) + 1) <= 2).slice(0, 8);
    return {version: VERSION, side, round, lead, mood, moves, checkReserve, unseen, ground: !!g, markers: marks.map(m => ({id: m.id, name: m.name, pos: m.pos, A: m.A, B: m.B, holder: m.holder})),
      unplaced: all.filter(u => !u.gone && !u.pos && !u.reserve).map(u => u.id)};
  }
  /* The board after one move goes as hoped: the run or charge gets there and the attack does its average. A copy; the other player is next. */
  function apply(o, c) {
    const S = JSON.parse(JSON.stringify(o.state)), a = c.act, U = S.units[a.id] || (S.units[a.id] = {}), x = i => o.units[i[0]][+i.slice(1) - 1], move = x(a.id).move || 0;
    const step = (from, to, d) => { const L = dist(from, to) || 1, t = Math.max(-1, Math.min(1, d / L)); return [0, 1].map(i => Math.max(0, Math.min(i ? o.board.height || 999 : o.board.width || 999, from[i] + (to[i] - from[i]) * t))); };
    if (a.to) { U.pos = a.to.slice(); U.where = "table"; }
    const g = groundOf(o.board), W = g && walksThrough(x(a.id), o.game, o.board.dense);
    if (a.away) { let k = move, p = step(U.pos, a.away, -k); while (g && k > 0 && (g.inside(p) || g.walk(U.pos, p, W) > move + 1e-6)) p = step(U.pos, a.away, -(k = Math.max(0, k - 1))); U.pos = p; }
    if (a.target) {
      const T = S.units[a.target], tx = x(a.target), full = tx.models === 1 ? tx.defence.wounds : tx.models, left = T.left != null ? T.left : full;
      T.left = Math.max(0, Math.round(left * (1 - a.share))); if (!T.left) T.where = "lost";
      if (a.how === "charge") { const w = g && g.path(U.pos, a.near, W); U.pos = w ? g.along(w, w.distance - 1) : step(U.pos, a.near, dist(U.pos, a.near) - 1); }
    }
    S.turn = other(S.turn === "B" ? "B" : "A"); if (S.turn === (S.first || "A")) S.round = Math.min(5, S.round + 1);
    return S;
  }
  // the other player's best answers to a move, and what the move is worth once the best one is taken off
  function reply(o, c) {
    const r = rank({...o, state: apply(o, c)}), top = r.moves.filter(m => m.kind !== "keep");
    return {moves: top.slice(0, 3), net: r1(c.score - (top[0] ? top[0].score : 0)), markers: r.markers};
  }

  const rng = seed => { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  const mix = (a, R) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  /* A made-up position from the two lists: both armies start in their zones, each group has walked towards a marker for a turn or
   * two and some have losses. Returns the position, up to four moves to choose from, and the other side's answers to each. */
  function exercise(o, side, seed, inside) {
    for (let k = 0; k < 12; k++) {
      const R = rng(seed * 101 + k), b = o.board, g = groundOf(b), units = {}, round = 2 + Math.floor(R() * 3), turns = Math.min(2, round - 1);
      for (const s of ["A", "B"]) {
        const P = mix(spread(b.zones[s], inside, b.width, b.height, o.units[s].length), R);
        o.units[s].forEach((x, i) => {
          let p = P[i]; if (!p) return; const m = b.markers[Math.floor(R() * b.markers.length)].pos, d = dist(p, m), go = R() < .7 ? Math.min(d, (x.move || 0) * turns * (.6 + .4 * R())) : 0;
          p = p.map((v, j) => Math.round((v + (m[j] - v) * (d ? go / d : 0) + (R() - .5) * 4) * 2) / 2); p = [Math.max(1, Math.min(b.width - 1, p[0])), Math.max(1, Math.min(b.height - 1, p[1]))];
          for (let t = 0; g && g.inside(p) && t < 24; t++) { const q = p.map((v, j) => Math.max(1, Math.min((j ? b.height : b.width) - 1, v + (R() - .5) * (4 + t)))); p = q; }
          const full = x.models === 1 ? x.defence.wounds : x.models; units[s + (i + 1)] = {where: "table", pos: p, ...(R() < .35 ? {left: Math.max(1, Math.round(full * (.3 + .6 * R())))} : {})};
        });
      }
      const base = 8 * (round - 1), state = {round, turn: side, first: R() < .5 ? "A" : "B", score: {A: Math.round(base + R() * 12), B: Math.round(base + R() * 12)}, units};
      const seen = new Set(), all = rank({...o, state}).moves.filter(m => m.kind !== "keep" && !seen.has(m.id) && seen.add(m.id)).slice(0, 4);
      if (all.length < 3) continue;
      const options = all.map(m => ({...m, reply: reply({...o, state}, m)}));
      if (options.some(m => m.reply.moves.length < 2)) continue;
      return {state, seed, options: mix(options, R), best: options.reduce((a, c) => c.reply.net > a.reply.net ? c : a)};
    }
    return null;
  }
  const SCOPE = "Distances between single points, with no engagement or coherency checks. Marked terrain blocks stop sight completely and are walked around; heights, windows, partial cover and unmarked terrain are not counted. Losses are spread evenly over a group's weapons. One group moves at a time, and abilities, stratagems and commands are not used. The order is a points heuristic you can open up, not a prediction.";
  function text(R, o) {
    const nm = o.names, S = o.state, L = [`GAME AS IT STANDS (entered by the player). Round ${R.round}, ${nm[R.side]} to move. Score ${nm.A} ${S.score.A}, ${nm.B} ${S.score.B}.`];
    for (const m of R.markers) L.push(`- ${m.name}: ${nm.A} ${m.A}, ${nm.B} ${m.B}; ${m.holder ? nm[m.holder] + " holds it" : "nobody holds it"}.`);
    for (const s of ["A", "B"]) L.push(`${nm[s]}: ` + o.units[s].map((x, i) => { const u = S.units[s + (i + 1)] || {}; return `${x.name} (${u.where === "lost" ? "destroyed" : u.where === "reserve" ? "in reserve" : u.pos ? `at ${u.pos.map(v => Math.round(v)).join(",")}` : "not placed"}${u.left != null && u.where !== "lost" ? `, ${u.left} ${x.models === 1 ? "wounds" : "models"} left` : ""})`; }).join("; ") + ".");
    if (R.ground) L.push("Terrain blocks marked by the player are counted for sight and movement." + (R.unseen.length ? " Out of sight this turn: " + R.unseen.map(u => `${u.unit} to ${u.name}`).join("; ") + "." : ""));
    L.push("Page's options: " + R.moves.map((m, i) => `${i + 1}. ${m.label} (${m.why})`).join(" "), "Limits: " + SCOPE);
    L.push("Which move would you make first, what would the opponent do in reply, and what would change your mind?");
    return L.join("\n");
  }

  // evenly spaced starting places in a zone, nearest to the middle of the table first
  function spread(zone, inside, W0, H0, n) {
    const pts = []; for (let x = 2; x < W0; x += 4) for (let y = 2; y < H0; y += 4) if (inside(zone, x, y)) pts.push([x, y]);
    pts.sort((a, b) => dist(a, [W0 / 2, H0 / 2]) - dist(b, [W0 / 2, H0 / 2]));
    return Array.from({length: n}, (_, i) => pts.length ? pts[Math.floor(i * pts.length / n)] : null);
  }

  // ---------- the panel ----------
  /* ctx(): {game, key, names, match: {A, B}, deps, layouts: [names], layout (chosen name), board(name) -> {width, height, er, gap, zones: {A, B}, markers}, inside, esc, copy(text)} */
  // Table mode keeps a frozen pair of rosters for each game. Its score and clock
  // come from the score sheet on every visit, never from another board draft.
  const slot = c => c.event ? c.game + ":" + c.event.id : c.game;
  function draft(game, id) {
    try { return JSON.parse(root.localStorage.getItem(KEY) || "{}")[game + ":" + id] || null; }
    catch (_) { return null; }
  }
  function mount(host, ctx) {
    const c0 = ctx(), esc = c0.esc, doc = host.ownerDocument;
    let store; try { store = root.localStorage; } catch (_) {}
    let S = null, sel = null, res = null, fk = null, F = null, msg = "", drill = null, seed = Math.floor(Date.now() / 1000) % 100000;
    const boards = new Map();
    // the deployment card's board with the terrain chosen for it (one object per choice, so its routes are worked out once)
    function table(c, lay = S.lay) {
      const kind = S.terr || "open", key = JSON.stringify([c.game, lay, kind, kind === "own" ? S.rects : "", !!S.dense]); if (boards.has(key)) return boards.get(key);
      const b = c.board(lay); let blocks = [], error = "";
      if (kind === "practice" && c.practice) blocks = c.practice(b);
      if (kind === "own" && LG()) { const r = LG().parse(S.rects, b.width, b.height); blocks = r.blocks || []; error = r.error || ""; }
      const out = {...b, blocks, dense: S.dense !== false, terrainError: error}; if (boards.size > 12) boards.clear(); boards.set(key, out); return out;
    }
    const full = (c, state, lay) => ({game: c.game, E: F.E, units: F.units, board: table(c, lay), state});
    const load = () => { try { return JSON.parse(store.getItem(KEY) || "{}"); } catch (_) { return {}; } };
    const save = () => { try { const a = load(); a[slot(ctx())] = {...S, key: ctx().key}; store.setItem(KEY, JSON.stringify(a)); } catch (_) { msg = "Board changes could not be saved in this browser."; } };
    function facts(c) {
      if (fk === c.key) return F;
      const E = root.WHGauntlet.engine(c.game, c.deps); F = {E, units: {A: E.units(c.match.A), B: E.units(c.match.B)}}; fk = c.key; return F;
    }
    function start(c) {
      const old = load()[slot(c)];
      S = old && old.key === c.key ? old : {lay: c.layout || c.layouts[0], round: 1, turn: "A", score: {A: 0, B: 0}, units: {}};
      if (c.event) {
        const e = c.event;
        Object.assign(S, {gameId: e.id, pair: e.pair, round: e.round, turn: e.turn, score: {...e.score}});
        save();
      }
      if (!c.layouts.includes(S.lay)) S.lay = c.layouts[0];
      if (c.layout && c.layout !== S.lay && !(old && old.key === c.key)) S.lay = c.layout;
    }
    const list = s => F.units[s].map((x, i) => ({x, id: s + (i + 1)}));
    const st = id => S.units[id] || (S.units[id] = {where: "table", pos: null});
    function map(c, pos = S, marks = res && res.markers, still = false) {
      const b = table(c), st = id => pos.units[id] || {}, zone = (z, s) => z.blocks ? z.blocks.map(([x, y]) => `<rect x="${x * 15}" y="${y * 11}" width="15" height="11"/>`).join("") : `<polygon points="${z.poly.map(p => p.join(",")).join(" ")}"/>`;
      const tok = ["A", "B"].flatMap(s => list(s).map(({x, id}) => { const u = st(id); if (u.where !== "table" || !u.pos) return "";
        return `<g data-lv-tok="${id}" class="lv-t lv-${s.toLowerCase()}${sel === id ? " on" : ""}" transform="translate(${u.pos.join(" ")})"><title>${esc(id + " " + x.name)}</title><circle r="1.7"/><text y=".55" text-anchor="middle">${id}</text></g>`; })).join("");
      const mk = b.markers.map(m => { const h = marks && marks.find(k => k.id === m.id); return `<g transform="translate(${m.pos.join(" ")})" class="lv-m"><title>${esc(m.name)}</title><circle r="${CONTROL}"/><circle r=".5" class="dot"/>${h && h.holder ? `<text y="-1" text-anchor="middle">${h.holder}</text>` : ""}</g>`; }).join("");
      const pins = !still && res ? res.moves.filter(m => m.kind === "arrive" || m.act.moved).map(m =>
        `<path transform="translate(${m.act.to.join(" ")})" d="M0 -1L1 0 0 1 -1 0Z" fill="${m.kind === "arrive" ? "#ffcc56" : "#78dbe2"}" stroke="#251f0e" stroke-width=".16"><title>${esc(m.label)}</title></path>`).join("") : "";
      return `<svg class="lv-map${still ? " lv-still" : ""}" viewBox="0 0 ${b.width} ${b.height}" role="img" aria-label="Table from above, ${b.width} by ${b.height} inches.${still ? "" : " Choose a group in the lists, then tap where it is."}"><g class="lv-za">${zone(b.zones.A)}</g><g class="lv-zb">${zone(b.zones.B)}</g>${(b.blocks || []).map(w => `<rect class="lv-wall" x="${w.x}" y="${w.y}" width="${w.w}" height="${w.h}"><title>Terrain block, ${w.w} by ${w.h} inches</title></rect>`).join("")}${mk}${tok}${pins}</svg>`;
    }
    function rows(s, c) {
      return `<details class="lv-side" ${sel && sel[0] === s || !sel && s === "A" ? "open" : ""} data-lv-side="${s}"><summary><b>${esc(c.names[s])}</b> <span class="src">Army ${s}</span></summary><ul>${list(s).map(({x, id}) => {
        const u = st(id), one = x.models === 1, full = one ? x.defence.wounds : x.models;
        return `<li${sel === id ? ' class="on"' : ""}><button type="button" class="lnk" data-lv-pick="${id}" aria-pressed="${sel === id}">${id} ${esc(x.name)}</button>
          <span class="lv-ctl"><label><span class="sr">${esc(x.name)}: </span>${one ? "Wounds" : "Models"}<input type="number" inputmode="numeric" min="0" max="${full}" value="${u.where === "lost" ? 0 : u.left ?? full}" data-lv-left="${id}"> of ${full}</label>
          <label><span class="sr">${esc(x.name)} is </span><select data-lv-where="${id}"><option value="table"${u.where === "table" ? " selected" : ""}>${u.pos ? "On the table" : "Not placed"}</option><option value="reserve"${u.where === "reserve" ? " selected" : ""}>In reserve</option><option value="lost"${u.where === "lost" ? " selected" : ""}>Destroyed</option></select></label></span></li>`; }).join("")}</ul></details>`;
    }
    const replies = (c, m, side) => `<div class="lv-reply"><b>If it works, ${esc(c.names[other(side)])} can answer:</b>${m.reply.moves.length ? `<ol>${m.reply.moves.map(r => `<li>${esc(r.label)} <span class="mc-pts">${r.score}</span><div class="src">${esc(r.why)}</div></li>`).join("")}</ol><p class="src">Your move is worth ${m.score}; after their best answer ${m.reply.net}.</p>` : '<p class="src">No answer the page can name.</p>'}</div>`;
    const DRILL_NOTE = "A made-up position from your two lists. The page judges by its own points heuristic, looking one move and one reply ahead, assuming your move works. That is a view to argue with, not the right answer, so nothing is added to your practice record.";
    function drillHtml(c) {
      const D = drill, X = D.x; if (!X) return `<p class="src">The page could not build a position with enough choices from these lists.</p><div class="tools"><button type="button" class="lnk" data-lv-mode="game">Back to my game</button></div>`;
      const s = X.state.turn, o = other(s), mine = D.pick != null ? X.options[D.pick] : null, step = !mine ? 1 : D.guess == null ? 2 : 3;
      const names = side => list(side).map(({x, id}) => { const u = X.state.units[id] || {}; return `${id} ${esc(x.name)}${u.left != null ? ` (${u.left} of ${x.models === 1 ? x.defence.wounds + " wounds" : x.models})` : ""}`; }).join("; ");
      const guess = mine ? D.replies : [];
      const body = step === 1 ? `<p><b>1. Which move first?</b></p>${X.options.map((m, i) => `<button type="button" class="lv-opt" data-lv-choose="${i}">${esc(m.label)}</button>`).join("")}`
        : step === 2 ? `<p>You: <b>${esc(mine.label)}</b>. ${esc(mine.why)}</p><p><b>2. Say it works. What will ${esc(c.names[o])} do back?</b></p>${guess.map((m, i) => `<button type="button" class="lv-opt" data-lv-guess="${i}">${esc(m.label)}</button>`).join("")}`
        : `<p>${guess[D.guess].label === mine.reply.moves[0].label ? "You named the reply the page rates highest." : `The page rates another reply higher: <b>${esc(mine.reply.moves[0].label)}</b>.`} ${esc(mine.reply.moves[0].why)}</p>
          <p>${X.best === mine ? "After replies, your move is also the page's first choice." : `After replies the page would rather <b>${esc(X.best.label)}</b>.`}</p>
          <div class="scroll"><table><thead><tr><th>Move</th><th class="num">Worth</th><th>Their best reply</th><th class="num">After it</th></tr></thead><tbody>${X.options.slice().sort((a, b) => b.reply.net - a.reply.net).map(m => `<tr${m === mine ? ' class="on"' : ""}><td>${esc(m.label)}${m === mine ? " (yours)" : ""}</td><td class="num">${m.score}</td><td>${esc(m.reply.moves[0].label)} (${m.reply.moves[0].score})</td><td class="num">${m.reply.net}</td></tr>`).join("")}</tbody></table></div>
          <p><b>Ask yourself:</b> which of your groups does that reply hit, and could you have moved it, screened it or used it first?</p>`;
      return `<div class="lv-grid"><div>${map(c, X.state, D.marks, true)}</div><div><p>Round ${X.state.round}. ${esc(c.names[s])} (${s}) to move. Score A ${X.state.score.A}, B ${X.state.score.B}.</p>${body}
        <div class="tools"><button type="button" class="go sm" data-lv-next>${step === 3 ? "Next position" : "Another position"}</button><button type="button" class="lnk" data-lv-mode="game">Back to my game</button></div>
        <details><summary>Groups on the table</summary><p class="src">${names("A")}</p><p class="src">${names("B")}</p></details></div></div><p class="src">${esc(DRILL_NOTE)}</p>`;
    }
    function deal(c) {
      const x = exercise(full(c, null), S.turn, ++seed, c.inside);
      drill = {x, pick: null, guess: null, marks: x && rank(full(c, x.state)).markers};
    }
    function results(c) {
      if (!res) return "";
      return `<h4>${esc(c.names[res.side])}, round ${res.round}: moves to look at first</h4>${res.mood.length ? `<p class="src">Because ${esc(res.mood[0])}.</p>` : ""}
        ${res.checkReserve ? `<p class="note">${res.checkReserve}</p>` : ""}${res.moves.length ? `<ol class="mc-list">${res.moves.map((m, i) => `<li><b>${esc(m.label)}</b> <span class="mc-pts" title="page points">${m.score}</span><div class="src">${esc(m.why)}</div><details class="mc-why"><summary>Why this place</summary><ul>${m.factors.map(f => `<li>${esc(f.label)}: ${f.pts > 0 ? "+" : ""}${f.pts}</li>`).join("")}</ul></details>
          ${m.reply ? replies(c, m, res.side) : `<button type="button" class="lnk" data-lv-reply="${i}">See their best reply</button>`}</li>`).join("")}</ol>` : '<p class="src">No move the page can name from these places. Place more groups, or check that the right player is to move.</p>'}
        ${res.unseen && res.unseen.length ? `<p class="src">In range but out of sight, even after moving: ${res.unseen.slice(0, 6).map(u => `${esc(u.unit)} to ${esc(u.name)}`).join("; ")}${res.unseen.length > 6 ? `; and ${res.unseen.length - 6} more` : ""}.</p>` : ""}<p class="src">Markers now: ${res.markers.map(m => `${esc(m.name)} ${m.A} to ${m.B}`).join("; ")}.${res.unplaced.length ? ` ${res.unplaced.length} group${res.unplaced.length === 1 ? " is" : "s are"} not placed and not counted.` : ""}</p>
        <div class="tools"><button type="button" class="lnk" data-lv-copy>Copy this position as a question for Pip</button></div>`;
    }
    function draw() {
      const c = ctx(); if (!c.match.A.found.length || !c.match.B.found.length) { host.innerHTML = '<p class="src">Add both lists first.</p>'; return; }
      facts(c); if (!S || S.key && S.key !== c.key || S.game && S.game !== c.game) { start(c); res = null; sel = null; drill = null; }
      S.key = c.key; S.game = c.game;
      if (drill) { host.innerHTML = drillHtml(c); return; }
      const num = (k, v, lab, max) => `<label>${lab}<input type="number" inputmode="numeric" min="0" max="${max}" value="${v}" data-lv-set="${k}"></label>`;
      host.innerHTML = `<div class="tools"><button type="button" class="lnk" data-lv-mode="drill">Practise a move and their reply on a made-up position</button></div><div class="lv-top"><label>Table<select data-lv-set="lay">${c.layouts.map(n => `<option${n === S.lay ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
        <label>Round<select data-lv-set="round">${[1, 2, 3, 4, 5].map(n => `<option${n === +S.round ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>To move<select data-lv-set="turn">${["A", "B"].map(s => `<option value="${s}"${s === S.turn ? " selected" : ""}>${esc(c.names[s])} (${s})</option>`).join("")}</select></label>
        ${num("A", S.score.A, "Score A", 100)}${num("B", S.score.B, "Score B", 100)}</div>
        <details class="lv-terr"${S.terr && S.terr !== "open" ? " open" : ""}><summary>Terrain: ${S.terr === "practice" ? "practice blocks" : S.terr === "own" ? "my blocks" : "open ground"}</summary>
          <label>Terrain<select data-lv-set="terr">${[["open", "Open ground"], ...(c.practice ? [["practice", "Practice blocks (six, mirrored)"]] : []), ["own", "Blocks I mark"]].map(([v, l]) => `<option value="${v}"${v === (S.terr || "open") ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          ${S.terr === "own" ? `<label>One block per line, in inches: from the left, from the top, width, depth<textarea rows="4" spellcheck="false" data-lv-set="rects" placeholder="18, 24, 8, 4">${esc(S.rects || "")}</textarea></label>${table(c).terrainError ? `<p class="src" role="alert">${esc(table(c).terrainError)}</p>` : ""}` : ""}
          ${c.game === "40k" && S.terr && S.terr !== "open" ? `<label class="chk"><input type="checkbox" data-lv-set="dense"${S.dense !== false ? " checked" : ""}> The blocks are dense terrain: Infantry, Beasts, Swarm and Mobile groups walk through them</label>` : ""}
          <p class="src">${S.terr && S.terr !== "open" ? `A block stops sight completely and ${c.game === "aos" ? "groups without FLY walk round it" : "other groups walk round it"}. Leave out anything you can see over or through. ${S.terr === "practice" ? "These are not an official layout." : ""}` : "Mark the pieces that block sight and the page checks who can see whom and how far it is to walk round."}</p></details>
        <p class="src" role="status">${esc(msg || (sel ? `Tap the table where ${sel} is.` : "Choose a group, then tap the table where it is. Or start from the deployment zones and correct it."))}</p>
        <div class="lv-grid"><div>${map(c)}<div class="tools"><button type="button" class="go sm" data-lv-go>Rank my moves</button><button type="button" class="lnk" data-lv-spread>Place the rest in their zones</button><button type="button" class="lnk" data-lv-clear>Clear the table</button></div><div data-lv-res>${results(c)}</div></div><div>${rows("A", c)}${rows("B", c)}</div></div>
        <p class="src">${esc(SCOPE)}</p>`;
      if (c.event) {
        for (const input of host.querySelectorAll("[data-lv-set]")) {
          if (["A","B","round","turn"].includes(input.dataset.lvSet)) input.disabled = true;
        }
      }
      msg = "";
    }
    const changed = () => { res = null; save(); draw(); };
    host.addEventListener("click", e => {
      const c = ctx(), svg = e.target.closest("svg.lv-map"), b = e.target.closest("button");
      if (svg && drill) return;
      if (svg) {
        const t = e.target.closest("[data-lv-tok]");
        if (t && (!sel || t.dataset.lvTok === sel)) { sel = t.dataset.lvTok === sel ? null : t.dataset.lvTok; draw(); return; }
        if (!sel) return;
        const r = svg.getBoundingClientRect(), g = c.board(S.lay), at = [(e.clientX - r.left) / r.width * g.width, (e.clientY - r.top) / r.height * g.height].map(v => Math.round(v * 2) / 2);
        Object.assign(st(sel), {where: "table", pos: at});
        const ids = list(sel[0]).map(x => x.id), next = ids.slice(ids.indexOf(sel) + 1).find(id => st(id).where === "table" && !st(id).pos);
        msg = `${sel} placed.` + (next ? ` Next: tap where ${next} is.` : ""); sel = next || null; changed(); return;
      }
      if (!b) return; const d = b.dataset;
      if (d.lvPick) { sel = sel === d.lvPick ? null : d.lvPick; draw(); host.querySelector(`[data-lv-pick="${d.lvPick}"]`)?.focus({preventScroll: true}); }
      else if (d.lvGo !== undefined) { res = rank(full(c, S)); draw(); host.querySelector("[data-lv-res]").scrollIntoView?.({block: "nearest"}); }
      else if (d.lvReply && res) { const m = res.moves[+d.lvReply]; m.reply = reply(full(c, S), m); draw(); }
      else if (d.lvMode) { if (d.lvMode === "drill") deal(c); else drill = null; draw(); }
      else if (d.lvNext !== undefined) { deal(c); draw(); }
      else if (d.lvChoose) { drill.pick = +d.lvChoose; const m = drill.x.options[drill.pick]; drill.replies = mix(m.reply.moves, rng(seed)); draw(); }
      else if (d.lvGuess) { drill.guess = +d.lvGuess; draw(); }
      else if (d.lvSpread !== undefined) { const g = c.board(S.lay); for (const s of ["A", "B"]) { const L = list(s).filter(x => st(x.id).where === "table" && !st(x.id).pos), P = spread(g.zones[s], c.inside, g.width, g.height, L.length); L.forEach((x, i) => { st(x.id).pos = P[i]; }); } msg = "Placed for you as a starting point only. Move each group to where it really is."; changed(); }
      else if (d.lvClear !== undefined) { S.units = {}; sel = null; msg = "Cleared."; changed(); }
      else if (d.lvCopy !== undefined && res) c.copy(text(res, {names: c.names, units: F.units, state: S})).then(ok => { b.textContent = ok ? "Copied" : "Copying is blocked here"; });
    });
    host.addEventListener("change", e => {
      const d = e.target.dataset, v = e.target.value;
      if (d.lvSet) { if (d.lvSet === "A" || d.lvSet === "B") S.score[d.lvSet] = Math.max(0, parseInt(v) || 0); else if (d.lvSet === "round") S.round = +v; else if (d.lvSet === "dense") S.dense = e.target.checked; else { if (d.lvSet === "lay") for (const u of Object.values(S.units)) u.pos = null; S[d.lvSet] = v; } }
      else if (d.lvLeft) { const u = st(d.lvLeft), n = Math.max(0, parseInt(v) || 0); u.left = n; u.where = n ? (u.where === "lost" ? "table" : u.where) : "lost"; }
      else if (d.lvWhere) { const u = st(d.lvWhere); u.where = v; if (v !== "lost" && u.left === 0) delete u.left; }
      else return;
      changed();
    });
    draw();
    return {draw, state: () => S, practise() { const c = ctx(); if (!S) draw(); if (S) { deal(c); draw(); } }};
  }
  const api = {VERSION, SCOPE, WEIGHTS: W, walksThrough, pCharge, draft, unit, hit, control, rank, apply, reply, exercise, text, spread, p2d6, mount};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHLive = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
