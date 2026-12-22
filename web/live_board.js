/* Moves from the game as it stands (22 December list, item 10). You say where each group is, what it has lost, the round,
 * whose turn it is and the score; the page ranks moves for the player whose turn it is.
 *
 * What it uses: the same damage maths as the Army breakdown (via WHGauntlet.engine), scaled to what is left of each group,
 * the deployment card's markers, Move, ranged reach, charge odds and Objective Control / Control.
 * What it leaves out, and says so: a group is one point, distances are straight lines, terrain and line of sight are not
 * checked, losses are spread evenly over a group's weapons, and only one group moves at a time. The order is a stated points
 * heuristic (every factor is shown), not a prediction. Exposes WHLive. */
(function (root) {
  "use strict";
  const VERSION = "live-board-1";
  const CONTROL = 3;          // a marker is contested from within 3" in both games
  const KEY = "wh-live-v1";
  const W = {take: 4, deny: 2, leave: 4, damage: 5, clear: 3, keep: 6, arrive: 3, exposed: 2};
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const pct = v => Math.round(v * 100) + "%", r1 = v => Math.round(v * 10) / 10;
  const other = s => s === "A" ? "B" : "A";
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
      pos: st && st.where === "table" && Array.isArray(st.pos) ? st.pos : null, reserve: !!(st && st.where === "reserve"), gone: left <= 0};
  }
  // expected share of what is left of T that one activation of U removes
  // (shooting: only the weapons that reach that far after a normal move)
  function hit(E, U, T, how, d = 0) {
    const v = E.volley(U.x, T.x, how === "ranged" ? Math.max(0, d - (U.move || 0)) : 0)[how];
    return T.body > 0 ? Math.max(0, Math.min(1, v * U.guns / T.body)) : 0;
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
  function danger(E, U, p, foes, game, er) {
    let best = null;
    for (const T of foes) {
      if (T.move == null) continue;
      const d = dist(T.pos, p), shoot = T.range && d <= T.move + T.range ? hit(E, T, U, "ranged", d) : 0;
      const pc = p2d6(chargeNeed(d - T.move, game, er)), fight = pc * hit(E, T, U, "melee"), v = Math.max(shoot, fight);
      if (v > 0 && (!best || v > best.v)) best = {v, by: T.name};
    }
    return best;
  }
  // 40K charge odds elsewhere on the page use the full gap; AoS ends within 1/2"
  const chargeNeed = (gap, game, er) => Math.max(0, Math.ceil((game === "aos" ? gap - er : gap) - 1e-9));

  /* o: {game, E, units: {A: [engine units], B: [...]}, board: {markers: [{id, name, pos}], gap, er}, state} */
  function rank(o) {
    const {game, E, board, state: S} = o, side = S.turn === "B" ? "B" : "A", foe = other(side), round = Math.max(1, Math.min(5, S.round || 1));
    const all = ["A", "B"].flatMap(s => o.units[s].map((x, i) => unit({...x, i: i + 1}, s, S.units && S.units[s + (i + 1)], game)));
    const mine = all.filter(u => u.side === side && !u.gone), foes = all.filter(u => u.side === foe && !u.gone && u.pos);
    const marks = control(board.markers, all), out = [], total = all.filter(u => u.side === side).reduce((t, u) => t + u.points, 0) || 1;
    const lead = (S.score && S.score[side] || 0) - (S.score && S.score[foe] || 0), late = round >= 4;
    const push = lead < 0 && late ? 1.5 : 1, guard = lead > 0 && late ? 1.5 : 1;
    const mood = lead < 0 && late ? [`you are ${-lead} VP behind with ${6 - round} round${round === 5 ? "" : "s"} to score, so markers count half as much again`] : lead > 0 && late ? [`you are ${lead} VP ahead late on, so keeping units counts half as much again`] : [];
    const add = (kind, U, label, why, factors) => {
      const score = r1(factors.reduce((t, f) => t + f.pts, 0));
      if (score > .5) out.push({kind, unit: U.name, id: U.id, label, why, factors: factors.filter(f => Math.abs(f.pts) >= .05).map(f => ({...f, pts: r1(f.pts)})), score});
    };
    const run = game === "aos" ? "run" : "advance";
    for (const U of mine.filter(u => u.pos)) {
      const standing = marks.find(m => dist(U.pos, m.pos) <= CONTROL), here = danger(E, U, U.pos, foes, game, board.er);
      const losing = standing && standing.holder === side && standing[side] - U.oc <= standing[foe];
      // 1. onto a marker
      if (U.oc > 0 && U.move) for (const m of marks) {
        const d = dist(U.pos, m.pos) - CONTROL; if (d <= 0) continue;
        const p = d <= U.move ? 1 : pD6(d - U.move); if (p < .3) continue;
        const now = m[side], then = now + U.oc; if (m.holder === side || then < m[foe]) continue;
        const takes = then > m[foe], f = [];
        f.push({label: takes ? `takes ${m.name}: ${r1(then)} against ${r1(m[foe])}` : `contests ${m.name}: ${r1(then)} each`, pts: (takes ? W.take : W.deny) * p * push});
        if (m.holder === foe && takes) f.push({label: "the other side holds it now", pts: W.deny * p * push});
        if (losing) f.push({label: `gives up ${standing.name}`, pts: -W.leave * push});
        const at = danger(E, U, m.pos, foes, game, board.er); if (at) f.push({label: `${at.by} can then remove about ${pct(at.v)} of it`, pts: -at.v * W.exposed * guard});
        add("marker", U, `Move ${U.name} onto ${m.name}`, p === 1 ? `${r1(d)}" to reach it with a ${U.move}" move.` : `${r1(d)}" away: needs to ${run}, which gets there ${pct(p)} of the time, and then it can't normally shoot or charge.`, f);
      }
      // 2. at an enemy group
      for (const T of foes) {
        const d = dist(U.pos, T.pos), gap = d - (U.move || 0), sh = U.range && d <= (U.move || 0) + U.range ? hit(E, U, T, "ranged", d) : 0;
        const pc = U.move ? p2d6(chargeNeed(gap, game, board.er)) : 0, fi = pc * hit(E, U, T, "melee"), v = Math.max(sh, fi); if (v < .15) continue;
        const shoot = sh >= fi, m = marks.find(k => dist(T.pos, k.pos) <= CONTROL), f = [];
        f.push({label: `removes about ${pct(shoot ? sh : hit(E, U, T, "melee"))} of what is left${shoot ? "" : `, if the charge works (${pct(pc)})`}`, pts: v * W.damage});
        if (T.points) f.push({label: `${T.name} is ${T.points} points`, pts: v * T.points / 100});
        if (m && m.holder === foe && m[foe] - T.oc <= m[side]) f.push({label: `clearing it frees ${m.name}`, pts: v * W.clear * push});
        if (losing && !shoot) f.push({label: `gives up ${standing.name}`, pts: -W.leave * pc});
        add("attack", U, `${shoot ? "Shoot" : "Charge"} ${T.name} with ${U.name}`, shoot ? `${r1(d)}" away, with the weapons that reach that far after a ${U.move || 0}" move.` : `${r1(d)}" away: a ${U.move}" move, then a charge that works ${pct(pc)} of the time.`, f);
      }
      // 3. out of danger
      if (here && here.v >= .5 && !losing && U.move && U.points / total >= .08)
        add("keep", U, `Get ${U.name} out of ${here.by}'s reach`, `${here.by} can remove about ${pct(here.v)} of what is left of it next turn where it stands.`,
          [{label: `it is ${pct(U.points / total)} of your army`, pts: here.v * U.points / total * 10 * W.keep / 6 * guard}]);
    }
    // 4. reserves
    if (round >= 2) for (const U of mine.filter(u => u.reserve && u.oc > 0)) for (const m of marks) {
      if (m.holder === side) continue;
      const close = Math.min(Infinity, ...foes.map(T => dist(T.pos, m.pos))); if (close + CONTROL <= board.gap) continue;
      const then = m[side] + U.oc; if (then <= m[foe]) continue;
      add("arrive", U, `Bring ${U.name} in near ${m.name}`, `The nearest enemy group is ${Number.isFinite(close) ? r1(close) + '" from the marker' : "not on the table"}, so there is room more than ${board.gap}" away. Check how this unit is allowed to arrive.`,
        [{label: `takes ${m.name}: ${r1(then)} against ${r1(m[foe])}`, pts: W.arrive * push}, ...(m.holder === foe ? [{label: "the other side holds it now", pts: W.deny * push}] : [])]);
    }
    out.sort((a, b) => b.score - a.score);
    // the best option of each group first, at most two about one group
    const seen = {}, moves = out.filter(c => (seen[c.id] = (seen[c.id] || 0) + 1) <= 2).slice(0, 8);
    return {version: VERSION, side, round, lead, mood, moves, markers: marks.map(m => ({id: m.id, name: m.name, pos: m.pos, A: m.A, B: m.B, holder: m.holder})),
      unplaced: all.filter(u => !u.gone && !u.pos && !u.reserve).map(u => u.id)};
  }
  const SCOPE = "Straight-line distances between single points, with no terrain, line of sight, engagement or coherency checks. Losses are spread evenly over a group's weapons. One group moves at a time, and abilities, stratagems and commands are not used. The order is a points heuristic you can open up, not a prediction.";
  function text(R, o) {
    const nm = o.names, S = o.state, L = [`GAME AS IT STANDS (entered by the player). Round ${R.round}, ${nm[R.side]} to move. Score ${nm.A} ${S.score.A}, ${nm.B} ${S.score.B}.`];
    for (const m of R.markers) L.push(`- ${m.name}: ${nm.A} ${m.A}, ${nm.B} ${m.B}; ${m.holder ? nm[m.holder] + " holds it" : "nobody holds it"}.`);
    for (const s of ["A", "B"]) L.push(`${nm[s]}: ` + o.units[s].map((x, i) => { const u = S.units[s + (i + 1)] || {}; return `${x.name} (${u.where === "lost" ? "destroyed" : u.where === "reserve" ? "in reserve" : u.pos ? `at ${u.pos.map(v => Math.round(v)).join(",")}` : "not placed"}${u.left != null && u.where !== "lost" ? `, ${u.left} ${x.models === 1 ? "wounds" : "models"} left` : ""})`; }).join("; ") + ".");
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
    let S = null, sel = null, res = null, fk = null, F = null, msg = "";
    const load = () => { try { return JSON.parse(store.getItem(KEY) || "{}"); } catch (_) { return {}; } };
    const save = () => { try { const a = load(); a[ctx().game] = {...S, key: ctx().key}; store.setItem(KEY, JSON.stringify(a)); } catch (_) {} };
    function facts(c) {
      if (fk === c.key) return F;
      const E = root.WHGauntlet.engine(c.game, c.deps); F = {E, units: {A: E.units(c.match.A), B: E.units(c.match.B)}}; fk = c.key; return F;
    }
    function start(c) {
      const old = load()[c.game];
      S = old && old.key === c.key ? old : {lay: c.layout || c.layouts[0], round: 1, turn: "A", score: {A: 0, B: 0}, units: {}};
      if (!c.layouts.includes(S.lay)) S.lay = c.layouts[0];
      if (c.layout && c.layout !== S.lay && !(old && old.key === c.key)) S.lay = c.layout;
    }
    const list = s => F.units[s].map((x, i) => ({x, id: s + (i + 1)}));
    const st = id => S.units[id] || (S.units[id] = {where: "table", pos: null});
    function map(c) {
      const b = c.board(S.lay), zone = (z, s) => z.blocks ? z.blocks.map(([x, y]) => `<rect x="${x * 15}" y="${y * 11}" width="15" height="11"/>`).join("") : `<polygon points="${z.poly.map(p => p.join(",")).join(" ")}"/>`;
      const tok = ["A", "B"].flatMap(s => list(s).map(({x, id}) => { const u = st(id); if (u.where !== "table" || !u.pos) return "";
        return `<g data-lv-tok="${id}" class="lv-t lv-${s.toLowerCase()}${sel === id ? " on" : ""}" transform="translate(${u.pos.join(" ")})"><title>${esc(id + " " + x.name)}</title><circle r="1.7"/><text y=".55" text-anchor="middle">${id}</text></g>`; })).join("");
      const mk = b.markers.map(m => { const h = res && res.markers.find(k => k.id === m.id); return `<g transform="translate(${m.pos.join(" ")})" class="lv-m"><title>${esc(m.name)}</title><circle r="${CONTROL}"/><circle r=".5" class="dot"/>${h && h.holder ? `<text y="-1" text-anchor="middle">${h.holder}</text>` : ""}</g>`; }).join("");
      return `<svg class="lv-map" viewBox="0 0 ${b.width} ${b.height}" role="img" aria-label="Table from above, ${b.width} by ${b.height} inches. Choose a group in the lists, then tap where it is."><g class="lv-za">${zone(b.zones.A)}</g><g class="lv-zb">${zone(b.zones.B)}</g>${mk}${tok}</svg>`;
    }
    function rows(s, c) {
      return `<details class="lv-side" ${sel && sel[0] === s || !sel && s === "A" ? "open" : ""} data-lv-side="${s}"><summary><b>${esc(c.names[s])}</b> <span class="src">Army ${s}</span></summary><ul>${list(s).map(({x, id}) => {
        const u = st(id), one = x.models === 1, full = one ? x.defence.wounds : x.models;
        return `<li${sel === id ? ' class="on"' : ""}><button type="button" class="lnk" data-lv-pick="${id}" aria-pressed="${sel === id}">${id} ${esc(x.name)}</button>
          <span class="lv-ctl"><label><span class="sr">${esc(x.name)}: </span>${one ? "Wounds" : "Models"}<input type="number" inputmode="numeric" min="0" max="${full}" value="${u.where === "lost" ? 0 : u.left ?? full}" data-lv-left="${id}"> of ${full}</label>
          <label><span class="sr">${esc(x.name)} is </span><select data-lv-where="${id}"><option value="table"${u.where === "table" ? " selected" : ""}>${u.pos ? "On the table" : "Not placed"}</option><option value="reserve"${u.where === "reserve" ? " selected" : ""}>In reserve</option><option value="lost"${u.where === "lost" ? " selected" : ""}>Destroyed</option></select></label></span></li>`; }).join("")}</ul></details>`;
    }
    function results(c) {
      if (!res) return "";
      return `<h4>${esc(c.names[res.side])}, round ${res.round}: moves to look at first</h4>${res.mood.length ? `<p class="src">Because ${esc(res.mood[0])}.</p>` : ""}
        ${res.moves.length ? `<ol class="mc-list">${res.moves.map(m => `<li><b>${esc(m.label)}</b> <span class="mc-pts" title="page points">${m.score}</span><div class="src">${esc(m.why)}</div><details class="mc-why"><summary>Why this place</summary><ul>${m.factors.map(f => `<li>${esc(f.label)}: ${f.pts > 0 ? "+" : ""}${f.pts}</li>`).join("")}</ul></details></li>`).join("")}</ol>` : '<p class="src">No move the page can name from these places. Place more groups, or check that the right player is to move.</p>'}
        <p class="src">Markers now: ${res.markers.map(m => `${esc(m.name)} ${m.A} to ${m.B}`).join("; ")}.${res.unplaced.length ? ` ${res.unplaced.length} group${res.unplaced.length === 1 ? " is" : "s are"} not placed and not counted.` : ""}</p>
        <div class="tools"><button type="button" class="lnk" data-lv-copy>Copy this position as a question for Pip</button></div>`;
    }
    function draw() {
      const c = ctx(); if (!c.match.A.found.length || !c.match.B.found.length) { host.innerHTML = '<p class="src">Add both lists first.</p>'; return; }
      facts(c); if (!S || S.key && S.key !== c.key || S.game && S.game !== c.game) { start(c); res = null; sel = null; }
      S.key = c.key; S.game = c.game;
      const num = (k, v, lab, max) => `<label>${lab}<input type="number" inputmode="numeric" min="0" max="${max}" value="${v}" data-lv-set="${k}"></label>`;
      host.innerHTML = `<div class="lv-top"><label>Table<select data-lv-set="lay">${c.layouts.map(n => `<option${n === S.lay ? " selected" : ""}>${esc(n)}</option>`).join("")}</select></label>
        <label>Round<select data-lv-set="round">${[1, 2, 3, 4, 5].map(n => `<option${n === +S.round ? " selected" : ""}>${n}</option>`).join("")}</select></label>
        <label>To move<select data-lv-set="turn">${["A", "B"].map(s => `<option value="${s}"${s === S.turn ? " selected" : ""}>${esc(c.names[s])} (${s})</option>`).join("")}</select></label>
        ${num("A", S.score.A, "Score A", 100)}${num("B", S.score.B, "Score B", 100)}</div>
        <p class="src" role="status">${esc(msg || (sel ? `Tap the table where ${sel} is.` : "Choose a group, then tap the table where it is. Or start from the deployment zones and correct it."))}</p>
        <div class="lv-grid"><div>${map(c)}<div class="tools"><button type="button" class="go sm" data-lv-go>Rank my moves</button><button type="button" class="lnk" data-lv-spread>Place the rest in their zones</button><button type="button" class="lnk" data-lv-clear>Clear the table</button></div><div data-lv-res>${results(c)}</div></div><div>${rows("A", c)}${rows("B", c)}</div></div>
        <p class="src">${esc(SCOPE)}</p>`;
      msg = "";
    }
    const changed = () => { res = null; save(); draw(); };
    host.addEventListener("click", e => {
      const c = ctx(), svg = e.target.closest("svg.lv-map"), b = e.target.closest("button");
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
      else if (d.lvGo !== undefined) { res = rank({game: c.game, E: F.E, units: F.units, board: c.board(S.lay), state: S}); draw(); host.querySelector("[data-lv-res]").scrollIntoView?.({block: "nearest"}); }
      else if (d.lvSpread !== undefined) { const g = c.board(S.lay); for (const s of ["A", "B"]) { const L = list(s).filter(x => st(x.id).where === "table" && !st(x.id).pos), P = spread(g.zones[s], c.inside, g.width, g.height, L.length); L.forEach((x, i) => { st(x.id).pos = P[i]; }); } msg = "Placed for you as a starting point only. Move each group to where it really is."; changed(); }
      else if (d.lvClear !== undefined) { S.units = {}; sel = null; msg = "Cleared."; changed(); }
      else if (d.lvCopy !== undefined && res) c.copy(text(res, {names: c.names, units: F.units, state: S})).then(ok => { b.textContent = ok ? "Copied" : "Copying is blocked here"; });
    });
    host.addEventListener("change", e => {
      const d = e.target.dataset, v = e.target.value;
      if (d.lvSet) { if (d.lvSet === "A" || d.lvSet === "B") S.score[d.lvSet] = Math.max(0, parseInt(v) || 0); else if (d.lvSet === "round") S.round = +v; else { if (d.lvSet === "lay") for (const u of Object.values(S.units)) u.pos = null; S[d.lvSet] = v; } }
      else if (d.lvLeft) { const u = st(d.lvLeft), n = Math.max(0, parseInt(v) || 0); u.left = n; u.where = n ? (u.where === "lost" ? "table" : u.where) : "lost"; }
      else if (d.lvWhere) { const u = st(d.lvWhere); u.where = v; if (v !== "lost" && u.left === 0) delete u.left; }
      else return;
      changed();
    });
    draw();
    return {draw, state: () => S};
  }
  const api = {VERSION, SCOPE, WEIGHTS: W, unit, hit, control, rank, text, spread, p2d6, mount};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHLive = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
