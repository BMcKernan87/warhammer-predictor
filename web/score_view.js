/* "Where you lose points" as a question you can narrow (burndown 108 to 110): filter your recorded games by
 * army version, opponent and mission, or keep only games with all five rounds, and the averages are worked
 * out again for the games shown. The weakest round then lists the games behind it, with their bookmarks and
 * a related decision to practise. It never says why points were lost: without a bookmark it offers a general
 * drill and says so. Exposes WHScoreView. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const X = () => root.WHScoreSheet || (node && require("./score_sheet.js"));
  const PG = () => root.WHPostgame || (node && require("./postgame.js"));
  const key = s => String(s || "").toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim();
  const blank = () => ({army: "", opponent: "", mission: "", finished: false});

  // Played games with a score. A fixture that is still to come never counts.
  function played(S, game) {
    const today = S.today();
    return S.games(game).filter(g => g.date <= today && g.sheet && X().totals(g.sheet).recorded);
  }
  function pick(games, f) {
    const [id, v] = String(f.army || "").split("|");
    return games.filter(g => (!id || (g.army?.id === id && (!v || String(g.army.v) === v))) && (!f.opponent || key(g.opponent) === f.opponent) &&
      (!f.mission || key(g.mission) === f.mission) && (!f.finished || X().finished(g)));
  }
  // Choices come from the recorded games only, so every one of them can match something.
  function choices(S, game, games) {
    const once = k => [...new Map(games.filter(g => g[k]).map(g => [key(g[k]), g[k]])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
    const armies = [];
    for (const a of S.armies(game)) {
      const vs = [...new Set(games.filter(g => g.army?.id === a.id).map(g => g.army.v))].sort((x, y) => y - x);
      if (!vs.length) continue;
      const name = a.name === a.faction || !a.name ? a.faction : a.name + " · " + a.faction;
      armies.push([a.id, name + " · every version"], ...vs.map(v => [a.id + "|" + v, name + " · v" + v]));
    }
    return {armies, opponents: once("opponent"), missions: once("mission")};
  }
  const select = (name, label, all, rows, cur) => `<label>${label}<select data-loss-filter="${name}"><option value="">${all}</option>${rows.map(([v, t]) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;

  // The games that put a round behind, the worst first, each with what was bookmarked in that round.
  function behind(games, round) {
    return games.map(g => {
      const r = X().clean(g.sheet).rounds[round - 1];
      if ([r.me.p, r.me.s, r.opp.p, r.opp.s].some(v => v == null)) return null;
      return {g, p: r.me.p - r.opp.p, s: r.me.s - r.opp.s, gap: r.me.p + r.me.s - r.opp.p - r.opp.s, marks: (g.bookmarks || []).filter(b => String(b.round).trim() === String(round))};
    }).filter(Boolean);
  }
  function roundHTML(P, games, game, items, seen) {
    if (!P.worst) return "";
    const n = P.worst.round, all = behind(games, n), rows = all.filter(x => x.gap < 0).sort((a, b) => a.gap - b.gap), C = X().COLUMNS[game] || X().COLUMNS["40k"];
    const mean = k => all.reduce((t, x) => t + x[k], 0) / all.length, gaps = C.map(([k, l]) => `${l.toLowerCase()} ${X().signed(mean(k)) || "0"}`).join(", ");
    const drill = skill => PG()?.exercises(items || [], [skill], seen)[0];
    const start = (q, text) => q ? `<button type="button" class="lnk" data-today-start="${esc(q.id)}">${esc(text + q.skill + " · " + q.title)}</button>` : "";
    const marked = rows.some(x => x.marks.length), general = drill("Scoring");
    return `<details data-loss-round="${n}"><summary>Look at round ${n} · ${esc(gaps)}</summary><ul class="plan">${rows.map(x => `<li>${esc(x.g.date)}${x.g.opponent ? " · into " + esc(x.g.opponent) : ""} · ${X().signed(x.gap)}
      ${x.marks.map(b => `<div><button type="button" class="lnk" data-loss-open="${esc(x.g.id)}" data-loss-mark="${b.at}">Open bookmark · ${esc(b.did)}</button> ${start(drill(b.skill), "Practise ")}</div>`).join("") || `<div class="src">No bookmark from this round. <button type="button" class="lnk" data-loss-open="${esc(x.g.id)}">Open this game</button></div>`}</li>`).join("")}</ul>
      ${marked ? '<p class="src">A bookmark is what you wrote at the time. It is a place to look, not proof of why the points were lost.</p>'
        : `<p>Nothing was bookmarked in round ${n}, and the scores alone don't say why it went wrong. ${general ? "A general drill: " + start(general, "Practise ") : '<a href="#practice">Open Practice for a general drill</a>'}</p>`}</details>`;
  }
  function html(S, game, f = blank(), items = [], seen = new Set()) {
    const all = played(S, game), shown = pick(all, f), on = !!(f.army || f.opponent || f.mission || f.finished), c = choices(S, game, all);
    if (!all.length) return X().patternHtml([], game);
    return `<div class="pip-fields" data-loss-filters>${select("army", "My army", "All my armies", c.armies, f.army)}${select("opponent", "Opponent", "Any opponent", c.opponents, f.opponent)}${select("mission", "Mission", "Any mission", c.missions, f.mission)}
      <label class="pip-out"><input type="checkbox" data-loss-filter="finished"${f.finished ? " checked" : ""}> Only games with all five rounds</label></div>
      <p class="src" role="status" data-loss-count>${on ? `${shown.length} of ${all.length} scored game${all.length === 1 ? "" : "s"} match. <button type="button" class="lnk" data-loss-clear>Clear filters</button>` : `All ${all.length} scored game${all.length === 1 ? "" : "s"}.`}</p>
      ${shown.length ? X().patternHtml(shown, game) + roundHTML(X().pattern(shown, game), shown, game, items, seen) : '<p class="note">No scored game matches these filters.</p>'}`;
  }
  const api = {blank, played, pick, choices, behind, html};
  if (node) module.exports = api;
  else root.WHScoreView = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
