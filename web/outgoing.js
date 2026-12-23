/* What leaves the page when an assistant is asked (burndown 139). The player can leave out their own free text: the deployment
 * notes, and lines in a pasted list that are not units (often a name or an event). It is taken out of a copy used for the
 * request only, so the setup on screen stays as typed. Pure functions; the choice itself is kept on this device.
 * Exposes WHOutgoing. */
(function (root) {
  "use strict";
  const KEY = "wh-outgoing-v1", IDS = ["ra", "rb", "la", "lb"];
  const read = () => { try { const v = JSON.parse(root.localStorage.getItem(KEY) || "[]"); return new Set(Array.isArray(v) ? v.filter(x => IDS.includes(x)) : []); } catch { return new Set(); } };
  let omit = null;
  const chosen = () => omit || (omit = read());
  function choose(id, leaveOut) {
    if (!IDS.includes(id)) return; const o = chosen(); if (leaveOut) o.add(id); else o.delete(id);
    try { root.localStorage.setItem(KEY, JSON.stringify([...o])); } catch { /* still applies for this visit */ }
  }
  const unread = (match, side) => (match?.[side]?.missedAt || []).map(x => ({at: x.at, line: String(x.line || "")}));
  // The player's own notes that a request would carry now: [{id, label, text}]
  function notes(s, match) {
    const out = [];
    for (const k of ["a", "b"]) {
      const army = `Army ${k.toUpperCase()}`, lines = unread(match, k);
      if (String(s["r" + k] || "").trim()) out.push({id: "r" + k, label: `${army}: deployment and reserves notes`, text: s["r" + k]});
      if (lines.length) out.push({id: "l" + k, label: `${army}: ${lines.length} line${lines.length === 1 ? "" : "s"} in the list the page could not read as a unit`, text: lines.map(x => x.line).join("\n")});
    }
    return out;
  }
  // A copy of the setup without what was left out. The original is not touched.
  function strip(s, match, out = chosen()) {
    const c = {...s};
    for (const k of ["a", "b"]) {
      if (out.has("r" + k)) c["r" + k] = "";
      if (out.has("l" + k)) { const gone = new Set(unread(match, k).map(x => x.at)); c["l" + k] = String(s["l" + k] || "").split(/\r?\n/).filter((_, i) => !gone.has(i)).join("\n"); }
    }
    return c;
  }
  const matches = (match, out = chosen()) => Object.fromEntries(["a", "b"].map(k => [k, out.has("l" + k) && match[k] ? {...match[k], missed: [], missedAt: []} : match[k]]));
  // Last check on the finished text: a line that was left out may still be quoted by a list check.
  function scrub(text, s, match, out = chosen()) {
    for (const n of notes(s, match)) if (out.has(n.id)) for (const line of n.text.split(/\r?\n/).map(x => x.trim()).filter(x => x.length >= 6))
      for (const form of [line, JSON.stringify(line).slice(1, -1)]) text = text.split(form).join("(left out)");
    return text;
  }
  // The parts of a prompt by its own headings: [{title, chars}]
  function sections(text) {
    const rows = []; let now = {title: "Who Pip is and the task", chars: 0};
    for (const line of String(text).split("\n")) {
      const t = line.trim(), m = /^==\s*(.+?)\s*==$/.exec(t) || /^##\s+(.+)$/.exec(t) || /^([A-Z][A-Z0-9 ,&'’/-]{5,}[A-Z])(?=$|[\s:(.])/.exec(t);
      if (m) { if (now.chars) rows.push(now); const s = m[1].replace(/\s+/g, " "); now = {title: s === s.toUpperCase() ? (s[0] + s.slice(1).toLowerCase()).replace(/\bpip\b/g, "Pip").replace(/\barmy ([ab])\b/gi, (_, x) => "Army " + x.toUpperCase()) : s, chars: 0}; }
      now.chars += line.length + 1;
    }
    rows.push(now); return rows;
  }
  const api = {KEY, notes, strip, matches, scrub, sections, choose, chosen, reset() { omit = null; }};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHOutgoing = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
