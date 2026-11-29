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
function fdOf(x) { const d = deck(); if (!d || !x) return null; return d.force_dispositions.find(f => norm(f) === norm(x)) || null; }
function primaryFor(mine, theirs) { const d = deck(), a = fdOf(mine), b = fdOf(theirs); return d && a && b ? d.matrix[a][b] : null; }
function primaryText(name) {
  const d = deck(); if (!d || !d.primaries[name]) return "";
  return d.primaries[name].map(l => `  - ${l.when}: ${l.what}${l.vp ? " = " + l.vp + "VP" : ""}`).join("\n");
}
function deckBlock(s) {
  const d = deck(); if (!d) return "";
  const pa = primaryFor(s.ma, s.mb), pb = primaryFor(s.mb, s.ma);
  const side = (lbl, fd, ofd, p) => p ? `${lbl}: Force Disposition ${fdOf(fd)} into ${fdOf(ofd)}, so its PRIMARY MISSION is ${p}:\n${primaryText(p)}`
    : `${lbl}: primary mission unknown (Force Disposition ${fd ? `"${fd}" not recognised` : "not given"}; both players' dispositions decide it).`;
  return `MISSION RULES (${d.name}; ${d.source}) — tag scoring claims [Mission]:
${d.structure.map(x => "- " + x).join("\n")}
- Caps: ${d.caps}
${side("Army A", s.ma, s.mb, pa)}
${side("Army B", s.mb, s.ma, pb)}
Secondary missions (each player plays Tactical or Fixed; which cards are drawn is not known in advance, so reason about which ones each list can score well or deny):
${Object.entries(d.secondaries).map(([k, v]) => `  - ${k}: ${v}`).join("\n")}
${s.lay ? `Deployment/terrain given: ${s.lay}.` : "Deployment card not given."}
Known gaps in this summary: ${d.uncertain.join(" ")}`;
}
const mrId = (g, name) => g + "-" + slug(name || "core");
function missionBlock(s) {
  const core = MRULES[mrId(GAME, "core")], a = s.ma && MRULES[mrId(GAME, s.ma)], b = s.mb && MRULES[mrId(GAME, s.mb)];
  const parts = [core && `== Core scoring / season rules ==\n${core.text.slice(0, 25000)}`, a && `== ${s.ma} (Army A) ==\n${a.text.slice(0, 20000)}`, b && s.mb !== s.ma && `== ${s.mb} (Army B) ==\n${b.text.slice(0, 20000)}`].filter(Boolean);
  const built = deckBlock(s);
  const user = parts.length ? `MISSION AND SCORING RULES ADDED BY THE USER (authoritative; where they differ from the summary below, follow these; tag scoring claims [Mission]):\n${parts.join("\n\n")}` : "";
  if (user || built) return [user, built].filter(Boolean).join("\n\n");
  return `MISSION AND SCORING RULES: none provided. You do not reliably know this edition's mission scoring, so every claim about how many points something scores, battle tactics or secondary cards must be tagged [Unverified].`;
}
function missionStatus() {
  const s = state(), el = $("#mr-status"); if (!el) return;
  const have = [["core", "core rules"], [s.ma, s.ma], [s.mb, s.mb]].filter(([k]) => k && MRULES[mrId(GAME, k)]).map(([, l]) => l);
  const d = deck(), pa = primaryFor(s.ma, s.mb), pb = primaryFor(s.mb, s.ma);
  const card = (f, fd, ofd, p) => `<div class="card mcard"><small class="src">${esc(f)} · ${esc(fdOf(fd) || "?")} into ${esc(fdOf(ofd) || "?")}</small><h3>${esc(p)} <span class="gtag t-mission">Mission</span></h3>
    <table><tbody>${d.primaries[p].map(l => `<tr><td class="src">${esc(l.when)}</td><td>${esc(l.what)}</td><td class="num"><b>${esc(l.vp)}</b></td></tr>`).join("")}</tbody></table></div>`;
  let html = "";
  if (d) {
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
  el.innerHTML = mine.length ? mine.map(x => `<li><b>${esc(x.name)}</b> <span class="src">${Math.round(x.text.length / 1000)}k characters · updated ${esc(String(x.updated).slice(0, 10))}</span></li>`).join("") : `<li class="src">None yet.</li>`;
}
async function initMissions() {
  $("#mr-save").addEventListener("click", saveMission);
  loadDeck().then(() => missionStatus());
  ["#ma", "#mb"].forEach(id => $(id).addEventListener("input", missionStatus)); ["#fa", "#fb"].forEach(id => $(id).addEventListener("change", missionStatus));
  missionStatus(); missionList();
  const db = await DBP; if (!db) return;
  db.collection("missions").onSnapshot(s => { s.docs.forEach(d => MRULES[d.id] = d.data()); missionStatus(); missionList(); });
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
async function metaEvidence(s) { // one line for the Matchup tab
  const m = await loadMeta(), a = metaFor(s.fa, m), b = metaFor(s.fb, m), h = metaMatchup(s.fa, s.fb, m);
  if (!a && !b) return "";
  return `<p class="src" style="margin-top:8px"><b>Worldwide (Listhammer, ${esc(m.range || "last 4 weeks")}):</b> ${a ? `${esc(s.fa)} ${pct(a.stats.wr)} over ${a.stats.games} games` : ""}${a && b ? "; " : ""}${b ? `${esc(s.fb)} ${pct(b.stats.wr)} over ${b.stats.games}` : ""}${h ? `; head to head ${esc(s.fa)} ${h.wr != null ? pct(h.wr) : "n/a"} in ${h.games} games${h.games < 10 ? " (too few to trust)" : ""}` : ""}. <span class="gtag t-data">Data</span></p>`;
}
