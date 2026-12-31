/* My paints: which sets are owned, and paints of any brand added one at a time.
 * Kept in this browser and, inside the Claude viewer, in the signed-in person's private documents
 * (data/users/<id>/paint-...), so the shelf follows them between devices. Each paint is its own
 * document; the newest change to a paint wins, and a removed paint leaves a marker so another
 * device cannot bring it back. Exposes WHPaintShelf. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const KEY = "wh-paint-shelf-v1", MAX = 400, SETS_DOC = "paintsets";
  const text = (x, n) => typeof x === "string" ? x.replace(/\s+/g, " ").trim().slice(0, n) : "";
  const slug = s => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const idOf = (brand, name) => "paint-" + (slug(brand) + "--" + slug(name)).slice(0, 160);
  // A paint someone typed or an older device stored: returned clean, or null when it cannot be used.
  function clean(p) {
    const brand = text(p?.brand, 60), name = text(p?.name, 80), hex = text(p?.hex, 7).toLowerCase();
    if (!slug(brand) || !slug(name) || !/^#[0-9a-f]{6}$/.test(hex)) return null;
    return {id: idOf(brand, name), brand, name, hex, kind: ["wash", "metal"].includes(p.kind) ? p.kind : "paint", at: Number.isFinite(p.at) ? p.at : 0, ...(p.removed ? {removed: true} : {})};
  }
  function create(allSets, storage, now = Date.now) {
    let rows = {}, sets = {on: [...allSets], at: 0}, remote = null, state = "off", tell = () => {};
    const cleanSets = x => Array.isArray(x?.on) ? {on: allSets.filter(s => x.on.includes(s)), at: Number.isFinite(x.at) ? x.at : 0} : null;
    const takeRow = r => { const p = clean(r); if (p && (!rows[p.id] || p.at > rows[p.id].at)) { rows[p.id] = p; return true; } return false; };
    const takeSets = x => { const s = cleanSets(x); if (s && s.at > sets.at) sets = s; };
    function read() { try { const got = JSON.parse(storage.getItem(KEY)); takeSets(got?.sets); Object.values(got?.paints || {}).forEach(takeRow); } catch { /* storage off or unreadable: start clean */ } }
    function write() { try { storage.setItem(KEY, JSON.stringify({v: 1, sets, paints: rows})); return true; } catch { return false; } }
    async function send(id, row) { if (!remote) return; try { await remote.doc(id).set({...row}); state = "synced"; } catch { state = "error"; } tell(); }
    // One step past the last change, so a clock running behind still wins on this device.
    const stamp = old => Math.max(now(), (old?.at || 0) + 1);
    const paints = () => Object.values(rows).filter(p => !p.removed).sort((a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name));
    read();
    return {
      paints,
      owned: () => ({sets: sets.on, added: paints()}),
      status: () => state === "synced" ? "Saved to your private storage, so it follows you between devices." : state === "error" ? "Saved in this browser. Private storage could not be reached." : "Saved in this browser.",
      onChange(f) { tell = f; },
      add(p) {
        const row = clean({...p, removed: false}); if (!row) return null;
        if (!rows[row.id] && paints().length >= MAX) return null;
        row.at = stamp(rows[row.id]); rows[row.id] = row; write(); send(row.id, row); return row;
      },
      remove(id) { const old = rows[id]; if (!old || old.removed) return false; rows[id] = {...old, removed: true, at: stamp(old)}; write(); send(id, rows[id]); return true; },
      toggle(id) { if (!allSets.includes(id)) return; sets = {on: allSets.filter(s => s === id ? !sets.on.includes(id) : sets.on.includes(s)), at: stamp(sets)}; write(); send(SETS_DOC, sets); },
      async connect(dbp, userp) {
        try {
          const [db, user] = await Promise.all([dbp, userp]), id = db && user?.id ? await user.id() : null; if (!id) return false;
          const col = db.collection("data/users/" + id), snap = await col.get(), seen = {};
          for (const d of snap.docs || []) { if (d.id === SETS_DOC) { seen[d.id] = d.data(); takeSets(d.data()); } else if (d.id.startsWith("paint-")) { const v = d.data(); seen[d.id] = v; if (clean(v)?.id === d.id) takeRow(v); } }
          remote = col; state = "synced"; write();
          // Send what this device changed while it was offline.
          for (const r of Object.values(rows)) if (!(seen[r.id]?.at >= r.at)) await send(r.id, r);
          if (sets.at && !(seen[SETS_DOC]?.at >= sets.at)) await send(SETS_DOC, sets);
          tell(); return true;
        } catch { state = "error"; tell(); return false; }
      }
    };
  }
  const api = {KEY, MAX, clean, idOf, create};
  if (node) module.exports = api; else root.WHPaintShelf = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
