/* Practice this matchup (M7, 2026-12-18). A short session for one planned game, built from what that
 * game links (web/coach_record.js matchup(): your army version, the opponent, the mission and the
 * playbook) and from your own record: open follow-ups for that army, decisions you missed in earlier
 * practice for this game, the playbook's focus, the opponent plan's skills, your evidence patterns and
 * the army's emphasis. Each decision says why it was picked. The exercises are the page's practice cases
 * built from the lists loaded in setup, so the session first checks that setup holds this game's lists.
 * Answers are tagged with the game (attempt.matchup) and summarised for the table. No ratings.
 * Exposes WHMatchupPractice. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const lc = s => String(s || "").toLowerCase().trim();
  const norm = s => lc(s).replace(/\s+/g, " ");
  const LIMIT = 6;
  const F = () => root.WHArmyFocus || (node ? require("./army_focus.js") : null);
  const PF = () => root.WHPortfolio || (node ? require("./portfolio.js") : null);
  // The review's decision areas, named by the skills that practise them (Pip's grouping, not a rule).
  const AREA = {Deployment: "Deployment", Reserves: "Deployment", Movement: "First movement", Measuring: "First movement", Delivery: "First movement",
    Counterplay: "Threat assessment", Priority: "Threat assessment", Precision: "Threat assessment", Damage: "Threat assessment",
    Resources: "Resource management", Commands: "Resource management", Timing: "Resource management", Magic: "Resource management", Banish: "Resource management",
    Scoring: "Scoring", Denial: "Scoring", Endgame: "Scoring", Roles: "Roles", Trading: "Trading", "Battle-shock": "Battle-shock"};

  let active = null; // {game, gameId, ids:Set}
  // check: whether setup still holds the planned pairing when the answer is given.
  function activate(game, gameId, ids, check) { active = {game, gameId, ids: new Set(ids), check}; }
  // The game an answer belongs to, when it comes from the session that is open now.
  function tagFor(game, id) { return active && active.game === game && active.ids.has(id) && (!active.check || active.check()) ? active.gameId : null; }
  function clear() { active = null; }

  const roster = x => String(x || "").replace(/\r/g, "").trim();
  const faction = x => norm(x).replace(/[’`]/g, "'");
  const dets = x => String(x || "").split(" + ").map(norm).filter(Boolean).sort().join("+");
  // The mission a game names, against the one in setup. "" when they agree or the name can't be looked up.
  function missionGap(mu, c, k, opp) {
    const want = norm(mu.mission), d = c?.deck, s = c?.setup || {};
    if (!want) return "";
    const named = xs => xs.filter(n => want.includes(norm(n))), here = [s["m" + k], s["m" + opp], s.lay, c?.battleplan].filter(Boolean);
    if (here.some(h => norm(h) === want)) return "";
    const plans = named(Object.keys(d?.battleplans || {})), primaries = named(Object.keys(d?.primaries || {})), forces = named(d?.force_dispositions || []);
    const known = [...plans, ...primaries, ...forces];
    if (!known.length) return "";
    const fd = x => (d.force_dispositions || []).find(f => norm(f) === norm(x)), a = fd(s["m" + k]), b = fd(s["m" + opp]);
    const now = [c?.battleplan, ...Object.keys(d.battleplans || {}).filter(n => s.lay && norm(s.lay).includes(norm(n))), a, b, a && b && d.matrix?.[a]?.[b], a && b && d.matrix?.[b]?.[a]].filter(Boolean).map(norm);
    if (known.some(n => now.includes(norm(n)))) return "";
    return `The mission in setup is ${here.length ? here.join(" · ") : "not chosen"}, not ${mu.mission}.`;
  }

  // Does setup hold this game? own: the pinned version's faction, list and detachments; enemy: a list for the
  // opponent's faction; and the mission, when the game names one the deck knows. Otherwise answers stay general.
  function readiness(mu, c) {
    if (!mu) return {ok: false, why: ["No game is planned."]};
    const why = [], k = c?.k || "a", opp = c?.opp || (k === "a" ? "b" : "a");
    if (c?.game && c.game !== mu.game.game) return {ok: false, why: [`Setup holds ${c.game === "aos" ? "an Age of Sigmar" : "a 40K"} game, and this one is ${mu.game.game === "aos" ? "Age of Sigmar" : "40K"}.`], ownFaction: "", canLoadOwn: !!mu.army?.text, opponentPlan: null};
    const ownText = String(c?.setup?.["l" + k] || "").trim(), ownFaction = c?.setup?.["f" + k] || "";
    if (mu.army?.text) {
      if (norm(ownFaction) !== norm(mu.army.faction)) why.push(`Your side in setup is ${ownFaction || "empty"}, not ${mu.army.faction}.`);
      else if (ownText !== String(mu.army.text).trim()) why.push(`Your side in setup is not ${mu.army.name || mu.army.faction} v${mu.army.v}.`);
      else if (dets(mu.army.detachments) && dets(c?.setup?.["d" + k]) !== dets(mu.army.detachments)) why.push(`Your detachment in setup is ${c?.setup?.["d" + k] || "not chosen"}, not ${mu.army.detachments}.`);
    } else why.push("This game has no saved army version; the exercises use the list in setup.");
    const pid = mu.playbook?.opponentId, plan = pid && PF()?.byId(pid);
    const want = plan ? plan.faction : mu.opponent;
    const enemyFaction = c?.setup?.["f" + opp] || "";
    // the whole faction name, so Chaos Space Marines never pass for Space Marines
    const fits = faction(enemyFaction) && [want, ...String(want || "").split(/ · |[(),/]/)].some(x => faction(x) === faction(enemyFaction));
    if (!want) why.push("This game doesn't name the opponent's army.");
    else if (!fits) why.push(`The opponent in setup is ${enemyFaction || "empty"}, not ${want}.`);
    else if (!String(c?.setup?.["l" + opp] || "").trim()) why.push(`There is no opponent list in setup for ${want}.`);
    else if (plan?.list && roster(c.setup["l" + opp]) !== roster(plan.list)) why.push(`The opponent list in setup is not the practice list for ${plan.plan || plan.faction}.`);
    else if (plan?.detachment && dets(c.setup["d" + opp]) !== dets(plan.detachment)) why.push(`The opponent's detachment in setup is ${c.setup["d" + opp] || "not chosen"}, not ${plan.detachment}.`);
    for (const x of c?.match ? [k, opp] : []) {
      const m = c.match[x.toUpperCase()], n = (m?.missed?.length || 0) + (m?.loose?.length || 0);
      if (n) why.push(`${n} line${n === 1 ? "" : "s"} of Army ${x.toUpperCase()}'s list ${n === 1 ? "is" : "are"} not read for certain. Settle ${n === 1 ? "it" : "them"} in setup first.`);
    }
    const gap = missionGap(mu, c, k, opp);
    if (gap) why.push(gap);
    return {ok: !why.length, why, ownFaction, canLoadOwn: !!mu.army?.text, opponentPlan: plan || null};
  }

  // The session: up to LIMIT decisions, one skill each where possible, unseen first, each with its reason.
  // S: WHRecord. items: practice cases for the loaded lists. opts.focus: skill-profile focus rows.
  function plan(S, gameId, items, opts = {}) {
    const mu = S.matchup(gameId);
    if (!mu) return {mu: null, picks: []};
    const game = mu.game.game, armyId = mu.army?.id || null;
    const attempts = S.attempts(game), seen = new Set(attempts.map(a => a.id));
    const pool = (items || []).filter(q => !q.focus);
    const skills = new Set(pool.map(q => lc(q.skill)));
    const queue = [];
    const want = (skill, reason) => { if (skill && skills.has(lc(skill)) && !queue.some(x => lc(x.skill) === lc(skill))) queue.push({skill, reason}); };
    // 1. Decisions you missed in earlier practice for this game, not yet answered right since.
    const mine = attempts.filter(a => a.dispute?.status !== "open" && a.matchup === gameId && typeof a.ok === "boolean").sort((a, b) => a.at - b.at);
    for (const a of mine.filter(a => !a.ok && !mine.some(b => b.at > a.at && b.ok && lc(b.skill) === lc(a.skill))))
      want(a.skill, `You missed “${a.title || a.skill}” in practice for this game. Try it on a new position.`);
    // 2. Open follow-ups from earlier games with this army.
    const games = new Map(S.games(game).map(g => [g.id, g]));
    for (const f of S.assignments(game).filter(f => !f.done && (!armyId || !games.get(f.gameId)?.army?.id || games.get(f.gameId).army.id === armyId)))
      want(f.skill, `Follow-up from your game on ${games.get(f.gameId)?.date || "an earlier date"}: ${f.note || f.skill}.`);
    // 3. The playbook's focus, then the opponent plan's skills.
    if (mu.playbook?.focus) want(mu.playbook.focus, `Your playbook's practice focus against ${mu.playbook.opponent}.`);
    const op = mu.playbook?.opponentId && PF()?.byId(mu.playbook.opponentId);
    for (const s of op?.practise || []) want(s, `${op.plan} punishes: ${op.punishes}`);
    // 4. Patterns in your answers, then this army's emphasis.
    for (const f of opts.focus || []) want(f.skill, `${f.why} · ${f.rule}`);
    const army = armyId && S.armies(game).find(a => a.id === armyId);
    const em = army && F() ? F().emphasis(army, S.record().profile) : null;
    for (const s of em?.skills || []) want(s, `Emphasis for ${army.name || army.faction}${em.why ? ": " + em.why : "."}`);
    // 5. Anything left, least practised first.
    const count = s => attempts.filter(a => lc(a.skill) === lc(s)).length;
    for (const s of [...new Set(pool.map(q => q.skill))].sort((a, b) => count(a) - count(b))) want(s, `You have practised ${s} ${count(s)} time${count(s) === 1 ? "" : "s"}.`);
    const picks = [];
    for (const w of queue) {
      if (picks.length >= LIMIT) break;
      const cand = pool.filter(q => lc(q.skill) === lc(w.skill) && !picks.some(p => p.q.id === q.id));
      const q = cand.find(q => !seen.has(q.id)) || cand[0];
      if (q) picks.push({q, reason: w.reason, area: AREA[q.skill] || q.skill, seen: seen.has(q.id)});
    }
    return {mu, picks};
  }

  // What practice for this game showed, for Today and the table view. Counts only.
  function summary(S, gameId) {
    const g = S.matchup(gameId)?.game;
    if (!g) return null;
    const rows = S.attempts(g.game).filter(a => a.dispute?.status !== "open" && a.matchup === gameId && typeof a.ok === "boolean");
    const last = new Map();
    for (const a of rows.sort((x, y) => x.at - y.at)) last.set(lc(a.skill), a);
    const missed = [...last.values()].filter(a => !a.ok);
    return {n: rows.length, ok: rows.filter(a => a.ok).length, missed: missed.map(a => ({skill: a.skill, title: a.title || a.skill, lesson: a.lesson || ""}))};
  }
  function summaryText(s) {
    if (!s || !s.n) return "";
    return `Practice for this game · ${s.ok} of ${s.n} answers right.` + (s.missed.length ? ` Still to settle: ${s.missed.map(m => m.skill).join(", ")}.` : "");
  }

  function html(S, gameId, items, c, opts = {}) {
    const {mu, picks} = plan(S, gameId, items, opts);
    if (!mu) return "";
    const ready = readiness(mu, c), sum = summary(S, gameId);
    const head = [mu.opponent ? "into " + mu.opponent : "", mu.mission, mu.army ? (mu.army.name || mu.army.faction) + (mu.army.v ? " v" + mu.army.v : "") : ""].filter(Boolean).join(" · ");
    return `<div class="pip-card" data-mp="${esc(gameId)}"><h3>Practice this matchup${head ? " · " + esc(head) : ""}</h3>
      ${mu.playbook ? `<p><b>Your plan</b> · ${esc(mu.playbook.plan)}</p>` : `<p class="src">No playbook is linked to this game, so the session leans on your record and this army's emphasis.</p>`}
      ${ready.ok ? "" : `<div class="note" data-mp-ready>${ready.why.map(w => `<p>${esc(w)}</p>`).join("")}
        <div class="tools">${ready.canLoadOwn ? `<button type="button" class="lnk" data-mp-load-own>Load my army v${esc(mu.army.v)}</button>` : ""}${ready.opponentPlan ? `<button type="button" class="lnk" data-mp-load-opp>Load the practice opponent (${esc(ready.opponentPlan.faction)})</button>` : ""}</div>
        <p class="src">You can still practise. The decisions below are built from the lists in setup, and until setup matches this game your answers count as general practice, not toward this game.</p></div>`}
      ${picks.length ? `<ol class="plan">${picks.map((p, i) => `<li><b>${esc(p.area)}</b> · ${esc(p.q.skill)} · ${esc(p.q.title)}${p.seen ? ' <span class="src">seen before</span>' : ""}
        <div class="src">${esc(p.reason)}</div><button type="button" class="${i ? "lnk" : "go sm"}" data-mp-start="${esc(p.q.id)}">${ready.ok ? i ? "Start this one" : "Start" : i ? "Start as general practice" : "Start general practice"}</button></li>`).join("")}</ol>`
        : '<p class="note">No practice decisions are available for the lists loaded now.</p>'}
      ${sum?.n ? `<p data-mp-summary>${esc(summaryText(sum))}</p>` : ""}
      <p class="src">Pip picks each decision from your own record and this game's links, and says why. Your answers here are kept with this game and shown at the table.</p></div>`;
  }
  // h: {start(id), loadArmy(side, army)}. Returns the picks shown.
  function mount(host, S, gameId, items, c, h = {}, opts = {}) {
    if (!host) return [];
    host.innerHTML = html(S, gameId, items, c, opts);
    const {mu, picks} = plan(S, gameId, items, opts);
    if (!mu) return [];
    host.onclick = async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.mpStart) { activate(mu.game.game, gameId, picks.map(p => p.q.id), () => readiness(S.matchup(gameId), h.now?.() || c).ok); h.start?.(b.dataset.mpStart); }
      else if (b.dataset.mpLoadOwn !== undefined && mu.army?.text) {
        // load the pinned version, not the latest
        const a = S.armies(mu.game.game).find(x => x.id === mu.army.id);
        await h.loadArmy?.(c?.k || "a", {...a, versions: a.versions.filter(v => v.v === mu.army.v)});
      } else if (b.dataset.mpLoadOpp !== undefined) {
        const p = PF()?.byId(mu.playbook?.opponentId);
        if (p) await h.loadArmy?.(c?.opp || "b", PF().asArmy(p, mu.game.game));
      }
    };
    return picks;
  }
  const api = {plan, readiness, summary, summaryText, html, mount, activate, tagFor, clear, AREA, LIMIT};
  if (node) module.exports = api;
  else root.WHMatchupPractice = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
