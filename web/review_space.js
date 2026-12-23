/* Review (burndown 36): what #review opens. Log a finished game without planning it first, find any
 * earlier game by date, opponent or army, correct it, and see which reviews are unfinished. The review
 * form of one game is Today's own (today.js), so both places edit the same record. Exposes WHReviewSpace. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const fold = x => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’‘']/g, "").toLowerCase();
  const PAGE = 12;
  const RESULTS = [["", "Not recorded"], ["win", "Win"], ["loss", "Loss"], ["draw", "Draw"]];
  const word = r => (RESULTS.find(x => x[0] === (r || "")) || RESULTS[0])[1];

  // One row per saved game, newest first, with the army version it was played with and what is still open.
  function rows(S, game) {
    const armies = new Map(S.armies(game).map(a => [a.id, a])), today = S.today(), due = S.assignments(game).filter(x => !x.done);
    return S.games(game).map(g => {
      const a = g.army && armies.get(g.army.id), v = a?.versions.find(x => x.v === g.army.v);
      const past = g.date <= today, todo = [];
      if (past && !g.result) todo.push("result");
      if (past && g.goal && !g.goalMet) todo.push("goal");
      if (past && g.bookmarks?.length && !g.review) todo.push("lesson");
      const follow = due.filter(x => x.gameId === g.id).length;
      if (follow) todo.push(follow + " follow-up" + (follow === 1 ? "" : "s"));
      return {g, id: g.id, date: g.date, opponent: g.opponent || "", army: a ? (a.name || a.faction) + (g.army.v ? " v" + g.army.v : "") : "", past, todo,
        text: fold([g.date, g.opponent, g.mission, a?.name, a?.faction, v?.detachments, v?.text].join(" "))};
    });
  }
  // Every word has to be somewhere in the date, opponent, mission or roster.
  const search = (list, query) => { const words = fold(query).split(/\s+/).filter(Boolean); return list.filter(r => words.every(w => r.text.includes(w))); };
  const label = r => `${r.date}${r.opponent ? " · into " + r.opponent : " · opponent not recorded"} · ${r.past ? r.g.result ? word(r.g.result) : "no result yet" : "still to play"}`;

  function listHTML(list, open, all) {
    const shown = all ? list : list.slice(0, PAGE);
    if (!list.length) return '<p class="note">No game matches. Try a date such as 2026-12, an army or a unit from your list.</p>';
    return `<ul class="plan">${shown.map(r => `<li><button type="button" class="lnk" data-review-open="${esc(r.id)}"${r.id === open ? ' aria-current="true"' : ""}>${esc(label(r))}</button>${r.army ? ` <span class="src">${esc(r.army)}</span>` : ""}${r.todo.length ? ` <span class="src">· to do: ${esc(r.todo.join(", "))}</span>` : ""}</li>`).join("")}</ul>
      ${list.length > shown.length ? `<button type="button" class="lnk" data-review-all>Show all ${list.length}</button>` : ""}`;
  }
  const opt = (v, t, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(t)}</option>`;
  const key = a => a ? a.id + "|" + a.v : "";
  function armySelect(S, game, cur) {
    const list = S.armies(game).flatMap(a => a.versions.slice().reverse().map(v => [a.id + "|" + v.v, (a.name || a.faction) + " v" + v.v + (v.detachments ? " · " + v.detachments : "")]));
    if (cur && !list.some(([v]) => v === cur)) list.unshift([cur, "An army that is no longer saved"]);
    return `<label>My army<select name="army">${opt("", "Not one of my saved armies", cur)}${list.map(([v, t]) => opt(v, t, cur)).join("")}</select></label>`;
  }
  function fields(S, game, g) {
    const act = S.active(game), cur = g ? key(g.army) : act ? act.id + "|" + act.versions.at(-1).v : "";
    return `<label>Date<input type="date" name="date" required value="${esc(g?.date || S.today())}"${g && g.date > S.today() ? "" : ` max="${esc(S.today())}"`}></label>
      <label>Opponent army<input name="opponent" maxlength="80" value="${esc(g?.opponent || "")}"></label>
      <label>Mission<input name="mission" maxlength="80" value="${esc(g?.mission || "")}"></label>
      ${armySelect(S, game, cur)}
      <label>Result<select name="result">${RESULTS.map(([v, t]) => opt(v, t, g?.result || "")).join("")}</select></label>`;
  }
  const army = v => { const [id, n] = String(v || "").split("|"); return id ? {id, v: Number(n)} : false; };

  function html(S, game, ui, parts) {
    const all = rows(S, game), todo = all.filter(r => r.past && r.todo.length), pick = all.find(r => r.id === ui.open);
    return `<div class="pip-today pip-review">
      <div class="pip-card"><details data-review-log${all.length && !ui.log ? "" : " open"}><summary><b>Log a game</b></summary>
        <form data-review-new class="pip-fields">${fields(S, game, null)}<div class="tools"><button type="submit" class="go sm">Log this game</button></div></form>
        <p class="src">No plan is needed. Add the score by round, a bookmark or a lesson after it is logged.</p></details>
        <div data-review-msg role="status" tabindex="-1">${esc(ui.message || "")}</div></div>
      ${pick ? `<div class="pip-card" data-review-game="${esc(pick.id)}"><h3 tabindex="-1">${esc(label(pick))}</h3>
        <details><summary>Correct the details</summary><form data-review-fix="${esc(pick.id)}" class="pip-fields">${fields(S, game, pick.g)}<div class="tools"><button type="submit" class="go sm">Save the correction</button></div></form></details>
        ${parts.review(pick.g)}
        ${pick.g.tableLesson?.ref && !pick.g.tableLesson.ref.course ? '<p><a href="#games">Study the replay this cue came from</a></p>' : ""}
        <button type="button" class="lnk" data-review-close>Close this game</button></div>` : ""}
      ${todo.length ? `<div class="pip-card" data-review-todo><h3>Unfinished reviews · ${todo.length}</h3>${listHTML(todo, ui.open, false).replace(/<button type="button" class="lnk" data-review-all>.*?<\/button>/, "")}</div>` : ""}
      <div class="pip-card"><h3>My games · ${all.length}</h3>
        ${all.length ? `<label>Search by date, opponent or army<input type="search" data-review-search value="${esc(ui.query)}" autocomplete="off"></label>
        <div data-review-list>${listHTML(search(all, ui.query), ui.open, ui.all)}</div>` : '<p class="note">No games saved yet. Log one above.</p>'}</div>
      ${parts.loss}<p class="src"><a href="#games">Study a recorded replay</a> · <a href="#today">Plan the next game in Today</a></p></div>`;
  }
  const api = {rows, search, label, listHTML, html, army, PAGE};
  if (node) module.exports = api;
  else root.WHReviewSpace = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
