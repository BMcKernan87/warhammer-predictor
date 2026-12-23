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
    const docs = new Map(), sources = new Map();
    let remote = null, localOK = false, syncing = false, error = false, scope = prefix;
    const status = () => (localOK ? "Saved on this device" : "Session only") +
      (error ? " · private sync unavailable" : syncing ? " · syncing" : "");
    function read() {
      try {
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (!k?.startsWith(scope) || docs.has(k.slice(scope.length)) || sources.has(k.slice(scope.length))) continue;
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
        docs.clear(); sources.clear(); read();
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
    function all(ref) {
      read();
      return [...docs.values()].filter(d => d.revisionId === ref.revisionId && d.gameId === ref.gameId &&
        d.sourceHash === ref.sourceHash && Array.isArray(d.parents));
    }
    // An archived map only exists so that links to it keep opening. It is never a copy to choose between.
    function heads(g,ref = R.identity(g)) {
      const versions = all(ref).filter(d => !d.archived);
      const parents = new Set(versions.flatMap(d => d.parents));
      return versions.filter(d => !parents.has(d.id)).sort((a,b) => a.id.localeCompare(b.id));
    }
    function session(g) {
      const ref = R.identity(g);
      let current = original(), message = "", undo = [], redo = [], leftover = null;
      function select(row) {
        R.validate(g,row.edits);
        current = row;
        undo = []; redo = [];
      }
      const initial = heads(g);
      if (initial.length === 1) {
        try { select(initial[0]); } catch { message = "A saved map needs review. The original is shown."; }
      }
      function save(edits,step,mode = "edit",parents = [current.id]) {
        const data = clone(edits);
        // A fact told at this step can have happened earlier. It is still only known from here on.
        data.observations = data.observations.map(o => o.id ? o : {...o,
          id:"fix-" + uid(),sourceHash:ref.sourceHash,sourceRef:o.sourceRef || step.ts || step.eventId,
          occurredAtEventId:o.occurredAtEventId || step.eventId,availableAtEventId:step.eventId});
        R.validate(g,data);
        const versions = heads(g,ref);
        if (mode !== "resolve" && ((versions.length && !versions.some(v => v.id === current.id)) || versions.length > 1))
          throw new Error("A newer map is available. Compare saved copies before editing.");
        const row = {...ref,id:"map-" + uid(),edits:data,parents,at:Date.now()};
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
        /* Corrections the newer extraction could not place on its own (#122). `at` is the step on screen: a later move is
         * never offered, only counted. Each candidate is a move in this record; the player picks one, or none. */
        orphans(previous,at = Infinity) {
          const none = {rows:[],later:0,board:false,conflict:false};
          if (!previous || R.identity(previous).revisionId === ref.revisionId || R.identity(previous).gameId !== ref.gameId) return none;
          const old = heads(previous);
          if (old.length !== 1) return {...none,conflict:old.length > 1};
          if (leftover?.head !== old[0].id) leftover = {head:old[0].id,rows:R.reconcile(previous,g,old[0].edits).unresolved};
          const unresolved = leftover.rows;
          const waiting = unresolved.filter(o => !(o.id ? current.edits.observations.some(x => x.id === o.id) : current.edits.board));
          const found = R.candidates(previous,g,waiting.filter(o => o.id),old[0].edits,current.edits,at);
          return {...found,board:waiting.some(o => !o.id),conflict:false};
        },
        // Same correction, same id, new place in the newer record. The earlier map is left as it was.
        link(o,eventId,subjectId,now) {
          const list = R.steps(g), index = id => list.findIndex(e => e.eventId === id);
          const occurred = index(eventId), told = o.availableAtEventId === o.occurredAtEventId ? occurred : Math.max(occurred,now);
          if (occurred < 0 || told < 0) throw new Error("Choose a move from this replay.");
          return save({...current.edits,observations:[...current.edits.observations,
            {...o,subjectId,occurredAtEventId:eventId,availableAtEventId:list[told].eventId}]},null);
        },
        backup:() => R.exportText(g,current.edits,current.id,all(ref))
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
      const {record,edits,mapRevision,maps = []} = R.restore(text);
      const g = R.revision({...record,source_hash:R.identity(record).sourceHash});
      R.validate(g,edits);
      const ref = R.identity(g), add = async row => {
        if (docs.has(row.id)) return;
        docs.set(row.id,row); cache(row); await sync(row);
      };
      // One map id can't stand for two corrections: refuse the file before anything is changed.
      for (const m of [...maps,...(mapRevision ? [{id:mapRevision,edits}] : [])]) {
        const here = docs.get(m.id);
        if (here && (here.gameId !== ref.gameId || here.revisionId !== ref.revisionId || R.fingerprint(here.edits) !== R.fingerprint(m.edits)))
          throw Error("A map in this backup has the same id as a different replay or correction saved here. Nothing was changed.");
      }
      for (const m of maps) await add({...ref,...clone(m)});
      // Backups made before every map was included name only the open one. Undone maps count too: a bookmark can point at them.
      const edited = edits.board || edits.observations.length;
      if (mapRevision ? !docs.has(mapRevision) : edited) {
        const versions = heads(g), same = versions.some(v => R.fingerprint(v.edits) === R.fingerprint(edits));
        if (mapRevision || !same)
          await add({...ref,id:mapRevision || "map-" + uid(),edits:clone(edits),parents:["original"],at:Date.now(),
            ...(same || (!edited && versions.length) ? {archived:true} : {})});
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
      if (unresolved.length) message += " " + unresolved.length + " unmatched edits remain on the earlier revision. Open the new replay to review them one at a time.";
      return message;
    }
    // Whether a saved link's map is here to open.
    const has = (ref,id) => id === undefined || id === "original" || all(ref).some(d => d.id === id);
    return {session,has,connect,refresh,heads,records,remember,forget,restore,carry};
  }
  const api = {create};
  if (node) module.exports = api; else root.WHGameReviews = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
