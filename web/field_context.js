/* Adapt the main form and What if to the same paired contest.
 * Pass approved matchup data only. No practice history or saved outcomes. */
(function(root){
  "use strict";
  const el=id=>document.getElementById(id);
  let previous="",included=null;
  const stamp=()=>JSON.stringify([GAME,state(),ATTACH,el("pip-side")?.value,!!deck(),MATCH.a.found.length,MATCH.b.found.length]);
  function attach(snapshot){
    included=snapshot;
    const notice=el("pip-field-attached");
    if(!notice)return;
    notice.hidden=!snapshot;
    el("pip-field-clear").onclick=()=>attach(null);
    if(snapshot)el("pip-field-label").textContent="Side "+snapshot.side+" · "+snapshot.label+" attached to the matchup prompt.";
  }
  function options(k,variant=null,text=null){
    const s=state(),other=k==="a"?"b":"a",side=k.toUpperCase(),game=GAME;
    const profile=(key,m,edited=false)=>{
      const AR = root.WHArmyRules;
      const size = AR?.limitOf(edited ? text : s["l"+key],game,s["pl"+key],RS[key]).size;
      const cap = size && AR.SIZES[size];
      const dets=(m?.dets||[]).map(n=>typeof detAlias==="function"?detAlias(n):n).join(" + ");
      return {game,faction:s["f"+key],rules:RS[key],match:m,list:edited?text:s["l"+key],
        names:edited&&dets?dets:s["d"+key]||dets,dpLimit:cap?.dp ?? null,enhLimit:cap?.enh ?? null};
    };
    const a=s["m"+k],b=s["m"+other],bp=game==="aos"?aosPlan(s.lay):null;
    return {game,side,benchmark:s.benchmark,setup:{lay:s.lay,benchmark:s.benchmark},
      ownMission:game==="aos"?bp:primaryFor(a,b),enemyMission:game==="aos"?bp:primaryFor(b,a),
      first:s.ft?s.ft===side?"own":"enemy":"unknown",deck:deck(),
      before:profile(k,MATCH[k]),after:variant?profile(k,variant,true):null,enemy:profile(other,MATCH[other]),
      deps:game==="40k"&&typeof urLoadout==="function"?{loadout:urLoadout}:{},
      ...(game==="aos"&&typeof aosCards==="function"?{cards:{own:aosCards(a),enemy:aosCards(b)}}:{})};
  }
  function renderDetachment(s,key){
    if(included&&(s.benchmark||included.key!==stamp()))attach(null);
    const container=el("pip-audit-bar"),host=el("pip-audit"),picker=el("pip-audit-side");
    if(!host||!picker||!container||!root.WHDetachmentUI)return;
    if(s.benchmark){container.hidden=true;host.replaceChildren();previous="";return;}
    if(key===previous)return;
    previous=key;container.hidden=false;
    picker.options[0].textContent="A · "+s.fa;
    picker.options[1].textContent="B · "+s.fb;
    const paint=()=>{
      if(typeof benchmarkMode==="function"&&benchmarkMode())return;
      root.WHDetachmentUI.mount(host,options(picker.value));
    };
    picker.onchange=paint;
    picker.value=el("pip-side")?.value.toLowerCase()||"a";
    paint();
  }
  function prepare(host,c){
    if(!host||c.benchmark)return;
    const opts=options(c.k),key=stamp();
    // Starting a new exercise replaces the previous snapshot even if the
    // player backs out before running the new position.
    attach(null);
    opts.active=()=>key===stamp()&&!el("pip-stage")?.hidden;
    opts.onUse=(text,label)=>{
      attach({text,label,side:opts.side,key});
      root.WHLearning.open("close");
      el("go")?.focus({preventScroll:true});
    };
    root.WHBattleUI?.mount(host,opts);
    root.WHRoundUI?.mount(el("pip-rounds"),opts);
  }
  function compare(W,m){
    if(!W||!m||state().benchmark)return;
    const opts=options(W.side,m,W.text);
    opts.active=()=>WI.last===W&&wiActive(W);
    const panel=root.WHBattleUI?.mount(el("wi-field"),opts);
    root.WHRoundUI?.mount(el("wi-rounds"),opts);
    const rules=root.WHDetachmentUI?.mount(el("wi-audit"),opts);
    const invalidate=()=>{
      if(!opts.active())return;
      const answer=el("wi-pip"),status=el("wi-st");
      if(!answer.hidden||el("wi-ask").disabled)status.textContent="Scenario changed. Ask Pip again.";
      answer.hidden=true;answer.replaceChildren();
    };
    for(const id of ["wi-field","wi-audit"]){
      const host=el(id);
      if(!host)continue;
      host.oninput=host.onchange=invalidate;
      host.onclick=e=>{if(e.target.closest('[data-da-reset],[data-bf="run"]'))invalidate();};
    }
    // Resolve on demand so changing a rule or input cannot leave a stale brief.
    W.fieldBrief=()=>opts.active()?[rules?.brief(),panel?.brief()].filter(Boolean).join("\n"):"";
  }
  function prompt(s){
    if(s.benchmark||!root.WHDetachmentUI)return "";
    const summaries=["a","b"].map(k=>root.WHDetachmentUI.brief(options(k)));
    if(included&&included.key===stamp()){
      summaries.push("Practice position for side "+included.side+" only. Explain the reply and one alternative. Keep this separate from the winner estimate. "+included.text);
    }
    return summaries.filter(Boolean).join("\n");
  }
  root.WHFieldContext={options,prepare,compare,prompt,renderDetachment};
})(typeof globalThis==="undefined"?this:globalThis);
