/* One table of list-building limits and one price reading, shared by the List creator and Matchup (burndown 03, 05, 07, 08).
 * Limits: "Building an army in the new edition" (Warhammer Community, Apr 2026; read again 2026-12-22):
 *   Incursion 1,000 pts / 2 DP / 2 enhancements / 2 of each unit; Strike Force 2,000 / 3 / 4 / 3. The unit limit is
 *   doubled for BATTLELINE. An Enhancement with the Upgrade tag can go on up to three non-CHARACTER units and counts
 *   as one choice; each is paid for. Nothing is stated there for other sizes or for Dedicated Transports, so those
 *   come back as "open" (unresolved), never as a pass or a fault.
 * Leader limits are read from the bodyguard's own datasheet. No DOM, no network. Exposes WHArmyRules. */
(function (root) {
  "use strict";
  const VERSION = "army-rules.v1";
  const SOURCE = "Warhammer Community, Building an army in the new edition (Apr 2026)";
  const SIZES = {Incursion: {pts: 1000, dp: 2, enh: 2, lim: 2}, "Strike Force": {pts: 2000, dp: 3, enh: 4, lim: 3}};
  const UPGRADE_COPIES = 3, DEFAULT = 2000;
  const norm = s => String(s || "").toLowerCase().replace(/[’`‘]/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim();
  const num = v => { const m = String(v ?? "").replace(/,/g, "").match(/\d+/); return m ? +m[0] : null; };
  const has = (u, k) => (u && u.keywords || []).some(x => norm(x) === norm(k));

  // ---------- points limit ----------
  const sizeFor = (pts, rules) => rules?.edition != null && !/\b11(?:th)?\b/i.test(String(rules.edition))
    ? null : Object.keys(SIZES).find(k => SIZES[k].pts === +pts) || null;
  // Older builder saves kept the chosen target outside the exported text.
  function withTarget(text, limit) {
    if (!Number.isSafeInteger(limit) || limit <= 0 || /^\W*points limit\s*[:–-]?\s*\d/im.test(text)) return text;
    return text.trimEnd() + "\nPoints limit: " + limit;
  }
  /* The limit an army is built to, kept apart from what it spends. `chosen` is the page's own selector and wins.
   * {limit, source: "chosen" | "list" | "assumed", size: format name or null} */
  function limitOf(text, game, chosen, rules) {
    const out = (limit, source) => ({limit, source, size: game === "40k" ? sizeFor(limit, rules) : null});
    if (num(chosen)) return out(num(chosen), "chosen");
    const t = String(text || ""), L = t.split(/\r?\n/).map(x => x.trim());
    let m = t.match(/^\W*points limit\s*[:–-]?\s*(\d[\d,]*)/im) || t.match(/\d[\d,]*\s*\/\s*(\d[\d,]{2,})\s*(?:points|pts)\b/i);
    if (m && num(m[1])) return out(num(m[1]), "list");
    if (game === "40k") {
      if (L.some(x => /^incursion\b/i.test(x))) return out(SIZES.Incursion.pts, "list");
      if (L.some(x => /^strike force\b/i.test(x))) return out(SIZES["Strike Force"].pts, "list");
      if (L.some(x => /^1,?000 points$/i.test(x))) return out(SIZES.Incursion.pts, "list");
    }
    return out(DEFAULT, "assumed");
  }

  // ---------- prices ----------
  /* One reading of what a unit costs. A printed 0 (faction terrain) is free; a missing price is null, never 0.
   * {amount, supplied, priced, base, size, reinforce, upgrade, notes[]} — amount is the pasted price when there is one. */
  function points(v) {
    const m = String(v ?? "").match(/^\s*\+?(\d+|\d{1,3}(?:,\d{3})+)\s*(?:points?|pts?)?\s*$/i);
    const n = m && Number(m[1].replace(/,/g, ""));
    return Number.isSafeInteger(n) ? n : null;
  }
  // A paid option needs an explicit quantity. A common loadout inferred
  // from other armies isn't evidence of how many the player bought.
  function equipmentOf(e) {
    const options = new Map(), notes = [], missing = [];
    const key = text => norm(text).replace(/(?<!s)s$/, "");
    for (const row of e.unit?.points || []) {
      const item = String(row.models).match(/^per\s+(.+)$/i)?.[1].trim();
      if (!item) continue;
      const k = key(item), cost = points(row.cost);
      if (!options.has(k)) options.set(k, {item, cost, count: null});
      else if (options.get(k).cost !== cost) options.get(k).cost = null;
    }
    let amount = 0;
    if (!options.size) return {amount, notes, missing};
    if (!e.gearSource) for (const line of e.wargear || []) {
      for (const piece of String(line).split(/[,;]/)) {
        const raw = piece.trim().replace(/\s*[\[(]\+?\d+\s*(?:points?|pts?)[\])]\s*$/i, "");
        const pre = raw.match(/^(\d+)(?:\s+[x×]\s+|[x×]\s*|\s+)(.+)$/i);
        const post = !pre && raw.match(/^(.+?)\s+[x×]\s*(\d+)$/i);
        const option = options.get(key(pre ? pre[2] : post ? post[1] : raw));
        if (!option) continue;
        const n = Number(pre ? pre[1] : post ? post[2] : NaN);
        if (!Number.isSafeInteger(n) || n < 0) option.unclear = true;
        else option.count = (option.count || 0) + n;
      }
    }
    // A list that writes out the unit's weapons and leaves a paid one off has none of it.
    const arms = new Set((e.unit?.weapons || []).map(w => key(String(w.name).split(/\s+[–-]\s+/)[0])));
    const written = !e.gearSource && (e.wargear || []).some(l => String(l).split(/[,;]/).some(p => arms.has(key(p.trim().replace(/^\d+\s*[x×]?\s+/i, "")))));
    for (const {item, cost, count, unclear} of options.values()) {
      if (cost === 0 || (count == null && !unclear && written) || (count === 0 && !unclear)) continue;
      if (count == null || unclear || cost == null || !Number.isSafeInteger(count * cost)) {
        missing.push(item);
        notes.push(cost == null ? `check the price per ${item}` : `quantity unknown for ${item} (${cost} pts each). Enter a count, including 0x for none`);
      } else {
        amount += count * cost;
        notes.push(`${count} × ${item} at ${cost} pts each (+${count * cost} pts)`);
      }
    }
    return {amount, notes, missing};
  }
  // Which copies of a unit (and which kind of army) a compiled price row is for: true, false, or null when it does not say.
  // rules_build keeps the export's own headings: copies "1", "1-2" or "3+"; when "Assigned Agent" for Agents in another army.
  function rowApplies(row, copy, ally) {
    const m = String(row.copies || "").match(/^(\d+)(\+|-(\d+))?$/);
    const agent = /^assigned agent$/i.test(row.when || "") ? !!ally : /detachment$/i.test(row.when || "") ? !ally : null;
    if (agent === false) return false;
    if (m) return copy >= +m[1] && (m[2] === "+" || copy <= +(m[3] || m[1]));
    if (agent) return true;
    const c = copyCondition(row);
    return c ? c === (copy > 1 ? "additional" : "first") : null;
  }
  function copyCondition(row) {
    // "First two copies" and conditional surcharges cannot be decided from
    // the ordinal alone. Only recognize unqualified first/additional labels.
    const label = row.condition || row.tier || row.note || row.notes ||
      String(row.models).replace(/\d+\s*models?/i, "");
    const text = norm(label).replace(/^(?:for )?(?:the |each )?/, "").replace(/ (?:cop(?:y|ies)|units?|instances?)(?: only)?$/, "");
    if (/^(?:first|1st)$/.test(text)) return "first";
    if (/^(?:additional|subsequent|further)$/.test(text)) return "additional";
    return null;
  }
  function tierFor(rows, n, selection) {
    const matching = rows.filter(row => row.n === n);
    const costs = [...new Set(matching.map(row => row.c))];
    if (costs.length <= 1) return {cost: costs[0] ?? null};
    const applicable = new Set(matching.filter(row => row.applies).map(row => row.c));
    if (matching.every(row => row.applies != null) && applicable.size === 1) return {cost: [...applicable][0], condition: "listed"};
    const options = costs.filter(p => p != null).sort((a, b) => a - b);
    if (options.includes(selection)) return {cost: selection, condition: "chosen"};
    return {cost: null, options};
  }
  function priceOf(e, rules, game, copy = e.copyNumber || 1) {
    const u = e.unit || {}, notes = [];
    let base = null, size = 1, step = null, multiplier = 1, tiers;
    if (game === "aos") {
      base = points(u.stats?.Cost); size = num(u.stats?.UnitSize) || 1;
      multiplier = Math.max(e.reinforced ? 2 : 1, Math.ceil((e.models || size) / size));
      if (base != null) step = base * (multiplier - 1);
    } else {
      const rows = (u.points || []).filter(p => /model/i.test(p.models) && !/^per /i.test(p.models))
        .map(p => ({n: num(String(p.models).match(/(\d+)\s*models?/i)?.[1] ?? p.models), c: points(p.cost), applies: rowApplies(p, copy, e.ally)}))
        .filter(p => p.n > 0).sort((a,b) => a.n - b.n);
      size = rows[0]?.n || 1;
      const hit = rows.find(p => p.n >= (e.models || size));
      const tier = tierFor(rows, hit?.n, e.selectedTier);
      tiers = tier.options;
      // The list already says what was paid, so an undecided catalog price is only compared, never asked about.
      if (tiers && points(e.pts) != null) { tier.cost = tiers.includes(points(e.pts)) ? points(e.pts) : tiers[0]; tiers = undefined; notes.push("the datasheet lists more than one price for this size"); }
      base = hit?.n === size ? tier.cost : tierFor(rows, size).cost ?? tier.cost;
      if (tier.cost != null && base != null) step = tier.cost - base;
      if (tiers) notes.push("choose the applicable catalog price");
      else if (step == null) notes.push("no catalog price for this squad size");
      else if (tier.condition) notes.push(tier.condition === "chosen" ? "the price you chose" : `copy ${copy} of this unit`);
    }
    let upgrade = 0;
    if (game === "40k" && e.enh) {
      upgrade = points(rules ? enhRule(rules, e.enh)?.cost : e.enhCost);
      if (upgrade == null) notes.push(`no price found for ${e.enh}`);
    }
    const equipment = equipmentOf(game === "40k" ? e : {});
    notes.push(...equipment.notes);
    // Non-parser callers can pass saved entries directly. A pasted price
    // cannot turn an invalid count into a resolved unit.
    const invalidSize = e.models === 0 || (game === "aos" && size > 1 && e.reinforced && e.models != null && e.models !== 2 * size);
    if (invalidSize) notes.push("confirm the model count before pricing this unit");
    const subtotal = invalidSize || base == null || step == null || upgrade == null ? null : base + step + upgrade + equipment.amount;
    const priced = equipment.missing.length ? null : subtotal;
    const pasted = points(e.pts), supplied = pasted != null;
    return {amount: invalidSize || tiers ? null : supplied ? pasted : priced, supplied, priced, base, size, reinforce: step, upgrade, notes, tiers,
      equipment, subtotal, single: base, n: e.models ?? size, multiplier, extra: upgrade};
  }
  /* The army's total: {total, rows, missing: [unit names without a price], complete}. total counts the known prices only. */
  function totalOf(found, rules, game, surcharge = 0) {
    const copies = new Map();
    const place = (found || []).map(e => {
      const name = e.unit.name, copy = (copies.get(name) || 0) + 1;
      copies.set(name, copy);
      // A subgroup reviewed in isolation retains its position in the army.
      return e.copyNumber || copy;
    });
    // Lists print copies in any order. Among pasted squads of one size, the cheapest is the earliest copy.
    const alike = new Map(), paid = e => points(e.pts) - (game === "40k" && e.enh && points(enhRule(rules, e.enh)?.cost) || 0);
    if (game === "40k") (found || []).forEach((e, i) => { if (points(e.pts) == null) return; const k = e.unit.name + "|" + e.models; (alike.get(k) || alike.set(k, []).get(k)).push(i); });
    for (const at of alike.values()) {
      const nth = at.map(i => place[i]).sort((a, b) => a - b);
      at.slice().sort((a, b) => paid(found[a]) - paid(found[b]) || a - b).forEach((i, k) => { place[i] = nth[k]; });
    }
    const rows = (found || []).map((e, i) => ({e, ...priceOf(e, rules, game, place[i])}));
    const missing = rows.filter(r => r.amount == null).map(r => r.e.unit.name + (r.equipment.missing.length ? " · " + r.equipment.missing.join(", ") : ""));
    return {rows, missing, complete: !missing.length, surcharge, total: rows.reduce((t, r) => t + (r.amount ?? r.subtotal ?? 0), 0) + (surcharge || 0)};
  }
  const pts = n => n.toLocaleString("en-US") + " pts";
  function label(cost) { return cost.missing.length ? `at least ${pts(cost.total)} (no price for ${[...new Set(cost.missing)].join(", ")})` : pts(cost.total); }

  // ---------- enhancements ----------
  function enhRule(rules, name) {
    const k = norm(name), xs = rules && rules.enhancements || []; if (!k) return null;
    const exact = xs.filter(z => norm(z.name) === k);
    // Some exports add a detachment or price to a name. Require whole words
    // and one matching catalog row before applying a partial match.
    const contains = (a,b) => !!b && (" " + a + " ").includes(" " + b + " ");
    const matches = exact.length ? exact : xs.filter(z => contains(k, norm(z.name)) || contains(norm(z.name), k));
    return matches.length === 1 ? matches[0] : null;
  }
  // an "X unit only" enhancement carries the Upgrade tag; "X model only" goes on a CHARACTER
  const isUpgrade = x => !!x && (/^[^.]{0,80}\bunit only\b/i.test(x.text || "") || /^\W*upgrade\b/i.test(x.text || ""));
  // xs: [{name, rule}] -> {choices, issues}. An upgrade on several units is one choice.
  function enhUse(xs, size) {
    const by = new Map(), issues = [], open = [], cap = size && SIZES[size] ? SIZES[size].enh : null;
    for (const x of xs) { const k = norm(x.rule ? x.rule.name : x.name); (by.get(k) || by.set(k, []).get(k)).push(x); }
    for (const g of by.values()) {
      const up = isUpgrade(g[0].rule);
      if (g.length > 1 && !up) issues.push(`enhancement taken twice: ${g[0].name}`);
      else if (up && g.length > UPGRADE_COPIES) issues.push(`${g[0].name} is on ${g.length} units; an upgrade can go on at most ${UPGRADE_COPIES}`);
    }
    if (cap != null && by.size > cap) issues.push(`${by.size} enhancements; ${size} allows ${cap}`);
    if (cap == null && by.size) open.push(`how many enhancements this points limit allows (the list has ${by.size})`);
    return {choices: by.size, cap, issues, open};
  }

  // ---------- copies of a unit ----------
  // The builder keeps to max; the checker reports "open" where the source does not settle it.
  function copies(u, size) {
    if (has(u, "EPIC HERO")) return {max: 1, why: "Epic Hero"};
    const lim = size && SIZES[size] ? SIZES[size].lim : null; if (lim == null) return {max: null, why: ""};
    return has(u, "BATTLELINE") ? {max: lim * 2, why: "Battleline"} : {max: lim, why: has(u, "DEDICATED TRANSPORT") ? "Dedicated Transport" : ""};
  }
  function copyIssues(units, size) {
    const issues = [], open = [], c = new Map(); let unsized = false;
    for (const u of units) c.set(u.name, {u, n: (c.get(u.name) ? c.get(u.name).n : 0) + 1});
    for (const {u, n} of c.values()) {
      const k = copies(u, size);
      if (k.max == null) { if (n > 2) unsized = true; continue; }
      if (n <= k.max) continue;
      if (k.why === "Epic Hero") issues.push(`${u.name} is an Epic Hero and can only be taken once`);
      else if (k.why === "Dedicated Transport") open.push(`whether ${n}x ${u.name} is allowed (the limit is ${k.max}; check if Dedicated Transports are exempt)`);
      else issues.push(`${n}x ${u.name}; the limit is ${k.max}${k.why ? " (" + k.why + ")" : ""}`);
    }
    if (unsized) open.push("how many copies of a unit this points limit allows");
    return {issues, open};
  }

  // ---------- Leaders and Support units ----------
  const isSupport = u => (u && u.abilities || []).some(a => /^support$/i.test(a.name || ""));
  const attachText = u => JSON.stringify(u.abilities || []) + (u.loadout || "") + (u.composition || []).join(" ");
  // "up to two Leader units" (Kroot Carnivores only at a Starting Strength of 20)
  function leaderRule(body, models) {
    const t = attachText(body), two = /up to two leader units/i.test(t), need = two ? +((t.match(/starting strength of (\d+)/i) || [])[1] || 0) : 0;
    const one = (t.match(/no more than one of those units is an? ([A-Za-z' -]+?) unit/i) || [])[1] || null;
    return {max: two && (!need || (models || 0) >= need) ? 2 : 1, need, one, noDuplicates: two && /not duplicates/i.test(t)};
  }
  // problems with these characters on this bodyguard (units, in the order they joined)
  function attachProblems(body, models, chars) {
    const r = leaderRule(body, models), sup = chars.filter(isSupport), lead = chars.filter(u => !isSupport(u)), out = [];
    if (lead.length > r.max) out.push(`has ${lead.length} Leaders; ${r.max === 2 ? "at most 2" : "only 1"} allowed${r.need && r.max === 1 ? ` below ${r.need} models` : ""}`);
    if (r.one && lead.filter(u => norm(u.name).includes(norm(r.one))).length > 1) out.push(`only one ${r.one} can lead it`);
    if (r.noDuplicates && new Set(lead.map(u => u.name)).size < lead.length) out.push("its two Leaders can't be the same unit");
    if (sup.length > 1) out.push(`has ${sup.length} Support units; only 1 allowed`);
    return out;
  }
  const canJoin = (body, models, on, u) => !attachProblems(body, models, [...on, u]).some(t => !attachProblems(body, models, on).includes(t));

  /* The whole 40K check, for either screen. entries: [{unit, models, enh, warlord, on: bodyguard entry or null, group}]
   * opts: {limit, rules, dets: [names]}. Returns {issues, open, size, choices}. Points and DP are the caller's. */
  function check40k(entries, opts = {}) {
    const size = opts.size !== undefined ? opts.size : sizeFor(opts.limit, opts.rules), issues = [], open = [];
    const enhs = entries.filter(e => e.enh).map(e => ({e, name: e.enh, rule: enhRule(opts.rules, e.enh)}));
    const use = enhUse(enhs, size), c = copyIssues(entries.map(e => e.unit), size);
    issues.push(...use.issues); open.push(...use.open);
    for (const x of enhs) {
      const u = x.e.unit, up = isUpgrade(x.rule);
      const named = x.rule && norm(String(x.rule.text || "").split(/model only|unit only/i)[0]).includes(norm(u.name));
      if (has(u, "EPIC HERO") && !up && !named) issues.push(`${u.name} is an Epic Hero and can't take an enhancement`);
      if (!has(u, "CHARACTER") && !up && !named) issues.push(`${x.name} is on ${u.name}, which isn't a Character`);
      if (has(u, "CHARACTER") && up && !named && !new RegExp("\\bcharacter\\b", "i").test(String(x.rule.text || "").split(/unit only/i)[0])) open.push(`whether ${u.name}, a Character, can take the unit upgrade ${x.name}`);
      if (x.rule && (opts.dets || []).length && x.rule.detachment && !opts.dets.includes(x.rule.detachment)) issues.push(`${x.name} belongs to ${x.rule.detachment}, which isn't selected`);
    }
    issues.push(...c.issues); open.push(...c.open);
    for (const b of entries) {
      const on = entries.filter(e => e.on === b); if (!on.length) continue;
      for (const t of attachProblems(b.unit, b.models, on.map(e => e.unit))) issues.push(`${b.unit.name} ${t}`);
      for (const e of on) if (!(e.unit.leads || []).some(n => norm(n) === norm(b.unit.name))) issues.push(`${e.unit.name} can't lead ${b.unit.name}`);
    }
    for (const e of entries) if (isSupport(e.unit) && !e.on) issues.push(`${e.unit.name} is a Support unit and must be attached to a unit`);
    return {issues: [...new Set(issues)], open: [...new Set(open)], size, choices: use.choices, cap: use.cap};
  }
  const api = {VERSION, rowApplies, SOURCE, SIZES, UPGRADE_COPIES, DEFAULT, sizeFor, withTarget, limitOf, priceOf, totalOf, label, enhRule, isUpgrade, enhUse, copies, copyIssues, isSupport, leaderRule, attachProblems, canJoin, check40k};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHArmyRules = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
