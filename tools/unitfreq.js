// Aggregate real tournament lists into per-army unit, loadout and attachment counts (no player or event data kept).
const fs=require('fs'),LP=require('./app/listparse.js');
const IDX=JSON.parse(fs.readFileSync('app/rules/index.json'))['40k'].factions;
const CH=['Blood Angels','Dark Angels','Space Wolves','Black Templars','Deathwatch','Ultramarines','Salamanders','Imperial Fists','Iron Hands','Raven Guard','White Scars'];
const norm=s=>String(s).toLowerCase().replace(/[’`]/g,"'").replace(/[^a-z0-9' ]+/g,' ').replace(/\s+/g,' ').trim();
const base=w=>norm(String(w.name).split(/\s+[–-]\s+/)[0]);
function weaponFor(ws,name){const nm=norm(name).replace(/s$/,'');const ex=ws.find(w=>base(w)===nm||base(w)===norm(name));if(ex)return base(ex);const near=ws.filter(w=>base(w)&&(nm.includes(base(w))||base(w).includes(nm))).sort((a,b)=>Math.abs(base(a).length-nm.length)-Math.abs(base(b).length-nm.length));return near.length?base(near[0]):null;}
const R={};const rules=id=>R[id]||(R[id]=JSON.parse(fs.readFileSync('app/rules/40k/'+id+'.json')));
const D=JSON.parse(fs.readFileSync(process.argv[2]));const out={};let tot=0;
for(const ev of Object.values(D))for(const t of Object.values(ev)){
  const seg=t.split('\n')[0].split(' - '); let fac=(seg[1]||'').split(' / ')[0].trim(); if(seg[0].includes('/')) fac=seg[0].split('/')[1].trim();
  if(/Imperial Knights/.test(fac)) fac='Imperial Knights';
  let chapter=null,f=IDX.find(x=>norm(x.faction)===norm(fac));
  if(!f&&CH.includes(fac)){chapter=fac;f=IDX.find(x=>x.id==='SM');} if(!f&&fac==='Space Marines') f=IDX.find(x=>x.id==='SM');
  if(!f) continue;
  let r=rules(f.id); if(chapter) r={...r,units:r.units.filter(u=>!u.keywords.some(k=>CH.filter(c=>c!==chapter).includes(k)))};
  const res=LP.parse(r,t,'40k'); const key=chapter||f.faction.replace('’',"'");
  const o=out[key]||(out[key]={lists:0,units:{},loadouts:{},pairs:{},leaderUses:{}}); o.lists++; tot++;
  for(const n of new Set(res.found.map(e=>e.unit.name))) o.units[n]=(o.units[n]||0)+1;
  for(const e of res.found){
    // loadout signature: weapon -> total count across the unit, mapped to datasheet weapon names
    const c={}; let any=false;
    for(const g of e.wargear||[]){const m=String(g).match(/^\s*(\d+)\s*x?\s+(.+)$/i); const w=weaponFor(e.unit.weapons||[], m?m[2]:g); if(!w) continue; c[w]=(c[w]||0)+(m?+m[1]:1); any=true;}
    if(!any) continue;
    const sig=e.models+'|'+Object.keys(c).sort().map(k=>c[k]+'x '+k).join(', ');
    const L=o.loadouts[e.unit.name]||(o.loadouts[e.unit.name]={}); L[sig]=(L[sig]||0)+1;
  }
  for(const B of res.found.filter(e=>e.role==='bodyguard')) for(const L of res.found.filter(x=>x!==B&&x.group===B.group&&x.role!=='bodyguard')){
    const P=o.pairs[L.unit.name]||(o.pairs[L.unit.name]={}); P[B.unit.name]=(P[B.unit.name]||0)+1; }
  for(const L of res.found.filter(e=>(e.unit.leads||[]).length)) o.leaderUses[L.unit.name]=(o.leaderUses[L.unit.name]||0)+1;
}
// keep the top loadouts per unit and size (at least 2 lists), sorted
for(const o of Object.values(out)){
  o.units=Object.fromEntries(Object.entries(o.units).sort((a,b)=>b[1]-a[1]));
  for(const [u,L] of Object.entries(o.loadouts)){ const by={}; for(const [sig,n] of Object.entries(L)){const [m,g]=sig.split('|');(by[m]||(by[m]=[])).push({gear:g,n});}
    for(const m in by){by[m].sort((a,b)=>b.n-a.n); const tot=by[m].reduce((t,x)=>t+x.n,0); by[m]={lists:tot,top:by[m].filter(x=>x.n>=2).slice(0,3)}; if(!by[m].top.length) delete by[m];}
    if(Object.keys(by).length) o.loadouts[u]=by; else delete o.loadouts[u]; }
}
fs.writeFileSync('app/unitfreq_40k.json',JSON.stringify({source:'Tabletop Herald 11th-edition event lists, collected 2026-11-29: counts of units, loadouts and leader attachments only (no player or event data)',lists:tot,factions:out}));
const am=out['Astra Militarum'];console.log('lists',tot,'size',fs.statSync('app/unitfreq_40k.json').size);
console.log(JSON.stringify(am.loadouts['Kasrkin']),'\n',JSON.stringify(am.pairs['Militarum Tempestus Command Squad']),JSON.stringify(am.pairs['Commissar Yarrick']),am.leaderUses['Commissar Yarrick']);
console.log(JSON.stringify(out['Space Marines'].pairs['Captain']));
