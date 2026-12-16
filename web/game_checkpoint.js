/* A conditional scoring window for a committed formation trial. Source
 * positions supply coverage. Effective contributions, assignments and the
 * chosen practice window remain separate from the recorded score. */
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
  const record = o => !!o && typeof o === "object" && !Array.isArray(o);
  const holders = ["own","enemy","neutral"];
  const statuses = {"40k":["eligible","shocked"],aos:["assigned","elsewhere"]};

  // Persist only the assumptions, never the outcome or a model's position.
  // The saved plan pins the unit, map and source. At replay, additionally
  // require each override to identify a living model in that unit.
  function overridesFor(rows,game,source) {
    if (!Array.isArray(rows) || rows.length > (game === "40k" ? 5 : 20)) return null;
    const byId = new Map();
    for (const entry of rows) {
      if (!record(entry) || Object.keys(entry).length !== 2 ||
          !Object.hasOwn(entry,"id") || !Object.hasOwn(entry,"value")) return null;
      const {id,value} = entry;
      if (typeof id !== "string" || !/^[a-zA-Z0-9_.:-]{1,64}$/.test(id) || byId.has(id) ||
          !(value === null || value === "excluded" || bounded(value,100))) return null;
      if (source) {
        const matches = source.models.filter(m => m?.id === id);
        if (matches.length !== 1 || !(matches[0].hp > 0)) return null;
      }
      byId.set(id,value);
    }
    return byId;
  }
  function normalizeFacts(facts,game,source) {
    if (!["40k","aos"].includes(game) || !record(facts) ||
        (source != null && (source.game !== game || !Array.isArray(source.models)))) return null;
    const aos = game === "aos", fields = {
      mission:[missions[game]],round:[1,2,3,4,5],turn:["own","enemy"],
      window:aos ? ["own-end"] : ["own-end","command"],active:[true,false],status:statuses[game],
      perModel:100,otherFriendly:1000,enemy:1000,ownElsewhere:4,enemyElsewhere:4,
      ...(aos ? {prior:holders} : {secured:holders,priorTotal:45,priorRound:15})
    };
    const result = {};
    for (const [key,value] of Object.entries(facts)) {
      if (key === "overrides") {
        const byId = overridesFor(value,game,source);
        if (!byId) return null;
        if (byId.size) result.overrides = [...byId.keys()].sort().map(id => ({id,value:byId.get(id)}));
      } else {
        if (!Object.hasOwn(fields,key)) return null;
        const rule = fields[key];
        if (!(Array.isArray(rule) ? rule.includes(value) : bounded(value,rule))) return null;
        result[key] = value;
      }
    }
    if (result.ownElsewhere+result.enemyElsewhere > 4 || result.priorRound > result.priorTotal ||
        result.priorTotal > 15*result.round ||
        result.priorTotal-result.priorRound > 15*(result.round-1)) return null;
    return result;
  }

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

  function holder(game,f,own) {
    if (own !== f.enemy) return own > f.enemy ? "own" : "enemy";
    // WHBattleScore keeps the prior AoS owner on a tie. For 40K require
    // an explicit secured state rather than treating silence as unsecured.
    const tie = game === "aos" ? f.prior : f.secured;
    return holders.includes(tie) ? tie : null;
  }

  function control(game,bases,f,overrides) {
    if (f.active !== true)
      return {reason:f.active === false ? "Inactive marker. Coverage only." : "Check whether this marker is active."};
    if (!overrides) return {reason:"Recheck the saved model IDs and contributions."};
    const aos = game === "aos", [eligible,ineligible] = statuses[game];
    const parts = bases.map(({id,badge}) => {
      const value = overrides.has(id) ? overrides.get(id) : f.perModel;
      // An individual setting cannot reverse Battle-shock or reassign a unit.
      if (f.status === ineligible || value === "excluded") return {badge,value:0,excluded:true};
      return {badge,value:f.status === eligible && bounded(value,100) ? value : null};
    });
    if (parts.some(p => p.value === null))
      return {parts,reason:aos ? "Check assignment and effective Control." : "Check eligibility and effective OC."};
    const contribution = parts.reduce((sum,p) => sum+p.value,0);
    if (!bounded(f.otherFriendly,1000) || !bounded(f.enemy,1000))
      return {parts,contribution,reason:"Supply the other friendly and enemy contributions at this marker."};

    const own = contribution+f.otherFriendly, enemy = f.enemy;
    const result = {parts,contribution,own,enemy,owner:holder(game,f,own)};
    if (!overrides.size && f.status === eligible && bounded(f.perModel,100) && f.perModel > 0)
      result.forLead = Math.max(0,Math.floor((enemy-f.otherFriendly)/f.perModel)+1);
    if (!result.owner)
      return {...result,reason:aos ? "Tied. Check the previous holder." : "Tied. Check whether this marker was secured."};
    return result;
  }

  // Only vary this unit's effective contribution. Holding everything else
  // fixed makes both owner and these two missions' awards monotone. Removing
  // the largest contributors first finds a smallest set, which may not be unique.
  function explain(game,f,row) {
    const tie = holder(game,f,row.enemy);
    if (row.owner !== "own") {
      row.need = row.enemy-row.own + Number(tie !== "own");
      row.outright = !tie;
      if (row.vp != null) row.gain = scoring(game,f,"own").vp-row.vp;
      return;
    }
    const badges = [];
    let total = row.own;
    for (const p of row.parts.filter(p => p.value > 0).sort((a,b) => b.value-a.value || a.badge-b.badge)) {
      badges.push(p.badge);
      total -= p.value;
      const owner = holder(game,f,total);
      if (owner === "own") continue;
      if (!owner) {
        row.tieCheck = badges;
        return;
      }
      const vp = row.vp == null ? null : scoring(game,f,owner).vp;
      const change = {badges:[...badges],total,owner,vp};
      if (!row.controlChange) row.controlChange = change;
      if (vp != null && vp !== row.vp) {
        row.pointsChange = change;
        return;
      }
      if (owner === "enemy" || row.vp == null) return;
    }
  }

  function compare(context,facts = {}) {
    const {scene,objectiveId,plans} = context || {}, source = scene?.own;
    const game = source?.game;
    if (!["40k","aos"].includes(game) || !Array.isArray(plans) || !plans.length || plans.length > 3 ||
        !Array.isArray(source.models) || !Array.isArray(source.objectives) || typeof objectiveId !== "string" || !facts) return null;
    const targets = source.objectives.filter(o => o?.id === objectiveId);
    if (targets.length !== 1 || !Array.isArray(targets[0].pos)) return null;
    const objective = targets[0];
    const overrides = overridesFor(Object.hasOwn(facts,"overrides") ? facts.overrides : [],game,source);
    const badgesById = new Map(source.models.map((m,i) => [m?.id,i+1]));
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
      if (badgesById.size !== source.models.length || new Set(s.models.map(m => m.id)).size !== s.models.length ||
          s.models.some(m => {
            const original = source.models[badgesById.get(m.id)-1];
            return !original || m.hp > original.hp || m.maxHp !== original.maxHp ||
              m.base?.shape !== original.base?.shape || m.base?.widthMm !== original.base?.widthMm ||
              m.base?.heightMm !== original.base?.heightMm;
          }))
        return {...result,reason:"Check that the surviving model IDs match the original formation."};
      const bases = measured.rows.filter(m => m.inRange).map(m => ({id:m.id,badge:badgesById.get(m.id)}))
        .sort((a,b) => a.badge-b.badge);
      const badges = bases.map(m => m.badge);
      if (badges.length !== row.count) return {...result,reason:"Recheck the endpoint and marker count."};
      Object.assign(result,{count:badges.length,badges},control(game,bases,facts,overrides));
      if (result.owner) {
        Object.assign(result,scoring(game,facts,result.owner));
        explain(game,facts,result);
      }
      return result;
    });
    return {game,objective,rows};
  }

  const api = {compare,missions,normalizeFacts};
  if (node) module.exports = api;
  else root.WHGameCheckpoint = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
