/* Optional worksheet at a pinned decision. Only reveal() receives a later frame. */
(function (root) {
  "use strict";
  const actionNames = {hold:"Hold position",move:"Move",target:"Change target",activate:"Activate first"};
  const regionNames = {"a-deployment":"A deployment",left:"Left",centre:"Centre",right:"Right","b-deployment":"B deployment"};
  const esc = value => String(value ?? "").replace(/[&<>"']/g, c =>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const option = (value,label) => '<option value="' + esc(value) + '">' + esc(label) + '</option>';
  const options = labels => Object.entries(labels).map(([id,label]) => option(id,label)).join("");
  const select = (key,label,choices) => '<label>' + label + '<select data-branch-field="' + key + '">' + choices + '</select></label>';
  const active = unit => unit.status === "active";
  const blocked = () => typeof benchmarkMode === "function" && benchmarkMode();

  function markers(frame,plan,position,after) {
    const unit = frame.units.find(u => u.id === plan.unitId);
    const subject = (record,symbol,label) => record && {symbol,label,pos:record.pos,region:record.region};
    const obj = frame.objectives.find(o => o.id === plan.objectiveId);
    const target = frame.units.find(u => u.id === plan.targetId);
    const actual = after?.frame.units.find(u => u.id === plan.unitId);
    const rows = [subject(unit,"S","At cutoff · " + unit.name),
      subject(position,"P","Proposed · " + unit.name),subject(obj,"O","Objective · " + obj?.name),
      subject(target,"T","Target · " + target?.name)];
    if (actual) rows.push(subject(actual,"R","Recorded view · " + actual.name));
    return rows.filter(Boolean);
  }

  function diagram(frame,plan,projection,after,editable) {
    const marks = markers(frame,plan,projection.position,after);
    const measured = frame.mode === "measured" && !plan.destination?.region;
    const caption = measured ? frame.width + "″ × " + frame.height + "″ · upper-left origin" : "Schematic regions";
    const point = p => p?.length === 2 && p.every(Number.isFinite);
    const badge = mark => '<b class="branch-mark mark-' + mark.symbol + '" aria-hidden="true">' + mark.symbol + '</b>';
    let board;
    if (measured) {
      // Cluster coincident symbols so holding in place keeps both S and P visible.
      const clusters = new Map();
      for (const mark of marks.filter(m => point(m.pos))) {
        const key = mark.pos.join(",");
        if (!clusters.has(key)) clusters.set(key,[]);
        clusters.get(key).push(mark);
      }
      const pins = [...clusters.values()].map(group => {
        const [x,y] = group[0].pos;
        return '<span class="branch-pin" style="left:' + (100*x/frame.width) + '%;top:' +
          (100*y/frame.height) + '%">' + group.map(badge).join("") + '</span>';
      }).join("");
      board = '<div class="branch-plot"><div data-branch-board class="branch-grid" style="aspect-ratio:' +
        frame.width + '/' + frame.height + '" aria-hidden="true">' + pins + '</div></div>';
    } else {
      board = '<div class="branch-regions" aria-hidden="true">' + Object.entries(regionNames).map(([id,label]) =>
        '<div class="branch-region region-' + id + '"><span>' + label + '</span><div>' +
        marks.filter(m => m.region === id).map(badge).join("") + '</div></div>').join("") + '</div>';
    }
    const items = marks.map(mark => {
      const coords = point(mark.pos) ? mark.pos.map(n => +n.toFixed(2) + "″").join(", ") : regionNames[mark.region] || "Position unknown";
      return '<li>' + badge(mark) + ' ' + esc(mark.label) + ' · ' + esc(coords) + '</li>';
    }).join("");
    return '<figure class="branch-map"><figcaption>Alternative position · ' + esc(caption) + '</figcaption>' +
      board + '<ul>' + items + '</ul>' + (measured && editable && plan.kind === "move" ?
        '<p class="src">Tap the grid or enter X and Y to set a proposed destination.</p>' : '') + '</figure>';
  }

  function mount(host,{view,ref,side,selectedId,expanded,onCommit}) {
    const model = root.WHGameBranch, store = root.WHRecord;
    if (!host || !model || !store?.branches || blocked()) return null;
    const frame = view.frame;
    const units = frame.units.map((unit,index) => ({...unit,label:"#"+(index+1)+" "+unit.name})).filter(active);
    const actors = units.filter(unit => !side || unit.side === side);
    const byId = id => units.find(u => u.id === id);
    const unitOptions = list => list.map(u => option(u.id,u.label)).join("");
    let saved = store.branches(view.game,ref).filter(row => !["formation","sequence"].includes(row.plan.kind)), selected = null, dirty = false, locked = false, after = null;
    host.innerHTML = '<details class="pip-branch" data-branch-panel><summary>Try an alternative</summary>' +
      '<div class="branch-body"><label data-branch-picker>Saved alternatives at this step<select data-branch-saved></select></label>' +
      '<form data-branch-form novalidate><div class="branch-cols">' +
      select("unitId","Acting unit",unitOptions(actors)) + select("kind","Alternative action",options(actionNames)) + '</div>' +
      '<div data-branch-destination>' + (frame.mode === "measured" ?
        select("mode","Set destination by",options({point:"Coordinates in inches",region:"Region"})) : "") +
      '<div data-branch-region>' + select("region","Destination region",option("","Choose a region")+options(regionNames)) + '</div>' +
      (frame.mode === "measured" ? '<div class="branch-cols" data-branch-point>' +
        ["x","y"].map((k,i) => '<label>' + k.toUpperCase() + ' (inches)<input type="number" step="any" min="0" max="' +
          (i ? frame.height : frame.width) + '" inputmode="decimal" data-branch-field="' + k + '"></label>').join("") + '</div>' : '') +
      '</div><div data-branch-target>' + select("targetId","Intended enemy target","") + '</div>' +
      '<details><summary>Objective and assumptions</summary>' +
      select("objectiveId","Objective to contest or protect",option("","Unspecified")+frame.objectives.map((o,i) => option(o.id,"O"+(i+1)+" "+o.name)).join("")) +
      [["resource","Resource to spend or preserve"],["reply","Expected opponent reply"],["assumption","Assumption to check"]].map(([key,label]) =>
        '<label>' + label + '<input data-branch-field="' + key + '" maxlength="300"></label>').join("") + '</details>' +
      '<div class="coach-bar"><button class="lnk" type="submit" data-branch-save>Save alternative</button>' +
      (onCommit ? '<button class="go sm" type="button" data-branch-commit>Commit this alternative</button>' : '') +
      '<button class="lnk" type="button" data-branch-reset>Reset changes</button></div></form>' +
      '<p class="src" role="status" tabindex="-1" data-branch-status></p><div data-branch-preview></div>' +
      '<div data-branch-comparison></div><div data-branch-sidebyside></div><div data-branch-counterplay></div></div></details>';
    const get = key => host.querySelector('[data-branch-' + key + ']');
    const field = key => host.querySelector('[data-branch-field="' + key + '"]');
    const value = key => field(key)?.value.trim() || "";
    const status = get("status"), form = get("form"), picker = get("saved"), panel = get("panel");
    const live = () => host.isConnected && host.contains(panel) && !blocked();
    function configure() {
      const actor = byId(value("unitId")), target = value("targetId"), opponents = units.filter(u => actor && u.side !== actor.side);
      field("targetId").innerHTML = option("","Choose an enemy unit") + unitOptions(opponents);
      if (opponents.some(u=>u.id===target)) field("targetId").value = target;
      const move = value("kind") === "move", point = value("mode") === "point";
      get("destination").hidden = !move;
      get("region").hidden = point;
      if (get("point")) get("point").hidden = !point;
      get("target").hidden = value("kind") !== "target";
    }
    function readPlan() {
      const plan = {unitId:value("unitId"),kind:value("kind")};
      for (const k of ["objectiveId","resource","reply","assumption"]) if (value(k)) plan[k] = value(k);
      if (plan.kind === "move") {
        if (value("mode") === "point") {
          if (!value("x") || !value("y")) throw Error("Enter both destination coordinates in inches.");
          plan.destination = {pos:[Number(value("x")),Number(value("y"))]};
        } else {
          if (!value("region")) throw Error("Choose a destination region.");
          plan.destination = {region:value("region")};
        }
      }
      if (plan.kind === "target") plan.targetId = value("targetId");
      return plan;
    }
    function preview() {
      const preview = get("preview"), comparison = get("comparison");
      preview.replaceChildren(); comparison.replaceChildren();
      if (locked && !selected) return;
      try {
        const result = model.project(view,readPlan(),side);
        let rendered = diagram(frame,result.plan,result,after,!locked);
        rendered += '<dl class="branch-facts">' + result.rows.map(row =>
          '<div><dt>' + esc(row.label) + '</dt><dd>' + esc(row.value) + '</dd></div>').join("") + '</dl>';
        if (result.checks.length) rendered += '<details><summary>Checks before trying this on the table</summary><ul>' +
          result.checks.map(s => '<li>' + esc(s) + '</li>').join("") + '</ul></details>';
        preview.innerHTML = rendered;
        if (after) {
          const rows = model.compare(view,after,result.plan,ref,side);
          comparison.innerHTML = '<h4>Compare with the recorded action</h4>' + rows.map(row =>
            '<section class="branch-compare-row"><h5>' + esc(row.label) + '</h5><dl class="branch-compare">' +
            [["Before",row.before],["Your alternative",row.alternative],["Recorded",row.recorded]].map(([label,text]) =>
              '<div><dt>' + label + '</dt><dd>' + esc(text) + '</dd></div>').join("") + '</dl></section>').join("");
        }
        return result.plan;
      } catch (error) {
        // The point picker also works before either destination coordinate exists.
        if (!locked && value("kind") === "move" && value("mode") === "point" && byId(value("unitId"))) {
          const initial = {kind:"move",unitId:value("unitId"),objectiveId:value("objectiveId")};
          preview.innerHTML = diagram(frame,initial,{position:{}},null,true);
        }
        const message = host.ownerDocument.createElement("p");
        message.textContent = error.message; preview.append(message);
      }
    }
    // Side by side (phase 2 R2): every saved alternative at this step, plus the
    // counterplay card for the one selected.
    function extras() {
      const side2 = get("sidebyside"), cp = get("counterplay");
      if (side2) side2.innerHTML = root.WHDecisionCompare ?
        root.WHDecisionCompare.html(root.WHDecisionCompare.table(view,saved,side,id => store.counterplay?.("branch:"+id))) : "";
      if (cp) {
        if (selected && root.WHCounterplay) root.WHCounterplay.mount(cp,{key:"branch:"+selected.id,game:view.game,
          label:"Alternative · "+(byId(selected.plan.unitId)?.label || "unit"),hints:{reply:selected.plan.reply,assumption:selected.plan.assumption}});
        else cp.replaceChildren();
      }
    }
    function savedOptions() {
      const label = (row,index) => {
        const {kind,unitId,destination,targetId} = row.plan;
        const pointLabel = destination?.pos?.map(n => +n.toFixed(2) + "″").join(", ");
        const change = pointLabel || regionNames[destination?.region] || byId(targetId)?.label;
        return [saved.length-index,actionNames[kind],byId(unitId)?.label || "Unknown unit",change].filter(Boolean).join(" · ");
      };
      picker.innerHTML = (locked ? "" : option("","New alternative")) + saved.map((row,index) =>
        option(row.id,label(row,index))).join("");
      get("picker").hidden = !saved.length;
      picker.value = selected?.id || "";
    }
    function load(row) {
      selected = row || null; dirty = false;
      const p = selected?.plan || {}, d = p.destination || {};
      field("unitId").value = p.unitId || actors[0]?.id || "";
      field("kind").value = p.kind || "hold";
      if (field("mode")) field("mode").value = d.region ? "region" : "point";
      for (const k of ["resource","reply","assumption","objectiveId"]) field(k).value = p[k] || "";
      field("region").value = d.region || "";
      if (field("x")) {
        field("x").value = d.pos?.[0] ?? "";
        field("y").value = d.pos?.[1] ?? "";
      }
      configure(); field("targetId").value = p.targetId || "";
      savedOptions(); preview();
      extras();
    }
    function save() {
      if (!live() || locked) return null;
      try {
        const plan = model.project(view,readPlan(),side).plan;
        const row = store.saveBranch(view.game,ref,plan);
        if (!row) throw Error("Could not save this alternative at the selected step.");
        saved = store.branches(view.game,ref).filter(row => row.plan.kind !== "formation");
        load(row);
        status.textContent = store.status().local ? "Alternative saved on this device." : "Alternative saved for this session.";
        return row;
      } catch (error) {
        status.textContent = error.message;
        panel.open = true; status.focus();
        return null;
      }
    }
    picker.onchange = () => {
      if (!live() || (locked && !after)) return;
      load(saved.find(r => r.id === picker.value)); status.textContent = "";
    };
    form.oninput = e => {
      if (!live() || locked || !e.target.matches("[data-branch-field]")) return;
      dirty = true; status.textContent = "";
      if (["kind","unitId","mode"].includes(e.target.dataset.branchField)) configure();
      preview();
    };
    form.onsubmit = e => { e.preventDefault(); save(); };
    get("reset").onclick = () => {
      if (live() && !locked) { load(selected); status.textContent = selected ? "Restored the saved alternative." : "Reset to the decision cutoff."; }
    };
    if (onCommit) get("commit").onclick = () => { const row = save(); if (row) onCommit(row.plan,row.id); };
    get("preview").onclick = e => {
      const grid = e.target.closest("[data-branch-board]");
      if (!grid || !live() || locked || value("kind") !== "move" || value("mode") !== "point") return;
      const bounds = grid.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      field("x").value = Math.max(0,Math.min(frame.width,(e.clientX-bounds.left)*frame.width/bounds.width)).toFixed(2);
      field("y").value = Math.max(0,Math.min(frame.height,(e.clientY-bounds.top)*frame.height/bounds.height)).toFixed(2);
      dirty = true; status.textContent = ""; preview();
    };
    if (selectedId || expanded) panel.open = true;
    load(saved.find(r => r.id === selectedId));
    if (selectedId && !selected) status.textContent = "This saved alternative is unavailable at this decision.";
    return {
      lock() {
        if (!live()) return false;
        if (locked) return true;
        if (dirty && !save()) return false;
        locked = true; form.hidden = true; picker.disabled = true;
        savedOptions(); preview();
        panel.hidden = !selected;
        panel.open = false;
        panel.querySelector("summary").textContent = "Committed alternative";
        return true;
      },
      reveal(next) {
        if (!live() || !locked || !selected) return;
        try {
          model.compare(view,next,selected.plan,ref,side);
          after = next; picker.disabled = false; panel.open = true;
          panel.querySelector("summary").textContent = "Alternative and recorded action";
          status.textContent = ""; preview();
        } catch (error) { status.textContent = error.message; }
      },
      select(unitId) {
        if (!live() || locked || !panel.open || !actors.some(u => u.id === unitId)) return;
        field("unitId").value = unitId; dirty = true; configure(); preview();
      }
    };
  }
  const api = {mount};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameBranchUI = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
