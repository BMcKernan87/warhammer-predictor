/* Side-by-side comparison of saved alternatives at one decision (phase 2 R2,
 * review item 4). A row is "measured" only when the replay frame has measured
 * marker positions for the pieces it needs. Everything else is labelled as your
 * judgment, filled from your counterplay answers where you wrote them.
 * Distances are between map markers, not bases: base edges are closer, so a
 * charge is never harder than the marker gap says. Exposes WHDecisionCompare. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const branch = () => node ? require("./game_branch.js") : root.WHGameBranch;
  const inch = n => Number(n.toFixed(1)) + "″";
  const ROWS = ["Scoring now", "Exposure", "Charge on you", "Charge threats", "Objective contest", "Flexibility", "Screening", "Recovery", "Change from option 1"];
  // M8 (2026-12-19): rows 3, 4 and 8 measure what the alternative changes: every located enemy's 2D6 charge
  // from where it stands, who else is near the named objective, and the difference from the first option.
  const RANGE = 3;

  // Ways for 2D6 to reach `need` or more, out of 36.
  function twoD6(need) {
    let ways = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= need) ways++;
    return ways;
  }
  const measured = (frame, item) => frame.mode === "measured" && Array.isArray(item?.pos) && item.pos.length === 2 &&
    item.pos.every(Number.isFinite) && (!item.status || item.status === "active");
  function nearestEnemy(frame, unit, pos) {
    let best = null;
    for (const u of frame.units) {
      if (u.side === unit.side || (u.status && u.status !== "active") || !measured(frame, u)) continue;
      const d = Math.hypot(u.pos[0] - pos[0], u.pos[1] - pos[1]);
      if (!best || d < best.d) best = {d, unit: u};
    }
    return best;
  }
  function cell(text, isMeasured) { return {text, measured: !!isMeasured}; }
  // Chance that a charge from `d` inches at the markers succeeds (AoS ends within ½″, so ½″ less is needed).
  function chargeChance(game, d) {
    const need = Math.ceil((game === "aos" ? d - 0.5 : d) - 1e-6);
    return need <= 2 ? 1 : need > 12 ? 0 : twoD6(need) / 36;
  }
  // Every located enemy that could charge `pos` from where it stands: [{unit, d, p}], likeliest first.
  function threats(frame, unit, pos, game) {
    const out = [];
    for (const u of frame.units) {
      if (u.side === unit.side || (u.status && u.status !== "active") || !measured(frame, u)) continue;
      const d = Math.hypot(u.pos[0] - pos[0], u.pos[1] - pos[1]), p = chargeChance(game, d);
      if (p > 0) out.push({unit: u, d, p});
    }
    return out.sort((a, b) => b.p - a.p || a.d - b.d);
  }
  const pct = p => Math.round(p * 100) + "%";
  const signed = (n, unit = "″") => (n > 0 ? "+" : n < 0 ? "−" : "±") + Number(Math.abs(n).toFixed(1)) + unit;

  // One column per saved alternative. rows: [{label, cells:[{text, measured}]}].
  // judgment(id) may return the counterplay answers for that branch.
  function table(view, saved, side, judgment = () => null) {
    const api = branch(), frame = view?.frame;
    if (!api || !frame || !Array.isArray(saved) || saved.length < 2) return null;
    const cols = [];
    for (const row of saved.slice(0, 4)) {
      try { cols.push({id: row.id, plan: row.plan, result: api.project(view, row.plan, side)}); } catch (_) { /* unavailable at this step */ }
    }
    if (cols.length < 2) return null;
    const unitOf = plan => frame.units.find(u => u.id === plan.unitId);
    const out = ROWS.map(label => ({label, cells: []}));
    for (const col of cols) {
      const {plan, result} = col, unit = unitOf(plan), pos = result.position?.pos;
      const answers = judgment(col.id)?.answers || {};
      // Scoring now: the named objective's marker gap and the reported control at the cutoff.
      const obj = plan.objectiveId && frame.objectives.find(o => o.id === plan.objectiveId);
      const control = result.rows.find(r => r.label === "Control at cutoff")?.value;
      if (!obj) out[0].cells.push(cell("No objective named", false));
      else if (pos && measured(frame, obj)) {
        const gap = Math.hypot(obj.pos[0] - pos[0], obj.pos[1] - pos[1]);
        out[0].cells.push(cell(obj.name + " · " + inch(gap) + " marker to marker" + (control ? " · " + control : ""), true));
      } else out[0].cells.push(cell(obj.name + " · distance unknown" + (control ? " · " + control : ""), false));
      // Exposure and charge on you, from the closest located enemy marker.
      const near = pos && unit && nearestEnemy(frame, unit, pos);
      if (!near) {
        out[1].cells.push(cell("Enemy spacing unknown", false));
        out[2].cells.push(cell("Not measured", false));
      } else {
        out[1].cells.push(cell(inch(near.d) + " to " + near.unit.name, true));
        const need = Math.ceil((view.game === "aos" ? near.d - 0.5 : near.d) - 1e-6);
        const ways = need <= 2 ? 36 : need > 12 ? 0 : twoD6(need);
        out[2].cells.push(cell(need > 12 ? "Out of 2D6 range at the markers" :
          "From where they stand · needs at most " + need + " on 2D6 · at least " + Math.round(ways / 36 * 100) + "% (" + ways + "/36)", true));
      }
      // Charge threats: every located enemy, not only the nearest; the expected number of charges that arrive
      const th = pos && unit && frame.mode === "measured" ? threats(frame, unit, pos, view.game) : null;
      const expected = th ? th.reduce((n, x) => n + x.p, 0) : null;
      if (!th) out[3].cells.push(cell("Not measured", false));
      else if (!th.length) out[3].cells.push(cell("No located enemy within 2D6 charge range", true));
      else out[3].cells.push(cell(th.length + " enem" + (th.length === 1 ? "y" : "ies") + " can roll for it · " +
        th.slice(0, 3).map(x => x.unit.name + " " + pct(x.p)).join(", ") + (th.length > 3 ? " and " + (th.length - 3) + " more" : "") +
        " · about " + Number(expected.toFixed(2)) + " charges arrive on average", true));
      // Objective contest: is this unit within 3″ of the named marker, and which located enemies are too
      let contest = null;
      if (!obj) out[4].cells.push(cell("No objective named", false));
      else if (!pos || !measured(frame, obj)) out[4].cells.push(cell("Not measured", false));
      else {
        const mine = Math.hypot(obj.pos[0] - pos[0], obj.pos[1] - pos[1]) <= RANGE + 1e-6;
        const foes = frame.units.filter(u => unit && u.side !== unit.side && (!u.status || u.status === "active") && measured(frame, u) &&
          Math.hypot(u.pos[0] - obj.pos[0], u.pos[1] - obj.pos[1]) <= RANGE + 1e-6);
        contest = {mine, foes: foes.length};
        out[4].cells.push(cell((mine ? "In range" : "Out of range") + " (3″ at the markers) · " +
          (foes.length ? foes.length + " enemy unit" + (foes.length > 1 ? "s" : "") + " also in range: " + foes.map(u => u.name).join(", ") : "no located enemy in range"), true));
      }
      col.m = {gap: obj && pos && measured(frame, obj) ? Math.hypot(obj.pos[0] - pos[0], obj.pos[1] - pos[1]) : null, near: near ? near.d : null, expected, contest};
      out[5].cells.push(cell(answers.flexible ? "Your note · " + answers.flexible : "Your judgment", false));
      out[6].cells.push(cell("Your judgment · Inspect models › Enemy screen measures bases", false));
      out[7].cells.push(cell(answers.failure ? "Your note · " + answers.failure : "Your judgment", false));
    }
    // Change from option 1: the measured differences only
    const base = cols[0].m;
    cols.forEach((col, i) => {
      if (!i) { out[8].cells.push(cell("Reference", false)); return; }
      const m = col.m, bits = [];
      if (m.gap != null && base.gap != null && cols[i].plan.objectiveId === cols[0].plan.objectiveId) bits.push("objective " + signed(m.gap - base.gap));
      if (m.near != null && base.near != null) bits.push("nearest enemy " + signed(m.near - base.near));
      if (m.expected != null && base.expected != null) bits.push("charges arriving " + signed(m.expected - base.expected, ""));
      if (m.contest && base.contest && m.contest.mine !== base.contest.mine) bits.push(m.contest.mine ? "now in range of the objective" : "no longer in range of the objective");
      out[8].cells.push(bits.length ? cell(bits.join(" · "), true) : cell("Nothing measured to compare", false));
    });
    return {columns: cols.map((c, i) => ({id: c.id, label: "Option " + (i + 1)})), rows: out};
  }
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  function html(t) {
    if (!t) return "";
    return '<div class="pip-compare" data-decision-compare><h4>Compare side by side</h4>' +
      '<div class="pip-compare-scroll"><table><thead><tr><th scope="col">Row</th>' +
      t.columns.map(c => '<th scope="col">' + esc(c.label) + '</th>').join("") + '</tr></thead><tbody>' +
      t.rows.map(r => '<tr><th scope="row">' + esc(r.label) + '</th>' + r.cells.map(c =>
        '<td data-measured="' + (c.measured ? "yes" : "no") + '">' + esc(c.text) +
        (c.measured ? ' <span class="src">measured</span>' : '') + '</td>').join("") + '</tr>').join("") +
      '</tbody></table></div><p class="src">Measured rows use map markers at this step. Base edges are closer than markers, so a charge is never harder than shown. ' +
      'Charges are rolled from where each enemy stands now, before it moves. Rows marked your judgment come from your counterplay answers.</p></div>';
  }
  const api = {table, html, twoD6, chargeChance, threats, ROWS};
  if (node) module.exports = api;
  else root.WHDecisionCompare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
