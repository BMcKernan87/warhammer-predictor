/* Tabletop mode (phase 2 R5, review item 14): #table opens a phone-sized view
 * for use during a game. It shows the newest playbook's battle card, one
 * coaching focus for the army you train, a link to your reminders, and a
 * one-tap bookmark (round and phase) on today's game. A bookmark made here
 * says only when it was made; write what you did in Today › After a game.
 * Exposes WHTabletop. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const PHASES = {"40k": ["Command", "Movement", "Shooting", "Charge", "Fight"], aos: ["Hero", "Movement", "Shooting", "Charge", "Combat", "Priority roll"]};
  let state = {round: 1, phase: ""};
  // Today's game for this system: the saved next game if dated today, else the newest game dated today.
  function todaysGame(R, game) {
    const today = R.today(), next = R.record().profile.nextGame?.[game];
    const games = R.games(game);
    return games.find(g => g.id === next?.gameId && g.date === today) || games.find(g => g.date === today) || null;
  }
  // The playbook for today's game (outside review 2026-12-17: the newest playbook was shown even when it
  // was for another army or opponent). Without a game, the newest playbook for the army you train.
  const key = s => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
  function playbookFor(R, game, g) {
    const all = R.playbooks(game), armyId = g?.army?.id || R.active(game)?.id || null;
    const forArmy = all.filter(b => !armyId || !b.army?.id || b.army.id === armyId);
    if (!g) return {pb: forArmy[0] || null, note: forArmy[0] || !all.length ? "" : "None of your playbooks is for the army you train."};
    // M5: the playbook linked to the game wins; a deleted one is reported, not replaced by a guess
    if (g.playbookId) {
      const linked = all.find(b => b.id === g.playbookId);
      return linked ? {pb: linked, note: ""} : {pb: null, note: "The playbook linked to today's game was deleted. Link another in Today."};
    }
    const opp = key(g.opponent);
    const pb = opp ? forArmy.find(b => key(b.opponent) === opp) || forArmy.find(b => key(b.opponent).includes(opp) || opp.includes(key(b.opponent))) : forArmy[0];
    if (pb) return {pb, note: ""};
    return {pb: null, note: all.length ? "No playbook matches today's game" + (g.opponent ? " against " + g.opponent : "") + ". Link one in Today, or write one in Prepare." : ""};
  }
  function focusSkill(R, game, g) {
    // the army played in today's game when it is still saved, else the army you train
    const played = g?.army?.id && R.armies(game).find(a => a.id === g.army.id);
    const act = played || R.active(game), F = root.WHArmyFocus || (node && require("./army_focus.js"));
    const e = act && F ? F.emphasis(act, R.record().profile) : null;
    return {army: act, skill: e?.skills?.[0] || "", why: e?.why || ""};
  }
  function html(R, game) {
    const g = todaysGame(R, game), {pb, note} = playbookFor(R, game, g), P = root.WHPrep;
    const card = pb && P ? P.cardText(pb, P.planArmy(pb)) : "";
    const mu = g && R.matchup ? R.matchup(g.id) : null;
    const f = focusSkill(R, game, g);
    const phases = PHASES[game] || PHASES["40k"];
    if (!phases.includes(state.phase)) state.phase = phases[0];
    return '<div class="pip-tabletop" data-tabletop><div class="tt-bar"><b>At the table · ' + (game === "aos" ? "AoS" : "40K") + '</b><a href="#today" class="lnk">Close</a></div>' +
      '<section><h3>Focus</h3><p>' + (f.skill ? '<b>' + esc(f.skill) + '</b>' + (f.why ? ' · ' + esc(f.why) : '') : 'Choose your army in Today to get a focus.') + '</p></section>' +
      '<section><h3>Bookmark a moment</h3>' + (g ?
        '<div class="tt-row" role="group" aria-label="Round"><button type="button" data-tt-round="-1" aria-label="Previous round">−</button><span data-tt-roundval>Round ' + state.round + '</span><button type="button" data-tt-round="1" aria-label="Next round">+</button></div>' +
        '<div class="tt-row tt-phases" role="group" aria-label="Phase">' + phases.map(p => '<button type="button" data-tt-phase="' + esc(p) + '" aria-pressed="' + (p === state.phase) + '">' + esc(p) + '</button>').join("") + '</div>' +
        '<button type="button" class="go" data-tt-mark' + (f.skill ? '' : ' disabled') + '>Bookmark this moment</button>' +
        '<p class="src" role="status" data-tt-msg>' + (g.bookmarks?.length ? g.bookmarks.length + " bookmark" + (g.bookmarks.length === 1 ? "" : "s") + " in this game." : "Write what you did after the game, in Today.") + '</p>'
        : '<p>No game saved for today.</p><button type="button" class="go" data-tt-start>Start today\'s game</button>') + '</section>' +
      (g ? '<section><h3>This game</h3><p>' + esc([g.opponent ? "Into " + g.opponent : "", g.mission, mu?.army ? (mu.army.name || mu.army.faction) + (mu.army.v ? " v" + mu.army.v : "") : ""].filter(Boolean).join(" · ") || "Opponent and mission not set.") + '</p>' +
        (mu?.notes || []).filter(n => !/^No playbook/.test(n)).map(n => '<p class="src">' + esc(n) + '</p>').join("") + '</section>' : '') +
      (g && root.WHMatchupPractice?.summaryText(root.WHMatchupPractice.summary(R, g.id)) ? '<section><h3>From your practice</h3><p>' + esc(root.WHMatchupPractice.summaryText(root.WHMatchupPractice.summary(R, g.id))) + '</p></section>' : '') +
      '<section><h3>Battle card</h3>' + (card ? '<pre>' + esc(card) + '</pre>' : '<p class="src">' + esc(note || "No playbook yet. Write one in Prepare.") + '</p>') + '</section>' +
      '<section><h3>Reminders</h3><p><a href="#reminders">Open your reminders by phase</a></p></section></div>';
  }
  function mount(host, game) {
    const R = root.WHRecord;
    if (!host || !R) return;
    host.innerHTML = html(R, game);
    host.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.ttRound) state.round = Math.max(1, Math.min(5, state.round + +d.ttRound));
      else if (d.ttPhase) state.phase = d.ttPhase;
      else if (d.ttStart !== undefined) R.saveGame({game, date: R.today(), next: true});
      else if (d.ttMark !== undefined) {
        const g = todaysGame(R, game), f = focusSkill(R, game, g);
        if (!g || !f.skill) return;
        R.bookmark(g.id, {round: String(state.round), phase: state.phase, did: "Bookmarked at the table · round " + state.round + ", " + state.phase, skill: f.skill});
        mount(host, game);
        host.querySelector("[data-tt-msg]").textContent = "Bookmarked round " + state.round + ", " + state.phase + ". Add what you did in Today after the game.";
        return;
      }
      mount(host, game);
    };
  }
  // Show the overlay on #table, hide it elsewhere.
  function route(hash) {
    const doc = root.document;
    if (!doc) return;
    let host = doc.getElementById("pip-tabletop");
    if (hash !== "#table") { if (host) host.hidden = true; return; }
    if (!host) { host = doc.createElement("div"); host.id = "pip-tabletop"; doc.body.append(host); }
    host.hidden = false;
    mount(host, typeof GAME !== "undefined" ? GAME : root.GAME || "40k");
    host.querySelector("h3")?.focus?.();
  }
  const api = {html, mount, route, todaysGame, playbookFor, PHASES, _state: () => state};
  if (node) module.exports = api;
  else root.WHTabletop = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
