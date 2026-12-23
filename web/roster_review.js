/* Both armies' open questions in one place, above Analyse matchup (burndown 06, 09, 10).
 * Three kinds, kept apart: unread lines and unsettled units, price questions and broken limits need an answer; checks the
 * page can't make are listed as such; attachment advice is optional and never blocks. Every item links to its row.
 * build() is pure. render() paints and wires. Exposes WHRosterReview. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const s = n => n === 1 ? "" : "s";
  /* d: {side, faction, n, match: {missedAt, loose, found}, check: listCheck result, prices: [{key, name, supplied, priced}],
   *     entryIssues: [{key, text}], conflicts: [{id, label, pasted, current}]} */
  function build(d) {
    const m = d.match || {}, c = d.check || {}, out = {side: d.side, faction: d.faction, need: [], price: [], open: [], advice: []};
    for (const x of m.missedAt || []) if (x.zero) out.need.push({kind: "line", at: x.at, line: x.line, text: `A count of 0 on line ${x.at + 1}: “${x.line}”. It is left out of the army; give it a size or delete the line`});
      else if (x.split) out.need.push({kind: "split", at: x.at, line: x.line, split: x.split, text: `Two units on line ${x.at + 1}: “${x.line}”. As two lines: “${x.split[0]}” and “${x.split[1]}”${x.priced ? ", without the price, which covers both" : ""}`});
      else out.need.push({kind: "line", at: x.at, line: x.line, suggest: x.suggest || null, text: `Not read: “${x.line}”`});
    for (const e of m.found || []) if (e.choose) out.need.push({kind: "choose", at: e.at, line: e.line, key: e.key, name: e.unit.name, options: e.choose, text: `Which ${e.unit.name}? The list names no weapon that settles it, so its attacks are left out of the maths`});
    for (const e of m.found || []) if (e.askLead) out.need.push({kind: "lead", at: e.at, name: e.askLead.name, squads: e.askLead.squads, text: `Which ${e.askLead.name} does ${e.unit.name} lead? The first squad stands in until you choose`});
    for (const x of d.conflicts || []) out.need.push({kind: "conflict", id: x.id, text: `${x.label}: the pasted list says ${x.pasted}, the setup says ${x.current}`});
    for (const t of c.issues || []) out.need.push({kind: "rule", text: t});
    for (const x of d.entryIssues || []) {
      const optional = /^not attached/.test(x.text), key = x.key;
      if (optional) out.advice.push({kind: "unit", key, text: `${key.split("#")[0]}: ${x.text}`});
      else if (!(c.issues || []).some(t => t.includes(x.text) || x.text.includes(t))) out.need.push({kind: "unit", key, text: `${key.split("#")[0]}: ${x.text}`});
    }
    for (const x of m.loose || []) out.price.push({kind: "line", line: x.line, text: `Read by one word only: “${x.line}” as ${x.unit}`});
    // one entry for each squad without a price, with its own line: three Boyz squads share a name but not a row
    const all = c.cost?.rows || [], sizes = e => e.models > 1 ? ` (${e.models} models)` : "";
    for (const {e} of all.filter(r => r.amount == null)) { const nm = e.unit.name, same = all.filter(r => r.e.unit.name === nm);
      out.price.push({kind: "unit", at: e.at, key: e.key || nm + "#1", text: `No price for ${nm}${same.length > 1 ? `, squad ${same.findIndex(r => r.e === e) + 1} of ${same.length}` : ""}${sizes(e)}; the total leaves it out`}); }
    if (!all.length && c.cost) for (const nm of new Set(c.cost.missing)) out.price.push({kind: "unit", key: nm + "#1", text: `No price for ${nm}; the total leaves it out`});
    // a pasted price with nothing in the catalog to hold it against is a check the page can't make, not a question for the player
    for (const x of d.prices || []) if (x.priced == null) out.open.push({kind: "note", text: `Not checked: ${x.name} at ${x.supplied} pts, because the catalog has no price for it`});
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
    const go = `<button type="button" class="lnk" data-rr-go="${side}|${esc(x.kind)}|${x.at ?? ""}|${esc(x.key || "")}">Go to it</button>`;
    let act = x.kind === "note" ? "" : go;
    if (x.kind === "rule") act = `<button type="button" class="lnk" data-rr-go="${side}|rule||">Open the list check</button>`;
    if (x.suggest) act = `<button type="button" class="lnk" data-rr-fix="${side}|${x.at}|${esc(x.suggest)}">Use ${esc(x.suggest)}</button> ` + go;
    if (x.kind === "choose") act = x.options.map(o => `<button type="button" class="lnk" data-rr-pick="${side}|${x.at}|${esc(x.name)}|${esc(o)}">${esc(o)}</button>`).join(" ") + " " + go;
    if (x.kind === "split") act = `<button type="button" class="lnk" data-rr-split="${side}|${x.at}">Split into two lines</button> ` + go;
    if (x.kind === "lead") act = x.squads.map(q => `<button type="button" class="lnk" data-rr-lead="${side}|${x.at}|${q.models}">The ${q.models} on line ${q.at + 1}</button>`).join(" ");
    if (x.kind === "conflict") act = `<button type="button" class="lnk" data-rr-use="${side}">Use pasted values</button> <button type="button" class="lnk" data-rr-keep="${side}">Keep current settings</button>`;
    return `<li>${esc(x.text)} <span class="rr-act">${act}</span></li>`;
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
  const setLine = (text, at, f) => { const L = String(text).split("\n"); if (L[at] != null) L[at] = f(L[at]); return L.join("\n"); };
  const splitLine = (text, at, parts) => setLine(text, at, () => parts.join("\n"));
  // "leading Boyz" -> "leading the 20 Boyz", which still means that squad after the list is reordered or loaded again
  const leadLine = (text, at, size) => setLine(text, at, l => l.replace(/(\b(?:leading|attached to|joins|joined to)\s+|\+ leads?\s+)(?:the\s+)?(?:\d{1,2}\s*x?\s+)?/i, `$1the ${size} `));
  function render(host, rs, ctx) {
    if (!host) return;
    const h = html(rs), box = host.querySelector("details");
    const wasOpen = box ? box.open : false, sig = JSON.stringify([h.head, h.bodies]);
    if (host.dataset.sig === sig) return;
    host.dataset.sig = sig;
    host.innerHTML = h.bodies ? `<details${wasOpen || h.total ? " open" : ""}><summary><b>Check both lists</b> ${h.head}</summary><div class="rr-body">${h.bodies}</div></details>` : `<p class="src rr-ok">${h.head}</p>`;
    host.hidden = false;
    host.onclick = e => {
      const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
      if (d.rrGo != null) { const [side, kind, at, key] = d.rrGo.split("|"); ctx.go(side, kind, at === "" ? null : +at, key); }
      if (d.rrFix != null) { const [side, at, u] = d.rrFix.split("|"); ctx.edit(side, t => fixLine(t, +at, null, u)); }
      if (d.rrPick != null) { const [side, at, nm, u] = d.rrPick.split("|"); ctx.edit(side, t => fixLine(t, +at, nm, u)); }
      if (d.rrSplit != null) { const [side, at] = d.rrSplit.split("|"), x = rs.find(r => r.side === side)?.need.find(n => n.kind === "split" && n.at === +at); if (x) ctx.edit(side, t => splitLine(t, +at, x.split)); }
      if (d.rrLead != null) { const [side, at, n] = d.rrLead.split("|"); ctx.edit(side, t => leadLine(t, +at, n)); }
      if (d.rrUse != null) ctx.pasted(d.rrUse, true);
      if (d.rrKeep != null) ctx.pasted(d.rrKeep, false);
    };
  }
  const api = {build, count, verdict, html, fixLine, splitLine, leadLine, render};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHRosterReview = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
