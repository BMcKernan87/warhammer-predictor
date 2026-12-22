/* Use board.js cards directly. One point represents an entire group. The
 * deployment grid and mirrored obstacles are practice choices. No model
 * footprints, special setups or official terrain layouts are inferred. */
(function(root){
  "use strict";
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const rectGap=([px,py],{x,y,w,h})=>Math.hypot(Math.max(x-px,0,px-x-w),Math.max(y-py,0,py-y-h));
  const inZone=new WeakMap();
  function cards(game,deps){
    if(game==="40k")return deps.DEPLOY40K||(typeof DEPLOY40K!=="undefined"&&DEPLOY40K);
    if(game==="aos")return deps.DEPLOYAOS||(typeof DEPLOYAOS!=="undefined"&&DEPLOYAOS);
    return null;
  }
  function layouts(game,deps={}){
    return Object.keys(cards(game,deps)||{});
  }
  function board(game,name,side,deps={}){
    const entries=cards(game,deps);
    const geo=deps.bdGeo||(typeof bdGeo!=="undefined"&&bdGeo);
    const inside=deps.bdIn||(typeof bdIn!=="undefined"&&bdIn);
    if(!entries||!Object.hasOwn(entries,name)||!geo||!inside)
      throw Error("Select a deployment card for this game.");
    if(!["A","B"].includes(side))throw Error("Select Army A or B.");
    const card=entries[name],{W:width,H:height,er}=geo(name);
    const zones={own:side==="A"?card.A:card.D,enemy:side==="A"?card.D:card.A};
    // Keep the membership function out of serializable replay snapshots.
    inZone.set(zones.own,inside);inZone.set(zones.enemy,inside);
    const d=([,x,y])=>Math.hypot(x-width/2,y-height/2);
    const middle=card.obj.reduce((a,b)=>d(a)<=d(b)?a:b);
    const markers=card.obj.map((entry,i)=>{
      const [label,x,y,token]=entry;
      const a=inside(zones.own,x,y),b=inside(zones.enemy,x,y);
      const territory=a===b?"neutral":a?"own":"enemy";
      let kind=entry===middle?"centre":"expansion";
      if(game==="40k"&&/ home$/.test(label))
        kind=(side==="A")===(label==="Attacker home")?"ownHome":"enemyHome";
      return {id:"M"+(i+1),name:label,kind,pos:[x,y],token:token||null,territory};
    });
    return {game,side,name,width,height,er,zones,markers};
  }

  // Fit three pairs of solid obstacles around the printed objectives.
  function preset({width,height,markers}){
    const out=[];
    const fits=r=>markers.every(m=>rectGap(m.pos,r)>=4)&&out.every(o=>
      o.x+o.w+3<=r.x||r.x+r.w+3<=o.x||o.y+o.h+3<=r.y||r.y+r.h+3<=o.y);
    for(const [fx,fy,w,h] of [[.35,.37,7,3],[.8,.32,3,7],[.18,.17,6,3]]){
      let best=Infinity,pair;
      for(let x=4;x<=width-4-w;x++)for(let y=4;y+h<=height/2-1.5;y++){
        const score=(x+w/2-width*fx)**2+(y+h/2-height*fy)**2;
        if(score>=best)continue;
        const a={x,y,w,h},b={x:width-x-w,y:height-y-h,w,h};
        if(fits(a)&&fits(b)){best=score;pair=[a,b];}
      }
      if(pair)out.push(...pair);
    }
    return out;
  }
  function grid(b,side,paths,inside){
    const zone=b.zones[side],opposite=b.zones[side==="own"?"enemy":"own"];
    const avoid=(opposite.blocks||[]).map(([x,y])=>({x:x*15,y:y*11,w:15,h:11}));
    const candidates=[];
    for(let x=.5;x<b.width;x++)for(let y=.5;y<b.height;y++){
      if(!inside(zone,x,y))continue;
      const p=[x,y];
      if(paths.valid(p)&&avoid.every(r=>rectGap(p,r)>9))candidates.push(p);
    }
    return candidates;
  }
  function deploy(b,units,paths,deps={}){
    if(!Array.isArray(units)||units.some(u=>!u?.id||!["own","enemy"].includes(u.side))||
       new Set(units.map(u=>u.id)).size!==units.length)
      throw Error("Each deployed group needs a distinct ID and a side.");
    const inside=deps.bdIn||inZone.get(b.zones.own)||(typeof bdIn!=="undefined"&&bdIn);
    if(!inside||!paths?.valid||!paths?.route)throw Error("Load the deployment and terrain geometry first.");
    const placements=new Map();
    // Independent sides keep the opposing setup fixed during roster edits.
    for(const side of ["own","enemy"]){
      const team=units.filter(u=>u.side===side);
      if(!team.length)continue;
      const start=grid(b,side,paths,inside),used=[];
      const home=side+"Home",away=side==="own"?"enemyHome":"ownHome";
      const goals=b.markers.filter(m=>m.kind!==away&&paths.valid(m.pos)).map(m=>{
        const ranked=start.map(p=>({p,d:distance(p,m.pos)})).sort((a,b)=>a.d-b.d);
        return {m,ranked,count:0,near:ranked[0]?.d??Infinity};
      });
      const anchorGoal=goals.find(g=>g.m.kind===home);
      const anchor=anchorGoal&&team.length>1&&team.filter(u=>u.oc>0)
        .sort((a,b)=>(a.points??Infinity)-(b.points??Infinity)||(a.move||0)-(b.move||0))[0];
      const order=team.filter(u=>u!==anchor).sort((a,b)=>(b.move||0)-(a.move||0)||(b.oc||0)-(a.oc||0));
      if(anchor)order.unshift(anchor);
      for(const u of order){
        // Spread groups across lanes, with a bias towards a reachable flank
        // for fast groups and the centre for slower ones.
        const priority=g=>g===anchorGoal?(u===anchor?-1:1e6):
          g.near+g.count*8+(g.m.kind==="centre"?(u.move>=9?4:-3):0);
        const choices=goals.slice().sort((a,b)=>priority(a)-priority(b));
        let pick;
        for(const goal of choices){
          let tried=0;
          for(const {p,d} of goal.ranked){
            if(pick&&d>=pick.length)break;
            if(used.some(q=>distance(p,q)<2))continue;
            const path=paths.route(p,goal.m.pos);
            if(path&&(!pick||path.distance<pick.length))pick={goal,pos:p,length:path.distance};
            // Sample nearby legal launch points. Avoid an all-board route
            // search when the objective is completely enclosed.
            if(++tried>=8)break;
          }
          if(pick)break;
        }
        if(!pick)throw Error("No reachable deployment found for "+u.name+". Check obstacles and deployment space.");
        const {goal,pos,length}=pick;
        const why=goal===anchorGoal?"Cover home and free other groups to advance":
          goal.count?"Reinforce the approach":goal.m.kind==="centre"?"Contest the centre":"Pressure a flank";
        const reason=why+" · "+goal.m.id+" "+goal.m.name+" · "+length.toFixed(1)+"″ route.";
        placements.set(u.id,{id:u.id,pos,goal:goal.m.id,reason});
        used.push(pos);goal.count++;
      }
    }
    return units.map(u=>placements.get(u.id));
  }
  // Ordinary initial reserves only. Evaluate one point per group under the
  // existing reserve rules. "placementLegal" refers only to this proxy.
  function ingress(b,unit,liveUnits,paths,round,deps={},opt={}){
    const side=unit?.side;
    const waiting=unit?.waiting??unit?.deploy?.kind??unit?.deploy;
    if(b?.game!=="40k"||![2,3].includes(round)||!["own","enemy"].includes(side)||
       waiting!=="reserves"||unit.pos||unit.embarked||unit.models===0||!Array.isArray(liveUnits))return null;
    const T=deps.tactics||root.WHTactics||(typeof module!=="undefined"&&module.exports&&require("./tactics.js"));
    const inside=deps.bdIn||inZone.get(b.zones.own)||(typeof bdIn!=="undefined"&&bdIn);
    if(!T?.reserves||!inside||!paths?.route||!paths.valid)return null;
    const opposing=b.zones[side==="own"?"enemy":"own"];
    const active=liveUnits.filter(u=>u.pos&&u.models!==0);
    const friends=active.filter(u=>u.side===side),foes=active.filter(u=>u.side!==side);
    if(friends.some(u=>u.id&&u.id===unit.id))return null;
    const candidates=[];
    for(let x=1;x<b.width;x++)for(let y=1;y<b.height;y++){
      const edgeDistance=Math.min(x,y,b.width-x,b.height-y),pos=[x,y];
      if(edgeDistance>6||!paths.valid(pos)||friends.some(u=>distance(u.pos,pos)<2))continue;
      // Beyond the diagonal is a finite bound for the empty enemy set.
      let enemyDistance=Math.hypot(b.width,b.height)+1;
      for(const u of foes)enemyDistance=Math.min(enemyDistance,distance(u.pos,pos));
      // opt.rapid: Rapid Ingress at the end of the opponent's Movement phase (the caller has checked AIRCRAFT, battle-shock and CP)
      const result=T.reserves({round,method:opt.rapid?"rapid-ingress":"ingress",phase:opt.rapid?"opponent-movement-end":"own-movement",onReserve:true,embarked:false,
        ...(opt.rapid?{aircraft:false,battleShocked:false,alreadyUsed:false,alreadyTargeted:false,cp:1}:{}),
        enemyDistance,edgeDistance,inEnemyDeployment:inside(opposing,x,y),placementLegal:true});
      if(result.status==="eligible")candidates.push({pos,edgeDistance,enemyDistance});
    }
    if(!candidates.length)return null;
    const rank=m=>m.owner===side?2:m.owner==="unknown"?1:0;
    let pick;
    for(const m of b.markers.slice().sort((a,b)=>rank(a)-rank(b))){
      if(pick&&rank(m)>rank(pick.m))break;
      if(!paths.valid(m.pos))continue;
      const ranked=candidates.map(c=>({c,d:distance(c.pos,m.pos)})).sort((a,b)=>a.d-b.d);
      for(const {c,d} of ranked){
        if(pick&&d>=pick.length)break;
        const route=paths.route(c.pos,m.pos);
        if(route&&(!pick||route.distance<pick.length))pick={...c,m,length:route.distance};
      }
    }
    if(!pick)return null;
    const {pos,m,edgeDistance,length}=pick;
    return {pos,goal:m.id,reason:(opt.rapid?"Rapid Ingress (1 CP) · strategic reserves · ":"Strategic reserves · ")+edgeDistance+"″ from the edge"+
      (foes.length?", over 8″ from enemies":"")+". Next route to "+m.id+" · "+length.toFixed(1)+
      "″. Check the whole unit’s placement at the table."};
  }
  const api={layouts,board,preset,deploy,ingress};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundSetup=api;
})(typeof globalThis!=="undefined"?globalThis:this);
