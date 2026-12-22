/* Board overlays on one VTT position (phase 2 R2, review item 8). Toggleable
 * layers drawn from recorded, revealed bases only (WHGameScreen.read):
 *   move     your movement allowance as straight-line rings (ignores terrain);
 *   charge   2D6 odds between your unit and each enemy unit, from base edges;
 *   screen   9″ rings around your models: enemy reserves arrive more than 9″
 *            from every one of your models, in both systems;
 *   control  3″ objective range around each marker (marker radius 20 mm).
 *   sight    which of your models have a line to each enemy unit that stays off
 *            every recorded terrain footprint. Heights are not in the replay,
 *            so a line over a footprint is "depends on its height", not blocked;
 *   retreat  AoS retreat or 40K fall-back: whether the whole unit, shifted together in a
 *            straight line, can end out of every enemy's combat (3″) or engagement (2″) range.
 * Exposes WHGameOverlays. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const ground = () => node ? require("./live_ground.js") : root.WHLiveGround;
  const detour = () => node ? require("./game_detour.js") : root.WHGameDetour;
  const RESERVE = 9, CONTROL = 3, MARKER = 20 / 25.4, W = 60, H = 44;
  const LAYERS = [
    ["move", "Movement reach"], ["charge", "Charge odds"], ["screen", "Reserve screen (9″)"], ["control", "Objective range (3″)"],
    ["sight", "Sight lines"], ["retreat", "Retreat"]
  ];
  const UNSUPPORTED = [
    "Sight over or through terrain · not decided: the recording has no terrain heights. Other models are not counted as cover."
  ];
  function ways(need) {
    if (need <= 2) return 36;
    if (need > 12) return 0;
    let n = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) n++;
    return n;
  }
  function closest(a, b) {
    let best = null;
    for (const m of a) for (const e of b) {
      const gap = Math.hypot(m.pos[0] - e.pos[0], m.pos[1] - e.pos[1]) - m.r - e.r;
      if (!best || gap < best.gap) best = {gap, from: m, to: e};
    }
    return best;
  }
  // Three points across a base, square to the line between two models.
  function across(m, other) {
    const dx = other.pos[0] - m.pos[0], dy = other.pos[1] - m.pos[1], l = Math.hypot(dx, dy) || 1, k = m.r * 0.98;
    return [m.pos, [m.pos[0] - dy / l * k, m.pos[1] + dx / l * k], [m.pos[0] + dy / l * k, m.pos[1] - dx / l * k]];
  }
  /* For each enemy unit: how many of your models have at least one of nine sampled lines (centre and both sides of each base) that
   * crosses no recorded footprint, one such line to draw, and otherwise the footprints in the way of the closest pair. */
  function sight(own, foes, terrain) {
    const G = ground(), crosses = (a, b) => terrain.filter(t => G.crosses(t, a, b));
    return foes.map(f => {
      let clear = 0, line = null, over = [];
      for (const m of own) {
        let found = null;
        for (const e of f.discs) {
          for (const a of across(m, e)) { for (const b of across(e, m)) if (!crosses(a, b).length) { found = [a, b]; break; } if (found) break; }
          if (found) break;
        }
        if (found) { clear++; line ||= found; }
      }
      if (!clear) { const c = closest(own, f.discs); line = [c.from.pos, c.to.pos]; over = [...new Set(crosses(...line).map(t => t.name || "terrain"))]; }
      return {unitId: f.unitId, name: f.name, clear, of: own.length, line, over};
    });
  }
  const RANGE = {aos: 3, "40k": 2};
  function segGap(a, d, p) {
    const l2 = d[0] * d[0] + d[1] * d[1], t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2)) : 0;
    return Math.hypot(a[0] + t * d[0] - p[0], a[1] + t * d[1] - p[1]);
  }
  /* AoS RETREAT: up to Move, through combat ranges but not through models, ending outside every enemy combat range. The whole
   * formation shifts together, so its spacing holds. 32 directions, half-inch steps.
   * 40K fall back (core rule 09.07): up to Move, ending unengaged. Ordered Retreat goes round enemy models; Desperate Escape
   * (through = true) may cross them, with a hazard roll for each model. */
  function retreat(own, allies, foes, terrain, allowance, game = "aos", through = false) {
    const S = screen(), D = detour(), enemies = foes.flatMap(f => f.discs), others = through ? allies : [...enemies, ...allies], COMBAT = RANGE[game];
    const gap = (m, v) => Math.min(Infinity, ...enemies.map(e => Math.hypot(m.pos[0] + v[0] - e.pos[0], m.pos[1] + v[1] - e.pos[1]) - m.r - e.r));
    if (!own.some(m => gap(m, [0, 0]) <= COMBAT + 1e-9)) return {engaged: false};
    const ends = [];
    for (let i = 0; i < 32; i++) for (let l = 0.5; l <= allowance + 1e-9; l += 0.5) {
      const v = [Math.cos(i * Math.PI / 16) * l, Math.sin(i * Math.PI / 16) * l];
      // a longer shift the same way meets the same obstacle
      if (own.some(m => !S.inside([m.pos[0] + v[0], m.pos[1] + v[1]], m.r) || others.some(e => segGap(m.pos, v, e.pos) < m.r + e.r - 1e-6 && segGap(m.pos, v, e.pos) < Math.hypot(m.pos[0] - e.pos[0], m.pos[1] - e.pos[1]) - 1e-6) ||
        terrain.some(t => D.entry(m.pos, [m.pos[0] + v[0], m.pos[1] + v[1]], m.r, t) !== null))) break;
      if (own.every(m => gap(m, v) > COMBAT + 1e-6)) ends.push({v, l});
    }
    return {engaged: true, ends, best: ends.slice().sort((a, b) => a.l - b.l)[0] || null};
  }
  // Pure: everything the view draws. scene from WHGameScreen.read; objectives from the snapshot.
  function layers(scene, objectives = [], allowance = 6, terrain = []) {
    if (!scene || scene.reason || !scene.own) return {reason: scene?.reason || "No living source unit to inspect."};
    const S = screen(), game = scene.own.game;
    const own = S.discs(scene.own), allies = (scene.allies || []).flatMap(u => S.discs(u));
    const foes = (scene.foes || []).map(u => ({unitId: u.unitId, name: u.unitName || u.unitId, discs: S.discs(u)})).filter(u => u.discs.length);
    if (!own.length) return {reason: "No living models in this unit."};
    const charges = foes.map(f => {
      const c = closest(own, f.discs), gap = Math.max(0, c.gap);
      const need = Math.ceil((game === "aos" ? gap - 0.5 : gap) - 1e-6);
      return {unitId: f.unitId, name: f.name, gap, need, ways: c.gap <= 0 ? null : ways(need), from: c.from.pos, to: c.to.pos};
    });
    const marks = (objectives || []).filter(o => Array.isArray(o?.pos) && o.pos.every(Number.isFinite));
    const walls = (terrain || []).filter(t => t && t.kind !== "decorative" && [t.x, t.y, t.w, t.h].every(Number.isFinite) && t.w > 0 && t.h > 0);
    return {game, own, allies, foes, terrain: walls, sight: sight(own, foes, walls), allowance: Number.isFinite(allowance) ? Math.max(0, Math.min(24, allowance)) : 6,
      charges, objectives: marks, reserve: RESERVE, control: CONTROL + MARKER, unsupported: UNSUPPORTED};
  }
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  function svg(data, on) {
    const k = 10, x = n => n * k, circle = (p, r, cls) => '<circle class="' + cls + '" cx="' + x(p[0]) + '" cy="' + x(p[1]) + '" r="' + r * k + '"/>';
    let out = '<svg data-overlay-board viewBox="0 0 ' + W * k + ' ' + H * k + '" role="img" aria-label="Board overlays"><rect class="overlay-board" x="0" y="0" width="' + W * k + '" height="' + H * k + '"/>';
    for (const t of data.terrain || []) out += '<rect class="overlay-terrain" x="' + x(t.x) + '" y="' + x(t.y) + '" width="' + t.w * k + '" height="' + t.h * k + '"><title>' + esc(t.name || "Terrain") + '</title></rect>';
    if (on.screen) for (const m of [...data.own, ...data.allies]) out += circle(m.pos, data.reserve + m.r, "overlay-screen");
    if (on.move) for (const m of data.own) out += circle(m.pos, data.allowance + m.r, "overlay-move");
    if (on.control) for (const o of data.objectives) out += circle(o.pos, data.control, "overlay-control");
    for (const o of data.objectives) out += circle(o.pos, MARKER, "model-marker");
    for (const m of data.allies) out += circle(m.pos, m.r, "screen-friend model-muted");
    for (const m of data.own) out += circle(m.pos, m.r, "screen-friend");
    for (const f of data.foes) for (const m of f.discs) out += circle(m.pos, m.r, "screen-enemy");
    if (on.charge) for (const c of data.charges)
      out += '<path class="overlay-charge" d="M' + x(c.from[0]) + ' ' + x(c.from[1]) + 'L' + x(c.to[0]) + ' ' + x(c.to[1]) + '"/>';
    if (on.sight) for (const s of data.sight)
      out += '<path class="overlay-sight' + (s.clear ? "" : " overlay-sight-over") + '" d="M' + s.line.map(p => x(p[0]) + ' ' + x(p[1])).join("L") + '"/>';
    if (on.retreat && data.retreat?.best) for (const m of data.own) {
      const p = [m.pos[0] + data.retreat.best.v[0], m.pos[1] + data.retreat.best.v[1]];
      out += '<path class="overlay-charge" d="M' + x(m.pos[0]) + ' ' + x(m.pos[1]) + 'L' + x(p[0]) + ' ' + x(p[1]) + '"/>' + circle(p, m.r, "overlay-retreat");
    }
    return out + '</svg>';
  }
  function chargeText(c, game) {
    const gap = Number(c.gap.toFixed(1)) + "″";
    if (c.ways === null) return esc(c.name) + " · " + gap + " · bases already touch";
    if (c.need > 12) return esc(c.name) + " · " + gap + " · out of 2D6 charge range";
    return esc(c.name) + " · " + gap + " edge to edge · needs " + c.need + "+ on 2D6 · " + Math.round(c.ways / 36 * 100) + "% (" + c.ways + "/36), either way";
  }
  const sightText = s => esc(s.name) + " · " + (s.clear ? s.clear + " of " + s.of + " models have a line that crosses no terrain" :
    "every line checked crosses " + esc(s.over.join(", ") || "terrain") + ": whether you can see it depends on the height");
  function fallBackText(r, allowance) {
    if (!r.engaged) return "This unit is not within 2″ of an enemy model, so it is not engaged and has nothing to fall back from.";
    const after = " A unit that falls back cannot shoot, charge or start an action that turn.";
    if (r.best && !r.through) return "Ordered Retreat: the whole unit can shift " + r.best.l + "″ in a straight line, round every enemy model, and end unengaged (dashed bases). Not allowed while it is battle-shocked." + after;
    if (r.best) return "Only by Desperate Escape: a " + r.best.l + "″ straight shift gets the whole unit out, but it crosses enemy models, so every model makes a hazard roll (dashed bases)." + after;
    return "Moving together in a straight line, the unit cannot end unengaged within " + allowance + "″. Models moving separately, or round a corner, might.";
  }
  function retreatText(r, allowance) {
    if (!r.engaged) return "This unit is not within 3″ of an enemy model, so it has nothing to retreat from.";
    if (!r.best) return "Moving together in a straight line, the unit cannot get out of every enemy combat range within " + allowance + "″. Models moving separately, or round a corner, might.";
    return "The whole unit can shift " + r.best.l + "″ in a straight line and end out of every enemy combat range (dashed bases). A retreat costs D3 mortal damage, and the unit cannot charge that turn.";
  }
  function mount(map, host, scene, snapshot, terrain = []) {
    const data = layers(scene, snapshot?.objectives || [], 6, terrain);
    map.replaceChildren();
    if (data.reason) { host.textContent = data.reason; return; }
    const on = {move: true, charge: true, screen: false, control: true, sight: false, retreat: false}, g40 = data.game === "40k", shown = LAYERS.map(([k, l]) => [k, k === "retreat" && g40 ? "Fall back" : l]);
    function leave() {
      const go = through => ({...retreat(data.own, data.allies, data.foes, data.terrain, data.allowance, data.game, through), through}), first = go(false);
      return g40 && first.engaged && !first.best ? go(true) : first;
    }
    host.innerHTML = '<fieldset class="overlay-toggles"><legend>Show on the board</legend>' +
      shown.map(([k, label]) => '<label><input type="checkbox" data-overlay="' + k + '"' + (on[k] ? " checked" : "") + '> ' + esc(label) + '</label>').join("") +
      '</fieldset><label>Movement allowance<select data-overlay-move>' +
      Array.from({length: 13}, (_, i) => i * 2).map(n => '<option value="' + n + '"' + (n === 6 ? " selected" : "") + '>' + n + '″</option>').join("") +
      '</select></label><div data-overlay-charges></div><div data-overlay-sight></div><div data-overlay-retreat></div><ul class="src" data-overlay-unsupported>' +
      data.unsupported.map(t => '<li>' + esc(t) + '</li>').join("") + '</ul>' +
      '<p class="model-source">Recorded bases at this step. Rings are straight-line distances; terrain, other units and abilities are ignored there. ' +
      'Charge odds are the plain 2D6 roll from the closest base edges, so the same number applies to their charge on you.</p>';
    function draw() {
      for (const box of host.querySelectorAll("[data-overlay]")) on[box.dataset.overlay] = box.checked;
      data.allowance = +host.querySelector("[data-overlay-move]").value;
      data.retreat = on.retreat ? leave() : null;
      map.innerHTML = '<div data-overlay-plot>' + svg(data, on) + '</div><p class="model-source">Each square is 1″ · your unit solid, allies faded, enemies brass.</p>';
      host.querySelector("[data-overlay-charges]").innerHTML = on.charge && data.charges.length ?
        '<p><b>Charge odds</b></p><ul>' + data.charges.map(c => '<li>' + chargeText(c, data.game) + '</li>').join("") + '</ul>' : "";
      host.querySelector("[data-overlay-sight]").innerHTML = on.sight ? '<p><b>Sight lines</b></p>' + (data.terrain.length ? "" : '<p class="src">No blocking terrain is recorded, so every line is clear.</p>') +
        '<ul>' + data.sight.map(s => '<li>' + sightText(s) + '</li>').join("") + '</ul>' : "";
      host.querySelector("[data-overlay-retreat]").innerHTML = data.retreat ? '<p><b>' + (g40 ? 'Fall back' : 'Retreat') + '</b> · ' + (g40 ? fallBackText : retreatText)(data.retreat, data.allowance) + '</p>' : "";
    }
    host.onchange = draw;
    draw();
  }
  const api = {layers, sight, retreat, svg, ways, mount, LAYERS, UNSUPPORTED};
  if (node) module.exports = api;
  else { root.WHGameOverlays = api; root.WHGameOverlaysView = {mount}; }
})(typeof globalThis !== "undefined" ? globalThis : this);
