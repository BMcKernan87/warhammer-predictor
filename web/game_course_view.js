/* Army practice stays available without a rules catalog or saved roster.
 * A board opens on request. Do not write grades for browsing or skipping. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g,c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const ui = () => root.WHGameCourse;
  const store = () => root.WHRecord;
  const button = (key,text,value="",primary=false) =>
    `<button type="button" class="${primary ? "go sm" : "lnk"}" data-course-${key}="${esc(value)}">${esc(text)}</button>`;
  const find = (el,key) => el.querySelector("[data-course-"+key+"]");
  let serial = 0;

  function prompt(suggestion) {
    const {q,retry,reason} = suggestion;
    return `<p class="src">${esc(q.faction)} · ${esc(q.skill)} · ${esc(reason)}</p>`+
      button("transfer",retry ? "No new board · retry" : "Try a different board",q.id);
  }

  // Small checks use the facts of this authored exercise only. No saved
  // profiles, historical positions or later answers feed these calculations.
  function checkFor(q) {
    const choose = (title,labels,read) => ({title,labels,read});
    const compare = (title,...effects) => choose(title,q.choices,i => effects[i]);
    const travel = (budget,labels,distances) => choose("Test a route",labels,i => {
      const d = distances[i];
      return d+"″ against "+budget+"″ · "+(d > budget ? (d-budget)+"″ too far." : (budget-d)+"″ left.");
    });
    const split = (west,east,add,oppWest,oppEast) =>
      choose("Assign the unit’s Control",["West","East"],i => {
        const w = west+(i ? 0 : add), e = east+(i ? add : 0);
        const result = (a,b) => a+" vs "+b+(a>b ? " · ahead" : a<b ? " · behind" : " · tied");
        return "West "+result(w,oppWest)+". East "+result(e,oppEast)+".";
      });
    switch (q.id) {
      case "field-necrons-anchor":
      case "field-necrons-relief":
        return choose("Count both markers",q.choices,i => {
          const home = i || q.id === "field-necrons-relief" ? 2 : 0;
          const east = i ? 0 : 1;
          const total = home+east;
          return "Home "+home+" + East "+east+" = "+total+(total === 1 ? " point." : " points.");
        });
      case "field-necrons-margin":
        return choose("Extra bases at Centre",["None","One","Two"],n => {
          const total = 4+2*n;
          return "4 + "+n+" × 2 = "+total+" OC against 5. "+(total>5 ? "You take Centre." : "Centre stays out of reach.");
        });
      case "field-necrons-reply":
        return compare("What can still protect Centre?",
          "The Wraiths are away from Centre. East pays nothing this round.",
          "The Wraiths cover the approach to the Warriors.",
          "The West lane stays open. The Wraiths can replace the Warriors.");
      case "field-orks-stage":
      case "field-orks-clear":
        return choose("Price the opposing reply",q.choices,i => {
          const gain = i ? 2 : 0, cost = i && q.id === "field-orks-stage" ? 3 : 0;
          const total = gain-cost;
          return "Deny "+gain+" − lose "+cost+" = "+total+(Math.abs(total) === 1 ? " net point." : " net points.");
        });
      case "field-orks-route":
        return travel(6,["Detour · 3″ + 4″","Rally point · 5″"],[3+4,5]);
      case "field-orks-replacement":
        return compare("Who moves to the lane?",
          "The Gretchin leave Home empty. No other marker pays this round.",
          "The Trukk covers the lane. The Gretchin remain at Home for the check.");
      case "field-orruks-priority":
      case "field-orruks-first":
        return compare("Follow the declared turn order",q.id === "field-orruks-first" ?
          "Orruks act before the reply. The push keeps its 2-point opportunity." :
          "The opponent acts first. The 2-point opportunity drops to 0.",
          "Shelter preserves the 1-point opportunity through either opening.");
      case "field-orruks-activation":
        return compare("Play through the next activation",
          "Brutes secure one lane. The reply removes the Ardboyz before their activation.",
          "Ardboyz secure one lane before the reply. Brutes still secure the other.");
      case "field-orruks-control":
        return split(5,2,3,3,4);
      case "field-soulblight-screen":
      case "field-soulblight-returned":
        return compare("Check the Gate before counting the flank",
          "The Wolves cover the Gate. No flank point.",
          q.id === "field-soulblight-returned" ?
            "A legal return and placement at the Gate are confirmed. The Wolves can add 1 on the flank." :
            "Return timing and placement are unconfirmed. The flank point alone cannot guarantee coverage.");
      case "field-soulblight-cavalry":
        return compare("Check access after the reply",
          "Centre keeps a covered route available.",
          "The opponent can close West behind the Knights. Crossing now scores nothing.",
          "The rear keeps a route open to next turn’s objective.");
      case "field-soulblight-allocation":
        return choose("Recount the Gate",["Before losses","After both losses"],i =>
          (2-2*i)+" outside. In range, 3 × 2 = 6 Control against 5.");
      case "field-necrons-transfer-ring":
        return choose("Wraiths assigned to West",["0","1","2","3"],n => {
          const w = 4+2*n, e = 3+2*(3-n);
          return "West "+w+" vs 7. East "+e+" vs 4. Win "+(Number(w>7)+Number(e>4))+" of 2 comparisons.";
        });
      case "field-necrons-transfer-retreat":
        return travel(4,q.choices,[3,5]);
      case "field-orks-transfer-clock":
        return compare("Count the checks that pay",
          "Right loses the Boyz before either check. 0 + 0 = 0 points.",
          "Left pays 1 now. The Boyz cannot cross for the later checks.");
      case "field-orks-transfer-corridor":
        return travel(5,["Protect North","Protect South"],[4,6]);
      case "field-orruks-transfer-junction":
        return compare("Check the second route",
          "Ardboyz end on the crossing. The Gore-gruntas cannot pass.",
          "Gore-gruntas pass through. The empty crossing is still available to the Ardboyz.");
      case "field-orruks-transfer-narrow":
        return choose("Count only the front models",["Before the change","After the change"],i =>
          (4-i)+" × 2 = "+(8-2*i)+" Control against 6. "+(i ? "A tie needs a separate ownership check." : "You lead by 2."));
      case "field-soulblight-transfer-brink":
        return split(1,3,4,5,6);
      case "field-soulblight-transfer-gap":
        return choose("Test the enemy’s distance roll",["West · 7+","East · 9+"],i => {
          const need = i ? 9 : 7;
          let ways = 0;
          for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) if (a+b>=need) ways++;
          return ways+" of 36 dice pairs reach "+need+"+. Check paths and eligibility separately.";
        });
      case "field-necrons-transfer-timing":
        return choose("Test the arrival time",["Move now","Move next turn"],i => i ?
          "The next Command check comes before Movement. The Immortals arrive too late." :
          "Immortals reach the Bridge before the next Command check. Home is already covered.");
      case "field-necrons-transfer-roles":
        return compare("Check all three jobs",
          "Immortals hold Home. Warriors block Gate. Wraiths keep Centre.",
          "Moving the Wraiths leaves Centre empty.",
          "The Warriors reach Gate, but nobody holds Home.");
      case "field-orks-transfer-timing":
        return choose("Test the earlier spend",["Spend 0 CP","Spend 1 CP"],i =>
          "2 − "+i+" = "+(2-i)+" CP left. "+(i ? "The response is 1 CP short." : "The response costs all 2 CP."));
      case "field-orks-transfer-roles":
        return choose("Test the replacement after losing the Boyz",["Stage west","Stage east"],i => i ?
          "The reserve cannot cross from East in time. West has no replacement." :
          "Meganobz can replace the screen at West. Gretchin keep East.");
      case "field-orruks-transfer-timing":
        return choose("Test the Bridge window",["Reposition now","Move next turn"],i => i ?
          "The opponent tests the Bridge before your next turn. The move is too late." :
          "The Ardboyz reach the Bridge before the opponent opens next round.");
      case "field-orruks-transfer-roles":
        return choose("Who takes Far?",["Ardboyz","Gore-gruntas"],i => {
          const far = i ? 8 : 4, near = i ? 4 : 8;
          return "Near leaves "+(near-3)+"″. Far "+(far>=7 ? "leaves "+(far-7)+"″." : "is "+(7-far)+"″ too far.");
        });
      case "field-soulblight-transfer-timing":
        return compare("Review the first Gate test",
          "The supplied return comes after the test. The Wolves cannot cover it.",
          "The Knights cover the test before the Wolves can return.",
          "The Knights cannot get back in time. The Wolves are still absent.");
      case "field-soulblight-transfer-roles":
        return compare("Which lanes remain in reach?",
          "West only. The Knights cannot answer a move on East.",
          "East only. The Knights cannot answer a move on West.",
          "Either lane. Commit to one after the opponent chooses.");
    }
  }

  function inspect(host,q,key) {
    const check = checkFor(q);
    if (!check) return;
    host.innerHTML = `<fieldset><legend>${esc(check.title)}</legend>${check.labels.map((label,i) =>
      `<label><input type="radio" name="${key}-test" data-course-test value="${i}"> ${esc(label)}</label>`
    ).join("")}</fieldset><p data-course-effect role="status"></p>`;
    host.onchange = () => {
      const pick = host.querySelector("[data-course-test]:checked");
      if (pick) find(host,"effect").textContent = check.read(+pick.value);
    };
  }

  function replayLink(host,q) {
    const open = root.courseReplay?.(q.game,q.faction,q.skill);
    if (typeof open !== "function") {
      // Say why there is no handoff instead of opening a pause for another skill.
      if (typeof root.courseReplay === "function")
        host.innerHTML = '<p class="src" data-course-noreplay>No replay position for '+esc(q.skill)+' with '+esc(q.faction)+' yet. Import a replay with this army to practise it on a recorded board.</p>';
      return;
    }
    const question = q.skill === "Priority" ? "Who can act next, and which activation could you lose?" :
      q.skill === "Timing" ? "Which decision has to happen before the next check?" :
      q.skill === "Roles" ? "Who could take over if the current holder leaves?" :
      q.skill === "Scoring" ? "Who can contribute "+(q.game === "40k" ? "OC" : "Control")+" at the next check?" :
      "Which reply could break the plan, and who can take over?";
    host.innerHTML = '<p class="src">'+(open.seen ? 'Previously seen position with '+esc(q.faction)+'. No unseen '+esc(q.skill)+' position is available yet. ' :
      'Try a fresh position with '+esc(q.faction)+'. ')+esc(question)+'</p>'+
      button("replay","Open guided replay");
    const start = find(host,"replay");
    start.onclick = () => {
      if (!host.isConnected || host.hidden || !host.contains(start)) return;
      if (!open()) host.textContent = "Replay unavailable. Check the original replay and map in Games.";
    };
  }

  function play(host,q,finish,inToday=false) {
    const S = store(), C = ui(), scenario = root.WHScenarioContract, key = "pack-"+(++serial);
    const opening = C.open(S,q), saved = C.active(S,q);
    const army = C.deck(q.army).filter(x => !x.transfer);
    const slot = army.findIndex(x => x.id === q.id);
    const steps = army.map((x,i) => button("start",i === 3 ? "4 · Changed fact" : (i+1)+" · "+x.skill,i)).join("");
    host.innerHTML = `<div class="course-panel">
      <p class="src">${esc(q.faction)} · ${q.game === "40k" ? "40K" : "AoS"} · ${q.transfer ? "Follow-up" : (slot+1)+" of 4"}
        · ${opening ? "New position" : "Previously seen"}</p>
      ${!inToday ? '<div class="course-steps">'+steps+'</div>' : ""}
      <h3 tabindex="-1">${esc(q.title)}</h3>
      <p class="src">Synthetic exercise · schematic only · ${saved?.unitId ?
        esc(q.unit)+" matched in saved army v"+saved.v : "practice roles"}</p>
      <div class="course-board">${q.lanes.map(l => {
        const [zone,state] = l.split(" · ");
        return `<div><b>${esc(zone)}</b><span>${esc(state)}</span></div>`;
      }).join("")}</div>
      <p>${esc(q.scene)}</p>
      <fieldset><legend>${esc(q.question)}</legend>${q.choices.map((choice,i) =>
        `<label><input type="radio" name="${key}" data-course-pick value="${i}"> ${esc(choice)}</label>`).join("")}</fieldset>
      <div class="tools"><button type="button" class="go sm" data-course-commit disabled>Commit and reveal</button>
        ${button("leave",inToday ? "Back to Today" : "Back to armies")}</div>
      <div data-course-feedback aria-live="polite"></div></div>`;
    host.querySelector("h3").focus({preventScroll:true});
    host.scrollIntoView?.({block:"nearest"});
    for (const b of host.querySelectorAll("[data-course-start]")) {
      const i = +b.dataset.courseStart;
      b.setAttribute("aria-pressed",String(i === slot));
      b.onclick = () => { if (i !== slot) play(host,army[i],finish); };
    }
    find(host,"leave").onclick = finish;
    const commit = find(host,"commit"), status = find(host,"feedback");
    const selected = () => host.querySelector("[data-course-pick]:checked");
    host.querySelector("fieldset").onchange = () => { commit.disabled = !selected(); };
    commit.onclick = () => {
      if (!selected() || commit.disabled || !host.contains(commit)) return;
      commit.disabled = true;
      const a = C.commit(S,q,+selected().value,opening);
      if (!a) {
        status.textContent = "The coaching record changed. Reopen the exercise before committing.";
        return;
      }
      host.querySelector("fieldset").disabled = true;
      commit.hidden = true;
      const theme = root.WHArmyBook?.THEMES?.[q.faction.toLowerCase()]?.[0];
      const next = C.suggest(S,q.game,q.army);
      const accepted = scenario.accepted(q).map(i => q.choices[i]).join(" or ");
      const current = C.active(S,q);
      const note = saved?.unitId && saved.unitId === current?.unitId && saved.v === current?.v && current.note;
      status.innerHTML = `<div data-course-result tabindex="-1">
        <p><b>${a.ok ? "Fits this exercise." : "Recheck the plan."}</b> ${esc(accepted)}.</p>
        <p>${esc(q.why)}</p>
        <p class="src">${esc(scenario.GRADES[q.grade])} · ${esc(q.source)}</p>
        <details><summary>Check the reasoning</summary><p>${esc(q.check)}</p><div data-course-check></div>
        ${theme ? '<p>Army book · '+esc(theme)+'</p>' : ""}</details>
        ${note ? '<details><summary>My note · '+esc(q.unit)+'</summary><p>'+esc(note)+'</p></details>' : ""}
        <p><b>Fallback</b> · ${esc(q.fallback)}</p>
        <p><b>At the table</b> · ${esc(q.cue)}</p>
        <p class="src">${a.seen === "new" ? "First position" : a.retry ? "Retry" : "Familiar board"} · ${esc(S.savedLabel())}</p>
        <div data-course-actions class="tools">${button("pin",S.pinnedLesson(q.game) ? "Replace next-game cue" : "Take to next game")}
          ${!inToday && slot >= 0 && slot < 3 ? button("next","Next decision") : ""}</div>
        <p data-course-status role="status"></p>
        <div data-course-challenge></div>
        ${next && !inToday ? '<div data-course-practise>'+prompt(next)+'</div>' : ""}
        ${inToday ? "" : '<div data-course-replay-link></div>'}
      </div>`;
      inspect(find(host,"check"),q,key);
      const replay = find(host,"replay-link");
      if (replay) replayLink(replay,q);
      find(host,"result").focus();
      const pin = find(host,"pin"), message = find(host,"status");
      pin.onclick = () => {
        if (!S.pinLesson(q.game,a.attemptId)) {
          message.textContent = "Could not pin the cue. Check your active army and coaching record.";
          return;
        }
        pin.disabled = true;
        message.textContent = "Cue pinned. "+S.savedLabel()+".";
        for (const form of host.ownerDocument.querySelectorAll("[data-today-game]"))
          form.refreshCourseCue?.(q.game);
        if (inToday) { finish(true); return; }
        if (root.WHLearning?.openTable) {
          pin.insertAdjacentHTML("afterend",button("today","Open Today"));
          find(host,"today").onclick = () => {
            const home = host.closest("[data-course-home]");
            if (home) home.open = false;
            (root.WHLearning.openCourseTable || root.WHLearning.openTable)(q.game);
          };
        }
      };
      if (find(host,"next")) find(host,"next").onclick = () => play(host,army[slot+1],finish);
      if (find(host,"transfer")) find(host,"transfer").onclick = () => play(host,next.q,finish);
      const challenge = find(host,"challenge");
      function renderChallenge(disputed) {
        challenge.innerHTML = disputed ? '<p>Challenge open. Excluded from progress and recommendations.</p>'+button("withdraw","Withdraw challenge") :
          '<details><summary>Challenge this feedback</summary><label>Reason<select data-course-reason>'+
          scenario.DISPUTE_REASONS.map(([value,label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join("")+
          '</select></label>'+button("dispute","Save challenge")+'</details>';
        if (disputed) find(host,"withdraw").onclick = () => {
          if (S.withdraw(a.attemptId)) renderChallenge(false);
        };
        else find(host,"dispute").onclick = () => {
          if (S.dispute(a.attemptId,{reason:find(host,"reason").value})) renderChallenge(true);
        };
        pin.disabled = disputed || S.pinnedLesson(q.game)?.attemptId === a.attemptId;
        const practice = find(host,"practise");
        if (practice) practice.hidden = disputed;
        if (replay) replay.hidden = disputed;
      }
      renderChallenge(false);
    };
  }

  function mount(host,game=null) {
    if (!host || !ui() || !store() || !root.WHScenarioContract) return;
    if (find(host,"home")?.dataset.courseHome === (game || "all")) return;
    const C = ui(), S = store();
    const options = Object.keys(C.armies).filter(k => !game || C.armies[k].game === game);
    host.innerHTML = `<details data-course-home="${game || "all"}" class="card"><summary>Army practice · four decisions per army</summary><div class="pip-army-practice"></div></details>`;
    const area = host.querySelector(".pip-army-practice");
    function menu() {
      const match = k => C.identify(C.armies[k].game,S.active(C.armies[k].game)?.faction) === k;
      area.innerHTML = '<p class="src">Choose an army to start. Each board uses stated practice facts. Your own matching notes appear after you commit.</p>'+
        '<div class="course-armies">'+options.map(k => button("army",C.armies[k].faction+(match(k) ? " · active" : ""),k)).join("")+'</div>';
      for (const b of area.querySelectorAll("[data-course-army]"))
        b.onclick = () => play(area,C.deck(b.dataset.courseArmy)[0],menu);
      for (const system of game ? [game] : ["40k","aos"]) {
        const offer = C.suggest(S,system);
        if (!offer) continue;
        const next = host.ownerDocument.createElement("div");
        next.innerHTML = prompt(offer);
        find(next,"transfer").onclick = () => play(area,offer.q,menu);
        area.append(next);
      }
    }
    menu();
    const box = find(host,"home");
    box.ontoggle = () => { if (!box.open) area.replaceChildren(); else if (!area.querySelector(".course-panel")) menu(); };
  }

  function followUp(el,game) {
    const C = ui(), S = store();
    if (!C || !S || !root.WHScenarioContract) return;
    const panel = el.querySelector(".pip-today");
    if (!panel) return;
    const area = el.ownerDocument.createElement("div");
    area.className = "pip-army-practice";
    panel.before(area);
    function close(pinned) {
      if (!panel.parentNode) area.after(panel);
      C.refreshProgress?.(panel,S,game);
      if (pinned === true) panel.querySelector("[data-today-game]")?.refreshCourseCue?.(game);
      const offer = C.suggest(S,game);
      area.innerHTML = offer ? '<div class="pip-card">'+prompt(offer)+'</div>' : "";
      if (offer) find(area,"transfer").onclick = () => open(offer.q);
    }
    function open(q) {
      if (!q) return "This exercise is missing from this edition.";
      // Preserve unsaved game fields off the page without exposing the old
      // lesson or the player's postgame notes on the new question.
      panel.remove();
      play(area,q,close,true);
      return "";
    }
    close();
    return attempt => open(C.source(attempt));
  }
  root.WHGameCourseView = {mount,followUp};
})(typeof globalThis !== "undefined" ? globalThis : this);
