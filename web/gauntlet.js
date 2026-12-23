/* One list against all eight practice opponents, and legal one-for-one swaps.
 *
 * Both parts rest on one measure, taken from the page's own dice maths (volleyDamage in army_breakdown.js / aos_play.js:
 * the expected share of a full-strength target that one unit removes in one activation, at its better of shooting and
 * fighting, capped at the whole unit):
 *   answer  = for each enemy unit, the average share of your best two units; averaged over their list by points
 *   exposed = the same measure for their units against yours
 * It ignores range, terrain, the mission, stratagems/commands and turn order, so it is a way to compare opponents and
 * swaps with each other, never a chance to win. The practice lists' points are not checked (portfolio.js NOTE).
 *
 * swaps() replaces one plain unit (not attached, not a transport, character, general, warlord or enhanced) with another unit of the
 * same army that fits the points, then keeps a swap only if the caller's legality check adds no new issue and no role
 * that a unit now covers goes missing. Exposes WHGauntlet. */
(function (root) {
  "use strict";
  const VERSION = "gauntlet-1";
  const cap = v => Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  const kw = (u, k) => (u && u.keywords || []).some(x => String(x).toUpperCase() === k);
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const tick = () => new Promise(r => setTimeout(r, 0));

  // ---------- the two games' engines behind one shape ----------
  function engine(game, deps = {}) {
    const aos = game === "aos", E = deps.engine || (aos ? root.WHAoS : root.WHArmyBreakdown), cache = new Map();
    let n = 0;
    return {
      units(match) {
        const list = aos ? E.unitFacts(match, "A", deps) : E.unitFacts(match, deps);
        return list.filter(U => !U.static && U.defence && U.defence.wounds > 0 && U.defence.status !== "flagged").map(U => {
          const key = "g" + (++n);
          const e = aos ? U.e : U.members[0];
          return {U, key, name: U.name, points: U.points, models: U.models, entry: e,
            single: aos ? !U.hero : U.lone && !U.character,
            holds: aos ? (U.control || 0) * (U.models || 1) : U.oc, move: U.move,
            defence: {...U.defence, key}};
        });
      },
      share(a, t) { return this.volley(a, t).best; },
      // the same share for shooting and for fighting on their own; reach = only ranged weapons that shoot at least this far
      volley(a, t, reach = 0) {
        let U = a.U, k = a.key + ">" + t.key;
        if (reach > 0) {
          const far = w => w.melee || (w.range || 0) >= reach;
          U = {...U, weapons: aos ? U.weapons.filter(far) : U.weapons.map(x => ({...x, list: x.list.filter(far)}))};
          k += ">" + (aos ? U.weapons.length : U.weapons.map(x => x.list.length).join(","));
        }
        if (cache.has(k)) return cache.get(k);
        let v = null;
        try { v = aos ? E.volleyDamage(U, t.defence, deps) : E.volleyDamage(U, U.members, t.defence, deps); } catch (_) { v = null; }
        const w = t.defence.wounds, r = {best: cap(v && v.share), ranged: cap(v && v.ranged / w), melee: cap(v && v.melee / w)};
        cache.set(k, r); return r;
      },
      tags(x) {
        try { return aos ? E.roleTags(x.U).tags : E.roleCoverage([x.U], []).units[0].tags; } catch (_) { return {}; }
      }
    };
  }

  // ---------- the measure ----------
  const weight = x => x.points > 0 ? x.points : 1;
  const mean2 = v => { let a = 0, b = 0; for (const x of v) { if (x > a) { b = a; a = x; } else if (x > b) b = x; } return (a + b) / 2; };
  function average(targets, valueOf) {
    let t = 0, w = 0; for (const x of targets) { t += weight(x) * valueOf(x); w += weight(x); }
    return w ? t / w : 0;
  }
  function summary(E, own, opp) {
    const vs = opp.map(T => ({name: T.name, value: mean2(own.map(U => E.share(U, T)))}));
    const at = own.map(U => ({name: U.name, value: mean2(opp.map(T => E.share(T, U)))}));
    const answer = average(opp, T => vs[opp.indexOf(T)].value), exposed = average(own, U => at[own.indexOf(U)].value);
    return {answer, exposed, gap: answer - exposed,
      hardest: vs.slice().sort((a, b) => a.value - b.value).slice(0, 2), fragile: at.slice().sort((a, b) => b.value - a.value).slice(0, 2)};
  }

  // opponents: [{id, plan, faction, match}]
  async function run(o, h = {}) {
    const E = o.E || engine(o.game, o.deps), own = E.units(o.match), rows = [], skipped = [];
    let last = Date.now(), done = 0;
    if (!own.length) return {rows, skipped, own, E, opp: []};
    const opp = o.opponents.map(p => ({...p, units: E.units(p.match)}));
    for (const p of opp) {
      if (!p.units.length) { skipped.push(p.plan + " · " + p.faction); continue; }
      for (const T of p.units) {
        for (const U of own) { E.share(U, T); E.share(T, U); }
        if (Date.now() - last > 40) { if (h.progress) h.progress((done + p.units.indexOf(T) / p.units.length) / opp.length); await tick(); last = Date.now(); if (h.stop && h.stop()) return null; }
      }
      done++;
      rows.push({id: p.id, plan: p.plan, faction: p.faction, ...summary(E, own, p.units)});
    }
    rows.sort((a, b) => a.gap - b.gap);
    return {rows, skipped, own, E, opp: opp.filter(p => p.units.length)};
  }

  // ---------- swaps ----------
  const EXCLUDE = ["CHARACTER", "EPIC HERO", "UNIQUE", "HERO", "FORTIFICATION", "FACTION TERRAIN", "MANIFESTATION"];
  function pool(rules, game) {
    return (rules && rules.units || []).filter(u => !EXCLUDE.some(k => kw(u, k)) && !/faction terrain|manifestation|endless spell|regiment of renown|legends/i.test(u.role || "")
      && !(u.abilities || []).some(a => /^support$/i.test(a.name || "")));
  }
  const rules = () => typeof module !== "undefined" && module.exports ? require("./army_rules.js") : root.WHArmyRules;
  // sizes a unit can be bought at, with the price of that copy
  function sizes(u, game, copy = 1) {
    if (game === "aos") { const c = num(u.stats && u.stats.Cost); return c > 0 ? [{models: num(u.stats.UnitSize) || 1, cost: c}] : []; }
    return (u.points || []).filter(p => /^\s*\d+ models?\s*$/i.test(p.models) && rules().rowApplies(p, copy) !== false).map(p => ({models: num(p.models) || 1, cost: num(p.cost)})).filter(p => p.cost > 0);
  }
  const lineFor = (c, game) => (game === "aos" || c.models === 1 ? "" : c.models + " ") + c.unit.name;
  // the list text with one unit's lines replaced; the nth identical line is the nth identical entry
  function replaceUnit(text, found, i, line) {
    const L = String(text || "").replace(/\r/g, "").split("\n"), clean = s => s.replace(/^[\s•·*◦+\-–]+/, "").trim();
    const want = clean(found[i].line || ""), nth = found.slice(0, i).filter(e => clean(e.line || "") === want).length;
    let seen = -1, at = -1;
    for (let k = 0; k < L.length; k++) if (want && clean(L[k]) === want && ++seen === nth) { at = k; break; }
    if (at < 0) return null;
    let end = at + 1; const indent = s => /^\s*/.exec(s)[0].length, b = /^\s*[•·*◦+\-–]/;
    // drop the replaced unit's own bullets (deeper than its line, or bullets under a line that has none)
    while (end < L.length && L[end].trim() && (indent(L[end]) > indent(L[at]) || (b.test(L[end]) && !b.test(L[at])))) end++;
    const lead = /^[\s•·*◦+\-–]*/.exec(L[at])[0];
    return [...L.slice(0, at), lead + line, ...L.slice(end)].join("\n");
  }

  /* o: {game, rules, text, match, result (from run), target: "all" | opponent id, limit, total, parse(text) -> match,
   *     check(match, text) -> [issue]}. Returns {swaps, tried} with the best swap for each unit first. */
  async function swaps(o, h = {}) {
    const {E, own} = o.result, game = o.game, opp = o.result.opp.filter(p => o.target === "all" || !o.target || p.id === o.target);
    if (!opp.length || !own.length) return {swaps: [], tried: 0};
    const spare = Math.max(0, (o.limit || 0) - (o.total || 0)), found = o.match.found;
    const out = own.filter(x => x.single && !kw(x.entry && x.entry.unit, "TRANSPORT") && x.points > 0 && x.entry && !x.entry.enh && !x.entry.warlord && x.entry.group == null && !x.entry.ally && x.entry.regiment !== "ror"
      && !(x.entry.unit.abilities || []).some(a => /^support$/i.test(a.name || "")));
    const dearest = Math.max(0, ...out.map(x => x.points)) + spare, cheapest = Math.min(...out.map(x => x.points));
    const cands = [];
    // Stock is shared by copies of the same unit. Only release the entry actually being replaced.
    const available = (u, models, outgoing) => !o.owned || (o.owned[u.name] || 0) >= models +
      found.reduce((n, e) => n + (e !== outgoing && e.unit.name === u.name ? e.models || 1 : 0), 0);
    for (const u of pool(o.rules, game)) for (const s of sizes(u, game, 1 + found.filter(e => e.unit.name === u.name).length)) {
      if (s.cost > dearest || s.cost < cheapest * .6) continue;
      if (o.owned && !out.some(x => available(u, s.models, x.entry))) continue;
      const m = o.parse(lineFor({unit: u, models: s.models}, game));
      if (!m || m.found.length !== 1 || m.found[0].unit.name !== u.name) continue;
      const x = E.units(m)[0]; if (!x) continue;
      cands.push({x: {...x, points: s.cost}, unit: u, models: s.models, cost: s.cost});
    }
    // shares of every candidate, in slices so that the page stays usable
    let last = Date.now();
    for (let i = 0; i < cands.length; i++) for (const p of opp) for (const T of p.units) {
      E.share(cands[i].x, T); E.share(T, cands[i].x);
      if (Date.now() - last > 40) { if (h.progress) h.progress(i / cands.length); await tick(); last = Date.now(); if (h.stop && h.stop()) return null; }
    }
    function score(list, rows = null) {
      let a = 0, e = 0;
      for (const p of opp) {
        const answer = average(p.units, T => mean2(list.map(U => E.share(U, T))));
        const exposed = average(list, U => mean2(p.units.map(T => E.share(T, U))));
        if (rows) rows.push({id: p.id, plan: p.plan, faction: p.faction, units: p.units.length, answer, exposed, gap: answer - exposed});
        a += answer; e += exposed;
      }
      return {answer: a / opp.length, exposed: e / opp.length};
    }
    const baseline = [];
    const base = score(own, baseline), seenOut = new Set(), tries = [];
    for (const x of out) {
      const id = x.name + "|" + x.models; if (seenOut.has(id)) continue; seenOut.add(id);
      const rest = own.filter(y => y !== x);
      for (const c of cands) {
        if (c.cost > x.points + spare || c.cost < x.points * .6 || (c.unit.name === x.name && c.models === x.models)) continue;
        if (!available(c.unit, c.models, x.entry)) continue;
        const s = score([...rest, c.x]); tries.push({x, c, answer: s.answer - base.answer, exposed: s.exposed - base.exposed, gain: s.answer - base.answer - (s.exposed - base.exposed)});
      }
      await tick(); if (h.stop && h.stop()) return null;
    }
    tries.sort((a, b) => b.gain - a.gain);
    const have = own.map(x => ({x, tags: E.tags(x)})), before = new Set(o.check(o.match, o.text)), kept = [], perOut = new Map(), perIn = new Map();
    for (const t of tries) {
      if (t.gain < .01 || kept.length >= 5) break;
      if (perOut.get(t.x.name) || (perIn.get(t.c.unit.name) || 0) >= 2) continue;
      const lost = have.find(y => y.x === t.x).tags, now = E.tags(t.c.x);
      if (Object.keys(lost).some(k => lost[k] && !now[k] && !have.some(y => y.x !== t.x && y.tags[k]))) continue;
      const i = found.indexOf(t.x.entry), text = replaceUnit(o.text, found, i, lineFor(t.c, game)); if (text == null) continue;
      const m = o.parse(text);
      // the edited text must read back as exactly this swap
      const fingerprint = e => e.unit.name + ":" + e.models;
      const want = found.map((e, k) => fingerprint(k === i ? t.c : e)).sort().join("|");
      if (!m || m.found.map(fingerprint).sort().join("|") !== want) continue;
      if (o.check(m, text).some(s => !before.has(s))) continue;
      perOut.set(t.x.name, 1); perIn.set(t.c.unit.name, (perIn.get(t.c.unit.name) || 0) + 1);
      // Only keep a full breakdown for the shortlist. Both columns use exactly the same sample.
      const after = [];
      score([...own.filter(y => y !== t.x), t.c.x], after);
      const matchups = baseline.map((b, j) => ({...b, before: b.gap, after: after[j].gap, delta: after[j].gap - b.gap}));
      const worst = matchups.reduce((w, r) => r.delta < (w ? w.delta : -1e-10) ? r : w, null);
      kept.push({matchups, worst, out: t.x.name, outModels: t.x.models, outPoints: t.x.points, in: t.c.unit.name, inModels: t.c.x.models, inPoints: t.c.cost, answer: t.answer, exposed: t.exposed, gain: t.gain,
        holds: t.x.holds != null && t.c.x.holds != null ? t.c.x.holds - t.x.holds : null, move: t.x.move != null && t.c.x.move != null ? [t.x.move, t.c.x.move] : null, text});
    }
    return {swaps: kept, tried: tries.length, base};
  }

  // ---------- the card ----------
  // Prepare remounts this single card when the page changes. Keep only its current refresh callback.
  let mounted = null;
  function refresh() {
    if (mounted?.host.isConnected) mounted.refresh();
    else mounted = null;
  }
  root.addEventListener?.("storage", e => { if (!e.key || e.key === "wh-collection-v1") refresh(); });
  const store = {}; // per game+side, so that a redraw of Prepare keeps the last result
  const pc = v => Math.round(v * 100) + "%";
  const pc1 = v => (v * 100).toFixed(1) + "%";
  const nm = (n, k) => (k > 1 ? k + " " : "") + n;
  const HOW = "For each unit in a list, the share the other side's best two units would remove in one activation each at full strength, averaged by points. No range, terrain, mission, stratagems or commands. It compares opponents with each other; it is not a chance to win.";
  function rowsHtml(r, esc) {
    return `<ol class="gl-rows">${r.rows.map(x => `<li><b>${esc(x.plan)}</b> · ${esc(x.faction)}
      <div class="src">You remove ${pc(x.answer)} · they remove ${pc(x.exposed)}</div>
      <div>Hardest for you: ${x.hardest.map(y => `${esc(y.name)} (${pc(y.value)})`).join(", ")}. Most exposed: ${x.fragile.slice(0, 1).map(y => `${esc(y.name)} (${pc(y.value)})`).join("")}.</div>
      <button type="button" class="lnk" data-gl-load="${esc(x.id)}">Load as the opponent</button></li>`).join("")}</ol>
      ${r.skipped.length ? `<p class="src">Not read in the loaded rules: ${r.skipped.map(esc).join("; ")}.</p>` : ""}`;
  }
  function swapsHtml(s, game, esc) {
    if (!s.swaps.length) return `<p class="src">None of the ${s.tried} swaps tried improves this measure, stays legal and keeps every role covered.</p>`;
    const unit = game === "aos" ? "Control" : "OC";
    const change = v => (v > 0 ? "+" : "") + (100 * v).toFixed(1) + " pp";
    const breakdown = x => `<p>Average change ${change(x.gain)} across ${x.matchups.length} opponent${x.matchups.length === 1 ? "" : "s"}.
      ${x.worst ? `Worst drop against ${esc(x.worst.plan)} · ${esc(x.worst.faction)} (${change(x.worst.delta)}).` : "No matchup gets worse."}</p>
      <details><summary>Before and after by opponent</summary>
      <p class="src">Share you remove minus share they remove. Each opponent counts equally. Changes are in percentage points (pp).</p>
      <div class="scroll"><table class="pipe"><thead><tr><th>Opponent</th><th>Units</th><th>Before</th><th>After</th><th>Change</th></tr></thead>
      <tbody>${x.matchups.map(r => `<tr><th scope="row">${esc(r.plan)} · ${esc(r.faction)}</th><td>${r.units}</td><td>${pc1(r.before)}</td><td>${pc1(r.after)}</td><td>${change(r.delta)}</td></tr>`).join("")}</tbody></table></div></details>`;
    return `<ol class="gl-rows">${s.swaps.map((x, i) => `<li><b>${esc(nm(x.out, x.outModels))}</b> to <b>${esc(nm(x.in, x.inModels))}</b> · ${x.outPoints} to ${x.inPoints} pts
      <div>You remove ${pc1(s.base.answer)} to ${pc1(s.base.answer + x.answer)}; they remove ${pc1(s.base.exposed)} to ${pc1(s.base.exposed + x.exposed)}.</div>
      <div class="src">${[x.holds != null ? `${unit} ${x.holds >= 0 ? "+" : "−"}${Math.abs(x.holds)}` : "", x.move ? `Move ${x.move[0]}" to ${x.move[1]}"` : ""].filter(Boolean).join(" · ")}</div>
      ${breakdown(x)}
      <button type="button" class="lnk" data-gl-try="${i}">Compare it in What if</button></li>`).join("")}</ol>`;
  }
  /* ctx(): {game, esc, side, text, faction, opponents: async () => [...], match, rules, deps, check, parse, limit, total,
   *         load(id), tryText(side, text), busyMessage} for the side chosen on the card. */
  function mount(host, ctx, side = "a") {
    const doc = host.ownerDocument, esc = ctx.esc; let runNo = 0;
    const key = () => ctx.game() + side;
    const roster = () => JSON.stringify([key(), ctx.text(side), ctx.faction(side),
      ctx.match(side)?.found.map(e => [e.unit.name, e.models, e.group, e.role, e.regiment, e.warlord, e.wargear, e.enh])]);
    const constraints = () => JSON.stringify([ctx.limit(side), ctx.total(side), ctx.owned?.(side)]);
    const fresh = () => {
      const s = store[key()];
      if (!s) return null;
      if (s.roster !== roster()) { delete store[key()]; return null; }
      if (s.constraints !== constraints()) { s.swaps = null; s.constraints = constraints(); }
      return s;
    };
    const q = k => host.querySelector("[data-gl-" + k + "]");
    function draw() {
      const s = fresh();
      host.innerHTML = `<div class="tools"><label>List<select data-gl-side><option value="a"${side === "a" ? " selected" : ""}>Army A</option><option value="b"${side === "b" ? " selected" : ""}>Army B</option></select></label>
        <button type="button" class="go sm" data-gl-run>Check against all eight</button></div>
        <p class="src" role="status" data-gl-msg></p>
        ${s ? `<p>${esc(s.faction)}, hardest opponent first.</p>${rowsHtml(s.result, esc)}
          <div class="tools"><label>Swaps for<select data-gl-target><option value="all">all eight opponents</option>${s.result.rows.map(r => `<option value="${esc(r.id)}"${s.target === r.id ? " selected" : ""}>${esc(r.plan)}</option>`).join("")}</select></label>
          ${ctx.owned && (s.owned || ctx.owned(side)) ? `<label class="chk"><input type="checkbox" data-gl-owned${s.owned ? " checked" : ""}> Only models I own</label>` : ""}
          <button type="button" class="go sm" data-gl-swaps>Suggest swaps</button></div>
          ${s.swaps ? swapsHtml(s.swaps, ctx.game(), esc) + '<p class="src">Same army, points and list rules, one unit at a time, never a character, an attached unit or a transport. Upgrades and special abilities are not weighed, so read the datasheet first.</p>' : ""}` : ""}
        <details><summary>How this is worked out</summary><p class="src">${esc(HOW)} The eight lists are practice lists whose points are not checked.</p></details>`;
    }
    const say = t => { const m = q("msg"); if (m) m.textContent = t; };
    async function go(kind) {
      const no = ++runNo, game = ctx.game(), k = key();
      if (!ctx.match(side)?.found.length) { draw(); say("Add a list for this army first."); return; }
      const identity = roster(), limits = constraints();
      // Check again after each async boundary, including short runs that never need a progress tick.
      const stop = () => no !== runNo || !doc.contains(host) || identity !== roster() || limits !== constraints();
      host.querySelectorAll("button").forEach(b => { b.disabled = true; });
      say("Working…");
      try {
        if (kind === "run") {
          const text = ctx.text(side), faction = ctx.faction(side), match = ctx.match(side);
          const opponents = await ctx.opponents();
          if (stop()) return;
          const result = await run({game, match, deps: ctx.deps(), opponents}, {stop, progress: p => say("Working: " + Math.round(p * 100) + "%")});
          if (!result || stop()) return;
          store[k] = {text, faction, match, result, roster: identity, constraints: limits, target: "all", owned: !!store[k]?.owned};
        } else {
          const s = fresh(); if (!s) { draw(); say("The list changed. Check it again first."); return; }
          s.target = q("target").value; s.owned = !!(q("owned") && q("owned").checked);
          const sw = await swaps({game, rules: ctx.rules(side), text: s.text, match: s.match, result: s.result, target: s.target, limit: ctx.limit(side), total: ctx.total(side), owned: s.owned ? {...ctx.owned(side)} : null,
            parse: t => ctx.parse(side, t), check: (m, t) => ctx.check(side, m, t)}, {stop, progress: p => say("Trying units: " + Math.round(p * 100) + "%")});
          if (!sw || stop()) return;
          s.swaps = sw;
        }
        if (!stop()) draw();
      } catch (e) { if (stop()) return; say("This could not be worked out for this list."); if (root.console) root.console.warn("gauntlet", e); }
      finally {
        if (no === runNo && doc.contains(host)) {
          if (stop()) { draw(); say("The list or constraints changed. Run the check again."); }
          else host.querySelectorAll("button").forEach(b => { b.disabled = false; });
        }
      }
    }
    host.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.glRun !== undefined) go("run");
      else if (d.glSwaps !== undefined) go("swaps");
      else if (d.glLoad) ctx.load(d.glLoad, side);
      else if (d.glTry !== undefined) { const s = fresh(); if (s?.swaps) ctx.tryText(side, s.swaps.swaps[+d.glTry].text); else draw(); }
    });
    host.addEventListener("change", e => {
      if (e.target.matches("[data-gl-side]")) { runNo++; side = e.target.value; draw(); }
      else if (e.target.matches("[data-gl-target],[data-gl-owned]")) {
        runNo++;
        const s = fresh();
        if (s) { s.target = q("target").value; s.owned = !!q("owned")?.checked; s.swaps = null; }
        draw();
        q(e.target.matches("[data-gl-target]") ? "target" : "owned")?.focus();
      }
    });
    draw();
    mounted = {host, refresh() {
      const s = store[key()];
      if (s && (s.roster !== roster() || s.constraints !== constraints())) { runNo++; draw(); }
    }};
    return {draw, go};
  }
  const api = {VERSION, engine, run, swaps, replaceUnit, pool, sizes, summary, mean2, swapsHtml, refresh, mount};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGauntlet = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
