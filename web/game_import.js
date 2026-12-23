/* Which transcript files to import as game records (Games tab, many files at once).
 * Pure functions, so the choice can be tested. Leaves out games kept private for the blind
 * evaluation (docs/PREREGISTRATION_2026-12-07_fresh.md), near-empty downloads, repeated copies,
 * War Room re-runs and games already imported. A file whose name doesn't show a matchup is
 * left for the player to decide. */
(function (root) {
  "use strict";
  // Games set aside for the blind evaluation (docs/PREREGISTRATION_2026-12-07_fresh.md) stay off this page.
  const HELD_OUT = new Set("9FysrCdSrv0 CuwA1zH1lWA Emstr5R4X-4 GCvjuyOvmQs G_F2vvVVDn0 IaQhH_qbJX0 KGieKDoHXZo KybP-fRXUHk N-Sle9yQHfQ SUjqRnTZELk W9X7oGylfzo XAVpKun0hzY Xn4yHXE-Mgw ZhS5ui_B1LE _FBGox1i7Pg c3ifxuBZ1Pk iOMnnJcfAEQ l8tGIisLNiA n4RNdy27iqw oyyct5_x60M pNqIDgsOFxQ uTECKbDWSsU wP5H3L8TY4U".split(" "));
  const videoId = n => (String(n || "").match(/ - ([A-Za-z0-9_-]{11})(?: \(\d+\))?\.(?:md|txt|srt|vtt)$/i) || [])[1] || null;
  const isHeldOut = n => [...HELD_OUT].some(id => String(n || "").includes(id));
  // A held-out game stays out whichever way it arrives: file name, title, video link, pasted text or a saved record's own fields.
  const heldOutIn = (...parts) => parts.some(p => p && typeof p === "object" ? heldOutIn(p.title, p.source, p.source_url, p.id, p.video_id, p.url) : isHeldOut(p));
  // A video link the replay can jump to, in one form; null when it isn't a YouTube video.
  function videoUrl(s) {
    try {
      const u = new URL(String(s || "").trim()), host = u.hostname.replace(/^(www|m)\./, "");
      const id = host === "youtu.be" ? u.pathname.slice(1) : host === "youtube.com" ? u.searchParams.get("v") || (/^\/(?:live|embed|shorts)\/([^/]+)/.exec(u.pathname) || [])[1] : null;
      return /^https?:$/.test(u.protocol) && /^[A-Za-z0-9_-]{11}$/.test(id || "") ? "https://www.youtube.com/watch?v=" + id : null;
    } catch (_) { return null; }
  }
  // The link a saved transcript states about itself, in its first lines.
  const statedUrl = text => videoUrl((/^(?:URL|Source|Video):\s*(https?:\/\/\S+)\s*$/im.exec(String(text || "").slice(0, 2000)) || [])[1]);
  // "Necrons vs Orks", "Necrons v. Orks", "necrons_versus_orks": words on both sides of the separator.
  const isMatchup = n => /[a-z][^a-z0-9]* (?:vs?\.?|versus) [^a-z0-9]*[a-z]/i.test(String(n || "").replace(/\.(?:md|txt|srt|vtt)$/i, "").replace(/ - [A-Za-z0-9_-]{11}(?: \(\d+\))?$/, "").replace(/[_\-–—\s]+/g, " "));
  // One row per file: skip says why it is left out; ask marks the ones the player may add anyway.
  const SHORT = 5000;
  function plan(files, existing = []) {
    const base = n => n.replace(/ - [A-Za-z0-9_-]{11}(?: \(\d+\))?\.(?:md|txt|srt|vtt)$/i, "").replace(/\.(?:md|txt|srt|vtt)$/i, "").replace(/\(War Room\)/i, "").replace(/competitive battle report/i, "").replace(/\s+/g, " ").trim().toLowerCase();
    const known = new Set(existing.map(g => videoId(String(g.source || "").replace(/^file: /, ""))).filter(Boolean));
    const out = [], seen = new Set(), titles = new Map(), short = new Set(), rerun = new Set(), rerunOf = f => /\(War Room\)/i.test(f.name);
    // A game that is held out in one copy is held out in all of them.
    const held = new Set(files.filter(f => isHeldOut(f.name)).map(f => base(f.name)));
    for (const f of files) if (!rerunOf(f)) if (f.size < SHORT) short.add(base(f.name)); else titles.set(base(f.name), f.name);
    for (const f of [...files].sort((a, b) => b.size - a.size)) {
      const id = videoId(f.name);
      let skip = "", ask = false, known_ = false;
      if (isHeldOut(f.name) || held.has(base(f.name))) skip = "kept private for the blind evaluation";
      else if (f.size < SHORT) skip = "too short to be a full transcript";
      else if (id && known.has(id)) { skip = "already imported"; known_ = true; }
      else if (id && seen.has(id)) skip = "another copy of the same video";
      else if (rerunOf(f) && titles.has(base(f.name))) skip = "War Room re-run of a game already in this pick";
      else if (rerunOf(f) && rerun.has(base(f.name))) skip = "another War Room re-run of the same game";
      else if (rerunOf(f) && short.has(base(f.name))) { skip = "a War Room re-run; the original is too short to use, so check this one"; ask = true; }
      else if (!isMatchup(f.name)) { skip = "the name doesn't show a matchup, so it may not be a battle report"; ask = true; }
      if (id && (!skip || ask)) seen.add(id);
      if (rerunOf(f) && (!skip || ask)) rerun.add(base(f.name));
      out.push({file: f, name: f.name, skip, ask, unchanged: known_});
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  const OUTCOMES = ["new", "unchanged", "skipped", "failed"];
  // "2 new · 1 unchanged · 3 skipped · 0 failed", every file in exactly one of them.
  const summary = rows => OUTCOMES.map(k => rows.filter(r => r.outcome === k).length + " " + k).join(" · ");
  const api = {HELD_OUT, OUTCOMES, videoId, isHeldOut, heldOutIn, videoUrl, statedUrl, isMatchup, plan, summary};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameImport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
