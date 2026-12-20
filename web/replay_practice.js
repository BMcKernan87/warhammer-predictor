/* Keep the reasoning packet separate from the revealed record. The only
 * game facts it can contain are allowlisted at the decision cutoff. */
(function(root) {
  "use strict";
  const canonical = (x, allowed) => typeof x === "string"
    ? allowed.find(v => typeof v === "string" && v.toLowerCase() === x.trim().toLowerCase()) || "" : "";
  const phases = game => ["Deployment", "Start of turn", ...(game === "aos" ? ["Priority roll","Hero"] : ["Command"]),
    "Movement", "Shooting", "Charge", ...(game === "aos" ? ["Combat"] : ["Fight","Reaction"]), "Scoring", "End of turn"];
  // Older extraction prompts called both melee phases "Fight".
  const phaseName = (game, value) => game === "aos" && canonical(value,["Fight"]) ? "Combat" : canonical(value, phases(game));
  // N15 (2026-12-20): AoS hero-phase decisions train Magic, AoS movement decisions train Movement (runs, At the Double)
  const skillFor = (phase, game) => game === "aos" && phase === "Hero" ? "Magic" : game === "aos" && phase === "Movement" ? "Movement" : ({
    Shooting: "Delivery", Charge: "Delivery", Deployment: "Roles", Movement: "Counterplay",
    Scoring: "Scoring", Command: "Timing", Hero: "Timing", Fight: "Priority", Combat: "Priority", "Priority roll": "Timing"
  })[phase] || "Counterplay";
  const tips = {
    Delivery: "If the roll fails, which unit is exposed and what can still reach the marker?",
    Scoring: "Which side scores first, and how much can the other side deny?",
    Denial: "Calculate what the opponent loses if you contest each marker. Include the chance you fail to reach it.",
    Roles: "Keep a replacement for your home holder. Identify which second task you lose if that replacement has to move.",
    Timing: "Check the trigger, eligible unit and remaining resource before you commit. Name one reason to pass.",
    Priority: "Compare the most exposed unit with the unit that matters most for the next score. Decide which one needs to act first.",
    Counterplay: "If the opponent makes the reply you predicted, is your fallback still available?",
    Magic: "Count your casts and chants against each caster's power level, and the enemy's unbinds against theirs (each WIZARD within 30″ unbinds up to its power level). Which spell matters most if only one goes off, and is a manifestation better banished or its summoner killed?",
    Movement: "Does this unit need to charge or shoot this turn? A unit that runs cannot, unless its warscroll says so. Is the distance a run of 4 or more, where At the Double (1 CP) pays?"
  };
  // A local exercise key for separating first attempts and retries. Contains no game title.
  function key(text) {
    let h = 2166136261;
    for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return "review-" + (h >>> 0).toString(36);
  }
  function before(record, {side, round, phase}, catalog) {
    const events = record.events, phaseOf = e => phaseName(record.game,e.phase);
    if (!Array.isArray(events) || !["A","B"].includes(side) || !Number.isInteger(round) || round < 0 || round > 5) return null;
    const index = events.findIndex(e => e && e.side === side && e.round === round &&
      phaseOf(e) && (!phase || phaseOf(e) === phase));
    if (index < 0) return null;
    // Only earlier entries, never the selected actor, action, target, VP, result
    // or timestamp. The extracted prose can mention the end of the game.
    const past = [], stepper = root.WHGameStepper;
    let earlier = events.slice(0,index);
    const ref = stepper?.reference?.(record, events[index]);
    if (ref) {
      const list = stepper.steps(record), cutoff = list.findIndex(e => e.eventId === ref.cutoffId);
      if (cutoff < 0) return null;
      earlier = stepper.view(record,cutoff,list).history;
    }
    for (const e of earlier) {
      if (!e || !Number.isInteger(e.round) || e.round < 0 || e.round > round || !["A","B"].includes(e.side)) continue;
      const p = phaseOf(e);
      if (p) past.push({round: e.round, side: e.side, phase: p, unit: canonical(e.unit, catalog[e.side])});
    }
    // Exact catalog names only. Round-only observations are unsafe during
    // the chosen round because they have no intra-round timestamp.
    const known = [];
    for (const [rows, field, label] of [[record.destroyed, "round", "lost"], [record.reserves, "arrived_round", "arrived"]]) {
      if (!Array.isArray(rows)) continue;
      for (const e of rows) {
        if (!["A","B"].includes(e?.side) || !Number.isInteger(e[field]) || e[field] < 1 || e[field] >= round) continue;
        const unit = canonical(e.unit, catalog[e.side]);
        if (unit) known.push("R" + e[field] + " " + e.side + " · " + unit + " " + label);
      }
    }
    return {side, round, phase: phaseOf(events[index]), past: past.slice(-4), known, index, ref};
  }
  function observed(record, index) {
    const e = record.events[index];
    return [e.unit, e.event || "No action described.", e.target, e.result || "Outcome unknown.", e.ts].filter(Boolean).join(" · ");
  }
  function outcome(record) {
    const f = record.final || {};
    return Number.isFinite(f.a) && Number.isFinite(f.b) ?
      "Final score " + f.a + "–" + f.b + (f.verified === true ? " as reported." : " (unverified).") : "Final score unknown.";
  }
  function alternative(packet, earlierOpponent) {
    const action = packet.choice.replace(/^I(?: will|['’]ll)?\s+/i, "");
    const compare = /^(?:hold|stay|keep|wait|hide|defend|screen)\b/i.test(action)
      ? "Could a second unit contest a flank while the current holder stays put? Check whether that second unit is already covering a different job."
      : /^(?:shoot|fire|attack|fight|kill|clear|focus|target)\b/i.test(action)
      ? "Would taking away a scoring unit change control sooner than attacking this target? Check the target you can actually reach and what survives to reply."
      : /^(?:charge|advance|push|rush|commit|move|send|take|contest)\b/i.test(action)
      ? "Compare staging just one unit in cover with going in now. What points would waiting cost if the opponent blocks your route?"
      : "Compare the proposed move with holding one unit back for the next scoring check. Which objective would change hands on each line?";
    const opponent = earlierOpponent ? "The earlier " + earlierOpponent.phase + " phase mentioned " + earlierOpponent.unit +
      ". Check whether that unit is still present and in range to interfere. " : "";
    const cue = packet.game === "aos" ? "Try the next round with each side winning priority." : "Check who holds the marker after the reply and when it scores.";
    return opponent + compare + " " + tips[packet.skill] + " " + cue;
  }
  const options = values => values.map(x => '<option>' + x + '</option>').join("");
  function mount(host, {game, factions, rulesFor, log}) {
    host.innerHTML = `<div class="card" style="margin-bottom:14px;overflow-wrap:anywhere">
      <h3>Play a decision before seeing the result</h3>
      <p class="src">Choose a saved game or describe a position from your table. Start with local feedback. An optional AI review uses your position and answer. Omit player names and later events.</p>
      <label>Position<select data-r="game"><option value="">My own table position</option></select></label>
      <div data-r="manual"><label>What do you know before acting?<textarea data-r="position" maxlength="600" placeholder="Round, scoring window, units available and the threat"></textarea></label></div>
      <div data-r="saved" hidden>
        <div class="row2"><label>Play as<select data-r="side">${options(["A","B"])}</select></label>
        <label>Round<select data-r="round">${options([1,2,3,4,5,0])}</select></label></div>
        <label>Stop before<select data-r="phase"><option value="">First recorded phase</option>${options(phases(game))}</select></label>
        <p class="src">The cutoff is the first recorded event for this side, round and phase. Only earlier phase markers and matched unit names are shown. Extracted timing can be incomplete.</p>
        <label>What else was known at this point? (optional)<textarea data-r="board" maxlength="600" placeholder="Markers, distances, cover and available resources before this move"></textarea></label>
      </div>
      <button type="button" class="go sm" data-r="start">Set the decision</button>
      <div data-r="exercise" aria-live="polite"></div>
    </div>`;
    const q = name => host.querySelector('[data-r="' + name + '"]');
    let records = [], revision = 0;
    const selected = () => records[q("game").value];
    const names = record => ["A","B"].map(side => canonical(record.armies?.[side]?.faction, factions));
    const blocked = () => !!(root.benchmarkMode?.() || host.ownerDocument.getElementById("benchmark-mode")?.checked ||
      (typeof GAME !== "undefined" && GAME !== game));
    function reset() {
      revision++;
      q("exercise").replaceChildren();
      q("manual").hidden = Boolean(selected());
      q("saved").hidden = !selected();
    }
    function update(list) {
      const old = selected();
      records = list.filter(g => g.game === game && Array.isArray(g.events) && g.events.length);
      const select = q("game");
      select.options.length = 1;
      records.forEach((g, i) => {
        const [a,b] = names(g);
        const opt = host.ownerDocument.createElement("option");
        opt.value = String(i);
        opt.textContent = "Game " + (i+1) + " · " + (a || "Army A") + " vs " + (b || "Army B");
        select.append(opt);
      });
      if (old) {
        const next = records.findIndex(g => g.id === old.id);
        if (next >= 0) select.value = String(next);
        if (next < 0 || JSON.stringify(old) !== JSON.stringify(records[next])) {
          q("board").value = "";
          reset();
        }
      }
    }
    for (const k of ["game","side","round","phase"]) q(k).addEventListener("change", () => {
      q("board").value = "";
      reset();
    });
    for (const k of ["position","board"]) q(k).addEventListener("input", reset);
    q("start").addEventListener("click", async () => {
      if (blocked()) return;
      const rec = selected(), position = q("position").value.trim();
      const archive = host.ownerDocument.getElementById("game-archive");
      if (archive) archive.open = false;
      const el = q("exercise"), tick = ++revision;
      const current = () => tick === revision && host.contains(el) && !blocked();
      let header, id, initial = "Scoring", reveal, earlierOpponent, ref;
      if (rec) {
        el.textContent = "Checking unit names…";
        const [a,b] = await Promise.all(names(rec).map(async name => {
          if (!name) return [];
          try { return (await rulesFor(name))?.units?.map(u => u.name) || []; } catch { return []; }
        }));
        if (!current()) return;
        const p = before(rec, {side:q("side").value,round:Number(q("round").value),phase:q("phase").value}, {A:a,B:b});
        if (!p) { el.textContent = "No matching decision recorded. Try another phase, side or round."; return; }
        ref = p.ref;
        id = key(JSON.stringify([game,rec.source_hash || rec.id,rec.events[p.index]]));
        initial = skillFor(p.phase, game);
        const [armyA, armyB] = names(rec);
        const notes = q("board").value.trim();
        header = "A · " + (armyA || "unknown faction") + " vs B · " + (armyB || "unknown faction") +
          ". Side " + p.side + " · round " + p.round + " · " + p.phase + ". " +
          (p.past.length ? "Earlier observations · " + p.past.map(e => ["R" + e.round,e.side,e.phase,e.unit].filter(Boolean).join(" ")).join(" → ") : "No earlier observations available.") +
          (p.known.length ? ". Earlier rounds · " + p.known.join(", ") : "") +
          (notes ? ". Player’s board notes · " + notes : ". Further board details unknown.");
        earlierOpponent = p.past.slice().reverse().find(e => e.side !== p.side && e.unit);
        reveal = () => ({play: observed(rec,p.index), final: outcome(rec)});
      } else {
        if (!position) { el.textContent = "Describe the position first."; return; }
        id = key(JSON.stringify([game,position]));
        header = position;
      }
      el.innerHTML = `<p data-r="context"></p><form data-r="answer">
        <div class="row2"><label>Skill<select data-r="skill">${options(Object.keys(tips).filter(k => game === "aos" || !["Magic","Movement"].includes(k)))}</select></label>
        <label>Confidence (%)<select data-r="confidence">${options([25,50,75,100])}</select></label></div>
        <label>What will you do?<input data-r="choice" maxlength="300" required></label>
        <label>Why this line?<input data-r="reason" maxlength="300" required></label>
        <label>Can the unit do it?<input data-r="feasibility" maxlength="300" placeholder="Check distance, timing, eligibility or resources. Leave blank if unknown."></label>
        <label>What is the strongest reply?<input data-r="reply" maxlength="300" required></label>
        <label>What would you do instead if that happens?<input data-r="fallback" maxlength="300" required></label>
        <button type="submit" class="go sm">Commit and compare</button></form>
        <div data-r="feedback"></div>`;
      q("context").textContent = header;
      q("skill").value = initial; q("confidence").value = "50";
      q("answer").addEventListener("submit", e => {
        e.preventDefault();
        if (!current() || e.currentTarget !== q("answer")) return;
        const entry = {game, id, position:header, source:rec ? "game" : "manual", skill:q("skill").value, confidence:Number(q("confidence").value)};
        if (ref && root.WHRecord?.replayPin) Object.assign(entry, root.WHRecord.replayPin(game,ref));
        if (!Object.hasOwn(tips, entry.skill)) return;
        for (const k of ["choice","reason","reply","fallback"]) {
          entry[k] = q(k).value.trim();
          if (!entry[k]) { q(k).focus(); return; }
        }
        entry.feasibility = q("feasibility").value.trim();
        const form = q("answer");
        if (form.querySelector("button").disabled) return;
        form.querySelectorAll("input,select,button").forEach(x => x.disabled = true);
        // Deliberately omit record identifiers, result, post-decision prose
        // and self-assessment. The same packet drives both kinds of feedback.
        const packet = {game, source:entry.source, skill:entry.skill, position:header, choice:entry.choice,
          reason:entry.reason, feasibility:entry.feasibility, reply:entry.reply, fallback:entry.fallback};
        q("feedback").innerHTML = `<h4>Pip’s practice cue</h4><p data-r="alternative"></p>
          <p class="src">Check the score, feasibility, reply and fallback. The alternative has no verified outcome or legality check.</p>
          <div data-r="reasoning"></div>
          ${reveal ? '<details><summary>Observed play</summary><p data-r="played"></p></details><details><summary>Final result</summary><p data-r="outcome"></p></details>' :
            '<p data-r="played">No game record is linked. Compare with your own notes after the game.</p>'}
          <label>My review<select data-r="assessment"><option value="">Still uncertain</option><option value="keep">My reasoning held up</option><option value="retry">Revisit this skill</option></select></label>
          <button type="button" class="go sm" data-r="save">Save to my practice history</button>
          <p data-r="status" class="src"></p>`;
        q("alternative").textContent = alternative(packet, earlierOpponent);
        let attemptId;
        root.WHReasoning?.mount(q("reasoning"), packet, review => {
          if (!current()) return;
          if (attemptId) return root.WHPractice?.attachReview?.(game, attemptId, review);
          entry.review = review;
        });
        if (reveal) {
          const {play, final} = reveal();
          q("played").textContent = play;
          q("outcome").textContent = final;
          if (entry.replay) for (const name of ["played","outcome"]) {
            const panel = q(name).closest("details");
            panel.ontoggle = () => {
              if (!current() || !panel.open) return;
              root.WHRecord.markReplay(game, name === "played" ? ref : {...ref,eventId:"all"});
              entry.replay.revealed = true;
              if (attemptId) root.WHRecord.revealReplay(attemptId);
            };
          }
        }
        q("save").addEventListener("click", () => {
          if (!current() || q("save").disabled) return;
          const value = q("assessment").value;
          const result = log({...entry, ok:value ? value === "keep" : null});
          attemptId = result.attemptId;
          q("assessment").disabled = q("save").disabled = true;
          q("status").textContent = (result.retry ? "Retry" : result.seen === "viewed" ? "Previously seen" : "First attempt") + (result.saved ? " saved in this browser." : " for this session only.") + " See My practice history in Ledger. Use Set the decision to retry.";
        });
      });
    });
    return {update};
  }
  const api = {mount,before,observed,alternative,skillFor,phaseName};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHReplay = api;
})(typeof globalThis === "undefined" ? this : globalThis);
