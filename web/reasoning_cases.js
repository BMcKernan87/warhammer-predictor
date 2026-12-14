/* Independent checks for the decision-making process. Each extra condition
 * applies to that question alone. No ranking, score result or answer from the
 * parent drill is used here. Values returned to the UI are plain text. */
(function (root) {
  "use strict";
  const keys = ["scoring", "feasibility", "counterplay", "fallback"];
  function check(prompt, good, why, other, miss, third, reason) {
    const options = [{text:good,ok:true,why}, {text:other,ok:false,why:miss}];
    if (third) options.push({text:third,ok:false,why:reason});
    return {prompt,options};
  }
  // Keep option order stable when the page redraws. Use a separate rotation
  // for each question, independent of the index of the player's original move.
  function rotate(item, key, id) {
    let n=0;
    for (const c of id+"|"+key) n=(Math.imul(n,31)+c.charCodeAt(0))>>>0;
    const a=item.options, i=(n^(n>>>7))>>>0, offset=i%a.length;
    return {key,prompt:item.prompt,options:a.slice(offset).concat(a.slice(0,offset))};
  }

  function primary({v,foe}) {
    return [
      check(v?"The flank changes hands twice. Which snapshot feeds this primary check?":"Which record would let you reconstruct the Command phase score?",
        "Control by marker at the scoring window","Record where each side actually has control when the primary is checked.",
        "The markers each side reached during movement","A unit can reach a marker and lose it before scoring.",
        "The last turn’s total number of controlled markers","The total omits locations and may be out of date."),
      v?check("On the real board a replacement can reach home. What else must you verify before treating it as secured?",
        "Its control against every opposing model in range","A legal move can still leave a contested or enemy-held marker.",
        "Whether it can see the group leaving home","Sight to the departing group does not establish who controls home."):
      check("Terrain blocks the straight line to the flank. Which measurement tests the proposed move?",
        "A legal path to a position that can contest","Include the detour and final footprint before counting the marker.",
        "The gap between objective centres","The unit starts at its own models and terrain changes the route."),
      check("Assume "+foe+" can either contest the flank before scoring or reach home just after. Which reply threatens the flank score now?",
        "Contest the flank before the check","It changes control in the scoring window you are comparing.",
        "Reach home after the check","Home can matter on a later turn. The current points have already been awarded."),
      v?check("During planning, the replacement loses its route. What needs a fresh comparison?",
        "Both lines with the replacement unavailable","The new blocker changes which duties the rest of the army can cover.",
        "Only the replacement’s average damage","Removing the route changes control even if damage stays identical."):
      check("The opponent blocks the flank before you move. Which reserve plan still contests it this turn?",
        "Use the second route with a legal endpoint in range","A second route preserves the goal when the first lane closes.",
        "Wait for a reserve unit arriving next round","That arrival is too late for the stated deadline.")
    ];
  }
  function denial({v,foe}) {
    return [
      check("A contest makes a marker neutral. How should you measure the denial?",
        "Compare the opponent’s own primary with and without that marker","The opponent’s scoring conditions determine the loss.",
        "Add the points you would gain by owning it","Neutralising it gives neither side control.",
        "Apply your primary to the opponent’s remaining markers","The two sides can have different primaries."),
      v?check("A screen leaves a gap. What proves your unit can get through?",
        "Check its base sizes, route and legal final positions","A visible gap may still be impassable for the group.",
        "Check only that its fastest model can reach the marker","The rest of the unit must also finish legally."):
      check("The route is clear. What still has to be true for a successful contest?",
        "The defender actually loses control by the check","A model arriving within range can still leave the enemy in control.",
        "Your unit finishes closer than the nearest defender","Relative distance alone does not settle control."),
      check("The defender wants to preserve home through the next check. Which use of "+foe+" directly defeats a contest that would otherwise tie control?",
        "Add enough control at home before the check","Extra local control can turn the tie back into a hold.",
        "Concentrate those models on the already safe flank","It reinforces another location and leaves the contest unchanged."),
      v?check("Suppose a safe contest falls short of the points needed to stay in the game. What should you assess next?",
        "Which legal alternative can reach the required swing","A low-risk outcome may still leave no route to victory.",
        "Which line leaves the most unused movement","Unused movement cannot close a known points gap."):
      check("Your raiding unit is removed before acting. What preserves the denial plan?",
        "Identify another unit that can contest before scoring","The replacement must meet the same deadline.",
        "Bring in the best damage dealer the following round","A later attack cannot undo a completed score.")
    ];
  }
  function battleplan({v,foe}) {
    return [
      check("Two plans end with the same number of friendly objectives. Which record supports a complete score?",
        "The exact markers, both sides’ control and completed tactics","Battleplan clauses can depend on a specific pair or on opposing control.",
        "Your control total and the tactics selected at setup","Selection and completion are different events.",
        "Your total army control value and remaining commands","Neither value shows which scoring conditions were achieved."),
      v?check("On the next tactic you intend to use a second unit. What should you check first?",
        "The named unit’s eligibility, timing and required position","Verify the actual card before committing the unit.",
        "Whether the same unit succeeded on a different card","One card does not establish eligibility for another."):
      check("A tactic needs two separate units at different locations by turn end. What makes it feasible?",
        "A legal route and eligible endpoint for each unit","Both units must complete their parts before the deadline.",
        "Enough total movement when both moves are added","One unit cannot spend the other unit’s movement."),
      check("Assume a battleplan bonus depends on holding a particular pair. Which reply by "+foe+" breaks it?",
        "Deny one marker of the pair before scoring","That removes a required part of the pair.",
        "Capture an unrelated marker while you keep both","It may affect other clauses but leaves the pair intact."),
      v?check("A later score requires the same flank. The current group cannot survive a reply. What makes the follow-up credible?",
        "Stage a second group that can reach it after the reply","A reachable replacement can restore control.",
        "Count the same group’s control again after it is removed","Lost models cannot provide the second hold."):
      check("A judge has yet to settle a special clause. How do you decide whether the ruling matters?",
        "Compare both lines with the clause awarded and withheld","The comparison exposes whether the ruling changes your plan.",
        "Split the clause’s points equally between the plans","That assumes a result the ruling has not established.")
    ];
  }
  function priority({v,foe}) {
    return [
      check("You want to assess a play through the opponent’s next activation. Which accounting is fair?",
        "Use the same end point for both score changes","Otherwise one line includes the reply while the other stops early.",
        "End each line after its own highest scoring moment","Choosing different endpoints hides what the opponent recovers."),
      v?check("Assume you can act first. Which check supports a plan to withdraw?",
        "Confirm a legal escape path and room for the entire unit","Taking the first turn does not create space.",
        "Confirm the nearest friendly unit has a high Move value","An ally’s speed cannot clear a blocked retreat route."):
      check("A screen is meant to keep a second group safe. Which check tests it?",
        "Trace routes around both ends to the protected group","A short path around an edge can bypass the screen.",
        "Measure the gap between the two friendly unit centres","That misses the opponent’s approach angles."),
      check("Assume "+foe+" can move before your next activation. Which reply cuts off your only exit?",
        "Occupy the narrow gap leading to safety","Closing the route removes the retreat option.",
        "Attack a different lane while the gap stays clear","Pressure elsewhere leaves the exit usable."),
      v?check("The escape route closes before your first move. Only one safe endpoint remains. What preserves the unit?",
        "Use the legal move into cover at that endpoint","The revised plan still reaches safety.",
        "Start the original withdrawal and leave models in the blocked gap","The original endpoint is no longer legal."):
      check("You cannot rely on the next turn going your way. How can you test the plan before committing?",
        "Play both orders through the same scoring deadline","That shows whether the weak branch is survivable.",
        "Use your preferred order and save the rerun for after the game","That postpones the risk check until the decision has passed.")
    ];
  }
  function resources({v}) {
    return [
      check("The primary is checked at the end of your Command phase. Which group state decides whether the beam paid off?",
        "Its OC on the marker at that check","Control at the scoring check is what the beam is buying.",
        "How many wounds it restored in total","Healing that returns no model can leave OC unchanged.",
        "How many points the Wraiths cost","Points spent on models are separate from victory points."),
      v?check("Only one wound is missing from the injured Wraith. What do you count before choosing where the beam goes?",
        "Wounds needed to finish it and return one more Wraith","Two wounds bring a fourth Wraith back, so the plain roll may already be enough.",
        "The Reanimator's distance to the enemy","Its safety matters later. It does not change the wounds this group needs."):
      check("The Reanimator must be in range of the group it beams. What do you check before relying on it?",
        "Its range to this group and that it has not already used the beam","A beam out of range or already spent adds nothing.",
        "That the Wraiths can see the Reanimator","The check is about the beam's own range and use, not the Wraiths' sight."),
      check("Your opponent can shoot the group before your next Command phase. What can undo the Reanimation plan?",
        "Removing enough models that no roll gets back to 9 OC","Fewer survivors raise the wounds needed past what the dice can give.",
        "Shooting a different unit on another marker","That changes a different fight and leaves this count as it was."),
      v?check("Reanimation alone is now likely to be enough. Where should the beam go?",
        "To a unit where one more D3 changes control or saves a model","Spend it where it changes an outcome rather than adding a small margin.",
        "Here anyway, because more wounds are always better","The extra margin here is small compared with a change elsewhere."):
      check("You spend the beam here and the roll still falls short. What keeps the marker in play?",
        "A second unit that can add OC before the check","Another contributor covers the one-in-nine miss.",
        "Rerolling the Reanimation roll next turn","The check happens this phase. Next turn is too late.")
    ];
  }
  function trading({v,hammer,foe}) {
    return [
      check("You compare charging with holding back. Which result do you compare at the end?",
        "The VP swing after their reply","Both lines should be judged at the same point, after the punishment can happen.",
        "Damage dealt if the charge connects","Damage that changes no VP swing is not the stated goal."),
      v?check("The gap is now 7 inches. What do you measure before trusting the new odds?",
        "The whole path to a legal position within ½″ of the target","A shorter straight line can still mean a longer legal path.",
        "The distance from your General to the charger","That distance does not change the charge roll needed."):
      check("A charge needs the roll plus finishing within ½″. What turns 9 inches into the roll you need?",
        "Subtract the ½″ and round up, so 9+ on 2D6","You must finish within ½″, so 8½″ rounds up to a 9.",
        "Add 1 for the base size, so 10+","Base size is already inside the measured gap."),
      check("Assume "+foe+" acts before your next activation. What makes a failed charge expensive?",
        "Their unit can reach the stranded charger","The stated 3 VP punishment depends on that reply.",
        "Their unit stays on its own marker","Staying put leaves your failed charger alone."),
      v?check("You charge and fail. What reduces the 3 VP punishment?",
        "A second unit that can screen the stranded charger","Covering the exposed unit cuts the opponent's reward.",
        "Another long charge with a different unit","A second gamble adds risk without covering the first unit."):
      check("You hold back with "+hammer+". What should it do this turn?",
        "Stay out of reach and threaten the marker next turn","Holding keeps the unit and the threat for later.",
        "Move into the open next to the target","That invites the punishment without the reward.")
    ];
  }
  function delivery({v,naz,hammer,foe}) {
    const unit=naz?"Nazdreg’s group":hammer;
    return [
      check("The attackers clear the defenders. A different enemy unit is also near the marker. Which fact decides whether the play scores?",
        "Who controls the marker at the scoring check","Surviving nearby groups can still prevent control.",
        "How many defending models the attackers removed","Casualties alone cannot establish ownership.",
        "How much the destroyed unit cost","Points spent on models are separate from victory points."),
      naz?check(v?"Two staging spots offer different charge rolls. Which board check makes their comparison fair?":"Both groups can reach the nearest defender. What else must you check to use the full melee result?",
        "How many Meganobz can legally fight at each endpoint","The reference result assumes every fighter can participate.",
        "Whether Nazdreg alone can reach a Terminator","Getting the leader there may leave bodyguards unable to fight."):
      check("A wall forces "+unit+" around one end of the lane. What must you verify before using the original odds?",
        "The new route, legal endpoint and roll now needed","The direct measurement may understate the move required.",
        "Only the target’s save against the strongest attack","Defence affects the fight after the unit gets there."),
      check("Imagine a defender can place a cheap unit before your charge. What forces "+unit+" to change targets if there is only one legal approach?",
        "Block the approach with the cheap unit","The screen denies access to the original target through that lane.",
        "Put the cheap unit behind the intended target","It can support a later reply but leaves the approach clear."),
      v?check("The short route disappears. You must keep the unit alive for next turn. Which alternative meets that goal under these assumptions?",
        "Stage out of reach behind the nearby ruin","The protected endpoint retains the fighting unit for the next turn.",
        "Attempt a longer charge whose failure guarantees losing the unit","That line can work, but it cannot guarantee preservation."):
      check("If the charge fails, who can still score an uncontested flank this turn?",
        "A second eligible unit already on the flank marker","Its scoring position is independent of the charge result.",
        "A second unit that can only arrive next turn","The later arrival cannot cover this scoring window.")
    ];
  }
  function roles({v,foe}) {
    return [
      check("A marker scores at turn end. A screen only matters through the enemy approach. What information tells you whether one group could do both in a later turn?",
        "The two locations, deadlines and legal moves between them","Two jobs can coexist if they share space or the unit has time to move.",
        "The group’s total number of models","Extra bodies cannot guarantee a route between separated jobs."),
      v?check("A new group is available. Its first job ends after the distant marker scores. Can it be your backup at that marker?",
        "Only if its existing position also covers that marker","The first job lasts beyond the deadline.",
        "Yes, provided it can reach the marker on its next move","Speed on a later turn cannot recover an earlier score."):
      check("Two matching squad names appear on your plan. How do you verify the second assignment is real?",
        "Trace both assignments to different groups on the table","A name can describe multiple copies or refer twice to one squad.",
        "Check that the datasheet lists both capabilities","The profile cannot tell you how many independent groups are present."),
      check("Suppose "+foe+" can force one unit to stay put. Which target breaks a plan with two home defenders and one mobile scorer?",
        "Pin the only mobile scorer before it moves","The distant marker has no replacement.",
        "Pin one of the home defenders at home","The held unit can still do its assigned job."),
      v?check("The newly available group is lost. You can protect only one of two markers. Which fact should guide the choice if all later consequences are equal?",
        "The victory points each marker secures or denies at the next check","The score impact measures the trade directly.",
        "The cost of the last model lost near each marker","Previously spent points cannot score a marker now."):
      check("If no replacement can arrive, what is the most useful change for the next deployment?",
        "Stage an independent group within reach of the spare job","An independent route removes the scheduling conflict.",
        "Put more models in the home group without changing its footprint","A stronger home group still covers only the same location.")
    ];
  }
  function intervention({v,foe}) {
    return [
      check("The aim is to keep a marker until the next check. Which result measures a successful intervention?",
        "Friendly control after the fight and any legal replies","Protecting the score is the declared goal.",
        "Making contact with the highest-value enemy","That fight can succeed while the marker is lost."),
      check("In a second position, the target is close but terrain blocks the direct path. What must be verified before spending CP?",
        "A legal path and enough room for the final placement","The reaction still needs a valid charge route.",
        "Whether any friendly model can see the marker","Visibility alone cannot prove legal placement."),
      v?check("Imagine "+foe+" has two ways to approach. Which one can keep your unit away from the marker even if you fight?",
        "Draw contact into the side lane beyond control range","The combat can happen without bringing you onto the marker.",
        "Offer contact directly on the marker with no further obstacle","That leaves the marker accessible to you."):
      check("A second enemy unit is ready to contest. Which reply makes spending your last CP away from the marker risky?",
        "Send that unit onto the undefended marker","Winning the diversion can leave your objective open.",
        "Leave that unit guarding a distant empty lane","That does not exploit the gap in your defence."),
      check("Suppose the reaction is unavailable. Your objective needs more friendly control before the check. Which preparation helps?",
        "Place a second defender within range before the threat arrives","It adds independent control even if the reaction fails.",
        "Plan a counterattack after the scoring window closes","A later fight cannot preserve the earlier score.")
    ];
  }
  function timing({v,foe}) {
    return [
      check("For this separate exercise, a control bonus lasts until the end of the current phase. What must you establish before counting it toward a marker?",
        "Whether the bonus is active when control is measured","A bonus that expires before the check cannot change that check.",
        "Whether the bearer was present at deployment","The initial deployment does not settle the current timing."),
      v?check("A separate ability is limited to one use per army each turn. Two units have it. What do you check?",
        "Whether any friendly unit used that ability this turn","The stated limit is shared across the army.",
        "Whether this particular model already used it","Checking only one model overlooks a use elsewhere."):
      check("Suppose a bonus applies only while leading a unit. What proves the recipient qualifies?",
        "Confirm the active attachment and recipient in the rule","The stated condition requires a current attachment.",
        "Confirm both units share a faction and are close","Proximity alone does not create an attachment."),
      check("In this example a support benefit requires a nearby provider. What could "+foe+" do to switch it off before the check?",
        "Remove the only provider before the trigger","The recipient no longer meets the stated condition.",
        "Remove a distant unit while the provider remains in range","That leaves the required relationship intact."),
      check("Your scoring unit loses a planned bonus. Which fallback test isolates its effect?",
        "Recount control without the bonus before choosing a replacement","The unit may still do its job without extra help.",
        "Use its earlier boosted result as the next estimate","The earlier result includes a benefit that has gone away.")
    ];
  }

  function forDrill(q,c={}) {
    if(!q || !c || !["40k","aos"].includes(c.game) || c.benchmark || c.setup?.benchmark ||
      (typeof benchmarkMode==="function" && benchmarkMode()))return [];
    const aos=c.game==="aos";
    const families={Scoring:aos?battleplan:primary,Delivery:delivery,Roles:roles,Timing:timing,
      Priority:aos?priority:null,Denial:aos?null:denial,Counterplay:aos?null:intervention,
      Resources:aos?null:resources,Trading:aos?trading:null};
    if(!Object.hasOwn(families,q.skill)||!families[q.skill])return [];
    const name=(list,pattern,fallback)=>{
      const all=(list||[]).filter(u=>typeof u?.name==="string"&&u.name.trim());
      return (all.find(u=>pattern.test(u.name))||all[0])?.name || fallback;
    };
    const facts={v:!!q.variant,naz:!aos && q.choices?.[0]==="Nazdreg with three",
      hammer:name(c.own,/Meganobz|Skorpekh|Gore.gruntas|Blood Knights/i,"the attacking unit"),
      foe:name(c.enemy,/Blood Knights|Gore.gruntas|Boyz|Wraiths/i,"the opponent")};
    const id=String(q.id||q.skill)+"-"+Number(facts.v);
    const checks=families[q.skill](facts).map((item,i)=>rotate(item,keys[i],id));
    const places=checks.map(x=>x.options.findIndex(o=>o.ok));
    if(new Set(places).size===1) {
      const options=checks[id.length%checks.length].options;
      options.push(options.shift());
    }
    return checks;
  }
  const api={forDrill};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHReasoningCases=api;
})(typeof globalThis!=="undefined"?globalThis:this);
