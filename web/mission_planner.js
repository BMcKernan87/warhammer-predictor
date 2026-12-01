/* 40K 11th edition Chapter Approved 2026-27 primary scoring, checked
 * against edition-matched mission cards 2026-12-01. Observations are inputs,
 * NOT AI-adjudicated board geometry or action legality. No secondary scoring.
 */
(function(root){
  "use strict";
  const VERSION="2026-27.primary.v1";
  const SOURCE="https://wahapedia.ru/wh40k11ed/the-rules/mission-deck-2026-27/";
  const SIDE=["A","B"], other=s=>s==="A"?"B":"A";
  const integer=n=>Number.isInteger(n)&&n>=0;
  const fields={
    own:"Objectives you control",opp:"Objectives opponent controls",home:"Your home controlled (0/1)",enemyHome:"Enemy home controlled (0/1)",
    nonHome:"Objectives controlled excluding your home",nonHomes:"Objectives controlled excluding both homes",
    central:"Central objectives controlled",expansion:"Expansion objectives controlled",enemyTerritory:"Controlled objectives in enemy territory",
    newNonHome:"Newly controlled non-home objectives since turn start",
    kills:"Enemy units destroyed this turn",previousLosses:"Friendly units destroyed previous turn",
    objectiveKill:"Enemy destroyed by friendly unit in objective range OR enemy destroyed who began turn in objective range (0/1)",
    startedObjectiveKill:"Enemy destroyed who began turn in objective range (0/1)",
    startedCentralKill:"Enemy destroyed who began turn in central objective range (0/1)",
    startedTerrainKill:"Enemy destroyed who began turn in terrain (0/1)",
    condemnedLeft:"One or more validly condemned enemies left battlefield this turn (0/1)",
    consecrated:"Objectives currently consecrated",consecratedEnemyHome:"Enemy home consecrated (0/1)",
    trapped:"Terrain areas trapped this turn",trappedObjectives:"Of those, areas that are objectives",
    trappedKill:"Enemy destroyed who began turn in trapped terrain (0/1)",
    decoyed:"Objectives currently decoyed",decoyedEnemyTerritory:"Of those, in enemy territory",
    singleOwnMarkerHeld:"Only one friendly marker left; friendly unit in area, no enemy there (0/1)",
    quarters:"Distinct quarters with qualifying friendly units wholly inside and outside centre exclusion",
    triangulated:"Objectives currently triangulated",
    surveilQualifying:"Qualifying surveilled enemy this turn, after marker exclusion (0/1)",noEnemyMarkers:"No enemy operation markers remain (0/1)",
    extracted:"Friendly units completed Extract Intelligence this turn",ownMarkers:"Friendly operation markers remaining",
    markerAtEnemyHome:"Friendly marker within enemy home range (0/1)",noEnemyInTerritory:"No enemy wholly in your territory (0/1)",
    securedAsset:"Friendly unit secured asset this turn (0/1)",centralMarkers:"Friendly markers in range of controlled central objectives",
    sensorSweep:"Friendly unit performed sensor sweep (0/1)",singleEnemyMarkerHeld:"Only one enemy marker left; friendly unit in area, no enemy there (0/1)",
    vanguard:"Friendly unit completed vanguard operation (0/1)",sabotage:"Friendly units completed sabotage this turn",
    sabotageEnemyTerritory:"Of those, in range of objectives in enemy territory"
  };
  const boolFields=new Set(Object.keys(fields).filter(k=>fields[k].endsWith("(0/1)")));
  const objectiveFields=new Set(["own","opp","home","enemyHome","nonHome","nonHomes","central","expansion","enemyTerritory","newNonHome"]);
  // c = end command R2-4, own-end R5; t = own end; a = either turn end; b = battle end.
  const rule=(id,when,min,max,label,keys,fn)=>({id,when,min,max,label,keys,fn});
  const count=(id,when,min,max,k,v)=>rule(id,when,min,max,fields[k], [k],f=>f[k]*v);
  const at=(id,when,min,max,k,n,v)=>rule(id,when,min,max,fields[k]+" ≥ "+n,[k],f=>f[k]>=n?v:0);
  const more=(id,when,min,max,v)=>rule(id,when,min,max,"Control more objectives than opponent",["own","opp"],f=>f.own>f.opp?v:0);
  const c=(id,k,n,v)=>at(id,"c",2,5,k,n,v);
  const cm=(id,k,v)=>count(id,"c",2,5,k,v);
  const t=(id,k,n,v,min=1,max=5)=>at(id,"t",min,max,k,n,v);
  const tm=(id,k,v,min=1,max=5)=>count(id,"t",min,max,k,v);
  const end=(id,k,n,v)=>at(id,"b",5,5,k,n,v);
  const kill=(id,v)=>t(id,"kills",1,v);
  const trade=(id,v)=>rule(id,"t",2,5,"Destroy more enemies than friendly units lost previous turn",["kills","previousLosses"],f=>f.kills>f.previousLosses?v:0);
  const rules={
    "Battlefield Dominance":[more("BD1","t",1,2,2),cm("BD2","own",3),rule("BD3","c",2,5,"Bonus for non-home objectives while holding home",["home","nonHome"],f=>f.home?f.nonHome*2:0)],
    "Immovable Object":[t("IO1","central",1,3),cm("IO2","nonHome",5)],
    "Determined Acquisition":[tm("DA1","newNonHome",2),cm("DA2","own",3),cm("DA3","enemyTerritory",3)],
    "Purge and Secure":[t("PS1","objectiveKill",1,3),cm("PS2","nonHome",4),t("PS3","newNonHome",1,3,2)],
    "Inescapable Dominion":[t("ID1","own",3,4),c("ID2","own",2,5),more("ID3","c",2,5,4),end("ID4","enemyHome",1,5)],
    "Unstoppable Force":[kill("UF1",3),cm("UF2","nonHome",4),t("UF3","newNonHome",1,3,2),end("UF4","central",1,5)],
    "Meatgrinder":[kill("MG1",3),c("MG2","nonHome",1,4),trade("MG3",5)],
    "Punishment":[at("PU1","a",1,5,"condemnedLeft",1,5),c("PU2","nonHome",1,4),more("PU3","c",2,5,5),end("PU4","enemyHome",1,8)],
    "Consecrate":[rule("CO1","t",1,5,"Consecrated objective tiers",["consecrated"],f=>f.consecrated>=3?6:f.consecrated>=1?3:0),c("CO2","nonHome",1,4),more("CO3","c",2,5,4),end("CO4","consecratedEnemyHome",1,5)],
    "Destroyer's Wrath":[kill("DW1",3),c("DW2","nonHome",1,4),more("DW3","c",2,5,6),trade("DW4",4)],
    "Death Trap":[tm("DT1","trapped",2),tm("DT2","trappedObjectives",3),t("DT3","trappedKill",1,3),c("DT4","nonHome",1,4)],
    "Delaying Action":[tm("DE1","kills",2),c("DE2","nonHomes",1,4),rule("DE3","t",2,5,"Hold central and expansion objectives",["central","expansion"],f=>f.central&&f.expansion?3:0)],
    "Outmanoeuvre":[t("OU1","enemyHome",1,10),tm("OU2","nonHome",4,1,1),count("OU3","c",2,3,"nonHome",5),tm("OU4","nonHome",6,4,5)],
    "Smoke and Mirrors":[tm("SM1","decoyed",2),tm("SM2","decoyedEnemyTerritory",2),c("SM3","nonHome",1,4),end("SM4","decoyed",4,10)],
    "Locate and Deny":[t("LD1","startedObjectiveKill",1,4),t("LD2","singleOwnMarkerHeld",1,4),c("LD3","nonHome",1,4),end("LD4","singleOwnMarkerHeld",1,5)],
    "Reconnaissance Sweep":[rule("RS1","t",1,5,"Qualifying table-quarter tier",["quarters"],f=>f.quarters>=4?6:f.quarters>=3?3:0),tm("RS2","kills",1),c("RS3","nonHome",1,3)],
    "Triangulation":[c("TR1","nonHome",1,4),rule("TR2","t",2,5,"Triangulated objective tiers",["triangulated"],f=>[0,3,6,10][Math.min(3,f.triangulated)]),end("TR3","own",4,10)],
    "Surveil the Foe":[t("SF1","surveilQualifying",1,4),c("SF2","nonHome",1,4),more("SF3","c",2,5,4),t("SF4","noEnemyMarkers",1,5,2)],
    "Gather Intel":[t("GI1","central",1,6,1,1),c("GI2","nonHome",1,4),tm("GI3","extracted",7,2),end("GI4","ownMarkers",3,5),end("GI5","markerAtEnemyHome",1,5)],
    "Search and Scour":[t("SS1","central",1,3),t("SS2","startedTerrainKill",1,2),cm("SS3","nonHome",4),end("SS4","noEnemyInTerritory",1,5)],
    "Secure Asset":[t("SA1","securedAsset",1,4),t("SA2","startedCentralKill",1,2),c("SA3","nonHome",1,4),c("SA4","own",3,4)],
    "Vital Link":[t("VL1","central",1,2),rule("VL2","t",1,5,"Markers on controlled central objectives",["central","centralMarkers"],f=>f.central?f.centralMarkers:0),c("VL3","nonHome",1,4),c("VL4","central",1,4),end("VL5","enemyHome",1,10)],
    "Extract Relic":[t("ER1","sensorSweep",1,4),t("ER2","startedObjectiveKill",1,3),t("ER3","singleEnemyMarkerHeld",1,4),c("ER4","nonHome",1,4),end("ER5","singleEnemyMarkerHeld",1,5)],
    "Vanguard Operation":[t("VO1","vanguard",1,4),kill("VO2",2),c("VO3","nonHome",1,4),end("VO4","enemyHome",1,10)],
    "Sabotage":[tm("SB1","sabotage",3),tm("SB2","sabotageEnemyTerritory",2),c("SB3","nonHome",1,4)]
  };
  function pair(deck,a,b){
    const keys=deck?.force_dispositions||[],aa=keys.includes(a)?[a]:keys,bb=keys.includes(b)?[b]:keys;
    const possibilities=[];
    for(const x of aa)for(const y of bb){
      const A=deck?.matrix?.[x]?.[y],B=deck?.matrix?.[y]?.[x];
      if(A&&B)possibilities.push({a:x,b:y,A,B});
    }
    return {status:possibilities.length===1&&keys.includes(a)&&keys.includes(b)?"selected":"conditional",possibilities};
  }
  function clauses(mission,round,window){
    if(!rules[mission]||!Number.isInteger(round)||round<1||round>5||!["command","own-end","opponent-end","battle-end"].includes(window)||(window==="battle-end"&&round!==5))return null;
    return rules[mission].filter(r=>round>=r.min&&round<=r.max&&
      (r.when==="b"?window==="battle-end":r.when==="a"?["own-end","opponent-end"].includes(window):r.when==="t"?window==="own-end":round===5?window==="own-end":window==="command"));
  }
  function required(mission,round,window){
    return [...new Set((clauses(mission,round,window)||[]).flatMap(r=>r.keys))];
  }
  // Each row is an observed objective status; unknown is null, never "none".
  // Controller is already adjudicated by the user (including secured markers, OC,
  // terrain and battle-shock); the calculator does not infer it from abstract zones.
  function objectiveFacts(rows,side){
    if(!SIDE.includes(side)||!Array.isArray(rows)||!rows.length)return {};
    if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.filter(r=>r.kind==="homeA").length!==1||rows.filter(r=>r.kind==="homeB").length!==1||
      rows.some(r=>!["homeA","homeB","central","expansion"].includes(r.kind)||![null,"A","B","none"].includes(r.controller)))return {};
    const mine="home"+side,opp="home"+other(side);
    const countWhere=(pred,controller=side)=>{
      const set=rows.filter(pred);
      return set.some(r=>r.controller===null)?null:set.filter(r=>r.controller===controller).length;
    };
    const owned=rows.filter(r=>r.controller===side), unknown=rows.some(r=>r.controller===null);
    return {own:countWhere(()=>true),opp:countWhere(()=>true,other(side)),home:countWhere(r=>r.kind===mine),enemyHome:countWhere(r=>r.kind===opp),
      nonHome:countWhere(r=>r.kind!==mine),nonHomes:countWhere(r=>r.kind!==mine&&r.kind!==opp),
      central:countWhere(r=>r.kind==="central"),expansion:countWhere(r=>r.kind==="expansion"),
      enemyTerritory:unknown||owned.some(r=>!["A","B","neutral"].includes(r.territory))?null:owned.filter(r=>r.territory===other(side)).length,
      newNonHome:unknown||owned.some(r=>r.kind!==mine&&!["A","B","none"].includes(r.startController))?null:owned.filter(r=>r.kind!==mine&&r.startController!==side).length};
  }
  function evaluate({mission,round,window,facts={},priorTotal=null,priorRound=null}={}){
    const lines=clauses(mission,round,window);
    if(!lines)return {status:"invalid",error:"Unknown mission or invalid scoring window"};
    for(const [k,v] of Object.entries(facts)){
      if(v==null||!Object.hasOwn(fields,k))continue;
      if(!integer(v)||(boolFields.has(k)&&v>1)||(k==="quarters"&&v>4)||(objectiveFields.has(k)&&v>6))
        return {status:"invalid",error:"Invalid observed fact: "+fields[k]};
    }
    for(const [a,b] of [["trappedObjectives","trapped"],["decoyedEnemyTerritory","decoyed"],["sabotageEnemyTerritory","sabotage"],["nonHome","own"],["nonHomes","nonHome"],["newNonHome","nonHome"],["enemyTerritory","own"]])
      if(facts[a]!=null&&facts[b]!=null&&facts[a]>facts[b])return {status:"invalid",error:"Contradictory observations: "+fields[a]+" exceeds "+fields[b]};
    const details=lines.map(r=>{
      const missing=r.keys.filter(k=>facts[k]==null);
      return {id:r.id,label:r.label,raw:missing.length?null:r.fn(facts),missing};
    });
    const unsupported=mission==="Meatgrinder"?["Enemy-home 5 VP timing is ambiguous in the source; not adjudicated."]:[];
    const missing=details.flatMap(d=>d.missing);
    if(priorTotal!=null&&(!integer(priorTotal)||priorTotal>45)||priorRound!=null&&(!integer(priorRound)||priorRound>15)||
      priorTotal!=null&&priorRound!=null&&priorRound>priorTotal)return {status:"invalid",error:"Invalid previous primary VP totals"};
    const capsKnown=priorTotal!=null&&(window==="battle-end"||priorRound!=null);
    const capacity=capsKnown?Math.min(45-priorTotal,window==="battle-end"?45:15-priorRound):null;
    const knownRaw=details.reduce((n,d)=>n+(d.raw??0),0);
    const lowerBound=capsKnown?Math.min(capacity,knownRaw):null;
    const uncertain=missing.length>0||unsupported.length>0;
    return {status:!capsKnown||uncertain?"conditional":"calculated",details,missing:[...new Set(missing)],unsupported,knownRaw,capacity,
      lowerBound,awarded:capsKnown&&!uncertain?lowerBound:null,source:SOURCE,version:VERSION};
  }
  // Punishment target selection is a separate start-of-turn check. The caller
  // supplies all enemy units, their observed eligibility and the selection.
  function condemn(units,selected){
    if(!Array.isArray(units)||!Array.isArray(selected)||selected.length<1||selected.length>3||
      new Set(selected).size!==selected.length||new Set(units.map(u=>u.id)).size!==units.length)return {status:"invalid",reason:"Select one to three distinct enemies from a complete roster"};
    const eligibility=u=>u.onTable===false?false:u.onTable!==true?null:
      u.nearObjective===true||u.killedFriendlyPrevious===true?true:
        u.nearObjective===false&&u.killedFriendlyPrevious===false?false:null;
    const candidates=units.filter(u=>eligibility(u)===true).map(u=>u.id);
    const picked=selected.map(id=>units.find(u=>u.id===id));
    if(picked.some(u=>!u||u.onTable===false))return {status:"invalid",reason:"A selected enemy is absent or off the battlefield",candidates};
    if(candidates.length){
      if(picked.some(u=>eligibility(u)===false))return {status:"invalid",reason:"Only qualifying enemies may be condemned while any qualify",candidates};
      if(picked.some(u=>eligibility(u)===null))return {status:"conditional",reason:"Selected enemy eligibility unknown",candidates};
      return {status:"eligible",reason:"Qualifying targets selected; mark until start of your next turn",candidates};
    }
    if(units.some(u=>eligibility(u)===null))return {status:"conditional",reason:"Cannot establish whether the fallback is available",candidates};
    if(selected.length!==1)return {status:"invalid",reason:"Fallback permits exactly one on-table enemy",candidates};
    return {status:"eligible",reason:"No qualifying enemy; one on-table fallback selected",candidates};
  }
  function compare(a,b){
    if(a?.status==="invalid"||b?.status==="invalid"||a?.awarded==null||b?.awarded==null)return {status:"conditional",delta:null};
    return {status:"calculated",delta:b.awarded-a.awarded};
  }
  const api={VERSION,SOURCE,fields,boolFields,objectiveFields,rules:Object.keys(rules),pair,clauses,required,objectiveFacts,evaluate,condemn,compare};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHMission=api;
})(typeof globalThis!=="undefined"?globalThis:this);
