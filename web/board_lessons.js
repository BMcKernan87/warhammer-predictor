/* Measuring lessons on small exact boards (R4, WC-033..037, WC-040).
 * Each board is authored: round bases with stated sizes, flat solid rectangles,
 * one marker and stated movement permissions. The page measures it, so every
 * verdict comes from the geometry below, never from a picture.
 * Supported: base-edge distances, routes around solid rectangles and around
 * no-go circles near enemy models, control range, charge contact odds and
 * casualty choice for control. Not modelled: coherency, vertical distances,
 * pile-in and consolidation, which models can fight, and terrain rules beyond
 * "solid". Every lesson says so on the board. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const T = () => root.WHTactics || (node && require("./tactics.js"));
  const A = () => (root.WHAoS || (node && require("./aos_play.js")))?.tactics;
  const MM = 25.4;
  const base = mm => mm / MM / 2;                  // radius in inches
  const RANGE = 3;                                 // control range, both systems (marker centre to base edge here)
  const STEP = 0.1;                                // route grid, inches
  const fmt = x => (Math.round(x * 10) / 10).toFixed(1);
  const pct = p => Math.round(100 * p) + "%";

  // Shortest route over a 16-direction grid (about 1% longer than a true straight line).
  // Solid rectangles are padded by the moving model's base radius; a no-go circle
  // keeps the moving model's centre outside its radius; the board edge is padded too.
  function routes(b, start, r, nogo = []) {
    const W = Math.round(b.w / STEP) + 1, H = Math.round(b.h / STEP) + 1, N = W * H;
    const free = new Uint8Array(N);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = i * STEP, y = j * STEP;
      let ok = x >= r - 1e-9 && y >= r - 1e-9 && x <= b.w - r + 1e-9 && y <= b.h - r + 1e-9;
      for (const t of b.terrain || []) if (ok && x > t.x - r && x < t.x + t.w + r && y > t.y - r && y < t.y + t.h + r) {
        const dx = Math.max(t.x - x, 0, x - t.x - t.w), dy = Math.max(t.y - y, 0, y - t.y - t.h);
        if (Math.hypot(dx, dy) < r) ok = false;
      }
      for (const c of nogo) if (ok && Math.hypot(x - c.x, y - c.y) < c.r) ok = false;
      free[j * W + i] = ok ? 1 : 0;
    }
    const dist = new Float64Array(N).fill(Infinity);
    const si = Math.round(start.x / STEP), sj = Math.round(start.y / STEP), s = sj * W + si;
    if (!free[s]) return {at: () => Infinity, best: () => Infinity};
    const moves = [];
    for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, 2], [2, 1]])
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) moves.push([dx * sx, dy * sy]);
    const uniq = [...new Map(moves.map(m => [String(m), m])).values()].map(([dx, dy]) => [dx, dy, Math.hypot(dx, dy) * STEP]);
    // binary heap
    const heap = [[0, s]]; dist[s] = 0;
    const push = e => { heap.push(e); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, rr = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (rr < heap.length && heap[rr][0] < heap[m][0]) m = rr; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const clearStep = (i, j, dx, dy) => {
      // a knight step must not cut a blocked corner
      if (Math.abs(dx) + Math.abs(dy) < 3) return Math.abs(dx) + Math.abs(dy) < 2 || (free[j * W + i + dx] && free[(j + dy) * W + i]);
      const hx = Math.abs(dx) === 2 ? dx / 2 : 0, hy = Math.abs(dy) === 2 ? dy / 2 : 0;
      return free[(j + hy) * W + i + hx] && free[(j + dy - hy) * W + i + dx - hx] && free[(j + Math.sign(dy)) * W + i + Math.sign(dx)];
    };
    while (heap.length) {
      const [d, k] = pop();
      if (d > dist[k]) continue;
      const i = k % W, j = (k - i) / W;
      for (const [dx, dy, c] of uniq) {
        const ni = i + dx, nj = j + dy;
        if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const n = nj * W + ni;
        if (!free[n] || !clearStep(i, j, dx, dy)) continue;
        if (d + c < dist[n]) { dist[n] = d + c; push([d + c, n]); }
      }
    }
    // Snapping the start to the grid can add up to half a step; correct for it.
    const snap = Math.hypot(si * STEP - start.x, sj * STEP - start.y);
    return {
      // shortest route length to any point whose centre is within rad of p
      best(p, rad) {
        let m = Infinity;
        for (let j = Math.max(0, Math.floor((p.y - rad) / STEP)); j <= Math.min(H - 1, Math.ceil((p.y + rad) / STEP)); j++)
          for (let i = Math.max(0, Math.floor((p.x - rad) / STEP)); i <= Math.min(W - 1, Math.ceil((p.x + rad) / STEP)); i++)
            if (Math.hypot(i * STEP - p.x, j * STEP - p.y) <= rad + 1e-9 && dist[j * W + i] < m) m = dist[j * W + i];
        return m === Infinity ? m : Math.max(0, m - snap);
      }
    };
  }
  const edge = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r;
  const inRange = (m, mk) => Math.hypot(m.x - mk.x, m.y - mk.y) - m.r <= RANGE + 1e-9;

  // ---------- the four lesson slices ----------
  // Reach: how many models of a unit can end within control range after one move?
  function reach(b, unit, move) {
    const per = unit.map(m => {
      const need = routes(b, m, m.r).best(b.marker, RANGE + m.r);
      return {need, ok: need <= move + 1e-9};
    });
    return {count: per.filter(x => x.ok).length, per, margin: Math.min(...per.map(x => Math.abs(x.need - move)))};
  }
  // Screen: can the enemy model end within control range of the marker without
  // moving within `zone` inches of any screening model?
  function screen(b, mover, move, screeners, zone) {
    const nogo = screeners.map(s => ({x: s.x, y: s.y, r: zone + s.r + mover.r}));
    const need = routes(b, mover, mover.r, nogo).best(b.marker, RANGE + mover.r);
    return {reaches: need <= move + 1e-9, need, margin: need === Infinity ? Infinity : Math.abs(need - move)};
  }
  // Contact: closest base edges in a straight line (no terrain between on these boards).
  function gap(from, to) { return Math.min(...from.flatMap(a => to.map(b => edge(a, b)))); }
  // Control after casualties: sum of control values within range, per side.
  function control(models, mk) {
    const t = {own: 0, enemy: 0};
    for (const m of models) if (inRange(m, mk)) t[m.side] += m.oc;
    return t;
  }

  // ---------- authored boards ----------
  const r32 = base(32), r40 = base(40), r60 = base(60);
  const col = (x, ys, r, extra = {}) => ys.map((y, i) => ({x, y, r, side: "own", n: i + 1, ...extra}));
  function lessons(game) {
    const aos = game === "aos", zone = aos ? 3 : 2, chance = aos ? d => A()?.chargeChance(d) : d => T()?.chargeChance(d);
    const out = [];
    // 1. Reach around a wall
    {
      const b = {w: 18, h: 14, terrain: [{x: 7, y: 2.5, w: 1, h: 7.5}], marker: {x: 13, y: 7, label: "M"}};
      const unit = col(3.5, [4.5, 6, 7.5, 9, 10.5], r32);
      for (const [v, move] of [[0, 8], [1, 10]]) {
        const r = reach(b, unit, move);
        out.push({kind: "reach", v, board: {...b, models: unit, note: "32 mm bases · Move " + move + "″ · solid wall"}, move, result: r});
      }
    }
    // 2. Screen with and without a gap
    {
      const b = {w: 24, h: aos ? 16 : 14, terrain: [], marker: {x: 20, y: aos ? 8 : 7, label: "H"}};
      const mover = {x: 8, y: aos ? 8 : 7, r: r40, side: "enemy"};
      const lines = aos ? [[2, 7, 12, 15], [2, 5.5, 15]] : [[2.5, 5.5, 8.5, 11.5], [2.5, 5.5, 13]];
      for (const [v, ys] of lines.entries()) {
        const s = col(13, ys, r32);
        const r = screen(b, mover, 10, s, zone);
        out.push({kind: "screen", v, board: {...b, models: [...s, {...mover, n: 1}], note: "Your screen: 32 mm bases · their model: 40 mm, Move 10″ · no-go " + zone + "″"}, zone, result: r});
      }
    }
    // 3. Charge contact: closest edges, not unit centres. X is one 80 mm model; Y is
    // three 32 mm models side by side. Positions put X's centre farther away but its edge closer.
    {
      const b = {w: 18, h: 12, terrain: [], marker: null};
      const charger = col(2, [5.25, 6.75], r32), r80 = base(80);
      const X = [{x: 11.38, y: 3, r: r80, side: "enemy", n: 1}];
      const line = x => [7.6, 9, 10.4].map((y, i) => ({x, y, r: r32, side: "enemy", n: i + 1}));
      const centre = arr => ({x: arr.reduce((t, m) => t + m.x, 0) / arr.length, y: arr.reduce((t, m) => t + m.y, 0) / arr.length});
      const from = centre(charger);
      for (const [v, Y] of [[0, line(11.27)], [1, line(9.51)]]) {
        const gx = gap(charger, X), gy = gap(charger, Y);
        const cx = Math.hypot(centre(X).x - from.x, centre(X).y - from.y), cy = Math.hypot(centre(Y).x - from.x, centre(Y).y - from.y);
        out.push({kind: "contact", v, board: {...b, models: [...charger, ...X.map(m => ({...m, label: "X"})), ...Y.map(m => ({...m, label: "Y"}))], note: "Chargers 32 mm · target X one 80 mm model · target Y three 32 mm models"},
          gx, gy, px: chance(gx), py: chance(gy), cx, cy});
      }
    }
    // 4. Casualties and control
    {
      const b = {w: 14, h: 10, terrain: [], marker: {x: 7, y: 5, label: "M"}};
      const oc = 2, theirs = 5;
      const own = [{x: 6, y: 3.2}, {x: 7.8, y: 3.4}, {x: 6.6, y: 6.8}, {x: 2.2, y: 2}, {x: 2.6, y: 8.2}].map((p, i) => ({...p, r: r32, side: "own", oc, n: i + 1}));
      const enemy = [{x: 10.6, y: 5, r: r60, side: "enemy", oc: theirs, n: 1}];
      const inside = own.filter(m => inRange(m, b.marker)), outside = own.filter(m => !inRange(m, b.marker));
      for (const [v, losses] of [[0, 2], [1, 3]]) {
        const before = control([...own, ...enemy], b.marker);
        const outFirst = [...outside, ...inside].slice(losses), inFirst = [...inside, ...outside].slice(losses);
        out.push({kind: "control", v, board: {...b, models: [...own, ...enemy], note: (aos ? "Control" : "OC") + " " + oc + " each · their model " + theirs},
          oc, theirs, losses, inside: inside.length, before, keepOut: control([...outFirst, ...enemy], b.marker), loseIn: control([...inFirst, ...enemy], b.marker)});
      }
    }
    return out;
  }

  // ---------- practice cases ----------
  const SOURCE = "Measured on this exact board (board_lessons.js) · sizes and permissions as stated";
  function cases(c, add) {
    const aos = c.game === "aos", list = lessons(c.game);
    const name = (arr, fallback) => (arr || []).map(u => u && u.name).filter(Boolean)[0] || fallback;
    const own = name(c.own, "your unit"), foe = name(c.enemy, "their unit");
    const R = aos ? "combat range (3″)" : "Engagement Range (2″)";
    for (const L of list) {
      if (L.kind === "reach") {
        const n = L.result.count, choices = ["None", "One", "Two", "Three", "Four", "All five"];
        add("Measuring", "How many can reach the marker?",
          "Five models of " + own + " (32 mm bases) stand left of a solid wall. Each can move " + L.move + "″. A model counts if its base edge ends within 3″ of the marker's centre. Routes go around the wall; models may pass each other. Coherency is not checked here.",
          "How many of the five can end within 3″ of the marker after this move?", choices, n,
          n + " of 5. Measured routes around the wall need " + L.result.per.map(x => x.need === Infinity ? "no route" : fmt(x.need) + "″").join(", ") + " against a move of " + L.move + "″. A straight ruler line through the wall would overcount.",
          "Measure around terrain, from the base edge, before you promise a marker.", L.v, SOURCE, {board: L.board, grade: "exact"});
      } else if (L.kind === "screen") {
        add("Measuring", "Does the screen hold?",
          "Your " + ["", "one", "two", "three", "four", "five"][L.board.models.filter(m => m.side === "own").length] + " 32 mm models screen marker H. Their model (40 mm base, Move 10″) wants to end within 3″ of H. In this exercise it may not move within " + R.replace(/ \(.*/, "") + " of your models: no closer than " + L.zone + "″, base to base.",
          "Can their model reach H this move?", ["The screen holds", "It can reach H"], L.result.reaches ? 1 : 0,
          L.result.reaches ? "There is a gap. The shortest legal route needs " + fmt(L.result.need) + "″, within its 10″ move. Each screening model blocks a circle " + L.zone + "″ wider than its base, and two circles must overlap to seal a lane."
            : "Every lane is closed: the no-go circles around your models overlap and meet the board edges, so no legal route reaches H.",
          "Check the gaps between screening models: double the no-go distance plus both bases is the widest gap that still holds.", L.v, SOURCE, {board: L.board, grade: "conditional"});
      } else if (L.kind === "contact") {
        const x = L.px, y = L.py, ans = x > y ? 0 : y > x ? 1 : 2;
        add("Measuring", "Which charge is more likely to connect?",
          "Two of " + own + " (32 mm) can charge target X (one 80 mm model) or target Y (three 32 mm models). Nothing blocks either path. " + (aos ? "An AoS charge rolls 2D6 and must finish within ½″." : "A 40K charge rolls 2D6 and the target must be within the roll."),
          "Which target has the better chance of contact?", ["Target X", "Target Y", "The same"], ans,
          "Closest base edges: X " + L.gx.toFixed(2) + "″ (" + pct(x) + "), Y " + L.gy.toFixed(2) + "″ (" + pct(y) + "). Unit centres are " + fmt(L.cx) + "″ and " + fmt(L.cy) + "″" + ((L.cx > L.cy) !== (L.gx > L.gy) ? ", so measuring between centres would point to the wrong target." : ".") + " This is the chance of contact only; placement and the fight are not graded here.",
          "Measure from your closest base edge to their closest base edge, not between unit centres.", L.v, SOURCE, {board: L.board, grade: "exact"});
      } else if (L.kind === "control") {
        const ctl = aos ? "Control" : "OC", keep = L.keepOut.own > L.keepOut.enemy, words = ["", "one model", "two models", "three models"][L.losses];
        add("Measuring", "Which casualties keep the marker?",
          "Five of " + own + " (" + ctl + " " + L.oc + " each) and " + foe + " (" + ctl + " " + L.theirs + ") contest marker M. " + L.inside + " of yours are within 3″. Before the attack you have " + L.before.own + " to their " + L.before.enemy + ". You lose " + words + " and choose which.",
          "Which removal keeps M at the next control check?", ["Take them from models outside the range first", "Take them from models inside the range", "Neither keeps M"], keep ? 0 : 2,
          "Taking losses outside the range first leaves " + L.keepOut.own + " against " + L.keepOut.enemy + "; taking them inside leaves " + L.loseIn.own + " against " + L.loseIn.enemy + ". " + (keep ? "Remove the models that are out of range." : "Even the best removal falls short: plan another unit onto M or deny theirs."),
          "Note which models are in range before casualties. The control count is taken after them, so the two snapshots differ.", L.v, SOURCE, {board: L.board, grade: "exact"});
      }
    }
  }

  // ---------- drawing (SVG with a text list for screen readers) ----------
  const esc = x => String(x ?? "").replace(/[&<>"']/g, ch => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch]));
  function svg(b) {
    if (!b) return "";
    const n = (x) => +x.toFixed(2);
    const parts = [`<rect x="0" y="0" width="${b.w}" height="${b.h}" fill="var(--bg,#f7f5ef)" stroke="var(--line,#999)" stroke-width=".06"/>`];
    for (let x = 1; x < b.w; x++) parts.push(`<line x1="${x}" y1="0" x2="${x}" y2="${b.h}" stroke="var(--line,#ccc)" stroke-width=".02"/>`);
    for (let y = 1; y < b.h; y++) parts.push(`<line x1="0" y1="${y}" x2="${b.w}" y2="${y}" stroke="var(--line,#ccc)" stroke-width=".02"/>`);
    for (const t of b.terrain || []) parts.push(`<rect x="${t.x}" y="${t.y}" width="${t.w}" height="${t.h}" fill="#777" opacity=".75"/>`);
    if (b.marker) parts.push(`<circle cx="${b.marker.x}" cy="${b.marker.y}" r="${RANGE}" fill="none" stroke="#b08a2e" stroke-width=".06" stroke-dasharray=".25 .2"/><circle cx="${b.marker.x}" cy="${b.marker.y}" r=".39" fill="#b08a2e"/><text x="${b.marker.x}" y="${n(b.marker.y + .2)}" font-size=".55" text-anchor="middle" fill="#fff">${esc(b.marker.label)}</text>`);
    for (const m of b.models || []) parts.push(`<circle cx="${m.x}" cy="${m.y}" r="${n(m.r)}" fill="${m.side === "own" ? "#2f5d8a" : "#9a2f2f"}" stroke="#fff" stroke-width=".05"/>` +
      (m.label ? `<text x="${m.x}" y="${n(m.y + .18)}" font-size=".5" text-anchor="middle" fill="#fff">${esc(m.label)}</text>` : ""));
    const desc = "Board " + b.w + " by " + b.h + " inches. " + (b.marker ? "Marker " + b.marker.label + " at " + b.marker.x + ", " + b.marker.y + " with a 3 inch range ring. " : "") +
      (b.terrain || []).map(t => "Solid terrain from " + t.x + ", " + t.y + ", " + t.w + " wide and " + t.h + " tall. ").join("") +
      (b.models || []).map(m => (m.side === "own" ? "Your" : "Their") + " model" + (m.label ? " " + m.label : "") + " at " + m.x + ", " + m.y + ". ").join("");
    return `<figure class="pip-board"><svg viewBox="-0.2 -0.2 ${b.w + .4} ${b.h + .4}" role="img" aria-label="${esc(desc)}" preserveAspectRatio="xMidYMid meet">${parts.join("")}</svg>
      <figcaption class="src">1 square = 1″ · blue = yours, red = theirs · dashed ring = 3″ from the marker · ${esc(b.note || "")}. Positions are measured by the page; the picture is a guide.</figcaption></figure>`;
  }
  const api = {routes, reach, screen, gap, control, lessons, cases, svg, base, RANGE};
  if (node) module.exports = api;
  else root.WHBoardLessons = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
