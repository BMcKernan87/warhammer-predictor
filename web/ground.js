/* Grounding helpers: worldwide meta (Listhammer), user-provided mission rules, and source tags.
 * Depends on index.html globals ($, esc, pct, norm, GAME, state, armyList, DBP from app2.js). */
"use strict";
const META = {}, META_SYNC = {};
async function loadMeta(g = GAME) {
  if (!META[g]) META[g] = fetch(`meta_${g}.json`).then(r => r.json()).then(j => (META_SYNC[g] = j)).catch(() => null);
  return META[g];
}
function metaFor(f, m) { if (!m || !f) return null; const k = Object.keys(m.factions).find(x => norm(x) === norm(f)); return k ? m.factions[k] : null; }
function metaBrief(f, m, opts = {}) {
  const x = metaFor(f, m); if (!x) return `No worldwide results for ${f}.`;
  const s = x.stats || {};
  const mt = x.matchups.filter(z => z.wr != null && z.games >= 15).sort((a, b) => b.wr - a.wr);
  const lists = (x.lists || []).slice(0, opts.lists ?? 3).map((L, i) => `-- Real list ${i + 1}: ${L.record} at ${L.event} (${L.date}); ${[...L.detachments, L.disposition].filter(Boolean).join(", ")}; rounds: ${L.rounds.map(r => `${r.res} vs ${r.vs} ${r.vp}`).join(", ")}\n${opts.full ? L.text.slice(0, 3500) : L.text.slice(0, 1600)}`).join("\n");
  return `${f} worldwide (${m.source}, ${s.range || ""}): ${s.games} games, ${pct(s.wr)} win rate, ${s.players} players, ${s.x0} undefeated, ${s.wins} event wins.
Most played ${GAME === "aos" ? "battle formations" : "detachment combinations"}: ${x.combos.slice(0, 6).map(c => `${c.detachments.join(" + ")} (${pct(c.field)} of players${c.wr != null ? ", " + pct(c.wr) + " win rate" : ""})`).join("; ")}.
${x.dispositions.length ? "Force dispositions: " + x.dispositions.slice(0, 4).map(d => `${d.name} ${pct(d.pct)}`).join(", ") + "." : ""}
Best matchups (15+ games): ${mt.slice(0, 4).map(z => `${z.vs} ${pct(z.wr)} of ${z.games}`).join("; ") || "n/a"}. Worst: ${mt.slice(-4).reverse().map(z => `${z.vs} ${pct(z.wr)} of ${z.games}`).join("; ") || "n/a"}.
${lists}`;
}
function metaMatchup(fa, fb, m) { const x = metaFor(fa, m); if (!x) return null; return x.matchups.find(z => norm(z.vs) === norm(fb)) || null; }

// ---------- mission rules: built-in mission deck plus anything the user adds ----------
let MRULES = {}, MDECK = {};
async function loadDeck(g = GAME) {
  if (!(g in MDECK)) MDECK[g] = fetch(`missions_${g}.json`).then(r => r.ok ? r.json() : null).then(j => (MDECK[g + "_sync"] = j)).catch(() => null);
  return MDECK[g];
}
const deck = () => MDECK[GAME + "_sync"] || null;
function fdOf(x) { const d = deck(); if (!d || !x || !d.force_dispositions) return null; return d.force_dispositions.find(f => norm(f) === norm(x)) || null; }
function primaryFor(mine, theirs) { const d = deck(), a = fdOf(mine), b = fdOf(theirs); return d && a && b ? d.matrix[a][b] : null; }
function primaryText(name) {
  const d = deck(); if (!d || !d.primaries[name]) return "";
  return d.primaries[name].map(l => `  - ${l.when}: ${l.what}${l.vp ? " = " + l.vp + "VP" : ""}`).join("\n");
}
function deckBlock(s) {
  const d = deck(); if (!d) return "";
  if (d.battleplans) return aosDeckBlock(s);
  const pa = primaryFor(s.ma, s.mb), pb = primaryFor(s.mb, s.ma);
  const side = (lbl, fd, ofd, p) => p ? `${lbl}: Force Disposition ${fdOf(fd)} into ${fdOf(ofd)}, so its PRIMARY MISSION is ${p}:\n${primaryText(p)}`
    : `${lbl}: primary mission unknown (Force Disposition ${fd ? `"${fd}" not recognised` : "not given"}; both players' dispositions decide it).`;
  const likely = (!pa||!pb) ? "\nDISPOSITIONS UNRESOLVED: do not choose a most-common pairing as the actual mission. Compare relevant candidate pairings and state which choice changes the plan. Matrix (your disposition → opponent): "+d.force_dispositions.map(r=>r+": "+d.force_dispositions.map(c=>c+" = "+d.matrix[r][c]).join(", ")).join(" | ") : "";
  return `MISSION RULES (${d.name}; ${d.source}) — tag scoring claims [Mission]:
${d.structure.map(x => "- " + x).join("\n")}
- Caps: ${d.caps}
${side("Army A", s.ma, s.mb, pa)}
${side("Army B", s.mb, s.ma, pb)}
Secondary missions (each player plays Tactical or Fixed; which cards are drawn is not known in advance, so reason about which ones each list can score well or deny):
${Object.entries(d.secondaries).map(([k, v]) => `  - ${k}: ${v}`).join("\n")}
${s.lay ? `Deployment/terrain given: ${s.lay}.` : "Deployment card not given."}
Known gaps in this summary: ${d.uncertain.join(" ")}${likely}`;
}

