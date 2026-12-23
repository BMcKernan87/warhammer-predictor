/* Private, append-only map revisions. Saving two children of one revision
 * leaves two recoverable heads. Never resolve device conflicts by timestamp. */
(function(root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const R = node ? require("./game_record.js") : root.WHGameRecord;
  const prefix = "pip-replay-v1:";
  const uid = () => root.crypto?.randomUUID?.() || Date.now().toString(36) + "-" + Math.random().toString(36).slice(2);
  const local = () => { try { return root.localStorage; } catch { return null; } };
  const clone = x => JSON.parse(JSON.stringify(x));
  const original = () => ({id:"original",edits:R.empty(),parents:[]});
  function create(storage = local()) {
    const docs = new Map(), sources = new Map(), progress = new Map();
    let remote = null, localOK = false, syncing = false, error = false, scope = prefix;
    const status = () => (localOK ? "Saved on this device" : "Session only") +
      (error ? " · private sync unavailable" : syncing ? " · syncing" : "");
    function read() {
      try {
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (!k?.startsWith(scope) || docs.has(k.slice(scope.length)) || sources.has(k.slice(scope.length))) continue;
          if (k.startsWith(scope+"cursor-")) continue;
          const row = JSON.parse(storage.getItem(k));
          if (k === scope + row.id && row.id.startsWith("map-")) docs.set(row.id,row);
          if (k === scope + row.id && row.id.startsWith("source-")) sources.set(row.id,row);
        }
      } catch { localOK = false; }
    }
    function cache(row) {
      try { storage.setItem(scope + row.id,JSON.stringify(row)); localOK = true; }
      catch { localOK = false; }
    }
    read();
    async function connect(db,user) {
      if (!db || !user?.id) return;
      try {
        const id = await user.id();
        if (!id) return;
        scope = prefix + R.fingerprint(id) + ":";
        docs.clear(); sources.clear(); progress.clear(); read();
        remote = db.collection("data/users/" + id);
        await refresh();
        // Retry private writes missed while this signed-in device was offline.
        for (const row of docs.values()) if (!row.synced) await sync(row);
      } catch { remote = null; error = true; }
    }
    async function refresh() {
      read();
      if (!remote) return;
      try {
        const snapshot = await remote.get();
        for (const doc of snapshot.docs || []) {
          if (!doc.id.startsWith("map-")) continue;
          const row = doc.data();
          if (row?.id !== doc.id || !Array.isArray(row.parents)) continue;
          const entry = {...row,synced:true};
          docs.set(row.id,entry); cache(entry);
        }
        error = false;
      } catch { error = true; }
    }
    async function sync(row) {
      if (!remote) return status();
      syncing = true;
      try {
        await remote.doc(row.id).set(clone(row));
        row.synced = true; cache(row); error = false;
        return "Saved to your private record" + (localOK ? " and this device" : "");
      } catch { error = true; }
      finally { syncing = false; }
      return status();
    }
    function heads(g,ref = R.identity(g)) {
      read();
      const versions = [...docs.values()].filter(d => d.revisionId === ref.revisionId && d.gameId === ref.gameId &&
        d.sourceHash === ref.sourceHash && Array.isArray(d.parents));
      const parents = new Set(versions.flatMap(d => d.parents));
      return versions.filter(d => !parents.has(d.id)).sort((a,b) => a.id.localeCompare(b.id));
    }
    function session(g) {
      const ref = R.identity(g);
      let current = original(), message = "", undo = [], redo = [];
      function select(row) {
        R.validate(g,row.edits);
        current = row;
        undo = []; redo = [];
      }
      const initial = heads(g);
      if (initial.length === 1) {
        try { select(initial[0]); } catch { message = "A saved map needs review. The original is shown."; }
      }
      function save(edits,step,mode = "edit",parents = [current.id],restoreId) {
        const data = clone(edits);
        data.observations = data.observations.map(o => o.id ? o : {...o,
          id:"fix-" + uid(),sourceHash:ref.sourceHash,sourceRef:o.sourceRef || step.ts || step.eventId,
          occurredAtEventId:step.eventId,availableAtEventId:step.eventId});
        R.validate(g,data);
        const versions = heads(g,ref);
        if (mode !== "resolve" && ((versions.length && !versions.some(v => v.id === current.id)) || versions.length > 1))
          throw new Error("A newer map is available. Compare saved copies before editing.");
        const row = {...ref,id:restoreId && !docs.has(restoreId) ? restoreId : "map-" + uid(),edits:data,parents,at:Date.now()};
        if (mode === "edit") { undo.push(current.edits); redo = []; }
        if (mode === "undo") { redo.push(current.edits); undo.pop(); }
        if (mode === "redo") { undo.push(current.edits); redo.pop(); }
        current = row;
        docs.set(row.id,row); cache(row);
        const pending = sync(row);
        message = status();
        return pending.then(text => { if (row === current) message = text; return text; });
      }
      return {
        ref, save, select,
        get current() { return current; }, get message() { return message; },
        get canUndo() { return !!undo.length; }, get canRedo() { return !!redo.length; },
        undo:() => save(undo.at(-1),null,"undo"), redo:() => save(redo.at(-1),null,"redo"),
        versions:() => heads(g,ref),
        pinned(id) {
          const row = id === "original" ? original() : docs.get(id);
          if (!row || (id !== "original" && (row.gameId !== ref.gameId || row.revisionId !== ref.revisionId))) return false;
          select(row); return true;
        },
        resolve:row => save(row.edits,null,"resolve",heads(g).map(d => d.id)),
        reviewed:() => R.apply(g,current.edits),
        backup:() => R.exportText(g,current.edits,current.id)
      };
    }
    // Local archives are kept out of the shared games collection. Transcripts
    // themselves and personal correction notes are never written to that path.
    function remember(g) {
      const row = {id:"source-" + R.identity(g).revisionId,record:g};
      sources.set(row.id,row); cache(row);
      return status();
    }
    // Take an imported archive off this device. Its map corrections and practice history stay, and match again if it returns.
    function forget(g) {
      const id = "source-" + R.identity(g).revisionId;
      sources.delete(id);
      try { storage.removeItem(scope + id); } catch { /* session only */ }
    }
    function records() {
      const games = [];
      for (const row of sources.values()) {
        try { R.validate(row.record); games.push(row.record); } catch { /* never load damaged records */ }
      }
      return games;
    }
    async function restore(text) {
      const {record,edits,mapRevision} = R.restore(text);
      const g = R.revision({...record,source_hash:R.identity(record).sourceHash});
      R.validate(g,edits);
      const versions = heads(g);
      // Undoing the first edit creates an empty but addressable map. Preserve
      // that key for lessons, even if another map has the same contents.
      const existing = mapRevision && docs.get(mapRevision);
      const sameEdits = row => R.fingerprint(row.edits) === R.fingerprint(edits);
      if (existing && (existing.revisionId !== g.revisionId || existing.gameId !== g.gameId || !sameEdits(existing)))
        throw new Error("This map ID already identifies a different replay or correction. The saved copy was kept.");
      const needsRestore = mapRevision ? !existing :
        (edits.board || edits.observations.length) && !versions.some(sameEdits);
      if (needsRestore) {
        const state = session(g);
        await state.save(edits,null,"resolve",["original"],mapRevision);
      }
      return {record:g,message:remember(g)};
    }
    async function carry(previous,g) {
      const versions = heads(previous);
      if (!versions.length || heads(g).length) return "";
      if (versions.length > 1) return "The previous revision has conflicting maps. Both are preserved there.";
      const {edits,unresolved} = R.reconcile(previous,g,versions[0].edits);
      let message = "";
      if (edits.board || edits.observations.length) message = await session(g).save(edits,null);
      if (unresolved.length) message += " " + unresolved.length + " unmatched edits remain on the earlier revision.";
      return message;
    }
    // Study progress is device-local, scoped to the current account and exact extraction.
    function cursor(ref, location) {
      const key = scope+"cursor-"+ref.revisionId;
      if (location) {
        const row = {gameId:ref.gameId, eventId:location.eventId, mapRevision:location.mapRevision};
        progress.set(key,row);
        try { storage.setItem(key,JSON.stringify(row)); } catch { /* session only */ }
      }
      let row = progress.get(key);
      try { row ||= JSON.parse(storage.getItem(key)); } catch { /* missing or damaged */ }
      return row?.gameId === ref.gameId && typeof row.eventId === "string" &&
        typeof row.mapRevision === "string" ? row : null;
    }
    return {session,connect,refresh,heads,records,remember,forget,restore,carry,cursor};
  }
  const api = {create};
  if (node) module.exports = api; else root.WHGameReviews = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
