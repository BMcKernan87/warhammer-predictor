/* Skill profile (R1b, 2026-12-16). Reads the coaching record and describes the
 * evidence per army and skill: first answers on new positions, familiar repeats,
 * retries, confident misses and table cues. A pattern is named only when its
 * stated rule is met, and the rule is shown with it. These describe evidence,
 * never ability: there is no rating, level or mastery claim. Exposes WHSkillProfile. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const lc = s => String(s || "").toLowerCase();
  const DAY = 864e5;
  // Order matters: the first matching pattern leads a skill's summary.
  const PATTERNS = [
    {id: "repeated", label: "Repeated mistake", rule: "Two or more wrong answers on different positions among your last five answers in this skill."},
    {id: "overconfident", label: "Overconfident", rule: "Two or more misses where you rated yourself 75% sure or more."},
    {id: "improving", label: "Improving", rule: "A wrong answer, then two right first answers on positions you had not seen."},
    {id: "holding", label: "Holding up", rule: "Right first answers on three position types over at least two days, and your latest answer was right."},
    {id: "unfamiliar", label: "Unfamiliar", rule: "One or no first answers on new positions in this skill."}
  ];
  const disputed = a => a?.dispute && a.dispute.status === "open";
  // Only a position the record knows was new counts toward a pattern. "unknown" has no history to say so.
  const firstSeen = a => a.seen === "new";
  const day = t => new Date(t).toISOString().slice(0, 10);

  // Which saved army an attempt belongs to: its saved army id, or for army
  // exercises and replays, the exercise's faction.
  function belongs(a, army, identify) {
    if (!army) return true;
    if (a.army?.id) return a.army.id === army.id;
    const f = a.course?.faction || a.replay?.faction;
    if (f && identify) return identify(army.game, f) !== null && identify(army.game, f) === identify(army.game, army.faction);
    return false;
  }

  function skillRows(rows, cues, currentBundle) {
    const graded = rows.filter(a => typeof a.ok === "boolean").sort((a, b) => a.at - b.at);
    const fresh = graded.filter(firstSeen);
    const freshOk = fresh.filter(a => a.ok);
    const t = {
      answers: graded.length,
      firstNew: fresh.length, firstNewRight: freshOk.length,
      familiar: graded.filter(a => a.seen === "familiar" || a.seen === "viewed").length,
      unknown: graded.filter(a => !["new", "familiar", "viewed", "retry"].includes(a.seen)).length,
      retries: graded.filter(a => a.seen === "retry").length,
      confidentMisses: graded.filter(a => !a.ok && (a.confidence ?? 0) >= 75).length,
      cuesUsed: cues.filter(c => c === "used").length, cuesMissed: cues.filter(c => c === "missed").length,
      last: graded.length ? graded[graded.length - 1].at : null,
      olderRules: !!(currentBundle?.date && graded.length && graded[graded.length - 1].bundle?.date &&
        graded[graded.length - 1].bundle.date !== currentBundle.date)
    };
    const recent = graded.slice(-5), wrongIds = new Set(recent.filter(a => !a.ok).map(a => a.id));
    const firstWrong = graded.findIndex(a => !a.ok);
    const afterWrong = firstWrong < 0 ? [] : graded.slice(firstWrong + 1).filter(a => firstSeen(a) && a.ok);
    const types = new Set(freshOk.map(a => a.family || a.id)), dates = new Set(freshOk.map(a => day(a.at)));
    const hit = {
      repeated: wrongIds.size >= 2,
      overconfident: t.confidentMisses >= 2,
      improving: afterWrong.length >= 2 && !!graded[graded.length - 1]?.ok,
      holding: types.size >= 3 && dates.size >= 2 && !!graded[graded.length - 1]?.ok,
      unfamiliar: fresh.length <= 1
    };
    // An improving skill is not also a repeated mistake once the last two first answers were right.
    if (hit.improving && hit.repeated && recent.slice(-2).every(a => a.ok)) hit.repeated = false;
    t.patterns = PATTERNS.filter(p => hit[p.id]).map(p => ({...p}));
    return t;
  }

  // profile(attempts, {army, games, skills, identify, bundle, now}) → [{skill, ...counts, patterns}]
  function profile(attempts, opts = {}) {
    const {army = null, games = [], skills = [], identify = null, bundle = null} = opts;
    const version = a => !opts.version || (a.army?.id === army?.id && a.army?.v === opts.version);
    const rows = (attempts || []).filter(a => version(a) && !disputed(a) && !a.focus && !a.legacy && belongs(a, army, identify) &&
      (a.source === "drill" || a.course));
    const cueBySkill = new Map();
    const byId = new Map((attempts || []).map(a => [a.attemptId, a]));
    for (const g of games) {
      const cue = g.tableLesson, a = cue && byId.get(cue.attemptId);
      if (!a || !version(a) || disputed(a) || !["used", "missed"].includes(cue.outcome) || !belongs(a, army, identify)) continue;
      (cueBySkill.get(lc(a.skill)) || cueBySkill.set(lc(a.skill), []).get(lc(a.skill))).push(cue.outcome);
    }
    const names = new Map();
    for (const s of skills) names.set(lc(s), s);
    for (const a of rows) if (!names.has(lc(a.skill))) names.set(lc(a.skill), a.skill);
    return [...names.entries()].map(([k, skill]) => ({skill, ...skillRows(rows.filter(a => lc(a.skill) === k), cueBySkill.get(k) || [], bundle)}));
  }

  // The skills a short session should work on, most pressing first.
  // Emphasised skills break ties and fill the list when nothing else is due.
  function focus(rows, emphasis = [], limit = 2) {
    const em = new Set(emphasis.map(lc));
    const rank = r => {
      const ids = r.patterns.map(p => p.id);
      return ids.includes("repeated") ? 0 : ids.includes("overconfident") ? 1 : em.has(lc(r.skill)) && ids.includes("unfamiliar") ? 2 :
        em.has(lc(r.skill)) && !ids.includes("holding") ? 3 : 9;
    };
    return rows.map(r => ({r, k: rank(r)})).filter(x => x.k < 9)
      .sort((a, b) => a.k - b.k || (em.has(lc(b.r.skill)) - em.has(lc(a.r.skill))) || (a.r.last ?? 0) - (b.r.last ?? 0))
      .slice(0, limit).map(({r, k}) => ({skill: r.skill, why: k === 0 ? "Repeated mistake" : k === 1 ? "Overconfident" : k === 2 ? "Unfamiliar · emphasised for this army" : "Emphasised for this army",
        rule: k === 0 ? PATTERNS[0].rule : k === 1 ? PATTERNS[1].rule : k === 2 ? PATTERNS[4].rule : "One of the skills you or Pip chose to emphasise for this army."}));
  }

  const api = {PATTERNS, profile, focus, belongs};
  if (node) module.exports = api;
  else root.WHSkillProfile = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
