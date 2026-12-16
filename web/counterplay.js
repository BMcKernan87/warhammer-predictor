/* Counterplay card (phase 2 R2, review item 3). The same five questions after
 * any committed decision: a practice answer, a saved alternative on the Games
 * map, or a playbook. Answers are your own words, kept in the coaching record
 * (WHRecord.saveCounterplay). Pip only fills a hint where the decision already
 * states it (your expected reply or fallback); it never judges the answers. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
  const QUESTIONS = [
    ["goal", "What is this decision for?", "Score, deny, protect, set up the next turn"],
    ["reply", "Their best reply", "The move, shot, charge or trick that hurts this most"],
    ["assumption", "My weakest assumption", "A distance, a roll, a rule or what they will do"],
    ["failure", "If it fails", "What you do next, and what it costs"],
    ["flexible", "The option that keeps more choices open", "Name it, even if you still prefer this one"]
  ];
  const KEYS = QUESTIONS.map(q => q[0]);
  const clean = x => (typeof x === "string" ? x.trim().slice(0, 300) : "");

  function normalize(answers) {
    const out = {};
    for (const k of KEYS) out[k] = clean(answers?.[k]);
    return out;
  }
  // Which questions are still blank. A card is complete when all five are written.
  function missing(answers) { return QUESTIONS.filter(([k]) => !clean(answers?.[k])).map(q => q[1]); }
  // Prefill from what the decision already says; never invent an answer.
  function prefill(hints) {
    const out = {};
    if (clean(hints?.reply)) out.reply = clean(hints.reply);
    if (clean(hints?.failure)) out.failure = clean(hints.failure);
    if (clean(hints?.assumption)) out.assumption = clean(hints.assumption);
    if (clean(hints?.goal)) out.goal = clean(hints.goal);
    return out;
  }
  function html(card, opts = {}) {
    const a = {...prefill(opts.hints), ...(card?.answers || {})};
    const miss = missing(a);
    const facts = (opts.facts || []).filter(Boolean);
    return '<details class="pip-counterplay" data-counterplay' + (opts.open ? " open" : "") + '><summary>Counterplay check' +
      (card ? ' <span class="src">· ' + (miss.length ? (5 - miss.length) + " of 5 answered" : "complete") + '</span>' : "") + '</summary>' +
      '<p class="src">Five questions on this decision. Your own words; Pip does not grade them.' +
      (opts.hints && Object.keys(prefill(opts.hints)).length ? ' Answers you already wrote are filled in.' : '') + '</p>' +
      (facts.length ? '<p class="src" data-counterplay-facts><b>From the board</b> · ' + facts.map(esc).join(" · ") + '</p>' : '') +
      QUESTIONS.map(([k, label, ph]) => '<label>' + esc(label) + '<input data-cp="' + k + '" maxlength="300" placeholder="' + esc(ph) +
        '" value="' + esc(a[k] || "") + '"></label>').join("") +
      '<div class="tools"><button type="button" class="lnk" data-cp-save>Save answers</button></div>' +
      '<p class="src" role="status" data-cp-msg>' + (card ? "Saved " + new Date(card.updated).toISOString().slice(0, 10) + "." : "") + '</p></details>';
  }
  // Mount the card on host. opts: {key, game, label, skill, hints, facts, open}.
  function mount(host, opts) {
    const R = root.WHRecord;
    if (!host || !R?.saveCounterplay || !opts?.key || !opts.game) return null;
    const card = R.counterplay(opts.key);
    host.innerHTML = html(card, opts);
    const msg = host.querySelector("[data-cp-msg]");
    host.querySelector("[data-cp-save]").onclick = () => {
      const answers = {};
      for (const input of host.querySelectorAll("[data-cp]")) answers[input.dataset.cp] = input.value;
      if (!KEYS.some(k => clean(answers[k]))) { msg.textContent = "Write at least one answer first."; return; }
      const row = R.saveCounterplay({key: opts.key, game: opts.game, label: opts.label, skill: opts.skill, answers});
      if (!row) { msg.textContent = "Could not save these answers."; return; }
      const miss = missing(row.answers);
      msg.textContent = "Saved." + (miss.length ? " Still open: " + miss.join(", ").toLowerCase() + "." : " All five answered.");
      const sum = host.querySelector("summary");
      sum.innerHTML = 'Counterplay check <span class="src">· ' + (miss.length ? (5 - miss.length) + " of 5 answered" : "complete") + '</span>';
    };
    return {key: opts.key};
  }
  // Summary across saved cards: which question is most often left blank.
  function summary(cards) {
    const blanks = Object.fromEntries(KEYS.map(k => [k, 0]));
    for (const c of cards || []) for (const k of KEYS) if (!clean(c.answers?.[k])) blanks[k]++;
    const worst = KEYS.filter(k => blanks[k] > 0).sort((a, b) => blanks[b] - blanks[a])[0] || null;
    return {count: (cards || []).length, blanks, mostSkipped: worst && QUESTIONS.find(q => q[0] === worst)[1]};
  }
  const api = {QUESTIONS, KEYS, normalize, missing, prefill, html, mount, summary};
  if (node) module.exports = api;
  else root.WHCounterplay = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
