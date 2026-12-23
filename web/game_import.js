/* Which transcript files to import as game records (Games tab, many files at once).
 * Pure functions, so the choice can be tested. Skips games kept private for the blind
 * evaluation (docs/PREREGISTRATION_2026-12-07_fresh.md), non-battle-report videos,
 * near-empty downloads, repeated copies, War Room re-runs and games already imported. */
(function (root) {
  "use strict";
// Games set aside for the blind evaluation (docs/PREREGISTRATION_2026-12-07_fresh.md) stay off this page.
  const HELD_OUT = new Set("9FysrCdSrv0 CuwA1zH1lWA Emstr5R4X-4 GCvjuyOvmQs G_F2vvVVDn0 IaQhH_qbJX0 KGieKDoHXZo KybP-fRXUHk N-Sle9yQHfQ SUjqRnTZELk W9X7oGylfzo XAVpKun0hzY Xn4yHXE-Mgw ZhS5ui_B1LE _FBGox1i7Pg c3ifxuBZ1Pk iOMnnJcfAEQ l8tGIisLNiA n4RNdy27iqw oyyct5_x60M pNqIDgsOFxQ uTECKbDWSsU wP5H3L8TY4U".split(" "));
// Which files of a multi-file pick to extract. Pure, so it can be tested: skips held-out games,
// non-battle-report videos, near-empty downloads, repeated copies and War Room re-runs of the same game.
  function plan(files, existing = []) {
  const vid = n => (n.match(/ - ([A-Za-z0-9_-]{11})(?: \(\d+\))?\.(?:md|txt)$/i) || [])[1] || null;
  const base = n => n.replace(/ - [A-Za-z0-9_-]{11}(?: \(\d+\))?\.(?:md|txt)$/i, "").replace(/\(War Room\)/i, "").replace(/competitive battle report/i, "").replace(/\s+/g, " ").trim().toLowerCase();
  const known = new Set(existing.map(g => vid(String(g.source || "").replace(/^file: /, ""))).filter(Boolean));
  const out = [], seen = new Set(), titles = new Map();
  for (const f of files) if (!/\(War Room\)/i.test(f.name)) titles.set(base(f.name), f.name);
  for (const f of [...files].sort((a, b) => b.size - a.size)) {
    const id = vid(f.name);
    let skip = "", locked = true;
    if ([...HELD_OUT].some(key => f.name.includes(key))) skip = "kept private for the blind evaluation";
    else if (id && known.has(id)) skip = "already imported";
    else if (id && seen.has(id)) skip = "another copy of the same video";
    else if (/\(War Room\)/i.test(f.name) && titles.has(base(f.name))) skip = "War Room re-run of a game already in this pick";
    else {
      if (id) seen.add(id);
      locked = false;
      if (!/\s(?:vs?|versus)\.?\s/i.test(f.name)) skip = "not a battle report by filename";
      else if (f.size < 5000) skip = "too short to be a full transcript";
    }
    out.push({file: f, name: f.name, skip, locked});
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
  const api = {HELD_OUT, plan};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameImport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
