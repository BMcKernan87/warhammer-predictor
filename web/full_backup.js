/* One backup file (phase 2 R5, review item 15, WC-055). Holds the coaching
 * record plus this device's replays and map revisions, saved attackers and
 * targets, List creator saved lists, and reminder settings. Importing merges the record exactly as the
 * record backup does, adds local entries this device lacks, and never replaces
 * one that differs: those are reported as conflicts and kept as they are here.
 * Older coaching-record backups still import. Exposes WHFullBackup. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const FORMAT = "pip-full-backup", VERSION = 1;
  const PREFIXES = ["pip-replay-v1:"], EXACT = ["wh-saved-v1", "wh-lc-saved-v1", "wh-collection-v1", "wh-live-v1", "wh-table-v1", "wh-replay-progress-v1", "wh-replay-vp-basis-v1", "rem40k-v1", "rem40k-used-v1"];
  const included = k => typeof k === "string" && (EXACT.includes(k) || PREFIXES.some(p => k.startsWith(p)));
  function localEntries(storage) {
    const out = {};
    if (!storage) return out;
    try {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (included(k)) out[k] = storage.getItem(k);
      }
    } catch (_) { /* storage may be blocked */ }
    return out;
  }
  function build(recordText, storage, release, now = Date.now()) {
    const rec = JSON.parse(recordText);
    return JSON.stringify({format: FORMAT, version: VERSION, exportedAt: new Date(now).toISOString(),
      app: release?.commit ? String(release.commit).slice(0, 40) : null,
      recordFormat: rec.format, record: rec.record, local: localEntries(storage)}, null, 1);
  }
  // Read a backup without changing anything. kind: "full" or "record".
  function plan(text, storage) {
    let data;
    try { data = JSON.parse(text); } catch (_) { return {ok: false, error: "The file is not valid JSON. Nothing was changed."}; }
    if (data?.format !== FORMAT) return {ok: true, kind: "record", recordText: text, writes: [], conflicts: [], same: 0};
    if (data.version !== VERSION || !data.record || typeof data.local !== "object" || Array.isArray(data.local))
      return {ok: false, error: "This full backup is damaged or from a newer version. Nothing was changed."};
    const writes = [], conflicts = [];
    let same = 0;
    for (const [k, v] of Object.entries(data.local)) {
      if (!included(k) || typeof v !== "string") continue;
      let here = null;
      try { here = storage ? storage.getItem(k) : null; } catch (_) { here = null; }
      if (here === null) writes.push([k, v]);
      else if (here === v) same++;
      else conflicts.push(k);
    }
    return {ok: true, kind: "full", recordText: JSON.stringify({format: data.recordFormat || "pip-coaching-record", record: data.record}),
      writes, conflicts, same, app: data.app || null, exportedAt: data.exportedAt || null};
  }
  // Apply a plan: the record first (it validates everything), then new local entries.
  function apply(p, storage, importRecord) {
    const r = importRecord(p.recordText);
    if (!r.ok) return r;
    let written = 0;
    const failed = [];
    for (const [k, v] of p.writes) {
      try { storage.setItem(k, v); if (storage.getItem(k) === v) written++; else failed.push(k); } catch (_) { failed.push(k); }
    }
    return {...r, local: written, failed: failed.length, failedKeys: failed, conflicts: p.conflicts.length, conflictKeys: p.conflicts};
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
    return base + ` ${r.local} replay, map or tool entr${r.local === 1 ? "y" : "ies"} added` +
      (r.conflicts ? `; ${r.conflicts} differ from this device and were kept as they are here` : "") +
      (r.failed ? `; ${r.failed} could not be written on this device` : "") +
      (r.local ? ". Reload the page to see imported replays." : ".");
  }
  const api = {FORMAT, VERSION, included, localEntries, build, plan, apply, message};
  if (node) module.exports = api;
  else root.WHFullBackup = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
