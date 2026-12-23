/* Postgame review (phase 2 R4, review item 11, WC-049). Turns a game's
 * bookmarks into a short review: up to three decisions, the assumptions behind
 * them, what worked, what failed, one lesson and two exercises. Dice are
 * separated from decisions only where you record what you needed and what you
 * rolled: Pip then states the odds of that roll, nothing more. Saved with
 * WHRecord.saveGameReview. Exposes WHPostgame. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  // Chance that `dice` D6 roll `need` or more (exact enumeration).
  function chance(need, dice = 2) {
    if (![1, 2, 3].includes(dice) || !Number.isInteger(need)) return null;
    let ok = 0, all = 0;
    const walk = (k, sum) => { if (!k) { all++; if (sum >= need) ok++; return; } for (let f = 1; f <= 6; f++) walk(k - 1, sum + f); };
    walk(dice, 0);
    return {ok, all, p: ok / all};
  }
  // What a recorded roll says, and only that.
  // rolled is the total on the dice alone; mod is what was added to it. An unknown roll gets the odds and no verdict.
  const possible = d => Number.isInteger(d.rolled) && d.rolled >= d.dice && d.rolled <= d.dice * 6;
  const plus = n => (n < 0 ? "−" : "+") + Math.abs(n);
  function diceNote(d) {
    const mod = d.mod || 0, c = chance(d.need - mod, d.dice);
    if (!c) return "";
    const pct = Math.round(c.p * 100) + "%", odds = "Needed " + d.need + "+ on " + d.dice + "D6" + (mod ? " " + plus(mod) : "") + " (" + pct + ", " + c.ok + "/" + c.all + ")";
    if (d.rolled == null) return odds + " · roll not recorded, so nothing is said about luck.";
    if (!possible(d)) return "A roll of " + d.rolled + " is not possible on " + d.dice + "D6. Correct it, or leave it blank if you don't remember.";
    const made = d.rolled + mod >= d.need;
    return odds + " · rolled " + d.rolled + (mod ? " " + plus(mod) + " = " + (d.rolled + mod) : "") + " · " + (made ? "made it" : "missed") + ". " +
      (made ? "" : c.p >= 2 / 3 ? "A likely roll missed: review the decision on its own terms, not the result." :
        c.p < 0.5 ? "This roll was more likely to fail than succeed: the decision to rely on it is what to review." :
        "A close roll: ask whether a safer option existed.");
  }
  // Two exercises in the skills of the chosen decisions, unseen first.
  function exercises(items, skills, seen = new Set()) {
    const want = [...new Set(skills.map(s => String(s).toLowerCase()))];
    const pool = (items || []).filter(q => !q.focus && want.includes(String(q.skill).toLowerCase()))
      .sort((a, b) => (seen.has(a.id) - seen.has(b.id)) || want.indexOf(a.skill.toLowerCase()) - want.indexOf(b.skill.toLowerCase()));
    const out = [];
    for (const q of pool) if (out.length < 2 && !out.some(x => x.skill === q.skill)) out.push(q);
    for (const q of pool) if (out.length < 2 && !out.includes(q)) out.push(q);
    return out;
  }
  // M5: the plan this game was played with, from the game's linked playbook, so the review starts from it.
  function planHTML(g) {
    const mu = root.WHRecord?.matchup?.(g.id), pb = mu?.playbook;
    if (!pb && !mu?.plan) return "";
    const P = mu.plan;
    const row = (label, v) => v ? '<li><b>' + esc(label) + '</b> · ' + esc(v) + '</li>' : "";
    const names = {plan: "Plan", firstOpen: "Opening, going first", firstReply: "Their reply", firstRevise: "Your answer", secondOpen: "Opening, going second", secondReply: "Their reply, going second",
      secondRevise: "Your answer, going second", failure: "If it failed", endgame: "Endgame task", unverified: "Facts you had not checked", keyUnits: "Their key units", threats: "What they threatened"};
    const rows = x => Object.entries(names).map(([k, label]) => row(label, x[k])).join("");
    if (P && !P.kept) return '<div class="pip-postgame-plan" data-pg-plan><p class="note">No copy of the plan was kept when this game began, so Pip can\'t show what you went in with.</p>' +
      (pb ? '<details><summary>The playbook as it reads now</summary><ul class="plan">' + rows(pb) + '</ul></details>' : '<p class="src">Its playbook has been deleted.</p>') + '</div>';
    const x = P?.kept || pb;
    return '<div class="pip-postgame-plan" data-pg-plan><p><b>' + (P?.late ? "Plan linked after the game began" : "Your plan going in") + '</b> (playbook vs ' + esc(x.opponent) + (x.mission ? ' · ' + esc(x.mission) : '') + ')</p><ul class="plan">' +
      rows(x) + '</ul>' +
      (P?.edits.length ? '<details data-pg-edits><summary>Playbook edited since this game · ' + P.edits.length + '</summary><ul class="plan">' + P.edits.map(e => '<li><b>' + esc(names[e.k]) + '</b> now reads · ' + (e.now ? esc(e.now) : "empty") + '</li>').join("") + '</ul></details>' : "") +
      (P?.deleted ? '<p class="src">The playbook has since been deleted. This is the copy kept with the game.</p>' : "") +
      '<p class="src">Compare each decision with this plan: did you follow it, change it on its trigger, or drop it?</p></div>';
  }
  function html(g, items, seen) {
    const marks = g.bookmarks || [], r = g.review || {};
    const area = (k, label, ph) => '<label>' + esc(label) + '<input data-pg="' + k + '" maxlength="400" placeholder="' + esc(ph) + '" value="' + esc(r[k] || "") + '"></label>';
    // No turn was marked at the table: one lesson can still be kept, without inventing a round or decision (burndown 104).
    if (!marks.length) return planHTML(g) + '<details class="pip-postgame" data-postgame-form' + (r.updated ? "" : " open") + '><summary>One lesson from this game' + (r.updated ? ' <span class="src">· saved</span>' : '') + '</summary>' +
      '<label>Lesson<input data-pg="lesson" maxlength="300" value="' + esc(r.lesson || "") + '" placeholder="Next game I will…"></label>' + area("worked", "What worked (optional)", "") + area("failed", "What failed (optional)", "") +
      '<p class="src">No bookmark is needed. It is kept with the army version you played.</p><div class="tools"><button type="button" class="go sm" data-pg-save>Save lesson</button></div><p class="src" role="status" data-pg-msg></p></details>';
    const chosen = new Set(r.decisions?.length ? r.decisions : marks.slice(0, 3).map(b => b.at));
    const diceFor = at => (r.dice || []).find(d => d.at === at) || {};
    const ex = exercises(items, marks.filter(b => chosen.has(b.at)).map(b => b.skill), seen);
    return '<details class="pip-postgame" data-postgame-form' + (r.updated ? "" : " open") + '><summary>Postgame review' + (r.updated ? ' <span class="src">· saved</span>' : '') + '</summary>' +
      planHTML(g) +
      '<p class="src">Pick up to three decisions. Write what you assumed then. Record dice only if you know what you needed and rolled.</p>' +
      marks.map(b => {
        const d = diceFor(b.at);
        return '<fieldset><legend><label><input type="checkbox" data-pg-pick value="' + b.at + '"' + (chosen.has(b.at) ? " checked" : "") + '> Round ' + esc(b.round || "?") + ' · ' + esc(b.phase) + ' · ' + esc(b.did) + '</label></legend>' +
          '<div class="pip-fields"><label>Dice<select data-pg-dice="' + b.at + '"><option value="">No roll recorded</option>' + [1, 2, 3].map(n => '<option value="' + n + '"' + (d.dice === n ? " selected" : "") + '>' + n + 'D6</option>').join("") + '</select></label>' +
          '<label>Needed<input data-pg-need="' + b.at + '" inputmode="numeric" maxlength="2" value="' + esc(d.need ?? "") + '"></label>' +
          '<label>Rolled, dice only (blank if unknown)<input data-pg-rolled="' + b.at + '" inputmode="numeric" maxlength="2" value="' + esc(d.rolled ?? "") + '"></label>' +
          '<label>Modifier<input data-pg-mod="' + b.at + '" maxlength="3" placeholder="0" value="' + esc(d.mod || "") + '"></label></div>' +
          (d.dice ? '<p class="src" data-pg-note>' + esc(diceNote(d)) + '</p>' : '') + '</fieldset>';
      }).join("") +
      area("assumptions", "What I assumed", "Distances, rolls, what they would do") + area("worked", "What worked", "") + area("failed", "What failed", "") +
      '<label>One lesson<input data-pg="lesson" maxlength="300" required value="' + esc(r.lesson || "") + '" placeholder="Next game I will…"></label>' +
      (ex.length ? '<p><b>Two exercises</b></p><ul>' + ex.map(q => '<li><button type="button" class="lnk" data-today-start="' + esc(q.id) + '">' + esc(q.skill + " · " + q.title) + '</button></li>').join("") + '</ul>' : '') +
      '<div class="tools"><button type="button" class="go sm" data-pg-save>Save review</button></div><p class="src" role="status" data-pg-msg></p></details>';
  }
  function mount(host, g, items, seen) {
    const R = root.WHRecord;
    host.innerHTML = html(g, items, seen);
    const save = host.querySelector("[data-pg-save]");
    if (!save || !R?.saveGameReview) return;
    save.onclick = () => {
      const v = k => host.querySelector('[data-pg="' + k + '"]')?.value || "", msg = host.querySelector("[data-pg-msg]");
      const decisions = [...host.querySelectorAll("[data-pg-pick]:checked")].map(x => +x.value);
      const dice = [];
      for (const sel of host.querySelectorAll("[data-pg-dice]")) {
        const at = sel.dataset.pgDice, n = +sel.value, input = k => host.querySelector('[data-pg-' + k + '="' + at + '"]'), read = k => input(k).value.trim().replace("−", "-");
        const stop = (k, text) => { msg.textContent = text + " Nothing was saved."; input(k).focus(); };
        if (!n && !read("need") && !read("rolled") && !read("mod")) continue;
        if (!n) { msg.textContent = "Choose how many dice were rolled. Nothing was saved."; sel.focus(); return; }
        if (!/^\d+$/.test(read("need"))) return stop("need", "Write what you needed on the " + n + "D6.");
        if (read("rolled") && !(/^\d+$/.test(read("rolled")) && possible({dice: n, rolled: +read("rolled")}))) return stop("rolled", "A roll of " + read("rolled") + " is not possible on " + n + "D6 (" + n + " to " + n * 6 + "). Put anything added to it under Modifier.");
        if (read("mod") && !/^[+-]?\d{1,2}$/.test(read("mod"))) return stop("mod", "Write the modifier as a whole number, such as +1 or -2.");
        dice.push({at: +at, dice: n, need: +read("need"), rolled: read("rolled") ? +read("rolled") : null, mod: +read("mod") || 0});
      }
      if (decisions.length > 3) { msg.textContent = "Pick at most three decisions."; return; }
      if (!v("lesson").trim()) { msg.textContent = "Write one lesson first."; return; }
      const ex = exercises(items, (g.bookmarks || []).filter(b => decisions.includes(b.at)).map(b => b.skill), seen).map(q => q.id);
      const saved = R.saveGameReview(g.id, {decisions, dice, assumptions: v("assumptions"), worked: v("worked"), failed: v("failed"), lesson: v("lesson"), exercises: ex});
      if (!saved) { msg.textContent = g.date > R.today() ? "This game has not been played yet, so its review was not saved." : "Could not save this review."; return; }
      mount(host, {...g, review: saved}, items, seen);
      host.querySelector("[data-pg-msg]").textContent = (g.bookmarks || []).length ? "Review saved." : "Lesson saved.";
    };
  }
  const api = {chance, diceNote, possible, exercises, html, mount, planHTML};
  if (node) module.exports = api;
  else root.WHPostgame = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
