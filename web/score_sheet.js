/* Score sheet and "where you lose points" (22 December list, items 5 and 6).
 * One sheet per saved game (game.sheet in the coaching record): both sides'
 * points by round in the system's two scoring columns, command points, rules
 * already used, and an optional reason per round. Tabletop mode fills it during
 * a game; Today fills or corrects it afterwards. The pattern view averages the
 * gap between the two sides over your own games and counts the reasons you
 * tapped. It never infers a cause, and under five games it says so.
 * Exposes WHScoreSheet. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const COLUMNS = {"40k": [["p", "Primary"], ["s", "Secondary"]], aos: [["p", "Battleplan"], ["s", "Battle tactic"]]};
  // The 40K deck caps each column at 15 a round (missions_40k.json "caps"); end-of-battle primary points are exempt.
  const ROUND_CAP = {"40k": 15, aos: null};
  const REASONS = {marker: "Lost a marker", kill: "Couldn't kill it", unit: "Lost a key unit", task: "Missed the secondary or tactic", place: "Out of position", dice: "Dice"};
  const ENOUGH = 5, MAX = 60;
  const num = x => { if (x === "" || x == null) return null; const n = Number(x); return Number.isInteger(n) && n >= 0 && n <= MAX ? n : null; };
  const isObj = x => x && typeof x === "object" && !Array.isArray(x);

  // Keep only known fields and whole numbers. Unrecorded stays null, which is not 0.
  function clean(x) {
    const s = isObj(x) ? x : {}, side = y => ({p: num(y?.p), s: num(y?.s)});
    const rounds = Array.from({length: 5}, (_, i) => {
      const r = Array.isArray(s.rounds) && isObj(s.rounds[i]) ? s.rounds[i] : {};
      return {me: side(r.me), opp: side(r.opp), why: Object.hasOwn(REASONS, r.why) ? r.why : ""};
    });
    return {rounds, cp: {me: num(s.cp?.me) ?? 0, opp: num(s.cp?.opp) ?? 0},
      used: [...new Set((Array.isArray(s.used) ? s.used : []).filter(u => typeof u === "string" && u).map(u => u.slice(0, 200)))].slice(0, 80)};
  }
  const sideTotal = y => (y.p ?? 0) + (y.s ?? 0);
  function totals(sheet) {
    const s = clean(sheet), t = {me: 0, opp: 0, recorded: 0};
    for (const r of s.rounds) { t.me += sideTotal(r.me); t.opp += sideTotal(r.opp); if ([r.me.p, r.me.s, r.opp.p, r.opp.s].some(v => v != null)) t.recorded++; }
    return t;
  }
  // A cell counts in a pattern only when both sides are recorded for it.
  function pattern(games, game) {
    const rows = (games || []).filter(g => (!game || g.game === game) && g.sheet && totals(g.sheet).recorded);
    const cells = {p: [], s: []}, rounds = Array.from({length: 5}, () => []), why = {};
    const partial = Array(5).fill(0);
    // Each game's sum is one observation per category, even when several rounds contribute.
    for (const g of rows) {
      const sums = {p: null, s: null};
      clean(g.sheet).rounds.forEach((r, i) => {
        let gap = 0, both = 0;
        for (const k of ["p", "s"]) if (r.me[k] != null && r.opp[k] != null) {
          const diff = r.me[k] - r.opp[k];
          sums[k] = (sums[k] ?? 0) + diff;
          gap += diff; both++;
        }
        if (both === 2) rounds[i].push(gap);
        else if ([r.me.p, r.me.s, r.opp.p, r.opp.s].some(v => v != null)) partial[i]++;
        if (r.why) why[r.why] = (why[r.why] || 0) + 1;
      });
      for (const k of ["p", "s"]) if (sums[k] !== null) cells[k].push(sums[k]);
    }
    const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
    const counts = {p: cells.p.length, s: cells.s.length};
    const byRound = rounds.map((a, i) => ({round: i + 1, n: a.length, gap: mean(a), partial: partial[i]}));
    const worst = byRound.filter(r => r.n && r.gap < 0).sort((a, b) => a.gap - b.gap)[0] || null;
    return {n: rows.length, enough: Math.min(counts.p, counts.s) >= ENOUGH, byRound, worst, counts, columns: {p: mean(cells.p), s: mean(cells.s)},
      reasons: Object.entries(why).sort((a, b) => b[1] - a[1]).map(([id, n]) => ({id, label: REASONS[id], n})),
      games: rows.map(g => ({id: g.id, date: g.date, opponent: g.opponent || "", ...totals(g.sheet)}))};
  }
  const signed = x => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(Math.round(x * 10) / 10);
  const sample = n => n + (n === 1 ? " game" : " games") + (n > 0 && n < ENOUGH ? " · small sample" : "");
  function summary(P, game) {
    if (!P.n) return "";
    const C = COLUMNS[game] || COLUMNS["40k"], low = C.filter(([k]) => P.columns[k] != null && P.columns[k] < 0).sort((a, b) => P.columns[a[0]] - P.columns[b[0]])[0];
    const out = [];
    if (P.worst) out.push(`You fall furthest behind in round ${P.worst.round}: ${signed(P.worst.gap)} points on average (${sample(P.worst.n)}).`);
    else if (P.byRound.some(r => r.n)) out.push("You are level or ahead in every round you recorded for both sides.");
    if (low) out.push(`Recorded gap in ${low[1].toLowerCase()}: ${signed(P.columns[low[0]])} a game (${sample(P.counts[low[0]])}).`);
    if (P.reasons[0]) out.push(`Reason you gave most: ${P.reasons[0].label.toLowerCase()} (${P.reasons[0].n}).`);
    return out.join(" ");
  }
  function patternHtml(games, game) {
    const P = pattern(games, game), C = COLUMNS[game] || COLUMNS["40k"];
    if (!P.n) return '<p class="note">No scores recorded yet. Fill in the score at the table, or open a game under After a game and add its score by round.</p>';
    return `<p><b>${esc(summary(P, game))}</b></p>
      <p class="src">${P.n} game${P.n === 1 ? "" : "s"} with a score.Fewer than ${ENOUGH} contributing games is a small sample. Round gaps require both scores in both categories. Each category averages only games with a paired score, using the rounds where both sides recorded that category.</p>
      <div class="scroll"><table><thead><tr>${P.byRound.map(r => `<th class="num">Round ${r.round}</th>`).join("")}</tr></thead><tbody><tr>${P.byRound.map(r => `<td class="num">${r.n ? signed(r.gap) : "–"}<br><span class="src">${sample(r.n)}${r.partial ? "<br>" + r.partial + " partial" : ""}</span></td>`).join("")}</tr></tbody></table></div>
      <p class="src">Per game: ${C.map(([k, l]) => l.toLowerCase() + " " + (P.columns[k] == null ? "not recorded" : signed(P.columns[k]) + " (" + sample(P.counts[k]) + ")")).join(" · ")}${P.reasons.length ? " · reasons: " + P.reasons.map(r => esc(r.label.toLowerCase()) + " " + r.n).join(", ") : ""}</p>
      <details><summary>Games counted</summary><ul class="plan">${P.games.map(g => `<li>${esc(g.date)}${g.opponent ? " · into " + esc(g.opponent) : ""} · recorded points ${g.me}–${g.opp} across ${g.recorded} round${g.recorded === 1 ? "" : "s"}</li>`).join("")}</ul></details>`;
  }
  const field = (r, side, k, v, label) => `<input type="number" inputmode="numeric" min="0" max="${MAX}" step="1" data-sheet="${r}.${side}.${k}" value="${v ?? ""}" aria-label="${esc(label)}">`;
  // Whole-game table, for after a game.
  function tableHtml(sheet, game) {
    const s = clean(sheet), C = COLUMNS[game] || COLUMNS["40k"], t = totals(s);
    return `<div class="scroll"><table class="sheet"><thead><tr><th>Round</th>${["You", "Them"].flatMap(w => C.map(([, l]) => `<th class="num">${w}: ${l.toLowerCase()}</th>`)).join("")}<th>Why you fell behind</th></tr></thead><tbody>${s.rounds.map((r, i) =>
      `<tr><td>${i + 1}</td>${["me", "opp"].flatMap(w => C.map(([k, l]) => `<td class="num">${field(i, w, k, r[w][k], `Round ${i + 1}, ${w === "me" ? "you" : "them"}, ${l}`)}</td>`)).join("")}<td>${whyHtml(i, r.why)}</td></tr>`).join("")}</tbody></table></div>
      <p class="src" data-sheet-total role="status">Total ${t.me}–${t.opp}. Leave a box empty if you don't remember; empty is not counted as 0.</p>`;
  }
  const whyHtml = (i, v) => `<select data-sheet="${i}.why" aria-label="Round ${i + 1}, why you fell behind"><option value="">Not said</option>${Object.entries(REASONS).map(([k, l]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  // "2.me.p" + "15" -> new sheet
  function put(sheet, path, value) {
    const s = clean(sheet), [i, side, k] = String(path).split("."), r = s.rounds[+i];
    if (!r) return s;
    if (side === "why") r.why = Object.hasOwn(REASONS, value) ? value : "";
    else if (r[side] && (k === "p" || k === "s")) r[side][k] = num(value);
    return s;
  }
  // Warnings that need a second look, never corrections.
  function checks(sheet, game) {
    const cap = ROUND_CAP[game]; if (!cap) return [];
    const C = COLUMNS[game];
    return clean(sheet).rounds.flatMap((r, i) => ["me", "opp"].flatMap(w => C.filter(([k]) => r[w][k] > cap)
      .map(([, l]) => `Round ${i + 1}: ${w === "me" ? "your" : "their"} ${l.toLowerCase()} is over ${cap}, the most a round can score.${l === "Primary" ? " Only end-of-battle points go past it." : ""}`)));
  }
  const api = {COLUMNS, REASONS, clean, totals, pattern, summary, patternHtml, tableHtml, whyHtml, field, put, checks};
  if (node) module.exports = api;
  else root.WHScoreSheet = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
