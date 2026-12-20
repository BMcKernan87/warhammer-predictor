/* Practice replay. All geometry, movement and control come from the frame.
 * Keep labels clear of objectives and one another. A line connects every
 * offset label to its exact group position, even on a crowded objective. */
(function(root){
  "use strict";
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const paper="var(--panel,#fff)",ink="var(--ink,#18202a)",grey="var(--muted,#5b6672)",gold="var(--brass,#9a6a12)";
  const colors={A:"var(--a,#1f5f8b)",B:"var(--b,#9b3a2a)"};
  const list=v=>Array.isArray(v)?v:[];
  const points=ps=>ps.map(([x,y])=>x+","+y).join(" ");
  const at=([x,y])=>"translate("+x+" "+y+")";
  const known=n=>Number.isFinite(n)&&n>=0?n:"unknown";

  function terrain({x,y,w,h}){
    // Construct the hatch in local coordinates so multiple boards need no
    // <defs> identifiers, clipping resources or shared state.
    let lines="";
    for(let t=1;t<w+h;t+=1.08)
      lines+="M"+Math.max(0,t-h)+" "+Math.min(h,t)+"L"+Math.min(t,w)+" "+Math.max(0,t-w);
    return `<g transform="${at([x,y])}" stroke="${grey}" stroke-width=".22" data-ruin="">
      <title>Solid terrain · ${w}″ × ${h}″</title>
      <rect width="${w}" height="${h}" rx=".16" fill="${paper}"/>
      <path d="${lines}" fill="none" opacity=".65"/></g>`;
  }

  // A centred label is preferred. Look for the nearest free space in each
  // direction, then use a regular grid as a fallback for a packed board edge.
  function position(pos,w,h,W,H,occupied,walls,dense){
    let best=null,min=Infinity;
    function tryAt(x,y){
      x=Math.max(w/2,Math.min(W-w/2,x));y=Math.max(h/2,Math.min(H-h/2,y));
      const obscures=walls.some(b=>x+w/2>b.x&&x-w/2<b.x+b.w&&y+h/2>b.y&&y-h/2<b.y+b.h);
      const d=(x-pos[0])**2+(y-pos[1])**2+(obscures?2*w*w:0);
      if(d>=min||occupied.some(b=>Math.abs(x-b.x)<(w+b.w)/2-.0001&&Math.abs(y-b.y)<(h+b.h)/2-.0001))return;
      min=d;best=[x,y];
    }
    if(dense){
      // At the exercise limit (80 groups) irregular gaps can strand labels.
      // The 44 × 60 and 60 × 44 cards each fit 108 aligned label slots.
      const cols=W>H?12:9,rows=W>H?9:12;
      for(let x=0;x<cols;x++)for(let y=0;y<rows;y++)tryAt((x+.5)*W/cols,(y+.5)*H/rows);
    }else tryAt(...pos);
    if(!dense&&min>0)for(let r=1;r<=5;r++){
      for(let i=-r;i<=r;i++)for(const sign of [-1,1]){
        tryAt(pos[0]+i*w,pos[1]+sign*r*h);
        tryAt(pos[0]+sign*r*w,pos[1]+i*h);
      }
      if(best)break;
    }
    if(!best)for(let x=w/2;x<W;x+=w/2)for(let y=h/2;y<H;y+=h/2)tryAt(x,y);
    if(best)occupied.push({x:best[0],y:best[1],w,h});
    return best;
  }

  function render(o={}){
    const {width:W,height:H,side}=o;
    if(!["A","B"].includes(side)||![W,H].every(n=>Number.isFinite(n)&&n>=8&&n<=240))return "";
    const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&p[0]>=0&&p[0]<=W&&p[1]>=0&&p[1]<=H;
    const letter=s=>s==="own"?side:s==="enemy"?(side==="A"?"B":"A"):s==="neutral"?"–":"?";
    const color=s=>colors[letter(s)]||grey;
    const zones=o.zones||{};
    function zone(s){
      const z=zones[s];
      if(!z)return "";
      const cells=list(z.blocks).filter(p=>Array.isArray(p)&&p.length===2&&p.every(n=>Number.isInteger(n)&&n>=0&&n<4));
      const area=cells.length?cells.map(([x,y])=>`<rect x="${x*W/4}" y="${y*H/4}" width="${W/4}" height="${H/4}"/>`).join(""):
        list(z.poly).length>=3&&z.poly.every(valid)?`<polygon points="${points(z.poly)}"/>`:"";
      return `<g data-zone="${s}" fill="${color(s)}" opacity=".15">${area}</g>`;
    }
    const cut=zones.own?.cut||zones.enemy?.cut;
    const clear=Array.isArray(cut)&&valid(cut.slice(0,2))&&Number.isFinite(cut[2])&&cut[2]>0?
      `<circle cx="${cut[0]}" cy="${cut[1]}" r="${cut[2]}" fill="${paper}"/>`:"";
    let grid="";
    for(let i=4;i<W;i+=4)grid+="M"+i+" 0v"+H;
    for(let i=4;i<H;i+=4)grid+="M0 "+i+"h"+W;
    const walls=list(o.terrain).filter(t=>t&&valid([t.x,t.y])&&t.w>0&&t.h>0&&valid([t.x+t.w,t.y+t.h]));
    const all=list(o.units).filter(u=>u&&["own","enemy"].includes(u.side)&&u.id!=null);
    // AoS manifestations (not units): a diamond in the army's colour, routes like a unit's
    // (one that fights is also a group token, drawn as a unit, so no diamond for it)
    // M9: every part of a manifestation is a diamond (the first part of one that fights is its group token)
    const mans=list(o.manifestations).filter(m=>m&&["own","enemy"].includes(m.side)&&valid(m.pos)&&(!m.unit||list(m.parts).length>1));
    const roster=new Map([...all,...mans].map(u=>[u.id,u]));
    const routes=list(o.moves).map(m=>{
      const u=roster.get(m?.id),ps=list(m?.points);
      if(!u||ps.length<2||!ps.every(valid))return "";
      const highlight=o.focus===m.id,c=color(u.side);
      return `<g data-route="${esc(m.id)}" stroke="${c}" fill="none" opacity="${o.focus&&!highlight ? .55 : 1}">
        <title>${esc(u.id)} · ${esc(u.name)} movement</title>
        <circle cx="${ps[0][0]}" cy="${ps[0][1]}" r=".55" fill="${paper}" stroke-width=".3"/>
        <polyline points="${points(ps)}" stroke-linejoin="round" stroke-linecap="round" stroke-dasharray=".8 .65" stroke-width="${highlight ? .52 : .32}"/></g>`;
    }).join("");
    const occupied=[];
    let numbered=false;
    const markers=list(o.markers).filter(m=>valid(m?.pos)).map(m=>{
      const owner=letter(m.owner),c=color(m.owner);
      const index=/^M([1-9])$/.exec(m.id)?.[1]||"";
      if(index)numbered=true;
      const title=esc([m.id,m.name].filter(Boolean).join(" "))+" · "+(owner==="–"?"Neutral":owner==="?"?"Control unknown":"Held by "+owner)+
        " · Your control "+known(m.ownOC)+" · Opponent control "+known(m.enemyOC);
      occupied.push({x:m.pos[0],y:m.pos[1],w:4.4,h:4.4});
      return `<g transform="${at(m.pos)}" data-objective="${esc(m.id)}" role="img" aria-label="${title}">
        <title>${title}</title><circle r="1.75" fill="${paper}" stroke="${c}" stroke-width=".33"/>
        <path stroke="${c}" stroke-width=".34" d="M0-2.25v.7M0 2.25v-.7M-2.25 0h.7M2.25 0h-.7"/>
        <text y=".72" fill="${c}" font-size="${index?1.92:2.1}">${index}${owner}</text></g>`;
    }).join("");
    // Scale labels with board width, keeping the physical grid in inches.
    const live=all.filter(u=>valid(u.pos)&&Number.isFinite(u.models)&&u.models>0);
    const dense=live.length>38,size=dense?1.68:W>=55?2.55:2.08;
    let pins="",tokens="",overflow=0;
    for(const u of live){
      const active=u.id===o.focus,c=color(u.side),id=esc(u.id);
      const w=size*(String(u.id).length>=3?2.5:1.95),h=size*1.45;
      const pos=position(u.pos,w+.55,h+.55,W,H,occupied,walls,dense);
      const title=id+" · "+esc(u.name)+(u.manifestation?" · manifestation":"")+" · "+(u.side==="own"?"You":"Opponent")+" · "+u.models+
        (u.models===1?" model":" models")+" · control "+known(u.oc)+" · position "+u.pos.map(n=>+n.toFixed(2)+"″").join(", ");
      if(!pos)overflow++;
      if(!pos||pos[0]!==u.pos[0]||pos[1]!==u.pos[1]){
        pins+=`<g stroke="${c}" fill="${c}" stroke-width="${active ? .38 : .23}">
          ${pos?`<line x1="${u.pos[0]}" y1="${u.pos[1]}" x2="${pos[0]}" y2="${pos[1]}"/>`:""}
          <circle cx="${u.pos[0]}" cy="${u.pos[1]}" r=".36"><title>${title}</title></circle></g>`;
      }
      if(!pos)continue;
      tokens+=`<g data-round-unit="${id}" role="button" tabindex="0" aria-pressed="${active}" aria-label="${title}" transform="${at(pos)}" style="cursor:pointer">
        <title>${title}</title>
        ${active?`<rect x="${-w/2-.25}" y="${-h/2-.25}" width="${w+.5}" height="${h+.5}" rx=".9" fill="none" stroke="${gold}" stroke-width=".46"/>`:""}
        <rect x="${-w/2}" y="${-h/2}" width="${w}" height="${h}" rx="${u.side==="own" ? .65 : .14}" fill="${c}" stroke="${paper}" stroke-width=".18"/>
        <text y="${size*.35}" font-size="${size}" fill="${paper}" pointer-events="none">${id}</text></g>`;
    }
    const diamonds=mans.map(m=>{
      const c=color(m.side),title=esc(m.id+" · "+m.name+" · manifestation · "+(m.side==="own"?"You":"Opponent")+(m.banish!=null?" · banishment "+m.banish+"+":"")+(m.effects?" · "+m.effects:""));
      const parts=list(m.parts).filter(valid),all=parts.length>1?parts:[m.pos],n=all.length;
      const links=n>1?all.slice(1).map((p,i)=>`<line x1="${all[i][0]}" y1="${all[i][1]}" x2="${p[0]}" y2="${p[1]}" stroke="${c}" stroke-width=".18" stroke-dasharray=".5 .5" pointer-events="none"/>`).join(""):"";
      return links+all.map((p,i)=>m.unit&&i===0?"":`<g data-round-manifestation="${esc(m.id)}"${n>1?` data-part="${i+1}"`:""} role="img" aria-label="${title}${n>1?" · part "+(i+1)+" of "+n:""}" transform="${at(p)}"><title>${title}${n>1?" · part "+(i+1)+" of "+n:""}</title>
        <rect x="-1.05" y="-1.05" width="2.1" height="2.1" transform="rotate(45)" fill="${paper}" stroke="${c}" stroke-width=".34"/>
        <text y=".5" font-size="1.3" fill="${c}" pointer-events="none">M</text></g>`).join("");
    }).join("");
    return `<figure class="pip-round-map" style="margin:0 auto;min-width:0;max-width:${W*9}px">
      <figcaption style="display:flex;gap:4px 14px;align-items:center;flex-wrap:wrap;margin-bottom:6px;font-size:.84rem">
        <b style="color:${color("own")}">You · ${side}</b><b style="color:${color("enemy")}">Opponent · ${letter("enemy")}</b>
        <span class="src">${W}″ × ${H}″ · 4″ grid</span>
      </figcaption>
      <div style="overflow-x:auto"><svg role="group" aria-label="Practice battlefield. Select a group for details." viewBox="-.6 -.6 ${W+1.2} ${H+1.2}"
        style="width:100%;min-width:${dense?W*6:0}px;height:auto;display:block" font-family="system-ui,sans-serif" font-weight="750" text-anchor="middle">
        <rect width="${W}" height="${H}" fill="${paper}"/>${zone("own")}${zone("enemy")}${clear}
        <path d="${grid}" stroke="${grey}" opacity=".24" stroke-width=".11"/>
        <rect width="${W}" height="${H}" fill="none" stroke="${ink}" stroke-width=".19"/>
        ${walls.map(terrain).join("")}${routes}${pins}${markers}${diamonds}${tokens}
      </svg></div>
      <div class="src" style="margin-top:6px">${numbered?"A circle marked 1A means Army A holds M1.":"Circles show objective control."} A dash means neutral and ? means unknown. ${walls.length?"Hatching marks solid terrain. ":""}${routes?"Dashes trace moves. ":""}${diamonds?"Diamonds marked M are manifestations (not units: they never count for control). ":""}${pins?"Lines connect labels to group positions. ":""}${overflow?overflow+" labels could not fit.":""}</div>
    </figure>`;
  }
  const api={render};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundMap=api;
})(typeof globalThis!=="undefined"?globalThis:this);
