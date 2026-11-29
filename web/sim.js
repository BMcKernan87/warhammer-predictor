/* Move-by-move game simulator.
 * Claude plays each player turn (moves, targets, reasoning in the voice of a top player, coach notes).
 * The page resolves every charge, shooting and fight activation exactly from the official profiles
 * against the CURRENT state of the board, then feeds what happened into the next turn.
 * Depends on index.html globals ($, esc, pct, norm, state, GAME, MATCH, RS, rulesFor, unitBrief,
 * armyRulesBrief, detName, D, predict, features) and app2.js (C, DBP, renderMath, fx, pfmt, sha256, slug). */
"use strict";
let SIM = null, SIMSTEP = 0, SIMSTOP = null;

// ---------- roster ----------
function lineCount(line, u) {
  const m = String(line || "").match(/^\s*(\d{1,2})\s*x?\s+\D/i) || String(line || "").match(/\b(\d{1,2})\s*x\s/i);
  if (m) return Math.max(1, Math.min(40, +m[1]));
  if (GAME === "aos") return +(u.stats?.UnitSize) || 1;
  return (u.points && u.points[0] && +u.points[0].models) || 1;
}
function woundsPer(u) {
  if (GAME === "aos") return parseInt(u.stats?.Health) || 1;
  return Math.max(...(u.models || [{W: 1}]).map(m => parseInt(m.W) || 1));
}
function buildRoster() {
  const units = {}, order = [];
  for (const [side, m] of [["A", MATCH.a], ["B", MATCH.b]]) {
    let i = 0;
    for (const f of m.found) {
      i++; const id = side + i, n = lineCount(f.line, f.unit), W = woundsPer(f.unit);
      units[id] = {id, side, name: f.unit.name, models: n, W, wl: n * W, max: n * W, pos: "not deployed", status: "table", engaged: []};
      order.push(id);
    }
  }
  return {units, order};
}
const alive = u => u && u.status !== "destroyed";
function modelsAlive(u) { return u.wl <= 0 ? 0 : Math.ceil(u.wl / u.W); }
function firstWounds(u) { const n = modelsAlive(u); return n ? u.wl - (n - 1) * u.W : 0; }
function rosterText(S) {
  return S.order.map(id => { const u = S.units[id];
    return `${id} ${u.name}: ${u.status === "destroyed" ? "DESTROYED" : `${modelsAlive(u)}/${u.models} models, ${u.wl}/${u.max} wounds, ${u.status === "reserves" ? "in reserves" : "at " + u.pos}${u.engaged.length ? ", engaged with " + u.engaged.join("+") : ""}`}`; }).join("\n");
}
function snapshot(S) { return {u: S.order.map(id => { const u = S.units[id]; return [id, u.wl, u.status, u.pos]; }), vp: {...S.vp}, obj: S.control ? {...S.control} : {}}; }

