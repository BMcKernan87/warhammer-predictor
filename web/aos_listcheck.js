/* Age of Sigmar list check (General's Handbook 2026-27 army composition, our own summary of the core rules page
 * read 2026-12-17): regiments, the general, reinforced and UNIQUE units, enhancements, auxiliary units and points.
 *   - 1 to 5 regiments, each led by 1 HERO with up to 3 non-HERO units (the general's regiment up to 4); the
 *     units must be ones the leader's battle profile allows (warscroll regiment_options: "0-1 X", "Any X",
 *     where X is a unit keyword, the faction, or a role a HERO's notes say it can join as);
 *   - a WARMASTER must be the general, and the general leads a regiment;
 *   - reinforced: not a 1-model unit, not UNIQUE, not a unit whose notes say it cannot be reinforced;
 *   - UNIQUE units once, never with an enhancement; one enhancement per table, never the same one twice,
 *     never two of a type on one unit;
 *   - auxiliary units: +20 points for each after the first, cumulative.
 * Regiments are read from the list's "General's Regiment" / "Regiment N" / "Auxiliary Units" headers
 * (listparse.js e.regiment). Without them the regiment checks are skipped and the page says so.
 * Regiments of Renown (core rules 3.5): one per army unless its notes say otherwise; a unit in one can't be the general,
 * even a WARMASTER. A regiment named on one line is checked against the army's rules file, whose Regiment of Renown
 * rows are the armies that may take it (rules_build copies the home row's points); units listed under it are not checked.
 */
