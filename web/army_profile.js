/* "How this list functions": matchup-independent measures of ONE list, computed by the page, for Pip's
 * per-army identity (how the army works in any matchup) and for the claim check on it.
 * Damage is measured against three stated reference targets and durability against two stated reference
 * weapons (not any faction's units), with the same exact kernel and conventions as Army breakdown:
 * one activation, better of shooting or fighting, quantified leader buffs only, no cover or stratagems.
 * Speed, reserves, Objective Control and role tags come from the datasheets. Nothing here uses the
 * opponent, tournament data or player data. 40K only (the kernel's 40K profiles).
 * Depends on WHArmyBreakdown (unit groups, weapons, leader buffs, role tags, threat ranges) and WHCalc.
 */
(function(root){
  "use strict";
  const VERSION="army-profile.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const AB=()=>near("./army_breakdown.js","WHArmyBreakdown"),CALC=()=>near("./calc.js","WHCalc");
  const SHARE=0.25; // a kill piece removes 25%+ of a reference target's wounds in one activation (as Army breakdown)
  const tgt=(t,sv,w,n,kw,inv=null)=>({toughness:t,save:sv,invuln:inv,wounds:w,models:n,modelWounds:Array(n).fill(w),fnp:null,dr:0,halve:false,keywords:kw,def:{}});
  const REF_TARGETS=[
    {id:"horde",label:"Light infantry",desc:"10 models, T3, Sv5+, W1, INFANTRY",target:tgt(3,5,1,10,["INFANTRY"])},
    {id:"elite",label:"Elite infantry",desc:"5 models, T4, Sv3+, W2, INFANTRY",target:tgt(4,3,2,5,["INFANTRY"])},
    {id:"armour",label:"Armour",desc:"1 model, T10, Sv3+, W12, VEHICLE",target:tgt(10,3,12,1,["VEHICLE"])}];
  const REF_WEAPONS=[
    {id:"small",label:"Small arms",desc:"BS3+, S4, AP-1, D1",raw:{name:"Reference small arms",range:'24"',A:"1",skill:"3",S:"4",AP:"-1",D:"1",type:"Ranged",abilities:""}},
    {id:"heavy",label:"Anti-tank",desc:"BS3+, S12, AP-3, D6",raw:{name:"Reference anti-tank",range:'48"',A:"1",skill:"3",S:"12",AP:"-3",D:"6",type:"Ranged",abilities:""}}];
  const r3=v=>v==null||!Number.isFinite(v)?null:Math.round(v*1000)/1000;
  const f1=v=>v==null||!Number.isFinite(v)?"?":(Math.round(v*10)/10).toString();
  const pct=v=>v==null||!Number.isFinite(v)?"?":Math.round(v*100)+"%";
  const sum=a=>a.reduce((t,x)=>t+(x||0),0);

  function compute(match,deps={}){
    const A=AB(),C=deps.calc||CALC();
    if(!A||!C)throw new Error("army profile needs WHArmyBreakdown and WHCalc");
    const d={...deps,calc:C},cache=deps.cache||new Map();
    const U=A.unitFacts(match||{found:[]},d);
    if(!U.length)return null;
    const defs=REF_TARGETS.map(r=>({...r,def:{status:"exact",target:r.target,wounds:C.totalWounds(r.target),key:"ref:"+r.id}}));
    const weapons=REF_WEAPONS.map(r=>({...r,weapon:C.parseWeapon(r.raw,"40k")}));
    const roles=A.roleCoverage(U,[]).units;
    const thr=A.threats(U,"A",null,d,[]).rows;
    const totalPts=U.every(u=>u.points!=null)?sum(U.map(u=>u.points)):null;
    const units=U.map(u=>{
      const dmg={};
      for(const r of defs){const v=A.volleyDamage(u,u.members,r.def,d,cache);dmg[r.id]={ranged:r3(v.ranged),melee:r3(v.melee),best:r3(v.best),share:r3(v.share)};}
      let absorbs={},flagged=null;
      if(u.defence.status==="flagged")flagged=u.defence.reason;
      else for(const w of weapons){
        const k="prof|"+u.id+"|"+u.name+"|"+w.id;
        let x=cache.get(k);
        if(x===undefined){try{const t=C.toDestroy(w.weapon,u.defence.target,"40k",{},{per:"attack"});x={value:r3(t.effectiveWounds),lowerBound:t.status==="lower-bound"};}catch(e){x={value:null,lowerBound:false};}cache.set(k,x);}
        absorbs[w.id]=x;
      }
      const t=thr.find(r=>r.id===u.id)||{};
      const rl=roles.find(r=>r.id===u.id)||{tags:{},why:{}};
      const leaders=u.G.bodyguard?u.G.characters.map(c=>c.unit.name):[];
      const buffs=u.G.bodyguard?u.G.characters.flatMap(c=>A.leaderBuffs(c.unit)):[];
      const aur=u.members.flatMap(e=>(e.unit?.abilities||[]).filter(a=>/\(aura\)/i.test(a.name||"")).map(a=>String(a.name).replace(/\s*\(aura\)\s*/i,"")));
      return {id:u.id,name:u.name,points:u.points,pointsShare:totalPts&&u.points!=null?r3(u.points/totalPts):null,models:u.models,oc:u.oc,
        move:u.move,shoot:t.shoot??null,charge50:t.charge50??null,deploy:u.deploy||null,deepStrike:u.deepStrike,scouts:u.scouts,infiltrators:u.infiltrators,
        character:u.character,vehicleOrMonster:u.vehicleOrMonster,tags:Object.keys(rl.tags),why:rl.why,dmg,absorbs,durabilityFlag:flagged,
        wounds:u.defence.status==="flagged"?null:u.defence.wounds,partial:u.defence.status==="partial",
        bodyguard:u.G.bodyguard?.unit.name,leaders,buffs:buffs.flatMap(b=>b.quantified),unquantified:buffs.flatMap(b=>b.unquantified),auras:aur};
    });
    // army level
    const out={},kill={};
    for(const r of REF_TARGETS){
      out[r.id]=r3(sum(units.map(u=>u.dmg[r.id].best)));
      kill[r.id]=units.filter(u=>u.dmg[r.id].share!=null&&u.dmg[r.id].share>=SHARE).map(u=>u.name);
    }
    const R=sum(units.flatMap(u=>REF_TARGETS.map(r=>u.dmg[r.id].ranged))),M=sum(units.flatMap(u=>REF_TARGETS.map(r=>u.dmg[r.id].melee)));
    const rangedShare=R+M>0?r3(R/(R+M)):null;
    // each unit's share of the army's output, averaged over the reference targets
    units.forEach(u=>{const s=REF_TARGETS.filter(r=>out[r.id]>0).map(r=>(u.dmg[r.id].best||0)/out[r.id]);u.outputShare=s.length?r3(sum(s)/s.length):null;});
    const byOutput=units.slice().sort((x,y)=>(y.outputShare||0)-(x.outputShare||0));
    const top=byOutput.slice(0,3).filter(u=>u.outputShare>0);
    const tag=t=>units.filter(u=>u.tags.includes(t)).map(u=>u.name);
    const absorbed=id=>{const v=units.map(u=>u.absorbs[id]?.value);return v.every(x=>x!=null)?r3(sum(v)):null;};
    return {version:VERSION,units,
      totals:{points:totalPts,units:units.length,models:sum(units.map(u=>u.models)),oc:units.every(u=>u.oc!=null)?sum(units.map(u=>u.oc)):null},
      output:out,killPieces:kill,rangedShare,top:top.map(u=>({name:u.name,share:u.outputShare,points:u.points})),topShare:r3(sum(top.map(u=>u.outputShare))),
      absorbed:{small:absorbed("small"),heavy:absorbed("heavy")},
      reach:{reserves:units.filter(u=>u.deploy==="reserves"||u.deepStrike).map(u=>u.name),embarked:units.filter(u=>u.deploy==="embarked").map(u=>u.name),
        prePlaced:units.filter(u=>u.scouts||u.infiltrators).map(u=>u.name),fast:units.filter(u=>u.move!=null&&u.move>=10).map(u=>u.name)},
      board:{actionDoers:tag("actionDoer"),screens:tag("screen"),holders:tag("holder"),antiTank:tag("antiTank"),antiInfantry:tag("antiInfantry")},
      synergy:units.filter(u=>u.leaders.length||u.auras.length).map(u=>({unit:u.name,bodyguard:u.bodyguard,leaders:u.leaders,buffs:u.buffs,unquantified:u.unquantified,auras:u.auras})),
      refs:{targets:REF_TARGETS.map(({id,label,desc})=>({id,label,desc})),weapons:REF_WEAPONS.map(({id,label,desc})=>({id,label,desc}))},
      scope:"One list on its own. Damage: expected wounds removed from a full-strength reference target by one activation (better of shooting or fighting), quantified leader buffs only, no cover, stratagems or detachment rules. Durability: effective wounds (damage through saves, before Feel No Pain) the unit soaks from each reference weapon. Reference profiles are generic, not any faction's units."};
  }

  // "Boyz, Boyz, Gretchin" -> "Boyz x2, Gretchin"; more than `max` distinct names -> the first ones and "and N more".
  function names(list,max=8){
    const m=new Map();for(const n of list)m.set(n,(m.get(n)||0)+1);
    const all=[...m].map(([n,k])=>k>1?n+" x"+k:n);
    return all.length>max?all.slice(0,max).join(", ")+" and "+(all.length-max)+" more":all.join(", ");
  }
  // Plain sentences the page can show, each a restatement of a computed number.
  function headlines(P){
    if(!P)return [];
    const L=[],T=P.totals,ref=id=>P.refs.targets.find(r=>r.id===id).label.toLowerCase();
    L.push(`${T.units} units, ${T.models} models${T.points!=null?", "+T.points+" pts":""}${T.oc!=null?", total Objective Control "+T.oc:""}.`);
    if(P.rangedShare!=null)L.push(`Shooting supplies ${pct(P.rangedShare)} of the list's damage potential and melee ${pct(1-P.rangedShare)} (sum of every unit's shooting and fighting volleys against the three reference targets).`);
    if(P.top.length)L.push(`Damage is concentrated in ${P.top.map(t=>t.name+" ("+pct(t.share)+")").join(", ")}: together ${pct(P.topShare)} of the list's output.`);
    L.push("Kill pieces (remove 25%+ of the target in one activation): "+P.refs.targets.map(r=>`${ref(r.id)} ${P.killPieces[r.id].length} of ${T.units} (${names(P.killPieces[r.id],6)||"none"})`).join("; ")+".");
    const R=P.reach,parts=[];
    if(R.prePlaced.length)parts.push("Scouts/Infiltrators: "+names(R.prePlaced));
    if(R.reserves.length)parts.push("Deep Strike or reserves: "+names(R.reserves));
    if(R.embarked.length)parts.push("embarked: "+names(R.embarked));
    if(R.fast.length)parts.push("Move 10\"+: "+names(R.fast));
    L.push(parts.length?"Reach: "+parts.join("; ")+".":"Reach: no Scouts, Infiltrators, Deep Strike, reserves or Move 10\"+ units; everything walks from the deployment zone.");
    const B=P.board;
    const n=(k,w)=>k+" "+w+(k===1?"":"s");
    L.push(`Board: ${n(B.actionDoers.length,"action-doer")}, ${n(B.screens.length,"screen")} (${names(B.screens)||"none"}), ${n(B.holders.length,"objective holder")} with OC 8+ (${names(B.holders)||"none"}).`);
    if(P.synergy.length)L.push("Force multipliers: "+P.synergy.map(s=>`${s.leaders.length?s.leaders.join(" + ")+" leading "+(s.bodyguard||s.unit):s.unit}${s.buffs.length?" (quantified: "+s.buffs.map(b=>b.split(": ").pop()).join(", ")+")":""}${s.auras.length?" (aura: "+s.auras.join(", ")+")":""}`).join("; ")+".");
    return L;
  }

  function factsBlock(P,name){
    if(!P)return "";
    const t=P.refs.targets,w=P.refs.weapons;
    const L=[`LIST PROFILE: ${name} (computed by the page from this list alone, ${P.version}; matchup-independent). Tag [Maths]. Reference targets: ${t.map(r=>r.label+" = "+r.desc).join("; ")}. Reference weapons: ${w.map(r=>r.label+" = "+r.desc).join("; ")}. ${P.scope}`];
    L.push(...headlines(P));
    L.push("PER UNIT (points; damage vs "+t.map(r=>r.label.toLowerCase()).join(" / ")+" as best [shooting|melee]; wounds soaked vs "+w.map(r=>r.label.toLowerCase()).join(" / ")+"; Move; shooting and 50% charge threat; tags):");
    for(const u of P.units)L.push(`- ${u.name}: ${u.points??"?"} pts${u.pointsShare!=null?" ("+pct(u.pointsShare)+")":""}; `+
      t.map(r=>`${f1(u.dmg[r.id].best)} [${f1(u.dmg[r.id].ranged)}|${f1(u.dmg[r.id].melee)}]`).join(" / ")+"; "+
      (u.durabilityFlag?"durability not computed ("+u.durabilityFlag+")":w.map(r=>f1(u.absorbs[r.id]?.value)+(u.absorbs[r.id]?.lowerBound?"+":"")).join(" / ")+(u.partial?" (bodyguard only)":""))+
      `; M${u.move??"?"}; ${u.shoot!=null?u.shoot+"\"":"–"} / ${u.charge50??"?"}"`+
      `${u.tags.length?"; "+u.tags.join(", "):""}${u.deploy?"; starts "+u.deploy:""}${u.unquantified.length?"; not quantified: "+u.unquantified.join(", "):""}.`);
    return L.join("\n");
  }

  // ---------------------------------------------------------------- claim check on Pip's identity text
  const lc=s=>String(s||"").toLowerCase();
  const mentions=(s,name)=>{const n=lc(name).trim();if(!n)return false;const t=lc(s);if(t.includes(n))return true;
    const ws=n.split(/[\s+,()]+/).filter(w=>w.length>4);return ws.some(w=>new RegExp("\\b"+w.replace(/[^a-z0-9'-]/g,"")+"\\b").test(t));};
  const ROLE_WORDS=[["antiTank",/anti[- ]?(?:tank|armou?r)/i,"anti-tank"],["antiInfantry",/anti[- ]?infantry|horde[- ]?clear\w*/i,"anti-infantry"],["screen",/\bscreen(?:s|ing|ers?)?\b/i,"screen"],["actionDoer",/\baction[- ]?(?:doers?|units?|monkeys?)\b/i,"action-doer"],["holder",/\bobjective[- ]holders?\b/i,"objective holder"]];
  const ABSENT=/\b(no|lacks?|lacking|without|missing|zero|none)\b/i;
  const SHOOTY=/\bgunline\b|\b(?:shooting|ranged|firepower)[- ](?:army|list|heavy|focused|based|centric)\b/i;
  const MELEE=/\b(?:melee|combat|close[- ]combat|assault)[- ](?:army|list|heavy|focused|based|centric)\b/i;
  function stringsOf(x,path="",out=[]){
    if(typeof x==="string")out.push({path,text:x});
    else if(Array.isArray(x))x.forEach((v,i)=>stringsOf(v,path+"["+i+"]",out));
    else if(x&&typeof x==="object")for(const [k,v] of Object.entries(x))stringsOf(v,path?path+"."+k:k,out);
    return out;
  }
  // the opponent's faction named in full (own faction's name removed first: "Space Marines" inside "Chaos Space Marines")
  const namesFaction=(s,opp,own)=>{let t=lc(s);if(own)t=t.split(lc(own).replace(/s$/,"")).join(" ");return t.includes(lc(opp).replace(/s$/,""));};
  const sentences=t=>String(t||"").split(/(?<=[.!?;])\s+|\n+/).map(s=>s.trim()).filter(Boolean);
  /* identity: Pip's {summary, engine:[{unit, job}], principles:[...]}. opponent: the other army's name, which
   * a matchup-independent identity should not need. Returns [{kind, path, text, fact}]. */
  function checkIdentity(identity,P,opts={}){
    const flags=[];if(!identity||!P)return flags;
    const names=P.units.map(u=>u.name);
    const inList=s=>P.units.some(u=>mentions(s,u.name)||u.name.split(/\s*\+\s*/).some(p=>mentions(s,p)));
    for(const [i,e] of (Array.isArray(identity.engine)?identity.engine:[]).entries()){
      if(e&&e.unit&&!inList(e.unit))flags.push({kind:"unit",path:"engine["+i+"].unit",text:String(e.unit),fact:"Not a unit in this list. Units: "+names.join(", ")+"."});
    }
    for(const {path,text} of stringsOf(identity))for(const s of sentences(text)){
      if(opts.opponent&&namesFaction(s,opts.opponent,opts.own))flags.push({kind:"matchup",path,text:s,fact:`Names the opponent (${opts.opponent}); this part should hold in any matchup.`});
      if(P.rangedShare!=null&&SHOOTY.test(s)&&!/\bnot\b|\bisn't\b/i.test(s)&&P.rangedShare<0.4)flags.push({kind:"lean",path,text:s,fact:`Shooting supplies only ${pct(P.rangedShare)} of this list's damage potential against the reference targets.`});
      if(P.rangedShare!=null&&MELEE.test(s)&&!/\bnot\b|\bisn't\b/i.test(s)&&P.rangedShare>0.6)flags.push({kind:"lean",path,text:s,fact:`Melee supplies only ${pct(1-P.rangedShare)} of this list's damage potential against the reference targets.`});
      if(ABSENT.test(s))for(const [role,re,label] of ROLE_WORDS){
        if(!re.test(s))continue;
        const have=P.units.filter(u=>u.tags.includes(role)).map(u=>u.name);
        if(have.length){flags.push({kind:"role",path,text:s,fact:`The list has ${label} units by the page's datasheet tags: ${have.join(", ")}.`});break;}
      }
    }
    const seen=new Set();
    return flags.filter(f=>{const k=f.kind+"|"+f.text;if(seen.has(k))return false;seen.add(k);return true;});
  }

  // ---------------------------------------------------------------- page
  const ESC=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  function html(P,esc=ESC){
    if(!P)return "";
    const t=P.refs.targets,w=P.refs.weapons;
    const head=["Unit","Pts",...t.map(r=>r.label),...w.map(r=>"Soaks: "+r.label),"Move / threat","Tags"];
    const rows=P.units.map(u=>[esc(u.name),u.points!=null?u.points+(u.pointsShare!=null?` <span class="src">${pct(u.pointsShare)}</span>`:""):"?",
      ...t.map(r=>{const x=u.dmg[r.id];return `${f1(x.best)} <span class="src">${x.best>0?(x.ranged>=x.melee?"shoot":"melee"):""}</span>`;}),
      ...w.map(r=>u.durabilityFlag?'<span class="src">–</span>':f1(u.absorbs[r.id]?.value)+(u.absorbs[r.id]?.lowerBound?"+":"")),
      `${u.move!=null?u.move+'"':"?"} <span class="src">${u.shoot!=null?u.shoot+'" shoot':""}${u.charge50!=null?(u.shoot!=null?", ":"")+u.charge50+'" charge':""}</span>`,
      esc([...u.tags.map(x=>({antiTank:"anti-tank",antiInfantry:"anti-infantry",screen:"screen",actionDoer:"actions",holder:"OC 8+"}[x]||x)),u.deploy?"starts "+u.deploy:"",u.deepStrike?"Deep Strike":"",u.scouts?"Scouts":"",u.infiltrators?"Infiltrators":""].filter(Boolean).join(", "))]);
    return `<div class="ap"><ul class="plan">${headlines(P).map(h=>`<li>${esc(h)}</li>`).join("")}</ul>`+
      `<div class="scroll"><table><thead><tr>${head.map(h=>`<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`+
      `<p class="src">Computed by the page from this list alone (${esc(P.version)}). Reference targets: ${esc(t.map(r=>r.label+" ("+r.desc+")").join("; "))}. Reference weapons: ${esc(w.map(r=>r.label+" ("+r.desc+")").join("; "))}. ${esc(P.scope)}</p></div>`;
  }
  function claimsHtml(flags,esc=ESC){
    if(!flags||!flags.length)return `<p class="src">List-profile check: no contradiction found with this list's computed profile.</p>`;
    return `<div class="warn"><b>List-profile check: ${flags.length} claim${flags.length>1?"s":""} to treat with care</b><ul class="plan">${flags.map(f=>`<li>“${esc(f.text)}”<br>${esc(f.fact)}</li>`).join("")}</ul></div>`;
  }

  const api={VERSION,REF_TARGETS,REF_WEAPONS,SHARE,compute,headlines,factsBlock,checkIdentity,html,claimsHtml};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHArmyProfile=api;
})(typeof globalThis!=="undefined"?globalThis:this);
