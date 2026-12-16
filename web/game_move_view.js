/* Plan one complete formation move at the revealed frame. The drawing uses
 * chosen offsets only. Evaluate distances, marker coverage and reply odds
 * after commitment, always from that same formation and endpoint. */
(function(root) {
  "use strict";
  const directions = ["Up","Up right","Right","Down right","Down","Down left","Left","Up left"];
  const fmt = n => n == null ? "Unknown" : +n.toFixed(2)+"″";
  const odds = row => row.ways == null ? "Unknown" : (row.ways ? row.need+"+ · " : "")+
    row.ways+"/36 ("+ +(row.ways/36*100).toFixed(1)+"%)";
  const plus = (p,d) => [p[0]+d[0],p[1]+d[1]];
  const at = p => 'cx="'+p[0]+'" cy="'+p[1]+'"';
  const sameRoute = (a,b) => a.dir === b.dir && a.length === b.length && a.bend === b.bend;
  const offset = route => route.bend ? root.WHGameDetour.offsets(route.dir,route.length,route.bend) :
    root.WHGameDetour.translation(route.dir,route.length);
  const living = u => u.models.filter(m => m.hp > 0);
  function centre(u) {
    const bases = living(u);
    return [0,1].map(i => bases.reduce((s,m) => s+m.pos[i],0)/bases.length);
  }
  function diagram(scene,terrain,choices,active,reveal,showPairs = false) {
    const {own,allies,foes} = scene;
    const start = centre(own);
    const marker = own.objectives.find(o => o.id === choices.objectiveId);
    let svg = '<svg viewBox="-1 -1 62 46" data-move-board role="img" aria-label="Trial routes on the 60 by 44 inch board">';
    svg += '<rect width="60" height="44" class="plan-edge"/>';
    for (let i=5;i<60;i+=5) svg += '<path d="M'+i+' 0V44" class="model-grid"/>';
    for (let i=5;i<44;i+=5) svg += '<path d="M0 '+i+'H60" class="model-grid"/>';
    for (const t of terrain) svg += '<rect class="detour-wall" x="'+t.x+'" y="'+t.y+'" width="'+t.w+'" height="'+t.h+'"/>';
    if (marker) {
      if (reveal) svg += '<circle '+at(marker.pos)+' r="3.7874" class="plan-ring"/>';
      svg += '<circle '+at(marker.pos)+' r=".7874" class="plan-marker"/>';
    }
    // Paint labels above all formations, even where two routes share an end.
    const labels = [];
    function label(p,name) {
      const side = p[0] > 54 ? -1 : 1;
      const candidates = [[3,0],[-3,0],[0,-3],[0,3],[5,-3],[-5,3]];
      for (const [dx,dy] of candidates) {
        const x = Math.max(1.5,Math.min(58.5,p[0]+dx*side)), y = Math.max(2,Math.min(42,p[1]+dy));
        if (labels.some(l => Math.hypot(x-l.x,y-l.y)<2.8)) continue;
        labels.push({x,y,p,name});
        break;
      }
    }
    const discs = (unit,style,d=[0,0]) => living(unit).map(m =>
      '<circle class="'+style+'" '+at(plus(m.pos,d))+' r="'+m.base.widthMm/50.8+'"/>').join("");
    for (const u of [...allies,...foes]) {
      const focus = u.unitId === choices.foeId;
      svg += discs(u,focus ? "plan-opponent" : u.side === own.side ? "plan-ally" : "plan-other");
      if (focus) label(centre(u),"E");
    }
    function draw(unit,route,key) {
      const {end,via} = offset(route), origin = centre(unit);
      const path = [origin,...(via ? [plus(origin,via)] : []),plus(origin,end)];
      const style = 'plan-'+key;
      label(path.at(-1),key === "r" ? "E′" : key.toUpperCase());
      return '<g opacity="'+(active === key || key === "r" ? 1 : .65)+'">'+
        '<polyline class="'+style+'" points="'+path.map(p => p.join(",")).join(" ")+'"/>'+
        discs(unit,style,end)+'</g>';
    }
    if (choices.reply) svg += draw(foes.find(u => u.unitId === choices.foeId),choices.reply,"r");
    if (choices.b) svg += draw(own,choices.b,"b");
    svg += draw(own,choices.a,"a")+discs(own,"plan-origin");
    label(start,"H");
    if (showPairs) {
      foes.forEach((u,i) => { if (u.unitId !== choices.foeId) label(centre(u),"E"+(i+1)); });
      if (choices.reply) allies.forEach((u,i) => label(centre(u),"F"+(i+1)));
    }
    for (const {p,x,y,name} of labels)
      svg += '<path d="M'+p.join(" ")+'L'+x+' '+y+'" stroke="currentColor" opacity=".5"/>'+
        '<text x="'+x+'" y="'+y+'" font-size="2.5">'+name+'</text>';
    return svg+'</svg>';
  }

  function mount(map,host,source,terrain=[],objectiveId,actions,preset,observed) {
    map.replaceChildren();
    host.replaceChildren();
    const {own,foes=[],allies=[]} = source || {};
    if (!own || !living(own).length) { host.textContent = source?.reason || "Choose a visible formation."; return; }
    const scene = {own,foes,allies};
    const doc = host.ownerDocument;
    const make = (tag,text) => {
      const e = doc.createElement(tag);
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const key = name => '[data-move-'+name+']';
    const q = name => host.querySelector(key(name));
    const select = (name,label) => '<label>'+label+'<select data-move-'+name+'></select></label>';
    const route = name => '<div class="route-pickers">'+select(name+"-dir","Direction")+select(name+"-length","Straight distance")+
      (name === "r" ? select("r-budget","Enemy budget") : select(name+"-bend","Halfway bend"))+'</div>';
    const option = (name,value,title) => q(name).add(new root.Option(title,String(value)));
    const pick = name => '<label><input type="radio" name="move-choice" data-move-choice value="'+name+'">'+
      (name === "hold" ? "Hold" : "Move "+name.toUpperCase())+'</label>';
    host.innerHTML = '<p><strong>Which position would you take?</strong> Balance marker reach against the selected enemy’s next charge.</p>'+
      '<div data-move-inputs>'+select("objective","Marker")+select("foe","Enemy to watch")+
      select("budget","Movement budget")+'<p class="model-source" data-move-source></p>'+
      '<b>Move A</b>'+route("a")+
      '<label class="move-option"><input type="checkbox" data-move-second>Compare a second move</label>'+
      '<div data-move-b-wrap hidden><b>Move B</b><div data-move-saved></div>'+route("b")+'</div>'+
      '<label class="move-option"><input type="checkbox" data-move-counter>Test one enemy reply</label>'+
      '<div data-move-r-wrap hidden>'+route("r")+'<p class="model-source" data-move-r-source></p>'+
      '<label>My fallback (optional)<input type="text" data-move-fallback maxlength="180" autocomplete="off"></label></div>'+
      '<fieldset><legend>Choose your plan</legend><div class="model-buttons">'+pick("hold")+pick("a")+pick("b")+'</div></fieldset>'+
      '<button type="button" data-move-commit disabled>Commit and compare</button></div>'+
      '<div data-move-result role="status"></div><div data-move-extra></div>'+
      '<p class="model-source">Ground movement with fixed spacing. Check every revealed formation. '+
      (own.version === 2 ? 'Use blocking terrain from the recording. ' : 'Assume every recorded rectangle blocks. ')+
      'Check abilities, timing, heights and actual legality separately.</p>';
    map.innerHTML = '<div data-move-plot></div><p class="model-source">5″ grid · H holds · A solid · B dashed · E selected enemy · gold marker. '+
      'E′ marks a proposed reply. Tap to choose the nearest direction and whole inch up to 12″, or use the controls.</p>'+
      '<div class="model-buttons" data-move-edit><button type="button" data-set-route="a">Set A</button>'+
      '<button type="button" data-set-route="b">Set B</button></div><p data-move-caption class="model-source"></p>';
    for (const o of own.objectives) option("objective",o.id,o.name);
    if (!own.objectives.length) option("objective","","No recorded marker");
    if (own.objectives.some(o => o.id === objectiveId)) q("objective").value = objectiveId;
    foes.forEach((f,i) => option("foe",f.unitId,(i+1)+" · "+f.unitName));
    if (!foes.length) {
      option("foe","","No revealed opponent");
      q("counter").parentElement.hidden = true;
    }
    const foe = () => foes.find(f => f.unitId === q("foe").value);
    function fillBudget(unit,name) {
      const allowance = unit?.movement?.allowance;
      const options = new Set(Array.from({length:49},(_,i) => i/2));
      if (Number.isFinite(allowance)) options.add(allowance);
      q(name).replaceChildren();
      for (const n of [...options].sort((a,b) => a-b)) option(name,n,n+"″"+(n === allowance ? " · recorded" : ""));
      q(name).value = allowance ?? 6;
    }
    fillBudget(own,"budget");
    fillBudget(foe(),"r-budget");
    const provenance = (unit,budget) => unit?.movement?.allowance === budget ?
      "Recorded "+unit.movement.basis+" allowance · "+unit.movement.profileRef+" · "+unit.movement.sourceFrame :
      "Hypothetical allowance. Check the unit’s available movement for this action.";
    for (const k of ["a","b","r"]) {
      directions.forEach((d,i) => option(k+"-dir",i,d));
      for (let i=1;i<=12;i++) option(k+"-length",i,i+"″");
      q(k+"-dir").value = (own.side === "A") !== (k === "r") ? 4 : 0;
      q(k+"-length").value = k === "a" ? 6 : 3;
      if (k !== "r") {
        option(k+"-bend",0,"Direct");
        for (let n=1;n<=12;n++) for (const sign of [-1,1]) option(k+"-bend",n*sign,n+'″ '+(sign < 0 ? "left" : "right"));
      }
    }
    function setRoute(k,r) {
      for (const id of Object.keys(r)) q(k+"-"+id).value = r[id];
    }
    const get = k => ({dir:+q(k+"-dir").value,length:+q(k+"-length").value,
      ...(k === "r" ? {budget:+q("r-budget").value} : {bend:+q(k+"-bend").value})});
    const read = () => ({version:1,objectiveId:q("objective").value,foeId:q("foe").value,budget:+q("budget").value,
      a:get("a"),b:q("second").checked ? get("b") : null,reply:q("counter").checked ? get("r") : null});
    const differences = (t,v) => {
      const fields = [];
      if (t.objectiveId !== v.objectiveId) fields.push("marker");
      if (t.foeId !== v.foeId) fields.push("enemy");
      if (t.budget !== v.budget) fields.push("movement budget");
      if (t.reply?.dir !== v.reply?.dir || t.reply?.length !== v.reply?.length) fields.push("reply path");
      if (t.reply?.budget !== v.reply?.budget) fields.push("reply budget");
      return fields;
    };
    // Prior private notes and scoring inputs never populate a retry prompt.
    const sameTrial = (t,v) => !differences(t,v).length && sameRoute(t.a,v.a) &&
      (!t.b && !v.b || !!t.b && !!v.b && sameRoute(t.b,v.b));
    if (preset) {
      q("objective").value = preset.objectiveId;
      q("foe").value = preset.foeId;
      fillBudget(foe(),"r-budget");
      q("budget").value = preset.budget;
      q("second").checked = !!preset.b;
      q("counter").checked = !!preset.reply;
      setRoute("a",preset.a);
      if (preset.b) setRoute("b",preset.b);
      if (preset.reply) setRoute("r",preset.reply);
      if (!sameTrial(read(),preset) || (preset.foeId && !foe()) ||
          (preset.version === 2 && !root.WHGameCheckpoint?.normalizeFacts(preset.scoring,own.game,own)) ||
          [...host.querySelectorAll("select")].some(el => el.selectedIndex < 0)) {
        host.textContent = "Restore the original unit, marker, opponent and route settings.";
        return;
      }
    }
    function offerSaved(t) {
      const box = q("saved");
      box.replaceChildren();
      if (!t.b || !actions?.saved) return;
      const candidates = actions.saved();
      const routes = candidates.filter(v => !differences(t,v).length).flatMap(v => [v.a,v.b]).filter(Boolean)
        .filter((r,i,all) => all.findIndex(x => sameRoute(x,r)) === i);
      if (routes.length) {
        box.innerHTML = select("saved-route","Load a matching saved route");
        option("saved-route","","Choose a route");
        routes.forEach((r,i) => option("saved-route",i,directions[r.dir]+" "+r.length+"″ · "+
          (r.bend ? "bend "+r.bend+"″" : "direct")));
      }
      const changed = [...new Set(candidates.flatMap(v => differences(t,v)))];
      if (changed.length) box.append(make("p","Other saved routes differ in "+changed.join(", ")+"."));
      if (q("saved-route")) q("saved-route").onchange = e => {
        if (e.target.value !== "") setRoute("b",routes[+e.target.value]);
      };
    }
    const plot = map.querySelector(key("plot")), caption = map.querySelector(key("caption"));
    let active = "a";
    const has = () => host.querySelector(key("choice")+":checked");
    const radio = k => host.querySelector(key("choice")+'[value="'+k+'"]');
    function paint(show) {
      const t = read();
      plot.innerHTML = diagram(scene,terrain,t,active,show);
      caption.textContent = ["a","b"].filter(k => t[k]).map(k => k.toUpperCase()+" · "+directions[t[k].dir]+" "+t[k].length+"″").join(" / ");
      for (const b of map.querySelectorAll("[data-set-route]")) {
        b.hidden = !t.b;
        b.setAttribute("aria-pressed",String(b.dataset.setRoute === active));
      }
    }
    function reset() {
      const t = read();
      if (!t.b) active = "a";
      q("b-wrap").hidden = radio("b").parentElement.hidden = !t.b;
      q("r-wrap").hidden = !t.reply;
      q("source").textContent = provenance(own,t.budget);
      if (foe()) q("source").textContent += " Watching "+foe().unitName+".";
      q("r-source").textContent = t.reply ? provenance(foe(),t.reply.budget) : "";
      for (const input of host.querySelectorAll(key("choice"))) input.checked = false;
      q("result").replaceChildren();
      q("extra").replaceChildren();
      q("commit").disabled = true;
      q("inputs").hidden = false;
      offerSaved(t);
      paint(false);
    }
    for (const b of map.querySelectorAll("[data-set-route]")) b.onclick = () => {
      active = b.dataset.setRoute;
      paint(q("inputs").hidden);
    };
    plot.onclick = e => {
      if (q("inputs").hidden) return;
      const svg = plot.firstChild, pt = svg.createSVGPoint();
      pt.x = e.clientX; pt.y = e.clientY;
      const pos = pt.matrixTransform(svg.getScreenCTM().inverse()), c = centre(own);
      const dx = pos.x-c[0], dy = pos.y-c[1];
      const dir = (Math.round(Math.atan2(dx,-dy)*4/Math.PI)+8)%8;
      setRoute(active,{dir,length:Math.max(1,Math.min(12,Math.round(Math.hypot(dx,dy))))});
      reset();
    };
    q("inputs").onchange = e => {
      if (e.target === q("fallback")) return;
      if (e.target.matches(key("choice"))) {
        q("commit").disabled = !has();
        return;
      }
      if (e.target === q("foe")) fillBudget(foe(),"r-budget");
      if (e.target === q("second")) active = q("second").checked ? "b" : "a";
      reset();
    };
    function action(text,name,run) {
      const b = make("button",text);
      b.type = "button";
      b.setAttribute("data-move-"+name,"");
      b.onclick = run;
      q("extra").append(b);
      return b;
    }
    // Reuse the checked endpoints from the main comparison. The other
    // enemies stay put. Only the declared responder can approach an ally.
    function moreDistances(plans,chosen,trial) {
      if (foes.length < 2 && !allies.length) return;
      const {others,allies:targets} = root.WHGameMove.threats(scene,q("foe").value,plans);
      if (!others.length && !targets.length) return;
      const details = make("details");
      details.dataset.moveThreats = "";
      details.append(make("summary","Check other charge distances"),
        make("p","Each pair has its own 2D6 distance test. A roll that reaches one unit says nothing about a second charge. Check eligibility and paths separately."));
      const board = make("div");
      board.innerHTML = diagram(scene,terrain,trial,active,true,true);
      board.firstChild.setAttribute("aria-label","Trial routes. E is the selected enemy. Numbers identify the other units listed below.");
      details.append(board);
      const name = (units,id) => {
        const i = units.findIndex(u => u.unitId === id);
        return (i+1)+" · "+units[i].unitName;
      };
      function comparison(title,rows,before) {
        const section = make("section");
        section.append(make("strong",title));
        const list = make("dl");
        function entry(label,r,baseline,selected) {
          const term = make("dt",label);
          const result = make("dd");
          if (r?.ways == null) result.textContent = r?.exposureReason || "Unknown";
          else {
            result.textContent = fmt(r.gap)+" · "+odds(r);
            const diff = r.ways-baseline?.ways;
            const change = baseline?.ways != null && diff ?
              " · "+Math.abs(diff)+(diff > 0 ? " more" : " fewer")+" rolls" : "";
            result.append(make("small","Yours #"+r.mover+" · enemy #"+r.enemy+change));
          }
          if (selected) term.setAttribute("aria-current","true");
          list.append(term,result);
        }
        if (before) entry("Before",before);
        if (before && rows.every(r => r?.ways != null)) {
          // An identical, clear declared reply has one endpoint. The ally
          // never moves, so its before/after pair is the same for each plan.
          entry("After",rows[0],before);
        } else plans.forEach((p,i) => entry(p.label,rows[i],before || rows[0],p === chosen));
        section.append(list);
        details.append(section);
      }
      if (others.length) {
        details.append(make("p","Other enemies stay still. Compare each move with holding "+own.unitName+"."));
        for (const u of others) comparison("Enemy E"+name(foes,u.unitId),u.rows);
      }
      if (targets.length) {
        details.append(make("p","Can "+foe().unitName+" reach a different unit? Compare each reply with the gap before it moved."));
        for (const u of targets) comparison("Ally F"+name(allies,u.unitId),u.after,u.before);
      }
      q("extra").append(details);
    }
    function commit() {
      if (q("inputs").hidden || !has()) return;
      const t = read(), api = root.WHGameMove;
      const pick = has().value;
      const out = q("result");
      const evaluate = route => {
        const trial = {objectiveId:t.objectiveId,foeId:t.foeId,budget:t.budget,...route};
        return {check:api.compare(scene,terrain,trial),reply:t.reply && api.respond(scene,terrain,trial,t.reply)};
      };
      const a = evaluate(t.a), b = t.b && evaluate(t.b);
      const problem = a.check.reason || b?.check.reason;
      if (problem) { out.textContent = problem; return; }
      q("inputs").hidden = true;
      paint(true);
      const plans = [{key:"hold",label:"Hold",row:a.check.hold,response:a.reply?.hold?.response},
        {key:"a",label:"A",row:a.check.move,response:a.reply?.move?.response}];
      if (b) plans.push({key:"b",label:"B",row:b.check.move,response:b.reply?.move?.response});
      const chosen = plans.find(p => p.key === pick);
      out.replaceChildren(make("strong","You chose "+chosen.label+" · "+fmt(t.budget)+" budget"));
      out.append(make("p",[own.objectives.find(o => o.id === t.objectiveId)?.name,foe()?.unitName].filter(Boolean).join(" · ")));
      const table = make("table");
      table.className = "plan-table";
      const line = (label,getValue,heading=false) => {
        const tr = make("tr");
        const th = make("th",label);
        th.scope = "row";
        tr.append(th);
        for (const p of plans) {
          const cell = make(heading ? "th" : "td",getValue(p));
          if (heading) cell.scope = "col";
          if (p === chosen) cell.className = "chosen-plan";
          tr.append(cell);
        }
        table.append(tr);
      };
      line("Plan",p => p.label,true);
      line("Path",p => p.row.blocked ? (p.row.unresolved ? "Unknown" : "Blocked") : "Clear");
      line("Travel",p => fmt(p.row.distance));
      line("Budget left",p => fmt(p.row.remaining));
      line("Bases in range",p => p.row.count ?? "—");
      line("Enemy gap",p => fmt(p.row.gap));
      const pair = r => r?.mover == null ? "—" : "#"+r.mover+" to #"+r.enemy;
      line("Closest bases",p => pair(p.row));
      line("Roll from here",p => odds(p.row));
      if (t.reply) {
        line("Reply path",p => !p.response || p.response.unresolved ? "Unknown" : p.response.blocked ? "Blocked" : "Clear");
        line("New gap",p => fmt(p.response?.gap));
        line("New pair",p => pair(p.response));
        line("After reply",p => p.response && !p.response.blocked ? odds(p.response) : "—");
        line("Enemy bases in range after reply",p => p.response?.count ?? "—");
      }
      out.append(table);
      for (const p of plans) {
        const r = p.row;
        const issues = [r.reason,r.countReason,r.exposureReason].filter(Boolean);
        if (t.reply && !r.blocked) {
          const why = p.response?.reason || p.response?.exposureReason || p.response?.countReason || (p.key === "b" ? b : a).reply?.reason;
          if (why) issues.push("Reply · "+why);
        }
        if (issues.length) out.append(make("p",p.label+" · "+[...new Set(issues)].join(" ")));
        if (p.key === "hold" || r.blocked) continue;
        const hold = plans[0].row;
        const delta = (value,baseline,unit) => value === baseline ? "same "+unit :
          Math.abs(value-baseline)+(value > baseline ? " more " : " fewer ")+unit;
        const facts = [];
        if (r.count != null && hold.count != null) facts.push(delta(r.count,hold.count,"bases in range"));
        if (r.ways != null && hold.ways != null) facts.push(delta(r.ways,hold.ways,"enemy rolls out of 36"));
        if (facts.length) out.append(make("p",p.label+" vs hold · "+facts.join(" · ")+"."));
      }
      if (b && sameRoute(t.a,t.b)) out.append(make("p","A and B are the same route."));
      else if (b && !a.check.move.blocked && !b.check.move.blocked &&
          ["count","ways","distance","gap"].every(k => a.check.move[k] != null &&
            Math.abs(a.check.move[k]-b.check.move[k]) < 1e-8))
        out.append(make("p","A and B tie on travel, coverage and stationary exposure."));
      if (t.reply) {
        out.append(make("p","Enemy reply · "+directions[t.reply.dir]+" "+fmt(t.reply.length)+" with "+fmt(t.reply.budget)+" available."));
        if (q("fallback").value.trim()) out.append(make("p","Your fallback · "+q("fallback").value.trim()));
        const r = chosen.response, baseline = chosen.row;
        if (r?.ways != null && baseline.ways != null) {
          const diff = r.ways-baseline.ways;
          out.append(make("p","For "+chosen.label+", that reply gives the enemy "+
            (diff ? Math.abs(diff)+(diff>0 ? " more" : " fewer")+" successful rolls out of 36" : "the same number of successful rolls")+
            " for distance. What would make your fallback fail?"));
        } else out.append(make("p","Check the reply path and eligibility before relying on your fallback."));
        out.append(make("p","One declared enemy move only. No casualties, combat or later activations are simulated."));
      }
      out.append(make("p","Which marker gain justifies the risk? Check who can take over if the enemy responds."));
      out.append(make("p",(own.game === "40k" ? "40K · Roll the full gap." : "AoS · Reach within ½″.")+
        " Plain 2D6 distance only. Check charge eligibility, paths, modifiers and rerolls separately. Coverage alone cannot award control or VP."));
      const prior = preset?.version === 2 && sameTrial(t,preset) ? preset : null;
      if (prior?.fallback) {
        const last = make("p","Previous fallback · "+prior.fallback);
        last.dataset.movePrevious = "";
        q("extra").append(last);
      }
      let checkpoint, saveButton, saveStatus;
      function changedFacts(facts) {
        if (!saveButton) return;
        saveButton.disabled = !facts;
        saveStatus.textContent = facts ? "" : "Check the scoring inputs before saving.";
      }
      if (root.WHGameCheckpointView && t.objectiveId) {
        const details = make("details"), panel = make("div");
        details.append(make("summary","Test a scoring check"),panel);
        q("extra").append(details);
        const facts = prior?.scoring || {};
        if (Object.keys(facts).length) {
          details.open = true;
          details.insertBefore(make("p","Restored practice assumptions for this comparison."),panel);
        }
        checkpoint = root.WHGameCheckpointView.mount(panel,{scene,terrain,plans,objectiveId:t.objectiveId,observed},facts,changedFacts);
      }
      moreDistances(plans,chosen,t);
      if (actions?.save) {
        saveStatus = make("p");
        saveButton = action("Save comparison","save",() => {
          if (!saveButton.isConnected) return;
          const scoring = checkpoint ? checkpoint.read() : prior?.scoring || {};
          if (!scoring) return changedFacts(null);
          const fallback = t.reply ? q("fallback").value.trim() : "";
          const saved = actions.save(fallback || Object.keys(scoring).length ? {...t,version:2,fallback,scoring} : t);
          saveButton.disabled = !!saved;
          saveStatus.textContent = saved ? "Reopen from Games → Saved move comparisons. "+(root.WHRecord?.savedLabel?.() || "") :
            "Unable to save. Check the replay and your coaching record.";
        });
        q("extra").append(saveStatus);
      }
      if (actions?.reveal) {
        const record = make("p");
        const next = action("Reveal recorded action","recorded",() => {
          if (!next.isConnected) return;
          record.textContent = actions.reveal();
          next.disabled = true;
        });
        q("extra").append(record);
      }
      action("Try again","reset",() => {
        q("fallback").value = "";
        reset();
        radio("hold").focus({preventScroll:true});
      });
      out.tabIndex = -1;
      out.focus({preventScroll:true});
      out.scrollIntoView?.({block:"nearest"});
    }
    q("commit").onclick = commit;
    reset();
  }
  root.WHGameMoveView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