// ---------- dice resolution ----------
function pickFromPmf(pmf, mode) {
  if (mode === "roll") { let r = Math.random(), c = 0; for (let k = 0; k < pmf.length; k++) { c += pmf[k]; if (r <= c) return k; } return pmf.length - 1; }
  let c = 0; for (let k = 0; k < pmf.length; k++) { c += pmf[k]; if (c >= 0.5) return k; } return pmf.length - 1;
}
function p2d6AtLeast(d) { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= d) n++; return n / 36; }
function datasheet(u) {
  const m = u.side === "A" ? MATCH.a : MATCH.b;
  return (m.found.find(f => f.unit.name === u.name) || {}).unit;
}
function resolveAttack(S, mv) {
  const att = S.units[mv.unit];
  let tgt = S.units[mv.target];
  const res = {kind: mv.type, ok: false};
  if (!alive(att)) return {...res, note: `${att ? att.name : mv.unit} was destroyed before it could act.`};
  if (!alive(tgt) && mv.fallback_target && alive(S.units[mv.fallback_target])) { res.redirect = `${tgt ? tgt.name : mv.target} was already destroyed, so it attacked ${S.units[mv.fallback_target].name} instead.`; tgt = S.units[mv.fallback_target]; }
  if (!alive(tgt)) return {...res, note: `${tgt ? tgt.name : mv.target} was already destroyed; the activation was wasted.`};
  if (mv.type === "fight" && !mv.engaged && S.turnCharges[att.id] === false) return {...res, note: `${att.name}'s charge failed, so it did not fight.`};
  const ad = datasheet(att), td = datasheet(tgt);
  if (!ad || !td) return {...res, note: "Profile not found for this unit; not resolved."};
  const n = modelsAlive(att), volley = [], wnames = [];
  for (const w of mv.weapons || []) {
    const raw = ad.weapons.find(x => norm(x.name) === norm(w.name)) || ad.weapons.find(x => norm(x.name).includes(norm(w.name)) || norm(w.name).includes(norm(x.name)));
    if (!raw) continue;
    const pw = C.parseWeapon(raw, GAME);
    if (GAME !== "aos" && isNaN(pw.strength)) continue;
    const firers = Math.max(1, Math.min(+w.models || 1, n));
    volley.push({weapon: pw, firers}); wnames.push({name: raw.name, models: firers});
  }
  if (!volley.length) return {...res, note: `None of the named weapons were found on ${att.name}'s datasheet; not resolved.`};
  const md = mv.modifiers || {};
  const mods = {hit: +md.hit || 0, wound: +md.wound || 0, rerollHits: ["ones", "all"].includes(md.reroll_hits) ? md.reroll_hits : null,
                rerollWounds: ["ones", "all"].includes(md.reroll_wounds) ? md.reroll_wounds : null, halfRange: !!md.half_range};
  const before = {models: modelsAlive(tgt), first: firstWounds(tgt), wl: tgt.wl};
  const target = C.parseTarget(td, GAME, {models: before.models});
  target.wounds = tgt.W;
  const r = C.resolve(volley, target, GAME, mods, {woundsRemaining: before.first});
  const lost = Math.min(before.wl, pickFromPmf(r.woundsLost, S.mode));
  tgt.wl = before.wl - lost;
  const killed = before.models - modelsAlive(tgt);
  if (tgt.wl <= 0) { tgt.status = "destroyed"; tgt.engaged = []; S.order.forEach(id => { const u = S.units[id]; u.engaged = u.engaged.filter(x => x !== tgt.id); }); }
  if (mv.type === "fight" && alive(tgt) && !att.engaged.includes(tgt.id)) { att.engaged.push(tgt.id); tgt.engaged.push(att.id); }
  const spec = {attacker: {army: att.side, unit: att.name, weapons: wnames}, target: {army: tgt.side, unit: tgt.name, models: before.models, wounds_remaining: before.first},
                modifiers: {hit: mods.hit, wound: mods.wound, reroll_hits: mods.rerollHits || "none", reroll_wounds: mods.rerollWounds || "none", half_range: mods.halfRange},
                outcome: "damage_at_least", threshold: Math.max(1, lost), repeats: 1};
  return {...res, ok: true, target: tgt.id, lost, killed, destroyed: tgt.status === "destroyed", expected: r.expectedDamage, pDestroy: r.pDestroy,
          pAtLeast: lost > 0 ? r.pAtLeastDamage(lost) : r.pAtLeastDamage(1), spec, before};
}
function resolveCharge(S, mv) {
  const u = S.units[mv.unit], t = S.units[mv.target];
  if (!alive(u)) return {kind: "charge", ok: false, note: `${mv.unit} was destroyed.`};
  if (!alive(t)) { S.turnCharges[u.id] = false; return {kind: "charge", ok: false, note: `${t ? t.name : mv.target} was already destroyed, so there was nothing to charge.`}; }
  const d = Math.max(2, Math.min(13, Math.round(+mv.distance || 7)));
  const p = d > 12 ? 0 : p2d6AtLeast(d);
  const success = S.mode === "roll" ? Math.random() < p : p >= 0.5;
  S.turnCharges[u.id] = success;
  if (success) { u.pos = t.pos; if (!u.engaged.includes(t.id)) u.engaged.push(t.id); if (!t.engaged.includes(u.id)) t.engaged.push(u.id); }
  return {kind: "charge", ok: true, success, p, distance: d};
}
function applyMove(S, mv) {
  const u = S.units[mv.unit];
  if (!u) return {kind: mv.type, ok: false, note: `Unknown unit ${mv.unit}.`};
  if (mv.type === "shoot" || mv.type === "fight") return resolveAttack(S, mv);
  if (mv.type === "charge") return resolveCharge(S, mv);
  if (!alive(u)) return {kind: mv.type, ok: false, note: `${u.name} was destroyed before it could act.`};
  if (["move", "advance", "fall_back", "deep_strike", "reserve_arrival", "deploy", "pile_in"].includes(mv.type)) {
    if (mv.to) u.pos = mv.to;
    if (mv.type === "deep_strike" || mv.type === "reserve_arrival") u.status = "table";
    if (mv.type === "fall_back") { u.engaged.forEach(x => { const o = S.units[x]; if (o) o.engaged = o.engaged.filter(y => y !== u.id); }); u.engaged = []; }
  }
  return {kind: mv.type, ok: true};
}