// ---------- Age of Sigmar battlepack (General's Handbook): battleplan + battle tactic cards ----------
const aosPlan = x => { const d = deck(); if (!d || !d.battleplans || !x) return null; const k = Object.keys(d.battleplans).find(n => norm(x).includes(norm(n))); return k || null; };
const aosCards = x => { const d = deck(); if (!d || !d.battle_tactics || !x) return []; return Object.keys(d.battle_tactics).filter(n => norm(x).includes(norm(n))).slice(0, 2); };
function aosCardText(n) { const c = deck().battle_tactics[n]; return `${n}${c.setup ? " (" + c.setup + ")" : ""}:\n${c.tactics.map(t => `    - ${t[0]}, ${t[1]} (5VP): ${t[2]}`).join("\n")}`; }
function aosDeckBlock(s) {
  const d = deck(), bp = aosPlan(s.lay), ca = aosCards(s.ma), cb = aosCards(s.mb);
  const plan = bp ? `BATTLEPLAN: ${bp} (table ${d.battleplans[bp].table}).\nTwist:\n${d.battleplans[bp].twist.map(x => "  - " + x).join("\n")}\nScoring:\n${d.battleplans[bp].scoring.map(l => `  - ${l.when}: ${l.what} = ${l.vp}VP`).join("\n")}`
    : `BATTLEPLAN not given${s.lay ? ` ("${s.lay}" not recognised)` : ""}. Most battleplans score 3VP for 1+ objective, 3VP for 2+ (or a named pair), 4VP for more than the opponent, at the end of each player's turn. Battleplans: ${Object.keys(d.battleplans).join(", ")}.`;
  const cards = (lbl, cs, raw) => cs.length ? `${lbl} battle tactic cards:\n  ${cs.map(aosCardText).join("\n  ")}` : `${lbl} battle tactic cards not given${raw ? ` ("${raw}" not recognised)` : ""}; reason about which of the six cards suit the list.`;
  return `MISSION RULES (${d.name}; ${d.source}) — tag scoring claims [Mission]:
${d.structure.map(x => "- " + x).join("\n")}
Season rules (both armies):
${d.season.map(x => "- " + x).join("\n")}
${plan}
${cards("Army A", ca, s.ma)}
${cards("Army B", cb, s.mb)}
${ca.length && cb.length ? "" : "All six cards: " + Object.keys(d.battle_tactics).join(", ") + "."}
Known gaps in this summary: ${d.uncertain.join(" ")}`;
}
function aosStatus(s, d) {
  const bp = aosPlan(s.lay), ca = aosCards(s.ma), cb = aosCards(s.mb);
  const card = n => `<div class="card mcard"><small class="src">Battle tactic card</small><h3>${esc(n)} <span class="gtag t-mission">Mission</span></h3>${d.battle_tactics[n].setup ? `<p class="src">${esc(d.battle_tactics[n].setup)}</p>` : ""}<table><tbody>${d.battle_tactics[n].tactics.map(t => `<tr><td class="src">${esc(t[0])}</td><td><b>${esc(t[1])}</b>: ${esc(t[2])}</td><td class="num"><b>5</b></td></tr>`).join("")}</tbody></table></div>`;
  const plan = bp ? `<div class="card mcard"><small class="src">Battleplan ${esc(d.battleplans[bp].table)}</small><h3>${esc(bp)} <span class="gtag t-mission">Mission</span></h3><ul class="plan">${d.battleplans[bp].twist.map(x => `<li>${esc(x)}</li>`).join("")}</ul><table><tbody>${d.battleplans[bp].scoring.map(l => `<tr><td class="src">${esc(l.when)}</td><td>${esc(l.what)}</td><td class="num"><b>${esc(l.vp)}</b></td></tr>`).join("")}</tbody></table></div>` : "";
  const head = bp ? `<b>Battleplan:</b> ${esc(bp)}.` : `Enter the <b>battleplan</b> in "Battleplan / terrain" (one of the 12 in the ${esc(d.name)}).`;
  const tc = ca.length || cb.length ? ` <b>Battle tactics:</b> ${esc(s.fa)} ${esc(ca.join(" + ") || "?")}; ${esc(s.fb)} ${esc(cb.join(" + ") || "?")}.` : ` Add each army's <b>battle tactic cards</b> (up to 2) in the boxes above.`;
  const all = [plan, ...ca.map(card), ...cb.filter(n => !ca.includes(n)).map(card)].filter(Boolean);
  return `${head}${tc} Every analysis scores with these.${all.length ? ` <details class="mdet"><summary>Show the scoring</summary><div class="grid2">${all.join("")}</div></details>` : ""}
    <details class="mdet"><summary>Season of Aqshy rules (both armies)</summary><ul class="plan">${d.season.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>
    <p class="src">Summarised from <a href="https://wahapedia.ru/aos4/the-rules/general-s-handbook-2026-27/" target="_blank" rel="noopener">Wahapedia's ${esc(d.name)}</a>, checked ${esc(d.checked)}. Deployment maps aren't included. Check your book for exact wording.</p>`;
}
const mrId = (g, name) => g + "-" + slug(name || "core");
function missionBlock(s) {
  const core = MRULES[mrId(GAME, "core")], a = s.ma && MRULES[mrId(GAME, s.ma)], b = s.mb && MRULES[mrId(GAME, s.mb)];
  const parts = s.benchmark ? [] : [core && `== Core scoring / season rules ==\n${core.text.slice(0, 25000)}`, a && `== ${s.ma} (Army A) ==\n${a.text.slice(0, 20000)}`, b && s.mb !== s.ma && `== ${s.mb} (Army B) ==\n${b.text.slice(0, 20000)}`].filter(Boolean);
  const built = deckBlock(s);
  const user = parts.length ? `MISSION AND SCORING RULES ADDED BY THE USER (authoritative; where they differ from the summary below, follow these; tag scoring claims [Mission]):\n${parts.join("\n\n")}` : "";
  const board = typeof boardText === "function" ? boardText(s) : "";
  if (user || built) return [user, built, board].filter(Boolean).join("\n\n");
  return `MISSION AND SCORING RULES: none provided. You do not reliably know this edition's mission scoring, so every claim about how many points something scores, battle tactics or secondary cards must be tagged [Unverified].`;
}
function missionStatus() {
  const s = state(), el = $("#mr-status"); if (!el) return;
  const have = [["core", "core rules"], [s.ma, s.ma], [s.mb, s.mb]].filter(([k]) => k && MRULES[mrId(GAME, k)]).map(([, l]) => l);
  const d = deck(), pa = primaryFor(s.ma, s.mb), pb = primaryFor(s.mb, s.ma);
  const card = (f, fd, ofd, p) => `<div class="card mcard"><small class="src">${esc(f)} · ${esc(fdOf(fd) || "?")} into ${esc(fdOf(ofd) || "?")}</small><h3>${esc(p)} <span class="gtag t-mission">Mission</span></h3>
    <table><tbody>${d.primaries[p].map(l => `<tr><td class="src">${esc(l.when)}</td><td>${esc(l.what)}</td><td class="num"><b>${esc(l.vp)}</b></td></tr>`).join("")}</tbody></table></div>`;
  let html = "";
  if (d && d.battleplans) html = aosStatus(s, d);
  else if (d) {
    html = pa && pb ? `<b>Primary missions:</b> ${esc(s.fa)} plays <b>${esc(pa)}</b>, ${esc(s.fb)} plays <b>${esc(pb)}</b>. Every analysis and simulation scores with these. <details class="mdet"><summary>Show the scoring</summary><div class="grid2">${card(s.fa, s.ma, s.mb, pa)}${card(s.fb, s.mb, s.ma, pb)}</div>
      <p class="src">${esc(d.caps)}</p><p class="src">Summarised from <a href="https://wahapedia.ru/wh40k11ed/the-rules/mission-deck-2026-27" target="_blank" rel="noopener">Wahapedia's ${esc(d.name)}</a>, checked ${esc(d.checked)}. Check your printed cards; anything you add below overrides this.</p></details>`
      : `Pick both armies' <b>Force Disposition</b> (the "Force disposition" boxes above) to set each side's primary mission from the ${esc(d.name)}. Until then, scoring is general.`;
  } else html = have.length ? "" : `No mission rules for this game yet, so scoring advice and simulated victory points are marked <span class="gtag t-unverified">Unverified</span>.`;
  el.innerHTML = html + (have.length ? ` <span class="src">Your added rules: ${have.map(esc).join(", ")}.</span>` : "");
}
async function saveMission() {
  const db = await DBP, st = $("#mr-st"), name = $("#mr-name").value.trim() || "core";
  let text = $("#mr-text").value.trim(); const f = $("#mr-file").files[0];
  if (f) text = await f.text();
  if (!text) { st.textContent = "Paste or choose a file with the rules text first."; return; }
  const doc = {game: GAME, name, text: text.slice(0, 200000), updated: new Date().toISOString()};
  MRULES[mrId(GAME, name)] = doc;
  if (db) { try { await db.doc("missions/" + mrId(GAME, name)).set(doc); st.textContent = `Saved rules for ${name}.`; } catch (e) { st.textContent = "Couldn't save (" + (e.code || e.message) + ")."; } }
  else st.textContent = "Saved for this session only (sign in to keep it).";
  $("#mr-text").value = ""; $("#mr-file").value = ""; missionStatus(); missionList();
}
function missionList() {
  const el = $("#mr-list"); if (!el) return;
  const mine = Object.values(MRULES).filter(x => x.game === GAME);
  el.innerHTML = mine.length ? mine.map(x => `<li><b>${esc(x.name)}</b> <span class="src">${Math.round(x.text.length / 1000)}k characters · updated ${esc(String(x.updated).slice(0, 10))}</span> <button type="button" class="lnk" data-mr-edit="${esc(x.name)}">Edit</button> ${x.stored && typeof WHSavedItems !== "undefined" ? WHSavedItems.button("missions", mrId(GAME, x.name), x.name) : ""}</li>`).join("") : `<li class="src">None yet.</li>`;
}
async function initMissions() {
  $("#mr-save").addEventListener("click", saveMission);
  $("#mr-list").addEventListener("click", e => { const b = e.target.closest("[data-mr-edit]"), x = b && MRULES[mrId(GAME, b.dataset.mrEdit)]; if (!x) return;
    $("#mr-name").value = x.name; $("#mr-text").value = x.text; $("#mr-st").textContent = `Editing ${x.name}. Save to replace it.`; $("#mr-text").focus(); });
  loadDeck().then(() => missionStatus());
  ["#ma", "#mb", "#lay"].forEach(id => $(id).addEventListener("input", missionStatus)); ["#fa", "#fb"].forEach(id => $(id).addEventListener("change", missionStatus));
  missionStatus(); missionList();
  const db = await DBP; if (!db) return;
  db.collection("missions").onSnapshot(s => { Object.keys(MRULES).forEach(k => { if (MRULES[k].stored) delete MRULES[k]; }); s.docs.forEach(d => MRULES[d.id] = {...d.data(), stored: true}); missionStatus(); missionList(); });
}

