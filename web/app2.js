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
const planPrompt = (s, analysis) => sendingAs(s, out => planPromptText(out, analysis)); // without the notes the player left out
function planPromptText(s, analysis) {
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
- Predictions: keep the analysis's graded predictions, their ids, wording and probabilities. The winner prediction names the most probable of A, draw and B, and the three probabilities add up to 1.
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
    const planBy = LLM.last;
    if (!j || !Array.isArray(j.moves)) throw {message: "the plan came back in the wrong shape"};
    PLAN = {setup: s, match_key:key, evidence, analysis, forecast: j.forecast || null, moves: j.moves, predictions: Array.isArray(j.predictions) ? j.predictions : [], created: new Date().toISOString(), game: GAME, answered_by: {analysis: evidence?.answered_by || null, plan: planBy}};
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
    for (const fc of [PLAN.forecast_data, PLAN.forecast]) { const p = fc && WHForecastLedger.probs(fc), top = p && WHForecastLedger.pick(p); if (top) fc.winner = top; }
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
  { const c = WHForecastLedger.check(PLAN.forecast), st = $("#plan-status");
    if (c.error) { st.hidden = false; tripleForm(st, PLAN.forecast, PLAN.setup, `This forecast can't be locked yet. ${c.error}`, (v, k) => {
      const as_given = Object.fromEntries(["p_a", "p_draw", "p_b"].map(x => [x, PLAN.forecast[x] ?? null])), top = WHForecastLedger.pick(k.p);
      Object.assign(PLAN.forecast, v, {as_given}, top ? {winner: top} : {}); renderForecastLine(); st.textContent = "Chances put right. " + (k.note ? k.note + " " : "") + "You can lock it now."; btn.focus(); }); return; } }
  btn.disabled = true; btn.textContent = "Locking…";
  const preds = ITEMS.filter(x => x.kind === "pred").map(it => { const r = predProb(it,{});
    return {id: it.id, statement: it.statement, success: it.success || "", failure: it.failure || "", deadline: it.deadline || "", type: it.type || "",
            probability: r.p ?? null, prob_source: r.src, judgement: r.p ?? null, conditional_attack_probability:r.conditional??null, calc: it.calc || null}; });
  const s = PLAN.setup;
  const body = {game: PLAN.game, created: PLAN.created, locked: new Date().toISOString(), source: s.benchmark?"coach-rules-only-benchmark":"coach", answered_by: PLAN.answered_by || null,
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
    $("#plan-status").textContent = `Forecast ${id} locked (SHA-256 ${hash.slice(0, 16)}…). Grade it in the Ledger once the game is played, and say there when the game starts so it counts as made before play.`;
  } catch (e) { btn.disabled = false; btn.textContent = "Lock forecast for grading"; $("#plan-status").textContent = "Couldn't save (" + (e.code || e.message) + ")."; }
}

