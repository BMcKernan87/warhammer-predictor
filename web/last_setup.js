/* The last matchup on screen, kept in this browser for each game system, so a reload opens on the player's own lists instead of
 * the sample. The untouched sample is never kept: with nothing kept, the page opens on the army being trained, else the sample.
 * Lists stay on this device. Exposes WHLastSetup. */
(function (root) {
  "use strict";
  const KEY = "wh-last-setup-v1", GAMES = ["40k", "aos"], MAX = 60000;
  const FIELDS = ["fa", "fb", "da", "db", "ma", "mb", "ft", "lay", "la", "lb", "ra", "rb", "ska", "skb", "pla", "plb"];
  const isObj = x => !!x && typeof x === "object" && !Array.isArray(x);
  const read = store => { try { const x = JSON.parse(store?.getItem(KEY) || "{}"); return isObj(x) ? x : {}; } catch (_) { return {}; } };
  const pick = s => Object.fromEntries(FIELDS.map(k => [k, typeof s?.[k] === "string" ? s[k] : ""]));
  // attachments: unit key -> unit key, per side
  const attach = a => Object.fromEntries(["a", "b"].map(k => [k, Object.fromEntries(Object.entries(isObj(a?.[k]) ? a[k] : {}).filter(([, v]) => typeof v === "string"))]));
  // Still the page's own sample: same armies and lists, whatever else was changed
  const isSample = (s, e) => !!e && ["fa", "fb", "la", "lb"].every(k => String(s[k] || "").trim() === String(e[k] || "").trim());
  function keep(store, game, s, att, side, sample) {
    if (!store || !GAMES.includes(game)) return false;
    const all = read(store), was = JSON.stringify(all);
    all.game = game;
    if (isSample(s, sample)) delete all[game];
    else { const row = {setup: pick(s), attach: attach(att), side: side === "B" ? "B" : "A"}; if (JSON.stringify(row).length > MAX) return false; all[game] = row; }
    const text = JSON.stringify(all);
    if (text === was) return true;
    try { store.setItem(KEY, text); return true; } catch (_) { return false; }
  }
  function get(store, game) {
    const x = read(store)[game];
    return isObj(x) && isObj(x.setup) && x.setup.fa && x.setup.fb ? {setup: pick(x.setup), attach: attach(x.attach), side: x.side === "B" ? "B" : "A"} : null;
  }
  const lastGame = store => { const g = read(store).game; return GAMES.includes(g) ? g : "40k"; };
  const api = {KEY, keep, get, lastGame, isSample};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHLastSetup = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
