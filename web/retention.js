/* Retention (phase 2 R4, review item 13, WC-050). From your own practice
 * record: how first answers hold up when the same position comes back after 7
 * and after 30 days, how often each confidence level was right, and how first
 * answers on positions new to you change week by week. Counts only, no ratings;
 * open challenges are excluded. Revisits that are due come back in Today, spaced
 * from your last answer (1 day after a miss; 7, 30, 90 days after right answers).
 * Exposes WHRetention. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const DAY = 864e5, WEEK = 7 * DAY;
  const usable = a => a && a.source === "drill" && typeof a.ok === "boolean" && Number.isFinite(a.at) && !(a.dispute && a.dispute.status === "open");
  function byPosition(attempts) {
    const m = new Map();
    for (const a of attempts.filter(usable).sort((x, y) => x.at - y.at)) {
      if (!m.has(a.id)) m.set(a.id, []);
      m.get(a.id).push(a);
    }
    return m;
  }
  // For each gap (7, 30 days): positions answered again at least that long after
  // the first answer. firstOk counts those positions' first answers; laterOk the
  // first answer given after the gap.
  function revisits(attempts, gaps = [7, 30]) {
    const m = byPosition(attempts);
    return gaps.map(days => {
      let n = 0, firstOk = 0, laterOk = 0;
      for (const rows of m.values()) {
        const later = rows.find(r => r.at - rows[0].at >= days * DAY);
        if (!later) continue;
        n++; firstOk += +rows[0].ok; laterOk += +later.ok;
      }
      return {days, n, firstOk, laterOk};
    });
  }
  /* Spaced revisits (M6, 2026-12-19). The next revisit is counted from your last answer: a miss comes back
   * after 1 day; a right answer after 7 days, two right in a row after 30, three or more after 90. A miss
   * resets the ladder. Returns {days, at} for a position's answers (oldest first). */
  const LADDER = [7, 30, 90];
  function nextRevisit(rows) {
    const last = rows.at(-1);
    let streak = 0;
    for (let i = rows.length - 1; i >= 0 && rows[i].ok; i--) streak++;
    const days = last.ok ? LADDER[Math.min(streak, LADDER.length) - 1] : 1;
    return {days, at: last.at + days * DAY, streak};
  }
  // Positions whose next revisit is due. Misses first, then the most overdue.
  function due(attempts, now = Date.now(), limit = 3) {
    const out = [];
    for (const [id, rows] of byPosition(attempts)) {
      const n = nextRevisit(rows);
      if (now >= n.at) out.push({id, days: n.days, skill: rows[0].skill, first: rows[0].at, last: rows.at(-1).at, wasOk: rows.at(-1).ok, overdue: now - n.at});
    }
    return out.sort((a, b) => (a.wasOk - b.wasOk) || (b.overdue - a.overdue) || (a.first - b.first)).slice(0, limit);
  }
  const exposure = a => a.retry || ["retry","familiar","viewed"].includes(a.seen) ? "repeat"
    : a.seen === "new" && !a.legacy ? "new" : "unknown";
  function calibration(attempts, group = "all") {
    return [50, 75, 90].map(level => {
      const rows = attempts.filter(a => usable(a) && a.confidence === level && (group === "all" || exposure(a) === group));
      return {level, n: rows.length, ok: rows.filter(a => a.ok).length};
    });
  }
  // First answers on positions new to you (seen === "new"), by week, newest last.
  function weekly(attempts, now = Date.now(), weeks = 6) {
    const rows = attempts.filter(a => usable(a) && a.seen === "new" && !a.retry);
    return Array.from({length: weeks}, (_, i) => {
      const end = now - (weeks - 1 - i) * WEEK, start = end - WEEK;
      const w = rows.filter(a => a.at > start && a.at <= end);
      return {start, n: w.length, ok: w.filter(a => a.ok).length};
    });
  }
  const pct = (k, n) => (n ? Math.round(k / n * 100) + "%" : "–");
  function html(attempts, now = Date.now()) {
    const r = revisits(attempts), cal = [["new","New positions"],["repeat","Repeats and retries"],["unknown","Unknown exposure"]], wk = weekly(attempts, now);
    if (!attempts.some(usable)) return "";
    return '<details class="pip-retention" data-retention><summary>Retention</summary>' +
      '<table class="pip-table"><thead><tr><th scope="col">Came back after</th><th scope="col">Positions</th><th scope="col">First answer right</th><th scope="col">Answer after the gap right</th></tr></thead><tbody>' +
      r.map(x => '<tr><th scope="row">' + x.days + ' days</th><td>' + x.n + '</td><td>' + pct(x.firstOk, x.n) + '</td><td>' + pct(x.laterOk, x.n) + '</td></tr>').join("") +
      '</tbody></table><p><b>Confidence against correctness</b></p>' +
      cal.map(([group,label])=>'<p data-confidence-group="'+group+'"><b>'+label+'</b> · ' +
        calibration(attempts,group).map(c => c.level + '% said: ' + (c.n ? c.ok + ' of ' + c.n + ' right (' + pct(c.ok, c.n) + ')' : 'none')).join(' · ') + '</p>').join("") +
      '<p><b>First answers on positions new to you, by week</b> · ' + wk.map(w => pct(w.ok, w.n) + ' of ' + w.n).join(' → ') + '</p>' +
      '<p class="src">Counts from your own record. Small numbers move a lot; these describe your answers, not your play.</p></details>';
  }
  const api = {revisits, due, nextRevisit, LADDER, calibration, weekly, html, DAY};
  if (node) module.exports = api;
  else root.WHRetention = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
