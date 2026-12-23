/* Scenario contract for Pip's practice cases (R3, WC-025/026/027/032).
 * Every generated case is checked here before it is offered. A case that
 * breaks the contract is dropped, never shown with a guessed answer. */
(function (root) {
  "use strict";
  // How firmly the feedback can be stated.
  //  exact       - a calculation or rule look-up with one right answer under the stated facts
  //  conditional - right only under the stated assumption (priority, reply, dice result)
  //  judgment    - Pip's planning judgment; a strong player could argue for another choice
  const GRADES = {
    exact: "Exact under the stated facts",
    conditional: "Right under the stated assumption",
    judgment: "Pip's judgment · open to challenge"
  };
  const BY_SKILL = {
    Construction: "exact", Scoring: "exact", Denial: "judgment", Priority: "conditional", Delivery: "exact", Roles: "judgment",
    Counterplay: "judgment", Resources: "exact", Trading: "conditional", Timing: "exact",
    "Battle-shock": "exact", Reserves: "exact", Precision: "exact", Endgame: "exact",
    Magic: "exact", Banish: "exact", Deployment: "conditional", Commands: "conditional", Movement: "exact", Damage: "exact", Measuring: "exact"
  };
  const DISPUTE_REASONS = [
    ["rules", "The rules differ from my game"],
    ["missing", "The answer depends on a fact the position leaves out"],
    ["another", "Another choice is also right"],
    ["wording", "The wording is unclear"]
  ];
  // Words that tell the player the answer before they choose.
  const LEAKS = /\b(correct answer|right answer|best answer|the answer is|you should pick)\b/i;
  const text = (x, n) => typeof x === "string" && x.trim().length > 0 && x.length <= n;

  function gradeFor(skill) { return BY_SKILL[skill] || "judgment"; }

  // Returns a list of plain-English problems; empty means the case is valid.
  function check(q) {
    const p = [];
    if (!q || typeof q !== "object") return ["The case is not an object."];
    if (!text(q.id, 80)) p.push("id");
    for (const [k, n] of [["skill", 40], ["title", 160], ["scene", 1200], ["question", 400], ["why", 1200], ["cue", 600]])
      if (!text(q[k], n)) p.push(k + " is missing or too long");
    if (!Array.isArray(q.choices) || q.choices.length < 2 || q.choices.length > 6) p.push("choices must be 2 to 6");
    else {
      if (q.choices.some(c => !text(c, 160))) p.push("a choice is empty or too long");
      if (new Set(q.choices.map(c => String(c).trim().toLowerCase())).size !== q.choices.length) p.push("choices repeat");
    }
    const n = Array.isArray(q.choices) ? q.choices.length : 0;
    const inRange = i => Number.isInteger(i) && i >= 0 && i < n;
    if (!inRange(q.answer)) p.push("answer is not one of the choices");
    if (q.accepted !== undefined) {
      if (!Array.isArray(q.accepted) || !q.accepted.length || !q.accepted.every(inRange)) p.push("accepted must list choice numbers");
      else if (new Set(q.accepted).size !== q.accepted.length) p.push("accepted repeats a choice");
      else if (!q.accepted.includes(q.answer)) p.push("accepted must include the answer");
      else if (q.accepted.length === n && !q.tie) p.push("every choice is accepted");
    }
    if (!Object.hasOwn(GRADES, q.grade)) p.push("grade must be exact, conditional or judgment");
    if (q.accepted && q.accepted.length > 1 && q.grade === "exact" && !q.tie) p.push("an exact case with two accepted answers must say it is a tie");
    if (typeof q.source !== "string") p.push("source");
    // Information boundary: the position and question never show the explanation.
    const shown = (q.scene || "") + " " + (q.question || "");
    if (LEAKS.test(shown)) p.push("the position gives away the answer");
    if (text(q.why, 1200) && q.why.length > 40 && shown.includes(q.why.trim())) p.push("the position repeats the explanation");
    return p;
  }
  function valid(q) { return check(q).length === 0; }
  function accepted(q) { return Array.isArray(q.accepted) ? q.accepted : [q.answer]; }
  function isRight(q, k) { return accepted(q).includes(+k); }
  // Fill in defaults for older cases, then keep only cases that meet the contract.
  function normalise(q) {
    if (!q || typeof q !== "object") return q;
    const out = {...q, grade: q.grade || gradeFor(q.skill)};
    if (out.accepted && out.accepted.length === 1 && out.accepted[0] === out.answer) delete out.accepted;
    return out;
  }
  function filter(list, report) {
    const kept = [];
    for (const raw of list || []) {
      const q = normalise(raw), problems = check(q);
      if (problems.length) { if (report) report.push({id: raw && raw.id, skill: raw && raw.skill, problems}); continue; }
      kept.push(q);
    }
    return kept;
  }
  const api = {GRADES, BY_SKILL, DISPUTE_REASONS, gradeFor, check, valid, accepted, isRight, normalise, filter};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHScenarioContract = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
