/* One choice on the revealed board. Coverage and the nominal charge roll
 * use the very same translated bases. No scoring, dice draws or replay writes. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const detour = () => node ? require("./game_detour.js") : root.WHGameDetour;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const reply = () => node ? require("./game_reply.js") : root.WHGameReply;
  const invalid = () => ({reason:"Check the revealed units, marker and movement settings."});

  function route({dir,length,bend = 0}) {
    if (!Number.isInteger(dir) || dir < 0 || dir > 7) return null;
    if (length === 0 && bend === 0) return {end:[0,0],via:null};
    const api = detour();
    const result = bend === 0 ? {...api.translation(dir,length),via:null} : api.offsets(dir,length,bend);
    return result.end ? result : null;
  }

  // Keep source badge order, damage and casualties. An earlier recorded
  // path is not evidence for this hypothetical position.
  function translate(unit,end) {
    const snapshot = {...unit,models:unit.models.map(({path,pos,base,...m}) => ({
      ...m,base:{...base},pos:Array.isArray(pos) ? pos.map((value,i) => m.hp ? value+end[i] : value) : null
    }))};
    if (Array.isArray(unit.objectives))
      snapshot.objectives = unit.objectives.map(o => ({...o,pos:Array.isArray(o?.pos) ? [...o.pos] : null}));
    if (unit.movement) snapshot.movement = {...unit.movement};
    return snapshot;
  }

  function coverage(snapshot,id) {
    const lesson = id && models().lesson(snapshot,id);
    if (!lesson) return {countReason:"No supported marker selected."};
    const unknown = lesson.rows.find(row => row.inRange === null);
    if (unknown) return {countReason:unknown.reason};
    return {count:lesson.rows.filter(row => row.inRange).length};
  }

  // Keep badge roles stable even when the opponent has moved second.
  function exposure(player,foe) {
    if (!foe) return {exposureReason:"No opposing unit selected."};
    const formation = models().formation(foe);
    if (!formation?.coherent) return {exposureReason:formation?.reason || "Check the opposing formation’s coherency."};
    const pair = screen().pair({own:player,foes:[foe]},foe.unitId);
    const result = pair && !pair.reason && reply().exposure(pair,pair.friends);
    if (!result || result.reason) return {exposureReason:result?.reason || pair?.reason || "Unresolved pair of bases."};
    return {ways:result.ways,need:result.need,gap:result.gap,mover:result.mover.n,enemy:result.enemy.n};
  }

  const empty = {snapshot:null,distance:null,remaining:null,blocked:false,unresolved:false,reason:null,
    count:null,countReason:null,ways:null,need:null,gap:null,exposureReason:null,mover:null,enemy:null};
  function measure(snapshot,player,foe,id,distance,remaining) {
    return {...empty,snapshot,distance,remaining,...coverage(snapshot,id),...exposure(player,foe)};
  }

  function blocked(check,distance,budget) {
    const reasons = [];
    if (check.reason) reasons.push(check.reason);
    if (check.overBudget) reasons.push("Over the movement allowance.");
    if (check.obstacle) reasons.push("Model "+check.obstacle.mover.n+" touches terrain T"+check.obstacle.terrain.n+".");
    if (check.traffic) reasons.push("Model "+check.traffic.mover.n+" overlaps a friendly base.");
    if (check.screened) reasons.push("A model enters or starts in enemy range.");
    return {...empty,blocked:true,unresolved:!!check.reason && !check.offBoard,reason:reasons.join(" "),
      distance,remaining:budget-distance};
  }

  const selected = id => id !== "" && id != null;
  function compare(scene,terrain = [],trial) {
    if (!scene?.own || !Array.isArray(scene.foes) || !trial) return invalid();
    const {own,foes,allies=[]} = scene, {objectiveId,foeId,budget} = trial;
    if (!Array.isArray(allies) || foes.length+allies.length > 15 ||
        !own.unitId || !["A","B"].includes(own.side) ||
        [...allies,...foes].some(u => !u?.unitId || u.version !== own.version)) return invalid();
    const path = route(trial);
    if (!path || (selected(objectiveId) && (!Array.isArray(own.objectives) ||
        own.objectives.filter(o => o?.id === objectiveId).length !== 1))) return invalid();
    const foe = selected(foeId) ? foes.find(u => u?.unitId === foeId) : null;
    if (selected(foeId) && !foe) return invalid();
    const {end,via} = path;
    const check = detour().order(scene,terrain,end,via,budget);
    if (check.invalid) return {reason:check.reason};
    const start = translate(own,[0,0]);
    const hold = measure(start,start,foe,objectiveId,0,budget);
    if (check.reason || check.blocked) {
      const distance = check.length ?? (via ?
        Math.hypot(...via)+Math.hypot(end[0]-via[0],end[1]-via[1]) : Math.hypot(...end));
      return {hold,move:blocked(check,distance,budget)};
    }
    const finish = translate(own,end);
    return {hold,move:measure(finish,finish,foe,objectiveId,check.length,check.remaining)};
  }

  // One declared ground move against each possible player endpoint. Reverse
  // roles for collision checks, then measure from the player's perspective.
  // The response snapshot and marker count belong to the responding unit.
  function respond(scene,terrain = [],trial,response) {
    const choice = compare(scene,terrain,trial);
    if (choice.reason) return choice;
    const opponent = scene.foes.find(u => u.unitId === trial.foeId);
    const path = response && route(response);
    if (!opponent || !path || path.via) return invalid();
    const {end} = path, {budget} = response;
    function after(stationary) {
      if (stationary.blocked) return {...empty,blocked:true,unresolved:stationary.unresolved,
        reason:"Cannot test a reply to a blocked or unresolved player route."};
      const board = {own:opponent,allies:scene.foes.filter(u => u !== opponent),
        foes:[stationary.snapshot,...(scene.allies || [])]};
      const check = detour().order(board,terrain,end,null,budget);
      if (check.invalid) return {reason:check.reason};
      if (check.reason || check.blocked) return blocked(check,Math.hypot(...end),budget);
      const finish = translate(opponent,end);
      return measure(finish,stationary.snapshot,finish,trial.objectiveId,check.length,check.remaining);
    }
    const hold = after(choice.hold), move = after(choice.move);
    if (!hold.blocked && hold.reason) return hold;
    if (!move.blocked && move.reason) return move;
    return {hold:{stationary:choice.hold,response:hold},move:{stationary:choice.move,response:move}};
  }
  const api = {compare,respond};
  if (node) module.exports = api;
  else root.WHGameMove = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
