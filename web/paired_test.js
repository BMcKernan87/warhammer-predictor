/* The three- and five-Meganobz builds compared under the same conditions (burndown 23). The two presets differ in more than squad
 * size, so the size change is split from the other edits and measured on its own as well. ledger() and sizeOnly() are pure and work
 * on any two read lists; the page part runs through What if (whatif.js) and its five-round replays. Exposes WHPairedTest. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const signed = n => n > 0 ? "+" + n : n < 0 ? "−" + -n : "0";
  const BUILDS = ["ork3", "ork5"], SIZE = "Meganobz";
  // supplied points per unit in two read lists -> [{unit, delta, kind: size|added|removed|price, text}], the named size change first
  function ledger(before, after, size = SIZE) {
    const sum = m => { const o = new Map(); for (const e of m.found) { const r = o.get(e.unit.name) || {n: 0, models: 0, pts: 0, enh: [], unpriced: 0}; r.n++; r.models += e.models || 1; if (e.pts == null) r.unpriced++; r.pts += e.pts || 0; if (e.enh) r.enh.push(e.enh); o.set(e.unit.name, r); } return o; };
    const A = sum(before), B = sum(after), rows = [], none = {n: 0, models: 0, pts: 0, enh: [], unpriced: 0};
    for (const unit of new Set([...A.keys(), ...B.keys()])) {
      const a = A.get(unit) || none, b = B.get(unit) || none, delta = b.pts - a.pts, enh = a.enh.join() !== b.enh.join();
      if (!delta && a.n === b.n && a.models === b.models && !enh) continue;
      const kind = a.n < b.n ? "added" : a.n > b.n ? "removed" : a.models !== b.models ? "size" : "price";
      const why = kind === "size" ? `${a.models} to ${b.models} models` : kind === "added" ? `${b.n - a.n} more unit${b.n - a.n > 1 ? "s" : ""}` : kind === "removed" ? `${a.n - b.n} fewer unit${a.n - b.n > 1 ? "s" : ""}` : enh ? `${a.enh.join(", ") || "no enhancement"} to ${b.enh.join(", ") || "no enhancement"}` : "supplied price changed";
      rows.push({unit, delta, kind, why, known: !(a.unpriced || b.unpriced), main: unit === size && kind === "size"});
    }
    rows.sort((x, y) => y.main - x.main || Math.abs(y.delta) - Math.abs(x.delta));
    const add = xs => xs.reduce((t, r) => t + r.delta, 0);
    return {rows, main: rows.find(r => r.main) || null, size: add(rows.filter(r => r.main)), rest: add(rows.filter(r => !r.main)), net: add(rows), known: rows.every(r => r.known)};
  }
  // the lines of one unit: its own line and the bulleted or indented lines under it
  function block(text, at) { const L = text.split("\n"); let end = at + 1; while (end < L.length && /^\s*[•◦]|^\s+\S/.test(L[end])) end++; return [at, end]; }
  // the first list with only the named unit's block taken from the second
  function sizeOnly(before, a, after, b, size = SIZE) {
    const x = a.found.find(e => e.unit.name === size), y = b.found.find(e => e.unit.name === size); if (!x || !y || x.at == null || y.at == null) return null;
    const L = before.split("\n"), [i, j] = block(before, x.at), [k, l] = block(after, y.at); L.splice(i, j - i, ...after.split("\n").slice(k, l)); return L.join("\n");
  }
  // what the other edits give up and gain, from the measured lists; and a reason to change back that a few games can settle
  function tradeoff(L, before, after) {
    const lost = L.rows.filter(r => r.kind === "removed").map(r => r.unit), won = L.rows.filter(r => r.kind === "added").map(r => r.unit), d = k => after[k] - before[k];
    const oc = d("oc"), act = d("actions");
    return {text: `The bigger squad is paid for with ${lost.join(" and ") || "points elsewhere"}. ${won.length ? `You get another ${won.join(" and ")}: ` : ""}${signed(oc)} Objective Control and ${act ? `${signed(act)} unit${Math.abs(act) === 1 ? "" : "s"}` : "the same number of units"} able to do an action. ${lost.length ? `You lose ${lost.join(" and ")} as a second group that can counterattack or take a marker back.` : ""}`,
      hypothesis: `Five ${SIZE} with Nazdreg score more than three plus ${lost.join(" and ") || "the other units"}, because the charge they are sent on takes or clears a marker.`,
      reversal: `Over three games or more against the same army, count the turns when a second counterattacking unit was needed and missing. Go back to three ${SIZE} if that costs more VP than the two extra models earned.`};
  }
  // ---------- the page ----------
  const q = id => root.document.getElementById(id);
  const can = () => typeof GAME !== "undefined" && GAME === "40k" && !state().benchmark && BUILDS.every(id => (root.WHBuilds || []).some(b => b.id === id));
  const sideFor = () => state()["f" + q("wi-side").value] === "Orks" ? q("wi-side").value : ["a", "b"].find(k => state()["f" + k] === "Orks") || null;
  async function run(say) {
    const side = sideFor(); if (!side) { say("Set one army to Orks first."); return; }
    const [base, big] = BUILDS.map(id => root.WHBuilds.find(b => b.id === id)), other = side === "a" ? "b" : "a";
    if (!MATCH[other].found.length) { say("Add the opponent’s list first: both builds face the same one."); return; }
    say("Loading the two builds…");
    if (state()["l" + side].trim() !== base.text.trim()) await root.WHLearning.loadPreset(side, base.id);
    wiOpen(side); q("wi-text").value = big.text; WI.edited = true; await wiCompare();
    const W = WI.last; if (!wiActive(W)) return;
    const rules = await rulesFor("Orks"), before = matchUnits(rules, base.text, []), after = matchUnits(rules, big.text, []), L = ledger(before, after);
    const mid = sizeOnly(base.text, before, big.text, after); let step = null;
    if (mid) { try { step = await wiMeasure(side, mid, wiParse(side, mid, rules, []), W); } catch (_) { step = null; } }
    if (!wiActive(W)) return;
    const box = document.createElement("div"); box.id = "wi-paired"; q("wi-out").prepend(box); paint(box, W, L, step, base, big);
    // the same six games for both builds, three with each side going first
    const rounds = q("wi-rounds"), study = rounds?.querySelector("[data-round=study]"), go = rounds?.querySelector("[data-round=batch]");
    if (study && !study.hidden && go) { for (let d = study; d && d !== rounds; d = d.parentElement) if (d.tagName === "DETAILS") d.open = true; go.click(); follow(box, rounds, W); }
    say("");
  }
  function paint(box, W, L, step, base, big) {
    const s = state(), T = tradeoff(L, W.before, W.after), opp = s["f" + (W.side === "a" ? "b" : "a")];
    const cols = [["Three", W.before], ...(step ? [["Five, size only", step]] : []), ["Five, full list", W.after]];
    const rows = [["Points", "pts"], ["Units", "units"], ["Objective Control", "oc"], ["Units able to do an action", "actions"], ["Total wounds", "wounds"], [`${opp} units losing half their wounds or more on average`, "answered"], ["Your units losing half their wounds or more on average", "exposed"]];
    box.innerHTML = `<h3>Three or five Meganobz with Nazdreg</h3>
      <p><b>Held the same:</b> ${esc([opp + "’s list", s.ma && s.mb ? s.ma + " against " + s.mb : "no mission set", s.lay || "example map", "the same terrain and dice"].join(" · "))}</p>
      <ul class="plan">${L.rows.map(r => `<li><b>${signed(r.delta)} ${esc(r.unit)}</b> · ${esc(r.why)}${r.main ? " (the squad-size change)" : ""}</li>`).join("")}</ul>
      <p>Squad size ${signed(L.size)}, everything else ${signed(L.rest)}: net <b>${signed(L.net)} supplied points</b>. A result for the whole list is not a result for squad size alone.</p>
      <div class="scroll"><table class="pt-t"><thead><tr><th></th>${cols.map(c => `<th class="num">${esc(c[0])}</th>`).join("")}</tr></thead><tbody>${rows.map(([l, k]) => `<tr><td>${esc(l)}</td>${cols.map(c => `<td class="num">${c[1][k]}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${step && step.pts > 2000 ? `<p class="src">The middle column is ${step.pts} points, over the limit. It is there only to separate the two effects, not as a list to play.</p>` : ""}
      <h4>Going first and going second</h4><div data-paired-turns role="status"><p class="src">Playing six paired games on the map…</p></div>
      <h4>The trade <span class="gtag t-judgement">Judgement</span></h4><p>${esc(T.text)}</p>
      <label>What would make you change back?<textarea data-paired-reason maxlength="300">${esc(T.reversal)}</textarea></label>
      <div class="tools"><button type="button" class="go sm" data-paired-save>Save as a list test</button><span class="src" role="status" data-paired-st></span></div>`;
    box.querySelector("[data-paired-save]").onclick = e => {
      const x = root.WHRecord?.saveExperiment({game: "40k", faction: "Orks", title: "Nazdreg: three or five Meganobz", hypothesis: T.hypothesis, target: SIZE, before: base.text, after: big.text,
        context: `Against ${opp}${s.ma ? ", " + s.ma + " against " + s.mb : ""}`, reversal: box.querySelector("[data-paired-reason]").value});
      box.querySelector("[data-paired-st]").innerHTML = x ? 'Saved. Add what you see to it under <a href="#prepare">Prepare</a>, List experiments.' : "Write a reason first, or free some space in List experiments."; if (x) e.target.disabled = true;
    };
  }
  // the summary table of the paired games, copied up once they finish
  function follow(box, rounds, W, tries = 240) {
    const out = rounds.querySelector("[data-round=studyOutput]"), into = box.querySelector("[data-paired-turns]"); if (!box.isConnected || !out || !wiActive(W)) return;
    const table = out.querySelector("table");
    if (!table) { if (tries) setTimeout(() => follow(box, rounds, W, tries - 1), 250); else into.innerHTML = '<p class="src">The paired games did not finish. Run them under the five-round map below.</p>'; return; }
    into.replaceChildren(table.cloneNode(true)); into.insertAdjacentHTML("beforeend", '<p class="src">How often five scored more, the same or fewer points than three over three seeds each way, with automatic plans. Too few games to show which build is better. Open any pair on the map below.</p>');
  }
  function init() {
    const bar = q("wi-copy")?.closest(".coach-bar"); if (!bar || bar.querySelector("[data-paired]")) return;
    bar.insertAdjacentHTML("beforeend", '<button type="button" class="lnk" data-paired hidden>Compare three and five Meganobz with Nazdreg</button><span class="src" role="status" data-paired-msg></span>');
    const b = bar.querySelector("[data-paired]"), msg = bar.querySelector("[data-paired-msg]"), show = () => { b.hidden = !(can() && sideFor()); };
    b.onclick = async () => { b.disabled = true; try { await run(t => { msg.textContent = t; }); } catch (e) { msg.textContent = "Couldn’t compare the builds (" + (e.message || e) + ")."; } finally { b.disabled = false; } };
    q("whatif").addEventListener("toggle", show); q("wi-side").addEventListener("change", show); show();
  }
  const api = {BUILDS, ledger, sizeOnly, tradeoff, run, init};
  if (node) module.exports = api; else root.WHPairedTest = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
