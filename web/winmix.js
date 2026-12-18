/* "Compare to winning lists": a list's role mix against real winning tournament lists (40K and AoS).
 * Each unit's role is the best role from the page's Unit review scorer (unitreview.js, urReview with the
 * stated reference targets), the same tags Unit review shows. Role groups (share of the list's points):
 * damage = hammer + ranged, mobile = harasser + skirmisher, hold = holder + anvil, screen, support, transport
 * (40K only: Unit review has no AoS transport role, so AoS summaries leave that row out).
 * The winning-list figures come from meta_winmix_<game>.json, built offline by tools/winmix.js from the
 * winning lists in meta_<game>.json (shipped with stage_web --extras, never in git; no player or event names).
 * Winning lists only: this shows what winners look like, not what makes a list win.
 */
(function(root){
  "use strict";
  const VERSION="winmix.v1";
  const GROUPS={damage:["hammer","ranged"],mobile:["harasser","skirmisher"],hold:["holder","anvil"],screen:["screen"],support:["support"],transport:["transport"]};
  const GROUP_LABEL={damage:"Damage (hammer + ranged)",mobile:"Mobile (harasser + skirmisher/action)",hold:"Hold (objective holder + anvil)",screen:"Screen",support:"Support",transport:"Transport"};
  const COUNT_LABEL={units:"Units (leaders not counted)",models:"Models",oc:"Total Objective Control",cheap:"Units ≤100 pts before attachments"};
  const COUNTS=Object.keys(COUNT_LABEL), SHARES=Object.keys(GROUPS);
  const CHEAP=100, TARGET_PTS=2000;
  const r3=v=>Math.round(v*1000)/1000;

  // Historical v1 summaries counted the bodyguard price alone. Keep that
  // statistic comparable and surface the independent budget separately.
  function affordableGroups(rows){
    const prices=new Map();
    for(const [i,x] of rows.entries()){
      if(!(x?.pts>0) || (x.group==null && ["leader","support","bodyguard"].includes(x.ldr)))return null;
      const key=x.group==null?"row:"+i:"group:"+x.group;
      prices.set(key,(prices.get(key)||0)+Number(x.pts));
    }
    return [...prices.values()].filter(v=>v<=CHEAP).length;
  }
  function detKey(dets){
    const a=Array.isArray(dets)?dets:String(dets||"").split(/\s*\+\s*/);
    return a.map(d=>String(d).trim().toLowerCase().replace(/’/g,"'")).filter(Boolean).sort().join(" + ");
  }
  function focus(p){
    const values=SHARES.filter(k=>p.share[k]>0).sort((a,b)=>p.share[b]-p.share[a]);
    return values.filter(k=>p.share[k]===p.share[values[0]]).join(" + ");
  }
  // Match only explicit rules versions. Neither collection nor event date proves a patch.
  function cohort(P,same,{dets,patch}){
    const det=detKey(dets), lead=focus(P);
    const formation=det?same.filter(x=>detKey(x.detachments)===det):[];
    const peers=formation.filter(x=>patch && x.patch===patch && lead && focus(x.profile)===lead);
    const medians=peers.length>=4?Object.fromEntries(SHARES.map(k=>[k,quartiles(peers.map(x=>x.profile.share[k])).median])):null;
    return {det,lead,patch,formation:formation.length,matched:peers.length,medians};
  }
  function peerText(C){
    const x=C.peer;
    const prefix="Historical pool across factions · "+C.n+" winning lists, "+C.same.length+" for "+C.faction+". ";
    if(!x.det)return prefix+"Select the detachments to narrow the comparison.";
    const count=x.formation+" with the same detachments. "+x.matched+" also match the rules version "+(x.patch||"unknown")+" and largest role share ("+(x.lead||"unknown")+"). ";
    return prefix+count+(x.medians?"Use that mix as a comparison only.":"Fewer than four verified matches. Only the broader pool has quartiles here.");
  }

  // rows: [{name, n, pts, role, oc, ldr}] where ldr is the unit's attached role ("leader", "support", "bodyguard" or null)
  function profile(rows){
    const independentCheap=affordableGroups(rows||[]);
    rows=(rows||[]).filter(x=>x&&x.pts>0);
    if(!rows.length)return null;
    const pts=rows.reduce((t,x)=>t+x.pts,0), share={};
    for(const g of SHARES)share[g]=0;
    for(const x of rows){const g=SHARES.find(k=>GROUPS[k].includes(x.role));if(g)share[g]+=x.pts/pts;}
    const units=rows.filter(x=>x.ldr!=="leader"&&x.ldr!=="support");
    return {pts,units:units.length,models:rows.reduce((t,x)=>t+(x.n||0),0),oc:rows.reduce((t,x)=>t+(x.oc||0),0),
      independentCheap,cheap:units.filter(x=>x.pts<=CHEAP).length,share:Object.fromEntries(SHARES.map(g=>[g,r3(share[g])]))};
  }
  function quartiles(xs){
    const s=[...xs].sort((a,b)=>a-b),n=s.length;if(!n)return null;
    const at=p=>{const i=(n-1)*p,lo=Math.floor(i),hi=Math.ceil(i);return r3(s[lo]+(s[hi]-s[lo])*(i-lo));};
    return {q1:at(0.25),median:at(0.5),q3:at(0.75),min:s[0],max:s[n-1]};
  }
  // lists: [{faction, record, detachments, disposition, rows, missed}] -> the summary file's content
  function summarize(lists,meta={}){
    const used=[],skipped=[];
    for(const L of lists){
      const P=profile(L.rows), miss=(L.missed||[]).length;
      if(!P||P.pts<1900||P.pts>2050||miss>2){skipped.push({faction:L.faction,reason:!P?"no units matched":miss>2?"lines not matched":"points outside 1,900-2,050"});continue;}
      used.push({faction:L.faction,patch:L.patch||"",record:L.record||"",detachments:L.detachments||[],disposition:L.disposition||"",profile:P});
    }
    const dist={};
    for(const k of COUNTS)dist[k]=quartiles(used.map(u=>u.profile[k]));
    for(const g of SHARES)dist[g]=quartiles(used.map(u=>u.profile.share[g]));
    const values={};
    for(const k of COUNTS)values[k]=used.map(u=>u.profile[k]).sort((a,b)=>a-b);
    for(const g of SHARES)values[g]=used.map(u=>u.profile.share[g]).sort((a,b)=>a-b);
    const none={};for(const g of SHARES)none[g]=used.filter(u=>u.profile.share[g]<0.01).length;
    return {version:VERSION,game:meta.game||"40k",source:meta.source||"",collected:meta.collected||"",n:used.length,total:lists.length,skipped:skipped.length,
      dist,values,none,lists:used};
  }
  // share of the winning lists with a strictly lower value
  function percentile(v,xs){return xs&&xs.length?Math.round(100*xs.filter(x=>x<v-1e-9).length/xs.length):null;}
  function compare(P,S,faction,options={}){
    if(!P||!S||!S.n)return null;
    const scale=P.pts>0?TARGET_PTS/P.pts:1, scaled=Math.abs(P.pts-TARGET_PTS)>50;
    const rows=[];
    for(const k of COUNTS){const v=k==="cheap"?P[k]:r3(P[k]*(scaled?scale:1));rows.push(row(k,COUNT_LABEL[k],v,S.dist[k],S.values[k],false));}
    for(const g of SHARES)if(!(S.game==="aos"&&g==="transport"))rows.push(row(g,GROUP_LABEL[g],P.share[g],S.dist[g],S.values[g],true,S.none[g]));
    // faction may be a list of factions: a combined army (AoS Orruk Warclans = Ironjawz + Kruleboyz) shows the
    // winners of each part, labelled by faction, under options.combined (the army's name).
    const parts=Array.isArray(faction)?faction:[faction];
    const same=(S.lists||[]).filter(u=>parts.includes(u.faction));
    const label=parts.length>1?parts.join(" + "):parts[0];
    return {version:VERSION,game:S.game||"40k",pts:P.pts,scaled,rows,n:S.n,skipped:S.skipped,total:S.total,collected:S.collected,source:S.source,faction:label,parts,combined:parts.length>1?(options.combined||null):null,same,independentCheap:P.independentCheap,peer:cohort(P,same,options)};
  }
  function row(key,label,value,d,xs,share,none){
    const p=percentile(value,xs), above=xs&&xs.length?Math.round(100*xs.filter(x=>x>value+1e-9).length/xs.length):null;
    const flag=!d?null:value<d.q1-1e-9?"low":value>d.q3+1e-9?"high":null;
    return {key,label,value,share,q1:d?d.q1:null,median:d?d.median:null,q3:d?d.q3:null,pct:p,above,flag,none:none??null};
  }
  const fmt=(r,v)=>v==null?"?":r.share?Math.round(v*100)+"%":String(Math.round(v));
  function flagText(r,n){
    if(!r.flag)return null;
    const p=r.pct;
    if(r.flag==="low")return `${r.label} ${fmt(r,r.value)}: lower than ${r.above}% of winning lists`+(r.share&&r.none!=null&&r.value<0.01?` (${r.none} of ${n} winners also have none)`:"")+".";
    return `${r.label} ${fmt(r,r.value)}: higher than ${p}% of winning lists.`;
  }
  function html(C,esc){
    if(!C)return '<p class="src">Not available: the winning-list summary is not loaded or this list has no matched units.</p>';
    const flags=C.rows.map(r=>flagText(r,C.n)).filter(Boolean);
    const peer=C.peer.medians, matched=r=>peer && r.share?fmt(r,peer[r.key]):"—";
    const scope=peerText(C);
    const tr=C.rows.map(r=>`<tr><td>${esc(r.label)}</td><td><b>${fmt(r,r.value)}</b></td><td>${fmt(r,r.q1)}</td><td>${fmt(r,r.median)}</td><td>${fmt(r,r.q3)}</td><td>${r.pct==null?"?":r.pct+"%"}</td>${peer?`<td>${matched(r)}</td>`:""}</tr>`).join("");
    const multi=(C.parts||[]).length>1;
    const combinedNote=multi?`<p class="src">${esc(C.combined||"This army")} combines ${esc(C.parts.join(" and "))} units; the data files winning lists under each part, so these are single-part lists, shown as examples of each half.</p>`:"";
    const same=C.same.length?`<b>${esc(C.faction)} winning lists in the data</b> <span class="gtag t-list">List</span>${combinedNote}<ul class="plan">${C.same.map(u=>`<li>${multi?esc(u.faction)+" · ":""}${esc(u.record)} · ${esc([...u.detachments,u.disposition].filter(Boolean).join(", "))}: ${u.profile.units} units, OC ${u.profile.oc}; damage ${Math.round(u.profile.share.damage*100)}%, mobile ${Math.round(u.profile.share.mobile*100)}%, hold ${Math.round(u.profile.share.hold*100)}%, screen ${Math.round(u.profile.share.screen*100)}%</li>`).join("")}</ul><p class="src">Examples only: ${C.same.length} list${C.same.length>1?"s":""} cannot show a faction trend.</p>`:"";
    return `<p>${esc(scope)}</p>
      <p class="src">Largest points share is only a rough guide to style. Missing patch data stays unverified. ${C.independentCheap!=null?`Grouping attached units leaves ${C.independentCheap} at 100 pts or less at measured prices. Check equipment and upgrades before counting them as spare scorers.`:"Combined low-cost unit count unavailable."}</p>
      ${flags.length?`<b>Outside the middle half of winners</b><ul class="plan">${flags.map(f=>`<li>${esc(f)}</li>`).join("")}</ul>`:`<p>Every measure is inside the middle half of winning lists.</p>`}
      <div class="scroll"><table><thead><tr><th>Measure</th><th>This list</th><th>Winners: bottom quarter</th><th>Median</th><th>Top quarter</th><th>Winners below this list</th>${peer?`<th>Matched median (n=${C.peer.matched})</th>`:""}</tr></thead><tbody>${tr}</tbody></table></div>
      ${same}
      <p class="src">${C.n} winning lists (${esc(C.source)}, collected ${esc(C.collected)}); ${C.skipped} of ${C.total} left out because they did not parse cleanly or were not 1,900-2,050 pts. ${C.scaled?`This list is ${C.pts} pts, so its unit, model and Objective Control counts are scaled to 2,000; the 100-pt unit count and the shares are not. `:""}Roles are each unit's best role from Unit review's scorer against reference units, measured from the datasheets, not how a player uses the unit. Winning lists only: this shows what winners look like, not what makes a list win.</p>`;
  }
  function factsBlock(C,name){
    if(!C)return "";
    const line=r=>`${r.label}: ${fmt(r,r.value)} (winners ${fmt(r,r.q1)} / ${fmt(r,r.median)} / ${fmt(r,r.q3)}; higher than ${r.pct}% of them)`;
    return `WINNING-LIST MIX: ${name} (role mix of this list against ${C.n} real winning tournament lists; tag [Data]. Winning lists only, so this describes what winners look like, not what makes a list win; roles are the page's measured best role per unit, not intent.${C.scaled?` This list is ${C.pts} pts; unit, model and OC counts scaled to 2,000.`:""})
${peerText(C)} Historical summary collected ${C.collected || "on an unknown date"}.
${C.rows.map(line).join("\n")}
Use it in "identity" only as a comparison ("light on mobile units compared with winning lists"); do not tell the player to copy winners, and keep any number you quote exactly as given here.`;
  }
  // claim check: Pip calling a group light/heavy against the measured percentile
  const WORDS={damage:"damage|killing power|firepower",mobile:"mobile|fast units|speed|action units",hold:"holding|objective holders|holders|anvils?",screen:"screens?|screening",support:"support",oc:"objective control|\\bOC\\b"};
  function checkClaims(text,C){
    if(!C||!text)return [];
    const out=[],t=String(text);
    for(const [k,w] of Object.entries(WORDS)){
      const r=C.rows.find(x=>x.key===k);if(!r||r.pct==null)continue;
      const lo=new RegExp(`(light|low|thin|short|lacks?|few|little|no)\\s+(on\\s+|in\\s+)?(${w})`,"i"), hi=new RegExp(`(heavy|lots of|plenty of|high|strong)\\s+(on\\s+|in\\s+)?(${w})`,"i");
      if(lo.test(t)&&r.pct>=50&&!(r.share&&r.value<0.01))out.push({key:k,text:`Calls the list light on ${r.label.toLowerCase()}, but it is higher than ${r.pct}% of winning lists.`});
      if(hi.test(t)&&r.pct<50)out.push({key:k,text:`Calls the list heavy on ${r.label.toLowerCase()}, but ${r.above}% of winning lists have more.`});
    }
    return out;
  }
  function claimsHtml(list,esc){
    if(!list)return "";
    return list.length?`<p class="src"><b>Winning-list check:</b> ${list.length} claim${list.length>1?"s":""} to treat with care</p><ul class="plan">${list.map(x=>`<li>${esc(x.text)}</li>`).join("")}</ul>`:`<p class="src"><b>Winning-list check:</b> no contradiction found.</p>`;
  }
  const API={VERSION,GROUPS,profile,quartiles,summarize,percentile,compare,html,factsBlock,checkClaims,claimsHtml,flagText};
  if(typeof module!=="undefined"&&module.exports)module.exports=API;else root.WHWinMix=API;
})(typeof window!=="undefined"?window:globalThis);
