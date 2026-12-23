/* A battle report too long for one request, read in overlapping parts and joined into one game (burndown 116).
 * Part 1 settles which army is side A; later parts are told, and swapped back if they answer the other way round.
 * An action both parts describe in the overlap is kept once. The final result is taken from the last part only.
 * Pure functions apart from run(), which asks for the parts and keeps those that worked. Exposes WHGameJoin. */
(function (root) {
  "use strict";
  const bytes = s => new TextEncoder().encode(s).length;
  const words = s => String(s || "").toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // Parts of at most `max` bytes, cut between lines; each starts with the last `overlap` bytes of the one before.
  function split(text, max, overlap = Math.min(6000, Math.floor(max / 5))) {
    const lines = String(text).split("\n").flatMap(l => {
      if (bytes(l) <= max / 4) return [l];
      const out = []; let row = "";
      for (const w of l.split(/(?<=\s)/)) { if (row && bytes(row + w) > max / 4) { out.push(row); row = ""; } row += w; }
      return row ? [...out, row] : out;
    });
    const size = lines.map(l => bytes(l) + 1), parts = [];
    for (let from = 0; from < lines.length;) {
      let to = from, n = 0;
      while (to < lines.length && (to === from || n + size[to] <= max)) n += size[to++];
      parts.push({text: lines.slice(from, to).join("\n"), overlap: ""});
      if (to >= lines.length) break;
      let back = to, m = 0;
      while (back - 1 > from && m + size[back - 1] <= overlap) m += size[--back];
      from = back;
      parts.at(-1).next = lines.slice(back, to).join("\n");
    }
    return parts.map((p, i) => ({text: p.text, overlap: i ? parts[i - 1].next : ""}));
  }
  const other = k => k === "A" ? "B" : k === "B" ? "A" : k;
  // The same record seen from the other side.
  function swap(g) {
    const ab = o => o && typeof o === "object" ? {...o, A: o.B, B: o.A} : o, vp = r => ({...r, a: r.b, b: r.a}), side = r => ({...r, side: other(r.side)});
    const area = r => r === "a-deployment" ? "b-deployment" : r === "b-deployment" ? "a-deployment" : r;
    const spot = s => s && {...s, ...(s.owner ? {owner: other(s.owner)} : {}), ...(s.region ? {region: area(s.region)} : {})};
    return {...g, armies: ab(g.armies), missions: ab(g.missions), first_turn: other(g.first_turn), reserves: g.reserves?.map(side), destroyed: g.destroyed?.map(side),
      events: g.events?.map(e => ({...side(e), ...(e.spatial ? {spatial: spot(e.spatial)} : {})})), round_vp: g.round_vp?.map(vp),
      final: g.final && {...vp(g.final), winner: other(g.final.winner)},
      ...(g.spatial ? {spatial: {...g.spatial, units: g.spatial.units?.map(u => spot(side(u))), objectives: g.spatial.objectives?.map(spot), zones: g.spatial.zones?.map(side)}} : {})};
  }
  // "same", "reversed" or null when the part doesn't name these two armies.
  function sides(first, g) {
    const f = (x, k) => words(x?.armies?.[k]?.faction), [a, b] = [f(first, "A"), f(first, "B")], [x, y] = [f(g, "A"), f(g, "B")];
    if (a === b) return x === a && y === b ? "same" : null; // a mirror match: the names can't tell, the instruction does
    if ((x === a || !x) && (y === b || !y)) return "same";
    return (x === b || !x) && (y === a || !y) ? "reversed" : null;
  }
  const alike = (a, b) => { const x = new Set(words(a).split(" ").filter(w => w.length > 2)), y = new Set(words(b).split(" ").filter(w => w.length > 2)); if (!x.size || !y.size) return 0; return [...x].filter(w => y.has(w)).length / Math.min(x.size, y.size); };
  const sameAction = (a, b) => a.side === b.side && Number(a.round) === Number(b.round) && words(a.phase) === words(b.phase) && words(a.unit) === words(b.unit) &&
    (a.ts && b.ts ? String(a.ts) === String(b.ts) || alike(a.event, b.event) >= 0.6 : alike(a.event, b.event) >= 0.6);
  function join(parts) {
    const first = parts[0], out = {...first, events: [...(first.events || [])]};
    const units = new Map((first.spatial?.units || []).map(u => [u.id, u])), marks = new Map((first.spatial?.objectives || []).map(o => [o.id, o]));
    // the opening part's rows are deployment facts; one first named later keeps its name, not a place
    const addRow = (map, rows, add, same) => { const bad = new Set(); for (const r of rows || []) { const old = map.get(r.id); if (!old) { map.set(r.id, add(r)); } else if (!same(old, r)) bad.add(r.id); } return bad; };
    const list = k => [...(first[k] || [])], extra = {reserves: list("reserves"), destroyed: list("destroyed"), round_vp: list("round_vp"), decisive: list("decisive")};
    for (const g of parts.slice(1)) {
      const badUnits = addRow(units, g.spatial?.units, u => ({id: u.id, side: u.side, name: u.name, pos: null, region: null, evidence: u.evidence}), (a, b) => a.side === b.side && words(a.name) === words(b.name));
      const badMarks = addRow(marks, g.spatial?.objectives, o => ({id: o.id, name: o.name, pos: null, region: null, evidence: o.evidence, owner: "unknown"}), (a, b) => words(a.name) === words(b.name));
      // Only the tail of what is already there can be described again, and each action at most once.
      const tail = out.events.slice(-40), used = new Set(), head = (g.events || []).slice(0, 40);
      const repeat = e => { const n = tail.findIndex((x, i) => !used.has(i) && sameAction(x, e)); if (n < 0) return false; used.add(n); return true; };
      for (const e of g.events || []) {
        if (head.includes(e) && repeat(e)) continue;
        const s = e.spatial, clear = s && !badUnits.has(s.unitId) && !badUnits.has(s.targetId) && !badMarks.has(s.objectiveId);
        out.events.push(s && !clear ? (({spatial, ...rest}) => rest)(e) : e);
      }
      for (const [k, key] of [["reserves", r => [r.side, words(r.unit), r.arrived_round]], ["destroyed", r => [r.side, words(r.unit), r.round]], ["round_vp", r => [r.round, r.a, r.b]], ["decisive", r => words(r)]]) {
        const left = extra[k].map(r => JSON.stringify(key(r)));
        for (const r of g[k] || []) { const n = left.indexOf(JSON.stringify(key(r))); if (n >= 0) left.splice(n, 1); else extra[k].push(r); }
      }
    }
    const stated = [...new Set(parts.filter(p => p.round_vp?.some(r => r.a != null || r.b != null)).map(p => p.vp_basis || null))];
    Object.assign(out, extra, {final: parts.at(-1).final || null, vp_basis: stated.length === 1 ? stated[0] : null, parts: parts.length});
    // event ids are given again after joining, so two parts can't use one id for different actions
    out.events = out.events.map(({eventId, ...e}) => e);
    if (first.spatial || units.size) out.spatial = {version: 1, ...first.spatial, units: [...units.values()], objectives: [...marks.values()]};
    return out;
  }
  // What a later part has to be told, so its sides and squad numbers agree with the first.
  function brief(first, n, total) {
    const u = (first.spatial?.units || []).slice(0, 80).map(x => `${x.id} = ${x.side} ${x.name}`).join("; "), o = (first.spatial?.objectives || []).slice(0, 20).map(x => `${x.id} = ${x.name}`).join("; ");
    return `This is part ${n} of ${total} of one long transcript. It starts with a few lines you have seen the end of before. Side A is ${first.armies?.A?.faction || "the first army"}${first.armies?.A?.detachment ? " (" + first.armies.A.detachment + ")" : ""}; side B is ${first.armies?.B?.faction || "the second army"}${first.armies?.B?.detachment ? " (" + first.armies.B.detachment + ")" : ""}. Keep these sides whoever speaks first here. ` +
      `Record only what is said in this part.${n < total ? ' The game is not over: set every value in "final" to null.' : ' Give "final" only if this part states it.'}${u ? " Squad ids already in use: " + u + "." : ""}${o ? " Objective ids already in use: " + o + "." : ""}`;
  }
  const kept = new Map(); // key -> parts already read, until the page closes
  /* ask(text, brief) -> record. Reads each part once; a second run with the same key asks only for the parts that failed.
   * Throws {message, failed:[n], total} while any part is missing: no half game and no result is ever returned. */
  async function run(key, text, max, ask, say = () => {}) {
    const parts = split(text, max), got = kept.get(key) || kept.set(key, []).get(key), failed = [];
    for (let i = 0; i < parts.length; i++) {
      if (got[i]) continue;
      say(i + 1, parts.length);
      try {
        const g = await ask(parts[i].text, i ? brief(got[0], i + 1, parts.length) : `This is part 1 of ${parts.length} of one long transcript. Record only what is said in this part. The game is not over: set every value in "final" to null.`);
        if (!g?.armies) throw Error("the record came back in the wrong shape");
        const how = i ? sides(got[0], g) : "same";
        if (!how) throw Error("this part names different armies");
        if (i && g.game && got[0].game && g.game !== got[0].game) throw Error("this part names another game system");
        got[i] = how === "reversed" ? swap(g) : g;
      } catch (e) {
        failed.push({n: i + 1, why: String(e?.code || e?.message || "unknown")});
        if (!i) break; // the other parts need its sides
      }
    }
    if (failed.length) throw Object.assign(Error(`Part ${failed.map(f => f.n).join(" and ")} of ${parts.length} failed (${failed[0].why}). The parts that worked are kept until you close the page.`), {failed: failed.map(f => f.n), total: parts.length});
    kept.delete(key);
    return join(got);
  }
  const api = {split, swap, sides, join, brief, run};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameJoin = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
