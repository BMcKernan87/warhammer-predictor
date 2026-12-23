/* Step-through plan, dice-math breakdown, transcript extractor and grading ledger.
 * Depends on globals from index.html: $, esc, pct, norm, state, GAME, rulesFor, MATCH, refreshMatches,
 * predict, features, D, detName; and window.WHCalc from calc.js. */
"use strict";
const C = window.WHCalc;
const DBP = Promise.resolve().then(()=>typeof claude==="undefined"?null:claude.use("db")).catch(()=>null); // standalone builds retain manual AI fallback
let PLAN = null;        // {setup, forecast, moves, predictions, analysis}
let STEP = 0;           // index into the stepper list
let ITEMS = [];         // moves + predictions in stepper order
let WHATIF = {};        // per-item what-if overrides

// ---------------- structured plan (second Claude call) ----------------
function catalogue(m, side) {
  return m.found.map((e,i)=>`${side}:U${i+1} | ${e.unit.name} | weapons: ${e.unit.weapons.map(w=>w.name+(/melee/i.test(w.type||"")?" (melee)":" (ranged)")).join("; ")}`).join("\n");
}
function planPrompt(s, analysis) {
  return `You turn a Warhammer matchup analysis into a structured, step-by-step plan that a page will display one move at a time and check with exact dice maths.

${benchmarkNotice(s)}

MATCH: Army A = ${s.fa} (${detName(s.da) || "detachment not given"}), mission ${s.ma || "not given"}. Army B = ${s.fb} (${detName(s.db) || "detachment not given"}), mission ${s.mb || "not given"}. First turn: ${s.ft ? "Army " + s.ft : "not decided"}. Game: ${GAME === "aos" ? "Age of Sigmar" : "40K"}.

ROSTER REFERENCES AND WEAPON NAMES (use each A:U# or B:U# as the unit in calc specs, and exact weapon names; never assume unlisted weapons):
${catalogue(MATCH.a, "A")}
${catalogue(MATCH.b, "B")}

PARSED ROSTERS (models per unit, attached leaders):
Army A:
${rosterSummary(MATCH.a)}
Army B:
${rosterSummary(MATCH.b)}

${missionBlock(s)}

${typeof ripPrompt === "function" ? ripPrompt(s) : ""}

${typeof apPrompt === "function" ? apPrompt(s) : ""}

${typeof mcPrompt === "function" ? mcPrompt(s) : ""}

${UR.both ? urCompositionText(UR.both) : ""}

${coreRules()}

THE ANALYSIS TO CONVERT:
${analysis}

Reply with only one JSON object of this shape:
{"forecast":{"winner":"A"|"B"|"draw","p_a":0.55,"p_b":0.42,"p_draw":0.03,"adjustments":[{"points_for_a":5,"why":"<reason with tag>"}]},
 "moves":[{"round":0,"side":"A","phase":"Deployment","unit":"<unit name>","action":"<what to do, one line>","target":"<enemy unit or empty>","objective":"<objective/board area or empty>",
   "purpose":"<why this move wins the game, one sentence>","reasoning":"<2-4 sentences of the analytical case, citing stats or mission rules>",
   "alternatives":[{"option":"<other move>","why_not":"<why it is worse here>"}],
   "opponent_response":"<opponent's best reply>","risk":"<what goes wrong>","success_signal":"<what tells you it worked>","abort_if":"<when to switch plans>",
   "calc":null,"score_after":{"a":0,"b":0}}],
 "game_plans":GAMEPLANS,
 "ranked_moves":[{"round":0,"side":"A","decision":"Deployment|Reserves|<the key decision that round>","options":[{"move":"<the move, one line, naming units>","units":["A:U1"],"p":0.45,"why":"<one sentence with tag>","recommended":true,"candidate":"<page id such as A-deploy-1, or empty>"}]}],
 "predictions":[{"id":"P01","statement":"...","probability":0.6,"success":"<success criterion>","failure":"<failure criterion>","deadline":"<battle round / end of game>","type":"deployment|control|engagement|reserve|scoring|winner|other","calc":null}]}

RULES
- 18 to 30 moves in game order: deployment (round 0) then rounds 1-5, both sides, the most important decision(s) per side per round. Each move is the BEST move the analysis recommends, not a narration.
- "calc": include on every move or prediction that is decided by an attack (shooting or fight). Shape:
  {"attacker":{"army":"A","unit":"<roster reference, e.g. A:U1>","mode":"shoot|fight","weapons":[{"name":"<exact weapon name, without (ranged) or (melee)>","models":<how many models use it>}]},
   "target":{"army":"B","unit":"<roster reference, e.g. B:U1>","models":<models in the target unit>,"wounds_remaining":null},
   "modifiers":{"hit":0,"wound":0,"reroll_hits":"none|ones|all","reroll_wounds":"none|ones|all","half_range":false,"cover":false,"stationary":false,"charged":false},
   "outcome":"destroy|damage_at_least|models_at_least","threshold":null,"repeats":1,"negate":false}
  Use only modifiers the official rules in the analysis grant in that situation (detachment rules, leader abilities, stratagems); list the source in "reasoning". "repeats": number of independent attempts in the deadline (e.g. 2 fight phases). "negate": true when the statement is that the attack FAILS (e.g. "Knights do not kill the C'tan").
- An attached unit (bodyguard plus its characters) is one target: name the bodyguard to aim at the unit, and name the CHARACTER only when Precision weapons pick it out or everything in front of it dies first. The page resolves the whole attached unit either way.
- "forecast" is Pip's separate experimental list-adjusted forecast from the analysis's Verdict (not the data forecast). In rules-only benchmark mode it is the unvalidated judgement, with no data adjustment.
- Predictions: keep the analysis's graded predictions, their ids, wording and probabilities. The winner prediction uses the most probable result among A, draw and B. The three probabilities sum to 1.
- "score_after": omit numerical cumulative scores. The tactical planner requires observed scoring facts, and a hypothetical plan cannot adjudicate them.
- "ranked_moves": copy the analysis's "Ranked moves" section: for each side, round 0 twice (decision "Deployment" and "Reserves") and rounds 1-5 once each, 2-4 options per decision from likeliest to least likely. "p" is the chance that player chooses it (judgement; at most 1.0 in total per decision). Exactly one option per decision has "recommended": true (Pip's pick, the one marked ★). "units": roster references from the list above. "candidate": the MOVE CANDIDATES id the analysis gave, or "".
- "game_plans": each army's plan for THIS matchup, consistent with the analysis, in Pip's voice, generated from these lists (never copied from a reference game). Its "identity" is the exception: how that list functions in any matchup, from its own units and LIST PROFILE, without mentioning the opponent.
- The page applies the 11th edition rules automatically: Stealth and "cover" give the benefit of cover (attacker's BS worsened by 1 for ranged attacks), "-1 to be hit/wounded" abilities (including attached leaders'), Heavy +1 to hit ("stationary"), Lance +1 to wound ("charged"). Do not also put them in "hit"/"wound".
- Do not award VP or claim a verified winner from a generated plan. Explain conditional scoring and denial opportunities only.
- ${GROUND_RULES.replace(/\n/g, " ")} Put the tags inside "reasoning", "purpose", "risk" and game plan strings.
- Plain language. No markdown inside strings.`.replace("GAMEPLANS", GP_SCHEMA);
}