// ---------- grounding tags ----------
const GROUND_RULES = `SOURCE TAGS (required): end every factual claim or bullet with one tag saying where it comes from:
[Rule] the official rules/datasheets given here; [Maths] dice maths you can reproduce from the profiles; [Data] the tournament statistics given here;
[List] the real tournament lists given here; [Mission] the mission rules given here; [Judgement] your own expert reasoning;
[Unverified] anything from memory that is not in the material given (for example mission scoring when no mission rules are provided).
Never present [Judgement] or [Unverified] content as fact.`;
const TAGS = {Rule: "rule", Maths: "maths", Data: "data", List: "list", Mission: "mission", Judgement: "judgement", Unverified: "unverified"};
const TAG_TITLES = {rule: "From the official rules or datasheets", maths: "Dice maths from the profiles", data: "From tournament statistics", list: "From real tournament lists", mission: "From the mission rules you added", judgement: "Claude's reasoning, not a fact", unverified: "Not in the material given; may be wrong"};
function tagifyEl(root) {
  if (!root) return;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {acceptNode: n => /\[(Rule|Maths|Data|List|Mission|Judgement|Unverified)\]/.test(n.nodeValue) && !n.parentElement.closest(".gtag,textarea,script,style") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT});
  const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const n of nodes) {
    const frag = document.createDocumentFragment();
    n.nodeValue.split(/(\[(?:Rule|Maths|Data|List|Mission|Judgement|Unverified)\])/).forEach(part => {
      const m = part.match(/^\[(\w+)\]$/);
      if (m && TAGS[m[1]]) { const sp = document.createElement("span"); sp.className = "gtag t-" + TAGS[m[1]]; sp.textContent = m[1]; sp.title = TAG_TITLES[TAGS[m[1]]]; frag.appendChild(sp); }
      else if (part) frag.appendChild(document.createTextNode(part));
    });
    n.replaceWith(frag);
  }
}
function watchTags(sel) {
  const el = document.querySelector(sel); if (!el) return;
  let busy = false;
  new MutationObserver(() => { if (busy) return; busy = true; requestAnimationFrame(() => { tagifyEl(el); busy = false; }); }).observe(el, {childList: true, subtree: true, characterData: true});
  tagifyEl(el);
}
const TAG_LEGEND = () => `<p class="legend glegend">${Object.entries(TAGS).map(([k, v]) => `<span class="gtag t-${v}" title="${TAG_TITLES[v]}">${k}</span>`).join(" ")} where each claim comes from (hover for meaning)</p>`;

