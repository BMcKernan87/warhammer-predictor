/* One 40K carrier and one whole passenger group. Count the tags on each
 * member rather than applying the group's combined keywords to every model.
 * Space and keyword checks do not establish model placement or timing. */
(function(root){
  "use strict";
  const key=s=>typeof s==="string"?s.toLowerCase().replace(/\s+/g," ").trim():"";
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  const tags=u=>new Set([...(Array.isArray(u?.keywords)?u.keywords:[]),
    ...(Array.isArray(u?.faction_keywords)?u.faction_keywords:[])].map(key).filter(Boolean));
  // Dated summaries of https://wahapedia.ru/wh40k11ed/factions/orks/Trukk
  // and https://wahapedia.ru/wh40k11ed/factions/orks/Battlewagon.
  const reference={
    trukk:{capacity:12,spaces:{"mega armour":2,"jump pack":0,"ghazghkull thraka":0}},
    battlewagon:{capacity:22,spaces:{"mega armour":2,"jump pack":2,"ghazghkull thraka":4}}
  };
  // Consume every sentence. An equipment option or unknown exception in a
  // loaded rule must never be discarded in favour of the dated summary.
  function parse(text){
    const sentences=key(text).replace(/\s*\.$/,"").split(/\s*\.\s*/);
    const first=sentences.shift().match(/^this model has a transport capacity of ([1-9]\d?) orks infantry models$/);
    if(!first)return null;
    const spaces={};
    for(const line of sentences){
      const m=line.match(/^it cannot transport (.+?) models$/)||
        line.match(/^each (.+?) model takes up the space of ([2-9]) models$/);
      if(!m)return null;
      for(const tag of m[1].split(/\s*\/\s*| or /)){
        if(!Object.hasOwn(reference.trukk.spaces,tag)||Object.hasOwn(spaces,tag))return null;
        spaces[tag]=m[2]?Number(m[2]):0;
      }
    }
    return {capacity:Number(first[1]),spaces};
  }
  function capacity(carrier,passenger,{faction}={}){
    let source="Unverified",limit=null;
    const result=(status,reason,used=null)=>({status,reason,used,capacity:limit,source});
    const unknown=reason=>result("unknown",reason),blocked=reason=>result("blocked",reason);
    if(carrier?.game!=="40k"||passenger?.game!=="40k"||key(faction)!=="orks")
      return unknown("This check covers 40K Orks only.");
    if(carrier===passenger||carrier.id&&carrier.id===passenger.id)return blocked("Choose a separate passenger group.");
    if(!carrier.side||carrier.side!==passenger.side)return blocked("Choose both groups from the same side.");
    if(carrier.members?.length!==1||!Array.isArray(passenger.members)||!passenger.members.length)
      return unknown("Choose a single carrier and one complete group.");
    const row=carrier.members[0],card=row?.unit,carrierTags=tags(card);
    if(!card||row.models!==1||carrier.models!==1||!carrierTags.has("transport")||!carrierTags.has("orks"))
      return unknown("Confirm one model with the Orks and Transport keywords.");
    if([row,...passenger.members].some(e=>e?.ally||e?.unit?.faction&&key(e.unit.faction)!=="orks"))
      return unknown("Check allied model permissions separately.");
    const name=key(card.name);
    if(!name||carrier.unit?.name&&key(carrier.unit.name)!==name)
      return unknown("Check which transport card applies.");
    const texts=[card.transport,carrier.unit?.transport].filter(t=>t!=null&&t!=="");
    let rule;
    if(texts.length){
      source="Loaded transport card";
      if(texts.some(t=>key(t)!==key(texts[0]))||!(rule=parse(texts[0])))
        return unknown("Check the full loaded transport rule, including equipment and exceptions.");
    }else{
      if(!Object.hasOwn(reference,name))return unknown("A loaded transport rule is required for this carrier.");
      source=card.name+" · Orks 11th edition reference · 2026-12-12";
      rule=reference[name];
    }
    limit=rule.capacity;
    let used=0,models=0;
    const costs=[];
    for(const entry of passenger.members){
      const unit=entry?.unit,n=entry?.models,kw=tags(unit),unitName=key(unit?.name);
      if(!positive(n)||!unitName||!kw.has("orks"))return unknown("Confirm each member’s model count and Orks keyword.");
      if(!kw.has("infantry")){
        if(["mounted","vehicle","monster"].some(x=>kw.has(x)))return blocked(unit.name+" does not meet the Infantry restriction.");
        return unknown("Check the Infantry keyword on "+unit.name+".");
      }
      if(kw.has("transport")||kw.has("vehicle")||kw.has("monster")||kw.has("mounted"))
        return unknown("Check mixed model keywords on "+unit.name+".");
      const ghaz=unitName==="ghazghkull thraka"||kw.has("ghazghkull thraka");
      if(ghaz)kw.add("ghazghkull thraka");
      const special=Object.keys(reference.trukk.spaces).filter(tag=>kw.has(tag));
      if(special.some(tag=>rule.spaces[tag]===0))return blocked(unit.name+" is excluded from this carrier.");
      if(special.length>1||special.some(tag=>!Object.hasOwn(rule.spaces,tag))||
         /gretchin|makari/.test(unitName)||kw.has("grots")||ghaz&&(n!==1||unit.models?.length>1)||
         /ghazghkull/.test(unitName)&&!ghaz||
         /nazdreg|meganobz|mega armour/.test(unitName)&&!kw.has("mega armour")||
         /stormboyz|jump pack/.test(unitName)&&!kw.has("jump pack"))
        return unknown("Verify special passenger costs for "+unit.name+".");
      const rate=rule.spaces[special[0]]??1;
      models+=n;used+=n*rate;
      costs.push(unit.name+" "+n+"×"+rate);
    }
    if(!positive(used)||models!==passenger.models)return unknown("Recheck the complete attached group size.");
    const summary=costs.join(" + ")+" · "+used+"/"+limit+" spaces.";
    return used>limit?result("blocked",summary+" Over capacity by "+(used-limit)+".",used):
      result("eligible",summary+" Check placement and timing.",used);
  }

  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  // Sample the carrier-to-goal route, then radial alternatives if screened.
  // This is a conservative point placement, not proof that all bases fit.
  function exitPoint({carrier,goal,units,paths,radius=3}={}){
    if(!carrier?.side||!positive(carrier.models)||!Array.isArray(units)||
      !Number.isFinite(radius)||radius<=0||radius>3||!paths?.valid?.(carrier.pos)||!paths.valid(goal))return null;
    const start=carrier.pos,forward=paths.route(start,goal);
    if(!forward)return null;
    const nearby=units.filter(u=>u?.pos&&u.models>0&&u.id!==carrier.id&&distance(start,u.pos)<=radius+2);
    const acceptable=p=>paths.valid(p)&&distance(start,p)>1e-7&&distance(start,p)<=radius+1e-8&&
      nearby.every(u=>distance(u.pos,p)>(u.side===carrier.side?1e-7:2+1e-8));
    let remaining=Math.min(radius,forward.distance);
    for(let i=1;i<forward.points.length&&remaining>0;i++){
      const a=forward.points[i-1],b=forward.points[i],d=distance(a,b);
      if(d>=remaining){
        const p=a.map((x,k)=>x+remaining*(b[k]-x)/d);
        if(acceptable(p))return p;
        break;
      }
      remaining-=d;
    }
    let best=null,shortest=Infinity;
    const angle=Math.atan2(goal[1]-start[1],goal[0]-start[0]);
    for(let j=0;j<48;j++){
      const theta=angle+j*Math.PI/24;
      for(let i=6;i>=1;i--){
        const d=radius*i/6,p=[start[0]+d*Math.cos(theta),start[1]+d*Math.sin(theta)];
        if(!acceptable(p)||distance(p,goal)>=shortest)continue;
        const path=paths.route(start,p);
        if(!path||path.distance>radius+1e-8)continue;
        const onward=paths.route(p,goal);
        if(onward&&onward.distance<shortest){best=p;shortest=onward.distance;}
      }
    }
    return best;
  }
  // December update to 18.05. Try a point within 3″. Leave exceptional
  // placement to the player when no unengaged point can be confirmed.
  function emergencyPoint({carrier,units,paths}){
    const start=carrier.pos;
    for(let i=1;i<=12;i++)for(let j=0;j<48;j++){
      const theta=j*Math.PI/24,p=[start[0]+i/4*Math.cos(theta),start[1]+i/4*Math.sin(theta)];
      if(!paths.valid(p)||units.some(u=>distance(u.pos,p)<1e-7))continue;
      if(!units.some(u=>u.side!==carrier.side&&distance(u.pos,p)<=2+1e-8))return p;
    }
    return null;
  }
  const api={capacity,exitPoint,emergencyPoint};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundTransport=api;
})(typeof globalThis!=="undefined"?globalThis:this);
