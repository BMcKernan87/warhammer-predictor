/* 40K Heroic Intervention at the end of the opponent's Charge phase.
 * The caller handles phase timing, once-per-phase use, CP and dice.
 * Choose the intended target before the roll to avoid hindsight. */
(function(root){
  "use strict";
  const tactics=()=>root.WHTactics||(typeof module!=="undefined"&&module.exports&&require("./tactics.js"));
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const on=u=>u.models>0&&u.pos&&!u.excluded&&!u.waiting;
  const byId=(a,b)=>a.localeCompare(b,"en",{numeric:true});

  // Attached groups lose a member's keywords with its last allocated model.
  function keywords(group,models){
    if(group?.game!=="40k"||!group.allocation||group.allocation.length!==group.models||models>group.models)return null;
    const survivors=new Set(group.allocation.slice(group.models-models).map(s=>s.index));
    const result=new Set();
    for(const index of survivors){
      const list=group.members?.[index]?.unit?.keywords;
      if(!Array.isArray(list)||!list.length||list.some(k=>typeof k!=="string"||!k.trim()))return null;
      for(const k of list)result.add(k.trim().toUpperCase());
    }
    return result;
  }

  function choose({mode,cp,side,units,pieces,graph,travel,markers=[]}){
    if(!["own","enemy"].includes(side)||!["leap","fray"].includes(mode)||!Number.isInteger(cp)||cp<1)return null;
    const foes=units.filter(v=>on(v)&&v.side!==side),choices=[],rules=tactics();
    for(const u of units){
      // As with normal charges, use melee groups. A voluntary marker
      // keeper can react, but the player's explicit hold order takes priority.
      if(u.side!==side||!on(u)||!u.melee||u.orderedHold||u.shocked!==false||u.rapid!==false)continue;
      const kw=keywords(pieces.get(u.id),u.models);
      if(!kw||kw.has("AIRCRAFT")||kw.has("FORTIFICATION"))continue;
      if(foes.some(v=>distance(u.pos,v.pos)<=2+1e-7&&graph.visible(u.pos,v.pos)))continue;
      for(const v of foes){
        const gap=distance(u.pos,v.pos);
        if(gap>12||(mode==="leap"&&!v.charged))continue;
        const path=graph.route(u.pos,v.pos);
        if(!path)continue;
        const length=Math.max(0,path.distance-2);
        const route=travel(path,length,foes.filter(x=>x!==v),2);
        const end=route.points.at(-1);
        const legal=rules.heroic({mode,cp,phase:"opponent-charge-end",reactingPlayer:true,alreadyUsed:false,
          unengaged:true,onTable:true,battleShocked:u.shocked,rapidDisembarked:u.rapid,
          vehicle:kw.has("VEHICLE"),characterOrWalker:kw.has("CHARACTER")||kw.has("WALKER"),
          distance:gap,targetCharged:v.charged,
          pathLegal:!route.blocker&&distance(end,v.pos)<=2+1e-7&&graph.visible(end,v.pos)});
        const required=Math.ceil(Math.max(gap,length)-1e-8);
        if(legal.status!=="eligible"||required>legal.cap)continue;
        const marker=markers.find(m=>m.owner===side&&distance(v.pos,m.pos)<=3+1e-8);
        const reason=marker?"Defend marker "+marker.id+".":"Lowest required charge roll.";
        choices.push({marker,plan:{id:u.id,target:v.id,cost:legal.cost,required,route,reason}});
      }
    }
    choices.sort((a,b)=>Number(!!b.marker)-Number(!!a.marker)||a.plan.required-b.plan.required||
      a.plan.route.distance-b.plan.route.distance||byId(a.plan.id,b.plan.id)||byId(a.plan.target,b.plan.target));
    return choices[0]?.plan||null;
  }
  const api={choose};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundResponse=api;
})(typeof globalThis!=="undefined"?globalThis:this);