// ---------- worldwide meta on the page ----------
async function renderMetaPanel() {
  const el = $("#kte-meta"); if (!el) return;
  const m = await loadMeta(), f = $("#kte-f").value, x = metaFor(f, m);
  if (!x) { el.innerHTML = `<p class="empty">No worldwide results for ${esc(f)} in the Listhammer data.</p>`; return; }
  const s = x.stats, mt = x.matchups.filter(z => z.wr != null && z.games >= 15).sort((a, b) => b.wr - a.wr);
  const mrow = z => `<tr><td>${esc(z.vs)}</td><td class="num">${pct(z.wr)}</td><td class="num">${z.diff != null ? (z.diff > 0 ? "+" : "") + z.diff : "—"}</td><td class="num">${z.games}</td></tr>`;
  el.innerHTML = `<h3>Worldwide results <span class="gtag t-data">Data</span></h3>
    <p class="src">${esc(m.source)} · ${esc(s.range || "")} · ${s.events ? s.events + " events" : ""}</p>
    <div class="stat"><div>${pct(s.wr)}<small>Win rate</small></div><div>${s.games}<small>Games</small></div><div>${s.players}<small>Players</small></div><div>${s.x0} / ${s.x1}<small>5-0s / 4-1s</small></div><div>${s.wins}<small>Event wins</small></div></div>
    <div class="grid2" style="margin-top:10px">
      <div class="card"><h3>${GAME === "aos" ? "Battle formations" : "Detachment combinations"}</h3><table><thead><tr><th></th><th class="num">Share</th><th class="num">Win rate</th></tr></thead><tbody>${x.combos.slice(0, 8).map(c => `<tr><td>${esc(c.detachments.join(" + "))}</td><td class="num">${pct(c.field)}</td><td class="num">${c.wr != null ? pct(c.wr) : "—"}</td></tr>`).join("")}</tbody></table></div>
      <div class="card"><h3>Matchups (15+ games)</h3><div class="scroll"><table><thead><tr><th>Into</th><th class="num">Win</th><th class="num">Avg VP diff</th><th class="num">Games</th></tr></thead><tbody>${mt.slice(0, 5).map(mrow).join("")}${mt.length > 10 ? `<tr><td colspan="4" class="src">…</td></tr>` : ""}${mt.slice(-5).map(mrow).join("")}</tbody></table></div></div>
    </div>
    <h3>Real winning lists <span class="gtag t-list">List</span></h3>
    <div style="display:grid;gap:8px">${x.lists.map((L, i) => `<div class="card"><b>${esc(L.record)}</b> · ${esc(L.event)} · ${esc(L.date)} · ${esc([...L.detachments, L.disposition].filter(Boolean).join(", "))}
      <p class="src">${L.rounds.map(r => `${esc(r.res)} vs ${esc(r.vs)} ${esc(r.vp)}`).join(" · ")}</p>
      <div class="tools"><button type="button" class="lnk" data-loadlist="${i}|a">Load as Army A</button><button type="button" class="lnk" data-loadlist="${i}|b">Load as Army B</button></div>
      <details><summary class="src">Show the list</summary><pre class="listtxt">${esc(L.text)}</pre></details></div>`).join("")}</div>
    <p class="src">Player names removed. Lists link back to their source on <a href="https://listhammer.info/factions/${esc(x.slug)}" target="_blank" rel="noopener">Listhammer</a>.</p>`;
  el.querySelectorAll("[data-loadlist]").forEach(b => b.addEventListener("click", async () => {
    const [i, side] = b.dataset.loadlist.split("|"), L = x.lists[+i];
    $("#f" + side).value = f; await fillDets($("#d" + side), f, L.detachments.join(" + "));
    if (L.disposition) $("#m" + side).value = L.disposition;
    $("#l" + side).value = L.text; LASTLIST[side] = null; ATTACH[side] = {};
    await refreshMatches(); render(); location.hash = "#predict";
  }));
}
async function metaEvidence(s) { // one line for Lists and analysis
  const m = await loadMeta(), a = metaFor(s.fa, m), b = metaFor(s.fb, m), h = metaMatchup(s.fa, s.fb, m);
  if (!a && !b) return "";
  return `<p class="src" style="margin-top:8px"><b>Worldwide (Listhammer, ${esc(m.range || "last 4 weeks")}):</b> ${a ? `${esc(s.fa)} ${pct(a.stats.wr)} over ${a.stats.games} games` : ""}${a && b ? "; " : ""}${b ? `${esc(s.fb)} ${pct(b.stats.wr)} over ${b.stats.games}` : ""}${h ? `; head to head ${esc(s.fa)} ${h.wr != null ? pct(h.wr) : "n/a"} in ${h.games} games${h.games < 10 ? " (too few to trust)" : ""}` : ""}. <span class="gtag t-data">Data</span></p>`;
}

