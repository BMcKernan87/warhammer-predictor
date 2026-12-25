/* Which army a pasted list says it is for. Exports name the army on a line of their own near the top ("Necrons"
 * "Xenos - Necrons", "+ FACTION KEYWORD: Imperium - Adeptus Astartes - Blood Angels"). Only those header lines are read: a unit
 * line, a bullet or a list title never names an army, and a list without such a line gives "". Exposes WHArmyDetect. */
(function (root) {
  "use strict";
  const norm = s => String(s || "").toLowerCase().replace(/[’‘`]/g, "'").replace(/[^a-z0-9']+/g, " ").trim();
  const ALIAS = {"adeptus astartes": "Space Marines", "heretic astartes": "Chaos Space Marines", "legiones daemonica": "Chaos Daemons", "asuryani": "Aeldari",
    "tau empire": "T'au Empire"};
  const BODY = /^(characters?|battleline|dedicated transports?|other datasheets|allied units|epic heroe?s?|regiment \d+|general's regiment|auxiliary units?|faction terrain)\b/i;
  const BULLET = /^\s*([•◦*·‣▪-]\s|\d+\s*x?\s|char\d+\s*:)/i;
  function headers(text) {
    const out = [];
    for (const raw of String(text || "").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || /^[+=\-_*#\s]+$/.test(line)) continue;
      if (BULLET.test(raw) || BODY.test(line) || out.length >= 12) break;
      out.push(line.replace(/^[+#*\s]+|[+#*\s]+$/g, ""));
    }
    return out;
  }
  /* armies: the names the page offers. chapters: the ones that are a kind of Space Marines, which beat the general name. */
  function detect(text, armies, chapters = []) {
    const known = new Map(armies.map(a => [norm(a), a]));
    for (const [k, v] of Object.entries(ALIAS)) if (v && armies.includes(v)) known.set(k, v);
    const hits = [];
    for (const line of headers(text)) {
      if (/^(detachments?|enhancements?|warlord|battle formation)\b[^:]*:/i.test(line)) continue;
      const body = line.replace(/\((?:[^()]*)\)\s*$/, "").replace(/^(army\s+)?faction(\s+keyword)?s?\s*:/i, "");
      for (const part of body.split(/\s+[-–—|]\s+|:/)) { const hit = known.get(norm(part)); if (hit && !hits.includes(hit)) hits.push(hit); }
    }
    return hits.find(h => chapters.includes(h)) || hits[0] || "";
  }
  /* The army to change to, or "". A chapter already chosen stays when the list says only "Space Marines". */
  function change(text, current, armies, chapters = []) {
    const found = detect(text, armies, chapters);
    return !found || found === current || found === "Space Marines" && chapters.includes(current) ? "" : found;
  }
  const api = {headers, detect, change};
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.WHArmyDetect = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
