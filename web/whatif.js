/* What if: compare a list with an edited copy against the same opponent, using the page's own maths
 * (urReview / urListStats / urKeyMaths / urRosterFacts / boardFacts / urMissionNeeds). It changes nothing it measures:
 * the opponent, missions, layout and first turn stay as set. Tournament results showed list contents don't move win
 * odds (LIST_TEST), so this reports what a change does on the table, not a new win percentage.
 * Depends on index.html globals ($, esc, pct, state, MATCH, RS, matchUnits, alliesFor, rulesFor, GAME) and unitreview.js. */
"use strict";
const WI = {busy: false, last: null, impact: undefined};
// skill-adjusted real-results effect of one copy of a unit (tools/unit_impact.py; 40K only)
async function wiImpactLoad() { if (WI.impact === undefined) WI.impact = GAME === "40k" ? await fetch("unit_impact_40k.json").then(r => r.json()).catch(() => null) : null; return WI.impact; }
function wiImpactOf(f, name) {
  const I = WI.impact; if (!I || GAME !== "40k") return null;
  const k = x => String(x).toLowerCase().replace(/[’‘]/g, "'").replace(/[^a-z0-9']/g, "");
  const fac = I.factions[Object.keys(I.factions).find(x => k(x) === k(f))] || null;
  const pools = [fac, I.factions["Space Marines"]].filter(Boolean);
  for (const P of pools) { const hit = Object.keys(P).find(x => k(x) === k(name)); if (hit) return {...P[hit], name: hit}; }
  return null;
}

function wiActionCapable(e) {
  const k = (e.unit.keywords || []).map(x => String(x).toUpperCase());
  return !k.some(x => /^(CHARACTER|VEHICLE|MONSTER|AIRCRAFT|FORTIFICATION|FACTION TERRAIN|MANIFESTATION)$/.test(x));
}
// Use full attached targets here. The separate profile comparison below uses
// urKeyMaths and therefore cannot claim a whole-unit kill for a bodyguard.
function wiFormation(m, side, variant) {
  const current = state()["d" + side] || "";
  const parsed = (m.dets || []).join(" + ");
  const names = variant && parsed ? parsed : current || parsed;
  const rs = RS[side] || {}, rules = [];
  for (const name of names.split(" + ").filter(Boolean)) {
    const d = (rs.detachments || []).find(x => x.name === name);
    rules.push(name + " — " + (d ? (d.abilities || []).map(a => a.name + " " + a.text).join(" ") : "rules unavailable"));
  }
  const upgrades = m.found.filter(e => e.enh).map(e => e.unit.name + " — " + e.enh);
  const source = variant && !parsed && current ? " (inherited from the selector)"
    : !variant && parsed && current && parsed !== current ? " (selector overrides pasted " + parsed + ")" : "";
  return {names, rules, upgrades, label: (names || "unspecified") + source};
}
function wiPackageFacts(m, opponent, rules) {
  const AB = WHArmyBreakdown, deps = {loadout: urLoadout, collectOdds: true};
  const targets = AB.unitFacts(opponent, deps).sort((a, b) => (b.points || 0) - (a.points || 0)).slice(0, 3);
  return AB.unitFacts(m, deps).filter(u => u.G.bodyguard).map(u => {
    const body = u.G.bodyguard;
    const amounts = rules && typeof urCost==="function" ? u.members.map(e=>urCost(e,rules).amount) : [u.points];
    const price = amounts.some(x=>x==null) ? "price unknown" : amounts.reduce((a,b)=>a+b,0) + " pts";
    const label = u.G.characters.map(e => e.unit.name).concat((body.models || 1) + " " + body.unit.name).join(" + ");
    const detail = [price, u.defence.wounds ? u.defence.wounds + " wounds" : "wounds unknown", u.deepStrike ? "Deep Strike" : ""].filter(Boolean).join(", ");
    const attacks = targets.map(t => {
      const v = AB.volleyDamage(u, u.members, t.defence, deps);
      if (!v || v.incomplete || !v.best) return t.name + " — no reliable estimate";
      const mode = v.melee > v.ranged ? "melee" : "ranged";
      const wipe = v[mode + "Wipe"];
      return t.name + " — " + mode + ", " + v.best.toFixed(1) + "/" + t.defence.wounds + " wounds, " + wiOdds(wipe) + " wipe";
    });
    return {label: label + " (" + detail + ")", attacks};
  });
}
function wiOdds(p) {
  if (!Number.isFinite(p)) return "unknown";
  return p > 0 && p < .001 ? "<0.1%" : p > .999 && p < 1 ? ">99.9%" : (p * 100).toFixed(1) + "%";
}
function wiContext(side, variant, text) {
  const m = MATCH[side], other = MATCH[side === "a" ? "b" : "a"];
  const formation = wiFormation(m, side, variant);
  const config = {...state(), ["d" + side]: formation.names, ["l" + side]: text};
  const check = typeof listCheck === "function" ? listCheck(m, side, config) : null;
  const lines = ["Detachments · " + formation.label, "Upgrades · " + (formation.upgrades.join(", ") || "none entered")];
  if (check) lines.push(check.summary, ...check.notes);
  if (variant && m.wiWarnings) lines.push(...m.wiWarnings);
  let packages = [];
  try { packages = wiPackageFacts(m, other, RS[side]); }
  catch (err) { lines.push("Attached unit calculations unavailable. Check profiles before comparing."); }
  if (!packages.length) lines.push("No attached units measured.");
  return {formation, check, lines, packages};
}
const WI_SCOPE = "Each attached unit gets one activation against each of three high-cost targets separately. Use the better of shooting or melee after contact. Wipe means the entire target including attached characters. These are baseline profiles with supported leader effects. Delivery, detachment bonuses, situational buffs, terrain and CP require separate checks.";
function wiContextText(c) {
  if (!c) return "";
  return [...c.lines, ...c.formation.rules, ...c.packages.map(p => p.label + "\n  " + p.attacks.join("\n  "))].join("\n");
}
function wiContextHtml(b, a) {
  if (!a.context || !b.context) return "";
  const col = (title, c) => `<div><h4>${title}</h4>${c.lines.map(x => "<p>" + esc(x) + "</p>").join("")}
    ${c.packages.map(p => `<p><b>${esc(p.label)}</b></p><ul class="plan">${p.attacks.map(x => "<li>" + esc(x) + "</li>").join("")}</ul>`).join("")}</div>`;
  return `<h4>Attached units against whole targets</h4><p class="src">${esc(WI_SCOPE)}</p><div class="grid2">${col("Current", b.context)}${col("Edited", a.context)}</div>`;
}
function wiChange(d) {
  const parts = [];
  if (d.add.length) parts.push("Added " + d.add.join(", "));
  if (d.rem.length) parts.push("Removed " + d.rem.join(", "));
  return parts.join(". ") || "Unit names and sizes are unchanged. Check detachments, attachments and equipment";
}
function wiProfiles(ts, key) {
  return ts.filter(t => !t.attachedRole || t.attachedRole === "bodyguard").map(t => {
    const best = t.best[0];
    return {[key]: t.target + (t.attachedRole ? " [bodyguard only]" : ""), pts:t.tpts || 0,
      by:best ? best.by : "", share:best ? best.share : 0, wipe:best?.pDestroy, warning:t.warning};
  });
}
function wiResult(o) {
  if (!o.by) return "unavailable";
  return o.by + " · " + pct(o.share) + " expected wounds removed · " + (o.warning ? "unverified (" + o.warning + ")" : wiOdds(o.wipe) + " profile wipe");
}

// Group the reviewed rows once. A bodyguard, Leader and Support cannot cover three locations.
function wiTeams(R, rules) {
  return urGroups(R.rows, rules).map(g => {
    const r = g.members.find(m => m.e.role === "bodyguard") || g.members[0], e=r.e;
    const members = g.members.map(r=>r.e);
    const label = x => x.unit.name + ((x.models || 1) > 1 ? " ×" + x.models : "");
    const name = [e, ...members.filter(x => x !== e)].map(label).join(" + ") + (g.name.match(/ #\d+$/)?.[0]||"");
    const role = urRoleOf(R, r);
    const roles = Object.keys(r.pcts).filter(k => g.members.some(m=>m.pcts[k] >= 60));
    return {name, body:e.unit.name, models:r.n, role, roles, points:g.priced ? g.pts : null, led:members.length>1,
      gear:members.map(x=>[x.unit.name,...(x.wargear||[]),x.enh||""].join(" ")).join(" + "),
      carrier:GAME==="40k" && !!e.unit.transport, members};
  });
}
function wiList(xs) { return xs.length ? xs.join(", ") : "none identified"; }
function wiName(t) { return t.name + " (" + (t.points == null ? "check cost" : t.points + " pts") + ")"; }
function wiRole(r) { return UR_ROLES[r]?.label || r; }
// Only match recipients supported by a rule's parsed keywords. These are checks,
// never extra damage. In particular, target conditions are not attacker keywords.
function wiRecipients(teams, rules, names, faction) {
  const lines = [];
  for (const name of names.split(" + ").filter(Boolean)) {
    if (GAME === "aos") {
      const F = WHAoS.formationEffects(rules, name);
      for (const x of F.effects) {
        const matches = teams.filter(g => (g.members[0].unit.keywords || []).some(k =>
          k.toUpperCase().replace(/S$/, "") === x.kw.replace(/S$/, "")));
        lines.push(name + " · " + x.rule + " · " + x.label + " · " + wiList(matches.map(t=>t.name)));
      }
      if (F.unquantified.length || !F.effects.length)
        lines.push(name + " · verify " + (F.unquantified.join(", ") || "formation rules and timing"));
      continue;
    }
    const det = (rules?.detachments || []).find(d => d.name === name);
    if (!det?.abilities?.length) lines.push(name+" · no rule text available");
    const abilities = [...(det?.abilities || []), ...(rules?.stratagems || []).filter(x => x.detachment === name)];
    for (const a of abilities) {
      const text = a.text || "", buffs = UR_BUFFS.filter(x=>x.re.test(text));
      const seen = new Set();
      for (const buff of (buffs.length ? buffs : [null])) {
        const c = urCond(text, buff);
        const recipient = c.ledByNecrons ? "led by a Necrons Character" : c.akw || c.anames?.join("/") || "";
        const recipients = recipient ? teams.filter(t => t.members.some(e => urAttackerOk(c,{
          ...e.unit, faction:e.unit.faction || e.ally || faction,
          ledByNecrons:t.led && t.members.some(l => l.role !== "bodyguard" &&
            (l.unit.keywords || []).some(k=>/^character$/i.test(k)) &&
            /^necrons$/i.test(l.unit.faction || l.ally || faction))
        }))) : [];
        const note = [c.charged && "charge", c.stationary && "stationary", c.riled && "riled up",
          c.kw?.length && "target " + c.kw.join("/"), c.tnot?.length && "exclude target "+c.tnot.join("/"),
          c.situational && "check conditions"].filter(Boolean).join(", ");
        const rule = [name, a.name, a.cp != null && a.cp+" CP", buff?.label, note,
          recipient ? recipient+" → "+wiList(recipients.map(t=>t.name)) : "check recipient in Reminders"].filter(Boolean).join(" · ");
        if (!seen.has(rule)) lines.push(rule);
        seen.add(rule);
      }
    }
  }
  return lines;
}
function wiBuild(R, match, formation, rules) {
  const teams = wiTeams(R, rules), recipients = wiRecipients(teams,rules,formation.names,R.f);
  const warning = [];
  for (const r of R.rows) {
    const p = r.price || urCost(r.e,rules);
    if (p.amount==null) warning.push(r.name+" · price unknown");
    else if (p.supplied && p.priced!==p.amount) {
      const catalog=p.priced==null ? "catalog unknown" : p.priced+(r.e.enh && GAME==="40k" ? " including upgrade" : " base");
      warning.push(r.name+" "+p.amount+" pasted / "+catalog);
    }
  }
  const check = typeof listCheck === "function" && GAME === "aos" ? listCheck(match,R.side) : null;
  const benefits = teams.filter(t=>t.led).map(t=>t.name);
  const carriers = teams.filter(t=>t.carrier).map(t=>t.name);
  return {
    names:formation.label, upgrades:formation.upgrades, recipients, warning, check,
    teams:teams.map(({members,...t})=>t),
    dependencies: GAME === "40k"
      ? ["Attached · "+wiList(benefits), "Transports · "+wiList(carriers)]
      : ["Heroes · "+wiList(teams.filter(t=>(t.members[0].unit.keywords||[]).some(k=>/^HERO$/i.test(k))).map(t=>t.name))]
  };
}
const WI_TESTS = [
  ["Fast pressure", "screen", "harasser", "Can a screen protect your scorer if their fastest threat goes first?"],
  ["Tough centre", "hammer", "anvil", "Commit one group to the centre. Who can follow up or deny control if it fails?"],
  ["Ranged control", "anvil", "ranged", "If a lane opens, who can absorb the shot and who can still cross safely?"],
  ["Late scoring", "skirmisher", "holder", "After trading one mobile unit, who can still reach an open flank?"]
];
function wiStress(b,a,enemy) {
  function test(groups,role) {
    const ready = groups.filter(t=>t.roles.includes(role)).sort((x,y)=>(x.points??Infinity)-(y.points??Infinity));
    return {count:ready.length, first: ready[0]?.name, backup:ready[1]?.name};
  }
  return WI_TESTS.map(([label,role,threat,question])=>({
    label,job:wiRole(role),question,threat:enemy.find(t=>t.roles.includes(threat))?.name || null,
    before:test(b,role),after:test(a,role)
  }));
}
// Pair equal copies first, so removing one of two identical units costs one job.
function wiTrade(now,edit) {
  const free = edit.slice(), lost = [], changed = [];
  for (const t of now) {
    const idx = free.findIndex(u=>t.name===u.name);
    if (idx < 0) lost.push(wiName(t)+" · "+wiRole(t.role));
    else {
      const [u] = free.splice(idx,1);
      if (t.role !== u.role || t.gear !== u.gear || t.points !== u.points)
        changed.push(wiName(t)+" · "+wiRole(t.role)+" → "+wiName(u)+" · "+wiRole(u.role)+(t.gear!==u.gear?" · equipment or upgrade changed":""));
    }
  }
  return {lost,added:free.map(t=>wiName(t)+" · "+wiRole(t.role)),changed};
}
function wiExercises(W) {
  const old = W.before.build, next = W.after.build;
  const both = old.teams.concat(next.teams);
  const has = name => both.some(t=>t.body===name);
  const forms = old.names+" "+next.names;
  const tests = [];
  if (has("Meganobz") && both.some(t=>t.name.includes("Nazdreg"))) {
    const jobs = x => ["Meganobz","Nobz","Gretchin"].map(n=>n+" "+x.teams.filter(t=>t.body===n).reduce((s,t)=>s+(n==="Meganobz"?t.models:1),0)).join(", ");
    tests.push("Bodies in Meganobz and separate squads of Nobz and Gretchin · "+jobs(old)+" → "+jobs(next)+". Record the charge needed, who fought, and who could counterattack on the other flank.");
  }
  if (/Runt Swarm/i.test(forms) && /Brute Bosses/i.test(forms))
    tests.push("Track Gretchin actions enabled by Runt Swarm against Battlewagon delivery and Warboss reactions with Brute Bosses. Verify enhancement and embarkation requirements.");
  if (/Canoptek Court/i.test(forms) && /Awakened Dynasty/i.test(forms)) {
    const shard = x=>x.teams.some(t=>/Nightbringer/i.test(t.name));
    if (shard(old)!==shard(next)) tests.push("The Nightbringer changed too. Keep it fixed to isolate the detachment change.");
    if (has("Immortals")) tests.push("Record safe Immortal volleys within half range, Power Matrix coverage and control after the reply. Check the actual weapon range and upgrades.");
    if (has("Canoptek Wraiths")) tests.push("Count Wraiths alive at the next score. Separate the Casket’s contribution from the change of detachment.");
  }
  if (GAME === "aos") tests.push("Repeat with each side taking the next turn. Record battle tactics completed and who still contests after the priority decision.");
  return tests;
}
function wiWorkshop(W) {
  const b=W.before.build,a=W.after.build;
  if (!a || !b) return null;
  const t=wiTrade(b.teams,a.teams);
  return {trade:[["Lost",t.lost],["Added",t.added],["Changed",t.changed]].filter(x=>x[1].length).map(([k,xs])=>k+" · "+xs.join(". ")),
    pressure:wiStress(b.teams,a.teams,W.before.enemy), tests:wiExercises(W)};
}
function wiDepth(x) { return x.count ? x.count+" · "+x.first+" → "+(x.backup||"no second candidate") : "No candidate"; }
// A player-supplied schedule for two different places in the same window.
// This only checks shared resources, not costs of individual rules or charge legality.
function wiResources(build) {
  const options = items => '<option value="">Choose…</option>'+items.map(t=>'<option>'+esc(t.name)+'</option>').join("");
  const routes = build.teams.filter(t=>t.carrier);
  const cp = label => '<label>'+label+'<input type="number" min="0" step="1" placeholder="Unknown"></label>';
  return '<div data-wi-resources>'+cp("CP available")+
    ["First lane","Second lane"].map(label=>
      '<label>'+label+' group<select>'+options(build.teams)+'</select></label>'+
      (routes.length?'<label>Transport for '+label.toLowerCase()+'<select data-wi-route>'+options(routes)+'</select></label>':"")+
      cp(label+" CP spend")).join("")+
    '<p class="src" aria-live="polite"></p></div>';
}
function wiBudget(box) {
  const controls=sel=>Array.from(box.querySelectorAll(sel));
  const [a,b]=controls("select:not([data-wi-route])").map(el=>el.value);
  const [x,y]=controls("[data-wi-route]").map(el=>el.value);
  const [cp,left,right]=controls("input").map(el=>el.validity.valid?el.valueAsNumber:NaN);
  const notes=[];
  if(!a||!b)notes.push("Select a group for each lane.");
  if(a && a===b)notes.push(a+" cannot reach both lanes at once.");
  if((x && (x===y || x===b)) || (y && y===a))notes.push("The same transport is committed to both lanes.");
  if((x && x===a) || (y && y===b))notes.push("A transport cannot carry itself.");
  const balance=cp-left-right;
  notes.push(!Number.isFinite(balance)?"CP balance unknown. Enter zero for an unused option.":
    balance<0?"Short by "+(-balance)+" CP. Choose which play to fund.":balance+" CP left.");
  box.querySelector("p").textContent=notes.join(" ");
}
function wiWorkshopHtml(W) {
  const X=wiWorkshop(W); if(!X)return "";
  const list = xs => '<ul class="plan">'+xs.map(x=>"<li>"+esc(x)+"</li>").join("")+"</ul>";
  const pair = (title,f) => '<details class="mdet"><summary>'+title+'</summary><div class="grid2">'+[W.before.build,W.after.build].map((x,i)=>'<div style="min-width:0"><h4>'+(i?'Edited':'Current')+'</h4>'+f(x)+'</div>').join("")+"</div></details>";
  const s=state();
  return `<h3>Jobs gained and lost</h3>
    <p><b>Current · ${esc(W.before.pts)} pts</b> · ${esc(W.before.build.names)}<br>
    <b>Edited · ${esc(W.after.pts)} pts</b> · ${esc(W.after.build.names)}</p>
    <p class="src">Held fixed · ${esc([s["f"+(W.side==="a"?"b":"a")],s.ma,s.mb,s.lay||"layout unknown",s.ft?"Army "+s.ft+" first":"first player unknown"].filter(Boolean).join(" · "))}</p>
    ${list(X.trade.length?X.trade:["Same groups and rated jobs. Compare upgrades and rule access."])}
    ${W.before.build.warning.length || W.after.build.warning.length ? '<p class="miss">Check prices against the catalog, including upgrades, loadout, model count and points date.</p>'+list([W.before,W.after].flatMap((v,i)=>v.build.warning.map(x=>(i?"Edited":"Current")+" · "+x))) : ""}
    ${list(X.tests)}
    <details class="mdet" open><summary>Test the plan after losing one unit</summary>
    <p class="src">Candidates use the group’s strongest member at or above the 60th faction percentile for the job, cheapest known cost first. The arrow points to a possible backup. Check position, timing and mission eligibility. The same group can appear in different tests.</p>
    <div class="scroll"><table><thead><tr><th>Pressure</th><th>Current</th><th>Edited</th></tr></thead><tbody>${X.pressure.map(x=>
      '<tr><td><b>'+esc(x.label)+'</b> · '+esc(x.job)+'<div class="src">'+esc(x.threat?"Test against "+x.threat:"Hypothetical pressure")+'</div></td><td>'+esc(wiDepth(x.before))+'</td><td>'+esc(wiDepth(x.after))+'</td></tr><tr><td colspan="3" class="src">'+esc(x.question)+'</td></tr>').join("")}</tbody></table></div></details>
    ${pair("Rule recipients and resource checks",x=>'<p><b>'+esc(x.names)+'</b></p>'+list([...x.dependencies,...x.upgrades,...x.recipients]))}
    <p class="src">Rule matches are leads to verify against the full text. Check timing, exclusions, capacity, reach and who needs the same CP. Optional bonuses are separate from baseline damage.</p>
    ${pair("Check two simultaneous commitments in separate lanes",wiResources)}
    <details class="mdet"><summary>Log a test on this layout</summary><p>Use the same opponent and turn order. Enter earned VP for one named window, then record what survived or failed. Notes stay in this tab.</p>
    <div class="grid2">${["Current","Edited"].map((title,i)=>`<div><label>${title} VP<input type="number" min="0" step="1" id="wi-vp-${i}" placeholder="Unknown"></label><label>${title} observation<textarea id="wi-log-${i}" maxlength="500" placeholder="Window, CP, delivery and surviving scorer"></textarea></label></div>`).join("")}</div><p id="wi-observation" aria-live="polite"></p></details>`;
}
function wiWorkshopText(W) {
  const X=wiWorkshop(W); if(!X)return "";
  return ["Planning hypotheses. Candidate roles use the 60th faction percentile. Verify triggers and access.",
    ...X.trade,...X.tests,...X.pressure.map(x=>[x.label,x.threat||"hypothetical",wiDepth(x.before),wiDepth(x.after),x.question].join(" · ")),
    ...[W.before.build,W.after.build].flatMap((x,i)=>[i?"EDITED":"CURRENT",x.names,...x.dependencies,...x.upgrades,...x.warning,...x.recipients])].join("\n");
}

function wiSummary(side,variantText,X) {
  X.sa = urListStats(X.a); X.sb = urListStats(X.b);
  const K = urKeyMaths(X), other = side === "a" ? "b" : "a";
  const R = X[side], S = side === "a" ? X.sa : X.sb, F = urRosterFacts(R), m = MATCH[side];
  const units = m.found.filter(e => !(e.group != null && e.role !== "bodyguard"));
  const wounds = R.rows.reduce((t, r) => t + ((typeof urTotalWounds === "function" && urTotalWounds(r.e.unit, r.n)) || urWounds(r.e.unit) * r.n), 0);
  const context = GAME === "40k" ? wiContext(side, variantText !== null, variantText ?? state()["l" + side]) : null;
  const build = wiBuild(R, m, context?.formation || wiFormation(m,side,variantText !== null), RS[side]);
  const enemy = wiTeams(X[other],RS[other]);
  const offense = wiProfiles(K[side] || [], "target");
  const defense = wiProfiles(K[other] || [], "unit");
  let board = null;
  try { const B = boardFacts(state()); if (B && B.name) { const xs = B[side] || []; board = {name: B.name, charge1: xs.filter(x => x.charge1 >= 0.5).reduce((t, x) => t + x.n, 0), shoot1: xs.filter(x => x.shoot1).reduce((t, x) => t + x.n, 0), deep: xs.filter(x => x.dsCharge != null).reduce((t, x) => t + x.n, 0)}; } } catch (e) {}
  let mission = null;
  try { const N = urMissionNeeds(side); if (N) mission = {name: N.name, roles: N.top.map(r => ({role: UR_ROLES[r].label, lvl: (R.coverage.find(c => c.role === r) || {}).lvl || "—"}))}; } catch (e) {}
  const lvls = offense.map(o => o.share >= 0.5 ? 2 : o.share >= 0.25 ? 1 : 0);
  const totPts = offense.reduce((t, o) => t + o.pts, 0) || 1;
  return {
    side, f: side === "a" ? state().fa : state().fb,
    rows: R.rows.map(r => ({name: r.name, n: r.n, pts: r.pts})),
    build, enemy, context, pts: context?.check?.tot ?? F.pts, units: F.units, models: F.models, oc: F.oc.reduce((t, o) => t + o.oc, 0),
    actions: units.filter(wiActionCapable).length, wounds: Math.round(wounds),
    eff: S.eff, base: S.base, weakPts: S.weakPts,
    answered: lvls.filter(x => x === 2).length, partial: lvls.filter(x => x === 1).length, none: lvls.filter(x => x === 0).length,
    removable: Math.round(offense.reduce((t, o) => t + o.pts * Math.min(1, o.share), 0) / totPts * 100),
    exposed: defense.filter(d => d.share >= 0.5).length, exposedPts: defense.filter(d => d.share >= 0.5).reduce((t, d) => t + d.pts, 0),
    offense, defense, board, mission, gaps: S.gaps,
    // rule problems in this version: points over the battle size, illegal or missing attachments (not "not attached" hints)
    issues: [...(context?.check ? context.check.issues : build.check ? build.check.issues : F.pts > 2000 ? [`${F.pts} points is over the 2,000-point limit`] : []),
      ...(typeof attachIssues === "function" ? Object.values(attachIssues(m, null, RS[side])).flat().filter(t => !/^not attached/.test(t)) : [])]
  };
}
function wiSnapshot() {
  return JSON.stringify([GAME,state(),typeof ATTACH !== "undefined" ? ATTACH : null]);
}
function wiActive(W) {
  return W && W.snapshot === wiSnapshot() && W.text === $("#wi-text").value && W.side === $("#wi-side").value;
}
// The parser's copy keys identify units by name and ordinal. Preserve compatible
// manual assignments. If the order or number of duplicate copies changed, the
// ordinal is ambiguous and the edited roster's own declarations take precedence.
function wiOverrides(current, edited, manual) {
  const overrides={}, notes=[];
  const find=(m,key)=>m.found.find(e=>e.key===key);
  const body=(m,e)=>e?.group==null?null:m.found.find(g=>g.group===e.group&&g.role==="bodyguard")?.key;
  const stable=key=>{
    if(key==="none")return true;
    const a=find(current,key),b=find(edited,key);
    if(!a||!b)return false;
    const copies=m=>m.found.filter(e=>e.unit.name===a.unit.name).map(e=>[e.models,e.wargear,e.enh]);
    const before=copies(current),after=copies(edited);
    return before.length===1 && after.length===1 || JSON.stringify(before)===JSON.stringify(after);
  };
  for(const [lk,bk] of Object.entries(manual)) {
    const old=body(current,find(current,lk)), next=body(edited,find(edited,lk));
    if(!stable(lk)||!stable(bk)||old!==next)
      notes.push("Check "+lk+" → "+bk+". The copy or declaration changed. Using the edited list’s declarations.");
    else overrides[lk]=bk;
  }
  return {overrides,notes};
}
function wiParse(side,text,rules,allies) {
  const manual = typeof ATTACH !== "undefined" && ATTACH[side] || {};
  let resolved={overrides:{},notes:[]};
  if (GAME==="40k" && Object.keys(manual).length)
    resolved=wiOverrides(matchUnits(rules,state()["l"+side],allies),matchUnits(rules,text,allies),manual);
  const vm=matchUnits(rules,text,allies,side,resolved.overrides);
  vm.wiWarnings=resolved.notes;
  for(const [key,target] of Object.entries(resolved.overrides)){
    const leader=vm.found.find(e=>e.key===key);
    const actual=leader?.group==null?"none":vm.found.find(e=>e.role==="bodyguard"&&e.group===leader.group)?.key;
    vm.wiWarnings.push(actual===target ? "Kept manual choice · "+key+" → "+target :
      "Check manual choice · "+key+" → "+target+" could not be applied.");
  }
  return vm;
}
// urReview captures its two matched rosters before its first await. Only install
// the alternate roster for that synchronous read and the final synchronous maths.
// This avoids leaking a half-edited matchup while the faction pool is loading.
function wiUsing(side,vm,fn) {
  if(!vm)return fn();
  const saved=MATCH[side];
  try { MATCH[side]=vm; return fn(); }
  finally { MATCH[side]=saved; }
}
async function wiMeasure(side, text, vm, request) {
  const [a,b]=await wiUsing(side,vm,()=>Promise.all([urReview("a"),urReview("b")]));
  if(!wiActive(request))throw new Error("Inputs changed. Compare again");
  if(a.error || b.error)throw new Error(a.error||b.error);
  return wiUsing(side,vm,()=>wiSummary(side,text,{a,b}));
}
async function wiCompare() {
  const st = $("#wi-st"), out = $("#wi-out"), side = $("#wi-side").value, text = $("#wi-text").value;
  if (WI.busy) return;
  wiClear();
  if (!MATCH.a || !MATCH.b || !MATCH.a.found.length || !MATCH.b.found.length) { st.textContent = "Paste and match both lists in Lists and analysis first."; return; }
  if (!text.trim()) { st.textContent = "Start from your list, choose a comparison or paste an edited roster."; return; }
  const req={side,text,snapshot:wiSnapshot()};
  WI.busy = true; st.textContent = "Measuring both versions…"; $("#wi-go").disabled=true;
  try {
    const f=state()["f"+side];
    const [rules,allies]=await Promise.all([rulesFor(f),alliesFor(f)]);
    if(!wiActive(req))return;
    const vm=wiParse(side,text,rules,allies);
    if(!vm.found.length)throw new Error("The edited roster has no matched units for "+f);
    const before = await wiMeasure(side,null,null,req);
    const after = await wiMeasure(side,text,vm,req);
    if(GAME==="40k"&&!state().benchmark)await wiImpactLoad();
    if(!wiActive(req))return;
    WI.last={...req,before,after,missed:vm.missed||[]};
    out.innerHTML=wiHtml(WI.last); st.textContent="";
    wiObserve(WI.last);
    if(typeof WHFieldContext!=="undefined")WHFieldContext.compare(WI.last,vm);
    $("#wi-ask").hidden=false;
  } catch (e) { st.textContent = "Couldn't compare these lists (" + (e.message || e) + ")."; }
  finally {
    WI.busy=false; $("#wi-go").disabled=false;
    if(!wiActive(req))st.textContent="Inputs changed. Compare again.";
  }
}

// which units were added or removed (by name and size)
function wiDiff(b, a) {
  const key = r => r.name + (r.n > 1 ? " (" + r.n + ")" : "");
  const cnt = xs => xs.reduce((m, r) => m.set(key(r), (m.get(key(r)) || 0) + 1), new Map());
  const B = cnt(b.rows), A = cnt(a.rows), add = [], rem = [];
  for (const [k, v] of A) for (let i = (B.get(k) || 0); i < v; i++) add.push(k);
  for (const [k, v] of B) for (let i = (A.get(k) || 0); i < v; i++) rem.push(k);
  return {add, rem};
}
function wiRows(b, a) {
  // [label, before, after, higher is better?, format]
  return [
    ["Points", b.pts, a.pts, null, "n"],
    ["Units (separate activations)", b.units, a.units, true, "n"],
    ...(GAME === "40k" ? [["Potential action units by keyword", b.actions, a.actions, true, "n"]] : []),
    [GAME === "aos" ? "Control, whole army" : "Objective Control, whole army", b.oc, a.oc, true, "n"],
    ["Total wounds", b.wounds, a.wounds, true, "n"],
    ["Role score out of 100 (faction typical " + b.base + ")", b.eff, a.eff, true, "n"],
    ["Points in weak picks", b.weakPts, a.weakPts, false, "n"],
    ["Enemy profiles losing at least half their wounds on average", b.answered, a.answered, true, "n"],
    ["Enemy profiles losing under 25% of wounds on average", b.none, a.none, false, "n"],
    ["Mean wound share across top profiles, weighted by points", b.removable, a.removable, true, "%"],
    ["Your profiles losing at least half their wounds on average", b.exposed, a.exposed, false, "n"],
    ...(b.board && a.board ? [["Units with a 50%+ turn-1 charge (" + b.board.name + ")", b.board.charge1, a.board.charge1, true, "n"], ["Units that can shoot the enemy's front line turn 1", b.board.shoot1, a.board.shoot1, true, "n"], ["Units that can arrive from Deep Strike", b.board.deep, a.board.deep, null, "n"]] : [])
  ];
}
function wiHtml(W) {
  const {before: b, after: a} = W, d = wiDiff(b, a), s = state(), opp = W.side === "a" ? s.fb : s.fa;
  const cell = (v, f) => f === "%" ? v + "%" : v;
  const delta = (x, y, good, f) => { const dv = y - x; if (!dv) return `<td class="num src">same</td>`; const better = good == null ? null : (dv > 0) === good;
    return `<td class="num"><b class="${better == null ? "" : better ? "wi-up" : "wi-down"}">${dv > 0 ? "+" : ""}${dv}${f === "%" ? " pts" : ""}</b></td>`; };
  const tbl = wiRows(b, a).map(([l, x, y, g, f]) => `<tr><td>${esc(l)}</td><td class="num">${cell(x, f)}</td><td class="num">${cell(y, f)}</td>${delta(x, y, g, f)}</tr>`).join("");
  // answers to each enemy unit, before and after
  const offT = a.offense.map(o => { const p = b.offense.find(x => x.target === o.target) || {share: 0, by: ""}; const dv = Math.round((o.share - p.share) * 100);
    return `<tr><td>${esc(o.target)}</td><td>${esc(wiResult(p))}</td><td>${esc(wiResult(o))}</td><td class="num">${dv ? `<b class="${dv > 0 ? "wi-up" : "wi-down"}">${dv > 0 ? "+" : ""}${dv}</b>` : `<span class="src">same</span>`}</td></tr>`; }).join("");
  const defL = (xs) => xs.map(x => `<li>${esc(x.unit)}: ${esc(wiResult(x))}</li>`).join("");
  const mis = (M) => M ? `${esc(M.name)} rewards ${M.roles.map(r => `${esc(r.role)} <span class="src">(${esc(r.lvl)})</span>`).join(" and ")}` : "No mission set";
  return `<div class="wi-change"><p><b>${esc(wiChange(d))}.</b>${W.missed.length ? ` <span class="miss">Not matched in the new list: ${esc(W.missed.slice(0, 6).join("; "))}</span>` : ""}</p></div>
    ${b.issues.length ? `<p class="miss">Current list · ${esc(b.issues.join(". "))}</p>` : ""}
    ${a.issues.length ? `<p class="miss"><b>Check the changed list:</b> ${esc(a.issues.join("; "))}.</p>` : ""}
    <div id="wi-field"></div><div id="wi-rounds"></div><div id="wi-audit"></div>
    ${wiWorkshopHtml(W)}
    ${W.after.context?'<details class="mdet"><summary>Attached units, upgrades and conditional damage</summary>'+wiContextHtml(b,a)+'</details>':""}
    <div class="scroll"><table class="wi-t"><thead><tr><th>Against ${esc(opp)}</th><th class="num">Now</th><th class="num">With the change</th><th class="num">Change</th></tr></thead><tbody>${tbl}</tbody></table></div>
    <p class="src">Mission: now ${mis(b.mission)}; with the change ${mis(a.mission)}.${b.gaps.join() !== a.gaps.join() ? ` Thin or missing roles: now ${esc(b.gaps.join(", ") || "none")}, with the change ${esc(a.gaps.join(", ") || "none")}.` : ""}</p>
    ${wiImpactHtml(W, d)}
    <h4>Highest expected damage against selected ${esc(opp)} profiles <span class="gtag t-maths">Maths</span></h4>
    <div class="scroll"><table><thead><tr><th>Enemy unit</th><th>Now</th><th>With the change</th><th class="num">Change in mean share (pp)</th></tr></thead><tbody>${offT}</tbody></table></div>
    <div class="grid2"><div><h4>What ${esc(opp)} can do to you now</h4><ul class="plan">${defL(b.defense)}</ul></div><div><h4>…and with the change</h4><ul class="plan">${defL(a.defense)}</ul></div></div>
    <p class="src">Each profile assumes a separate activation in range. Profile wipe refers to the named models only. An attacker can appear in several rows. The baseline excludes optional boosts. These figures do not change the matchup forecast.</p>`;
}
// added and removed units in real tournament results, after player skill and the army matchup
function wiImpactRows(W, d) {
  if (!WI.impact || GAME!=="40k" || state().benchmark) return null;
  const strip = x => x.replace(/\s*\(\d+\)$/, ""), f = W.before.f;
  const rows = [...d.add.map(x => ({x, sign: 1})), ...d.rem.map(x => ({x, sign: -1}))].map(r => ({...r, i: wiImpactOf(f, strip(r.x))}));
  const known = rows.filter(r => r.i);
  const net = known.reduce((t, r) => t + r.sign * r.i.pts, 0), sd = Math.sqrt(known.reduce((t, r) => t + Math.pow((r.i.hi - r.i.lo) / 3.29, 2), 0));
  return {rows, net: Math.round(net * 10) / 10, lo: Math.round((net - 1.645 * sd) * 10) / 10, hi: Math.round((net + 1.645 * sd) * 10) / 10, known: known.length};
}
function wiImpactHtml(W, d) {
  const R = wiImpactRows(W, d); if (!R || !R.rows.length) return "";
  const sgn = v => (v > 0 ? "+" : "") + v;
  return `<h4>In real tournament results <span class="gtag t-data">Data</span></h4>
    <ul class="plan">${R.rows.map(r => `<li>${r.sign > 0 ? "Adding" : "Removing"} ${esc(r.x)}: ${r.i ? `one copy was associated with ${sgn(r.i.pts)} win points <span class="src">(90% range ${sgn(r.i.lo)} to ${sgn(r.i.hi)}; in ${r.i.lists} lists)</span>` : `<span class="src">too few lists to say</span>`}</li>`).join("")}</ul>
    ${R.known ? `<p class="src">Model estimate for the change · ${sgn(R.net)} win points (90% range ${sgn(R.lo)} to ${sgn(R.hi)}). From ${WI.impact.games.toLocaleString()} German tournament games with both lists, after player ratings and the army matchup. No single unit's effect is clearly different from zero, so read these as weak evidence: what the change does on the table (above and below) matters more.</p>` : ""}`;
}
const wiText = W => typeof WHOutgoing === "undefined" ? wiWords(W, state()) : WHOutgoing.scrub(wiWords(W, WHOutgoing.strip(state(), MATCH)), state(), MATCH);
function wiWords(W, sent) {
  const {before: b, after: a} = W, d = wiDiff(b, a), rows = wiRows(b, a);
  return `WHAT-IF COMPARISON (computed by the page, tag [Maths]; ${W.side === "a" ? "Army A" : "Army B"} = ${b.f})
Change: ${wiChange(d)}.
${wiWorkshopText(W)}
${W.fieldBrief?.()||""}
${a.context ? WI_SCOPE + "\nCURRENT\n" + wiContextText(b.context) + "\nEDITED\n" + wiContextText(a.context) : ""}
${b.issues.length ? "Check the current list. " + b.issues.join(". ") : ""}${a.issues.length ? " Rule problems in the changed list: " + a.issues.join("; ") + "." : ""}${W.missed.length ? " Unmatched lines in the new list: " + W.missed.slice(0, 6).join("; ") + "." : ""}
${rows.map(([l, x, y, , f]) => `- ${l}: ${x}${f === "%" ? "%" : ""} -> ${y}${f === "%" ? "%" : ""}`).join("\n")}
Best baseline expected damage by target profile (now -> edited, characters excluded from bodyguard targets): ${a.offense.map(o => { const p = b.offense.find(x => x.target === o.target) || {share: 0, by: ""}; return `${o.target}: ${wiResult(p)} -> ${wiResult(o)}`; }).join("; ")}.
Enemy's best attack into your biggest units now: ${b.defense.map(x => `${x.unit}: ${wiResult(x)}`).join("; ")}.
With the change: ${a.defense.map(x => `${x.unit}: ${wiResult(x)}`).join("; ")}.
${(() => { const R = wiImpactRows(W, d); return R && R.known ? `Real tournament results (skill- and matchup-adjusted, weak evidence): ${R.rows.filter(r => r.i).map(r => `${r.sign > 0 ? "+" : "-"}${r.x} ${r.i.pts} (${r.i.lo} to ${r.i.hi})`).join("; ")}; net ${R.net} win points (${R.lo} to ${R.hi}).\n` : ""; })()}Mission: ${b.mission ? b.mission.name + " rewards " + b.mission.roles.map(r => r.role + " (" + r.lvl + " now)").join(", ") : "not set"}${a.mission ? "; with the change " + a.mission.roles.map(r => r.role + " " + r.lvl).join(", ") : ""}.

CURRENT LIST:
${sent["l" + W.side]}
OPPONENT:
${sent["l" + (W.side === "a" ? "b" : "a")]}
THE CHANGED LIST:
${W.text}`;
}
async function wiAsk() {
  const W = WI.last, el = $("#wi-pip"), st = $("#wi-st"); if (!W) return;
  if (!wiActive(W)) {
    st.textContent = "The inputs changed. Compare again before asking Pip."; return;
  }
  const sample = await askFor(); if (!wiActive(W)) return; if (!sample) { st.textContent = "Claude isn't available in this view."; return; }
  const s = state();
  const guidance = wiText(W);
  const stillCurrent = () => wiActive(W) && wiText(W) === guidance;
  const prompt = `${typeof PIP_PERSONA !== "undefined" ? PIP_PERSONA : ""}
A player is deciding whether to change their Warhammer list for this matchup: ${s.fa} (Army A) vs ${s.fb} (Army B), missions ${s.ma || "not set"} / ${s.mb || "not set"}, layout ${s.lay || "not set"}, first turn ${s.ft || "not decided"}.

${guidance}

${W.after.context ? "Compare each attachment and detachment as a whole. Verify keyword, target, phase, transport capacity, delivery, CP and the opponent’s reply. Separate the unassisted attack, conditional bonuses and the chance of getting there. Never infer a numerical buff or kill rate from text. If the profiles omit a rule, flag it. Explain who takes over the cut unit’s scoring job. End with one playtest that could change your verdict." : ""}
Explain the change like an expert coach, in Markdown, under these headings:
## What it gains
## What it gives up
## When it matters (which turns, which enemy units, deployment and mission)
## Verdict
Rules: use the supplied numbers and rules. Label calculated values [Maths] and your judgement [Judgement]. Flag missing rule conditions [Unverified]. Don't give a new win percentage: tournament data shows list contents don't predict winners beyond the army matchup, so judge the change by what it does on the table (answers, exposure, scoring, speed) and how a strong opponent would respond to it. Be concrete and short (under 350 words). If the change breaks a rule (points, unit sizes, enhancements, attachments), say so first.`;
  $("#wi-ask").disabled = true; st.textContent = "Pip is weighing the change…";
  try { const r = await sample(prompt, {modelTier: "default"}); if(!stillCurrent())return; el.hidden = false; el.innerHTML = (typeof pipSay === "function" ? pipSay("Here's what that change does.", "Pip on the change") : "") + WHMarkdown.html(r.text || ""); st.textContent = llmSourceNote(); }
  catch (e) { if(!stillCurrent())return; st.textContent = "Pip couldn't answer (" + (e.code || e.message || "error") + ")."; }
  finally { $("#wi-ask").disabled = false; }
}
// A side's draft survives switching tools. Never copy observations into prompts.
function wiObserve(W) {
  $("#wi-out").querySelectorAll("[data-wi-resources]").forEach(box=>{
    box.addEventListener("input",()=>wiBudget(box)); wiBudget(box);
  });
  const key=JSON.stringify([W.snapshot,W.side,W.text]);
  const vals=WI.log.get(key)||["","","",""];
  const fields=["#wi-vp-0","#wi-log-0","#wi-vp-1","#wi-log-1"].map(id=>$(id));
  const el=$("#wi-observation");
  if(!el || !fields.every(Boolean))return;
  const status=()=>{
    const scores=[fields[0],fields[2]].map(e=>e.validity.valid?e.valueAsNumber:NaN);
    const d=scores[1]-scores[0];
    el.textContent=Number.isFinite(d)?"Edited minus current · "+(d>0?"+":"")+d+" VP in this window. Repeat with the first player reversed before drawing conclusions.":"Record both observed scores to compare the window.";
  };
  fields.forEach((el,i)=>{
    el.value=vals[i];
    el.addEventListener("input",()=>{
      vals[i]=el.value;
      if(WI.log.size>=25&&!WI.log.has(key))WI.log.delete(WI.log.keys().next().value);
      WI.log.set(key,vals);
      status();
    });
  });
  status();
}
function wiClear() {
  WI.last=null; $("#wi-out").innerHTML=""; $("#wi-ask").hidden=true;
  $("#wi-pip").hidden=true; $("#wi-pip").innerHTML=""; $("#wi-st").textContent="";
}
function wiRefresh() {
  if (!WI.ready) return;
  const s=state(), sel=$("#wi-side"), side=sel.value, draft=$("#wi-text"), presets=$("#wi-build");
  const key=JSON.stringify([GAME,side,s["f"+side],!!s.benchmark]);
  sel.options[0].text="Army A · "+s.fa; sel.options[1].text="Army B · "+s.fb;
  if(key!==WI.key) {
    if(WI.key)WI.drafts.set(WI.key,{text:draft.value,preset:presets.value,edited:WI.edited});
    WI.key=key;
    const saved=WI.drafts.get(key);
    const builds=GAME==="40k"&&!s.benchmark&&typeof WHBuilds!=="undefined"?WHBuilds.filter(b=>b.faction===s["f"+side]):[];
    presets.parentElement.hidden=!builds.length;
    presets.innerHTML='<option value="">Custom edit</option>'+builds.map(b=>'<option value="'+esc(b.id)+'">'+esc(b.name)+'</option>').join("");
    presets.value=saved?.preset||"";
    WI.edited=!!saved?.edited;
    if(WI.edited)draft.value=saved.text;
    wiClear();
  }
  if(!WI.edited)draft.value=s["l"+side]||"";
  if(WI.last&&!wiActive(WI.last))wiClear();
}
function wiOpen(side) {
  const box=$("#whatif"); if(!box)return;
  $("#wi-side").value=String(side).toLowerCase()==="b"?"b":"a";
  wiRefresh(); box.open=true; box.scrollIntoView?.({block:"start"});
}
function initWhatIf() {
  const el = $("#whatif"); if (!el || WI.ready) return;
  WI.ready=true; WI.drafts=new Map(); WI.log=new Map();
  const draft=$("#wi-text"), side=$("#wi-side");
  $("#wi-copy").insertAdjacentHTML("beforebegin",'<label hidden style="max-width:100%">Comparison roster<select id="wi-build"></select></label>');
  const presets=$("#wi-build");
  presets.addEventListener("change",()=>{
    if(!presets.value){draft.focus();return;}
    const build=WHBuilds.find(b=>b.id===presets.value && b.faction===state()["f"+side.value]);
    if(!build)return;
    draft.value=build.text; WI.edited=true;
    wiClear();
    $("#wi-st").textContent="Sample comparison loaded. Check supplied points and upgrades before using the list.";
  });
  draft.addEventListener("input",()=>{WI.edited=true;presets.value="";wiClear();});
  $("#wi-copy").addEventListener("click",()=>{WI.edited=false;draft.value=state()["l"+side.value];presets.value="";wiClear();});
  $("#wi-go").addEventListener("click", wiCompare);
  $("#wi-ask").addEventListener("click", wiAsk);
  side.addEventListener("change",wiRefresh);
  el.addEventListener("toggle",()=>{if(el.open)wiRefresh();});
  if(typeof WHPairedTest!=="undefined")WHPairedTest.init();
  wiRefresh();
}
