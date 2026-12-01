/* Local manual observation / what-if planner. No AI or tournament data. */
(function(){
  "use strict";
  const q=id=>document.getElementById(id), H=s=>esc(String(s??"")), M=()=>WHMission,T=()=>WHTactics;
  const opt=([v,l])=>'<option value="'+H(v)+'">'+H(l)+'</option>';
  const select=(id,items,label="")=>'<label>'+H(label)+'<select aria-label="'+H(label||id)+'" id="'+id+'">'+items.map(opt).join("")+'</select></label>';
  const num=(id,label="",max=99,step=1)=>'<label>'+H(label)+'<input aria-label="'+H(label||id)+'" id="'+id+'" type="number" min="0" max="'+max+'" step="'+step+'" placeholder="Unknown"></label>';
  const tri=(id,label)=>select(id,[["","Unknown"],["yes","Yes"],["no","No"]],label);
  const value=id=>q(id)?.value||"";
  const bool=id=>value(id)==="yes"?true:value(id)==="no"?false:null;
  const number=id=>{const e=q(id);return !e||!e.value.trim()||!e.validity.valid?null:Number(e.value);};
  const ctl=[["","Unknown"],["A","Army A"],["B","Army B"],["none","Uncontrolled"]];
  let key=null,pairing=null,phaseKey=null;
  function branches(s){
    const p=T().branchPlan(s,MATCH);
    q("tp-branches").innerHTML='<p><b>First turn:</b> '+H(p.firstTurns.join(" or "))+'</p>'+Object.entries(p.armies).map(([side,a])=>
      '<h4>Army '+side+'</h4><p class="src">'+H(a.notes?a.notesStatus+": "+a.notes:"Deployment unknown; compare protected and forward setups.")+'</p><ul class="plan">'+a.units.filter(u=>u.branches.length>2).map(u=>'<li>'+H(u.ref+" "+u.name+": "+u.branches.slice(2).join("; "))+'</li>').join("")+'</ul>').join("")+
      '<p class="src">Candidate branches, not predicted deployments or certified legal combinations.</p>';
  }
  function selectedPair(){const n=value("tp-pair");return n===""?null:pairing?.possibilities[Number(n)]||null;}
  function objectiveRows(){return [["HA","homeA","A"],["HB","homeB","B"],["C1","central",""],...(value("tp-centres")==="2"?[["C2","central",""]]:[]),["E1","expansion",""],["E2","expansion",""]];}
  function makeObjectives(){
    q("tp-objectives").innerHTML='<div class="scroll"><table><thead><tr><th>Objective</th><th>Territory</th><th>At turn start</th><th>Option 1</th><th>Option 2</th></tr></thead><tbody>'+
      objectiveRows().map(([id,kind,ter])=>'<tr><td>'+H(kind==="homeA"?"A home":kind==="homeB"?"B home":id)+'</td><td>'+select("tp-"+id+"-territory",[["","Unknown"],["A","A"],["B","B"],["neutral","Neither"]])+'</td>'+["start","1","2"].map(b=>'<td>'+select("tp-"+id+"-"+b,ctl)+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>';
    for(const [id,kind,ter] of objectiveRows())q("tp-"+id+"-territory").value=ter;
  }
  function observations(b){return objectiveRows().map(([id,kind])=>({id,kind,territory:value("tp-"+id+"-territory")||null,startController:value("tp-"+id+"-start")||null,controller:value("tp-"+id+"-"+b)||null}));}
  function windowFor(side){
    const w=value("tp-window");if(w==="battle-end")return w;
    const [actor,phase]=w.split(":");return phase==="command"?(actor===side?"command":null):actor===side?"own-end":"opponent-end";
  }
  function events(){
    const p=selectedPair(),round=number("tp-round"),k=JSON.stringify([p,round,value("tp-window")]);
    if(k===phaseKey)return;phaseKey=k;
    q("tp-events").innerHTML=p&&round?["A","B"].map(side=>{
      const w=windowFor(side),keys=w?M().required(p[side],round,w).filter(f=>!M().objectiveFields.has(f)):[];
      return keys.length?'<h4>'+H(side+" · "+p[side])+' — observed qualifying events</h4><div class="scroll"><table><thead><tr><th>Fact</th><th>Option 1</th><th>Option 2</th></tr></thead><tbody>'+
        keys.map(f=>'<tr><td>'+H(M().fields[f])+'</td>'+[1,2].map(b=>'<td>'+(M().boolFields.has(f)?select("tp-f-"+side+"-"+f+"-"+b,[["","Unknown"],["0","No"],["1","Yes"]]):num("tp-f-"+side+"-"+f+"-"+b))+'</td>').join("")+'</tr>').join("")+'</tbody></table></div>':"";
    }).join(""):"";
  }
  function score(side,b,p,round){
    const w=windowFor(side);if(!w)return {status:"calculated",awarded:0,lowerBound:0,details:[],unsupported:[]};
    const facts=M().objectiveFacts(observations(b),side);
    for(const f of M().required(p[side],round,w).filter(k=>!M().objectiveFields.has(k))){
      const id="tp-f-"+side+"-"+f+"-"+b;
      facts[f]=M().boolFields.has(f)?(value(id)===""?null:Number(value(id))):number(id);
    }
    return M().evaluate({mission:p[side],round,window:w,facts,priorTotal:number("tp-total-"+side),priorRound:number("tp-round-"+side)});
  }
  function scoreHtml(side,r){
    if(r.status==="invalid")return '<p class="miss">'+H(side+": "+r.error)+'</p>';
    const title=r.awarded==null?(r.lowerBound==null?"Unresolved (caps or facts missing)":"At least "+r.lowerBound+" VP; total unresolved"):r.awarded+" VP";
    return '<div class="card"><b>Army '+side+': '+H(title)+'</b><ul class="plan">'+r.details.map(d=>'<li>'+H(d.label)+': '+(d.raw==null?'unknown ('+H(d.missing.map(k=>M().fields[k]).join(", "))+')':H(d.raw+" raw VP"))+'</li>').join("")+'</ul>'+
      (r.unsupported.length?'<p class="miss">'+H(r.unsupported.join(" "))+'</p>':'')+'</div>';
  }
  function compare(){
    const p=selectedPair(),round=number("tp-round");
    if(!p||!round){q("tp-out").textContent="Select a mission pairing and round.";return;}
    if(value("tp-rules")!=="base"){q("tp-out").textContent="Confirm the standard 2026–27 mission deck without a scoring override or primary-changing twist.";return;}
    if(value("tp-window")==="battle-end"&&round!==5){q("tp-out").textContent="End-of-battle scoring follows round five.";return;}
    const side=value("tp-perspective"),enemy=side==="A"?"B":"A",out=[1,2].map(b=>{
      const scores={A:score("A",b,p,round),B:score("B",b,p,round)};
      return {scores,d:{ownVP:scores[side].awarded,enemyVP:scores[enemy].awarded,cpSpent:number("tp-cp-"+b),activationsSpent:number("tp-act-"+b),protectedScorers:number("tp-protect-"+b)}};
    });
    const cmp=T().compareDecisions(out[0].d,out[1].d);
    q("tp-out").innerHTML='<div class="grid2">'+out.map((o,i)=>'<div><h4>'+H(i===0?"Hold / option 1":"Commit / option 2")+'</h4>'+scoreHtml("A",o.scores.A)+scoreHtml("B",o.scores.B)+'</div>').join("")+'</div>'+
      '<h4>Option 2 minus option 1 (Army '+H(side)+')</h4><ul class="plan">'+Object.entries(cmp.differences).map(([k,v])=>'<li>'+H({ownVP:"Your primary VP",enemyVP:"Enemy primary VP",cpSpent:"CP spent",activationsSpent:"Activations spent",protectedScorers:"Protected scoring units remaining"}[k])+': '+(v==null?"unknown":H((v>0?"+":"")+v))+'</li>').join("")+'</ul><p><b>'+H({conditional:"Incomplete observations — no overall ranking",tradeoff:"Tradeoff: neither option dominates",equal:"Equal on measured dimensions only","A-dominates":"Option 1 dominates on supplied dimensions only","B-dominates":"Option 2 dominates on supplied dimensions only"}[cmp.status])+'</b></p><p class="src">Conditional primary VP at one window, not final scores. Denial at other windows, secondaries and future access are not quantified.</p>';
  }
  const configs={
    heroic:[["mode","Mode","select",[["leap","Leap to Defend (1 CP)"],["fray","Into the Fray (2 CP)"]]],["phase","Timing","select",[["","Unknown"],["opponent-charge-end","End of opposing Charge phase"],["other","Other"]]],["reactingPlayer","Reacting player is non-active player"],["onTable","Unit on battlefield"],["unengaged","Unit unengaged"],["battleShocked","Battle-shocked"],["vehicle","Vehicle unit"],["characterOrWalker","Character or Walker"],["rapidDisembarked","Rapid disembarked this turn"],["alreadyUsed","Stratagem already used this phase"],["cp","Available CP","number",20,1],["distance","Current distance to target (inches)","number",100,0.01],["targetCharged","Enemy made a charge move this phase"],["pathLegal","Legal charge path and placement confirmed"]],
    precision:[["weaponPrecision","Weapon has Precision"],["characterInTarget","Character in targeted unit"],["visible","Character visible to attacking model"],["attackEligible","Attack otherwise eligible"],["allocationStep","At start of Allocation Order"]],
    reserves:[["method","Arrival type","select",[["ingress","Ordinary ingress"],["deep-strike","Deep Strike"],["rapid-ingress","Rapid Ingress (partial check)"]]],["round","Battle round","number",5,1],["phase","Timing","select",[["","Unknown"],["own-movement","Own Movement phase"],["opponent-movement-end","End of enemy Movement phase"],["other","Other"]]],["onReserve","In strategic reserves"],["embarked","Embarked in reserve transport"],["allDeepStrike","Every model has Deep Strike"],["enemyDistance","Closest horizontal enemy distance (inches)","number",100,0.01],["edgeDistance","Farthest model edge distance (inches)","number",100,0.01],["inEnemyDeployment","In enemy deployment"],["placementLegal","Other placement requirements confirmed"],["exceptionSource","Claimed exception source (not auto-verified)","text"]]
  };
  function reactionFields(){
    const conf=configs[value("tp-reaction")]||configs.heroic;
    q("tp-reaction-fields").innerHTML=conf.map(([k,label,type,opts,step])=>type==="select"?select("rx-"+k,opts,label):type==="number"?num("rx-"+k,label,opts,step):type==="text"?'<label>'+H(label)+'<input id="rx-'+k+'"></label>':tri("rx-"+k,label)).join("");
    q("tp-reaction-result").textContent="";
  }
  function checkReaction(){
    const kind=value("tp-reaction"),x=Object.fromEntries(configs[kind].map(([k,label,type])=>[k,type==="number"?number("rx-"+k):type==="select"||type==="text"?value("rx-"+k)||null:bool("rx-"+k")]));
    const r=T()[kind](x),odds=r.probability??r.chargeProbability;
    q("tp-reaction-result").textContent=r.status.toUpperCase()+": "+r.reason+(odds!=null?" Unmodified distance-roll odds: "+(100*odds).toFixed(1)+"%; not proof of a legal charge.":"");
  }
  function condemnFields(){
    const side=value("tp-condemn-side")||"A",opp=side==="A"?"b":"a",m=MATCH[opp];
    q("tp-condemn-fields").innerHTML='<p class="src">Complete enemy roster and observed eligibility needed at turn start.</p><div class="scroll"><table><thead><tr><th>Enemy</th><th>On board?</th><th>In objective range?</th><th>Destroyed friendly last turn?</th><th>Choose</th></tr></thead><tbody>'+
      (m?.found||[]).map((e,i)=>'<tr><td>'+H(opp.toUpperCase()+":U"+(i+1)+" "+e.unit.name)+'</td><td>'+tri("cd-on-"+i,"")+'</td><td>'+tri("cd-near-"+i,"")+'</td><td>'+tri("cd-kill-"+i,"")+'</td><td><input type="checkbox" aria-label="Condemn '+H(e.unit.name)+'" id="cd-pick-'+i+'"></td></tr>').join("")+'</tbody></table></div>';
    q("tp-condemn-result").textContent="";
  }
  function checkCondemn(){
    const side=value("tp-condemn-side")||"A",opp=side==="A"?"b":"a",m=MATCH[opp];
    if(!m?.found?.length||m.missed?.length){q("tp-condemn-result").textContent="Unresolved roster; cannot establish fallback eligibility.";return;}
    const units=m.found.map((e,i)=>({id:opp.toUpperCase()+":U"+(i+1),onTable:bool("cd-on-"+i),nearObjective:bool("cd-near-"+i),killedFriendlyPrevious:bool("cd-kill-"+i)}));
    const r=M().condemn(units,units.filter((u,i)=>q("cd-pick-"+i)?.checked).map(u=>u.id));
    q("tp-condemn-result").textContent=r.status.toUpperCase()+": "+r.reason+(r.candidates?.length?" Qualifying enemies: "+r.candidates.join(", "):"");
  }
  function render(s){
    const panel=q("tactical-planner");if(!panel)return;panel.hidden=GAME!=="40k";if(panel.hidden){key=null;return;}
    branches(s);const p=M().pair(typeof deck==="function"?deck():null,s.ma,s.mb);
    const k=JSON.stringify([p,s.fa,s.fb,s.la,s.lb,MATCH.a.found.map(e=>e.key),MATCH.b.found.map(e=>e.key)]);
    if(k===key)return;key=k;pairing=p;phaseKey=null;
    q("tp-form").innerHTML='<div class="row2">'+select("tp-pair",[["","Choose pairing (hypothetical if unknown)"],...p.possibilities.map((x,i)=>[String(i),x.a+" / "+x.b+" — "+x.A+" vs "+x.B])],"Primary mission pairing")+
      select("tp-rules",[["","Not confirmed"],["base","Standard deck, no scoring override"]],"Rules scope")+select("tp-perspective",[["A","Army A"],["B","Army B"]],"Decision perspective")+
      select("tp-round",[1,2,3,4,5].map(i=>[i,"Round "+i]),"Battle round")+select("tp-window",[["A:command","End A Command"],["A:end","End A turn"],["B:command","End B Command"],["B:end","End B turn"],["battle-end","End battle"]],"Scoring window")+
      select("tp-centres",[["1","One centre"],["2","Two centres"]],"Central objectives")+'</div><div class="grid2">'+["A","B"].map(side=>'<div>'+num("tp-total-"+side,side+" primary VP before window (game)",45)+num("tp-round-"+side,side+" primary VP already this round",15)+'</div>').join("")+'</div>'+
      '<p class="src">Enter observed or hypothetical objective controllers (including secured markers and battle-shock); unknown is not uncontrolled. Use a shared start-of-turn state for both options.</p><div id="tp-objectives"></div><div id="tp-events"></div><div class="grid2">'+[1,2].map(b=>'<div><h4>'+H(b===1?"Hold / option 1 resources":"Commit / option 2 resources")+'</h4>'+num("tp-cp-"+b,"CP spent",20)+num("tp-act-"+b,"Activations spent",100)+num("tp-protect-"+b,"Protected scoring units remaining",100)+'</div>').join("")+'</div><button type="button" class="go sm" id="tp-calc">Compare scoring and commitments</button><div id="tp-out" aria-live="polite"></div>';
    if(p.status==="selected")q("tp-pair").value="0";
    makeObjectives();events();
    ["tp-pair","tp-round","tp-window"].forEach(id=>q(id).addEventListener("change",()=>{events();q("tp-out").textContent="Recalculate with new window.";}));
    q("tp-centres").addEventListener("change",()=>{makeObjectives();q("tp-out").textContent="Re-enter objective observations."});
    q("tp-calc").addEventListener("click",compare);condemnFields();
  }
  function init(){
    if(!q("tactical-planner"))return;
    q("tp-form").addEventListener("input",()=>{if(q("tp-out"))q("tp-out").textContent="Inputs changed; recalculate.";});
    q("tp-reaction").addEventListener("change",reactionFields);
    q("tp-reaction-check").addEventListener("click",checkReaction);
    q("tp-condemn-side").addEventListener("change",condemnFields);
    q("tp-condemn-check").addEventListener("click",checkCondemn);
    reactionFields();
  }
  window.WHTacticalUI={init,render};
})();
