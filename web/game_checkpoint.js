/* A conditional scoring window for a committed formation trial. Only base
 * coverage comes from the replay. The exercise supplies every other fact,
 * including effective control, assignments and the timing of the check. */
(function (root) {
  "use strict";
  const node = typeof module !== "undefined" && module.exports;
  const models = () => node ? require("./game_models.js") : root.WHGameModels;
  const missions = {"40k":"Inescapable Dominion",aos:"Into the Fire"};
  // The portable build has the same scoring functions as the main page,
  // but no mission files. Tests match this subset against missions_aos.json.
  const lines = [
    {what:"Control at least 1 objective",vp:"3"},
    {what:"Control 2 or more objectives",vp:"3"},
    {what:"Control more objectives than your opponent",vp:"4"}
  ];
  const bounded = (n,max) => Number.isInteger(n) && n >= 0 && n <= max;

  function scoring(game,facts,owner) {
    const {mission,round,turn,window,ownElsewhere,enemyElsewhere,priorRound,priorTotal} = facts;
    if (mission !== missions[game]) return {reason:"Choose the practice mission or battleplan to test VP."};
    if (!bounded(round,5) || !round || turn !== "own")
      return {reason:"Choose a round and the moving army’s turn. Only its own check is supported."};
    if (window !== "own-end" && !(game === "40k" && window === "command"))
      return {reason:"Choose the scoring window for this game."};
    if (window === "command" && (round < 2 || round === 5))
      return {reason:"No Command award this round. Test the end of your turn instead."};
    if (!bounded(ownElsewhere,4) || !bounded(enemyElsewhere,4) || ownElsewhere+enemyElsewhere > 4)
      return {reason:"Check both sides’ holdings on the four other practice objectives."};

    const mine = ownElsewhere + Number(owner === "own");
    const theirs = enemyElsewhere + Number(owner === "enemy");
    if (game === "aos") {
      const tools = node ? require("./aos_play.js").tactics : root.WHAoS?.tactics;
      const score = tools?.scoreTurn(lines,{mine,theirs,tactics:0});
      if (!score || score.unresolved.length) return {reason:"Battleplan calculation unavailable."};
      return {vp:score.vp,mine,theirs,capped:false};
    }
    if (!bounded(priorTotal,45) || !bounded(priorRound,15) || priorRound > priorTotal ||
        priorTotal-priorRound > 15*(round-1))
      return {reason:"Check previous primary VP for this round and the whole game."};
    const tools = node ? require("./mission_planner.js") : root.WHMission;
    const score = tools?.evaluate({mission,round,window,priorRound,priorTotal,facts:{own:mine,opp:theirs}});
    if (score?.status !== "calculated") return {reason:"Primary calculation unavailable."};
    return {vp:score.awarded,mine,theirs,capped:score.awarded < score.knownRaw};
  }

  function control(game,count,f) {
    if (f.active !== true)
      return {reason:f.active === false ? "Inactive marker. Coverage only." : "Check whether this marker is active."};
    const aos = game === "aos";
    // Exclusion still gives a known zero. Missing eligibility or effective
    // value cannot justify credit for a model that's in range.
    const contributes = f.status === (aos ? "assigned" : "eligible");
    const excluded = f.status === (aos ? "elsewhere" : "shocked");
    if (count && !excluded && (!contributes || !bounded(f.perModel,100)))
      return {reason:aos ? "Check assignment and effective Control." : "Check eligibility and effective OC."};
    const contribution = count && contributes ? count*f.perModel : 0;
    if (!bounded(f.otherFriendly,1000) || !bounded(f.enemy,1000))
      return {contribution,reason:"Supply the other friendly and enemy contributions at this marker."};

    const own = contribution+f.otherFriendly, enemy = f.enemy;
    const result = {contribution,own,enemy};
    if (contributes && bounded(f.perModel,100) && f.perModel > 0)
      result.forLead = Math.max(0,Math.floor((enemy-f.otherFriendly)/f.perModel)+1);
    if (own !== enemy) return {...result,owner:own > enemy ? "own" : "enemy"};
    // WHBattleScore keeps the prior AoS owner on a tie. For 40K require
    // an explicit secured state rather than treating silence as unsecured.
    const tie = aos ? f.prior : f.secured;
    if (!["own","enemy","neutral"].includes(tie))
      return {...result,reason:aos ? "Tied. Check the previous holder." : "Tied. Check whether this marker was secured."};
    return {...result,owner:tie};
  }

  function compare(context,facts = {}) {
    const {scene,objectiveId,plans} = context || {}, source = scene?.own;
    const game = source?.game;
    if (!["40k","aos"].includes(game) || !Array.isArray(plans) || !plans.length || plans.length > 3 ||
        !Array.isArray(source.objectives) || typeof objectiveId !== "string" || !facts) return null;
    const targets = source.objectives.filter(o => o?.id === objectiveId);
    if (targets.length !== 1 || !Array.isArray(targets[0].pos)) return null;
    const objective = targets[0];
    const rows = plans.map(plan => {
      const result = {label:plan?.label,count:null,contribution:null,owner:null,vp:null};
      const row = plan?.row, s = row?.snapshot;
      if (row?.blocked !== false) return {...result,reason:"No scoring comparison for a blocked or unresolved route."};
      const marker = s?.objectives?.find(o => o?.id === objectiveId);
      if (!s || s.unitId !== source.unitId || s.game !== game || s.step !== source.step ||
          s.side !== source.side || !marker || !objective.pos.every((x,i) => marker.pos?.[i] === x))
        return {...result,reason:"Check the source formation, marker and step."};
      const measured = models().lesson(s,objectiveId);
      if (!measured || measured.rows.some(m => m.inRange == null))
        return {...result,reason:"Base coverage is unresolved."};
      const badges = measured.rows.filter(m => m.inRange).map(m => s.models.findIndex(x => x.id === m.id)+1);
      if (badges.length !== row.count) return {...result,reason:"Recheck the endpoint and marker count."};
      Object.assign(result,{count:badges.length,badges},control(game,badges.length,facts));
      if (result.owner) Object.assign(result,scoring(game,facts,result.owner));
      return result;
    });
    return {game,objective,rows};
  }

  const api = {compare,missions};
  if (node) module.exports = api;
  else root.WHGameCheckpoint = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
