/* Short, authored battlefield decisions. Each scene states its own facts.
 * The lane sketches never contribute distances, profiles or other rules.
 * A stable family key groups alternate facts independently of the title. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const contract = () => node ? require("./scenario_contract.js") : root.WHScenarioContract;
  const armies = {
    necrons:{game:"40k",faction:"Necrons"},
    orks:{game:"40k",faction:"Orks"},
    orruks:{game:"aos",faction:"Orruk Warclans"},
    soulblight:{game:"aos",faction:"Soulblight Gravelords"}
  };
  const norm = s => String(s || "").trim().toLowerCase().replace(/\s+/g," ");
  const cases = [];
  function add(army, key, skill, grade, unit, title, lanes, scene, question, choices, answer, why, cue, fallback, check, family = key) {
    const accepted = Array.isArray(answer) ? answer : [answer];
    cases.push({...armies[army], id:"field-"+army+"-"+key, army, family, skill, grade, unit, title, lanes, scene,
      question, choices, answer:accepted[0], accepted, why, cue, fallback, check, transfer:key.startsWith("transfer-"),
      source:"Synthetic board · all quantities and timing are exercise inputs."});
  }

  // Each second visit to the opening changes one material fact.
  for (const covered of [false,true]) {
    add("necrons",covered ? "relief" : "anchor","Scoring","conditional","Necron Warriors","The home handoff",
      ["Home · Warriors",covered ? "Immortals · in range" : "Immortals · outside","East · empty"],
      "Home pays 2 and East pays 1 at the same check. Warriors can stay or move to East. There is no enemy contest or retained control. "+
      (covered ? "Immortals are already in range to hold Home alone." : "Immortals cannot reach Home before the check."),
      "Which order gives the higher total?",["Move the Warriors east","Hold Home"],covered ? 0 : 1,
      covered ? "Immortals keep the 2 at Home. The Warriors add 1 at East." : "Leaving Home trades 2 guaranteed points for 1 at East.",
      "Before leaving a marker, name the unit already able to take over.","If the replacement falls short, keep the Warriors at Home.",
      covered ? "Hold 2 · move 2 + 1 = 3" : "Hold 2 · move 0 + 1 = 1","anchor");
    if (covered) break;
    add("necrons","margin","Scoring","exact","Immortals","One more base",
      ["Rear · 2 bases","Centre · OC 4","Opponent · OC 5"],
      "Two Immortals already contribute 2 OC each at Centre. Two more could step in. The opponent has 5 OC. In this exercise only a strictly higher total takes the marker.",
      "How many extra Immortals must enter range?",["None","Both","One"],2,
      "One base takes your contribution from 4 to 6. Moving both also works but exposes one more base than the question requires.",
      "Count eligible bases before moving the whole unit.","If one model cannot contribute, recheck the second before relying on the marker.",
      "4 + 2 = 6 · 6 exceeds 5");
    add("necrons","reply","Counterplay","judgment","Canoptek Wraiths","Keep a second wave",
      ["West · Wraiths","Centre · Warriors","East · empty"],
      "Warriors score at Centre unless displaced. The enemy can approach from West. The Wraiths can either block West or stay behind Centre ready to replace the Warriors. Both keep a response available. East has no scoring check this round.",
      "Which plan preserves an answer at Centre?",["Send the Wraiths east","Block West","Stage behind Centre"],[1,2],
      "Blocking the approach or keeping a replacement both serve the current scoring job. A trip east spends the only available reserve.",
      "Name the response you will still have after the move.","If the lane cannot be blocked, keep a replacement behind the holder.",
      "Check the approach lane and the distance back to the marker.");
  }
  for (const clear of [false,true]) {
    add("orks",clear ? "clear" : "stage","Counterplay","conditional","Meganobz","The trade window",
      ["Boyz · screen","Meganobz · staged",clear ? "Far lane · clear" : "Far lane · reply"],
      "The Meganobz can stay safely staged for 0 or commit to deny 2 points. Losing them before the next check costs 3. "+
      (clear ? "The opposing unit has already moved out of reach. No other reply is possible in this example." :
        "The opposing unit can remove them before the check if you commit. Assume it does."),
      "Which plan has the better net return?",["Stay staged","Commit now"],clear ? 1 : 0,
      clear ? "With the response gone, taking away 2 has no stated loss." : "The denial is worth 2, but a 3-point reply leaves you down 1.",
      "Price the reply before sending in a trading unit.","If the trade turns negative, keep a second route open behind the Boyz.",
      clear ? "Commit 2 − 0 = 2 · stage 0" : "Commit 2 − 3 = −1 · stage 0","stage");
    if (clear) break;
    add("orks","route","Counterplay","exact","Boyz","Around the screen",
      ["Boyz · 6″ budget","Detour · 3″ + 4″","Rally point · 5″"],
      "The direct path crosses a blocked lane. The alternate path to Centre is 3″ to the corner and 4″ beyond. A 5″ path leads to a protected rally point. All other checks pass for these paths.",
      "Which destination can the Boyz reach this move?",["Centre only","Both","Rally point only"],2,
      "The detour takes 7″ against a 6″ allowance. The rally point uses 5″ and keeps the Boyz available.",
      "Measure the bend before promising a unit to the next fight.","If the path is too long, name a staging stop inside the budget.",
      "3″ + 4″ = 7″ · rally point leaves 1″");
    add("orks","replacement","Scoring","conditional","Gretchin","After the screen falls",
      ["Home · Gretchin","Midfield · Boyz","Flank · Trukk"],
      "Assume the Boyz screen disappears before the check. Only Home pays this round. Gretchin hold it. A Trukk can close the lane without leaving a scoring job. If the Gretchin move, Home is empty.",
      "Who should replace the screen while keeping the point?",["Gretchin","Trukk"],1,
      "Only the Trukk can take the lane while keeping a holder at Home. Its path is assumed available here.",
      "Identify the replacement screen and the job it would leave.","If the Trukk cannot close the lane, keep the scorer in place and mark the gap.",
      "Check Home after each move. Gretchin leave zero holders, the Trukk leaves one.");
  }
  for (const first of [false,true]) {
    add("orruks",first ? "first" : "priority","Priority","conditional","Brutes","Who gets the next turn?",
      ["West · Ardboyz","Centre · Brutes",first ? "Next · Orruks" : "Next · enemy"],
      "The Brutes can push now for a 2-point opportunity on your next turn or stay sheltered for 1. If the opponent acts first, they deny the exposed push completely. "+
      (first ? "You take the next turn in this exercise." : "The opponent takes the next turn in this exercise."),
      "Which order protects the larger return?",["Push Centre","Stay sheltered"],first ? 0 : 1,
      first ? "You get the 2-point window before the response." : "The opponent closes the open route before you can score. Shelter keeps 1.",
      "Recheck the order of turns before leaving a safe lane.","If priority goes the other way, identify which exposed unit can fall back on support.",
      first ? "Push 2 · shelter 1" : "Push 0 · shelter 1","priority");
    if (first) break;
    add("orruks","activation","Priority","conditional","Ardboyz","The first activation",
      ["West · Ardboyz","Centre · contested","East · Brutes"],
      "You have the next activation. The enemy then removes the Ardboyz before they can act. The Brutes are safe until your second activation. Each friendly unit that acts secures one lane for this exercise.",
      "Which order secures both lanes?",["Brutes first","Ardboyz first"],1,
      "Acting with the threatened unit first locks in its lane. The Brutes still get their chance after the reply.",
      "Ask which activation disappears if the opponent goes next.","If both units are threatened, prioritize the lane tied to the next check.",
      "Ardboyz first gives two activations. Brutes first gives one.");
    add("orruks","control","Scoring","exact","Brutes","Control at the split",
      ["West · Control 5","Brutes · Control 3","East · Control 2"],
      "West faces enemy Control 3 and East faces 4. The Brutes add 3 Control to exactly one marker. Higher Control wins each check. Both markers have equal value.",
      "Where do the Brutes increase the number of markers held?",["West","Neither","East"],2,
      "West already has 5 against 3. East rises from 2 to 5 against 4, securing a second marker under the stated facts.",
      "Compare the margin on both markers before adding Control.","If you lose a contributor, recompute both totals before committing.",
      "West 5 > 3 · East 2 + 3 = 5 > 4");
  }
  for (const ready of [false,true]) {
    add("soulblight",ready ? "returned" : "screen","Counterplay","conditional","Dire Wolves","The cavalry lane",
      ["Rear · Blood Knights","Gate · Dire Wolves",ready ? "Relief · present" : "Relief · uncertain"],
      "The Gate must stay screened until the next check. Moving the Wolves to the flank adds 1 point. A returning unit can take their place only once a legal return and placement at the Gate are confirmed. "+
      (ready ? "The return has been confirmed and the replacement is already covering the Gate." : "No return window or placement has been confirmed."),
      "Which order maximizes points while keeping the Gate covered?",["Keep the Wolves at the Gate","Move the Wolves to the flank"],ready ? 1 : 0,
      ready ? "The Gate already has cover. Moving the Wolves adds the flank point." : "The return is unresolved. Moving the Wolves could expose the Blood Knights.",
      "Confirm the return timing and the replacement’s actual location.","Keep the screen if either check is missing.",
      ready ? "Gate covered before and after · flank adds 1" : "One confirmed screen · no verified replacement","screen");
    if (ready) break;
    add("soulblight","cavalry","Counterplay","judgment","Blood Knights","Crossing the opening",
      ["West · open","Centre · covered","Rear · Blood Knights"],
      "There is no score for crossing West now. The opponent can close behind your cavalry, but only in the open lane. Centre offers a covered staging point. Holding also keeps a route to next turn’s objective.",
      "Which plan keeps the cavalry available for next turn?",["Stage at Centre","Cross West immediately","Hold in the rear"],[0,2],
      "Staging and holding both preserve access to the next objective. Crossing West risks isolating the unit without a scoring payoff.",
      "Before committing cavalry, identify the next target and a way back.","If staging is exposed too, hold the counterattack.",
      "Check the opponent’s closing lane after each proposed endpoint.");
    add("soulblight","allocation","Scoring","conditional","Grave Guard","Where the losses land",
      ["Outside · 2 models","Gate · 3 in range","Enemy · Control 5"],
      "Three Grave Guard in range contribute 2 Control each. Two others are outside. A supplied, legal loss allocation removes both outside models. Assume the remaining models stay eligible and coherent.",
      "What is the remaining friendly contribution at the Gate?",["6","2","4"],0,
      "Both removed models were outside range. The three contributors remain, so the unit still supplies 6.",
      "After losses, recount only the eligible models at the marker.","If a contributor is removed instead, recompute the margin before relying on control.",
      "3 × 2 = 6 · enemy 5");
  }

  // These follow-ups have different decision structures from the four
  // opening cards. Exposure never resets when a card is retitled or mirrored.
  add("necrons","transfer-ring","Scoring","exact","Canoptek Wraiths","The crowded ring",
    ["Wraiths · 3 available","West · OC 4 vs 7","East · OC 3 vs 4"],
    "Each Wraith adds 2 OC. Assume the formation can legally place models in range of different markers. Each contributes to just one marker, and a tie takes neither.",
    "Which split wins both comparisons?",["Three west","One west, two east","Two west, one east"],2,
    "West needs two extra models to clear 7. East needs the last one to exceed 4.",
    "Allocate the minimum needed to each marker.","If the formation cannot span both, check which marker pays first.",
    "West 4 + 4 = 8 · East 3 + 2 = 5");
  add("necrons","transfer-retreat","Counterplay","conditional","Immortals","Room behind the line",
    ["Rear · wall","Centre · Immortals","Forward · open"],
    "An enemy response closes the forward lane. Afterwards the unit needs a clear route at most 4″ long to return to Home. Holding leaves a 3″ route past the wall. Advancing leaves a 5″ route.",
    "Which order keeps a return path in budget?",["Hold","Advance"],0,
    "The wall makes the return from the advanced position too long, even if the straight line looks close.",
    "Trace the path back after the opponent closes a lane.","If neither route is clear, retain a second holder.",
    "3″ fits 4″ · 5″ exceeds 4″");
  add("orks","transfer-clock","Scoring","conditional","Boyz","Two different checks",
    ["Left · 1 now","Centre · Boyz","Right · 2 later"],
    "The Boyz can reach either side, but cannot cross between checks. Left scores once now. Right scores twice later only if the Boyz survive. Assume the opponent removes them on Right before either later check.",
    "Which destination delivers more points here?",["Right","Left"],1,
    "The earlier check on Left yields 1. The later opportunities on Right disappear before either pays.",
    "Compare scoring windows before counting future points.","When a later score is uncertain, identify the points you can take now.",
    "Left 1 · Right 0 + 0");
  add("orks","transfer-corridor","Counterplay","exact","Boyz","The escape corridor",
    ["North · 4″ exit","South · 6″ exit","Boyz · 5″ budget"],
    "The opponent closes one exit. You may screen either one to keep it available. The Boyz need to leave using a single 5″ move. All path lengths already include bends.",
    "Which exit must remain open?",["North","South","Either"],0,
    "Only North is within the available distance once the other lane closes.",
    "Protect the exit that fits the unit’s movement.","If it closes, choose a nearer staging point before committing.",
    "North leaves 1″ · South is 1″ too far");
  add("orruks","transfer-junction","Priority","conditional","Gore-gruntas","A shared crossing",
    ["Near · Ardboyz","Crossing · one lane","Far · Gore-gruntas"],
    "Two moves remain. Ardboyz must finish on the crossing. The Gore-gruntas must pass through it without stopping. The exercise treats an occupied crossing as closed to passage. Both moves fit their budgets.",
    "Which unit should move first to complete both moves?",["Ardboyz","Gore-gruntas"],1,
    "The Gore-gruntas can pass through the empty crossing. Ardboyz can still finish there afterwards.",
    "Trace the second move before occupying a shared lane.","If the lane is already blocked, seek a second route.",
    "Test each order using the new location of the first unit.");
  add("orruks","transfer-narrow","Scoring","exact","Ardboyz","A shrinking lead",
    ["Front · 4 in range","Rear · 2 outside","Opponent · Control 6"],
    "Each eligible Ardboy contributes 2 Control. One front model and one rear model stop contributing. Count only models in range and use the stated totals.",
    "How does your contribution compare to 6?",["Higher","Lower","Equal"],2,
    "Three front models remain in range. The rear model never contributed. The totals match, but ownership needs a separate tie rule.",
    "When the totals match, check who held the marker previously.","If ownership is unclear, withhold the score.",
    "3 × 2 = 6 · opposing 6");
  add("soulblight","transfer-brink","Scoring","conditional","Dire Wolves","A distant checkpoint",
    ["West · friendly 1","Middle · Wolves 4","East · friendly 3"],
    "West faces 5 enemy Control and East faces 6. The Wolves can add 4 to one marker. Assume taking a marker requires a higher total.",
    "Which move takes a marker outright?",["West","East","Either"],1,
    "West ties at 5. East reaches 7, exceeding 6. Only East gives an outright lead.",
    "Check the margin after the proposed move.","If a contributor is missing, recount before promising a marker.",
    "West 1 + 4 = 5 · East 3 + 4 = 7");
  add("soulblight","transfer-gap","Counterplay","exact","Blood Knights","An exposed flank",
    ["West · 7+","East · 9+","Enemy · fixed"],
    "Two staging points give equal coverage. The enemy needs an unmodified 7+ against West or 9+ against East on 2D6. Compare the rolls alone. Paths and eligibility are separate.",
    "Where is the opponent less likely to roll far enough?",["West","Same chance","East"],2,
    "A higher threshold removes the rolls of 7 and 8. The remaining successful dice pairs are fewer at East.",
    "Measure the closest enemy pair again at the proposed endpoint.","If another enemy can reach East, compare that threat as well.",
    "West 21 of 36 · East 10 of 36");

  // Timing and role reviews can lead here from a replay. The clocks,
  // budgets and eligibility below are supplied exercise facts.
  add("necrons","transfer-timing","Timing","conditional","Immortals","Before the next Command",
    ["Home · Immortals","Bridge · 4″ away","Check · next Command"],
    "The Bridge scores once at the end of your next Command phase. You can reach it now or in your next Movement phase. Assume the Immortals hold it once there, the opponent cannot contest, and Home is already covered.",
    "When must the Immortals move to score at this check?",["Next Movement phase","This Movement phase","Either move works"],1,
    "Next turn’s Command check comes before the next move. Waiting loses this opportunity.",
    "Find the last move before the objective pays.","If the Bridge is contested, confirm the required OC before leaving Home.",
    "Move now → next Command check → next Movement phase.","transfer-necrons-timing");
  add("necrons","transfer-roles","Roles","conditional","Necron Warriors","Cover two jobs",
    ["Home · Warriors","Gate · empty","Centre · Wraiths"],
    "Home needs a replacement when the Warriors leave. The Immortals can cover Home or an optional flank. Only the Wraiths can remain at Centre, and only the Warriors can reach Gate in time to block the crossing. All three jobs must stay covered.",
    "Who replaces the Warriors at Home?",["Immortals","Wraiths","No replacement"],0,
    "The Warriors block Gate. Moving the Wraiths would uncover Centre, leaving only the Immortals available for Home.",
    "Assign a replacement before moving the holder.","If the Immortals cannot take over, reconsider the move to Gate.",
    "Home · Immortals. Gate · Warriors. Centre · Wraiths.","transfer-necrons-roles");
  add("orks","transfer-timing","Timing","exact","Boyz","A limited response",
    ["Now · 2 CP","Before reply · no gain","Reply · 2 CP needed"],
    "The Boyz can spend 1 CP on an optional move now. Your plan requires a separate 2 CP response in the opponent’s turn. Both costs are exercise inputs. You have 2 CP and gain none before that response.",
    "Which budget keeps the response available?",["Spend 1 now","Either choice works","Save both CP"],2,
    "Spending even one CP leaves fewer than the two required at the response window.",
    "Subtract earlier spending before promising a later response.","If the first spend is essential, identify a response that needs no CP.",
    "2 − 1 = 1 CP. The later response costs 2 CP.","transfer-orks-timing");
  add("orks","transfer-roles","Roles","conditional","Meganobz","Who can trade next?",
    ["West · Boyz","Centre · Meganobz","East · Gretchin"],
    "The Boyz must keep screening West. The Gretchin must hold East. The Meganobz can stage behind either side but cannot switch sides before the next trade. Only West is expected to need a replacement.",
    "Where should the Meganobz stage to keep that replacement available?",["Behind East","Behind West","Either flank"],1,
    "A reserve behind East cannot get back to West by the stated deadline. Staging behind West preserves both existing jobs.",
    "Name the unit that takes over after a screen disappears.","If the likely pressure switches before you commit, revisit the reserve’s position.",
    "Test which lane can be reached after the Boyz are removed.","transfer-orks-roles");
  add("orruks","transfer-timing","Timing","conditional","Ardboyz","One window to reposition",
    ["Now · your turn ends","Next round · enemy first","Bridge · check before your turn"],
    "The next round’s order is supplied. The opponent will open and test the Bridge before your turn. The Ardboyz have one eligible reposition now and can also move in your next turn. Either move would reach the Bridge.",
    "Which window can put them there for the test?",["Reposition now","Move next turn","Both windows"],0,
    "The opponent’s test resolves before your next turn. The later move arrives after that check.",
    "Place the check between the declared turns before delaying a move.","If a reposition is unavailable, identify a unit already covering that crossing.",
    "Current reposition → opponent’s check → your next turn.","transfer-orruks-timing");
  add("orruks","transfer-roles","Roles","conditional","Gore-gruntas","Reserve the fast unit",
    ["Near · 3″","Far · 7″","Reserve · two units"],
    "Two lanes need a screen. Ardboyz have a clear 4″ move and Gore-gruntas have a clear 8″ move. Both start at the reserve point. The paths to Near and Far are 3″ and 7″. One unit can cover only one lane.",
    "Which assignment covers both lanes?",["Gore-gruntas near, Ardboyz far","Ardboyz near, Gore-gruntas far","Both near"],1,
    "Only the Gore-gruntas reach Far. The Ardboyz can cover Near with an inch remaining.",
    "Assign the job only one unit can do first.","If Far becomes unreachable, protect the more valuable lane.",
    "Near · 3″ fits 4″. Far · 7″ fits 8″ only.","transfer-orruks-roles");
  add("soulblight","transfer-timing","Timing","conditional","Dire Wolves","When can the screen return?",
    ["Wolves · removed","Gate · test now","Return · next turn"],
    "The exercise allows the removed Dire Wolves to return at Gate at the end of your next turn. The enemy tests Gate before then. The Blood Knights can cover Gate immediately but cannot get back in time if they leave.",
    "Which plan covers the first test?",["Wait for the Wolves","Keep the Knights at Gate","Move the Knights away"],1,
    "The supplied return is too late for this test. Only the Knights can hold the lane right now.",
    "Compare the return condition with the next threat window.","If the Knights leave, arrange another screen before relying on a return.",
    "The Gate test precedes the supplied return. No return ability is assumed beyond this exercise.","transfer-soulblight-timing");
  add("soulblight","transfer-roles","Roles","conditional","Blood Knights","Keep the counterattack",
    ["West · Wolves","Centre · Knights","East · Grave Guard"],
    "The Dire Wolves cover West and the Grave Guard cover East. A reserve must be able to respond to either lane after the opponent chooses one. Only the Blood Knights at Centre can reach both lanes. From a flank they reach that flank alone.",
    "Which position preserves both responses?",["West","East","Centre"],2,
    "The two screens already cover the lanes. Staying central keeps the counterattack available whichever side the opponent picks.",
    "Check both destinations before spending the mobile reserve.","If one screen collapses before you choose, commit to the threatened lane.",
    "Check the Knights’ reach to West and East independently.","transfer-soulblight-roles");

  function deck(army) {
    return contract().filter(cases.filter(q => q.army === army));
  }
  const type = q => ({skill:q.skill,title:"Field · "+q.game+" · "+q.family});
  function identify(game, faction) {
    return Object.keys(armies).find(k => armies[k].game === game && norm(armies[k].faction) === norm(faction));
  }
  // Link only a single exact unit line on the current version. Never
  // substitute a similar name or import profile data from the exercise.
  function active(store,q) {
    const a = store.active(q.game);
    if (!a || identify(q.game,a.faction) !== q.army) return null;
    const v = a.versions.find(row=>row.v===a.current) || a.versions.at(-1), units = v?.units;
    if (!Array.isArray(units)) return null;
    const matches = units.filter(u => u?.name === norm(q.unit));
    const unit = matches.length === 1 && matches[0].uid ? matches[0] : null;
    return {id:a.id,v:v.v,unitId:unit?.uid || null,note:unit ? store.note(q.game,a.faction,q.unit) : ""};
  }
  function open(store,q) {
    return store.openCourse(type(q));
  }
  function commit(store,q,option,opening) {
    if (!Number.isInteger(option) || !q.choices[option]) return null;
    const saved = active(store,q);
    return store.addAttempt({
      game:q.game,id:q.id,source:"drill",skill:q.skill,grade:q.grade,ok:contract().isRight(q,option),
      position:q.scene+" "+q.question,choice:q.choices[option],lesson:q.cue,
      course:{version:1,faction:q.faction,family:q.family,option,unitId:saved?.unitId || null}
    },{...type(q),displayTitle:q.title,army:saved,opening});
  }
  function source(a) {
    if (!a?.course || a.course.version !== 1 || a.source !== "drill") return null;
    const army = identify(a.game,a.course.faction);
    const q = deck(army).find(q => q.id === a.id && q.family === a.course.family);
    return q && q.skill === a.skill && q.grade === a.grade && q.cue === a.lesson && q.choices[a.course.option] &&
      contract().isRight(q,a.course.option) === a.ok ? q : null;
  }
  // A replay gap is self-assessed. Use it to choose the skill to practise,
  // without ever treating the review as a marked drill.
  function lessonSkill(a,army) {
    if (a.replay) {
      if (a.gap === "scoring") return "Scoring";
      if (a.gap === "feasibility") return "Timing";
      if (a.gap === "fallback") return "Roles";
      if (a.gap === "counterplay") return army === "orruks" ? "Priority" : "Counterplay";
    }
    return ["Scoring","Timing","Roles","Counterplay","Delivery","Priority","Denial","Trading"].includes(a.skill) ?
      a.skill : "Other";
  }

  // Only named army exercises and pinned replay decisions establish an army.
  // A currently selected list must never reassign earlier or legacy activity.
  function progress(store,game) {
    if (!store || !["40k","aos"].includes(game)) return [];
    const groups = new Map(), links = new Map(), today = store.today();
    for (const a of store.attempts(game)) {
      const army = identify(game,a.course?.faction || a.replay?.faction);
      if (!army) continue;
      const skill = lessonSkill(a,army), key = army + "/" + skill;
      if (!groups.has(key)) groups.set(key,{
        game,army,faction:armies[army].faction,skill,
        newN:0,newOk:0,famN:0,famOk:0,retries:0,retryOk:0,
        exact:0,conditional:0,judgment:0,unresolved:0,challenged:0,
        reviewed:0,replayNew:0,replaySeen:0,replayRetries:0,
        used:0,missed:0,noChance:0,unrated:0,upcoming:0
      });
      const t = groups.get(key);
      links.set(a.attemptId,t);
      if (a.dispute?.status === "open") { t.challenged++; continue; }
      if (a.replay) {
        if (!a.replay.revealed || !a.lesson) { t.unresolved++; continue; }
        t.reviewed++;
        if (a.seen === "retry") t.replayRetries++;
        else if (a.seen === "viewed" || a.replay.previouslySeen) t.replaySeen++;
        else if (a.seen === "new") t.replayNew++;
        continue;
      }
      const q = contract() && source(a);
      if (!q || !["new","familiar","retry"].includes(a.seen)) { t.unresolved++; continue; }
      t[q.grade]++;
      if (a.seen === "retry") { t.retries++; if (a.ok) t.retryOk++; }
      else if (a.seen === "familiar") { t.famN++; if (a.ok) t.famOk++; }
      else { t.newN++; if (a.ok) t.newOk++; }
    }
    // Every linked game contributes once, even if the same cue is reused.
    // A challenge withholds a grade, but cannot undo a player's report.
    for (const g of store.games(game)) {
      const l = g.tableLesson, t = l && links.get(l.attemptId);
      if (!t) continue;
      if (g.date > today) t.upcoming++;
      else if (l.outcome === "used") t.used++;
      else if (l.outcome === "missed") t.missed++;
      else if (l.outcome === "no-chance") t.noChance++;
      else t.unrated++;
    }
    return [...groups.values()].sort((a,b) => a.faction.localeCompare(b.faction) || a.skill.localeCompare(b.skill));
  }

  function opportunityText(used,missed) {
    const n = used + missed;
    return n ? "Used on " + used + " of " + n + (n === 1 ? " opportunity" : " opportunities") +
      " (" + Math.round(used * 100 / n) + "%)" : "";
  }
  function progressHTML(store,game) {
    const rows = progress(store,game);
    if (!rows.length) return "";
    const met = (ok,n) => n ? ok + "/" + n : "—";
    // Names come only from the local army and skill lists. Private text,
    // notes, opponent names, lesson contents and game results stay out.
    const item = t => {
      const lines = [];
      if (t.newN + t.famN + t.retries) {
        lines.push("Drill goals met · New " + met(t.newOk,t.newN) + " · Familiar " + met(t.famOk,t.famN) +
          " · Retries " + met(t.retryOk,t.retries));
        lines.push("Checks · Exact " + t.exact + " · Conditional " + t.conditional + " · Judgment " + t.judgment);
      }
      if (t.reviewed) {
        const older = t.reviewed - t.replayNew - t.replaySeen - t.replayRetries;
        lines.push("Replay self-reviews " + t.reviewed + " · New " + t.replayNew + " · Previously seen " + t.replaySeen +
          " · Retries " + t.replayRetries + (older ? " · Older " + older : ""));
      }
      if (t.unresolved || t.challenged) lines.push("Excluded · Unresolved " + t.unresolved + " · Challenged " + t.challenged);
      if (t.used + t.missed + t.noChance + t.unrated + t.upcoming) {
        lines.push("Table reports · Used " + t.used + " · Missed " + t.missed + " · No chance " + t.noChance +
          " · Unrated " + t.unrated + (t.upcoming ? " · Upcoming " + t.upcoming : ""));
        if (t.used + t.missed) lines.push(opportunityText(t.used,t.missed));
      }
      return '<li><b>' + t.skill + '</b><br>' + lines.join("<br>") + '</li>';
    };
    const sections = [...new Set(rows.map(t => t.faction))].map(faction =>
      '<h4>' + faction + '</h4><ul class="plan">' + rows.filter(t => t.faction === faction).map(item).join("") + '</ul>');
    return '<details class="pip-card" data-army-progress="' + game + '"><summary>Army practice and table reports · ' +
      (game === "aos" ? "AoS" : "40K") + '</summary>' + sections.join("") +
      '<p class="src">Only Used and Missed count as opportunities. Your reports and replay reviews are separate from drill goals.' +
      (rows.some(t => t.unresolved) ? " Unresolved includes unfinished reviews and exercises without a verified grade." : "") +
      '</p></details>';
  }
  function refreshProgress(panel,store,game) {
    if (!panel) return;
    const previous = panel.querySelector("[data-army-progress]");
    const html = progressHTML(store,game);
    if (previous) previous.remove();
    if (html) {
      panel.insertAdjacentHTML("beforeend",html);
      if (previous?.open) panel.querySelector("[data-army-progress]").open = true;
    }
  }
  function suggest(store,game,army,available = root.canPractiseReplay) {
    const active = store.active(game);
    if (!army && active) {
      army = identify(game,active.faction);
      if (!army) return null;
    }
    const rows = store.attempts(game);
    const reports = new Map();
    for (const g of store.games(game)) {
      const l = g.tableLesson;
      if (g.date <= store.today() && ["used","missed"].includes(l?.outcome) && !reports.has(l.attemptId))
        reports.set(l.attemptId,l);
    }
    const attempts = [];
    for (const a of rows) {
      if (a.dispute?.status === "open") continue;
      const q = source(a), replay = a.replay?.revealed && a.lesson && identify(game,a.replay.faction);
      const side = q?.army || replay;
      if (!side || (army && side !== army)) continue;
      const reported = reports.get(a.attemptId);
      // A report can raise a new issue even after an earlier success.
      // Used is evidence of an opportunity, never a correct drill grade.
      if (replay && !a.gap && reported?.outcome !== "missed") continue;
      const skill = lessonSkill(a,side);
      if (!deck(side).some(x => x.skill === skill)) continue;
      if (replay && !available?.(game,a.replay)) continue;
      const missed = reported?.outcome === "missed";
      attempts.push({a,q,side,skill,missed,at:missed ? reported.updated : a.at});
    }
    const needs = attempts.filter(x => x.missed || x.a.ok === false).sort((a,b) => b.at-a.at ||
      a.a.attemptId.localeCompare(b.a.attemptId));
    for (const need of needs) {
      const {side,skill,missed,q} = need;
      if (attempts.some(x => x.side === side && x.skill === skill && x.a.at > need.at && x.q &&
          x.a.ok === true && x.a.seen === "new" && x.a.course.family !== q?.family)) continue;
      const candidates = deck(side).filter(x => x.skill === skill && x.family !== q?.family);
      const fresh = x => !store.seen(type(x)) && !rows.some(a => a.id === x.id || a.course?.family === x.family);
      const next = candidates.find(x => x.transfer && fresh(x)) || candidates.find(fresh);
      // An old or challenged attempt still consumes exposure, but must not
      // make that board eligible for a retry from a different replay cue.
      const retry = q || candidates.find(x => attempts.some(a => a.q?.id === x.id));
      if (!next && !retry) continue;
      if (!next && attempts.some(x => x.q?.id === retry.id && x.a.at > need.at && x.a.ok)) continue;
      const reason = missed ? "You marked a cue missed at the table." : q ?
        "Your last check on this board needs another look." : "You flagged this skill during replay review.";
      return {q:next || retry,retry:!next,reason};
    }
    return null;
  }
  const api = {armies,deck,identify,active,open,commit,source,suggest,progress,progressHTML,refreshProgress,opportunityText};
  if (node) module.exports = api;
  else root.WHGameCourse = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
