/* Winner forecasts in the ledger (burndown 40 and 41): three outcomes, a score that treats them all alike, and
 * which game a forecast is graded against. Pure functions. Exposes WHForecastLedger. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const OUTCOMES = ["A", "draw", "B"];
  const fold = x => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/gi, " ").trim().toLowerCase();
  const num = x => x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(x);

  // A probability is a number, or a number written out. False, a space and "likely" are not nought.
  const given = x => typeof x === "number" ? x : typeof x === "string" && /^\s*\d*\.?\d+\s*$/.test(x) ? Number(x) : NaN;
  const ROUND = 0.02, pc = x => +(x * 100).toFixed(1) + "%";
  /* Can this forecast be scored (#132)? {p: the three, adding up to one, or null; error; note}. Numbers printed to the nearest
   * percent can miss 100% by a point or two; that much is spread over the three and said. Anything further off is a mistake. */
  function check(f) {
    const none = v => v === null || v === undefined || v === "";
    if (!f || none(f.p_a) && none(f.p_b)) return {p: null, error: "", note: ""};
    const a = given(f.p_a), b = given(f.p_b), open = none(f.p_draw), d = open ? 0 : given(f.p_draw), bad = error => ({p: null, error, note: ""});
    if (![a, b, d].every(Number.isFinite)) return bad("One of the three chances is not a number.");
    if ([a, b, d].some(v => v < 0 || v > 1)) return bad("Each chance has to be between 0% and 100%.");
    const draw = open ? Math.max(0, 1 - a - b) : d, sum = a + b + draw;
    if (Math.abs(sum - 1) > ROUND + 1e-9) return bad(`The three chances add up to ${pc(sum)}, not 100%.`);
    return {p: {A: a / sum, draw: draw / sum, B: b / sum}, error: "", note: Math.abs(sum - 1) > 1e-6 ? `Adds up to ${pc(sum)} because of rounding, so it is scored as ${pc(a / sum)}, ${pc(draw / sum)} and ${pc(b / sum)}.` : ""};
  }
  const probs = f => check(f).p;
  // The likeliest of the three; "" when two share first place.
  function pick(p) {
    const top = Math.max(...OUTCOMES.map(k => p[k])), hits = OUTCOMES.filter(k => Math.abs(p[k] - top) < 1e-9);
    return hits.length === 1 ? hits[0] : "";
  }
  // Brier score over all three outcomes: 0 is perfect, 2 is certain and wrong, 0.667 is a third each.
  const score = (p, outcome) => OUTCOMES.reduce((t, k) => t + (p[k] - (k === outcome ? 1 : 0)) ** 2, 0);
  const swap = o => o === "A" ? "B" : o === "B" ? "A" : o;

  // Has anything been tested on this forecast? A result alone counts, a draw too (#131).
  const counted = g => Object.keys(g?.items || {}).length > 0 || OUTCOMES.includes(g?.outcome?.result);
  /* When was it made (#137)? "before": locked before a known start, with nothing seen. "after": the game had begun or part of it
   * was known. "unknown": the page can't tell. A record that gives only the day settles it unless both fall on that day. */
  function timing(f, g) {
    const t = g?.timing || {}, locked = Date.parse(f?.locked || ""), start = Date.parse(t.start || ""), day = g?.record?.date;
    if (t.seen === "yes") return "after";
    if (Number.isFinite(locked) && Number.isFinite(start)) return locked < start ? "before" : "after";
    if (Number.isFinite(locked) && /^\d{4}-\d\d-\d\d$/.test(day || "")) { const l = f.locked.slice(0, 10); return l < day ? "before" : l > day ? "after" : "unknown"; }
    return "unknown";
  }
  // The rules export a forecast was made with; "" when it wasn't recorded.
  const period = f => /^\d{4}-\d\d-\d\d/.exec(String(f?.setup?.rules_version || ""))?.[0] || "";
  /* One row per battle (#134). Two calls on one game are one piece of evidence: the last call locked before play stands for it,
   * or the first one when none was. The result never decides which. The others stay on the row as `also`. */
  function battles(rows) {
    const by = new Map(), at = r => Date.parse(r.f.locked || "") || 0;
    for (const r of rows) { const k = r.battle; if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    return [...by.values()].map(all => {
      const sorted = all.slice().sort((x, y) => at(x) - at(y) || String(x.f.id).localeCompare(String(y.f.id))), before = sorted.filter(r => r.timing === "before"), main = before.at(-1) || sorted[0];
      return {...main, also: sorted.filter(r => r !== main)};
    });
  }
  // Mean difference in score on the same games: below zero, Pip was closer.
  function compare(rows) {
    const both = rows.filter(r => r.pip && r.data), pip = tally(both, "pip"), data = tally(both, "data");
    return {n: both.length, pip, data, diff: both.length ? pip.score - data.score : null, sparse: both.length < 30};
  }
  // The comparison by game system and rules export, newest first and undated last (#136).
  function periods(rows) {
    const by = new Map();
    for (const r of rows) { const k = (r.f.game || "40k") + "|" + period(r.f); if (!by.has(k)) by.set(k, []); by.get(k).push(r); }
    return [...by].map(([k, list]) => { const [game, when] = k.split("|"); return {game, period: when, ...compare(list)}; })
      .sort((x, y) => x.game.localeCompare(y.game) || (y.period || "").localeCompare(x.period || ""));
  }

  // Forecasts with a recorded outcome. Older grades only say whether a pick was right, which can't tell a draw from a loss.
  function outcomes(forecasts, grades) {
    const rows = [], old = [], invalid = [];
    for (const f of forecasts) {
      const g = grades[f.id], o = g?.outcome?.result;
      const own = f.forecast?.source === "Pip, list-adjusted", fixed = own && g?.correction, call = check(fixed || f.forecast);
      if (own && call.error) invalid.push({f, error: call.error});
      if (OUTCOMES.includes(o)) rows.push({f, outcome: o, battle: g.record?.gameId || g.battle || f.id,
        // numbers put right once the result was in are no longer a forecast of it
        timing: fixed && !(Date.parse(fixed.at) < Date.parse(g.outcome.at)) ? "after" : timing(f, g), pip: own ? call.p : null, note: call.note,
        data: probs(f.forecast_data) || (/data model$/.test(f.forecast?.source || "") ? probs(f.forecast) : null)});
      else if ((f.predictions || []).some(p => p.type === "winner" && ["hit", "miss"].includes(g?.items?.[p.id]?.outcome))) old.push(f.id);
    }
    return {rows, old, invalid};
  }
  const tally = (rows, key) => { const xs = rows.filter(r => r[key]), none = xs.filter(r => !pick(r[key])).length;
    // an even split at the top names nobody, so it is not a wrong pick (#133)
    return {n: xs.length, none, picks: xs.length - none, right: xs.filter(r => pick(r[key]) === r.outcome).length,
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
  const api = {OUTCOMES, check, counted, timing, period, battles, compare, periods, probs, pick, score, swap, outcomes, tally, mapping, candidates, gameLabel, resultFrom};
  if (node) module.exports = api;
  else root.WHForecastLedger = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
