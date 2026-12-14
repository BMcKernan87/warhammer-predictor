/* 40K Command phase. Resolve 08.03 before the army rule and scoring.
 * The caller supplies dice, checks CP and measures any beam in play.
 * Starting strength stays with the original attached unit (01.02.01). */
(function(root){
  "use strict";
  const exchange=()=>root.WHBattleExchange||(typeof module!=="undefined"&&module.exports&&require("./battle_exchange.js"));
  const name=x=>typeof x==="string"?x.trim().replace(/\s+/g," ").toLowerCase():"";
  const die=(x,n)=>Number.isInteger(x)&&x>=1&&x<=n;
  function survivors(g,wounds){
    if(g?.game!=="40k"||!Array.isArray(g.members)||!g.members.length)return null;
    const E=exchange(),left=E?.alive(g,wounds);
    if(!left)return null;
    // Validate even lost slots. Recovery can bring one of them back.
    if(g.allocation.some(s=>!Number.isSafeInteger(s.index)||!g.members[s.index]?.unit))return null;
    const slots=g.allocation.slice(g.models-left.models);
    return {slots,max:E.health(g)};
  }
  function best(slots){
    if(!slots?.length)return null;
    const values=slots.map(({ld})=>{
      if(typeof ld==="number")return ld;
      return typeof ld==="string"&&/^\d+\+?$/.test(ld.trim())?parseInt(ld,10):null;
    });
    return values.every(v=>Number.isInteger(v)&&v>=2&&v<=12)?Math.min(...values):null;
  }
  function leadership(group,wounds){
    return best(survivors(group,wounds)?.slots);
  }
  function shock({group,wounds,shocked=false,dice,bravery=false}={}){
    const state=survivors(group,wounds);
    const ld=best(state?.slots);
    const result=(required,shocked,passed,reason)=>({required,ld,shocked,passed,reason});
    if(!state)return result(false,null,null,"Check the 40K group and remaining wounds.");
    if(!state.slots.length)return result(false,false,null,"Group destroyed.");
    const reduced=group.models===1?wounds*2<=state.max:state.slots.length*2<=group.models;
    if(!reduced&&shocked!==true)return shocked===false?
      result(false,false,null,"Above half strength and steady."):
      result(false,null,null,"Previous Battle-shock unresolved.");
    const cause=shocked===true?"Already Battle-shocked":"At or below half strength";
    // Insane Bravery is declared before rolling. It cannot clear a previous failure.
    if(bravery===true&&shocked===false)
      return result(true,false,true,cause+" · Insane Bravery automatically passes this test.");
    if(ld===null)return result(true,null,null,cause+" · check Leadership on every surviving model.");
    if(!Array.isArray(dice)||dice.length!==2||!die(dice[0],6)||!die(dice[1],6))
      return result(true,null,null,cause+" · supply two D6 results.");
    const total=dice[0]+dice[1],passed=total>=ld;
    const outcome=passed?(shocked===true?"Recovered from Battle-shock.":"Passed."):"Battle-shocked. No control.";
    return result(true,!passed,passed,cause+" · "+dice.join(" + ")+" = "+total+" against Ld "+ld+"+. "+outcome);
  }
  function home(g){
    return g?.game==="40k"&&Array.isArray(g.members)&&g.members.length>0&&g.members.every(m=>
      m?.unit&&!m.ally&&(!m.unit.faction||name(m.unit.faction)==="necrons"));
  }
  function has(entry,rule){
    return Array.isArray(entry.unit.abilities)&&entry.unit.abilities.some(a=>rule.test(name(a?.name??a)));
  }
  function reanimator(group){
    if(!home(group)||group.members.length!==1)return false;
    const entry=group.members[0];
    return name(entry.unit.name)==="canoptek reanimator"&&
      has(entry,/^nanoscarab reanimation beam(?: \(aura\))?$/);
  }
  function recovery({group,wounds,faction,roll,bonus=0,assume=false}={}){
    const unchanged=(eligible,reason)=>({eligible,wounds,restored:0,reason});
    if(name(faction)!=="necrons"||!home(group))return unchanged(false,"Requires a friendly Necrons group.");
    const state=survivors(group,wounds);
    if(!state)return unchanged(null,"Check remaining wounds and model allocation.");
    if(!state.slots.length)return unchanged(false,"A destroyed group cannot reanimate this way.");
    const confirmed=state.slots.some(s=>has(group.members[s.index],/^reanimation protocols$/));
    if(!confirmed&&assume!==true)return unchanged(null,"Reanimation Protocols unconfirmed on the surviving models.");
    const source=confirmed?"Reanimation Protocols":"Assumed Reanimation Protocols for practice";
    if(wounds===state.max)return unchanged(true,source+" · already at full strength.");
    if(!die(roll,3)||!(bonus===0||die(bonus,3)))return unchanged(null,"Check the D3 roll and optional beam D3.");
    // 19.01, 19.04, 02.02.04. Surviving leaders can return bodyguards.
    // Heal the injured model first, then reverse the casualty order, stopping
    // before a dead CHARACTER. One wound total cannot skip that casualty.
    const lost=group.models-state.slots.length;
    const dead=group.defence.target.perModel?.slice(0,lost)||[];
    const blocked=dead.map(p=>p.character).lastIndexOf(true);
    const cap=blocked<0?state.max:group.allocation.slice(blocked+1).reduce((n,s)=>n+s.wounds,0);
    const restored=Math.min(cap-wounds,roll+bonus),next=wounds+restored;
    let note="";
    if(blocked>=0&&restored<roll+bonus){
      note=" Unit healing cannot revive a Character.";
      if(dead.some(p=>!p.character))note+=" Check returning earlier non-Character casualties manually.";
    }
    const returned=exchange().alive(group,next).models-state.slots.length;
    const reason=source+" · D3 rolled "+roll+(bonus?" + beam "+bonus:"")+". Restored "+restored+
      (restored===1?" wound":" wounds")+(returned?", returning "+returned+(returned===1?" model":" models"):"")+"."+note;
    return {eligible:true,wounds:next,restored,reason};
  }
  // Exact odds before rolling: every D3 (and beam D3) outcome, each equally likely.
  // Returns null when recovery can't be resolved for this group.
  function recoveryOdds({group,wounds,faction,beam=false,assume=false}={}){
    const E=exchange(),start=E?.alive(group,wounds);
    if(!start)return null;
    const outcomes=[];
    for(const roll of [1,2,3])for(const bonus of beam?[1,2,3]:[0]){
      const r=recovery({group,wounds,faction,roll,bonus,assume});
      if(r.eligible!==true)return null;
      const a=E.alive(group,r.wounds);
      if(!a)return null;
      outcomes.push({wounds:r.wounds,models:a.models,oc:a.oc});
    }
    const p=test=>outcomes.filter(test).length/outcomes.length;
    return {start,outcomes,
      returnChance:p(o=>o.models>start.models),
      ocAtLeast:n=>outcomes.some(o=>o.oc===null)?null:p(o=>o.oc>=n)};
  }
  const api={leadership,shock,recovery,reanimator,recoveryOdds};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundCommand=api;
})(typeof globalThis!=="undefined"?globalThis:this);
