/* Move-by-move game simulator.
 * Claude plays each player turn (moves, targets, reasoning in the voice of a top player, coach notes).
 * The page resolves every charge, shooting and fight activation exactly from the official profiles
 * against the CURRENT state of the board, then feeds what happened into the next turn.
 * Depends on index.html globals ($, esc, pct, norm, state, GAME, MATCH, RS, rulesFor, unitBrief,
 * armyRulesBrief, detName, D, predict, features) and app2.js (C, DBP, renderMath, fx, pfmt, sha256, slug). */
"use strict";
let SIM = null, SIMSTEP = 0, SIMSTOP = null, SIMLINK = null;

// ---------- roster ----------
function lineCount(line, u) {
  const m = String(line || "").match(/^\s*(\d{1,2})\s*x?\s+\D/i) || String(line || "").match(/\b(\d{1,2})\s*x\s/i);
  if (m) return Math.max(1, Math.min(40, +m[1]));
  if (GAME === "aos") return +(u.stats?.UnitSize) || 1;
  return (u.points && u.points[0] && +u.points[0].models) || 1;
}
function buildRoster() {
  const units = {}, order = [], issues = [];
  for (const [side, m] of [["A", MATCH.a], ["B", MATCH.b]]) {
    let i = 0; const idOf = new Map();
    for (const f of m.found) {
      i++; const id = side + i, n = f.models || lineCount(f.line, f.unit);
      const allocation=C.modelAllocation(f.unit,GAME,n),caps=allocation.profiles.map(p=>parseInt(p.W)||1);
      if(allocation.issue)issues.push(f.unit.name+": "+allocation.issue);
      const total=caps.reduce((a,b)=>a+b,0);
      idOf.set(f,id);
      units[id]={id,side,name:f.unit.name,fi:m.found.indexOf(f),models:n,W:Math.max(...caps),caps,wl:total,max:total, pos: "not deployed", status: "table", engaged: [], enh: f.enh || null, warlord: !!f.warlord};
      order.push(id);
    }
    // attached leaders: point each leader at its bodyguard unit
    for (const f of m.found) if (f.group != null && f.role !== "bodyguard") {
      const bg = m.found.find(o => o !== f && o.group === f.group && o.role === "bodyguard");
      if (bg) { units[idOf.get(f)].attachedTo = idOf.get(bg); (units[idOf.get(bg)].leaders ||= []).push(idOf.get(f)); }
    }
  }
  return {units, order, issues};
}
function entryOf(u) { const m = u.side === "A" ? MATCH.a : MATCH.b; return m.found[u.fi] || m.found.find(f => f.unit.name === u.name); }
const alive = u => u && u.status !== "destroyed";
// The fixed allocation order gives a unique casualty state for the remaining wounds.
function remainingCaps(u){
  const caps=u.caps||Array(u.models).fill(u.W);
  if(u.wl<=0)return [];
  let total=0,i=caps.length;
  while(i>0&&total<u.wl)total+=caps[--i];
  return caps.slice(i);
}
function modelsAlive(u){return remainingCaps(u).length;}
function firstWounds(u){const caps=remainingCaps(u);return caps.length?u.wl-caps.slice(1).reduce((a,b)=>a+b,0):0;}
function rosterText(S) {
  return S.order.map(id => { const u = S.units[id];
    const e = entryOf(u) || {}, gear = (e.wargear || []).slice(0, 6).join(", ");
    return `${id} ${u.name}${u.attachedTo ? ` (attached leader of ${u.attachedTo}; moves with it)` : ""}${u.leaders ? ` (led by ${u.leaders.join("+")})` : ""}${u.enh ? ` [Enhancement: ${u.enh}]` : ""}${u.warlord ? " [Warlord]" : ""}: ${u.status === "destroyed" ? "DESTROYED" : `${modelsAlive(u)}/${u.models} models, ${u.wl}/${u.max} wounds, ${u.status === "reserves" ? "in reserves" : "at " + u.pos}${u.engaged.length ? ", engaged with " + u.engaged.join("+") : ""}`}${gear && u.status !== "destroyed" ? ` · wargear: ${gear}` : ""}`; }).join("\n");
}
function snapshot(S) { return {u: S.order.map(id => { const u = S.units[id]; return [id, u.wl, u.status, u.pos]; }), vp: {...S.vp}, obj: S.control ? {...S.control} : {}}; }

