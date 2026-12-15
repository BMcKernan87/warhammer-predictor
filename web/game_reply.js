/* Two static positions, one fixed enemy. Only the nominal distance roll
 * from VTT fullArmyCoach.reviewFullArmyCharges is in scope here. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const screen = () => node ? require("./game_screen.js") : root.WHGameScreen;
  const detour = () => node ? require("./game_detour.js") : root.WHGameDetour;

  function exposure(board,friends) {
    // A stationary measurement returns the closest pair across both units,
    // including different model radii. Recompute the pair at each endpoint.
    const first = friends[0], measured = screen().measure({...board,friends},first.id,first.pos);
    if (!measured || measured.reason) return measured;
    if (measured.engaged) return {reason:"Keep the two units outside "+board.range+"″ at both positions for a normal charge comparison."};
    const {gap,mover,enemy} = measured.start;
    const required = board.game === "40k" ? gap : gap-.5;
    // Practice adds a millionth of an inch to the roll. Converting pixels
    // to inches can change the call right at that comparison boundary.
    const nearest = Math.round(required);
    if (nearest <= 12 && Math.abs(required-(nearest+1e-6)) <= 1e-12)
      return {reason:"Unresolved. Coordinate rounding can change the required roll here."};
    const need = Math.ceil(required-1e-6);
    let ways = 0;
    for (let a=1;a<=6;a++) for (let b=1;b<=6;b++) if (a+b >= need) ways++;
    return {friends,gap,mover,enemy,need,ways};
  }

  function compare(scene,foeId,direction,length) {
    const api = detour(), {end} = api.translation(direction,length);
    if (!end) return null;
    const board = api.prepare(scene,[foeId]);
    if (board.reason) return board;
    const foe = models().formation(scene.foes.find(u => u.unitId === foeId));
    if (!foe || foe.reason) return foe;
    if (!foe.coherent) return {reason:"Check the enemy’s coherency first. Choose another opponent or step."};
    const {game,friends,enemies} = board;
    const shifted = friends.map(m => ({...m,pos:[m.pos[0]+end[0],m.pos[1]+end[1]]}));
    if (shifted.some(m => !screen().inside(m.pos,m.r)))
      return {reason:"The move puts a base off the board. Shorten the move or change direction."};
    const hold = exposure(board,friends);
    if (!hold || hold.reason) return hold;
    const move = exposure(board,shifted);
    if (!move || move.reason) return move;
    const answer = hold.ways === move.ways ? "tie" : hold.ways < move.ways ? "hold" : "move";
    return {game,enemies,hold,move,answer};
  }
  const api = {compare,exposure};
  if (node) module.exports = api;
  else root.WHGameReply = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
