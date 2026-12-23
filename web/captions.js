/* Caption files and timed transcripts as plain lines with their times (burndown 117, 120). Reads SubRip (.srt),
 * WebVTT (.vtt captions, not a VTT simulation, which is JSON), "[0:12:03] words" transcripts and YouTube's
 * "0:12" on its own line. Automatic captions repeat the last line while they scroll: repeats are dropped and
 * every kept line has the time it was first shown. Voice tags are removed, because they can name a person.
 * Pure functions; nothing is stored. Exposes WHCaptions. */
(function (root) {
  "use strict";
  const CLOCK = "(?:(\\d{1,3}):)?([0-5]?\\d):([0-5]\\d)(?:[.,](\\d{1,3}))?";
  const toSeconds = m => (Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3])) + (m[4] ? Number(m[4].padEnd(3, "0")) / 1000 : 0);
  // "1:58:10.250", "[01:58:10]" or "12:03" in seconds; null when it isn't a time.
  function seconds(s) {
    const m = new RegExp("^\\s*[\\[(]?" + CLOCK + "[\\])]?\\s*$").exec(String(s ?? ""));
    return m ? toSeconds(m) : null;
  }
  const clock = t => { const ms = Math.round(t * 1000), two = (n, w = 2) => String(n).padStart(w, "0"); return two(Math.floor(ms / 36e5)) + ":" + two(Math.floor(ms / 6e4) % 60) + ":" + two(Math.floor(ms / 1000) % 60) + (ms % 1000 ? "." + two(ms % 1000, 3) : ""); };
  const CUE = new RegExp("^\\s*" + CLOCK + "\\s*-->\\s*" + CLOCK);
  // "srt", "webvtt", "simulation" (a JSON export from the virtual tabletop) or "transcript".
  function kind(text) {
    const s = String(text || "").replace(/^\uFEFF/, "").trimStart();
    if (/^WEBVTT(?:[ \t\r\n]|$)/.test(s)) return "webvtt";
    if (s[0] === "{") { try { const v = JSON.parse(s); if (v?.format === "coach-replay" || v?.vtt || v?.initial || v?.format === "pip-reviewed-game") return "simulation"; } catch (_) { /* not JSON */ } }
    return /^\d+\s*\r?\n\s*[\d:.,]+\s*-->/.test(s) || CUE.test(s) ? "srt" : "transcript";
  }
  const clean = s => s.replace(/<v(?:\.[^>\s]*)?\s[^>]*>/gi, "").replace(/<[^>]*>/g, "").replace(/\{\\[^}]*\}/g, "").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&(?:lrm|rlm);/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  function cues(text) {
    const out = [];
    for (const block of String(text || "").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/)) {
      const rows = block.split("\n"), n = rows.findIndex(r => CUE.test(r));
      if (n < 0) continue; // header, NOTE, STYLE and REGION blocks
      const m = CUE.exec(rows[n]);
      out.push({start: toSeconds(m), end: toSeconds(m.slice(4)), lines: rows.slice(n + 1).map(clean).filter(Boolean)});
    }
    return out;
  }
  // One row per new line of speech. A line still on screen from the cue before is not said again.
  function unroll(list) {
    const out = []; let prev = null;
    for (const c of list) {
      const touching = prev && c.start - prev.end < 0.35 && c.start >= prev.start, shown = [];
      for (const line of c.lines) {
        const last = out.at(-1);
        if (touching && prev.lines.includes(line)) { shown.push(line); continue; }
        // a line that grows word by word keeps the time it began
        if (touching && last && prev.lines.includes(last.text) && line.startsWith(last.text + " ")) last.text = line;
        else out.push({at: c.start, text: line});
        shown.push(line);
      }
      if (shown.length || !touching) prev = {start: c.start, end: c.end, lines: shown};
      else prev.end = c.end;
    }
    return out;
  }
  // Any supported transcript as [{at, text}]; at is null where no time is given.
  function lines(text) {
    const k = kind(text);
    if (k === "srt" || k === "webvtt") return unroll(cues(text));
    if (k === "simulation") return [];
    const out = [], lead = new RegExp("^\\s*[\\[(]?" + CLOCK + "[\\])]?(?:\\s+[-–—:]?\\s*|\\s*$)(.*)$"); let at = null;
    for (const row of String(text || "").replace(/\r\n?/g, "\n").split("\n")) {
      const m = lead.exec(row);
      if (m) at = toSeconds(m);
      const words = (m ? m[5] : row).trim();
      if (words) out.push({at, text: words});
    }
    return out;
  }
  // What the extractor reads: a caption file becomes "[time] words" lines; anything else is left as it is.
  const toText = text => ["srt", "webvtt"].includes(kind(text)) ? lines(text).map(l => "[" + clock(l.at) + "] " + l.text).join("\n") : String(text || "");
  const api = {seconds, clock, kind, cues, lines, toText};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHCaptions = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