(function(root){
  "use strict";
  const VERSION="aos-listcheck.v1";
  const up=s=>String(s||"").toUpperCase().replace(/[’']/g,"'").replace(/\s+/g," ").trim();
  const sing=s=>up(s).replace(/IES$/,"Y").replace(/S$/,"");
  const kws=u=>(u&&u.keywords||[]).map(up);
  const isHero=u=>kws(u).includes("HERO");
  const isStatic=u=>/faction terrain|manifestation|endless spell/i.test(u&&u.role||"")||kws(u).includes("FACTION TERRAIN")||kws(u).includes("MANIFESTATION");
  const num=x=>{const v=parseInt(String(x??"").replace(/[^\d-]/g,""));return Number.isFinite(v)?v:null;};

  // "0-1 %000013868Deathrattle Overseer%, Any %000004657Soulblight Gravelords%" -> [{min,max,label}]
  function options(u){
    const out=[];
    for(const part of String(u&&u.regiment_options||"").split(/,\s*(?=(?:\d+(?:-\d+)?|Any)?\s*%)/i)){
      // "%000021953The Shadow Queen% (required)": exactly one, and the regiment must have it
      const q=part.trim().match(/^%\d*([^%]+)%\s*\(required\)$/i);if(q){out.push({min:1,max:1,label:q[1].trim(),required:true});continue;}
      const m=part.trim().match(/^(Any|\d+(?:-\d+)?)\s*%\d*([^%]+)%$/i);if(!m)continue;
      const r=/^any$/i.test(m[1])?[0,Infinity]:m[1].includes("-")?m[1].split("-").map(Number):[0,+m[1]];
      out.push({min:r[0],max:r[1],label:m[2].trim()});
    }
    return out;
  }
  // the keywords a non-HERO unit offers for regiments: its battle-profile words ("Daemon, Infantry") and its keywords
  function profileWords(u){return isHero(u)?[]:String(u&&u.regiment_options||"").split(/,\s*/).filter(x=>x&&!/%/.test(x)).map(up);}
  function joinsAs(u){const m=String(u&&u.notes||"").match(/can join an eligible regiment as (?:an? )?([^.\n]+)/i);return m?up(m[1]):null;}
  function fits(unit,opt,faction){
    const L=up(opt.label),ls=sing(opt.label);
    if(up(unit.name)===L)return true;
    if(isHero(unit))return joinsAs(unit)===L||joinsAs(unit)&&sing(joinsAs(unit))===ls;
    if(faction&&up(faction)===L)return true;
    return [...kws(unit),...profileWords(unit)].some(k=>k===L||sing(k)===ls);
  }
  // Each unit fills exactly one slot. Drafts in the list creator can leave slots open.
  function assign(units,opts,faction,{partial=false}={}){
    const used=opts.map(()=>0),pick=new Array(units.length).fill(-1);
    const choices=units.map(u=>opts.flatMap((o,k)=>fits(u,o,faction)?[k]:[]));
    const counts=opts.map((o,k)=>({o,n:choices.filter(c=>c.includes(k)).length}));
    const none=units.filter((u,i)=>!choices[i].length);
    const missing=partial?[]:counts.filter(x=>x.n<x.o.min);
    const go=i=>{
      if(!partial&&opts.reduce((n,o,k)=>n+Math.max(0,(o.min||0)-used[k]),0)>units.length-i)return false;
      if(i===units.length)return true;
      for(const k of choices[i]){
        if(used[k]>=opts[k].max)continue;
        used[k]++;pick[i]=k;
        if(go(i+1))return true;
        used[k]--;
      }
      pick[i]=-1;return false;
    };
    if(!none.length&&!missing.length&&go(0))return {ok:true,pick};
    return {ok:false,none,missing,limited:none.length?null:counts.filter(x=>x.n>x.o.max)};
  }

  function check(found,rules,opts={}){
    const issues=[],notes=[],faction=opts.faction||(rules&&rules.faction)||"";
    const list=(found||[]).filter(e=>e&&e.unit);
    if(!list.length)return {version:VERSION,issues,notes,regiments:[],auxiliary:0,surcharge:0};
    const fielded=list.filter(e=>!isStatic(e.unit));
    const marked=fielded.some(e=>e.regiment!=null);
    const regs=new Map();for(const e of fielded)if(typeof e.regiment==="number")(regs.get(e.regiment)||regs.set(e.regiment,[]).get(e.regiment)).push(e);
    const aux=fielded.filter(e=>e.regiment==="aux"),ror=fielded.filter(e=>e.regiment==="ror");
    const generals=list.filter(e=>e.warlord);
    // ---- the general
    if(!generals.length)notes.push("No general marked in the list.");
    if(generals.length>1)issues.push(`${generals.length} units are marked as the general; pick one.`);
    const warmasters=list.filter(e=>kws(e.unit).includes("WARMASTER")&&e.regiment!=="ror");
    for(const g of generals)if(g.regiment==="ror")issues.push(`${g.unit.name} is in a Regiment of Renown, so it can't be your general.`);
    if(warmasters.length&&generals.length===1&&!kws(generals[0].unit).includes("WARMASTER"))issues.push(`${warmasters[0].unit.name} is a WARMASTER, so it must be your general.`);
    if(generals.length===1&&!isHero(generals[0].unit))issues.push(`${generals[0].unit.name} is not a HERO and can't be the general.`);
    // ---- regiments
    const out=[];
    if(!marked)notes.push("Regiments are not marked in the list (no \"Regiment 1\" style headers), so regiment rules were not checked.");
    else{
      for(const e of fielded)if(e.regiment==null)issues.push(`${e.models>1?e.models+" ":""}${e.unit.name} has no placement. Move the unit under a regiment header or list it under Auxiliary Units.`);
      if(regs.size<1)issues.push("No regiment: an army needs at least 1.");
      if(regs.size>5)issues.push(`${regs.size} regiments: at most 5.`);
      for(const [n,es] of [...regs.entries()].sort((a,b)=>a[0]-b[0])){
        const units=es,heroes=units.filter(e=>isHero(e.unit));
        const leader=heroes[0]||null,general=es.some(e=>e.warlord);
        const rest=units.filter(e=>e!==leader),limit=general?4:3;
        const R={n,leader:leader?leader.unit.name:null,general,units:rest.map(e=>e.unit.name),limit};
        out.push(R);
        if(!leader){issues.push(`Regiment ${n} has no HERO to lead it.`);continue;}
        if(rest.length>limit){issues.push(`Regiment ${n} (${leader.unit.name}) has ${rest.length} units; at most ${limit}${general?" in the general's regiment":""}.`);continue;}
        // a combined army (Orruk Warclans) can hold the same HERO once per sub-faction with different options: any one may lead
        const alts=[leader.unit,...((rules&&rules.units)||[]).filter(u=>u!==leader.unit&&u.name===leader.unit.name)].filter(u=>options(u).length);
        if(!alts.length){notes.push(`${leader.unit.name}: its regiment options are not in the rules data, so its units were not checked.`);continue;}
        let A=null,O=null;for(const L of alts){const o=options(L),a=assign(rest.map(e=>e.unit),o,faction);if(!A||a.ok){A=a;O=o;}if(a.ok)break;}
        if(!A.ok){
          if(A.none.length)for(const u of A.none)issues.push(isHero(u)?`${u.name} is a HERO in ${leader.unit.name}'s regiment, and that regiment can't take it; it needs its own regiment.`:`${u.name} can't join ${leader.unit.name}'s regiment (it takes ${O.map(o=>(o.max===Infinity?"any ":o.min+"-"+o.max+" ")+o.label).join(", ")}).`);
          for(const {o} of A.missing)issues.push(`${leader.unit.name}'s regiment must include ${o.required?"":"at least "+o.min+" "}${o.label}.`);
          if(!A.none.length&&!A.missing.length&&!A.limited.length)issues.push(`${leader.unit.name}'s regiment needs separate units for each required slot (${O.filter(o=>o.min).map(o=>o.min+" "+o.label).join(", ")}).`);
          for(const x of A.limited||[])issues.push(`${leader.unit.name}'s regiment can take at most ${x.o.max} ${x.o.label}; the list has ${x.n}.`);
        }
      }
      for(const g of generals)if(typeof g.regiment!=="number")issues.push(`The general (${g.unit.name}) must lead a regiment.`);
      else{const R=out.find(r=>r.n===g.regiment);if(R&&R.leader!==g.unit.name)issues.push(`The general (${g.unit.name}) must lead its regiment, not join ${R.leader}'s.`);}
      for(const e of aux)if(isHero(e.unit)&&options(e.unit).some(o=>o.min>0))issues.push(`${e.unit.name} has compulsory regiment options and can't be an auxiliary unit.`);
      const named=ror.filter(e=>/regiment of renown/i.test(e.unit.role||""));
      if(named.length>1&&!named.some(e=>/more than one/i.test(e.unit.notes||"")))issues.push(`${named.length} Regiments of Renown: an army can include only 1.`);
      for(const e of named)if(e.ally)issues.push(`${e.unit.name} is a Regiment of Renown that ${faction||"this army"} can't take.`);
      if(ror.length>named.length)notes.push("Units listed under the Regiment of Renown are not checked; name the regiment itself to check it.");
    }
    // ---- reinforced and UNIQUE
    const counts={};
    for(const e of list){
      const u=e.unit,size=num(u.stats&&u.stats.UnitSize)||1,uniq=kws(u).includes("UNIQUE");
      counts[u.name]=(counts[u.name]||0)+1;
      const reinforced=!!e.reinforced||(e.models||size)>size;
      if(e.reinforced&&size>1&&e.models!=null&&e.models<2*size)issues.push(`${u.name}: ${e.models} models marked reinforced. Choose ${size} standard or ${2*size} reinforced.`);
      if(reinforced&&size===1)issues.push(`${u.name} has a unit size of 1 and can't be reinforced.`);
      else if(reinforced&&uniq)issues.push(`${u.name} is UNIQUE and can't be reinforced.`);
      else if(reinforced&&/cannot be reinforced/i.test(u.notes||""))issues.push(`${u.name} can't be reinforced (its battle profile says so).`);
      if((e.models||size)>2*size&&size>1)issues.push(`${u.name}: ${e.models} models is more than a reinforced unit (${2*size}).`);
      if(uniq&&(e.enh||(e.enhs||[]).length))issues.push(`${u.name} is UNIQUE and can't be given an enhancement.`);
    }
    for(const [n,c] of Object.entries(counts)){const u=list.find(e=>e.unit.name===n).unit;if(c>1&&kws(u).includes("UNIQUE"))issues.push(`${n} is UNIQUE: once per army.`);}
    // ---- enhancements
    const ENH=/^(Heroic Traits|Artefacts of Power|Monstrous Traits)$/,rs=((rules&&rules.faction_rules)||[]).filter(r=>ENH.test(r.kind)||ENH.test(r.group||""));
    const key=x=>up(x).replace(/[^A-Z0-9' ]+/g," ").replace(/\s+/g," ").trim();
    const taken=[],perTable={};
    for(const e of list)for(const n of (e.enhs&&e.enhs.length?e.enhs:e.enh?[e.enh]:[])){
      const r=rs.find(x=>key(x.name)===key(n));
      if(!r){notes.push(`${n} (on ${e.unit.name}) is not a heroic trait, artefact or monstrous trait in the rules data; check the name.`);continue;}
      const table=ENH.test(r.kind)?r.kind:r.group;
      taken.push({unit:e,name:r.name,table});
    }
    const seen=new Set();for(const t of taken){if(seen.has(t.name))issues.push(`${t.name} is taken more than once.`);seen.add(t.name);}
    for(const t of taken)(perTable[t.table]||(perTable[t.table]=[])).push(t);
    for(const [tb,ts] of Object.entries(perTable))if(ts.length>1)issues.push(`${ts.length} ${tb.toLowerCase()} (${ts.map(t=>t.name).join(", ")}): one from each table, unless a rule allows more.`);
    for(const t of taken){const same=taken.filter(x=>x.unit===t.unit&&x.table===t.table);if(same.length>1&&same[0]===t)issues.push(`${t.unit.unit.name} has ${same.length} ${t.table.toLowerCase()}; a unit can't have two of the same type.`);}
    for(const t of taken)if(!isHero(t.unit.unit)&&t.table!=="Monstrous Traits")notes.push(`${t.name} is on ${t.unit.unit.name}, which is not a HERO; check the enhancement table's eligibility.`);
    // ---- auxiliary surcharge (cumulative +20 for each after the first)
    const n=aux.length,surcharge=n>1?20*n*(n-1)/2:0;
    if(n)notes.push(`${n} auxiliary unit${n>1?"s":""}${surcharge?`: +${surcharge} points surcharge included`:""}; the player with fewer auxiliary units gains 1 extra CP each battle round.`);
    return {version:VERSION,issues:[...new Set(issues)],notes:[...new Set(notes)],regiments:out,auxiliary:n,surcharge,marked};
  }

  const api={VERSION,options,fits,assign,check,joinsAs};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHAoSList=api;
})(typeof window!=="undefined"?window:globalThis);
