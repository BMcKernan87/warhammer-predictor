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
  const isMeleeWeapon=p=>/melee/i.test(p.type||""), raw2=p=>String(p.name||"This weapon");
  function volley({weapons, profiles, maxModels, loadout, overrides={}, mode=null, allowZero=false}){
    if(!Array.isArray(weapons)||!weapons.length)return {error:"No weapons specified"};
    if(!Number.isInteger(maxModels)||maxModels<1)return {error:"Unresolved attacker model count"};
    const seen=new Set(), groups=new Set(), resolved=[];
    let melee=null;
    for(const w of weapons){
      const name=norm(w?.name);
      let matches=(profiles||[]).filter(p=>name&&norm(p.name)===name);
      // some weapons print a ranged and a melee profile under one name (Staff of light, Guardian Spear)
      if(matches.length>1&&new Set(matches.map(isMeleeWeapon)).size===matches.length){
        if(mode!=="shoot"&&mode!=="fight")return {error:raw2(matches[0])+" has a ranged and a melee profile under the same name. Choose shooting or fighting.",needsMode:true};
        matches=matches.filter(p=>isMeleeWeapon(p)===(mode==="fight"));
      }
      if(matches.length!==1)return {error:"Missing or ambiguous exact weapon profile: "+String(w?.name||"(empty)")};
      const raw=matches[0], key=weaponKey(raw.name), isMelee=isMeleeWeapon(raw);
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
  // An attached unit is one unit: any member's engagement counts for all of them, on both sides.
  function attachedGroup(state,u){
    const root=u.attachedTo&&living(state.units[u.attachedTo])?state.units[u.attachedTo]:u;
    return [root,...(root.leaders||[]).map(id=>state.units[id]).filter(x=>living(x)&&x.attachedTo===root.id&&x!==root)];
  }
  const engagedWith=(state,u,target)=>{
    const foes=new Set(attachedGroup(state,target).map(x=>x.id));
    return attachedGroup(state,u).some(x=>(x.engaged||[]).some(id=>foes.has(id)));
  };
  /* An attached 40K unit as one target (05.03, 19.02): bodyguard first, then the CHARACTER models, in their present
   * state. members: [{unit, models, starting, first, bodyguard}] for the living entries (unit abilities include any
   * enhancement text; first = wounds left on the unit's front model). named: index of the member the attack is aimed at.
   * Fails closed where Army breakdown does: unknown composition, or a leader's own hit/wound/AP modifier. */
  const DEF_KEYS=["hitRanged","hitMelee","wound","woundIfStronger","apWorseRanged","apWorseMelee","stealth"];
  function groupTarget(C,members,named=0){
    const body=members.find(m=>m.bodyguard), chars=members.filter(m=>!m.bodyguard);
    if(!body||!chars.length)return {error:"Not an attached unit"};
    const leaders=chars.map(m=>m.unit);
    const parse=m=>{
      const t=C.parseTarget(m.unit,"40k",{models:m.models,startingModels:m.starting||m.models,leaders});
      if(t.compositionIssue)throw new Error(m.unit.name+": "+t.compositionIssue);
      return t;
    };
    let bg,ch;
    const aimed=members[named], order=[...chars].sort((a,b)=>(b===aimed)-(a===aimed));
    try{bg=parse(body);ch=order.map(parse);}catch(e){return {error:e.message};}
    if(ch.some(c=>DEF_KEYS.some(k=>(c.def||{})[k]&&!(bg.def||{})[k])))
      return {error:"A leader here has its own hit, wound or AP modifier that the bodyguard does not. Whether it covers attacks on the attached unit is not verified."};
    const target=C.attachedTarget(bg,ch);
    // wounds already lost sit on each unit's front model
    const front=(label,first)=>{const i=target.perModel.findIndex(p=>p.group.startsWith(label));
      if(i>=0&&Number.isInteger(first)&&first>0&&first<target.perModel[i].W){target.perModel[i]={...target.perModel[i],W:first};return true;}return false;};
    const firstWounded=front("B:",body.first);
    order.forEach((m,i)=>front("L"+i+":",m.first));
    target.modelWounds=target.perModel.map(p=>p.W);
    const nonCharacter=target.perModel.filter(p=>!p.character).length;
    return {target,opts:firstWounded?{firstWounded:true}:{},nonCharacter,aimedCharacter:!!aimed&&!aimed.bodyguard,aimed,body,order};
  }
  // Chance that the member the attack is aimed at is destroyed. Without Precision a CHARACTER falls only after everything else.
  function namedDestroyed(G,r){
    if(!G.aimedCharacter)return r.precision?r.precision.pBodyguardDestroyed:r.pAtLeastModels(G.nonCharacter);
    if(!r.precision)return r.pDestroy;
    return G.aimed.models===1?r.precision.pFirstCharacterDestroyed:null;
  }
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
      if(type==="fight"&&!engagedWith(state,u,target))return {error:"No tracked engagement with target; fight eligibility unverified"};
    }
    const key=u.id+":"+(movement?"movement":type);
    if(used?.has(key))return {error:"Repeated activation; split targets or exceptional extra activations are not modeled"};
    return {key,target:target?.id||null};
  }
  // Base 40K phase sequence. The caller advances only after an accepted action.
  const phases={move:1,advance:1,fall_back:1,deep_strike:1,reserve_arrival:1,shoot:2,charge:3,fight:4};
  const phaseNames={Movement:1,Shooting:2,Charge:3,Fight:4};
  function phaseCheck(mv,round,last=0){
    const rank=phases[mv?.type];
    if(!rank||phaseNames[mv.phase]!==rank)return {error:"Action type does not match its declared phase"};
    if(rank<last)return {error:"Action would move backwards in the turn sequence"};
    if(["deep_strike","reserve_arrival"].includes(mv.type)&&(round<2||round>3))return {error:"Ordinary initial reserves arrive in rounds 2–3; special timing is not adjudicated"};
    return {rank};
  }
  function prediction(judgement,conditional){return {p:Number.isFinite(judgement)&&judgement>=0&&judgement<=1?judgement:null,src:"judgement",
    conditional:Number.isFinite(conditional)&&conditional>=0&&conditional<=1?conditional:null};}
  const api={rosterEntry,volley,attachedGroup,groupTarget,namedDestroyed,action,phaseCheck,prediction};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHEngagement=api;
})(typeof globalThis!=="undefined"?globalThis:this);
