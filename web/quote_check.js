/* Checks the quotes behind a replay's map against the transcript the player opens (burndown 120). A quote can be
 * found once, found several times (the player gives the time), missing, or spoken only after the move on screen,
 * which is said without showing it. The transcript stays in memory while the replay is open and is never saved.
 * Exposes WHQuoteCheck. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const C = () => root.WHCaptions || (node && require("./captions.js"));
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  // Letters and digits only, with where each came from, so a match can be shown in the original words.
  function fold(s) {
    let out = "", at = [], gap = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i].normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      if (/['’]/.test(c)) continue;
      if (!/^[a-z0-9]+$/.test(c)) { gap = out.length > 0; continue; }
      if (gap) { out += " "; at.push(i); gap = false; }
      for (const x of c) { out += x; at.push(i); }
    }
    return {out, at};
  }
  function load(text) {
    const lines = C().lines(text); let full = ""; const starts = [];
    for (const l of lines) { starts.push(full.length); full += l.text + "\n"; }
    return {lines, full, starts, folded: fold(full), timed: lines.some(l => l.at !== null)};
  }
  function find(T, quote) {
    const q = fold(String(quote || "")).out, out = [];
    if (q.length < 6) return out;
    for (let i = T.folded.out.indexOf(q); i >= 0; i = T.folded.out.indexOf(q, i + 1)) {
      if ((i && T.folded.out[i - 1] !== " ") || (T.folded.out[i + q.length] ?? " ") !== " ") continue;
      const from = T.folded.at[i], to = T.folded.at[i + q.length - 1] + 1;
      let n = T.starts.findIndex((s, k) => s <= from && (T.starts[k + 1] ?? Infinity) > from);
      const flat = s => s.replace(/\s+/g, " ");
      out.push({at: T.lines[n].at, before: flat(T.full.slice(Math.max(0, from - 80), from)), hit: flat(T.full.slice(from, to)), after: flat(T.full.slice(to, to + 80))});
    }
    return out;
  }
  /* until: the time of the first later move, or null when nothing later is hidden. A passage at or after it has not
   * been reached. time: the player's answer when a quote is said more than once. */
  function check(T, quote, {until = null, time = null} = {}) {
    const all = find(T, quote), now = all.filter(p => until === null || p.at === null || p.at < until), later = all.length > now.length;
    if (!all.length) return {status: "missing"};
    if (!now.length) return {status: "later"};
    // context after a passage stops at what has been reached
    const cut = p => until === null ? p : {...p, after: ""};
    if (now.length === 1) return {status: "unique", passage: cut(now[0]), later};
    if (time !== null) {
      const near = now.filter(p => p.at !== null).sort((a, b) => Math.abs(a.at - time) - Math.abs(b.at - time)), [x, y] = near;
      if (x && Math.abs(x.at - time) <= 60 && (!y || Math.abs(y.at - time) !== Math.abs(x.at - time))) return {status: "chosen", passage: cut(x), count: now.length};
      return {status: "repeated", count: now.length, nothing: true};
    }
    return {status: "repeated", count: now.length};
  }
  // Every quote the map uses up to step i, once each, with the move it belongs to.
  function quotes(g, list, i) {
    const rows = [], seen = new Set(), names = new Map((g.spatial?.units || []).map(u => [u.id, u.name]));
    const add = (q, step, what) => { q = String(q || "").trim(); const k = step + "|" + q; if (q && !seen.has(k)) { seen.add(k); rows.push({quote: q, step, what}); } };
    for (const u of g.spatial?.units || []) add(u.evidence, 0, u.name || u.id);
    for (const o of g.spatial?.objectives || []) add(o.evidence, 0, o.name || o.id);
    for (const t of [...(g.spatial?.terrain || []), ...(g.spatial?.zones || [])]) add(t.evidence, 0, t.name || "Deployment zone");
    for (let n = 1; n <= i; n++) {
      const s = list[n]?.spatial; if (!s) continue;
      for (const k of ["evidence", "positionEvidence", "statusEvidence", "targetStatusEvidence", "controlEvidence"]) add(s[k], n, names.get(s.unitId) || list[n].unit || "Move " + (n + 1));
    }
    return rows;
  }
  function untilOf(list, i) {
    const t = s => C().seconds(s?.ts), here = list.slice(0, i + 1).map(t).filter(x => x !== null).at(-1) ?? -1;
    return list.slice(i + 1).map(t).find(x => x !== null && x > here) ?? null;
  }
  function html(T, g, list, i, times = {}) {
    const until = untilOf(list, i), rows = quotes(g, list, i);
    if (!rows.length) return '<p class="src">No quotes behind the map up to this move.</p>';
    const said = p => (p.at === null ? "" : `<b>${esc(C().clock(p.at))}</b> `) + `…${esc(p.before)}<mark>${esc(p.hit)}</mark>${esc(p.after)}…`;
    return (T.timed ? "" : '<p class="src">This transcript has no times, so Pip can\'t tell when a quote was said.</p>') + `<ul class="plan">${rows.map(r => {
      const key = r.step + "|" + r.quote, c = check(T, r.quote, {until, time: times[key] ?? null});
      const head = `<b>${esc(r.what)}</b> · ${r.step ? "move " + (r.step + 1) : "deployment"} · `;
      const body = c.status === "missing" ? `“${esc(r.quote)}” is not in this transcript. Check this position.` :
        c.status === "later" ? "The words behind this are spoken after the move on screen. They stay hidden until you get there. Check when this really became known." :
        c.status === "repeated" ? `“${esc(r.quote)}” is said ${c.count} times so far. ${c.nothing ? "None of them is near that time. " : ""}<label>Which time?<input data-quote-time="${esc(key)}" placeholder="e.g. 1:12:05" inputmode="numeric"></label>` :
        "found · " + said(c.passage);
      return `<li data-quote="${c.status}">${head}${body}</li>`;
    }).join("")}</ul>`;
  }
  const api = {load, find, check, quotes, untilOf, html};
  if (node) module.exports = api;
  else root.WHQuoteCheck = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
