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

  // A saved branch contains just the two orders and the exercise inputs.
  // The caller pins the original game, map and adjacent replay events.
  function normalizePlan(plan,game) {
    const exact = (o,keys) => o && typeof o === "object" && !Array.isArray(o) &&
      Object.keys(o).length === keys.length && keys.every(k => Object.hasOwn(o,k));
    const id = s => typeof s === "string" && /^[a-zA-Z0-9_.:-]{1,64}$/.test(s);
    const order = r => exact(r,["dir","length","bend","budget"]) &&
      Number.isInteger(r.dir) && r.dir >= 0 && r.dir <= 7 &&
      Number.isInteger(r.length) && r.length >= 0 && r.length <= 12 &&
      Number.isInteger(r.bend) && Math.abs(r.bend) <= 12 && (r.length || r.bend === 0) &&
      Number.isFinite(r.budget) && r.budget >= 0 && r.budget <= 1006;
    const t = plan?.trial;
    if (!exact(plan,["kind","unitId","trial"]) || plan.kind !== "sequence" || !id(plan.unitId) ||
        !exact(t,["version","a","b","allyId","objectiveId","foeId","clock","window"]) ||
        t.version !== 1 || !id(t.allyId) || t.allyId === plan.unitId || !id(t.objectiveId) ||
        (t.foeId !== "" && !id(t.foeId)) || t.foeId === plan.unitId || t.foeId === t.allyId ||
        !order(t.a) || !order(t.b) ||
        !(game === undefined ? ["40k","aos"] : [game]).some(g => timing(g,t.clock,t.window)))
      throw new Error("Check the two formations, marker, orders and timing of this sequence.");
    // Preserve the exact entered values. A nonstandard allowance is only
    // usable when it matches the imported allowance on the restored frame.
    const copy = ({dir,length,bend,budget}) => ({dir,length,bend,budget});
    return {kind:"sequence",unitId:plan.unitId,trial:{version:1,a:copy(t.a),b:copy(t.b),
      allyId:t.allyId,objectiveId:t.objectiveId,foeId:t.foeId,clock:t.clock,window:t.window}};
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
    const marker = unit => {
      const found = Array.isArray(unit.objectives) && unit.objectives.filter(o => o?.id === plan.objectiveId);
      return found?.length === 1 && found[0];
    };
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
      if (stop?.reason) return stop;
      const checks = plan.window === "clear" ? [] : plan.window === "command" ? [initial] :
        plan.window === "each" ? steps : stop ? [] : [current];
      for (const frame of checks) {
        if (frame.count == null) return {reason:"Marker range is unresolved. Try checking the routes alone."};
        if (!frame.count) return {...stop,passed:false,steps,missed:frame.unit || "start"};
      }
      return stop || {passed:true,steps};
    }
    const ab = run(a,ally,"a","b"), ba = run(b,own,"b","a");
    if (ab.reason || ba.reason) return {reason:ab.reason || ba.reason};
    const answer = ab.passed ? (ba.passed ? "both" : "ab") : (ba.passed ? "ba" : "neither");
    return {answer,ab,ba,initial,time,objective};
  }
  // After commitment only. Offer a change that actually changes the
  // verdict on this board. Do not assume a shorter path is clear.
  function alternative(scene,terrain,plan,answer) {
    let fallback = null;
    function tryChange(changed,field,value) {
      const test = compare(scene,terrain,changed);
      if (!test.answer || test.answer === answer) return;
      const change = {field,value,answer:test.answer};
      if (test.answer !== "neither") return change;
      fallback ||= change;
    }
    for (const window of ["each","end"]) {
      if (plan.window === window) continue;
      const result = tryChange({...plan,window},"window",window);
      if (result) return result;
    }
    for (const key of ["a","b"]) {
      const r = plan[key];
      if (!r.length) continue;
      for (const [field,value] of [["bend",0],["length",r.length-1],["length",0]]) {
        if (r[field] === value) continue;
        const next = {...r,[field]:value};
        if (!next.length) next.bend = 0;
        const result = tryChange({...plan,[key]:next},key+"-"+field,value);
        if (result) return result;
      }
    }
    return fallback;
  }
  const api = {compare,options,timing,normalizePlan,alternative};
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.WHGameSequence = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
