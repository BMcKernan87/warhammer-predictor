/* Step through an extracted game record one move at a time (R4).
 * The record comes from the transcript extractor in the Games tab. Later moves,
 * later scores and the final result stay hidden until the player reaches them.
 * The same cursor drives an evidence-based map, with a schematic fallback.
 * Sides are shown by faction only. No player names are read or shown. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const records = node ? require("./game_record.js") : root.WHGameRecord;
  const maps = node ? require("./game_map.js") : root.WHGameMap;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const str = (x, n = 300) => (typeof x === "string" ? x.trim().slice(0, n) : x == null ? "" : String(x).slice(0, n));
  const int = x => (Number.isInteger(x) ? x : Number.isInteger(Number(x)) && String(x).trim() !== "" ? Number(x) : null);
  const side = x => (x === "A" || x === "B" ? x : null);
  const num = x => (x === null || x === undefined || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));

  // Ordered steps: one deployment step, then every event in the order extracted.
  // Deployment-phase or round-0 events come first; otherwise the extractor's order stands.
  function steps(g) {
    const out = [];
    const reserves = (Array.isArray(g?.reserves) ? g.reserves : []).filter(r => r && side(r.side) && str(r.unit))
      .map(r => ({side: r.side, unit: str(r.unit, 120), round: int(r.arrived_round)}));
    out.push({kind: "deploy", eventId:"start", round: 0, side: null, phase: "Deployment", text: str(g?.deployment, 1200), reserves, first: side(g?.first_turn)});
    const events = (Array.isArray(g?.events) ? g.events : []).filter(e => e && (str(e.event) || str(e.unit)));
    const early = e => int(e.round) === 0 || /^deploy/i.test(str(e.phase));
    const ordered = g?.simulation ? events : [...events.filter(early), ...events.filter(e => !early(e))];
    const ids = records?.eventIds(ordered);
    for (const [index,e] of ordered.entries())
      out.push({kind: "event", eventId:ids?.[index] ?? e.eventId, turn:str(e.turn,30), round: Math.max(0, int(e.round) ?? 0), side: side(e.side), phase: str(e.phase, 40) || "Unstated phase",
        unit: str(e.unit, 120), event: str(e.event, 400), target: str(e.target, 120), objective: str(e.objective, 60), result: str(e.result, 200), ts: str(e.ts, 20),
        spatial: e.spatial && typeof e.spatial === "object" ? e.spatial : null});
    return out;
  }
  // What is known when step i is on screen: scores of completed rounds and units
  // destroyed in completed rounds. The final result only at the last step.
  function known(g, list, i) {
    const s = list[i], last = i === list.length - 1, round = s.round;
    const done = r => last || (Number.isInteger(r) && r >= 0 && r < round);
    const vp = {a: 0, b: 0, rounds: 0, partial: false};
    for (const r of Array.isArray(g?.round_vp) ? g.round_vp : []) {
      const n = int(r?.round);
      if (!done(n)) continue;
      const a = num(r.a), b = num(r.b);
      if (a === null || b === null) { vp.partial = true; continue; }
      vp.a += a; vp.b += b; vp.rounds++;
    }
    const destroyed = (Array.isArray(g?.destroyed) ? g.destroyed : []).filter(d => d && side(d.side) && str(d.unit) && done(int(d.round)))
      .map(d => ({side: d.side, unit: str(d.unit, 120), round: int(d.round), by: str(d.by, 120)}));
    const fin = g?.final || {};
    return {round, vp, destroyed, final: last ? {a: num(fin.a), b: num(fin.b), winner: fin.winner ?? null, verified: !!fin.verified, note: str(fin.note, 200)} : null};
  }
  // One boundary for answer choices, visible facts and coaching. Never pass
  // the raw record, unrevealed events or reserve arrival rounds to a coach.
  function units(g, k, cutoff = 0, list = steps(g), frame = null) {
    const seen = new Map();
    const add = u => { const n = str(u, 120).replace(/^\d+\s*x?\s+/i, "").replace(/\s*\(.*\)$/, "").replace(/\s*[x×]\s*\d+$/i, "").trim(); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); };
    for (const u of Array.isArray(g?.armies?.[k]?.list) ? g.armies[k].list : []) add(u);
    for (const u of frame?.units || []) if (u.side === k) add(u.name);
    for (const e of list.slice(1,Math.max(0,cutoff) + 1)) if (e.side === k) add(e.unit);
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }
  function view(g, cutoff = 0, list = steps(g)) {
    const i = Math.min(list.length - 1, Math.max(0,Number.isInteger(cutoff) ? cutoff : 0));
    const frame = maps?.frame(g,list,i);
    const history = list.slice(0,i+1).map(({spatial,reserves,...e}) => reserves
      ? {...e,reserves:reserves.map(({side,unit}) => ({side,unit}))} : e);
    const roster = {}, choices = {};
    for (const k of ["A","B"]) {
      roster[k] = Array.isArray(g.armies?.[k]?.list) ? g.armies[k].list.filter(x => typeof x === "string") : [];
      choices[k] = units(g,k,i,list,frame);
    }
    return {game:g.game, frame, history, known:known(g,list,i), choices, roster};
  }
  function reference(g, rawEvent, mapRevision = "original") {
    const events = (g.events || []).filter(e => e && (str(e.event) || str(e.unit)));
    const early = e => int(e.round) === 0 || /^deploy/i.test(str(e.phase));
    const ordered = g.simulation ? events : [...events.filter(early),...events.filter(e => !early(e))];
    const list = steps(g), at = ordered.indexOf(rawEvent) + 1;
    if (!at || !records) return null;
    return {...records.identity(g), mapRevision, eventId:list[at].eventId, cutoffId:list[at-1].eventId};
  }
  const norm = s => str(s, 200).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  function matches(guess, actual) {
    const a = norm(guess), b = norm(actual);
    return !!a && !!b && (a === b || a.includes(b) || b.includes(a));
  }
  function label(g, k) { return k ? str(g?.armies?.[k]?.faction, 60) || "Army " + k : "Both armies"; }

  function render(el, g, opts = {}) {
    if (!el || !g) return null;
    const list = steps(g), names = {A: label(g, "A"), B: label(g, "B")};
    const rounds = [...new Set(list.map(s => s.round))].sort((a, b) => a - b);
    let allowed;
    let i = 0, guessing = !!opts.guess, pending = null, focusUnit = null;
    const tally = {tried: 0, unit: 0};
    el.innerHTML = `<div class="pip-stepper" tabindex="0" aria-label="Step through the moves">
      <p class="src">One move at a time, in the order the transcript describes them. The map follows the revealed move; missing positions stay unknown. Later moves, scores and the result stay hidden within this replay until you reach them. Use the arrow keys or the buttons.</p>
      <label class="pip-out"><input type="checkbox" data-step-guess ${guessing ? "checked" : ""}> Guess each move before it is shown</label>
      <div class="coach-bar" role="group" aria-label="Move controls">
        <button type="button" class="lnk" data-step-go="first">Start</button>
        <button type="button" class="lnk" data-step-go="prev">Previous</button>
        <button type="button" class="go sm" data-step-go="next">Next move</button>
        <button type="button" class="lnk" data-step-go="last">End</button>
      </div>
      <div class="pip-step-rounds" role="group" aria-label="Jump to a round">${rounds.map(r => `<button type="button" class="lnk" data-step-round="${r}">${r ? "Round " + r : "Deployment"}</button>`).join("")}</div>
      <label>Replay step<input type="range" data-step-seek min="0" max="${list.length - 1}" value="0" aria-label="Replay step"></label>
      <div data-step-body aria-live="polite"></div>
      <div data-step-map></div>
      <div data-step-known></div>
    </div>`;
    const box = el.querySelector(".pip-stepper"), body = box.querySelector("[data-step-body]"), info = box.querySelector("[data-step-known]");
    const who = k => (k ? esc(names[k]) : "");
    function card(s) {
      if (s.kind === "deploy")
        return `<h4>Deployment${s.first ? " · " + who(s.first) + " takes the first turn" : ""}</h4><p>${esc(s.text || "The transcript did not describe deployment.")}</p>` +
          (s.reserves.length ? `<p><b>Held back</b> · ${s.reserves.map(r => esc(r.unit) + " (" + who(r.side) + ")").join(" · ")}</p>` : "");
      return `<h4>${s.round ? "Round " + s.round : "Before the game"} · ${who(s.side) || "Side not stated"} · ${esc(s.phase)}</h4>
        <p><b>${esc(s.unit || "Unit not stated")}</b> ${esc(s.event)}</p>
        ${s.target || s.objective ? `<p class="src">${s.target ? "Target · " + esc(s.target) : ""}${s.target && s.objective ? " · " : ""}${s.objective ? "Objective · " + esc(s.objective) : ""}</p>` : ""}
        ${s.result ? `<p><b>Result</b> · ${esc(s.result)}</p>` : ""}${s.ts ? `<p class="src">Transcript time ${esc(s.ts)}</p>` : ""}`;
    }
    function guessCard(s) {
      const options = allowed.choices[s.side] || [];
      return `<h4>Next · ${s.round ? "Round " + s.round : "Before the game"} · ${who(s.side) || "Side not stated"} · ${esc(s.phase)}</h4>
        <p>Which unit acts next, and what does it do?</p>
        <label>Unit<select data-step-unit><option value="">Pick a unit</option>${options.map(u => `<option>${esc(u)}</option>`).join("")}<option value="?">Something else</option></select></label>
        <label>What it does<input data-step-plan maxlength="200" placeholder="Moves onto, shoots, charges…"></label>
        <div class="coach-bar"><button type="button" class="go sm" data-step-reveal>Show the move</button></div>`;
    }
    function knownHTML(k) {
      const s = list[i];
      const vp = k.vp.rounds ? `${esc(names.A)} ${k.vp.a} · ${esc(names.B)} ${k.vp.b} after ${k.vp.rounds} round${k.vp.rounds === 1 ? "" : "s"}${k.vp.partial ? " (some rounds not stated)" : ""}` : "No completed round scores yet";
      const lost = k.destroyed.length ? k.destroyed.map(d => `${esc(d.unit)} (${who(d.side)}, round ${d.round ?? "?"})`).join(" · ") : "None yet";
      const fin = k.final ? `<p><b>Result</b> · ${k.final.a !== null ? esc(names.A) + " " + k.final.a + " · " + esc(names.B) + " " + k.final.b : "Final score not stated"}${k.final.winner ? " · winner " + (k.final.winner === "draw" ? "draw" : who(k.final.winner)) : ""}${k.final.verified ? "" : " (unverified)"}${k.final.note ? " · " + esc(k.final.note) : ""}</p>` : "";
      const t = tally.tried ? `<p class="src">Your guesses · unit right ${tally.unit} of ${tally.tried}. The players' move is not always the best one.</p>` : "";
      return `<p class="src">Move ${i + 1} of ${list.length}${s.round ? " · round " + s.round : ""}</p><p><b>Score</b> · ${vp}</p><p><b>Destroyed in earlier rounds</b> · ${lost}</p>${fin}${t}`;
    }
    function drawMap(restoreFocus = null) {
      const host = box.querySelector("[data-step-map]");
      if (!root.WHGameMap || !root.WHGameMapView) { host.textContent = "The map viewer is unavailable in this build."; return; }
      const frame = allowed.frame;
      const scrolls = () => [...host.querySelectorAll(".pip-gmap-roster,.pip-gmap-tray-list")];
      const offsets = restoreFocus ? scrolls().map(p => p.scrollTop) : [];
      const selector = "[data-game-map-unit]";
      const active = restoreFocus ? [...host.querySelectorAll(selector)].indexOf(restoreFocus) : -1;
      if (focusUnit && !frame.units.some(u => u.id === focusUnit)) focusUnit = null;
      host.innerHTML = root.WHGameMapView.render(frame, {focus: focusUnit || frame.action?.actorId});
      host.dataset.mapStep = String(i);
      if (restoreFocus) {
        scrolls().forEach((p,n) => { p.scrollTop = offsets[n] || 0; });
        host.querySelectorAll(selector)[active]?.focus({preventScroll:true});
      }
    }
    function draw(focus) {
      allowed = view(g,i,list);
      const s = allowed.history[i];
      if (pending !== null) {
        body.innerHTML = guessCard(list[pending]);
        body.querySelector("[data-step-reveal]").onclick = reveal;
      } else body.innerHTML = card(s);
      info.innerHTML = knownHTML(allowed.known);
      drawMap();
      const seek = box.querySelector("[data-step-seek]");
      seek.value = String(i); seek.setAttribute("aria-valuetext", "Move " + (i + 1) + " of " + list.length);
      for (const b of box.querySelectorAll("[data-step-round]")) b.setAttribute("aria-pressed", String(+b.dataset.stepRound === s.round));
      box.querySelector('[data-step-go="prev"]').disabled = i === 0 && pending === null;
      box.querySelector('[data-step-go="next"]').disabled = i === list.length - 1 || pending !== null;
      if (focus) (body.querySelector("select") || box).focus({preventScroll: true});
    }
    function reveal() {
      const s = list[pending], pick = body.querySelector("[data-step-unit]").value;
      if (pick && pick !== "?") { tally.tried++; if (matches(pick, s.unit)) tally.unit++; }
      const plan = body.querySelector("[data-step-plan]").value.trim();
      i = pending; pending = null; draw(false);
      body.insertAdjacentHTML("afterbegin", `<p class="src" data-step-verdict>${pick && pick !== "?" ? (matches(pick, s.unit) ? "You named the unit." : "Not the unit you picked (" + esc(pick) + ").") : "No unit picked."}${plan ? " Your plan · " + esc(plan) : ""}</p>`);
      box.focus({preventScroll: true});
    }
    function go(to) {
      if (pending !== null && to === "prev") { pending = null; draw(false); return; }
      if (pending !== null && to !== "next") pending = null;
      if (to === "first") i = 0;
      else if (to === "last") i = list.length - 1;
      else if (to === "prev") i = Math.max(0, i - 1);
      else if (to === "next") {
        if (i >= list.length - 1) return;
        if (guessing && list[i + 1].kind === "event") { pending = i + 1; draw(true); return; }
        i++;
      } else if (typeof to === "number") i = Math.max(0, Math.min(list.length - 1, to));
      draw(false);
    }
    box.addEventListener("click", e => {
      const unit = e.target.closest("[data-game-map-unit]");
      if (unit && box.contains(unit)) { focusUnit = unit.dataset.gameMapUnit; drawMap(unit); return; }
      const b = e.target.closest("button");
      if (!b || !box.contains(b)) return;
      if (b.dataset.stepGo) go(b.dataset.stepGo);
      else if (b.dataset.stepRound !== undefined) go(list.findIndex(s => s.round === +b.dataset.stepRound));
    });
    box.querySelector("[data-step-seek]").oninput = e => { focusUnit = null; go(Number(e.target.value)); };
    box.querySelector("[data-step-guess]").onchange = e => { guessing = e.target.checked; if (!guessing && pending !== null) { pending = null; draw(false); } };
    box.addEventListener("keydown", e => {
      const unit = e.target.closest("[data-game-map-unit]");
      if (unit && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); focusUnit = unit.dataset.gameMapUnit; drawMap(unit); return; }
      if (e.target.closest("input,select,textarea")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go("next"); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go("prev"); }
      else if (e.key === "Home") { e.preventDefault(); go("first"); }
      else if (e.key === "End") { e.preventDefault(); go("last"); }
    });
    draw(false);
    return {steps: list, go, at: () => i, pending: () => pending, tally: () => ({...tally})};
  }
  const api = {steps, known, units, matches, view, reference, render};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameStepper = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