// ---------- prompts ----------
// Fallback wording if a request is declined: drop first-person voice and keep it a plain game analysis.
function plainer(p) {
  return "This is an analysis of the Warhammer tabletop board game (miniatures and dice). " +
    p.replace(/first person as that fictional player/g, "plain analysis of the decision").replace(/Write the reasoning of a fictional expert tournament player for each side \(not any real person\), thinking/g, "Explain each decision, thinking");
}
const SIDE = s => s === "A" ? `Army A (${SIM.setup.fa})` : `Army B (${SIM.setup.fb})`;
function styleGuide() {
  return `CONTEXT: this is Warhammer, a tabletop board game played with miniature figures and dice. Everything below is game rules, game statistics and a game in progress; "attacks" are dice rolls between game pieces.

HOW TO REASON (the standard of top tournament coaching)
- Write the reasoning of a fictional expert tournament player for each side (not any real person), thinking the decision through before each activation: what the opponent threatens next turn, this unit's job in this matchup, the scoring maths for this turn and the next, which trade is acceptable, what to hide or bait, and why this activation order.
- Use concrete numbers from the official profiles (move, range, damage) and the board state given. If the opponent's best reply would punish a move, say what it is and how this move plays around it.
- Each activation gets "thinking" (2-4 sentences, first person as that fictional player) and "coach": a note from Pip (one or two sentences: why it is right, the risk, or the better line). ${PIP_PERSONA}
EVALUATION METHOD to apply throughout:
${frameworkText()}
- Play to win the mission: units score, screen, trade and deny. Skip units with nothing useful to do.`;
}
function setupText() {
  const s = SIM.setup;
  return `MATCH: ${GAME === "aos" ? "Warhammer Age of Sigmar 4th edition" : "Warhammer 40,000 11th edition"}.
Army A: ${s.fa}, ${GAME === "aos" ? "battle formation" : "detachment"} ${detName(s.da) || "not given"}, mission ${s.ma || "not given"}.
Army B: ${s.fb}, ${GAME === "aos" ? "battle formation" : "detachment"} ${detName(s.db) || "not given"}, mission ${s.mb || "not given"}.
Battleplan/terrain: ${s.lay || "not given"}.`;
}
function rulesText() {
  const uniq = m => [...new Map(m.found.map(x => [x.unit.name, x.unit])).values()];
  return `OFFICIAL RULES (Wahapedia). Use these exact profiles.
== Army A rules ==
${armyRulesBrief(RS.a, detName(SIM.setup.da))}
== Army A datasheets ==
${uniq(MATCH.a).map(unitBrief).join("\n\n")}
== Army B rules ==
${armyRulesBrief(RS.b, detName(SIM.setup.db))}
== Army B datasheets ==
${uniq(MATCH.b).map(unitBrief).join("\n\n")}

${[SIM.setup.fa, SIM.setup.fb].map(kteBrief).filter(Boolean).join("\n")}`;
}
function historyText() {
  if (!SIM.turns.length) return "(no turns played yet)";
  return SIM.turns.map(t => `-- Round ${t.round}, ${SIDE(t.side)} --\nPlan: ${t.turn_plan || ""}\n` + t.moves.map(m => `${m.unit} ${m.type}${m.target ? " -> " + m.target : ""}${m.to ? " to " + m.to : ""}: ${m.resultText || "done"}`).join("\n")).join("\n").slice(-30000);
}
const MOVE_SCHEMA = `{"unit":"A3","phase":"Movement|Shooting|Charge|Fight|Command|Hero|Combat|End","type":"move|advance|fall_back|remain|deep_strike|reserve_arrival|shoot|charge|fight|ability|stratagem|action",
 "to":"<zone or objective id, for movement>","target":"<enemy unit id, for shoot/charge/fight>","fallback_target":"<second choice id or null>",
 "weapons":[{"name":"<exact weapon name>","models":<models using it>}],"modifiers":{"hit":0,"wound":0,"reroll_hits":"none|ones|all","reroll_wounds":"none|ones|all","half_range":false},
 "distance":<charge distance in inches after moving, for charges>,"engaged":<true if fighting without charging this turn>,
 "detail":"<for ability/stratagem/action: what and its effect>","thinking":"...","coach":"...",
 "alternatives":[{"option":"...","why_not":"..."}]}`;
