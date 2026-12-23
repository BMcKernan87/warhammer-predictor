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

  function loadedVersion(store,c,side,active) {
    const s=c.setup||{}, ref=store.armyFor(c.game,s["f"+side],s["l"+side],c.armyUse?.(side) ?? s["d"+side]);
    return ref?.id===active.id && (active.current==null || ref.v===active.current);
  }
  function unresolvedVersions(store, c) {
    if (c.army || !c.setup) return [];
    const k = c.k || "a", s = c.setup;
    return store.armiesFor?.(c.game, s["f"+k], s["l"+k], c.armyUse?.(k) ?? s["d"+k]) || [];
  }
  function armyCard(c, h) {
    const S = R(), game = c.game, act = S.active(game), others = S.armies(game).filter(a => !act || a.id !== act.id);
    const v = act?.versions.find(x=>x.v===act.current) || act?.versions.at(-1);
    const sides = [["a", c.setup.fa], ["b", c.setup.fb]];
    const onScreen = act && ["a", "b"].find(k => loadedVersion(S,c,k,act));
    // the same list saved more than once with nothing on screen to tell the versions apart: ask, and credit nothing until then
    const unsure = unresolvedVersions(S,c);
    return `<div class="pip-card"><h3>My ${sys(game)} army</h3>
      ${unsure.length > 1 ? `<label class="miss">Which saved version is on screen? Answers stay unassigned until you choose.<select data-today-which>${opt("", "Choose a version…", "")}${unsure.map(x => opt(x.id + "|" + x.v, `${x.name || "Army"} v${x.v}${x.detachments ? " · " + x.detachments : ""}`, "")).join("")}</select></label>` : ""}
      ${act ? `<p class="src">Training with</p><p><b>${esc(act.name)}</b> · ${esc(act.faction)} · version ${v.v} · ${v.units.length} lines · saved ${esc(new Date(v.saved).toISOString().slice(0, 10))}${v.detachments ? " · " + esc(v.detachments) : ""}</p>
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
    const rows = P2.profile(S.attempts(c.game), {army: act, games: S.games(c.game), skills, identify: root.WHGameCourse?.identify,
      bundle: S.lib?.bundle?.(c.game) || null});
    return {rows, focus: P2.focus(rows, em), act, em};
  }
  function evidenceHTML(ev) {
    const shown = ev.rows.filter(r => r.answers && r.patterns.some(p => p.id !== "unfamiliar")).slice(0, 6);
    if (!ev.act) return "";
    return `<details class="pip-evidence" data-today-evidence><summary>Your evidence · ${esc(ev.act.name)}</summary>
      ${shown.length ? `<ul>${shown.map(r => `<li><b>${esc(r.skill)}</b> · ${r.patterns.filter(p => p.id !== "unfamiliar").map(p => `<span title="${esc(p.rule)}">${esc(p.label)}</span>`).join(", ")}
        <div class="src">First answers on new positions ${r.firstNewRight} / ${r.firstNew} right · familiar ${r.familiar} · retries ${r.retries} · prior exposure unknown ${r.unknown} · confident misses ${r.confidentMisses}${r.cuesUsed + r.cuesMissed ? " · table cues used " + r.cuesUsed + " / " + (r.cuesUsed + r.cuesMissed) : ""}${r.olderRules ? " · latest answer used an older rules export" : ""}</div>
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
    const rows = RT.due(R().attempts(c.game), Date.now(), Infinity).filter(d => ids.has(d.id)).slice(0, 2);
    return rows.length ? `<p data-today-revisit><b>Revisit</b> · ${rows.map(d => {
      const q = items.find(x => x.id === d.id);
      return `<button type="button" class="lnk" data-today-start="${esc(d.id)}">${esc(q.skill + " · " + q.title)}</button> <span class="src">${d.wasOk ? d.days + "-day revisit" : "retry after a miss"}</span>`;
    }).join(" · ")}</p>` : "";
  }
  function recsCard(c, items) {
    const S = R(), count = (LENGTHS.find(l => l[0] === length) || LENGTHS[0])[1];
    const ev = evidence(c, items);
    const recs = S.recommend(c.game, items, count, {focus: ev.focus});
    const top = ev.focus[0], replay = top && ev.act && typeof root.courseReplay === "function" ? root.courseReplay(c.game, ev.act.faction, top.skill) : null;
    replayOpen = typeof replay === "function" ? replay : null;
    // Exercises are built from the army selected as yours in setup. Say so when
    // that is not the army you are training.
    const k = c.k || "a", loaded = ev.act && loadedVersion(S,c,k,ev.act);
    const mismatch = ev.act && !loaded ? `<p class="note" data-today-mismatch>The exercises below use Army ${esc(k.toUpperCase())} in setup (${esc(c.setup?.["f" + k] || "no faction")}), not ${esc(ev.act.name)}. <button type="button" class="lnk" data-today-load="${esc(k)}">Load ${esc(ev.act.name)} as Army ${esc(k.toUpperCase())}</button></p>` : "";
    return `<div class="pip-card pip-today-main"><h3>Today's session${ev.act ? " · " + esc(ev.act.name) : ""}</h3>${mismatch}
      <div class="tools" role="group" aria-label="Session length">${LENGTHS.map(([m, n]) => `<button type="button" class="${m === length ? "go sm" : "lnk"}" data-today-length="${m}" aria-pressed="${m === length}">${m} min · ${n} decision${n > 1 ? "s" : ""}</button>`).join("")}</div>
      ${recs.length ? `<ol class="plan">${recs.map((r, i) => {
        const q = items[r.index];
        return `<li><b>${esc(q.skill)} · ${esc(q.title)}</b>${q.variant ? " · changed fact" : ""}<div class="src">${esc(r.reason)}</div>
          <button type="button" class="${i ? "lnk" : "go sm"}" data-today-start="${esc(q.id)}">${i ? "Start this one" : "Start"}</button></li>`;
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
    return `<div class="pip-matchup" data-today-matchup="${esc(g.id)}"><p>${army ? "<b>Army</b> · " + army + " · " : ""}<b>Plan</b> · ${pb ? esc(pb.plan) : "none linked"}</p>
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
  function lossCard(c) {
    return root.WHScoreSheet ? `<div class="pip-card" data-today-loss><h3>Where you lose points</h3>${root.WHScoreSheet.patternHtml(R().games(c.game), c.game)}</div>` : "";
  }
  function reviewCard(c, items, selected = null) {
    const S = R(), game = c.game, today = S.today(), games = S.games(game);
    const skills = [...new Set(items.filter(q => !q.focus).map(q => q.skill))];
    if (selected && !skills.length) skills.push("Scoring", "Movement", "Timing", "Resources", "Trading");
    if (!games.length) return `<div class="pip-card"><h3>After a game</h3><p class="note">Save a game above. Afterwards, review your goal and any replay cue you chose.</p></div>`;
    const open = skills.length ? S.assignments(game).filter(a => !a.done) : [];
    const attempts = new Map(S.attempts(game).map(a => [a.attemptId, a]));
    const review = g => `<details${selected || g === games[0] ? " open" : ""}><summary>${esc(g.date)}${g.opponent ? " · into " + esc(g.opponent) : ""}${g.result ? " · " + esc(g.result) : ""}</summary>
        ${matchupLine(S, g, false)}
        <form data-today-result="${esc(g.id)}" class="pip-fields">
          ${selected ? `<label>Date<input type="date" name="date" required max="${esc(today)}" value="${esc(g.date)}"${g.tableLesson ? " readonly" : ""}></label>
            <label>Opponent army<input name="opponent" maxlength="80" value="${esc(g.opponent)}"></label>
            <label>Mission<input name="mission" maxlength="80" value="${esc(g.mission)}"></label>` : ""}
          <label>Result<select name="result">${[["", "Not recorded"], ["win", "Win"], ["loss", "Loss"], ["draw", "Draw"]].map(([v, l]) => opt(v, l, g.result || "")).join("")}</select></label>
          <label>Goal kept?${g.goal ? ` <span class="src">${esc(g.goal)}</span>` : ""}<select name="goalMet">${[["", "Not rated"], ["yes", "Yes"], ["partly", "Partly"], ["no", "No"], ["unsure", "Not sure"]].map(([v, l]) => opt(v, l, g.goalMet || "")).join("")}</select></label>
          ${lessonReview(g, today, attempts)}
          <div class="tools"><button type="submit" class="${g.tableLesson ? "go sm" : "lnk"}">Save result</button>
            ${selected && g.tableLesson?.ref?.sourceHash && root.retryTableLesson ? `<button type="button" class="lnk" data-today-retry="${esc(g.tableLesson.attemptId)}" data-review-study>Study this replay</button>` : ""}
            ${g.tableLesson && (g.tableLesson.ref?.course ? root.WHGameCourseView : root.retryTableLesson) ? `<button type="button" class="lnk" data-today-retry="${esc(g.tableLesson.attemptId)}">Retry this decision</button>` : ""}
          </div>${status}</form>
        ${root.WHScoreSheet ? `<details data-today-sheet="${esc(g.id)}"><summary>Score by round${g.sheet ? (t => t.recorded ? ` · ${t.me}–${t.opp}` : "")(root.WHScoreSheet.totals(g.sheet)) : ""}</summary>${root.WHScoreSheet.tableHtml(g.sheet, game)}</details>` : ""}
        ${skills.length ? `<details${g.bookmarks?.length ? "" : " open"}><summary>Bookmark a decision</summary><form data-today-mark="${esc(g.id)}" class="pip-fields">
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
        ${g.bookmarks?.length ? `<ul class="plan">${g.bookmarks.map(b => `<li>Round ${esc(b.round || "?")} · ${esc(b.phase)} · ${esc(b.did)} <span class="src">${esc(b.skill)}</span></li>`).join("")}</ul>` : ""}
        ${(g.bookmarks?.length || g.result || g.sheet || g.review) && root.WHPostgame ? `<div data-postgame="${esc(g.id)}"></div>` : ""}
      </details>`;
    if (selected) return `<div class="pip-card" data-review-detail><h3>Game details</h3>${review(selected)}
      <p class="src">${open.filter(a => a.gameId === selected.id).length} pending follow-ups from this game.</p></div>`;
    const older = games.slice(3).filter(g => g.tableLesson);
    return `<div class="pip-card"><h3>After a game</h3>
      ${lessonSummary(games, today)}
      ${games.slice(0, 3).map(review).join("")}
      ${older.length ? `<details><summary>Earlier games with cues · ${older.length}</summary>${older.map(review).join("")}</details>` : ""}
      ${skills.length ? `<p class="src">${open.length} follow-up${open.length === 1 ? "" : "s"} waiting. A correct first answer on a new position with this army closes a follow-up in that skill.</p>` : ""}</div>`;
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
    const texts = R().armies(c.game).filter(a => a.faction === act.faction).map(a => a.versions.at(-1)?.text || "");
    const names = RW.namesIn(texts, data), old = R().rulesSeen(c.game, act.faction);
    const snap = RW.snapshot(data, names, sha, date);
    const olderCount = RW.older([...R().playbooks(c.game), ...R().attempts(c.game)], date);
    const tail = olderCount ? `<p class="src">${olderCount} saved answer${olderCount === 1 ? "" : "s"} or playbook${olderCount === 1 ? "" : "s"} used an older rules export and keep that date.</p>` : "";
    if (!old) {
      R().setRulesSeen(c.game, act.faction, snap);
      host.innerHTML = `<div class="pip-card" data-rules-watch="baseline"><h3>Rules changes · ${esc(act.faction)}</h3><p class="src">Baseline recorded for ${names.length} unit${names.length === 1 ? "" : "s"} with rules data ${esc(date)}. Changes are listed after the next rules export.</p>${tail}</div>`;
      return;
    }
    if (old.sha === sha) {
      if (names.some(n => !(n in old.units))) R().setRulesSeen(c.game, act.faction, {...snap, units: {...old.units, ...snap.units}});
      host.innerHTML = tail ? `<div class="pip-card" data-rules-watch="same"><h3>Rules changes · ${esc(act.faction)}</h3><p class="src">No change since rules data ${esc(old.date || date)}.</p>${tail}</div>` : "";
      return;
    }
    const d = RW.diff(old, data, Object.keys(old.units));
    const units = [...d.changed, ...d.removed];
    const notes = Object.fromEntries(Object.entries(R().record().notes || {}).filter(([k]) => k.startsWith(c.game + "|" + act.faction.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ").trim() + "|")));
    const hits = RW.affected(units, {armies: R().armies(c.game).filter(a => a.faction === act.faction), playbooks: R().playbooks(c.game), experiments: R().experiments(c.game), notes});
    host.innerHTML = `<div class="pip-card" data-rules-watch="changed"><h3>Rules changes · ${esc(act.faction)}</h3>
      <p>New rules data ${esc(date)} (last acknowledged ${esc(old.date || "unknown")}). ${units.length ? `${d.changed.length} of your units changed${d.removed.length ? `, ${d.removed.length} no longer in the export` : ""}.` : "None of your units changed."}</p>
      ${units.length ? `<p>${d.changed.map(esc).join(", ")}${d.removed.length ? ` · removed: ${d.removed.map(esc).join(", ")}` : ""}</p>` : ""}
      ${hits.length ? `<p><b>Check these</b></p><ul>${hits.map(h => `<li>${esc(h.kind)} · ${esc(h.label)} <span class="src">${h.units.map(esc).join(", ")}</span></li>`).join("")}</ul>` : ""}
      <p class="src">A change means the datasheet text, points or profile differs; open the unit to see what. Nothing here was rewritten.</p>${tail}
      <div class="tools"><button type="button" class="lnk" data-rules-ack>Mark as checked</button></div></div>`;
    host.querySelector("[data-rules-ack]").onclick = () => { R().setRulesSeen(c.game, act.faction, snap); host.innerHTML = `<p class="src">Marked as checked for rules data ${esc(date)}.</p>`; };
  }
  function progressCard(c) {
    const p = R().progress(c.game);
    const hasUnknown = p.skills.some(s => s.unknownN);
    const rows = p.skills.map(s => `<tr><th scope="row">${esc(s.skill)}</th><td>${pct(s.newOk, s.newN)}</td><td>${pct(s.famOk, s.famN)}</td><td>${s.retries}</td>${hasUnknown ? `<td>${pct(s.unknownOk, s.unknownN)}</td>` : ""}<td>${s.confidentMiss}</td>${p.legacy ? `<td>${pct(s.legacyOk, s.legacyN)}</td>` : ""}</tr>`).join("");
    const retention = root.WHRetention ? root.WHRetention.html(R().attempts(c.game)) : "";
    return `<div class="pip-card"><h3>My progress · ${sys(c.game)}</h3>
      ${rows ? `<div style="overflow-x:auto"><table class="pip-table"><thead><tr><th>Skill</th><th>New type met</th><th>Seen type met</th><th>Retries</th>${hasUnknown ? "<th>Exposure unknown</th>" : ""}<th>Confident misses</th>${p.legacy ? "<th>Older practice met</th>" : ""}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="note">No decisions recorded yet for ${sys(c.game)}.</p>`}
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
    const {answered: done, available, unavailable} = K.quickProgress(quick);
    const chip = r => ({right: "Right", missed: "Missed · start here", open: "Not tried", unavailable: "Not available for this list"})[r];
    const title = id => mods.find(m => m.id === id)?.title || "";
    const tool = m => m.tool[1].startsWith("#") ? `<a href="${esc(m.tool[1])}">${esc(m.tool[0])}</a>` : `<button type="button" class="lnk" data-today-open="${esc(m.tool[1])}">${esc(m.tool[0])}</button>`;
    return `<div class="pip-card"><h3>My course · ${sys(game)}</h3>
      <details${done ? "" : " open"}><summary>Quick check · ${done} of ${available} answered · ${unavailable} unavailable</summary>
        <p class="src">One short decision per module. Skip any of them. A miss points to where to start. One answer is not a skill level.</p>
        <ol class="plan">${quick.map(x => `<li>${esc(x.module.title)} · <span class="${x.result === "missed" ? "miss" : "src"}">${esc(chip(x.result))}</span>${x.unlock ? " · " + esc(x.unlock) : ""}
          ${x.result === "open" ? ` <button type="button" class="lnk" data-today-start="${esc(items[x.index].id)}">Start</button>` : ""}</li>`).join("")}</ol></details>
      <ol class="plan pip-course">${mods.map(m => {
        const e = m.evidence, i = K.pickFor(m, items, q => S.seen(q));
        return `<li><details><summary><b>${esc(m.title)}</b> · <span class="gtag">${esc(e.label)}</span>${e.changed ? ' <span class="miss">Rules changed since your last answer</span>' : ""}</summary>
          <div class="src">${esc(m.competency.name)}${m.pre ? " · after " + esc(title(m.pre)) : ""} · ${m.skills.length ? e.attempts + " answers · right first time on " + e.types + " position type" + (e.types === 1 ? "" : "s") + " over " + e.dates + " day" + (e.dates === 1 ? "" : "s") : "Practised through list comparisons, not drills"}</div>
          <div>${esc(m.objective)}</div><div class="src">At the table · ${esc(m.cue)}</div>
          <div class="tools">${i >= 0 ? `<button type="button" class="lnk" data-today-start="${esc(items[i].id)}">Practise</button>` : ""}${tool(m)}</div></details></li>`;
      }).join("")}</ol>
      <p class="src">“Independent” needs right first answers on three different position types over two days, with your latest answer right. “Supported at the table” also needs a game follow-up answered right. These are counts, not a rating.</p>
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
        <label class="lnk" style="cursor:pointer">Import backup<input type="file" accept="application/json,.json" data-today-import hidden></label>
        <button type="button" class="lnk" data-today-erase>Erase all coaching records</button></div>
      <div data-today-msg role="status" class="src"></div></div>`;
  }

  async function exportBackup(el) {
    // One file (phase 2 R5): the record plus this device's replays, maps and tool settings.
    const FB = root.WHFullBackup, store = (() => { try { return root.localStorage; } catch (_) { return null; } })();
    const release = typeof RELEASE !== "undefined" ? RELEASE : root.RELEASE;
    const text = FB ? FB.build(R().exportText(), store, release) : R().exportText();
    const name = (FB ? "pip-backup-" : "pip-coaching-backup-") + new Date().toISOString().slice(0, 10) + ".json";
    const msg = el.querySelector("[data-today-msg]");
    let downloads = null;
    try { downloads = typeof root.claude !== "undefined" && root.claude?.use ? await root.claude.use("downloads") : null; } catch (_) { downloads = null; }
    try {
      if (downloads) { await downloads.save({filename: name, data: text}); R().markExported?.(); msg.textContent = "Backup offered as " + name + "."; return; }
      const url = URL.createObjectURL(new Blob([text], {type: "application/json"}));
      const a = document.createElement("a"); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      R().markExported?.(); msg.textContent = "Backup saved as " + name + ".";
    } catch (e) {
      msg.textContent = "The download was declined or blocked. Nothing was changed.";
    }
  }

  function render(el, c, h = {}) {
    if (!el) return;
    if (!R()) { el.innerHTML = '<p class="note">The coaching record did not load.</p>'; return; }
    if (c.benchmark) { el.innerHTML = '<p class="src">Practice and personal history are off in benchmark mode.</p>'; return; }
    const items = P()?.cases(c) || [];
    el.innerHTML = `<div class="pip-today">${recsCard(c, items)}<div class="pip-grid pip-today-grid">${armyCard(c, h)}${nextCard(c, true)}</div><div data-today-mp-host></div>
      ${reviewCard(c, items)}${courseCard(c, items)}${lossCard(c)}${progressCard(c)}<div data-today-rules></div>${glossaryCard()}${backupCard()}</div>`;
    rulesCard(el.querySelector("[data-today-rules]"), c);
    // M7: the open matchup session, for the planned game
    const mpHost = el.querySelector("[data-today-mp-host]");
    if (mpOpen && root.WHMatchupPractice && R().matchup(mpOpen)) {
      root.WHMatchupPractice.mount(mpHost, R(), mpOpen, items, c, h, {focus: evidence(c, items).focus});
    } else mpOpen = null;
    bindPostgame(el, c, items);
    const redraw = () => render(el, c, h);
    el.onclick = async e => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if (d.todayMp) { mpOpen = d.todayMp; redraw(); const m = el.querySelector("[data-mp] h3"); if (m) { m.tabIndex = -1; m.focus({preventScroll: true}); m.scrollIntoView?.({block: "start"}); } return; }
      if (b.closest("[data-mp]")) return; // handled by the matchup session
      if (d.todayLength) { length = +d.todayLength; redraw(); }
      else if (d.todayStart) h.start?.(d.todayStart);
      else if (d.todayReplay !== undefined) { if (!replayOpen?.()) el.querySelector("[data-today-msg]").textContent = "Replay unavailable. Check the original replay and map in Games."; }
      else if (d.todayOpen) h.open?.(d.todayOpen);
      else if (d.todayLoad) { const a = R().active(c.game); if (a) await h.loadArmy?.(d.todayLoad, a, a.current); }
      else if (d.todaySave) {
        const k = d.todaySave, text = c.setup["l" + k] || "";
        const a = R().saveArmy({game: c.game, faction: c.setup["f" + k], detachments: c.setup["d" + k], name: "My " + (c.setup["f" + k] || "army"), text});
        if (a && h.useArmy) h.useArmy(k, a.id, a.versions.at(-1).v);
        else redraw();
        el.querySelector("[data-today-msg]").textContent = a ? "Saved " + a.name + " · version " + a.versions.length + "." : "Paste a list for Army " + k.toUpperCase() + " first.";
      }
      else if (d.todayEmphSave !== undefined || d.todayEmphReset !== undefined) {
        const act = R().active(c.game);
        const picked = d.todayEmphReset !== undefined ? null : [...el.querySelectorAll("[data-today-emph]:checked")].map(x => x.value);
        if (act && R().setEmphasis(act.id, picked)) { redraw(); el.querySelector("[data-today-msg]").textContent = picked ? "Emphasis saved for " + act.name + "." : "Using Pip's suggestion for " + act.name + "."; }
      }
      else if (d.todayExport !== undefined) exportBackup(el);
      else if (d.todayLoadv) { const a = R().active(c.game), v = a?.versions.find(x => x.v === +d.todayLoadv); if (v) await h.loadArmy?.("a", {...a, current:v.v, versions: [v]}, v.v); }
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
        const f = t.files[0];
        if (f.size > 8e6) { el.querySelector("[data-today-msg]").textContent = "That file is too large to be a backup. Nothing was changed."; return; }
        f.text().then(text => {
          const FB = root.WHFullBackup, store = (() => { try { return root.localStorage; } catch (_) { return null; } })();
          let r;
          if (FB) { const p = FB.plan(text, store); r = p.ok ? FB.apply(p, store, t => R().importText(t)) : p; }
          else r = R().importText(text);
          redraw();
          el.querySelector("[data-today-msg]").textContent = FB ? FB.message(r) : r.ok ? `Merged · ${r.attempts} new attempts, ${r.armies} armies, ${r.games} games. Existing entries were kept.${r.saved === false ? " Warning: it could not be saved, so it lasts only until this page closes." : ""}` : r.error;
        });
      }
    };
    bindTable(el, c.game, redraw, c);
  }

  function bindPostgame(el, c, items) {
    if (root.WHPostgame) {
      const seen = new Set(R().attempts(c.game).map(a => a.id)), games = R().games(c.game);
      for (const host of el.querySelectorAll("[data-postgame]")) {
        const g = games.find(x => x.id === host.dataset.postgame);
        if (g) root.WHPostgame.mount(host, g, items, seen);
      }
    }
  }

  // Review one game at a time. Searching only filters the picker, so typing never destroys an open form.
  function renderReview(el, c, h = {}, state = {}) {
    const S = R(), game = c.game;
    if (!S || c.benchmark) {
      el.innerHTML = '<p class="note">Personal game history is unavailable here.</p>';
      return;
    }
    const today = S.today(), games = S.games(game).filter(g => g.date <= today);
    const items = P()?.cases(c) || [];
    const armies = S.armies(game), active = S.active(game);
    const versions = armies.flatMap(a => [...a.versions].reverse().map(v => ({
      army: {id: a.id, v: v.v}, label: (a.name || a.faction) + " v" + v.v + (v.detachments ? " · " + v.detachments : "")
    })));
    const roster = g => versions.find(v => v.army.id === g.army?.id && v.army.v === g.army?.v)?.label || "Roster unavailable";
    const unfinished = g => !g.result || (g.bookmarks?.length && !g.review?.lesson) || (g.tableLesson && !g.tableLesson.outcome);
    const selected = games.find(g => g.id === state.id) || games[0];
    state.id = selected?.id;
    const current = c.army || (active && {id:active.id,v:active.current});
    const activeIndex = unresolvedVersions(S,c).length > 1 ? -1 :
      versions.findIndex(v => v.army.id === current?.id && (current.v == null || v.army.v === current.v));
    const redraw = () => renderReview(el, c, h, state);
    el.innerHTML = `<div class="pip-today" data-review-workspace>
      <details class="pip-card"${!games.length ? " open" : ""}><summary>Log a game</summary>
        <form data-review-log class="pip-fields">
          <label>Date<input type="date" name="date" required max="${esc(today)}" value="${esc(today)}"></label>
          <label>Opponent army<input name="opponent" maxlength="80" required placeholder="Faction, no player names"></label>
          <label>Mission<input name="mission" maxlength="80"></label>
          <label>Roster<select name="roster">${opt("-1","No saved roster",String(activeIndex))}${versions.map((v,i) => opt(String(i), v.label, String(activeIndex))).join("")}</select></label>
          <label>Result<select name="result"><option value="">Still to review</option><option value="win">Win</option><option value="loss">Loss</option><option value="draw">Draw</option></select></label>
          <button class="go sm" type="submit">Log a game</button>${status}
        </form></details>
      <section class="pip-card"><h3>Recent results</h3>
        <label>Search by date, opponent or roster<input type="search" data-review-search value="${esc(state.query)}"></label>
        <label><input type="checkbox" data-review-pending${state.pending ? " checked" : ""}> Unfinished reviews (${games.filter(unfinished).length})</label>
        <p class="src" role="status" data-review-count></p><ul class="plan" data-review-list></ul>
      </section>
      ${selected ? reviewCard(c,items,selected) : '<p class="note">Log a past game above to review it.</p>'}
      ${lossCard(c)}
    </div>`;
    const q = sel => el.querySelector(sel);
    const list = q("[data-review-list]");
    function showMatches() {
      const query = (state.query || "").trim().toLowerCase();
      const rows = games.filter(g => {
        if (state.pending && !unfinished(g)) return false;
        const army = S.matchup(g.id)?.army;
        return [g.date,g.opponent,g.mission,roster(g),army?.faction,army?.text].join(" ").toLowerCase().includes(query);
      });
      q("[data-review-count]").textContent = rows.length ? rows.length + " matching " + (rows.length === 1 ? "game" : "games") : "No games match.";
      list.innerHTML = rows.map(g => `<li><button class="lnk" type="button" data-review-id="${esc(g.id)}" aria-pressed="${g.id === state.id}">${esc([g.date,g.opponent,roster(g),g.result || "ungraded"].filter(Boolean).join(" · "))}</button></li>`).join("");
    }
    showMatches();
    q("[data-review-search]").oninput = e => { state.query = e.target.value; showMatches(); };
    q("[data-review-pending]").onchange = e => { state.pending = e.target.checked; showMatches(); };
    list.onclick = e => {
      const id = e.target.closest("[data-review-id]")?.dataset.reviewId;
      if (!id) return;
      state.id = id; redraw();
      q("[data-review-detail] summary")?.focus();
    };
    q("[data-review-log]").onsubmit = e => {
      e.preventDefault(); e.stopPropagation();
      const f = e.target, v = k => f.elements.namedItem(k).value.trim();
      if (!v("date") || v("date") > today || !v("opponent")) {
        f.querySelector("[data-today-status]").textContent = "Choose today or an earlier date and name the opponent army."; return;
      }
      const g = S.saveGame({game, date: v("date"), opponent: v("opponent"), result: v("result"), mission: v("mission"),
        army: versions[Number(v("roster"))]?.army || null});
      if (!g) { f.querySelector("[data-today-status]").textContent = "Could not log this game."; return; }
      Object.assign(state,{id:g.id,query:"",pending:false}); redraw();
      q("[data-today-result] [data-today-status]").textContent = "Game logged. " + S.savedLabel();
      q("[data-review-detail] summary").focus();
    };
    el.onclick = e => { const id = e.target.closest("[data-today-start]")?.dataset.todayStart; if (id) h.start?.(id); };
    el.onchange = null;
    bindPostgame(el, c, items);
    bindTable(el, game, redraw);
  }

  // Keep the tabletop journey usable without the practice deck.
  function renderTable(el, game) {
    const c = {game};
    el.innerHTML = `<div class="pip-today">${nextCard(c)}${reviewCard(c, [])}</div>`;
    bindTable(el, game, () => renderTable(el, game));
  }

  function bindTable(el, game, redraw, context) {
    const S = R();
    function done(text, id) {
      redraw();
      const form = id && [...el.querySelectorAll("[data-today-result]")].find(f => f.dataset.todayResult === id);
      if (form) {
        for (let p = form.parentElement; p && p !== el; p = p.parentElement)
          if (p.tagName === "DETAILS") p.open = true;
      }
      const message = (form || el.querySelector("[data-today-game]")).querySelector("[data-today-status]");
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
    if (next) next.refreshCourseCue = system => {
      if (game !== system) return;
      lessonPicker(next,game,done);
      refreshProgress();
    };
    if (next) lessonPicker(next, game, done);
    const retryCourse = root.WHGameCourseView?.followUp(el,game);
    if (!retryCourse) refreshProgress();
    for (const b of el.querySelectorAll("[data-today-retry]")) {
      const fields = [...b.form.querySelectorAll("select, textarea, input")].map(field => [field, field.value]);
      b.onclick = () => {
        const message = b.form.querySelector("[data-today-status]");
        const a = S.attempts(game).find(row => row.attemptId === b.dataset.todayRetry);
        message.textContent = fields.some(([field, value]) => field.value !== value)
          ? "Save your changes before retrying." : a?.course ? retryCourse(a) : b.hasAttribute("data-review-study") ? root.retryTableLesson(game, b.dataset.todayRetry, true) : root.retryTableLesson(game, b.dataset.todayRetry);
      };
    }
    // Score by round: each box saves on change; the form fields around it are left alone.
    for (const host of el.querySelectorAll("[data-today-sheet]")) host.onchange = e => {
      const X = root.WHScoreSheet;
      e.stopPropagation();
      if (!e.target.dataset.sheet || !X) return;
      const g = S.games(game).find(x => x.id === host.dataset.todaySheet); if (!g) return;
      const sheet = S.saveSheet(g.id, X.put(g.sheet, e.target.dataset.sheet, e.target.value)), t = X.totals(sheet);
      if (!sheet) { host.querySelector("[data-sheet-total]").textContent = "Score could not be saved. Reopen the game."; return; }
      host.querySelector("summary").textContent = "Score by round" + (t.recorded ? " · " + t.me + "–" + t.opp : "");
      host.querySelector("[data-sheet-total]").textContent = `Saved. Total ${t.me}–${t.opp}.` + X.checks(sheet, game).map(x => " " + x).join("");
      const loss = el.querySelector("[data-today-loss]"); if (loss) loss.innerHTML = "<h3>Where you lose points</h3>" + X.patternHtml(S.games(game), game);
    };
    el.onsubmit = e => {
      e.preventDefault();
      const f = e.target, v = k => f.elements.namedItem(k)?.value || "";
      const message = f.querySelector("[data-today-status]");
      if (f.dataset.todayGame !== undefined) {
        const roster = context?.army || (context && unresolvedVersions(S,context).length > 1 ? null : undefined);
        const g = S.saveGame({game, date: v("date"), opponent: v("opponent"), mission: v("mission"),
          army: roster,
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
          S.saveGame({...g, ...(f.elements.date ? {date: v("date"), opponent: v("opponent"), mission: v("mission")} : {}), result: v("result"), goalMet: v("goalMet"), lessonUpdated,
            ...(f.elements.lessonOutcome ? {lessonOutcome: v("lessonOutcome"), lessonNote: v("lessonNote")} : {})})) {
          done("Review recorded.", g.id);
        } else message.textContent = "This game or cue has changed. Reopen it before saving your review.";
      } else if (f.dataset.todayMark) {
        if (!v("did").trim()) return;
        S.bookmark(f.dataset.todayMark, {round: v("round"), phase: v("phase"), score: v("score"), did: v("did"), alternative: v("alternative"), known: v("known"), unknown: v("unknown"), skill: v("skill")});
        redraw();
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
