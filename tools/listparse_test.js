const fs=require('fs'), LP=require('./app/listparse.js');
const meta=JSON.parse(fs.readFileSync('/home/claude/work/lh/meta_parsed.json')); const idx=JSON.parse(fs.readFileSync('app/rules/index.json'));
const n=s=>LP.norm(s).replace(/s$/,'');
const SKIP=[...idx['40k'].factions.map(x=>x.faction),...idx.aos.factions.map(x=>x.faction),'Ultramarines','Blood Angels','Dark Angels','Space Wolves','Black Templars','Imperial Fists','Iron Hands','Raven Guard','Salamanders','White Scars','Deathwatch','Crimson Fists'];
const MISS=[];
let tot=0, ok=0, missedTot=0, unitsTot=0, ptsOk=0, ptsN=0, detOk=0; const worst=[];
for (const [slug,f] of Object.entries(meta)) {
  const g=f.game; let fe=idx[g].factions.find(x=>n(x.faction)===n(f.name)); let chapter=null;
  if(!fe && g==='40k'){ fe=idx[g].factions.find(x=>x.id==='SM'); chapter=f.name; }
  if(!fe){ console.log('no rules for',f.name); continue; }
  const rules=JSON.parse(fs.readFileSync(`app/rules/${g}/${fe.id}.json`)); const CH=['CSM','DG','TS','WE','EC','CD','QT']; const allyIds = g!=='40k'?[]: CH.includes(fe.id) ? ['CD','QT'] : ['AoI','QI']; const allies=allyIds.filter(i=>i!==fe.id).map(i=>JSON.parse(fs.readFileSync(`app/rules/40k/${i}.json`)));
  for (const L of f.lists) {
    tot++; const r=LP.parse(rules,L.text,g,{allies,skipNames:SKIP,missions:["Take and Hold","Priority Assets","Purge the Foe","Reconnaissance","Disruption"]});
    unitsTot+=r.found.length; missedTot+=r.missed.length;
    const tm=L.text.match(/\(([\d,]+) points\)|([\d,]+)\/2000 pts/i); const total=tm?+(tm[1]||tm[2]).replace(',',''):null;
    const sum=r.found.reduce((t,e)=>t+(e.pts||0),0);
    if(total && sum){ptsN++; if(Math.abs(sum-total)<=25) ptsOk++; else worst.push([slug, total, sum, r.found.filter(e=>!e.pts).map(e=>e.line).slice(0,3)]);}
    const hdrDets=L.header.slice(1).filter(x=>!/Take and Hold|Priority|Purge|Recon|Disruption/.test(x));
    if (hdrDets.every(d=>r.dets.some(x=>LP.norm(x)===LP.norm(d)))) detOk++;
    if(r.missed.length) r.missed.forEach(m=>MISS.push(slug+" | "+m.slice(0,80)));
  }
}
console.log({lists:tot, units:unitsTot, missedLines:missedTot, pointsChecked:ptsN, pointsMatch:ptsOk, detsAllFound:detOk});
console.log(worst.slice(0,25).map(x=>JSON.stringify(x)).join('\n'));
console.log(MISS.length); const c={}; MISS.forEach(m=>c[m]=(c[m]||0)+1); console.log(Object.entries(c).sort((a,b)=>b[1]-a[1]).slice(0,60).map(x=>x[1]+" "+x[0]).join("\n"));
