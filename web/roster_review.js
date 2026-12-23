/* Both armies' open questions in one place, above Analyse matchup (burndown 06, 09, 10).
 * Three kinds, kept apart: unread lines and unsettled units, price questions and broken limits need an answer; checks the
 * page can't make are listed as such; attachment advice is optional and never blocks. Every item links to its row.
 * build() is pure. render() paints and wires. Exposes WHRosterReview. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const s = n => n === 1 ? "" : "s";
  // A correction changes the original text, so a save, export or later edit
  // always goes through the same reader and produces the same army.
  function question(x) {
    const p = x.problem, at = x.at, line = x.line;
    if (p?.kind === "split") return {kind: p.kind, at, line, preview: p.rows,
      text: `Line ${at + 1} may contain two units. Check both rows before splitting.${p.priced ? " The price covers both, so it is left off." : ""}`,
      actions: ["Split into two rows"]};
    if (p?.kind === "zero") return {kind: p.kind, at, line,
      text: `Line ${at + 1} “${line}” · ${p.name} has 0 models. Enter a positive count or remove the count to use the default. This squad is excluded from points and combat.`};
    if (p?.kind === "count") {
      const rows = p.children.map(r => `line ${r.at + 1} “${r.line}”`).join(", ");
      const diff = Math.abs(p.count - p.childCount);
      return {kind: p.kind, at, line, problem: p, correctAt: p.children[0].at,
        text: `Line ${at + 1} “${line}” gives ${p.count} models. The model rows give ${p.childCount} (${rows}), a difference of ${diff}.`,
        actions: [`Use ${p.count} from the header`]};
    }
    if (p?.kind === "reinforcement") return {kind: p.kind, at, line, problem: p,
      text: `Line ${at + 1} lists ${p.count} ${p.name}, but reinforced means ${2 * p.base}. Choose a size to recalculate from the catalog.`,
      actions: [`Use ${p.base} standard`, `Use ${2 * p.base} reinforced`]};
    return {kind: "line", at, line, suggest: x.suggest || null, text: `Not read: “${line}”`};
  }
  // Keep the link with both source rows. Position and copy number are unstable
  // when a player moves two identical squads before saving or importing again.
  function linkSquad(text, leader, body) {
    const lines = text.split("\n");
    if (!lines[leader] || !lines[body] || leader === body) return text;
    const used = new Set([...text.matchAll(/\[(?:leads )?squad:\s*(\d+)\]/ig)].map(m => +m[1]));
    let id = 1;
    while (used.has(id)) id++;
    const previous = lines[leader].match(/\[leads squad:\s*(\d+)\]/i);
    if (previous) for (let i = 0; i < lines.length; i++) {
      lines[i] = lines[i].replace(/\s*\[squad:\s*(\d+)\]/ig, (s, n) => n === previous[1] ? "" : s);
    }
    lines[leader] = lines[leader].replace(/\s*\[leads squad:\s*\d+\]/ig, "") + ` [leads squad: ${id}]`;
    lines[body] = lines[body].replace(/\s*\[squad:\s*\d+\]/ig, "") + ` [squad: ${id}]`;
    return lines.join("\n");
  }
  function applyChoice(text, x, choice) {
    if (!x?.actions?.[choice]) return text;
    const lines = text.split("\n"), {at, problem: p} = x;
    if (lines[at] == null) return text;
    if (x.kind === "split") lines[at] = x.preview.join("\n");
    if (x.kind === "squad") return linkSquad(text, at, x.targets[choice].at);
    if (x.kind === "tier") {
      const marker = x.bodyguard ? "bodyguard tier" : "tier";
      const previous = x.bodyguard ? /\s*\[bodyguard tier:\s*\d+\]/ig : /\s*\[tier:\s*\d+\]/ig;
      lines[at] = lines[at].replace(previous, "") + ` [${marker}: ${x.tiers[choice]}]`;
    }
    if (x.kind === "count") lines[at] = lines[at].replace(/\s*\[use header:\s*\d+\]/ig, "") + ` [use header: ${p.count}]`;
    if (x.kind === "reinforcement") {
      const n = choice ? 2 * p.base : p.base;
      // A pasted total belongs to the old combination. Retain other annotations.
      let row = lines[at].replace(/\s*(?:\(\d+\)|[\[(]?\+?\d[\d, ]*\s*(?:points?|pts?|punkte|puntos)[\])]?)\s*$/i, "");
      const prefix = /^(\s*(?:[•\-–*·▪]\s*)?(?:[A-Z]{1,4}\d*\s*:\s*)?)\d+(?=x|\s+)/i;
      if (prefix.test(row)) row = row.replace(prefix, (_, start) => start + n);
      else if (/\s+x\s?\d+\s*$/i.test(row)) row = row.replace(/\d+\s*$/, String(n));
      else return text;
      lines[at] = choice ? row : row.replace(/\s*\(\s*reinforced\s*\)/ig, "");
      if (!choice && p.markedAt != null) lines.splice(p.markedAt, 1);
    }
    return lines.join("\n");
  }
  /* d: {side, faction, n, match: {missedAt, loose, found}, check: listCheck result, prices: [{key, name, supplied, priced}],
   *     entryIssues: [{key, text}], conflicts: [{id, label, pasted, current}]} */
  function build(d) {
    const m = d.match || {}, c = d.check || {}, out = {side: d.side, faction: d.faction, need: [], price: [], open: [], advice: []};
    for (const x of m.missedAt || []) out.need.push(question(x));
    for (const e of m.found || []) if (e.leadChoices) out.need.push({kind: "squad", at: e.at, key: e.key,
      text: e.leadChoices.length ? `Line ${e.at + 1} · Which squad does ${e.unit.name} lead?` :
        `Line ${e.at + 1} · The squad selected for ${e.unit.name} is missing. Check the leader and squad lines.`,
      targets: e.leadChoices, actions: e.leadChoices.map(t => `${t.models} ${t.name} · line ${t.at + 1}`)});
    for (const e of m.found || []) if (e.remainder) out.price.push({kind: "line", at: e.at,
      text: `Line ${e.at + 1} · ${e.unit.name} · Unparsed loadout: ${e.remainder}`});
    for (const e of m.found || []) if (e.choose) out.need.push({kind: "choose", at: e.at, line: e.line, key: e.key, name: e.unit.name, options: e.choose, text: `Which ${e.unit.name}? The list names no weapon that settles it, so its attacks are left out of the maths`});
    for (const x of d.conflicts || []) out.need.push({kind: "conflict", id: x.id, text: `${x.label}: the pasted list says ${x.pasted}, the setup says ${x.current}`});
    for (const t of c.issues || []) out.need.push({kind: "rule", text: t});
    for (const x of d.entryIssues || []) {
      const optional = /^not attached/.test(x.text), key = x.key;
      if (optional) out.advice.push({kind: "unit", key, text: `${key.split("#")[0]}: ${x.text}`});
      else if (!(c.issues || []).some(t => t.includes(x.text) || x.text.includes(t))) out.need.push({kind: "unit", key, text: `${key.split("#")[0]}: ${x.text}`});
    }
    for (const x of m.loose || []) out.price.push({kind: "line", line: x.line, text: `Read by one word only: “${x.line}” as ${x.unit}`});
    if (c.cost) {
      const handled = new Set(); // rows already asked about, so a missing price is not listed twice
      for (const row of c.cost.rows || []) if (row.tiers) {
        const name = row.e.unit.name, at = row.e.at;
        handled.add(row);
        out.need.push({kind: "tier", at, tiers: row.tiers, bodyguard: row.e.inlineBodyguard,
          text: `Line ${at + 1} · ${name} has several catalog prices for ${row.n} model${s(row.n)}. Choose the base price before equipment and upgrades.`,
          actions: row.tiers.map(n => `Use ${n} pts`)});
      }
      for (const row of c.cost.rows || []) if (!row.supplied && row.equipment?.missing.length) {
        const name = row.e.unit.name;
        handled.add(row);
        out.price.push({kind: "unit", at: row.e.at, key: row.e.key,
          text: `${name}${row.subtotal == null ? "" : " (" + row.subtotal + " pts subtotal)"} · ${row.equipment.notes.join(". ")}`});
      }
      // one entry for each squad without a price, with its own line: three Boyz squads share a name but not a row
      const all = c.cost.rows || [], sizes = e => e.models > 1 ? ` (${e.models} models)` : "";
      for (const {e} of all.filter(r => r.amount == null && !handled.has(r))) { const nm = e.unit.name, same = all.filter(r => r.e.unit.name === nm);
        out.price.push({kind: "unit", at: e.at, key: e.key || nm + "#1", text: `No price for ${nm}${same.length > 1 ? `, squad ${same.findIndex(r => r.e === e) + 1} of ${same.length}` : ""}${sizes(e)}; the total leaves it out`}); }
      if (!all.length) for (const nm of new Set(c.cost.missing)) out.price.push({kind: "unit", key: nm + "#1", text: `No price for ${nm}; the total leaves it out`});
    }
    // a pasted price with nothing in the catalog to hold it against is a check the page can't make, not a question for the player
    for (const x of d.prices || []) if (x.priced == null) out.open.push({kind: "note", text: `Not checked: ${x.name} at ${x.supplied} pts, because ${x.why || "the catalog has no price for it"}`});
      else out.price.push({kind: "unit", at: x.at, key: x.key, text: `${x.name}: ${x.supplied} pts in the list, ${x.priced} in the catalog`});
    for (const t of c.open || []) out.open.push({kind: "note", text: `Not checked: ${t}`});
    return out;
  }
  const count = r => r.need.length + r.price.length;
  // the state of one army in words: never "clean" while anything is unread
  function verdict(r, n) {
    if (!n && !r.need.length) return "no list yet";
    if (r.need.length) return `${r.need.length} thing${s(r.need.length)} to settle` + (r.price.length ? `, ${r.price.length} price or reading question${s(r.price.length)}` : "");
    if (r.price.length) return `${r.price.length} price or reading question${s(r.price.length)}`;
    return r.open.length ? "nothing wrong found, some checks not possible" : "nothing wrong found in the checks made";
  }
  function item(side, x, i) {
    const go = `<button type="button" class="lnk" data-rr-go="${side}|${esc(x.kind)}|${x.correctAt ?? x.at ?? ""}|${esc(x.key || "")}">${x.correctAt != null ? "Correct model rows" : "Go to it"}</button>`;
    let act = x.kind === "note" ? "" : go;
    if (x.actions) act = x.actions.map((label,j) => `<button type="button" class="lnk" data-rr-action="${side}|${i}|${j}">${esc(label)}</button>`).join(" ") + " " + go;
    if (x.kind === "rule") act = `<button type="button" class="lnk" data-rr-go="${side}|rule||">Open the list check</button>`;
    if (x.suggest) act = `<button type="button" class="lnk" data-rr-fix="${side}|${x.at}|${esc(x.suggest)}">Use ${esc(x.suggest)}</button> ` + go;
    if (x.kind === "choose") act = x.options.map(o => `<button type="button" class="lnk" data-rr-pick="${side}|${x.at}|${esc(x.name)}|${esc(o)}">${esc(o)}</button>`).join(" ") + " " + go;
    if (x.kind === "conflict") act = `<button type="button" class="lnk" data-rr-use="${side}">Use pasted values</button> <button type="button" class="lnk" data-rr-keep="${side}">Keep current settings</button>`;
    const preview = x.preview ? `<ol>${x.preview.map(row => `<li>${esc(row)}</li>`).join("")}</ol>` : "";
    return `<li>${esc(x.text)}${preview} <span class="rr-act">${act}</span></li>`;
  }
  function html(rs) {
    const part = (r, label, xs) => xs.length ? `<p class="rr-h">${label}</p><ul>${xs.map((x, i) => item(r.side, x, i)).join("")}</ul>` : "";
    const total = rs.reduce((t, r) => t + count(r), 0), extra = rs.reduce((t, r) => t + r.advice.length + r.open.length, 0);
    const bodies = rs.map(r => count(r) + r.open.length + r.advice.length ? `<div class="rr-side" data-rr-side="${r.side}"><h3>Army ${r.side.toUpperCase()} · ${esc(r.faction)}</h3>${part(r, "Settle first", r.need)}${part(r, "Prices and readings", r.price)}${part(r, "Checks the page can't make", r.open)}${part(r, "Optional advice", r.advice)}</div>` : "").join("");
    const head = rs.map(r => `<span class="rr-v ${r.need.length ? "bad" : ""}"><b>Army ${r.side.toUpperCase()}:</b> ${esc(verdict(r, r.n))}</span>`).join(" · ");
    return {total, extra, head, bodies};
  }
  // Swap the text of one line, keeping its count, bullet and points
  function fixLine(text, at, name, unit) {
    const L = String(text).split("\n"); if (L[at] == null) return text;
    const i = name ? L[at].toLowerCase().indexOf(String(name).toLowerCase()) : -1;
    if (i >= 0) L[at] = L[at].slice(0, i) + unit + L[at].slice(i + String(name).length);
    else { const m = L[at].match(/^(\s*(?:[•◦\-–*·▪]\s*)?(?:\d{1,2}\s*x?\s+)?)(.*?)(\s*[\[(]?\s*\+?\d[\d,]*\s*(?:points|pts?)\b.*)?$/i); L[at] = m ? m[1] + unit + (m[3] || "") : unit; }
    return L.join("\n");
  }
  function render(host, rs, ctx) {
    if (!host) return;
    const h = html(rs), box = host.querySelector("details");
    const wasOpen = box ? box.open : false, sig = JSON.stringify([h.head, h.bodies]);
    if (host.dataset.sig !== sig) {
      host.dataset.sig = sig;
      host.innerHTML = h.bodies ? `<details${wasOpen || h.total ? " open" : ""}><summary><b>Check both lists</b> ${h.head}</summary><div class="rr-body">${h.bodies}</div></details>` : `<p class="src rr-ok">${h.head}</p>`;
    }
    host.hidden = false;
    host.onclick = e => {
      const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.rrAction != null) {
        const [side, i, j] = d.rrAction.split("|"), x = rs.find(r => r.side === side).need[i];
        ctx.edit(side, t => applyChoice(t, x, +j), x);
      }
      if (d.rrGo != null) { const [side, kind, at, key] = d.rrGo.split("|"); ctx.go(side, kind, at === "" ? null : +at, key); }
      if (d.rrFix != null) { const [side, at, u] = d.rrFix.split("|"); ctx.edit(side, t => fixLine(t, +at, null, u)); }
      if (d.rrPick != null) { const [side, at, nm, u] = d.rrPick.split("|"); ctx.edit(side, t => fixLine(t, +at, nm, u)); }
      if (d.rrUse != null) ctx.pasted(d.rrUse, true);
      if (d.rrKeep != null) ctx.pasted(d.rrKeep, false);
    };
  }
  const api = {build, count, verdict, html, fixLine, linkSquad, applyChoice, render};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHRosterReview = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