// ---------------- dice maths from a calc spec ----------------
const RR = v => v === "ones" || v === "all" ? v : null;
function calcBuild(spec, wi = {}) {
  if (!spec || !spec.attacker || !spec.target) return {error: "No dice maths for this step."};
  if(spec.attacker.army===spec.target.army)return {error:"Attack must target the other army"};
  const a=WHEngagement.rosterEntry(MATCH,spec.attacker.army,spec.attacker.unit),t=WHEngagement.rosterEntry(MATCH,spec.target.army,spec.target.unit);
  if(a.error||t.error)return {error:a.error||t.error};
  const ae=a.entry,tent=t.entry,au=ae.unit,tu=tent.unit;
  const n=ae.models||urDefaultModels(au),tn=tent.models||urDefaultModels(tu);
  const mode=wi.mode||spec.attacker.mode||spec.mode||null;
  const checked=WHEngagement.volley({weapons:spec.attacker.weapons,profiles:au.weapons,maxModels:n,loadout:urLoadout(au,n,ae),overrides:wi,allowZero:true,mode:["shoot","fight"].includes(mode)?mode:null});
  if(checked.error)return checked;
  const volley=[],missing=[];
  for(const v of checked.profiles){
    const pw=C.parseWeapon(v.raw,GAME);
    if(GAME!=="aos"&&isNaN(pw.strength))return {error:"Non-numeric strength: "+v.raw.name};
    volley.push({...v,weapon:pw});
  }
  const md = spec.modifiers || {};
  const mods = {hit: wi.hit ?? (+md.hit || 0), wound: wi.wound ?? (+md.wound || 0),
                rerollHits: RR(wi.rh ?? md.reroll_hits), rerollWounds: RR(wi.rw ?? md.reroll_wounds),
                halfRange: wi.half ?? !!md.half_range, cover: wi.cover ?? !!md.cover, stationary: wi.stat ?? !!md.stationary, charged: wi.chg ?? !!md.charged,
                indirect: !!md.indirect, spotted: !!md.spotted, plunging: !!md.plunging};
  const tModels=wi.tm??spec.target.models??tn;
  if(!Number.isInteger(tModels)||tModels<1||tModels>tn)return {error:"Target model count exceeds roster or is invalid"};
  const tm=spec.target.army==="A"?MATCH.a:MATCH.b,trs=spec.target.army==="A"?RS.a:RS.b;
  const withEnh = e => { const en = enhAbility(trs, e); return {...e.unit, abilities: [...(e.unit.abilities || []), ...(en ? [en] : [])]}; };
  const body = GAME==="40k" && tent.group != null ? tm.found.find(e => e.group === tent.group && e.role === "bodyguard") : null;
  if (body && leadersOf(tm, body).length && !(spec.target.group && spec.target.group.length < 2)) return groupBuild({spec, wi, au, tu, tent, body, tm, trs, volley, missing, mods, withEnh});
  const leaders = body || GAME!=="40k" ? [] : leadersOf(tm, tent).map(withEnh);
  const target = C.parseTarget(tu, GAME, {models:tModels, startingModels:tn, leaders});
  if(target.compositionIssue||target.mixedDefense)return {error:target.compositionIssue||"Mixed defensive profiles: exact allocation-group calculation is not implemented."};
  const wr = wi.wr ?? (spec.target.wounds_remaining ? +spec.target.wounds_remaining : null);
  let r;
  try {r=C.resolve(volley,target,GAME,mods,{woundsRemaining:wr||undefined});} catch(e){return {error:e.message};}
  const outcome = spec.outcome || "destroy", th = +spec.threshold || 1;
  let p1 = outcome === "damage_at_least" ? r.pAtLeastDamage(th) : outcome === "models_at_least" ? r.pAtLeastModels(th) : r.pDestroy;
  const reps=spec.repeats??1;
  if(!Number.isInteger(reps)||reps<1||reps>10)return {error:"Invalid number of independent attempts"};
  let p = C.atLeastOnce(p1, reps);
  if (spec.negate) p = 1 - p;
  return {au, tu, volley, missing, mods, target, r, p, p1, reps, outcome, th, negate: !!spec.negate, tModels, wr};
}
// The target is an attached unit: bodyguard and characters are resolved together. spec.target.group carries the
// living members' present state from the walkthrough; without it every member is at full strength.
function groupBuild({spec, wi, au, tu, tent, body, tm, trs, volley, missing, mods, withEnh}) {
  const full = e => e.models || urDefaultModels(e.unit), side = spec.target.army;
  let live = Array.isArray(spec.target.group) ? spec.target.group.map(g => ({...g, e: WHEngagement.rosterEntry(MATCH, side, g.unit).entry})).filter(g => g.e)
    : [body, ...leadersOf(tm, body)].map(e => ({e, models: full(e), first: null}));
  live = live.map(g => ({...g}));
  const front = live.find(g => g.e === body);
  if (!front) return {error: "The bodyguard is not in this attack's target."};
  if (wi.tm != null) { if (!Number.isInteger(wi.tm) || wi.tm < 1 || wi.tm > full(body)) return {error: "Target model count exceeds roster or is invalid"}; front.models = wi.tm; }
  else if (tent === body && !spec.target.group && spec.target.models != null) { if (!Number.isInteger(spec.target.models) || spec.target.models < 1 || spec.target.models > full(body)) return {error: "Target model count exceeds roster or is invalid"}; front.models = spec.target.models; }
  if (wi.wr != null) front.first = wi.wr; else if (tent === body && !spec.target.group && spec.target.wounds_remaining) front.first = +spec.target.wounds_remaining;
  const members = live.map(g => ({unit: withEnh(g.e), models: g.models, starting: full(g.e), first: g.first, bodyguard: g.e === body}));
  const G = WHEngagement.groupTarget(C, members, live.findIndex(g => g.e === tent));
  if (G.error) return {error: G.error};
  const canPick = volley.some(v => v.weapon.precision), pick = canPick && (wi.prec ?? (spec.precision ?? tent !== body));
  let r;
  try { r = C.resolve(volley, G.target, GAME, mods, {...G.opts, noPrecision: !pick}); } catch (e) { return {error: e.message}; }
  const outcome = spec.outcome || "destroy", th = +spec.threshold || 1;
  const p1 = outcome === "damage_at_least" ? r.pAtLeastDamage(th) : outcome === "models_at_least" ? r.pAtLeastModels(th) : WHEngagement.namedDestroyed(G, r);
  if (p1 == null) return {error: "Precision against a character unit of several models is not resolved."};
  const reps = spec.repeats ?? 1;
  if (!Number.isInteger(reps) || reps < 1 || reps > 10) return {error: "Invalid number of independent attempts"};
  const dead = i => WHEngagement.namedDestroyed({...G, aimed: members[i], aimedCharacter: !members[i].bodyguard}, r);
  let p = C.atLeastOnce(p1, reps); if (spec.negate) p = 1 - p;
  const group = {names: live.map(g => g.e.unit.name), body: body.unit.name, bodyDead: dead(live.indexOf(front)), canPick, pick,
    chars: live.length === 2 ? dead(live.findIndex(g => g !== front)) : null, charName: live.length === 2 ? live.find(g => g !== front).e.unit.name : null};
  return {au, tu, volley, missing, mods, target: G.target, r, p, p1, reps, outcome, th, negate: !!spec.negate, tModels: front.models, wr: front.first || null, group, frontWounds: C.parseTarget(body.unit, "40k", {models: front.models, startingModels: full(body)}).wounds};
}
function outcomeText(b) {
  const what = b.outcome === "damage_at_least" ? `${b.th}+ damage` : b.outcome === "models_at_least" ? `${b.th}+ models destroyed` : b.group ? `${b.tu.name} destroyed` : `the unit destroyed`;
  return (b.negate ? "Attack falls short of " : "") + what + (b.reps > 1 ? ` in at least one of ${b.reps} attempts` : "");
}
const fx = (v, d = 2) => (Math.round(v * 10 ** d) / 10 ** d).toFixed(d);
const pfmt = p => p >= .9995 && p < 1 ? ">99.9%" : p > 0 && p < .0005 ? "<0.1%" : (p * 100).toFixed(p > .1 && p < .9 ? 0 : 1) + "%";
function renderMath(item, el) {
  const spec = item.calc;
  if (!spec) { el.innerHTML = `<p class="empty">This step isn't decided by an attack, so there's no dice maths. Its probability is Claude's judgement.</p>`; return; }
  const key = item.key, wi = WHATIF[key] || (WHATIF[key] = {});
  const b = calcBuild(spec, wi);
  if (b.error) {
    el.innerHTML = `<p class="miss">${esc(b.error)}</p>${b.needsMode || wi.mode ? `<label>Attack<select data-mode><option value="">Choose…</option><option value="shoot"${wi.mode === "shoot" ? " selected" : ""}>Shooting</option><option value="fight"${wi.mode === "fight" ? " selected" : ""}>Fighting</option></select></label>` : ""}`;
    el.querySelector("[data-mode]")?.addEventListener("change", e => { if (e.target.value) wi.mode = e.target.value; else delete wi.mode; renderMath(item, el); refreshPredTable(); });
    return;
  }
  const g40 = GAME !== "aos", t = b.target;
  const rows = b.r.steps.map((s, i) => {
    const pr = s.probs, v = b.volley[i];
    const kws = [pr.lethal && "Lethal Hits", pr.sustained && `Sustained ${pr.sustained}`, pr.mortal && (g40 ? "Devastating Wounds" : "Crit (Mortal)"), pr.twin && "Twin-linked", pr.auto && "Torrent", pr.blastBonus && `Blast +${pr.blastBonus}`, pr.critWoundOn < 6 && `Anti ${pr.critWoundOn}+`].filter(Boolean).join(", ");
    return `<tr><td><b>${esc(s.weapon)}</b> ×${v.firers}<div class="src">${esc(kws || "no special rules")}${pr.applied && pr.applied.length ? `<br>Applied: ${esc(pr.applied.join(", "))}` : ""}</div></td>
      <td class="num">${fx(s.attacks, 1)}</td>
      <td class="num"><b>${fx(s.hits, 1)}</b><div class="src">${pr.auto ? "auto-hit" : pfmt(pr.hit) + " each"}</div></td>
      <td class="num"><b>${fx(s.wounds, 1)}</b><div class="src">${pr.woundOn ? pr.woundOn + "+, " : ""}${pfmt(pr.wound)}</div></td>
      <td class="num"><b>${fx(s.unsaved + s.mortal, 2)}</b><div class="src">${pr.mixedSaves ? "saves by allocation group: " + pr.saveNeeds.map(n => n > 6 ? "none" : n + "+").join(" / ") : pr.saveNeed > 6 ? "no save" : "saves on " + pr.saveNeed + "+"}${s.mortal > .005 ? ", " + fx(s.mortal, 2) + " mortal" : ""}</div></td>
      <td class="num"><b>${fx(s.avgDamagePerWound * (s.unsaved + s.mortal), 1)}</b><div class="src">${fx(s.avgDamagePerWound, 2)} each</div></td></tr>`;
  }).join("");
  const dist = t.models > 1 ? b.r.modelsDestroyed : b.r.woundsLost;
  const lab = t.models > 1 ? "models destroyed" : "wounds lost";
  const mx = Math.max(...dist);
  const cut = (() => { let last = dist.length - 1; while (last > 0 && dist[last] < 1e-4) last--; return Math.max(last, 1); })();
  const bars = dist.slice(0, cut + 1).map((p, k) => `<div class="db" title="${k} ${lab}: ${pfmt(p)}"><span style="height:${mx ? Math.max(2, p / mx * 100) : 0}%"></span><i>${k}</i></div>`).join("");
  const def = g40 ? `T${t.toughness} Sv${t.save}+${t.invuln ? " " + t.invuln + "++" : ""} W${t.wounds}${t.fnp ? " FNP " + t.fnp + "+" : ""}${t.dr ? " −1 damage" : ""}${t.halve ? " halve damage" : ""}`
                  : `Save ${t.save}+ Health ${t.wounds}${t.fnp ? " Ward " + t.fnp + "+" : ""}`;
  const sel = (id, v, opts) => `<select data-w="${id}">${opts.map(([val, l]) => `<option value="${val}"${String(v) === String(val) ? " selected" : ""}>${l}</option>`).join("")}</select>`;
  el.innerHTML = `
    ${PLAN?.locked_id ? '<p class="src">This working uses the current rules and your local adjustments. Locked probabilities stay fixed in the prediction table.</p>' : ""}
    <div class="mres"><div><small>${esc(outcomeText(b))}</small><b>${pfmt(b.p)}</b></div>
      <div><small>Expected ${g40 ? "damage" : "damage"}</small><b>${fx(b.r.expectedDamage, 1)}</b></div>
      ${t.models > 1 ? `<div><small>Expected models killed</small><b>${fx(b.r.expectedModels, 1)} of ${t.models}</b></div>${b.group ? `<div><small>${esc(b.group.body)} all dead</small><b>${pfmt(b.group.bodyDead)}</b></div>${b.group.chars != null ? `<div><small>${esc(b.group.charName)} dies</small><b>${pfmt(b.group.chars)}</b></div>` : ""}` : ""}` : `<div><small>Chance it dies</small><b>${pfmt(b.r.pDestroy)}</b></div>`}
      ${item.kind === "pred" && item.probability != null ? `<div><small>Claude's judgement</small><b>${pct(item.probability)}</b></div>` : ""}</div>
    <p class="src">${esc(b.au.name)} into ${b.group ? `the attached unit ${esc(b.group.names.join(" + "))} (${t.models} models; ${esc(b.r.allocation ? b.r.allocation.order.join(", then ") : def)}). ${b.group.pick ? "Precision weapons are allocated to the character first, assuming it is visible." : "The character can only be hit once the models in front of it are dead."}` : `${esc(b.tu.name)} (${b.tModels} model${b.tModels > 1 ? "s" : ""}, ${esc(def)}).`} Conditional dice probabilities using the resolved or assumed loadout. Range, visibility, ability legality, and opponent choices are not validated.${b.missing.length ? " Not found on the datasheet: " + esc(b.missing.join(", ")) + "." : ""}</p>
    <div class="scroll"><table class="pipe"><thead><tr><th>Weapon</th><th class="num">Attacks</th><th class="num">Hits</th><th class="num">Wounds</th><th class="num">Unsaved</th><th class="num">Damage</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="distw"><div class="dist" role="img" aria-label="Distribution of ${lab}">${bars}</div><p class="src">Chance of each number of ${lab}. Hover a bar for its value. Damage column is before spill-over limits; the headline numbers include them.</p></div>
    <fieldset class="whatif"><legend>What if</legend>
      <label>Hit modifier${sel("hit", b.mods.hit, [[-1, "−1"], [0, "none"], [1, "+1"]])}</label>
      <label>Wound modifier${sel("wound", b.mods.wound, [[-1, "−1"], [0, "none"], [1, "+1"]])}</label>
      <label>Reroll hits${sel("rh", b.mods.rerollHits || "none", [["none", "none"], ["ones", "1s"], ["all", "all fails"]])}</label>
      <label>Reroll wounds${sel("rw", b.mods.rerollWounds || "none", [["none", "none"], ["ones", "1s"], ["all", "all fails"]])}</label>
      ${g40 ? `<label>Half range (Melta, Rapid Fire)${sel("half", b.mods.halfRange, [[false, "no"], [true, "yes"]])}</label>` : ""}
      <label>${g40 ? "Target has cover (BS −1)" : "Target has cover (−1 to hit)"}${sel("cover", b.mods.cover, [[false, "no"], [true, "yes"]])}</label>
      ${g40 ? `<label>Attacker stayed still (Heavy)${sel("stat", b.mods.stationary, [[false, "no"], [true, "yes"]])}</label><label>Attacker charged (Lance)${sel("chg", b.mods.charged, [[false, "no"], [true, "yes"]])}</label>` : ""}
      ${b.volley.map(v => `<label>${esc(v.raw.name)} models<input type="number" min="0" max="${v.max}" value="${v.firers}" data-w="m:${esc(v.raw.name)}"></label>`).join("")}
      <label>${b.group ? esc(b.group.body) + " models" : "Target models"}<input type="number" min="1" max="40" value="${b.tModels}" data-w="tm"></label>
      <label>Wounds left on first model<input type="number" min="1" max="${b.frontWounds || t.wounds}" value="${b.wr || b.frontWounds || t.wounds}" data-w="wr"></label>
      ${b.group && b.group.canPick ? `<label>Precision picks out the character${sel("prec", b.group.pick, [[false, "no"], [true, "yes"]])}</label>` : ""}
      <button type="button" class="lnk" data-reset>Reset to plan</button>
    </fieldset>`;
  el.querySelectorAll("[data-w]").forEach(inp => inp.addEventListener("change", () => {
    const k = inp.dataset.w; let v = inp.value;
    if (k === "rh" || k === "rw") v = v === "none" ? "none" : v; else if (["half", "cover", "stat", "chg", "prec"].includes(k)) v = v === "true"; else v = +v;
    wi[k] = v; renderMath(item, el); refreshPredTable();
  }));
  el.querySelector("[data-reset]").addEventListener("click", () => { WHATIF[key] = {}; renderMath(item, el); refreshPredTable(); });
}

// ---------------- stepper ----------------
const RLAB = r => r === 0 ? "Deployment" : r === "P" ? "Predictions" : "Round " + r;
function buildItems() {
  ITEMS = [];
  if (!PLAN) return;
  // a plan step's phase settles which profile is meant when a weapon has a ranged and a melee one of the same name
  const modeOf = x => /shoot/i.test(x.phase || "") ? "shoot" : /fight|combat/i.test(x.phase || "") ? "fight" : null;
  (PLAN.moves || []).forEach(m => { const md = modeOf(m); if (m.calc && m.calc.attacker && !m.calc.attacker.mode && md) m.calc.attacker.mode = md; });
  (PLAN.moves || []).forEach((m, i) => ITEMS.push({...m, kind: "move", key: "m" + i, round: Math.max(0, Math.min(5, +m.round || 0))}));
  (PLAN.predictions || []).forEach((p, i) => ITEMS.push({...p, kind: "pred", key: "p" + i, round: "P"}));
}
function sideName(sd) { const s = PLAN.setup || {}; return sd === "B" ? (s.fb || "Army B") : (s.fa || "Army A"); }
function renderStepper() {
  const box = $("#stepper");
  if (!PLAN || !ITEMS.length) { box.hidden = true; renderRanked(); return; }
  box.hidden = false;
  STEP = Math.max(0, Math.min(ITEMS.length - 1, STEP));
  const it = ITEMS[STEP];
  const rounds = [...new Set(ITEMS.map(x => x.round))];
  $("#st-rounds").innerHTML = rounds.map(r => `<button type="button" data-r="${r}" aria-pressed="${it.round === r}">${r === 0 ? "Deploy" : r === "P" ? "Predictions" : "R" + r}</button>`).join("");
  $("#st-dots").innerHTML = ITEMS.map((x, i) => `<button type="button" class="dot ${x.kind === "pred" ? "p" : x.side === "B" ? "b" : "a"}" data-i="${i}" aria-label="${esc(RLAB(x.round))}: ${esc(x.unit || x.id || "")}" aria-current="${i === STEP}"></button>`).join("");
  $("#st-count").textContent = `${STEP + 1} of ${ITEMS.length}`;
  const card = $("#st-card");
  const list = a => a && a.length ? a : null;
  if (it.kind === "move") {
    card.className = "mv " + (it.side === "B" ? "b" : "a");
    const lastScore = [...ITEMS.slice(0, STEP + 1)].reverse().find(x => x.score_after && x.kind === "move");
    card.innerHTML = `<div class="mv-k">${esc(RLAB(it.round))} · ${esc(it.phase || "")} · <b>${esc(sideName(it.side))}</b></div>
      <h3 class="mv-t">${esc(it.unit || "")}: ${esc(it.action || "")}</h3>
      ${it.target || it.objective ? `<p class="mv-to">${it.target ? `Target <b>${esc(it.target)}</b>` : ""}${it.target && it.objective ? " · " : ""}${it.objective ? `Objective <b>${esc(it.objective)}</b>` : ""}</p>` : ""}
      <dl class="mv-d">
        <dt>Purpose</dt><dd>${esc(it.purpose || "—")}</dd>
        <dt>Reasoning</dt><dd>${esc(it.reasoning || "—")}</dd>
        ${list(it.alternatives) ? `<dt>Alternatives considered</dt><dd><ul class="plan">${it.alternatives.map(a => `<li><b>${esc(a.option)}</b>: ${esc(a.why_not)}</li>`).join("")}</ul></dd>` : ""}
        <dt>Opponent's best reply</dt><dd>${esc(it.opponent_response || "—")}</dd>
        <dt>Risk</dt><dd>${esc(it.risk || "—")}</dd>
        <dt>It worked if</dt><dd>${esc(it.success_signal || "—")}</dd>
        <dt>Change plan if</dt><dd>${esc(it.abort_if || "—")}</dd>
      </dl>
      ${lastScore ? `<p class="mv-score">Legacy AI-projected score (unverified) after ${esc(RLAB(lastScore.round).toLowerCase())}: <b>${esc(sideName("A"))} ${+lastScore.score_after.a || 0}</b> – <b>${esc(sideName("B"))} ${+lastScore.score_after.b || 0}</b></p>` : ""}`;
  } else {
    card.className = "mv p";
    card.innerHTML = `<div class="mv-k">Graded prediction ${esc(it.id || "")} · ${esc(it.type || "")} · deadline ${esc(it.deadline || "—")}</div>
      <h3 class="mv-t">${esc(it.statement || "")}</h3>
      <dl class="mv-d"><dt>Counts as right if</dt><dd>${esc(it.success || "—")}</dd><dt>Counts as wrong if</dt><dd>${esc(it.failure || "—")}</dd>
      <dt>Probability</dt><dd>${probCell(it)}</dd></dl>`;
  }
  renderMath(it, $("#st-math"));
  $("#st-prev").disabled = STEP === 0; $("#st-next").disabled = STEP === ITEMS.length - 1;
}
function predProb(it, overrides = WHATIF[it.key] || {}) {
  if (!it.calc) return WHEngagement.prediction(it.probability,null);
  const b = calcBuild(it.calc, overrides);
  return {...WHEngagement.prediction(it.probability,b.error?null:b.p),note:b.error||null};
}
function probCell(it) {
  if (PLAN?.locked_id) {
    const odds = it.conditional_attack_probability;
    return `<b>${pct(it.probability)}</b> <span class="chip j">locked ${esc(it.prob_source || "estimate")}</span>` +
      (Number.isFinite(odds) ? ` <span class="src">Conditional attack at lock · ${pfmt(odds)}</span>` : "");
  }
  const r=predProb(it);
  return `<b>${pct(r.p)}</b> <span class="chip j">judgement</span>${r.conditional!=null?` <span class="src">Conditional attack odds: ${pfmt(r.conditional)} (not event probability)</span>`:""}${r.note?` <span class="src">${esc(r.note)}</span>`:""}`;
}
function refreshPredTable() {
  const tb = $("#pred-body"); if (!tb || !PLAN) return;
  tb.innerHTML = ITEMS.filter(x => x.kind === "pred").map(it => `<tr><td>${esc(it.id)}</td><td>${esc(it.statement)}</td><td class="num">${probCell(it)}</td>
    <td><button type="button" class="lnk" data-step="${ITEMS.indexOf(it)}">Show working</button></td></tr>`).join("");
  tb.querySelectorAll("[data-step]").forEach(b => b.addEventListener("click", () => { STEP = +b.dataset.step; renderStepper(); $("#stepper").scrollIntoView({behavior: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start"}); }));
}
function go(i) { STEP = i; renderStepper(); }
// ---------------- ranked moves (Pip's likeliest moves per side and round, with chances) ----------------
let RK_ROUND = 0;
function renderRanked() {
  const box = $("#ranked"); if (!box) return;
  const R = PLAN && PLAN.ranked_moves;
  if (!R || !R.length || typeof WHMoves === "undefined") { box.hidden = true; return; }
  box.hidden = false;
  const rounds = [0, 1, 2, 3, 4, 5];
  $("#rk-rounds").innerHTML = rounds.map(r => `<button type="button" data-rk="${r}" aria-pressed="${r === RK_ROUND}">${r === 0 ? "Deploy" : "R" + r}</button>`).join("");
  $("#rk-body").innerHTML = WHMoves.rankedHtml(R, RK_ROUND, {A: sideName("A"), B: sideName("B")}, esc);
  $("#rk-check").innerHTML = PLAN.ranked_check ? WHMoves.flagsHtml(PLAN.ranked_check.flags, esc) : "";
}
function initRanked() {
  const r = $("#rk-rounds"); if (!r) return;
  r.addEventListener("click", e => { const b = e.target.closest("[data-rk]"); if (!b) return; RK_ROUND = +b.dataset.rk; renderRanked(); });
}
function initStepper() {
  $("#st-prev").addEventListener("click", () => go(STEP - 1));
  $("#st-next").addEventListener("click", () => go(STEP + 1));
  $("#st-rounds").addEventListener("click", e => { const b = e.target.closest("[data-r]"); if (!b) return; const r = b.dataset.r; go(ITEMS.findIndex(x => String(x.round) === r)); });
  $("#st-dots").addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) go(+b.dataset.i); });
  $("#stepper").addEventListener("keydown", e => {
    if (e.target.matches("input,select,textarea")) return;
    if (e.key === "ArrowRight") { e.preventDefault(); go(STEP + 1); } else if (e.key === "ArrowLeft") { e.preventDefault(); go(STEP - 1); }
  });
  $("#lock").addEventListener("click", lockForecast);
  initRanked();
}

async function buildPlan(s, analysis, evidence = null) {
  const key=matchKey(s);
  const sample = await askFor();
  const box = $("#plan-status");
  if (!sample) return;
  box.hidden = false; box.textContent = "Building the step-by-step plan and checking each attack with exact dice maths…";
  try {
    const j = await sample.json(planPrompt(s, analysis), {modelTier: "complex", cache: false});
    if(key!==matchKey(state()))throw Error("Matchup changed while generating plan; analyse again.");
    if (!j || !Array.isArray(j.moves)) throw {message: "the plan came back in the wrong shape"};
    PLAN = {setup: s, match_key:key, evidence, analysis, forecast: j.forecast || null, moves: j.moves, predictions: Array.isArray(j.predictions) ? j.predictions : [], created: new Date().toISOString(), game: GAME};
    if (typeof WHMoves !== "undefined") {
      PLAN.ranked_moves = WHMoves.normalise(j.ranked_moves);
      const mc = typeof mcFacts === "function" ? mcFacts(s) : null;
      PLAN.ranked_check = {version: WHMoves.VERSION, candidates: mc ? mc.version : null, flags: WHMoves.check(PLAN.ranked_moves, {sizes: {A: MATCH.a.found.length, B: MATCH.b.found.length}, candidates: mc, game: GAME})};
    }
    const priorModel=D.factions[s.fa]&&D.factions[s.fb]&&D.model?predict(features(s)):null;
    const wfc=s.benchmark?null:worldForecast(s.fa,s.fb,priorModel?priorModel.p.draw:0.03);
    if (wfc && WORLD_CHECK[GAME]) PLAN.forecast_data = {winner: wfc.A >= wfc.B ? "A" : "B", p_a: wfc.A, p_b: wfc.B, p_draw: wfc.draw, source: "worldwide data model"};
    else if (!s.benchmark && priorModel) { const r = predict(features(s)); PLAN.forecast_data = {winner: r.p.A >= r.p.B ? "A" : "B", p_a: r.p.A, p_b: r.p.B, p_draw: r.p.draw, source: "data model"}; }
    if (PLAN.forecast && PLAN.forecast.p_a != null) PLAN.forecast.source=s.benchmark?"Pip, rules-only judgement":"Pip, list-adjusted"; else PLAN.forecast = PLAN.forecast_data || null;
    for (const fc of [PLAN.forecast_data,PLAN.forecast]) {
      const pick = threeWay(fc)?.pick;
      if (pick) fc.winner = pick;
    }
    if (UR.both) PLAN.composition = {a: UR.both.sa.eff, b: UR.both.sb.eff};
    if (false && UR.listAdj) PLAN.forecast_list = {p_a: UR.listAdj.p * (1 - (PLAN.forecast_data ? PLAN.forecast_data.p_draw || 0.03 : 0.03)), source: "page list estimate", factors: UR.listAdj.factors.map(x => ({label: x.label, pts: Math.round(x.pts * 10) / 10}))};
    if (j.game_plans && j.game_plans.A) { PLAN.game_plans = j.game_plans; GP = {key: matchKey(s), A: j.game_plans.A, B: j.game_plans.B}; renderPlan($("#plan-a"), s.fa, "Army A", "A"); renderPlan($("#plan-b"), s.fb, "Army B", "B"); }
    checkPlanClaims(s, analysis, j);
    WHATIF = {}; STEP = 0; buildItems(); renderStepper(); refreshPredTable(); RK_ROUND = 0; renderRanked();
    box.textContent = `${PLAN.moves.length} moves and ${PLAN.predictions.length} predictions. Use the arrow keys or buttons to step through them.`;
    renderForecastLine();
    $("#lock").hidden = false; $("#lock").disabled = false; $("#lock").textContent = "Lock forecast for grading";
  } catch (e) {
    box.textContent = e && e.code === "rate_limited" ? "Too many requests just now; the written analysis above is complete. Press Analyse again in a minute for the step-by-step plan."
      : "The step-by-step plan couldn't be built (" + (e && (e.message || e.code) || "unknown error") + "). The written analysis above is complete.";
  }
}

// Pip's plan and analysis against the computed rules-in-play facts (Precision, reserves, reactions, secondaries)
// and the army breakdown (roles, damage, objective reach, secondary fit).
function checkPlanClaims(s, analysis, j) {
  const el = $("#rip-claims"), aos = typeof AOS_ON === "function" && AOS_ON();
  const RIP = aos ? WHAoS.rip : (typeof WHRulesInPlay !== "undefined" ? WHRulesInPlay : null), ABX = aos ? WHAoS.ab : (typeof WHArmyBreakdown !== "undefined" ? WHArmyBreakdown : null);
  if (!(GAME === "40k" || aos) || !RIP || typeof ripFacts !== "function") { if (el) el.hidden = true; return; }
  const plan = {analysis, moves: j.moves, game_plans: j.game_plans || null, predictions: j.predictions || []};
  const F = ripFacts(s);
  PLAN.rules_in_play = F ? {version: F.version, flags: aos ? RIP.checkClaims(plan, F, {A: MATCH.a, B: MATCH.b}) : RIP.checkClaims(plan, F)} : null;
  if (el) { el.hidden = !PLAN.rules_in_play; el.innerHTML = PLAN.rules_in_play ? RIP.claimsHtml(PLAN.rules_in_play.flags, esc) : ""; }
  // Army breakdown: roles, damage, objective reach and secondary fit
  const ab = $("#ab-claims");
  const B = ABX && typeof abFacts === "function" ? abFacts(s) : null;
  PLAN.army_breakdown = B ? {version: B.version, flags: ABX.checkClaims(plan, B, {A: s.fa || "Army A", B: s.fb || "Army B"})} : null;
  if (ab) { ab.hidden = !PLAN.army_breakdown; ab.innerHTML = PLAN.army_breakdown ? ABX.claimsHtml(PLAN.army_breakdown.flags, esc) : ""; }
}

// ---------------- hashing, locking ----------------
async function sha256(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join("");
}
function slug(s) { return norm(s).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24); }
async function lockForecast() {
  const db = await DBP, btn = $("#lock");
  if (!db) { btn.textContent = "Saving needs you signed in to claude.ai"; return; }
  if (!PLAN || PLAN.locked_id) return;
  if(PLAN.match_key&&PLAN.match_key!==matchKey(state())){btn.textContent="Matchup changed; analyse again before locking";return;}
  btn.disabled = true; btn.textContent = "Locking…";
  const preds = ITEMS.filter(x => x.kind === "pred").map(it => { const r = predProb(it,{});
    return {id: it.id, statement: it.statement, success: it.success || "", failure: it.failure || "", deadline: it.deadline || "", type: it.type || "",
            probability: r.p ?? null, prob_source: r.src, judgement: r.p ?? null, conditional_attack_probability:r.conditional??null, calc: it.calc || null}; });
  const s = PLAN.setup;
  const body = {game: PLAN.game, created: PLAN.created, locked: new Date().toISOString(), source: s.benchmark?"coach-rules-only-benchmark":"coach",
    setup: {benchmark:!!s.benchmark,rules_version:IDX[PLAN.game]?.last_update||null,ra:s.ra||"",rb:s.rb||"",ska:s.ska||"",skb:s.skb||"",fa: s.fa, fb: s.fb, da: s.da, db: s.db, ma: s.ma, mb: s.mb, ft: s.ft, lay: s.lay, la: s.la, lb: s.lb, attachments: {a: {...ATTACH.a}, b: {...ATTACH.b}}},
    ranked_check: PLAN.ranked_check || null, rules_in_play: PLAN.rules_in_play || null,
    army_breakdown: PLAN.army_breakdown || null, game_plans: PLAN.game_plans || null,
    evidence: PLAN.evidence ? {schema_version: PLAN.evidence.packet.schema_version, prompt_version: PLAN.evidence.packet.prompt_version, provenance: PLAN.evidence.packet.provenance, prompt_sha256: PLAN.evidence.prompt_sha256, limitations: PLAN.evidence.packet.limitations} : null,
    forecast: PLAN.forecast, forecast_data: PLAN.forecast_data || null, forecast_list: PLAN.forecast_list || null, composition: PLAN.composition || null, moves: PLAN.moves, ranked_moves: PLAN.ranked_moves || [], predictions: preds, analysis: PLAN.analysis.slice(0, 120000)};
  const hash = await sha256(JSON.stringify(body));
  const id = `${new Date().toISOString().slice(0, 10)}-${slug(s.fa)}-vs-${slug(s.fb)}-${hash.slice(0, 6)}`;
  try {
    await db.doc("forecasts/" + id).set({...body, id, hash});
    btn.textContent = `Locked · ${hash.slice(0, 12)}`;
    $("#plan-status").textContent = `Forecast ${id} locked (SHA-256 ${hash.slice(0, 16)}…). Grade it in the Ledger once the game is played.`;
  } catch (e) { btn.disabled = false; btn.textContent = "Lock forecast for grading"; $("#plan-status").textContent = "Couldn't save (" + (e.code || e.message) + ")."; }
}

function forecastText(fc, s) {
  if (!fc || fc.p_a==null) return "—";
  const three=threeWay(fc);
  return `${esc(s.fa)} ${pct(fc.p_a)} · ${esc(s.fb)} ${pct(fc.p_b)}`+
    (three ? " · Draw "+pct(fc.p_draw)+" · "+(three.pick ? "Pick "+three.pick : "Tied forecast") : "");
}
function renderForecastLine() {
  const el = $("#fcline"); if (!el || !PLAN) return;
  const s = PLAN.setup, f = PLAN.forecast, d = PLAN.forecast_data, adj = (f && Array.isArray(f.adjustments)) ? f.adjustments : [];
  el.hidden = false;
  el.innerHTML = `<div class="card"><h3>Win forecast</h3><div class="grid2">
    <div><small class="src">${d && d.source === "worldwide data model" ? "Worldwide tournament results (army matchup only)" : `Tournament data (army and ${GAME === "aos" ? "battle formation" : "detachment"} only)`}</small><p><b>${d ? forecastText(d, s) : "no data for this matchup"}</b> <span class="gtag t-data">Data</span></p></div>
    <div><small class="src">${s.benchmark?"Pip, rules-only judgement":"Pip, experimental adjustment for these two lists"}</small><p><b>${f && (f.source === "Pip, list-adjusted" || f.source === "Pip, rules-only judgement") ? forecastText(f, s) : "—"}</b> <span class="gtag t-judgement">Judgement</span></p></div></div>
    ${adj.length ? `<ul class="plan">${adj.map(a => `<li><b>${(+a.points_for_a > 0 ? "+" : "") + (+a.points_for_a || 0)} for ${esc(s.fa)}</b>: ${esc(a.why || "")}</li>`).join("")}</ul>` : ""}
    <p class="src">The tested data forecast stays separate. Pip's tactical judgement is not a calibrated improvement; compare them only on matching held-out games.</p></div>`;
}