// ---------- 11th edition core rules (our own summary; tag [Rule]) ----------
const CORE_RULES_40K = `CORE RULES, WARHAMMER 40,000 11TH EDITION (summarised from Wahapedia's core rules page, plus the December 2026 balance update as previewed on Warhammer Community; checked 2026-11-29, update read 2026-12-09, falling back and Move "-" 2026-12-22; tag [Rule]):
- Attack sequence: hit roll D6 vs BS/WS (unmodified 1 fails, unmodified 6 is a critical hit and always hits). Wound roll: S >= 2xT 2+, S > T 3+, S = T 4+, S < T 5+, S <= half T 6+ (unmodified 1 fails, unmodified 6 is a critical wound). Save: D6 modified by AP must reach Sv; an invulnerable save is rolled unmodified against InSv. Each failed save inflicts the weapon's D; excess damage is lost. Mortal wounds each remove 1 wound; normal damage is resolved before mortal wounds. BS/WS can't be better than 2+ or worse than 6+; D can't go below 1.
- Allocation (new): the defender splits the unit into allocation groups (one per CHARACTER, one per set of identical other models); non-character groups go first, so an attached character is hit last.
- Benefit of cover: worsens the attacker's BS by 1 for ranged attacks. A unit has it if every model is INFANTRY/BEASTS/SWARM within a terrain area, or it is not fully visible because of terrain or an obscuring area. Stealth (every model) gives the benefit of cover. Ignores Cover cancels terrain cover but, since the December 2026 balance update, not the benefit of cover that Stealth gives. Abilities that give nearby units Stealth (auras such as a Daemon Prince's) now work only while that unit is more than 12" from the enemy unit shooting; a unit's own Stealth is unchanged. Indirect Fire targets always have cover. Plunging Fire: +1 BS for a firer on terrain 3"+ high (or TOWERING) against a target within 12".
- Movement (December 2026 update): in a Normal or Advance move (including reactive ones) MONSTER and VEHICLE models can move through friendly MONSTER and VEHICLE models, never enemy ones. INFANTRY, BEASTS, SWARM and MOBILE models can move horizontally through dense terrain features.
- Hidden: INFANTRY/BEASTS/SWARM in a dense terrain area that made no ranged attack this or last turn can only be seen within 15" (12" if gone to ground).
- Indirect Fire: can target unseen units; no hit re-rolls; unmodified 1-5 miss (1-3 if the unit stayed still and a friendly unit can see the target).
- Weapon abilities: Lethal Hits (critical hit may auto-wound); Sustained Hits X (critical hit scores X extra hits); Devastating Wounds (critical wound becomes mortal wounds equal to D, max one model per critical wound); Anti-X Y+ (unmodified wound roll of Y+ is critical against keyword X); Twin-linked (re-roll wounds); Torrent (auto-hit); Blast (+1 attack per 5 target models); Melta X (+X damage within half range); Rapid Fire X (+X attacks within half range); Heavy (+1 to hit if unengaged, not set up this turn and no model moved more than 3"); Lance (+1 to wound after a charge move); Precision (may allocate to a visible CHARACTER in the unit); Hazardous (after attacking, a hazard roll per weapon: 1-2 = 1 mortal wound, 3 for MONSTER/VEHICLE); Pistol/Close-Quarters (can shoot while engaged); Assault (can shoot after advancing); Extra Attacks (used in addition to another melee weapon).
- Unit abilities: Feel No Pain X+ (roll per wound lost); Lone Operative (unless attached, can't be seen beyond 12"); Deep Strike (arrive from reserves more than 8" from enemies, even in their deployment zone); Infiltrators (deploy more than 8" from the enemy zone and units); Scouts X" (pre-battle move up to X", ending more than 8" from enemies); Deadly Demise X (on death roll a 6: X mortal wounds to each unit within 6"); Damaged X (at X or fewer wounds, -1 to hit); Firing Deck X (up to X embarked models lend one ranged weapon each to the transport's shooting; those units can't shoot); Super-heavy Walker (moves through models and terrain up to 4" high; since December 2026 that includes enemy MONSTER and VEHICLE models but never enemy TITANIC models).
- Leader and Support: before the battle a LEADER and a SUPPORT unit can each attach to a bodyguard unit (normally one of each per bodyguard). Only datasheets that list the bodyguard can lead it. Surviving leaders keep leading after the last bodyguard dies. Remove grants and keywords from lost members. Use the highest Toughness among surviving bodyguards or, when none remain, surviving leaders and supports.
- Objectives: add up OC of models within 3" (5" vertical) of a marker; higher total controls it; a tie leaves it uncontrolled unless it was secured, and a secured objective stays yours until the opponent's level of control is higher at the end of a phase.
- Battle-shock: before other Command abilities and scoring, test your units already Battle-shocked or at or below half starting strength (models in the original attached group, wounds for one-model units). On 2D6 meeting or beating the best surviving Ld they clear Battle-shock. Failure removes control, own stratagem targeting and the ability to start actions until a pass.
- Transports: capacity is on the datasheet. Embark by ending a move within 3". Rapid exit within 3" after a normal move precludes a charge. Tactical exit within 3" before the carrier moves or from a stationary carrier allows a normal move and charge. Combat disembark within 6" imposes Battle-shock and prevents a charge. If the transport dies, passengers emergency-disembark with a hazard roll per model, are battle-shocked and can't charge; since December 2026 each model must be set up within 3" of the transport where possible (before, within 6").
- Strategic reserves: up to 50% of the points limit; arrive from battle round 2 within 6" of an edge and more than 8" from enemies; not in the enemy deployment zone before round 3; units still in reserve at the end of round 3 are destroyed (some exceptions).
- Falling back (09.07): an engaged unit moves up to its M and must end unengaged. Ordered Retreat goes round enemy models and is not allowed while Battle-shocked. Desperate Escape can move through enemy models, with a hazard roll for each model in the unit, and a Battle-shocked unit also takes a battle-shock roll. A unit that fell back cannot shoot, charge or start an action until the end of the turn.
- A model with M "-" can be set up but otherwise cannot be moved (02.02). Line of sight runs from any part of one model to any part of the other (06.01); terrain adds further rules.
- Charges: a unit within 12" of an enemy that didn't advance or fall back rolls 2D6 and then picks targets within that distance. Engagement range is 2" horizontally and 5" vertically. Units that charged have Fights First; the active player starts the Fights First sequence, then the next player in alternation starts remaining fights; all pile-ins happen before fighting and all consolidations after. Heroic Intervention at the end of the opposing Charge phase: 1CP Leap to Defend against enemies that charged; 2CP Into the Fray against any eligible enemy within 6 inches, charge result capped at 6. Check unengaged, not battle-shocked, vehicle Character/Walker restriction, rapid disembark restriction and CP. Select charge targets within the rolled distance, not roll plus engagement range. Precision selects a visible CHARACTER allocation group at the allocation step; return to ordinary allocation when destroyed.
- Snap Shooting (used for reactions like overwatch): one visible enemy within 24"; hits only on unmodified 6s, which are not critical; no hit re-rolls.
- Not confirmed in our sources: the maximum size of hit and wound roll modifiers (the page's maths assumes ±1, as in 10th edition) and generic damage-reduction rules (apply only what a datasheet says).`;
// What the faction data includes. An export dated on or after the December 2026 update carries it, except for the
// factions listed in rules/index.json 40k.not_yet_on_wahapedia; an older export may still carry newer points (points_update).
function dataNote(idx) {
  const s = idx && idx["40k"];
  if (!s) return "";
  const date = String(s.last_update || "").slice(0, 10), not = (s.not_yet_on_wahapedia || []).join(", ");
  const missions = " Mission changes from that update (Determined Acquisition scoring, map layouts, Force Disposition pairings) are not in the page's data: say so when one could matter.";
  if (date >= "2026-12-09")
    return `\n- FACTION DATA: datasheets, points, army rules, detachments and stratagems come from Wahapedia's export of ${date}, which includes the December 2026 balance update (for example Strategic Commander on datasheets)${not ? `, except for ${not}: Wahapedia had not updated them yet, so their data predates the update; say so when it could matter and do not guess the new wording or points` : ""}.` + missions;
  const pu = s.points_update, pd = pu ? String(pu.date || "").slice(0, 10) : "", pn = pu ? (pu.not_yet_on_wahapedia || []).join(", ") : "";
  return `\n- December 2026 balance update not yet in the page's faction data: datasheets, army rules, detachments and stratagems come from an older Wahapedia export (${date}), so that update's faction rule changes and its new Strategic Commander CP ability are missing. Where a REPORTED CHANGES block is given, use it as [Unverified] notes on what changed; otherwise say so when one of those could matter. Do not guess the new wording or points.` +
    (pu ? `\n- POINTS: unit, enhancement and detachment points come from Wahapedia's export of ${pd}, which includes the December 2026 balance update's points${pn ? ` except for ${pn}, which Wahapedia had not updated yet (their points are still the older ones)` : ""}.` : "") + missions;
}
// ---------- Age of Sigmar 4th edition core rules (our own summary; tag [Rule]) ----------
// Read from Wahapedia's AoS core rules page with Bryan's OK (core and magic 2026-12-07/09; commands, battle round,
// fighting, objectives and army composition 2026-12-17). The dice maths the page does follows the same rules (calc.js).
const CORE_RULES_AOS = `CORE RULES, WARHAMMER AGE OF SIGMAR 4TH EDITION WITH THE GENERAL'S HANDBOOK 2026-27 (summarised from Wahapedia's core rules page, read 2026-12-07 to 2026-12-17; tag [Rule]):
- Battle round: in round 1 the player who finished deploying first picks who takes the first turn; from round 2 a roll-off (the priority roll) decides, ties going to whoever chose first last round, so the same player can take two turns in a row (a double turn). The underdog is the player with fewer VP at the start of the round (none if tied). A player with more regiments than the opponent can re-roll one priority roll per battle.
- Command points: 4 each per battle round, +1 for the underdog, +1 for the player with fewer auxiliary units; unspent CP are lost at the end of the round. One command per unit per phase; each command once per army per phase. The ten core commands are listed under RULES IN PLAY.
- Turn: 7 phases; in each, the active player uses abilities first, then the opponent. Abilities are declared, then reactions alternate starting with the player using the ability, then the effect resolves. A unit can use only 1 CORE ability per phase and the same ability once per phase.
- Combat range is 3" horizontally from every model; units within each other's combat range and visible to each other are in combat. Normal move: up to Move, never into combat. Run: Move + D6, never into combat, and the unit cannot charge (or shoot, unless a rule allows) that turn. Retreat: D3 mortal damage to the retreating unit, move up to Move through enemy combat ranges, ending outside them. FLY ignores models, terrain and combat ranges while moving.
- Charge: a unit not in combat that did not run or retreat rolls 2D6 and moves up to that many inches, ending within 1/2" of a visible enemy unit. Pile-in: each model moves up to 3", may end in combat ranges.
- Fighting: in the combat phase, non-FIGHT abilities first, then players alternate picking a unit to fight, starting with the active player; every unit in combat must fight. STRIKE-FIRST units in combat at the start of the phase fight before others; STRIKE-LAST units fight after all others; a unit with both has neither.
- Attacks: hit roll (unmodified 1 fails, unmodified 6 is a critical hit), wound roll, save roll modified by Rend; hit and wound modifiers are capped at ±1; a save cannot be improved by more than +1 in total, while Rend is not capped. Ward rolls are made for each damage point, mortal damage included. Damage carries over to the next model; mortal damage ignores hit, wound and save rolls.
- Weapon abilities: Anti-X (+1 Rend, cumulative); Charge (+1 Damage if the unit charged); Companion (not affected by friendly modifiers to hit, wound or characteristics unless a rule names Companion weapons; negative modifiers still apply); Crit (2 Hits), Crit (Auto-wound), Crit (Mortal) (mortal damage equal to Damage, the attack sequence ends); Shoot in Combat. A weapon with more than one critical-hit ability uses one, picked before attacking.
- Guarded Hero: a HERO that is not a MONSTER or WAR MACHINE within combat range of a friendly non-HERO unit gives -1 to hit to shooting attacks that target it; if it is INFANTRY it can't be targeted by shooting from more than 12" away.
- Healing: Heal (N) removes N damage points. Returned models are set up in coherency and only in combat with units their unit is already fighting.
- Objectives: a model contests an objective within its combat range; each unit counts toward one objective. Add the Control of contesting models (a unit's score is at least 1); the higher army score gains control, which holds until the opponent gains it (no tie-break: equal scores change nothing). Control is checked after deployment and at the end of every turn, then the active player scores. Terrain features are controlled the same way but are lost when no unit contests them.
- Army composition: 1 to 5 regiments, each a HERO plus up to 3 non-HERO units that the hero's battle profile allows (the general's regiment up to 4); a WARMASTER must be the general. Reinforced units have twice the minimum size and cost twice the points (not single models, not UNIQUE units). UNIQUE units once per army and never with enhancements. One Regiment of Renown at most. Auxiliary units: any number, +20 points per auxiliary unit after the first, cumulative. One enhancement from each enhancement table (heroic traits, artefacts and so on), never the same one twice, never two of a type on one unit. One spell lore, one prayer lore and one manifestation lore. Up to 2 battle tactic cards.`;
const coreRules = () => GAME === "aos" ? CORE_RULES_AOS : CORE_RULES_40K + dataNote(typeof IDX !== "undefined" ? IDX : null);

