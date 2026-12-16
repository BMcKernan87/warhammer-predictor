/* Optional post-commit scoring exercise. The revealed frame can supply the
 * current round and turn. No later result contributes to a calculation. */
(function (root) {
  "use strict";
  function mount(host,context,initialFacts = {},onChange) {
    host.replaceChildren();
    const api = root.WHGameCheckpoint, initial = api.compare(context);
    if (!initial) { host.textContent = "Choose one recorded marker to compare."; return; }
    const {game,objective} = initial, aos = game === "aos", mission = api.missions[game];
    const source = context.scene.own, observed = context.observed;
    const saved = api.normalizeFacts(initialFacts ?? {},game,source);
    if (!saved) {
      host.textContent = "These assumptions need the original formation and scoring inputs.";
      return {read:() => null};
    }
    const stat = aos ? "Control" : "OC";
    const owner = {own:"You",enemy:"Opponent",neutral:"Neither"};
    const doc = host.ownerDocument;
    const make = (tag,text) => {
      const el = doc.createElement(tag);
      if (text != null) el.textContent = text;
      return el;
    };
    const note = text => {
      const p = make("p",text);
      p.className = "model-source";
      return p;
    };
    host.append(note("Practice only · Apply "+mission+" to "+objective.name+
      " on a five-marker layout. Keep other holdings fixed. The recording supplies base geometry."));
    const buttons = make("div"), example = make("button","Try round 2 example"), reset = make("button","Clear");
    buttons.className = "model-buttons";
    example.type = reset.type = "button";
    example.dataset.checkpointExample = reset.dataset.checkpointReset = "";
    buttons.append(example,reset);
    if (observed) {
      const {round,phase,turn,kind} = observed;
      const label = ["A","B"].includes(turn) ? "Side "+turn : "Turn unknown";
      const timing = note(["Recorded",observed.mission || "Mission unknown",round ? "R"+round : "Setup",label,phase]
        .filter(Boolean).join(" · ")+(observed.mission !== mission ? ". The scoring exercise uses a separate scenario." : "."));
      timing.dataset.checkpointObserved = "";
      host.append(timing);
      // The source phase names the action just completed. In particular,
      // a closed Command or a recorded score is no invitation to score twice.
      const command = !aos && phase === "command" && kind && kind !== "phase-end" && round >= 2 && round <= 4;
      const phases = aos ? ["start","hero","movement","shooting","charge","combat"] :
        ["command","movement","shooting","charge","fight"];
      if (Number.isInteger(round) && round >= 1 && round <= 5 && ["A","B"].includes(turn) &&
          turn === source.side && phases.includes(phase) && kind !== "score" &&
          (phase !== "command" || kind) && !(kind === "phase-end" && phase === "fight")) {
        const check = make("button","Test round "+round+" · "+(command ? "Command end" : "Turn end"));
        check.dataset.checkpointTiming = "";
        check.type = "button";
        check.onclick = () => {
          form.mission.value = mission;
          form.round.value = round;
          form.turn.value = "own";
          form.window.value = command ? "command" : "own-end";
          settings.open = true;
          draw();
        };
        buttons.prepend(check);
      }
    }
    const settings = make("details"), summary = make("summary","Set scoring assumptions"), fields = make("div");
    fields.className = "route-pickers";
    settings.dataset.checkpointOptions = "";
    settings.append(summary,fields);
    const form = {};
    function field(key,title,options) {
      const label = make("label",title), input = make(typeof options === "number" ? "input" : "select");
      input.setAttribute("data-checkpoint-"+key.toLowerCase(),"");
      if (typeof options === "number") {
        input.type = "number";
        input.min = "0";
        input.max = options;
        input.step = "1";
        input.inputMode = "numeric";
        input.placeholder = "Unknown";
      } else {
        input.add(new root.Option("Unknown",""));
        for (const [key,text] of Object.entries(options)) input.add(new root.Option(text,key));
      }
      form[key] = input;
      label.append(input);
      fields.append(label);
    }
    field("mission",aos ? "Battleplan" : "Primary",{[mission]:mission});
    field("round","Round",{1:"1",2:"2",3:"3",4:"4",5:"5"});
    field("turn","Whose turn?",{own:"Your unit’s side",enemy:"Opponent"});
    field("window","Check at",aos ? {"own-end":"Turn end"} : {command:"Command end","own-end":"Turn end"});
    field("active","Marker",{yes:"Active",no:"Inactive"});
    if (aos) {
      field("status","Your unit",{assigned:"Assigned here",elsewhere:"Assigned elsewhere"});
      field("prior","Previous holder",owner);
    } else {
      field("status","Your unit",{eligible:"Eligible",shocked:"Battle-shocked"});
      field("secured","Secured by",owner);
    }
    field("perModel","Default "+stat+" per base",100);
    field("otherFriendly","Other friendly "+stat,1000);
    field("enemy","Enemy "+stat,1000);
    field("ownElsewhere","Other markers held by you",4);
    field("enemyElsewhere","Other markers held by opponent",4);
    if (!aos) {
      field("priorTotal","Primary VP so far",45);
      field("priorRound","Of those, this round",15);
    }
    settings.append(note("Set a default for eligible bases. Enter totals at this marker for everyone else. "+
      (aos ? "Check assignments, twists and priority separately. No battle tactics or modifiers are added." :
        "Check Battle-shock and secured status at the chosen window. Excludes battle-end bonuses and secondaries.")));
    const models = make("details"), entries = [];
    models.dataset.checkpointBases = "";
    models.append(make("summary","Adjust individual bases"),note(
      "These settings follow the same living models through every plan. Only bases in range count. "+
      (aos ? "A unit assigned elsewhere contributes zero." : "A Battle-shocked unit contributes zero.")));
    for (const [i,m] of source.models.entries()) {
      if (!(m.hp > 0)) continue;
      const badge = i+1, group = make("div"), title = make("label","Base #"+badge);
      const mode = make("select"), value = make("input"), custom = make("label","#"+badge+" "+stat);
      mode.dataset.checkpointBase = value.dataset.checkpointValue = badge;
      for (const [key,label] of [["","Unit default"],["excluded","Excluded"],["unknown","Unknown"],["custom","Set value"]])
        mode.add(new root.Option(label,key));
      value.type = "number";
      value.min = "0";
      value.max = "100";
      value.step = "1";
      value.inputMode = "numeric";
      value.placeholder = "Unknown";
      group.className = "route-pickers";
      title.append(mode);
      custom.append(value);
      group.append(title,custom);
      models.append(group);
      entries.push({id:m.id,badge,mode,value,custom});
    }
    settings.append(models);
    const assumptions = note(""), results = make("div");
    assumptions.dataset.checkpointFacts = "";
    results.dataset.checkpointResults = "";
    results.setAttribute("role","status");
    host.append(buttons,settings,assumptions,results);

    function inputs() {
      const facts = {};
      for (const [key,input] of Object.entries(form)) {
        if (input.validity.badInput) return null;
        if (input.value === "") continue;
        facts[key] = input.type === "number" || key === "round" ? Number(input.value) :
          key === "active" ? input.value === "yes" : input.value;
      }
      for (const {id,mode,value} of entries) {
        if (!mode.value) continue;
        if (mode.value === "custom" && value.validity.badInput) return null;
        const effective = mode.value === "excluded" ? "excluded" :
          mode.value === "custom" && value.value !== "" ? Number(value.value) : null;
        (facts.overrides ||= []).push({id,value:effective});
      }
      return facts;
    }
    const read = () => api.normalizeFacts(inputs(),game,source);
    function draw(edit=true) {
      for (const {custom,mode} of entries) custom.hidden = mode.value !== "custom";
      const facts = inputs(), normalized = api.normalizeFacts(facts,game,source);
      if (edit) onChange?.(normalized);
      results.replaceChildren();
      if (!facts) {
        assumptions.textContent = "Check incomplete numbers before comparing.";
        reset.disabled = false;
        return;
      }
      const loaded = Object.keys(facts).length > 0;
      reset.disabled = !loaded;
      const value = key => form[key].selectedOptions?.[0]?.textContent || form[key].value || "?";
      assumptions.textContent = loaded ?
        [value("mission"),"R"+value("round"),value("turn"),value("window")].join(" · ")+". "+
        value("active")+" · "+value("status")+" · "+value("perModel")+" "+stat+" per base. "+
        "Other friendly "+value("otherFriendly")+" vs enemy "+value("enemy")+". "+
        (aos ? "Previous holder · "+value("prior") : "Secured by · "+value("secured"))+". "+
        "Other markers · "+value("ownElsewhere")+" vs "+value("enemyElsewhere")+"."+
        (aos ? "" : " Previous primary · "+value("priorTotal")+" VP ("+value("priorRound")+" this round).") :
        "Choose the example or enter assumptions to check control and VP.";
      if (facts.overrides) assumptions.append(" Model adjustments · "+facts.overrides.map(({id,value}) =>
        "#"+entries.find(e => e.id === id).badge+" "+(value ?? "unknown")).join(", ")+".");
      if (!normalized) assumptions.append(" Check the totals and input limits before saving.");
      const {rows} = api.compare(context,facts);
      const badges = list => "#"+list.join(", #");
      for (const [index,row] of rows.entries()) {
        const card = make("p");
        card.dataset.checkpointRow = index;
        card.append(make("strong",row.label));
        if (row.count != null) {
          card.append(" · "+row.count+" in range"+(row.count ? " ("+badges(row.badges)+")" : "")+".");
          if (facts.overrides && row.parts?.length)
            card.append(" "+stat+" by base · "+row.parts.map(p => "#"+p.badge+" "+
              (p.excluded ? "excluded" : p.value ?? "unknown")).join(", ")+".");
          if (row.contribution != null) card.append(" Unit "+stat+" "+row.contribution+".");
          if (row.own != null) card.append(" Total "+row.own+" vs "+row.enemy+".");
          if (row.owner) card.append(" Holder · "+owner[row.owner]+(row.own === row.enemy ?
            (aos ? " on previous control." : " on the tie check.") : "."));
          if (row.vp != null) {
            card.append(" "+row.mine+" markers to "+row.theirs+". ",make("strong",row.vp+" VP"),
              row.capped ? " after the cap." : ".");
            if (index && rows[0].vp != null) {
              const diff = row.vp-rows[0].vp;
              card.append(diff ? " "+(diff > 0 ? "+" : "")+diff+" VP vs "+rows[0].label+"." : " Same VP as "+rows[0].label+".");
            }
          }
        }
        if (row.reason && (loaded || row.count == null)) card.append(" "+row.reason);
        results.append(card);
        if (row.need != null) results.append(note("Needs "+row.need+" more "+stat+
          (row.outright ? " for an outright lead. Check the tie rule for equal totals." : " to take this marker.")+
          (row.gain == null ? "" : row.gain ? " Taking it adds "+row.gain+" VP." : " Taking it adds no VP at this check.")));
        if (row.tieCheck) results.append(note("Without "+badges(row.tieCheck)+" contributing, the marker is tied. "+
          (aos ? "Check its previous holder." : "Check who secured it.")));
        for (const change of new Set([row.controlChange,row.pointsChange])) {
          if (!change) continue;
          const impact = note("Without "+badges(change.badges)+" contributing, the total falls to "+change.total+
            " vs "+row.enemy+". Holder · "+owner[change.owner]+
            (change.vp == null ? "." : change.vp === row.vp ? ". No VP change." : ". The award drops to "+change.vp+" VP."));
          impact.dataset.checkpointImpact = index;
          results.append(impact);
        }
      }
      const lead = rows.find(row => row.forLead != null)?.forLead;
      if (lead != null) results.append(note(lead ? "To lead outright here, this unit needs "+lead+
        " eligible "+(lead === 1 ? "base" : "bases")+" in range at "+facts.perModel+" "+stat+" each." :
        "Other friendly units already lead at this marker."));
      if (rows.some(row => row.vp != null)) results.append(note(aos ?
        "Your turn end · 3 VP for at least one, 3 more for two or more, and 4 more for holding more than the opponent." :
        facts.window === "command" ? "Command end · 5 VP for two or more, plus 4 for holding more than the opponent." :
        "Turn end · 4 VP for three or more."+(facts.round === 5 ? " Round 5 also includes the Command check." : "")));
    }

    function load(values,edit=true) {
      for (const [key,input] of Object.entries(form))
        input.value = key === "active" && typeof values.active === "boolean" ? (values.active ? "yes" : "no") : values[key] ?? "";
      for (const {id,mode,value} of entries) {
        const setting = values.overrides?.find(o => o.id === id);
        mode.value = !setting ? "" : setting.value === "excluded" ? "excluded" : setting.value === null ? "unknown" : "custom";
        value.value = mode.value === "custom" ? setting.value : "";
      }
      draw(edit);
    }
    example.onclick = () => load({mission,round:2,turn:"own",window:aos ? "own-end" : "command",active:"yes",
      status:aos ? "assigned" : "eligible",prior:"neutral",secured:"neutral",perModel:1,otherFriendly:0,enemy:1,
      ownElsewhere:1,enemyElsewhere:1,priorRound:0,priorTotal:0});
    reset.onclick = () => { load({}); example.focus({preventScroll:true}); };
    settings.oninput = settings.onchange = e => { e.stopPropagation(); draw(); };
    load(saved,false);
    return {read};
  }
  root.WHGameCheckpointView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