// ---------------- Games: transcript extractor ----------------
let GAMES = [], FORECASTS = [], GRADES = {};
function extractPrompt(text, title) {
  return `Extract a structured game record from this Warhammer battle-report transcript (machine speech recognition: unit names may be misheard; correct them only when obvious). Report only what the speakers say happened. Never guess missing values: use null. Do not include player names or any personal details.

Reply with only one JSON object:
{"title":"<short title, e.g. 'Custodes vs Orks'>","game":"40k"|"aos",
 "armies":{"A":{"faction":"","detachment":"","list":["<unit, with count>"]},"B":{...}},
 "date":"<event date YYYY-MM-DD if explicitly stated, else null>", "missions":{"A":"","B":""},"layout":"","first_turn":"A"|"B"|null,
 "deployment":"<2-4 sentences on how each side deployed and what was held in reserve>",
 "reserves":[{"side":"A","unit":"","arrived_round":2}],
 "events":[{"round":1,"side":"A","phase":"Movement|Shooting|Charge|Fight|Command|Hero|Combat|Deployment|Scoring","unit":"","event":"<what happened, one line>","target":"","objective":"","result":"<damage, kill, control change>","ts":"<transcript timestamp if shown>"}],
 "destroyed":[{"side":"B","unit":"","round":2,"by":"<attacking unit or null>"}],
 "round_vp":[{"round":1,"a":null,"b":null}],
 "final":{"a":null,"b":null,"winner":"A"|"B"|"draw"|null,"verified":true|false,"note":"<how the result is known: stated final score, concession, projected>"},
 "decisive":["<the 2-4 decisions players said mattered most>"]}
Side A is the first army introduced. 30 to 150 events, in game order: one event per unit action the speakers describe (moves onto or off objectives, shooting, charges, fights, abilities, stratagems, reserve arrivals and scoring), covering every unit destroyed, every reserve arrival, objective swings and key stratagems. Use the game’s own phases (40K Command and Fight, AoS Hero and Combat). Include an optional turn field only if the active turn is identified. Keep each event in the round and phase it happened, so the record can be stepped through move by move. "verified" is true only when the final score is stated after the game ends.

Optional map evidence: add a top-level "spatial" object only when the transcript supports it. It has version:1 and may have width, height, evidence, units, objectives, terrain and zones. Use these row shapes; omit unsupported fields or use null for unknown positions/regions:
units: [{"id":"A1","side":"A","name":"<unit>","pos":null,"region":null,"evidence":"<short exact transcript quote>","status":"active|reserve"}]
objectives: [{"id":"O1","name":"<objective>","pos":null,"region":null,"evidence":"<short exact transcript quote>","owner":"A|B|neutral|unknown"}]
terrain: [{"x":0,"y":0,"w":0,"h":0,"name":"<terrain>","evidence":"<short exact transcript quote>"}]
zones: [{"side":"A","points":[[0,0]],"evidence":"<short exact transcript quote>"}]
The zeros above describe numeric field types, never default coordinates. Omit terrain or zones unless their complete geometry is explicitly given. A polygon needs at least three points. width and height are positive numbers in inches, only when stated; never supply a usual board size. Coordinates are [x,y] in inches from an explicitly established upper-left origin, x increasing right and y down. Without that coordinate frame, leave pos null and omit to, path, terrain and zones. A move distance, charge roll or distance from an objective is not a position. Never invent a board layout, terrain, path, unit location or deployment orientation.

Give separate squads stable unique IDs (A1, A2, B1, etc.), including squads with identical names; a model count is not a count of squads. Match an event to an ID only when the transcript identifies that squad unambiguously. Keep unresolved IDs absent, never select an arbitrary duplicate. Initial spatial.units contains deployment facts only: do not backfill it with later positions, arrivals or casualties. Initial objective ownership also describes deployment only. Later observations belong only to the event when they happened.

An event may add "spatial":{"unitId":"A1","targetId":"B1","to":[0,0],"region":"centre","evidence":"<short exact transcript quote>","status":"active|reserve|destroyed|unknown","targetStatus":"active|reserve|destroyed|unknown","objectiveId":"O1","owner":"A|B|neutral|unknown","path":[[0,0],[0,0]]}. Include only fields supported by that event. status applies to the acting unit; targetStatus applies to the identified target; owner applies to objectiveId. Use positionEvidence, statusEvidence, targetStatusEvidence and controlEvidence separately when different quotations support these facts. If a later comment describes a past state, do not backfill it at the earlier action. Give a short exact evidence quote for EVERY spatial claim, including initial positions, regions, status, ownership and geometry. Quotes must omit player names and personal details. Never treat intended moves, forecasts or conditional statements as completed actions. A hit, wound or lost model does not mean the whole unit was destroyed.

Allowed regions are "a-deployment", "left", "centre", "right", "b-deployment", or null. Use one only when explicitly stated and the viewpoint is unambiguous. Map own/enemy deployment to the correct army only if identified. Ambiguous left/right, "over here", "toward centre", or a target's location cannot establish the acting unit's destination. Most transcripts should produce an unscaled schematic with unknown positions. Preserve missing information rather than manufacture a complete map.

${title ? "Title hint: " + title + "\n" : ""}TRANSCRIPT:
${text}`;
}
const planImports = (files, existing) => window.WHGameImport.plan(files, existing), heldOut = () => (window.WHGameImport ? window.WHGameImport.HELD_OUT : new Set());
let extractStop = false;
// One extraction: returns a status sentence. Shared by the single and multi-file paths.
async function extractOne(sample, db, text, title, source, selected) {
  const g = await sample.json(extractPrompt(text, title), {modelTier: "complex", cache: false});
  if (!g || !g.armies) throw {message: "the record came back in the wrong shape"};
  g.extracted = new Date().toISOString(); g.source = source; g.source_hash = await sha256(text);
  const previous = selected || replayRecords().find(x => x.source_hash === g.source_hash && x.game === g.game);
  const record = WHGameRecord.revision(g, previous), id = record.id;
  WHGameRecord.validate(record);
  const same = replayRecords().find(x => WHGameRecord.identity(x).revisionId === record.revisionId);
  if (same) return {outcome:"unchanged",message:"This extraction already exists. The saved replay is unchanged."};
  let msg;
  if (db) { await db.doc("games/" + id).set(record); msg = `Saved ${previous ? "a new revision of " : ""}"${g.title}" with ${(g.events || []).length} events.`; }
  else { msg = mapReviews.remember(record); renderGames(); }
  if (previous) {
    try { msg += " " + await mapReviews.carry(previous, record); }
    catch { msg += " The original corrections are preserved. Check the new map separately."; }
  }
  return {outcome:"new",message:msg};
}
function runMany(sample, db, files, cap, btn, out) {
  const plan = planImports(files, replayRecords());
  out.innerHTML = `<span role="status">Review ${plan.length} files. Uncheck any you want to skip. Protected games and duplicates cannot be selected.</span>
    <ul class="src">${plan.map((row,i) => `<li><label><input type="checkbox" data-gx-choose="${i}" ${row.skip?"":"checked"} ${row.locked?"disabled":""}>
      ${esc(row.name)}</label> <span data-gx-result>${esc(row.skip)}</span></li>`).join("")}</ul>
    <button type="button" class="go sm" id="gx-start">Import selected</button>
    <button type="button" class="lnk" id="gx-stop" hidden>Stop after this file</button>
    <button type="button" class="lnk" id="gx-retry" hidden>Retry failed files</button>`;
  const q = sel => out.querySelector(sel);
  const status = q("[role=status]"), start = q("#gx-start"), stop = q("#gx-stop"), retry = q("#gx-retry");
  const field = $("#gx-file"), hashes = new Set();
  const rows = plan.map((row,i) => ({...row,input:q('[data-gx-choose="'+i+'"]'),result:out.querySelectorAll("[data-gx-result]")[i]}));
  let running = false;
  stop.onclick = () => { extractStop = true; stop.disabled = true; };
  async function run(retrying) {
    if (running) return;
    running = true;
    btn.disabled = field.disabled = start.hidden = retry.hidden = true;
    stop.hidden = stop.disabled = extractStop = false;
    const todo = rows.filter(row => retrying ? row.outcome === "failed" : !row.locked && row.input.checked);
    for (const row of rows) {
      row.input.disabled = true;
      if (todo.includes(row)) row.result.textContent = "Waiting";
      else if (!retrying) {
        row.outcome = row.skip === "already imported" ? "unchanged" : "skipped";
        row.result.textContent = row.skip || "Skipped";
      }
    }
    const tally = () => {
      const count = key => rows.filter(row => row.outcome===key).length;
      status.textContent = `New ${count("new")} · Unchanged ${count("unchanged")} · Skipped ${count("skipped")} · Failed ${count("failed")}`;
      retry.hidden = !count("failed");
    };
    for (const [i,row] of todo.entries()) {
      if (extractStop) { row.outcome="skipped"; row.result.textContent="Stopped before import"; continue; }
      status.textContent = `Reading ${i+1} of ${todo.length} selected files…`;
      row.result.textContent = "Reading…";
      try {
        const text = await row.file.text();
        if (text.length < 500) throw new Error("Choose a full transcript.");
        const hash = await sha256(text);
        if (hash && (hashes.has(hash) || replayRecords().some(g => g.source_hash === hash))) {
          row.outcome="unchanged"; row.result.textContent="Already imported"; continue;
        }
        if (new TextEncoder().encode(extractPrompt(text, "")).length > cap)
          throw new Error("Above the size limit for one request. Split the transcript.");
        const result = await extractOne(sample,db,text,"","file: "+row.name);
        if (hash) hashes.add(hash);
        row.outcome = result.outcome;
        row.result.textContent = result.message;
      } catch (e) {
        row.outcome = "failed";
        row.result.textContent = "Failed · "+(e.code || e.message || "unknown");
      }
    }
    tally();
    stop.hidden = true;
    btn.disabled = field.disabled = running = false;
    field.value = "";
  }
  start.onclick = () => run(false);
  retry.onclick = () => run(true);
}
async function runExtract(options = {}) {
  const selected = options.record, btn = options.button || $("#gx-go"), out = options.out || $("#gx-status");
  const sample = await askFor(), db = await DBP;
  if (!sample) { out.textContent = "Claude isn't available in this view."; return; }
  const lim = await sample.limits().catch(() => null), cap = (lim && lim.inputBytes) || 262144;
  const files = options.file ? [options.file] : [...($("#gx-file").files || [])];
  if (!selected && files.length > 1) return runMany(sample, db, files, cap, btn, out);
  let text = $("#gx-text").value.trim();
  const f = files[0];
  if (f) text = await f.text();
  if (f && !selected && [...heldOut()].some(id => f.name.includes(id))) { out.textContent = "That game is kept private for the blind evaluation, so it is not imported here."; return; }
  if (text.length < 500) { out.textContent = "Paste or upload a full transcript first."; return; }
  if (selected && await sha256(text) !== selected.source_hash) {
    out.textContent = "That source does not match this replay. Choose the exact original transcript."; return;
  }
  const title = selected ? selected.title : $("#gx-title").value.trim(), bytes = new TextEncoder().encode(extractPrompt(text, title)).length;
  if (bytes > cap) { out.textContent = `The transcript and extraction instructions total ${Math.round(bytes / 1024)} KB, above the ${Math.round(cap / 1024)} KB limit for one request. Split the transcript into two halves and extract each.`; return; }
  btn.disabled = true; out.textContent = "Reading the transcript and extracting the game record. This takes a minute or two…";
  try {
    out.textContent = (await extractOne(sample, db, text, title, f ? "file: " + f.name : "pasted transcript", selected)).message;
    $("#gx-text").value = ""; $("#gx-file").value = "";
  } catch (e) { out.textContent = "Extraction failed (" + (e.code || e.message || "unknown") + ")."; }
  finally { btn.disabled = false; }
}
const mapReviews = window.WHGameReviews?.create();
let activeReplay = null;
function replayRecords() {
  if (!mapReviews) return GAMES;
  const byRevision = new Map();
  for (const g of [...GAMES,...mapReviews.records()]) {
    const id = WHGameRecord.identity(g).revisionId;
    if (!byRevision.has(id)) byRevision.set(id,g);
  }
  return [...byRevision.values()].sort((a,b) => String(b.extracted || "").localeCompare(String(a.extracted || "")));
}
async function backupMap(state,out) {
  try {
    const text = state.backup(), filename = "pip-" + state.ref.revisionId + ".json";
    const downloads = await Promise.resolve().then(() => window.claude?.use?.("downloads")).catch(() => null);
    if (downloads) await downloads.save({filename,data:text});
    else {
      const url = URL.createObjectURL(new Blob([text],{type:"application/json"}));
      const a = document.createElement("a"); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url),5000);
    }
    out.textContent = "Backup offered. Keep the file private.";
  } catch (e) { out.textContent = "Could not export this replay. " + e.message; }
}
const actionAtPin = (list, pin) => list.findIndex((event, i) =>
  i > 0 && event.eventId === pin.eventId && list[i-1].eventId === pin.cutoffId);