// ---------- worldwide edition data (Listhammer, GTs + RTTs since the last balance update) ----------
// Balance updates newer than a data collection are named on the page, so a forecast never claims to reflect rules it predates.
const BALANCE_UPDATES = {"40k": [{date: "2026-12-09", name: "December 2026 balance update"}], aos: []};
function worldPeriod(g, m) {
  const base = m && m.period ? m.period : "since the last balance update";
  const later = m && m.collected ? (BALANCE_UPDATES[g] || []).filter(u => u.date > m.collected) : [];
  return later.length ? `${base}; collected ${m.collected}, before the ${later[later.length - 1].name}, so it does not reflect those changes` : base;
}
const WORLD = {}, WORLD_SYNC = {};
async function loadWorld(g = GAME) {
  if (!(g in WORLD)) WORLD[g] = fetch(`meta_world_${g}.json`).then(r => r.ok ? r.json() : null).then(j => (WORLD_SYNC[g] = j)).catch(() => null);
  return WORLD[g];
}
const SM_CHAPTERS = ["Ultramarines", "Imperial Fists", "Iron Hands", "Raven Guard", "Salamanders", "White Scars", "Crimson Fists", "Black Templars"];
function worldFor(f, g = GAME) {
  const W = WORLD_SYNC[g]; if (!W || !f) return null;
  const k = x => String(x).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z']/g, "");
  const hit = Object.keys(W.factions).find(x => k(x) === k(f)) || Object.keys(W.factions).find(x => k(x).replace(/s$/, "") === k(f).replace(/s$/, "")) || (SM_CHAPTERS.includes(f) && f !== "Black Templars" ? "Space Marines" : null);
  return hit && W.factions[hit] ? {name: hit, ...W.factions[hit]} : null;
}
// Validated on German Herald games it never saw (see "How accurate"): worldwide head-to-head, shrunk toward the faction-level estimate.
function worldForecast(fa, fb, draw = 0.03, g = GAME) {
  const a = worldFor(fa, g), b = worldFor(fb, g); if (!a || !b || !a.wr || !b.wr) return null;
  const lg = p => Math.log(p / (1 - p)), sg = x => 1 / (1 + Math.exp(-x));
  const pf = sg(lg(a.wr) - lg(b.wr));
  const h = a.name === b.name ? null : a.matchups.find(m => m.vs === b.name);
  const k = 30, pm = h && h.wr != null && h.games ? (h.wr * h.games + pf * k) / (h.games + k) : pf;
  const p0 = a.name === b.name ? 0.5 : pm;
  // player skill (optional): logit shift fitted walk-forward on German Herald games (tools/skill_check.py)
  const sk = skillShift(g); const p = sk ? sg(lg(Math.min(Math.max(p0, 1e-3), 1 - 1e-3)) + sk.shift) : p0;
  return {A: p * (1 - draw), B: (1 - p) * (1 - draw), draw, pf, h, a, b, p0, sk};
}
const SKILL = {"40k": {b: 6.967, levels: {low: 1477.3, typ: 1501.6, strong: 1527.8, vstrong: 1555.4, elite: 1588.7},
  labels: {low: "developing (bottom quarter)", typ: "typical club player", strong: "strong (top quarter)", vstrong: "very strong (top 10%)", elite: "elite (top 3%)"},
  check: {n: 2207, acc: 0.6322, acc_world: 0.581, brier: 0.4748, brier_world: 0.5115, players: 874, checked: "2026-11-29"}}};
