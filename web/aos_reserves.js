/* Age of Sigmar reserve arrivals for the five-round replay (WHAoSReserves).
 * Core rules 24.0 and 24.1 (Wahapedia aos4 core rules page, read 2026-12-19, our summary):
 * a unit set up in any phase other than deployment cannot use MOVE abilities in the movement
 * phase of that turn (it may still charge), and at the start of the fourth battle round units
 * set up in reserve using a DEPLOY ability that are still in reserve are destroyed.
 * Where and when a unit arrives comes only from its own warscroll, or from a faction rule its
 * warscroll names. Four set-up shapes are read; anything else is flagged, never guessed.
 * One point per group, on a 1" grid, as in round_setup.ingress. */
(function(root){
  "use strict";
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const clean=t=>String(t||"").replace(/[“”″]/g,'"').replace(/[‘’]/g,"'").replace(/\s+/g," ");
  const SUBJECT=String.raw`(?:this unit|the target|the targets|that unit|it)`;
  // "Set up this unit [on the battlefield] <where> [and] more than N" from all enemy units"
  const SHAPES=[
    {kind:"edge",re:new RegExp(String.raw`set up ${SUBJECT} (?:on the battlefield )?wholly within (\d+)" of (?:a|the|any) battlefield edge,? and more than (\d+)" from all (?:other )?enemy units`,"i"),
      read:m=>({within:+m[1],away:+m[2]})},
    {kind:"territory",re:new RegExp(String.raw`set up ${SUBJECT} (?:on the battlefield )?wholly within enemy territory,? and more than (\d+)" from all (?:other )?enemy units`,"i"),
      read:m=>({away:+m[1]})},
    {kind:"anywhere",re:new RegExp(String.raw`set up ${SUBJECT} (?:anywhere on the battlefield|on the battlefield anywhere) more than (\d+)" from all (?:other )?enemy units`,"i"),
      read:m=>({away:+m[1]})},
    {kind:"near",re:new RegExp(String.raw`set up ${SUBJECT} (?:on the battlefield )?wholly within (\d+)" of (this unit|a friendly [^,.]+?|the [^,.]+? you picked),? and more than (\d+)" from all (?:other )?enemy units`,"i"),
      read:m=>({within:+m[1],of:m[2],away:+m[3]})}];
  const RESERVE=/set up (?:this unit|the target|the targets?|that unit|the target units|it) in reserve/i;
  const REDEPLOY=/remove (?:this unit|the target|that unit) from the battlefield/i;

  // Faction rules that apply to this army: battle traits, plus the chosen formation or Army of Renown's own rules.
  const applies=(a,formation)=>a.kind==="Battle Traits"||(formation&&(a.group===formation||a.kind===formation));
  // "Pick a friendly STORMCAST ETERNALS unit" / "a friendly non-MONSTER DISCIPLES OF TZEENTCH unit": every named
  // keyword must be on the unit, every non-X must not. A rule naming no keyword ("a friendly unit") fits any unit.
  function picks(text,unit){
    const t=clean(text);
    const m=t.match(/[Pp]ick (?:a|an|up to \d+|any number of) friendly ((?:(?:non-)?[A-Z][A-Z'’-]*|or)(?: (?:(?:non-)?[A-Z][A-Z'’-]*|or))*) ?(units?|that|to)\b/)||
      t.match(/[Pp]ick (?:a|an|up to \d+|any number of) friendly (units?)\b/);
    if(!m)return null;
    if(/^units?$/.test(m[1]))return true;
    const kw=new Set((unit.keywords||[]).map(k=>String(k).toUpperCase()));
    // "DEATHRATTLE or DEADWALKERS unit": any alternative fits. Within one alternative, consecutive words join
    // into keyword phrases ("STORMCAST ETERNALS"); every phrase must be on the unit, every non-X must not.
    return m[1].split(/ or /).some(alt=>{
      let buf=[],ok=true;
      for(const w of alt.trim().split(/\s+/)){
        if(/^non-/.test(w)){if(kw.has(w.slice(4)))ok=false;continue;}
        buf.push(w);
        if(kw.has(buf.join(" ")))buf=[];
      }
      return ok&&!buf.length;
    });
  }
  const locationOf=t=>(clean(t).match(/in reserve ((?:in|as|on|beyond|high|soaring|lying|waiting|stalking|outflanking|tracking|patrolling|hidden|awaiting)\b[^.]{0,40}?)\./i)||[])[1]||null;
  // How a unit goes into reserve: its own warscroll ability, or a battle trait / formation rule that can pick it.
  function reserveSources(unit,factionRules=[],formation=null){
    const out=[];
    for(const a of unit?.abilities||[])if(RESERVE.test(clean(a.text)))out.push({a,source:unit.name,own:true});
    for(const a of factionRules||[])if(applies(a,formation)&&RESERVE.test(clean(a.text))&&/has not been deployed|have not been deployed|deploy/i.test(clean(a.text))&&picks(a.text,unit)===true)
      out.push({a,source:[a.kind,a.group].filter(Boolean).join(" · "),own:false});
    return out.map(({a,source,own})=>{
      const t=clean(a.text);
      return {name:a.name,phase:a.phase||"",source,own,text:t,location:locationOf(t),
        // DEPLOY abilities (core 24.1): "It has now been deployed".
        deploy:/has now been deployed|have now been deployed|not been deployed|instead of the .Deploy/i.test(t),
        keepsPastRound3:/not (?:automatically )?destroyed at the start of the fourth battle round/i.test(t),
        endOfRound3:/by the end of the third battle round are destroyed/i.test(t),
        limit:/cannot set up more friendly units|more friendly [A-Z ]+units on the battlefield than/i.test(t)?"Limit on how many units may wait in reserve: check it at the table.":null};
    });
  }
  function reserveAbility(unit,factionRules,formation){return reserveSources(unit,factionRules,formation)[0]||null;}
  function shapeOf(text){
    const t=clean(text);
    if(REDEPLOY.test(t))return null;
    for(const s of SHAPES){const m=t.match(s.re);if(m)return {kind:s.kind,...s.read(m)};}
    return null;
  }
  // How a unit arrives: a Movement Phase set-up ability on its warscroll or in the army's applicable faction rules
  // that names the reserve's location ("in the Celestial Realm") or is named in quotes by the reserve ability.
  function arrival(unit,factionRules=[],formation=null){
    const sources=reserveSources(unit,factionRules,formation);
    if(!sources.length)return {status:"flagged",reserve:null,reason:"No reserve ability on the warscroll or in the army's battle traits for this unit."};
    let flagged=null;
    for(const into of sources){
      const named=new Set([...into.text.matchAll(/'([^']{3,60})'/g)].map(m=>m[1].toLowerCase()));
      const pool=[...(unit.abilities||[]).map(a=>({a,source:unit.name,mine:true})),
        ...(factionRules||[]).filter(a=>applies(a,formation)||named.has(clean(a.name).toLowerCase())).map(a=>({a,source:[a.kind,a.group].filter(Boolean).join(" · "),mine:false}))];
      for(const {a,source,mine} of pool){
        const t=clean(a.text);
        if(a.name===into.name&&t===into.text)continue;
        const linked=(into.location&&t.includes(into.location))||named.has(clean(a.name).toLowerCase())||(into.own&&mine&&/in reserve/i.test(t));
        if(!linked)continue;
        const shape=shapeOf(t);
        if(!shape)continue;
        if(!/movement/i.test(a.phase||"")){flagged||={status:"flagged",reserve:into,name:a.name,source,
          reason:"Arrival set-up in the "+(a.phase||"unknown")+" phase is not played; the replay sets units up only in the movement phase."};continue;}
        if(shape.kind==="near"){flagged||={status:"flagged",reserve:into,name:a.name,source,
          reason:"Arrival near another unit (“wholly within "+shape.within+"″ of "+shape.of+"”) is not placed by the replay."};continue;}
        return {status:"read",reserve:into,name:a.name,source,phase:a.phase,shape,chargeBonus:arrivalCharge(t),text:t};
      }
    }
    return flagged||{status:"flagged",reserve:sources[0],reason:"No readable arrival set-up (edge, anywhere or enemy territory, more than N″ from enemy units) for "+sources[0].name+"."};
  }
  // "Then, add 1 to charge rolls for this unit for the rest of the turn" on the set-up ability itself, with no condition.
  function arrivalCharge(text){
    const m=clean(text).match(/(?:^|[.:] )(?:Then, )?(?:for the rest of the turn, )?add (\d) to charge rolls for (?:this|that) unit(?: for the rest of the turn)?(?:\.|$)/i);
    return m?+m[1]:0;
  }
  const describeShape=s=>s.kind==="edge"?"wholly within "+s.within+"″ of a battlefield edge, more than "+s.away+"″ from enemy units":
    s.kind==="territory"?"wholly within enemy territory, more than "+s.away+"″ from enemy units":
    "anywhere more than "+s.away+"″ from enemy units";

  // A sampled arrival point. b: replay board (width, height, zones, markers), side "own"|"enemy".
  // deps.bdIn(zone,x,y) for territory. Returns {pos, goal, reason, enemyDistance} or null.
  function place(b,side,shape,liveUnits,paths,deps={}){
    if(!b||!shape||!["own","enemy"].includes(side)||!paths?.valid||!paths?.route||!Array.isArray(liveUnits))return null;
    const inside=deps.bdIn||(typeof bdIn!=="undefined"&&bdIn);
    if(shape.kind==="territory"&&!inside)return null;
    const opposing=b.zones[side==="own"?"enemy":"own"];
    const active=liveUnits.filter(u=>u.pos&&u.models!==0);
    const friends=active.filter(u=>u.side===side),foes=active.filter(u=>u.side!==side);
    const candidates=[];
    for(let x=1;x<b.width;x++)for(let y=1;y<b.height;y++){
      const pos=[x,y],edgeDistance=Math.min(x,y,b.width-x,b.height-y);
      if(shape.kind==="edge"&&edgeDistance>shape.within)continue;
      if(shape.kind==="territory"&&!inside(opposing,x,y))continue;
      if(!paths.valid(pos)||friends.some(u=>distance(u.pos,pos)<2))continue;
      let enemyDistance=Infinity;
      for(const u of foes)enemyDistance=Math.min(enemyDistance,distance(u.pos,pos));
      if(enemyDistance<=shape.away+1e-8)continue;
      // set-up bans from the other army's manifestations (deps.bans: [{pos, range}])
      if((deps.bans||[]).some(b=>distance(b.pos,pos)<=b.range+1e-8))continue;
      candidates.push({pos,edgeDistance,enemyDistance});
    }
    if(!candidates.length)return null;
    // Aim at a marker the side does not hold (enemy first, then contested/unknown, then open), shortest route.
    const rank=m=>m.owner===side?3:m.owner==="neutral"?2:m.owner==="unknown"?1:0;
    let pick=null;
    for(const m of b.markers.slice().sort((p,q)=>rank(p)-rank(q))){
      if(pick&&rank(m)>rank(pick.m))break;
      if(!paths.valid(m.pos))continue;
      for(const {c,d} of candidates.map(c=>({c,d:distance(c.pos,m.pos)})).sort((p,q)=>p.d-q.d||p.c.pos[0]-q.c.pos[0]||p.c.pos[1]-q.c.pos[1])){
        if(pick&&d>=pick.length)break;
        const route=paths.route(c.pos,m.pos);
        if(route&&(!pick||route.distance<pick.length))pick={...c,m,length:route.distance};
      }
    }
    if(!pick)return null;
    return {pos:pick.pos,goal:pick.m.id,enemyDistance:Number.isFinite(pick.enemyDistance)?pick.enemyDistance:null,
      reason:describeShape(shape)+". Next route to "+pick.m.id+" · "+pick.length.toFixed(1)+"″. Check the whole unit’s placement at the table."};
  }
  const CORE="AoS core rules 24.0–24.1 (our summary): a unit set up outside deployment cannot use MOVE abilities in that movement phase but may charge; units set up in reserve by a DEPLOY ability and still in reserve at the start of battle round four are destroyed.";
  const api={arrival,arrivalCharge,reserveAbility,reserveSources,picks,shapeOf,place,describeShape,CORE};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHAoSReserves=api;
})(typeof globalThis!=="undefined"?globalThis:this);
