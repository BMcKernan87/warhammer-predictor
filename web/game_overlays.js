/* Board overlays on one VTT position (phase 2 R2, review item 8). Toggleable
 * layers drawn from recorded, revealed bases only (WHGameScreen.read):
 *   move     your movement allowance as straight-line rings (ignores terrain);
 *   charge   2D6 odds between your unit and each enemy unit, from base edges;
 *   screen   9″ rings around your models: enemy reserves arrive more than 9″
 *            from every one of your models, in both systems;
 *   control  3″ objective range around each marker (marker radius 20 mm).
 * Line of sight and retreat routes are not modelled: they need terrain height
 * and engagement rules the replay does not carry. Exposes WHGameOverlays. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const RESERVE = 9, CONTROL = 3, MARKER = 20 / 25.4, W = 60, H = 44;
  const LAYERS = [
    ["move", "Movement reach"], ["charge", "Charge odds"], ["screen", "Reserve screen (9″)"], ["control", "Objective range (3″)"]
  ];
  const UNSUPPORTED = [
    "Line of sight · not modelled: needs terrain heights.",
    "Retreat routes · not modelled: needs engagement and movement rules for each unit."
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
  // Pure: everything the view draws. scene from WHGameScreen.read; objectives from the snapshot.
  function layers(scene, objectives = [], allowance = 6) {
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
    return {game, own, allies, foes, allowance: Number.isFinite(allowance) ? Math.max(0, Math.min(24, allowance)) : 6,
      charges, objectives: marks, reserve: RESERVE, control: CONTROL + MARKER, unsupported: UNSUPPORTED};
  }
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  function svg(data, on) {
    const k = 10, x = n => n * k, circle = (p, r, cls) => '<circle class="' + cls + '" cx="' + x(p[0]) + '" cy="' + x(p[1]) + '" r="' + r * k + '"/>';
    let out = '<svg data-overlay-board viewBox="0 0 ' + W * k + ' ' + H * k + '" role="img" aria-label="Board overlays"><rect class="overlay-board" x="0" y="0" width="' + W * k + '" height="' + H * k + '"/>';
    if (on.screen) for (const m of [...data.own, ...data.allies]) out += circle(m.pos, data.reserve + m.r, "overlay-screen");
    if (on.move) for (const m of data.own) out += circle(m.pos, data.allowance + m.r, "overlay-move");
    if (on.control) for (const o of data.objectives) out += circle(o.pos, data.control, "overlay-control");
    for (const o of data.objectives) out += circle(o.pos, MARKER, "model-marker");
    for (const m of data.allies) out += circle(m.pos, m.r, "screen-friend model-muted");
    for (const m of data.own) out += circle(m.pos, m.r, "screen-friend");
    for (const f of data.foes) for (const m of f.discs) out += circle(m.pos, m.r, "screen-enemy");
    if (on.charge) for (const c of data.charges)
      out += '<path class="overlay-charge" d="M' + x(c.from[0]) + ' ' + x(c.from[1]) + 'L' + x(c.to[0]) + ' ' + x(c.to[1]) + '"/>';
    return out + '</svg>';
  }
  function chargeText(c, game) {
    const gap = Number(c.gap.toFixed(1)) + "″";
    if (c.ways === null) return esc(c.name) + " · " + gap + " · bases already touch";
    if (c.need > 12) return esc(c.name) + " · " + gap + " · out of 2D6 charge range";
    return esc(c.name) + " · " + gap + " edge to edge · needs " + c.need + "+ on 2D6 · " + Math.round(c.ways / 36 * 100) + "% (" + c.ways + "/36), either way";
  }
  function mount(map, host, scene, snapshot) {
    const data = layers(scene, snapshot?.objectives || []);
    map.replaceChildren();
    if (data.reason) { host.textContent = data.reason; return; }
    const on = {move: true, charge: true, screen: false, control: true};
    host.innerHTML = '<fieldset class="overlay-toggles"><legend>Show on the board</legend>' +
      LAYERS.map(([k, label]) => '<label><input type="checkbox" data-overlay="' + k + '"' + (on[k] ? " checked" : "") + '> ' + esc(label) + '</label>').join("") +
      '</fieldset><label>Movement allowance<select data-overlay-move>' +
      Array.from({length: 13}, (_, i) => i * 2).map(n => '<option value="' + n + '"' + (n === 6 ? " selected" : "") + '>' + n + '″</option>').join("") +
      '</select></label><div data-overlay-charges></div><ul class="src" data-overlay-unsupported>' +
      data.unsupported.map(t => '<li>' + esc(t) + '</li>').join("") + '</ul>' +
      '<p class="model-source">Recorded bases at this step. Rings are straight-line distances; terrain, other units and abilities are ignored. ' +
      'Charge odds are the plain 2D6 roll from the closest base edges, so the same number applies to their charge on you.</p>';
    function draw() {
      for (const box of host.querySelectorAll("[data-overlay]")) on[box.dataset.overlay] = box.checked;
      data.allowance = +host.querySelector("[data-overlay-move]").value;
      map.innerHTML = '<div data-overlay-plot>' + svg(data, on) + '</div><p class="model-source">Each square is 1″ · your unit solid, allies faded, enemies brass.</p>';
      host.querySelector("[data-overlay-charges]").innerHTML = on.charge && data.charges.length ?
        '<p><b>Charge odds</b></p><ul>' + data.charges.map(c => '<li>' + chargeText(c, data.game) + '</li>').join("") + '</ul>' : "";
    }
    host.onchange = draw;
    draw();
  }
  const api = {layers, svg, ways, mount, LAYERS, UNSUPPORTED};
  if (node) module.exports = api;
  else { root.WHGameOverlays = api; root.WHGameOverlaysView = {mount}; }
})(typeof globalThis !== "undefined" ? globalThis : this);
