/* Draw the declared orders together, then inspect the two timelines. The
 * source inspector and the next recorded action stay outside this drill. */
(function(root) {
  "use strict";
  const directions = ["Up","Up right","Right","Down right","Down","Down left","Left","Up left"];
  const choices = {ab:"1 then 2",ba:"2 then 1",both:"Both",neither:"Neither"};
  const n = key => key === "a" ? "1" : "2";
  const plus = (p,d) => [p[0]+d[0],p[1]+d[1]];
  let serial = 0;

  function plot(scene,terrain,plan,frame) {
    const {own,allies,foes} = scene;
    const partner = allies.find(u => u.unitId === plan.allyId);
    const objective = own.objectives.find(o => o.id === plan.objectiveId);
    const discs = root.WHGameScreen.discs;
    const starts = {a:discs(own),b:discs(partner)};
    const paths = {};
    const bounds = [{pos:objective.pos,r:4}];
    for (const key of ["a","b"]) {
      const {dir,length,bend} = plan[key];
      const d = root.WHGameDetour;
      const {end,via} = bend ? d.offsets(dir,length,bend) : length ? d.translation(dir,length) : {};
      paths[key] = [via,end].filter(Boolean);
      for (const m of starts[key]) bounds.push(m,...paths[key].map(v => ({pos:plus(m.pos,v),r:m.r})));
    }
    const span = i => [Math.min(...bounds.map(m => m.pos[i]-m.r))-1, Math.max(...bounds.map(m => m.pos[i]+m.r))+1];
    const [left,right] = span(0), [top,bottom] = span(1);
    const k = Math.min(600/(right-left),440/(bottom-top));
    const x = v => 300+(v-(left+right)/2)*k, y = v => 220+(v-(top+bottom)/2)*k;
    const circle = (p,r,c) => '<circle cx="'+x(p[0])+'" cy="'+y(p[1])+'" r="'+k*r+'" class="'+c+'"/>';
    let svg = '<svg data-sequence-board aria-hidden="true" viewBox="0 0 600 440">';
    for (let i=0;i<=60;i++) svg += '<path class="model-grid" d="M'+x(i)+' '+y(0)+'V'+y(44)+'"/>';
    for (let i=0;i<=44;i++) svg += '<path class="model-grid" d="M'+x(0)+' '+y(i)+'H'+x(60)+'"/>';
    for (const t of terrain) {
      if (own.version === 2 && t.kind === "decorative") continue;
      svg += '<rect class="detour-wall" x="'+x(t.x)+'" y="'+y(t.y)+'" width="'+t.w*k+'" height="'+t.h*k+'"/>';
    }
    svg += circle(objective.pos,20/25.4,"model-marker");
    if (frame) svg += circle(objective.pos,20/25.4+3,"model-range");
    let labels = "";
    function paint(m,c,tag) {
      svg += circle(m.pos,m.r,c);
      if (m.r*k >= 6) labels += '<text x="'+x(m.pos[0])+'" y="'+y(m.pos[1])+'" font-size="'+Math.min(22,1.25*m.r*k)+'">'+tag+'</text>';
    }
    for (const enemy of foes) for (const m of discs(enemy))
      paint(m,"screen-enemy"+(enemy.unitId === plan.foeId ? "" : " model-muted"),"E");
    for (const friend of allies) if (friend !== partner)
      for (const m of discs(friend)) paint(m,"screen-friend model-muted","F");
    for (const key of ["a","b"]) {
      if (!frame) for (const m of starts[key]) {
        const points = [m.pos,...paths[key].map(v => plus(m.pos,v))];
        if (points.length < 2) continue;
        svg += '<polyline points="'+points.map(p => x(p[0])+","+y(p[1])).join(" ")+'" class="'+
          (key === "a" ? "screen-path" : "screen-gap")+'"/>'+circle(points.at(-1),m.r,"screen-end");
      }
      const now = frame ? discs(frame[key].snapshot) : starts[key];
      for (const m of now) paint(m,key === "a" ? "screen-friend" : "model-secondary",n(key));
    }
    return svg+labels+"</svg>";
  }

  function mount(map,host,scene,terrain = [],objectiveId,phase,actions,preset) {
    map.replaceChildren();
    host.replaceChildren();
    if (!scene?.allies?.length || !scene.own?.objectives?.length) {
      host.textContent = "Choose a step with two living friendly units and a recorded marker.";
      return false;
    }
    const {own,allies,foes} = scene;
    const aos = own.game === "aos", api = root.WHGameSequence;
    function unavailable() {
      host.textContent = "This sequence needs the original formations, marker, allowances and timing. Restore its replay backup.";
      return false;
    }
    let saved;
    if (preset != null) {
      try { saved = api.normalizePlan(preset,own.game).trial; }
      catch (_) { return unavailable(); }
      if (preset.unitId !== own.unitId || !allies.some(u => u.unitId === saved.allyId) ||
          !(foes.length ? foes.some(u => u.unitId === saved.foeId) : saved.foeId === "") ||
          !own.objectives.some(o => o.id === saved.objectiveId)) return unavailable();
    }
    const q = key => host.querySelector("[data-sequence-"+key+"]");
    const field = (key,label) => '<label>'+label+'<select data-sequence-'+key+'></select></label>';
    const unitFields = key => '<fieldset><legend data-sequence-'+key+'-label></legend><div class="route-pickers">'+
      field(key+"-dir","Direction")+field(key+"-length","Direct line")+field(key+"-bend","Halfway bend")+
      field(key+"-budget","Budget")+'</div><p class="model-source" data-sequence-'+key+'-source></p></fieldset>';
    host.innerHTML = field("mode","Exercise")+field("ally","Unit 2 · friendly partner")+field("objective","Shared marker")+
      '<div data-sequence-orders>'+unitFields("a")+unitFields("b")+
      '<p class="model-source">Keep both formations fixed as they move. '+
      (aos ? 'Check friendly bases along each path.' : 'Check friendly bases at each bend and finish.')+
      ' All revealed bases and blocking footprints count, even outside the view. Assume unknown terrain blocks.</p>'+
      field("window","When must at least one of these bases be in range?")+
      field("clock",aos ? "Who opens this round, then next?" : "First player each round")+
      (foes.length ? field("foe","Enemy for distance check") : "")+
      '<p class="model-source">Assume both units can act on your turn. Check actual timing, terrain, eligibility and resource costs separately. No commands, effects or points applied.</p></div>'+
      '<div data-sequence-quiz></div><div data-sequence-result role="status"></div>';
    const add = (k,v,label) => q(k).add(new root.Option(label,v));
    add("mode","move","Two ground moves or holds");
    add("mode","setup","Discuss deployment");
    if (/^deploy/i.test(phase || "")) q("mode").value = "setup";
    allies.forEach((u,i) => add("ally",u.unitId,(i+1)+" · "+u.unitName));
    foes.forEach((u,i) => add("foe",u.unitId,(i+1)+" · "+u.unitName));
    own.objectives.forEach(o => add("objective",o.id,o.name));
    if (own.objectives.some(o => o.id === objectiveId)) q("objective").value = objectiveId;
    const {clocks,windows} = api.options(own.game);
    for (const [value,label] of clocks) add("clock",value,label);
    for (const [value,label] of windows) add("window",value,label);
    if (saved) {
      q("mode").value = "move";
      q("ally").value = saved.allyId;
      q("objective").value = saved.objectiveId;
      if (saved.foeId) q("foe").value = saved.foeId;
      q("clock").value = saved.clock;
      q("window").value = saved.window;
    }
    const ally = () => allies.find(u => u.unitId === q("ally").value);
    function allowance(key,unit) {
      const chosen = unit.movement?.allowance ?? 6;
      const budgets = new Set(Array.from({length:49},(_,i) => i/2));
      budgets.add(chosen);
      q(key+"-budget").replaceChildren();
      for (const value of [...budgets].sort((a,b) => a-b))
        add(key+"-budget",value,value+"″"+(value === unit.movement?.allowance ? " · recorded" : ""));
      q(key+"-budget").value = chosen;
    }
    for (const key of ["a","b"]) {
      directions.forEach((d,i) => add(key+"-dir",i,d));
      add(key+"-length",0,"Hold");
      for (let j=1;j<=12;j++) add(key+"-length",j,j+"″");
      add(key+"-bend",0,"Straight");
      for (let j=1;j<=12;j++) {
        add(key+"-bend",-j,j+"″ left");
        add(key+"-bend",j,j+"″ right");
      }
      q(key+"-dir").value = own.side === "A" ? 4 : 0;
      q(key+"-length").value = 3;
      allowance(key,key === "a" ? own : ally());
      if (saved) for (const [field,value] of Object.entries(saved[key])) {
        const input = q(key+"-"+field);
        input.value = String(value);
        if (input.value !== String(value)) return unavailable();
      }
    }
    function order(key) {
      const length = +q(key+"-length").value;
      q(key+"-dir").disabled = q(key+"-bend").disabled = !length;
      const facts = (key === "a" ? own : ally()).movement;
      const budget = +q(key+"-budget").value;
      q(key+"-source").textContent = facts?.allowance === budget ?
        "Recorded "+facts.basis+" allowance · "+facts.profileRef+" · "+facts.sourceFrame :
        "Hypothetical allowance. Check this unit’s movement.";
      return {dir:+q(key+"-dir").value,length,bend:length ? +q(key+"-bend").value : 0,budget};
    }
    function start(event) {
      if (event?.target === q("ally")) allowance("b",ally());
      const quiz = q("quiz"), result = q("result");
      quiz.replaceChildren();
      result.replaceChildren();
      map.replaceChildren();
      q("orders").hidden = q("mode").value === "setup";
      if (q("orders").hidden) {
        map.textContent = "Your recorded placements stay on the replay map.";
        quiz.innerHTML = '<p>Which of the two units would you place first? Which lane must the other keep open?</p>'+
          '<details><summary>Review your setup</summary>Check deployment zones, reserves, spacing and the opponent’s next placement. '+
          'This recording cannot confirm deployment legality. Discuss the choice without a grade.</details>';
        return;
      }
      q("a-label").textContent = "1 · "+own.unitName;
      q("b-label").textContent = "2 · "+ally().unitName;
      const plan = {a:order("a"),b:order("b"),allyId:ally().unitId,objectiveId:q("objective").value,
        foeId:q("foe")?.value || "",clock:q("clock").value,window:q("window").value};
      const trial = api.compare(scene,terrain,plan);
      if (trial.reason) { quiz.textContent = trial.reason; return false; }
      map.innerHTML = '<div data-sequence-plot></div><p class="model-source" data-sequence-caption></p>'+
        '<div class="model-buttons" data-sequence-steps></div><details><summary>Starting positions in inches</summary>'+
        '<ul class="model-distances"></ul></details>';
      const area = map.firstChild, caption = area.nextSibling, steps = map.querySelector("[data-sequence-steps]");
      function view(frame,label) {
        area.innerHTML = plot(scene,terrain,plan,frame);
        caption.textContent = label;
      }
      view(null,"1″ grid · 1 solid path, 2 dotted. Dashed bases mark proposed finishes. E = enemy, F = another friendly.");
      function addPosition(label,pos) {
        const li = map.ownerDocument.createElement("li");
        li.textContent = label+" · "+pos.map(x => +x.toFixed(2)).join(", ");
        map.querySelector("ul").append(li);
      }
      addPosition("Marker",trial.objective.pos);
      for (const u of [own,...allies,...foes]) for (const m of root.WHGameScreen.discs(u))
        addPosition(u.unitName+" #"+m.n,m.pos);
      const name = "sequence-"+(++serial);
      quiz.innerHTML = '<fieldset><legend>Which sequence clears both routes'+
        (plan.window === "clear" ? "" : " and covers the marker at the chosen check")+'?</legend>'+
        '<div class="model-buttons">'+Object.entries(choices).map(([id,label]) =>
          '<label><input data-sequence-guess type="radio" name="'+name+'" value="'+id+'">'+label+'</label>').join("")+
        '</div></fieldset><button type="button" data-sequence-reveal disabled>Reveal both sequences</button>';
      const button = q("reveal"), guess = () => quiz.querySelector("input:checked")?.value;
      quiz.onchange = () => { button.disabled = !guess(); };
      button.onclick = () => {
        if (!quiz.contains(button)) return;
        if (button.hasAttribute("data-sequence-reset")) { start();q("guess").focus({preventScroll:true});return; }
        if (!guess()) return;
        quiz.querySelector("fieldset").disabled = true;
        button.removeAttribute("data-sequence-reveal");
        button.dataset.sequenceReset = "";
        button.textContent = "Try again";
        function line(text) {
          const p = host.ownerDocument.createElement("p");
          p.textContent = text;
          result.append(p);
          return p;
        }
        const {answer,time,initial} = trial;
        line((answer === guess() ? "Correct. " : "Recheck the order. ")+choices[answer]+".").dataset.sequenceAnswer = answer;
        const count = frame => frame.count === null ? "unknown" : frame.count;
        const first = route => route.steps.length ? count(route.steps[0]) : "blocked";
        const opening = "After one order · "+first(trial.ab)+" bases with unit 1 first, "+
          first(trial.ba)+" with unit 2 first.";
        const {ab,ba} = trial;
        function difference() {
          if (ab.missed === "start") return "Both miss the Command check before either unit moves.";
          if (!ab.steps.length || !ba.steps.length) {
            if (!ab.steps.length && !ba.steps.length) return "Both opening moves are blocked.";
            const unit = ab.steps.length ? 2 : 1;
            return "Unit "+unit+" cannot go first. "+(answer === "neither" ?
              "The reverse order also fails a check." : "Moving unit "+(3-unit)+" first clears its way.");
          }
          if (plan.window === "each" && (!ab.steps[0].count || !ba.steps[0].count))
            return opening+" Coverage is required after each order.";
          if (ab.blocked && ba.blocked) return "Both opening moves are clear. Both second moves are blocked.";
          if (ab.blocked || ba.blocked) {
            const blocked = ab.blocked || ba.blocked;
            return "Both opening moves are clear. Moving unit "+n(ab.blocked ? "a" : "b")+
              " first blocks unit "+n(blocked)+" on the second move.";
          }
          return opening+" "+(answer === "both" ? "Both pass the selected checks." :
            "Both finish without the required coverage.");
        }
        line(difference()).dataset.sequenceDifference = "";
        const threat = row => row.ways == null ? "unknown" : row.ways+"/36";
        function show(frame,label) {
          const pick = map.ownerDocument.createElement("button");
          pick.type = "button"; pick.textContent = label;
          pick.onclick = () => {
            for (const b of steps.children) b.setAttribute("aria-pressed",String(b === pick));
            view(frame,label+" · Bases in range "+count(frame)+" (1 – "+count(frame.a)+", 2 – "+count(frame.b)+")."+
              (plan.foeId ? " Enemy rolls reaching 1 – "+threat(frame.a)+", 2 – "+threat(frame.b)+"." : "")+
              " Gold ring shows marker range.");
          };
          steps.append(pick);
          return pick;
        }
        show(initial,"Start").click();
        for (const id of ["ab","ba"]) {
          const route = trial[id];
          const counts = [initial,...route.steps].map(count).join(" → ");
          const why = (route.missed ? (route.missed === "start" ? "No coverage before movement. " :
            "No coverage after unit "+n(route.missed)+". ") : "")+
            (route.blocked ? "Unit "+n(route.blocked)+" blocked. "+route.why : route.passed ? "Pass." : "");
          line(choices[id]+" · Bases in range "+counts+". "+why);
          for (const [i,frame] of route.steps.entries())
            show(frame,i ? choices[id] : "After "+n(frame.unit));
        }
        if (plan.foeId) {
          for (const [key,id] of [["a","ab"],["b","ba"]]) {
            const row = (trial[id].steps[0] || trial[id === "ab" ? "ba" : "ab"].steps[1])?.[key];
            const start = initial[key], name = start.snapshot.unitName;
            const change = !row ? "No clear route." : start.ways == null || row.ways == null ?
              "Exposure unresolved. "+(row.exposureReason || start.exposureReason) :
              (row.ways > start.ways ? "More exposed." : row.ways < start.ways ? "Less exposed." : "Same exposure.")+
                " Enemy rolls reaching it "+threat(start)+" → "+threat(row)+".";
            line("Unit "+n(key)+" · "+name+" · "+change).dataset.sequenceRisk = key;
          }
          line("One fixed enemy · "+q("foe").selectedOptions[0].textContent+
            ". Plain 2D6 distance only. Check charge eligibility, intervening moves and reactions separately.").className = "model-source";
        }
        const turns = k => k === 1 ? "one enemy turn" : k+" enemy turns";
        line((time.consecutive ? (time.consecutive === "own" ? "You get" : "They get")+" consecutive turns. " : "")+
          "This order leaves "+turns(time.replies)+" before your next turn. "+(time.between ?
          "Assume the board stays unchanged through "+turns(time.between)+" for this check. " : "")+
          "Coverage alone cannot establish control or points.").className = "model-source";
        line("If your first unit cannot finish its move, who can cover the marker or keep the lane open?");
        const change = api.alternative(scene,terrain,plan,answer);
        if (change) {
          const {field,value} = change;
          const how = field === "window" ? (value === "end" ? "Check only at turn end" : "Check after each move") :
            "Unit "+n(field[0])+" · "+(field.endsWith("bend") ? "go straight" : value ? "move "+value+"″" : "hold");
          const message = line(how+" → "+choices[change.answer]+". ");
          const again = host.ownerDocument.createElement("button");
          again.type = "button";
          again.dataset.sequenceChange = field;
          again.textContent = "Try this change";
          again.onclick = () => {
            if (!result.contains(again)) return;
            q(field).value = value;
            start();
            q("guess")?.focus({preventScroll:true});
          };
          message.append(again);
        }
        if (actions?.saveSequence) {
          const save = host.ownerDocument.createElement("button");
          save.type = "button";
          save.textContent = "Save sequence";
          save.dataset.sequenceSave = "";
          result.append(save);
          const note = line("");
          save.onclick = () => {
            if (!save.isConnected || !result.contains(save) || save.disabled) return;
            const input = api.normalizePlan({kind:"sequence",unitId:own.unitId,trial:{version:1,...plan}},own.game);
            save.disabled = !!actions.saveSequence(input);
            note.textContent = save.disabled ? "Reopen from Games → Saved sequences. "+(root.WHRecord?.savedLabel?.() || "") :
              "Unable to save. Check the replay and your coaching record.";
          };
        }
      };
    }
    for (const el of host.querySelectorAll("select")) el.onchange = start;
    return start() !== false;
  }
  root.WHGameSequenceView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
