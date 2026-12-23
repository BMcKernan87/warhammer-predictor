/* Forecast explanation and calibration (burndown 38 and 39). The "Why" table is built from the model that
 * produced the headline, step by step, and ends at the headline number. The calibration table sets each
 * forecast band next to what happened on games that model had not seen. Picking winners and getting the
 * percentages right are separate tests, so accuracy alone never earns the word calibrated.
 * Exposes WHForecastWhy. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const pc = (x, d = 1) => (x * 100).toFixed(d) + "%";
  const n = x => Number(x).toLocaleString("en-US");
  const MIN = 30, Z = 1.96;

  // Steps from the worldwide faction rates to the headline. f: worldForecast(); names: {A, B}.
  function worldSteps(f, names) {
    const out = [], step = (label, value, detail) => out.push({label, value, detail});
    if (f.a.name === f.b.name) step("Mirror match", .5, "Both sides use the same worldwide army record, so it starts even.");
    else {
      step("Overall win rates", f.pf, `${f.a.name} win ${pc(f.a.wr)} of ${n(f.a.games)} games and ${f.b.name} ${pc(f.b.wr)} of ${n(f.b.games)}.`);
      if (f.h && f.h.wr != null && f.h.games) step("Their head-to-head", f.p0, `${f.a.name} won ${pc(f.h.wr)} of ${n(f.h.games)} games against ${f.b.name}. The fewer the games, the closer this stays to the line above.`);
    }
    const p = f.A + f.B > 0 ? f.A / (f.A + f.B) : .5;
    if (f.sk) step("Player skill you set", p, `${f.sk.la} against ${f.sk.lb}.`);
    step("Draws taken out", f.A, `${pc(f.draw)} of games are expected to be draws. ${names.A} win ${pc(f.A)}, ${names.B} win ${pc(f.B)}.`);
    return out;
  }
  function worldHtml(f, names, source) {
    const steps = worldSteps(f, names);
    return `<p class="note" style="margin-top:0">How the headline ${pc(f.A, 0)} for ${esc(names.A)} is built. Source: worldwide tournament results, ${esc(source)}. It knows the two armies only. Detachments and lists are not in it.</p>
      <div class="scroll"><table data-why="world"><thead><tr><th>Step</th><th class="num">${esc(names.A)}</th></tr></thead><tbody>${steps.map(s => `<tr><td>${esc(s.label)}<div class="src">${esc(s.detail)}</div></td><td class="num">${pc(s.value)}</td></tr>`).join("")}</tbody></table></div>`;
  }
  /* The local army model: from an even game, each factor in turn moves the chance of winning a decisive game, then
   * draws come out. x: predict(); names; cohort: {games, dates}; noSkill: the model did not beat the baseline. */
  function localSteps(x, labels) {
    const sg = t => 1 / (1 + Math.exp(-t)), out = [];
    let t = x.base || 0;
    out.push({label: "Starting point", value: sg(t)});
    for (const c of x.contrib) { const was = sg(t); t += c.t; out.push({label: labels[c.f] || c.f, value: sg(t), move: sg(t) - was}); }
    out.push({label: "Draws taken out", value: x.p.A});
    return out;
  }
  function localHtml(x, names, labels, cohort, opts = {}) {
    const steps = localSteps(x, labels);
    return `<p class="note" style="margin-top:0">${opts.compare ? `A different model, for comparison. It gives ${esc(names.A)} ${pc(x.p.A)} and is not part of the headline.` : `How the ${pc(x.p.A, 0)} for ${esc(names.A)} is built.`} Source: ${esc(cohort)}. Draws: ${pc(x.p.draw)}.${opts.noSkill ? " This model did not pick winners better than the baseline, so the page names no favourite from it." : ""}</p>
      <div class="scroll"><table data-why="local"><thead><tr><th>Step</th><th class="num">${esc(names.A)}</th><th class="num">Change</th></tr></thead><tbody>${steps.map(s => `<tr><td>${esc(s.label)}</td><td class="num">${pc(s.value)}</td><td class="num">${s.move == null ? "" : (s.move >= 0 ? "+" : "−") + Math.abs(s.move * 100).toFixed(1) + " pts"}</td></tr>`).join("")}</tbody></table></div>`;
  }

  function wilson(k, games) {
    const p = k / games, z2 = Z * Z, d = 1 + z2 / games, mid = (p + z2 / (2 * games)) / d, half = Z * Math.sqrt(p * (1 - p) / games + z2 / (4 * games * games)) / d;
    return {lo: Math.max(0, mid - half), hi: Math.min(1, mid + half)};
  }
  /* bands: [{band: "0.55-0.60", n, accuracy, mean or mean_pred?}] for one model on games it had not seen. A band conflicts with its
   * forecast only when the 95% range of what happened misses the band (or the mean forecast in it, when known). */
  function calibration(bands) {
    const rows = (bands || []).map(b => {
      const [lo, hi] = b.band.split("-").map(Number), games = b.n || 0;
      if (!games || b.accuracy == null) return {lo, hi, n: 0, verdict: "empty", text: "No games"};
      const r = wilson(b.accuracy * games, games), at = b.mean ?? b.mean_pred ?? null;
      const over = r.hi < (at ?? lo), under = r.lo > (at ?? hi);
      const verdict = games < MIN ? "few" : over ? "over" : under ? "under" : "fits";
      return {lo, hi, n: games, mean: at, right: b.accuracy, range: r, verdict,
        text: {few: "Too few games", over: "Overconfident", under: "Underconfident", fits: "Fits"}[verdict]};
    });
    const judged = rows.filter(r => ["over", "under", "fits"].includes(r.verdict)), total = rows.reduce((t, r) => t + r.n, 0);
    const off = judged.filter(r => r.verdict !== "fits"), bold = rows.filter(r => r.lo >= .6), thin = bold.filter(r => r.verdict === "few" || r.verdict === "empty");
    let note;
    if (!judged.length) note = "There are too few games to say whether these percentages can be trusted.";
    else if (off.length) note = `These percentages are not reliable: ${off.map(r => `calls of ${pc(r.lo, 0)} to ${pc(r.hi, 0)} came true ${pc(r.right, 0)} of the time`).join(", and ")}.`;
    else note = `Nothing here contradicts the forecasts where there are enough games.`;
    if (judged.length && thin.length) note += ` There are not enough games to judge calls of ${thin.map(r => pc(r.lo, 0) + " to " + pc(r.hi, 0)).join(" or ")}.`;
    const mild = rows.filter(r => r.hi <= .6).reduce((t, r) => t + r.n, 0);
    if (total && mild / total >= .8) note += ` ${pc(mild / total, 0)} of its calls were under 60%, so this mostly tests near-even games.`;
    return {rows, n: total, note, ok: judged.length > 0 && !off.length};
  }
  const bandText = r => pc(r.lo, 0).replace("%", "") + "–" + pc(r.hi, 0);
  const rowsHtml = C => C.rows.map(r => `<tr data-verdict="${r.verdict}"><td>${bandText(r)}${r.mean != null ? `<div class="src">average forecast ${pc(r.mean, 0)}</div>` : ""}</td><td class="num">${n(r.n)}</td><td class="num">${r.n ? `${pc(r.right)}<div class="src">range ${pc(r.range.lo, 0)}–${pc(r.range.hi, 0)}</div>` : "–"}</td><td>${r.verdict === "over" || r.verdict === "under" ? `<b class="miss">${r.text}</b>` : r.text}</td></tr>`).join("");
  const api = {worldSteps, worldHtml, localSteps, localHtml, calibration, rowsHtml, wilson, MIN};
  if (node) module.exports = api;
  else root.WHForecastWhy = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