function deployPrompt() {
  return `You are simulating a competitive game move by move: deployment first. ${styleGuide()}

${setupText()}
First turn: ${SIM.setup.ft ? "Army " + SIM.setup.ft + " (decided)" : "not decided: decide who goes first and why, as the players would (roll-off winner's choice)"}.

${rulesText()}

UNITS (use these ids):
${rosterText(SIM)}


BOARD MODEL: there is no exact geometry. Describe positions with zones: "A deployment zone", "A half", "midfield", "B half", "B deployment zone", plus objective ids you define, with a flank (left/centre/right) when it matters, e.g. "O3 (centre)" or "A deployment zone, left, behind ruin".

Reply with only JSON:
{"first_turn":"A"|"B","first_turn_reasoning":"...",
 "objectives":[{"id":"O1","name":"<e.g. A home>","where":"<zone and flank>"}],
 "plans":{"A":"<Army A's game plan in 3-4 sentences, player voice>","B":"..."},
 "deployment":[{"unit":"A1","to":"<zone/flank or 'reserves'>","reserves":false,"thinking":"...","coach":"..."}]}
Deploy every unit, alternating as the players would; reserves only where the rules allow.`;
}
function turnPrompt(round, side) {
  const prev = SIM.turns.length ? SIM.turns[SIM.turns.length - 1] : null;
  return `You are simulating a competitive game move by move. ${styleGuide()}

${setupText()}

${rulesText()}

OBJECTIVES: ${SIM.objectives.map(o => `${o.id} ${o.name} (${o.where})`).join("; ")}
GAME PLANS: A: ${SIM.plans.A || ""} | B: ${SIM.plans.B || ""}

BOARD STATE NOW (after everything below was resolved with exact dice maths):
${rosterText(SIM)}
SCORE SO FAR: Army A ${SIM.vp.A}, Army B ${SIM.vp.B}.

GAME SO FAR (each attack/charge result was resolved by the simulator):
${historyText()}

NOW: Battle round ${round}, ${SIDE(side)}'s turn.
1) First score the PREVIOUS turn${prev ? ` (round ${prev.round}, ${SIDE(prev.side)})` : " (none: give zeros)"}: victory points each side earned during it under the missions and battle tactics, from the board state above. Be conservative and explain.
2) Then play ${SIDE(side)}'s whole turn, phase by phase, every unit that should act, in the order the player would activate them. You decide intentions only: the simulator rolls every charge and attack against the current wounds and tells you the result next turn, so give a fallback target when the first target might die first. Movement does not need dice.

Reply with only JSON:
{"score_previous":{"A":<vp>,"B":<vp>,"why":"..."},
 "turn_plan":"<the player's plan for this turn in 2-4 sentences, player voice, including scoring math>",
 "moves":[${MOVE_SCHEMA}],
 "opponent_view":"<what the opponent is thinking after this turn: threats and their best reply>"}`;
}
function finalPrompt() {
  const last = SIM.turns[SIM.turns.length - 1];
  return `The simulated game below has ended. ${setupText()}
OBJECTIVES: ${SIM.objectives.map(o => `${o.id} ${o.name} (${o.where})`).join("; ")}
FINAL BOARD STATE:
${rosterText(SIM)}
SCORE BEFORE THE LAST TURN WAS SCORED: Army A ${SIM.vp.A}, Army B ${SIM.vp.B}.
GAME LOG:
${historyText()}

Score the last turn (round ${last.round}, ${SIDE(last.side)}) and any end-of-game scoring, then write the post-game review as Pip (${PIP_PERSONA}): the decisive moments, what each side did well and badly, and the lessons.
Reply with only JSON:
{"score_previous":{"A":<vp>,"B":<vp>,"why":"..."},
 "decisive_moments":[{"round":2,"side":"A","what":"...","why_it_mattered":"..."}],
 "review":{"A":{"did_well":["..."],"mistakes":["..."]},"B":{"did_well":["..."],"mistakes":["..."]}},
 "lessons":["..."],"mvp":{"A":"<unit id>","B":"<unit id>"}}`;
}