// A history backup can travel without the corresponding replay or map edits.
// Only open the exact source and preceding action that the player saw.
window.retryTableLesson = function(game, attemptId, study = false) {
  if (!mapReviews || benchmarkMode()) return "Decision practice is unavailable here.";
  if (activeReplay) return "Go back to Games and close the open replay before retrying.";
  const a = window.WHRecord?.attempts(game).find(row => row.attemptId === attemptId);
  const pin = a?.replay;
  if (!a?.lesson || !pin?.revealed || !pin.mapRevision) return "This lesson is unavailable.";
  const source = replayRecords().find(g => {
    if (g.game !== game) return false;
    const ref = WHGameRecord.identity(g);
    return ref.sourceHash === pin.sourceHash && ref.gameId === pin.gameId && ref.revisionId === pin.revisionId;
  });
  const target = source && actionAtPin(WHGameStepper.steps(source),pin);
  if (!source || target < 1) return "Restore the original replay backup in Games to retry this decision.";
  if (!openReplay(source,!study,target,pin.mapRevision))
    return "Restore the saved map revision in Games to retry this decision.";
  if (study) activeReplay.go(target);
  if ($("#v-predict") && location.hash !== "#games") {
    window.addEventListener("hashchange", () => {
      if (location.hash !== "#games") return;
      $(study ? "#replay-open .pip-stepper" : "#replay-open [data-decision-plan] select")?.focus({preventScroll:true});
      $("#replay-open").scrollIntoView?.({block:"start"});
    }, {once:true});
    location.hash = "#games";
  }
  return "";
};
window.canPractiseReplay = function(game,ref) {
  if (!mapReviews || benchmarkMode() || !ref?.mapRevision) return false;
  const source = replayRecords().find(g => g.game === game &&
    Object.entries(WHGameRecord.identity(g)).every(([k,value]) => ref[k] === value));
  return !!source && actionAtPin(WHGameStepper.steps(source),ref) > 0 &&
    mapReviews.session(source).pinned(ref.mapRevision);
};
// Only an exact, unambiguous army match can open a board from an exercise.
// Keep the archive and any result text out of the exercise's DOM.
window.courseReplay = function(game,faction,skill) {
  if (activeReplay || !mapReviews || benchmarkMode() || !window.WHGameGuide) return null;
  const army = window.WHGameCourse?.identify(game,faction);
  if (!army) return null;
  // A pause you have already answered in this replay and skill is offered
  // only when no unseen one exists, and then labelled as previously seen.
  const answered = (window.WHRecord?.attempts?.(game) || []).filter(a => a.replay?.guide);
  let fallback = null;
  for (const g of replayRecords()) {
    if (g.game !== game || !g.events?.length) continue;
    const sides = ["A","B"].filter(s => WHGameCourse.identify(game,g.armies?.[s]?.faction) === army);
    if (sides.length !== 1) continue;
    const side = sides[0], review = mapReviews.session(g), versions = review.versions();
    if (versions.length > 1 || (versions.length && versions[0].id !== review.current.id)) continue;
    // A matching roster may never have appeared on a usable board. Keep
    // searching before offering a handoff instead of failing on the first one.
    const current = review.reviewed(), steps = WHGameStepper.steps(current);
    // M6: look past answered pauses in the same replay before falling back to another replay or a seen one.
    // An answer is saved against the action after the pause (index+1); matching index itself never found it.
    const ref = WHGameRecord.identity(g);
    const isSeen = p => answered.some(a => a.replay.gameId === ref.gameId && a.replay.sourceHash === ref.sourceHash &&
      a.replay.eventId === steps[p.index+1]?.eventId && a.replay.guide.scenarioId === p.scenarioId);
    const pause = (WHGameGuide.fresh || WHGameGuide.next)(0,steps.length-1,[],n => WHGameStepper.view(current,n,steps),
      (n,id) => window.WHGameModels?.inspect(g,n,id),side,skill,isSeen);
    if (!pause) continue;
    const pin = review.current.id;
    const seen = !!pause.seen || isSeen(pause);
    const open = () => {
      if (activeReplay || benchmarkMode()) return false;
      const source = replayRecords().find(x => x.game === game &&
        Object.entries(WHGameRecord.identity(x)).every(([k,v]) => ref[k] === v));
      if (!source) return false;
      const state = mapReviews.session(source);
      if (state.versions().length > 1 || state.current.id !== pin || !state.pinned(pin)) return false;
      return !!openReplay(source,true,undefined,pin,undefined,true,side,skill);
    };
    if (!seen) return open;
    if (!fallback) { open.seen = true; fallback = open; }
  }
  return fallback;
};
// A coaching backup can arrive before its replay. Count missing boards
// once regardless of the number of commitments or saved alternatives.
function missingPracticeBoards(games) {
  if (!window.WHRecord || benchmarkMode()) return 0;
  const key = r => JSON.stringify([r.gameId,r.sourceHash,r.revisionId]);
  const sources = new Map(games.map(g => [key(WHGameRecord.identity(g)),g]));
  const checked = new Set();
  let missing = 0;
  function check(r) {
    const id = key(r), board = JSON.stringify([id,r.mapRevision]);
    if (checked.has(board)) return;
    checked.add(board);
    const source = sources.get(id);
    if (!source || (r.mapRevision !== "original" && !mapReviews.session(source).pinned(r.mapRevision))) missing++;
  }
  for (const game of ["40k","aos"]) {
    for (const b of WHRecord.branches?.(game) || []) check(b.ref);
    for (const a of WHRecord.attempts?.(game) || []) if (a.replay?.guide) check(a.replay);
  }
  return missing;
}
function replayMission(g) {
  return [...new Set([g.vtt?.mission,g.missions?.A,g.missions?.B,g.mission].filter(x => typeof x === "string" && x.trim()))].join(" / ");
}
const replayFilters = {system:"",opponent:"",mission:"",source:""};
function replayMenu() {
  const el = $("#replay-menu");
  if (!el || !mapReviews) return;
  const course = $("#game-course");
  if (course && !benchmarkMode()) window.WHGameCourseView?.mount(course,GAME);
  const games = replayRecords();
  const saved = games.map(g => window.WHRecord?.replayBookmarks?.(WHGameRecord.identity(g).revisionId) || []);
  const drills = games.map(g => g.simulation ? window.WHRecord?.detours?.(g.game,WHGameRecord.identity(g)) || [] : []);
  const sessions = games.map(g => window.WHGameGuide?.sessions(g.game,WHGameRecord.identity(g)) || []);
  const plans = games.map(g => window.WHRecord?.branches?.(g.game,WHGameRecord.identity(g)) || []);
  const comparisons = plans.map(rows => rows.filter(b => b.plan.kind === "formation"));
  const sequences = plans.map(rows => rows.filter(b => b.plan.kind === "sequence"));
  const alternatives = plans.map(rows => rows.filter(b => !["formation","sequence"].includes(b.plan.kind)));
  const steps = games.map(g => WHGameStepper.steps(g));
  const branchLabel = {hold:"Hold",move:"Move",target:"Change target",activate:"Activate first"};
  function planLabel(n,b) {
    const at = actionAtPin(steps[n],b.ref);
    return at > 0 ? "before action "+at : "missing step";
  }
  const refs = games.map(g => WHGameRecord.identity(g));
  const groups = new Map();
  const rows = games.map((g,n) => {
    const ref = refs[n], source = g.simulation ? "VTT simulation" : "Transcript";
    if (!groups.has(ref.gameId)) groups.set(ref.gameId,[]);
    groups.get(ref.gameId).push(n);
    const pin = mapReviews.cursor(ref);
    const at = pin ? steps[n].findIndex(s => s.eventId === pin.eventId) : -1;
    const handle = WHGameRecord.fingerprint(ref.gameId);
    return {at,pin,system:g.game,source:source+" · "+handle,mission:replayMission(g),
      opponent:[g.armies?.A?.faction,g.armies?.B?.faction].filter(Boolean)};
  });
  const filter = (key,label,options) => {
    const values = [...new Set(options.filter(Boolean))].sort();
    if (!values.includes(replayFilters[key])) replayFilters[key] = "";
    return `<label>${label}<select data-replay-filter="${key}"><option value="">All</option>${values.map(v =>
      `<option value="${esc(v)}" ${v===replayFilters[key]?"selected":""}>${esc(v==="aos"?"Age of Sigmar":v==="40k"?"40K":v)}</option>`).join("")}</select></label>`;
  };
  const cards = games.map((g,n) =>
    `<div class="card" data-replay-card="${n}"><b>${esc(g.armies?.A?.faction || "A")} vs ${esc(g.armies?.B?.faction || "B")}</b>
      <p class="src">${g.game === "aos" ? "Age of Sigmar" : "40K"} · ${g.simulation ? "VTT simulation" : "Transcript"} · ${esc(WHGameRecord.identity(g).revisionId)}</p>
      <p class="src">${esc(rows[n].mission || "Mission unknown")} · Source ${esc(rows[n].source)}</p>
      <div class="coach-bar"><button type="button" class="go sm" data-study-game="${n}">Study on the map</button>
      ${rows[n].at > 0 ? `<button type="button" class="lnk" data-study-game="${n}" data-resume>Resume Study · step ${rows[n].at+1}</button>` :
        rows[n].pin ? '<span class="src">Saved step unavailable. Start from the beginning.</span>' : ""}
      ${window.WHGameGuide && steps[n].length > 1 ? `<button type="button" class="lnk" data-guide-game="${n}">Guided practice</button>` : ""}
      ${steps[n].length > 1 ? `<button type="button" class="lnk" data-try-game="${n}">Decision practice</button>` : ""}${typeof WHSavedItems !== "undefined" && !GAMES.includes(g) ? WHSavedItems.button("local", WHGameRecord.identity(g).revisionId, `${g.armies?.A?.faction || "A"} vs ${g.armies?.B?.faction || "B"}`) : ""}</div>
      ${sessions[n].length ? `<details><summary>Session reviews (${sessions[n].length})</summary>
        ${sessions[n].map((session,j) => `<button type="button" class="lnk" data-guide-game="${n}" data-guide-review="${j}">Review ${sessions[n].length-j} · ${session.count} decision${session.count === 1 ? "" : "s"}</button>`).join("")}</details>` : ""}
      ${comparisons[n].length ? `<details><summary>Saved move comparisons (${comparisons[n].length})</summary>
        ${comparisons[n].map((b,j) => `<button type="button" class="lnk" data-retry-move="${j}" data-study-game="${n}">Compare again · ${comparisons[n].length-j} · ${planLabel(n,b)}</button>`).join("")}</details>` : ""}
      ${sequences[n].length ? `<details><summary>Saved sequences (${sequences[n].length})</summary>
        ${sequences[n].map((b,j) => `<button type="button" class="lnk" data-retry-sequence="${j}" data-study-game="${n}">Try both orders · ${sequences[n].length-j} · ${planLabel(n,b)}</button>`).join("")}</details>` : ""}
      ${drills[n].length ? `<details><summary>Saved movement drills (${drills[n].length})</summary>
        ${drills[n].map((card,j) => {
          const step = steps[n].findIndex(s => s.eventId === card.ref.cutoffId);
          return `<div class="coach-bar"><button type="button" class="lnk" data-detour-retry="${j}" data-study-game="${n}">Retry ${drills[n].length-j} · ${step < 0 ? "missing step" : "move "+(step+1)}</button>
            <button type="button" class="lnk" data-detour-remove="${j}" data-study-game="${n}" aria-label="Remove movement drill ${drills[n].length-j}">Remove</button></div>`;
        }).join("")}</details>` : ""}
      ${saved[n].length ? `<details><summary>Bookmarked decisions (${saved[n].length})</summary>${saved[n].map((pin,j) => {
        const target = actionAtPin(steps[n],pin);
        return target < 1 ? "" : `<button type="button" class="lnk" data-pin="${j}" data-try-game="${n}">Practise action ${target}</button>`;
      }).join("")}</details>` : ""}
      ${alternatives[n].length ? `<details><summary>Saved alternatives (${alternatives[n].length})</summary>
        ${alternatives[n].map((branch,j) => {
          const at = actionAtPin(steps[n],branch.ref);
          const to = branch.plan.destination;
          const destination = to?.pos?.map(value => value + "″").join(", ") || to?.region?.replace("-", " ");
          const label = [branchLabel[branch.plan.kind] || "Plan",destination,at > 0 && "action " + at].filter(Boolean).join(" · ");
          return `<button type="button" class="lnk" data-try-game="${n}" data-branch-id="${esc(branch.id)}">Alternative ${alternatives[n].length-j} · ${esc(label)}</button>`;
        }).join("")}</details>` : ""}</div>`);
  el.innerHTML = games.length ? `<h3>Battlefield replays</h3><div class="coach-bar">
    ${filter("system","System",rows.map(r => r.system))}
    ${filter("opponent","Opponent",rows.flatMap(r => r.opponent))}
    ${filter("mission","Mission",rows.map(r => r.mission))}
    ${filter("source","Source",rows.map(r => r.source))}</div>
    <p class="src" role="status" data-replay-count></p>`+
    [...groups.values()].map(indices => `<section data-replay-group>
      ${indices.length>1 ? `<h4>Same source · ${indices.length} revisions</h4>` : ""}
      ${indices.map(n => cards[n]).join("")}</section>`).join("") : "";
  const applyFilters = () => {
    let shown = 0;
    for (const card of el.querySelectorAll("[data-replay-card]")) {
      const row = rows[card.dataset.replayCard];
      card.hidden = Object.entries(replayFilters).some(([key,value]) =>
        value && (key==="opponent" ? !row.opponent.includes(value) : row[key]!==value));
      if (!card.hidden) shown++;
    }
    for (const group of el.querySelectorAll("[data-replay-group]"))
      group.hidden = !group.querySelector("[data-replay-card]:not([hidden])");
    el.querySelector("[data-replay-count]").textContent = shown ? shown+" of "+games.length+" replays" : "No matching replay. Try a different filter.";
  };
  el.onchange = e => {
    if (!e.target.matches("[data-replay-filter]")) return;
    replayFilters[e.target.dataset.replayFilter] = e.target.value;
    applyFilters();
  };
  if (games.length) applyFilters();
  const missing = missingPracticeBoards(games);
  if (missing) {
    const notice = document.createElement("p");
    notice.className = "src";
    notice.textContent = missing + (missing === 1 ? " saved board is" : " saved boards are") +
      " missing. Your practice history is safe. Restore the original replay and map to retry. ";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lnk";
    button.textContent = "Restore a replay";
    button.onclick = () => {
      const input = $("#gx-restore");
      input.closest("details").open = true;
      input.focus();
    };
    notice.append(button);
    el.prepend(notice);
  }
  el.onclick = e => {
    const guided = e.target.closest("[data-guide-game]");
    if (guided) {
      const n = guided.dataset.guideGame;
      const session = sessions[n][guided.dataset.guideReview];
      openReplay(games[n],true,undefined,session?.mapRevision,undefined,session?.id || true);
      return;
    }
    const b = e.target.closest("[data-study-game],[data-try-game]");
    if (!b) return;
    const n = b.dataset.studyGame ?? b.dataset.tryGame;
    if (b.hasAttribute("data-resume")) {
      const {pin,at} = rows[n];
      if (at < 1 || !replayRecords().some(g => WHGameRecord.identity(g).revisionId === refs[n].revisionId) ||
          !openReplay(games[n],false,undefined,pin.mapRevision)) {
        $("#gx-restore-status").textContent = "Saved replay or map unavailable. Start Study from the beginning or restore its backup.";
      } else activeReplay.go(at);
      return;
    }
    const sequence = sequences[n][b.dataset.retrySequence];
    const comparison = sequence || comparisons[n][b.dataset.retryMove];
    if (comparison) {
      if (openReplay(games[n],false,undefined,comparison.ref.mapRevision) &&
          !(sequence ? activeReplay.retrySequence(sequence) : activeReplay.retryMove(comparison))) {
        closeReplay();
        $("#gx-restore-status").textContent = "Restore the original replay and map to retry this plan with the same units, settings and action.";
      }
      return;
    }
    const card = drills[n][b.dataset.detourRetry ?? b.dataset.detourRemove];
    if (card) {
      const status = $("#gx-restore-status");
      if (b.hasAttribute("data-detour-remove")) {
        if (WHRecord.removeDetour(card.id)) { replayMenu(); status.textContent = "Movement drill removed."; }
        else status.textContent = "Could not remove this drill. Check your coaching record.";
      } else if (openReplay(games[n],false,undefined,card.ref.mapRevision) && !activeReplay.retryDetour(card)) {
        closeReplay();
        status.textContent = "This drill needs the original step, units and route settings. Restore its replay backup.";
      }
      return;
    }
    const branch = alternatives[n].find(row => row.id === b.dataset.branchId);
    const pin = branch?.ref || saved[n][b.dataset.pin];
    const target = pin && actionAtPin(steps[n],pin);
    if (pin && target < 1) { $("#gx-restore-status").textContent = "Restore the replay containing the original decision and preceding action."; return; }
    openReplay(games[n],b.hasAttribute("data-try-game"),target,pin?.mapRevision,
      branch ? {selectedId:branch.id,expanded:true} : undefined);
  };
}
function closeReplay() {
  activeReplay?.destroy();
  activeReplay = null;
  $("#replay-open").replaceChildren(); $("#replay-open").hidden = true;
  $("#game-archive").hidden = false;
  $("#replay-home").hidden = benchmarkMode();
  replayKey = ""; renderGames();
}
function openReplay(g,practice = false,target,mapRevision,branch,guide,guideSide,guideSkill) {
  if (!g || !mapReviews || benchmarkMode()) return;
  const host = $("#replay-open"), review = mapReviews.session(g);
  if (mapRevision && !review.pinned(mapRevision)) {
    $("#gx-restore-status").textContent = "That saved map is missing. Restore the backup for this revision."; return;
  }
  if (practice && !mapRevision && review.versions().length > 1) {
    $("#gx-restore-status").textContent = "Two maps are available. Choose a copy in Study first."; return;
  }
  activeReplay?.destroy();
  // Remove other exercises and archive results from the DOM. A live database
  // refresh must never replace an in-progress commitment or its pinned source.
  $("#game-course")?.replaceChildren();
  $("#glist").replaceChildren(); $("#game-archive").open = false;
  $("#replay-menu").replaceChildren();
  $("#game-archive").hidden = $("#replay-home").hidden = true;
  $("#game-practice").replaceChildren(); $("#game-practice").hidden = true;
  host.hidden = false;
  host.innerHTML = `<div class="coach-bar"><button type="button" class="lnk" data-replay-close>Back to games</button>
    ${practice ? "" : '<button type="button" class="lnk" data-map-export>Back up this replay</button>'}</div>
    <div data-replay-stage></div>${!practice && !g.simulation && g.source_hash ? `
    <details class="card"><summary>Enrich this map from its original transcript</summary>
      <p class="src">The source must match this game. A new extraction keeps this revision and carries forward only unambiguous edits.</p>
      <label>Original transcript<input type="file" data-enrich-source accept=".md,.txt,text/plain,text/markdown"></label>
      <button type="button" class="lnk" data-enrich>Check source and extract</button></details>` : ""}
    <div data-replay-message class="src" role="status"></div>`;
  const out = host.querySelector("[data-replay-message]");
  host.querySelector("[data-replay-close]").onclick = closeReplay;
  const backup = host.querySelector("[data-map-export]"), enrich = host.querySelector("[data-enrich]");
  if (backup) backup.onclick = () => backupMap(review,out);
  if (enrich) enrich.onclick = () => {
    const file = host.querySelector("[data-enrich-source]").files[0];
    if (!file && !$("#gx-text").value.trim()) { out.textContent = "Select the original transcript or paste it under Transcript import first."; return; }
    runExtract({record:g,file,button:enrich,out});
  };
  activeReplay = WHGameStepper.render(host.querySelector("[data-replay-stage]"),g,{
    practice,target,review,branch,guide,guideSide,guideSkill,progress:mapReviews.cursor,
    study:(step,pin) => { if (openReplay(g,false,undefined,pin)) activeReplay.go(step); },
    practise:(n,pin,options) => openReplay(g,true,n,pin,options)
  });
  if (!practice) host.querySelector(".pip-stepper")?.focus({preventScroll:true});
  host.scrollIntoView?.({block:"start"});
  return true;
}
async function restoreReplay(e) {
  const file = e.target.files[0], out = $("#gx-restore-status");
  if (!file || !mapReviews) return;
  try {
    if (file.size > WHGameInterchange.MAX_BYTES) throw new Error("Replay exceeds 16 MB.");
    const text = await file.text(), data = JSON.parse(text);
    if (data?.format === "coach-replay") {
      const game = WHGameRecord.revision(WHGameInterchange.convert(text));
      WHGameRecord.validate(game);
      const existing = replayRecords().find(g => WHGameRecord.identity(g).revisionId === game.revisionId);
      out.textContent = existing ? "This VTT simulation is already available." : "Imported VTT simulation. " + mapReviews.remember(game);
    } else {
      const {record,message} = await mapReviews.restore(text);
      const ref = WHGameRecord.identity(record);
      const links = [...(window.WHRecord?.replayBookmarks?.(ref.revisionId) || []),
        ...(window.WHRecord?.attempts?.(record.game) || []).filter(a => a.lesson && a.replay?.revisionId===ref.revisionId).map(a => a.replay)];
      const steps = WHGameStepper.steps(record), state = mapReviews.session(record);
      const valid = links.filter(pin => pin.gameId===ref.gameId && pin.sourceHash===ref.sourceHash &&
        actionAtPin(steps,pin)>0 && state.pinned(pin.mapRevision)).length;
      out.textContent = "Restored. " + message + (links.length ?
        " · "+valid+" of "+links.length+" bookmark and lesson links ready."+
        (valid<links.length ? " Restore the matching map backups for the remaining links." : "") : "");
    }
    renderGames();
  } catch (err) { out.textContent = "Import failed. " + err.message; }
  finally { e.target.value = ""; }
}
function renderGames() {
  if (activeReplay) return;
  syncReplayPractice();
  replayMenu();
  const el = $("#glist");
  if (!GAMES.length) { el.innerHTML = `<p class="empty">No game records yet. Upload a battle-report transcript above to extract one.</p>`; return; }
  el.innerHTML = GAMES.map(g => {
    const A = g.armies?.A || {}, B = g.armies?.B || {}, fin = g.final || {};
    const byR = Object.create(null); (g.events || []).forEach(e => (byR[e.round ?? "?"] ||= []).push(e));
    return `<details class="card game" data-archive-game="${esc(g.id)}"><summary><b>${esc(g.title || g.id)}</b> <span class="src">${esc(A.faction || "?")} vs ${esc(B.faction || "?")} · ${(g.events || []).length} events · Show results</span></summary>
      <p>${fin.a != null ? `Final ${esc(fin.a)}–${esc(fin.b)}` : "Final score not stated"}${fin.verified ? "" : " (unverified)"}</p>
      <p><b>Deployment.</b> ${esc(g.deployment || "—")}</p>
      ${(g.decisive || []).length ? `<b>Decisive decisions</b><ul class="plan">${g.decisive.map(d => `<li>${esc(d)}</li>`).join("")}</ul>` : ""}
      ${(g.round_vp || []).length ? `<div class="scroll"><table><thead><tr><th>Round</th><th class="num">${esc(A.faction || "A")}</th><th class="num">${esc(B.faction || "B")}</th></tr></thead><tbody>${(window.WHGameStepper?.roundScores?.(g) || []).map(r => `<tr><td>${esc(r.round)}${r.conflict?" · Review conflicting scores":""}</td><td class="num">${esc(r.a ?? "—")}</td><td class="num">${esc(r.b ?? "—")}</td></tr>`).join("")}</tbody></table></div>` : ""}
      ${Object.entries(byR).map(([r, es]) => `<h3>${r === "0" ? "Deployment" : "Round " + esc(r)}</h3><ul class="ev">${es.map(e => `<li class="${e.side === "B" ? "b" : "a"}"><span class="src">${esc(e.phase || "")}${e.ts ? " · " + esc(e.ts) : ""}</span> <b>${esc(e.unit || "")}</b> ${esc(e.event || "")}${e.result ? ` — ${esc(e.result)}` : ""}</li>`).join("")}</ul>`).join("")}
      ${(g.destroyed || []).length ? `<b>Units destroyed</b><ul class="plan">${g.destroyed.map(d => `<li>R${esc(d.round ?? "?")}: ${esc(d.unit)} (${esc(d.side === "B" ? B.faction || "B" : A.faction || "A")})${d.by ? " by " + esc(d.by) : ""}</li>`).join("")}</ul>` : ""}
      <p class="src">Source: ${esc(g.source || "—")} · result: ${esc(fin.note || "—")}</p></details>
      <div class="tools" style="margin:-4px 0 4px"><button type="button" class="go sm" data-stepgame="${esc(g.id)}">Replay on the map</button><button type="button" class="lnk" data-simgame="${esc(g.id)}">Simulate this game's matchup</button><span class="src">plays the same lists in the simulator and checks it against what really happened (Ledger → Simulation checks)</span>${typeof WHSavedItems !== "undefined" ? WHSavedItems.button("games", g.id, g.title || g.id) : ""}</div>
`;
  }).join("");
  el.querySelectorAll("[data-simgame]").forEach(b => b.addEventListener("click", () => simulateGame(b.dataset.simgame)));
  el.querySelectorAll("[data-stepgame]").forEach(b => b.onclick = () => openReplay(GAMES.find(x => x.id === b.dataset.stepgame)));
  el.querySelectorAll("[data-archive-game]").forEach(d => d.ontoggle = () => {
    const g = GAMES.find(x => x.id === d.dataset.archiveGame);
    if (g && d.open) window.WHGameDecision?.seen(g.game,{...WHGameRecord.identity(g),eventId:"all"});
  });
}