// ---------- dice resolution ----------
function pickFromPmf(pmf, mode) {
  if (mode === "roll") { let r = Math.random(), c = 0; for (let k = 0; k < pmf.length; k++) { c += pmf[k]; if (r <= c) return k; } return pmf.length - 1; }
  let c = 0; for (let k = 0; k < pmf.length; k++) { c += pmf[k]; if (c >= 0.5) return k; } return pmf.length - 1;
}
function p2d6AtLeast(d) { let n = 0; for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) if (a + b >= d) n++; return n / 36; }
function datasheet(u) { return (entryOf(u) || {}).unit; }
function leaderSheets(S, u) { // datasheets plus enhancement text of alive leaders attached to u
  const rs = u.side === "A" ? RS.a : RS.b;
  return (u.leaders || []).map(id => S.units[id]).filter(alive).map(l => { const e = entryOf(l), ds = datasheet(l); if (!ds) return null; const en = enhAbility(rs, e || {}); return {...ds, abilities: [...(ds.abilities || []), ...(en ? [en] : [])]}; }).filter(Boolean);
}
function destroyUnit(S, u) {
  // surviving characters fight on alone and stay engaged with whoever was fighting their unit
  (u.leaders || []).forEach(l => { const x = S.units[l]; if (!x || x.attachedTo !== u.id) return; x.attachedTo = null;
    if (alive(x)) for (const id of u.engaged) { const foe = S.units[id]; if (!alive(foe)) continue; if (!x.engaged.includes(id)) x.engaged.push(id); if (!foe.engaged.includes(x.id)) foe.engaged.push(x.id); } });
  u.status = "destroyed"; u.engaged = [];
  S.order.forEach(id => { const o = S.units[id]; o.engaged = o.engaged.filter(x => x !== u.id); });
}
// Attacks on an attached unit: one exact distribution for the whole unit, then the drawn result is taken off its
// members in allocation order. Precision weapons are resolved first and start with the character they pick out.
function resolveGroupAttack(S, mv, {res, att, tgt, group, precise, volley, wnames, mods}) {
  const sheet = u => { const e = entryOf(u) || {}, ds = datasheet(u), en = enhAbility(u.side === "A" ? RS.a : RS.b, e); return ds && {...ds, abilities: [...(ds.abilities || []), ...(en ? [en] : [])]}; };
  const build = () => { const live = group.filter(alive);
    return {live, G: WHEngagement.groupTarget(C, live.map(u => ({unit: sheet(u), models: modelsAlive(u), starting: u.models, first: firstWounds(u), bodyguard: u === group[0]})), live.indexOf(tgt))}; };
  if (group.some(u => !datasheet(u))) return {...res, note: "Profile not found for this unit; not resolved."};
  const {G} = build();
  if (G.error) return {...res, note: "Attack not resolved: " + G.error};
  const state = group.map(u => ({unit: u.side + ":U" + (u.fi + 1), models: modelsAlive(u), first: firstWounds(u)}));
  const before = {models: modelsAlive(tgt), first: firstWounds(tgt), wl: tgt.wl}, start = new Map(group.map(u => [u, {wl: u.wl, n: modelsAlive(u)}]));
  const chars = [tgt, ...group].filter((u, i, a) => u !== group[0] && a.indexOf(u) === i);
  const take = (n, order) => { for (const u of order) { const k = Math.min(u.wl, n); u.wl -= k; n -= k; } };
  const roll = (vs, order, opt) => { // one stage of the volley against the members as they now stand
    const live = group.filter(alive).filter(u => u.wl > 0); if (!vs.length || !live.length) return;
    let r;
    if (live.length > 1 && live[0] === group[0]) { const g = WHEngagement.groupTarget(C, live.map(u => ({unit: sheet(u), models: modelsAlive(u), starting: u.models, first: firstWounds(u), bodyguard: u === group[0]})), Math.max(0, live.indexOf(tgt)));
      if (g.error) throw new Error(g.error); r = C.resolve(vs, g.target, GAME, mods, {...g.opts, noPrecision: !opt}); }
    else r = C.resolve(vs, C.parseTarget(sheet(live[0]), GAME, {models: modelsAlive(live[0]), startingModels: live[0].models, leaders: []}), GAME, mods, {woundsRemaining: firstWounds(live[0])});
    take(pickFromPmf(r.woundsLost, S.mode), order);
  };
  let r;
  try {
    r = C.resolve(volley, G.target, GAME, mods, {...G.opts, noPrecision: !precise});
    if (precise) { roll(volley.filter(v => v.weapon.precision), [...chars, group[0]], true); roll(volley.filter(v => !v.weapon.precision), [group[0], ...chars], false); }
    else roll(volley, [group[0], ...chars], false);
  } catch (e) { start.forEach((x, u) => { u.wl = x.wl; }); return {...res, note: "Attack not resolved: " + e.message}; }
  const parts = group.map(u => ({id: u.id, lost: start.get(u).wl - u.wl, killed: start.get(u).n - modelsAlive(u), destroyed: u.wl <= 0}));
  const lost = parts.reduce((n, p) => n + p.lost, 0), killed = parts.reduce((n, p) => n + p.killed, 0);
  if (mv.type === "fight" && !WHEngagement.attachedGroup(S, att).some(x => x.engaged.some(id => group.some(u => u.id === id)))) { att.engaged.push(group[0].id); group[0].engaged.push(att.id); }
  for (const u of group) if (u.wl <= 0) destroyUnit(S, u);
  const applied = [...new Set((r.steps || []).flatMap(x => (x.probs && x.probs.applied) || []))];
  const spec = {precision: precise, attacker: {army: att.side, unit: att.side + ":U" + (att.fi + 1), mode: mv.type, weapons: wnames},
    target: {army: tgt.side, unit: tgt.side + ":U" + (tgt.fi + 1), models: before.models, wounds_remaining: before.first, group: state},
    modifiers: {hit: mods.hit, wound: mods.wound, reroll_hits: mods.rerollHits || "none", reroll_wounds: mods.rerollWounds || "none", half_range: mods.halfRange, cover: mods.cover, stationary: mods.stationary, charged: mods.charged, indirect: mods.indirect, spotted: mods.spotted, plunging: mods.plunging},
    outcome: "damage_at_least", threshold: Math.max(1, lost), repeats: 1};
  return {...res, ok: true, target: tgt.id, applied, lost, killed, parts, destroyed: tgt.status === "destroyed", expected: r.expectedDamage, pDestroy: WHEngagement.namedDestroyed(G, r),
    pAtLeast: r.pAtLeastDamage(Math.max(1, lost)), spec, before};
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
  const n=modelsAlive(att),entry=entryOf(att),volley=[],wnames=[];
  const checked=WHEngagement.volley({weapons:mv.weapons,profiles:ad.weapons,maxModels:n,loadout:urLoadout(ad,att.models,entry),mode:mv.type});
  if(checked.error)return {...res,note:checked.error};
  for(const v of checked.profiles){
    const pw=C.parseWeapon(v.raw,GAME);
    if(GAME!=="aos"&&isNaN(pw.strength))return {...res,note:"Non-numeric strength: "+v.raw.name};
    volley.push({weapon:pw,firers:v.firers});wnames.push({name:v.raw.name,models:v.firers});
  }
  // A living bodyguard and its characters are one target. A character can be picked out only by Precision.
  const group = GAME === "40k" ? WHEngagement.attachedGroup(S, tgt) : [tgt];
  const precise = group.length > 1 && volley.some(v => v.weapon.precision) && tgt !== group[0];
  if (group.length > 1 && !precise && tgt !== group[0]) res.redirect = `${tgt.name} is attached to ${group[0].name}, so the attacks hit the bodyguard first.`;
  const td2 = datasheet(tgt); if (!td2) return {...res, note: "Profile not found for this unit; not resolved."};
  const md = mv.modifiers || {};
  const mods = {hit: +md.hit || 0, wound: +md.wound || 0, rerollHits: ["ones", "all"].includes(md.reroll_hits) ? md.reroll_hits : null,
                rerollWounds: ["ones", "all"].includes(md.reroll_wounds) ? md.reroll_wounds : null, halfRange: !!md.half_range,
                cover: !!md.cover && (mv.type === "shoot" || GAME === "aos"), targetCharged: GAME === "aos" && S.turnCharges[tgt.id] === true, stationary: !!md.stationary && mv.type === "shoot", indirect: !!md.indirect, spotted: !!md.spotted, plunging: !!md.plunging && mv.type === "shoot",
                charged: mv.type === "fight" && (S.turnCharges[att.id] === true || !!md.charged)};
  if (group.length > 1) return resolveGroupAttack(S, mv, {res, att, tgt, group, precise, volley, wnames, mods});
  const before = {models: modelsAlive(tgt), first: firstWounds(tgt), wl: tgt.wl};
  const target=C.parseTarget(td2,GAME,{models:before.models,startingModels:tgt.models,leaders:leaderSheets(S,tgt)});
  if(target.compositionIssue||target.mixedDefense)return {...res,note:"Attack not resolved: "+(target.compositionIssue||"mixed defensive profiles require allocation-group rules not yet implemented")};
  let r;try{r=C.resolve(volley,target,GAME,mods,{woundsRemaining:before.first});}catch(e){return {...res,note:"Attack not resolved: "+e.message};}
  const applied = [...new Set((r.steps || []).flatMap(x => (x.probs && x.probs.applied) || []))];
  const lost = Math.min(before.wl, pickFromPmf(r.woundsLost, S.mode));
  tgt.wl = before.wl - lost;
  const killed = before.models - modelsAlive(tgt);
  if (tgt.wl <= 0) destroyUnit(S, tgt);
  if (mv.type === "fight" && alive(tgt) && !att.engaged.includes(tgt.id)) { att.engaged.push(tgt.id); tgt.engaged.push(att.id); }
  const spec = {attacker: {army: att.side, unit: att.side+":U"+(att.fi+1), mode: mv.type, weapons: wnames}, target: {group: [{unit:tgt.side+":U"+(tgt.fi+1),models:before.models,first:before.first}],army:tgt.side,unit:tgt.side+":U"+(tgt.fi+1),models:before.models,starting_models:tgt.models,wounds_remaining:before.first},
                modifiers: {hit: mods.hit, wound: mods.wound, reroll_hits: mods.rerollHits || "none", reroll_wounds: mods.rerollWounds || "none", half_range: mods.halfRange, cover: mods.cover, stationary: mods.stationary, charged: mods.charged, indirect: mods.indirect},
                outcome: "damage_at_least", threshold: Math.max(1, lost), repeats: 1};
  return {...res, ok: true, target: tgt.id, applied, lost, killed, destroyed: tgt.status === "destroyed", expected: r.expectedDamage, pDestroy: r.pDestroy,
          pAtLeast: lost > 0 ? r.pAtLeastDamage(lost) : r.pAtLeastDamage(1), spec, before};
}
function resolveCharge(S, mv) {
  const u = S.units[mv.unit], t = S.units[mv.target];
  if (!alive(u)) return {kind: "charge", ok: false, note: `${mv.unit} was destroyed.`};
  if (!alive(t)) { S.turnCharges[u.id] = false; return {kind: "charge", ok: false, note: `${t ? t.name : mv.target} was already destroyed, so there was nothing to charge.`}; }
  const d=Number(mv.distance);
  if(!Number.isInteger(d)||d<2||d>13)return {kind:"charge",ok:false,note:"Charge distance missing or invalid; cannot infer it from abstract zones."};
  const p = d > 12 ? 0 : p2d6AtLeast(d);
  const success = S.mode === "roll" ? Math.random() < p : p >= 0.5;
  S.turnCharges[u.id] = success;
  if (success) { u.pos = t.pos; (u.leaders || []).forEach(l => { const x = S.units[l]; if (alive(x) && x.attachedTo === u.id) { x.pos = t.pos; S.turnCharges[x.id] = true; } }); if (!u.engaged.includes(t.id)) u.engaged.push(t.id); if (!t.engaged.includes(u.id)) t.engaged.push(u.id); }
  return {kind: "charge", ok: true, success, p, distance: d};
}
function applyMove(S, mv, activeSide) {
  const checked=WHEngagement.action(S,mv,activeSide,S.turnUsed);
  if(checked.error)return {kind:mv.type,ok:false,note:checked.error};
  const phase=GAME==="40k"?WHEngagement.phaseCheck(mv,S.round,S.phaseRank||0):{rank:0};
  if(phase.error)return {kind:mv.type,ok:false,note:phase.error};
  if(GAME==="40k"&&mv.type==="deep_strike"){
    const u=S.units[mv.unit], group=[u,...(u.leaders||[]).map(id=>S.units[id]).filter(alive)];
    if(!group.every(x=>(datasheet(x)?.abilities||[]).some(a=>/^deep strike$/i.test(a.name||""))))return {kind:mv.type,ok:false,note:"Deep Strike not established for every attached unit; special grant not adjudicated."};
  }
  const resolved=applyCheckedMove(S,mv);
  if(resolved.ok){S.turnUsed.add(checked.key);S.phaseRank=phase.rank;}
  return resolved;
}
function applyCheckedMove(S, mv) {
  const u = S.units[mv.unit];
  if (!u) return {kind: mv.type, ok: false, note: `Unknown unit ${mv.unit}.`};
  if (mv.type === "shoot" || mv.type === "fight") return resolveAttack(S, mv);
  if (mv.type === "charge") return resolveCharge(S, mv);
  if (!alive(u)) return {kind: mv.type, ok: false, note: `${u.name} was destroyed before it could act.`};
  if (["move", "advance", "fall_back", "deep_strike", "reserve_arrival", "deploy", "pile_in"].includes(mv.type)) {
    if (mv.to) { u.pos = mv.to; (u.leaders || []).forEach(l => { const x = S.units[l]; if (alive(x) && x.attachedTo === u.id) x.pos = mv.to; }); }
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
- Play to win the mission: units score, screen, trade and deny. Skip units with nothing useful to do.
- ${GROUND_RULES.replace(/\n/g, " ")} Victory points must follow the mission rules given; if none are given, mark scoring [Unverified].`;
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
${armyRulesBrief(RS.a, detName(SIM.setup.da), typeof MATCH !== "undefined" ? MATCH.a : null)}
== Army A datasheets ==
${uniq(MATCH.a).map(unitBrief).join("\n\n")}
== Army B rules ==
${armyRulesBrief(RS.b, detName(SIM.setup.db), typeof MATCH !== "undefined" ? MATCH.b : null)}
== Army B datasheets ==
${uniq(MATCH.b).map(unitBrief).join("\n\n")}

${benchmarkNotice(SIM.setup)}
${promptScouting(SIM.setup,[SIM.setup.fa,SIM.setup.fb])}

ARMY LISTS AS WRITTEN
-- Army A --
${(SIM.setup.la || "(not provided)").slice(0, 12000)}
-- Army B --
${(SIM.setup.lb || "(not provided)").slice(0, 12000)}

PARSED ROSTERS (models, wargear, enhancements, attached leaders):
Army A:
${rosterSummary(MATCH.a)}
Army B:
${rosterSummary(MATCH.b)}

${missionBlock(SIM.setup)}

${SIM.comp || ""}

${coreRules()}

ATTACK MODIFIERS the page applies automatically from the datasheets (11th edition rules): Stealth and cover both give the target the "benefit of cover", which worsens the attacker's BS by 1 against ranged attacks (set "cover" true only when every target model is Infantry/Beasts/Swarm in a terrain area, or the target is not fully visible because of terrain); "-1 to be hit/wounded" abilities (including attached leaders' and enhancements'); Heavy +1 to hit (set "stationary" true when no model moved more than 3"); Lance +1 to wound after a charge; Indirect Fire (set "indirect" true when firing without line of sight: only unmodified 6s hit, or 4+ if "spotted" is also true because the unit stayed still and a friendly unit sees the target; the target always has cover); "plunging" true gives +1 BS when the firer is on terrain 3"+ high and the target is within 12". Do not add any of these again in "hit"/"wound".
Attached leaders are listed with "attached leader of": a bodyguard and its characters are one target. Aim at the bodyguard to attack the unit. Aim at the character only with Precision weapons, which are then allocated to it first; other weapons hit the bodyguard first. A charge or fight by the unit engages its characters too, so give each attached character its own fight activation.`;
}
function historyText() {
  if (!SIM.turns.length) return "(no turns played yet)";
  return SIM.turns.map(t => `-- Round ${t.round}, ${SIDE(t.side)} --\nPlan: ${t.turn_plan || ""}\n` + t.moves.map(m => `${m.unit} ${m.type}${m.target ? " -> " + m.target : ""}${m.to ? " to " + m.to : ""}: ${m.resultText || "done"}`).join("\n")).join("\n").slice(-30000);
}
const MOVE_SCHEMA = `{"unit":"A3","phase":"Movement|Shooting|Charge|Fight|Command|Hero|Combat|End","type":"move|advance|fall_back|remain|deep_strike|reserve_arrival|shoot|charge|fight|ability|stratagem|action",
 "to":"<zone or objective id, for movement>","target":"<enemy unit id, for shoot/charge/fight>","fallback_target":"<second choice id or null>",
 "weapons":[{"name":"<exact weapon name>","models":<models using it>}],"modifiers":{"hit":0,"wound":0,"reroll_hits":"none|ones|all","reroll_wounds":"none|ones|all","half_range":false,"cover":false,"stationary":false,"indirect":false,"spotted":false,"plunging":false},
 "distance":<charge distance in inches after moving, for charges>,"engaged":<true if fighting without charging this turn>,
 "detail":"<for ability/stratagem/action: what and its effect>","thinking":"...","coach":"...",
 "alternatives":[{"option":"...","why_not":"..."}]}`;
function deployPrompt() {
  return `You are simulating a competitive game move by move: deployment first. ${styleGuide()}

${setupText()}
First turn: Army ${SIM.first} (fixed before planning${SIM.setup.ft?" by user input":GAME==="40k"?" by a fair simulated roll-off; winner takes first turn":" as a hypothetical branch"}). Do not change it; explain each side's preferred tempo separately.

${rulesText()}

UNITS (use these ids):
${rosterText(SIM)}


BOARD MODEL: no exact geometry; movement, line of sight, reserves, charge distance, objective control and scoring are not verified. This is a conditional coaching walkthrough, not a legal game simulation. Do not invent exact distances or claim legality from zones. Describe positions with zones: "A deployment zone", "A half", "midfield", "B half", "B deployment zone", plus objective ids you define, with a flank (left/centre/right) when it matters, e.g. "O3 (centre)" or "A deployment zone, left, behind ruin".

Reply with only JSON:
{"first_turn":"A"|"B","first_turn_reasoning":"...",
 "objectives":[{"id":"O1","name":"<e.g. A home>","where":"<zone and flank>"}],
 "plans":{"A":"<Army A's game plan in 3-4 sentences, player voice>","B":"..."},
 "deployment":[{"unit":"A1","to":"<zone/flank or 'reserves'>","reserves":false,"thinking":"...","coach":"..."}]}
Deploy every unit, alternating as the players would; reserves only where the rules allow. Attached leaders deploy together with their bodyguard.`;
}
function turnPrompt(round, side) {
  const prev = SIM.turns.length ? SIM.turns[SIM.turns.length - 1] : null;
  return `You are simulating a competitive game move by move. ${styleGuide()}

${setupText()}

${rulesText()}

OBJECTIVES: ${SIM.objectives.map(o => `${o.id} ${o.name} (${o.where})`).join("; ")}
GAME PLANS: A: ${SIM.plans.A || ""} | B: ${SIM.plans.B || ""}

ILLUSTRATIVE BOARD STATE NOW (supported attack distributions conditional on assumptions; movement and scoring unverified):
${rosterText(SIM)}
SCORE: not adjudicated. The abstract zones cannot establish control or mission event eligibility.

GAME SO FAR (conditional attack/charge results; unverified movement and actions):
${historyText()}

NOW: Battle round ${round}, ${SIDE(side)}'s turn.
1) Explain possible scoring opportunities or denial from the PREVIOUS turn, conditional on observed mission eligibility. Do not award numerical VP; the separate mission planner accepts observed facts.
2) Then play ${SIDE(side)}'s whole turn, phase by phase, every unit that should act, in the order the player would activate them. You decide intentions only: the simulator rolls every charge and attack against the current wounds and tells you the result next turn, so give a fallback target when the first target might die first. Movement does not need dice in this abstract walkthrough. Use exact roster and weapon references, do not repeat an activation, do not target friendly or off-board units, and do not move attached leaders independently. Split-target and extra activations, abilities and stratagems are not adjudicated; describe them as conditional alternatives, not resolved actions.

Reply with only JSON:
{"scoring_notes":"<conditional opportunities, no awarded VP>",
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
SCORE: not adjudicated.
GAME LOG:
${historyText()}

Explain conditional scoring opportunities from the last turn (round ${last.round}, ${SIDE(last.side)}) without awarding VP or naming a winner, then write the post-game review as Pip (${PIP_PERSONA}): the decisive moments, what each side did well and badly, and the lessons.
Reply with only JSON:
{"scoring_notes":"<conditional opportunities, no awarded VP>",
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
    if (r.parts) { const hit = r.parts.filter(p => p.lost || p.id === r.target);
      return `${r.redirect ? r.redirect + " " : ""}${r.lost} wound${r.lost === 1 ? "" : "s"} on the attached unit: ${hit.map(p => { const u = S.units[p.id]; return `${u.name} ${p.destroyed ? "destroyed" : `−${p.lost}${p.killed ? `, ${p.killed} model${p.killed === 1 ? "" : "s"} slain` : ""} (${u.wl}/${u.max} wounds left)`}`; }).join("; ")}. Expected ${fx(r.expected, 1)}; ${r.lost ? "at least this much" : "chance of any damage"} ${pfmt(r.pAtLeast)}${r.pDestroy == null ? "" : `; chance to destroy ${t.name} ${pfmt(r.pDestroy)}`}.`; }
    return `${r.redirect ? r.redirect + " " : ""}${r.lost} wound${r.lost === 1 ? "" : "s"} on ${t.name}${r.killed ? `, ${r.killed} model${r.killed === 1 ? "" : "s"} slain` : ""}${r.destroyed ? " — destroyed" : ` — ${t.wl}/${t.max} wounds left`} (expected ${fx(r.expected, 1)}; ${r.lost ? "at least this much" : "chance of any damage"} ${pfmt(r.pAtLeast)}${r.destroyed ? "" : `; chance to destroy it ${pfmt(r.pDestroy)}`})${r.applied && r.applied.length ? ` [applied: ${r.applied.join(", ")}]` : ""}.`;
  }
  return "";
}
function pushItem(it) { SIM.items.push({...it, snap: snapshot(SIM), key: "s" + SIM.items.length}); }

// ---------- run ----------
async function runSim() {
  const sample = await askFor();
  const st = $("#sim-status");
  if (!sample) { st.textContent = "Claude isn't available in this view."; return; }
  await refreshMatches();
  if (!MATCH.a.found.length || !MATCH.b.found.length) { st.textContent = "Paste both army lists first: the simulator needs units matched to datasheets."; return; }
  if(MATCH.a.missed.length||MATCH.b.missed.length){st.textContent="Resolve unmatched roster lines before starting the walkthrough.";return;}
  const s=state(),matchupKey=matchKey(s);let R;
  try{R=buildRoster();}catch(e){st.textContent="Cannot initialise roster: "+e.message;return;}
  if(R.issues.length){st.textContent="Simulation needs unambiguous model composition: "+R.issues.join("; ");return;}
  if(GAME==="40k"&&[MATCH.a,MATCH.b].some(m=>Object.values(m.issues||{}).flat().some(t=>!/not attached/.test(t))||m.found.some(e=>isSupport(e.unit)&&e.group==null))){
    st.textContent="Resolve illegal attachments and unassigned Support units before simulating.";return;
  }
  let comp = ""; try { comp = urCompositionText(await urBoth()); } catch (e) {}
  SIM = {setup: s, game: GAME, mode: $("#sim-mode").value, tier: $("#sim-depth").value, units: R.units, order: R.order, vp: {A: null, B: null}, scoreStatus:"unadjudicated", turns: [], items: [],
         analysis: (PLAN && PLAN.analysis) || ($("#coach").hidden ? "" : $("#coach").innerText), objectives: [], plans: {}, comp, created: new Date().toISOString()};
  SIMSTEP = 0; SIMSTOP = new AbortController();
  $("#sim-go").disabled = true; $("#sim-stop").hidden = false; $("#sim-save").hidden = true; $("#simbox").hidden = false;
  SIM.first = s.ft || (Math.random() < 0.5 ? "A" : "B");
  const total = 12; let call = 0;
  const ask = async (prompt, label) => {
    if(matchupKey!==matchKey(state()))throw Error("Matchup changed; restart the walkthrough.");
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
    if(matchupKey!==matchKey(state()))throw Error("Matchup changed; restart the walkthrough.");
    // First turn is fixed independently of the model's preferences.
    SIM.objectives = Array.isArray(dep.objectives) ? dep.objectives : [];
    SIM.plans = dep.plans || {};
    pushItem({kind: "plan", round: 0, side: SIM.first, title: `${SIDE(SIM.first)} goes first`, thinking: (s.ft?"First turn supplied by the user. ":GAME==="40k"?"First turn assigned by a fair simulated roll-off. ":"First turn is a hypothetical branch, not an adjudication of AoS deployment rules. ")+(dep.first_turn_reasoning||""), plans: SIM.plans, objectives: SIM.objectives});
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
        if(matchupKey!==matchKey(state()))throw Error("Matchup changed; restart the walkthrough.");
        if (SIM.turns.length && j.scoring_notes) pushItem({kind:"after",round:SIM.turns.at(-1).round,side:SIM.turns.at(-1).side,title:"Conditional scoring opportunities (not awarded VP)",thinking:String(j.scoring_notes)});
        const turn = {round, side, turn_plan: j.turn_plan || "", opponent_view: j.opponent_view || "", moves: []};
        SIM.turnCharges = {}; SIM.turnUsed = new Set(); SIM.round=round; SIM.phaseRank=0;
        pushItem({kind: "turn", round, side, title: `${SIDE(side)}: turn plan`, thinking: turn.turn_plan});
        for (const mv of Array.isArray(j.moves) ? j.moves : []) {
          if (!mv || !mv.unit || mv.type === "remain") continue;
          const r = applyMove(SIM, mv, side);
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
    if(matchupKey!==matchKey(state()))throw Error("Matchup changed; restart the walkthrough.");
    if(fin.scoring_notes)pushItem({kind:"after",round:"end",side:SIM.first,title:"Conditional endgame scoring (not awarded VP)",thinking:String(fin.scoring_notes)});
    SIM.review = fin;
    pushItem({kind: "review", round: "end", side: SIM.first, title: "Conditional walkthrough review", review: fin});
    SIM.done = true;
    st.textContent = `Conditional walkthrough complete. No verified score or winner: use the tactical planner with observed objective/event facts. Step through every move below.${LLM.pasted ? " Some or all turns were pasted from another assistant, not Claude." : ""}`;
    $("#sim-save").hidden = false;
    if (SIMLINK) { SIM.game_id = SIMLINK; SIMLINK = null; await saveSim(); st.textContent += " Saved as a conditional walkthrough; not a scored forecast."; }
  } catch (e) {
    st.textContent = e && e.name === "AbortError" || (e && e.code === "aborted") ? "Simulation stopped. Everything played so far is below."
      : `The simulation stopped at step ${call} (${e && (e.code || e.message) || "unknown error"}). Everything played so far is below.`;
  } finally { $("#sim-go").disabled = false; $("#sim-stop").hidden = true; renderSim(); }
}
// ---------- rendering ----------
const SLAB = r => r === 0 ? "Deploy" : r === "end" ? "Review" : "R" + r;
function unitName(id) { const u = SIM.units[id]; return u ? u.name : id || ""; }
function boardHtml(snap) {
  const st = Object.fromEntries(snap.u.map(([id, wl, status, pos]) => [id, {wl, status, pos}]));
  const col = side => SIM.order.filter(id => SIM.units[id].side === side).map(id => {
    const u = SIM.units[id], s = st[id], frac = Math.max(0, s.wl) / u.max;
    return `<li class="${s.status === "destroyed" ? "dead" : ""}"><span class="bn">${esc(u.name)}</span><span class="hb"><i style="width:${frac * 100}%"></i></span><span class="src">${s.status === "destroyed" ? "destroyed" : `${Math.max(0, s.wl)}/${u.max} · ${esc(s.status === "reserves" ? "reserves" : s.pos)}`}</span></li>`; }).join("");
  return `<div class="vpbar"><b class="a">${esc(SIM.setup.fa)}</b><span>VP not adjudicated</span><b class="b">${esc(SIM.setup.fb)}</b></div>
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
      ${it.resultText ? `<p class="res ${it.result && it.result.destroyed ? "kill" : ""}"><b>Result:</b> ${esc(it.resultText)} <span class="src">${SIM.mode === "roll" ? "(rolled)" : "(median outcome)"}</span></p>` : ""}`;
  } else if (it.kind === "score") {
    card.innerHTML = `<div class="mv-k">${head}</div><h3 class="mv-t">${esc(it.title)}</h3><p class="mv-score">${esc(SIM.setup.fa)} +${it.scored.A} · ${esc(SIM.setup.fb)} +${it.scored.B}</p><p>${esc(it.scored.why)}</p><p class="src">Scored by Claude from the board state and mission rules it was given; check mission specifics yourself.</p>`;
  } else if (it.kind === "plan") {
    card.innerHTML = `<div class="mv-k">${head}</div><h3 class="mv-t">${esc(it.title)}</h3>${it.thinking ? `<blockquote class="voice">${esc(it.thinking)}</blockquote>` : ""}
      <dl class="mv-d"><dt>${esc(SIM.setup.fa)} game plan</dt><dd>${esc(it.plans.A || "")}</dd><dt>${esc(SIM.setup.fb)} game plan</dt><dd>${esc(it.plans.B || "")}</dd>
      <dt>Objectives</dt><dd>${(it.objectives || []).map(o => `${esc(o.id)} ${esc(o.name)} (${esc(o.where)})`).join("; ")}</dd></dl>`;
  } else if (it.kind === "review") {
    const r = it.review, side = k => r.review && r.review[k] ? `<dt>${esc(k === "A" ? SIM.setup.fa : SIM.setup.fb)}</dt><dd><b>Did well:</b> ${(r.review[k].did_well || []).map(esc).join(" ")}<br><b>Mistakes:</b> ${(r.review[k].mistakes || []).map(esc).join(" ")}</dd>` : "";
    card.innerHTML = `<div class="mv-k">${head}</div>${pipSay("Good game! Here's what decided it.", "Pip's review")}<h3 class="mv-t">Walkthrough review — no verified score or winner</h3>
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
    mode: SIM.mode, game_id: SIM.game_id || null, vp: SIM.vp, scoreStatus: SIM.scoreStatus||"unadjudicated", units: SIM.units, order: SIM.order, objectives: SIM.objectives, plans: SIM.plans, items: SIM.items, review: SIM.review || null};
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
    sel.innerHTML = `<option value="">Open a saved simulation…</option>` + SIMLIST.map(x => `<option value="${esc(x.id)}">${esc(x.setup.fa)} vs ${esc(x.setup.fb)} · ${esc(String(x.created).slice(0, 10))}</option>`).join("");
    if (typeof WHSavedItems !== "undefined" && $("#saved-sims")) { $("#saved-sims").hidden = !SIMLIST.length; $("#saved-sims-body").innerHTML = WHSavedItems.simsHtml(SIMLIST); }
    renderSimChecks();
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
  $("#sim-status").textContent = `Saved conditional walkthrough: ${x.setup.fa} vs ${x.setup.fb}; any legacy score is unverified.`;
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

// ---------- checking simulations against real games ----------
function matchFaction(name) {
  const k = x => String(x || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();
  const n = k(name); if (!n) return null;
  const all = armyList();
  return all.find(f => k(f) === n) || all.find(f => k(f).startsWith(n) || n.startsWith(k(f))) || all.find(f => k(f).includes(n) || n.includes(k(f))) || all.find(f => n.split(" ").some(w => w.length > 4 && k(f).includes(w))) || null;
}
async function simulateGame(gid) {
  const g = GAMES.find(x => x.id === gid); if (!g) return;
  if (g.game && g.game !== GAME) await setGame(g.game);
  const A = g.armies?.A || {}, B = g.armies?.B || {}, fa = matchFaction(A.faction), fb = matchFaction(B.faction);
  if (!fa || !fb) { alertish(`Couldn't match the record's armies (${A.faction || "?"}, ${B.faction || "?"}) to the official rules.`); return; }
  $("#fa").value = fa; $("#fb").value = fb;
  await fillDets($("#da"), fa, A.detachment || ""); await fillDets($("#db"), fb, B.detachment || "");
  $("#la").value = (A.list || []).join("\n"); $("#lb").value = (B.list || []).join("\n");
  $("#ma").value = g.missions?.A || ""; $("#mb").value = g.missions?.B || ""; $("#lay").value = g.layout || ""; $("#ft").value = g.first_turn || "";
  LASTLIST.a = LASTLIST.b = "__keep"; ATTACH.a = {}; ATTACH.b = {};
  await refreshMatches(); render(); location.hash = "#predict";
  SIMLINK = gid; $("#sim-status").textContent = `Simulating the matchup from "${g.title || gid}" (lists as recorded) so it can be checked against what really happened.`;
  document.querySelector(".simsec").scrollIntoView({behavior: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth"});
  runSim();
}
function alertish(t) { const el = $("#gx-status"); if (el) el.textContent = t; }
function simCheck(sim, g) {
  const fin = g.final || {}, verifiedScore=sim.scoreStatus==="adjudicated"&&Number.isFinite(sim.vp?.A)&&Number.isFinite(sim.vp?.B);
  const sw=verifiedScore?(sim.vp.A>sim.vp.B?"A":sim.vp.B>sim.vp.A?"B":"draw"):null;
  const result = typeof WHGameRecord !== "undefined" && WHGameRecord.verifiedWinner(fin);
  const winner=verifiedScore&&result?sw===result:null;
  const vpErr=verifiedScore&&result&&fin.a!=null&&fin.b!=null?(Math.abs(sim.vp.A-fin.a)+Math.abs(sim.vp.B-fin.b))/2:null;
  const simDead = Object.values(sim.units || {}).filter(u => u.status === "destroyed").map(u => ({side: u.side, n: norm(u.name)}));
  const realDead = (g.destroyed || []).map(d => ({side: d.side, n: norm(d.unit || "")})).filter(d => d.n);
  const same = (x, y) => x.side === y.side && (x.n === y.n || x.n.includes(y.n) || y.n.includes(x.n));
  const used = new Set(); let tp = 0;
  for (const d of simDead) { const k = realDead.findIndex((r, i) => !used.has(i) && same(d, r)); if (k >= 0) { used.add(k); tp++; } }
  return {sw, winner, vpErr, tp, simN: simDead.length, realN: realDead.length, precision: simDead.length ? tp / simDead.length : null, recall: realDead.length ? tp / realDead.length : null, verified: !!result};
}
function renderSimChecks() {
  const el = $("#lsim"); if (!el || typeof GAMES === "undefined") return;
  const rows = SIMLIST.filter(x => x.game_id).map(x => ({x, g: GAMES.find(g => g.id === x.game_id)})).filter(r => r.g).map(r => ({...r, c: simCheck(r.x, r.g)}));
  if (!rows.length) { el.innerHTML = `<p class="empty">No simulations of recorded games yet. On the Games tab, press "Simulate this game's matchup" on a record: the simulator plays the same lists, and the result is compared with what really happened here.</p>`; return; }
  const w = rows.filter(r => r.c.winner != null), ve = rows.filter(r => r.c.vpErr != null);
  const tp = rows.reduce((t, r) => t + r.c.tp, 0), sn = rows.reduce((t, r) => t + r.c.simN, 0), rn = rows.reduce((t, r) => t + r.c.realN, 0);
  el.innerHTML = `<div class="stat"><div>${rows.length}<small>Simulated real games</small></div><div>${w.length ? `${w.filter(r => r.c.winner).length} / ${w.length}` : "—"}<small>Winner matched</small></div>
    <div>${ve.length ? fx(ve.reduce((t, r) => t + r.c.vpErr, 0) / ve.length, 1) : "—"}<small>Avg VP error per side</small></div>
    <div>${sn ? pct(tp / sn) : "—"}<small>Simulated kills that really happened</small></div><div>${rn ? pct(tp / rn) : "—"}<small>Real kills the simulation found</small></div></div>
    <div class="scroll"><table><thead><tr><th>Game</th><th>Simulated</th><th>Real</th><th class="num">VP error</th><th class="num">Kills matched</th></tr></thead><tbody>
    ${rows.map(r => `<tr><td>${esc(r.g.title || r.g.id)}</td><td>${esc(r.x.setup.fa)} vs ${esc(r.x.setup.fb)} (unadjudicated)</td><td>${r.g.final?.a ?? "?"}–${r.g.final?.b ?? "?"}${r.c.verified ? "" : " <span class=\"src\">(unverified)</span>"}${r.c.winner == null ? "" : r.c.winner ? " ✓" : " ✗"}</td><td class="num">${r.c.vpErr != null ? fx(r.c.vpErr, 1) : "—"}</td><td class="num">${r.c.tp} of ${r.c.simN} sim / ${r.c.realN} real</td></tr>`).join("")}</tbody></table></div>
    <p class="src">Walkthrough casualties are conditional, not verified game predictions. Legacy AI-assigned scores are excluded from winner and VP comparisons. Independent scoring requires observed objective and event facts. <span class="gtag t-data">Data</span></p>`;
}