// ---------- items for the stepper ----------
function resultText(r, mv) {
  if (!r) return "";
  if (r.note && !r.ok) return r.note;
  const S = SIM;
  if (r.kind === "charge") return `${r.success ? "Charge made" : "Charge failed"} (${r.distance}" needed, ${pfmt(r.p)} chance).`;
  if (r.kind === "shoot" || r.kind === "fight") {
    const t = S.units[r.target];
    return `${r.redirect ? r.redirect + " " : ""}${r.lost} wound${r.lost === 1 ? "" : "s"} on ${t.name}${r.killed ? `, ${r.killed} model${r.killed === 1 ? "" : "s"} slain` : ""}${r.destroyed ? " — destroyed" : ` — ${t.wl}/${t.max} wounds left`} (expected ${fx(r.expected, 1)}; ${r.lost ? "at least this much" : "chance of any damage"} ${pfmt(r.pAtLeast)}${r.destroyed ? "" : `; chance to destroy it ${pfmt(r.pDestroy)}`}).`;
  }
  return "";
}
function pushItem(it) { SIM.items.push({...it, snap: snapshot(SIM), key: "s" + SIM.items.length}); }

// ---------- run ----------
async function runSim() {
  const sample = await claude.use("sample");
  const st = $("#sim-status");
  if (!sample) { st.textContent = "Claude isn't available in this view."; return; }
  await refreshMatches();
  if (!MATCH.a.found.length || !MATCH.b.found.length) { st.textContent = "Paste both army lists first: the simulator needs units matched to datasheets."; return; }
  const s = state(), R = buildRoster();
  SIM = {setup: s, game: GAME, mode: $("#sim-mode").value, tier: $("#sim-depth").value, units: R.units, order: R.order, vp: {A: 0, B: 0}, turns: [], items: [],
         analysis: (PLAN && PLAN.analysis) || ($("#coach").hidden ? "" : $("#coach").innerText), objectives: [], plans: {}, created: new Date().toISOString()};
  SIMSTEP = 0; SIMSTOP = new AbortController();
  $("#sim-go").disabled = true; $("#sim-stop").hidden = false; $("#sim-save").hidden = true; $("#simbox").hidden = false;
  const total = 12; let call = 0;
  const ask = async (prompt, label) => {
    call++; st.textContent = `${label} (step ${call} of ${total}). Each step takes about a minute.`;
    try { return await sample.json(prompt, {modelTier: SIM.tier, cache: false, signal: SIMSTOP.signal}); }
    catch (e) {
      if (e && e.code === "refused") return sample.json(plainer(prompt), {modelTier: SIM.tier, cache: false, signal: SIMSTOP.signal});
      if (e && e.code === "invalid_json") return sample.json(prompt + "\n\nYour last reply was cut off. Keep it shorter: at most 14 moves, each thinking under 45 words, coach under 25 words.", {modelTier: SIM.tier, cache: false, signal: SIMSTOP.signal});
      throw e;
    }
  };
  try {
    const dep = await ask(deployPrompt(), "Deploying both armies");
    SIM.first = s.ft || (dep.first_turn === "B" ? "B" : "A");
    SIM.objectives = Array.isArray(dep.objectives) ? dep.objectives : [];
    SIM.plans = dep.plans || {};
    pushItem({kind: "plan", round: 0, side: SIM.first, title: `${SIDE(SIM.first)} goes first`, thinking: dep.first_turn_reasoning || "", plans: SIM.plans, objectives: SIM.objectives});
    for (const d of dep.deployment || []) {
      const u = SIM.units[d.unit]; if (!u) continue;
      if (d.reserves || /reserve/i.test(d.to || "")) { u.status = "reserves"; u.pos = "reserves"; } else u.pos = d.to || "deployment zone";
      pushItem({kind: "move", round: 0, side: u.side, phase: "Deployment", unit: d.unit, type: d.reserves ? "reserves" : "deploy", to: u.pos, thinking: d.thinking, coach: d.coach});
    }
    renderSim();
    const second = SIM.first === "A" ? "B" : "A";
    for (let round = 1; round <= 5; round++) {
      for (const side of [SIM.first, second]) {
        const j = await ask(turnPrompt(round, side), `Battle round ${round}: ${SIDE(side)} is playing its turn`);
        if (SIM.turns.length) addScore(j.score_previous);
        const turn = {round, side, turn_plan: j.turn_plan || "", opponent_view: j.opponent_view || "", moves: []};
        SIM.turnCharges = {};
        pushItem({kind: "turn", round, side, title: `${SIDE(side)}: turn plan`, thinking: turn.turn_plan});
        for (const mv of Array.isArray(j.moves) ? j.moves : []) {
          if (!mv || !mv.unit || mv.type === "remain") continue;
          const r = applyMove(SIM, mv);
          const m2 = {...mv, result: r, resultText: resultText(r, mv)};
          turn.moves.push(m2);
          pushItem({kind: "move", round, side, phase: mv.phase, unit: mv.unit, type: mv.type, to: mv.to, target: mv.target, detail: mv.detail,
                    thinking: mv.thinking, coach: mv.coach, alternatives: mv.alternatives, result: r, resultText: m2.resultText, calc: r && r.ok && r.spec ? r.spec : null});
        }
        pushItem({kind: "after", round, side, title: "What the opponent is thinking", thinking: turn.opponent_view});
        SIM.turns.push(turn); renderSim();
      }
    }
    const fin = await ask(finalPrompt(), "Scoring the game and writing the post-game review");
    addScore(fin.score_previous);
    SIM.review = fin;
    pushItem({kind: "review", round: "end", side: SIM.vp.A >= SIM.vp.B ? "A" : "B", title: "Post-game review", review: fin});
    SIM.done = true;
    st.textContent = `Game simulated: ${SIM.setup.fa} ${SIM.vp.A} – ${SIM.vp.B} ${SIM.setup.fb}. Step through every move below.`;
    $("#sim-save").hidden = false;
  } catch (e) {
    st.textContent = e && e.name === "AbortError" || (e && e.code === "aborted") ? "Simulation stopped. Everything played so far is below."
      : `The simulation stopped at step ${call} (${e && (e.code || e.message) || "unknown error"}). Everything played so far is below.`;
  } finally { $("#sim-go").disabled = false; $("#sim-stop").hidden = true; renderSim(); }
}
function addScore(sc) {
  if (!sc) return;
  const a = Math.max(0, +sc.A || 0), b = Math.max(0, +sc.B || 0);
  SIM.vp.A += a; SIM.vp.B += b;
  const last = SIM.turns[SIM.turns.length - 1];
  if (last) { last.scored = {A: a, B: b, why: sc.why || ""}; pushItem({kind: "score", round: last.round, side: last.side, title: `Scoring after ${SIDE(last.side)}'s turn`, scored: last.scored}); }
}

