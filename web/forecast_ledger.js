/* Winner forecasts in the ledger (burndown 40 and 41): three outcomes, a score that treats them all alike, and
 * which game a forecast is graded against. Pure functions. Exposes WHForecastLedger. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const OUTCOMES = ["A", "draw", "B"];
  const fold = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();
  const num = x => x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(x);

  // A, draw and B as probabilities that add up to one, or null when a side is missing.
  function probs(f) {
    const a = num(f?.p_a), b = num(f?.p_b);
    if (a === null || b === null || a < 0 || b < 0) return null;
    const d = num(f.p_draw) ?? Math.max(0, 1 - a - b), sum = a + b + d;
    return d < 0 || sum <= 0 ? null : {A: a / sum, draw: d / sum, B: b / sum};
  }
  // The likeliest of the three; "" when two share first place.
  function pick(p) {
    const top = Math.max(...OUTCOMES.map(k => p[k])), hits = OUTCOMES.filter(k => Math.abs(p[k] - top) < 1e-9);
    return hits.length === 1 ? hits[0] : "";
  }
  // Brier score over all three outcomes: 0 is perfect, 2 is certain and wrong, 0.667 is a third each.
  const score = (p, outcome) => OUTCOMES.reduce((t, k) => t + (p[k] - (k === outcome ? 1 : 0)) ** 2, 0);
  const swap = o => o === "A" ? "B" : o === "B" ? "A" : o;

  // Forecasts with a recorded outcome. Older grades only say whether a pick was right, which can't tell a draw from a loss.
  function outcomes(forecasts, grades) {
    const rows = [], old = [];
    for (const f of forecasts) {
      const g = grades[f.id], o = g?.outcome?.result;
      if (OUTCOMES.includes(o)) rows.push({f, outcome: o, pip: f.forecast?.source === "Pip, list-adjusted" ? probs(f.forecast) : null,
        data: probs(f.forecast_data) || (/data model$/.test(f.forecast?.source || "") ? probs(f.forecast) : null)});
      else if ((f.predictions || []).some(p => p.type === "winner" && ["hit", "miss"].includes(g?.items?.[p.id]?.outcome))) old.push(f.id);
    }
    return {rows, old};
  }
  const tally = (rows, key) => { const xs = rows.filter(r => r[key]); return {n: xs.length, right: xs.filter(r => pick(r[key]) === r.outcome).length,
    score: xs.length ? xs.reduce((t, r) => t + score(r[key], r.outcome), 0) / xs.length : null}; };

  // How a game record's sides line up with a forecast's: "same", "reversed", "mirror" (ask) or null (another game).
  function mapping(f, g) {
    const s = f?.setup || {}, A = fold(s.fa), B = fold(s.fb), x = fold(g?.armies?.A?.faction), y = fold(g?.armies?.B?.faction);
    if (!A || !B || !x || !y || (f.game || "40k") !== g.game) return null;
    if (A === B) return x === A && y === A ? "mirror" : null;
    return x === A && y === B ? "same" : x === B && y === A ? "reversed" : null;
  }
  const candidates = (f, games) => games.map(g => ({g, map: mapping(f, g)})).filter(x => x.map);
  // What tells two records of one pairing apart, without the result.
  function gameLabel(g, ref) {
    const m = [...new Set([g.missions?.A, g.missions?.B].filter(Boolean))].join(" / ");
    const when = /^\d{4}-\d\d-\d\d$/.test(g.date || "") ? g.date : "event date not stated" + (g.extracted ? ", imported " + String(g.extracted).slice(0, 10) : "");
    return [`${g.armies.A.faction} v ${g.armies.B.faction}`, when, m || "mission not stated", g.layout, ref ? "revision " + ref.revisionId.replace(/^rev-/,"").replace(/-/g,"").slice(0,8) : ""].filter(Boolean).join(" · ");
  }
  // The forecast's outcome according to a record, only when its final result is verified.
  function resultFrom(g, reversed) {
    const f = g?.final || {}, a = num(f.a), b = num(f.b);
    if (!f.verified) return null;
    const w = ["A", "B", "draw"].includes(f.winner) ? f.winner : a !== null && b !== null ? a > b ? "A" : b > a ? "B" : "draw" : null;
    return w && (reversed ? swap(w) : w);
  }
  const api = {OUTCOMES, probs, pick, score, swap, outcomes, tally, mapping, candidates, gameLabel, resultFrom};
  if (node) module.exports = api;
  else root.WHForecastLedger = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
