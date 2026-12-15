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

  function play(host,q,finish,inToday=false) {
    const S = store(), C = ui(), scenario = root.WHScenario, key = "pack-"+(++serial);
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
        <details><summary>Check the reasoning</summary><p>${esc(q.check)}</p>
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
      </div>`;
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
      }
      renderChallenge(false);
    };
  }

  function mount(host,game=null) {
    if (!host || !ui() || !store() || !root.WHScenario) return;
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
    if (!C || !S || !root.WHScenario) return;
    const panel = el.querySelector(".pip-today");
    if (!panel) return;
    const area = el.ownerDocument.createElement("div");
    area.className = "pip-army-practice";
    panel.before(area);
    function close(pinned) {
      if (!panel.parentNode) area.after(panel);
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
