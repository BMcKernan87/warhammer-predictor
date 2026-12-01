/* Fail-closed structural checks for attack inputs and the zone walkthrough.
 * These checks reject known contradictions, not certify full tabletop legality.
 * Geometry, ability eligibility, defender allocation and scoring are separate work.
 */
(function(root){
  "use strict";
  const norm=s=>String(s||"").toLowerCase().replace(/[’`]/g,"'").replace(/[^a-z0-9' ]+/g," ").replace(/\s+/g," ").trim();
  function rosterEntry(matches,side,identifier){
    if(!["A","B"].includes(side))return {error:"Invalid army side"};
    const found=matches[side.toLowerCase()]?.found||[];
    const ref=String(identifier||"").match(/^([AB]):U([1-9]\d*)$/i);
    if(ref){
      const e=ref[1].toUpperCase()===side?found[+ref[2]-1]:null;
      return e?{entry:e}:{error:"Roster reference not found on this side"};
    }
    const key=norm(identifier);
    if(!key)return {error:"Missing unit name or roster reference"};
    const entries=found.filter(e=>norm(e.unit?.name)===key);
    return entries.length===1?{entry:entries[0]}:{error:entries.length?"Ambiguous unit: use its A:U# or B:U# roster reference":"Unit absent from the matched roster"};
  }
  function weaponKey(name){return norm(String(name||"").split(/\s+[–—-]\s+|:\s+/)[0]);}
  function volley({weapons, profiles, maxModels, loadout, overrides={}, mode=null, allowZero=false}){
    if(!Array.isArray(weapons)||!weapons.length)return {error:"No weapons specified"};
    if(!Number.isInteger(maxModels)||maxModels<1)return {error:"Unresolved attacker model count"};
    const seen=new Set(), groups=new Set(), resolved=[];
    let melee=null;
    for(const w of weapons){
      const name=norm(w?.name);
      const matches=(profiles||[]).filter(p=>name&&norm(p.name)===name);
      if(matches.length!==1)return {error:"Missing or ambiguous exact weapon profile: "+String(w?.name||"(empty)")};
      const raw=matches[0], key=weaponKey(raw.name), isMelee=/melee/i.test(raw.type||"");
      if(seen.has(name)||groups.has(key))return {error:"Duplicate weapon or alternative profile: "+raw.name};
      seen.add(name);groups.add(key);
      if(mode==="shoot"&&isMelee||mode==="fight"&&!isMelee)return {error:"Weapon type does not match activation: "+raw.name};
      if(melee!==null&&melee!==isMelee)return {error:"Cannot combine shooting and melee in one activation"};
      melee=isMelee;
      const count=overrides["m:"+raw.name]??w.models;
      if(!Number.isInteger(count)||count<(allowZero?0:1)||count>maxModels)return {error:"Invalid number of models using "+raw.name};
      const cap=loadout?.get(raw.name);
      if(count>0&&(!Number.isFinite(cap)||count>cap))return {error:"Weapon count exceeds resolved/assumed loadout: "+raw.name};
      if(count>0)resolved.push({raw,firers:count,base:w.models,max:Math.min(maxModels,cap)});
    }
    return resolved.length?{profiles:resolved}:{error:"No active weapon profiles"};
  }
  const living=u=>u&&u.status!=="destroyed"&&u.wl>0;
  const onTable=u=>living(u)&&u.status==="table"&&u.pos&&u.pos!=="not deployed";
  function action(state,mv,activeSide,used){
    const u=state.units?.[mv?.unit], type=mv?.type;
    if(!living(u))return {error:"Actor missing or destroyed"};
    if(!["A","B"].includes(activeSide))return {error:"No active player"};
    if(!["move","advance","fall_back","deep_strike","reserve_arrival","shoot","charge","fight"].includes(type))
      return {error:"Action is not adjudicated by this walkthrough: "+String(type)};
    if(u.side!==activeSide&&type!=="fight")return {error:"Opposing player cannot perform this action in the active turn"};
    const arrival=["deep_strike","reserve_arrival"].includes(type), movement=["move","advance","fall_back","deep_strike","reserve_arrival"].includes(type);
    if(arrival?u.status!=="reserves":!onTable(u))return {error:"Actor not available on the battlefield for this action"};
    if(movement){
      if(u.attachedTo&&living(state.units[u.attachedTo]))return {error:"Attached leader moves with its bodyguard"};
      if(typeof mv.to!=="string"||!mv.to.trim())return {error:"Movement destination missing"};
    }
    let target=null;
    if(["shoot","charge","fight"].includes(type)){
      target=state.units[mv.target];
      if(!target)return {error:"Target absent from the roster"};
      if(target.side===u.side)return {error:"Cannot target a friendly unit"};
      if(!onTable(target)&&type!=="charge"&&target.status==="destroyed"&&mv.fallback_target){
        const f=state.units[mv.fallback_target];
        if(f&&f.side!==u.side&&onTable(f))target=f;
      }
      if(!onTable(target))return {error:"Target not available on the battlefield"};
      if(type==="fight"&&!(u.engaged||[]).includes(target.id))return {error:"No tracked engagement with target; fight eligibility unverified"};
    }
    const key=u.id+":"+(movement?"movement":type);
    if(used?.has(key))return {error:"Repeated activation; split targets or exceptional extra activations are not modeled"};
    return {key,target:target?.id||null};
  }
  function prediction(judgement,conditional){return {p:Number.isFinite(judgement)&&judgement>=0&&judgement<=1?judgement:null,src:"judgement",
    conditional:Number.isFinite(conditional)&&conditional>=0&&conditional<=1?conditional:null};}
  const api={rosterEntry,volley,action,prediction};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHEngagement=api;
})(typeof globalThis!=="undefined"?globalThis:this);
