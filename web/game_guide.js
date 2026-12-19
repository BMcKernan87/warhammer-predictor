/* Guided decisions use a single disclosed frame at a time. An opaque session
 * link on a normal commitment is the only extra history needed. */
(function(root) {
  "use strict";
  const esc = s => String(s ?? "").replace(/[&<>"']/g,c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const regions = {left:"left",centre:"centre",right:"right","a-deployment":"A deployment","b-deployment":"B deployment"};
  const blocked = () => typeof benchmarkMode === "function" && benchmarkMode();
  let serial = 0;
  function newSession() {
    return "guide-" + (root.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+(++serial)+"-"+Math.random().toString(36).slice(2,10));
  }

  // No next action, event identity, replay length, future phase or result is an
  // input here. Pick the side to practise from the board, not the hidden actor.
  function suggest(view, previous = [], inspect, requested, preferredSide, wantSkill) {
    const {frame,history,game,known} = view;
    if (!frame || known.final) return null;
    const active = frame.units.filter(u => u.status === "active");
    const current = history.at(-1);
    const acting = active.find(u => u.id === frame.action?.actorId);
    const side = preferredSide || acting?.side || active.find(u => u.side === (current?.turn || current?.first))?.side || active[0]?.side;
    if (!side) return null;
    const own = active.filter(u => u.side === side);
    // A chosen army may still be waiting to deploy. Don't silently switch
    // sides or use a future roster entry as the prompt's subject.
    if (!own.length) return null;
    const placed = u => !!(u.region || u.pos);
    const focus = acting?.side === side ? acting : own.find(placed) || own[0];
    const age = u => frame.stepIndex - u.observedAt;
    const identify = u => "#" + (frame.units.indexOf(u)+1)+" "+u.name;
    const unit = identify(focus);
    const options = [];
    function offer(scenarioId,skill,why,question,weight) {
      const used = previous.filter(p => p.skill === skill).length;
      options.push({scenarioId,skill,why,question,side,unitId:focus.id,
        weight:weight-5*used-(previous.at(-1)?.scenarioId === scenarioId ? 4 : 0)});
    }
    const marker = frame.objectives.find(o => o.controlObservation && o.owner === side);
    if (marker) {
      const recorded = marker.controlObservation.occurredAt;
      const since = Number.isInteger(recorded) ? frame.stepIndex-recorded : null;
      offer("holder","Scoring",marker.name+" · "+side+" held it at the last check"+(since ? " ("+since+" actions ago)" : "")+".",
        "Who covers this marker if you commit the current holder? Check the scoring window.",8);
    }
    const snapshot = frame.simulation && inspect?.(focus.id);
    const currentModels = snapshot && !snapshot.reason && snapshot.game === game &&
      snapshot.step === frame.stepIndex && snapshot.unitId === focus.id && snapshot.models.some(m => m.hp > 0);
    if (currentModels) {
      const lessons = snapshot.objectives.map(o => ({o,rows:root.WHGameModels?.lesson(snapshot,o.id)?.rows}))
        .filter(x => x.rows?.length && x.rows.every(r => r.inRange !== null));
      const near = lessons.find(x => x.rows.some(r => r.inRange)) || lessons[0];
      if (near) offer("bases","Scoring",unit+" · the simulation shows model positions and base sizes for a check at "+near.o.name+".",
        frame.round === 0 ? "Which approach would you cover from this setup? Name a backup if the opponent closes it." :
        "Would you hold or move? Measure from the recorded bases and name the enemy reply. Coverage alone cannot settle control.",9);
    }
    const cp = known.commandPoints?.[side.toLowerCase()];
    if (Number.isInteger(cp)) offer("resource","Timing","Side "+side+" has "+cp+" simulated CP at this step.",
      game === "aos" ? "What would you preserve for the next activation? Check timing and the possible priority orders." :
        "Which response would you budget for? Check its cost and timing before spending.",7);
    const foe = active.find(u => u.side !== side && placed(u) && !age(u));
    if (placed(focus)) {
      const where = focus.pos ? "group marker" : regions[focus.region]+" region";
      const evidence = unit+" · "+focus.locationKind+" "+where;
      // Simulation frames retain unchanged models. Only a valid snapshot
      // confirms a carried placement. Preserve old explicit stale retries.
      const retained = focus.locationKind === "simulated" && currentModels;
      if (age(focus)>0 && (!retained || requested === "stale")) offer("stale","Roles",evidence+", last seen "+age(focus)+" actions ago.",
        "Which role can you still trust? Identify the placement to confirm before relying on a screen.",9);
      else {
        if (foe) offer("screen","Counterplay",evidence+". "+identify(foe)+" also has a current placement.",
          "Who covers the approach if you advance? Name the opposing reply you would check before moving.",8);
        offer("place","Counterplay",evidence+".",
          focus.pos ? "Which approach would this move expose? Check the bases and route before deciding reach." :
            "Which area needs support if this group leaves? Only a region is known.",6);
      }
    }
    // Priority (AoS): the round's second turn is under way, so a priority roll
    // comes before the next round. Only revealed turns in this round are read.
    const owner = current?.turn, round = frame.round;
    const turnsThisRound = new Set(history.filter(e => e.round === round && (e.turn === "A" || e.turn === "B")).map(e => e.turn));
    if (game === "aos" && Number.isInteger(round) && round >= 1 && round < 5 && turnsThisRound.size === 2 && (owner === "A" || owner === "B"))
      offer("priority","Priority","Round "+round+" · side "+owner+" has the second turn. A priority roll comes before round "+(round+1)+".",
        owner === side ? "If you win the next roll and go again, what do you set up now? If you lose it, which unit is exposed to two enemy turns in a row?" :
          "If the opponent wins the next roll and takes two turns in a row, which of your units is exposed? What would you protect now?",7);
    // Timing from the recorded phase order when command points are not recorded.
    if (!Number.isInteger(cp) && (owner === "A" || owner === "B") && /^(movement|shooting|charge|hero)$/i.test(String(frame.phase || "")))
      offer("timing","Timing",String(frame.phase)+" phase of round "+round+" · side "+owner+"'s turn.",
        game === "aos" ? "Which decision has to happen before the end of this turn, and what changes if the opponent acts next?" :
          "Which decision has to happen before the next scoring check? Name the phase it falls in.",5);
    if (known.destroyed?.some(u => u.side === side)) offer("loss","Roles","A previous round records a loss for side "+side+".",
      "Who can replace the lost role? Confirm any return before relying on it.",6);
    offer("role","Roles",unit+(placed(focus) ? " is on the reviewed map." : " has no confirmed position here."),
      "What job should this unit do? State one fact to check before relying on that plan.",4);
    if (requested) return options.find(p => p.scenarioId === requested) || null;
    // An army exercise asks for one skill. Never substitute a pause that
    // practises something else; the caller searches further or says so.
    const pool = wantSkill ? options.filter(p => p.skill === wantSkill) : options;
    return pool.sort((a,b) => b.weight-a.weight)[0] || null;
  }

  // VTT exports can include many individual deployment and bookkeeping
  // frames. Take one setup, wait for field play, then a new turn or round.
  // Short transcripts often omit clocks. Space repeated phases without
  // skipping genuine changes of phase, even in a two-decision recording.
  // Never use remaining length or upcoming outcomes to rank a stop.
  function next(from,limit,previous,read,inspect,preferredSide,wantSkill) {
    if (previous.length >= 3) return null;
    const last = previous.at(-1);
    for (let i=from;i<limit;i++) {
      const v = read(i);
      if (!v.frame) continue;
      const {round,phase,simulation,action} = v.frame;
      const setup = /^deploy/i.test(phase);
      const owner = v.history.at(-1)?.turn;
      const clock = [round,owner].join("/");
      const turn = [clock,phase].join("/");
      if (last) {
        if (setup && last.setup) continue;
        if (simulation) {
          if (!action?.actorId && /^(command|start|hero)$/i.test(phase)) continue;
          if (!last.setup && owner && last.clock === clock) continue;
        }
        if (turn === last.turn && i-last.index < 3) continue;
      }
      const p = suggest(v,previous,id => inspect?.(i,id),undefined,preferredSide,wantSkill);
      if (!p) continue;
      return {...p,index:i,turn,clock,setup};
    }
    return null;
  }

  function records(game,ref) {
    if (blocked() || !ref) return [];
    return (root.WHRecord?.attempts?.(game) || []).filter(a => a.replay?.guide &&
      a.game === game && ["gameId","sourceHash","revisionId"].every(k => a.replay[k] === ref[k]));
  }
  function sessions(game,ref) {
    const groups = new Map();
    for (const {at,replay:r} of records(game,ref)) {
      const id = r.guide.sessionId, mapRevision = r.mapRevision;
      const k = JSON.stringify([id,mapRevision]);
      if (!groups.has(k)) groups.set(k,{id,mapRevision,at,slots:new Set()});
      groups.get(k).slots.add(r.guide.ordinal);
    }
    return [...groups.values()].reverse().map(({slots,...row}) => ({...row,count:slots.size}));
  }

  // Build the debrief from ordinary attempts and the original adjacent
  // action IDs. Neither the result text nor a duplicate grade is persisted.
  function review(host,{game,ref,mapRevision,sessionId,list,read,retry,study,skipped = 0}) {
    const store = root.WHRecord;
    const grouped = new Map();
    for (const a of records(game,ref)) {
      const r = a.replay;
      if (r.guide.sessionId !== sessionId || r.mapRevision !== mapRevision) continue;
      const n = r.guide.ordinal;
      if (!grouped.has(n)) grouped.set(n,[]);
      grouped.get(n).push(a);
    }
    const stops = [...grouped.values()].map(group => {
      const a = group[0], r = a.replay;
      // Old sessions inferred the side. New attempts with conflicting
      // perspectives cannot safely share a retry target.
      const sides = new Set(group.map(x => x.replay.side).filter(Boolean));
      const same = sides.size < 2 && group.every(x => x.replay.cutoffId === r.cutoffId && x.replay.eventId === r.eventId &&
        x.replay.guide.scenarioId === r.guide.scenarioId);
      const target = same ? list.findIndex((s,i) => i > 0 && s.eventId === r.eventId && list[i-1].eventId === r.cutoffId) : -1;
      return {a,r,target,group};
    }).sort((x,y) => x.r.guide.ordinal-y.r.guide.ordinal).slice(0,3);
    // Only a self-identified gap earns priority. No ranking by score,
    // agreement with the recorded player or an assistant's opinion.
    const gap = a => a.replay.revealed && a.dispute?.status !== "open" && a.lesson &&
      Object.hasOwn(root.WHReasoning.axes,a.gap) && root.WHReasoning.axes[a.gap][0];
    function assessment(a) {
      if (!a.replay.revealed) return "Unrevealed";
      if (a.dispute?.status === "open") return "Challenged · excluded";
      if (gap(a)) return "You marked "+gap(a).toLowerCase()+" for review";
      return a.ok === true ? "You kept this reasoning" : "Unrated";
    }
    function attempt(a) {
      const exposure = a.retry ? "Retry" : a.seen === "viewed" ? "Previously seen" : "First recorded attempt";
      return '<p class="src">'+exposure+(a.confidence == null ? "" : " · "+esc(a.confidence)+"% confidence")+
        ' · '+esc(assessment(a))+'</p><p><b>Your plan</b> · '+esc(a.choice)+'</p>'+
        (a.reason ? '<p>Purpose · '+esc(a.reason)+'</p>' : '')+
        (a.feasibility ? '<p>Timing and cost · '+esc(a.feasibility)+'</p>' : '')+
        (a.reply ? '<p>Expected reply · '+esc(a.reply)+'</p>' : '')+
        (a.fallback ? '<p>Fallback · '+esc(a.fallback)+'</p>' : '')+
        (a.lesson ? '<p>Saved cue · '+esc(a.lesson)+'</p>' : '');
    }
    const choices = [];
    const cards = stops.map(({a,r,target,group},i) => {
      const visible = target>0 && group.some(x => x.replay.revealed);
      const e = visible && list[target];
      const recorded = e && [e.unit,e.event,e.target].filter(Boolean).join(" · ");
      const updates = visible && root.WHGameDecision.observations(read(target-1),read(target),r);
      if (visible) for (const row of group)
        if (row.replay.revealed && row.dispute?.status !== "open") choices.push(row);
      const at = target > 0 && list[target-1];
      const when = at && [at.round ? "Round "+at.round : "",at.phase,
        at.round && ["A","B"].includes(at.turn) ? "Turn "+at.turn : "",
        r.side ? "Plan for "+r.side : ""].filter(Boolean).join(" · ");
      return '<section class="card"><h4>Pause '+r.guide.ordinal+' · '+esc(a.skill)+'</h4>'+
        (when ? '<p class="src">'+esc(when)+'</p>' : '')+
        '<details><summary>What was known</summary><p>'+esc(a.position)+'</p></details>'+
        attempt(a)+(group.length>1 ? '<details><summary>Later attempts · '+(group.length-1)+'</summary>'+
          group.slice(1).map(attempt).join("")+'</details>' : '')+
        (target<1 ? '<p>Restore the original replay and map to reopen this pause.</p>' :
          (visible ? '<p><b>Recorded next</b> · '+esc(recorded || "No action details.")+'</p>'+
            (updates.length ? '<p class="src">New observations · '+esc(updates.join(" "))+'</p>' : '')+
            '<p>Recorded result · '+esc(e.result || "No result reported for this action.")+'</p>' : "")+
          '<button class="lnk" type="button" data-guide-retry="'+i+'">Retry this pause</button>')+'</section>';
    });
    choices.sort((a,b) => Number(!!gap(b))-Number(!!gap(a)));
    // Prompts to act on the player's own assessment only. No tactical
    // diagnosis follows from an ungraded plan, the recorded roll or result.
    const checks = game === "aos" ? {
      scoring:"Before leaving a marker, check the battleplan window and name the replacement assigned to it.",
      feasibility:"Check the activation window. If a response costs resources, confirm they are still available.",
      counterplay:"Name the opponent’s reply if they take the next turn. Then check the other priority order.",
      fallback:"Name the screen or reserve that can take over if the opponent acts again before you."
    } : {
      scoring:"Before moving a holder, check the next scoring window and count the OC staying behind.",
      feasibility:"Measure the route and confirm eligibility, timing and available CP before committing.",
      counterplay:"Name one enemy reply and check its route against the screen after your move.",
      fallback:"Choose a replacement before committing the first unit. Check whether it can reach the marker in time."
    };
    const label = game === "40k" ? "40K" : "AoS";
    host.innerHTML = '<div data-guide-summary><h3 tabindex="-1">Your decision review</h3>'+
      (skipped ? '<p class="src">Skipped in this run · '+skipped+'. Skips are ungraded.</p>' : '')+
      (cards.length ? '<p>Review what you knew before each action. The outcome alone cannot grade your plan.</p>' :
        '<p>No saved decisions in this session. Study the recording or restore your coaching history.</p>')+
      cards.join("")+
      (choices.length ? '<label>Take one lesson to the table<select data-guide-choice>'+
        choices.map((a,j) => '<option value="'+j+'">Pause '+a.replay.guide.ordinal+' · '+esc(gap(a) || a.skill)+
          (a.retry ? " · retry" : "")+'</option>').join("")+'</select></label>'+
        '<p data-guide-takeaway hidden></p>'+
        '<label>Tabletop cue<input data-guide-cue maxlength="240"></label>'+
        '<button type="button" class="go sm" data-guide-pin>'+(store.pinnedLesson(game) ? "Replace next " : "Take to next ")+label+' game</button>'+
        '<p role="status" data-guide-status></p>' : '')+
      '<div class="coach-bar" data-guide-actions>'+
      (study ? '<button type="button" class="lnk" data-guide-study>Study this replay</button>' : '')+'</div></div>';
    const panel = host.firstElementChild;
    const current = () => panel.isConnected && !blocked();
    panel.querySelector("h3").focus({preventScroll:true});
    for (const button of panel.querySelectorAll("[data-guide-retry]"))
      button.onclick = () => current() && retry(stops[Number(button.dataset.guideRetry)]);
    if (study) panel.querySelector("[data-guide-study]").onclick = () => current() && study();
    if (!choices.length) return;
    const select = panel.querySelector("[data-guide-choice]");
    const takeaway = panel.querySelector("[data-guide-takeaway]");
    const cue = panel.querySelector("[data-guide-cue]");
    const pin = panel.querySelector("[data-guide-pin]");
    const status = panel.querySelector("[data-guide-status]");
    const chosen = () => choices[+select.value];
    select.onchange = () => {
      const a = chosen();
      takeaway.hidden = !gap(a);
      takeaway.textContent = takeaway.hidden ? "" : "At the table · "+checks[a.gap];
      cue.value = a.lesson || "";
      cue.readOnly = !!a.lesson;
      status.textContent = cue.readOnly ? "Use this saved cue." : "Name one check to make at your next game.";
    };
    select.onchange();
    pin.onclick = () => {
      if (!current() || pin.disabled) return;
      if (!cue.value.trim()) { cue.focus(); return; }
      const a = chosen();
      const live = records(game,ref).find(x => x.attemptId === a.attemptId);
      if (!live?.replay.revealed || live.dispute?.status === "open" || live.lesson !== a.lesson) {
        status.textContent = "This decision changed. Reopen the session to check the saved review.";
        return;
      }
      if (!a.lesson) store.replayLesson(a.attemptId,cue.value.trim(),"");
      if (!store.pinLesson(game,a.attemptId)) {
        status.textContent = "Could not pin this lesson. Check your coaching record.";
        return;
      }
      pin.disabled = select.disabled = cue.disabled = true;
      status.textContent = "Next "+label+" cue · "+store.savedLabel()+". Attach it in Today → Next game.";
      if (root.WHLearning?.openTable) {
        const button = host.ownerDocument.createElement("button");
        button.type = "button";
        button.className = "lnk";
        button.textContent = "Open Today · "+label;
        button.onclick = () => current() && root.WHLearning.openTable(game);
        panel.querySelector("[data-guide-actions]").prepend(button);
      }
    };
  }
  // M6 (2026-12-19): the first pause not yet answered (seen(pause) false), scanning past answered ones;
  // when every pause has been answered, the first one marked seen:true. Same spacing rules as next().
  function fresh(from,limit,previous,read,inspect,preferredSide,wantSkill,seen) {
    let fallback = null;
    for (let at = from, guard = 0; at < limit && guard < 500; guard++) {
      const p = next(at,limit,previous,read,inspect,preferredSide,wantSkill);
      if (!p) break;
      if (!seen || !seen(p)) return p;
      if (!fallback) fallback = {...p,seen:true};
      at = p.index + 1;
    }
    return fallback;
  }
  // Answered guided pauses for a replay: a predicate over (eventId, scenarioId) from the coaching record.
  function answeredIn(game,ref) {
    const done = (root.WHRecord?.attempts?.(game) || []).filter(a => a.replay?.guide &&
      a.replay.gameId === ref?.gameId && a.replay.sourceHash === ref?.sourceHash);
    return (eventId,scenarioId) => done.some(a => a.replay.eventId === eventId && a.replay.guide.scenarioId === scenarioId);
  }
  const api = {suggest,next,fresh,answeredIn,sessions,newSession,review};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameGuide = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
