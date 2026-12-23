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
  const VERSION = "live-board-4";
  const CONTROL = 3;          // a marker is contested from within 3" in both games
  const KEY = "wh-live-v1";
  const W = {take: 4, deny: 2, leave: 4, damage: 5, clear: 3, keep: 6, arrive: 3, exposed: 2};
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const on = (p, m) => dist(p, m) <= CONTROL + 1e-6;   // within control range of a marker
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
      base: st && st.base > 0 ? st.base : null, move: x.move, range: rangesOf(x, game), points: x.points || 0, character: !x.single && x.U.lone !== false,
      dice: game === "aos" && x.U.traits && x.U.traits.chargeDice === 3 ? 3 : 2,
      pos: st && st.where === "table" && Array.isArray(st.pos) ? st.pos : null, reserve: !!(st && st.where === "reserve"), gone: left <= 0};
  }
  // expected share of what is left of T that one activation of U removes, fired from d inches away (only weapons that reach that far)
  function hit(E, U, T, how, d = 0) {
    const v = E.volley(U.x, T.x, how === "ranged" ? d : 0)[how];
    return T.body > 0 ? Math.max(0, Math.min(1, v * U.guns / T.body)) : 0;
  }
  function control(markers, units) {
    return markers.map(m => {
      const near = s => units.filter(u => u.side === s && u.pos && !u.gone && on(u.pos, m.pos));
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
      const {d, seen} = aim(g, T, p), shoot = seen && T.range && d <= T.move + T.range ? hit(E, T, U, "ranged", Math.max(0, d - T.move)) : 0;
      const pc = pCharge(chargeNeed((g ? g.walk(T.pos, p, T.walks) : dist(T.pos, p)) - T.move, game, er), T.dice), fight = pc * hit(E, T, U, "melee"), v = Math.max(shoot, fight);
      if (v > 0 && (!best || v > best.v)) best = {v, by: T.name, from: T.pos};
    }
    return best;
  }
  // 40K charge odds elsewhere on the page use the full gap; AoS ends within 1/2"
  const chargeNeed = (gap, game, er) => Math.max(0, Math.ceil((game === "aos" ? gap - er : gap) - 1e-9));

  /* Where U stops to control a marker: the nearest place within 3" of it that it can walk to. {pos, d: inches moved}. */
  function stand(g, U, m) {
    if (g) return g.reach(U.pos, m.pos, CONTROL, U.walks);
    const d = dist(U.pos, m.pos), k = CONTROL / d;
    return {pos: U.pos.map((v, i) => m.pos[i] + (v - m.pos[i]) * k), d: d - CONTROL};
  }
  /* The places U could shoot T from, each {pos, d: inches to T, moved}: where it stands, one step for each weapon range that needs
   * it, and (with terrain) the best place that sees it. Only places it can walk to with a clear line. */
  function spots(g, U, T, game) {
    const d = dist(U.pos, T.pos), out = !g || g.sees(U.pos, T.pos) ? [{pos: U.pos, d, moved: 0}] : [], move = U.move || 0;
    const ws = game === "aos" ? U.x.U.weapons : U.x.U.weapons.flatMap(w => w.list);
    for (const r of new Set(ws.filter(w => !w.melee).flatMap(w => w.range ? [w.range, w.range / 2] : []))) {
      const need = d - r; if (need <= 1e-6 || need > move + 1e-6) continue;
      const pos = U.pos.map((v, i) => v + (T.pos[i] - v) * need / d);
      if (!g || !g.inside(pos) && g.sees(pos, T.pos) && g.walk(U.pos, pos, U.walks) <= move + 1e-6) out.push({pos, d: r, moved: need});
    }
    const f = g && move ? g.firing(U.pos, T.pos, move, U.walks) : null;
    if (f && f.moved) out.push({pos: f.pos, d: f.d, moved: g.walk(U.pos, f.pos, U.walks)});
    return out;
  }
  /* The place to shoot T from: most damage, then the shortest move. stay: what it does without moving, null when it can't. */
  function shot(E, g, U, T, game) {
    let best = null, stay = null;
    for (const s of spots(g, U, T, game)) {
      const share = U.range && s.d <= U.range + 1e-6 ? hit(E, U, T, "ranged", s.d) : 0;
      if (!s.moved) stay = share;
      if (share > 0 && (!best || share > best.share + 1e-6 || share > best.share - 1e-6 && s.moved < best.moved)) best = {...s, share};
    }
    return best && {...best, stay};
  }
  /* A landing for reserves: the place within 3" of a marker furthest from every enemy group. {pos, near: inches to the closest enemy,
   * clear: whether that is more than the gap}. Groups are single points, so clear still needs a measure from their closest model. */
  function landing(board, g, m, foes, U = {}) {
    let best = null; const W0 = board.width || 999, H0 = board.height || 999;
    for (let x = -CONTROL; x <= CONTROL; x += .5) for (let y = -CONTROL; y <= CONTROL; y += .5) {
      const p = [m.pos[0] + x, m.pos[1] + y];
      if (!on(p, m.pos) || p[0] < 1 || p[1] < 1 || p[0] > W0 - 1 || p[1] > H0 - 1 || g && g.inside(p)) continue;
      const near = Math.min(Infinity, ...foes.map(T => dist(T.pos, p))), off = dist(p, m.pos);
      if (U.base > 0) {
        // A place where every base fits beats any that only fits the middle; between two that don't fit, fewer bad bases.
        const foot = footprint(board, U, p, foes), bad = foot.bad.length, was = best ? best.foot.bad.length : Infinity;
        if (bad < was || bad === was && (near > best.near + 1e-9 || Math.abs(near - best.near) < 1e-9 && off < best.off)) best = {pos: p, near, off, foot};
        continue;
      }
      if (!best || near > best.near + 1e-9 || Math.abs(near - best.near) < 1e-9 && off < best.off || near === best.near && off < best.off) best = {pos: p, near, off};
    }
    return best && {...best, clear: best.near > board.gap + 1e-9 && !(best.foot && best.foot.bad.length)};
  }
  /* The bases of a group standing as one tight block round a point (#130): rows of touching round bases, as square as the
   * number allows. mm: the base size the player gave; the rules data has none. */
  const IN = 25.4;
  function formation(n, mm, at) {
    const d = mm / IN, cols = Math.ceil(Math.sqrt(n)), out = [];
    for (let i = 0; i < n; i++) { const r = Math.floor(i / cols); out.push([(i % cols) * d + (r % 2 ? d / 2 : 0), r * d * Math.sqrt(3) / 2]); }
    const mid = [0, 1].map(k => (Math.min(...out.map(p => p[k])) + Math.max(...out.map(p => p[k]))) / 2);
    return out.map(p => p.map((v, k) => at[k] + v - mid[k]));
  }
  /* Does the whole group fit there? {known: false} without its base size. Each base says what is wrong with it: over the edge,
   * on a marked block, or not more than the gap from an enemy base. An enemy without a base size counts as its middle point. */
  function footprint(board, U, at, foes) {
    if (!(U.base > 0) || !U.models) return {known: false};
    const r = U.base / IN / 2, W0 = board.width || Infinity, H0 = board.height || Infinity, open = foes.filter(T => !(T.base > 0)).map(T => T.name);
    const them = foes.map(T => ({name: T.name, r: T.base > 0 ? T.base / IN / 2 : 0, at: T.base > 0 ? formation(T.models, T.base, T.pos) : [T.pos]}));
    const bases = formation(U.models, U.base, at).map(p => {
      let why = "";
      if (p[0] < r - 1e-9 || p[1] < r - 1e-9 || p[0] > W0 - r + 1e-9 || p[1] > H0 - r + 1e-9) why = "over the edge of the table";
      else if ((board.blocks || []).some(w => Math.hypot(Math.max(w.x - p[0], 0, p[0] - w.x - w.w), Math.max(w.y - p[1], 0, p[1] - w.y - w.h)) < r - 1e-9)) why = "on a terrain block";
      else { const T = them.find(T => T.at.some(q => dist(p, q) - r - T.r <= board.gap + 1e-9)); if (T) why = `within ${board.gap}" of ${T.name}`; }
      return {pos: p, r, why};
    });
    return {known: true, bases, bad: bases.filter(b => b.why), open};
  }
  /* How far U is from shooting at p: d = the distance once it has moved as close as it can while seeing p, plus its Move, so open
   * ground gives the plain distance. seen: false when no place within its Move sees p. */
  function aim(g, U, p) {
    const d = dist(U.pos, p); if (!g) return {d, seen: true};
    const f = g.firing(U.pos, p, U.move || 0, U.walks); return f ? {d: Math.max(d, f.d + (U.move || 0)), seen: true, moved: f.moved, stay: g.sees(U.pos, p)} : {d, seen: false};
  }
  /* o: {game, E, units: {A: [engine units], B: [...]}, board: {markers: [{id, name, pos}], gap, er}, state} */
  function rank(o) {
    const {game, E, board, state: S} = o, side = S.turn === "B" ? "B" : "A", foe = other(side), round = Math.max(1, Math.min(5, S.round || 1)), g = groundOf(board), unseen = [], blocked = [];
    const all = ["A", "B"].flatMap(s => o.units[s].map((x, i) => ({...unit({...x, i: i + 1}, s, S.units && S.units[s + (i + 1)], game), walks: !!g && walksThrough(x, game, board.dense)})));
    const way = (U, p) => g ? g.walk(U.pos, p, U.walks) : dist(U.pos, p), bends = (U, p) => way(U, p) > dist(U.pos, p) + .05 ? " round the terrain" : "";
    const mine = all.filter(u => u.side === side && !u.gone), foes = all.filter(u => u.side === foe && !u.gone && u.pos);
    const marks = control(board.markers, all), out = [], total = all.filter(u => u.side === side).reduce((t, u) => t + u.points, 0) || 1;
    const lead = Number.isFinite(S.score?.[side]) && Number.isFinite(S.score?.[foe]) ? S.score[side] - S.score[foe] : null, late = round >= 4;
    const push = lead < 0 && late ? 1.5 : 1, guard = lead > 0 && late ? 1.5 : 1;
    const mood = lead < 0 && late ? [`you are ${-lead} VP behind with ${6 - round} round${round === 5 ? "" : "s"} to score, so markers count half as much again`] : lead > 0 && late ? [`you are ${lead} VP ahead late on, so keeping units counts half as much again`] : [];
    const add = (kind, U, label, why, factors, act) => {
      const score = r1(factors.reduce((t, f) => t + f.pts, 0));
      if (score > .5) out.push({kind, unit: U.name, id: U.id, label, why, factors: factors.filter(f => Math.abs(f.pts) >= .05).map(f => ({...f, pts: r1(f.pts)})), score, act: {id: U.id, ...act}});
    };
    const run = game === "aos" ? "run" : "advance";
    for (const U of mine.filter(u => u.pos)) {
      const standing = marks.find(m => on(U.pos, m.pos)), here = danger(E, U, U.pos, foes, game, board.er, g);
      const losing = standing && standing.holder === side && standing[side] - U.oc <= standing[foe];
      // 1. onto a marker
      if (U.oc > 0 && U.move) for (const m of marks) {
        if (on(U.pos, m.pos)) continue; const spot = stand(g, U, m); if (!spot) continue; const d = spot.d;
        const plain = d <= U.move + 1e-6, p = plain ? 1 : pD6(d - U.move); if (p < .3) continue;
        const now = m[side], then = now + U.oc; if (m.holder === side || then < m[foe]) continue;
        const takes = then > m[foe], f = [];
        f.push({label: takes ? `takes ${m.name}: ${r1(then)} against ${r1(m[foe])}` : `contests ${m.name}: ${r1(then)} each`, pts: (takes ? W.take : W.deny) * p * push});
        if (m.holder === foe && takes) f.push({label: "the other side holds it now", pts: W.deny * p * push});
        if (losing) f.push({label: `gives up ${standing.name}`, pts: -W.leave * push});
        const at = danger(E, U, spot.pos, foes, game, board.er, g); if (at) f.push({label: `${at.by} can then remove about ${pct(at.v)} of it`, pts: -at.v * W.exposed * guard});
        add("marker", U, `Move ${U.name} onto ${m.name}`, plain ? `It stops ${r1(d)}" from where it stands${bends(U, spot.pos)}, ${r1(dist(spot.pos, m.pos))}" from the marker, with a ${U.move}" move.` : `${r1(d)}" away${bends(U, m.pos)}: needs to ${run}, which gets there ${pct(p)} of the time, and then it can't normally shoot or charge.`, f, {to: spot.pos, p, ...(plain ? {} : {run: true})});
      }
      // 2. at an enemy group
      for (const T of foes) {
        const S1 = shot(E, g, U, T, game), sh = S1 ? S1.share : 0, far = way(U, T.pos), gap = far - (U.move || 0), can = !S1 && g ? (shot(E, null, U, T, game) || {share: 0}).share : 0;
        if (can >= .15) unseen.push({id: U.id, unit: U.name, target: T.id, name: T.name});
        const pc = U.move ? pCharge(chargeNeed(gap, game, board.er), U.dice) : 0, fi = pc * hit(E, U, T, "melee"), v = Math.max(sh, fi); if (v < .15) continue;
        const shoot = sh >= fi, m = marks.find(k => on(T.pos, k.pos)), f = [];
        f.push({label: `removes about ${pct(shoot ? sh : hit(E, U, T, "melee"))} of what is left${shoot ? "" : `, if the charge works (${pct(pc)})`}`, pts: v * W.damage});
        if (T.points) f.push({label: `${T.name} is ${T.points} points`, pts: v * T.points / 100});
        if (m && m.holder === foe && m[foe] - T.oc <= m[side]) f.push({label: `clearing it frees ${m.name}`, pts: v * W.clear * push});
        if (losing && !shoot) f.push({label: `gives up ${standing.name}`, pts: -W.leave * pc});
        if (shoot && S1.moved) {
          // stepping out: what it leaves, what it can now stand on, and the extra return fire (what is left of the target included)
          if (losing && !on(S1.pos, standing.pos)) f.push({label: `gives up ${standing.name}`, pts: -W.leave * push});
          const back = foes.map(x => x === T ? {...x, guns: x.guns * (1 - sh)} : x), at = danger(E, U, S1.pos, back, game, board.er, g), was = danger(E, U, U.pos, back, game, board.er, g);
          const extra = (at ? at.v : 0) - (was ? was.v : 0);
          if (extra > .02) f.push({label: `${at.by} can then remove about ${pct(at.v)} of it there, against ${pct(was ? was.v : 0)} where it stands`, pts: -extra * W.exposed * guard});
        }
        add("attack", U, `${shoot ? "Shoot" : "Charge"} ${T.name} with ${U.name}`, shoot ? `${S1.moved ? `It moves ${r1(S1.moved)}" and shoots from ${r1(S1.d)}" away.` : `${r1(S1.d)}" away: it shoots from where it stands.`}${!S1.moved ? "" : S1.stay >= .15 ? ` Without moving it removes about ${pct(S1.stay)}.` : S1.stay == null ? " It can't see the target from where it stands." : S1.stay > 0 ? "" : " Nothing reaches from where it stands."}` : `${r1(far)}" away${bends(U, T.pos)}: a ${U.move}" move, then a charge${U.dice === 3 ? " on three dice" : ""} that works ${pct(pc)} of the time.`, f, {target: T.id, how: shoot ? "shoot" : "charge", share: shoot ? sh : hit(E, U, T, "melee"), p: shoot ? 1 : pc, near: shoot ? null : T.pos, ...(shoot && S1.moved ? {to: S1.pos} : {}), ...(shoot ? {stay: S1.stay} : {})});
      }
      // 3. out of danger
      if (here && here.v >= .5 && !losing && U.move && U.points / total >= .08)
        add("keep", U, `Get ${U.name} out of ${here.by}'s reach`, `${here.by} can remove about ${pct(here.v)} of what is left of it next turn where it stands.`,
          [{label: `it is ${pct(U.points / total)} of your army`, pts: here.v * U.points / total * 10 * W.keep / 6 * guard}], {away: here.from});
    }
    // 4. reserves: with an enemy group not on the map, or terrain that can't be read, no landing can be checked
    const off = all.filter(u => u.side === foe && !u.gone && !u.pos && !u.reserve).map(u => u.name), blind = off.length ? `${off.slice(0, 3).join(", ")}${off.length > 3 ? ` and ${off.length - 3} more` : ""} ${off.length === 1 ? "is" : "are"} not placed on the map yet` : board.terrainError ? "the terrain blocks can't be read" : "";
    if (round >= 2) for (const U of mine.filter(u => u.reserve && u.oc > 0)) for (const m of marks) {
      if (m.holder === side) continue;
      let then = m[side] + U.oc; if (then <= m[foe]) continue;
      if (blind) { blocked.push({id: U.id, unit: U.name, marker: m.name, near: null, blind}); continue; }
      const L = landing(board, g, m, foes, U); if (!L || !L.clear) { blocked.push({id: U.id, unit: U.name, marker: m.name, near: L ? r1(L.near) : null, ...(L && L.foot && L.near > board.gap ? {foot: L.foot, why: [...new Set(L.foot.bad.map(b => b.why))].join(" or ")} : {})}); continue; }
      // Only the models whose base reaches the marker's range count towards it.
      const close = L.foot ? L.foot.bases.filter(b => dist(b.pos, m.pos) - b.r <= CONTROL + 1e-6).length : 0;
      if (L.foot && close < U.models) { then = m[side] + U.oc * close / U.models; if (then <= m[foe]) { blocked.push({id: U.id, unit: U.name, marker: m.name, near: r1(L.near), foot: L.foot, few: close, of: U.models}); continue; } }
      const fit = !L.foot ? "Footprint unknown: give this group's base size and the page checks that every model fits." : `All ${U.models} ${U.base} mm base${U.models === 1 ? "" : "s"} fit as one tight block${close < U.models ? `, ${close} of them in range of the marker` : ""}.${L.foot.open.length ? ` Footprint unknown for ${L.foot.open.slice(0, 3).join(", ")}${L.foot.open.length > 3 ? ` and ${L.foot.open.length - 3} more` : ""}: measured to the middle of the group.` : ""} Check any larger base or attached leader yourself.`;
      add("arrive", U, `Bring ${U.name} in near ${m.name}`, `${Number.isFinite(L.near) ? `The marked point is ${r1(L.near)}" from the middle of the nearest enemy group and has to be more than ${board.gap}" from every enemy model. ${L.foot ? "Groups can be spread out" : "The page doesn't know bases or how the groups are spread"}, so measure it at the table.` : `No enemy group is on the table near it.`} ${fit} Check how this unit is allowed to arrive.`,
        [{label: `takes ${m.name}: ${r1(then)} against ${r1(m[foe])}`, pts: W.arrive * push}, ...(m.holder === foe ? [{label: "the other side holds it now", pts: W.deny * push}] : [])], {to: L.pos, landing: true, ...(L.foot ? {foot: L.foot} : {})});
    }
    out.sort((a, b) => b.score - a.score);
    // the best option of each group first, at most two about one group
    const seen = {}, moves = out.filter(c => (seen[c.id] = (seen[c.id] || 0) + 1) <= 2).slice(0, 8);
    return {version: VERSION, side, round, lead, mood, moves, unseen, blocked, ground: !!g, markers: marks.map(m => ({id: m.id, name: m.name, pos: m.pos, A: m.A, B: m.B, holder: m.holder})),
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
    const nm = o.names, S = o.state, L = [`GAME AS IT STANDS (entered by the player). Round ${R.round}, ${nm[R.side]} to move. Score ${nm.A} ${S.score.A ?? "unknown"}, ${nm.B} ${S.score.B ?? "unknown"}.`];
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
  function mount(host, ctx) {
    const c0 = ctx(), esc = c0.esc, doc = host.ownerDocument, store = root.localStorage;
    let cur = null, ask = null, S = null, sel = null, res = null, fk = null, F = null, msg = "", drill = null, seed = Math.floor(Date.now() / 1000) % 100000;
    const boards = new Map();
    // Earlier states of the board, newest last, for each game and pair of lists: groups, layout and the setting that changed.
    const past = new Map(), trail = () => { const c = ctx(), k = (cur ? cur.id : c.game) + "|" + c.key; if (!past.has(k)) past.set(k, []); return past.get(k); };
    const SETS = ["lay", "round", "turn", "terr", "rects", "dense"];
    const copy = x => JSON.parse(JSON.stringify(x));
    function remember(label) { const t = trail(); t.push({label, units: copy(S.units), score: copy(S.score), sets: Object.fromEntries(SETS.map(k => [k, S[k]])), sel}); if (t.length > 60) t.shift(); }
    function undo() {
      const x = trail().pop(); if (!x) return;
      S.units = x.units; S.score = x.score; for (const k of SETS) if (x.sets[k] === undefined) delete S[k]; else S[k] = x.sets[k];
      sel = x.sel; msg = `Undone: ${x.label}.`; changed(); say(msg0);
      (host.querySelector("[data-lv-undo]") || (sel && host.querySelector(`[data-lv-pick="${sel}"]`)) || host.querySelector("[data-lv-go]"))?.focus({preventScroll: true});
    }
    // The panel is drawn anew after every change, so what happened is also said in a line that stays put.
    const live = doc.createElement("p"); live.className = "sr"; live.setAttribute("role", "status"); host.after?.(live);
    const say = t => { live.textContent = ""; live.textContent = t; };
    let msg0 = "", typed = null;
    /* The chosen group's place in inches (#144), for the keyboard and for a measured move. */
    const inch = v => String(Math.round(v * 100) / 100);
    function placeForm(c) {
      if (!sel) return ""; const b = table(c), u = st(sel), at = typed || (u.pos ? u.pos.map(inch) : ["", ""]);
      return `<form class="lv-place" data-lv-place><b>Place ${esc(sel)} ${esc(list(sel[0]).find(x => x.id === sel)?.x.name || "")}</b>
        ${[["From the left", b.width], ["From the top", b.height]].map(([l, max], i) => `<label>${l}, inches<input type="number" inputmode="decimal" step="any" min="0" max="${max}" value="${esc(at[i])}" data-lv-xy="${i}" aria-describedby="lv-place-e"> of ${max}</label>`).join("")}
        <button type="submit" class="go sm">Place</button> <span class="src">Up and down arrows move a quarter inch.</span><p class="miss" id="lv-place-e" role="alert"></p></form>`;
    }
    function placeAt() {
      const c = ctx(), b = table(c), boxes = [...host.querySelectorAll("[data-lv-xy]")], v = boxes.map(x => x.value.trim() === "" ? NaN : Number(x.value)), bad = v.findIndex((n, i) => !Number.isFinite(n) || n < 0 || n > (i ? b.height : b.width));
      if (bad >= 0) { host.querySelector("#lv-place-e").textContent = Number.isFinite(v[bad]) ? `${inch(v[bad])}" is off the table: ${bad ? "from the top" : "from the left"} it runs from 0 to ${bad ? b.height : b.width} inches. ${sel} has not moved.` : `Fill in both distances in inches. ${sel} has not moved.`; boxes[bad].setAttribute("aria-invalid", "true"); boxes[bad].focus(); return; }
      remember(`${sel} moved`); Object.assign(st(sel), {where: "table", pos: v.map(n => Math.round(n * 100) / 100)}); typed = null;
      msg = `${sel} is now ${inch(v[0])}" from the left and ${inch(v[1])}" from the top.`; changed(); say(msg0);
      host.querySelector(`[data-lv-pick="${sel}"]`)?.focus({preventScroll: true});
    }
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
    const save = () => { try { const a = load(); const c = ctx(), row = {...S, key: c.key, ...(cur ? {setup: c.setup && c.setup()} : {})}; if (cur) (a.games = a.games || {})[cur.id] = row; else a[c.game] = row; store.setItem(KEY, JSON.stringify(a)); } catch (_) {} };
    function facts(c) {
      if (fk === c.key) return F;
      const E = root.WHGauntlet.engine(c.game, c.deps); F = {E, units: {A: E.units(c.match.A), B: E.units(c.match.B)}}; fk = c.key; return F;
    }
    function start(c) {
      const all = load(), old = cur ? all.games && all.games[cur.id] : all[c.game];
      S = old && old.key === c.key ? old : {lay: c.layout || c.layouts[0], round: 1, turn: "A", score: {A: 0, B: 0}, units: {}};
      if (!c.layouts.includes(S.lay)) S.lay = c.layouts[0];
      if (cur) follow();
      if (c.layout && c.layout !== S.lay && !(old && old.key === c.key)) S.lay = c.layout;
    }
    // Round, turn and score come from the table view of this game when they changed there since the board last took them.
    function follow() {
      const was = S.from || {}, me = S.me = S.me || cur.side || "A", now = {round: cur.round, turn: cur.turn === "opp" ? other(me) : me, me: cur.score && cur.score.me, opp: cur.score && cur.score.opp};
      if (now.round && now.round !== was.round) S.round = now.round;
      if (cur.turn && now.turn !== was.turn) S.turn = now.turn;
      if (now.me !== was.me) S.score[me] = now.me;
      if (now.opp !== was.opp) S.score[other(me)] = now.opp;
      S.from = now;
    }
    // Which lists this game was set up with, when the setup on screen holds others: null when they agree.
    function mismatch(c) {
      if (!cur) return null; const old = (load().games || {})[cur.id];
      if (old) return old.key === c.key || !old.setup ? null : {kind: "draft", text: `The positions for this game were made with ${old.setup.fa || "Army A"} and ${old.setup.fb || "Army B"} lists that are not the ones in setup now.`, old};
      const m = cur.mine, s = c.setup && c.setup(); if (!m || !s) return null;
      const same = ["a", "b"].some(k => String(s["f" + k]) === m.faction && String(s["l" + k]).trim() === String(m.text).trim());
      return same ? null : {kind: "army", text: `This game is saved with ${m.name}, which is not on screen in setup.`};
    }
    async function answer(how) {
      const c = ctx(), a = ask; ask = null;
      if (how === "load" && a.kind === "draft") await c.loadSetup(a.old.setup);
      else if (how === "load") { const k = (cur.side || "A").toLowerCase(), m = cur.mine, s = c.setup(); await c.loadSetup({...s, ["f" + k]: m.faction, ["d" + k]: m.detachments, ["l" + k]: m.text, ["r" + k]: "", ["pl" + k]: "", attach: {...s.attach, [k]: {}}}); }
      S = null; draw(); if (S) save(); draw();
    }
    function game(row) {
      if (!row && !cur) return; cur = row; S = null; res = null; sel = null; drill = null; ask = mismatch(ctx()); draw(); if (S && !ask) save();
    }
    const banner = () => cur ? `<p class="lv-ask"><b>${esc(cur.label)}</b> · you are Army ${S && S.me || cur.side || "A"} <span class="src">Positions, round, turn and score are kept for this game.</span> <button type="button" class="lnk" data-lv-leave>Leave this game</button></p>` : "";
    const list = s => F.units[s].map((x, i) => ({x, id: s + (i + 1)}));
    const st = id => S.units[id] || (S.units[id] = {where: "table", pos: null});
    function map(c, pos = S, marks = res && res.markers, still = false) {
      const b = table(c), st = id => pos.units[id] || {}, zone = (z, s) => z.blocks ? z.blocks.map(([x, y]) => `<rect x="${x * 15}" y="${y * 11}" width="15" height="11"/>`).join("") : `<polygon points="${z.poly.map(p => p.join(",")).join(" ")}"/>`;
      const tok = ["A", "B"].flatMap(s => list(s).map(({x, id}) => { const u = st(id); if (u.where !== "table" || !u.pos) return "";
        return `<g data-lv-tok="${id}" class="lv-t lv-${s.toLowerCase()}${sel === id ? " on" : ""}" transform="translate(${u.pos.join(" ")})"><title>${esc(id + " " + x.name)}</title><circle r="1.7"/><text y=".55" text-anchor="middle">${id}</text></g>`; })).join("");
      // where the listed moves end: the same points the maths used
      const spotsSvg = still || !res ? "" : res.moves.map((m, i) => { const u = m.act.to && st(m.id); if (!u) return ""; const [x, y] = m.act.to;
        return `<g class="lv-end lv-${res.side.toLowerCase()}"><title>${esc(`${i + 1}. ${m.label}: ends here`)}</title>${u.pos && u.where === "table" ? `<line x1="${u.pos[0]}" y1="${u.pos[1]}" x2="${x}" y2="${y}"/>` : ""}<path d="M${x - .7} ${y - .7}l1.4 1.4m0-1.4l-1.4 1.4"/><text x="${x + 1}" y="${y - .6}">${i + 1}</text></g>`; }).join("");
      // the bases of a landing, with any that don't fit marked
      const ring = (f, label) => f ? `<g class="lv-foot"><title>${esc(label)}</title>${f.bases.map(p => `<circle cx="${p.pos[0]}" cy="${p.pos[1]}" r="${p.r}"${p.why ? ' class="bad"' : ""}>${p.why ? `<title>${esc(p.why)}</title>` : ""}</circle>${p.why ? `<path class="bad" d="M${p.pos[0] - p.r * .7} ${p.pos[1] - p.r * .7}l${p.r * 1.4} ${p.r * 1.4}"/>` : ""}`).join("")}</g>` : "";
      const feet = still || !res ? "" : res.moves.map((m, i) => ring(m.act.foot, `${i + 1}. ${m.label}`)).join("") + (res.blocked || []).filter(b => b.foot && b.why).slice(0, 3).map(b => ring(b.foot, `${b.unit} near ${b.marker}: does not fit`)).join("");
      const mk = b.markers.map(m => { const h = marks && marks.find(k => k.id === m.id); return `<g transform="translate(${m.pos.join(" ")})" class="lv-m"><title>${esc(m.name)}</title><circle r="${CONTROL}"/><circle r=".5" class="dot"/>${h && h.holder ? `<text y="-1" text-anchor="middle">${h.holder}</text>` : ""}</g>`; }).join("");
      return `<svg class="lv-map${still ? " lv-still" : ""}" viewBox="0 0 ${b.width} ${b.height}" role="img" aria-label="Table from above, ${b.width} by ${b.height} inches.${still ? "" : " Choose a group in the lists, then tap where it is."}"><g class="lv-za">${zone(b.zones.A)}</g><g class="lv-zb">${zone(b.zones.B)}</g>${(b.blocks || []).map(w => `<rect class="lv-wall" x="${w.x}" y="${w.y}" width="${w.w}" height="${w.h}"><title>Terrain block, ${w.w} by ${w.h} inches</title></rect>`).join("")}${mk}${feet}${tok}${spotsSvg}</svg>`;
    }
    function rows(s, c) {
      return `<details class="lv-side" ${sel && sel[0] === s || !sel && s === "A" ? "open" : ""} data-lv-side="${s}"><summary><b>${esc(c.names[s])}</b> <span class="src">Army ${s}</span></summary><ul>${list(s).map(({x, id}) => {
        const u = st(id), one = x.models === 1, full = one ? x.defence.wounds : x.models;
        return `<li${sel === id ? ' class="on"' : ""}><button type="button" class="lnk" data-lv-pick="${id}" aria-pressed="${sel === id}">${id} ${esc(x.name)}</button>
          <span class="lv-ctl"><label><span class="sr">${esc(x.name)}: </span>${one ? "Wounds" : "Models"}<input type="number" inputmode="numeric" min="0" max="${full}" value="${u.where === "lost" ? 0 : u.left ?? full}" data-lv-left="${id}"> of ${full}</label>
          <label><span class="sr">${esc(x.name)} is </span><select data-lv-where="${id}"><option value="table"${u.where === "table" ? " selected" : ""}>${u.pos ? "On the table" : "Not placed"}</option><option value="reserve"${u.where === "reserve" ? " selected" : ""}>In reserve</option><option value="lost"${u.where === "lost" ? " selected" : ""}>Destroyed</option></select></label>${u.where === "reserve" || u.base || sel === id ? `<label title="Round base, or the longest side of an oval one. Used to check that a group arriving from reserves fits."><span class="sr">${esc(x.name)}: </span>Base, mm<input type="number" inputmode="numeric" min="20" max="170" value="${u.base || ""}" placeholder="?" data-lv-base="${id}"></label>` : ""}</span></li>`; }).join("")}</ul></details>`;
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
        ${res.moves.length ? `<ol class="mc-list">${res.moves.map((m, i) => `<li><b>${esc(m.label)}</b> <span class="mc-pts" title="page points">${m.score}</span><div class="src">${esc(m.why)}</div><details class="mc-why"><summary>Why this place</summary><ul>${m.factors.map(f => `<li>${esc(f.label)}: ${f.pts > 0 ? "+" : ""}${f.pts}</li>`).join("")}</ul></details>
          ${m.reply ? replies(c, m, res.side) : `<button type="button" class="lnk" data-lv-reply="${i}">See their best reply</button>`}</li>`).join("")}</ol>` : '<p class="src">No move the page can name from these places. Place more groups, or check that the right player is to move.</p>'}
        ${res.unseen && res.unseen.length ? `<p class="src">In range but out of sight, even after moving: ${res.unseen.slice(0, 6).map(u => `${esc(u.unit)} to ${esc(u.name)}`).join("; ")}${res.unseen.length > 6 ? `; and ${res.unseen.length - 6} more` : ""}.</p>` : ""}${res.blocked && res.blocked.length ? `<p class="src">No landing found: ${[...new Map(res.blocked.map(b => [b.marker, b])).values()].map(b => b.blind ? `near ${esc(b.marker)}, because ${esc(b.blind)}` : b.few != null ? `near ${esc(b.marker)}, only ${b.few} of ${b.of} ${esc(b.unit)} bases reach the marker, which is not enough to take it` : b.why ? `within ${CONTROL}" of ${esc(b.marker)}, the middle of ${esc(b.unit)} fits but ${b.foot.bad.length} of its ${b.foot.bases.length} bases would be ${esc(b.why)} (crossed out on the map)` : `within ${CONTROL}" of ${esc(b.marker)}, no place is more than ${table(c).gap}" from every enemy group${b.near != null ? ` (the best is ${b.near}")` : ""}`).join("; ")}.</p>` : ""}<p class="src">Markers now: ${res.markers.map(m => `${esc(m.name)} ${m.A} to ${m.B}`).join("; ")}.${res.unplaced.length ? ` ${res.unplaced.length} group${res.unplaced.length === 1 ? " is" : "s are"} not placed and not counted.` : ""}</p>
        <div class="tools"><button type="button" class="lnk" data-lv-copy>Copy this position as a question for Pip</button></div>`;
    }
    function draw() {
      const c = ctx();
      if (ask) { host.innerHTML = `<div class="lv-ask"><p><b>${esc(cur.label)}</b></p><p>${esc(ask.text)}</p><div class="tools"><button type="button" class="go sm" data-lv-ask="load">Load ${ask.kind === "draft" ? "those lists" : "that army as Army " + esc(cur.side || "A")}</button><button type="button" class="lnk" data-lv-ask="keep">Keep the setup on screen and start this board again</button></div><p class="src">Loading replaces what is in setup now. Save it first if you want to keep it.</p></div>`; return; }
      if (!c.match.A.found.length || !c.match.B.found.length) { host.innerHTML = '<p class="src">Add both lists first.</p>'; return; }
      facts(c); if (!S || S.key && S.key !== c.key || S.game && S.game !== c.game) { start(c); res = null; sel = null; drill = null; }
      S.key = c.key; S.game = c.game;
      if (drill) { host.innerHTML = drillHtml(c); return; }
      const num = (k, v, lab, max) => `<label>${lab}<input type="number" inputmode="numeric" min="0" max="${max}" value="${v ?? ""}" placeholder="Unknown" data-lv-set="${k}"></label>`;
      host.innerHTML = `${banner()}<div class="tools"><button type="button" class="lnk" data-lv-mode="drill">Practise a move and their reply on a made-up position</button></div><div class="lv-top"><label>Table<select data-lv-set="lay">${c.layouts.map(n => `<option${n === S.lay ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
        <label>Round<select data-lv-set="round">${[1, 2, 3, 4, 5].map(n => `<option${n === +S.round ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>To move<select data-lv-set="turn">${["A", "B"].map(s => `<option value="${s}"${s === S.turn ? " selected" : ""}>${esc(c.names[s])} (${s})</option>`).join("")}</select></label>
        ${num("A", S.score.A, "Score A", 100)}${num("B", S.score.B, "Score B", 100)}</div>
        <details class="lv-terr"${S.terr && S.terr !== "open" ? " open" : ""}><summary>Terrain: ${S.terr === "practice" ? "practice blocks" : S.terr === "own" ? "my blocks" : "open ground"}</summary>
          <label>Terrain<select data-lv-set="terr">${[["open", "Open ground"], ...(c.practice ? [["practice", "Practice blocks (six, mirrored)"]] : []), ["own", "Blocks I mark"]].map(([v, l]) => `<option value="${v}"${v === (S.terr || "open") ? " selected" : ""}>${l}</option>`).join("")}</select></label>
          ${S.terr === "own" ? `<label>One block per line, in inches: from the left, from the top, width, depth<textarea rows="4" spellcheck="false" data-lv-set="rects" placeholder="18, 24, 8, 4">${esc(S.rects || "")}</textarea></label>${table(c).terrainError ? `<p class="src" role="alert">${esc(table(c).terrainError)}</p>` : ""}` : ""}
          ${c.game === "40k" && S.terr && S.terr !== "open" ? `<label class="chk"><input type="checkbox" data-lv-set="dense"${S.dense !== false ? " checked" : ""}> The blocks are dense terrain: Infantry, Beasts, Swarm and Mobile groups walk through them</label>` : ""}
          <p class="src">${S.terr && S.terr !== "open" ? `A block stops sight completely and ${c.game === "aos" ? "groups without FLY walk round it" : "other groups walk round it"}. Leave out anything you can see over or through. ${S.terr === "practice" ? "These are not an official layout." : ""}` : "Mark the pieces that block sight and the page checks who can see whom and how far it is to walk round."}</p></details>
        <p class="src" role="status">${esc(msg || (sel ? `Tap the table where ${sel} is, or type its place below the map.` : "Choose a group, then tap the table where it is. Or start from the deployment zones and correct it."))}</p>
        <div class="lv-grid"><div>${map(c)}${placeForm(c)}<div class="tools"><button type="button" class="go sm" data-lv-go>Rank my moves</button><button type="button" class="lnk" data-lv-spread>Place the rest in their zones</button><button type="button" class="lnk" data-lv-clear>Clear the table</button>${trail().length ? `<button type="button" class="lnk" data-lv-undo>Undo: ${esc(trail().at(-1).label)}</button>` : ""}</div><div data-lv-res>${results(c)}</div></div><div>${rows("A", c)}${rows("B", c)}</div></div>
        <p class="src">${esc(SCOPE)}</p>`;
      msg0 = msg; msg = "";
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
        remember(`${sel} moved`); typed = null; Object.assign(st(sel), {where: "table", pos: at});
        const ids = list(sel[0]).map(x => x.id), next = ids.slice(ids.indexOf(sel) + 1).find(id => st(id).where === "table" && !st(id).pos);
        msg = `${sel} placed.` + (next ? ` Next: tap where ${next} is.` : ""); sel = next || null; changed(); return;
      }
      if (!b) return; const d = b.dataset;
      if (d.lvAsk) { answer(d.lvAsk); return; }
      if (d.lvLeave !== undefined) { game(null); return; }
      if (d.lvUndo !== undefined) { undo(); return; }
      if (d.lvPick) { typed = null; sel = sel === d.lvPick ? null : d.lvPick; draw(); host.querySelector(`[data-lv-pick="${d.lvPick}"]`)?.focus({preventScroll: true}); }
      else if (d.lvGo !== undefined) { res = rank(full(c, S)); draw(); host.querySelector("[data-lv-res]").scrollIntoView?.({block: "nearest"}); }
      else if (d.lvReply && res) { const m = res.moves[+d.lvReply]; m.reply = reply(full(c, S), m); draw(); }
      else if (d.lvMode) { if (d.lvMode === "drill") deal(c); else drill = null; draw(); }
      else if (d.lvNext !== undefined) { deal(c); draw(); }
      else if (d.lvChoose) { drill.pick = +d.lvChoose; const m = drill.x.options[drill.pick]; drill.replies = mix(m.reply.moves, rng(seed)); draw(); }
      else if (d.lvGuess) { drill.guess = +d.lvGuess; draw(); }
      else if (d.lvSpread !== undefined) { remember("groups placed in their zones"); const g = c.board(S.lay); for (const s of ["A", "B"]) { const L = list(s).filter(x => st(x.id).where === "table" && !st(x.id).pos), P = spread(g.zones[s], c.inside, g.width, g.height, L.length); L.forEach((x, i) => { st(x.id).pos = P[i]; }); } msg = "Placed for you as a starting point only. Move each group to where it really is."; changed(); }
      else if (d.lvClear !== undefined) { remember("table cleared"); S.units = Object.fromEntries(Object.entries(S.units).filter(([, u]) => u.base).map(([k, u]) => [k, {where: "table", pos: null, base: u.base}])); sel = null; msg = "Cleared."; changed(); }
      else if (d.lvCopy !== undefined && res) c.copy(text(res, {names: c.names, units: F.units, state: S})).then(ok => { b.textContent = ok ? "Copied" : "Copying is blocked here"; });
    });
    host.addEventListener("change", e => {
      const d = e.target.dataset, v = e.target.value, id = d.lvLeft || d.lvBase || d.lvWhere;
      if (d.lvXy) return;
      if (d.lvSet || id) remember(id ? `${id} ${d.lvLeft ? "losses" : d.lvBase ? "base size" : "status"}` : {A: "score A", B: "score B", lay: "table layout", round: "round", turn: "whose turn it is", dense: "dense terrain"}[d.lvSet] || "terrain");
      if (d.lvSet) { if (d.lvSet === "A" || d.lvSet === "B") S.score[d.lvSet] = v === "" ? null : Math.max(0, parseInt(v) || 0); else if (d.lvSet === "round") S.round = +v; else if (d.lvSet === "dense") S.dense = e.target.checked; else { if (d.lvSet === "lay") for (const u of Object.values(S.units)) u.pos = null; S[d.lvSet] = v; } }
      else if (d.lvLeft) { const u = st(d.lvLeft), n = Math.max(0, parseInt(v) || 0); u.left = n; u.where = n ? (u.where === "lost" ? "table" : u.where) : "lost"; }
      else if (d.lvBase) { const u = st(d.lvBase), n = Math.round(+v); if (n >= 20 && n <= 170) u.base = n; else { delete u.base; if (v) msg = "Base sizes from 20 to 170 mm can be checked."; } }
      else if (d.lvWhere) { const u = st(d.lvWhere); u.where = v; if (v !== "lost" && u.left === 0) delete u.left; }
      else return;
      changed();
    });
    host.addEventListener("submit", e => { if (!e.target.closest("[data-lv-place]")) return; e.preventDefault(); placeAt(); });
    host.addEventListener("input", e => { if (e.target.dataset.lvXy) typed = [...host.querySelectorAll("[data-lv-xy]")].map(x => x.value); });
    host.addEventListener("keydown", e => {
      const i = e.target.dataset?.lvXy, step = {ArrowUp: .25, ArrowDown: -.25}[e.key]; if (i === undefined || !step) return;
      e.preventDefault(); const b = table(ctx()), max = +i ? b.height : b.width, now = e.target.value.trim() === "" ? max / 2 : Number(e.target.value);
      e.target.value = inch(Math.max(0, Math.min(max, (Number.isFinite(now) ? now : 0) + step))); e.target.removeAttribute("aria-invalid"); typed = [...host.querySelectorAll("[data-lv-xy]")].map(x => x.value);
    });
    draw();
    return {draw, game, state: () => S, practise() { const c = ctx(); if (!S) draw(); if (S) { deal(c); draw(); } }};
  }
  const api = {formation, footprint, landing, VERSION, SCOPE, WEIGHTS: W, walksThrough, pCharge, unit, hit, control, rank, apply, reply, exercise, text, spread, p2d6, mount};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHLive = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
