/* Prep session (phase 2 R3, review item 6). One guided flow for the next game:
 * opponent and mission, their plan, their key units, which of your units they
 * threaten, deployment going first and second, a contingency, three practice
 * decisions, then a playbook and its battle card. The answers are yours; Pip
 * supplies the opponent plan's goals and replies (coaching judgment) and picks
 * practice decisions in the skills that plan punishes. Exposes WHPrepSession. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const PF = () => root.WHPortfolio || (node && require("./portfolio.js"));
  const PR = () => root.WHPrep || (node && require("./prep.js"));
  const STEPS = ["Opponent and mission", "Their plan", "Their key units", "What they threaten", "Deployment", "Contingency", "Three practice decisions", "Battle card"];
  const clean = (x, n = 600) => (typeof x === "string" ? x.trim().slice(0, n) : "");

  // Up to three practice items in the plan's skills, unseen first, one per skill where possible.
  // With no skills (an opponent you described yourself, outside review 2026-12-17), any skill qualifies.
  function practiceFor(items, skills, seen = new Set()) {
    const want = (skills || []).map(s => String(s).toLowerCase());
    const pool = (items || []).filter(q => !q.focus && (!want.length || want.includes(String(q.skill).toLowerCase())));
    pool.sort((a, b) => (seen.has(a.id) - seen.has(b.id)) || (want.indexOf(a.skill.toLowerCase()) - want.indexOf(b.skill.toLowerCase())) || (a.variant ? 1 : 0) - (b.variant ? 1 : 0));
    const out = [], used = new Set();
    for (const q of pool) if (out.length < 3 && !used.has(q.skill)) { out.push(q); used.add(q.skill); }
    for (const q of pool) if (out.length < 3 && !out.includes(q)) out.push(q);
    return out;
  }
  // The playbook a finished session writes. Fields the playbook form also edits.
  function toPlaybook(d, game, army) {
    const p = d.opponentId && PF()?.byId(d.opponentId);
    return {game, opponent: d.opponentVersion ? clean(d.opponentLabel, 120) : p ? p.plan + " · " + p.faction : clean(d.opponent, 120), opponentVersion: d.opponentVersion, opponentId: d.opponentId || "", army: army || null,
      plan: clean(d.plan), firstOpen: clean(d.firstOpen), secondOpen: clean(d.secondOpen),
      firstReply: clean(d.theirPlan) || (p ? p.replies[0] : ""), secondReply: clean(d.secondReply) || (p ? p.replies[1] || "" : ""),
      failure: clean(d.contingency), mission: clean(d.mission, 120), keyUnits: clean((d.keyUnits || []).join(", "), 300),
      threats: clean(d.threats), unverified: clean(d.unverified), factsVerified: !!d.factsVerified && !clean(d.unverified), focus: p ? p.practise[0] : ""};
  }
  const missing = d => PR().missing(toPlaybook(d));
  function stepHTML(d, i, ctx) {
    const p = d.opponentId && PF()?.byId(d.opponentId);
    const o = ctx.opponents?.find(x => x.id === d.opponentVersion);
    const area = (k, label, ph, rows = 2) => '<label>' + esc(label) + '<textarea data-ps="' + k + '" rows="' + rows + '" maxlength="600" placeholder="' + esc(ph) + '">' + esc(d[k] || "") + '</textarea></label>';
    if (i === 0) return '<label>Opponent plan<select data-ps="opponentId"><option value="">My own description</option>' +
      (ctx.opponents || []).map(x => '<option value="' + esc(x.id) + '"' + (x === o ? " selected" : "") + '>Saved · ' + esc(PF().label(x)) + '</option>').join("") +
      PF().list(ctx.game).map(x => '<option value="' + esc(x.id) + '"' + (x.id === d.opponentId ? " selected" : "") + '>' + esc(x.plan + " · " + x.faction) + '</option>').join("") +
      '</select></label><label>For my own description<input data-ps="opponent" maxlength="120" value="' + esc(d.opponent || "") + '" placeholder="Faction and style, no player names"></label>' +
      '<label>Mission or battleplan<input data-ps="mission" maxlength="120" value="' + esc(d.mission || "") + '" placeholder="Leave blank if not known yet"></label>';
    if (i === 1) return (p ? '<p><b>How it tries to win</b></p><ul>' + p.goals.map(g => '<li>' + esc(g) + '</li>').join("") + '</ul><p><b>It punishes</b> · ' + esc(p.punishes) + '</p>' +
      '<p class="src">Pip\'s coaching judgment about this kind of army, not a scouting report.</p>' : '') +
      area("theirPlan", "Their reply if you go first", p?.replies?.[0] || "How do they answer your opening?", 3) +
      area("secondReply", "Their reply if they go first", p?.replies?.[1] || "How will they exploit your deployment?") +
      (p ? '<p class="src">Leave a reply blank to use the example shown.</p>' : "");
    if (i === 2) return p || o ? '<fieldset><legend>Pick up to three units that carry their plan</legend>' + PF().lines(p || {list: o.text}).map(l => {
      const n = PF().unitName(l);
      return '<label><input type="checkbox" data-ps-key value="' + esc(n) + '"' + ((d.keyUnits || []).includes(n) ? " checked" : "") + '> ' + esc(l) + '</label>';
    }).join("") + '</fieldset>' : area("keyText", "Their key units", "Up to three, comma separated");
    if (i === 3) return area("threats", "Which of your units does each key unit threaten?", "For each key unit: the unit of yours it can remove, and how you keep it safe", 3) +
      ((p || o) && ctx.canLoad ? '<div class="tools"><button type="button" class="lnk" data-ps-load>Load this opponent in the matchup</button></div><p class="src">Then Army breakdown in the matchup shows which of your units each of theirs can destroy.</p>' : '');
    if (i === 4) return area("firstOpen", ctx.branches[0] + " · deployment and first moves", "Where each group starts and what it does first") +
      area("secondOpen", ctx.branches[1] + " · deployment and first moves", "How you hide or screen before they act");
    if (i === 5) return area("contingency", "If your plan fails", "Which unit or score takes over, and the trigger to switch") +
      area("unverified", "Facts you have not checked", "A rule, a distance, their wargear, the mission") +
      '<label><input type="checkbox" data-ps="factsVerified"' + (d.factsVerified ? " checked" : "") + '> I verified the facts and cleared any unchecked items above.</label>';
    if (i === 6) {
      const list = practiceFor(ctx.items, p ? p.practise : [], ctx.seen);
      return list.length ? (p ? '<p>Three decisions in the skills this plan punishes. Each opens in Practice; come back here after.</p><ul>'
        : '<p>You described this opponent yourself, so Pip has no plan profile to pick skills from. These are three decisions in different skills, ones you have not seen first. Each opens in Practice; come back here after.</p><ul>') +
        list.map(q => '<li><button type="button" class="lnk" data-ps-practise="' + esc(q.id) + '">' + esc(q.skill + " · " + q.title) + '</button>' + (ctx.seen.has(q.id) ? ' <span class="src">seen before</span>' : '') + '</li>').join("") + '</ul>'
        : '<p class="note">No practice decisions match ' + (p ? esc(p.practise.join(", ")) : "a described opponent") + ' with the lists loaded now. Practice offers other skills.</p>';
    }
    const pb = toPlaybook(d);
    return area("plan", "My plan", "Two or three sentences: what you score, what you deny, which units do it", 3) +
      '<p class="src" data-ps-check role="status">' + esc(PR().readiness(pb)) + '</p>' +
      '<div class="tools"><button type="button" class="go sm" data-ps-finish>Save playbook and open battle card</button></div>';
  }
  // ctx: {game, branches, items, seen:Set, canLoad}. h: {save(draft) -> id|null, load(planId), practise(id), close()}.
  function mount(host, ctx, h, state = {i: 0, d: {}}) {
    function read() {
      for (const x of host.querySelectorAll("[data-ps]")) {
        const k = x.dataset.ps, d = state.d;
        if (k !== "opponentId") { d[k] = x.type === "checkbox" ? x.checked : x.value; continue; }
        if (x.value !== (d.opponentId || d.opponentVersion || "")) {
          d.keyUnits = [];
          const o = ctx.opponents?.find(o => o.id === x.value);
          d.opponentVersion = o?.id || "";
          d.opponentLabel = o ? PF().label(o) : "";
          d.opponentId = o ? "" : x.value;
        }
      }
      const keys = host.querySelectorAll("[data-ps-key]");
      if (keys.length) state.d.keyUnits = [...keys].filter(k => k.checked).map(k => k.value).slice(0, 3);
      if (host.querySelector('[data-ps="keyText"]')) state.d.keyUnits = String(state.d.keyText).split(",").map(s => s.trim()).filter(Boolean).slice(0, 3);
    }
    function draw() {
      host.innerHTML = '<div class="pip-card pip-prep-session" data-prep-session><h3>Prepare for a game · step ' + (state.i + 1) + ' of ' + STEPS.length + ' · ' + esc(STEPS[state.i]) + '</h3>' +
        '<ol class="pip-steps">' + STEPS.map((s, j) => '<li' + (j === state.i ? ' aria-current="step"' : '') + '>' + esc(s) + '</li>').join("") + '</ol>' +
        stepHTML(state.d, state.i, ctx) + '<div class="tools">' + (state.i ? '<button type="button" class="lnk" data-ps-back>Back</button>' : '') +
        (state.i < STEPS.length - 1 ? '<button type="button" class="go sm" data-ps-next>Next</button>' : '') +
        '<button type="button" class="lnk" data-ps-close>Close</button></div><p class="src" role="status" data-ps-msg></p></div>';
    }
    host.onclick = e => {
      const b = e.target.closest("button"); if (!b || !host.contains(b)) return;
      read();
      const d = b.dataset;
      if (d.psNext !== undefined) { state.i = Math.min(STEPS.length - 1, state.i + 1); draw(); }
      else if (d.psBack !== undefined) { state.i = Math.max(0, state.i - 1); draw(); }
      else if (d.psClose !== undefined) h.close?.();
      else if (d.psLoad !== undefined) h.load?.(state.d.opponentVersion || state.d.opponentId);
      else if (d.psPractise) h.practise?.(d.psPractise);
      else if (d.psFinish !== undefined) {
        const m = missing(state.d).filter(s => s === "an opponent" || s === "your plan");
        if (m.length) { host.querySelector("[data-ps-msg]").textContent = "Add " + m.join(", ") + " first."; return; }
        const id = h.save?.(state.d);
        if (!id) host.querySelector("[data-ps-msg]").textContent = "Could not save the playbook.";
      }
    };
    host.oninput = e => {
      if (e.target.dataset.ps === "unverified") host.querySelector('[data-ps="factsVerified"]').checked = false;
      read();
      const check = host.querySelector("[data-ps-check]");
      if (check) check.textContent = PR().readiness(toPlaybook(state.d));
    };
    host.onchange = () => read();
    draw();
    return state;
  }
  const api = {STEPS, practiceFor, toPlaybook, missing, mount};
  if (node) module.exports = api;
  else root.WHPrepSession = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