// ---------- rendering ----------
const SLAB = r => r === 0 ? "Deploy" : r === "end" ? "Review" : "R" + r;
function unitName(id) { const u = SIM.units[id]; return u ? u.name : id || ""; }
function boardHtml(snap) {
  const st = Object.fromEntries(snap.u.map(([id, wl, status, pos]) => [id, {wl, status, pos}]));
  const col = side => SIM.order.filter(id => SIM.units[id].side === side).map(id => {
    const u = SIM.units[id], s = st[id], frac = Math.max(0, s.wl) / u.max;
    return `<li class="${s.status === "destroyed" ? "dead" : ""}"><span class="bn">${esc(u.name)}</span><span class="hb"><i style="width:${frac * 100}%"></i></span><span class="src">${s.status === "destroyed" ? "destroyed" : `${Math.max(0, s.wl)}/${u.max} · ${esc(s.status === "reserves" ? "reserves" : s.pos)}`}</span></li>`; }).join("");
  return `<div class="vpbar"><b class="a">${esc(SIM.setup.fa)} ${snap.vp.A}</b><span>VP</span><b class="b">${snap.vp.B} ${esc(SIM.setup.fb)}</b></div>
    <div class="board"><ul class="bl a">${col("A")}</ul><ul class="bl b">${col("B")}</ul></div>`;
}
function renderSim() {
  const box = $("#simbox");
  if (!SIM || !SIM.items.length) { box.hidden = !SIM; return; }
  box.hidden = false;
  SIMSTEP = Math.max(0, Math.min(SIM.items.length - 1, SIMSTEP));
  const it = SIM.items[SIMSTEP];
  const rounds = [...new Set(SIM.items.map(x => x.round))];
  $("#sim-rounds").innerHTML = rounds.map(r => `<button type="button" data-r="${r}" aria-pressed="${it.round === r}">${SLAB(r)}</button>`).join("");
  $("#sim-dots").innerHTML = SIM.items.map((x, i) => `<button type="button" class="dot ${x.kind === "move" ? (x.side === "B" ? "b" : "a") : "p"}${x.result && x.result.destroyed ? " kill" : ""}" data-i="${i}" aria-label="${esc(SLAB(x.round))} ${esc(x.title || unitName(x.unit))}" aria-current="${i === SIMSTEP}"></button>`).join("");
  $("#sim-count").textContent = `${SIMSTEP + 1} of ${SIM.items.length}`;
  const card = $("#sim-card"), list = a => Array.isArray(a) && a.length;
  const head = `${it.round === 0 ? "Deployment" : it.round === "end" ? "After the game" : "Battle round " + it.round} · ${esc(it.side === "B" ? SIM.setup.fb : SIM.setup.fa)}${it.phase ? " · " + esc(it.phase) : ""}`;
  card.className = "mv " + (it.kind === "move" ? (it.side === "B" ? "b" : "a") : "p");
  if (it.kind === "move") {
    const verb = {shoot: "shoots", fight: "fights", charge: "charges", move: "moves", advance: "advances", fall_back: "falls back", deep_strike: "arrives from deep strike", reserve_arrival: "arrives from reserves", deploy: "deploys", reserves: "goes into reserves", ability: "uses an ability", stratagem: "uses a stratagem", action: "does an action"}[it.type] || it.type;
    card.innerHTML = `<div class="mv-k">${head}</div>
      <h3 class="mv-t">${esc(unitName(it.unit))} ${esc(verb)}${it.target ? " → " + esc(unitName(it.target)) : ""}${it.to && !it.target ? " → " + esc(it.to) : ""}</h3>
      ${it.detail ? `<p class="mv-to">${esc(it.detail)}</p>` : ""}
      ${it.thinking ? `<blockquote class="voice">${esc(it.thinking)}</blockquote>` : ""}
      ${it.coach ? pipSay(esc(it.coach)) : ""}
      ${list(it.alternatives) ? `<details><summary>Alternatives considered</summary><ul class="plan">${it.alternatives.map(a => `<li><b>${esc(a.option)}</b>: ${esc(a.why_not)}</li>`).join("")}</ul></details>` : ""}
      ${it.resultText ? `<p class="res ${it.result && it.result.destroyed ? "kill" : ""}"><b>Result:</b> ${esc(it.resultText)} <span class="src">${SIM.mode === "roll" ? "(rolled)" : "(most likely outcome)"}</span></p>` : ""}`;
  } else if (it.kind === "score") {
    card.innerHTML = `<div class="mv-k">${head}</div><h3 class="mv-t">${esc(it.title)}</h3><p class="mv-score">${esc(SIM.setup.fa)} +${it.scored.A} · ${esc(SIM.setup.fb)} +${it.scored.B}</p><p>${esc(it.scored.why)}</p><p class="src">Scored by Claude from the board state and mission rules it was given; check mission specifics yourself.</p>`;
  } else if (it.kind === "plan") {
    card.innerHTML = `<div class="mv-k">${head}</div><h3 class="mv-t">${esc(it.title)}</h3>${it.thinking ? `<blockquote class="voice">${esc(it.thinking)}</blockquote>` : ""}
      <dl class="mv-d"><dt>${esc(SIM.setup.fa)} game plan</dt><dd>${esc(it.plans.A || "")}</dd><dt>${esc(SIM.setup.fb)} game plan</dt><dd>${esc(it.plans.B || "")}</dd>
      <dt>Objectives</dt><dd>${(it.objectives || []).map(o => `${esc(o.id)} ${esc(o.name)} (${esc(o.where)})`).join("; ")}</dd></dl>`;
  } else if (it.kind === "review") {
    const r = it.review, side = k => r.review && r.review[k] ? `<dt>${esc(k === "A" ? SIM.setup.fa : SIM.setup.fb)}</dt><dd><b>Did well:</b> ${(r.review[k].did_well || []).map(esc).join(" ")}<br><b>Mistakes:</b> ${(r.review[k].mistakes || []).map(esc).join(" ")}</dd>` : "";
    card.innerHTML = `<div class="mv-k">${head}</div>${pipSay("Good game! Here's what decided it.", "Pip's review")}<h3 class="mv-t">Final score: ${esc(SIM.setup.fa)} ${SIM.vp.A} – ${SIM.vp.B} ${esc(SIM.setup.fb)}</h3>
      ${list(r.decisive_moments) ? `<b>Decisive moments</b><ul class="plan">${r.decisive_moments.map(d => `<li>R${esc(d.round)} ${esc(d.side === "B" ? SIM.setup.fb : SIM.setup.fa)}: ${esc(d.what)} — ${esc(d.why_it_mattered)}</li>`).join("")}</ul>` : ""}
      <dl class="mv-d">${side("A")}${side("B")}</dl>${list(r.lessons) ? `<b>Lessons</b><ul class="plan">${r.lessons.map(l => `<li>${esc(l)}</li>`).join("")}</ul>` : ""}`;
  } else {
    card.innerHTML = `<div class="mv-k">${head}</div><h3 class="mv-t">${esc(it.title)}</h3>${it.thinking ? `<blockquote class="voice">${esc(it.thinking)}</blockquote>` : ""}`;
  }
  const mathEl = $("#sim-math");
  if (it.calc) { mathEl.hidden = false; renderMath({...it, kind: "move"}, mathEl.querySelector("div")); } else mathEl.hidden = true;
  $("#sim-board").innerHTML = boardHtml(it.snap);
  $("#sim-prev").disabled = SIMSTEP === 0; $("#sim-next").disabled = SIMSTEP === SIM.items.length - 1;
}
function simGo(i) { SIMSTEP = i; renderSim(); }
async function saveSim() {
  const db = await DBP, b = $("#sim-save");
  if (!db || !SIM) { b.textContent = "Saving needs you signed in"; return; }
  const body = {created: SIM.created, game: SIM.game, setup: {fa: SIM.setup.fa, fb: SIM.setup.fb, da: detName(SIM.setup.da), db: detName(SIM.setup.db), ma: SIM.setup.ma, mb: SIM.setup.mb, la: SIM.setup.la, lb: SIM.setup.lb},
    mode: SIM.mode, vp: SIM.vp, units: SIM.units, order: SIM.order, objectives: SIM.objectives, plans: SIM.plans, items: SIM.items, review: SIM.review || null};
  let txt = JSON.stringify(body);
  if (txt.length > 240000) { body.items = SIM.items.map((x, i) => (x.kind === "move" && i % 3) ? {...x, snap: null} : x); txt = JSON.stringify(body); }
  const id = `${SIM.created.slice(0, 10)}-${slug(SIM.setup.fa)}-vs-${slug(SIM.setup.fb)}-${(await sha256(txt)).slice(0, 6)}`;
  try { await db.doc("sims/" + id).set({...body, id}); b.textContent = "Saved"; b.disabled = true; loadSimList(); } catch (e) { b.textContent = "Couldn't save (" + (e.code || e.message) + ")"; }
}
let SIMLIST = [];
async function loadSimList() {
  const db = await DBP; if (!db) return;
  db.collection("sims").onSnapshot(s => {
    SIMLIST = s.docs.map(d => d.data()).sort((a, b) => String(b.created).localeCompare(String(a.created)));
    const sel = $("#sim-open");
    sel.hidden = !SIMLIST.length;
    sel.innerHTML = `<option value="">Open a saved simulation…</option>` + SIMLIST.map(x => `<option value="${esc(x.id)}">${esc(x.setup.fa)} ${x.vp.A}–${x.vp.B} ${esc(x.setup.fb)} · ${esc(String(x.created).slice(0, 10))}</option>`).join("");
  });
}
async function openSim(id) {
  const x = SIMLIST.find(s => s.id === id); if (!x) return;
  if (x.game !== GAME) await setGame(x.game);
  $("#fa").value = x.setup.fa; $("#fb").value = x.setup.fb;
  await fillDets($("#da"), x.setup.fa, x.setup.da); await fillDets($("#db"), x.setup.fb, x.setup.db);
  $("#la").value = x.setup.la || ""; $("#lb").value = x.setup.lb || ""; $("#ma").value = x.setup.ma || ""; $("#mb").value = x.setup.mb || "";
  await refreshMatches(); render();
  let lastSnap = null;
  const items = x.items.map(it => { if (it.snap) lastSnap = it.snap; return {...it, snap: it.snap || lastSnap}; });
  SIM = {...x, setup: {...state(), ...x.setup}, items, turns: [], done: true};
  SIMSTEP = 0; $("#sim-save").hidden = true;
  $("#sim-status").textContent = `Saved simulation: ${x.setup.fa} ${x.vp.A} – ${x.vp.B} ${x.setup.fb}.`;
  renderSim();
}
function initSim() {
  $("#sim-go").addEventListener("click", runSim);
  $("#sim-stop").addEventListener("click", () => SIMSTOP && SIMSTOP.abort());
  $("#sim-save").addEventListener("click", saveSim);
  $("#sim-prev").addEventListener("click", () => simGo(SIMSTEP - 1));
  $("#sim-next").addEventListener("click", () => simGo(SIMSTEP + 1));
  $("#sim-rounds").addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (b) simGo(SIM.items.findIndex(x => String(x.round) === b.dataset.r)); });
  $("#sim-dots").addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) simGo(+b.dataset.i); });
  $("#simbox").addEventListener("keydown", e => { if (e.target.matches("input,select,textarea")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); simGo(SIMSTEP + 1); } else if (e.key === "ArrowLeft") { e.preventDefault(); simGo(SIMSTEP - 1); } });
  $("#sim-open").addEventListener("change", e => e.target.value && openSim(e.target.value));
  loadSimList();
}
