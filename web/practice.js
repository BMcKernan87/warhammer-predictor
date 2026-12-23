/* Local, outcome-hidden decision practice. Geometry and hypothetical outcomes
 * are exercises. Calculations come from the same planners as the Tactics tab. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const M = () => root.WHMission || (node && require("./mission_planner.js"));
  const T = () => root.WHTactics || (node && require("./tactics.js"));
  const A = () => (root.WHAoS || (node && require("./aos_play.js")))?.tactics;
  const esc = x => String(x ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const pct = p => (100 * p).toFixed(1) + "%";
  const clean = (x, n=300) => (typeof x === "string" ? x.trim().slice(0,n) : "");
  const validGame = g => g === "40k" || g === "aos";
  const contract = () => root.WHScenarioContract || (node && require("./scenario_contract.js"));
  const blocked = c => c?.benchmark || c?.setup?.benchmark || (typeof benchmarkMode === "function" && benchmarkMode());
  // Fingerprint identical positions across revisits without saving an army or a prompt.
  function fingerprint(s) {
    let h = 2166136261;
    for (let i=0; i<s.length; ++i) h = Math.imul(h ^ s.charCodeAt(i),16777619);
    return (h>>>0).toString(36);
  }
  function names(units, patterns) {
    const u = units.filter(x => x && x.name);
    const labels = u.map((x,i) => u.filter(y=>y.name===x.name).length>1 ? x.name+" #"+u.slice(0,i+1).filter(y=>y.name===x.name).length : x.name);
    // Reserve exact matches before falling back to other available units.
    const used = new Set();
    function first(p) {
      const j = u.findIndex((x,i) => !used.has(i) && p.test(x.name));
      if (j<0) return null;
      used.add(j);
      return labels[j];
    }
    return patterns.map(first).map(x=>x || first(/./));
  }
  const compare = (a,b) => a===b?2:a>b?0:1;
  function battle(c, add) {
    const s=c.setup||{}, m=M();
    if(!m) return;
    const pair=m.pair(c.deck,s.ma,s.mb);
    const selected=pair.status==="selected" && pair.possibilities[0];
    const side=c.side==="B"?"B":"A", other=side==="B"?"A":"B";
    const owner=selected?.[side], foe=selected?.[other];
    const [anchor,guard,backup] = names(c.own,[/Immortals/i,/Wraiths/i,/Hexmark/i]);
    const [raider,centre] = names(c.own,[/Stormboyz/i,/\bBoyz\b/i]);
    const [screen] = names(c.enemy,[/Immortals|Gretchin/i]);
    const score = (mission,home,flank,mid=1) => {
      const n=flank+mid;
      return m.evaluate({mission,round:3,window:"command",priorTotal:12,priorRound:0,
        facts:{home,own:home+n,nonHome:n,nonHomes:n,enemyTerritory:0,central:mid,expansion:flank,opp:2}});
    };
    const when="Round 3, end of the scoring player’s Command phase. They have 12 primary VP so far, none this round. Up to 15 VP remain this round.";
    const primary=owner || "Battlefield Dominance";
    const label=owner ? primary : primary+" practice only · the matchup mission is still open";
    const hold=score(primary,1,0);
    for (const relief of [0,1]) {
      const move=score(primary,relief,1), missing=hold.awarded==null || move.awarded==null;
      const unknown=[...new Set([...(hold.unsupported||[]),...(move.unsupported||[]),...(move.missing||[]).map(k=>m.fields[k])])];
      const why=missing ? "The current planner leaves part of this comparison open. "+(unknown.join(" · ") || "Check the printed mission card.") :
        "Stay for "+hold.awarded+" VP or move for "+move.awarded+" VP. "+(primary==="Battlefield Dominance"?
        "Score 3 per marker plus 2 per non-home marker while holding home.":
        hold.details.map((d,i)=>d.label+" gives "+d.raw+" vs "+move.details[i].raw+" VP").join(". ")+".");
      add("Scoring","Should you leave home?",label+". "+when+" Keep "+(guard||"one group")+" in the centre. "+(anchor||"A second group")+" can stay at home or take an empty neutral flank. Your opponent holds two other markers. Control lasts through scoring.",
        relief?"Assume "+(backup||"a hypothetical replacement")+" can now guarantee home control if you leave. Which scores more?":"Home is lost if you leave. Which scores more?",
        ["Keep the home unit in place","Move it to the flank","Equal primary VP","A scoring condition is unresolved"],
        missing?3:compare(hold.awarded,move.awarded),why,
        "Identify a replacement before moving. Can "+(screen||"the opponent")+" remove it before scoring?",relief);
    }
    // Denial is measured against the opponent's own primary, which can differ.
    const target=foe || "Battlefield Dominance";
    const full=score(target,1,1).awarded, home=score(target,0,1).awarded, middle=score(target,1,1,0).awarded;
    if ([full,home,middle].some(x=>x==null)) return;
    for(const variant of [0,1]) {
      const p=variant?0.5:1, a=(full-home)*p, b=full-middle;
      add("Denial","Which objective should you contest?",(foe?target:target+" practice mission")+". "+when+" The opponent holds home, centre and a neutral flank. You hold two other markers. You can make one of theirs neutral. A failed attempt changes nothing.",
        (variant?"A screen cuts the home play to a one-in-two chance. Centre is certain.":"Either play is certain.")+" Which denies more VP on average?",
        [(raider||"One group")+" contests their home",(centre||"Another group")+" contests centre","Equal expected denial"],
        compare(a,b),"The opponent starts at "+full+" VP for this check. Losing home leaves "+home+". Losing centre leaves "+middle+". Expected denial is "+p+" × "+(full-home)+" = "+a+" VP at home against "+b+" VP at centre.",
        "Check whether the safer swing is enough. If a small swing cannot close the gap, reconsider how much risk to take.",variant);
    }
  }
  function sigmar(c,add) {
    const t=A(), plan=c.battleplan || "Into the Fire", clauses=c.deck?.battleplans?.[plan]?.scoring;
    if (!t) return;
    const [fast,hold]=names(c.own,[/Gore.gruntas|Blood Knights/i,/Ardboyz|Skeletons/i]);
    const [threat]=names(c.enemy,[/Blood Knights|Gore.gruntas/i]);
    if (clauses?.length) for(const v of [0,1]) {
      const r=t.compareScoring(clauses,{mine:2,theirs:1,tactics:0},{mine:2,theirs:2,tactics:v||null});
      const unresolved=[...new Set([...r.A.unresolved,...r.B.unresolved])];
      add("Scoring","Can you rank the two plans?",plan+(c.battleplan?"":" · practice battleplan")+". At the end of your turn, plan one controls two objectives to their one with no tactics completed. Plan two leaves each side two objectives. Assume eligibility for one battle tactic on the second line.",
        (v?"You confirm plan two completes one tactic.":"The tactic result for plan two is unknown.")+" Comparing this turn alone, which plan can you rank higher?",
        ["Plan one","Plan two","They tie","Further scoring facts needed"],
        unresolved.length?3:compare(r.A.vp,r.B.vp),"Known scores are "+r.A.vp+" and "+r.B.vp+" VP. "+(unresolved.length?"Check the missing facts. "+unresolved.join(" · "):"Plan two counts the completed tactic. "+r.B.lines.join(", ")+"."),
        "Before committing "+(fast||"your mobile unit")+", check who can counterattack if your opponent takes the next turn.",v);
    }
    for (const v of [0,1,2]) {
      const swing=v===2?2:5;
      add("Priority","Commit or keep a second line?","You have a choice in the last activation of the round. "+(fast||"Your mobile unit")+" can commit for 2 extra VP or stay behind "+(hold||"a screen")+". If the opponent acts next, "+(threat||"an enemy group")+" can punish that commitment for a "+swing+" VP swing. Holding the second line prevents it.",
        (v===1?"Assume you take the next turn and can withdraw safely.":"Assume the opponent takes the next turn and punishes the exposed unit.")+" Which plan gives the better net result through that reply?",
        ["Commit now","Keep a second line"],v===1?0:1,
        v===1?"The extra 2 VP stay yours under this priority outcome.":v===2?"Committing gains 2 and the reply costs 2, so both plans net the same. Either answer is right here; pick the one that leaves the better position for next round.":"Committing gains 2 but costs 5. Keeping the second line is 3 VP better.",
        "Rehearse both priority outcomes. These VP swings are hypothetical. Check your battleplan, battle tactics and legal commands before committing.",v,
        "",v===2?{accepted:[0,1],tie:true}:null);
    }

  }
  function cases(c) {
    if(!validGame(c.game)||blocked(c)) return [];
    const out=[], own=c.own||[], enemy=c.enemy||[], aos=c.game==="aos";
    function add(skill,title,scene,question,choices,answer,why,cue,variant,source,extra) {
      const id="v1-"+fingerprint(JSON.stringify([c.game,c.side,skill,scene,question,choices,answer,why]));
      out.push({id,skill,title,scene,question,choices,answer,why,cue,variant,source:source||SOURCES[skill]||"",...(extra||{})});
    }
    (aos?sigmar:battle)({...c,own,enemy},add);
    // Phase 2 R3: kill-or-score exercises with stated numbers.
    (root.WHMissionCases || (node ? require("./mission_cases.js") : null))?.add({...c,own,enemy},add);
    const [hammer]=names(own,[/Meganobz|Skorpekh|Gore.gruntas|Blood Knights/i]);
    const [target]=names(enemy,[/Wraiths|Boyz|Gore.gruntas|Blood Knights/i]);
    const odds = aos ? A()?.chargeChance : T()?.chargeChance;
    const delivery = root.WHDelivery || (node && require("./delivery.js"));
    const hasNaz = !aos && delivery?.nazFight && own.some(u=>/Meganobz/i.test(u.name) &&
      /Nazdreg/i.test([u.name,...(u.leaders||[])].join(" ")));
    if(hasNaz) {
      // Labelled reference profiles. Never present these as a calculation on a pasted loadout.
      const fight = fighters => delivery.nazFight({fighters,target:"term"});
      const three = fight(3), five = fight(5);
      for (const v of [0,1]) {
        const d=v?7:9, x=delivery.sequence(d,"none",three), y=delivery.sequence(9,"none",five);
        add("Delivery","Which Nazdreg group can clear the marker?",
          "Reference exercise. Five standard Terminators face Nazdreg with three or five twin-killsaw Meganobz. Everyone fights after charging. Riled, Bully Boyz and Green Tide apply, with no CP, Ghaz bonus, shooting or defensive reactions.",
          "Three need a "+d+"+ charge and five need a 9+. Which group is more likely to reach combat and clear all five?",
          ["Nazdreg with three","Nazdreg with five","Equal chance"],compare(x.overall,y.overall),
          "Three have "+pct(x.contact)+" contact × "+pct(three.chance)+" wipe on contact = "+pct(x.overall)+" overall. Five have "+pct(y.contact)+" × "+pct(five.chance)+" = "+pct(y.overall)+".",
          "Squad size does not set the charge distance. Measure staging space before paying for more bodies.",v);
      }
    } else if (odds) for(const v of [0,1]) {
      const d=v?7:9,p=odds(d);
      const chance=p*0.8;
      add("Delivery","Can you finish the job?",(hammer||"A melee unit")+" must charge "+(target||"the target")+" on a clear path. Assume an 80% chance of clearing the marker after contact for this exercise. No other movement, modifiers, reactions or rerolls.",
        "The measured distance is "+d+"″. Which is closest to your chance of making the charge and clearing the marker?",
        ["About 22%","About 47%","About 80%"],Math.abs(chance-0.22)<Math.abs(chance-0.47)?0:1,
        "A "+d+"+ on two dice succeeds "+pct(p)+" of the time. Multiply by the assumed 80% for "+pct(chance)+" overall. "+(aos?"Finish within ½″ of the target.":"The target must be within the rolled charge distance."),
        "Measure the approach before buying more damage. Recheck terrain, placement and how many models can actually fight.",v,"",{groupNames:[hammer]});
    }
    const [home,mobile,free]=names(own,[/Gretchin|Immortals|Skeletons|Ardboyz/i,/Gretchin|Ophydian|Fell Bats|Gore.gruntas/i,/Nobz|Hexmark|Blood Knights/i]);
    for (const v of [0,1]) {
      add("Roles","Can every job be covered?",(home||"Your first unit")+" must hold home. "+(mobile||"The second unit")+" must screen a different lane. A third, distant marker needs a unit this turn. All three jobs are simultaneous. Everyone else is committed.",
        (v?"Free up "+(free||"a hypothetical third group")+" to reach the distant marker.":"No other group can reach the marker.")+" Can you cover all three locations?",
        ["Yes","No"],v?0:1,
        v?"The replacement covers the third job and the screen stays in place.":"The same unit cannot screen one lane and hold a separate marker at the same time.",
        "A role rating describes a capability. Count available groups at the required time and place.",v,"",{groupNames:[home,mobile,...(v?[free]:[])]});
    }
    if (!aos && T()?.heroic) for (const v of [0,1]) {
      const check = T().heroic({mode:"leap",phase:"opponent-charge-end",reactingPlayer:true,
        unengaged:true,onTable:true,battleShocked:false,vehicle:false,rapidDisembarked:false,
        cp:1,distance:5,targetCharged:!v,alreadyUsed:false,pathLegal:true});
      add("Counterplay","Can you intervene?","End of the opponent’s Charge phase. You have 1 CP and an unused Heroic Intervention. Your non-vehicle unit is on the table, unengaged, not Battle-shocked and did not rapidly disembark. The target is 5″ away with a legal path.",
        (v?"The target did not charge.":"The target made a charge move this phase.")+" Can you choose Leap to Defend against it under the base rule?",
        ["Yes","No"],check.status==="eligible"?0:1,check.reason,
        "Keep track of which unit made a charge move. A different option may have a different CP cost and distance limit.",v);
    }
    if(!aos&&/^necrons$/i.test(c.ownName||""))reanimation(add);
    if(aos)commit(c,own,enemy,add);
    if(aos)sigmarCourse(c,own,enemy,add);else fortyCourse(c,own,enemy,add);
    (root.WHCurriculum || (node && require("./curriculum.js")))?.construction?.(c.game,add);
    timing(c,add);
    sequence(c,add);
    const boards=root.WHBoardLessons||(node&&require("./board_lessons.js"));
    if(boards)boards.cases(c,add);
    // Every case passes the scenario contract (scenario_contract.js) or is dropped.
    const S=contract();
    return S?S.filter(out,c.contractReport):out;
  }
  // Reference Necron group: a Technomancer leading six Canoptek Wraiths (W4, OC1 and W4, OC2).
  // Exact odds come from the same Command-phase recovery helper as the five-round replay.
  function wraithGroup(){
    const E=root.WHBattleExchange||(node&&require("./battle_exchange.js"));
    const model=(name,W,OC)=>({name,M:"6",T:"5",Sv:"4",inv_sv:"",W:String(W),Ld:"7",OC:String(OC)});
    const unit=(name,n,W,OC,kw)=>({name,keywords:kw,abilities:[{name:"Reanimation Protocols",text:""}],models:[model(name,W,OC)],
      composition:[n+" "+name],points:[{models:n+" models",cost:"0"}],weapons:[]});
    return E?.units({game:"40k",match:{found:[
      {unit:unit("Technomancer",1,4,1,["Infantry","Character"]),models:1,role:"leader",group:1},
      {unit:unit("Canoptek Wraiths",6,4,2,["Beast"]),models:6,role:"bodyguard",group:1}]}})?.[0]||null;
  }
  function reanimation(add){
    const C=root.WHRoundCommand||(node&&require("./round_command.js")),g=C&&wraithGroup();
    if(!g)return;
    for(const v of [0,1]){
      const wounds=v?15:14,args={group:g,wounds,faction:"Necrons"};
      const plain=C.recoveryOdds(args),beam=C.recoveryOdds({...args,beam:true});
      if(!plain||!beam)return;
      const a=plain.ocAtLeast(9),b=beam.ocAtLeast(9);
      const answer=a>0.5?0:b>0.5?1:2;
      const frac=p=>{if(p===1)return "certain";if(p===0)return "no chance";const n=Math.round(p*9),k=n%3===0?3:1;return n/k+" in "+9/k;};
      add("Resources","Is the beam needed here?",
        "Reference exercise. A Technomancer (W4, OC 1) leads six Canoptek Wraiths (W4, OC 2). Three Wraiths and the Technomancer survive, and one Wraith has lost "+(v?"1 wound":"2 wounds")+". On their marker they have 7 OC against 8 enemy OC. Reanimation Protocols restores D3 wounds in your Command phase. The Canoptek Reanimator's beam can add another D3 to this group or to a unit elsewhere. The primary is checked at the end of your Command phase.",
        "Do you need the beam here to be more likely than not to take the marker?",
        ["No · Reanimation alone is enough","Yes · the beam makes it likely","No · even the beam leaves it unlikely"],answer,
        "You need 9 OC, which means a fourth Wraith back. "+(v?"Two wounds repair the injured Wraith and return one more":"Three wounds repair the injured Wraith and return one more")+
        ". Reanimation alone: "+frac(a)+". With the beam: "+frac(b)+". Wounds go to the injured model first, then return a model.",
        "Before spending the beam, count the wounds a model needs to come back. Send it where it changes control, not just where it heals.",v);
    }
  }
  // AoS: an all-or-nothing charge with a stated reward and punishment.
  function commit(c,own,enemy,add){
    const odds=A()?.chargeChance;
    if(!odds)return;
    const melee=/Gore.gruntas|Blood Knights|Dire Wolves|Ardboyz|Vargheists|Kragnos/i;
    const riders=own.filter(u=>melee.test(u.name));
    const labels=names(own,Array(Math.max(1,riders.length)).fill(melee));
    const [foe]=names(enemy,[/Skeletons|Ardboyz|Gretchin|Hobgrot|Wolves/i]);
    for(const rider of labels)for(const v of [0,1]){
      const d=v?7:9,p=odds(d),gain=4,loss=3,ev=p*gain-(1-p)*loss;
      add("Trading","Charge now or hold?",
        "Hypothetical position. "+(rider||"Your fast unit")+" can charge "+(foe||"the unit")+" holding a marker. If the charge succeeds you gain a 4 VP swing. If it fails, the unit is left exposed and you lose a 3 VP swing on their turn. Holding back changes nothing either way. No rerolls or charge modifiers.",
        "The gap is "+d+"″. Which choice gives the better average swing?",
        ["Charge now","Hold back","They are equal"],Math.abs(ev)<1e-9?2:ev>0?0:1,
        "A "+d+"″ charge needs "+Math.ceil(d-0.5)+"+ on 2D6, because you finish within ½″: "+pct(p)+". Average swing = "+pct(p)+" × 4 − "+pct(1-p)+" × 3 = "+(ev>=0?"+":"−")+Math.abs(ev).toFixed(2)+" VP against 0 for holding.",
        "Before you commit, name the swing if it fails. A long charge is only worth it when the reward is far larger than the punishment.",v,"",{groupNames:[rider]});
    }
  }
  // Where each family's answer comes from. Shown with the feedback.
  const SOURCES={
    Scoring:"Mission card on this page and the scoring planner",Denial:"Mission card on this page and the scoring planner",
    Delivery:"Charge odds from 2D6, and the stated outcome after contact",Roles:"Stated position · count of available units",
    Counterplay:"Heroic Intervention check from the core rules (tactics.js)",Timing:"Your matched datasheets",
    Priority:"Stated VP swings · hypothetical",Resources:"Reanimation recovery helper used by the five-round replay",
    Trading:"AoS charge odds (2D6, finish within ½″) and the stated VP swings",
    "Battle-shock":"Battle-shock test from the Command-phase helper (2D6 against Leadership)",
    Reserves:"Strategic reserves and Deep Strike checks from the core rules (tactics.js)",
    Precision:"Precision allocation check from the core rules (tactics.js)",
    Endgame:"Scoring windows from the mission planner, including round five",
    Magic:"Casting and unbinding odds (aos_magic.js), including a double 1 miscast",
    Banish:"Banishing and casting odds (aos_magic.js)",
    Measuring:"Measured on this exact board (board_lessons.js)",
    Deployment:"AoS charge odds (2D6, finish within ½″) after the stated move",
    Movement:"AoS core rule: a unit that runs cannot charge unless a rule says it can",
    Damage:"Attack kernel used by the odds table (hit, wound, rend and save)",
    Commands:"Core command list on this page (Forward to Victory) and AoS charge odds"};
  const Rc=()=>root.WHRoundCommand||(node&&require("./round_command.js"));
  const Ex=()=>root.WHBattleExchange||(node&&require("./battle_exchange.js"));
  const Mg=()=>root.WHMagic||(node&&require("./aos_magic.js"));
  const Ot=()=>root.WHOddsTable||(node&&require("./odds_table.js"));
  const share=p=>pct(p);
  // ---------- 40K course families ----------
  function fortyCourse(c,own,enemy,add){
    const [foe]=names(enemy,[/Boyz|Immortals|Warriors|Gretchin|Intercessors/i]);
    const them=foe||"their unit";
    // Battle-shock: deny a marker by forcing a test.
    const C=Rc(),E=Ex();
    if(C&&E) {
      for(const v of [0,1]){
        const ld=v?6:7;
        const model={name:them,M:"6",T:"4",Sv:"5",inv_sv:"",W:"1",Ld:ld+"+",OC:"2"};
        const g=E.units({game:"40k",match:{found:[{unit:{name:them,keywords:["Infantry"],abilities:[],models:[model],composition:["10 "+them],points:[{models:"10 models",cost:"0"}],weapons:[]},models:10}]}})?.[0];
        if(!g)break;
        let fail=0,known=true;
        for(let a=1;a<=6;a++)for(let b=1;b<=6;b++){const r=C.shock({group:g,wounds:5,shocked:false,dice:[a,b]});if(r.passed==null)known=false;else if(!r.passed)fail++;}
        if(!known)break;
        const p=fail/36,ev=p*5;
        add("Battle-shock","Shoot them below half?",
          "Reference exercise. Ten "+them+" (Leadership "+ld+"+) hold a marker worth 5 VP to them at the end of their next Command phase. Nothing else contests it. Your shooting can either leave exactly five of them, forcing a Battle-shock test in their Command phase, or destroy a different unit for a certain 2 VP. A Battle-shocked unit has no control. Assume they cannot use Insane Bravery.",
          "Which choice gives the better average swing?",["Shoot them to half","Take the certain 2 VP","They are equal"],
          Math.abs(ev-2)<1e-9?2:ev>2?0:1,
          "They fail on a roll below "+ld+": "+fail+" of 36 rolls, "+share(p)+". Denial is worth "+share(p)+" × 5 = "+ev.toFixed(2)+" VP against a certain 2 VP.",
          "Before splitting fire to force a test, check their Leadership and whether they have CP for Insane Bravery.",v);
      }
    }
    // Reserves: the 8-inch rule.
    const reserves=T()?.reserves;
    if(reserves) for(const v of [0,1]){
      const d=v?8:9,r=reserves({round:2,method:"deep-strike",onReserve:true,embarked:false,allDeepStrike:true,enemyDistance:d,placementLegal:true,phase:"own-movement"});
      const ok=r.status!=="ineligible"&&!/requires more than 8/.test(r.reason||r.message||JSON.stringify(r));
      add("Reserves","Can they arrive here?",
        "A unit waits in Deep Strike. Every model has Deep Strike. It is battle round 2, your Movement phase. The spot you want is "+d+"″ horizontally from the nearest enemy unit, with room for every model.",
        "Can it arrive there under the base rule?",["Yes","No"],ok?0:1,
        ok?"Arrivals must be more than 8″ horizontally from every enemy unit. At 9″ that holds. A charge from there needs a 9: "+share(T().chargeChance(9))+"."
          :"Arrivals must be more than 8″ horizontally from every enemy unit. Exactly 8″ is not more than 8″.",
        "Measure from the closest enemy model, horizontally, before you commit the unit to reserves for that spot.",v);
    }
    // Precision: visibility of the Character itself.
    const precision=T()?.precision;
    if(precision) for(const v of [0,1]){
      const r=precision({weaponPrecision:true,characterInTarget:true,visible:!v,attackEligible:true,allocationStep:true});
      const ok=!/unavailable/i.test(JSON.stringify(r));
      add("Precision","Can you snipe the leader?",
        "Your weapon has Precision. You target "+them+", which a Character is leading. "+(v?"The bodyguard models are visible, but the Character model is fully hidden behind terrain.":"Both the Character and the bodyguard models are visible."),
        "Can your Precision attacks be allocated to the Character?",["Yes","No"],ok?0:1,
        ok?"Precision lets you pick a visible Character's allocation group until it is destroyed. Leftover attacks go back to normal allocation."
          :"Precision needs the Character itself to be visible. Seeing only the bodyguard is not enough.",
        "Before you shoot, check sight to the Character model itself, not just to its unit.",v);
    }
    // Endgame: when the primary is checked in round five.
    const m=M();
    if(m?.clauses){
      const s=c.setup||{},pair=c.deck?m.pair(c.deck,s.ma,s.mb):null,sel=pair?.status==="selected"&&pair.possibilities[0];
      const primary=sel?.[c.side==="B"?"B":"A"]||"Battlefield Dominance";
      for(const v of [0,1]){
        const round=v?5:3,early=(m.clauses(primary,round,"command")||[]).length>0;
        add("Endgame","Does the old marker still score?",
          primary+(sel?"":" · practice mission")+". Battle round "+round+", your turn. Your unit holds a marker at the start of the turn. In your Movement phase it can leave to take an empty marker elsewhere. Nothing else changes.",
          "Does the marker it leaves still count for this round's primary?",["Yes · it is checked before you move","No · it is checked after you move"],early?0:1,
          early?"In round "+round+" this primary is checked at the end of your Command phase, before the Movement phase.":"In round "+round+" this primary is checked at the end of your turn, after you move. Leaving the marker gives it up.",
          "In the last round, plan your scorers for the end of your turn, not the Command phase.",v);
      }
    }
  }
  // ---------- AoS course families ----------
  function sigmarCourse(c,own,enemy,add){
    const [wizard]=names(own,[/Vampire Lord|Weirdnob|Swampcalla|Necromancer|Shaman/i]);
    const [runner]=names(own,[/Ardboyz|Skeletons|Dire Wolves|Hobgrot/i]);
    const [fast]=names(enemy,[/Blood Knights|Gore.gruntas|Dire Wolves|Kragnos/i]);
    const caster=wizard||"Your Wizard",G=Mg(),odds=A()?.chargeChance;
    if(G){
      // Casting into an unbinder.
      for(const v of [0,1]){
        const r=G.castOdds(7,v?1:0,{mod:0});
        const p=r.goesOff,bands=[["About 1 in 3",1/3],["About 1 in 2",1/2],["About 2 in 3",2/3]];
        const pick=bands.reduce((best,b,i)=>Math.abs(b[1]-p)<Math.abs(bands[best][1]-p)?i:best,0);
        add("Magic","Cast into an unbinder?",
          caster+" casts a spell with casting value 7"+(v?", with +1 to the casting roll":"")+". An enemy Wizard in range will try to unbind it: 2D6, and it is unbound if their roll beats your casting roll. A double 1 on your casting roll is a miscast and fails.",
          "Which is closest to the chance the spell takes effect?",bands.map(b=>b[0]),pick,
          "It is cast "+share(r.cast)+" of the time, and then unbound "+share(r.unbound)+" of the time overall. It takes effect "+share(p)+".",
          "Against an unbinder, a higher casting roll matters twice: once to cast and again to stay ahead of the unbind roll.",v);
      }
      // Banish or cast.
      for(const v of [0,1]){
        const bv=v?6:8,b=G.banishOdds(bv),cst=G.castOdds(7,0,null).cast;
        add("Banish","Banish it or cast?",
          caster+" can do one of two things this phase, and both matter the same to you: banish an enemy manifestation with banishment value "+bv+" (2D6, need "+bv+"+), or cast a spell with casting value 7 that nobody can unbind.",
          "Which is more likely to succeed?",["Banish","Cast","Equal chance"],Math.abs(b-cst)<1e-9?2:b>cst?0:1,
          "Banishing needs "+bv+"+ on 2D6: "+share(b)+". Casting value 7 needs 7+ on 2D6: "+share(cst)+".",
          "When two actions are worth the same, take the one you are more likely to complete.",v);
      }
    }
    if(odds){
      // Deployment: stay out of a turn-one charge.
      for(const v of [0,1]){
        const gap=v?22:18,left=gap-10,p=odds(left);
        add("Deployment","How far back?",
          "Reference exercise. You deploy "+gap+"″ from "+(fast||"their fast unit")+". It can move 10″ and then charge on 2D6, finishing within ½″. It does not run. No other movement or charge rules.",
          "Is its turn-one charge more likely than 1 in 3?",["Yes","No"],p>1/3?0:1,
          "After 10″ of movement, "+left+"″ remain, so it needs "+Math.ceil(left-0.5)+"+ on 2D6: "+share(p)+".",
          "About their Move plus 7″ is where a charge becomes more likely than not. Deploy beyond that when you want to take the first hit on your terms.",v);
      }
      // Commands: re-roll a failed charge.
      for(const v of [0,1]){
        const need=v?10:9,p=odds(need),ev=p*4;
        add("Commands","Re-roll the charge?",
          "Your charge needed a "+need+" and failed. Forward to Victory costs 1 command point and re-rolls the charge roll. A successful charge is worth a 4 VP swing. Keeping the point is worth 1 VP to you later, from All-out Defence.",
          "Which gives the better average result?",["Re-roll now","Keep the point","They are equal"],Math.abs(ev-1)<1e-9?2:ev>1?0:1,
          "The re-roll succeeds "+share(p)+" of the time, worth "+share(p)+" × 4 = "+ev.toFixed(2)+" VP against 1 VP for keeping the point.",
          "Decide before the game what a command point is worth to you in each round. It makes re-roll decisions quick.",v);
      }
    }
    // Movement: running and charging.
    for(const v of [0,1]){
      add("Movement","Run, then charge?",
        (runner||"Your unit")+" ran this turn in the Movement phase. "+(v?"Its warscroll says it can use a Run ability and still use Charge abilities in the same turn.":"It has no rule that lets it charge after running."),
        "Can it charge this turn?",["Yes","No"],v?0:1,
        v?"The warscroll rule overrides the core restriction, so it can still charge.":"Under the core rules, a unit that ran cannot charge in the same turn.",
        "Before you run for position, check whether the unit needs to charge this turn.",v);
    }
    // Damage: accuracy against rend.
    const O=Ot();
    if(O){
      for(const v of [0,1]){
        const save=v?6:3,a=O.perAttack("aos",3,3,save),b=O.perAttack("aos",4,3,save,["ap"]);
        add("Damage","Rend or accuracy?",
          "Two weapon options with the same number of attacks and Damage 1. Option one hits on 3+ and wounds on 3+ with no Rend. Option two hits on 4+ and wounds on 3+ with Rend 1. The target saves on "+save+"+.",
          "Which option does more damage on average?",["Option one","Option two","Equal"],Math.abs(a-b)<1e-9?2:a>b?0:1,
          "Per attack: option one "+a.toFixed(3)+" damage, option two "+b.toFixed(3)+". Rend helps most against a good save and little against a poor one.",
          "Look at the target's save before choosing a weapon. Rend matters against armour, accuracy against hordes.",v);
      }
    }
    // N17 (2026-12-20): this matchup's own units, when the list profile gives their Move and ward (learning.js groupUnits)
    const foeFast=enemy.filter(u=>u&&u.name&&Number.isFinite(u.move)&&u.charge50!=null).sort((a,b)=>b.move-a.move||a.name.localeCompare(b.name))[0];
    if(foeFast&&odds){
      for(const v of [0,1]){
        const gap=foeFast.move+(v?10:6),p=odds(gap-foeFast.move);
        add("Deployment","Out of their charge?",
          "This matchup. You deploy "+gap+"″ from "+foeFast.name+" (Move "+foeFast.move+"″ in the rules data). It moves its Move and then charges on 2D6, finishing within ½″. Ignore any rule that changes its move or charge.",
          "Is its turn-one charge more likely than 1 in 3?",["Yes","No"],p>1/3?0:1,
          "After "+foeFast.move+"″ of movement, "+(gap-foeFast.move)+"″ remain: "+Math.ceil(gap-foeFast.move-0.5)+"+ on 2D6, "+share(p)+".",
          "Measure "+foeFast.name+"'s Move plus 7″ before you place your screen.",v);
      }
    }
    const foeWard=enemy.filter(u=>u&&u.name&&Number.isFinite(u.ward)&&u.ward>=2&&u.ward<=6).sort((a,b)=>a.ward-b.ward||a.name.localeCompare(b.name))[0];
    if(foeWard)for(const v of [0,1]){
      const dmg=v?9:6,dealt=dmg*(1-(7-foeWard.ward)/6);
      add("Damage","How much gets past their ward?",
        "This matchup. You inflict "+dmg+" mortal damage on "+foeWard.name+", which has Ward ("+foeWard.ward+"+) in the rules data. Mortal damage skips the save; the ward roll is made for each damage point.",
        "About how many damage points are allocated?",[Math.floor(dealt)-1,Math.round(dealt),Math.ceil(dealt)+1].map(String),1,
        "Each point is stopped on a "+foeWard.ward+"+ ("+share((7-foeWard.ward)/6)+"), so about "+dealt.toFixed(1)+" of "+dmg+" get through.",
        "Count "+foeWard.name+"'s ward before you spend mortal damage on it.",v);
    }
    // N12 (2026-12-20): rules read from the Magic section and the replay's new mechanics
    const [foeWizard]=names(enemy,[/Vampire Lord|Necromancer|Weirdnob|Wurrgog|Swampcalla|Wizard|Mage|Sorcer|Shaman|Seer/i]);
    if(G){
      // Severed Connection (Magic 7.1): kill the summoner and its manifestation goes too.
      for(const v of [0,1]){
        const bv=v?9:7,b=G.banishOdds(bv);
        add("Banish","Banish it or kill its summoner?",
          (foeWizard||"An enemy Wizard")+" summoned a manifestation (banishment value "+bv+") that is hurting you. "+caster+" can try to banish it this phase. Your shooting can instead kill the summoner"+(v?", and you are confident it dies":", but only about half the time")+". Severed Connection: when the unit that summoned a manifestation is destroyed, the manifestation is removed.",
          "Which removes the manifestation more often?",["Banish it","Kill the summoner"],b>(v?0.9:0.5)?0:1,
          "Banishing needs "+bv+"+ on 2D6: "+share(b)+". Killing the summoner removes it "+(v?"almost always":"about half the time")+" and takes the Wizard off the table too.",
          "A manifestation lives on its summoner. When the caster is in reach, killing it does two jobs.",v);
      }
      // Power level (Magic 4.0): a WIZARD (2) can unbind twice per phase.
      for(const v of [0,1]){
        const one=G.castOdds(7,0,{mod:0}).goesOff,free=G.castOdds(7,0,null).cast,both=v?one*one:one*free;
        add("Magic","How many unbinds can they make?",
          caster+" casts two spells, each with casting value 7, at the same enemy. Their only Wizard in range is "+(v?"WIZARD (2)":"WIZARD (1)")+". Each Wizard can unbind as many times per phase as its power level.",
          "Which is closest to the chance both spells take effect?",["About 1 in 5","About 1 in 4","About 1 in 3"],[1/5,1/4,1/3].reduce((bi,b,i,a)=>Math.abs(b-both)<Math.abs(a[bi]-both)?i:bi,0),
          "Against an unbinder each spell goes off "+share(one)+"; with no unbind left it is cast "+share(free)+". "+(v?"A power level 2 Wizard can try to unbind both: ":"A power level 1 Wizard can unbind only one: ")+share(both)+".",
          "Read the enemy Wizard's power level before you plan your spells. It is how many unbinds it has this phase.",v);
      }
    }
    // At the Double (1 CP: the run roll is 6).
    for(const v of [0,1]){
      const need=v?5:2,p=(7-need)/6,ev=p*3;
      add("Commands","Is At the Double worth it?",
        (runner||"Your unit")+" must run "+need+"″ past its Move to reach an objective that is worth a 3 VP swing this turn. At the Double costs 1 command point and makes the run roll a 6. Keeping the point is worth 1 VP to you later.",
        "Which gives the better average result?",["Roll the run","Use At the Double"],ev+1>=3?0:1,
        "The run roll covers "+need+"″ "+share(p)+" of the time: "+ev.toFixed(2)+" VP on average, plus the point you keep (1 VP), is "+(ev+1).toFixed(2)+". At the Double gives the 3 VP for certain.",
        "Spend At the Double when the run needs 4 or more and the move decides scoring.",v);
    }
    // Wards against mortal damage.
    for(const v of [0,1]){
      const ward=v?5:6,dealt=6*(1-(7-ward)/6);
      add("Damage","How much gets through the ward?",
        "You inflict 6 mortal damage on a unit with Ward ("+ward+"+). Mortal damage skips the save roll, but the ward roll is made for each damage point.",
        "About how many damage points are allocated?",["4","5","6"],Math.round(dealt)===4?0:Math.round(dealt)===5?1:2,
        "Each point is stopped on a "+ward+"+: "+share((7-ward)/6)+" of the time, so about "+dealt.toFixed(1)+" of 6 get through.",
        "A 6+ ward stops about one in six, a 5+ about one in three. Count it before you pick a mortal-damage target.",v);
    }
  }
  function timing(c,add) {
    const fromList=(c.ownMatch||c.match)?.found?.map(e=>e.unit).filter(Boolean);
    const units=fromList?.length?fromList:c.own||[];
    const holders=new Map();
    for (const u of units) for (const a of u.abilities||[]) {
      const name=clean(a?.name,100);
      if(!name||!u.name||!clean(a.text))continue;
      if(!holders.has(name))holders.set(name,new Map());
      holders.get(name).set(u.name,clean(a.text,650));
    }
    const single=[...holders].filter(([,h])=>h.size===1);
    single.sort((a,b)=>Number(/phase|turn|once per|when|while/i.test([...b[1].values()][0]))-Number(/phase|turn|once per|when|while/i.test([...a[1].values()][0])));
    const first=single[0], next=first&&single.find(([,h])=>!h.has([...first[1].keys()][0]));
    if(!next)return;
    const owners=[first,next].map(([,h])=>[...h.keys()][0]).sort();
    [first,next].forEach(([ability,h],v)=>{
      const owner=[...h.keys()][0];
      add("Timing","Who supplies this rule?","Use the abilities listed on your matched units. Think of the timing and eligible recipient before revealing the text.",
        "Which unit lists “"+ability+"”?",owners,owners.indexOf(owner),owner+" · "+h.get(owner),
        "Check the trigger, recipient, range and limit. A rule on the datasheet may still need the right situation.",v);
    });
  }

  // Turn and phase order (R3 timing lessons). Fixed positions; each changed fact flips the answer.
  function sequence(c,add) {
    const own=c.own||[], enemy=c.enemy||[];
    if(c.game==="40k") {
      const [mine]=names(own,[/Meganobz|Skorpekh|Wraiths|Boyz/i]), [theirs]=names(enemy,[/Boyz|Wraiths|Meganobz|Immortals/i]);
      const a=mine||"your assault unit", b=theirs||"the enemy unit";
      [0,1].forEach(v=>add("Timing","Which fight comes first?",
        (v?"Your opponent’s turn. Their "+b+" charged your "+a+", which did not charge.":"Your turn. Your "+a+" charged "+b+", which did not charge.")+" No other rule gives either unit Fights First, and both are eligible to fight.",
        "Which unit fights first in this Fight phase?",["Your "+a,"Their "+b,"The players roll off"],v?1:0,
        "Units that charged this turn have Fights First, and the active player starts the Fights First sequence. "+(v?"Their unit charged, so it strikes before yours.":"Your unit charged, so it strikes before theirs.")+" The rest of the fights then alternate.",
        "Before charging into a unit, ask whether it already has Fights First from a rule. If it does, the order changes.",v,
        "Core rules summary on this page (Charges: Fights First and fight order)"));
    } else if(c.game==="aos") {
      [0,1].forEach(v=>add("Timing","How many turns in a row?",
        "Battle round 2: your opponent took the first turn and you took the second. You win the priority roll for round 3 and "+(v?"give your opponent the first turn.":"choose to take the first turn."),
        "How many turns do you take back to back before your opponent acts again?",["One","Two","Three"],v?0:1,
        v?"Your opponent opens round 3, so turns keep alternating and nobody acts twice in a row.":"You end round 2 with your turn and open round 3 with another, so you act twice before your opponent moves again.",
        "Plan a double turn as one sequence: the reply to your first turn comes only after the second.",v,
        "Turn order from the priority result · try it in Play five rounds on the map"));
    }
  }

  // Separate, bounded local history. Never write practice text to shared forecasts.
  const session = new Map();
  const reasoning = () => root.WHReasoning;
  // The durable coaching record (coach_record.js) holds history across devices when it is loaded.
  const store = () => root.WHRecord && root.WHRecord.ready ? root.WHRecord : null;
  const validRow = (x,game) => x&&x.game===game&&typeof x.skill==="string"&&typeof x.id==="string"&&["manual","game","drill"].includes(x.source)&&Number.isFinite(x.at);
  let serial=0;
  function persist(game,rows){
    const recent=rows.slice(-120);
    session.set(game,recent);
    let saved=false;
    try {root.localStorage.setItem(key(game),JSON.stringify(recent));saved=true;}catch(_){}
    if(root.dispatchEvent && typeof root.Event==="function")root.dispatchEvent(new root.Event("pip-practice"));
    return saved;
  }
  const local=()=>{try{return root.localStorage;}catch(_){return null;}};
  const key = game => "pip-practice-v1-" + game;
  function history(game) {
    if(!validGame(game)||blocked()) return [];
    const S=store();
    if(S) return S.attempts(game).filter(x=>validRow(x,game));
    if(!session.has(game)) {
      let records=[];
      try {
        const data=JSON.parse(root.localStorage.getItem(key(game)));
        if(Array.isArray(data))records=data.filter(x=>validRow(x,game)).slice(-120);
      } catch (_) { /* The artifact may run without storage access. */ }
      session.set(game,records);
    }
    return JSON.parse(JSON.stringify(session.get(game)));
  }
  function record(x={}) {
    const game=x.game, source=x.source, pin = source === "game" && x.replay && store()?.replayPin(game,x.replay);
    const id=pin?.id || clean(x.id,180);
    if(blocked(x)||!validGame(game)||!id||!["manual","game","drill"].includes(source))return {saved:false,retry:false};
    if(source==="drill")root.WHNextStep?.drill.clear(local(),game,id);
    const rows=history(game);
    const retry=rows.some(r=>r.id===id&&r.source===source);
    const attemptId=root.crypto?.randomUUID?.() || Date.now().toString(36)+"-"+(++serial)+"-"+Math.random().toString(36).slice(2);
    const entry={game,id,source,attemptId,skill:clean(x.skill,60)||"Review",at:Date.now(),retry,
      position:clean(x.position,4000),choice:clean(x.choice,1200),reason:clean(x.reason),feasibility:clean(x.feasibility),
      reply:clean(x.reply),fallback:clean(x.fallback),
      confidence:Number.isFinite(x.confidence)&&x.confidence>=0&&x.confidence<=100?x.confidence:null,
      ok:typeof x.ok==="boolean"?x.ok:null};
    if(pin)entry.replay=x.replay;
    // M7: a decision opened from "Practice this matchup" is kept with that game
    const matchup=source==="drill"&&root.WHMatchupPractice?.tagFor?.(game,id);
    if(matchup)entry.matchup=matchup;
    if(["exact","conditional","judgment"].includes(x.grade))entry.grade=x.grade;
    if(x.timed&&[60,90].includes(x.timed.limit)&&Number.isFinite(x.timed.used)&&x.timed.used>=0)entry.timed={limit:x.timed.limit,used:Math.min(3600,Math.round(x.timed.used))};
    const R=reasoning();
    if(source==="drill"&&R){
      if(Object.hasOwn(R.axes,x.focus))entry.focus=x.focus;
      else if(x.checks?.length)entry.checks=R.pack(x.checks);
    }
    const review=R?.accepted(x.review,entry);
    if(review)entry.review=review;
    const S=store();
    if(S){
      const a=S.addAttempt(entry,{title:clean(x.title,120),variant:!!x.variant,army:x.army||null,faction:clean(x.faction,80)||null});
      return {saved:!!a&&S.status().local,retry,attemptId,label:S.savedLabel(),seen:a?.seen||null};
    }
    return {saved:persist(game,[...rows,entry]),retry,attemptId};
  }
  // A delayed review belongs only to the exact attempt that requested it.
  // Open (or, with null, withdraw) a challenge on one answer. Open challenges leave progress.
  function dispute(game,attemptId,value){
    if(blocked()||!validGame(game)||!attemptId)return {saved:false};
    const S=store();
    if(S&&S.dispute)return {saved:value?S.dispute(attemptId,value):S.withdraw(attemptId)};
    const rows=history(game),row=rows.find(r=>r.attemptId===attemptId);
    if(!row)return {saved:false};
    if(value)row.dispute={reason:clean(value.reason,20)||"other",note:clean(value.note,300),at:Date.now(),status:"open"};
    else if(row.dispute)row.dispute.status="withdrawn";
    return {saved:persist(game,rows)};
  }
  function attachReview(game,attemptId,value){
    if(blocked()||!validGame(game)||!attemptId)return {saved:false};
    const rows=history(game),row=rows.find(r=>r.attemptId===attemptId);
    if(!row||row.review)return {saved:false};
    const review=reasoning()?.accepted(value,row);
    if(!review)return {saved:false};
    const S=store();
    if(S)return {saved:S.attachReview(attemptId,review)};
    row.review=review;
    return {saved:persist(game,rows)};
  }
  function progressHTML(game,fromLedger=false) {
    if(blocked() || !validGame(game))return "";
    const all=history(game), rows=all.filter(r=>r.dispute?.status!=="open");
    const count=xs=>xs.filter(x=>x.ok).length+" / "+xs.length;
    const graded=rows.filter(r=>r.source==="drill"&&!r.focus&&typeof r.ok==="boolean");
    const older=graded.filter(r=>r.legacy), drills=graded.filter(r=>!r.legacy);
    const reviews=rows.filter(r=>r.source!=="drill");
    // A changed fact on an already viewed board is a familiar position.
    // Keep it out of both the unseen trend and the exact retry count.
    const familiar=drills.filter(r=>!r.retry&&["familiar","viewed"].includes(r.seen));
    // without a coaching record nothing says more than that this exact question was new
    const isNew=r=>r.seen?r.seen==="new":!store();
    const first=drills.filter(r=>!r.retry&&isNew(r));
    const unknown=drills.filter(r=>!r.retry&&!isNew(r)&&!["retry","familiar","viewed"].includes(r.seen));
    const trend=first.length>=12?'<p class="src">First attempts on distinct positions · previous six '+count(first.slice(-12,-6))+
      ' · latest six '+count(first.slice(-6))+'. The mix of skills may differ.</p>':"";
    const skills=[...new Set(first.map(r=>r.skill))].map(skill=>'<li>'+esc(skill)+' · '+count(first.filter(r=>r.skill===skill))+'</li>').join("");
    const list=rows.slice(-12).reverse().map(r=>{
      const notes=[["Position",r.position],["Choice",r.choice],["Reason",r.reason],["Feasibility",r.feasibility],["Expected reply",r.reply],["Fallback",r.fallback],["Next game",r.lesson]]
        .filter(([,v])=>v).map(([k,v])=>"<li><b>"+k+"</b> · "+esc(v)+"</li>").join("");
      const result=r.ok==null?"Self-review":r.ok?(r.source==="drill"?"Met goal":"Self-rated success"):"Revisit";
      const R=reasoning(),review=R?.accepted(r.review,r),checks=R?.results(r.checks,true)||"";
      const prefix=r.focus?"Separate test · ":r.replay?(r.replay.revealed?"Revealed":"Committed")+" · ":"";
      const drill=fromLedger&&r.replay&&Object.hasOwn(R?.axes||{},r.gap)?
        '<button type="button" class="lnk" data-practice-target="'+esc(r.gap)+'">Practise '+esc(R.axes[r.gap][0].toLowerCase())+'</button>':"";
      return '<li><details><summary>'+prefix+esc(r.skill)+" · "+result+" · "+(r.legacy?"Older practice":r.retry?"Retry":["viewed","familiar"].includes(r.seen)?"Previously seen":isNew(r)?"First try":"Not known if new")+
        (r.confidence==null?"":" · "+esc(r.confidence)+"% confidence")+'</summary><span class="src">'+
        esc(r.source)+" · "+esc(new Date(r.at).toLocaleDateString())+'</span><ul>'+notes+'</ul>'+drill+checks+(review?R.critiqueHTML(review):'')+'</details></li>';
    }).join("");
    return '<div class="pip-progress" style="overflow-wrap:anywhere"><h3>My practice · '+(game==="aos"?"AoS":"40K")+'</h3>'+
      '<p>Drill goals met on first attempts <b>'+count(first)+'</b>'+
      (familiar.length?' · familiar positions <b>'+count(familiar)+'</b>':'')+' · retries <b>'+
      count(drills.filter(r=>r.retry))+'</b>'+(unknown.length?' · not known if new <b>'+count(unknown)+'</b>':'')+(older.length?' · older practice <b>'+count(older)+'</b>':'')+
      ' · separate game and manual reviews <b>'+reviews.length+'</b></p>'+
      (all.length>rows.length?'<p class="src">Open challenges excluded · '+(all.length-rows.length)+'</p>':'')+
      '<p class="src">'+(store()?esc(store().savedLabel())+'. Older attempts keep their counts after their notes are trimmed.':'Up to 120 attempts on this device.')+' Drill goals, reasoning checks and game self-reviews are counted separately.</p>'+
      (fromLedger ? root.WHGameCourse?.progressHTML?.(store(),game) || "" : "")+
      (reasoning()?.summary(rows,fromLedger)||"")+
      trend+(skills?'<details><summary>First attempts by skill</summary><ul class="plan">'+skills+'</ul></details>':'')+
      (list?'<details><summary>Recent decisions</summary><ul class="plan">'+list+'</ul></details>':'')+'</div>';
  }
  // The picker: decisions grouped by skill, each named by its question and variant. The answer is never in the name.
  function menuGroups(items){
    const axes=reasoning()?.axes||{},groups=new Map(),used=new Map();
    items.forEach((q,index)=>{
      const label=q.focus?"Separate tests of one check":q.skill;
      const variant=q.focus?axes[q.focus]?.[0]||"Separate test":!q.variant?"first position":+q.variant===1?"one fact changed":"another fact changed";
      let name=q.title+" · "+variant;
      const n=(used.get(name)||0)+1;used.set(name,n);
      if(n>1)name+=" ("+n+")";
      (groups.get(label)||groups.set(label,[]).get(label)).push({index,label:name});
    });
    return [...groups].map(([label,rows])=>({label,rows}));
  }
  function suggest(items,rows,game) {
    const S=store();
    if(S&&game){
      const pick=S.recommend(game,items,1)[0];
      if(pick)return pick.index;
    }
    const focus=reasoning()?.focus(rows);
    if(focus){
      const probe=items.findIndex(q=>q.focus===focus&&!rows.some(r=>r.id===q.id));
      if(probe>=0)return probe;
    }
    // Practise the last unresolved skill on a changed position, then resume new material.
    const latest=new Map(), seen=new Set(rows.filter(x=>x.source==="drill").map(x=>x.id));
    for (const r of rows) if(!r.focus&&typeof r.ok==="boolean")latest.set(r.skill.toLowerCase(),r);
    const missed=Array.from(latest.values()).filter(x=>!x.ok).sort((a,b)=>b.at-a.at);
    for(const r of missed) {
      const tag=r.skill.toLowerCase();
      const match=items.some(q=>q.skill.toLowerCase()===tag)?tag:({priority:"counterplay",counterplay:"priority",denial:"scoring",timing:"delivery"})[tag];
      const i=items.findIndex(q=>!q.focus&&q.skill.toLowerCase()===match && q.id!==r.id);
      if(i>=0)return i;
    }
    return Math.max(0,items.findIndex(q=>!seen.has(q.id)));
  }

  const style='<style>'+
    '.pip-drill{display:grid;gap:10px;overflow-wrap:anywhere;min-width:0}.pip-drill>*{min-width:0;margin:0}'+
    '.pip-drill select,.pip-drill input{min-width:0;max-width:100%}.pip-drill p{max-width:72ch;margin:0}'+
    '.pip-drill .pip-picks{display:grid;gap:6px}.pip-drill .pip-picks label{display:flex;align-items:center;min-height:40px;padding:5px 10px;cursor:pointer;font:inherit;color:var(--ink);letter-spacing:0;text-transform:none;border:1px solid var(--line);border-radius:6px}'+
    '.pip-drill .pip-picks input{width:18px;height:18px;flex:none;margin-right:8px}.pip-drill .pip-picks label:has(:checked){background:var(--brass-soft);border-color:var(--brass)}'+
    '.pip-drill .pip-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,180px),1fr));gap:10px}.pip-drill label{min-width:0}'+
    '.pip-drill .pip-feedback{border-left:3px solid var(--brass);padding:10px;background:var(--bg);scroll-margin-top:90px}.pip-drill .pip-feedback p+p{margin-top:8px}'+
    '.pip-drill .tools{margin:0}.pip-drill .go.sm{min-height:40px}.pip-drill h3{scroll-margin-top:90px}</style>';

  function also(q) {
    const S=contract(), list=S?S.accepted(q).filter(k=>k!==q.answer):[];
    return list.length?'<p><b>Also accepted</b> · '+list.map(k=>esc(q.choices[k])).join(" · ")+'</p>':"";
  }
  function challengeHTML() {
    const S=contract();
    return '<details class="pip-extend" data-challenge><summary>Challenge this feedback</summary>'+
      '<label>What is wrong?<select name="dispute-reason">'+S.DISPUTE_REASONS.map(([k,t])=>'<option value="'+k+'">'+esc(t)+'</option>').join("")+'</select></label>'+
      '<label>Details<input name="dispute-note" maxlength="300" placeholder="Which rule, fact or choice?"></label>'+
      '<p class="src">A challenged answer leaves your progress and course evidence until you withdraw the challenge.</p>'+
      '<div class="tools"><button type="button" class="lnk" data-challenge-send>Send challenge</button><button type="button" class="lnk" data-challenge-withdraw hidden>Withdraw challenge</button></div>'+
      '<p class="src" role="status" data-challenge-status></p></details>';
  }
  function mountChallenge(form,game,attemptId) {
    const box=form.querySelector("[data-challenge]");
    if(!box)return;
    const status=box.querySelector("[data-challenge-status]"),send=box.querySelector("[data-challenge-send]"),undo=box.querySelector("[data-challenge-withdraw]");
    for(const x of box.querySelectorAll("select,input,button"))x.disabled=false;
    send.onclick=()=>{
      const r=dispute(game,attemptId,{reason:box.querySelector("[name=dispute-reason]").value,note:box.querySelector("[name=dispute-note]").value});
      status.textContent=r.saved?"Challenge saved. This answer is left out of your progress until you withdraw it.":"The challenge could not be saved.";
      send.hidden=!!r.saved;undo.hidden=!r.saved;
      if(r.saved)form.querySelector("[data-last-history]").innerHTML=progressHTML(game);
    };
    undo.onclick=()=>{
      const r=dispute(game,attemptId,null);
      status.textContent=r.saved?"Challenge withdrawn. This answer counts again.":"The challenge could not be withdrawn.";
      send.hidden=!r.saved;undo.hidden=!!r.saved;
      if(r.saved)form.querySelector("[data-last-history]").innerHTML=progressHTML(game);
    };
  }
  function swapFields(q){
    const {jobs,repairs,swaps}=q.swap;
    const select=(key,label,options,current)=>'<label>'+label+'<select required data-swap="'+key+'">'+
      (current==null?'<option value="">Choose…</option>':"")+options.map((o,i)=>'<option value="'+i+'"'+(i===current?" selected":"")+'>'+esc(o)+'</option>').join("")+'</select></label>';
    return '<fieldset><legend>Build the package</legend>'+
      select("change","Compare two changes",swaps,q.variant)+select("lost","Name the lost job",jobs)+
      select("repair","Choose a repair",repairs.map(r=>r.name+" · "+r.cost+" pts"))+
      '<input type="hidden" name="pip-choice"><p role="status" data-budget></p></fieldset>';
  }
  function swapScore(q,value){
    const job=Math.floor(value/2)===q.variant, repair=value%2===1-q.variant;
    return "Score "+(Number(job)+Number(repair))+"/2 · "+(job?"You identified the lost job.":"Recheck which group you removed.")+
      (repair?" The repair covers it within the cap.":" The repair leaves that job open.");
  }
  // A short local queue stores question IDs and the original reasons, never a copy of either list.
  const sessionKey = c => "pip-session-v1-" + c.game;
  const setupKey = c => fingerprint(JSON.stringify([c.side,c.army?.id,c.army?.v,c.setup?.la,c.setup?.lb,c.setup?.da,c.setup?.db]));
  const running = new Map();
  function saveSession(c,s) {
    const key=sessionKey(c);
    running.set(key,s);
    try { if(s)local().setItem(key,JSON.stringify(s)); else local().removeItem(key); }
    catch (_) { if(s)s.temporary=true; }
    return s;
  }
  function readSession(c,items) {
    let s=running.get(sessionKey(c));
    try { if(!s?.temporary)s=JSON.parse(local()?.getItem(sessionKey(c))||"null"); } catch (_) {}
    if(!s || s.setup!==setupKey(c) || !Array.isArray(s.steps) || !Array.isArray(s.answers) ||
       !s.steps.length || s.steps.length>6 || s.answers.length>s.steps.length ||
       s.steps.some(step=>!step || !items.some(q=>q.id===step.id)) || s.answers.some((a,i)=>!a || a.id!==s.steps[i].id))return null;
    return s;
  }
  function startSession(c,items,recs) {
    if(blocked(c)||!recs.length)return;
    return saveSession(c,{setup:setupKey(c),answers:[],steps:recs.map(r=>{
      const q=items[r.index];return {id:q.id,reason:r.reason,title:q.title,skill:q.skill,cue:q.cue};
    })});
  }
  function recap(c,s,items) {
    const rows=history(c.game), results=s.steps.map((step,i)=>{
      const answer=s.answers[i], saved=rows.find(a=>a.attemptId===answer.attemptId);
      return {...step,ok:saved?.dispute?.status==="open"?null:answer.ok};
    });
    const miss=results.find(q=>q.ok===false);
    const rest=items.filter(q=>!q.focus&&!results.some(r=>r.id===q.id));
    const next=rest.find(q=>q.skill===miss?.skill)||rest[0]||items.find(q=>q.id===s.steps[0].id);
    return `<section class="pip-card" data-session-recap><h4>Session recap</h4><ol>${results.map(r=>`<li>${esc(r.title)} · ${r.ok==null?"Challenged":r.ok?"Met the goal":"Missed cue · "+esc(r.cue)}</li>`).join("")}</ol>
      ${next?`<button class="lnk" type="button" data-session-next="${esc(next.id)}">Next exercise · ${esc(next.title)}</button>`:""}</section>`;
  }
  const practiceQueue = {read:readSession,start:startSession,clear:c=>saveSession(c,null),recap};
  let clock=0,ticking=null;
  function render(el,c,target="") {
    if(!el)return;
    if(blocked(c)||!validGame(c.game)) {
      el.innerHTML='<p class="src">Practice and personal history are off in benchmark mode.</p>';
      return;
    }
    const drills=cases(c), game=c.game, R=reasoning();
    const probes=R&&drills.length&&root.WHFieldTests?root.WHFieldTests.cases(c):[];
    const items=[...drills,...probes];
    if(!items.length){el.textContent="Load the mission and tactic tools before practising.";return;}
    const signature=items.map(q=>q.id).join("/");
    if(!target && el.dataset.practice===signature && el.querySelector(".pip-drill"))return;
    el.dataset.practice=signature;
    function draw(i,focus=false) {
      root.WHNextStep?.drill.set(local(),game,items[i],Date.now(),c.side); // left open until it is answered
      const q=items[i], checks=(!q.focus&&R&&root.WHReasoningCases?.forDrill(q,c))||[];
      const tested=q.focus&&history(game).some(r=>r.id===q.id);
      const exercise=q.focus?'<p class="src">'+(tested?"Repeat test":"New position in this history")+' · '+R.axes[q.focus][0]+'</p>':"";
      const menu=menuGroups(items).map(g=>'<optgroup label="'+esc(g.label)+'">'+g.rows.map(r=>'<option value="'+r.index+'"'+(i===r.index?" selected":"")+'>'+esc(r.label)+"</option>").join("")+"</optgroup>").join("");
      const choices=q.choices.map((label,k)=>'<label><input type="radio" name="pip-choice" required value="'+k+'">'+esc(label)+'</label>').join("");
      el.innerHTML=style+'<p class="src"><a href="#predict" data-open-live="practise">Practise a move and the opponent\'s reply with your two lists</a></p><form class="pip-drill"><label>Practice a decision<select name="position">'+menu+'</select></label>'+exercise+
        '<p class="src">Hypothetical position · accept the stated reach and outcomes. Check legal moves on the table.</p>'+
        '<h3 tabindex="-1">'+esc(q.title)+'</h3><p>'+esc(q.scene)+'</p>'+(q.board&&root.WHBoardLessons?root.WHBoardLessons.svg(q.board):'')+'<p><b>'+esc(q.question)+'</b></p>'+
        (q.swap?swapFields(q):'<div class="pip-picks" role="radiogroup" aria-label="'+esc(q.question)+'">'+choices+'</div>')+
        '<div class="pip-fields"><label>Clock<select name="clock"><option value="">No clock</option><option value="60"'+(clock===60?" selected":"")+'>60 seconds</option><option value="90"'+(clock===90?" selected":"")+'>90 seconds</option></select></label><p class="src" data-clock role="timer" aria-live="off"></p></div>'+
        '<label>Confidence<select name="confidence"><option value="">Unsure</option><option value="50">50%</option><option value="75">75%</option><option value="90">90%</option></select></label>'+
        (R?.questions(checks)||"")+
        '<details data-notes class="pip-extend"><summary>Explain my reasoning · optional written review</summary>'+
        '<div class="pip-fields"><label>Why this move?<input name="reason" maxlength="300" placeholder="What will score or be denied?"></label>'+
        '<label>Feasibility<input name="feasibility" maxlength="300" placeholder="Distance, timing, CP or eligibility"></label>'+
        '<label>Expected reply<input name="reply" maxlength="300" placeholder="How can they stop me?"></label>'+
        '<label>My fallback<input name="fallback" maxlength="300" placeholder="If that happens, I can…"></label></div>'+
        '<p class="src">Notes stay on this device unless you request a critique. Leave out personal details.</p></details>'+
        '<p class="src">Submit just your move or include the checks. The first submission locks this attempt.</p>'+
        '<div class="tools"><button type="submit" class="go sm">Show feedback</button></div></form>';
      const form=el.querySelector("form");
      const queue=readSession(c,items), index=queue?.answers.length, step=queue?.steps[index];
      if(step?.id===q.id)form.insertAdjacentHTML("afterbegin",`<p class="pip-note" data-session-reason>Decision ${index+1} of ${queue.steps.length} · ${esc(step.reason)} ${queue.temporary?"(this visit only)":""}</p>`);
      const input=k=>form.elements.namedItem(k);
      if(q.swap){
        const field=k=>form.querySelector('[data-swap="'+k+'"]');
        field("change").onchange=()=>draw(items.findIndex(x=>x.swap&&x.variant===+field("change").value),true);
        field("lost").onchange=field("repair").onchange=()=>{
          const lost=field("lost").value, repair=field("repair").value;
          input("pip-choice").value=lost!==""&&repair!==""?2*Number(lost)+Number(repair):"";
          const left=q.swap.left-(q.swap.repairs[repair]?.cost||0);
          form.querySelector("[data-budget]").textContent=left<0?-left+" points over the cap":left+" points left";
        };
      }
      if(focus)form.querySelector("h3").focus();
      input("position").onchange=()=>draw(+input("position").value,true);
      // Timed decision (WC-047): the clock paces you; it never locks the answer.
      clearInterval(ticking);ticking=null;
      let shown=Date.now();
      const face=form.querySelector("[data-clock]");
      const tick=()=>{
        if(!clock||!form.isConnected){clearInterval(ticking);ticking=null;face.textContent="";return;}
        const left=clock-Math.floor((Date.now()-shown)/1000);
        face.textContent=left>0?left+" seconds left":"Time is up. Commit to your best answer.";
        if(left<=0){clearInterval(ticking);ticking=null;}
      };
      input("clock").onchange=()=>{
        clearInterval(ticking); ticking=null;
        clock=+input("clock").value||0; shown=Date.now();
        tick(); if(clock)ticking=setInterval(tick,1000);
      };
      if(clock){tick();ticking=setInterval(tick,1000);}
      form.onsubmit=e=>{
        e.preventDefault();
        const value=input("pip-choice").value;
        if(!value||form.querySelector(".pip-feedback")||blocked(c))return;
        const S=contract(), ok=S?S.isRight(q,value):+value===q.answer, confidence=input("confidence").value;
        const entry={game,id:q.id,source:"drill",skill:q.skill,focus:q.focus,checks:R?.mark(form,checks),title:q.title,variant:!!q.variant,army:c.army||null,faction:c.ownName||null,
          position:[q.title,q.scene,q.question].join(" "),choice:q.choices[+value],ok,
          reason:input("reason").value,feasibility:input("feasibility").value,reply:input("reply").value,
          fallback:input("fallback").value,confidence:confidence?Number(confidence):null,grade:q.grade||null,
          timed:clock?{limit:clock,used:Math.round((Date.now()-shown)/1000)}:null};
        clearInterval(ticking);ticking=null;
        const r=record(entry);
        for (const control of form.elements)if(control!==input("position"))control.disabled=true;
        const rows=history(game);
        const next=q.focus||q.variant?suggest(items,rows,game):i+1;
        const firstHalf=!q.focus&&!q.variant;
        function offerProbe(){
          const latest=history(game),axis=R?.focus(latest);
          const probe=axis?items.findIndex(item=>item.focus===axis&&!latest.some(row=>row.id===item.id)):-1;
          const button=form.querySelector("[data-test-focus]");
          button.hidden=probe<0||probe===follow;
          if(!button.hidden){
            button.textContent="Try a new "+R.axes[axis][0].toLowerCase()+" position";
            button.onclick=()=>draw(probe,true);
          }
        }
        const active=readSession(c,items);
        const planned=step?.id===q.id && active?.answers.length===index && active.steps[index]?.id===q.id;
        if(planned){
          active.answers.push({id:q.id,ok,attemptId:r.attemptId});
          saveSession(c,active);
        }
        const pending=planned && active.steps[index+1];
        const follow=pending?items.findIndex(x=>x.id===pending.id):next===i?(i+1)%items.length:next;
        form.querySelector(".tools").outerHTML=
          '<div class="pip-feedback" tabindex="-1" role="status"><p class="src">'+(r.retry?"Retry":"First attempt")+
          (r.label?" · "+esc(r.label):r.saved?" · Saved on this device":" · Session only")+(entry.timed?" · answered in "+entry.timed.used+" s of "+entry.timed.limit:"")+(r.seen==="familiar"?" · You have seen this type of position before":"")+'</p><p><b>'+(ok?"You met the goal.":"Review this choice.")+
          '</b> '+(q.swap?esc(swapScore(q,Number(value)))+'</p><p>':"")+esc(q.choices[q.answer])+'</p>'+also(q)+'<p>'+esc(q.why)+'</p><p><b>At the table</b> · '+esc(q.cue)+'</p>'+
          (q.grade&&S?'<p class="src" data-grade="'+esc(q.grade)+'">Grade · '+esc(S.GRADES[q.grade])+'</p>':'')+(q.source?'<p class="src">Source · '+esc(q.source)+'</p>':'')+
          (S&&r.attemptId?challengeHTML():'')+'</div>'+
          (R?.results(entry.checks)||"")+'<div data-written></div><div data-counterplay-host></div>'+
          '<div class="tools"><button type="button" class="go sm" data-next>'+(firstHalf?"Change one fact":"Next · "+esc(items[follow].skill))+
          '</button><button type="button" class="lnk" data-retry>Retry</button><button type="button" class="lnk" data-test-focus hidden></button></div><div data-last-history>'+progressHTML(game)+'</div>';
        form.querySelectorAll("details.pip-extend").forEach(x=>x.open=false);
        offerProbe();
        mountChallenge(form,game,r.attemptId);
        if(r.attemptId&&root.WHCounterplay)root.WHCounterplay.mount(form.querySelector("[data-counterplay-host]"),
          {key:"attempt:"+r.attemptId,game,label:q.title,skill:q.skill,hints:{reply:entry.reply,failure:entry.fallback,assumption:entry.feasibility,goal:entry.reason}});
        R?.mount(form.querySelector("[data-written]"),entry,review=>{
          const result=attachReview(game,r.attemptId,review);
          offerProbe();
          form.querySelector("[data-last-history]").innerHTML=progressHTML(game);
          return result;
        });
        const nextButton=form.querySelector("[data-next]");
        if(pending)nextButton.textContent="Decision "+(index+2)+" of "+active.steps.length+" · "+pending.title;
        if(planned&&!pending){
          nextButton.hidden=true;
          form.querySelector("[data-test-focus]").hidden=true;
          form.querySelector(".pip-feedback").insertAdjacentHTML("afterend",recap(c,active,items));
          const nextTask=form.querySelector("[data-session-next]");
          if(nextTask)nextTask.onclick=()=>{practiceQueue.clear(c);draw(items.findIndex(x=>x.id===nextTask.dataset.sessionNext),true);};
        }
        nextButton.onclick=()=>draw(follow,true);
        form.querySelector("[data-retry]").onclick=()=>draw(i,true);
        form.querySelector(".pip-feedback").focus();
      };
    }
    const preferred=!target?-1:String(target).startsWith("id:")?items.findIndex(item=>item.id===String(target).slice(3)):items.findIndex(item=>item.focus===target);
    const queue=!target && readSession(c,items);
    const resume=queue?items.findIndex(q=>q.id===queue.steps[queue.answers.length]?.id):-1;
    draw(preferred>=0?preferred:resume>=0?resume:suggest(items,history(game),game));
  }
  const api={render,record,history,progressHTML,cases,suggest,attachReview,dispute,session:practiceQueue};
  if(node)module.exports=api;
  else root.WHPractice=api;
})(typeof globalThis!=="undefined"?globalThis:this);
