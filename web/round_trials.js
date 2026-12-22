/* A small paired exercise. Both plans get the same seeds and initiative.
 * Keep the complete local replays so the player can inspect any exception. */
(function(root){
  "use strict";
  function schedule(seed,first){
    if(!Number.isInteger(seed)||seed<0||seed>999999999||!["own","enemy"].includes(first))
      throw Error("Choose who goes first and enter a seed from 0 to 999999999.");
    return [0,1,2].flatMap(i=>[first,first==="own"?"enemy":"own"].map(k=>({seed:(seed+i)%1000000000,first:k})));
  }
  const identity=u=>JSON.stringify(u.key);
  const units=run=>run.frames[0].units;
  const events=run=>run.frames.flatMap(f=>f.events);
  const ids=run=>new Map(units(run).map(x=>[x.id,x.side]));
  function differences(pair){
    const [left,right]=pair.map(r=>new Map(units(r).map(u=>[identity(u),u])));
    const changed=[],moved=[],added=[],removed=[];
    for(const [key,u] of left){
      const v=right.get(key);
      if(!v){removed.push(u.name);continue;}
      if(u.models!==v.models||u.points!==v.points)changed.push(u.name);
      if(u.pos&&v.pos&&(u.pos[0]!==v.pos[0]||u.pos[1]!==v.pos[1]||u.goal!==v.goal))
        moved.push(u.id+" "+u.name);
    }
    for(const [key,v] of right)if(!left.has(key))added.push(v.name);
    return {changed,moved,added,removed};
  }
  function groups(pair){
    const map=new Map();
    for(const [i,r] of pair.entries())for(const u of units(r)){
      const k=identity(u);
      if(!map.has(k))map.set(k,{key:k,name:u.name,side:u.side,rows:[null,null]});
      map.get(k).rows[i]=u;
    }
    return [...map.values()];
  }
  function initialGroup(pair,focus,key){
    const roster=groups(pair);
    const chosen=roster.find(g=>g.rows[0]?.id===focus);
    if(chosen)return chosen;
    const team=ids(pair[1]);
    const firstUse=events(pair[1]).find(e=>team.get(e.id)==="own"&&(key==="bravery"?e.bravery:key==="strats"?!!e.stratagem:
      ["leap","fray"].includes(key)&&e.kind==="reaction"));
    const actor=firstUse&&roster.find(g=>g.rows[1]?.id===firstUse.id);
    return actor||roster.find(g=>g.side==="own"&&g.rows.every(Boolean)&&
      (g.rows[0].models!==g.rows[1].models||g.rows[0].points!==g.rows[1].points))||
      roster.find(g=>g.side==="own"&&g.rows.every(u=>u&&!u.excluded))||roster[0];
  }
  // Only observed positions at turn ends count. The control check keeps
  // every other group's contribution fixed, including AoS retention on ties.
  function activity(run,key){
    const u=units(run).find(x=>identity(x)===key);
    if(!u||u.excluded)return null;
    const high=run.frames[6],atEnd=high.units.find(v=>u.id===v.id);
    const record={held:false,pivotal:false,melee:false,ranged:false,emergency:false,
      alive:atEnd.excluded?null:atEnd.models>0};
    let unknown=false;
    for(const f of run.frames.slice(1,7)){
      const v=f.units.find(x=>x.id===u.id);
      for(const e of f.events)if(e.id===u.id){
        if(["melee","ranged","emergency"].includes(e.kind))record[e.kind]=true;
        if(e.kind==="skipped"){
          if(!record.melee)record.melee=null;
          if(!record.ranged)record.ranged=null;
        }
      }
      if(v.excluded){unknown=true;continue;}
      if(!v.pos||!v.models||v.oc===0)continue;
      for(const m of f.markers){
        if(Math.hypot(v.pos[0]-m.pos[0],v.pos[1]-m.pos[1])>3+1e-8)continue;
        if(v.oc==null||m.owner==="unknown"||m.ownOC==null||m.enemyOC==null){unknown=true;continue;}
        if(m.owner!==v.side)continue;
        record.held=true;
        const left=m[v.side+"OC"]-v.oc,opposition=m[v.side==="own"?"enemyOC":"ownOC"];
        if(left<opposition||left===opposition&&(run.board.game!=="aos"||m.previous!==v.side))record.pivotal=true;
      }
    }
    if(unknown)for(const k of ["held","pivotal"])if(!record[k])record[k]=null;
    if(atEnd.excluded)for(const k of ["melee","ranged"])if(!record[k])record[k]=null;
    return record;
  }
  function summary(runs,key){
    const [a,b]=runs,final=runs.map(r=>r.frames[10]);
    if(!final.every(Boolean)||a.seed!==b.seed||a.first!==b.first||
       a.board.name!==b.board.name||a.board.game!==b.board.game||
       JSON.stringify(a.terrain)!==JSON.stringify(b.terrain))throw Error("Use a finished pair with the same board, first player and seed.");
    const partial=final.some(f=>f.open.own||f.open.enemy);
    const skipped=runs.some(r=>events(r).some(e=>e.kind==="skipped"));
    const delta=k=>final[1].vp[k]-final[0].vp[k];
    const byID=ids(b),choices=events(b).filter(e=>byID.get(e.id)==="own");
    const spent=choices.filter(e=>key==="bravery"?e.bravery:key==="strats"?!!e.stratagem:e.kind==="reaction");
    const mark=key==="order"?choices.find(e=>e.order)?.order:null;
    return {seed:a.seed,first:a.first,partial,skipped,checked:final.some(f=>f.checks.length),
      own:partial?null:delta("own"),enemy:partial?null:delta("enemy"),
      spent:spent.length,success:spent.filter(e=>e.success||e.bravery||key==="strats"&&(e.stratagem==="Epic Challenge"?e.precision?.destroyed.length>0:e.damage>0||["Counteroffensive","Rapid Ingress","Smokescreen"].includes(e.stratagem))).length,mark,
      emergencies:runs.map(r=>events(r).some(e=>e.kind==="emergency"))};
  }
  function counts(rows,first){
    const pool=rows.filter(x=>x.first===first),full=pool.filter(x=>!x.partial);
    const count=k=>({higher:full.filter(x=>x[k]>0).length,lower:full.filter(x=>x[k]<0).length,
      same:full.filter(x=>x[k]===0).length});
    return {total:pool.length,n:full.length,own:count("own"),enemy:count("enemy")};
  }
  // Link to the actual expenditure, blocked order or exit even when it
  // did not immediately change VP. These events live in full replays only.
  function moment(runs,key){
    const run=runs[1],team=ids(run);
    for(const frame of run.frames)for(const event of frame.events){
      const {id,kind}=event,own=team.get(id)==="own";
      let label="";
      if(key==="order"&&event.order)label=event.order==="blocked"?"Blocked order":"Your order";
      else if(own&&key==="bravery"&&event.bravery)label="Insane Bravery";
      else if(own&&key==="strats"&&event.stratagem)label=event.stratagem;
      else if(own&&["leap","fray"].includes(key)&&kind==="reaction")label="First intervention";
      else if((key==="timing"||key==="foot"||key.startsWith("carrier:"))&&["exit","emergency"].includes(kind))
        label=kind==="emergency"?"Emergency exit":event.rapid?"Rapid exit":"Tactical exit";
      if(label)return {id,turn:frame.turn,label:label+" · "+id+" · round "+frame.round};
    }
    return null;
  }
  const api={schedule,groups,initialGroup,differences,activity,summary,counts,moment};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundTrials=api;
})(typeof globalThis!=="undefined"?globalThis:this);
