/* Short, authored battlefield decisions. Each scene states its own facts.
 * The lane sketches never contribute distances, profiles or other rules.
 * A stable family key groups alternate facts independently of the title. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const contract = () => node ? require("./scenario_contract.js") : root.WHScenario;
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
    const v = a.versions.at(-1), units = v?.units;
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
      if (replay && !available?.(game,a.replay)) continue;
      const skills = {counterplay:game === "40k" ? "Counterplay" : side === "orruks" ? "Priority" : "Counterplay",
        scoring:"Scoring",fallback:"Counterplay",feasibility:"Timing"};
      const skill = q ? q.skill : skills[a.gap] || a.skill;
      if (!deck(side).some(x => x.skill === skill)) continue;
      if (!q && !reported && !a.gap) continue;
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
      const retry = q || candidates.find(x => rows.some(a => a.id === x.id));
      if (!next && !retry) continue;
      if (!next && attempts.some(x => x.q?.id === retry.id && x.a.at > need.at && x.a.ok)) continue;
      const reason = missed ? "You marked a cue missed at the table." : q ?
        "Your last check on this board needs another look." : "You flagged this skill during replay review.";
      return {q:next || retry,retry:!next,reason};
    }
    return null;
  }
  const api = {armies,deck,identify,active,open,commit,source,suggest};
  if (node) module.exports = api;
  else root.WHGameCourse = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
