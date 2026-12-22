/* 11e conditional tactical checks. No path solving, allocation simulation,
 * CP modifiers or special faction exceptions are inferred. Checked 2026-12-01.
 */
(function(root){
  "use strict";
  const CORE="https://wahapedia.ru/wh40k11ed/the-rules/core-rules/";
  const HI_OFFICIAL="https://www.warhammer-community.com/en-gb/articles/xiczsalv/warhammer-40000-faction-focus-space-marines/";
  const CHARGE_OFFICIAL="https://www.warhammer-community.com/en-gb/articles/m3son4il/new40k-combat-changes-shake-up-fighting-in-the-new-edition/";
  const tri=v=>v===true||v===false;
  const finite=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0;
  const result=(reason,status="conditional",extra={})=>({status,reason,...extra});
  const bad=reason=>result(reason,"ineligible");
  function chargeChance(distance,mod=0,cap=12){
    if(!finite(distance)||!Number.isInteger(mod)||!Number.isInteger(cap)||cap<0)return null;
    let n=0;for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)if(Math.min(cap,a+b+mod)>=distance)n++;
    return n/36;
  }
  // One prospective target. Distance means current edge-to-edge distance,
  // NOT distance needed to reach engagement range. Terrain/coherency separate.
  function heroic(x={}){
    const {mode,phase,reactingPlayer,unengaged,onTable,battleShocked,vehicle,characterOrWalker,rapidDisembarked,cp,distance,targetCharged,alreadyUsed,pathLegal}=x;
    if(!["leap","fray"].includes(mode))return result("Choose intervention mode.");
    const cost=mode==="leap"?1:2,cap=mode==="leap"?12:6;
    if(phase!=null&&phase!=="opponent-charge-end")return bad("Wrong timing: end of opponent's Charge phase.");
    if(reactingPlayer===false||unengaged===false||onTable===false||battleShocked===true||rapidDisembarked===true||alreadyUsed===true)return bad("Unit or stratagem unavailable under the base rule.");
    if(vehicle===true&&characterOrWalker===false)return bad("Vehicle must be CHARACTER or WALKER.");
    if(finite(cp)&&cp<cost)return bad("Insufficient CP at unmodified cost.");
    if(finite(distance)&&(distance>cap||distance<=2))return bad("Target outside permitted distance, or already within engagement range.");
    if(mode==="leap"&&targetCharged===false)return bad("Leap to Defend requires a target that made a charge move this phase.");
    if(pathLegal===false)return bad("No legal charge path/placement.");
    const missing=phase==null||reactingPlayer!==true||unengaged!==true||onTable!==true||battleShocked!==false||
      rapidDisembarked!==false||alreadyUsed!==false||!tri(vehicle)||(vehicle&&!tri(characterOrWalker))||
      !finite(cp)||!finite(distance)||(mode==="leap"&&targetCharged!==true)||pathLegal!==true;
    return result(missing?"Some eligibility or geometry observations are missing; odds are conditional.":"Base-rule eligibility checks passed; resolve the charge roll before choosing targets.",
      missing?"conditional":"eligible",{cost,cap,probability:finite(distance)?chargeChance(distance,0,cap):null,source:HI_OFFICIAL});
  }
  function precision(x={}){
    if(x.weaponPrecision===false||x.characterInTarget===false||x.visible===false||x.attackEligible===false)
      return bad("Precision selection unavailable: qualifying weapon, visible CHARACTER in target, and legal attack are required.");
    if(x.allocationStep===false)return bad("Choose the CHARACTER allocation group at the start of Allocation Order.");
    if(!["weaponPrecision","characterInTarget","visible","attackEligible","allocationStep"].every(k=>x[k]===true))
      return result("Character visibility, weapon or attack/allocation eligibility unresolved.");
    return result("May choose that visible CHARACTER allocation group until destroyed or the Precision attacks finish. Remaining attacks return to normal allocation; mixed groups and mortal-wound spill need separate resolution.","eligible",{source:CORE});
  }
  function reserves(x={}){
    const {round,method,onReserve,embarked,allDeepStrike,enemyDistance,edgeDistance,inEnemyDeployment,placementLegal,phase,exceptionSource,aircraft,battleShocked,cp,alreadyUsed,alreadyTargeted}=x;
    const rapid=method==="rapid-ingress"||method==="rapid-deep-strike", deep=method==="deep-strike"||method==="rapid-deep-strike";
    if(!["ingress","deep-strike","rapid-ingress","rapid-deep-strike"].includes(method)||!Number.isInteger(round)||round<1||round>5)return result("Specify method and battle round.");
    if(onReserve===false||embarked===true)return bad("Unit is not independently eligible to ingress from strategic reserves.");
    if(round===1&&rapid)return bad("Base Rapid Ingress cannot be used in round one; a special rule would require separate verification.");
    if(round===1)return exceptionSource?result("Round-one exception claimed; its exact source, conditions and timing need separate verification.") : bad("Ordinary reserve arrival is not permitted in round one.");
    if(round>3)return exceptionSource?result("Late arrival exception claimed; verify repositioning or other source.") : result("Ordinary initial reserves must arrive by the end of round three; late-arrival status requires verification.");
    if(rapid&&phase!=null&&phase!=="opponent-movement-end")return bad("Rapid Ingress timing is end of opponent's Movement phase.");
    if(!rapid&&phase!=null&&phase!=="own-movement")return bad("Ordinary ingress is in your Movement phase.");
    if(rapid&&(aircraft===true||battleShocked===true||alreadyUsed===true||alreadyTargeted===true||(finite(cp)&&cp<1)))return bad("Base Rapid Ingress unavailable: check AIRCRAFT, battle-shock, stratagem use and 1 CP.");
    if(deep&&allDeepStrike===false)return bad("Every model in the arriving unit must have Deep Strike.");
    if(finite(enemyDistance)&&enemyDistance<=8)return bad("Ordinary ingress requires more than 8 inches horizontally from enemy units.");
    if(!deep&&((finite(edgeDistance)&&edgeDistance>6)||(round===2&&inEnemyDeployment===true)))return bad("Ordinary ingress must be wholly within 6 inches of an edge and cannot enter enemy deployment before round three.");
    if(placementLegal===false)return bad("No legal placement.");
    const missing=onReserve!==true||embarked!==false||!finite(enemyDistance)||placementLegal!==true||
      (deep?allDeepStrike!==true:!finite(edgeDistance)||(round===2&&!tri(inEnemyDeployment)))||
      phase==null||(rapid&&(aircraft!==false||battleShocked!==false||alreadyUsed!==false||alreadyTargeted!==false||!finite(cp)));
    return result(missing?"Arrival geometry, phase, faction exception or stratagem eligibility still needs checking.":"Base ingress checks passed for supplied observations.",
      missing?"conditional":"eligible",{chargeProbability:method==="deep-strike"&&finite(enemyDistance)?chargeChance(enemyDistance):null,cost:rapid?1:0,source:CORE});
  }
  // Can this unit ride in this transport? Reads "a transport capacity of N KEYWORDS models" and "cannot transport X or Y
  // models". Only a clear no is a no: wording it can't read, or space (capacity), is left for the player to check.
  function transportAllows(unit,transport){
    const text=String(transport?.transport||""),up=k=>String(k).toUpperCase().replace(/[’`]/g,"'"),kws=[...(unit?.keywords||[]),unit?.name||""].map(up).filter(Boolean).sort((a,b)=>b.length-a.length);
    const holds=phrase=>{let rest=" "+up(phrase).replace(/\b(?:MODELS?|UNITS?)\b/g," ").replace(/\s+/g," ").trim()+" ";for(const k of kws)for(const f of [k+"S",k,k.replace(/S$/,"")])rest=rest.replace(" "+f+" ","  ");return !rest.trim();};
    const any=phrase=>phrase.split(/\s*(?:,|\/|\bor\b|\band\b)\s*/i).filter(Boolean).some(holds);
    if(/transport capacity of 1 [^.]*units?\b|from the following|all of the following/i.test(text))return true;
    // "12 ADEPTUS CUSTODES INFANTRY models. Or 1 DREADNOUGHT model", "10 Necron Warrior models and 1 ... model", "up to 6 Battlesuit models"
    const caps=[...text.matchAll(/(?:transport capacity of|\bor|\band|\bup to) \d+ ([^.(]+?) models?\b/gi)].map(m=>m[1]);
    if(!caps.length)return true;
    if(!/[,/]| or | and |\d/i.test(caps.join(""))&&!caps.some(holds))return false;
    const ex=text.match(/^[^.]*?models? \(excluding ([^)]+?)(?: models?)?\)/i);if(ex&&any(ex[1]))return false;
    for(const m of text.matchAll(/cannot transport ([^.(]+?) models?\b(?!\s*\(excluding)/gi))if(any(m[1]))return false;
    return true;
  }
  function branchPlan(setup={},matches={}){
    const arms={};
    for(const side of ["a","b"]){
      const found=matches[side]?.found||[],upper=side.toUpperCase();
      const carriers=found.filter(e=>e.unit?.transport).map(e=>e.unit);
      const units=found.map((e,i)=>{
        const u=e.unit||{},abilities=(u.abilities||[]).map(a=>String(a.name||"")).join(" | ");
        const branches=["on table: protected position","on table: forward pressure if access and retaliation permit"];
        if(/\bdeep strike\b/i.test(abilities))branches.push("reserve via Deep Strike if every attached model qualifies and timing is legal");
        if(/\binfiltrators\b/i.test(abilities))branches.push("forward infiltrating setup if all requirements hold");
        if(/\bscouts\b/i.test(abilities))branches.push("Scout move after deployment if eligible");
        // an attached unit rides together, so every member has to be allowed aboard
        const party=e.group==null?[u]:found.filter(x=>x.group===e.group).map(x=>x.unit||{}),transports=carriers.filter(t=>t!==u&&party.every(x=>transportAllows(x,t))).map(t=>t.name);
        if(transports.length&&(u.keywords||[]).some(k=>/^infantry$/i.test(k)))branches.push("possible transport passenger; capacity, keywords and placement require verification");
        return {ref:upper+":U"+(i+1),name:u.name||"Unknown",attachment:e.role||null,branches,transportCandidates:branches.some(b=>b.includes("passenger"))?transports:[]};
      });
      arms[upper]={notes:String(setup["r"+side]||""),notesStatus:setup["r"+side]?"user-supplied; resolve repeated unit references explicitly":"unknown",units};
    }
    return {firstTurns:["A","B"].includes(setup.ft)?[setup.ft]:["A","B"],armies:arms,scope:"Candidate branches, not predicted deployments or certified legality"};
  }
  function promptBlock(setup,matches,deck,missionApi=root.WHMission){
    const p=branchPlan(setup,matches),pair=missionApi?.pair(deck,setup.ma,setup.mb);
    const mission=pair?.possibilities?.map(x=>x.a+" vs "+x.b+": A "+x.A+", B "+x.B).join("; ")||"Unknown pairing";
    const compact=Object.entries(p.armies).map(([side,a])=>side+": "+a.units.filter(u=>u.branches.length>2).map(u=>u.ref+" "+u.name+" ["+u.branches.slice(2).join("; ")+"]").join(" | ")).join("\n");
    return "TACTICAL DECISION CONTRACT (11e; current snapshot, not historical)\n"+
      "First-turn branches: "+p.firstTurns.join(" and ")+"\nMission pairing candidates (do not assume one if unknown; twists require confirmation): "+mission+"\n"+
      "Ordinary strategic reserves are also a candidate for eligible non-fortification units, subject to the 50% pregame points limit (including passengers). Roster capability branches (not claims of legality or deployment):\n"+compact+"\n"+
      "For each materially different deployment, reserve or transport branch, identify the observable trigger, counterplay for BOTH sides, scoring access gained/denied, resources exposed and fallback. Do not guess a single deployment or assign unsupported probabilities. Compare a conservative hold, limited commitment and aggressive commitment; specify which enemy reaction or loss of access invalidates each. Keep actual-player predictions separate.\n"+
      "Precision 24.28: visible CHARACTER allocation group in the attacked unit may be selected for Precision attacks; after that group dies normal allocation resumes. Protect critical buffs and identify the consequences of losing them. Heroic Intervention 15.11: end of opposing Charge phase; base 1 CP only against enemies that charged, or 2 CP against any enemy within 6 inches with roll capped at 6. Check unengaged, battleshock, vehicle restrictions, CP and path. Do not use the 10e reaction window. Ingress 20.03/20.04 and Deep Strike 24.09: normally rounds 2–3, >8 inches; ordinary edge ingress within 6 inches and not enemy deployment in R2; Deep Strike needs every model. A round-one exception requires an actual source. Charge targets must be within the rolled maximum distance, not roll plus engagement range. Rapid Ingress: 1 CP, end of opposing Movement phase, no AIRCRAFT or round one; eligible Deep Strike units can use Deep Strike placement. Rapid disembark normally forbids a charge; tactical disembark permits subsequent normal/advance movement.\n"+
      "Punishment: at turn start select 1–3 on-board enemies in objective range or that destroyed friendly units previous turn; only if none qualify, choose one other on-board enemy. Mark until next own turn. Score 5 VP once at end of either player's turn if a marked enemy left the board. Do not equate leaving with destruction. Primary caps 45/game and 15/round; battle-end award exempt from round cap. Round-five Command scoring moves to own turn-end. Never present generated VP as verified: use the mission planner with observed facts, distinguish qualifying event assumptions and unknown scoring. Tactical secondaries remain unknown until drawn.\n"+
      "Sources: "+CORE+" ; "+HI_OFFICIAL+" ; "+CHARGE_OFFICIAL;
  }
  function compareDecisions(a,b){
    // No arbitrary weighting. Compare only measured dimensions, preserve tradeoffs.
    const dimensions=[["ownVP",1],["enemyVP",-1],["cpSpent",-1],["activationsSpent",-1],["protectedScorers",1]];
    const differences={};let complete=true,betterA=false,betterB=false;
    for(const [key,sign] of dimensions){
      if(!finite(a?.[key])||!finite(b?.[key])){differences[key]=null;complete=false;continue;}
      differences[key]=b[key]-a[key];
      const d=differences[key]*sign;if(d>0)betterB=true;if(d<0)betterA=true;
    }
    return {differences,status:!complete?"conditional":betterA&&betterB?"tradeoff":betterA?"A-dominates":betterB?"B-dominates":"equal",scope:"Only supplied dimensions; no prediction of opponent behavior or future VP."};
  }
  const api={transportAllows,CORE,HI_OFFICIAL,CHARGE_OFFICIAL,chargeChance,heroic,precision,reserves,branchPlan,promptBlock,compareDecisions};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHTactics=api;
})(typeof globalThis!=="undefined"?globalThis:this);
