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
// one side's measurements against the current opponent
async function wiMeasure(side) {
  const X = {a: await urReview("a"), b: await urReview("b")};
  if (X.a.error || X.b.error) return {error: (X[side].error || X[side === "a" ? "b" : "a"].error)};
  X.sa = urListStats(X.a); X.sb = urListStats(X.b);
  const K = urKeyMaths(X), other = side === "a" ? "b" : "a";
  const R = X[side], S = side === "a" ? X.sa : X.sb, F = urRosterFacts(R), m = MATCH[side];
  const units = m.found.filter(e => !(e.group != null && e.role !== "bodyguard"));
  const wounds = R.rows.reduce((t, r) => t + ((typeof urTotalWounds === "function" && urTotalWounds(r.e.unit, r.n)) || urWounds(r.e.unit) * r.n), 0);
  const offense = (K[side] || []).map(t => ({target: t.target, pts: t.tpts || 0, by: t.best[0] ? t.best[0].by : "", share: t.best[0] ? t.best[0].share : 0}));
  const defense = (K[other] || []).map(t => ({unit: t.target, pts: t.tpts || 0, by: t.best[0] ? t.best[0].by : "", share: t.best[0] ? t.best[0].share : 0}));
  let board = null;
  try { const B = boardFacts(state()); if (B && B.name) { const xs = B[side] || []; board = {name: B.name, charge1: xs.filter(x => x.charge1 >= 0.5).reduce((t, x) => t + x.n, 0), shoot1: xs.filter(x => x.shoot1).reduce((t, x) => t + x.n, 0), deep: xs.filter(x => x.dsCharge != null).reduce((t, x) => t + x.n, 0)}; } } catch (e) {}
  let mission = null;
  try { const N = urMissionNeeds(side); if (N) mission = {name: N.name, roles: N.top.map(r => ({role: UR_ROLES[r].label, lvl: (R.coverage.find(c => c.role === r) || {}).lvl || "—"}))}; } catch (e) {}
  const lvls = offense.map(o => o.share >= 0.5 ? 2 : o.share >= 0.25 ? 1 : 0);
  const totPts = offense.reduce((t, o) => t + o.pts, 0) || 1;
  return {
    side, f: side === "a" ? state().fa : state().fb,
    rows: R.rows.map(r => ({name: r.name, n: r.n, pts: r.pts})),
    pts: F.pts, units: F.units, models: F.models, oc: F.oc.reduce((t, o) => t + o.oc, 0),
    actions: units.filter(wiActionCapable).length, wounds: Math.round(wounds),
    eff: S.eff, base: S.base, weakPts: S.weakPts,
    answered: lvls.filter(x => x === 2).length, partial: lvls.filter(x => x === 1).length, none: lvls.filter(x => x === 0).length,
    removable: Math.round(offense.reduce((t, o) => t + o.pts * Math.min(1, o.share), 0) / totPts * 100),
    exposed: defense.filter(d => d.share >= 0.5).length, exposedPts: defense.filter(d => d.share >= 0.5).reduce((t, d) => t + d.pts, 0),
    offense, defense, board, mission, gaps: S.gaps,
    // rule problems in this version: points over the battle size, illegal or missing attachments (not "not attached" hints)
    issues: [...(F.pts > 2000 ? [`${F.pts} points is over the 2,000-point limit`] : []),
      ...(typeof attachIssues === "function" ? Object.values(attachIssues(m)).flat().filter(t => !/^not attached/.test(t)) : [])]
  };
}
// run fn with MATCH[side] replaced by the variant list (restored afterwards, even on error)
async function wiWithVariant(side, text, fn) {
  const s = state(), f = side === "a" ? s.fa : s.fb;
  const [rules, allies] = await Promise.all([rulesFor(f), alliesFor(f)]);
  const keep = MATCH[side], keepBoth = UR.both, keepKeys = UR.keys;
  try { MATCH[side] = matchUnits(rules, text, allies, null); return await fn(); }
  finally { MATCH[side] = keep; UR.both = keepBoth; UR.keys = keepKeys; }
}
async function wiCompare() {
  const st = $("#wi-st"), out = $("#wi-out"), side = $("#wi-side").value, text = $("#wi-text").value;
  if (WI.busy) return;
  if (!MATCH.a || !MATCH.b || !MATCH.a.found.length || !MATCH.b.found.length) { st.textContent = "Paste and match both lists on the Matchup tab first."; return; }
  if (!text.trim()) { st.textContent = "Write the changed list first (press \"Start from the current list\" to copy it)."; return; }
  WI.busy = true; st.textContent = "Measuring both versions…";
  try {
    const before = await wiMeasure(side);
    if (before.error) { st.textContent = before.error; return; }
    const after = await wiWithVariant(side, text, () => wiMeasure(side));
    if (after.error) { st.textContent = after.error; return; }
    const vm = await wiWithVariant(side, text, async () => MATCH[side]);
    await wiImpactLoad();
    WI.last = {side, before, after, text, missed: vm.missed || []};
    out.innerHTML = wiHtml(WI.last); st.textContent = "";
    $("#wi-ask").hidden = false; $("#wi-pip").innerHTML = ""; $("#wi-pip").hidden = true;
  } catch (e) { st.textContent = "Couldn't compare these lists (" + (e.message || e) + ")."; }
  finally { WI.busy = false; }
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
    ["Units that can hold objectives and do actions", b.actions, a.actions, true, "n"],
    ["Objective Control, whole army", b.oc, a.oc, true, "n"],
    ["Total wounds", b.wounds, a.wounds, true, "n"],
    ["Unit effectiveness (faction typical " + b.base + "%)", b.eff, a.eff, true, "%"],
    ["Points in weak picks", b.weakPts, a.weakPts, false, "n"],
    ["Enemy top units you destroy 50%+ of in one activation", b.answered, a.answered, true, "n"],
    ["Enemy top units with no answer (under 25%)", b.none, a.none, false, "n"],
    ["Share of enemy top-unit points you can remove (best unit each, one activation)", b.removable, a.removable, true, "%"],
    ["Your top units the enemy destroys 50%+ of in one activation", b.exposed, a.exposed, false, "n"],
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
    return `<tr><td>${esc(o.target)}</td><td>${esc(p.by)} <span class="src">${pct(p.share)}</span></td><td>${esc(o.by)} <span class="src">${pct(o.share)}</span></td><td class="num">${dv ? `<b class="${dv > 0 ? "wi-up" : "wi-down"}">${dv > 0 ? "+" : ""}${dv}</b>` : `<span class="src">same</span>`}</td></tr>`; }).join("");
  const defL = (xs) => xs.map(x => `<li>${esc(x.unit)}: ${esc(x.by)} destroys ${pct(x.share)}</li>`).join("");
  const mis = (M) => M ? `${esc(M.name)} rewards ${M.roles.map(r => `${esc(r.role)} <span class="src">(${esc(r.lvl)})</span>`).join(" and ")}` : "No mission set";
  return `<div class="wi-change"><p><b>The change:</b> ${d.add.length ? `adds ${esc(d.add.join(", "))}` : "adds nothing"}; ${d.rem.length ? `removes ${esc(d.rem.join(", "))}` : "removes nothing"}.${W.missed.length ? ` <span class="miss">Not matched in the new list: ${esc(W.missed.slice(0, 6).join("; "))}</span>` : ""}</p></div>
    ${a.issues.length ? `<p class="miss"><b>Check the changed list:</b> ${esc(a.issues.join("; "))}.</p>` : ""}
    <div class="scroll"><table class="wi-t"><thead><tr><th>Against ${esc(opp)}</th><th class="num">Now</th><th class="num">With the change</th><th class="num">Change</th></tr></thead><tbody>${tbl}</tbody></table></div>
    <p class="src">Mission: now ${mis(b.mission)}; with the change ${mis(a.mission)}.${b.gaps.join() !== a.gaps.join() ? ` Thin or missing roles: now ${esc(b.gaps.join(", ") || "none")}, with the change ${esc(a.gaps.join(", ") || "none")}.` : ""}</p>
    ${wiImpactHtml(W, d)}
    <h4>Best answer to each of ${esc(opp)}'s biggest units <span class="gtag t-maths">Maths</span></h4>
    <div class="scroll"><table><thead><tr><th>Enemy unit</th><th>Now</th><th>With the change</th><th class="num">Change (points of %)</th></tr></thead><tbody>${offT}</tbody></table></div>
    <div class="grid2"><div><h4>What ${esc(opp)} can do to you now</h4><ul class="plan">${defL(b.defense)}</ul></div><div><h4>…and with the change</h4><ul class="plan">${defL(a.defense)}</ul></div></div>
    <p class="src">One activation, no cover, the army's always-on rules and at most one stratagem, against the opponent as entered. The win forecast doesn't change: on ${typeof LIST_TEST !== "undefined" ? LIST_TEST.games.toLocaleString() : "thousands of"} tournament games, what a list contains didn't predict the winner beyond the army matchup. These numbers show what the change does on the table: who you can kill, what can kill you, how much you can score with and how fast you get there.</p>`;
}
// added and removed units in real tournament results, after player skill and the army matchup
function wiImpactRows(W, d) {
  if (!WI.impact) return null;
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
    <ul class="plan">${R.rows.map(r => `<li>${r.sign > 0 ? "Adding" : "Removing"} ${esc(r.x)}: ${r.i ? `one copy is worth ${sgn(r.i.pts)} win points <span class="src">(90% range ${sgn(r.i.lo)} to ${sgn(r.i.hi)}; in ${r.i.lists} lists)</span>` : `<span class="src">too few lists to say</span>`}</li>`).join("")}</ul>
    ${R.known ? `<p class="src">Net for the change: ${sgn(R.net)} win points (90% range ${sgn(R.lo)} to ${sgn(R.hi)}). From ${WI.impact.games.toLocaleString()} German tournament games with both lists, after player ratings and the army matchup. No single unit's effect is clearly different from zero, so read these as weak evidence: what the change does on the table (above and below) matters more.</p>` : ""}`;
}
function wiText(W) {
  const {before: b, after: a} = W, d = wiDiff(b, a), rows = wiRows(b, a);
  return `WHAT-IF COMPARISON (computed by the page, tag [Maths]; ${W.side === "a" ? "Army A" : "Army B"} = ${b.f})
Change: adds ${d.add.join(", ") || "nothing"}; removes ${d.rem.join(", ") || "nothing"}.${a.issues.length ? " Rule problems in the changed list: " + a.issues.join("; ") + "." : ""}${W.missed.length ? " Unmatched lines in the new list: " + W.missed.slice(0, 6).join("; ") + "." : ""}
${rows.map(([l, x, y, , f]) => `- ${l}: ${x}${f === "%" ? "%" : ""} -> ${y}${f === "%" ? "%" : ""}`).join("\n")}
Best answer to each enemy unit (now -> with change): ${a.offense.map(o => { const p = b.offense.find(x => x.target === o.target) || {share: 0, by: "none"}; return `${o.target}: ${p.by} ${pct(p.share)} -> ${o.by} ${pct(o.share)}`; }).join("; ")}.
Enemy's best attack into your biggest units now: ${b.defense.map(x => `${x.unit}: ${x.by} ${pct(x.share)}`).join("; ")}.
With the change: ${a.defense.map(x => `${x.unit}: ${x.by} ${pct(x.share)}`).join("; ")}.
${(() => { const R = wiImpactRows(W, d); return R && R.known ? `Real tournament results (skill- and matchup-adjusted, weak evidence): ${R.rows.filter(r => r.i).map(r => `${r.sign > 0 ? "+" : "-"}${r.x} ${r.i.pts} (${r.i.lo} to ${r.i.hi})`).join("; ")}; net ${R.net} win points (${R.lo} to ${R.hi}).\n` : ""; })()}Mission: ${b.mission ? b.mission.name + " rewards " + b.mission.roles.map(r => r.role + " (" + r.lvl + " now)").join(", ") : "not set"}${a.mission ? "; with the change " + a.mission.roles.map(r => r.role + " " + r.lvl).join(", ") : ""}.

THE CHANGED LIST:
${W.text}`;
}
async function wiAsk() {
  const W = WI.last, el = $("#wi-pip"), st = $("#wi-st"); if (!W) return;
  const sample = await askFor(); if (!sample) { st.textContent = "Claude isn't available in this view."; return; }
  const s = state();
  const prompt = `${typeof PIP_PERSONA !== "undefined" ? PIP_PERSONA : ""}
A player is deciding whether to change their Warhammer list for this matchup: ${s.fa} (Army A) vs ${s.fb} (Army B), missions ${s.ma || "not set"} / ${s.mb || "not set"}, layout ${s.lay || "not set"}, first turn ${s.ft || "not decided"}.

${wiText(W)}

${typeof coachPrompt === "function" ? "" : ""}Explain the change like an expert coach, in Markdown, under these headings:
## What it gains
## What it gives up
## When it matters (which turns, which enemy units, deployment and mission)
## Verdict
Rules: use only the numbers above and your rules knowledge; label page numbers [Maths] and your judgement [Judgement]. Don't give a new win percentage: tournament data shows list contents don't predict winners beyond the army matchup, so judge the change by what it does on the table (answers, exposure, scoring, speed) and how a strong opponent would respond to it. Be concrete and short (under 350 words). If the change breaks a rule (points, unit sizes, enhancements, attachments), say so first.`;
  $("#wi-ask").disabled = true; st.textContent = "Pip is weighing the change…";
  try { const r = await sample(prompt, {modelTier: "default"}); el.hidden = false; el.innerHTML = (typeof pipSay === "function" ? pipSay("Here's what that change does.", "Pip on the change") : "") + DOMPurify.sanitize(marked.parse(r.text || "")); st.textContent = llmSourceNote(); }
  catch (e) { st.textContent = "Pip couldn't answer (" + (e.code || e.message || "error") + ")."; }
  finally { $("#wi-ask").disabled = false; }
}
function initWhatIf() {
  const el = $("#whatif"); if (!el) return;
  const fill = () => { const s = state(), side = $("#wi-side").value; $("#wi-text").value = side === "a" ? s.la : s.lb; };
  $("#wi-copy").addEventListener("click", fill);
  $("#wi-go").addEventListener("click", wiCompare);
  $("#wi-ask").addEventListener("click", wiAsk);
  const labels = () => { const s = state(); $("#wi-side").options[0].text = "Army A" + (s.fa ? ": " + s.fa : ""); $("#wi-side").options[1].text = "Army B" + (s.fb ? ": " + s.fb : ""); };
  labels(); ["#fa", "#fb"].forEach(id => $(id) && $(id).addEventListener("change", labels));
}