// ---------------- Ledger: grading ----------------
function gradeOf(fid, pid) { return (GRADES[fid]?.items || {})[pid]; }
function ledgerStats() {
  const rows = [];
  for (const f of FORECASTS) for (const p of f.predictions || []) {
    const g = gradeOf(f.id, p.id);
    if (!g || !["hit", "miss"].includes(g.outcome) || p.probability == null) continue;
    rows.push({p: +p.probability, y: g.outcome === "hit" ? 1 : 0, src: p.prob_source || "judgement"});
  }
  const brier = a => a.length ? a.reduce((t, r) => t + (r.p - r.y) ** 2, 0) / a.length : null;
  const bins = [[0, .4], [.4, .55], [.55, .7], [.7, .85], [.85, 1.01]].map(([lo, hi]) => {
    const a = rows.filter(r => r.p >= lo && r.p < hi);
    return {lo, hi, n: a.length, pred: a.length ? a.reduce((t, r) => t + r.p, 0) / a.length : null, obs: a.length ? a.reduce((t, r) => t + r.y, 0) / a.length : null};
  });
  return {rows, brier: brier(rows), calc: rows.filter(r => r.src === "calculated"), judg: rows.filter(r => r.src !== "calculated"), brierOf: brier, bins};
}
// Recheck the exact replay on every write, including manual grades.
const gradingChoices = new Map();
function gradeSides(f,record) {
  const faction = name => typeof name==="string" ? name.toLowerCase().trim().replace(/\s+/g," ") : "";
  if (!f || !record || record.simulation || !["40k","aos"].includes(f.game) || f.game!==record.game) return [];
  const a=faction(f.setup?.fa), b=faction(f.setup?.fb);
  if (!a || !b) return [];
  return ["A","B"].filter(k => faction(record.armies?.[k]?.faction)===a &&
    faction(record.armies?.[k==="A"?"B":"A"]?.faction)===b);
}
function gradingOptions(f) {
  const options=[];
  for (const record of GAMES) {
    const sides=gradeSides(f,record);
    if (!sides.length) continue;
    const ref=WHGameRecord.identity(record);
    const date = record.date || record.event_date;
    const when = date ? "Played "+String(date).slice(0,10) :
      record.extracted ? "Event date unknown · imported "+String(record.extracted).slice(0,10) : "Event date unknown";
    for (const armyA of sides) {
      const mapping = "Forecast A → record "+armyA+" · Forecast B → record "+(armyA==="A"?"B":"A");
      const label = [when,replayMission(record)||"Mission unknown",ref.revisionId,
        sides.length===2?"Mirror · "+mapping:mapping].join(" · ");
      options.push({key:ref.revisionId+":"+armyA,record,label,mapping,ref:{...ref,armyA}});
    }
  }
  return options;
}
function selectedGrade(f) {
  const field = document.querySelector(`[data-g="${f.id}"]`);
  return gradingOptions(f).find(row=>row.key===field?.value);
}
function gradeSourceLabel(grade) {
  return grade?.replay ? " · "+esc(grade.replay.revisionId)+" · A → "+esc(grade.replay.armyA) : "";
}
function renderLedger() {
  const st = ledgerStats(), n = st.rows.length, all = FORECASTS.reduce((t, f) => t + (f.predictions || []).length, 0);
  const graded = FORECASTS.reduce((t, f) => t + (f.predictions || []).filter(p => gradeOf(f.id, p.id)).length, 0);
  const hits = st.rows.filter(r => r.y).length;
  $("#lstats").innerHTML = `<div>${FORECASTS.length}<small>Locked forecasts</small></div><div>${graded} / ${all}<small>Predictions graded</small></div>
    <div>${n ? pct(hits / n) : "—"}<small>Right (testable, with a probability)</small></div>
    <div>${st.brier != null ? st.brier.toFixed(3) : "—"}<small>Brier (0.250 = coin flip)</small></div>`;
  const split = (lbl, a) => `<tr><td>${lbl}</td><td class="num">${a.length}</td><td class="num">${a.length ? pct(a.filter(r => r.y).length / a.length) : "—"}</td><td class="num">${a.length ? st.brierOf(a).toFixed(3) : "—"}</td></tr>`;
  $("#lsplit").innerHTML = split("Calculated from dice maths", st.calc) + split("Claude's judgement", st.judg) + split("All", st.rows);
  $("#lcal").innerHTML = st.bins.map(b => `<tr><td>${Math.round(b.lo * 100)}–${Math.min(100, Math.round(b.hi * 100))}%</td><td class="num">${b.n}</td><td class="num">${b.pred != null ? pct(b.pred) : "—"}</td><td class="num">${b.obs != null ? pct(b.obs) : "—"}</td></tr>`).join("");
  $("#lsmall").hidden = n >= 30;
  renderWinnerCompare();
  $("#flist").innerHTML = FORECASTS.length ? FORECASTS.map(f => {
    const s = f.setup || {}, fc = f.forecast || {};
    const matching = gradingOptions(f);
    const wp = f.predictions?.find(p => p.type==="winner");
    const result = wp && gradeOf(f.id,wp.id)?.actual;
    const gopts = `<option value="">${matching.length ? "Choose a matching game and side…" : "No matching game"}</option>`+
      matching.map(row=>`<option value="${esc(row.key)}" ${gradingChoices.get(f.id)===row.key?"selected":""}>${esc(row.label)}</option>`).join("");
    return `<div class="card fc" data-f="${esc(f.id)}"><div class="fch"><div><h3>${esc(s.fa || "?")} vs ${esc(s.fb || "?")}</h3>
      <p class="src">${esc(f.id)} · locked ${esc((f.locked || "").slice(0, 16).replace("T", " "))}${f.hash ? " · SHA-256 " + esc(f.hash.slice(0, 12)) : ""} · ${esc(f.source || "")}${fc.p_a != null ? ` · ${esc(fc.source || "forecast")}: ${forecastText(fc,s)}` : ""}${f.forecast_data && f.forecast_data.p_a != null && fc.source !== "data model" ? ` · data: ${esc(s.fa)} ${pct(f.forecast_data.p_a)}` : ""}</p></div>
      <div class="fca">${(s.fa && s.fb && (f.analysis || f.moves?.length || f.ranked_moves?.length || f.predictions?.length)) ? `<button type="button" class="lnk" data-open="${esc(f.id)}">Step through</button>` : ""}${typeof WHSavedItems !== "undefined" && WHSavedItems.canRemove("forecasts", f.id) ? WHSavedItems.button("forecasts", f.id, f.id) : ""}
      <select data-g="${esc(f.id)}" aria-label="Game record to grade against">${gopts}</select><button type="button" class="go sm" data-grade="${esc(f.id)}">Grade with Claude</button></div></div>
      ${wp ? `<label>Actual result in forecast order<select data-result="${esc(f.id)}">
        <option value="">Unknown</option>${["A","draw","B"].map(k=>`<option value="${k}" ${result===k?"selected":""}>${k==="draw"?"Draw":k+" · "+esc(k==="A"?s.fa:s.fb)}</option>`).join("")}
      </select></label>` : ""}
      ${f.note ? `<p class="note">${esc(f.note)}</p>` : ""}
      <div class="scroll"><table><thead><tr><th>ID</th><th>Prediction</th><th class="num">Prob.</th><th>Outcome</th><th>Evidence</th></tr></thead><tbody>
      ${(f.predictions || []).map(p => { const g = gradeOf(f.id, p.id) || {};
        return `<tr><td>${esc(p.id)}</td><td>${esc(p.statement)}${p.calc_note ? `<div class="src">${esc(p.calc_note)}</div>` : ""}</td>
        <td class="num">${p.probability != null ? pct(p.probability) : "—"}<div class="src">${esc(p.prob_source || "")}</div></td>
        <td><select aria-label="Outcome for ${esc(p.id)}" data-o="${esc(f.id)}|${esc(p.id)}">${["", "hit", "miss", "untestable"].map(o => `<option value="${o}"${(g.outcome || "") === o ? " selected" : ""}>${o === "" ? "not graded" : o === "hit" ? "right" : o === "miss" ? "wrong" : "untestable"}</option>`).join("")}</select><div class="src">${esc(g.by || "")}${gradeSourceLabel(g)}</div></td>
        <td class="ev2">${esc(g.evidence || "")}</td></tr>`; }).join("")}</tbody></table></div><p class="src" role="status" data-gs="${esc(f.id)}"></p></div>`;
  }).join("") : `<p class="empty">No locked forecasts yet. Run an analysis on the Matchup tab and press "Lock forecast for grading".</p>`;
  document.querySelectorAll("[data-g]").forEach(sel => sel.onchange=()=>gradingChoices.set(sel.dataset.g,sel.value));
  document.querySelectorAll("[data-o]").forEach(sel => sel.onchange=()=>{
    const [fid,pid]=sel.dataset.o.split("|"), old=gradeOf(fid,pid);
    const f=FORECASTS.find(row=>row.id===fid), selected=f && selectedGrade(f);
    if (sel.value && !selected) {
      sel.value=old?.outcome||"";
      document.querySelector(`[data-gs="${fid}"]`).textContent="Choose a matching game and side before grading.";
      return;
    }
    const same = selected && old?.replay?.revisionId===selected.ref.revisionId && old.replay.armyA===selected.ref.armyA;
    const actual = selected && f.predictions?.some(p => p.id===pid && p.type==="winner") ?
      actualOutcome(selected) || (same && old.actual) || null : null;
    saveGrade(fid,{[pid]:{outcome:sel.value||null,actual,by:"you",replay:selected?.ref,evidence:same?old.evidence||"":""}});
  });
  document.querySelectorAll("[data-result]").forEach(sel => sel.onchange=()=>{
    const fid=sel.dataset.result, f=FORECASTS.find(row=>row.id===fid);
    const selected=selectedGrade(f), wp=f.predictions.find(p=>p.type==="winner");
    const actual=sel.value, verified=selected && actualOutcome(selected);
    if (!selected || (actual && verified && actual!==verified)) {
      sel.value=gradeOf(fid,wp.id)?.actual||"";
      document.querySelector(`[data-gs="${fid}"]`).textContent=selected ?
        "That result conflicts with the verified score. Check the game and side mapping." :
        "Choose a matching game and side first.";
      return;
    }
    const pick=threeWay(f.forecast)?.pick;
    const outcome=!actual ? null : !pick ? "untestable" : actual===pick ? "hit" : "miss";
    saveGrade(fid,{[wp.id]:{actual,outcome,by:"you",replay:selected.ref,evidence:"Recorded result · "+actual}});
  });
  document.querySelectorAll("[data-grade]").forEach(b => b.addEventListener("click", () => gradeWithClaude(b.dataset.grade)));
  document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => openForecast(b.dataset.open)));
  if (typeof renderSimChecks === "function") renderSimChecks();
}
function actualOutcome(selected) {
  const final=selected.record.final;
  if (final?.verified!==true) return null;
  if (final.winner==="draw") return "draw";
  if (!["A","B"].includes(final.winner)) return null;
  return final.winner===selected.ref.armyA ? "A" : "B";
}
function threeWay(fc,actual) {
  const values=[fc?.p_a,fc?.p_draw,fc?.p_b], keys=["A","draw","B"];
  if (!values.every(v=>Number.isFinite(v) && v>=0 && v<=1) ||
      Math.abs(values.reduce((a,b)=>a+b,0)-1)>1e-6) return null;
  const best=keys.filter((key,i)=>values[i]===Math.max(...values));
  const pick=best.length===1 ? best[0] : null;
  const score=keys.includes(actual) ? values.reduce((total,p,i)=>total+(p-Number(keys[i]===actual))**2,0) : null;
  return {pick,score};
}
function winnerOutcomes() {
  const rows=[];
  for (const f of FORECASTS) {
    const wp=f.predictions?.find(p=>p.type==="winner");
    const actual=wp && gradeOf(f.id,wp.id)?.actual;
    if (!["A","draw","B"].includes(actual)) continue;
    const pip=f.forecast?.source==="Pip, list-adjusted" ? threeWay(f.forecast,actual) : null;
    const data=threeWay(f.forecast_data,actual);
    if (pip && data) rows.push({actual,pip,data});
  }
  return rows;
}
function renderWinnerCompare() {
  const el=$("#lwin"); if (!el) return;
  const rows=winnerOutcomes();
  function line(key,label) {
    const picks=rows.filter(r=>r[key].pick);
    const right=picks.filter(r=>r[key].pick===r.actual).length;
    const score=rows.reduce((sum,r)=>sum+r[key].score,0)/rows.length;
    return `<tr><td>${label}</td><td class="num">${rows.length}</td><td class="num">${right} / ${picks.length}</td><td class="num">${score.toFixed(3)}</td></tr>`;
  }
  el.innerHTML=rows.length ? `<table><thead><tr><th>Forecast</th><th>Games</th><th>Correct picks</th><th>3-way Brier</th></tr></thead>
    <tbody>${line("data","Tournament data")}${line("pip","Pip, list-adjusted")}</tbody></table>
    <p class="src">A win, draw and B win each contribute squared probability error. Lower is better (0 to 2). Tied picks count only for the score. ${rows.length<30?"Fewer than 30 games. Treat differences cautiously.":""}</p>`
    : '<p class="empty">Record an explicit result for a game with both three-way forecasts. Older right or wrong grades alone cannot identify a draw.</p>';
}
async function saveGrade(fid, items) {
  const db = await DBP; if (!db) return;
  const cur = GRADES[fid] || {forecast: fid, items: {}};
  const next = {forecast: fid, items: {...cur.items}, updated: new Date().toISOString()};
  for (const [k, v] of Object.entries(items)) { if (!v.outcome) delete next.items[k]; else next.items[k] = {...v, at: new Date().toISOString()}; }
  GRADES[fid] = next; renderLedger();
  try { await db.doc("grades/" + fid).set(next); } catch (e) { const el = document.querySelector(`[data-gs="${fid}"]`); if (el) el.textContent = "Couldn't save grade (" + (e.code || e.message) + ")."; }
}
async function gradeWithClaude(fid) {
  const f = FORECASTS.find(x => x.id === fid), selected=f && selectedGrade(f), g=selected?.record;
  const msg = document.querySelector(`[data-gs="${fid}"]`);
  if (!g) { msg.textContent = "Choose the game record to grade against first (extract it on the Games tab)."; return; }
  const sample = await askFor(); if (!sample) { msg.textContent = "Claude isn't available in this view."; return; }
  msg.textContent = "Grading each prediction against the game record…";
  const rec = {...g,round_vp:WHGameStepper.roundScores(g)}; delete rec.id;
  delete rec.source; delete rec.title;
  const prompt = `Grade locked Warhammer predictions against a game record extracted from a battle report. Be strict: a prediction is "hit" only if the record shows every success condition; "miss" if the record shows a failure condition; "untestable" if the record lacks the evidence (missing events, unverified final score for a result prediction, or a stated untestable condition). Never infer events the record doesn't contain. Use this explicit side mapping, including in mirror games. ${selected.mapping}. Disputed or missing scores are untestable.

PREDICTIONS:
${JSON.stringify((f.predictions || []).map(p => ({id: p.id, statement: p.statement, success: p.success, failure: p.failure, deadline: p.deadline})))}

GAME RECORD:
${JSON.stringify(rec)}

Reply with only a JSON object: {"<prediction id>":{"outcome":"hit"|"miss"|"untestable","evidence":"<one sentence citing the record, with round and timestamp if present>"}}`;
  try {
    const cap = (await sample.limits?.())?.inputBytes || 262144;
    if (new TextEncoder().encode(prompt).length>cap) throw Error("Full evidence exceeds the grading limit. Grade manually.");
    const j = await sample.json(prompt, {modelTier: "complex", cache: false});
    if (selectedGrade(f)?.key!==selected.key) throw Error("The selected replay changed. Choose it again.");
    const items = {};
    for (const p of f.predictions || []) { const r = j && j[p.id]; if (r && ["hit", "miss", "untestable"].includes(r.outcome) && gradeOf(fid, p.id)?.by !== "you") items[p.id] = {outcome: r.outcome, evidence: String(r.evidence || ""), by:"Claude",replay:selected.ref,actual:p.type==="winner"?actualOutcome(selected):null}; }
    await saveGrade(fid, items);
    document.querySelector(`[data-gs="${fid}"]`).textContent = `Graded ${Object.keys(items).length} predictions. Your own grades were kept; change any outcome with its menu.`;
  } catch (e) { msg.textContent = "Grading failed (" + (e.code || e.message || "unknown") + ")."; }
}
// Restore the locked snapshot. The live roster and the optional dice working
// may use newer rules. Never rebuild the archived choices or their checks.
async function openForecast(fid) {
  const record = FORECASTS.find(x => x.id === fid); if (!record) return;
  const f = JSON.parse(JSON.stringify(record)), s = f.setup || {};
  if (f.game && f.game !== GAME) await setGame(f.game);
  const missing = [];
  if (!s.attachments) missing.push("attachment overrides");
  if (!f.evidence) missing.push("prompt evidence");
  if (!Array.isArray(f.ranked_moves)) missing.push("ranked choices");
  else if (f.ranked_moves.length && !f.ranked_check) missing.push("ranking checks");
  if (s.benchmark == null && !f.source) missing.push("benchmark status");
  s.benchmark = s.benchmark === true || f.source === "coach-rules-only-benchmark";
  $("#benchmark-mode").checked = s.benchmark;
  PLAN = null; GP = null; UR.both = null; UR.keys = null;
  ATTACH = {a: {...s.attachments?.a}, b: {...s.attachments?.b}};
  LASTLIST = {a: null, b: null}; // Do not auto-import over a deliberate blank mission.
  $("#fa").value = s.fa || ""; $("#fb").value = s.fb || "";
  await fillDets($("#da"), s.fa, s.da); await fillDets($("#db"), s.fb, s.db);
  setMission($("#ma"), s.ma); setMission($("#mb"), s.mb);
  for (const key of ["ft", "lay", "la", "lb", "ra", "rb", "ska", "skb"]) $("#" + key).value = s[key] || "";
  await refreshMatches();
  const active = state(), key = matchKey(active);
  const mismatch = ["fa", "fb", "da", "db", "ska", "skb"].some(k => (s[k] || "") !== active[k]);
  if (f.game_plans) GP = {key, A: f.game_plans.A, B: f.game_plans.B};
  render();
  if (typeof missionStatus === "function") missionStatus();
  PLAN = {
    setup: s, match_key: key, analysis: f.analysis || "", forecast: f.forecast,
    locked_id: f.id, evidence: f.evidence ? {packet: f.evidence, prompt_sha256: f.evidence.prompt_sha256} : null,
    forecast_data: s.benchmark ? null : f.forecast_data, forecast_list: s.benchmark ? null : f.forecast_list,
    composition: f.composition, moves: f.moves || [], ranked_moves: f.ranked_moves || [], ranked_check: f.ranked_check,
    game_plans: f.game_plans, rules_in_play: f.rules_in_play, army_breakdown: f.army_breakdown,
    predictions: (f.predictions || []).map(p => ({...p, probability: p.judgement ?? p.probability})), created: f.created, game: f.game
  };
  WHATIF = {}; STEP = 0; RK_ROUND = PLAN.ranked_moves[0]?.round ?? 0;
  buildItems(); renderStepper(); refreshPredTable(); renderRanked(); renderForecastLine();
  for (const [sel, check, renderer] of [
    ["#rip-claims", f.rules_in_play, GAME === "aos" ? window.WHAoS?.rip : window.WHRulesInPlay],
    ["#ab-claims", f.army_breakdown, GAME === "aos" ? window.WHAoS?.ab : window.WHArmyBreakdown]
  ]) {
    const el = $(sel);
    el.hidden = !(renderer && Array.isArray(check?.flags));
    el.innerHTML = el.hidden ? "" : renderer.claimsHtml(check.flags, esc);
  }
  const out = $("#coach");
  out.hidden = !f.analysis;
  if (f.analysis) { out.innerHTML = WHMarkdown.html(f.analysis); if (typeof renderBattleCards === "function") renderBattleCards(out); }
  else out.textContent = f.analysis || "";
  $("#lock").hidden = true;
  const status = $("#plan-status");
  status.hidden = false;
  status.textContent = `Locked forecast ${f.id} · rules at lock ${s.rules_version || "unknown"}.` +
    (f.evidence ? ` Prompt ${f.evidence.prompt_version || "unknown"} · SHA-256 ${f.evidence.prompt_sha256?.slice(0, 16) || "unknown"}.` : "") +
    (missing.length ? " Unknown in this record — " + missing.join(", ") + "." : "") +
    (mismatch ? " Some saved choices are unavailable under the current rules. Check the live selectors." : "") +
    " The original plan stays fixed when you edit the matchup.";
  location.hash = "#predict";
}

