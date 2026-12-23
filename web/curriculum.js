/* The coaching course: eight competencies, a 40K and an AoS course of eight modules,
 * evidence states read from the coaching record, the quick check and a glossary.
 * Module text is Pip's coaching judgment. Every practice answer comes from the drill
 * that produced it. Exposes WHCurriculum. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const COMPETENCIES = [
    {id: "rules", name: "Rules execution", goal: "Recognise the rule and its timing, and notice a missing fact."},
    {id: "mission", name: "Mission planning", goal: "Name the next scoring check and the cheapest reliable way to the points."},
    {id: "deployment", name: "Deployment", goal: "Give units jobs, protect key pieces and prepare for either turn order."},
    {id: "movement", name: "Movement and screening", goal: "Place units to reach, protect and deny for the next turn."},
    {id: "trading", name: "Trading and threat", goal: "Commit the right unit for a job worth its cost."},
    {id: "sequencing", name: "Sequencing and resources", goal: "Order actions and spend points and spells while keeping a fallback."},
    {id: "construction", name: "Army construction and matchups", goal: "Build a coherent list and adapt the plan to the opponent."},
    {id: "review", name: "Review and judgment", goal: "Separate the decision from the dice and pick one next experiment."}
  ];
  // Each module: skills are drill skills from practice.js. tool is a page area that supports it.
  const COURSES = {
    "40k": [
      {id: "m40-mission", c: "mission", title: "Mission literacy", objective: "Say when the primary is checked this round and what each marker is worth to both sides.", skills: ["Scoring", "Endgame"], pre: null, cue: "Before each move, name the next scoring check.", tool: ["Compare scoring", "#tactics"]},
      {id: "m40-roles", c: "movement", title: "Your army's operating plan", objective: "Staff home, centre and flank with a backup for each job, and measure what can reach each one.", skills: ["Roles", "Measuring"], pre: "m40-mission", cue: "Before moving a scorer, name who takes over its job.", tool: ["Learn my army", "learn"]},
      {id: "m40-deploy", c: "deployment", title: "Deployment and reserves", objective: "Know where reserves can arrive and what they threaten from there.", skills: ["Reserves"], pre: "m40-roles", cue: "Measure the 8″ rule from the closest enemy model.", tool: ["Prepare a matchup", "prepare"]},
      {id: "m40-denial", c: "mission", title: "Denial and Battle-shock", objective: "Choose between scoring, denying their marker and forcing a test.", skills: ["Denial", "Battle-shock"], pre: "m40-mission", cue: "Count their Leadership and CP before splitting fire.", tool: ["Compare scoring", "#tactics"]},
      {id: "m40-combat", c: "trading", title: "Combat for a task", objective: "Estimate the chance to reach combat and finish the job, and what follows if it fails.", skills: ["Delivery"], pre: "m40-roles", cue: "Measure the approach before buying more damage.", tool: ["Attack calculator", "#tactics"]},
      {id: "m40-timing", c: "rules", title: "Timing and reactions", objective: "Recognise who supplies a rule, when it applies, and whether a reaction is legal.", skills: ["Timing", "Counterplay", "Precision"], pre: "m40-combat", cue: "Track which unit charged and which Character is visible.", tool: ["Reminders", "#reminders"]},
      {id: "m40-resources", c: "sequencing", title: "Resources", objective: "Spend a limited resource where it changes control, not where it adds a margin.", skills: ["Resources"], pre: "m40-timing", cue: "Count what a resource changes before you spend it.", tool: ["Practice decisions", "practice"]},
      {id: "m40-match", c: "construction", title: "Matchups and list changes", objective: "Compare whole lists and name the jobs a change adds and loses.", skills: ["Construction"], pre: "m40-roles", cue: "Change one thing at a time and write down what should improve.", tool: ["Improve my list", "build"]}
    ],
    aos: [
      {id: "mA-battleplan", c: "mission", title: "Battleplan literacy", objective: "Rank plans by this turn's score, including unknown battle tactics.", skills: ["Scoring"], pre: null, cue: "Never count a battle tactic you have not confirmed.", tool: ["Compare scoring", "#tactics"]},
      {id: "mA-roles", c: "movement", title: "Army roles and replacements", objective: "Staff each objective with a backup when a unit is lost or committed, and measure what can reach it.", skills: ["Roles", "Measuring"], pre: "mA-battleplan", cue: "Name the replacement before you commit a holder.", tool: ["Learn my army", "learn"]},
      {id: "mA-deploy", c: "deployment", title: "Deployment and threat ranges", objective: "Place units in or out of a turn-one charge on purpose.", skills: ["Deployment"], pre: "mA-roles", cue: "Their Move plus about 7″ is where a charge becomes likely.", tool: ["Prepare a matchup", "prepare"]},
      {id: "mA-commit", c: "trading", title: "Commitment across turns", objective: "Weigh the reward of a charge against the punishment if it fails or if they act next.", skills: ["Trading", "Priority"], pre: "mA-deploy", cue: "Name the swing if it fails before you commit.", tool: ["Practice decisions", "practice"]},
      {id: "mA-combat", c: "trading", title: "Combat for a task", objective: "Choose weapons and targets by the chance to finish the job.", skills: ["Delivery", "Damage"], pre: "mA-commit", cue: "Look at the save before choosing Rend or accuracy.", tool: ["Attack calculator", "#tactics"]},
      {id: "mA-magic", c: "sequencing", title: "Magic and manifestations", objective: "Cast, unbind and banish with the odds in mind, counting power levels on both sides.", skills: ["Magic", "Banish"], pre: "mA-roles", cue: "Count your casts and their unbinds against power levels, and remember a slain summoner takes its manifestation with it. Drill level 4 trains the odds.", tool: ["Practice decisions", "practice"]},
      {id: "mA-rules", c: "rules", title: "Movement, commands and timing", objective: "Know what running stops, what a command costs and which unit supplies a rule.", skills: ["Movement", "Commands", "Timing"], pre: "mA-commit", cue: "Decide before running whether the unit must charge. At the Double (1 CP) makes the run a 6 instead of a roll; Rule checks give the run odds.", tool: ["Reminders", "#reminders"]},
      {id: "mA-match", c: "construction", title: "Matchups and list changes", objective: "Plan against different armies and name what a list change adds and loses.", skills: ["Construction"], pre: "mA-roles", cue: "Change one thing at a time and write down what should improve.", tool: ["Improve my list", "build"]}
    ]
  };
  // Teaching budgets only. A pair of swaps offers the same damage boost but removes different jobs.
  function construction(game, add) {
    const aos = game === "aos", cap = 2000, start = 1930;
    const swaps = aos ? ["Trade the sentries for heavy cavalry", "Trade the outriders for a monster"]
      : ["Trade the sentries for artillery", "Trade the outriders for a tank"];
    const jobs = ["Hold home", "Screen the flank"];
    const repairs = [{name:"A fast patrol for the exposed lane", cost:55}, {name:"A small garrison for the rear marker", cost:40}];
    const choices = jobs.flatMap(j => repairs.map(r => j + " · " + r.name));
    for (const v of [0,1]) {
      const remove = v ? 110 : 90, buy = v ? 120 : 115, left = cap-start+remove-buy;
      const repair = repairs[1-v], after = left-repair.cost;
      const scene = `Practice budget · ${start} of ${cap} points. Only the sentries can stay on the rear objective. Only the outriders can block the flank. Other groups are committed. Either new unit adds damage but must fight in the centre. ${swaps[v]} (remove ${remove}, spend ${buy}). ${left} points remain before the repair.`;
      add("Construction","Repair a list after a swap",scene,
        "Which job is lost and how can you restore it within the cap?",
        choices,v ? 2 : 1,
        `${jobs[v]} is the job at risk. ${repair.name} restores it for ${repair.cost} points. ${start} − ${remove} + ${buy} + ${repair.cost} = ${cap-after}, leaving ${after} points.`,
        "Keep one group per simultaneous job. Price the replacement as part of the damage upgrade.", v,
        "Stated exercise costs and roles. Check your actual roster prices separately.",
        {swap:{swaps,jobs,repairs,left}});
    }
  }
  const STATES = {
    none: "Not started", introduced: "Introduced", practised: "Practised", more: "Needs more evidence",
    independent: "Independent", table: "Supported at the table", changed: "Rules changed"
  };
  const lc = s => String(s || "").toLowerCase();
  const day = t => new Date(t).toISOString().slice(0, 10);

  /* Evidence for one module, from attempts in the record (practice.js rows).
   * Independent: right on a position recorded as new to you (not a retry, a familiar one or one with no history) for at least
   * three different position types on at least two dates, and the latest answer for each
   * of the module's skills is right. Table: also a game follow-up for one of its skills
   * answered right afterwards. Rules changed: the newest evidence used another rules export. */
  function evidence(mod, attempts, assignments = [], current = null) {
    const skills = new Set(mod.skills.map(lc));
    const rows = attempts.filter(a => skills.has(lc(a.skill)) && a.source === "drill" && !a.focus && typeof a.ok === "boolean" && !(a.dispute && a.dispute.status === "open")).sort((a, b) => a.at - b.at);
    const fresh = rows.filter(a => !a.legacy);
    const firstRight = fresh.filter(a => a.ok && a.seen === "new");
    const types = new Set(firstRight.map(a => a.family || a.id));
    const dates = new Set(firstRight.map(a => day(a.at)));
    const latest = new Map();
    for (const a of rows) latest.set(lc(a.skill), a);
    const latestOk = [...latest.values()].every(a => a.ok);
    const table = assignments.some(x => skills.has(lc(x.skill)) && x.done && x.done.ok === true);
    const newest = fresh[fresh.length - 1];
    const changed = !!(current?.date && newest?.bundle?.date && newest.bundle.date !== current.date);
    let state = "none";
    if (!mod.skills.length) state = "none";
    else if (rows.length >= 1) state = "introduced";
    if (rows.length >= 3) state = "practised";
    if (types.size >= 3 && dates.size >= 2 && latestOk) state = table ? "table" : "independent";
    else if (rows.length >= 3 && !latestOk) state = "more";
    return {state, label: STATES[state], attempts: rows.length, firstRight: firstRight.length, types: types.size, dates: dates.size,
      latestOk, table, changed, legacy: rows.length - fresh.length};
  }
  function course(game, attempts, assignments, current) {
    return (COURSES[game] || []).map(m => ({...m, competency: COMPETENCIES.find(c => c.id === m.c), evidence: evidence(m, attempts, assignments, current)}));
  }
  // Pick the item to practise for a module: an unseen type first, then any.
  function pickFor(mod, items, seen = () => false) {
    const skills = new Set(mod.skills.map(lc));
    const mine = items.map((q, i) => [q, i]).filter(([q]) => !q.focus && skills.has(lc(q.skill)));
    const unseen = mine.find(([q]) => !seen(q) && !q.variant) || mine.find(([q]) => !seen(q));
    return (unseen || mine[0] || [null, -1])[1];
  }
  // Quick check: one first-position case per module that has practice, skippable.
  function quickCheck(game, items, attempts) {
    return (COURSES[game] || []).filter(m => m.skills.length).map(m => {
      const skills = new Set(m.skills.map(lc));
      const i = items.findIndex(q => !q.focus && !q.variant && skills.has(lc(q.skill)));
      const q = items[i];
      const first = q && attempts.filter(a => a.id === q.id && a.source === "drill" && typeof a.ok === "boolean" && !(a.dispute && a.dispute.status === "open")).sort((a, b) => a.at - b.at)[0];
      return {module: m, index: i, result: !q ? "unavailable" : !first ? "open" : first.ok ? "right" : "missed"};
    });
  }
  // What setup would bring a missing module's decisions back.
  const UNLOCK = {resources: "Load Necrons as your army. This module's decisions are about Reanimation Protocols."};
  const unlock = mod => mod.skills.map(s => UNLOCK[lc(s)]).find(Boolean) || "Load both armies and the mission in setup.";
  // Only decisions these lists offer count toward finishing. Answers to the others stay in the record.
  function quickTally(rows) {
    const off = rows.filter(x => x.result === "unavailable"), on = rows.length - off.length;
    const answered = rows.filter(x => x.result === "right" || x.result === "missed").length;
    return {available: on, answered, unavailable: off.length, done: on > 0 && answered === on,
      locked: off.map(x => ({title: x.module.title, how: unlock(x.module)}))};
  }
  const GLOSSARY = [
    ["Scoring check", "The moment a mission awards points. Positions only count if they hold at that moment."],
    ["Control", "Who holds an objective at a check. 40K adds up OC within range; AoS adds up Control within range."],
    ["Denial", "Stopping the opponent from scoring, measured with their own mission, not yours."],
    ["Threat range", "How far a unit can reach to attack: its move plus a charge or weapon range."],
    ["Screen", "A cheap unit placed to block an approach or keep enemy arrivals away."],
    ["Preservation", "Keeping a key unit alive for a later job instead of trading it now."],
    ["Tempo", "Acting first where it matters: taking a marker or a fight before the opponent can answer."],
    ["Redundancy", "Having a second unit that can do a job if the first is lost or busy."],
    ["Opportunity cost", "What you give up by using a unit, a point or a spell on one job instead of another."],
    ["Expected value", "The average result: each outcome's value times its chance, added up. A guide, not a promise."],
    ["Changed fact", "The same position with one fact altered, to check that you know why the answer was right."],
    ["Fallback", "What you will do if the plan fails, decided before you start."]
  ];
  const api = {COMPETENCIES, COURSES, construction, STATES, evidence, course, pickFor, quickCheck, quickTally, GLOSSARY};
  if (node) module.exports = api;
  else root.WHCurriculum = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
