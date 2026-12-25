/* Today: one recommended exercise with its reason, my saved army, the next game's goal,
 * a decision bookmark after the game, progress counts and backup. Local and private:
 * no outside calls, no player names. Exposes WHToday. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const R = () => root.WHRecord;
  const P = () => root.WHPractice || (node && require("./practice.js"));
  const F = () => root.WHArmyFocus || (node && require("./army_focus.js"));
  const SP = () => root.WHSkillProfile || (node && require("./skill_profile.js"));
  const LENGTHS = [[5, 1], [15, 3], [30, 6]];
  const GOALS = [
    "Before each important move, name the next scoring check",
    "Before one major commitment, predict the strongest reply",
    "Before moving a scorer, name who takes over its job",
    "Keep a fallback before committing a key unit",
    "Say what each key unit's job is before deployment"
  ];
  const PHASES = {"40k": ["Deployment", "Command", "Movement", "Shooting", "Charge", "Fight", "Reaction"],
    aos: ["Deployment", "Start of turn", "Hero", "Movement", "Shooting", "Charge", "Combat", "End of turn", "Priority roll"]};
  let length = 15, replayOpen = null, mpOpen = null;

  const opt = (v, label, cur) => `<option value="${esc(v)}"${v === cur ? " selected" : ""}>${esc(label)}</option>`;
  const pct = (a, b) => b ? a + " / " + b : "–";
  const sys = g => g === "aos" ? "AoS" : "40K";

  function armyCard(c, h) {
    const S = R(), game = c.game, act = S.active(game), others = S.armies(game).filter(a => !act || a.id !== act.id);
    const v = act?.versions.find(x => x.v === act.current) || act?.versions.at(-1);
    const sides = [["a", c.setup.fa], ["b", c.setup.fb]];
    const onScreen = act && ["a", "b"].find(k => { const x = S.armyFor(game, c.setup["f" + k], c.setup["l" + k], c.armyUse?.(k)); return x?.id === act.id && x.v === v.v; });
    // the same list saved more than once with nothing on screen to tell the versions apart: ask, and credit nothing until then
    const unsure = c.army ? [] : S.armiesFor?.(game, c.setup["f" + (c.k || "a")], c.setup["l" + (c.k || "a")], c.armyUse?.(c.k || "a")) || [];
    return `<div class="pip-card"><h3>My ${sys(game)} army</h3>
      ${unsure.length > 1 ? `<label class="miss">Which saved version is on screen? Answers stay unassigned until you choose.<select data-today-which>${opt("", "Choose a version…", "")}${unsure.map(x => opt(x.id + "|" + x.v, `${x.name || "Army"} v${x.v}${x.detachments ? " · " + x.detachments : ""}`, "")).join("")}</select></label>` : ""}
      ${act ? `<p class="src">Training with</p><p><b>${esc(act.name)}</b> · ${esc(act.faction)} · version ${v.v}${v !== act.versions.at(-1) ? ` (you chose this one; the latest is v${act.versions.at(-1).v})` : ""} · ${v.units.length} lines · saved ${esc(new Date(v.saved).toISOString().slice(0, 10))}${v.detachments ? " · " + esc(v.detachments) : ""}</p>
        <p class="src">${onScreen ? "Loaded as Army " + onScreen.toUpperCase() + "." : "Not loaded in setup."} Each unit line keeps its id when you reorder or rename it, so your history stays attached.</p>
        <div class="tools"><button type="button" class="lnk" data-today-load="a">Load into Army A</button><button type="button" class="lnk" data-today-load="b">Load into Army B</button></div>
        ${focusHTML(S, act)}${historyHTML(S, act)}`
        : `<p class="note">No army saved for ${sys(game)} yet. Paste your current list in setup, then save it here.</p>`}
      <div class="tools">${sides.map(([k, f]) => `<button type="button" class="lnk" data-today-save="${k}">Save Army ${k.toUpperCase()} (${esc(f || "no faction")}) as my army</button>`).join("")}</div>
      ${others.length ? `<label>Train with another saved army<select data-today-switch>${opt("", "Choose a saved army…", "")}${others.map(a => opt(a.id, a.name + " · " + a.faction, "")).join("")}</select></label>` : ""}
    </div>`;
  }

  // M2: every version of the army you train, with what was decided with it.
  const dateOf = t => Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : "date not recorded";
  function historyHTML(S, act) {
    const rows = S.history?.(act.id);
    if (!rows?.length) return "";
    const list = xs => xs.map(esc).join(", ");
    return `<details class="pip-history" data-today-history><summary>Version history · ${rows.length} version${rows.length === 1 ? "" : "s"}</summary><ol class="plan">
      ${rows.slice().reverse().map(r => `<li><b>v${r.v}</b> · saved ${esc(dateOf(r.saved))} · ${r.lines} lines${r.detachments ? " · " + esc(r.detachments) : ""}${r.mergedFrom ? ` <span class="src">· kept from a merge (was v${r.mergedFrom.v} elsewhere)</span>` : ""}
        ${r.added.length || r.removed.length || r.detachmentChanged ? `<div class="src">${r.added.length ? "Added " + list(r.added) + ". " : ""}${r.removed.length ? "Removed " + list(r.removed) + ". " : ""}${r.detachmentChanged ? "Detachment changed." : ""}</div>` : ""}
        <div class="src">${r.games.length ? r.games.length + " game" + (r.games.length === 1 ? "" : "s") + " (" + r.games.map(g => esc(g.date + (g.opponent ? " into " + g.opponent : "") + (g.result ? ", " + g.result : ""))).join("; ") + ")" : "No games"} · ${r.playbooks.length} playbook${r.playbooks.length === 1 ? "" : "s"} · ${r.answers ? r.right + " of " + r.answers + " practice answers right" : "no practice answers"}${r.newAnswers ? " · new positions: " + r.newRight + " of " + r.newAnswers + " first answers right" : ""}${r.games.some(g => g.result) ? " · results " + r.results.win + "-" + r.results.loss + "-" + r.results.draw + " (win-loss-draw)" : ""}</div>
        ${r.lessons?.length ? `<div class="src">Lessons from these games: ${r.lessons.slice(-3).map(l => esc(l.date + ": " + l.lesson)).join(" · ")}</div>` : ""}
        <button type="button" class="lnk" data-today-loadv="${r.v}">Load v${r.v} into Army A</button></li>`).join("")}</ol>
      <p class="src">Every saved version is kept. Games, playbooks and answers stay attached to the version they were made with. A handful of games can't show that a version plays better; the counts are what happened.</p></details>`;
  }
  // Emphasis, roster changes and plans made for an older version of this army.
  // Switching armies changes only what Pip trains next; saved plans keep their own army.
  function focusHTML(S, act) {
    const A = F(); if (!A) return "";
    const e = A.emphasis(act, S.record().profile), ch = A.changes(act), old = A.olderPlans(act, S.playbooks(act.game));
    const skills = A.SKILLS[act.game] || [];
    const list = xs => xs.length ? xs.map(esc).join(", ") : "none";
    return `<div class="pip-focus" data-today-focus>
      <p><b>Emphasis</b> · ${e.skills.length ? e.skills.map(esc).join(" · ") : "none chosen"}</p>
      <p class="src">${e.own ? "Your choice." : "Pip's suggestion for this army" + (e.why ? ": " + esc(e.why) : ".") + " Coaching judgment, not a finding about your play."}</p>
      <details><summary>Change emphasis</summary><div class="pip-fields" role="group" aria-label="Skills to emphasise">
        ${skills.map(k => `<label class="pip-out"><input type="checkbox" data-today-emph value="${esc(k)}"${e.skills.includes(k) ? " checked" : ""}> ${esc(k)}</label>`).join("")}</div>
        <div class="tools"><button type="button" class="lnk" data-today-emph-save>Save emphasis</button>${e.own ? '<button type="button" class="lnk" data-today-emph-reset>Use Pip\'s suggestion</button>' : ""}</div></details>
      ${ch && (ch.added.length || ch.removed.length || ch.detachments) ? `<p><b>Changed since version ${ch.from}</b> · added ${list(ch.added)} · removed ${list(ch.removed)}${ch.detachments ? " · detachment " + esc(ch.detachments.from || "none") + " → " + esc(ch.detachments.to || "none") : ""}</p>` : ""}
      ${old.length ? `<p class="src">${old.length} saved playbook${old.length === 1 ? " was" : "s were"} written for an older version (${[...new Set(old.map(b => "v" + b.army.v))].join(", ")}). Review ${old.length === 1 ? "it" : "them"} in Opponents and plans.</p>` : ""}
    </div>`;
  }

  // The evidence behind today's session for the army you are training.
  function evidence(c, items) {
    const S = R(), A = F(), P2 = SP(), act = S.active(c.game);
    if (!P2) return {rows: [], focus: [], act};
    const em = A && act ? A.emphasis(act, S.record().profile).skills : [];
    const skills = [...new Set([...items.filter(q => !q.focus).map(q => q.skill), ...em])];
    const options = {army:act,games:S.games(c.game),skills,identify:root.WHGameCourse?.identify,bundle:S.lib?.bundle?.(c.game) || null};
    const history = P2.profile(S.attempts(c.game),options);
    const rows = act ? P2.profile(S.attempts(c.game),{...options,version:act.current}) : history;
    return {rows,history,focus:P2.focus(rows,em),act,em};
  }
  function evidenceHTML(ev) {
    const shown = ev.rows.filter(r => r.answers && r.patterns.some(p => p.id !== "unfamiliar")).slice(0, 6);
    if (!ev.act) return "";
    return `<details class="pip-evidence" data-today-evidence><summary>Your evidence · ${esc(ev.act.name)}</summary>
      <table class="pip-table"><thead><tr><th>Answers</th><th>Current v${esc(ev.act.current)}</th><th>All versions</th></tr></thead>
        <tbody>${ev.history.filter(r=>r.answers).map(r=>`<tr><th scope="row">${esc(r.skill)}</th><td>${ev.rows.find(x=>x.skill===r.skill)?.answers || 0}</td><td>${r.answers}</td></tr>`).join("")}
        <tr><th scope="row">Total</th><td>${ev.rows.reduce((n,r)=>n+r.answers,0)}</td><td>${ev.history.reduce((n,r)=>n+r.answers,0)}</td></tr></tbody></table>
      ${shown.length ? `<ul>${shown.map(r => `<li><b>${esc(r.skill)}</b> · ${r.patterns.filter(p => p.id !== "unfamiliar").map(p => `<span title="${esc(p.rule)}">${esc(p.label)}</span>`).join(", ")}
        <div class="src">First answers on new positions ${r.firstNewRight} / ${r.firstNew} right · familiar ${r.familiar}${r.unknown ? ` · no record of whether it was new ${r.unknown}` : ""} · retries ${r.retries} · confident misses ${r.confidentMisses}${r.cuesUsed + r.cuesMissed ? " · table cues used " + r.cuesUsed + " / " + (r.cuesUsed + r.cuesMissed) : ""}${r.olderRules ? " · latest answer used an older rules export" : ""}</div>
        <div class="src">${r.patterns.filter(p => p.id !== "unfamiliar").map(p => esc(p.label) + ": " + esc(p.rule)).join(" ")}</div></li>`).join("")}</ul>`
        : '<p class="src">Not enough answers for this army yet to name a pattern. Patterns appear only when their rule is met.</p>'}
      <p class="src">These describe your answers, not your ability. Repeating a familiar position counts as practice but never as improvement. Open challenges are left out.</p></details>`;
  }

  // Revisits that are due (spaced from the last answer: retention.js), for positions still in today's exercises.
  function revisitHTML(c, items) {
    const RT = root.WHRetention;
    if (!RT) return "";
    const ids = new Set(items.map(q => q.id));
    // filter to positions in today's exercises before limiting, so revisits for other lists cannot crowd them out
    const a = R().active(c.game);
    const rows = RT.due(R().attempts(c.game), Date.now(), Infinity).filter(d => ids.has(d.id))
      .filter(d=> !a || R().attempts(c.game).some(r => r.id === d.id && r.army?.id === a.id && r.army?.v === a.current && r.at === d.last)).slice(0, 2);
    return rows.length ? `<p data-today-revisit><b>Revisit</b> · ${rows.map(d => {
      const q = items.find(x => x.id === d.id);
      return `<button type="button" class="lnk" data-today-start="${esc(d.id)}">${esc(q.skill + " · " + q.title)}</button> <span class="src">${d.wasOk ? d.days + "-day revisit" : "retry after a miss"}</span>`;
    }).join(" · ")}</p>` : "";
  }
  function recsCard(c, items, onPlan) {
    const S = R(), count = (LENGTHS.find(l => l[0] === length) || LENGTHS[0])[1];
    const ev = evidence(c, items);
    const recs = S.recommend(c.game, items, count, {focus:ev.focus,army:ev.act});
    onPlan(recs);
    const queue = P()?.session?.read(c,items), pending = queue?.steps[queue.answers.length];
    const session = queue ? `<div class="pip-note">${pending ?
      `<button class="go sm" type="button" data-session-resume="${esc(pending.id)}">Resume decision ${queue.answers.length+1} of ${queue.steps.length} · ${esc(pending.title)}</button> <p>${esc(pending.reason)}</p>` :
      P().session.recap(c,queue,items)}
      <button class="lnk" type="button" data-session-clear>${pending ? "End session" : "Dismiss recap"}</button></div>` : "";
    const top = ev.focus[0], replay = top && ev.act && typeof root.courseReplay === "function" ? root.courseReplay(c.game, ev.act.faction, top.skill) : null;
    replayOpen = typeof replay === "function" ? replay : null;
    // Exercises are built from the army selected as yours in setup. Say so when
    // that is not the army you are training.
    const k = c.k || "a", loaded = ev.act && S.armyFor(c.game, c.setup?.["f" + k], c.setup?.["l" + k], c.armyUse?.(k)), on = loaded?.id === ev.act?.id && loaded?.v === ev.act?.current;
    const mismatch = ev.act && !on ? `<p class="note" data-today-mismatch>The exercises below use Army ${esc(k.toUpperCase())} in setup (${esc(c.setup?.["f" + k] || "no faction")}), not ${esc(ev.act.name)} v${ev.act.current}. <button type="button" class="lnk" data-today-load="${esc(k)}">Load ${esc(ev.act.name)} as Army ${esc(k.toUpperCase())}</button></p>` : "";
    return `<div class="pip-card pip-today-main"><h3>Today's session${ev.act ? " · " + esc(ev.act.name) : ""}</h3>${mismatch}${session}
      <div class="tools" role="group" aria-label="Session length">${LENGTHS.map(([m, n]) => `<button type="button" class="${m === length ? "go sm" : "lnk"}" data-today-length="${m}" aria-pressed="${m === length}">${m} min · ${n} decision${n > 1 ? "s" : ""}</button>`).join("")}</div>
      ${recs.length ? `<ol class="plan">${recs.map((r, i) => {
        const q = items[r.index];
        return `<li><b>${esc(q.skill)} · ${esc(q.title)}</b>${q.variant ? " · changed fact" : ""}<div class="src">${esc(r.reason)}</div>
          <button type="button" class="${i ? "lnk" : "go sm"}" data-today-start="${esc(q.id)}"${!i && recs.length>1 ? " data-session-start" : ""}>${i ? "Start this one" : recs.length>1 ? "Start session" : "Start"}</button></li>`;
      }).join("")}</ol>` : `<p class="note">Load the mission and tactic tools before practising.</p>`}
      ${revisitHTML(c, items)}
      ${replayOpen ? `<p><button type="button" class="lnk" data-today-replay>Guided replay · a recorded position for ${esc(top.skill)}</button></p>` : ""}
      ${evidenceHTML(ev)}
      <p class="src">Each reason comes from your own record. Skipping one does not clear it.</p></div>`;
  }

  const outcomes = [["", "Unrated"], ["used", "Used"], ["missed", "Missed"], ["no-chance", "No chance"]];
  const status = '<div data-today-status role="status" tabindex="-1"></div>';

  // M5: what a game is played with, read from the game's own record (WHRecord.matchup).
  function matchupLine(S, g, withPicker) {
    const mu = S.matchup?.(g.id);
    if (!mu) return "";
    const pbs = S.playbooks(g.game), pb = mu.playbook;
    const army = mu.army ? esc(mu.army.name || mu.army.faction) + (mu.army.v ? " v" + mu.army.v : "") : "";
    const notes = mu.notes.filter(n => !(withPicker && /^No playbook/.test(n)));
    return `<div class="pip-matchup" data-today-matchup="${esc(g.id)}"><p>${army ? "<b>Army</b> · " + army + " · " : ""}<b>Plan</b> · ${mu.plan?.kept ? esc(mu.plan.kept.plan) : pb ? esc(pb.plan) : "none linked"}</p>
      ${mu.opponentVersion ? `<details><summary>Opponent · ${esc(mu.opponentVersion.name)} v${mu.opponentVersion.v} · ${esc(mu.opponentVersion.faction)} ${esc(mu.opponentVersion.detachments)}</summary><pre>${esc(mu.opponentVersion.text)}</pre></details>` : ""}
      ${withPicker && pbs.length ? `<label>Playbook for this game<select data-today-pb="${esc(g.id)}">${opt("", "No playbook")}${pbs.map(b => opt(b.id, "vs " + b.opponent + (b.mission ? " · " + b.mission : ""), g.playbookId || "")).join("")}</select></label>` : ""}
      ${notes.map(n => `<p class="src">${esc(n)}</p>`).join("")}</div>`;
  }
  function nextCard(c, practice = false) {
    const S = R(), game = c.game, next = S.record().profile.nextGame?.[game];
    const today = S.today();
    const opponent = c.setup?.["f" + c.opp];
    const suggested = opponent && opponent !== S.active(game)?.faction ? opponent : "";
    const g = next?.gameId && S.games(game).find(x => x.id === next.gameId && x.date >= today &&
      !x.result && !x.goalMet && !x.bookmarks?.length && !x.tableLesson?.outcome && !x.tableLesson?.note);
    return `<div class="pip-card"><h3>Next game</h3>
      ${g ? `<p><b>${esc(g.date)}</b>${g.opponent ? " · into " + esc(g.opponent) : ""}${g.mission ? " · " + esc(g.mission) : ""}</p><p>Goal · ${esc(g.goal || "none set")}</p>${matchupLine(S, g, true)}
        ${practice && root.WHMatchupPractice ? `<div class="tools"><button type="button" class="go sm" data-today-mp="${esc(g.id)}">Practice this matchup</button></div>` : ""}
        ${root.WHMatchupPractice?.summaryText(root.WHMatchupPractice.summary(S, g.id)) ? `<p class="src">${esc(root.WHMatchupPractice.summaryText(root.WHMatchupPractice.summary(S, g.id)))}</p>` : ""}
        ${g.tableLesson ? `<p class="pip-table-lesson"><b>At the table</b> · ${esc(g.tableLesson.text)}</p>` : ""}` : ""}
      <form data-today-game="${esc(g?.id)}">
        <div class="pip-table-lesson" data-today-cues></div>
        ${g ? '<details><summary>Plan another game</summary>' : ""}
        <div class="pip-fields">
          <label>Date<input type="date" name="date" value="${esc(g?.date || today)}"></label>
          <label>Opponent army<input name="opponent" maxlength="80" value="${esc(g?.opponent || suggested)}"></label>
          <label>Mission<input name="mission" maxlength="80" value="${esc(g?.mission || "")}"></label>
          ${S.playbooks(game).length ? `<label>Playbook<select name="playbookId">${opt("", "No playbook")}${S.playbooks(game).map(b => opt(b.id, "vs " + b.opponent + (b.mission ? " · " + b.mission : ""), "")).join("")}</select></label>` : ""}
          <label>One goal for the table<select name="goal">${opt("", "Choose a goal…", g?.goal || "")}${GOALS.map(x => opt(x, x, g?.goal || "")).join("")}</select></label>
          <label>Or write your own<input name="custom" maxlength="200" placeholder="One habit to practise"></label>
          <div class="tools"><button type="submit" class="go sm">${g ? "Save another game" : "Save next game"}</button></div>
        </div>${g ? "</details>" : ""}${status}
      </form></div>`;
  }

  // A pin suggests a cue. Attaching one takes an explicit action.
  function lessonPicker(form, game, redraw) {
    const S = R(), box = form.querySelector("[data-today-cues]"), planned = form.dataset.todayGame;
    const active = S.active(game), pin = S.pinnedLesson(game);
    const choices = S.attempts(game).reverse().filter(a => a.dispute?.status !== "open" && (a.replay?.revealed ||
      (a.course && root.WHGameCourse?.source(a) &&
        (!active || root.WHGameCourse.identify(game,active.faction) === root.WHGameCourse.identify(game,a.course.faction)))) && a.lesson &&
      (!a.army?.id || !active || active.id === a.army.id));
    if (!choices.length && !pin) { box.replaceChildren(); return; }
    const faction = a => a?.course?.faction || a?.replay?.faction;
    const label = a => [faction(a), a.lesson].filter(Boolean).join(" · ");
    box.innerHTML = `${choices.length ? `<label>${choices.some(a => a.course) ? "Practice" : "Replay"} cue · ${sys(game)}<select name="lessonId">${opt("", "No cue for this game")}
      ${choices.map(a => opt(a.attemptId, label(a), pin?.attemptId)).join("")}</select></label>` : ""}
      <div data-today-preview aria-live="polite"></div><div class="tools" data-today-actions></div>`;
    const select = form.elements.lessonId;
    const message = form.querySelector("[data-today-status]");
    function preview() {
      const a = choices.find(x => x.attemptId === select?.value);
      const pinned = pin && pin.attemptId === a?.attemptId;
      const waiting = pin && !choices.some(x => x.attemptId === pin.attemptId);
      const reason = pin?.dispute?.status === "open" ? "The pinned cue has an open challenge." :
        pin?.army?.id && active && active.id !== pin.army.id ? "A cue is pinned for a different saved army." :
        "The pinned cue is unavailable for this plan.";
      const opponent = form.elements.opponent;
      if (!planned && opponent.value === opponent.defaultValue && opponent.value === faction(a))
        opponent.value = "";
      box.querySelector("[data-today-preview]").innerHTML = `${a ? `<p>${esc(a.lesson)}</p>
        <p class="src">${pinned ? "Pinned · " : ""}${a.retry ? "Retry" : ["viewed","familiar"].includes(a.seen) ? "Previously seen" : "First attempt"}${faction(a) ? " · " + esc(faction(a)) : ""}</p>` : ""}
        ${waiting ? '<p class="src">'+reason+'</p>' : ""}`;
      box.querySelector("[data-today-actions]").innerHTML = `
        ${a && planned && S.canLinkLesson(planned, a.attemptId) ? '<button type="button" class="go sm" data-today-link>Add cue to planned game</button>' : ""}
        ${a && !pinned ? `<button type="button" class="lnk" data-today-pin>${pin ? "Replace pin" : "Pin for later"}</button>` : ""}
        ${pin ? '<button type="button" class="lnk" data-today-unpin>Unpin</button>' : ""}`;
    }
    if (select) select.onchange = () => { message.textContent = ""; preview(); };
    preview();
    box.onclick = e => {
      const b = e.target.closest("button");
      if (!b || !box.contains(b)) return;
      if (b.hasAttribute("data-today-link")) {
        if (S.linkLesson(planned, select.value)) { redraw("Cue added to your planned game."); return; }
      } else if (S.pinLesson(game, b.hasAttribute("data-today-unpin") ? null : select.value)) {
        lessonPicker(form, game, redraw);
        message.textContent = S.savedLabel();
        form.elements.lessonId?.focus();
        return;
      }
      message.textContent = "This cue or game has changed. Reopen your plan to check it.";
    };
  }

  function lessonReview(g, today, attempts) {
    const l = g.tableLesson;
    if (!l) return "";
    const a = attempts.get(l.attemptId);
    const catalog = b => esc([b?.edition, b?.date, b?.sha].filter(Boolean).join(" · ") || "unknown");
    const changed = a?.bundle?.sha && g.bundle?.sha && a.bundle.sha !== g.bundle.sha;
    return `<div class="pip-table-lesson" data-today-lesson="${esc(l.attemptId)}" data-updated="${esc(l.updated)}">
      <p><b>${a?.course ? "Army practice cue" : "Replay cue"}</b> · ${esc(l.text)}</p>
      ${a?.bundle || g.bundle ? `<details class="src"><summary>Rules in Pip${changed ? " · different exports" : ""}</summary>
        ${a?.course ? "Army practice" : "Replay practice"} · ${catalog(a?.bundle)}<br>Game plan · ${catalog(g.bundle)}<br>Check which rules were used at the table.</details>` : ""}
      ${g.date > today ? `<p class="src">Review this cue from ${esc(g.date)}.</p>` :
        `<div class="pip-fields"><label>Did you use this cue?<select name="lessonOutcome">${outcomes.map(([v, name]) => opt(v, name, l.outcome)).join("")}</select></label>
        <label>What happened? (optional)<textarea name="lessonNote" rows="2" maxlength="240" placeholder="One moment from the game">${esc(l.note)}</textarea></label></div>`}
    </div>`;
  }

  function lessonSummary(games, today) {
    const linked = games.filter(g => g.tableLesson);
    if (!linked.length) return "";
    const past = linked.filter(g => g.date <= today);
    const count = outcome => past.filter(g => g.tableLesson.outcome === outcome).length;
    const counts = outcomes.map(([v, name]) => name + " " + count(v));
    if (linked.length > past.length) counts.push("Upcoming " + (linked.length - past.length));
    const use = root.WHGameCourse?.opportunityText?.(count("used"),count("missed"));
    if (use) counts.push(use);
    return `<p data-today-lessons><b>${linked.some(g => g.tableLesson.ref?.course) ? "Practice" : "Replay"} cues · self-reported</b><br>${counts.join(" · ")}<span class="src">These reports track what you noticed. They do not grade your play.</span></p>`;
  }

  // Where you lose points: averages over your own score sheets (score_sheet.js).
  const V = () => root.WHScoreView || (node && require("./score_view.js"));
  const lossFilter = {}; // per system, until the page closes
  const lossHTML = (S, game, items) => "<h3>Where you lose points</h3>" + V().html(S, game, lossFilter[game], items, new Set(S.attempts(game).map(a => a.id)));
  function lossCard(c, items = []) {
    return root.WHScoreSheet && V() ? `<div class="pip-card" data-today-loss>${lossHTML(R(), c.game, items)}</div>` : "";
  }
  function bindLoss(el, game, items) {
    const card = el.querySelector("[data-today-loss]"), S = R();
    if (!card) return;
    const draw = sel => { card.innerHTML = lossHTML(S, game, items); if (sel) card.querySelector(sel)?.focus({preventScroll: true}); };
    card.redraw = () => draw();
    card.onchange = e => {
      const k = e.target.dataset.lossFilter; if (!k) return;
      e.stopPropagation();
      lossFilter[game] = {...(lossFilter[game] || V().blank()), [k]: k === "finished" ? e.target.checked : e.target.value};
      draw(`[data-loss-filter="${k}"]`);
    };
    card.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.lossClear !== undefined) { e.stopPropagation(); lossFilter[game] = V().blank(); draw("[data-loss-filter]"); }
      else if (b.dataset.lossOpen) {
        e.stopPropagation();
        const ui = reviewing[game] ||= {query: "", open: "", all: false, message: ""};
        ui.open = b.dataset.lossOpen; ui.mark = b.dataset.lossMark || "game";
        if (el.reviewRedraw) el.reviewRedraw(); else root.location.hash = "#review";
      }
    });
  }
  // One bookmark, with its details to fill in or correct after play. Saving keeps the same bookmark and follow-up.
  function markHTML(g, b, game, skills) {
    const list = [...new Set([b.skill, ...skills])];
    return `<li data-mark="${b.at}" tabindex="-1">Round ${esc(b.round || "?")} · ${esc(b.phase)}${b.score ? " · " + esc(b.score) : ""} · ${esc(b.did)} <span class="src">${esc(b.skill)}</span>
      <details><summary>${b.quick ? "Add what you decided" : "Edit this bookmark"}</summary><form data-today-markfix="${esc(g.id)}" data-at="${b.at}" class="pip-fields">
        <label>Round<input name="round" inputmode="numeric" maxlength="2" value="${esc(b.round)}"></label>
        <label>Phase<select name="phase">${[...new Set([b.phase, ...PHASES[game]])].map(p => opt(p, p, b.phase)).join("")}</select></label>
        <label>Score then<input name="score" maxlength="40" value="${esc(b.score || "")}" placeholder="e.g. 32–28"></label>
        <label>What I did<input name="did" maxlength="400" required value="${esc(b.quick ? "" : b.did)}"></label>
        <label>What I considered instead<input name="alternative" maxlength="400" value="${esc(b.alternative || "")}"></label>
        <label>What I knew<input name="known" maxlength="400" value="${esc(b.known || "")}"></label>
        <label>What I didn't know<input name="unknown" maxlength="400" value="${esc(b.unknown || "")}"></label>
        <label>Skill to practise<select name="skill">${list.map(s => opt(s, s, b.skill)).join("")}</select></label>
        <div class="tools"><button type="submit" class="go sm">Save this bookmark</button></div></form></details></li>`;
  }
  // One game's review: result, score by round, bookmarks and the postgame lesson. Today and Review both use it.
  function gameReview(S, g, game, skills, today, attempts, open) {
    const past = g.date <= today;
    return `<details${open ? " open" : ""}><summary>${esc(g.date)}${g.opponent ? " · into " + esc(g.opponent) : ""}${g.result ? " · " + esc(g.result) : ""}</summary>
        ${matchupLine(S, g, false)}
        <form data-today-result="${esc(g.id)}" class="pip-fields">
          ${past ? `<label>Result<select name="result">${[["", "Not recorded"], ["win", "Win"], ["loss", "Loss"], ["draw", "Draw"]].map(([v, l]) => opt(v, l, g.result || "")).join("")}</select></label>
          <label>Goal kept?${g.goal ? ` <span class="src">${esc(g.goal)}</span>` : ""}<select name="goalMet">${[["", "Not rated"], ["yes", "Yes"], ["partly", "Partly"], ["no", "No"], ["unsure", "Not sure"]].map(([v, l]) => opt(v, l, g.goalMet || "")).join("")}</select></label>` : `<p class="src" style="grid-column:1/-1">Planned for ${esc(g.date)}. Its result, score and bookmarks open on that day.</p>`}
          ${lessonReview(g, today, attempts)}
          <div class="tools"><button type="submit" class="${g.tableLesson ? "go sm" : "lnk"}">Save result</button>
            ${g.tableLesson && (g.tableLesson.ref?.course ? root.WHGameCourseView : root.retryTableLesson) ? `<button type="button" class="lnk" data-today-retry="${esc(g.tableLesson.attemptId)}">Retry this decision</button>${g.tableLesson.ref?.course ? "" : ` <button type="button" class="lnk" data-today-retry="${esc(g.tableLesson.attemptId)}" data-study>Study this replay</button>`}` : ""}
          </div>${status}</form>
        ${root.WHScoreSheet && past ? `<details data-today-sheet="${esc(g.id)}"><summary>Score by round${g.sheet ? (t => t.recorded ? ` · ${t.me}–${t.opp}` : "")(root.WHScoreSheet.totals(g.sheet)) : ""}</summary>${root.WHScoreSheet.tableHtml(g.sheet, game)}</details>` : ""}
        ${skills.length && past ? `<details${g.bookmarks?.length ? "" : " open"}><summary>Bookmark a decision</summary><form data-today-mark="${esc(g.id)}" class="pip-fields">
          <p class="src" style="grid-column:1/-1">Bookmark one hard decision. Write what you knew at the time, not what happened after.</p>
          <label>Round<input name="round" inputmode="numeric" maxlength="2"></label>
          <label>Phase<select name="phase">${PHASES[game].map(p => opt(p, p, "")).join("")}</select></label>
          <label>Score then<input name="score" maxlength="40" placeholder="e.g. 32–28"></label>
          <label>What I did<input name="did" maxlength="400" required></label>
          <label>What I considered instead<input name="alternative" maxlength="400"></label>
          <label>What I knew<input name="known" maxlength="400"></label>
          <label>What I didn't know<input name="unknown" maxlength="400"></label>
          <label>Skill to practise<select name="skill">${skills.map(s => opt(s, s, "")).join("")}</select></label>
          <div class="tools"><button type="submit" class="go sm">Bookmark and add a follow-up</button></div></form></details>` : ""}
        ${g.bookmarks?.length ? `<ul class="plan">${g.bookmarks.map(b => markHTML(g, b, game, skills)).join("")}</ul>` : ""}
        ${past && root.WHPostgame ? `<div data-postgame="${esc(g.id)}"></div>` : ""}
      </details>`;
  }
  function reviewCard(c, items) {
    const S = R(), game = c.game, today = S.today(), games = S.games(game);
    const skills = [...new Set(items.filter(q => !q.focus).map(q => q.skill))];
    if (!games.length) return `<div class="pip-card"><h3>After a game</h3><p class="note">Save a game above, or <a href="#review">log one you have already played</a>. Afterwards, review your goal and any replay cue you chose.</p></div>`;
    const open = skills.length ? S.assignments(game).filter(a => !a.done) : [];
    const attempts = new Map(S.attempts(game).map(a => [a.attemptId, a]));
    const review = g => gameReview(S, g, game, skills, today, attempts, g === games[0]);
    const older = games.slice(3).filter(g => g.tableLesson);
    return `<div class="pip-card"><h3>After a game</h3>
      <p><a href="#review">All ${games.length} games, search and log a past game</a></p>
      ${lessonSummary(games, today)}
      ${games.slice(0, 3).map(review).join("")}
      ${older.length ? `<details><summary>Earlier games with cues · ${older.length}</summary>${older.map(review).join("")}</details>` : ""}
      ${skills.length ? `<p class="src">${open.length} follow-up${open.length === 1 ? "" : "s"} waiting. A follow-up closes when you next answer a decision of that skill.</p>` : ""}</div>`;
  }

  // Rules changes (phase 2 R4): compare the focus army's units with the export
  // you last acknowledged. Needs the page's rules loader; fills in asynchronously.
  async function rulesCard(host, c) {
    const RW = root.WHRulesWatch, act = R().active(c.game);
    const loader = typeof root.rulesFor === "function" ? root.rulesFor : null;
    const current = typeof GAME !== "undefined" ? GAME : root.GAME;
    const idx = typeof IDX !== "undefined" ? IDX : root.IDX;
    if (!host || !RW || !act || !loader || current !== c.game || !idx?.[c.game]) return;
    let data;
    try { data = await loader(act.faction); } catch (_) { data = null; }
    if (!data?.units || !host.isConnected) return;
    const date = String(idx[c.game].last_update || "");
    const ids = c.game === "aos" && act.faction === "Orruk Warclans" ? ["IJ", "KB"] : null;
    const sha = (idx[c.game].factions || []).filter(f => ids ? ids.includes(f.id) : f.faction === act.faction).map(f => f.sha256).join("+") || date;
    const texts = R().armies(c.game).filter(a => a.faction === act.faction).flatMap(a => a.versions.map(v => v.text || ""));
    const names = RW.namesIn(texts, {...data, game:c.game}), old = R().rulesSeen(c.game, act.faction);
    const snap = RW.snapshot(data, names, sha, date);
    const olderCount = RW.older([...R().playbooks(c.game), ...R().attempts(c.game)], date);
    const tail = olderCount ? `<p class="src">${olderCount} saved answer${olderCount === 1 ? "" : "s"} or playbook${olderCount === 1 ? "" : "s"} used an older rules export and keep that date.</p>` : "";
    if (!old) {
      R().setRulesSeen(c.game, act.faction, snap);
      host.innerHTML = `<div class="pip-card" data-rules-watch="baseline"><h3>Rules changes · ${esc(act.faction)}</h3><p class="src">Baseline recorded for ${names.length} unit${names.length === 1 ? "" : "s"} with rules data ${esc(date)}. Changes are listed after the next rules export.</p>${tail}</div>`;
      return;
    }
    if (old.sha === sha) {
      if (!old.stats || names.some(n => !(n in old.units))) R().setRulesSeen(c.game, act.faction, {...snap, units: {...old.units, ...snap.units},stats:{...old.stats,...snap.stats}});
      host.innerHTML = tail ? `<div class="pip-card" data-rules-watch="same"><h3>Rules changes · ${esc(act.faction)}</h3><p class="src">No change since rules data ${esc(old.date || date)}.</p>${tail}</div>` : "";
      return;
    }
    const d = RW.diff(old, data, Object.keys(old.units));
    const units = [...d.changed, ...d.removed];
    const notes = Object.fromEntries(Object.entries(R().record().notes || {}).filter(([k]) => k.startsWith(c.game + "|" + act.faction.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim() + "|")));
    const hits = RW.affected(units, {data,armies: R().armies(c.game).filter(a => a.faction === act.faction), playbooks: R().playbooks(c.game), experiments: R().experiments(c.game), notes});
    host.innerHTML = `<div class="pip-card" data-rules-watch="changed"><h3>Rules changes · ${esc(act.faction)}</h3>
      <p>New rules data ${esc(date)} (last acknowledged ${esc(old.date || "unknown")}). ${units.length ? `${d.changed.length} of your units changed${d.removed.length ? `, ${d.removed.length} no longer in the export` : ""}.` : "None of your units changed."}</p>
      ${units.length ? `<p>${d.changed.map(esc).join(", ")}${d.removed.length ? ` · removed: ${d.removed.map(esc).join(", ")}` : ""}</p>` : ""}
      ${(d.details || []).map(x => `<p>${esc(x.name)} · ${esc(x.field)} · ${esc(x.from ?? "—")} → ${esc(x.to ?? "—")}</p>`).join("")}
      ${hits.length ? `<p><b>Check these</b></p><ul>${hits.map(h => `<li>${esc(h.kind)} · ${h.id ? `<button type="button" class="lnk" data-today-loadv="${esc(h.v)}" data-watch-army="${esc(h.id)}">${esc(h.label)}</button>` : esc(h.label)} <span class="src">${h.units.map(esc).join(", ")}</span></li>`).join("")}</ul>` : ""}
      <p class="src">A change means the datasheet text, points or profile differs; open the unit to see what. Nothing here was rewritten.</p>${tail}
      <div class="tools"><button type="button" class="lnk" data-rules-ack>Mark as checked</button></div></div>`;
    host.querySelector("[data-rules-ack]").onclick = () => { R().setRulesSeen(c.game, act.faction, snap); host.innerHTML = `<p class="src">Marked as checked for rules data ${esc(date)}.</p>`; };
  }
  function progressCard(c) {
    const p = R().progress(c.game), unknown = p.skills.some(s => s.unknownN);
    const rows = p.skills.map(s => `<tr><th scope="row">${esc(s.skill)}</th><td>${pct(s.newOk, s.newN)}</td><td>${pct(s.famOk, s.famN)}</td><td>${s.retries}</td><td>${s.confidentMiss}</td>${unknown ? `<td>${pct(s.unknownOk, s.unknownN)}</td>` : ""}${p.legacy ? `<td>${pct(s.legacyOk, s.legacyN)}</td>` : ""}</tr>`).join("");
    const retention = root.WHRetention ? root.WHRetention.html(R().attempts(c.game)) : "";
    return `<div class="pip-card"><h3>My progress · ${sys(c.game)}</h3>
      ${rows ? `<div style="overflow-x:auto"><table class="pip-table" data-today-progress><thead><tr><th>Skill</th><th>New type met</th><th>Seen type met</th><th>Retries</th><th>Confident misses</th>${unknown ? "<th>Not known if new</th>" : ""}${p.legacy ? "<th>Older practice met</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="note">No decisions recorded yet for ${sys(c.game)}.</p>`}
      <p class="src">Counts only, not a rating. “New position type” counts first answers on a type you had not seen. Older practice from before this record cannot show whether a type was new. Confident misses are wrong answers given at 75% confidence or more.${p.disputed ? " " + p.disputed + " challenged answer" + (p.disputed === 1 ? " is" : "s are") + " left out until withdrawn." : ""}</p>
      <p>Games ${p.games} · goals set ${p.goals} · goals you rated kept ${pct(p.goalsMet, p.goalsRated)} · bookmarks ${p.bookmarks} · follow-ups done ${pct(p.followUpsDone, p.followUps)}</p>
      <p class="src">Goal ratings are your own view after the game. They show what you noticed, not proof that a skill carried over.</p>${retention}</div>`;
  }

  function courseCard(c, items) {
    const K = root.WHCurriculum || (node && require("./curriculum.js"));
    if (!K) return "";
    const S = R(), game = c.game, attempts = S.attempts(game), current = S.lib?.bundle?.(game) || null;
    const mods = K.course(game, attempts, S.assignments(game), current);
    const quick = K.quickCheck(game, items, attempts);
    const tally = K.quickTally(quick);
    const chip = r => ({right: "Right", missed: "Missed · start here", open: "Not tried", unavailable: "Not available for this list"})[r];
    const title = id => mods.find(m => m.id === id)?.title || "";
    const tool = m => m.tool[1].startsWith("#") ? `<a href="${esc(m.tool[1])}">${esc(m.tool[0])}</a>` : `<button type="button" class="lnk" data-today-open="${esc(m.tool[1])}">${esc(m.tool[0])}</button>`;
    return `<div class="pip-card"><h3>My course · ${sys(game)}</h3>
      <details${tally.answered ? "" : " open"}><summary>Quick check · ${tally.answered} of ${tally.available} answered${tally.unavailable ? ` · ${tally.unavailable} unavailable for these lists` : ""}</summary>
        <p class="src">One short decision per module. Skip any of them. A miss points to where to start. One answer is not a skill level.</p>
        <ol class="plan">${quick.map(x => `<li>${esc(x.module.title)} · <span class="${x.result === "missed" ? "miss" : "src"}">${esc(chip(x.result))}</span>
          ${x.result === "open" ? ` <button type="button" class="lnk" data-today-start="${esc(items[x.index].id)}">Start</button>` : ""}${x.result === "unavailable" ? ` <span class="src">${esc(tally.locked.find(l => l.title === x.module.title)?.how || "")}</span>` : ""}</li>`).join("")}</ol>
        ${tally.unavailable ? '<p class="src">Unavailable modules are left out of the count. Earlier answers to them are kept.</p>' : ""}</details>
      <ol class="plan pip-course">${mods.map(m => {
        const e = m.evidence, i = K.pickFor(m, items, q => S.seen(q));
        return `<li><details><summary><b>${esc(m.title)}</b> · <span class="gtag">${esc(e.label)}</span>${e.changed ? ' <span class="miss">Rules changed since your last answer</span>' : ""}</summary>
          <div class="src">${esc(m.competency.name)}${m.pre ? " · after " + esc(title(m.pre)) : ""} · ${m.skills.length ? e.attempts + " answers · right first time on " + e.types + " position type" + (e.types === 1 ? "" : "s") + " over " + e.dates + " day" + (e.dates === 1 ? "" : "s") : "Practised through list comparisons, not drills"}</div>
          <div>${esc(m.objective)}</div><div class="src">At the table · ${esc(m.cue)}</div>
          <div class="tools">${i >= 0 ? `<button type="button" class="lnk" data-today-start="${esc(items[i].id)}">Practise</button>` : ""}${tool(m)}</div></details></li>`;
      }).join("")}</ol>
      <p class="src">“Independent” needs right answers on three position types that were new to you, over two days, with your latest answer right. “Supported at the table” also needs a game follow-up answered right. These are counts, not a rating.</p>
      <p><button type="button" class="lnk" data-today-open="learn">Open my army book</button></p></div>`;
  }
  function glossaryCard() {
    const K = root.WHCurriculum || (node && require("./curriculum.js"));
    if (!K) return "";
    return `<details class="pip-card"><summary>Glossary</summary><dl class="pip-gloss">${K.GLOSSARY.map(([t, d]) => `<dt>${esc(t)}</dt><dd>${esc(d)}</dd>`).join("")}</dl></details>`;
  }
  // M2: when a backup file was last exported, and the copies kept on this device.
  function copiesHTML() {
    const S = R(), last = S.record().profile.lastExport, snaps = S.snapshots?.() || [];
    const days = Number.isFinite(last) ? Math.floor((Date.now() - last) / 864e5) : null;
    return `<p data-today-lastexport>${days == null ? "No backup file exported from this record yet." : "Last backup file exported " + esc(dateOf(last)) + (days ? " (" + days + " day" + (days === 1 ? "" : "s") + " ago)" : " (today)") + "."}${days == null || days >= 14 ? " Export one and keep it off this device." : ""}</p>
      <details data-today-copies><summary>Copies on this device · ${snaps.length}</summary>
        ${snaps.length ? `<ul class="plan">${snaps.slice().reverse().map(x => `<li>${esc(new Date(x.at).toISOString().slice(0, 16).replace("T", " "))} UTC · ${esc(x.reason)} · ${x.attempts} answers, ${x.armies} armies, ${x.games} games <button type="button" class="lnk" data-today-restore="${x.at}">Restore</button></li>`).join("")}</ul>` : '<p class="src">None yet.</p>'}
        <p class="src">Pip keeps up to five copies of your record on this device: one a day, and one before every import or erase. Restoring merges a copy back in; nothing you added since is removed. Copies are not a backup file: clearing this browser removes them.</p>
        <div class="tools"><button type="button" class="lnk" data-today-snap>Keep a copy now</button>${snaps.length ? '<button type="button" class="lnk" data-today-snapclear>Delete the copies</button>' : ""}</div></details>`;
  }
  function backupCard() {
    const st = R().status();
    return `<div class="pip-card"><h3>Backup</h3>
      <p><span data-today-sync>${esc(R().savedLabel())}</span>${st.migrated?.count ? ` · ${st.migrated.count} older practice attempts brought in` : ""}</p>
      <p class="src">Inside Claude, your record is kept in your private storage for this page and follows you between phone and desktop. A backup file also restores it in the local copy. It also carries this device's replays, map revisions, saved attackers and reminder settings; an entry that differs from this device is reported and kept as it is here.</p>
      ${copiesHTML()}
      <div class="tools"><button type="button" class="go sm" data-today-export>Export backup</button>
        <label class="lnk" style="cursor:pointer">Import backup (select all parts)<input type="file" accept="application/json,.json" data-today-import multiple hidden></label>
        <button type="button" class="lnk" data-today-erase>Erase all coaching records</button></div>
      <div data-today-msg role="status" class="src"></div></div>`;
  }

  async function exportBackup(el) {
    const FB = root.WHFullBackup, msg = el.querySelector("[data-today-msg]");
    try {
      const release = typeof RELEASE !== "undefined" ? RELEASE : root.RELEASE;
      const text = FB.build(R().exportText(), root.localStorage, release);
      const check = FB.plan(text, root.localStorage);
      if (!check.ok) throw Error(check.error);
      msg.textContent = await FB.download(text, "pip-backup-" + new Date().toISOString().slice(0,10) + ".json");
      R().markExported?.();
    } catch (e) { msg.textContent = "Export incomplete. " + e.message + " Retry with Export backup."; }
  }
  async function previewBackup(el, files, redraw) {
    const FB = root.WHFullBackup, msg = el.querySelector("[data-today-msg]");
    msg.textContent = "Checking backup…";
    try {
      if (files.some(f => f.size > FB.MAX_BYTES)) throw Error("Each backup part must be at most 8 MB.");
      const text = FB.combine(await Promise.all(files.map(f=>f.text())));
      const p = FB.plan(text,root.localStorage);
      if (!p.ok) { msg.textContent=p.error; return; }
      msg.innerHTML = `<h4>Review restore</h4><p>Merge the coaching record and ${p.writes.length} new device entries. Keep ${p.conflicts.length} different entries here. ${esc(p.conflicts.join(", "))}</p>
        ${p.lists.map(({status,item,other},i) => `<details><summary>${esc(item.title || item.army)} · ${esc(item.game)} · ${status}</summary>
          ${status === "conflict" ? `<b>Here</b><pre>${esc(other.text)}</pre><label><input type="checkbox" data-keep-list="${i}"> Keep both versions</label>` : ""}
          <b>Incoming</b><pre>${esc(item.text)}</pre></details>`).join("")}
        <p>Shared lists stay as they are. New lists will be added. Open a conflict to keep both.</p>
        <button type="button" class="go sm" data-merge-backup>Merge backup</button>
        <button type="button" class="lnk" data-cancel-backup>Cancel</button>`;
      msg.querySelector("[data-cancel-backup]").onclick = () => { msg.textContent = "Cancelled. Nothing was changed."; };
      msg.querySelector("[data-merge-backup]").onclick = () => {
        const keep = [...msg.querySelectorAll("[data-keep-list]:checked")].map(x=>+x.dataset.keepList);
        const r = FB.apply(p,root.localStorage,t=>R().importText(t),keep);
        redraw(); el.querySelector("[data-today-msg]").textContent = FB.message(r);
      };
    } catch (e) { msg.textContent = "Could not import. " + e.message + " Nothing was changed."; }
  }

  function mountPostgame(el, game, items) {
    if (!root.WHPostgame) return;
    const seen = new Set(R().attempts(game).map(a => a.id)), games = R().games(game);
    for (const host of el.querySelectorAll("[data-postgame]")) {
      const g = games.find(x => x.id === host.dataset.postgame);
      if (g) root.WHPostgame.mount(host, g, items, seen);
    }
  }
  // Review (review_space.js): log a past game, find and correct any game, unfinished reviews and score trends.
  const reviewing = {};
  function renderReview(el, c, h = {}) {
    const V = root.WHReviewSpace || (node && require("./review_space.js")), S = R(), game = c.game;
    if (!el) return;
    if (!S || c.benchmark) { el.innerHTML = `<p class="${S ? "src" : "note"}">${S ? "Practice and personal history are off in benchmark mode." : "The coaching record did not load."}</p>`; return; }
    const ui = reviewing[game] ||= {query: "", open: "", all: false, message: ""};
    if (h.gameId) {
      ui.open = S.games(game).some(g=>g.id===h.gameId) ? h.gameId : "";
      ui.query = ""; ui.all = true;
      if (!ui.open) ui.message = "That game is no longer saved. Choose another game.";
      h.gameId = null;
    }
    const items = P()?.cases(c) || [], skills = [...new Set(items.filter(q => !q.focus).map(q => q.skill))];
    const attempts = new Map(S.attempts(game).map(a => [a.attemptId, a]));
    el.innerHTML = V.html(S, game, ui, {loss: lossCard(c, items), review: g => gameReview(S, g, game, skills, S.today(), attempts, true)});
    ui.message = "";
    mountPostgame(el, game, items);
    const redraw = focus => { renderReview(el, c, h); if (focus) el.querySelector(focus)?.focus({preventScroll: focus !== "[data-review-game] h3"}); };
    bindTable(el, game, () => redraw());
    bindLoss(el, game, items);
    el.reviewRedraw = () => redraw();
    if (ui.mark) { const at = ui.mark; ui.mark = ""; const m = el.querySelector(`[data-mark="${at}"]`) || el.querySelector("[data-review-game] h3"); m?.scrollIntoView?.({block: "center"}); m?.focus({preventScroll: true}); }
    const list = () => { el.querySelector("[data-review-list]").innerHTML = V.listHTML(V.search(V.rows(S, game), ui.query), ui.open, ui.all); };
    el.oninput = e => { if (e.target.dataset.reviewSearch !== undefined) { ui.query = e.target.value; ui.all = false; list(); } };
    el.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.reviewOpen) { ui.open = b.dataset.reviewOpen; ui.scroll = root.scrollY; redraw("[data-review-game] h3"); }
      else if (b.dataset.reviewClose !== undefined) { const was = ui.open; ui.open = ""; redraw(); (el.querySelector(`[data-review-open="${was}"]`) || el.querySelector("[data-review-search]"))?.focus({preventScroll: true}); if (Number.isFinite(ui.scroll)) root.scrollTo?.(0, ui.scroll); }
      else if (b.dataset.reviewAlltodo !== undefined) { ui.allTodo = true; redraw(); el.querySelectorAll("[data-review-todo] [data-review-open]")[V.PAGE]?.focus({preventScroll: true}); }
      else if (b.dataset.reviewAll !== undefined) { ui.all = true; list(); }
      else if (b.dataset.todayStart) h.start?.(b.dataset.todayStart);
    };
    const shared = el.onsubmit;
    el.onsubmit = e => {
      const f = e.target, fix = f.dataset.reviewFix;
      if (f.dataset.reviewNew === undefined && !fix) return shared(e);
      e.preventDefault();
      const v = k => f.elements.namedItem(k)?.value || "", old = fix && S.games(game).find(g => g.id === fix);
      const say = text => { const m = el.querySelector("[data-review-msg]"); m.textContent = text; m.focus({preventScroll: false}); };
      if (!/^\d{4}-\d\d-\d\d$/.test(v("date"))) return say("Choose the date the game was played. Nothing was saved.");
      if (!fix && v("date") > S.today()) return say("That date has not come yet. Plan it as your next game in Today. Nothing was saved.");
      const army = V.army(v("army")), row = {game, date: v("date"), opponent: v("opponent"), mission: v("mission"), result: v("result"), army};
      if (row.date > S.today() && row.result) return say("A game dated " + row.date + " has not been played yet, so it can't have a result. Nothing was saved.");
      const g = S.saveGame(fix ? {...old, ...row, fixArmy: true} : row);
      if (!g) return say(row.date > S.today() ? "This game already has a result, score or bookmark, so it can't move to a day that has not come. Nothing was saved." : "This game is linked to a cue, so its date can't change. Nothing was saved.");
      ui.open = g.id; if (!fix || !V.search(V.rows(S, game).filter(r => r.id === g.id), ui.query).length) ui.query = ""; // keep the search while it still finds this game
      ui.message = (fix ? "Correction saved. " : "Game logged. ") + S.savedLabel();
      redraw("[data-review-msg]");
    };
  }
  function render(el, c, h = {}) {
    if (!el) return;
    if (!R()) { el.innerHTML = '<p class="note">The coaching record did not load.</p>'; return; }
    if (c.benchmark) { el.innerHTML = '<p class="src">Practice and personal history are off in benchmark mode.</p>'; return; }
    const items = P()?.cases(c) || [];
    let plan;
    el.innerHTML = `<div class="pip-today">${root.WHTabletop?.link ? `<p class="tools">${root.WHTabletop.link(R(), c.game)}</p>` : ""}${recsCard(c, items,recs=>{plan=recs;})}<div class="pip-grid pip-today-grid">${armyCard(c, h)}${nextCard(c, true)}</div><div data-today-mp-host></div>
      ${reviewCard(c, items)}${courseCard(c, items)}${lossCard(c, items)}${progressCard(c)}<div data-today-rules></div>${glossaryCard()}${backupCard()}</div>`;
    rulesCard(el.querySelector("[data-today-rules]"), c);
    // M7: the open matchup session, for the planned game
    const mpHost = el.querySelector("[data-today-mp-host]");
    if (mpOpen && root.WHMatchupPractice && R().matchup(mpOpen)) {
      root.WHMatchupPractice.mount(mpHost, R(), mpOpen, items, c, h, {focus: evidence(c, items).focus});
    } else mpOpen = null;
    mountPostgame(el, c.game, items);
    const redraw = () => render(el, c, h);
    el.onclick = async e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.todayMp) { mpOpen = d.todayMp; redraw(); const m = el.querySelector("[data-mp] h3"); if (m) { m.tabIndex = -1; m.focus({preventScroll: true}); m.scrollIntoView?.({block: "start"}); } return; }
      if (b.closest("[data-mp]")) return; // handled by the matchup session
      if (d.sessionResume) { h.start?.(d.sessionResume); return; }
      if (d.sessionClear!==undefined || d.sessionNext) {
        P().session.clear(c);
        if (d.sessionNext) h.start?.(d.sessionNext); else redraw();
        return;
      }
      if (d.sessionStart!==undefined) P()?.session?.start(c,items,plan);
      if (d.todayLength) { length = +d.todayLength; redraw(); }
      else if (d.todayStart) h.start?.(d.todayStart);
      else if (d.todayReplay !== undefined) { if (!replayOpen?.()) el.querySelector("[data-today-msg]").textContent = "Replay unavailable. Check the original replay and map in Games."; }
      else if (d.todayOpen) h.open?.(d.todayOpen);
      else if (d.todayLoad) { const a = R().active(c.game); if (a) await h.loadArmy?.(d.todayLoad, a); }
      else if (d.todaySave) {
        const k = d.todaySave, text = c.setup["l" + k] || "";
        const a = R().saveArmy({game: c.game, faction: c.setup["f" + k], detachments: c.setup["d" + k], name: "My " + (c.setup["f" + k] || "army"), text});
        redraw();
        el.querySelector("[data-today-msg]").textContent = a ? "Saved " + a.name + " · version " + a.versions.length + "." : "Paste a list for Army " + k.toUpperCase() + " first.";
      }
      else if (d.todayEmphSave !== undefined || d.todayEmphReset !== undefined) {
        const act = R().active(c.game);
        const picked = d.todayEmphReset !== undefined ? null : [...el.querySelectorAll("[data-today-emph]:checked")].map(x => x.value);
        if (act && R().setEmphasis(act.id, picked)) { redraw(); el.querySelector("[data-today-msg]").textContent = picked ? "Emphasis saved for " + act.name + "." : "Using Pip's suggestion for " + act.name + "."; }
      }
      else if (d.todayExport !== undefined) exportBackup(el);
      else if (d.todayLoadv) { const a = d.watchArmy ? R().armies(c.game).find(x=>x.id === d.watchArmy) : R().active(c.game), v = a?.versions.find(x => x.v === +d.todayLoadv); if (v) await h.loadArmy?.("a", {...a, versions: [v]}); redraw(); }
      else if (d.todayRestore) { const r = R().restoreSnapshot(+d.todayRestore); redraw(); el.querySelector("[data-today-msg]").textContent = r.ok ? (r.attempts || r.armies || r.games ? "Copy merged back in · " + r.attempts + " answers, " + r.armies + " armies, " + r.games + " games restored." : "Copy merged back in · nothing in it was missing here.") + (r.saved === false ? " Warning: it could not be saved, so it lasts only until this page closes." : "") : r.error; }
      else if (d.todaySnap !== undefined) { const ok = R().snapshot("manual"); redraw(); el.querySelector("[data-today-msg]").textContent = ok ? "Copy kept on this device." : "No copy kept: the record is empty, unchanged since the last copy, or storage is full."; }
      else if (d.todaySnapclear !== undefined) { R().clearSnapshots(); redraw(); el.querySelector("[data-today-msg]").textContent = "Copies on this device deleted."; }
      else if (d.todayErase !== undefined) {
        b.outerHTML = '<span class="miss">This removes every attempt, army, game and follow-up here and in your private storage. Pip first keeps a copy on this device when it can (Copies on this device). </span><button type="button" class="lnk" data-today-erase-yes>Yes, erase everything</button>';
      }
      else if (d.todayEraseYes !== undefined) { const r = R().eraseAll(); redraw(); el.querySelector("[data-today-msg]").textContent = "All coaching records erased." + (r?.copy ? " A copy from just before is under Copies on this device." : ""); }
    };
    el.onchange = e => {
      const t = e.target;
      if (t.dataset.todaySwitch !== undefined && t.value) { R().setActive(c.game, t.value); redraw(); }
      if (t.dataset.todayWhich !== undefined && t.value) { const [id, v] = t.value.split("|"); h.useArmy?.(c.k || "a", id, +v); return; }

      if (t.dataset.todayImport !== undefined && t.files?.[0]) {
        previewBackup(el,Array.from(t.files),redraw);
        t.value = "";
      }
    };
    bindTable(el, c.game, redraw);
    el.reviewRedraw = null;
    bindLoss(el, c.game, items);
  }

  // Keep the tabletop journey usable without the practice deck.
  function renderTable(el, game) {
    const c = {game};
    el.innerHTML = `<div class="pip-today">${nextCard(c)}${reviewCard(c, [])}</div>`;
    bindTable(el, game, () => renderTable(el, game));
  }

  function bindTable(el, game, redraw) {
    const S = R();
    function done(text, id) {
      redraw();
      const form = id && [...el.querySelectorAll("[data-today-result]")].find(f => f.dataset.todayResult === id);
      if (form) {
        for (let p = form.parentElement; p && p !== el; p = p.parentElement)
          if (p.tagName === "DETAILS") p.open = true;
      }
      const message = (form || el.querySelector("[data-today-game]"))?.querySelector("[data-today-status]") || el.querySelector("[data-review-msg]");
      message.textContent = text + " " + S.savedLabel();
      message.focus({preventScroll: true});
    }
    for (const sel of el.querySelectorAll("[data-today-pb]")) sel.onchange = () => {
      const g = S.linkPlaybook?.(sel.dataset.todayPb, sel.value);
      if (g) done(sel.value ? "Playbook linked to your game on " + g.date + "." : "Playbook unlinked.");
      else sel.closest("[data-today-matchup]").insertAdjacentHTML("beforeend", '<p class="miss">That playbook is for a different army than the one this game started with. Nothing was changed.</p>');
    };
    const next = el.querySelector("[data-today-game]");
    const refreshProgress = () => root.WHGameCourse?.refreshProgress?.(el.querySelector(".pip-today"),S,game);
    if (next) { // Review has no planning form
      next.refreshCourseCue = system => {
        if (game !== system) return;
        lessonPicker(next,game,done);
        refreshProgress();
      };
      lessonPicker(next, game, done);
    }
    const retryCourse = root.WHGameCourseView?.followUp(el,game);
    if (!retryCourse) refreshProgress();
    for (const b of el.querySelectorAll("[data-today-retry]")) {
      const fields = [...b.form.querySelectorAll("select, textarea, input")].map(field => [field, field.value]);
      b.onclick = () => {
        const message = b.form.querySelector("[data-today-status]");
        const a = S.attempts(game).find(row => row.attemptId === b.dataset.todayRetry);
        message.textContent = fields.some(([field, value]) => field.value !== value)
          ? "Save your changes before retrying." : a?.course ? retryCourse(a) : b.dataset.study !== undefined ? root.retryTableLesson(game, b.dataset.todayRetry, true) : root.retryTableLesson(game, b.dataset.todayRetry);
      };
    }
    // Score by round: each box saves on change; the form fields around it are left alone.
    for (const host of el.querySelectorAll("[data-today-sheet]")) host.onchange = e => {
      const X = root.WHScoreSheet;
      e.stopPropagation();
      if (!e.target.dataset.sheet || !X) return;
      const g = S.games(game).find(x => x.id === host.dataset.todaySheet); if (!g) return;
      const sheet = S.saveSheet(g.id, X.put(g.sheet, e.target.dataset.sheet, e.target.value)), t = sheet && X.totals(sheet);
      if (!sheet) { host.querySelector("[data-sheet-total]").textContent = "Not saved: this game has changed or been removed. Reopen it."; return; }
      host.querySelector("[data-sheet-total]").textContent = `Saved. Total ${t.me}–${t.opp}.` + X.checks(sheet, game).map(x => " " + x).join("");
      const loss = el.querySelector("[data-today-loss]"); loss?.redraw?.();
    };
    el.onsubmit = e => {
      e.preventDefault();
      const f = e.target, v = k => f.elements.namedItem(k)?.value || "";
      const message = f.querySelector("[data-today-status]");
      if (f.dataset.todayGame !== undefined) {
        const g = S.saveGame({game, date: v("date"), opponent: v("opponent"), mission: v("mission"),
          goal: v("custom").trim() || v("goal"), next: true, lessonId: v("lessonId"), ...(v("playbookId") ? {playbookId: v("playbookId")} : {})});
        if (g) done(g.tableLesson?.ref?.course ? "Game and army practice cue recorded." :
          g.tableLesson ? "Game and replay cue recorded." : "Game recorded.");
        else message.textContent = "Choose today or a later date and a cue for your active army. The game was not saved.";
      } else if (f.dataset.todayResult) {
        const g = S.games(game).find(x => x.id === f.dataset.todayResult);
        const lesson = f.querySelector("[data-today-lesson]");
        const lessonUpdated = lesson ? Number(lesson.dataset.updated) : undefined;
        if (g && g.tableLesson?.attemptId === lesson?.dataset.todayLesson &&
          g.tableLesson?.updated === lessonUpdated &&
          S.saveGame({...g, result: v("result"), goalMet: v("goalMet"), lessonUpdated,
            ...(f.elements.lessonOutcome ? {lessonOutcome: v("lessonOutcome"), lessonNote: v("lessonNote")} : {})})) {
          done("Review recorded.", g.id);
        } else message.textContent = g && g.date > S.today() && v("result") ? "This game has not been played yet, so it can't have a result." : "This game or cue has changed. Reopen it before saving your review.";
      } else if (f.dataset.todayMark) {
        if (!v("did").trim()) return;
        S.bookmark(f.dataset.todayMark, {round: v("round"), phase: v("phase"), score: v("score"), did: v("did"), alternative: v("alternative"), known: v("known"), unknown: v("unknown"), skill: v("skill")});
        redraw();
      } else if (f.dataset.todayMarkfix) {
        if (!v("did").trim()) return;
        const at = +f.dataset.at, id = f.dataset.todayMarkfix, x = Object.fromEntries(["round", "phase", "score", "did", "alternative", "known", "unknown", "skill"].map(k => [k, v(k)]));
        if (S.editBookmark(id, at, x)) done("Bookmark saved.", id);
        else f.insertAdjacentHTML("beforeend", '<p class="miss" role="alert">This game or bookmark has changed. Reopen it before saving.</p>');
      }
    };
  }
  // Keep the sync label current without redrawing forms that may be half filled.
  if (!node && root.addEventListener) root.addEventListener("pip-record", () => {
    for (const s of document.querySelectorAll("[data-today-sync]")) s.textContent = R()?.savedLabel() || "";
  });
  const api = {render, renderTable, renderReview, GOALS};
  if (node) module.exports = api;
  else root.WHToday = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