// This log never enters the forecast ledger or any prompt.
let replayPanel = null, replayKey = "", replayGames = null;
function syncReplayPractice() {
  const host = $("#game-practice"), ledger = $("#player-log");
  if (!host || !ledger || typeof WHReplay === "undefined" || typeof WHPractice === "undefined") return;
  const benchmark = benchmarkMode(), key = GAME + "/" + benchmark;
  if (activeReplay) {
    if (replayKey === key) return;
    closeReplay(); return;
  }
  if ($("#replay-home")) $("#replay-home").hidden = benchmark;
  if (replayKey !== key) {
    // A system switch refreshes practice without necessarily reopening Games.
    // Discard the previous board before offering the other system's armies.
    if (benchmark) $("#game-course")?.replaceChildren();
    else if (replayKey) replayMenu();
    replayKey = key;
    replayGames = null;
    host.replaceChildren();
    host.hidden = $("#player-history").hidden = benchmark;
    $("#game-archive").open = false;
    ledger.innerHTML = benchmark ? "" : WHPractice.progressHTML(GAME,true);
    replayPanel = benchmark ? null : WHReplay.mount(host, {
      game: GAME, factions: armyList(), rulesFor,
      log: entry => WHPractice.record({...entry, benchmark: benchmarkMode()})
    });
  }
  if (replayPanel && replayGames !== GAMES) {
    replayGames = GAMES;
    replayPanel.update(GAMES);
  }
}

