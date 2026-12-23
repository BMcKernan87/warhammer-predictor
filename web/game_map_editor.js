/* Optional amendments to the revealed map. The stepper owns revision pinning,
 * persistence and undo. No annotation edits the extracted record in place. */
(function (root) {
  "use strict";
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
  const mounted = new WeakMap();
  const regions = {"a-deployment":"A deployment", left:"Left", centre:"Centre", right:"Right", "b-deployment":"B deployment"};
  const option = (key, label) => `<option value="${esc(key)}">${esc(label)}</option>`;
  const choices = obj => Object.entries(obj).map(([k,v]) => option(k,v)).join("");
  const dimension = n => Number.isFinite(n) && n >= 8 && n <= 240;
  const point = (v,f) => f.mode === "measured" && Array.isArray(v) && v.length === 2 &&
    v.every(Number.isFinite) && v[0] >= 0 && v[0] <= f.width && v[1] >= 0 && v[1] <= f.height;

  // Use the record system, never the current app tab. The two catalogues
  // have different orientations. Never infer a deployment or a controller.
  function layouts(game) {
    if (game === "aos" && typeof DEPLOYAOS !== "undefined") return {cards: DEPLOYAOS, size: BOARD_AOS};
    if (game === "40k" && typeof DEPLOY40K !== "undefined") return {cards: DEPLOY40K, size: BOARD};
    return {cards:{}};
  }
  function context(board) {
    if (!board || Object.keys(board).some(k => !["game","width","height","orientation","evidence","template"].includes(k)) ||
        !["40k","aos"].includes(board.game) || board.orientation !== "upper-left" ||
        !dimension(board.width) || !dimension(board.height) || typeof board.evidence !== "string" ||
        !board.evidence.trim() || board.evidence.length > 400) return null;
    const {width, height, evidence, template} = board;
    if (template == null) return {width, height, evidence};
    const {cards, size} = layouts(board.game);
    if (typeof template !== "string" || !Object.hasOwn(cards, template) || width !== size.W || height !== size.H) return null;
    const note = ("Template assumption · " + template + " · " + evidence).slice(0,400);
    return {width, height, evidence: note, objectives: cards[template].obj.map(([name,x,y],i) => ({
      id:"tpl-" + (i + 1), name:"Template · " + name, pos:[x,y], evidence:note, owner:"unknown", template:true
    }))};
  }

  function boardControls(host, frame, edits, save) {
    const game = frame.system, {cards, size} = layouts(game);
    if (edits.board) {
      host.innerHTML = `<p class="src">Board context · ${esc(edits.board.template ? "Template assumption · " + edits.board.template : edits.board.evidence)} · upper-left origin</p>`;
      return;
    }
    if (frame.mode === "measured" || !["40k","aos"].includes(game)) return;
    if (frame.stepIndex !== 0) { host.innerHTML = '<p class="src">To supply board dimensions, go to Start.</p>'; return; }
    const templates = frame.objectives.length ? [] : Object.keys(cards);
    host.innerHTML = `<details><summary>Supply board context · ${game === "aos" ? "Age of Sigmar" : "40K"}</summary>
      <p class="src">Applies from deployment. Use only information available then. A template supplies assumed objective positions only. No unit positions or control are inferred.</p>
      <label>Layout<select data-map-layout>${option("", "My board dimensions")}${templates.map(t => option(t,t)).join("")}</select></label>
      <div class="row2"><label>Width (inches)<input type="number" min="8" max="240" step="any" data-map-width></label>
      <label>Height (inches)<input type="number" min="8" max="240" step="any" data-map-height></label></div>
      <label>Board source<input data-map-source maxlength="320" placeholder="Setup notes or timestamp"></label>
      <label class="pip-out"><input type="checkbox" data-map-orientation>I checked the setup. The origin is upper left, X runs right and Y runs down.</label>
      <button type="button" class="go sm" data-map-board>Apply board</button>
      <p role="status"></p></details>`;
    const q = key => host.querySelector("[data-map-" + key + "]");
    q("layout").onchange = () => {
      const preset = !!q("layout").value;
      q("width").value = preset ? size.W : "";
      q("height").value = preset ? size.H : "";
      q("width").disabled = q("height").disabled = preset;
      q("orientation").checked = false;
    };
    q("width").oninput = q("height").oninput = () => { q("orientation").checked = false; };
    q("board").onclick = () => {
      const board = {game, width:q("width").valueAsNumber, height:q("height").valueAsNumber,
        orientation:"upper-left", evidence:q("source").value.trim()};
      if (q("layout").value) board.template = q("layout").value;
      if (!q("orientation").checked || !context(board)) {
        host.querySelector("[role=status]").textContent = "Enter both dimensions (8–240 inches), cite the setup and confirm the orientation.";
        return;
      }
      save({...edits, board});
    };
  }

  // Only this action can suggest a change. In particular a duplicate name
  // cannot select a squad on the user's behalf.
  function review(frame, step, edits) {
    const action = frame.action, m = step.spatial || {}, rows = [];
    if (!action) return rows;
    const normal = s => s.toLowerCase().replace(/^\d+\s*x?\s+/i,"").replace(/[^a-z0-9]+/g," ").trim();
    const actor = frame.units.find(u => u.id === action.actorId);
    const target = frame.units.find(u => u.id === action.targetId);
    const marker = frame.objectives.find(o => !o.template && o.id === action.objectiveId);
    function add(kind, item, name, side, value, quote) {
      const pool = kind === "control" ? frame.objectives.filter(o => !o.template) : frame.units;
      const candidates = item ? [item] : pool.filter(u => name && (!side || u.side === side) && normal(u.name) === normal(name));
      if (!candidates.length || edits.some(o => o.kind === kind && candidates.some(u => u.id === o.subjectId))) return;
      const reason = item ? "The record lacks evidence for this change." : "Choose the matching marker below. Its identity is unclear.";
      const proof = quote ?? m.evidence;
      const excerpt = (typeof proof === "string" && proof.trim() || step.event || "").slice(0,320);
      rows.push({kind,item,name:item?.name || name,candidates,value,reason,excerpt});
    }
    if (action.kind === "move" && !actor?.pos && !actor?.region && (!actor || actor.status === "active")) {
      const proposed = point(m.to,frame) ? m.to : typeof m.region === "string" && Object.hasOwn(regions,m.region) ? m.region : root.WHGameMap?.legacyRegion(step);
      add("position", actor, step.unit, step.side, proposed, m.positionEvidence);
    }
    const status = v => ["reserve","active","destroyed"].includes(v);
    if (status(m.status) && actor?.statusObservation?.occurredAtEventId !== step.eventId)
      add("status", actor, step.unit, step.side, m.status, m.statusEvidence);
    if (status(m.targetStatus) && target?.statusObservation?.occurredAtEventId !== step.eventId)
      add("status", target, step.target, null, m.targetStatus, m.targetStatusEvidence);
    if (["A","B","neutral"].includes(m.owner) && marker?.controlObservation?.occurredAtEventId !== step.eventId)
      add("control", marker, step.objective, null, m.owner, m.controlEvidence);
    return rows;
  }

  function mount(host, {mapHost, frame, focus, step, edits, save, undo, redo, canUndo, canRedo, frameReview, stop, history = []}) {
    mounted.get(host)?.();
    const here = edits.observations.filter(o => o.occurredAtEventId === step.eventId && o.availableAtEventId === step.eventId);
    // A step can also report something that happened earlier (#121). Those edits belong to this step's knowledge
    // and to the earlier step's history, so they stay hidden until here.
    const told = edits.observations.filter(o => o.availableAtEventId === step.eventId);
    const past = history.length > 1 && history.at(-1)?.eventId === step.eventId ? history.slice(0,-1) : [];
    const stepName = (e,i) => [`Step ${i+1}`, e.round ? "R" + e.round : "", e.phase, e.unit, e.ts].filter(Boolean).join(" · ").slice(0,90);
    const pending = review(frame,step,here), measured = frame.mode === "measured";
    const unit = id => frame.units.find(u => u.id === id);
    const subjects = [...frame.units, ...frame.objectives];
    const labels = [...frame.units.map((u,i) => `${i+1} · ${u.name} · ${u.side}`),
      ...frame.objectives.map((o,i) => `O${i+1} · ${o.name}`)];
    const old = host.querySelector("[data-map-editor]");
    const open = old?.open && old.dataset.mapEditor === step.eventId;
    host.innerHTML = `<details class="pip-card" data-map-editor="${esc(step.eventId)}" ${open ? "open" : ""}>
      <summary>Place or correct at this step${pending.length ? " · Review " + pending.length : ""}</summary>
      <div data-map-review></div>
      <div data-map-frames></div>
      <div ${subjects.length ? "" : "hidden"}>
        <label>Unit or objective<select data-map-subject>${option("", "Choose a marker")}${labels.map((name,i) => option(i,name)).join("")}</select></label>
        <div data-map-fields hidden>
          <label>Change<select data-map-kind></select></label>
          <div data-map-point hidden><div class="row2">
            <label>X from left (inches)<input data-map-x type="number" step="any" min="0" max="${frame.width}"></label>
            <label>Y from top (inches)<input data-map-y type="number" step="any" min="0" max="${frame.height}"></label></div>
            <button type="button" class="lnk" data-map-tap>Pick a point on the map</button>
          </div>
          <label ${past.length ? "" : "hidden"}>When it happened<select data-map-when>${option("","At this step")}${past.map((e,i) => option(e.eventId,stepName(e,i))).reverse().join("")}</select></label>
          <p class="src" data-map-when-note hidden></p>
          <label data-map-options><span></span><select data-map-value></select></label>
          <label>Basis<select data-map-basis>${option("user-estimate","My estimate")}${option("user-observation","I observed this in the source")}</select></label>
          <label>Evidence at this step<input data-map-evidence maxlength="400" placeholder="Quote, timestamp or basis for estimate"></label>
          <p class="src">Use only what was known here. Omit names and later results. A location change leaves status unchanged.</p>
          <button type="button" class="go sm" data-map-apply>Save correction</button>
          <button type="button" class="lnk" data-map-remove hidden>Remove this correction</button>
        </div>
      </div>
      <p role="status" data-map-message></p>
      <div data-map-context></div>
      <div class="coach-bar"><button type="button" class="lnk" data-map-undo ${canUndo ? "" : "disabled"}>Undo map edit</button>
      <button type="button" class="lnk" data-map-redo ${canRedo ? "" : "disabled"}>Redo map edit</button></div>
    </details>`;
    const q = key => host.querySelector("[data-map-" + key + "]");
    const warn = msg => { q("message").textContent = msg; };
    q("undo").onclick = () => undo();
    q("redo").onclick = () => redo();
    boardControls(q("context"),frame,edits,save);

    const picker = q("subject"), kind = q("kind"), select = q("value");
    const subject = () => picker.value === "" ? null : subjects[Number(picker.value)];
    const objective = () => Number(picker.value) >= frame.units.length;
    const observationKind = () => ["status","control"].includes(kind.value) ? kind.value : objective() ? "objective-position" : "position";
    const when = () => q("when").value || step.eventId;
    const isCurrent = o => o.occurredAtEventId === when() && o.availableAtEventId === step.eventId && o.subjectId === subject()?.id && o.kind === observationKind();
    const current = () => told.findLast(isCurrent);
    const withoutCurrent = () => edits.observations.filter(o => !isCurrent(o));
    function changeKind() {
      const type = kind.value, item = subject(), amendment = current();
      q("point").hidden = type !== "point";
      q("options").hidden = ["point","unknown"].includes(type);
      q("options").querySelector("span").textContent = {status:"New status",control:"Control",region:"Region"}[type] || "";
      select.innerHTML = option("", "Choose") + choices(type === "status" ?
        {active:"Active", reserve:"Reserve", destroyed:"Destroyed", unknown:"Unknown"} :
        type === "control" ? {A:frame.names.A, B:frame.names.B, neutral:"Neutral", unknown:"Unknown"} : regions);
      const earlier = when() !== step.eventId;
      q("when-note").hidden = !earlier;
      q("when-note").textContent = earlier ? "Saved as history: it shows from this step on, and a later known position stays as it is." : "";
      // The current place says nothing about where it was then.
      if (earlier) {
        if (type === "point") {
          q("x").value = Array.isArray(amendment?.value) ? amendment.value[0] : "";
          q("y").value = Array.isArray(amendment?.value) ? amendment.value[1] : "";
        } else if (type !== "unknown") select.value = amendment?.value || "";
      } else if (type === "point") {
        q("x").value = item.pos?.[0] ?? "";
        q("y").value = item.pos?.[1] ?? "";
      } else if (type === "region") select.value = item.region || "";
      q("basis").value = amendment?.provenance || "user-estimate";
      q("evidence").value = amendment?.evidence || "";
      q("remove").hidden = !amendment;
      q("remove").textContent = "Remove my " + (["status","control"].includes(type) ? type : "location") + " correction";
      warn("");
    }
    function choose(item) {
      picker.value = item ? String(subjects.indexOf(item)) : "";
      q("fields").hidden = !item;
      q("when").value = "";
      if (!item) return;
      const off = !objective() && item.status && item.status !== "active";
      kind.innerHTML = (measured ? option("point","Point on board") : "") + option("region","Region") +
        option("unknown","Mark location unknown") + (objective() ? option("control","Objective control") : option("status","Unit status"));
      if (off) kind.value = "status";
      else if (item.region && !item.pos) kind.value = "region";
      changeKind();
    }
    picker.onchange = () => choose(subject());
    kind.onchange = changeKind;
    q("when").onchange = () => {
      if (when() !== step.eventId && kind.value === "status" && !objective()) kind.value = measured ? "point" : "region";
      changeKind();
    };
    choose(unit(focus || frame.action?.actorId));

    q("apply").onclick = () => {
      const item = subject(), type = kind.value;
      if (!item) return;
      const earlier = when() !== step.eventId;
      if (!earlier && type !== "status" && type !== "unknown" && item.status && item.status !== "active")
        return warn("Change this unit’s status to active before placing it.");
      const value = type === "point" ? [q("x").valueAsNumber,q("y").valueAsNumber] : type === "unknown" ? null : select.value;
      if (type === "point" && !point(value, frame)) return warn("Enter both coordinates inside the board.");
      if (value === "") return warn("Choose a value first.");
      const evidence = q("evidence").value.trim();
      if (!evidence) return warn("Add the source or basis for this correction.");
      const row = {subjectId:item.id, kind:observationKind(), value, evidence, provenance:q("basis").value,
        precision: ["point","region"].includes(type) ? type : "unknown",
        ...(earlier ? {occurredAtEventId:when(),availableAtEventId:step.eventId} : {})};
      save({...edits, observations:[...withoutCurrent(), row]});
    };
    q("remove").onclick = () => { if (current()) save({...edits, observations:withoutCurrent()}); };

    // Convert against the board rectangle, never the SVG viewport or a badge.
    // A tap only fills the form. Editing stays possible before saving.
    const svg = mapHost.querySelector(".pip-gmap-svg");
    let picking = false, contact = null;
    // Mobile browsers can snap synthetic click coordinates to a nearby
    // interactive badge. Keep the physical touch, then wait for click so a
    // scroll gesture never commits a point.
    const remember = e => { contact = e.pointerType === "touch" ? [e.clientX,e.clientY] : null; };
    const cancel = () => { contact = null; };
    function stopPicking() {
      picking = false;
      if (host.contains(picker)) q("tap").textContent = "Pick a point on the map";
      cancel();
      if (svg) {
        svg.style.cursor = "";
        svg.removeEventListener("pointerdown", remember, true);
        svg.removeEventListener("pointercancel", cancel, true);
        svg.removeEventListener("click", tap, true);
      }
    }
    function tap(e) {
      if (!picking || !host.contains(picker) || !q("editor").open || kind.value !== "point") return stopPicking();
      e.preventDefault(); e.stopPropagation();
      const rect = svg.querySelector(".pip-gmap-board")?.getBoundingClientRect();
      if (!rect?.width || !rect.height) return;
      const [left,top] = contact || [e.clientX,e.clientY];
      cancel();
      const x = frame.width * (left - rect.left) / rect.width;
      const y = frame.height * (top - rect.top) / rect.height;
      if (!point([x,y],frame)) return;
      q("x").value = +x.toFixed(2); q("y").value = +y.toFixed(2);
      q("basis").value = "user-estimate";
      stopPicking();
      warn("Point selected as an estimate. Check the coordinates before saving.");
      q("x").focus();
    }
    q("tap").onclick = () => {
      if (!svg || !measured) return;
      if (picking) return stopPicking();
      picking = true;
      q("tap").textContent = "Cancel point selection";
      svg.style.cursor = "crosshair";
      svg.addEventListener("pointerdown", remember, true);
      svg.addEventListener("pointercancel", cancel, true);
      svg.addEventListener("click", tap, true);
      svg.scrollIntoView?.({block:"center"});
    };
    const editor = q("editor");
    editor.ontoggle = () => { if (host.contains(editor) && !editor.open) stopPicking(); };
    q("editor").onchange = stopPicking;
    const detail = mapHost.querySelector(".pip-gmap-detail");
    detail?.querySelector("[data-edit-selected]")?.remove();
    if (detail && subject()) {
      const selected = subject();
      const link = host.ownerDocument.createElement("button");
      link.type = "button"; link.className = "lnk"; link.dataset.editSelected = "";
      link.textContent = "Correct this unit";
      link.onclick = () => { q("editor").open = true; choose(selected); kind.focus(); };
      detail.appendChild(link);
    }

    for (const {kind:type,item,candidates,name,value:proposed,reason,excerpt} of pending) {
      const description = type === "status" ? "Status · " + proposed : type === "control" ? "Control · " + (frame.names[proposed] || proposed) :
        Array.isArray(proposed) ? proposed.join(", ") + " inches" : regions[proposed] || "Destination unknown";
      const panel = host.ownerDocument.createElement("div");
      q("review").appendChild(panel);
      panel.innerHTML = `<div class="pip-note"><b>${esc(name)} · ${esc(description)}</b>
        <p>${esc(reason)} ${esc(step.ts)} ${esc(excerpt)}</p>
        <div class="coach-bar"><button type="button" class="lnk" data-map-accept ${proposed && excerpt ? "" : "disabled"}>Accept as estimate</button>
        <button type="button" class="lnk" data-map-edit>Edit</button>
        <button type="button" class="lnk" data-map-skip>Leave unknown</button></div></div>`;
      function prepare() {
        const picked = item || subject();
        if (!candidates.includes(picked)) {
          warn("Choose a matching marker below first."); picker.focus(); return false;
        }
        choose(picked);
        kind.value = type !== "position" ? type : Array.isArray(proposed) || (!proposed && measured) ? "point" : "region";
        changeKind();
        if (kind.value === "point") { q("x").value = proposed?.[0] ?? ""; q("y").value = proposed?.[1] ?? ""; }
        else select.value = proposed || "";
        q("evidence").value = [step.ts,excerpt].filter(Boolean).join(" · ");
        q("basis").value = "user-estimate";
        return true;
      }
      panel.querySelector("[data-map-accept]").onclick = () => { if (prepare()) q("apply").click(); };
      panel.querySelector("[data-map-edit]").onclick = () => { if (prepare()) kind.focus(); };
      panel.querySelector("[data-map-skip]").onclick = () => { panel.hidden = true; warn("No change made."); };
    }
    const release = frameReview?.mount(q("frames"), {frame,focus,step,edits,save,stop});
    function destroy() {
      stopPicking();
      release?.();
      mounted.delete(host);
    }
    mounted.set(host, destroy);
    return {destroy};
  }

  const api = {mount, context};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameMapEditor = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
