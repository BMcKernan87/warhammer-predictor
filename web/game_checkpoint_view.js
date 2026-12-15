/* Optional post-commit scoring exercise. No turn, control or mission facts
 * are inferred from the outcome of the recorded game. */
(function (root) {
  "use strict";
  function mount(host,context) {
    host.replaceChildren();
    const api = root.WHGameCheckpoint, initial = api.compare(context);
    if (!initial) { host.textContent = "Choose one recorded marker to compare."; return; }
    const {game,objective} = initial, aos = game === "aos", mission = api.missions[game];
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
      " on a five-marker layout. Keep other holdings fixed. The recording supplies only the bases in range."));
    const buttons = make("div"), example = make("button","Try round 2 example"), reset = make("button","Clear");
    buttons.className = "model-buttons";
    example.type = reset.type = "button";
    example.dataset.checkpointExample = reset.dataset.checkpointReset = "";
    buttons.append(example,reset);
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
    field("perModel",stat+" per base",100);
    field("otherFriendly","Other friendly "+stat,1000);
    field("enemy","Enemy "+stat,1000);
    field("ownElsewhere","Other markers held by you",4);
    field("enemyElsewhere","Other markers held by opponent",4);
    if (!aos) {
      field("priorTotal","Primary VP so far",45);
      field("priorRound","Of those, this round",15);
    }
    settings.append(note("Use one effective value per eligible base in this unit. Enter totals at this marker for everyone else. "+
      (aos ? "Check assignments, twists and priority separately. No battle tactics or modifiers are added." :
        "Check Battle-shock and secured status at the chosen window. Excludes battle-end bonuses and secondaries.")));
    const assumptions = note(""), results = make("div");
    assumptions.dataset.checkpointFacts = "";
    results.dataset.checkpointResults = "";
    results.setAttribute("role","status");
    host.append(buttons,settings,assumptions,results);

    function draw() {
      const facts = {};
      for (const [key,input] of Object.entries(form)) {
        if (input.value === "") continue;
        facts[key] = input.type === "number" || key === "round" ? Number(input.value) :
          key === "active" ? input.value === "yes" : input.value;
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
      const {rows} = api.compare(context,facts);
      results.replaceChildren();
      for (const [index,row] of rows.entries()) {
        const card = make("p");
        card.dataset.checkpointRow = index;
        card.append(make("strong",row.label));
        if (row.count != null) {
          card.append(" · "+row.count+" in range"+(row.count ? " (#"+row.badges.join(", #")+")" : "")+".");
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

    function load(values) {
      for (const [key,input] of Object.entries(form)) input.value = values[key] ?? "";
      draw();
    }
    example.onclick = () => load({mission,round:2,turn:"own",window:aos ? "own-end" : "command",active:"yes",
      status:aos ? "assigned" : "eligible",prior:"neutral",secured:"neutral",perModel:1,otherFriendly:0,enemy:1,
      ownElsewhere:1,enemyElsewhere:1,priorRound:0,priorTotal:0});
    reset.onclick = () => { load({}); example.focus({preventScroll:true}); };
    fields.oninput = fields.onchange = e => { e.stopPropagation(); draw(); };
    draw();
  }
  root.WHGameCheckpointView = {mount};
})(typeof globalThis !== "undefined" ? globalThis : this);
