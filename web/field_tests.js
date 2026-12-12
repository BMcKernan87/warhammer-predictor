/* Independent transfer checks. All scores, measurements, access and reply
 * outcomes below are exercise inputs. Names add context but never alter a key.
 * Keep each ID stable across seat and roster changes. Version a changed puzzle. */
(function (root) {
  "use strict";
  const skills = {scoring:"Scoring", feasibility:"Delivery", counterplay:"Counterplay", fallback:"Roles"};
  function cases(c = {}) {
    if (!["40k","aos"].includes(c?.game) || c.benchmark || c.setup?.benchmark) return [];
    const list = [];
    function add(focus,title,scene,question,choices,answer,why,cue) {
      list.push({id:"field-v1-"+c.game+"-"+focus,focus,skill:skills[focus],title,
        scene:"Hypothetical position. "+scene,question,choices,answer,why,cue,variant:false});
    }
    // Use matched unit names only where the role is appropriate. Keep labels
    // short and do not reuse a pasted list, saved decision or opponent narrative.
    function actor(units, pattern, fallback) {
      if (Array.isArray(units)) for (const u of units) {
        if (typeof u?.name !== "string") continue;
        const name = u.name.trim();
        if (/^[\p{L}\d ’'(),+.#–—-]{1,64}$/u.test(name) && pattern.test(name)) return name;
      }
      return fallback;
    }
    if (c.game === "40k") {
      const raiders=actor(c.own,/\b(Stormboyz|Ophydian Destroyers|Deffkoptas|Scouts)\b/i,"your mobile unit");
      const blocker=actor(c.enemy,/\b(Wraiths|Boyz|Nobz|Skorpekh Destroyers)\b/i,"a defending squad");
      add("scoring","The last two primary points",
        "Only 2 more of your primary VP can count. No other cap binds. Send "+raiders+" to the depot for 6 primary VP, the relay for 3 secondary VP plus 2 enemy VP denied, or the bunker to deny 4 VP. Each result is certain.",
        "Which move improves your score margin most this round?",
        ["Take the depot","Work the relay","Block the bunker"],1,
        "The relay improves your margin by 5 VP. The bunker saves 4. The depot adds only 2 after the cap. Denial helps your margin even when your own primary is almost full.",
        "Check both players’ remaining scoring room before moving a fast unit.");
      add("feasibility","Two transports, one departure",
        "Your transports have 12 and 8 spaces. The escort takes 6 plus 2 for its attached leader. The screen takes 6 and the scoring squad takes 5. Either vehicle can take any group if it fits. Keep groups intact and make one trip.",
        "Which load plan gets all three groups to the staging area?",
        ["Escort and scoring squad in the 12, screen in the 8",
         "Escort and screen in the 12, scoring squad in the 8",
         "Screen and scoring squad in the 12, escort in the 8"],2,
        "The screen and scorers use 11 spaces. The escort uses all 8 in the other transport. Pairing the complete escort with either of the other squads requires 13 or 14 spaces.",
        "Write a manifest for each transport. Count attached models and any extra space they take before assigning routes.");
      add("counterplay","One response across two lanes",
        "Your opponent can use "+blocker+" to cancel all scoring in one lane after seeing your assignments. Concentrating east offers 7 VP there. Splitting gives 3 VP east and 3 west. A feint gives 5 east and 2 west. There are no other effects.",
        "Which attack guarantees the most VP against the strongest reply?",
        ["Split evenly","Concentrate east","Feint west"],0,
        "The split guarantees 3 VP. The feint keeps 2 when the opponent shuts down the east. Concentrating can leave you with zero.",
        "Take the opponent’s best reaction against each plan before comparing what remains.");
      add("fallback","A reserve with two possible jobs",
        "A flank action has a 50% chance to score 6 VP. Sending your reserve there now guarantees those 6 instead. Sending it to the pier now adds 3 VP regardless of the action. If you wait for the roll, the reserve can salvage 5 VP on failure or add 2 at the pier on success.",
        "Which reserve plan guarantees at least 5 VP and has the highest average score?",
        ["Secure the flank now","Commit to the pier now","Decide after the action roll"],2,
        "Waiting gives 5 or 8 VP, averaging 6.5. Securing the flank guarantees 6. Committing to the pier gives 3 or 9, averaging 6 but missing the floor on a failed action.",
        "Check which decisions can legally wait until after the uncertain result. Preserve the option that covers a miss.");
    } else {
      const riders=actor(c.own,/\b(Gore[- ]gruntas|Blood Knights|Varanguard|Dracothian Guard)\b/i,"your cavalry");
      const threat=actor(c.enemy,/\b(Gore[- ]gruntas|Blood Knights|Kragnos|Prince Vhordrai|Maw[- ]grunta)\b/i,"the enemy hammer");
      add("scoring","Choose the order of two battle tactics",
        "Two turns remain. Complete one tactic per turn, each at most once. The gate earns 4 VP this turn only, costing 1 objective VP. The banner earns 5 on either turn. Success is certain. No other scores change.",
        "Which sequence maximises your extra VP across both turns?",
        ["Gate now, banner next turn","Banner now, hold position next turn","Hold position now, banner next turn"],0,
        "Taking the gate first nets 4 − 1 + 5 = 8 VP. Both alternatives earn only the banner’s 5. The gate is the opportunity that expires.",
        "Before choosing a tactic, mark its last realistic turn and price the objective you give up.");
      add("feasibility","Keep the cavalry in support range",
        "At combat start a hero’s effect requires every part of "+riders+" within 12″. Straight charge ends 7″ to 13″ from the hero. Hooked charge ends 9″ to 12″ away. Both are legal, with the same models fighting. The hero stays still.",
        "Which path keeps the effect for the fight?",
        ["Straight charge","Hooked charge","Both paths"],1,
        "The hooked finish keeps the far edge exactly at the allowed 12″. The nearest model on the straight route is closer, but its rear edge extends beyond the boundary.",
        "Check the farthest base after the move at the actual timing of the effect.");
      add("counterplay","Two fights, one first activation",
        "You fight first. The opponent responds on the other flank before your second fight. Left scores 5 VP if first, 3 if second. Right scores 4 VP if first. If right waits, "+threat+" wipes it for zero there. Add both flanks.",
        "Which first activation secures the higher combined score?",
        ["Fight on the left","Fight on the right","Either fight gives the same total"],1,
        "Right first banks 4 plus 3 left for 7 VP. Left first gives 5 plus zero. Waiting costs 4 on the right but only 2 on the left.",
        "Choose the fight that loses the most by waiting. Check strike order and the opposing activation before rolling.");
      add("fallback","Plan for either priority outcome",
        "You need at least 4 VP next turn in either turn order. Bridge relief gives 5 VP if you act first and 4 if they do. Shrine relief gives 8 or 2, respectively. Retreat gives 3 either way. Totals include the opposing reply.",
        "Which position keeps your target reachable under both turn orders?",
        ["Leave relief at the bridge","Send relief to the shrine","Retreat to the rear"],0,
        "The bridge’s lower result is 4 VP. The shrine can fall to 2. Retreat prevents a large loss but only yields 3. You do not need to know the chance of taking priority to answer this question.",
        "Name the minimum swing you need, then rehearse the next turn from both sides of the priority roll.");
    }
    return list;
  }
  const api={cases};
  if(typeof module!=="undefined" && module.exports)module.exports=api;
  else root.WHFieldTests=api;
})(typeof globalThis!=="undefined"?globalThis:this);
