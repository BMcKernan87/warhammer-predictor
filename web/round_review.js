/* Compare windows before summing a turn. A Command award may use an
 * entirely different position from the map at the end of that turn. */
(function(root){
  "use strict";
  const node=typeof module!=="undefined"&&module.exports;
  const score=()=>root.WHRoundScore||(node&&require("./round_score.js"));
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const who={own:"You",enemy:"Opponent",neutral:"Neither"};
  const windows={command:"Command","own-end":"Turn end","opponent-end":"Turn end for the other player","battle-end":"Battle end"};
  const valid=x=>Number.isSafeInteger(x)&&x>=0;
  const position=(f,w)=>w==="command"?f.command:f;
  const point=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
  const incomplete=(run,i,a)=>run.frames[i-1].open?.[a.side]||
    run.frames[i].awards.slice(0,run.frames[i].awards.indexOf(a)+1).some(x=>x.side===a.side&&x.open);

  // Control is only removed at this one marker. The other markers, event
  // counts and remaining allowances stay as they were in the recorded award.
  function evidence(run,snapshot,m,award,open){
    if(!point(m.pos)||!Array.isArray(snapshot.units)||!valid(m.ownOC)||!valid(m.enemyOC))return [];
    const inRange=snapshot.units.filter(u=>u.models>0&&point(u.pos)&&!u.waiting&&!u.excluded&&
      Math.hypot(u.pos[0]-m.pos[0],u.pos[1]-m.pos[1])<=3+1e-8);
    if(inRange.some(u=>!valid(u.oc))||["own","enemy"].some(k=>
      inRange.reduce((n,u)=>n+(u.side===k?u.oc:0),0)!==m[k+"OC"]))return [];
    const results=[];
    for(const u of inRange.filter(u=>u.oc>0)){
      const changed={...m,[u.side+"OC"]:m[u.side+"OC"]-u.oc};
      changed.owner=changed.ownOC===changed.enemyOC?(run.board.game==="aos"?m.previous:"neutral"):
        changed.ownOC>changed.enemyOC?"own":"enemy";
      const pivotal=changed.owner!==m.owner&&Object.hasOwn(who,changed.owner);
      let without=null;
      if(pivotal&&!open&&award.input&&run.deck&&score()?.score){
        const result=score().score({...award.input,game:run.board.game,deck:run.deck,
          markers:snapshot.markers.map(x=>x===m?changed:x)});
        if(result.active&&!result.open&&valid(result.points))without=result.points;
      }
      results.push({id:u.id,name:u.name,oc:u.oc,pivotal,without});
    }
    return results;
  }
  function inspect(runs,frames,awards,open){
    const {side,window,mission}=awards[0],{turn,round,active}=frames[0];
    const snapshots=frames.map(f=>position(f,window));
    const markers=[];
    for(const m of snapshots[0]?.markers||[]){
      const n=snapshots[1]?.markers?.find(x=>x.id===m.id);
      if(!n||m.owner===n.owner||![m,n].every(x=>Object.hasOwn(who,x.owner)))continue;
      markers.push({id:m.id,owners:[m.owner,n.owner],oc:[m,n].map(x=>[x.ownOC,x.enemyOC]),
        contributors:[m,n].map((x,i)=>evidence(runs[i],snapshots[i],x,awards[i],open))});
    }
    return {turn,round,active,side,window,mission,points:awards.map(a=>a.points),open,markers};
  }
  function compare(runs,through,showControl){
    if(typeof benchmarkMode==="function"&&benchmarkMode())return null;
    if(runs?.length!==2||runs.some(r=>!r?.board||!r.frames||r.benchmark))return null;
    const [a,b]=runs;
    if(["name","game","side"].some(k=>a.board[k]!==b.board[k])||a.first!==b.first)return null;
    let control=null;
    for(let i=1;i<=through&&i<a.frames.length&&i<b.frames.length;i++){
      const l=a.frames[i],r=b.frames[i];
      if(!l||!r||!Array.isArray(l.awards)||!Array.isArray(r.awards)||l.turn!==i||r.turn!==i||l.active!==r.active||l.round!==r.round)return null;
      for(const x of l.awards){
        const y=r.awards.find(z=>x.side===z.side&&x.window===z.window&&x.mission===z.mission);
        if(!y||!Object.hasOwn(windows,x.window)||!valid(x.points)||!valid(y.points))continue;
        const open=!!(incomplete(a,i,x)||incomplete(b,i,y));
        if(x.points!==y.points)return inspect(runs,[l,r],[x,y],open);
        if(showControl&&!control&&!open){
          const review=inspect(runs,[l,r],[x,y],false);
          if(review.markers.length)control=review;
        }
      }
    }
    return control;
  }
  const find=(runs,through=Infinity)=>compare(runs,through,false);
  function html(runs,names,index){
    if(!index)return "";
    const d=compare(runs,index,true);
    if(!d)return "";
    const {turn,round,active,points,side,window,markers,open}=d;
    const same=points[0]===points[1],recipient=side==="own"?"Your":"Opponent’s";
    const title=same?"Different control, same award":open?"First subtotal difference":"First score difference";
    const time="Round "+round+" · "+(active==="own"?"your turn":"opponent’s turn")+" · "+windows[window];
    const links='<button type="button" class="lnk" data-jump="'+turn+'">'+title+" · "+esc(time)+'</button>';
    const award=recipient+(open?" known subtotal":" award")+" · "+
      points.map((p,i)=>esc(names[i])+" "+p+" VP").join(" → ");
    const lines=markers.map(m=>{
      const values=m.oc.map(row=>row.map(n=>valid(n)?n:"?").join(" / ")).join(" → ");
      const changed=m.owners.map(k=>who[k]).join(" → ");
      const proof=m.contributors.map((rows,i)=>{
        const u=rows.find(x=>x.without!=null&&x.without!==points[i])||rows.find(x=>x.pivotal);
        if(!u)return "";
        const effect=u.without!=null&&u.without!==points[i]?
          (side==="own"?"your":"the opponent’s")+" award would be "+u.without+" VP":"the holder would change";
        return esc(names[i])+" · Without "+u.oc+" control from "+esc(u.id+" "+u.name)+", "+effect+".";
      }).filter(Boolean);
      return "<li><b>"+esc(m.id)+" · "+changed+"</b> · control (you / them) "+values+
        (proof.length?"<br>"+proof.join("<br>"):"")+"</li>";
    });
    const details=window==="command"?"Check where the groups stood before movement. ":"";
    const question=open?"Which unresolved scoring conditions could change these subtotals?":
      same?"Which marker would actually change this award?":
      markers.length?"What could you keep in range before this scoring check?":
      "Which mission condition, earlier event or VP limit changed this award?";
    const notes=open?"Scoring is incomplete. Check both scoring logs. ":
      markers.some(m=>m.contributors.some(rows=>rows.some(u=>u.pivotal)))?
        "Each check changes one group’s control here and holds other facts fixed. ":"";
    return links+'<p class="src">'+award+'</p><details><summary>'+esc(d.mission||"Scoring")+
      (markers.length?" · "+esc(markers.map(m=>m.id).join(", ")):" · Compare scoring conditions")+
      '</summary>'+(lines.length?'<ul class="plan">'+lines.join("")+'</ul>':"")+
      '<p class="src">'+details+notes+question+'</p></details>';
  }
  const api={find,html};
  if(node)module.exports=api;else root.WHRoundReview=api;
})(typeof globalThis!=="undefined"?globalThis:this);
