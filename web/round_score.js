/* Score a single player window from a snapshot of all markers. Side names
 * stay relative to the selected army through both players' turns. Keep
 * battle-end awards separate because they bypass the 40K round cap. */
(function(root){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const mission=()=>root.WHMission||(node&&require("./mission_planner.js"));
  const tactics=()=>root.WHAoS?.tactics||(node&&require("./aos_play.js").tactics);
  const sides=["own","enemy"];
  const other=s=>s==="own"?"enemy":"own";
  const owner={own:"A",enemy:"B",neutral:"none",unknown:null};
  const kind={ownHome:"homeA",enemyHome:"homeB",centre:"central",expansion:"expansion"};
  const inactive=()=>({points:0,open:false,notes:[],active:false});
  const unresolved=reason=>({points:0,open:true,notes:[reason],active:true});

  function score40(c){
    const {round,window,markers,side,priorTotal,priorRound}=c,m=mission();
    if(!m||!m.rules.includes(c.mission)||!c.deck?.primaries?.[c.mission])
      return unresolved("Choose a primary from the loaded mission deck.");
    const clauses=m.clauses(c.mission,round,window);
    if(!clauses?.length)return inactive();
    if(!validMarkers(markers)||markers.length>6||markers.some(x=>!Object.hasOwn(kind,x.kind)))
      return unresolved("Check the marker types, identifiers and controllers.");
    const rows=markers.map((x,i)=>({
      id:i,kind:kind[x.kind],controller:owner[x.owner],startController:owner[x.previous]??null,
      territory:x.territory==="neutral"?"neutral":sides.includes(x.territory)?owner[x.territory]:
        x.kind==="ownHome"?"A":x.kind==="enemyHome"?"B":null
    }));
    const facts=m.objectiveFacts(rows,owner[side]);
    if(!Object.hasOwn(facts,"own"))return unresolved("Provide exactly one home marker for each side.");
    // Observations may fill event clauses, never override computed control.
    for(const k of m.required(c.mission,round,window)){
      if(!m.objectiveFields.has(k)&&c.events&&Object.hasOwn(c.events,k))facts[k]=c.events[k];
    }
    const input={mission:c.mission,round,window,priorTotal,priorRound};
    const result=m.evaluate({...input,facts});
    if(result.status==="invalid")return unresolved(result.error);
    if(result.capacity==null)return unresolved("Enter previous primary VP for the game and this round.");

    // With incomplete facts, retain the points already secured. All current
    // control clauses increase with friendly control and decrease with enemy
    // control. An unknown marker cannot establish a majority or a fresh gain.
    let floor=result;
    if(result.missing.some(k=>m.objectiveFields.has(k))){
      const cautious=rows.map(r=>({...r,controller:r.controller??owner[other(side)],
        territory:r.territory??"neutral",startController:r.startController??owner[side]}));
      floor=m.evaluate({...input,facts:{...facts,...m.objectiveFacts(cautious,owner[side])}});
      if(floor.status==="invalid")return unresolved(floor.error);
    }
    const notes=floor.details.filter(d=>d.raw>0).map(d=>d.label+" +"+d.raw);
    if(floor.knownRaw>floor.capacity)notes.push("Primary allowance limits this award to "+floor.capacity+" VP.");
    for(const k of result.missing)notes.push("Unverified · "+m.fields[k]+".");
    notes.push(...result.unsupported);
    return {points:floor.lowerBound,open:result.awarded==null,notes,active:true};
  }

  // Resolve only clauses that need the observation at turn start or the
  // symbols printed on a particular marker. Twists may require additional
  // evidence such as which marker became unstable or was removed.
  function objectiveClause(text,markers,side){
    const held=markers.filter(x=>x.owner===side);
    if(text==="control an objective your opponent controlled at the start of the turn"){
      if(held.some(x=>x.previous===other(side)))return true;
      if(markers.some(x=>x.owner==="unknown"||x.owner===side&&!["own","enemy","neutral"].includes(x.previous)))return null;
      return false;
    }
    const token={"control the golden lions objective":"GL","control the sun seekers objective":"SS"}[text];
    if(token){
      const matching=markers.filter(x=>x.token===token);
      if(matching.length===1&&matching[0].owner!=="unknown")return matching[0].owner===side;
    }
    return null;
  }
  function scoreAos(c){
    if(c.window!=="own-end")return inactive();
    const {side,markers}=c,t=tactics(),scoring=c.deck?.battleplans?.[c.mission]?.scoring;
    if(!t||!Array.isArray(scoring)||!scoring.length)return unresolved("Choose a battleplan from the loaded deck.");
    if(!validMarkers(markers))return unresolved("Check the marker identifiers and controllers.");
    const base=[],bonus=[],missing=[];
    for(const x of scoring){
      if(!x||typeof x.what!=="string"||!/^\d+$/.test(x.vp)||+x.vp>10)
        return unresolved("Check the battleplan scoring lines.");
      if(x.when&&x.when!=="End of your turn"){missing.push("Check timing · "+x.what);continue;}
      const timing=/^(Round 1|From round 2): (.+)$/i.exec(x.what);
      if(timing&&(/^Round 1$/i.test(timing[1])!==(c.round===1)))continue;
      const what=timing?timing[2]:x.what;
      const earned=objectiveClause(what.toLowerCase(),markers,side);
      if(earned===true)bonus.push({what,vp:+x.vp});
      else if(earned===null)base.push({...x,what});
    }
    const mine=markers.filter(x=>x.owner===side).length;
    const theirs=markers.filter(x=>x.owner===other(side)).length;
    const unknown=markers.filter(x=>x.owner==="unknown").length;
    // Count confirmed holdings. Only award a majority when it survives
    // every unresolved marker going to the other side.
    const result=t.scoreTurn(base,{mine,theirs:theirs+unknown,tactics:c.tactics});
    const notes=[...result.lines,...bonus.map(x=>x.what+" +"+x.vp)];
    if(unknown)missing.push("Unverified control on "+unknown+" objective(s).");
    if(Array.isArray(c.tacticsUnknown))for(const x of c.tacticsUnknown)missing.push("Battle tactic not judged · "+x);
    if(c.tactics>0&&Number.isInteger(c.tactics)&&c.tactics<=2&&!c.replayTactics)
      notes.push("Assumes the reported battle tactics were eligible.");
    missing.push(...result.unresolved);
    return {points:result.vp+bonus.reduce((sum,x)=>sum+x.vp,0),open:missing.length>0,
      notes:notes.concat(missing),active:true};
  }
  function validMarkers(rows){
    if(!Array.isArray(rows)||!rows.length||rows.some(r=>!r||!Object.hasOwn(owner,r.owner)))return false;
    const ids=rows.filter(r=>r.id!=null).map(r=>r.id);
    return new Set(ids).size===ids.length;
  }
  function score(c={}){
    if(!["40k","aos"].includes(c?.game)||!sides.includes(c.side))
      return unresolved("Check the game and scoring side.");
    if(!Number.isInteger(c.round)||c.round<1||c.round>5||
       !["command","own-end","opponent-end","battle-end"].includes(c.window))
      return unresolved("Select a scoring window in rounds 1 to 5.");
    if(c.window==="battle-end"&&c.round!==5)return inactive();
    return c.game==="40k"?score40(c):scoreAos(c);
  }
  const api={score};
  if(node)module.exports=api;else root.WHRoundScore=api;
})(typeof globalThis!=="undefined"?globalThis:this);
