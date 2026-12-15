/* One frozen VTT board, two friendly orders. Recheck every second route
 * against the first endpoint. Nothing is applied to source history. */
(function(root) {
  "use strict";
  const move = () => typeof module !== "undefined" && module.exports
    ? require("./game_move.js") : root.WHGameMove;

  // Like round_game, "first" names the side that opens the round, never
  // the first unit to activate. No turn, priority or resource is rolled.
  function options(game) {
    const aos = game === "aos";
    return {
      clocks:aos ? [
        ["first-first","You, then you"],
        ["first-second","You, then them"],
        ["second-first","Them, then you"],
        ["second-second","Them, then them"]
      ] : [["first","You open"],["second","Opponent opens"]],
      windows:[
        ["clear","Routes only"],
        ["each","After each order"],
        ["end","End of your turn"],
        ["round","End of this round"],
        ...(aos ? [["next","Start of your next turn"]] :
          [["command","Your Command before moving"],["next","Your next Command"]])
      ]
    };
  }
  function timing(game,clock,window) {
    if (game !== "aos" && game !== "40k") return null;
    const {clocks,windows} = options(game);
    if (!clocks.some(([k]) => k === clock) || !windows.some(([k]) => k === window)) return null;
    const [now,next = now] = clock.split("-");
    const replies = (now === "first" ? 1 : 0) + (next === "second" ? 1 : 0);
    const between = window === "next" ? replies : window === "round" && now === "first" ? 1 : 0;
    const consecutive = replies === 0 ? "own" : replies === 2 ? "opponent" : null;
    return {between,consecutive,replies};
  }

  function compare(scene,terrain,plan) {
    const invalid = {reason:"Choose two different living friendly formations and a shared marker on this board."};
    const {own,allies,foes} = scene || {};
    if (!plan || !own || !Array.isArray(allies) || !Array.isArray(foes) ||
        !Array.isArray(terrain) || !plan.a || !plan.b || !plan.allyId) return invalid;
    const units = [own,...allies,...foes];
    if (units.some(u => !u?.unitId || u.game !== own.game || u.step !== own.step ||
        u.domainVersion !== own.domainVersion || u.rulesVersion !== own.rulesVersion) ||
        new Set(units.map(u => u.unitId)).size !== units.length) return invalid;
    const ally = allies.find(u => u.unitId === plan.allyId);
    if (!ally || ally.side !== own.side) return invalid;
    const marker = unit => Array.isArray(unit.objectives) && unit.objectives.find(o => o?.id === plan.objectiveId);
    const objective = marker(own), target = marker(ally);
    if (![objective,target].every(o => Array.isArray(o?.pos) && o.pos.length === 2 && o.pos.every(Number.isFinite)) ||
        objective.pos.some((v,i) => v !== target.pos[i])) return invalid;
    const time = timing(own.game,plan.clock,plan.window);
    if (!time) return {reason:"Choose an opening order and a check for this game."};

    const others = allies.filter(u => u !== ally);
    function check(unit,partner,order) {
      const {dir,length,bend,budget} = order;
      return move().compare({own:unit,allies:[partner,...others],foes},terrain,{
        dir,length,bend,budget,foeId:plan.foeId,objectiveId:plan.objectiveId
      });
    }
    // Both first orders are evaluated on the identical source scene.
    const a = check(own,ally,plan.a), b = check(ally,own,plan.b);
    if (a.reason || b.reason) return {reason:a.reason || b.reason};
    const count = (a,b) => a.count == null || b.count == null ? null : a.count+b.count;
    const initial = {a:a.hold,b:b.hold,count:count(a.hold,b.hold)};
    function run(first,second,id,next) {
      let current = initial;
      const steps = [];
      function apply(trial,key) {
        if (trial.reason) return {reason:trial.reason};
        const row = trial.move;
        if (row.unresolved) return {reason:row.reason || "Route clearance is unresolved."};
        if (row.blocked) return {passed:false,steps,blocked:key,why:row.reason};
        // Blocked trial snapshots are never part of a hypothetical board.
        if (!row.snapshot) return invalid;
        current = {...current,[key]:row};
        current.count = count(current.a,current.b);
        steps.push({...current,unit:key});
      }
      const stop = apply(first,id) || apply(check(second,first.move.snapshot,plan[next]),next);
      if (stop) return stop;
      const checks = plan.window === "clear" ? [] : plan.window === "command" ? [initial] :
        plan.window === "each" ? steps : [current];
      for (const frame of checks) {
        if (frame.count == null) return {reason:"Marker range is unresolved. Try checking the routes alone."};
        if (!frame.count) return {passed:false,steps,missed:frame.unit || "start"};
      }
      return {passed:true,steps};
    }
    const ab = run(a,ally,"a","b"), ba = run(b,own,"b","a");
    if (ab.reason || ba.reason) return {reason:ab.reason || ba.reason};
    const answer = ab.passed ? (ba.passed ? "both" : "ab") : (ba.passed ? "ba" : "neither");
    return {answer,ab,ba,initial,time,objective};
  }
  const api = {compare,options,timing};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameSequence = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
