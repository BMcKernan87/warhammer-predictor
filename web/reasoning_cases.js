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
  // ---------- R2 course families ----------
  function shockChecks({v,foe}) {
    return [
      check("You force the test. When does it decide control of their marker?",
        "In their Command phase, before their end-of-phase scoring","The test happens in their Battle-shock step, before that primary check.",
        "At the end of your own turn","The test is taken in their Command phase, not yours."),
      v?check("Their Leadership is now 6+. What changes in your sums?",
        "Fewer failing rolls, so the denial is worth less","They fail only on 2 to 5, which is 10 rolls in 36.",
        "Nothing, because any test can fail","The chance of failure is what makes the split worth it."):
      check("What has to be true after your shooting to force the test?",
        "Five or fewer of the ten models remain","Half strength or below triggers the test.",
        "At least one model was removed","One casualty does not reach half strength."),
      check("Assume "+foe+"'s player has a command point left. What can cancel your plan?",
        "Insane Bravery to pass the test automatically","A stratagem can pass the test, so the denial never happens.",
        "Moving the unit off the marker","Moving it away gives you the marker without any test."),
      v?check("The split is no longer worth it. What keeps pressure on their marker?",
        "Take the 2 VP and plan a unit that can contest it next turn","You bank the points and still threaten the marker later.",
        "Shoot them to half anyway and hope","The average says the certain points are worth more."):
      check("Your shooting leaves six models, not five. What now?",
        "Use another unit to remove one more model","The test needs half strength, so one more casualty matters.",
        "Assume they test anyway","Above half strength they do not test.")
    ];
  }
  function reserveChecks({v}) {
    return [
      check("Why does the arrival spot matter for scoring?",
        "It decides which marker the unit can reach or threaten","Reserves are worth their points only if they reach a job in time.",
        "It changes how many points the unit costs","Cost does not change with where it arrives."),
      v?check("Your spot is exactly 8″ away. What can still make it legal?",
        "Find a spot more than 8″ from every enemy unit","Moving the spot a little further away satisfies the rule.",
        "Measure from the centre of their unit instead","You measure to the closest enemy model."):
      check("What do you measure to confirm the arrival?",
        "Horizontal distance to the closest enemy model","The rule is about every enemy unit, measured horizontally.",
        "Distance to the objective marker","The marker distance doesn't decide whether it can arrive."),
      check("How can your opponent stop the arrival before your turn?",
        "Spread units so no spot is more than 8″ away","Screening the space denies every legal spot.",
        "Hold their units on their own markers","Staying back leaves room to arrive."),
      v?check("No legal spot is close enough to charge. What is your fallback?",
        "Arrive further back to score or screen next turn","The unit still has a job even if it can't charge.",
        "Keep it in reserve past round three","Ordinary reserves must arrive by the end of round three."):
      check("You arrive 9″ away and the charge fails. What protects the unit?",
        "Plan its arrival behind cover or near support","A failed long charge leaves it exposed, so plan the cover first.",
        "Charge a different target the same turn","A unit makes one charge move in a turn.")
    ];
  }
  function precisionChecks({v,foe}) {
    return [
      check("Why aim Precision at the leader of "+foe+"?",
        "Removing it removes the buff or ability it gives","The value of sniping is in what the leader enables.",
        "Characters always give the most VP","VP depend on the mission, not on being a Character."),
      v?check("Only the bodyguard is visible. Where can you shoot from instead?",
        "A position with sight to the Character model itself","Precision needs the Character to be visible.",
        "Any position that sees the unit","Seeing the unit is not enough for Precision."):
      check("Before allocating, what do you check?",
        "That the Character is visible to the attacking models","Visibility is required to pick its allocation group.",
        "That the bodyguard is at half strength","Precision does not depend on the bodyguard's strength."),
      check("How can your opponent protect the leader?",
        "Keep the Character out of sight behind its bodyguard and terrain","Blocking sight to the Character removes Precision targeting.",
        "Put the unit on an objective","Being on an objective does not protect against Precision."),
      v?check("You can't see the Character this turn. What else keeps its buff in check?",
        "Shoot the bodyguard so the Character is exposed next turn","Thinning the unit can open sight lines later.",
        "Skip shooting the unit entirely","Doing nothing leaves the buff and the unit intact."):
      check("The Character dies with attacks left over. What happens to them?",
        "They go back to normal allocation against the bodyguard","Remaining Precision attacks return to the normal order.",
        "They are lost","Leftover attacks still resolve against the unit.")
    ];
  }
  function endgameChecks({v}) {
    return [
      check("What decides whether the marker you leave still scores?",
        "When this round's primary is checked","The timing of the check decides which positions count.",
        "How many markers you hold at the start of the turn","The count at the start doesn't matter if the check comes later."),
      v?check("It is round five. When should your scorers be in place?",
        "At the end of your turn","In round five this primary is checked at the end of your turn.",
        "At the end of your Command phase","That window applies before round five for this primary."):
      check("It is round three. When should your scorers be in place?",
        "At the end of your Command phase","The primary is checked then, so you can move afterwards.",
        "At the end of your turn","This primary is checked earlier in round three."),
      check("What can your opponent do about a marker you take in round five?",
        "Contest or remove your scorer before your turn ends","Only your own turn remains, so their last chance is in the turn before.",
        "Score it themselves at the end of the battle","Your end-of-turn check is what counts for you."),
      v?check("Your round-five scorer may die before the end of your turn. What do you prepare?",
        "A second unit that can reach the marker by the end of your turn","A backup keeps the last check covered.",
        "Rely on the end of the Command phase","That window is not used for this primary in round five."):
      check("In round three you score, then move off. What do you check next?",
        "Whether the opponent can take the marker you left","Moving off can hand them points at their next check.",
        "Whether you scored twice","You score once per check.")
    ];
  }
  function magicChecks({v}) {
    return [
      check("What two rolls decide whether your spell takes effect?",
        "Your casting roll, then their unbinding roll against it","Both rolls count: cast, then survive the unbind.",
        "Your casting roll only","An unbinder can still stop a successful cast."),
      v?check("You now have +1 to cast. Why does it help twice?",
        "It makes the cast likelier and raises the total they must beat","A higher casting roll is also harder to unbind.",
        "It only helps you reach 7","The bonus also raises the total the unbinder must beat."):
      check("What do you check before casting?",
        "Range and visibility to the target, and whether their Wizard is in unbind range","These decide if the spell can be cast and unbound.",
        "Whether the target is on an objective","Objectives don't change casting or unbinding."),
      check("How can your opponent make the spell fail more often?",
        "Keep a Wizard in range to unbind","An unbinder takes a share of your successful casts.",
        "Move their units onto objectives","That doesn't affect casting."),
      v?check("The spell is unbound. What is your fallback?",
        "A second plan that doesn't need the spell","A backup stops one roll from deciding the turn.",
        "Cast the same spell again with the same Wizard","A Wizard usually can't repeat the same spell in one phase."):
      check("Your plan depends on this spell. What lowers the risk?",
        "Cast with a modifier or from out of their unbind range","Removing the unbind makes success much more likely.",
        "Cast it last","Order alone doesn't change these odds.")
    ];
  }
  function banishChecks({v}) {
    return [
      check("When both actions matter equally, what decides between them?",
        "The chance each one succeeds","With equal value, take the likelier success.",
        "Which one sounds stronger","Without a value difference, the odds decide."),
      v?check("The banishment value drops to 6. What changes?",
        "Banishing becomes likelier than casting at 7","6+ on 2D6 succeeds more often than 7+.",
        "Nothing, casting is always better","The numbers now favour banishing."):
      check("What roll does banishing at 8 need?",
        "8 or more on 2D6","You need the banishment value or more on 2D6.",
        "More than 8 on 2D6","Equal to the banishment value is enough."),
      check("How can your opponent punish you for banishing?",
        "Use the turn you didn't cast to strengthen another threat","Your choice gives up the spell's effect.",
        "Recast the same manifestation immediately","Recasting is their next turn's choice, not an instant reply."),
      v?check("The banish fails. What is your fallback?",
        "Keep units clear of the manifestation's reach","Positioning limits its effect while it remains.",
        "Try again with the same Wizard this phase","One Wizard usually gets one attempt."):
      check("The cast fails. What is your fallback?",
        "A unit that can do the spell's job another way","A backup covers the failed roll.",
        "Assume it worked","A failed cast has no effect.")
    ];
  }
  function deployChecks({v,foe}) {
    return [
      check("Why measure their charge threat at deployment?",
        "It decides who gets to strike first","Staying out of reach lets you choose the first fight.",
        "It changes the battleplan","The battleplan is fixed."),
      v?check("You deploy 22″ away. What can still bring them in?",
        "A rule that adds movement or a charge bonus","Extra movement shortens the gap you measured.",
        "Your own unit's size","Your size doesn't change their reach."):
      check("They need 8+ after moving. What gives that number?",
        "8″ left after their 10″ move, finishing within ½″","The remaining gap sets the roll.",
        "18″ minus 2D6","They move first, then roll for the remaining distance."),
      check("How can "+foe+" get closer than you planned?",
        "A pre-game or redeploy move","Extra moves before the charge close the gap.",
        "Charging a different unit","A different target doesn't change your unit's distance."),
      v?check("Staying 22″ back leaves an objective uncovered. What do you do?",
        "Send a cheap unit forward and keep the main unit back","A screen covers the marker without exposing the key unit.",
        "Move the main unit up anyway","That throws away the safe distance you planned."):
      check("You can't stay out of reach. What is your fallback?",
        "Screen the approach with a cheap unit","A screen absorbs the charge instead of the key unit.",
        "Hope the charge fails","A 41.7% chance is not a plan.")
    ];
  }
  function commandChecks({v}) {
    return [
      check("What do you compare before spending the point?",
        "The re-roll's chance times its value against the point's later value","Both sides need a value to compare.",
        "Only the chance of the re-roll","Without the value of keeping it, the chance alone doesn't decide."),
      v?check("The charge needed 10. Why keep the point now?",
        "The re-roll succeeds too rarely to beat its later value","1 in 6 times 4 VP is less than 1 VP.",
        "Re-rolls never work on 10s","They work, just not often enough here."):
      check("When can Forward to Victory be used?",
        "After the charge roll","It re-rolls a charge roll that has been made.",
        "Before the charge roll","It is used after you see the roll."),
      check("What does your opponent gain if you spend the point?",
        "You can't use All-out Defence in their turn","Spending it now removes a later option.",
        "They gain a command point","Your spending doesn't give them points."),
      v?check("You keep the point. What do you do with the unit that failed?",
        "Keep it safe and ready for next turn","It still threatens later if it survives.",
        "Leave it in the open","A failed charger is already exposed."):
      check("The re-roll fails too. What is your fallback?",
        "Another unit that can contest the marker","A backup covers both failed rolls.",
        "Charge again with the same unit","It can't charge again this turn.")
    ];
  }
  // Measuring lessons on exact boards (board_lessons.js). Generic to the four slices.
  function measureChecks({v,foe}) {
    return [
      check("Two plans differ by one marker at the next control check. What do you count?",
        "Control from models within range at that check","Only models within range when control is checked add to it.",
        "Every model in the unit","Models out of range add nothing to that marker."),
      v?check("A route looks short on the ruler. What proves the move is possible?",
        "Measure around the terrain from the base edge","A straight line through a wall overstates what can reach.",
        "Measure from the unit's centre","A centre point ignores the base and the route."):
      check("Where do you measure a charge from?",
        "The closest base edge to their closest base edge","That is the distance the roll has to cover.",
        "Between the two unit centres","Centres can point to the wrong target."),
      check("How can "+foe+" get past a screen?",
        "Through a gap wider than the no-go circles allow","Each screening model blocks only a circle around itself.",
        "By moving through your models","Models cannot pass through enemy models."),
      v?check("The measured plan falls short by a fraction of an inch. What next?",
        "Choose a plan that still works if the move is short","A plan that depends on a fraction has no margin.",
        "Assume the opponent measures generously","The measurement decides it, not goodwill."):
      check("Your best removal still loses the marker. What is the fallback?",
        "Bring another unit into range or deny their score","The control count can change only by adding or removing models in range.",
        "Remove different models","The best removal is already counted."),
    ];
  }
  function moveChecks({v}) {
    return [
      check("Why decide before running whether the unit must charge?",
        "Running usually stops it charging that turn","The choice to run closes the charge option.",
        "Running costs a command point","Running is free; At the Double is the command."),
      v?check("The warscroll allows run and charge. What do you still check?",
        "The charge distance after the run","Running further still leaves a charge roll to make.",
        "Whether it shot this turn","Shooting doesn't decide this rule."):
      check("Where does the rule allowing run and charge come from?",
        "The unit's own warscroll or another stated ability","Only a specific rule overrides the core restriction.",
        "Any unit with high Move","Speed alone doesn't allow it."),
      check("How can your opponent exploit a unit that ran?",
        "Catch it in the open on their turn","A unit that ran and didn't charge is easier to reach.",
        "Ignore it","A unit in position still matters to them."),
      v?check("The run comes up short. What then?",
        "Charge a closer target or hold the position","The charge roll still needs a target in reach.",
        "Run again","A unit runs once a turn."):
      check("You need both distance and a charge. What is the alternative to running?",
        "A normal move plus the charge roll","Moving without running keeps the charge open.",
        "Run and then try the charge anyway","Without a rule, it can't charge after running.")
    ];
  }
  function damageChecks({v}) {
    return [
      check("What decides which weapon does more damage here?",
        "The chance per attack after hit, wound and save","Multiply the three steps.",
        "The weapon with Rend always wins","Rend helps less against a poor save."),
      v?check("Against a 6+ save, why does Rend 1 add little?",
        "The save barely stops anything already","Removing a 6+ save adds only one sixth.",
        "Rend doesn't apply to 6+ saves","It applies, but it adds little."):
      check("Against a 3+ save, why does Rend 1 help?",
        "It turns a 3+ save into a 4+","A good save loses a lot from one point of Rend.",
        "It improves the hit roll","Rend changes the save, not the hit."),
      check("What can the target do to change your choice?",
        "Use a ward or a save bonus","A save bonus favours Rend; a ward cuts both equally.",
        "Move onto an objective","Objectives don't change saves."),
      v?check("Both weapons are close. What else decides?",
        "Which one leaves your unit better placed afterwards","Position and the next turn can matter more than a small damage edge.",
        "Always the cheaper one","Cost doesn't change the fight now."):
      check("You switch to the Rend weapon and still don't kill it. What then?",
        "Plan a second unit to finish the job","A backup covers the average shortfall.",
        "Assume the average happened","Dice vary around the average.")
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

  function construction({v}) {
    return [
      check(v?"What makes a flank screen worth its cost?":"What makes a home holder worth its cost?",
        "The scoring checks it protects","Compare the score with and without that group.",
        "Only its damage per point","Preventing a loss of control can change the score by itself."),
      check("How do you price a change that frees an expensive group?",
        "Subtract the removed cost before adding both purchases","The total must include the new unit and its repair.",
        "Count the damage upgrade alone","The replacement also takes points from the budget."),
      check("Where can the opponent exploit a missing role?",
        "At the objective or lane the group vacated","Check their fastest approach to the gap.",
        "Only in the fight against the new unit","They may avoid the strongest unit entirely."),
      check("If the new unit cannot reach the centre, what still needs a plan?",
        "Who can cover the central scoring check","Check the remaining groups and their other commitments.",
        "How to claim both jobs with the same group","The positions are separate and the jobs overlap in time.")
    ];
  }

  function forDrill(q,c={}) {
    if(!q || !c || !["40k","aos"].includes(c.game) || c.benchmark || c.setup?.benchmark ||
      (typeof benchmarkMode==="function" && benchmarkMode()))return [];
    const aos=c.game==="aos";
    const families={Construction:construction,Scoring:aos?battleplan:primary,Delivery:delivery,Roles:roles,Timing:timing,
      Priority:aos?priority:null,Denial:aos?null:denial,Counterplay:aos?null:intervention,
      Resources:aos?null:resources,Trading:aos?trading:null,
      "Battle-shock":aos?null:shockChecks,Reserves:aos?null:reserveChecks,Precision:aos?null:precisionChecks,Endgame:aos?null:endgameChecks,
      Magic:aos?magicChecks:null,Banish:aos?banishChecks:null,Deployment:aos?deployChecks:null,Commands:aos?commandChecks:null,
      Movement:aos?moveChecks:null,Damage:aos?damageChecks:null,Measuring:measureChecks};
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
