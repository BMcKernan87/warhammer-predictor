/* A diagram of the contest, independent of its calculation. No coordinates
 * are inferred for models. Use board.js geometry or an unscaled schematic. */
(function(root){
  "use strict";
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const red="var(--b,#9b3a2a)",blue="var(--a,#1f5f8b)",gold="var(--brass,#9a6a12)";
  const ink="var(--ink,#18202a)",paper="var(--panel,#fff)",muted="var(--muted,#5b6672)";
  const valid=p=>Number.isFinite(p)&&p>=0&&p<=1;
  const percent=p=>!valid(p)?"—":p>0&&p<.001?"&lt;0.1%":p<1&&p>.999?"&gt;99.9%":+(p*100).toFixed(1)+"%";

  function board(o,deps){
    const def=deps.bdDef||(typeof bdDef==="function"&&bdDef);
    const geo=deps.bdGeo||(typeof bdGeo==="function"&&bdGeo);
    const find=deps.bdLayout||(typeof bdLayout==="function"&&bdLayout);
    if(!def||!geo||!o.layout||!["40k","aos"].includes(o.game))return null;
    const name=(find&&find(o.layout))||o.layout;
    const b=def(name),g=geo(name),aos=o.game==="aos";
    // Game switching and a partially loaded board must never cross catalogs.
    if(!b?.obj?.length||!g||!(g.W>0&&g.H>0)||Boolean(b.A?.blocks)!==aos||!b.D)return null;
    let selected;
    if(aos){
      const gap=t=>Math.hypot(t[1]-g.W/2,t[2]-g.H/2);
      selected=[b.obj.reduce((x,y)=>gap(x)<=gap(y)?x:y)];
    } else if(o.marker==="expansion"){
      selected=b.obj.filter(t=>/^Expansion/.test(t[0]));
    } else {
      const attacker=o.marker==="home"?o.side==="A":o.side==="B";
      const label=o.marker==="centre"?"Centre":attacker?"Attacker home":"Defender home";
      selected=b.obj.filter(t=>t[0]===label);
    }
    if(!selected.length)return null;
    const zone=(z,color)=>`<g fill="${color}" opacity=".24">`+(aos?
      z.blocks.map(([c,r])=>`<rect x="${c*15}" y="${r*11}" width="15" height="11"/>`).join(""):
      `<polygon points="${esc(z.poly.map(p=>p.join(",")).join(" "))}"/>`)+"</g>";
    const cut=b.A.cut;
    const grid=[];
    for(let x=4;x<g.W;x+=4)grid.push("M"+x+" 0v"+g.H);
    for(let y=4;y<g.H;y+=4)grid.push("M0 "+y+"h"+g.W);
    const targets=b.obj.map(t=>{
      const active=selected.includes(t),color=active?gold:muted;
      return `<g transform="translate(${+t[1]} ${+t[2]})" data-objective="${active?"focus":"other"}">
        <title>${esc(t[0])} · ${+t[1]}″, ${+t[2]}″</title>
        <circle r="3" fill="${paper}" stroke="${color}" stroke-width="${active ? .7 : .35}"/>
        ${active?`<circle r="1.65" fill="${gold}"/><path d="M0 -4.4v2.1 M0 4.4v-2.1 M-4.4 0h2.1 M4.4 0h-2.1" stroke="${gold}" stroke-width=".5"/>`:
          `<circle r=".82" fill="${ink}"/>`}
      </g>`;
    }).join("");
    const title=aos?"Example · "+selected[0][0]:selected.length>1?"Expansion pair":selected[0][0];
    const caption=aos?"Illustrative token nearest centre. Shading shows territories.":
      "A assumed attacker. "+(selected.length>1?"Either highlighted marker. ":"")+"Rings show 3″.";
    const svg=`<svg role="img" aria-label="${esc(name)} · ${esc(title)} · ${+g.W} by ${+g.H} inches"
      viewBox="0 0 ${+g.W} ${+g.H}" style="display:block;width:100%;max-height:157px">
      <rect width="${+g.W}" height="${+g.H}" fill="${paper}"/>${zone(b.A,red)}${zone(b.D,blue)}
      ${cut?`<circle cx="${+cut[0]}" cy="${+cut[1]}" r="${+cut[2]}" fill="${paper}"/>`:""}
      <path d="${grid.join(" ")}" stroke="${muted}" stroke-width=".13" opacity=".4"/>
      ${targets}<rect x=".2" y=".2" width="${g.W-.4}" height="${g.H-.4}" stroke="${muted}" stroke-width=".4" fill="none"/></svg>`;
    return {svg,name,title,caption};
  }
  function schematic(o){
    const title=({centre:"Centre",home:"Your home",enemyHome:"Enemy home",expansion:"Expansion"})[o.marker];
    const svg=`<svg role="img" aria-label="${esc(title)} contest schematic" viewBox="0 0 120 84" style="display:block;width:100%;max-height:138px">
      <rect x="1" y="1" width="118" height="82" rx="5" fill="var(--bg,#eef1f4)" stroke="var(--line,#d5dbe2)"/>
      <path d="M10 42h100" fill="none" stroke="${muted}" stroke-width="1.5" stroke-dasharray="3 3"/>
      <circle cx="60" cy="42" r="23" fill="none" stroke="${gold}" stroke-dasharray="1 3"/>
      <circle cx="60" cy="42" r="15" stroke="${gold}" stroke-width="2" fill="${paper}"/>
      <path d="M60 20v12 M60 64V52 M38 42h12 M82 42H70" stroke="${gold}" stroke-width="2.5"/>
      <circle cx="60" cy="42" r="6" fill="${gold}"/>
      <path d="M12 32l10 10-10 10 M20 32l10 10-10 10" stroke="${red}" stroke-width="3" fill="none"/>
      <path d="M108 32L98 42l10 10 M100 32L90 42l10 10" stroke="${blue}" stroke-width="3" fill="none"/>
    </svg>`;
    return {svg,name:"Schematic",title,caption:"No matched layout. Arrows are schematic only."};
  }
  function render(o={},deps={}){
    if(!["A","B"].includes(o.side)||!["centre","expansion","home","enemyHome"].includes(o.marker))return "";
    const m=board(o,deps)||schematic(o);
    const mode=o.mode==="charge"?(Number.isInteger(o.distance)&&o.distance>0?o.distance+"+ charge":"Charge"):
      o.mode==="ranged"?(Number.isFinite(o.distance)&&o.distance>=0?o.distance+"″ shot":"Shooting"):
      o.mode==="melee"?"Melee":o.mode==="hold"?"Hold":"";
    function line(label,color,p,unit){
      return `<div style="min-width:0" title="${esc(unit)}">
        <div style="display:flex;justify-content:space-between;gap:3px;flex-wrap:wrap"><b>${label}</b><span style="font-variant-numeric:tabular-nums">${percent(p)}</span></div>
        <div style="height:6px;background:var(--line,#d5dbe2);border-radius:4px;overflow:hidden;margin:2px 0">
        ${valid(p)?`<div style="height:100%;background:${color};width:${p*100}%"></div>`:""}</div>
        ${unit?`<div class="src" style="overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(unit)}</div>`:""}
      </div>`;
    }
    const a=o.side==="A";
    return `<figure class="pip-field-map" style="margin:8px 0;padding:10px;min-width:0;border:1px solid var(--line);border-radius:7px;background:${paper};overflow-wrap:anywhere">
      <figcaption style="display:flex;justify-content:space-between;gap:4px 8px;flex-wrap:wrap;font-size:.86rem">
        <b>${esc(m.name)} · ${esc(m.title)}</b><span style="font-weight:600;color:${gold}">${mode}</span>
      </figcaption>
      <div style="display:grid;align-items:center;grid-template-columns:minmax(0,42%) minmax(0,1fr);gap:12px;margin:7px 0">
        ${m.svg}
        <div style="display:grid;gap:5px;font-size:.8rem;line-height:1.35">
          <span class="src">Control chance</span>
          ${line("You · "+o.side,a?red:blue,o.ownControl,o.ownName)}
          ${line("Foe · "+(a?"B":"A"),a?blue:red,o.enemyControl,o.enemyName)}
          ${line("Neutral",muted,o.neutral,"")}
        </div>
      </div>
      <div class="src">${m.caption} ${[o.ownControl,o.enemyControl,o.neutral].every(valid)?"":"A dash means unresolved."}</div>
    </figure>`;
  }
  const api={render};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHFieldMap=api;
})(typeof globalThis!=="undefined"?globalThis:this);
