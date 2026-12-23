/* Immutable replay sources. IDs locate a fact; matching also requires exact
 * action content and an unambiguous subject. Never match by array offset. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const map = () => node ? require("./game_map.js") : root.WHGameMap;
  const stepper = () => node ? require("./game_stepper.js") : root.WHGameStepper;
  const obj = x => x && typeof x === "object" && !Array.isArray(x);
  const key = x => typeof x === "string" && /^[a-zA-Z0-9_.:-]{1,128}$/.test(x);
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const canonical = x => JSON.stringify(x, (_, v) => obj(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
  // Synchronous, non-cryptographic local keys. The source_hash on an extraction
  // is separately computed with SHA-256 over the original transcript.
  function fingerprint(value) {
    const s = canonical(value);
    let a = 2166136261, b = 5381;
    for (let i = 0; i < s.length; i++) {
      a = Math.imul(a ^ s.charCodeAt(i), 16777619);
      b = Math.imul(b, 33) ^ s.charCodeAt(i);
    }
    return (a >>> 0).toString(36) + "-" + (b >>> 0).toString(36);
  }
  function identity(g) {
    const {id, extracted, source, source_hash, revisionId, gameId, parentRevision, ...facts} = g;
    const sourceHash = key(g.source_hash) ? g.source_hash : "legacy-" + fingerprint([g.game, id || facts]);
    return {sourceHash, gameId:g.game + "-" + sourceHash, revisionId:"rev-" + fingerprint([sourceHash, {...facts,source_hash:sourceHash}])};
  }
  function actionKey(e) {
    return canonical([e.round,e.turn,e.phase,e.side,e.unit,e.event,e.target,e.objective,e.result,e.ts,
      e.spatial?.unitId,e.spatial?.targetId,e.spatial?.objectiveId]);
  }
  function eventIds(events) {
    const used = new Set(["start","all"]);
    return events.map(e => {
      const base = key(e.eventId) ? e.eventId : "event-" + fingerprint(actionKey(e));
      let id = base, n = 1;
      while (used.has(id)) id = base.slice(0,116) + "." + (++n);
      used.add(id);
      return id;
    });
  }
  function revision(record, previous) {
    const {gameId,revisionId} = identity(record);
    const old = previous && identity(previous);
    check(!old || old.gameId === gameId, "This transcript does not match the selected game.");
    const id = "replay-" + fingerprint(gameId) + "-" + revisionId;
    return {...record, gameId, revisionId, id, parentRevision:old && old.revisionId !== revisionId ? old.revisionId : null};
  }
  const empty = () => ({observations:[], board:null});
  function apply(g, edits = empty()) {
    const {sourceHash} = identity(g);
    const editor = node ? require("./game_map_editor.js") : root.WHGameMapEditor;
    const context = edits.board && editor?.context(edits.board);
    if (edits.board) {
      const s = g.spatial || {};
      check(s.width == null && s.height == null && !s.units?.some(u => u.pos) && !s.objectives?.some(o => o.pos) &&
        !s.terrain?.length && !s.zones?.length && !g.events?.some(e => e.spatial?.to || e.spatial?.path?.length) &&
        !(edits.board.template && s.objectives?.length), "This source already supplies board geometry. Check its coordinate frame first.");
    }
    check(!edits.board || (context && edits.board.game === g.game && edits.board.orientation === "upper-left"), "Incompatible board or orientation.");
    if (!edits.board && !edits.observations.length) return {...g,source_hash:sourceHash};
    const spatial = g.spatial || {};
    check(!spatial.version || [1,2].includes(spatial.version), "Cannot amend this map version.");
    return {...g,source_hash:sourceHash,spatial:{...spatial,...context,version:2,
      observations:[...(spatial.version === 2 ? spatial.observations : []),...edits.observations]}};
  }
  const objective = o => ["objective-position","control"].includes(o.kind);
  const group = (frame,o) => objective(o) ? frame.objectives : frame.units;
  // Evidence for an automatic grade. A concession needs a named winner and a recorded reason.
  function verifiedWinner(f) {
    if (!obj(f) || f.verified !== true) return null;
    if (f.winner != null && !["A","B","draw"].includes(f.winner)) return null;
    const score = v => Number.isSafeInteger(v) && v >= 0;
    if ([f.a,f.b].some(v => v != null && !score(v))) return null;
    if (typeof f.note === "string" && f.note.trim()) {
      const named = [...f.note.matchAll(/\b([AB])\s+(?:conceded|concedes)\b/gi)].map(m=>m[1].toUpperCase());
      const documented = named.length || f.concession === true || f.method === "concession";
      if (documented) {
        if (!["A","B"].includes(f.winner) || named.includes(f.winner) || /\b(?:no|never|not|without|possible|if)\b/i.test(f.note)) return null;
        return f.winner;
      }
    }
    if (!score(f.a) || !score(f.b)) return null;
    const result = f.a === f.b ? "draw" : f.a > f.b ? "A" : "B";
    return f.winner == null || f.winner === result ? result : null;
  }
  function validate(g, edits = empty()) {
    check(obj(g) && ["40k","aos"].includes(g.game) && obj(g.armies) && obj(g.armies.A) && obj(g.armies.B), "Missing game system or armies.");
    check(g.final == null || (obj(g.final) && (g.final.verified === undefined || typeof g.final.verified === "boolean") &&
      (g.final.verified !== true || verifiedWinner(g.final))), "Invalid verification or inconsistent final result. Confirm the score and winner or document a concession.");
    const rows = (v, n, type = obj) => v == null || (Array.isArray(v) && v.length <= n && v.every(type));
    check(rows(g.events,2000) && rows(g.reserves,160) && rows(g.destroyed,160) && rows(g.round_vp,2000) &&
      rows(g.decisive,200,v => typeof v === "string") && [g.armies.A,g.armies.B].every(a => rows(a.list,160,v => typeof v === "string")),
      "Damaged or oversized replay.");
    const supplied = (g.events || []).filter(e => e.eventId != null).map(e => e.eventId);
    check(supplied.every(x => key(x) && !["start","all"].includes(x)) && new Set(supplied).size === supplied.length, "Invalid or duplicate event ID.");
    const s = g.spatial;
    check(!s || ([1,2].includes(s.version) && rows(s.units,160) && rows(s.objectives,40) && rows(s.terrain,80) && rows(s.zones,8) &&
      (s.version !== 2 || (Array.isArray(s.observations) && rows(s.observations,50000)))), "Unsupported or damaged map.");
    for (const list of [s?.units || [],s?.objectives || []]) check(list.every(x => key(x.id) && x.id.length <= 64) &&
      new Set(list.map(x => x.id)).size === list.length, "Invalid or duplicate map identity.");
    check(obj(edits) && Array.isArray(edits.observations) && rows(edits.observations,2000), "Invalid corrections.");
    const reviewed = apply(g,edits), list = stepper().steps(reviewed);
    const order = new Map(list.map((e,i) => [e.eventId,i])), seen = new Set(), frames = new Map();
    const initial = [new Set(s?.units?.map(u => u.id)),new Set(s?.objectives?.map(o => o.id))];
    for (const o of reviewed.spatial?.observations || []) {
      const i = order.get(o.occurredAtEventId);
      check(!seen.has(o.id) && map().validObservation(o,reviewed.spatial) && o.sourceHash === reviewed.source_hash &&
        i <= order.get(o.availableAtEventId), "Invalid observation, timing or source.");
      seen.add(o.id);
      if (initial[Number(objective(o))].has(o.subjectId)) continue;
      if (!frames.has(i)) frames.set(i,map().frame(reviewed,list,i));
      check(group(frames.get(i),o).some(u => u.id === o.subjectId), "Unknown subject at the selected step.");
    }
    return reviewed;
  }
  // Only unique exact matches survive. Unresolved rows remain attached to the
  // original revision and are never applied to the candidate board.
  function reconcile(before, after, edits) {
    check(identity(before).gameId === identity(after).gameId, "Different source or system.");
    const a = stepper().steps(before), b = stepper().steps(after);
    function match(id) {
      if (id === "start") return id;
      const e = a.find(x => x.eventId === id);
      if (!e) return null;
      const signature = actionKey(e), hits = list => list.filter(x => actionKey(x) === signature);
      const candidates = hits(b);
      // Identical wording on a replacement action is insufficient when its
      // source ID has changed. Keep the edit on the prior revision for review.
      return hits(a).length === 1 && candidates.length === 1 && candidates[0].eventId === id ? id : null;
    }
    const result = {edits:empty(),unresolved:[]};
    const context = g => canonical([g.spatial?.width,g.spatial?.height,g.spatial?.evidence,g.layout,g.armies.A.faction,g.armies.B.faction]);
    if (edits.board && context(before) === context(after) && !after.spatial?.width && !after.spatial?.objectives?.length)
      result.edits.board = edits.board;
    else if (edits.board) result.unresolved.push(edits.board);
    const old = apply(before,edits), fresh = apply(after,result.edits);
    for (const o of edits.observations) {
      const when = match(o.occurredAtEventId), available = match(o.availableAtEventId);
      const i = a.findIndex(e => e.eventId === o.occurredAtEventId), j = b.findIndex(e => e.eventId === when);
      if (!when || !available || j > b.findIndex(e => e.eventId === available) ||
          (o.precision === "point" && context(old) !== context(fresh))) { result.unresolved.push(o); continue; }
      const prior = group(map().frame(old,a,i),o), current = group(map().frame(fresh,b,j),o);
      const unit = prior.find(u => u.id === o.subjectId);
      const same = x => unit && x.name.toLowerCase() === unit.name.toLowerCase() && x.side === unit.side;
      if (prior.filter(same).length !== 1 || current.filter(same).length !== 1 || current.find(same).id !== unit.id) {
        result.unresolved.push(o); continue;
      }
      result.edits.observations.push({...o,occurredAtEventId:when,availableAtEventId:available});
    }
    return result;
  }
  // Where an orphaned correction might belong now. Ranked by squad and time, never applied without the player's choice.
  function candidates(before, after, list, oldEdits, edits, at = Infinity) {
    const a = stepper().steps(before), b = stepper().steps(after), old = apply(before,oldEdits), fresh = apply(after,edits);
    const end = Math.min(b.length-1,at), all = end === b.length-1, frames = new Map(), rows = [];
    const lower = s => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
    const pool = (o,j) => { if (!frames.has(j)) frames.set(j,map().frame(fresh,b,j)); return group(frames.get(j),o); };
    const secs = s => /^\[?\d+(:\d\d)+/.test(s || "") ? s.replace(/[\[\]]/g,"").split(":").reduce((n,v) => 60*n+parseFloat(v),0) : null;
    // The player's own note about a later moment is held back too, by round and by time where both are known.
    const ahead = (x,y) => x.round > y.round || (x.round === y.round && secs(x.ts) != null && secs(y.ts) != null && secs(x.ts) > secs(y.ts));
    let later = 0;
    for (const o of list) {
      const i = a.findIndex(e => e.eventId === o.occurredAtEventId), was = a[i];
      const subject = was && group(map().frame(old,a,i),o).find(u => u.id === o.subjectId);
      if (!subject || (!all && ahead(was,b[end]))) { later++; continue; }
      const same = u => lower(u.name) === lower(subject.name) && (objective(o) || u.side === subject.side);
      const options = [];
      for (let j = 0; j <= end; j++) {
        const e = b[j], named = j > 0 && (objective(o) ? lower(e.objective) === lower(subject.name) :
          [e.unit,e.target].some(n => lower(n) === lower(subject.name)));
        const score = (named ? 4 : 0) + (was.ts && e.ts === was.ts ? 4 : 0) + (e.round === was.round ? 2 : 0) + (e.phase === was.phase ? 1 : 0);
        const subjects = score < 4 ? [] : pool(o,j).filter(same).map(u => ({id:u.id,name:u.name,side:u.side || null,number:pool(o,j).indexOf(u)+1}));
        if (subjects.length) options.push({step:j,event:e,subjects,score});
      }
      options.sort((x,y) => y.score-x.score || x.step-y.step);
      if (!options.length && !all) { later++; continue; }
      rows.push({observation:o,subject:{name:subject.name,side:subject.side || null},from:{step:i,round:was.round,phase:was.phase,ts:was.ts,event:was.event},options:options.slice(0,6)});
    }
    return {rows,later};
  }
  function exportText(g, edits = empty(),mapRevision,maps = []) {
    validate(g,edits);
    return JSON.stringify({format:"pip-reviewed-game",version:1,...identity(g),record:g,edits,mapRevision,
      ...(maps.length ? {maps:maps.map(({id,edits,parents,at,archived}) => ({id,edits,parents,at,...(archived ? {archived} : {})}))} : {})});
  }
  const mapId = id => typeof id === "string" && /^map-[a-zA-Z0-9-]{1,90}$/.test(id);
  function restore(text) {
    check(typeof text === "string", "Expected a replay backup.");
    const v = JSON.parse(text);
    check(v?.format === "pip-reviewed-game" && v.version === 1 && obj(v.record) && obj(v.edits), "Unsupported replay backup.");
    const ref = identity(v.record);
    check(Object.keys(ref).every(k => v[k] === ref[k]), "Backup revision mismatch.");
    validate(v.record,v.edits);
    const result = {record:v.record,edits:v.edits};
    if (v.mapRevision != null && v.mapRevision !== "original") {
      check(mapId(v.mapRevision), "Invalid map revision.");
      result.mapRevision = v.mapRevision;
    }
    // Every saved map of this replay, so bookmarks made on an earlier one still open.
    if (v.maps !== undefined) {
      check(Array.isArray(v.maps), "Invalid saved maps.");
      const seen = new Set();
      result.maps = v.maps.map(m => {
        check(obj(m) && mapId(m.id) && !seen.has(m.id) && obj(m.edits) && Array.isArray(m.parents) &&
          m.parents.every(p => p === "original" || mapId(p)), "Invalid saved map.");
        seen.add(m.id); validate(v.record,m.edits);
        return {id:m.id,edits:m.edits,parents:m.parents,at:Number.isFinite(m.at) ? m.at : 0,...(m.archived === true ? {archived:true} : {})};
      });
    }
    return result;
  }
  const api = {verifiedWinner,empty,identity,candidates,steps:g => stepper().steps(g),eventIds,revision,apply,validate,reconcile,exportText,restore,fingerprint};
  if (node) module.exports = api; else root.WHGameRecord = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
