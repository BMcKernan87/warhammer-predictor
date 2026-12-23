/* Games map practice. Only the cutoff view is available until the player
 * commits. Keep opaque revision pins in WHRecord, never in the AI packet. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
  const blocked = () => typeof benchmarkMode === "function" && benchmarkMode();
  const regions = {"a-deployment":"A deployment", left:"Left", centre:"Centre", right:"Right", "b-deployment":"B deployment"};
  const inches = pos => pos.map(n => +n.toFixed(2)).join(", ") + " inches";
  const sourceLabel = origin => ({"source-observation":"reported", "user-observation":"your observation",
    "user-estimate":"your estimate", inference:"inferred", simulation:"simulated"})[origin] || "source unknown";
  const seen = (game, ref) => { if (!blocked()) root.WHRecord?.markReplay(game, ref); };
  function heading({game, frame}, prompt) {
    const phase = root.WHReplay.phaseName(game,prompt.phase) || "Action";
    const army = ["A","B"].includes(prompt.side) ? frame.names[prompt.side] : "Side unknown";
    const round = Number.isInteger(prompt.round) && prompt.round > 0 ? "Round " + prompt.round : "Before play";
    return {army, phase, title:[game === "aos" ? "AoS" : "40K", round, army, phase].join(" · ")};
  }
  function cue(game, army) {
    if (game === "40k") {
      if (/necrons/i.test(army)) return "If you move a holder, who scores in its place at the next check?";
      if (/\borks\b/i.test(army)) return "Commit now or stage for later? What would you lose to the reply?";
      return "Who can still score after the opponent responds?";
    }
    if (/orruk/i.test(army)) return "Can you spend a resource in this phase? What would you need for the next activation?";
    if (/soulblight/i.test(army)) return "Which screen protects your commitment? Check the timing before relying on a return.";
    return "How would the next priority result change this plan?";
  }
  // Whitelist observations. Never serialize a frame, source quote, free-text
  // event, identifier, archive title or previous attempt into a critique.
  function position({frame, known}, title, unit) {
    const vp = known.vp;
    const parts = [frame.simulation ? "VTT training simulation · " + title : title, "A · " + frame.names.A + ", B · " + frame.names.B,
      vp?.snapshot || vp?.rounds ? (vp.snapshot ? "Simulated VP totals A " : "Reported VP totals A ") + (vp.a ?? "unknown") + ", B " + (vp.b ?? "unknown") + (vp.partial ? " (partial)" : "") : "VP unknown"];
    if (unit) {
      const loc = unit.pos ? inches(unit.pos) : unit.region;
      const age = frame.stepIndex - unit.observedAt;
      parts.push(unit.name + " · " + (unit.statusObservation ? unit.status : "status unconfirmed") + " · " +
        (loc ? unit.locationKind + " " + loc + (age > 0 ? ", last seen " + age + " steps ago" : "") : "location unknown"));
    }
    for (const o of frame.objectives) {
      if (!o.controlObservation) continue;
      parts.push(o.name + " · holder " + o.owner + " (" + sourceLabel(o.controlObservation.provenance) + ")");
    }
    return parts.join(". ").slice(0,4000);
  }
  function observations(view, after, plan) {
    const updates = [];
    const actor = after.frame.action?.actorId;
    const recorded = after.frame.units.find(u => u.id === actor);
    if (plan.unitId && actor) updates.push(actor === plan.unitId ? "The same unit acted." : "A different unit acted.");
    if (recorded && recorded.observedAt === after.frame.stepIndex) {
      const to = recorded.pos ? inches(recorded.pos) : regions[recorded.region];
      if (to) updates.push("Destination · " + to + " (" + recorded.locationKind + ").");
    }
    for (const u of after.frame.units) {
      const status = u.statusObservation;
      if (status?.availableAt === after.frame.stepIndex && u.status !== view.frame.units.find(x => x.id === u.id)?.status)
        updates.push(u.name + " · " + u.status + " (" + sourceLabel(status.provenance) + ").");
    }
    for (const o of after.frame.objectives) {
      const old = view.frame.objectives.find(x => x.id === o.id);
      if (o.controlObservation && old?.owner !== o.owner)
        updates.push(o.name + " · " + (old?.owner || "unknown") + " → " + o.owner + " (" + sourceLabel(o.controlObservation.provenance) + ").");
    }
    return updates;
  }
  function comparison(view, after, plan) {
    const e = after.history.at(-1), updates = observations(view,after,plan);
    const action = [e.unit,e.event,e.target].filter(Boolean).join(" · ");
    const result = e.result || "No result reported for this action.";
    return `<h4 tabindex="-1" data-decision-result>Revealed action</h4>
      <p>${esc(action)} · ${esc(result)}</p>
      ${updates.length ? '<p class="src">New observations · ' + esc(updates.join(" ")) + '</p>' : ""}
      <p><b>Your plan</b> · ${esc(plan.choice)}</p>
      <ul class="plan">
        <li>Score · ${plan.reason ? esc(plan.reason) + ". " : ""}${e.objective ? "How does the recorded play at " + esc(e.objective) + " affect that goal?" : "Which scoring check could change?"}</li>
        <li>Exposure · ${plan.reply ? esc(plan.reply) + ". " : ""}Who could answer the recorded move?</li>
        <li>Timing and cost · ${esc(plan.feasibility || "Unchecked")}. Verify eligibility, reach and resources for both plans.</li>
        <li>Fallback · ${plan.fallback ? esc(plan.fallback) + ". Would it survive the reply?" : "What could still score after the reply?"}</li>
      </ul>
      <p class="src">The recorded result cannot establish the best move. No legality or odds calculated.</p>
      <details><summary>Another line to test</summary><p>${esc(root.WHReplay.alternative(plan))}</p></details>`;
  }

  function saveLesson(form, game, attemptId, text, assessment, current) {
    const S = root.WHRecord, saved = S.replayLesson(attemptId,text,assessment);
    const gap = root.WHReasoning.axes[assessment], system = game === "aos" ? "AoS" : "40K";
    const box = form.ownerDocument.createElement("div");
    box.innerHTML = `<p role="status"></p><div class="coach-bar"><button type="button" class="go sm" data-decision-pin>
      ${S.pinnedLesson(game) ? "Replace next " + system + " cue" : "Take to next game"}</button></div>`;
    const msg = box.querySelector("p"), button = box.querySelector("button");
    msg.textContent = (saved ? "Lesson saved" : "Session only") + " · " + text +
      (gap ? " Find the " + gap[0].toLowerCase() + " drill in Ledger → Recent decisions." : "");
    form.replaceWith(box);
    button.focus({preventScroll:true});
    button.onclick = () => {
      if (!current() || !box.isConnected) return;
      if (!S.pinLesson(game,attemptId)) {
        msg.textContent = "This lesson is unavailable. Check the coaching record in Today.";
        return;
      }
      msg.textContent = (S.status().local ? "Ready" : "Session only") + " · " + text +
        " · Attach this cue to your " + system + " game in Today → Next game.";
      if (!root.WHLearning?.openTable) { button.remove(); return; }
      delete button.dataset.decisionPin;
      button.dataset.decisionToday = "";
      button.textContent = "Open Today · " + system;
      button.onclick = () => {
        if (current() && box.isConnected) root.WHLearning.openTable(game);
      };
    };
  }

  function mount(host, {view, ref, prompt, reveal, next, retry, branch, guide}) {
    const S = root.WHRecord, {game, frame} = view;
    if (!host || blocked() || !S?.replayPin || !["40k","aos"].includes(game)) return null;
    const {title, army, phase} = heading(view, prompt);
    const units = frame.units.map((u,i) => ({...u, label:"#" + (i+1) + " " + u.name + (u.status === "active" ? "" : " · " + u.status)}))
      .filter(u => !prompt.side || u.side === prompt.side);
    host.innerHTML = `<h4>${esc(title)}</h4>
      ${guide ? `<div data-guide-prompt><p><b>${esc(guide.pause.skill)}</b> · ${esc(guide.pause.why)}</p>
        <p>${esc(guide.pause.question)}</p><p class="src">Plan for ${esc(army)} from the current board. Either side could act next.</p>
        <div class="coach-bar"><button type="button" class="lnk" data-guide-skip>${guide.resume ? "Back to review" : "Skip this pause"}</button>
        ${guide.study ? '<button type="button" class="lnk" data-guide-study>Open in Study</button>' : ""}</div></div>` :
        `${branch?.missed ? '<p class="src" data-decision-missed>You have seen what was played here, so this is saved as practice you had already seen. It does not change your guess count. Say what you would do and what the reply would be before you compare.</p>' : ""}<p class="src">${cue(game,army)}</p>`}
      <div data-alternatives></div>
      <form data-decision-plan>
        <div class="row2">
          <label>Unit<select name="unitId"><option value="">Select on map or describe below</option>
            ${units.map(u => '<option value="' + esc(u.id) + '">' + esc(u.label) + '</option>').join("")}</select></label>
          <label>Intended region<select name="region"><option value="">Undecided</option>
            ${Object.entries(regions).map(([k,v]) => '<option value="' + k + '">' + v + '</option>').join("")}</select></label>
        </div>
        <label>My action<input name="choice" maxlength="300" placeholder="Hold, move, screen, attack…" required></label>
        <label>What scores or denies points?<input name="reason" maxlength="300" required></label>
        <div class="row2">
          <label>Strongest opposing reply<input name="reply" maxlength="300" required></label>
          <label>My fallback<input name="fallback" maxlength="300" required></label>
        </div>
        <details class="pip-extend"><summary>Resources and confidence · optional</summary>
          <label>Timing, cost and reach<input name="feasibility" maxlength="300"></label>
          <label>Confidence<select name="confidence"><option value="">Unrated</option>
            ${[25,50,75,100].map(n => '<option value="' + n + '">' + n + '%</option>').join("")}</select></label>
        </details>
        <p class="src">Commit saves this plan in your practice history. Leave out personal details.</p>
        <button type="submit" class="go sm">Commit my plan</button>
      </form><div data-decision-review></div>`;
    const form = host.querySelector("[data-decision-plan]"), review = host.querySelector("[data-decision-review]");
    const current = () => host.isConnected && host.contains(review) && !blocked();
    const field = name => form.elements.namedItem(name);
    let committed = false;
    if (guide) {
      host.querySelector("[data-guide-skip]").onclick = () => current() && !committed && guide.skip();
      if (guide.study) host.querySelector("[data-guide-study]").onclick = () => current() && !committed && guide.study();
    }
    const alternatives = root.WHGameBranchUI?.mount(host.querySelector("[data-alternatives]"), {
      view, ref, side:prompt.side, selectedId:branch?.selectedId, expanded:!!branch?.expanded, onCommit:commit
    });
    form.onsubmit = e => { e.preventDefault(); commit(); };
    function commit(proposal, branchId) {
      if (!current() || committed) return;
      const answer = {};
      for (const k of ["choice","reason","reply","fallback","feasibility"]) {
        answer[k] = field(k).value.trim().slice(0,300);
        if (!proposal && field(k).required && !answer[k]) { field(k).focus(); return; }
      }
      if (alternatives?.lock() === false) return;
      const unit = units.find(u => u.id === (proposal?.unitId || field("unitId").value));
      const region = proposal ? proposal.destination?.region : field("region").value;
      if (proposal) {
        const action = {move:"Move",hold:"Hold",target:"Target",activate:"Activate first"}[proposal.kind];
        const target = frame.units.find(u => u.id === proposal.targetId);
        const objective = frame.objectives.find(o => o.id === proposal.objectiveId);
        const destination = proposal.destination?.pos?.map(n => n + "″").join(", ") || regions[region];
        answer.choice = [action,unit?.label,target?.name,destination].filter(Boolean).join(" · ");
        answer.reason ||= objective ? "Objective · " + objective.name : "";
        answer.reply ||= proposal.reply || "";
        answer.feasibility = [answer.feasibility,proposal.resource,proposal.assumption].filter(Boolean).join(". ");
      } else {
        answer.choice = [answer.choice, unit?.label, regions[region]].filter(Boolean).join(" · ");
      }
      const packet = root.WHReasoning.snapshot({game, source:"game", skill:guide?.pause.skill || root.WHReplay.skillFor(phase),
        position:position(view,title,unit), ...answer});
      const pin = S.replayPin(game, ref);
      const roster = view.roster?.[prompt.side];
      const entry = {...pin, ...packet, confidence:Number(field("confidence").value) || null,
        replay:{...pin.replay,faction:army.slice(0,120),unitId:unit?.id || null,region:region || null,
          ...(guide ? {guide:guide.pin,side:guide.pause.side} : {}),...(branchId ? {branchId} : {})}};
      committed = true;
      const logged = root.WHPractice.record({...entry, army:Array.isArray(roster) ? S.armyFor(game,army,roster.join("\n")) : null});
      form.remove();
      host.querySelector("[data-guide-prompt] .coach-bar")?.remove();
      const label = logged.retry ? "Retry" : logged.seen === "viewed" ? "Previously seen" : "First recorded attempt";
      review.innerHTML = `<p class="src" role="status">${label} · ${esc(logged.saved ? "Saved on this device" : "Session only")}</p>
        <div data-decision-compare><p><b>Committed</b> · ${esc(packet.choice)}</p>
          <button type="button" class="go sm" data-decision-reveal>Reveal the action</button></div>
        <details><summary>Review the original reasoning</summary><div data-decision-critique></div></details>`;
      const compare = review.querySelector("[data-decision-compare]");
      const button = review.querySelector("[data-decision-reveal]");
      if (typeof GAME === "undefined" || GAME === game)
        root.WHReasoning.mount(review.querySelector("[data-decision-critique]"), packet,
          feedback => current() && root.WHPractice.attachReview(game,logged.attemptId,feedback));
      else review.querySelector("[data-decision-critique]").textContent = "Match the active system to this game for an optional AI critique.";
      button.focus({preventScroll:true});
      host.closest("#replay-open")?.scrollIntoView?.({block:"start"});
      button.onclick = () => {
        if (!current() || button.disabled) return;
        button.disabled = true;
        const after = reveal();
        if (!after || after.history.at(-1)?.eventId !== ref.eventId) {
          compare.textContent = "The record changed. Reopen this decision to compare.";
          return;
        }
        S.revealReplay(logged.attemptId);
        alternatives?.reveal(after);
        compare.innerHTML = comparison(view, after, {...packet, ...entry.replay}) + `
          <form data-decision-lesson>
            <label>My assessment<select name="assessment">
              <option value="">Still uncertain</option><option value="keep">My reasoning held up</option>
              ${Object.entries(root.WHReasoning.axes).map(([k,[name]]) => '<option value="' + k + '">Revisit ' + name.toLowerCase() + '</option>').join("")}
            </select></label>
            <label>One cue for my next game<input name="lesson" maxlength="240" required placeholder="Before moving, name a backup"></label>
            <button type="submit" class="go sm">Save lesson</button>
          </form>
          <div class="coach-bar">
            ${guide?.advance && !after.known.final ? '<button type="button" class="go sm" data-guide-next>Continue guided practice</button>' : ""}
            ${guide ? '<button type="button" class="lnk" data-guide-finish>Review my decisions</button>' : ""}
            ${retry ? '<button type="button" class="lnk" data-decision-retry>Try again</button>' : ""}
            ${next && !after.known.final ? '<button type="button" class="lnk" data-decision-next>Next decision</button>' : ""}
          </div>`;
        compare.querySelector("[data-decision-result]").focus({preventScroll:true});
        const lesson = compare.querySelector("form");
        lesson.onsubmit = ev => {
          ev.preventDefault();
          if (!current() || !compare.contains(lesson)) return;
          const text = lesson.elements.lesson.value.trim(), assessment = lesson.elements.assessment.value;
          if (!text) { lesson.elements.lesson.focus(); return; }
          saveLesson(lesson, game, logged.attemptId, text, assessment, current);
        };
        if (guide) {
          compare.querySelector("[data-guide-finish]").onclick = () => current() && guide.finish();
          if (guide.advance && !after.known.final)
            compare.querySelector("[data-guide-next]").onclick = () => current() && guide.advance();
        }
        if (retry) compare.querySelector("[data-decision-retry]").onclick = () => current() && retry();
        if (next && !after.known.final) compare.querySelector("[data-decision-next]").onclick = () => current() && next();
      };
    }
    return {select(id) {
      if (committed || !current()) return;
      alternatives?.select(id);
      if (units.some(u => u.id === id)) field("unitId").value = id;
    }};
  }
  const api = {mount, seen, observations};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameDecision = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
