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

  // A victory point value as recorded: a whole number from 0 up. Blanks, booleans, minus and fractions are not scores.
  const vpValue = x => typeof x === "number" ? (Number.isInteger(x) && x >= 0 ? x : null) : typeof x === "string" && /^\d{1,4}$/.test(x.trim()) ? Number(x) : null;
  const vpStated = x => x !== null && x !== undefined;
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
  /* One score per round. Repeats collapse, a side nobody stated stays null, and a side with two different totals is a
   * conflict that counts for neither. */
  function roundScores(g) {
    const rounds = new Map();
    for (const r of Array.isArray(g?.round_vp) ? g.round_vp : []) {
      const round = num(r?.round);
      if (!Number.isInteger(round)) continue;
      const row = rounds.get(round) || rounds.set(round,{a:new Set(),b:new Set(),bad:new Set()}).get(round);
      for (const k of ["a","b"]) if (vpValue(r[k]) !== null) row[k].add(vpValue(r[k])); else if (vpStated(r[k])) row.bad.add(k);
    }
    const one = s => s.size === 1 ? [...s][0] : null;
    return [...rounds].sort((x,y) => x[0]-y[0]).map(([round,r]) => ({round,a:one(r.a),b:one(r.b),
      ...(r.a.size > 1 || r.b.size > 1 ? {conflict:{a:[...r.a],b:[...r.b]}} : {}),
      ...([...r.bad].some(k => !r[k].size) ? {invalid:[...r.bad].filter(k => !r[k].size)} : {})}));
  }
  /* Whether round_vp holds points earned in each round ("round") or the scoreboard after it ("running"). The record can say
   * so (vp_basis), or the player was asked and the answer is kept on this device, or a number that goes down shows it can't
   * be a running score. Otherwise null: two rounds or more are then not added up. */
  const BASIS_KEY = "wh-replay-vp-basis-v1", gameIds = new WeakMap(), asked = {};
  function gameKey(g) {
    if (!records || !g) return null;
    if (!gameIds.has(g)) gameIds.set(g, records.identity(g).gameId);
    return gameIds.get(g);
  }
  const BASES = ["round","running"];
  function answered(g) {
    const k = gameKey(g); if (!k) return null;
    if (BASES.includes(asked[k])) return asked[k];
    try { const v = JSON.parse(root.localStorage.getItem(BASIS_KEY) || "{}")?.[k]; return BASES.includes(v) ? v : null; } catch (_) { return null; }
  }
  function answerBasis(g, basis) {
    const k = gameKey(g); if (!k || !BASES.includes(basis)) return false;
    asked[k] = basis;
    try { root.localStorage.setItem(BASIS_KEY, JSON.stringify({...JSON.parse(root.localStorage.getItem(BASIS_KEY) || "{}"), [k]: basis})); return true; } catch (_) { return false; }
  }
  function scoreBasis(g, rows = roundScores(g)) {
    if (BASES.includes(g?.vp_basis)) return g.vp_basis;
    if (rows.length < 2) return null;
    const falls = k => { const v = rows.map(r => r[k]).filter(x => x !== null); return v.some((x,i) => i && x < v[i-1]); };
    return falls("a") || falls("b") ? "round" : answered(g);
  }
  // What is known when step i is on screen: scores of completed rounds and units
  // destroyed in completed rounds. The final result only at the last step.
  // A record with no moves is a summary: its scores, losses and result wait for an explicit reveal.
  const summaryOnly = list => list.length === 1;
  function known(g, list, i, {revealed = false} = {}) {
    const s = list[i], last = i === list.length - 1 && (revealed || !summaryOnly(list)), round = s.round;
    const done = r => last || (Number.isInteger(r) && r >= 0 && r < round);
    // Each side adds up on its own: one side's missing score never hides the other's.
    const vp = {a: 0, b: 0, rounds: 0, partial: false, missing: {a: [], b: []}, conflicts: [], invalid: {a: [], b: []}, seen: {a: false, b: false}}, scored = new Set();
    const all = roundScores(g), rows = all.filter(r => done(r.round)), running = scoreBasis(g, all) === "running";
    for (const r of rows) {
      scored.add(r.round);
      if (r.a !== null || r.b !== null) vp.rounds++;
      if (r.conflict) vp.conflicts.push(r.round);
      for (const k of r.invalid || []) vp.invalid[k].push(r.round);
      for (const k of ["a", "b"]) if (r[k] === null) vp.missing[k].push(r.round); else {
        if (running && r[k] < vp[k]) vp.invalid[k].push(r.round); // a scoreboard doesn't go down
        vp[k] = running ? Math.max(vp[k], r[k]) : vp[k] + r[k]; vp.seen[k] = true;
      }
    }
    for (let n = 1; n < round + (last ? 1 : 0); n++) if (!scored.has(n)) { vp.missing.a.push(n); vp.missing.b.push(n); }
    // A scoreboard already holds the earlier rounds, so only rounds after its last reading are unknown.
    if (running) for (const k of ["a", "b"]) { const at = Math.max(0, ...rows.filter(r => r[k] !== null).map(r => r.round)); vp.missing[k] = vp.missing[k].filter(r => r > at); }
    // Two rounds or more of unknown kind have no total. The rounds are listed as recorded instead.
    if (rows.filter(r => r.a !== null || r.b !== null).length > 1 && scoreBasis(g, all) === null)
      Object.assign(vp, {withheld: true, a: null, b: null, recorded: rows.map(({round,a,b}) => ({round,a,b}))});
    vp.partial = !!(vp.withheld || vp.missing.a.length || vp.missing.b.length);
    const destroyed = (Array.isArray(g?.destroyed) ? g.destroyed : []).filter(d => d && side(d.side) && str(d.unit) && done(int(d.round)))
      .map(d => ({side: d.side, unit: str(d.unit, 120), round: int(d.round), by: str(d.by, 120)}));
    if (s.score) Object.assign(vp,{...s.score,withheld:false,invalid:{a:[],b:[]},snapshot:true,partial:false,missing:{a:[],b:[]},conflicts:[]});
    const fin = g?.final || {}, verified = records?.verifiedWinner?.(fin);
    return {round, vp, destroyed, ...(s.commandPoints ? {commandPoints:{...s.commandPoints}} : {}),
      final: last ? {a: vpValue(fin.a), b: vpValue(fin.b), winner: verified || (["A","B","draw"].includes(fin.winner) ? fin.winner : null), verified: !!verified, note: str(fin.note, 200)} : null};
  }
  // A unit's name without its model count.
  const bare = u => str(u, 120).replace(/^\d+\s*x?\s+/i, "").replace(/\s*\(.*\)$/, "").replace(/\s*[x×]\s*\d+$/i, "").trim();
  // One boundary for answer choices, visible facts and coaching. Never pass
  // the raw record, unrevealed events or reserve arrival rounds to a coach.
  function units(g, k, cutoff = 0, list = steps(g), frame = null) {
    const seen = new Map();
    const add = u => { const n = bare(u); if (n && !seen.has(n.toLowerCase())) seen.set(n.toLowerCase(), n); };
    for (const u of Array.isArray(g?.armies?.[k]?.list) ? g.armies[k].list : []) add(u);
    for (const u of frame?.units || []) if (u.side === k) add(u.name);
    for (const e of list.slice(1,Math.max(0,cutoff) + 1)) if (e.side === k) add(e.unit);
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }
  function view(g, cutoff = 0, list = steps(g), opts = {}) {
    const i = Math.min(list.length - 1, Math.max(0,Number.isInteger(cutoff) ? cutoff : 0));
    const frame = maps?.frame(g,list,i);
    const history = list.slice(0,i+1).map(({spatial,reserves,...e}) => reserves
      ? {...e,reserves:reserves.map(({side,unit}) => ({side,unit}))} : e);
    const roster = {}, choices = {};
    for (const k of ["A","B"]) {
      roster[k] = Array.isArray(g.armies?.[k]?.list) ? g.armies[k].list.filter(x => typeof x === "string") : [];
      choices[k] = units(g,k,i,list,frame);
    }
    return {game:g.game, frame, history, known:known(g,list,i,opts), choices, roster};
  }
  function reference(g, rawEvent, mapRevision = "original") {
    const events = (g.events || []).filter(e => e && (str(e.event) || str(e.unit)));
    const early = e => int(e.round) === 0 || /^deploy/i.test(str(e.phase));
    const ordered = g.simulation ? events : [...events.filter(early),...events.filter(e => !early(e))];
    const list = steps(g), at = ordered.indexOf(rawEvent) + 1;
    if (!at || !records) return null;
    return {...records.identity(g), mapRevision, eventId:list[at].eventId, cutoffId:list[at-1].eventId};
  }
  const norm = s => bare(s).normalize("NFD").replace(/[\u0300-\u036f'’]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
    .split(" ").map(w => w.length > 3 ? w.replace(/[sz]$/, "") : w).join(" ");
  // The same unit name, allowing for counts, plurals and names the record itself lists as aliases.
  // Part of a name is never enough: "Terminators" could be several units.
  function matches(guess, actual, aliases = null) {
    const a = norm(guess), b = norm(actual);
    if (!a || !b) return false;
    return a === b || Object.entries(aliases && typeof aliases === "object" ? aliases : {}).some(([name, also]) => {
      const all = [name, ...(Array.isArray(also) ? also : [])].filter(x => typeof x === "string").map(norm);
      return all.includes(a) && all.includes(b);
    });
  }
  // What a guess can pick. Squads that share a name are listed one by one with their number on the map.
  function guessOptions(frame, names, k) {
    const units = (frame?.units || []).map((u, n) => ({id: u.id, name: u.name, side: u.side, badge: n + 1})).filter(u => u.side === k);
    return names.flatMap(name => {
      const same = units.filter(u => norm(u.name) === norm(name));
      return same.length < 2 ? [{value: name, name, id: same[0]?.id || null, label: name}]
        : same.map(u => ({value: "unit:" + u.id, name, id: u.id, label: name + " · number " + u.badge + " on the map"}));
    });
  }
  // {right} is true, false, or null when the record doesn't say which unit acted clearly enough to grade.
  function gradeGuess(pick, s, options, aliases = null) {
    const id = s.spatial?.unitId, acted = id && options.find(o => o.id === id);
    if (acted) return {right: pick.id === id};
    const named = options.filter(o => matches(o.name, s.unit, aliases));
    if (!named.length) return {right: null, why: `the record calls it "${s.unit || "an unnamed unit"}", which isn't one of the listed units`};
    if (!named.some(o => o.value === pick.value)) return {right: false};
    return named.length > 1 ? {right: null, why: "the record doesn't say which of the squads with this name acted"} : {right: true};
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
          /^\d{1,3}:[0-5]\d(?::[0-5]\d)?(?:[.,]\d{1,3})?$/.test(time)) {
        url.searchParams.set("t",time.replace(/[.,]\d+$/,"").split(":").reduce((a,n) => 60*a + Number(n),0) + "s");
        return '<a href="' + esc(url.href) + '" rel="noreferrer" target="_blank" data-video-jump>' + label + ' · watch it</a>';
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
    let i = 0, guessing = !!opts.guess, pending = null, focusUnit = null, traceOn = false, focusObjective = null;
    const unlinked = new Set(); // corrections the player chose to leave on the earlier map, this visit
    // While guessing: the furthest move shown, where a longer jump was heading, and guesses set aside.
    let reached = 0, leap = null;
    const drafts = new Map(), summary = summaryOnly(list);
    let revealed = false;
    const tally = {tried: 0, unit: 0};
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
      <div data-conflict></div><div data-orphans></div>
    </div>`;
    const box = el.querySelector(".pip-stepper"), body = box.querySelector("[data-step-body]"), info = box.querySelector("[data-step-known]");
    const camera = root.WHGameCamera?.create(box.querySelector("[data-camera-host]"));
    const frameReview = !practice && !source.simulation && review ? root.WHGameFrameReview?.session() : null;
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
      const options = guessOptions(allowed.frame, allowed.choices[s.side] || [], s.side);
      return `<h4>Next · ${s.round ? "Round " + s.round : "Before the game"} · ${who(s.side) || "Side not stated"} · ${esc(s.phase)}</h4>
        <p>Which unit acts next, and what does it do?</p>
        <label>Unit<select data-step-unit><option value="">Pick a unit</option>${options.map(u => `<option value="${esc(u.value)}">${esc(u.label)}</option>`).join("")}<option value="?">Something else</option></select></label>
        <label>What it does<input data-step-plan maxlength="200" placeholder="Moves onto, shoots, charges…"></label>
        <p class="src" role="status" data-step-leap>${leapNote()}</p>
        <div class="coach-bar"><button type="button" class="go sm" data-step-reveal>Show the move</button>
        <button type="button" class="lnk" data-step-skip>Skip this guess</button>
        <button type="button" class="lnk" data-step-leap-go${leap === null ? " hidden" : ""}>Skip to there without guessing</button>
        <button type="button" class="lnk" data-step-cancel>Cancel</button></div>`;
    }
    const leapNote = () => leap === null ? "" : `You asked for ${list[leap].round ? "round " + list[leap].round : "deployment"}${leap === list.length - 1 ? ", the end" : ""}. The moves in between haven't been shown yet, so this one comes first.`;
    // One side's running score, with what the record leaves open said next to it.
    function sideScore(vp, k) {
      const bad = vp.invalid[k], gaps = vp.missing[k].filter(r => !vp.conflicts.includes(r) && !bad.includes(r)), clash = vp.conflicts.filter(r => vp.missing[k].includes(r));
      const known = vp.seen[k];
      const say = rs => "round" + (rs.length > 1 ? "s " : " ") + rs.join(", ");
      const notes = [gaps.length && say(gaps) + " unknown", clash.length && say(clash) + " recorded two ways", bad.length && say(bad) + " not a usable score"].filter(Boolean).join("; ");
      return esc(names[k.toUpperCase()]) + " " + (known ? vp[k] : "unknown") + (notes && (known || clash.length || bad.length) ? " (" + notes + ")" : "");
    }
    function knownHTML(k) {
      const s = list[i], done = Math.max(1, i === list.length - 1 ? s.round : s.round - 1);
      if (summary && !revealed) return `<p data-summary-only><b>Summary only</b> · No moves were recorded for this game, so there is nothing to step through.</p><button type="button" class="go sm" data-reveal-result>Reveal result</button>`;
      const rows = rs => rs.map(r => `round ${r.round} ${esc(names.A)} ${r.a ?? "unknown"}, ${esc(names.B)} ${r.b ?? "unknown"}`).join(" · ");
      const vp = k.vp.withheld ? `No total yet. Recorded: ${rows(k.vp.recorded)}.</p><div data-basis-ask role="group" aria-label="What these scores are"><p>Are these the points from each round, or the scoreboard after each round?</p><button type="button" class="lnk" data-basis="round">Points from each round</button> <button type="button" class="lnk" data-basis="running">The running score</button></div><p hidden>` :
        k.vp.snapshot ? `Simulation · ${esc(names.A)} ${k.vp.a} · ${esc(names.B)} ${k.vp.b} at this step` : k.vp.rounds || k.vp.conflicts.length || k.vp.invalid.a.length || k.vp.invalid.b.length ? `${sideScore(k.vp, "a")} · ${sideScore(k.vp, "b")} after ${done} round${done === 1 ? "" : "s"}` : "No completed round scores yet";
      const lost = k.destroyed.length ? k.destroyed.map(d => `${esc(d.unit)} (${who(d.side)}, round ${d.round ?? "?"})`).join(" · ") : "None yet";
      const fin = k.final ? `<p><b>Result</b> · ${k.final.a !== null ? esc(names.A) + " " + k.final.a + " · " + esc(names.B) + " " + k.final.b : "Final score not stated"}${k.final.winner ? " · winner " + (k.final.winner === "draw" ? "draw" : who(k.final.winner)) : ""}${k.final.verified ? "" : " (unverified)"}${k.final.note ? " · " + esc(k.final.note) : ""}</p>` : "";
      const t = tally.tried ? `<p class="src">Your guesses · unit right ${tally.unit} of ${tally.tried}. The players' move is not always the best one.</p>` : "";
      return `<p class="src">${summary ? "Summary only" : `Move ${i + 1}${guide && practice ? "" : " of "+list.length}${s.round ? " · round " + s.round : ""}`}</p><p><b>Score</b> · ${vp}</p>${k.vp.snapshot ? "" : `<p><b>Destroyed in earlier rounds</b> · ${lost}</p>`}${fin}${t}`;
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
      host.innerHTML = root.WHGameMapView.render(frame, {focus:selected, trace:traceOn, objective:focusObjective, jump:!practice,
        link:at => !practice && list[at]?.ts ? timestamp(list[at],g) : ""});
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
        drawOrphans(pending !== null || changed || versions.length > 1);
        if (pending !== null || changed || versions.length > 1) {
          frameReview?.clear();
          editor.replaceChildren();
        }
        else editorUI = root.WHGameMapEditor.mount(editor,{mapHost:host,frame,focus:focusUnit,step:list[i],history:allowed.history,
          frameReview,stop,
          edits:review.current.edits,canUndo:review.canUndo,canRedo:review.canRedo,
          save:edits => amend(() => review.save(edits,list[i])),undo:() => amend(review.undo),redo:() => amend(review.redo)});
      }
      if (restoreFocus) {
        scrolls().forEach((p,n) => { p.scrollTop = offsets[n] || 0; });
        host.querySelectorAll(selector)[active]?.focus({preventScroll:true});
      }
    }
    // Corrections made on the earlier extraction whose move changed (#122). One at a time, and only moves already shown.
    function drawOrphans(off) {
      const host = box.querySelector("[data-orphans]"); if (!host) return;
      const found = off || !opts.earlier ? null : review.orphans(opts.earlier,i);
      const was = host.querySelector("details")?.open;
      if (!found || !(found.rows.length || found.later || found.board)) { host.replaceChildren(); return; }
      const open = found.rows.filter(r => !unlinked.has(r.observation.id)), kinds = {position:"Location",status:"Status",control:"Control","objective-position":"Marker location",health:"Health"};
      const value = v => Array.isArray(v) ? v.join(", ") + " inches" : v && typeof v === "object" ? Object.entries(v).map(p => p.join(" ")).join(", ") : v ?? "unknown";
      host.innerHTML = `<details class="pip-card" data-orphan-list ${was ? "open" : ""}><summary>Corrections from the earlier extraction to place · ${open.length}</summary>
        <p class="src">Their move changed when the transcript was read again. Pick where each belongs, or leave it. The earlier map and your bookmarks stay as they are, and Undo map edit takes a link back.</p>
        ${found.rows.map((r,n) => `<div class="pip-note" data-orphan="${n}"><b>${esc(kinds[r.observation.kind])} · ${esc(value(r.observation.value))}</b> · ${esc(r.subject.name)}${r.subject.side ? " · " + who(r.subject.side) : ""}
          <p class="src">Was at ${esc([r.from.round ? "round " + r.from.round : "deployment",r.from.phase,r.from.ts].filter(Boolean).join(" · "))} · ${esc(r.observation.evidence)}</p>
          ${unlinked.has(r.observation.id) ? '<p class="src">Left on the earlier map.</p><button type="button" class="lnk" data-orphan-again>Choose a move after all</button>' :
          r.options.length ? `<label>Belongs to<select data-orphan-event><option value="">Choose a move</option>${r.options.flatMap(o => o.subjects.map(s =>
            `<option value="${esc(o.event.eventId + "|" + s.id)}">${esc(["Step " + (o.step+1),o.event.round ? "R" + o.event.round : "",o.event.phase,o.event.ts,(s.number + " · " + s.name),o.event.event].filter(Boolean).join(" · ").slice(0,140))}</option>`)).join("")}</select></label>
            <div class="coach-bar"><button type="button" class="go sm" data-orphan-link disabled>Link to this move</button>
            <button type="button" class="lnk" data-orphan-leave>Leave unlinked</button></div>` : '<p class="src">No move in this extraction names it. It stays on the earlier map.</p>'}</div>`).join("")}
        ${found.later ? `<p class="src">${found.later} more ${found.later === 1 ? "is" : "are"} about a later point. Step on to place ${found.later === 1 ? "it" : "them"}.</p>` : ""}
        ${found.board ? '<p class="src">The board size you supplied was not carried over. Supply it again at Start.</p>' : ""}</details>`;
      host.querySelectorAll("[data-orphan]").forEach(el => {
        const r = found.rows[+el.dataset.orphan], pick = el.querySelector("[data-orphan-event]"), link = el.querySelector("[data-orphan-link]");
        if (pick) pick.onchange = () => { link.disabled = !pick.value; };
        if (link) link.onclick = () => { if (!pick.value) return; const [event,subject] = pick.value.split("|"); amend(() => review.link(r.observation,event,subject,i)); };
        const flip = el.querySelector("[data-orphan-leave],[data-orphan-again]");
        if (flip) flip.onclick = () => { const id = r.observation.id; if (!unlinked.delete(id)) unlinked.add(id); drawOrphans(false); host.querySelector("summary")?.focus({preventScroll:true}); };
      });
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
      allowed = view(g,i,list,{revealed});
      opts.shown?.(i);
      const s = allowed.history[i];
      body.hidden = false;
      if (pending !== null) {
        body.innerHTML = guessCard(list[pending]);
        const draft = drafts.get(pending);
        if (draft) {
          body.querySelector("[data-step-unit]").value = draft.unit;
          body.querySelector("[data-step-plan]").value = draft.plan;
        }
        body.querySelector("[data-step-reveal]").onclick = () => reveal();
        body.querySelector("[data-step-skip]").onclick = () => reveal(true);
        body.querySelector("[data-step-leap-go]").onclick = () => skipTo(leap);
        body.querySelector("[data-step-cancel]").onclick = () => { setAside(); draw(false); box.focus({preventScroll: true}); };
      } else {
        body.innerHTML = card(s);
        reached = Math.max(reached, i);
        if (!practice && i) opts.progress?.({eventId: list[i].eventId, move: i + 1, done: i === list.length - 1, mapRevision: review?.current.id || "original"});
      }
      info.innerHTML = knownHTML(allowed.known);
      drawMap();
      if (practice) return;
      updateRouteJump();
      controls.querySelector("[data-bookmark]").disabled = !root.WHRecord?.bookmarkReplay || i >= list.length-1;
      if (pending === null) mark(i);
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
    function reveal(skip = false) {
      const s = list[pending], value = body.querySelector("[data-step-unit]").value;
      const options = guessOptions(allowed.frame, allowed.choices[s.side] || [], s.side), pick = !skip && options.find(o => o.value === value);
      const grade = pick ? gradeGuess(pick, s, options, g.aliases) : null;
      if (grade && grade.right !== null) { tally.tried++; if (grade.right) tally.unit++; }
      const plan = body.querySelector("[data-step-plan]").value.trim();
      drafts.delete(pending);
      i = pending; pending = leap = null; draw(false);
      const verdict = skip ? "Skipped, so not graded." : !grade ? "No unit picked." : grade.right === null ? `Not graded: ${esc(grade.why)}. You picked ${esc(pick.label)}.` :
        grade.right ? "You named the unit." : "Not the unit you picked (" + esc(pick.label) + ").";
      // A miss is about reading the opponent, not about choosing well. Offer the same position as a decision (#129);
      // a guess that could not be graded says nothing either way, so it offers nothing.
      const miss = grade && grade.right === false && opts.practise;
      body.insertAdjacentHTML("afterbegin", `<p class="src" data-step-verdict>${verdict}${plan ? " Your plan · " + esc(plan) : ""}</p>${miss ?
        '<p class="src" data-miss>A different guess is not a mistake in play. <button type="button" class="lnk" data-miss-practise>Plan this position yourself</button></p>' : ""}`);
      if (miss) { const at = i; body.querySelector("[data-miss-practise]").onclick = () => { stop(); opts.practise(at,review?.current.id,{missed:true}); }; }
      box.focus({preventScroll: true});
    }
    // Leave a pending guess, keeping what was typed for when the player comes back to it.
    function setAside() {
      if (pending === null) return;
      drafts.set(pending, {unit: body.querySelector("[data-step-unit]")?.value || "", plan: body.querySelector("[data-step-plan]")?.value || ""});
      pending = leap = null;
    }
    function skipTo(n) {
      setAside(); i = n; draw(false);
      body.insertAdjacentHTML("afterbegin", '<p class="src" data-step-verdict>Skipped ahead. Nothing on the way was graded.</p>');
      box.focus({preventScroll: true});
    }
    // Every control that moves forward passes here. While guessing, a move that hasn't been shown is asked for first.
    function gated(n) {
      if (!guessing || n <= reached) return false;
      const far = n > reached + 1 ? n : null;
      if (pending === null) { i = reached; pending = reached + 1; leap = far; draw(true); return true; }
      leap = far;
      body.querySelector("[data-step-leap]").textContent = leapNote();
      body.querySelector("[data-step-leap-go]").hidden = leap === null;
      controls.querySelector("[data-step-seek]").value = String(i);
      phases.value = String(groups.filter(x => x <= i).at(-1));
      return true;
    }
    function go(to, auto = false) {
      if (destroyed || practice) return;
      if (!auto) stop();
      pausedAt = null;
      if (pending !== null && to === "prev") { setAside(); draw(false); return; }
      const n = to === "first" ? 0 : to === "last" ? list.length - 1 : to === "prev" ? i - 1 : to === "next" ? i + 1 : Number(to);
      if (!Number.isInteger(n) || (to === "next" && n >= list.length)) return;
      const at = Math.max(0, Math.min(list.length - 1, n));
      if (gated(at)) return;
      setAside();
      i = at;
      draw(false);
    }
    box.addEventListener("click", e => {
      const unit = e.target.closest("[data-game-map-unit]");
      if (unit && box.contains(unit)) { focusUnit = unit.dataset.gameMapUnit; drawMap(unit); return; }
      const marker = e.target.closest("[data-game-map-objective]");
      if (marker) { openObjective(marker.dataset.gameMapObjective); return; }
      const b = e.target.closest("button");
      if (!b || !box.contains(b)) return;
      if (b.dataset.revealResult !== undefined) {
        revealed = true; draw(false);
        if (identity) root.WHGameDecision?.seen(g.game,{...identity,mapRevision:review?.current.id || "original",eventId:"all",cutoffId:"start"});
        info.setAttribute("tabindex","-1"); info.focus({preventScroll:true});
      }
      else if (b.dataset.basis) { answerBasis(source,b.dataset.basis); draw(false); info.setAttribute("tabindex","-1"); info.focus({preventScroll:true}); }
      else if (b.dataset.stepGo) go(b.dataset.stepGo);
      else if (b.dataset.stepRound !== undefined) go(list.findIndex(s => s.round === +b.dataset.stepRound));
    });
    function openObjective(id) {
      stop(); focusObjective = id; drawMap();
      const row = [...box.querySelectorAll("[data-game-map-history]")].find(d => d.dataset.gameMapHistory === id);
      if (!row) return;
      row.querySelector("summary").focus({preventScroll:true}); row.scrollIntoView?.({block:"nearest"});
    }
    box.addEventListener("change", e => {
      if (!e.target.matches("[data-game-map-trace]")) return;
      traceOn = e.target.checked; stop(); drawMap();
      box.querySelector("[data-game-map-trace]")?.focus({preventScroll:true});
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
      stop();
      if (!list[n] || gated(n - 1)) return;
      setAside();
      pausedAt = n; i = n-1; draw(false);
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
      if (guessing) reached = i; // moves after this one are asked for, even if they were seen before
      updateRouteJump();
      if (!guessing && pending !== null) { setAside(); draw(false); }
    };
    box.addEventListener("keydown", e => {
      const unit = e.target.closest("[data-game-map-unit]");
      if (unit && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); focusUnit = unit.dataset.gameMapUnit; drawMap(unit); return; }
      const marker = e.target.closest("[data-game-map-objective]");
      if (marker && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openObjective(marker.dataset.gameMapObjective); return; }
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
  const api = {steps, vpValue, scoreBasis, answerBasis, BASIS_KEY, roundScores, gradeGuess, guessOptions, known, units, matches, view, reference, decisions, render};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameStepper = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