function skillShift(g = GAME) {
  const S = SKILL[g], ea = document.getElementById("ska"), eb = document.getElementById("skb"); if (!S || !ea || !eb) return null;
  const a = ea.value, b = eb.value; if (!a && !b) return null;
  const ra = S.levels[a || "typ"], rb = S.levels[b || "typ"];
  return {shift: S.b * (ra - rb) / 400, a: a || "typ", b: b || "typ", la: S.labels[a || "typ"], lb: S.labels[b || "typ"]};
}
// Results of tools/world_check.py (walk-forward on German Herald games from 2026-10-01; worldwide data shares no games with them).
const WORLD_CHECK = {"40k": {n: 2323, acc: 0.5738, acc_army: 0.5292, acc_base: 0.5, brier: 0.5118, brier_army: 0.5219, brier_base: 0.5252, checked: "2026-11-29"}};
// Results of tools/forecast_check.py on the December 2026 Herald events: the forecasts as published on 2026-11-29, scored without refitting.
const FRESH_CHECK = {
  "40k": {dates: "29 Nov to 20 Dec 2026", world: {right: 187, of: 335, lo: 0.505, hi: 0.611}, german: {right: 164, of: 337}, brier: 0.5203, brier_even: 0.5301,
    note: "On the games since the 9 December balance update alone the worldwide forecast picked 110 of 211 (52%), too few to say whether it still helps."},
  aos: {dates: "28 Nov to 20 Dec 2026", world: {right: 56, of: 104, lo: 0.443, hi: 0.634}, german: {right: 41, of: 104}, brier: 0.5123, brier_even: 0.5185,
    note: "Too few games to tell either forecast from a coin flip."}};
