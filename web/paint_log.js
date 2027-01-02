/* Paint log: saved recipes with how they came out, kept palette cards, and batches of models being painted.
 * Kept in this browser and, inside the Claude viewer, in the signed-in person's private documents
 * (data/users/<id>/paintlog-...), one document per item. The newest change to an item wins, and a
 * removed item leaves a marker so another device cannot bring it back. Exposes WHPaintLog. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const KEY = "wh-paint-log-v1", PRE = "paintlog-", MAX = 300, RESULTS = ["", "worked", "dark", "light", "dull", "vivid"];
  const line = (x, n) => typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "", num = (x, lo, hi, or) => Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : or;
  const isHex = x => typeof x === "string" && /^#[0-9a-f]{6}$/.test(x), stampOf = x => Number.isFinite(x) ? x : 0;
  const DRY = [10, 20, 30, 60, 120];
  // An item as stored by any device: returned clean, or null when it cannot be used.
  function clean(x) {
    if (!x || typeof x !== "object" || typeof x.id !== "string" || !/^paintlog-[a-z0-9-]{4,60}$/.test(x.id)) return null;
    const base = {id: x.id, type: x.type, at: stampOf(x.at), created: stampOf(x.created)};
    if (x.removed) return {...base, removed: true};
    if (x.type === "recipe") {
      const parts = (Array.isArray(x.parts) ? x.parts : []).slice(0, 6).map(p => ({name: line(p?.name, 80), from: line(p?.from, 60), hex: p?.hex, parts: num(p?.parts, 0, 40, 0)})).filter(p => p.name && isHex(p.hex) && p.parts > 0);
      return line(x.name, 80) && isHex(x.hex) && parts.length ? {...base, name: line(x.name, 80), hex: x.hex, parts, result: RESULTS.includes(x.result) ? x.result : "", note: typeof x.note === "string" ? x.note.slice(0, 600) : ""} : null;
    }
    if (x.type === "card") return typeof x.card === "string" && /^[FSW]\d{2,3}$/.test(x.card) ? {...base, card: x.card} : null;
    if (x.type === "batch") {
      const count = Math.round(num(x.count, 1, 200, 1));
      const steps = (Array.isArray(x.steps) ? x.steps : []).slice(0, 20).map(s => ({name: line(s?.name, 60), done: Math.round(num(s?.done, 0, count, 0)), dry: DRY.includes(s?.dry) ? s.dry : 30, until: stampOf(s?.until)})).filter(s => s.name);
      return line(x.name, 80) && steps.length ? {...base, name: line(x.name, 80), count, steps} : null;
    }
    return null;
  }
  function create(storage, now = Date.now) {
    let rows = {}, remote = null, state = "off", tell = () => {}, serial = 0;
    const take = r => { const c = clean(r); if (c && (!rows[c.id] || c.at > rows[c.id].at)) rows[c.id] = c; };
    try { Object.values(JSON.parse(storage.getItem(KEY))?.items || {}).forEach(take); } catch { /* storage off or unreadable: start clean */ }
    const write = () => { try { storage.setItem(KEY, JSON.stringify({v: 1, items: rows})); } catch { /* lasts until the page closes */ } };
    // One write at a time for each item: quick taps keep only the latest state waiting.
    const busy = new Set(), waiting = new Set();
    async function send(id) {
      if (!remote) return; if (busy.has(id)) { waiting.add(id); return; }
      busy.add(id);
      do { waiting.delete(id); try { await remote.doc(id).set(JSON.parse(JSON.stringify(rows[id]))); state = "synced"; } catch { state = "error"; } } while (waiting.has(id));
      busy.delete(id);
    }
    const put = row => { const c = clean(row); if (!c) return null; rows[c.id] = c; write(); send(c.id); return c; };
    const list = type => Object.values(rows).filter(r => r.type === type && !r.removed).sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1));
    return {
      list, get: id => rows[id] && !rows[id].removed ? rows[id] : null,
      status: () => state === "synced" ? "Saved to your private storage, so it follows you between devices." : state === "error" ? "Saved in this browser. Private storage could not be reached." : "Saved in this browser.",
      onChange(f) { tell = f; },
      add(type, data) {
        if (list(type).length >= MAX) return null;
        const id = PRE + type + "-" + now().toString(36) + "-" + (++serial) + Math.random().toString(36).slice(2, 8).padEnd(6, "0");
        return put({...data, id, type, at: now(), created: now()});
      },
      update(id, change) { const old = rows[id]; return old && !old.removed ? put({...old, ...change, id, type: old.type, created: old.created, at: Math.max(now(), old.at + 1)}) : null; },
      remove(id) { const old = rows[id]; return !!old && !old.removed && !!put({id, type: old.type, created: old.created, removed: true, at: Math.max(now(), old.at + 1)}); },
      async connect(dbp, userp) {
        try {
          const [db, user] = await Promise.all([dbp, userp]), id = db && user?.id ? await user.id() : null; if (!id) return false;
          const col = db.collection("data/users/" + id), snap = await col.get(), seen = {};
          for (const d of snap.docs || []) if (d.id.startsWith(PRE)) { const v = d.data(); if (v?.id === d.id) { seen[d.id] = v; take(v); } }
          remote = col; state = "synced"; write();
          for (const r of Object.values(rows)) if (!(seen[r.id]?.at >= r.at)) await send(r.id);
          tell(); return true;
        } catch { state = "error"; tell(); return false; }
      }
    };
  }
  const api = {KEY, RESULTS, DRY, MAX, clean, create};
  if (node) module.exports = api; else root.WHPaintLog = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
