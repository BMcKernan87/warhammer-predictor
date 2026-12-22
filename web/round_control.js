/* Inspect one marker at a recorded scoring window. Only the selected group's
 * contribution changes. Do not alter the replay, dice, positions or roster. */
(function(root){
  "use strict";
  const scoring=()=>root.WHRoundScore||(typeof module!=="undefined"&&module.exports&&require("./round_score.js"));
  const integer=n=>Number.isSafeInteger(n)&&n>=0;
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const label={own:"You",enemy:"Opponent",neutral:"Neither"};
  const windowName={"command":"Command","own-end":"Turn end","opponent-end":"Opponent’s turn end","battle-end":"Battle end"};
  // AoS (2026-12-19): a tie keeps the marker with its previous holder, as in round_game's capture.
  const holder=(a,b,m,game)=>a===b?(game==="aos"?(m?.previous||"neutral"):"neutral"):a>b?"own":"enemy";

  function awardsFor(run,awards,markers){
    const delta={own:0,enemy:0};
    return awards.map(a=>{
      const q=a.input,side=q?.side;
      if(!q||!["own","enemy"].includes(side)||!run.deck||!scoring()?.score)
        return "VP comparison unavailable for this check.";
      const title=windowName[q.window]+" · "+label[side];
      const missing=title+" · VP unresolved. Check the mission conditions.";
      if(a.open||!integer(a.points)||!integer(q.priorRound)||!integer(q.priorTotal)||delta[side]==null){
        delta[side]=null;
        return missing;
      }
      // At the end of round five a turn award can use some of the allowance
      // available to the subsequent battle-end check on this same position.
      const test=scoring().score({...q,game:run.board.game,deck:run.deck,markers,
        priorRound:q.priorRound+delta[side],priorTotal:q.priorTotal+delta[side]});
      if(!test.active||test.open||!integer(test.points)){
        delta[side]=null;
        return missing;
      }
      delta[side]+=test.points-a.points;
      return title+" · "+a.points+" → "+test.points+" VP";
    });
  }

  function mount(host,run,index,id){
    if(!host)return;
    host.replaceChildren();
    const f=run?.frames?.[index];
    const game=run?.board?.game;
    if(!["40k","aos"].includes(game)||!f||index<1||run.benchmark||typeof benchmarkMode==="function"&&benchmarkMode())return;
    const node=(tag,text,cls)=>{
      const el=host.ownerDocument.createElement(tag);
      if(text!=null)el.textContent=text;
      if(cls)el.className=cls;
      return el;
    };
    const details=node("details");
    details.append(node("summary","Which models are in control range?"),
      node("p","Uncheck models outside 3″. Verify bases and coherency at the table. Each position keeps earlier VP and events fixed. The replay stays unchanged."+
        (game==="aos"?" Age of Sigmar: a tie leaves the marker with its previous holder.":""),"src"));
    let shown=false;
    function position(snapshot,command){
      const u=snapshot?.units?.find(x=>x.id===id);
      if(!u||!(u.models>0)||!(u.wounds>0)||u.waiting||u.excluded||!point(u.pos)||!["own","enemy"].includes(u.side))return;
      const awards=(f.awards||[]).filter(a=>((a.input?.window||a.window)==="command")===command);
      if(command&&!awards.length)return;
      for(const m of snapshot.markers||[]){
        if(!point(m.pos)||Math.hypot(u.pos[0]-m.pos[0],u.pos[1]-m.pos[1])>3+1e-8)continue;
        shown=true;
        const title=(command?"Command":"Turn end")+" · "+m.id+" · "+u.name;
        const section=node("div");
        section.setAttribute("role","group");section.setAttribute("aria-label",title);
        section.append(node("b",title));details.append(section);
        if(u.shocked||u.battleShocked){
          section.append(node("p","Battle-shocked. This group contributes no control.","src"));
          continue;
        }
        if(u.ocCut){
          section.append(node("p","A manifestation changes this group’s control score by "+u.ocCut+" here (never below 0); the marker totals include it, so the per-model check is not shown.","src"));
          continue;
        }
        const rows=run.models?.(id,u.wounds,u.layout);
        const key=u.side+"OC";
        if(u.shocked===null||u.battleShocked===null||!Array.isArray(rows)||rows.length!==u.models||!rows.every(r=>integer(r?.oc))||
           !integer(m.ownOC)||!integer(m.enemyOC)||m.owner!==holder(m.ownOC,m.enemyOC,m,game)||
           rows.reduce((sum,r)=>sum+r.oc,0)!==u.oc||m[key]<u.oc){
          section.append(node("p","Check model allocation, eligibility and control before comparing.","src"));
          continue;
        }
        const checkboxes=node("div"),result=node("div");
        checkboxes.style.maxHeight="13rem";checkboxes.style.overflowY="auto";
        result.setAttribute("aria-live","polite");
        const boxes=rows.map((r,i)=>{
          const line=node("label",null,"pip-out"),box=node("input");
          box.type="checkbox";box.checked=true;
          line.append(box,(i+1)+" · "+(r.name||"Model")+" · OC "+r.oc);
          checkboxes.append(line);
          return box;
        });
        function update(){
          const selected=rows.filter((_,i)=>boxes[i].checked);
          const oc=selected.reduce((sum,r)=>sum+r.oc,0);
          const target={...m,[key]:m[key]-u.oc+oc};
          target.owner=holder(target.ownOC,target.enemyOC,m,game);
          const markers=snapshot.markers.map(x=>x===m?target:x);
          result.replaceChildren(node("p",selected.length+" / "+u.models+" in range · group OC "+oc),
            node("b","You "+target.ownOC+" · Opponent "+target.enemyOC+" · Holder "+label[m.owner]+" → "+label[target.owner]));
          if(!awards.length)result.append(node("p","No VP check at this step.","src"));
          for(const line of awardsFor(run,awards,markers))result.append(node("p",line,"src"));
        }
        checkboxes.onchange=update;
        section.append(checkboxes,result);
        update();
      }
    }
    position(f.command,true);
    position(f,false);
    if(shown)host.append(details);
  }
  const api={mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundControl=api;
})(typeof globalThis!=="undefined"?globalThis:this);
