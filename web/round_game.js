/* A reproducible practice game on the existing deployment cards. One position
 * per attached group. Each turn mutates private live state and publishes a
 * separate snapshot. No forecast, outcome, assistant or personal history input. */
(function(root){
  "use strict";
  const lib=(name,path)=>root[name]||(typeof module!=="undefined"&&module.exports&&require(path));
  const sides=["own","enemy"],other=k=>k==="own"?"enemy":"own";
  const pointDistance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const need=(v,s)=>{if(!v)throw Error(s);};
  const places=n=>Number(n.toFixed(2));
  const copy=p=>p?.slice()||null;
  const on=u=>u.pos&&u.models>0;
  const inReserve=u=>[u.deploy,...u.members.map(m=>m.deploy?.kind)].find(x=>x==="reserves"||x==="embarked");
  // A draw belongs to a particular turn, actor and action. Removing a unit
  // cannot shift all subsequent random numbers in the paired run.
  function draw(...key){
    let x=2166136261;
    for(const c of JSON.stringify(key))x=Math.imul(x^c.charCodeAt(0),16777619);
    x=Math.imul(x^(x>>>16),0x7feb352d);
    x=Math.imul(x^(x>>>15),0x846ca68b);
    return ((x^(x>>>16))>>>0)/4294967296;
  }
  function capture(markers,units,aos){
    for(const m of markers){
      const here=units.filter(u=>on(u)&&pointDistance(u.pos,m.pos)<=3+1e-8);
      for(const k of sides){
        const team=here.filter(u=>u.side===k);
        m[k+"OC"]=team.some(u=>u.oc==null)?null:team.reduce((v,u)=>v+u.oc,0);
      }
      m.owner=m.ownOC==null||m.enemyOC==null?"unknown":m.ownOC===m.enemyOC?
        aos?m.owner:"neutral":m.ownOC>m.enemyOC?"own":"enemy";
    }
  }
  // Clip a normal move at the first opposing screen, including one crossed
  // partway through a long leg. For a charge ignore only the declared target.
  function travel(path,budget,blockers,radius){
    const pts=[copy(path.points[0])];
    let used=0,blocker=null;
    for(const b of path.points.slice(1)){
      const a=pts.at(-1),len=pointDistance(a,b);
      if(len<1e-8)continue;
      const dx=(b[0]-a[0])/len,dy=(b[1]-a[1])/len;
      let step=Math.min(budget-used,len);
      for(const u of blockers){
        const x=u.pos[0]-a[0],y=u.pos[1]-a[1],along=x*dx+y*dy;
        const square=radius*radius-(x*dy-y*dx)**2;
        if(square<0||along<0)continue;
        const entry=Math.max(0,along-Math.sqrt(square));
        if(entry<=step){step=Math.max(0,entry-.01);blocker=u.id;}
      }
      if(step>0)pts.push(step===len?copy(b):[a[0]+step*dx,a[1]+step*dy]);
      used+=step;
      if(blocker||budget-used<=1e-8)break;
    }
    return {points:pts,distance:used,blocker};
  }
  function create(o,cfg={},which="before"){
    const B=lib("WHBattlefield","./battlefield.js"),E=lib("WHBattleExchange","./battle_exchange.js");
    const setup=lib("WHRoundSetup","./round_setup.js"),paths=lib("WHFieldPaths","./field_paths.js");
    const scoring=lib("WHRoundScore","./round_score.js");
    need(!o.benchmark&&!o.setup?.benchmark,"Practice is unavailable in benchmark mode.");
    need(["40k","aos"].includes(o.game)&&["A","B"].includes(o.side)&&["before","after"].includes(which)&&o[which],"Check the game, army and build.");
    const aos=o.game==="aos",first=cfg.first||o.first,seed=cfg.seed??1;
    need(sides.includes(first),"Choose who goes first for this exercise.");
    need(Number.isSafeInteger(seed)&&seed>=0&&seed<=999999999,"Enter a seed from 0 to 999999999.");
    const board=setup.board(o.game,cfg.layout,o.side,o.boardDeps),terrain=cfg.terrain??setup.preset(board);
    need(Array.isArray(terrain)&&terrain.length<=12,"Use up to 12 solid rectangles.");
    const graph=paths.prepare({...board,terrain,clearance:.25});
    need(board.markers.every(m=>graph.valid(m.pos)),"Leave each marker clear of solid terrain and the quarter-inch route margin.");
    const markers=board.markers.map(m=>({...m,owner:"neutral",previous:"neutral"}));
    const reach=aos?3:board.er,contact=board.er;
    const teams=B.roster(o),rules={own:o[which],enemy:o.enemy};
    const pieces=new Map(),units=[],checks=new Set(),frames=[],order={...cfg.order};
    const ingress=!aos&&cfg.ingress===true;
    const leader=(a,b)=>a.id.localeCompare(b.id,"en",{numeric:true});
    const goals=new Map(markers.map(m=>[m.id,m]));
    for(const k of sides){
      const army=k==="own"?o.side:o.side==="A"?"B":"A",byName=new Map();
      const list=k==="own"?teams[which]:teams.enemy;
      if(rules[k].match.missed?.length)checks.add(army+" · "+rules[k].match.missed.length+" unmatched list lines excluded.");
      if(rules[k].match.found?.length>list.reduce((n,u)=>n+u.members.length,0))checks.add(army+" · fixed terrain and non-mobile entries excluded.");
      for(const [i,g] of list.entries()){
        const id=army+(i+1),wounds=E.health(g),waiting=inReserve(g);
        const count=1+(byName.get(g.name)||0);byName.set(g.name,count);
        const token={id,side:k,name:g.name,key:[army,g.name,count],models:g.models,oc:g.oc,move:g.move,
          melee:g.melee,ranged:g.ranged,range:g.maxRange,points:g.points??0,wounds,max:wounds,pos:null,goal:null};
        pieces.set(id,g);
        if(!wounds||g.models>50||!Number.isFinite(g.move)||g.move<0){
          token.excluded="Check movement, defensive allocation or group size";
        }else if(waiting){
          token.waiting=waiting;
          if(waiting!=="reserves"||!ingress)token.excluded=waiting==="reserves"?"In reserve":"Embarked";
        }
        if(token.excluded)checks.add(id+" "+g.name+" · "+token.excluded+". Excluded from the exercise.");
        if(g.oc==null)checks.add(id+" · control unresolved.");
        units.push(token);
      }
      need(units.some(u=>u.side===k&&!u.excluded&&!u.waiting),"Army "+army+" needs an active group with a known movement and wound profile.");
    }
    const available=units.filter(u=>!u.excluded);
    need(available.length<=80,"This exercise supports up to 80 active groups.");
    if(order.id){
      need(available.some(u=>u.side==="own"&&u.id===order.id&&!u.waiting),"Choose an active group for the alternate order.");
      need(order.goal==="hold"||goals.has(order.goal),"Choose an order from this layout.");
      need(Number.isInteger(order.round)&&order.round>=1&&order.round<=5,"Choose a round for the order.");
    }
    const deploying=available.filter(u=>!u.waiting);
    const placements=setup.deploy(board,deploying,graph);
    for(const u of deploying){
      const p=placements.find(x=>x.id===u.id);
      need(p&&graph.valid(p.pos)&&goals.has(p.goal),"Deployment failed for "+u.id+".");
      u.pos=copy(p.pos);u.goal=p.goal;
    }
    const live=k=>available.filter(u=>u.side===k&&on(u));
    const phaseNames={command:"Command","own-end":"Turn end","opponent-end":"Opponent’s turn end","battle-end":"Battle end"};
    const vp={own:0,enemy:0},roundVP={own:0,enemy:0},open={own:false,enemy:false};
    let turn=0,round=0,active=null,losses={own:0,enemy:0},events=[],awards=[],moves=[];
    const describe=(kind,u,text,extra={})=>events.push({kind,id:u?.id,text,...extra});
    function record(){
      const frame={round,turn,active,events,awards,moves,vp:{...vp},open:{...open},
        markers:markers.map(m=>({...m,pos:copy(m.pos)})),units:units.map(u=>({...u,pos:copy(u.pos),key:copy(u.key)})),checks:[...checks]};
      frames.push(frame);
      return frame;
    }
    capture(markers,available,aos);
    for(const p of placements)describe("deploy",p,p.reason,{goal:p.goal});
    for(const u of available.filter(u=>u.waiting))describe("reserve",u,"Wait off the board for a standard edge arrival in round two or three.");
    record();
    const rangedTo=(u,v)=>pointDistance(u.pos,v.pos);
    const engaged=u=>live(other(u.side)).filter(v=>rangedTo(u,v)<=reach+1e-7&&graph.visible(u.pos,v.pos));
    const closest=(a,f)=>a.slice().sort((x,y)=>f(x)-f(y)||leader(x,y))[0];
    const cost=(u,m)=>pointDistance(u.pos,m.pos);
    const manual=u=>u.side==="own"&&round===order.round&&u.id===order.id;
    const holding=u=>manual(u)&&order.goal==="hold";
    function shift(u,t,kind){
      if(t.distance<1e-8)return;
      u.pos=copy(t.points.at(-1));u.moved=true;
      moves.push({id:u.id,points:t.points,kind,distance:t.distance});
    }
    function move(){
      const opposing=live(other(active)),friends=live(active);
      // Reserve one group on a held marker. Surplus groups may reinforce
      // contested objectives or look for a new scoring opportunity.
      const keepers=new Set();
      for(const m of markers.filter(m=>m.owner===active)){
        const holder=closest(friends.filter(u=>cost(u,m)<=3),u=>u.points+(u.melee?15:0));
        if(holder)keepers.add(holder.id);
      }
      const assigned=new Map();
      for(const u of friends){
        if(manual(u)&&!holding(u))u.goal=order.goal;
        const locked=engaged(u);
        if(locked.length||holding(u)||!manual(u)&&keepers.has(u.id)){
          u.hold=true;
          describe("hold",u,locked.length?"Engaged with "+locked[0].id+". Hold position.":
            holding(u)?"Your order keeps this group in place.":"Keep a scorer on the marker.");
          continue;
        }
        const candidates=markers.filter(m=>!manual(u)||m.id===order.goal).map(m=>{
          const path=graph.route(u.pos,m.pos),d=path?.distance;
          const enemy=m.owner===other(active),taken=m.owner===active;
          const priority=cfg.strategy==="centre"&&active==="own"&&m.kind==="centre"?12:0;
          const value=d-Number(m.id===u.goal)*(round===1?30:6)+(assigned.get(m.id)||0)*5+
            (taken?18:enemy&&u.melee?-4:0)-priority;
          return {m,path,value};
        }).filter(a=>a.path).sort((a,b)=>a.value-b.value);
        if(!candidates.length){describe("blocked",u,"Solid terrain leaves no route to the assigned objective.");continue;}
        const {m,path}=candidates[0];u.goal=m.id;assigned.set(m.id,1+(assigned.get(m.id)||0));
        const t=travel(path,u.move,opposing,reach);
        const detour=path.distance-cost(u,m);
        shift(u,t,"move");
        const why=manual(u)?"Your order":m.owner===other(active)?"Contest their marker":
          m.owner===active?"Reinforce the holder":"Claim an open marker";
        describe("move",u,why+" · "+m.id+" "+m.name+" · "+places(t.distance)+"″ of "+places(path.distance)+"″"+
          (detour>.01?" including a "+places(detour)+"″ detour":"")+(t.blocker?". Screened by "+t.blocker+".":"."),
          {distance:t.distance,route:path.distance,goal:m.id,blocker:t.blocker});
      }
    }
    function arrivals(){
      if(!ingress||round<2||round>3)return;
      for(const u of available.filter(x=>x.side===active&&x.waiting)){
        const entry=setup.ingress({...board,markers},u,available.filter(on),graph,round,o.boardDeps);
        if(!entry){
          if(round===3){
            u.excluded="No sampled reserve placement by round three";
            checks.add(u.id+" · "+u.excluded+". Check other placements or special exceptions at the table.");
          }
          describe("reserve",u,u.excluded||"No clear reserve entry found. Retry next round.");
          continue;
        }
        u.pos=copy(entry.pos);u.goal=entry.goal;u.waiting=null;u.moved=true;
        describe("arrival",u,entry.reason,{goal:u.goal});
      }
    }
    const remainingEntries=u=>{
      const g=pieces.get(u.id);
      return new Set(g.allocation.slice(g.models-u.models).map(s=>s.index));
    };
    function targetMembers(u){
      const g=pieces.get(u.id),remaining=remainingEntries(u);
      // Once separated, only the first surviving character unit in the
      // allocation order defends this activation in the combat engine.
      if(g.G?.bodyguard&&!remaining.has(g.members.indexOf(g.G.bodyguard)))
        return [g.members[remaining.values().next().value]];
      return g.members.filter((_,i)=>remaining.has(i));
    }
    function loneOperative(u){
      if(aos)return false;
      const candidates=targetMembers(u);
      if(candidates.length!==1)return false;
      const member=candidates[0].unit;
      return member.abilities?.some(a=>/^lone operative$/i.test(a.name?.trim()))||
        member.keywords?.some(n=>/^lone operative$/i.test(n));
    }
    const witnessed={};
    function attack(u,v,mode){
      const k=u.side,z=v.side,actor=pieces.get(u.id),target=pieces.get(v.id);
      const distance=rangedTo(u,v),notes=new Set(),before=remainingEntries(v);
      const plan={effects:cfg.effects!==false,distance,[k+"Stationary"]:active===k?!u.moved:null,
        [k+"Turn"]:active===k?"Your turn":"Opponent's turn"};
      const actorLeft=remainingEntries(u);
      const solo=actor.G?.bodyguard&&!actorLeft.has(actor.members.indexOf(actor.G.bodyguard));
      let data=rules[k],recipient=actor;
      if(solo&&actorLeft.size===1){
        const i=actorLeft.values().next().value,entry={...actor.members[i],role:null,group:null};
        data={...data,match:{found:[entry]}};
        recipient={...actor,id:"G1",members:[entry],weapons:[actor.weapons[i]]};
      }
      const buff=B.profile(data,recipient,{...target,members:targetMembers(v)},mode,!!u.charged,plan,k,notes);
      if(solo&&actorLeft.size>1){
        for(const n of notes)if(n.includes("supported effects ·"))notes.delete(n);
        notes.add("Bodyguards destroyed. Only shared independent effects apply to surviving characters.");
      }
      const hit=E.activate({game:o.game,mode,first:k,[k]:actor,[z]:target,[k+"Wounds"]:u.wounds,[z+"Wounds"]:v.wounds,
        distance,charged:u.charged?k:v.charged?z:null,buffs:{[k]:buff.buffs},ledBuffs:{[k]:buff.led},
        soloBuffs:{[k]:buff.solo},formations:{[k]:buff.formation},deps:o.deps,roll:draw(seed,turn,u.key,mode)});
      const verb=mode==="ranged"?"Shoot":"Fight";
      if(hit.status!=="ok"){
        const why=u.id+" vs "+v.id+" · "+hit.reason;
        checks.add(why);
        describe("skipped",u,verb+" skipped · "+why,{target:v.id});
        return;
      }
      const previous=v.models;
      v.wounds-=hit.wounds;
      const left=E.alive(target,v.wounds);
      need(left,"Invalid wounds after combat for "+v.id+".");
      Object.assign(v,left);
      const after=remainingEntries(v),destroyed=before.size-after.size;
      if(destroyed&&!aos){
        const weapons=target.weapons.flatMap((member,i)=>after.has(i)?member.list:[]);
        v.melee=weapons.some(w=>w.melee);
        v.ranged=weapons.some(w=>!w.melee);
        v.range=Math.max(0,...weapons.filter(w=>!w.melee).map(w=>w.range||0));
        const speed=target.members.flatMap((entry,i)=>after.has(i)?entry.unit.models.map(m=>parseInt(m.M)):[]);
        if(speed.length&&speed.every(Number.isFinite))v.move=Math.min(...speed);
      }
      if(destroyed){
        const e=witnessed[k];
        e.kills+=destroyed;
        if(v.startedOn)e.startedObjectiveKill=1;
        if(v.startedCentre)e.startedCentralKill=1;
        if(v.startedOn||markers.some(m=>cost(u,m)<=3))e.objectiveKill=1;
      }
      for(const n of hit.notes)notes.add(n);
      describe(mode,u,verb+" → "+v.id+" "+v.name+" · "+hit.wounds+" damage, "+
        (previous-v.models)+" models lost"+(v.models?" ("+v.wounds+" wounds left).":" · group destroyed."),
        {target:v.id,damage:hit.wounds,lost:previous-v.models,destroyed:!v.models,distance,notes:[...notes]});
    }
    function shoot(){
      for(const u of live(active)){
        if(!u.ranged||engaged(u).length)continue;
        const inRange=live(other(active)).filter(v=>rangedTo(u,v)<=u.range&&!engaged(v).length);
        const seen=inRange.filter(v=>{
          if(loneOperative(v)&&rangedTo(u,v)>12){
            describe("blocked",u,v.id+" is a Lone Operative beyond 12″.");return false;
          }
          return graph.visible(u.pos,v.pos);
        });
        const target=closest(seen,v=>rangedTo(u,v)-(cost(v,goals.get(u.goal))<=3?12:0));
        if(target)attack(u,target,"ranged");
        else if(inRange.some(v=>!graph.visible(u.pos,v.pos)))describe("blocked",u,"No clear shot through the solid terrain.");
      }
    }
    function charges(){
      for(const u of live(active)){
        if(!u.melee||engaged(u).length||holding(u)||u.hold)continue;
        const opponents=live(other(active));
        const options=opponents.filter(v=>rangedTo(u,v)<=12+(aos?contact:0)).map(v=>({v,path:graph.route(u.pos,v.pos)}))
          .filter(x=>x.path&&x.path.distance<=12+contact+1e-8)
          .sort((a,b)=>a.path.distance-b.path.distance);
        if(!options.length)continue;
        const {v,path}=options[0],length=Math.max(0,path.distance-contact);
        const t=travel(path,length,opponents.filter(x=>x!==v),contact);
        if(t.blocker||!graph.visible(t.points.at(-1),v.pos)){
          describe("blocked",u,"Charge lane to "+v.id+" blocked by "+(t.blocker||"terrain")+".");continue;
        }
        const dice=[0,1].map(i=>1+Math.floor(draw(seed,turn,u.key,"charge",i)*6));
        // 40K also checks the nominated target against the full roll.
        // Reaching engagement range alone cannot satisfy that check.
        const gap=rangedTo(u,v);
        const required=Math.max(2,Math.ceil(Math.max(length,aos?0:gap)-1e-8)),success=dice[0]+dice[1]>=required;
        if(success){shift(u,t,"charge");u.charged=true;}
        describe("charge",u,"Charge → "+v.id+" · "+required+"+ needed, rolled "+dice.join(" + ")+
          (success?". Reached the target.":". Stay at the end of the normal move."),
          {target:v.id,dice,required,success,distance:length,gap});
      }
    }
    function fight(){
      // Resolve the 40K charging priority first. In each priority start
      // with the active side. No reactions or additional priority abilities.
      const fought=new Set();
      let k=active;
      while(true){
        const ready=s=>live(s).filter(u=>u.melee&&!fought.has(u.id)&&engaged(u).length)
            .sort((a,b)=>Number(b.charged)-Number(a.charged)||leader(a,b));
        const charger=!aos&&ready(active).find(x=>x.charged);
        const u=charger||ready(k)[0]||ready(other(k))[0];
        if(!u)break;
        const v=closest(engaged(u),x=>rangedTo(u,x));
        fought.add(u.id);attack(u,v,"melee");k=charger?active:other(u.side);
      }
    }
    function score(k,window){
      const mission=aos?board.name:o[k+"Mission"];
      const result=scoring.score({game:o.game,deck:o.deck,mission,side:k,round,window,markers,
        priorRound:roundVP[k],priorTotal:vp[k],events:witnessed[k],tactics:null});
      if(!result.active)return;
      awards.push({side:k,window,label:phaseNames[window],mission,...result});
      vp[k]+=result.points;roundVP[k]+=result.points;open[k]||=result.open;
    }
    function next(){
      if(turn>=10)return null;
      active=turn%2===0?first:other(first);
      if(turn%2===0){roundVP.own=roundVP.enemy=0;round++;}
      turn++;events=[];awards=[];moves=[];
      for(const m of markers)m.previous=m.owner;
      for(const k of sides){
        witnessed[k]={kills:0,previousLosses:losses[k],startedObjectiveKill:0,startedCentralKill:0,objectiveKill:0};
        for(const u of live(k)){
          u.startedOn=markers.some(m=>cost(u,m)<=3);
          u.startedCentre=markers.some(m=>m.kind==="centre"&&cost(u,m)<=3);
          u.hold=u.charged=u.moved=false;
        }
      }
      if(active==="own"&&order.id&&order.round===round&&!live(active).some(u=>u.id===order.id))
        describe("missed",{id:order.id},"The ordered group was already destroyed.");
      score(active,"command");
      move();arrivals();shoot();charges();fight();
      capture(markers,available,aos);
      score(active,"own-end");score(other(active),"opponent-end");
      if(turn===10)for(const k of sides)score(k,"battle-end");
      losses={own:witnessed.enemy.kills,enemy:witnessed.own.kills};
      return record();
    }
    return {board,terrain,seed,first,frames,next};
  }
  const api={draw,create,capture,travel};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundGame=api;
})(typeof globalThis!=="undefined"?globalThis:this);
