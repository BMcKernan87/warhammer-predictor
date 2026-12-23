/* Tabletop mode (phase 2 R5, review item 14): #table opens a phone-sized view
 * for use during a game. It shows the newest playbook's battle card, one
 * coaching focus for the army you train, the score by round, command points,
 * what your army can do in the chosen phase (with once-per-battle ticks), and
 * a one-tap bookmark (round and phase) on today's game. A bookmark made here
 * says only when it was made; write what you did in Today › After a game.
 * Exposes WHTabletop. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const PHASES = {"40k": ["Command", "Movement", "Shooting", "Charge", "Fight"], aos: ["Hero", "Movement", "Shooting", "Charge", "Combat", "Priority roll"]};
  const initial = () => ({round: 1, phase: "", turn: "your"});
  let state = initial();
  const selections = new WeakMap(), clocks = new WeakMap();
  function clock(R, game, g) {
    if (!g) return initial();
    if (!clocks.has(R)) clocks.set(R, new Map());
    const times = clocks.get(R), key = "wh-table-clock:" + game + ":" + g.id;
    if (!times.has(key)) {
      const t = initial();
      try {
        const last = JSON.parse(root.localStorage?.getItem(key) || "null");
        if (Number.isInteger(last?.round) && last.round >= 1 && last.round <= 5) t.round = last.round;
        if (last?.turn === "opp") t.turn = last.turn;
        if (PHASES[game]?.includes(last?.phase)) t.phase = last.phase;
      } catch (_) {}
      times.set(key, t);
    }
    return times.get(key);
  }
  function liveContext(R, game) {
    const g = todaysGame(R, game);
    if (!g) return null;
    const mu = R.matchup(g.id), t = clock(R, game, g);
    const entry = mu?.playbook?.opponentId && root.WHPortfolio?.list(game).find(x => x.id === mu.playbook.opponentId);
    return {game, id: g.id, army: mu?.army, opponent: mu?.opponent, mission: mu?.mission,
      opponentList: entry ? {id: entry.id, faction: entry.faction, text: entry.list, detachments: entry.detachment || ""} : null,
      score: SHEET().totals(g.sheet), round: t.round, phase: t.phase, turn: t.turn};
  }
  const SHEET = () => root.WHScoreSheet || (node && require("./score_sheet.js"));
  // Today's game for this system: the saved next game if dated today, else the newest game dated today.
  function todaysGame(R, game) {
    const today = R.today(), next = R.record().profile.nextGame?.[game];
    const games = R.games(game);
    return games.find(g => g.id === selections.get(R)?.[game] && g.date === today) || games.find(g => g.id === next?.gameId && g.date === today) || games.find(g => g.date === today) || null;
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
  // The list this game is played with: the saved army version, else the army you train.
  function armyText(R, game, g) {
    const all = R.armies(game), a = (g?.army?.id && all.find(x => x.id === g.army.id)) || R.active(game);
    const v = a && (a.versions.find(x => x.v === g?.army?.v && a.id === g?.army?.id) || a.versions.at(-1));
    return v ? {game, faction: a.faction, detachments: v.detachments || "", text: v.text, mission: g?.mission || ""} : null;
  }
  const step = (path, value, label) => '<div class="tt-step"><button type="button" data-tt-add="' + path + '" data-by="-1" aria-label="' + esc(label) + ', one less">−</button>' +
    '<input type="number" inputmode="numeric" min="0" max="60" data-tt-set="' + path + '" value="' + (value ?? "") + '" aria-label="' + esc(label) + '">' +
    '<button type="button" data-tt-add="' + path + '" data-by="1" aria-label="' + esc(label) + ', one more">+</button></div>';
  function scoreHtml(g, game) {
    const X = SHEET(); if (!X) return "";
    const s = X.clean(g.sheet), r = s.rounds[state.round - 1], i = state.round - 1, C = X.COLUMNS[game], t = X.totals(s);
    return '<section><h3>Score</h3><p class="tt-total" role="status">You ' + t.me + ' – ' + t.opp + ' them</p>' +
      '<div class="tt-row" role="group" aria-label="Round"><button type="button" data-tt-round="-1" aria-label="Previous round">−</button><span data-tt-roundval>Round ' + state.round + '</span><button type="button" data-tt-round="1" aria-label="Next round">+</button></div>' +
      '<div class="tt-score"><span></span>' + C.map(([, l]) => '<b>' + esc(l) + '</b>').join("") +
      [["me", "You"], ["opp", "Them"]].map(([w, l]) => '<b>' + l + '</b>' + C.map(([k, c]) => step(i + "." + w + "." + k, r[w][k], l + ", " + c + ", round " + state.round)).join("")).join("") + '</div>' +
      X.checks(s, game).map(c => '<p class="warn">' + esc(c) + '</p>').join("") +
      '<label>Why you fell behind this round (optional)' + X.whyHtml(i, r.why).replace("data-sheet", "data-tt-why") + '</label>' +
      '<h3>Command points</h3><div class="tt-score"><b>You</b>' + step("cp.me", s.cp.me, "Your command points") + '<span></span><b>Them</b>' + step("cp.opp", s.cp.opp, "Their command points") + '<span></span></div>' +
      '<button type="button" class="lnk" data-tt-cp>' + (game === "aos" ? "New battle round: both to 4 (underdog +1)" : "Command phase: both gain 1") + '</button></section>';
  }
  function html(R, game) {
    const g = todaysGame(R, game), {pb, note} = playbookFor(R, game, g), P = root.WHPrep;
    state = clock(R, game, g);
    const events = R.games(game).filter(x => x.date === R.today());
    const card = pb && P ? P.cardText(pb, P.planArmy(pb)) : "";
    const mu = g && R.matchup ? R.matchup(g.id) : null;
    const f = focusSkill(R, game, g);
    const phases = PHASES[game] || PHASES["40k"];
    if (!phases.includes(state.phase)) state.phase = phases[0];
    return '<div class="pip-tabletop" data-tabletop><div class="tt-bar"><b>At the table · ' + (game === "aos" ? "AoS" : "40K") + '</b><a href="#today" class="lnk">Close</a></div>' +
      (events.length > 1 ? '<label>Today’s game<select data-tt-event>' + events.map((x, i) => '<option value="' + esc(x.id) + '"' + (x.id === g.id ? ' selected' : '') + '>' + esc([events.length - i, x.opponent, x.mission].filter(Boolean).join(' · ')) + '</option>').join('') + '</select></label>' : '') +
      '<section><h3>Focus</h3><p>' + (f.skill ? '<b>' + esc(f.skill) + '</b>' + (f.why ? ' · ' + esc(f.why) : '') : 'Choose your army in Today to get a focus.') + '</p></section>' +
      (g ? scoreHtml(g, game) : "") +
      '<section><h3>Now</h3>' + (g ?
        '<div class="tt-row tt-phases" role="group" aria-label="Phase">' + phases.map(p => '<button type="button" data-tt-phase="' + esc(p) + '" aria-pressed="' + (p === state.phase) + '">' + esc(p) + '</button>').join("") + '</div>' +
        '<div class="tt-row" role="group" aria-label="Whose turn">' + [["your", "My turn"], ["opp", "Their turn"]].map(([k, l]) => '<button type="button" data-tt-turn="' + k + '" aria-pressed="' + (state.turn === k) + '">' + l + '</button>').join("") + '</div>' +
        '<div data-tt-now aria-live="polite"><p class="src">Reading your rules…</p></div>' +
        '<button type="button" class="go" data-tt-mark' + (f.skill ? '' : ' disabled') + '>Bookmark this moment</button>' +
        '<p class="src" role="status" data-tt-msg>' + (g.bookmarks?.length ? g.bookmarks.length + " bookmark" + (g.bookmarks.length === 1 ? "" : "s") + " in this game." : "Write what you did after the game, in Today.") + '</p>'
        : '<p>No game saved for today.</p><button type="button" class="go" data-tt-start>Start today\'s game</button>') + '</section>' +
      (g ? '<section><h3>This game</h3><p>' + esc([g.opponent ? "Into " + g.opponent : "", g.mission, mu?.army ? (mu.army.name || mu.army.faction) + (mu.army.v ? " v" + mu.army.v : "") : ""].filter(Boolean).join(" · ") || "Opponent and mission not set.") + '</p>' +
        (mu?.notes || []).filter(n => !/^No playbook/.test(n)).map(n => '<p class="src">' + esc(n) + '</p>').join("") + '</section>' : '') +
      (g && root.WHMatchupPractice?.summaryText(root.WHMatchupPractice.summary(R, g.id)) ? '<section><h3>From your practice</h3><p>' + esc(root.WHMatchupPractice.summaryText(root.WHMatchupPractice.summary(R, g.id))) + '</p></section>' : '') +
      '<section><h3>Battle card</h3>' + (card ? '<pre>' + esc(card) + '</pre>' : '<p class="src">' + esc(note || "No playbook yet. Write one in Prepare.") + '</p>') + '</section>' +
      (g ? '<section><h3>What should I move?</h3><button type="button" class="lnk" data-tt-live>Open live moves for this game</button><div data-tt-board></div></section>' : '') +
      '<section><h3>Reminders</h3><p><a href="#reminders">All reminders, with always-on rules</a></p></section></div>';
  }
  // "What you can do now" fills in after the rules load; a newer tap wins.
  let asked = 0;
  async function fillNow(host, R, game) {
    const box = host.querySelector("[data-tt-now]"), g = todaysGame(R, game), M = root.WHReminders;
    if (!box || !g) return;
    const army = armyText(R, game, g), my = ++asked;
    if (!army || !M?.atTable) { box.innerHTML = '<p class="src">Save your army in Today to see its rules here.</p>'; return; }
    let items = null;
    try { items = await M.atTable(army, state.phase, state.turn); } catch (e) { console.warn("table reminders", e); }
    if (my !== asked || !box.isConnected) return;
    const used = new Set(SHEET().clean(g.sheet).used);
    box.innerHTML = !items ? '<p class="warn">The rules for this army could not be read.</p>' : !items.length ? '<p class="src">Nothing timed to this phase in your list.</p>' :
      '<ul class="tt-rem">' + items.map(x => '<li class="' + (x.once && used.has(x.id) ? "is-used" : "") + '"><details><summary><b>' + esc(x.name) + '</b> <span class="src">' + esc([x.tag, x.src, x.step, x.timed ? "" : "check whose turn"].filter(Boolean).join(" · ")) + '</span></summary><p>' + esc(x.text || "See the core rules for its full wording.") + '</p></details>' +
        (x.once ? '<label class="rm-used"><input type="checkbox" data-tt-used="' + esc(x.id) + '"' + (used.has(x.id) ? " checked" : "") + '> Used (once per battle)</label>' : "") + '</li>').join("") + '</ul>';
  }
  function mount(host, game) {
    const R = root.WHRecord;
    if (!host || !R) return;
    const top = host.scrollTop;
    host.innerHTML = html(R, game);
    host.scrollTop = top;
    fillNow(host, R, game);
    // one change to today's sheet, then redraw with focus kept on the same control
    const edit = (fn, sel) => { const g = todaysGame(R, game); if (!g) return; const s = SHEET().clean(g.sheet); R.saveSheet(g.id, fn(s) || s); mount(host, game); if (sel) host.querySelector(sel)?.focus({preventScroll: true}); };
    const put = (s, path, v) => { if (path.startsWith("cp.")) { s.cp[path.slice(3)] = Math.max(0, Math.min(60, Number(v) || 0)); return s; } return SHEET().put(s, path, v); };
    const read = (s, path) => { if (path.startsWith("cp.")) return s.cp[path.slice(3)]; const [i, w, k] = path.split("."); return s.rounds[+i][w][k] ?? 0; };
    host.onchange = e => {
      const d = e.target.dataset;
      if (d.ttEvent !== undefined) {
        selections.set(R, {...selections.get(R), [game]: e.target.value});
        mount(host, game);
        host.querySelector("[data-tt-event]")?.focus();
      } else if (d.ttSet) edit(s => put(s, d.ttSet, e.target.value));
      else if (d.ttWhy) edit(s => SHEET().put(s, d.ttWhy, e.target.value));
      else if (d.ttUsed) edit(s => { s.used = e.target.checked ? [...s.used, d.ttUsed] : s.used.filter(u => u !== d.ttUsed); });
    };
    host.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (!host.contains(b) || b.closest("[data-tt-board]")) return;
      if (d.ttLive !== undefined) {
        const box = host.querySelector("[data-tt-board]");
        if (!root.openTableBoard) { box.textContent = "Live moves are unavailable in this view."; return; }
        b.disabled = true;
        Promise.resolve(root.openTableBoard(box, liveContext(R, game))).catch(() => {
          box.textContent = "Could not load both armies. Check the saved lists and rules.";
        }).finally(() => { b.disabled = false; });
        return;
      }
      if (d.ttRound) state.round = Math.max(1, Math.min(5, state.round + +d.ttRound));
      else if (d.ttPhase) state.phase = d.ttPhase;
      else if (d.ttTurn) state.turn = d.ttTurn;
      else if (d.ttAdd) { edit(s => put(s, d.ttAdd, Math.max(0, Math.min(60, read(s, d.ttAdd) + +d.by))), '[data-tt-add="' + d.ttAdd + '"][data-by="' + d.by + '"]'); return; }
      else if (d.ttCp !== undefined) { edit(s => { s.cp = game === "aos" ? {me: 4, opp: 4} : {me: s.cp.me + 1, opp: s.cp.opp + 1}; }, "[data-tt-cp]"); return; }
      else if (d.ttStart !== undefined) R.saveGame({game, date: R.today(), next: true});
      else if (d.ttMark !== undefined) {
        const g = todaysGame(R, game), f = focusSkill(R, game, g);
        if (!g || !f.skill) return;
        R.bookmark(g.id, {round: String(state.round), phase: state.phase, did: "Bookmarked at the table · round " + state.round + ", " + state.phase, skill: f.skill});
        mount(host, game);
        host.querySelector("[data-tt-msg]").textContent = "Bookmarked round " + state.round + ", " + state.phase + ". Add what you did in Today after the game.";
        return;
      }
      const event = todaysGame(R, game);
      if (event && (d.ttRound || d.ttPhase || d.ttTurn)) {
        try { root.localStorage?.setItem("wh-table-clock:" + game + ":" + event.id, JSON.stringify(state)); } catch (_) {}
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
  const api = {html, mount, route, todaysGame, liveContext, playbookFor, PHASES, _state: () => state};
  if (node) module.exports = api;
  else root.WHTabletop = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
