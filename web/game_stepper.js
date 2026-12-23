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
    const initial = g?.simulation && g.vtt?.initial;
    const score = e => g?.simulation && Number.isFinite(e.score?.a) && Number.isFinite(e.score?.b)
      ? {a:e.score.a,b:e.score.b} : null;
    // A resolved simulation may supply a CP snapshot for this frame, including zero.
    const resourceSnapshot = e => {
      const cp = e.resources;
      return g.simulation && [1,2].includes(g.vtt?.version) && cp &&
        [cp.a,cp.b].every(n => Number.isInteger(n) && n >= 0 && n <= 10000)
        ? {commandPoints:{a:cp.a,b:cp.b}} : {};
    };
    if (initial) out.push({kind:"opening",eventId:"start",phase:str(initial.phase,40),turn:side(initial.turn),
      round:int(initial.round),side:side(initial.side),score:score(initial),unit:str(initial.unit,120),
      event:str(initial.event,400),result:str(initial.result,8000),spatial:initial.spatial,...resourceSnapshot(initial)});
    else out.push({kind: "deploy", eventId:"start", round: 0, side: null, phase: "Deployment", text: str(g?.deployment, 1200), reserves, first: side(g?.first_turn)});
    const events = (Array.isArray(g?.events) ? g.events : []).filter(e => e && (str(e.event) || str(e.unit)));
    const early = e => int(e.round) === 0 || /^deploy/i.test(str(e.phase));
    const ordered = g?.simulation ? events : [...events.filter(early), ...events.filter(e => !early(e))];
    const ids = records?.eventIds(ordered);
    for (const [index,e] of ordered.entries())
      out.push({kind: "event", eventId:ids?.[index] ?? e.eventId, turn:str(e.turn,30), round: Math.max(0, int(e.round) ?? 0), side: side(e.side), phase: str(e.phase, 40) || "Unstated phase",
        unit: str(e.unit, 120), event: str(e.event, 400), target: str(e.target, 120), objective: str(e.objective, 60), result: str(e.result, g?.simulation ? 8000 : 200), score:score(e), ts: str(e.ts, 20),
        spatial: e.spatial && typeof e.spatial === "object" ? e.spatial : null,...resourceSnapshot(e)});
    return out;
  }
  // Keep the original evidence intact. Two mentions of the same round
  // are corroboration, never extra points. A dispute affects only that side.
  function roundScores(g, through = () => true) {
    const rows = new Map();
    for (const raw of Array.isArray(g?.round_vp) ? g.round_vp : []) {
      const n = int(raw?.round);
      if (!Number.isSafeInteger(n) || n < 1 || !through(n)) continue;
      if (!rows.has(n)) rows.set(n,{a:new Set(),b:new Set()});
      for (const side of ["a","b"]) {
        const value = raw[side];
        if ((typeof value === "number" || (typeof value === "string" && value.trim())) &&
            Number.isFinite(+value)) rows.get(n)[side].add(+value);
      }
    }
    const unique = values => values.size===1 ? [...values][0] : null;
    return [...rows].sort(([x],[y]) => x-y).map(([round,{a,b}]) => ({
      round,a:unique(a),b:unique(b),conflict:a.size>1 || b.size>1
    }));
  }
  // What is known when step i is on screen: scores of completed rounds and units
  // destroyed in completed rounds. The final result only at the last step.
  function known(g, list, i) {
    const s = list[i], last = i === list.length - 1, round = s.round;
    const done = r => last || (Number.isInteger(r) && r >= 0 && r < round);
    const totals = roundScores(g,done);
    const vp = {a:0,b:0,rounds:totals.length,partial:false};
    for (const side of ["a","b"]) {
      const values = totals.map(row => row[side]).filter(v => v!==null);
      if (values.length < totals.length) vp.partial = true;
      vp[side] = totals.length && !values.length ? null : values.reduce((a,b)=>a+b,0);
    }
    const conflicts = totals.filter(row => row.conflict).map(row => row.round);
    if (conflicts.length) vp.conflicts = conflicts;
    const destroyed = (Array.isArray(g?.destroyed) ? g.destroyed : []).filter(d => d && side(d.side) && str(d.unit) && done(int(d.round)))
      .map(d => ({side: d.side, unit: str(d.unit, 120), round: int(d.round), by: str(d.by, 120)}));
    if (s.score) Object.assign(vp,{...s.score,snapshot:true,partial:false});
    const fin = g?.final || {};
    return {round, vp, destroyed, ...(s.commandPoints ? {commandPoints:{...s.commandPoints}} : {}),
      final: last ? {a: num(fin.a), b: num(fin.b), winner: fin.winner ?? null, verified: !!fin.verified, note: str(fin.note, 200)} : null};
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
  const aliases = new Map([["meganobz with nazdreg","meganobz"]]);
  function norm(value) {
    const key = str(value,200).toLowerCase().replace(/^\d+\s*x?\s+/,"")
      .replace(/\s*(?:[x×]\s*\d+|\(\d+\))$/,"").replace(/[^a-z0-9]+/g," ").trim();
    return aliases.get(key) || key;
  }
  const matches = (guess,actual) => !!norm(guess) && norm(guess) === norm(actual);
  // Badges refer to the already visible board, never identities from a later event.
  function guessUnits(visible,side) {
    if (!visible.frame) return (visible.choices[side] || []).map(name => ({id:name,name,label:name}));
    return visible.frame.units.map((u,i) => ({...u,label:"#"+(i+1)+" · "+u.name})).filter(u => u.side===side);
  }
  function gradeGuess(visible,action,pick) {
    const choices = guessUnits(visible,action.side);
    if (!choices.some(u => u.id===pick)) return null;
    const id = action.spatial?.unitId;
    const actual = choices.filter(u => id ? u.id===id : matches(u.name,action.unit));
    return actual.length===1 ? actual[0].id===pick : null;
  }
  function label(g, k) { return k ? str(g?.armies?.[k]?.faction, 60) || "Army " + k : "Both armies"; }

  function decisions(list) {
    const actions = list.map((s,n) => n && s.side && s.unit && !/^(scoring|end of turn)$/i.test(s.phase) ? n : 0).filter(Boolean);
    return actions.length ? actions : list.slice(1).map((_,i) => i+1);
  }
  function timestamp(s,g) {
    if (!s.ts) return "";
    const label = "Transcript time " + esc(s.ts);
    try {
      const url = new URL(g.source_url), time = s.ts.replace(/^\[|\]$/g,"");
      if (url.protocol === "https:" && /^(www\.)?(youtube\.com|youtu\.be)$/.test(url.hostname) &&
          /^\d{1,3}:[0-5]\d(?::[0-5]\d)?$/.test(time)) {
        url.searchParams.set("t",time.split(":").reduce((a,n) => 60*a + Number(n),0) + "s");
        return '<a href="' + esc(url.href) + '" rel="noreferrer" target="_blank">' + label + '</a>';
      }
    } catch { /* transcript without a source URL */ }
    return label;
  }
  function render(el, source, opts = {}) {
    const review = opts.review;
    let g = review ? review.reviewed() : source;
    if (!el || !g) return null;
    const list = steps(g), names = {A: label(g, "A"), B: label(g, "B")};
    const rounds = [...new Set(list.map(s => s.round))].sort((a, b) => a - b);
    const identity = records?.identity(source);
    const guide = opts.practice && opts.guide && identity && root.WHGameGuide;
    const offered = [];
    const inspect = (at,id) => root.WHGameModels?.inspect(source,at,id);
    const scan = from => guide.next(from,list.length-1,offered,n => view(g,n,list),inspect,opts.guideSide,opts.guideSkill);
    // M6: open at a pause you have not answered in this replay when one exists (WHGameGuide.fresh)
    const answered = guide && guide.answeredIn ? guide.answeredIn(source.game,identity) : null;
    const scanFresh = from => guide.fresh ? guide.fresh(from,list.length-1,offered,n => view(g,n,list),inspect,opts.guideSide,opts.guideSkill,
      answered && (p => answered(list[p.index+1]?.eventId,p.scenarioId))) : scan(from);
    const opening = guide && opts.guide === true && scanFresh(0);
    const reviewing = guide && typeof opts.guide === "string";
    const sessionId = guide && (reviewing ? opts.guide : guide.newSession());
    let skipped = 0;
    const targets = guide && (opening || reviewing) ? [] : decisions(list);
    const practice = !!opts.practice && !!root.WHGameDecision && (guide ? !!(opening || reviewing) : targets.length > 0);
    let allowed, decision, timer = null, destroyed = false, pausedAt = null;
    const ref = n => ({...identity, mapRevision:review?.current.id || "original",
      eventId:list[n].eventId, cutoffId:list[n-1]?.eventId || "start"});
    let i = 0, guessing = !!opts.guess, pending = null, focusUnit = null;
    const tally = {tried: 0, unit: 0};
    const revealed = new Set([0]), drafts = new Map();
    let skipTo = null;
    function rememberGuess() {
      if (pending!==null) drafts.set(pending,{unit:body.querySelector("[data-step-unit]").value,
        plan:body.querySelector("[data-step-plan]").value});
    }
    el.innerHTML = `<div class="pip-stepper" tabindex="0" aria-label="Step through the moves">
      ${practice ? '<p class="src" data-practice-heading>Decision practice · The map stops before the action. Commit a plan to reveal it.</p><div data-decision></div>' :
        guide ? '<p role="status">No supported pause here. Study the recording and check any missing placements.</p>' : ""}
      <div data-study>
      <p class="src">One action at a time, in the order recorded. The map follows the revealed move; missing positions stay unknown. Later moves, scores and the result stay hidden within this replay until you reach them. Use the arrow keys or the buttons.</p>
      <label class="pip-out"><input type="checkbox" data-step-guess ${guessing ? "checked" : ""}> Guess each move before it is shown</label>
      <div class="coach-bar" role="group" aria-label="Move controls">
        <button type="button" class="lnk" data-step-go="first">Start</button>
        <button type="button" class="lnk" data-step-go="prev">Previous</button>
        <button type="button" class="go sm" data-step-go="next">Next move</button>
        <button type="button" class="lnk" data-step-go="last">End</button>
      </div>
      <div class="pip-step-rounds" role="group" aria-label="Jump to a round">${rounds.map(r => `<button type="button" class="lnk" data-step-round="${r}">${r ? "Round " + r : "Deployment"}</button>`).join("")}</div>
      <label>Replay step<input type="range" data-step-seek min="0" max="${list.length - 1}" value="0" aria-label="Replay step"></label>
      <details data-step-flow><summary>Decision stops and playback</summary>
        <div class="coach-bar">
          <button type="button" class="lnk" data-stop="back">Previous decision</button>
          <button type="button" class="lnk" data-stop="forward">Next decision</button>
          <button type="button" class="lnk" data-stop="compare">Before this action</button>
          <button type="button" class="lnk" data-play>Play</button>
          <label>Time per action<select data-speed><option value="4500">Slow</option><option value="2300" selected>Normal</option><option value="900">Fast</option></select></label>
        </div>
        <label>Round, turn and phase<select data-phase></select></label>
        ${source.simulation && root.WHGameModels?.routes && root.WHGameInterchange?.matchesVersion(source.game,source.vtt) ?
          '<button type="button" class="lnk" data-study-routes>Study next pair of routes</button><span class="src" data-route-status role="status"></span>' : ""}
        <div class="coach-bar"><button type="button" class="go sm" data-practise>Practise the next action</button>
        <button type="button" class="lnk" data-branch-next>Try an alternative</button>
        <button type="button" class="lnk" data-bookmark>Bookmark next action</button></div>
      </details>
      </div>
      <div data-step-body aria-live="polite"></div>
      <div data-step-known></div>
      <div data-camera-host></div>
      <div data-step-map></div>
      <div data-editor></div><div class="src" role="status" data-save-status></div>
      <div data-conflict></div>
    </div>`;
    const box = el.querySelector(".pip-stepper"), body = box.querySelector("[data-step-body]"), info = box.querySelector("[data-step-known]");
    const camera = root.WHGameCamera?.create(box.querySelector("[data-camera-host]"));
    const frameReview = !practice && !source.simulation && review ? (root.WHReplayAssets?.frames() ?? root.WHGameFrameReview?.session()) : null;
    const phases = box.querySelector("[data-phase]"), play = box.querySelector("[data-play]");
    let editorUI, inspector;
    const controls = box.querySelector("[data-study]"), status = box.querySelector("[data-save-status]");
    if (practice) controls.remove();
    const routeJump = box.querySelector("[data-study-routes]"), routeStatus = box.querySelector("[data-route-status]");
    function updateRouteJump() {
      if (!routeJump) return;
      routeJump.disabled = guessing || i === list.length-1;
      routeStatus.textContent = guessing ? "Turn off guessing to jump ahead." : "";
    }
    // Scanning later frames is an explicit Study action. Never offer future
    // unit names, numbers or even pair counts to a player making a guess.
    if (routeJump) routeJump.onclick = () => {
      if (destroyed || guessing || pending !== null) return;
      stop();
      for (let n = i+1; n < list.length; n++) {
        const event = source.events[n-1], id = event?.spatial?.unitId;
        if (!id || !Array.isArray(event.modelChanges)) continue;
        const models = event.modelChanges.find(c => c?.unitId === id)?.models;
        if (!Array.isArray(models) || models.filter(m => m?.path && m.hp > 0).length < 2) continue;
        if (root.WHGameModels.routes(root.WHGameModels.inspect(source,n,id)).length < 2) continue;
        // Follow the revealed actor. Pinning it would hint at the next
        // mover after rewinding and turning guessing back on.
        focusUnit = null;
        go(n);
        if (inspector?.unitId !== id || !inspector.view.compareRoutes) break;
        inspector.view.compareRoutes();
        openInspector();
        return;
      }
      routeStatus.textContent = "No later move has two recorded model paths. Try again from Start.";
    };
    const who = k => (k ? esc(names[k]) : "");
    function card(s) {
      if (s.kind === "deploy")
        return `<h4>Deployment${s.first ? " · " + who(s.first) + " takes the first turn" : ""}</h4><p>${esc(s.text || "The transcript did not describe deployment.")}</p>` +
          (s.reserves.length ? `<p><b>Held back</b> · ${s.reserves.map(r => esc(r.unit) + " (" + who(r.side) + ")").join(" · ")}</p>` : "");
      return `<h4>${s.round ? "Round " + s.round : "Before the game"} · ${who(s.side) || "Side not stated"} · ${esc(s.phase)}${s.turn ? " · Turn " + esc(s.turn) : ""}</h4>
        <p><b>${esc(s.unit || "Unit not stated")}</b> ${esc(s.event)}</p>
        ${s.target || s.objective ? `<p class="src">${s.target ? "Target · " + esc(s.target) : ""}${s.target && s.objective ? " · " : ""}${s.objective ? "Objective · " + esc(s.objective) : ""}</p>` : ""}
        ${s.result ? `<p><b>Result</b> · ${esc(s.result)}</p>` : ""}${s.ts ? `<p class="src">${guide && practice ? "Transcript time "+esc(s.ts) : timestamp(s,g)}</p>` : ""}`;
    }
    function guessCard(s) {
      const options = guessUnits(allowed,s.side);
      return `<h4>Next · ${s.round ? "Round " + s.round : "Before the game"} · ${who(s.side) || "Side not stated"} · ${esc(s.phase)}</h4>
        <p>Which unit acts next, and what does it do?</p>
        <label>Unit<select data-step-unit><option value="">Pick a unit</option>${options.map(u => `<option value="${esc(u.id)}">${esc(u.label)}</option>`).join("")}<option value="?">Something else</option></select></label>
        <label>What it does<input data-step-plan maxlength="200" placeholder="Moves onto, shoots, charges…"></label>
        <div class="coach-bar"><button type="button" class="go sm" data-step-reveal>Show the move</button>
          <button type="button" class="lnk" data-step-skip>Skip ungraded</button>
          <button type="button" class="lnk" data-step-cancel>Cancel</button></div>`;
    }
    function knownHTML(k) {
      const s = list[i];
      const vp = k.vp.snapshot ? `Simulation · ${esc(names.A)} ${k.vp.a ?? "—"} · ${esc(names.B)} ${k.vp.b ?? "—"} at this step` : k.vp.rounds ? `${esc(names.A)} ${k.vp.a ?? "—"} · ${esc(names.B)} ${k.vp.b ?? "—"} after ${k.vp.rounds} round${k.vp.rounds === 1 ? "" : "s"}${k.vp.partial ? " (partial totals · — means unknown)" : ""}` : "No completed round scores yet";
      const review = k.vp.conflicts ? " · Review conflicting scores for round "+k.vp.conflicts.join(", ")+". Disputed points excluded." : "";
      const lost = k.destroyed.length ? k.destroyed.map(d => `${esc(d.unit)} (${who(d.side)}, round ${d.round ?? "?"})`).join(" · ") : "None yet";
      const fin = k.final ? `<p><b>Result</b> · ${k.final.a !== null ? esc(names.A) + " " + k.final.a + " · " + esc(names.B) + " " + k.final.b : "Final score not stated"}${k.final.winner ? " · winner " + (k.final.winner === "draw" ? "draw" : who(k.final.winner)) : ""}${k.final.verified ? "" : " (unverified)"}${k.final.note ? " · " + esc(k.final.note) : ""}</p>` : "";
      const t = tally.tried ? `<p class="src">Your guesses · unit right ${tally.unit} of ${tally.tried}. The players' move is not always the best one.</p>` : "";
      return `<p class="src">Move ${i + 1}${guide && practice ? "" : " of "+list.length}${s.round ? " · round " + s.round : ""}</p><p><b>Score</b> · ${vp}${review}</p>${k.vp.snapshot ? "" : `<p><b>Destroyed in earlier rounds</b> · ${lost}</p>`}${fin}${t}`;
    }
    function openInspector() {
      stop();
      const details = inspector.panel.querySelector("[data-model-inspector]");
      details.open = true;
      details.querySelector("summary").focus({preventScroll:true});
      details.scrollIntoView?.({block:"start"});
    }
    // Unit corrections affect the group map only. The lesson always uses the
    // recorded formation at the revealed cursor, even during a pending guess.
    function drawModels(host, unitId) {
      if (!source.simulation || !root.WHGameModels || !root.WHGameModelView) return;
      const prior = inspector;
      const mapRevision = review?.current.id || "original";
      // Starting a guess removes an earlier explicit reveal from this inspector.
      const exposed = pending !== null && prior?.panel.querySelector("[data-move-recorded]:disabled");
      // Group corrections invalidate pinned plans, but leave the source-only
      // formation, loss and route exercises open on their unchanged models.
      const changedPlan = prior && prior.mapRevision !== mapRevision &&
        prior.panel.querySelector("[data-move-drill],[data-sequence-drill]");
      if (changedPlan || exposed || !prior || prior.step !== i || prior.unitId !== unitId) {
        inspector = null;
        const snapshot = root.WHGameModels.inspect(source,i,unitId);
        if (!snapshot || snapshot.reason) return snapshot;
        const panel = el.ownerDocument.createElement("div");
        const sameUnit = prior?.unitId === unitId;
        const at = snapshot.step;
        const valid = () => !destroyed && inspector?.panel === panel && at === i &&
          inspector.mapRevision === (review?.current.id || "original");
        // Keep the hidden action behind a callback. Neither its actor nor
        // its recorded destination is used to select a default trial.
        const movement = !practice && list[at+1] ? {
          saved:() => valid() ? (root.WHRecord?.branches?.(source.game,ref(at+1)) || [])
            .filter(b => b.plan.kind === "formation" && b.plan.unitId === unitId).map(b => b.plan.trial) : [],
          save:trial => valid() && root.WHRecord?.saveBranch?.(source.game,ref(at+1),{kind:"formation",unitId,trial}),
          saveSequence:plan => valid() && plan?.kind === "sequence" && plan.unitId === unitId &&
            root.WHRecord?.saveBranch?.(source.game,ref(at+1),plan),
          reveal:() => {
            if (!valid() || pending !== null) return "Finish the pending guess before revealing the next action.";
            const next = list[at+1], id = next.spatial?.unitId;
            mark(at+1);
            const actor = !id ? "No acting formation identified." : id !== unitId ? "A different unit acted." : "This unit acted.";
            const pos = id === unitId && root.WHGameModels.inspect(source,at+1,id)?.models?.filter(m => m.hp > 0);
            const centre = pos?.length ? [0,1].map(j => (pos.reduce((sum,m) => sum+m.pos[j],0)/pos.length).toFixed(2)+"″").join(", ") : "";
            return [actor,next.unit,next.event,centre ? "Recorded centre after this action ("+centre+")" : "No matching measured endpoint."].filter(Boolean).join(" · ");
          }
        } : null;
        // Source events on simulations stay in original frame order.
        const frame = at ? source.events[at-1] : source.vtt?.initial;
        const observed = {mission:source.vtt?.mission,round:list[at].round,phase:list[at].phase,
          turn:list[at].turn,kind:frame?.kind};
        const view = root.WHGameModelView.mount(panel,snapshot,{
          phase:list[i].phase, movement, observed,
          open:prior?.view.open,
          // Capture the revealed step. A pending guess must not advance the exercise.
          terrain:source.spatial.terrain,
          saveDetour:!practice && root.WHRecord?.saveDetour && ((trial,cue) => {
            if (destroyed || inspector?.panel !== panel || i !== snapshot.step) return null;
            return root.WHRecord.saveDetour(source.game,{...identity,mapRevision:review?.current.id || "original",
              cutoffId:list[i].eventId},unitId,trial,cue);
          }),
          screen:root.WHGameScreen && (() => root.WHGameScreen.read(source,snapshot.step,unitId)),
          objectiveId:sameUnit ? prior?.view.chosenObjectiveId : undefined,
          modelId:sameUnit ? prior?.view.chosenModelId : undefined
        });
        if (!view) return;
        panel.addEventListener("focusin",stop);
        panel.addEventListener("click",stop);
        inspector = {view,panel,unitId,step:i,snapshot,mapRevision};
      } else inspector.mapRevision = mapRevision;
      const {panel} = inspector;
      host.querySelector(".pip-gmap-layout").after(panel);
      const link = el.ownerDocument.createElement("button");
      link.type = "button"; link.className = "lnk"; link.dataset.inspectModels = "";
      link.textContent = "Inspect models";
      link.onclick = openInspector;
      host.querySelector(".pip-gmap-detail").append(link);
      return inspector.snapshot;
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
      const selected = focusUnit || frame.action?.actorId;
      host.innerHTML = root.WHGameMapView.render(frame, {focus:selected});
      if (source.simulation && root.WHGameInterchange) {
        const snapshot = drawModels(host,selected);
        host.insertAdjacentHTML("beforeend",root.WHGameInterchange.details(source,i,selected,snapshot));
      }
      host.dataset.mapStep = String(i);
      camera?.update(host,frame,focusUnit);
      if (restoreFocus) decision?.select(focusUnit);
      if (!practice && review && root.WHGameMapEditor) {
        editorUI?.destroy();
        const editor = box.querySelector("[data-editor]");
        const versions = review.versions(), conflict = box.querySelector("[data-conflict]");
        const changed = versions.length && !versions.some(v => v.id === review.current.id);
        conflict.replaceChildren();
        status.textContent = review.message;
        if (versions.length > 1 || changed) {
          conflict.innerHTML = '<p>Another map was saved. Inspect a copy before choosing which to continue.</p>';
          versions.forEach((v,n) => {
            const b = el.ownerDocument.createElement("button");
            b.className = "lnk"; b.type = "button";
            b.textContent = "View copy " + (n+1) + " · " + new Date(v.at).toLocaleString() + " · " + v.edits.observations.length + " edits";
            b.onclick = () => amend(() => review.select(v));
            conflict.append(b);
          });
          if (!changed) {
            const b = el.ownerDocument.createElement("button");
            b.className = "go sm"; b.type = "button"; b.textContent = "Continue with this copy";
            b.onclick = () => amend(() => review.resolve(review.current));
            conflict.append(b);
          }
        }
        if (pending !== null || changed || versions.length > 1) {
          frameReview?.clear();
          editor.replaceChildren();
        }
        else editorUI = root.WHGameMapEditor.mount(editor,{mapHost:host,frame,focus:focusUnit,step:list[i],
          frameReview,stop,
          edits:review.current.edits,canUndo:review.canUndo,canRedo:review.canRedo,
          save:edits => amend(() => review.save(edits,list[i])),undo:() => amend(review.undo),redo:() => amend(review.redo)});
      }
      if (restoreFocus) {
        scrolls().forEach((p,n) => { p.scrollTop = offsets[n] || 0; });
        host.querySelectorAll(selector)[active]?.focus({preventScroll:true});
      }
    }
    function amend(fn) {
      stop();
      try {
        const pendingWrite = fn();
        g = review.reviewed();
        draw(false);
        status.scrollIntoView?.({block:"nearest"});
        pendingWrite?.then(() => { status.textContent = review.message; });
      } catch (err) { draw(false); status.textContent = err.message; }
    }
    function mark(n) {
      if (!identity || !n) return;
      root.WHGameDecision?.seen(g.game,n === list.length-1 ? {...ref(n),eventId:"all"} : ref(n));
    }
    const study = opts.study && (() => { if (!destroyed) opts.study(i,review?.current.id || "original"); });
    function debrief() {
      if (destroyed) return;
      decision = null;
      for (const child of box.children) if (!child.hasAttribute("data-decision")) child.hidden = true;
      const host = box.querySelector("[data-decision]");
      guide.review(host,{game:g.game,ref:identity,mapRevision:review?.current.id || "original",
        sessionId,list,skipped,study,read:n => view(g,n,list),retry({target,r}) {
          if (destroyed || target < 1) return;
          const at = target-1;
          const pause = guide.suggest(view(g,at,list),[],id => inspect(at,id),r.guide.scenarioId,r.side);
          if (!pause) {
            host.querySelector("h3").textContent = "Restore the original replay and map to retry this pause.";
            return;
          }
          offer({...pause,index:at},r.guide);
        }});
      el.closest("#replay-open")?.scrollIntoView?.({block:"start"});
    }
    function offer(pause,resume) {
      if (destroyed) return;
      if (!pause) return debrief();
      if (!resume) offered.push(pause);
      const pin = resume || {sessionId,scenarioId:pause.scenarioId,ordinal:offered.length};
      const advance = !resume && offered.length < 3 ? () => offer(scanFresh(pause.index+1)) : null;
      const skip = () => {
        if (!resume) skipped++;
        (advance || debrief)();
      };
      // Discard selections and measurements carried over from a later step
      // when a saved review jumps back to a blind prompt.
      focusUnit = null;
      inspector = null;
      for (const child of box.children) child.hidden = false;
      box.querySelector("[data-practice-heading]").textContent =
        "Guided practice · Plan from the visible evidence. Commit to reveal the next action.";
      if (pause.index) mark(pause.index);
      practise(pause.index+1,null,{pause,pin,resume,skip,advance,finish:debrief,study});
    }
    function practise(n, branch, guided) {
      if (destroyed || !list[n]) return;
      i = n-1;
      draw(false);
      const {side,phase,round} = guided ? {...allowed.history[i],side:guided.pause.side} : list[n];
      const next = !guided && targets.find(j => j > n);
      decision = root.WHGameDecision.mount(box.querySelector("[data-decision]"), {
        view:allowed,ref:ref(n),prompt:{side,phase,round},branch,guide:guided,
        reveal() {
          if (destroyed) return null;
          i = n; draw(false); mark(n);
          body.innerHTML = timestamp(list[i],g); body.hidden = !body.innerHTML;
          return allowed;
        },
        retry:guided ? null : () => practise(n), next:next ? () => practise(next) : null
      });
      const focus = box.querySelector('[data-branch-panel][open] [data-branch-field="unitId"]') ||
        box.querySelector('[data-decision-plan] [name="unitId"]');
      focus?.focus({preventScroll:true});
      el.closest("#replay-open")?.scrollIntoView?.({block:"start"});
    }
    function draw(focus) {
      allowed = view(g,i,list);
      const s = allowed.history[i];
      body.hidden = false;
      if (pending !== null) {
        body.innerHTML = guessCard(list[pending]);
        body.querySelector("[data-step-reveal]").onclick = reveal;
        const draft = drafts.get(pending);
        if (draft) {
          body.querySelector("[data-step-unit]").value = draft.unit;
          body.querySelector("[data-step-plan]").value = draft.plan;
        }
        const skip = body.querySelector("[data-step-skip]");
        if (skipTo>pending) skip.textContent = "Skip ungraded through step "+(skipTo+1);
        skip.onclick = () => {
          stop();
          for (let n=pending; n<=skipTo; n++) drafts.delete(n);
          i = skipTo; pending = skipTo = pausedAt = null;
          draw(true);
        };
        body.querySelector("[data-step-cancel]").onclick = () => {
          rememberGuess();
          if (skipTo > pending) skipTo = pending;
          else pending = skipTo = null;
          draw(true);
        };
      } else body.innerHTML = card(s);
      info.innerHTML = knownHTML(allowed.known);
      drawMap();
      if (practice) return;
      updateRouteJump();
      controls.querySelector("[data-bookmark]").disabled = !root.WHRecord?.bookmarkReplay || i >= list.length-1;
      if (pending === null) {
        mark(i);
        revealed.add(i);
        if (identity && i > 0) opts.progress?.(identity,ref(i));
      }
      phases.value = String(groups.filter(n => n <= i).at(-1));
      box.querySelector("[data-practise]").disabled = !opts.practise || i >= list.length-1;
      box.querySelector("[data-branch-next]").disabled = !opts.practise || !root.WHGameBranchUI || i >= list.length-1;
      box.querySelector('[data-stop="compare"]').textContent = pausedAt === i+1 ? "After this action" : "Before this action";
      box.querySelector('[data-stop="compare"]').disabled = !i && pausedAt !== 1;
      box.querySelector('[data-stop="forward"]').disabled = !targets.some(n => n > (pausedAt || i));
      box.querySelector('[data-stop="back"]').disabled = !targets.some(n => n < (pausedAt || i+1));
      const seek = box.querySelector("[data-step-seek]");
      seek.value = String(i); seek.setAttribute("aria-valuetext", "Move " + (i + 1) + " of " + list.length);
      for (const b of box.querySelectorAll("[data-step-round]")) b.setAttribute("aria-pressed", String(+b.dataset.stepRound === s.round));
      box.querySelector('[data-step-go="prev"]').disabled = i === 0 && pending === null;
      box.querySelector('[data-step-go="next"]').disabled = i === list.length - 1 || pending !== null;
      if (focus) (body.querySelector("select") || box).focus({preventScroll: true});
    }
    function reveal() {
      const s = list[pending], pick = body.querySelector("[data-step-unit]").value;
      const chosen = guessUnits(allowed,s.side).find(u => u.id===pick);
      const correct = gradeGuess(allowed,s,pick);
      if (correct !== null) { tally.tried++; if (correct) tally.unit++; }
      const verdict = !chosen ? "No unit picked." : correct === null ? "Ungraded · The record does not identify a unique visible squad." :
        correct ? "You named the unit." : "Not the unit you picked (" + esc(chosen.label) + ").";
      const plan = body.querySelector("[data-step-plan]").value.trim();
      drafts.delete(pending);
      i = pending; pending = skipTo = pausedAt = null; draw(false);
      body.insertAdjacentHTML("afterbegin", `<p class="src" data-step-verdict>${verdict}${plan ? " Your plan · " + esc(plan) : ""}</p>`);
      box.focus({preventScroll: true});
    }
    function go(to, auto = false, pause = null) {
      if (destroyed || practice) return;
      if (!auto) stop();
      rememberGuess();
      pausedAt = null;
      const target = to==="first" ? 0 : to==="last" ? list.length-1 :
        to==="prev" ? (pending===null ? i-1 : i) : to==="next" ? i+1 : to;
      if (!Number.isInteger(target)) return;
      const dest = Math.max(0, Math.min(list.length-1,target));
      // Each control must pass the same reveal boundary. Rewinding past
      // an answer permits seeking back to that answer, never past it.
      if (guessing && dest>i) {
        let next = i+1;
        if (to!=="next" && pending===null) while (next<=dest && revealed.has(next)) next++;
        if (next<=dest) {
          i = next-1;
          pending = next;
          skipTo = dest;
          draw(true);
          return;
        }
      }
      pending = skipTo = null;
      pausedAt = pause; i = dest; draw(false);
    }
    box.addEventListener("click", e => {
      const unit = e.target.closest("[data-game-map-unit]");
      if (unit && box.contains(unit)) { focusUnit = unit.dataset.gameMapUnit; drawMap(unit); return; }
      const b = e.target.closest("button");
      if (!b || !box.contains(b)) return;
      if (b.dataset.stepGo) go(b.dataset.stepGo);
      else if (b.dataset.stepRound !== undefined) go(list.findIndex(s => s.round === +b.dataset.stepRound));
    });
    const groups = [];
    if (!practice) for (const [n,s] of list.entries()) {
      const last = list[n-1];
      if (last && s.round === last.round && s.turn === last.turn && s.phase === last.phase && s.side === last.side) continue;
      groups.push(n);
      const opt = el.ownerDocument.createElement("option");
      opt.value = String(n);
      opt.textContent = [s.round ? "R" + s.round : "",s.turn && "Turn " + s.turn,s.side && names[s.side],s.phase].filter(Boolean).join(" · ");
      phases.append(opt);
    }
    function stop() {
      clearTimeout(timer); timer = null;
      play.textContent = "Play";
    }
    function pauseBefore(n) {
      if (list[n]) go(n-1,false,n);
    }
    function tick() {
      if (!box.isConnected || box.closest("[hidden]") || destroyed || i >= list.length-1 || pending !== null) return stop();
      if (targets.includes(i+1) && pausedAt !== i+1) return pauseBefore(i+1);
      go("next",true);
      if (i >= list.length-1 || pending !== null) return stop();
      timer = setTimeout(tick,Number(controls.querySelector("[data-speed]").value));
    }
    play.onclick = () => {
      if (timer !== null) return stop();
      play.textContent = "Pause";
      timer = setTimeout(tick,Number(controls.querySelector("[data-speed]").value));
    };
    if (root.matchMedia?.("(prefers-reduced-motion: reduce)").matches) controls.querySelector("[data-speed]").value = "4500";
    phases.onchange = () => go(Number(phases.value));
    controls.querySelector('[data-stop="forward"]').onclick = () => pauseBefore(targets.find(n => n > (pausedAt || i)));
    controls.querySelector('[data-stop="back"]').onclick = () => pauseBefore(targets.filter(n => n < (pausedAt || i+1)).at(-1));
    controls.querySelector('[data-stop="compare"]').onclick = () => pausedAt === i+1 ? go(pausedAt) : pauseBefore(i);
    controls.querySelector("[data-bookmark]").onclick = () => {
      stop();
      status.textContent = root.WHRecord.bookmarkReplay(g.game,ref(i+1))
        ? "Bookmarked. Reopen this decision from Games." : "Bookmarked for this session.";
    };
    controls.querySelector("[data-practise]").onclick = () => { stop(); opts.practise?.(i+1,review?.current.id); };
    controls.querySelector("[data-branch-next]").onclick = () => { stop(); opts.practise?.(i+1,review?.current.id,{expanded:true}); };
    controls.querySelector("[data-step-seek]").oninput = e => { focusUnit = null; go(Number(e.target.value)); };
    controls.querySelector("[data-step-guess]").onchange = e => {
      guessing = e.target.checked;
      updateRouteJump();
      if (!guessing && pending !== null) { rememberGuess(); pending = skipTo = null; draw(false); }
    };
    box.addEventListener("keydown", e => {
      const unit = e.target.closest("[data-game-map-unit]");
      if (unit && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); focusUnit = unit.dataset.gameMapUnit; drawMap(unit); return; }
      if (practice || e.defaultPrevented || e.target.closest("input,select,textarea,[data-camera-host],[data-editor],[data-model-inspector]")) return;
      if (e.key === "ArrowRight") { e.preventDefault(); go("next"); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); go("prev"); }
      else if (e.key === "Home") { e.preventDefault(); go("first"); }
      else if (e.key === "End") { e.preventDefault(); go("last"); }
    });
    if (practice && guide) offer(opening);
    else if (practice) practise(Number.isInteger(opts.target) && opts.target > 0 && opts.target < list.length ? opts.target : targets[0], opts.branch);
    else draw(false);
    function retryPlan(branch,kind,method) {
      if (branch?.plan?.kind !== kind || !source.simulation || practice || destroyed ||
          branch.game !== source.game || !identity || !Object.keys(identity).every(k => branch.ref?.[k] === identity[k]) ||
          branch.ref.mapRevision !== (review?.current.id || "original")) return false;
      const step = list.findIndex((item,n) => item.eventId === branch.ref.cutoffId && list[n+1]?.eventId === branch.ref.eventId);
      if (step < 0) return false;
      let plan;
      try { plan = root.WHGameBranch.normalizePlan(branch.plan,source.game); }
      catch (_) { return false; }
      inspector = null;
      focusUnit = plan.unitId;
      go(step);
      if (inspector?.unitId !== plan.unitId || !inspector.view[method]?.(plan)) return false;
      openInspector();
      return true;
    }
    const retryMove = branch => retryPlan(branch,"formation","retryMove");
    const retrySequence = branch => retryPlan(branch,"sequence","retrySequence");
    function retryDetour(card) {
      if (destroyed || practice || !source.simulation || card?.game !== source.game ||
          !identity || !Object.keys(identity).every(k => identity[k] === card.ref?.[k]) ||
          card.ref.mapRevision !== (review?.current.id || "original")) return false;
      const step = list.findIndex(s => s.eventId === card.ref.cutoffId);
      if (step < 0) return false;
      // A saved prompt never substitutes a different actor or fails over to
      // the nearest available opponent when a placement cannot be reproduced.
      inspector = null;
      focusUnit = card.unitId;
      go(step);
      if (inspector?.unitId !== card.unitId || !inspector.view.retryDetour?.(card)) return false;
      openInspector();
      return true;
    }
    return {steps:list, stop, retryMove, retrySequence, retryDetour, destroy() { destroyed = true; stop(); camera?.destroy(); editorUI?.destroy(); frameReview?.clear(); },
      refresh() { if (!practice && !destroyed) drawMap(); }, go, at: () => i, pending: () => pending, tally: () => ({...tally})};
  }
  const api = {steps, roundScores, known, units, matches, view, reference, decisions, render};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameStepper = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
