/* Private backups. Parse and validate the whole set before making any change.
 * Saved lists are merged individually. Other local conflicts keep the current device's value. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const FORMAT = "pip-full-backup", VERSION = 1;
  const PREFIXES = ["pip-replay-v1:"], EXACT = ["wh-saved-v1", "wh-lc-saved-v1", "wh-collection-v1", "wh-live-v1", "wh-table-v1", "wh-replay-progress-v1", "wh-replay-vp-basis-v1", "rem40k-v1", "rem40k-used-v1"];
  const included = k => typeof k === "string" && (EXACT.includes(k) || PREFIXES.some(p => k.startsWith(p)));
  const MAX_BYTES = 8000000, PART = "pip-json-part", LISTS = "wh-lc-saved-v1";
  const object = x => !!x && typeof x === "object" && !Array.isArray(x);
  const bytes = s => typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s).length : new Blob([s]).size;
  const fail = error => ({ok:false, error:error + " Nothing was changed."});
  // The original JSON is split as text. Measure the escaped envelope as well as the UTF-8 payload.
  function parts(text, limit = MAX_BYTES) {
    if (bytes(text) <= limit) return [text];
    const id = root.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36);
    const chunks = [];
    for (let start = 0; start < text.length;) {
      let end = Math.min(start + limit - 256, text.length);
      while (bytes(JSON.stringify(text.slice(start,end))) > limit - 256) end = start + Math.floor((end-start)/2);
      if (end <= start) throw Error("Part size too small.");
      chunks.push(text.slice(start,end)); start = end;
    }
    return chunks.map((data,i) => JSON.stringify({format:PART, id, index:i+1, total:chunks.length, data}));
  }
  function combine(files, limit = MAX_BYTES) {
    if (!files.length || files.some(f => bytes(f) > limit)) throw Error("Select backup files within the size limit.");
    const rows = files.map(f => JSON.parse(f)), first = rows[0];
    if (first?.format !== PART && files.length === 1) return files[0];
    if (!first?.id || !Number.isSafeInteger(first.total) || first.total < 2 ||
        rows.some(r => r?.format !== PART || r.id !== first.id || r.total !== first.total || typeof r.data !== "string"))
      throw Error("Select only parts of the same backup.");
    rows.sort((a,b) => a.index-b.index);
    if (rows.length !== first.total || rows.some((r,i) => r.index !== i+1))
      throw Error("Missing or duplicate backup parts. Select all " + first.total + " files together.");
    return rows.map(r => r.data).join("");
  }
  async function download(text, name, limit = MAX_BYTES) {
    const files = parts(text,limit);
    let downloads;
    try { downloads = await root.claude?.use?.("downloads"); } catch (_) {}
    for (const [i,data] of files.entries()) {
      const filename = files.length === 1 ? name : name.replace(/\.json$/, "-part-" + (i+1) + "-of-" + files.length + ".json");
      if (downloads) await downloads.save({filename,data});
      else {
        const url = URL.createObjectURL(new Blob([data], {type:"application/json"}));
        const a = document.createElement("a"); a.href = url; a.download = filename; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url),5000);
      }
    }
    return files.length === 1 ? "Backup offered as " + name + "." :
      "Offered " + files.length + " parts. Check that all downloaded and select them together on import.";
  }
  function localEntries(storage) {
    const out = {};
    let k = "device storage";
    try {
      const count = storage.length;
      for (let i = 0; i < count; i++) {
        k = storage.key(i);
        if (k == null) throw Error();
        if (!included(k)) continue;
        const value = storage.getItem(k);
        if (typeof value !== "string") throw Error();
        out[k] = value;
      }
      if (storage.length !== count) throw Error();
    } catch (_) { throw Error("Incomplete backup. Could not read " + (k || "device storage") + ". Retry export."); }
    return out;
  }
  function build(recordText, storage, release, now = Date.now()) {
    const rec = JSON.parse(recordText);
    return JSON.stringify({format: FORMAT, version: VERSION, exportedAt: new Date(now).toISOString(),
      app: release?.commit ? String(release.commit).slice(0, 40) : null,
      recordFormat: rec.format, record: rec.record, local: localEntries(storage)}, null, 1);
  }
  const system = s => ["40k","aos"].includes(s);
  function section(k, text) {
    if (!included(k) || typeof text !== "string") throw Error();
    const x = JSON.parse(text);
    if (k === LISTS) {
      if (!Array.isArray(x) || x.length > 40 || !x.every(r => object(r) && system(r.game) && typeof r.text === "string" &&
        r.text.trim() && typeof (r.title ?? r.army) === "string" && ["points","total","fun"].every(f => r[f] == null || Number.isFinite(r[f])))) throw Error();
      return x;
    }
    if (!object(x)) throw Error();
    const rows = Object.values(x);
    let valid;
    switch (k) {
      case "wh-saved-v1":
        valid = Array.isArray(x.items) && x.items.every(r => system(r?.game) && ["attacker","target","matchup"].includes(r.kind) &&
          typeof r.id === "string" && typeof r.label === "string" && object(r.data)); break;
      case "wh-collection-v1":
        valid = x.v === 1 && object(x.armies) && Object.entries(x.armies).every(([id,a]) =>
          /^(40k|aos)\|.+/.test(id) && object(a) && Object.values(a).every(n => Number.isSafeInteger(n) && n > 0)); break;
      case "wh-table-v1":
        valid = Object.entries(x).every(([id,r]) => object(r) && (id === "chosen" ? Object.values(r).every(v=>typeof v==="string") :
          Number.isInteger(r.round) && r.round >= 1 && r.round <= 5 && ["your","opp"].includes(r.turn))); break;
      case "wh-live-v1": {
        const board = r => object(r) && object(r.units) && object(r.score) && ["A","B"].every(s => r.score[s] === null || Number.isFinite(r.score[s]));
        valid = Object.entries(x).every(([id,r]) => id === "games" ? object(r) && Object.values(r).every(board) : system(id) && board(r)); break;
      }
      case "wh-replay-progress-v1": valid = rows.every(r => object(r) && Number.isFinite(r.at)); break;
      case "wh-replay-vp-basis-v1": valid = rows.every(v => typeof v === "string"); break;
      case "rem40k-used-v1": valid = rows.every(n => n === 1 || n === true); break;
      case "rem40k-v1": valid = typeof x.f === "string" && typeof x.list === "string" && (x.dets == null || Array.isArray(x.dets) && x.dets.every(s => typeof s === "string")); break;
      default: {
        const R = node ? require("./game_record.js") : root.WHGameRecord;
        valid = typeof x.id === "string" && k.endsWith(":" + x.id) &&
          (x.id.startsWith("source-") ? (R.validate(x.record), x.id === "source-" + R.identity(x.record).revisionId) :
            /^map-[a-zA-Z0-9-]+$/.test(x.id) && typeof x.revisionId === "string" && object(x.edits) && Array.isArray(x.edits.observations) &&
            x.edits.observations.length <= 2000 && x.edits.observations.every(o => object(o) && typeof o.id === "string" &&
              typeof o.subjectId === "string" && typeof o.occurredAtEventId === "string" && typeof o.availableAtEventId === "string" &&
              typeof o.kind === "string" && typeof o.sourceHash === "string" && o.sourceHash === x.sourceHash) &&
            (x.edits.board == null || (object(x.edits.board) && (node ? require("./game_map_editor.js") : root.WHGameMapEditor).context(x.edits.board))) &&
            Array.isArray(x.parents) && x.parents.every(p => typeof p === "string"));
      }
    }
    if (!valid) throw Error();
    return x;
  }
  function plan(text, storage) {
    let data;
    try { data = JSON.parse(text); } catch (_) { return fail("The file is not valid JSON."); }
    const lib = node ? require("./coach_record.js") : root.WHRecord?.lib;
    const full = data?.format === FORMAT;
    if (full && (data.version !== VERSION || !object(data.local))) return fail("Damaged local section or unsupported backup version.");
    const format = full ? data.recordFormat || "pip-coaching-record" : data?.format;
    try {
      if (format !== "pip-coaching-record" || !object(data?.record) || (lib && !lib.validate(data.record).ok)) throw Error();
    } catch (_) { return fail("Damaged coaching record."); }
    for (const [id,g] of Object.entries(data.record.games || {}))
      if (!object(g) || id !== g.id || !system(g.game) || typeof g.date !== "string" || (g.bookmarks != null && !Array.isArray(g.bookmarks)))
        return fail("Damaged coaching record games section.");
    for (const [id,a] of Object.entries(data.record.assignments || {}))
      if (!object(a) || id !== a.id || !system(a.game) || typeof a.skill !== "string")
        return fail("Damaged coaching record assignments section.");
    const p = {ok:true, kind:full ? "full" : "record", recordText:full ? JSON.stringify({format,record:data.record}) : text,
      writes:[], conflicts:[], same:0, lists:[], before:new Map(), app:data.app, exportedAt:data.exportedAt};
    for (const [k,v] of Object.entries(full ? data.local : {})) {
      let incoming, here;
      try {
        incoming = section(k,v);
        if (k.startsWith("pip-replay-v1:") && incoming.id.startsWith("map-")) {
          const source = data.local[k.slice(0,-incoming.id.length) + "source-" + incoming.revisionId];
          if (source !== undefined) {
            const game = JSON.parse(source).record;
            const R = node ? require("./game_record.js") : root.WHGameRecord, ref = R.identity(game);
            if (ref.gameId !== incoming.gameId || ref.sourceHash !== incoming.sourceHash) throw Error();
            R.validate(game,incoming.edits);
          }
        }
      } catch (_) { return fail("Damaged backup section " + k + "."); }
      try { here = storage.getItem(k); } catch (_) { return fail("Cannot read " + k + " on this device."); }
      p.before.set(k,here);
      if (k === LISTS) {
        try { p.current = here === null ? [] : section(k,here); } catch (_) { return fail("Cannot read saved lists on this device."); }
        const known = p.current.slice();
        for (const item of incoming) {
          const equal = known.some(r => r.game === item.game && r.text === item.text);
          const variant = p.current.find(r => r.game === item.game && (r.title || r.army) === (item.title || item.army));
          p.lists.push({item, status:equal ? "shared" : variant ? "conflict" : "new", other:variant});
          if (!equal) known.push(item);
        }
      } else if (here === null) p.writes.push([k,v]);
      else if (here === v) p.same++;
      else p.conflicts.push(k);
    }
    return p;
  }
  function apply(p, storage, importRecord, keep = []) {
    if (!p?.ok) return p || fail("No backup plan.");
    const writes = p.writes.slice(), conflicts = p.conflicts.slice();
    const additions = p.lists.filter((x,i) => {
      if (x.status === "conflict" && !keep.includes(i)) { conflicts.push(x.item.title || x.item.army); return false; }
      return x.status !== "shared";
    }).map(x => x.item);
    if (additions.length) {
      if (p.current.length + additions.length > 40) return fail("More than 40 saved lists. Free space or skip variants and retry.");
      writes.push([LISTS, JSON.stringify([...p.current,...additions])]);
    }
    for (const [k] of writes) {
      try { if (storage.getItem(k) !== p.before.get(k)) throw Error(); }
      catch (_) { return fail("Device data changed for " + k + ". Preview again."); }
    }
    const r = importRecord(p.recordText);
    if (!r.ok) return r;
    let written = 0;
    const failed = [];
    for (const [k,v] of writes) {
      try { storage.setItem(k,v); if (storage.getItem(k) === v) written++; else failed.push(k); } catch (_) { failed.push(k); }
    }
    return {...r,local:written,listsAdded:failed.includes(LISTS) ? 0 : additions.length,failed:failed.length,failedKeys:failed,
      conflicts:conflicts.length,conflictKeys:conflicts};
  }
  // Never report a save that did not happen (outside review 2026-12-17).
  function message(r) {
    if (!r.ok) return r.error;
    const av = r.armyVersions || [];
    let base = `Merged · ${r.attempts} new attempts, ${r.armies} armies, ${r.games} games. Existing entries were kept.`;
    if (av.length) base += ` ${av.length} army version${av.length === 1 ? "" : "s"} differed from this record and ${av.length === 1 ? "was" : "were"} kept as new version${av.length === 1 ? "" : "s"} (${av.slice(0, 3).map(x => `${x.name} v${x.from} → v${x.to}`).join(", ")}${av.length > 3 ? ", …" : ""}).`;
    if (r.saved === false) base += r.remote === "synced" || r.remote === "loading"
      ? " It could not be saved on this device; it is being saved to your private record."
      : " Warning: it could not be saved, so it lasts only until this page closes. Keep the backup file.";
    if (r.local === undefined) return base;
    if (r.listsAdded) base += " Added " + r.listsAdded + " saved lists.";
    return base + ` ${r.local} replay, map or tool entr${r.local === 1 ? "y" : "ies"} added` +
      (r.conflicts ? `; ${r.conflicts} differ from this device and were kept as they are here` : "") +
      (r.failed ? `; ${r.failed} could not be written on this device` : "") +
      (r.local ? ". Reload the page to see imported replays." : ".");
  }
  const api = {MAX_BYTES, parts, combine, download, FORMAT, VERSION, included, localEntries, build, plan, apply, message};
  if (node) module.exports = api;
  else root.WHFullBackup = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