/* A forecast whose three chances don't work can be put right in place (#132). host: where the form goes; done(values) saves. */
function tripleForm(host, fc, s, why, done) {
  const v = x => Number.isFinite(+x) && x !== "" && x != null && typeof x !== "boolean" ? +(100 * x).toFixed(1) : "";
  host.innerHTML = `<form class="triple" data-triple><p class="miss" role="alert">${esc(why)}</p><div class="coach-bar">${[["p_a", s.fa || "Army A"], ["p_draw", "Draw"], ["p_b", s.fb || "Army B"]].map(([k, l]) => `<label>${esc(l)} %<input type="number" min="0" max="100" step="any" name="${k}" value="${v(fc?.[k])}"></label>`).join("")}<button type="submit" class="go sm">Save these chances</button></div></form>`;
  host.querySelector("form").onsubmit = e => {
    e.preventDefault(); const f = e.target.elements, next = Object.fromEntries(["p_a", "p_draw", "p_b"].map(k => [k, f[k].value === "" ? NaN : +(f[k].value / 100).toFixed(4)])), c = WHForecastLedger.check(next);
    if (!c.p) { host.querySelector("[role=alert]").textContent = c.error || "Fill in all three chances."; return; }
    done(next, c);
  };
}
function forecastText(fc, s) { return fc && fc.p_a != null ? `${esc(s.fa)} ${pct(fc.p_a)} · ${esc(s.fb)} ${pct(fc.p_b)}${fc.p_draw != null ? ` · draw ${pct(fc.p_draw)}` : ""}` : "—"; }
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
function extractPrompt(text, title, part = "") {
  return `Extract a structured game record from this Warhammer battle-report transcript (machine speech recognition: unit names may be misheard; correct them only when obvious). Report only what the speakers say happened. Never guess missing values: use null. Do not include player names or any personal details.

Reply with only one JSON object:
{"title":"<short title, e.g. 'Custodes vs Orks'>","game":"40k"|"aos","date":"<date of the game as YYYY-MM-DD, only if stated, else null>",
 "armies":{"A":{"faction":"","detachment":"","list":["<unit, with count>"]},"B":{...}},
 "aliases":{"<unit name as listed>":["<shorter name the events use for it, only if it can mean no other listed unit>"]},
 "missions":{"A":"","B":""},"layout":"","first_turn":"A"|"B"|null,
 "deployment":"<2-4 sentences on how each side deployed and what was held in reserve>",
 "reserves":[{"side":"A","unit":"","arrived_round":2}],
 "events":[{"round":1,"side":"A","phase":"Movement|Shooting|Charge|Fight|Command|Hero|Combat|Deployment|Scoring","unit":"","event":"<what happened, one line>","target":"","objective":"","result":"<damage, kill, control change>","ts":"<transcript timestamp if shown>"}],
 "destroyed":[{"side":"B","unit":"","round":2,"by":"<attacking unit or null>"}],
 "vp_basis":"round"|"running"|null,
 "round_vp":[{"round":1,"a":null,"b":null}],
 "final":{"a":null,"b":null,"winner":"A"|"B"|"draw"|null,"verified":true|false,"note":"<how the result is known: stated final score, concession, projected>"},
 "decisive":["<the 2-4 decisions players said mattered most>"]}
Side A is the first army introduced. 30 to 150 events, in game order: one event per unit action the speakers describe (moves onto or off objectives, shooting, charges, fights, abilities, stratagems, reserve arrivals and scoring), covering every unit destroyed, every reserve arrival, objective swings and key stratagems. Use the game’s own phases (40K Command and Fight, AoS Hero and Combat). Include an optional turn field only if the active turn is identified. Keep each event in the round and phase it happened, so the record can be stepped through move by move. "verified" is true only when the final score is stated after the game ends. "vp_basis" says what round_vp holds: "round" when the speakers give the points earned in that round, "running" when they read out the total so far; null when that isn't clear. Never convert one into the other. Scores are whole numbers. Copy "ts" exactly as the transcript shows it.

Optional map evidence: add a top-level "spatial" object only when the transcript supports it. It has version:1 and may have width, height, evidence, units, objectives, terrain and zones. Use these row shapes; omit unsupported fields or use null for unknown positions/regions:
units: [{"id":"A1","side":"A","name":"<unit>","pos":null,"region":null,"evidence":"<short exact transcript quote>","status":"active|reserve"}]
objectives: [{"id":"O1","name":"<objective>","pos":null,"region":null,"evidence":"<short exact transcript quote>","owner":"A|B|neutral|unknown"}]
terrain: [{"x":0,"y":0,"w":0,"h":0,"name":"<terrain>","evidence":"<short exact transcript quote>"}]
zones: [{"side":"A","points":[[0,0]],"evidence":"<short exact transcript quote>"}]
The zeros above describe numeric field types, never default coordinates. Omit terrain or zones unless their complete geometry is explicitly given. A polygon needs at least three points. width and height are positive numbers in inches, only when stated; never supply a usual board size. Coordinates are [x,y] in inches from an explicitly established upper-left origin, x increasing right and y down. Without that coordinate frame, leave pos null and omit to, path, terrain and zones. A move distance, charge roll or distance from an objective is not a position. Never invent a board layout, terrain, path, unit location or deployment orientation.

Give separate squads stable unique IDs (A1, A2, B1, etc.), including squads with identical names; a model count is not a count of squads. Match an event to an ID only when the transcript identifies that squad unambiguously. Keep unresolved IDs absent, never select an arbitrary duplicate. Initial spatial.units contains deployment facts only: do not backfill it with later positions, arrivals or casualties. Initial objective ownership also describes deployment only. Later observations belong only to the event when they happened.

An event may add "spatial":{"unitId":"A1","targetId":"B1","to":[0,0],"region":"centre","evidence":"<short exact transcript quote>","status":"active|reserve|destroyed|unknown","targetStatus":"active|reserve|destroyed|unknown","objectiveId":"O1","owner":"A|B|neutral|unknown","path":[[0,0],[0,0]]}. Include only fields supported by that event. status applies to the acting unit; targetStatus applies to the identified target; owner applies to objectiveId. Use positionEvidence, statusEvidence, targetStatusEvidence and controlEvidence separately when different quotations support these facts. If a later comment describes a past state, do not backfill it at the earlier action. Give a short exact evidence quote for EVERY spatial claim, including initial positions, regions, status, ownership and geometry. Quotes must omit player names and personal details. Never treat intended moves, forecasts or conditional statements as completed actions. A hit, wound or lost model does not mean the whole unit was destroyed.

Allowed regions are "a-deployment", "left", "centre", "right", "b-deployment", or null. Use one only when explicitly stated and the viewpoint is unambiguous. Map own/enemy deployment to the correct army only if identified. Ambiguous left/right, "over here", "toward centre", or a target's location cannot establish the acting unit's destination. Most transcripts should produce an unscaled schematic with unknown positions. Preserve missing information rather than manufacture a complete map.

${title ? "Title hint: " + title + "\n" : ""}${part ? part + "\n" : ""}TRANSCRIPT:
${text}`;
}
const planImports = (files, existing) => window.WHGameImport.plan(files, existing), heldOut = (...parts) => !!window.WHGameImport?.heldOutIn(...parts);
const HELD_TEXT = "That game is kept private for the blind evaluation, so it is not imported here.";
const NOT_TRANSCRIPT = "This is a VTT simulation, not a transcript. Use \"Import a VTT replay or restore a backup\" above.";
// One record from a transcript of any length. One that is too long for a request is read in overlapping parts and joined (game_join.js).
async function readRecord(sample, text, title, cap, say = () => {}) {
  const words = WHCaptions.toText(text), ask = (t, brief = "") => sample.json(extractPrompt(t, title, brief), {modelTier: "complex", cache: false});
  const size = t => new TextEncoder().encode(t).length;
  if (size(extractPrompt(words, title)) <= cap) return ask(words);
  const room = cap - size(extractPrompt("", title)) - 12000; // space for the squad list later parts are given
  if (room < 8000) throw {message: "this view allows too little text for one request"};
  return WHGameJoin.run(await sha256(text) + "|" + title, words, room, ask, (n, of) => say(`Reading part ${n} of ${of}…`));
}
let extractStop = false;
// One extraction: returns {status: "new" or "unchanged", text}. Shared by the single and multi-file paths.
async function extractOne(sample, db, text, title, source, selected, {cap = 262144, url = "", say} = {}) {
  const link = window.WHGameImport?.videoUrl(url) || window.WHGameImport?.statedUrl(text) || selected?.source_url || null;
  if (heldOut(text, title, source, url, link, selected)) throw {message: HELD_TEXT, held: true}; // before anything is sent
  const g = await readRecord(sample, text, title, cap, say);
  if (!g || !g.armies) throw {message: "the record came back in the wrong shape"};
  if (heldOut(g)) throw {message: HELD_TEXT, held: true};
  delete g.source_url; if (link) g.source_url = link;
  const odd = WHGameStepper.roundScores(g).reduce((n, r) => n + (r.invalid?.length || 0), 0) + ["a", "b"].filter(k => g.final?.[k] != null && WHGameStepper.vpValue(g.final[k]) === null).length;
  g.extracted = new Date().toISOString(); g.source = source; g.source_hash = await sha256(text);
  const previous = selected || replayRecords().find(x => x.source_hash === g.source_hash && x.game === g.game);
  const record = WHGameRecord.revision(g, previous), id = record.id;
  WHGameRecord.validate(record);
  const same = replayRecords().find(x => WHGameRecord.identity(x).revisionId === record.revisionId);
  if (same) return {status: "unchanged", text: "This extraction already exists. The saved replay is unchanged."};
  let msg;
  if (db) { await db.doc("games/" + id).set(record); msg = `Saved ${previous ? "a new revision of " : ""}"${g.title}" with ${(g.events || []).length} events.`; }
  else { msg = mapReviews.remember(record); renderGames(); }
  if (odd) msg += ` ${odd} score${odd === 1 ? " is" : "s are"} not a whole number of points, so ${odd === 1 ? "it shows" : "they show"} as missing.`;
  if (previous) {
    try { msg += " " + await mapReviews.carry(previous, record); }
    catch { msg += " The original corrections are preserved. Check the new map separately."; }
  }
  return {status: "new", text: msg};
}
// Many files: say what will happen to each, let the player settle the unclear ones, then import and count every file once.
function runMany(sample, db, files, cap, btn, out) {
  const rows = planImports(files, replayRecords()), I = window.WHGameImport;
  out.innerHTML = `<b>Check the files before importing</b><ul class="src gx-files">${rows.map((x, n) => `<li>${x.skip && !x.ask ? `<span>${esc(x.name)} · ${x.unchanged ? "unchanged" : "skipped"}: ${esc(x.skip)}</span>` :
      `<label class="pip-out"><input type="checkbox" data-gx-pick="${n}"${x.skip ? "" : " checked"}> <span>${esc(x.name)}${x.skip ? " · unticked: " + esc(x.skip) : ""}</span></label>`}</li>`).join("")}</ul>
    <button type="button" class="go sm" data-gx-start>Import</button> <span class="src">Each takes a minute or two.</span>`;
  const start = out.querySelector("[data-gx-start]"), picks = [...out.querySelectorAll("[data-gx-pick]")];
  const label = () => { const n = picks.filter(p => p.checked).length; start.textContent = `Import ${n} file${n === 1 ? "" : "s"}`; start.disabled = !n; };
  out.onchange = label; label();
  start.onclick = () => {
    for (const x of rows) { x.outcome = x.unchanged ? "unchanged" : "skipped"; x.note = x.skip; }
    const todo = picks.filter(p => p.checked).map(p => rows[p.dataset.gxPick]);
    for (const p of picks) if (!p.checked) rows[p.dataset.gxPick].note ||= "you left it out";
    importRows(todo);
  };
  async function importRows(todo) {
    btn.disabled = true; extractStop = false;
    for (const x of todo) { x.outcome = null; x.note = "waiting"; }
    const draw = done => {
      out.innerHTML = `<span data-gx-summary role="status">${done ? I.summary(rows) + "." : `Importing ${todo.length} file${todo.length === 1 ? "" : "s"}.`}</span> ${done ? "" : `<button type="button" class="lnk" id="gx-stop">${extractStop ? "Stopping after this file…" : "Stop after this file"}</button>`}
        <ul class="src gx-files">${rows.map(x => `<li data-gx-outcome="${x.outcome || ""}">${esc(x.name)} · ${x.outcome ? x.outcome + (x.note ? ": " + esc(x.note) : "") : esc(x.note)}</li>`).join("")}</ul>`;
      if (!done) $("#gx-stop").onclick = () => { extractStop = true; draw(false); };
    };
    draw(false);
    const end = (x, outcome, note) => { x.outcome = outcome; x.note = note; draw(false); };
    for (const x of todo) {
      if (extractStop) { end(x, "skipped", "stopped before this file"); continue; }
      x.note = "reading…"; draw(false);
      try {
        const text = await x.file.text();
        if (heldOut(text)) { end(x, "skipped", "kept private for the blind evaluation"); continue; }
        if (WHCaptions.kind(text) === "simulation") { end(x, "skipped", NOT_TRANSCRIPT); continue; }
        const hash = await sha256(text);
        if (replayRecords().some(g => g.source_hash === hash)) { end(x, "unchanged", "this transcript is already imported"); continue; }
        const done = await extractOne(sample, db, text, "", "file: " + x.name, null, {cap, say: t => { x.note = t; draw(false); }});
        end(x, done.status, done.text);
      } catch (e) { end(x, "failed", String(e.code || e.message || "unknown")); }
    }
    draw(true); btn.disabled = false; $("#gx-file").value = "";
    const failed = rows.filter(x => x.outcome === "failed");
    if (failed.length) {
      const again = document.createElement("button");
      again.type = "button"; again.className = "go sm"; again.dataset.gxRetry = "";
      again.textContent = `Retry ${failed.length} failed file${failed.length === 1 ? "" : "s"}`;
      again.onclick = () => importRows(failed);
      out.append(again);
    }
  }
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
  const url = selected ? "" : ($("#gx-url")?.value || "").trim(), title = selected ? selected.title : $("#gx-title").value.trim();
  if (heldOut(f?.name, title, url, text, selected)) { out.textContent = HELD_TEXT; return; }
  if (WHCaptions.kind(text) === "simulation") { out.textContent = NOT_TRANSCRIPT; return; }
  if (url && !window.WHGameImport.videoUrl(url)) { out.textContent = "That isn't a YouTube video link. Correct it, or leave it empty: the link is optional."; $("#gx-url").focus(); return; }
  if (text.length < 500) { out.textContent = "Paste or upload a full transcript first."; return; }
  if (selected && await sha256(text) !== selected.source_hash) {
    out.textContent = "That source does not match this replay. Choose the exact original transcript."; return;
  }
  btn.disabled = true; out.textContent = "Reading the transcript and extracting the game record. This takes a minute or two…";
  try {
    out.textContent = (await extractOne(sample, db, text, title, f ? "file: " + f.name : "pasted transcript", selected, {cap, url, say: t => { out.textContent = t; }})).text;
    $("#gx-text").value = ""; $("#gx-file").value = ""; if ($("#gx-url")) $("#gx-url").value = "";
  } catch (e) {
    out.textContent = e.failed ? e.message + " Nothing was saved. " : e.held ? HELD_TEXT : "Extraction failed (" + (e.code || e.message || "unknown") + ").";
    if (e.failed) {
      const again = document.createElement("button");
      again.type = "button"; again.className = "go sm"; again.dataset.gxPart = "";
      again.textContent = `Retry part ${e.failed.join(" and ")}`;
      again.onclick = () => runExtract(options);
      out.append(again);
    }
  }
  finally { btn.disabled = false; }
}
const mapReviews = window.WHGameReviews?.create();
let activeReplay = null;
function replayRecords() {
  const kept = g => !window.WHGameImport?.heldOutIn?.(g); // held-out games stay out of replays, coaching and grading; the archive still lists what was saved earlier
  if (!mapReviews) return GAMES.filter(kept);
  const byRevision = new Map();
  for (const g of [...GAMES,...mapReviews.records()]) {
    if (!kept(g)) continue;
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
// study: open the replay at the move after the decision, with nothing to answer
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
  if (!replayTools(source,!study,() => window.retryTableLesson(game,attemptId,study))) return "Opening the replay…";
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
      if (!replayTools(source,true,open)) return true; // opens by itself once the viewer is here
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
  for (const g of games) for (const pin of WHRecord.replayBookmarks?.(WHGameRecord.identity(g).revisionId) || []) check({...WHGameRecord.identity(g), ...pin});
  return missing;
}
// Where each replay was left, by revision, on this device. The page shows the move number only.
const PLACE_KEY = "wh-replay-progress-v1";
function replayPlaces() { try { const v = JSON.parse(localStorage.getItem(PLACE_KEY)); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch (e) { return {}; } }
function savePlace(revisionId, place) {
  const all = Object.entries({...replayPlaces(), [revisionId]: {...place, at: Date.now()}}).sort((a, b) => (b[1]?.at || 0) - (a[1]?.at || 0)).slice(0, 200);
  try { localStorage.setItem(PLACE_KEY, JSON.stringify(Object.fromEntries(all))); } catch (e) { /* this visit only */ }
}
// The step to resume at, or why it can't be reached any more. Never says how the game went.
function resumeAt(g, list) {
  const p = replayPlaces()[WHGameRecord.identity(g).revisionId];
  if (!p || typeof p.eventId !== "string") return null;
  const step = list.findIndex(s => s.eventId === p.eventId);
  if (step < 1 || !mapReviews.has(WHGameRecord.identity(g), p.mapRevision)) return {missing: true};
  return {step, mapRevision: p.mapRevision, done: step === list.length - 1};
}
// Opening a replay needs its viewer, and studying a transcript needs the video tools. True when both are here;
// otherwise they load and `again` runs afterwards.
const replayTools = (g, practice, again) => typeof WHReplayTools === "undefined" ||
  WHReplayTools.need(practice || g?.simulation ? ["viewer"] : ["viewer", "frames"], again);
const REPLAY_FILTER = {game: "", army: "", mission: "", source: ""};
const replayMissions = g => [...new Set([g.missions?.A, g.missions?.B].filter(Boolean))].join(" / ");
// A game shows when any of its revisions fits, with the newest one that fits in front (burndown 119).
function filterReplays(el, facts, fill) {
  let shown = 0;
  const fits = n => !Object.entries(REPLAY_FILTER).some(([k, v]) => v && ![].concat(facts[n][k]).includes(v));
  for (const card of el.querySelectorAll("[data-replay-card]")) {
    const all = card.dataset.replayGroup.split(",").map(Number), hit = all.find(fits);
    card.hidden = hit === undefined;
    if (card.hidden) continue;
    shown++;
    if (String(hit) !== card.dataset.replayCard) { card.dataset.replayCard = String(hit); fill(card, hit, all); }
  }
  const none = el.querySelector("[data-replay-none]");
  if (none) none.hidden = shown > 0;
}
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
  const facts = games.map(g => ({game: g.game === "aos" ? "Age of Sigmar" : "40K", army: [g.armies?.A?.faction || "A", g.armies?.B?.faction || "B"],
    mission: replayMissions(g) || "Not stated", source: g.simulation ? "VTT simulation" : "Transcript"}));
  // Revisions of one game sit together, newest first; a game's place in the list is that of its newest revision.
  const groups = new Map();
  games.forEach((g,n) => { const id = WHGameRecord.identity(g).gameId; groups.set(id,[...(groups.get(id) || []),n]); });
  const picker = (key,label) => {
    const all = [...new Set(facts.flatMap(f => f[key]))].sort((a,b) => a.localeCompare(b));
    if (REPLAY_FILTER[key] && !all.includes(REPLAY_FILTER[key])) REPLAY_FILTER[key] = "";
    return `<label>${label}<select data-replay-filter="${key}"><option value="">All</option>${all.map(v => `<option${v === REPLAY_FILTER[key] ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>`;
  };
  const place = (g,n) => {
    const r = resumeAt(g,steps[n]);
    if (!r) return "";
    if (r.missing) return `<p class="src" data-resume-missing>The place you left off belongs to a map or move that isn't here any more. Study on the map starts again from deployment.</p>`;
    return r.done ? '<p class="src">You reached the end of this one.</p>' : `<button type="button" class="go sm" data-resume data-study-game="${n}">Resume at move ${r.step+1}</button>`;
  };
  const when = g => /^\d{4}-\d\d-\d\d$/.test(g.date || "") ? "played " + g.date : g.extracted ? "imported " + String(g.extracted).slice(0,10) : "date not stated";
  const card = (g,n) =>
    `<b>${esc(g.armies?.A?.faction || "A")} vs ${esc(g.armies?.B?.faction || "B")}</b>
      <p class="src">${[facts[n].game,facts[n].source,replayMissions(g),g.layout,when(g),"version " + WHGameRecord.identity(g).revisionId.replace(/^rev-/,"").replace(/-/g,"").slice(0,8)].filter(Boolean).map(esc).join(" · ")}</p>
      <div class="coach-bar">${place(g,n)}<button type="button" class="${/data-resume /.test(place(g,n)) ? "lnk" : "go sm"}" data-study-game="${n}">Study on the map</button>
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
        }).join("")}</details>` : ""}`;
  const versions = (n,all) => { const rest = all.filter(m => m !== n);
    return `${n === all[0] ? "" : '<p class="src" data-older-match>An earlier version of this game matches your filters. The newest one doesn\'t.</p>'}${card(games[n],n)}
      ${rest.length ? `<details><summary>${n === all[0] ? "Earlier" : "Other"} versions of this game (${rest.length})</summary>${rest.map(m => `<div class="replay-older">${card(games[m],m)}</div>`).join("")}</details>` : ""}`; };
  const fill = (box,n,all) => { box.innerHTML = versions(n,all); };
  el.innerHTML = games.length ? '<h3>Battlefield replays</h3>' +
    (groups.size > 1 ? `<div class="replay-filters">${picker("game","System")}${picker("army","Army")}${picker("mission","Mission")}${picker("source","Source")}</div><p class="empty" data-replay-none hidden>No replay matches these filters.</p>` : "") +
    [...groups.values()].map(all => `<div class="card" data-replay-card="${all[0]}" data-replay-group="${all.join(",")}">${versions(all[0],all)}</div>`).join("") : "";
  if (groups.size < 2) for (const k of Object.keys(REPLAY_FILTER)) REPLAY_FILTER[k] = "";
  filterReplays(el, facts, fill);
  el.onchange = e => {
    const key = e.target.dataset?.replayFilter;
    if (key) { REPLAY_FILTER[key] = e.target.value; filterReplays(el, facts, fill); }
  };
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
    const opener = e.target.closest("[data-guide-game],[data-study-game],[data-try-game]");
    if (opener && !opener.hasAttribute("data-detour-remove")) {
      const d = opener.dataset, g = games[d.guideGame ?? d.studyGame ?? d.tryGame];
      if (!replayTools(g,d.studyGame === undefined,() => el.onclick({target:e.target}))) return;
    }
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
      const r = resumeAt(games[n],steps[n]);
      if (r && !r.missing && openReplay(games[n],false,undefined,r.mapRevision)) activeReplay.go(r.step);
      else openReplay(games[n]);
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
  if (!replayTools(g,practice,() => openReplay(g,practice,target,mapRevision,branch,guide,guideSide,guideSkill))) return;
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
      <label>Original transcript<input type="file" data-enrich-source accept=".md,.txt,.srt,.vtt,text/plain,text/markdown,text/vtt"></label>
      <button type="button" class="lnk" data-enrich>Check source and extract</button></details>
    <details class="card" data-quote-check><summary>Check the map's quotes against its transcript</summary>
      <p class="src">Choose the original transcript. Pip looks up each quote the map uses up to the move on screen. The transcript stays in this page while the replay is open and is not saved.</p>
      <label>Original transcript<input type="file" data-quote-source accept=".md,.txt,.srt,.vtt,text/plain,text/markdown,text/vtt"></label>
      <p class="src" role="status" data-quote-status></p><div data-quote-list></div></details>` : ""}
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
  // Quotes are looked up only as far as the move on screen, again each time the player steps.
  let quotes = null, quoteStep = 0;
  const quoteList = host.querySelector("[data-quote-list]"), quoteTimes = {}, quoteDraw = () => {
    if (quotes && quoteList) { const now = review.reviewed(); quoteList.innerHTML = WHQuoteCheck.html(quotes,now,WHGameStepper.steps(now),quoteStep,quoteTimes); }
  };
  if (quoteList) {
    host.querySelector("[data-quote-source]").onchange = async e => {
      const file = e.target.files[0], say = host.querySelector("[data-quote-status]");
      quotes = null; quoteList.replaceChildren();
      if (!file) return;
      const text = await file.text();
      if (await sha256(text) !== g.source_hash) { say.textContent = "That file is not the transcript this replay was made from."; return; }
      quotes = WHQuoteCheck.load(text); say.textContent = "Checked up to the move on screen."; quoteDraw();
    };
    quoteList.onchange = e => {
      const key = e.target.dataset.quoteTime; if (key === undefined) return;
      const t = WHCaptions.seconds(e.target.value);
      if (t === null) { host.querySelector("[data-quote-status]").textContent = "Write the time as 12:05 or 1:12:05."; return; }
      quoteTimes[key] = t; quoteDraw();
    };
  }
  activeReplay = WHGameStepper.render(host.querySelector("[data-replay-stage]"),g,{
    shown:n => { if (n !== quoteStep) { quoteStep = n; quoteDraw(); } },
    practice,target,review,branch,guide,guideSide,guideSkill,
    earlier: g.parentRevision ? replayRecords().find(x => WHGameRecord.identity(x).revisionId === g.parentRevision) : null,
    progress:p => savePlace(WHGameRecord.identity(g).revisionId,p),
    study:function study(step,pin) { if (replayTools(g,false,() => study(step,pin)) && openReplay(g,false,undefined,pin)) activeReplay.go(step); },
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
    const text = await file.text();
    if (["srt","webvtt"].includes(WHCaptions.kind(text))) throw new Error("This is a caption file, not a VTT simulation. Add it under Transcript import instead.");
    const data = JSON.parse(text);
    if (heldOut(file.name,data?.record,data)) throw new Error(HELD_TEXT);
    if (data?.format === "coach-replay") {
      const game = WHGameRecord.revision(WHGameInterchange.convert(text));
      WHGameRecord.validate(game);
      const existing = replayRecords().find(g => WHGameRecord.identity(g).revisionId === game.revisionId);
      out.textContent = existing ? "This VTT simulation is already available." : "Imported VTT simulation. " + mapReviews.remember(game);
    } else {
      const {record,message} = await mapReviews.restore(text), ref = WHGameRecord.identity(record), list = WHGameStepper.steps(record);
      const pins = window.WHRecord?.replayBookmarks?.(ref.revisionId) || [];
      const lost = pins.filter(p => !mapReviews.has(ref,p.mapRevision) || actionAtPin(list,p) < 1).length;
      out.textContent = "Restored. " + message + (pins.length ? lost ? ` ${lost} of ${pins.length} bookmarks need a map this backup doesn't hold. Export the replay again from the device where they were made.` :
        ` All ${pins.length} bookmark${pins.length === 1 ? " opens" : "s open"} on the right map.` : "");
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
      ${(g.round_vp || []).length ? `<p class="src">${({round: "Points from each round", running: "Running score after each round"})[WHGameStepper.scoreBasis(g)] || "Scores as recorded; the record doesn't say whether they are per round or running totals"}</p><div class="scroll"><table><thead><tr><th>Round</th><th class="num">${esc(A.faction || "A")}</th><th class="num">${esc(B.faction || "B")}</th></tr></thead><tbody>${WHGameStepper.roundScores(g).map(r => `<tr><td>${esc(r.round)}</td><td class="num">${esc(r.a ?? "—")}</td><td class="num">${esc(r.b ?? "—")}${r.conflict ? ' <span class="miss">two different scores recorded; check it</span>' : ""}${r.invalid ? ' <span class="miss">a value here is not a score; check it</span>' : ""}</td></tr>`).join("")}</tbody></table></div>` : ""}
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
// Edits to grades that the database hasn't confirmed (#135). Totals only ever come from GRADES, what is really stored.
const PENDING_GRADES = {};
function withGrade(cur, change, at = new Date().toISOString()) {
  const next = {...cur, ...change.extra, items: {...(cur?.items || {})}, updated: at};
  for (const k of Object.keys(next)) if (next[k] === null) delete next[k];
  for (const [k, v] of Object.entries(change.items)) { if (!v.outcome) delete next.items[k]; else next.items[k] = {...v, at}; }
  return next;
}
const shownGrade = fid => PENDING_GRADES[fid] ? withGrade(GRADES[fid], PENDING_GRADES[fid]) : GRADES[fid];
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
  const FL = WHForecastLedger, recorded = replayRecords();
  // only records of this pairing in this system can grade a forecast
  const gopts = f => { const c = FL.candidates(f, recorded); return `<option value="">${c.length ? "Choose a game record…" : "No record of this pairing yet"}</option>` + c.map(({g, map}) => { const ref = WHGameRecord.identity(g); return `<option value="${esc(ref.revisionId)}" data-map="${map}">${esc(FL.gameLabel(g, ref) + (map === "reversed" ? " · sides reversed" : ""))}</option>`; }).join(""); };
  const outcomeOpts = (f, G) => [["", "not recorded"], ["A", (f.setup?.fa || "Army A") + " (A) won"], ["draw", "draw"], ["B", (f.setup?.fb || "Army B") + " (B) won"]].map(([v, t]) => `<option value="${v}"${(G?.outcome?.result || "") === v ? " selected" : ""}>${esc(t)}</option>`).join("");
  // Two calls on one game count once. Without a shared game record only the player can say that they are the same game.
  const pairKey = f => [f.game || "40k", ...[f.setup?.fa, f.setup?.fb].sort()].join("|");
  const sameBattle = (f, G) => { if (G?.record) return ""; const o = FORECASTS.filter(x => x.id !== f.id && pairKey(x) === pairKey(f)); if (!o.length || !G?.outcome) return "";
    return `<label>Same game as another forecast?<select data-battle="${esc(f.id)}"><option value="">No, a game of its own</option>${o.map(x => { const k = GRADES[x.id]?.record?.gameId || GRADES[x.id]?.battle || x.id; return `<option value="${esc(k)}"${G.battle === k ? " selected" : ""}>Same game as ${esc(x.id)}</option>`; }).join("")}</select></label>`; };
  const TIMING = {before: "Made before play", after: "Made during or after the game", unknown: "Not known whether it was made before play"};
  const localTime = iso => { const d = new Date(iso); return isNaN(d) ? "" : new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); };
  const timingRow = (f, G) => `<details class="src" data-timing="${esc(f.id)}"><summary>${TIMING[FL.timing(f, G)]}</summary><div class="coach-bar"><label>The game started<input type="datetime-local" data-start="${esc(f.id)}" value="${G?.timing?.start ? localTime(G.timing.start) : ""}"></label>
      <label>When this was locked<select data-seen="${esc(f.id)}">${[["", "not said"], ["no", "I knew nothing of the game"], ["yes", "I had seen some of it, or the result"]].map(([v, t]) => `<option value="${v}"${(G?.timing?.seen || "") === v ? " selected" : ""}>${t}</option>`).join("")}</select></label></div></details>`;
  const pendingNote = f => { const p = PENDING_GRADES[f.id]; return !p ? "" : p.error ? `<p class="miss" role="alert" data-pending="${esc(f.id)}">Not saved (${esc(p.error)}). The totals above still use what was saved before. <button type="button" class="lnk" data-retry-grade="${esc(f.id)}">Save again</button> <button type="button" class="lnk" data-drop-grade="${esc(f.id)}">Drop this change</button></p>` : `<p class="src" data-pending="${esc(f.id)}">Saving…</p>`; };
  const badTriple = f => { const c = FL.check(GRADES[f.id]?.correction || f.forecast); return c.error ? `<div data-fix="${esc(f.id)}"><p class="miss">${esc(c.error)} It isn't scored until that is put right. <button type="button" class="lnk" data-fix-open="${esc(f.id)}">Put it right</button></p></div>` : c.note ? `<p class="src">${esc(c.note)}</p>` : ""; };
  const gradedBy = f => { const r = GRADES[f.id]?.record; if (!r) return ""; const now = recorded.filter(g => WHGameRecord.identity(g).gameId === r.gameId), here = now.some(g => WHGameRecord.identity(g).revisionId === r.revisionId);
    return `<p class="src" data-graded-by>Graded against ${esc(r.label || r.revisionId)}${r.reversed ? " · sides reversed" : ""}.${now.length > (here ? 1 : 0) ? " Another revision of this game exists; these grades still belong to the one named here." : here ? "" : " That record is no longer in Games."}</p>`; };
  $("#flist").innerHTML = FORECASTS.length ? FORECASTS.map(f => {
    const s = f.setup || {}, fc = {...f.forecast, ...(GRADES[f.id]?.correction || {})}, G = shownGrade(f.id), good = !FL.check(fc).error;
    return `<div class="card fc" data-f="${esc(f.id)}"><div class="fch"><div><h3>${esc(s.fa || "?")} vs ${esc(s.fb || "?")}</h3>
      <p class="src">${esc(f.id)} · locked ${esc((f.locked || "").slice(0, 16).replace("T", " "))}${f.hash ? " · SHA-256 " + esc(f.hash.slice(0, 12)) : ""} · ${esc(f.source || "")}${fc.p_a != null && good ? ` · ${esc(fc.source || "forecast")}: ${esc(s.fa)} ${pct(fc.p_a)}, ${esc(s.fb)} ${pct(fc.p_b)}` : ""}${f.forecast_data && f.forecast_data.p_a != null && fc.source !== "data model" ? ` · data: ${esc(s.fa)} ${pct(f.forecast_data.p_a)}` : ""}</p></div>
      <div class="fca">${(s.fa && s.fb && (f.analysis || f.moves?.length || f.ranked_moves?.length || f.predictions?.length)) ? `<button type="button" class="lnk" data-open="${esc(f.id)}">Step through</button>` : ""}${typeof WHSavedItems !== "undefined" && WHSavedItems.canRemove("forecasts", f.id) ? WHSavedItems.button("forecasts", f.id, f.id) : ""}
      <select data-g="${esc(f.id)}" aria-label="Game record to grade against">${gopts(f)}</select><select data-gm="${esc(f.id)}" aria-label="Which side of the record is Army A" hidden><option value="">Mirror match: which side is Army A?</option><option value="same">Army A is the record's side A</option><option value="reversed">Army A is the record's side B</option></select><button type="button" class="go sm" data-grade="${esc(f.id)}">Grade with Claude</button></div></div>
      ${f.note ? `<p class="note">${esc(f.note)}</p>` : ""}
      <label style="margin-top:10px">Result of the game<select data-outcome="${esc(f.id)}">${outcomeOpts(f, G)}</select></label>${G?.outcome?.by ? `<span class="src">set by ${esc(G.outcome.by)}</span>` : ""}${pendingNote(f)}${badTriple(f)}${timingRow(f, G)}${sameBattle(f, G)}${gradedBy(f)}
      <div class="scroll"><table><thead><tr><th>ID</th><th>Prediction</th><th class="num">Prob.</th><th>Outcome</th><th>Evidence</th></tr></thead><tbody>
      ${(f.predictions || []).map(p => { const g = G?.items?.[p.id] || {};
        return `<tr><td>${esc(p.id)}</td><td>${esc(p.statement)}${p.calc_note ? `<div class="src">${esc(p.calc_note)}</div>` : ""}</td>
        <td class="num">${p.probability != null ? pct(p.probability) : "—"}<div class="src">${esc(p.prob_source || "")}</div></td>
        <td><select data-o="${esc(f.id)}|${esc(p.id)}">${["", "hit", "miss", "untestable"].map(o => `<option value="${o}"${(g.outcome || "") === o ? " selected" : ""}>${o === "" ? "not graded" : o === "hit" ? "right" : o === "miss" ? "wrong" : "untestable"}</option>`).join("")}</select><div class="src">${esc(g.by || "")}</div></td>
        <td class="ev2">${esc(g.evidence || "")}</td></tr>`; }).join("")}</tbody></table></div><p class="src" data-gs="${esc(f.id)}"></p></div>`;
  }).join("") : `<p class="empty">No locked forecasts yet. Run an analysis on the Matchup tab and press "Lock forecast for grading".</p>`;
  document.querySelectorAll("[data-o]").forEach(sel => sel.addEventListener("change", () => { const [fid, pid] = sel.dataset.o.split("|"); saveGrade(fid, {[pid]: {outcome: sel.value || null, by: "you", evidence: shownGrade(fid)?.items?.[pid]?.evidence || ""}}); }));
  const on = (sel, type, f) => document.querySelectorAll(sel).forEach(x => x.addEventListener(type, () => f(x)));
  on("[data-retry-grade]", "click", b => flushGrade(b.dataset.retryGrade));
  on("[data-drop-grade]", "click", b => { delete PENDING_GRADES[b.dataset.dropGrade]; renderLedger(); });
  on("[data-battle]", "change", x => saveGrade(x.dataset.battle, {}, {battle: x.value || null}));
  on("[data-start],[data-seen]", "change", x => { const id = x.dataset.start || x.dataset.seen, t = {...shownGrade(id)?.timing}, d = x.dataset.start && x.value ? new Date(x.value) : null;
    if (x.dataset.start) t.start = d && !isNaN(d) ? d.toISOString() : null; else t.seen = x.value || null;
    saveGrade(id, {}, {timing: t.start || t.seen ? t : null}); });
  on("[data-fix-open]", "click", b => { const id = b.dataset.fixOpen, f = FORECASTS.find(x => x.id === id), G = GRADES[id];
    tripleForm(document.querySelector(`[data-fix="${id}"]`), G?.correction || f.forecast, f.setup || {}, (G?.outcome ? "The result is already recorded, so this will count as made after the game. " : "") + "The locked numbers stay in the file; these are kept beside them.",
      v => saveGrade(id, {}, {correction: {...v, at: new Date().toISOString()}})); });
  document.querySelectorAll("[data-outcome]").forEach(sel => sel.addEventListener("change", () => saveGrade(sel.dataset.outcome, {}, {outcome: sel.value ? {result: sel.value, by: "you", at: new Date().toISOString()} : null})));
  document.querySelectorAll("[data-g]").forEach(sel => sel.addEventListener("change", () => { document.querySelector(`[data-gm="${sel.dataset.g}"]`).hidden = sel.selectedOptions[0]?.dataset.map !== "mirror"; }));
  document.querySelectorAll("[data-grade]").forEach(b => b.addEventListener("click", () => gradeWithClaude(b.dataset.grade)));
  document.querySelectorAll("[data-open]").forEach(b => b.addEventListener("click", () => openForecast(b.dataset.open)));
  if (typeof renderSimChecks === "function") renderSimChecks();
}
// Winner forecasts compared on the games whose outcome (A, draw or B) is recorded: forecast_ledger.js
function renderWinnerCompare() {
  const el = $("#lwin"); if (!el) return;
  const L = WHForecastLedger, {rows, old, invalid} = L.outcomes(FORECASTS, GRADES), every = rows.filter(r => r.pip && r.data), games = L.battles(every);
  const was = el.querySelector("[data-win-pick]")?.value || "", options = L.periods(games), sys = g => g === "aos" ? "Age of Sigmar" : "40K";
  const chosen = options.some(p => p.game + "|" + p.period === was) ? was : "", inPick = r => !chosen || (r.f.game || "40k") + "|" + L.period(r.f) === chosen;
  const both = games.filter(r => r.timing === "before" && inPick(r));
  const row = (label, key) => { const t = L.tally(both, key); return `<tr><td>${label}</td><td class="num">${t.n}</td><td class="num">${t.right} / ${t.picks}</td><td class="num">${t.none}</td><td class="num">${t.score.toFixed(2)}</td></tr>`; };
  const gap = c => c.diff === null ? "—" : Math.abs(c.diff) < .005 ? "level" : `${Math.abs(c.diff).toFixed(2)} ${c.diff < 0 ? "better" : "worse"}`;
  const when = p => p.period || "no rules date recorded";
  const left = old.length ? `<p class="src">${old.length} older grade${old.length === 1 ? "" : "s"} left out: ${old.length === 1 ? "it says" : "they say"} only whether the pick was right, which can't tell a draw from a loss. Set the game's result on the forecast to include ${old.length === 1 ? "it" : "them"}.</p>` : "";
  const picker = options.length > 1 || chosen ? `<label>Games from<select data-win-pick><option value="">every system and rules date</option>${options.map(p => { const v = p.game + "|" + p.period; return `<option value="${esc(v)}"${v === chosen ? " selected" : ""}>${sys(p.game)}, ${esc(when(p))}</option>`; }).join("")}</select></label>` : "";
  // Games forecast late, or at a time nobody recorded, are for learning. They say nothing about how well games are called in advance.
  const others = [["after", "Made during or after the game"], ["unknown", "Not known whether before play"]].map(([k, l]) => [l, L.compare(games.filter(r => r.timing === k && inPick(r)))]).filter(([, c]) => c.n);
  const split = L.periods(games.filter(r => r.timing === "before" && inPick(r)));
  const apart = others.length ? `<h4>Kept apart</h4><div class="scroll"><table data-win-other><thead><tr><th>Forecasts</th><th class="num">Games</th><th class="num">Data Brier</th><th class="num">Pip Brier</th></tr></thead><tbody>${others.map(([l, c]) => `<tr><td>${l}</td><td class="num">${c.n}</td><td class="num">${c.data.score.toFixed(2)}</td><td class="num">${c.pip.score.toFixed(2)}</td></tr>`).join("")}</tbody></table></div><p class="src">These are not evidence of calling a game in advance. Give a forecast its game's start time below to move it.</p>` : "";
  const trail = every.length > games.length ? `<details data-win-trail><summary>${every.length} forecasts on ${games.length} games</summary><ul class="plan">${games.filter(r => r.also.length).map(r => `<li>Counted: ${esc(r.f.id)}. Also made for this game: ${r.also.map(x => `${esc(x.f.id)} (Pip ${L.score(x.pip, x.outcome).toFixed(2)}, data ${L.score(x.data, x.outcome).toFixed(2)})`).join(", ")}.</li>`).join("")}</ul><p class="src">The last forecast locked before play stands for a game, or the first one if none was.</p></details>` : "";
  const broken = invalid.length ? `<p class="miss">${invalid.length} forecast${invalid.length === 1 ? " has" : "s have"} chances that don't work and ${invalid.length === 1 ? "is" : "are"} not scored. Put ${invalid.length === 1 ? "it" : "them"} right in the list below.</p>` : "";
  el.innerHTML = picker + (both.length ? `<table data-win-main><thead><tr><th>Made before play</th><th class="num">Games</th><th class="num">Right picks</th><th class="num">No pick</th><th class="num">Brier</th></tr></thead><tbody>
    ${row("Tournament data only", "data")}${row("Pip, adjusted for the lists", "pip")}</tbody></table>
    <p class="src">The pick is the likeliest of win, draw and loss; an even split at the top picks nobody and is left out of that count. This Brier score covers all three: 0 is perfect, 0.67 is a third each, 2 is certain and wrong. ${both.length < 30 ? "Fewer than 30 games, so the difference may be luck." : ""}</p>
    <div class="scroll"><table data-win-periods><thead><tr><th>Rules date</th><th class="num">Games</th><th>Pip against the data, per game</th></tr></thead><tbody>${split.map(p => `<tr><td>${sys(p.game)}, ${esc(when(p))}</td><td class="num">${p.n}</td><td>${gap(p)}${p.sparse ? ' <span class="src">few games</span>' : ""}</td></tr>`).join("")}</tbody></table></div>`
    : `<p class="empty">${games.length ? "No game here is known to have been forecast before it was played." : 'No game with both forecasts has its result recorded yet. Set "Result of the game" on a locked forecast and it shows up here.'}</p>`) + apart + trail + broken + left;
  const sel = el.querySelector("[data-win-pick]"); if (sel) sel.onchange = () => { renderWinnerCompare(); $("#lwin [data-win-pick]")?.focus(); };
}
// extra: {outcome, record} fields kept beside the graded items
async function saveGrade(fid, items, extra = {}) {
  const p = PENDING_GRADES[fid] || {items: {}, extra: {}, n: 0};
  PENDING_GRADES[fid] = {items: {...p.items, ...items}, extra: {...p.extra, ...extra, forecast: fid}, n: p.n + 1, busy: p.busy, error: ""};
  return flushGrade(fid);
}
// Write what is waiting for one forecast. The stored grade changes only when the write is confirmed; a failure keeps the edit for another try.
async function flushGrade(fid) {
  const p = PENDING_GRADES[fid]; if (!p) return true;
  if (p.busy) { renderLedger(); return p.busy.then(() => PENDING_GRADES[fid] && !PENDING_GRADES[fid].error ? flushGrade(fid) : !PENDING_GRADES[fid]); }
  p.error = "";
  const write = (async () => {
    const db = await DBP; if (!db) throw {message: "sign in to claude.ai to save grades"};
    const next = withGrade(GRADES[fid], p); await db.doc("grades/" + fid).set(next); return next;
  })();
  const settled = write.then(next => {
    GRADES[fid] = next; const now = PENDING_GRADES[fid];
    if (now && now.n === p.n) delete PENDING_GRADES[fid]; else if (now) now.busy = null;
    return true;
  }, e => { const now = PENDING_GRADES[fid]; if (now) { now.busy = null; now.error = String(e?.code || e?.message || "unknown error"); } return false; });
  p.busy = settled; renderLedger();
  const ok = await settled; renderLedger();
  return ok;
}
async function gradeWithClaude(fid) {
  const f = FORECASTS.find(x => x.id === fid), gid = document.querySelector(`[data-g="${fid}"]`).value;
  const g = gid && replayRecords().find(x => WHGameRecord.identity(x).revisionId === gid), map = g && WHForecastLedger.mapping(f, g);
  const msg = document.querySelector(`[data-gs="${fid}"]`);
  if (!g) { msg.textContent = "Choose the game record to grade against first (extract it on the Games tab)."; return; }
  if (!map) { msg.textContent = "That record is a different system or pairing, so it can't grade this forecast."; return; }
  const side = map === "mirror" ? document.querySelector(`[data-gm="${fid}"]`).value : map;
  if (!side) { msg.textContent = "Both armies are " + (f.setup?.fa || "the same") + ". Say which side of the record is Army A first."; return; }
  const reversed = side === "reversed", ref = WHGameRecord.identity(g), mark = {};
  gradeWithClaude.run = {...gradeWithClaude.run, [fid]: mark};
  const sample = await askFor(); if (!sample) { msg.textContent = "Claude isn't available in this view."; return; }
  msg.textContent = "Grading each prediction against the game record…";
  // the grader sees what happened, not where the record came from
  const rec = {...g}; for (const k of ["id", "title", "source"]) delete rec[k];
  const prompt = `Grade locked Warhammer predictions against a game record extracted from a battle report. Be strict: a prediction is "hit" only if the record shows every success condition; "miss" if the record shows a failure condition; "untestable" if the record lacks the evidence (missing events, unverified final score for a result prediction, or a stated untestable condition). Never infer events the record doesn't contain. Army A in the forecast is ${f.setup?.fa}, which is side ${reversed ? "B" : "A"} of the record. Army B in the forecast is ${f.setup?.fb}, which is side ${reversed ? "A" : "B"} of the record.

PREDICTIONS:
${JSON.stringify((f.predictions || []).map(p => ({id: p.id, statement: p.statement, success: p.success, failure: p.failure, deadline: p.deadline})))}

GAME RECORD:
${JSON.stringify(rec)}

Reply with only a JSON object: {"<prediction id>":{"outcome":"hit"|"miss"|"untestable","evidence":"<one sentence citing the record, with round and timestamp if present>"}}`;
  try {
    const room = (await sample.limits?.())?.inputBytes || 262144;
    if (new TextEncoder().encode(prompt).length > room) throw {message: "the whole record doesn't fit in one request; grade by hand"};
    const j = await sample.json(prompt, {modelTier: "complex", cache: false});
    const items = {};
    for (const p of f.predictions || []) { const r = j && j[p.id]; if (r && ["hit", "miss", "untestable"].includes(r.outcome) && gradeOf(fid, p.id)?.by !== "you") items[p.id] = {outcome: r.outcome, evidence: String(r.evidence || ""), by: "Claude vs " + (g.title || gid), revisionId: ref.revisionId}; }
    if (gradeWithClaude.run[fid] !== mark) return; // a newer run replaced this one
    if (document.querySelector(`[data-g="${fid}"]`)?.value !== gid) throw {message: "another record was chosen meanwhile; grade again"};
    const result = WHForecastLedger.resultFrom(g, reversed), keep = GRADES[fid]?.outcome?.by === "you";
    const stored = await saveGrade(fid, items, {record: {...ref, id: g.id || null, date: g.date || null, label: WHForecastLedger.gameLabel(g, ref), reversed},
      ...(result && !keep ? {outcome: {result, by: "the record's verified result", revisionId: ref.revisionId, at: new Date().toISOString()}} : {})});
    const now = document.querySelector(`[data-gs="${fid}"]`) || msg; // the list was drawn again while saving
    now.textContent = !stored ? "Graded, but not saved. Save again above." : `Graded ${Object.keys(items).length} predictions. Your own grades were kept; change any outcome with its menu.`;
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
    replayPanel.update(GAMES.filter(g => !heldOut(g)));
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
  $("#gx-file").addEventListener("change", () => { const f = $("#gx-file").files[0]; if (f && !$("#gx-title").value) $("#gx-title").value = f.name.replace(/\.(md|txt|srt|vtt)$/i, "").replace(/[_-]+/g, " "); });
  renderGames(); renderLedger(); initData();
  // Someone with saved replays will probably open one: fetch the viewer once the page is quiet, but never the video tools.
  setTimeout(() => { if (typeof WHReplayTools !== "undefined" && mapReviews && replayRecords().length) WHReplayTools.ahead(); }, 6000);
}