// ---------------- data wiring ----------------
async function initData() {
  const db = await DBP;
  if (db && mapReviews) {
    const user = await Promise.resolve().then(() => window.claude?.use?.("user")).catch(() => null);
    await mapReviews.connect(db,user);
    renderGames();
  }
  if (!db) { ["#glist", "#flist"].forEach(s => $(s).innerHTML = `<p class="empty">Saved games and forecasts need you signed in to claude.ai.</p>`); return; }
  const timer = setTimeout(() => { if (!FORECASTS.length) $("#flist").innerHTML = `<p class="empty">Still loading saved forecasts… If this persists, reload the page.</p>`; }, 10000);
  db.collection("games").onSnapshot(s => { GAMES = s.docs.map(d => ({...d.data(), id: d.id})).sort((a, b) => String(b.extracted || "").localeCompare(String(a.extracted || ""))); renderGames(); renderLedger(); }, () => renderGames());
  db.collection("forecasts").onSnapshot(s => { clearTimeout(timer); FORECASTS = s.docs.map(d => ({...d.data(), id: d.id})).sort((a, b) => String(b.locked || "").localeCompare(String(a.locked || ""))); renderLedger(); }, e => { clearTimeout(timer); $("#flist").innerHTML = `<p class="miss">Couldn't load forecasts (${esc(e.code || "")}).</p>`; });
  db.collection("grades").onSnapshot(s => { GRADES = Object.fromEntries(s.docs.map(d => [d.id, d.data()])); renderLedger(); });
}
function initApp2() {
  initStepper();
  const log = () => { if (!benchmarkMode() && $("#player-log") && typeof WHPractice !== "undefined") $("#player-log").innerHTML = WHPractice.progressHTML(GAME,true); };
  window.addEventListener("pip-practice", log); window.addEventListener("pip-record", log);
  $("#gx-restore")?.addEventListener("change",restoreReplay);
  window.addEventListener("hashchange",() => activeReplay?.stop());
  window.addEventListener("focus",async () => {
    if (!mapReviews) return;
    await mapReviews.refresh();
    if (!activeReplay) replayMenu();
  });
  $("#gx-go").addEventListener("click", () => runExtract());
  $("#gx-file").addEventListener("change", () => { const f = $("#gx-file").files[0]; if (f && !$("#gx-title").value) $("#gx-title").value = f.name.replace(/\.(md|txt)$/i, "").replace(/[_-]+/g, " "); });
  renderGames(); renderLedger(); initData();
}
