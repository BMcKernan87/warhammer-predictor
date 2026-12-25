/* Damage odds table: a learning reference in the Tactical decision planner. For every hit roll (2+ to 6+),
 * wound roll (2+ to 6+) and the save the target actually rolls (2+ to 6+, or no save), the share of attacks
 * that become unsaved wounds, and how one change moves it (+1 to hit, AP one better, re-rolls, Lethal Hits and
 * so on). Every number comes from the exact kernel in calc.js (WHCalc.resolve) with a one-attack reference
 * weapon of Damage 1, so unmodified 1s always fail, unmodified 6s always succeed, roll modifiers are capped at
 * +1/−1, and keyword abilities work as in the Attack calculator. "Your numbers" runs the same kernel on a typed
 * (or picked) attack: expected damage, models destroyed and the chance to destroy the unit.
 * 40K 11th edition and Age of Sigmar 4th. No AI, no tournament data. Exposes WHOddsTable.
 */
(function(root){
  "use strict";
  const VERSION="odds-table.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const CALC=deps=>deps&&deps.calc||near("./calc.js","WHCalc");

  const NEEDS=[2,3,4,5,6],SAVES=[2,3,4,5,6,7];   // 7 = no save
  // 40K: Strength and Toughness that give each wound roll on the core rules chart (S≥2T 2+, S>T 3+, S=T 4+, S<T 5+, 2S≤T 6+)
  const ST={2:[8,4],3:[5,4],4:[4,4],5:[4,5],6:[4,8]};

  /* One-step changes. mods go to WHCalc as attack modifiers; save moves the column (+1 = the target's save one
   * worse, from AP or Rend); fnp is a Feel No Pain or ward roll on each damage point. */
  const STEPS={
    "40k":[
      {key:"hit+",label:"+1 to hit",mods:{hit:1}},
      {key:"hit-",label:"−1 to hit (or cover: BS one worse)",mods:{hit:-1}},
      {key:"wound+",label:"+1 to wound",mods:{wound:1}},
      {key:"wound-",label:"−1 to wound",mods:{wound:-1}},
      {key:"ap",label:"AP one better (their save one worse)",save:1},
      {key:"sv",label:"Their save one better (AP one worse, or a better invulnerable save)",save:-1},
      {key:"rrh1",label:"Re-roll hit rolls of 1",mods:{rerollHits:"ones"}},
      {key:"rrh",label:"Re-roll failed hits",mods:{rerollHits:"all"}},
      {key:"rrw1",label:"Re-roll wound rolls of 1",mods:{rerollWounds:"ones"}},
      {key:"rrw",label:"Re-roll failed wounds (Twin-linked)",mods:{rerollWounds:"all"}},
      {key:"lethal",label:"Lethal Hits",mods:{lethal:true}},
      {key:"sus1",label:"Sustained Hits 1",mods:{sustained:1}},
      {key:"dev",label:"Devastating Wounds",mods:{dev:true}},
      {key:"fnp6",label:"They have Feel No Pain 6+",fnp:6},
      {key:"fnp5",label:"They have Feel No Pain 5+",fnp:5}],
    aos:[
      {key:"hit+",label:"+1 to hit",mods:{hit:1}},
      {key:"hit-",label:"−1 to hit",mods:{hit:-1}},
      {key:"wound+",label:"+1 to wound",mods:{wound:1}},
      {key:"wound-",label:"−1 to wound",mods:{wound:-1}},
      {key:"ap",label:"+1 Rend (their save one worse)",save:1},
      {key:"sv",label:"+1 to their save",save:-1},
      {key:"rrh1",label:"Re-roll hit rolls of 1",mods:{rerollHits:"ones"}},
      {key:"rrh",label:"Re-roll failed hits",mods:{rerollHits:"all"}},
      {key:"rrw1",label:"Re-roll wound rolls of 1",mods:{rerollWounds:"ones"}},
      {key:"rrw",label:"Re-roll failed wounds",mods:{rerollWounds:"all"}},
      {key:"crit2",label:"Crit (2 Hits)",mods:{critEffect:"2hits"}},
      {key:"critA",label:"Crit (Auto-wound)",mods:{critEffect:"auto"}},
      {key:"critM",label:"Crit (Mortal)",mods:{critEffect:"mortal"}},
      {key:"ward6",label:"They have a 6+ ward",fnp:6},
      {key:"ward5",label:"They have a 5+ ward",fnp:5}]};
  const stepOf=(game,key)=>(STEPS[game]||STEPS["40k"]).find(s=>s.key===key)||null;

  // ---------------------------------------------------------------- the kernel, one reference attack
  function refWeapon(game,h,w,C){
    if(game==="aos")return C.parseWeapon({name:"Reference",A:"1",hit:h+"+",wound:w+"+",rend:"0",D:"1",abilities:"",type:"Melee"},"aos");
    return C.parseWeapon({name:"Reference",A:"1",skill:String(h),S:String(ST[w][0]),AP:"0",D:"1",abilities:"",type:"Ranged"},"40k");
  }
  // one model with 4 wounds: a single Damage 1 attack can never do more than 3 (Sustained Hits 2), so expected damage = expected unsaved wounds
  function refTarget(game,w,s,fnp){
    return {name:"Reference target",toughness:game==="aos"?null:ST[w][1],save:s,invuln:null,wounds:4,models:1,modelWounds:[4],fnp:fnp||null,dr:0,halve:false,keywords:[],def:{}};
  }
  // a stack of changes: one key, a list of keys, or none; unknown keys dropped, in the STEPS order
  const keysOf=(game,x)=>{const set=new Set(Array.isArray(x)?x:x?[x]:[]);return (STEPS[game]||STEPS["40k"]).filter(st=>set.has(st.key)).map(st=>st.key);};
  /* Several changes at once, as the core rules combine them. Hit and wound modifiers are added up and the kernel
   * caps the total at +1/−1 (so +1 and −1 cancel). Save steps add up (AP one better and a save one better cancel),
   * the save never better than 2+ nor worse than none. Re-rolls and Feel No Pain/wards don't stack: the better
   * one is used. A weapon has one Crit ability (AoS): the first ticked is used. */
  function combine(game,stack){
    const keys=keysOf(game,stack),mods={},rr={"":0,ones:1,all:2};let save=0,fnp=null;
    for(const k of keys){const st=stepOf(game,k);save+=st.save||0;if(st.fnp)fnp=fnp?Math.min(fnp,st.fnp):st.fnp;
      for(const [m,v] of Object.entries(st.mods||{})){
        if(m==="hit"||m==="wound")mods[m]=(mods[m]||0)+v;
        else if(m==="rerollHits"||m==="rerollWounds"){if((rr[v]||0)>(rr[mods[m]||""]||0))mods[m]=v;}
        else if(m==="critEffect"){if(!mods.critEffect)mods.critEffect=v;}
        else if(m==="sustained")mods[m]=Math.max(mods[m]||0,v);
        else mods[m]=v;}}
    return {keys,mods,save,fnp};
  }
  /* Expected unsaved wounds (after Feel No Pain or ward) from one attack that hits on h+, wounds on w+, against
   * a save of s+ (7 = none), with a change or a stack of changes. */
  function perAttack(game,h,w,s,stack,deps){
    const C=CALC(deps),X=combine(game,stack);
    const save=Math.max(2,Math.min(7,s+X.save));
    const r=C.resolve([{weapon:refWeapon(game,h,w,C),firers:1}],refTarget(game,w,save,X.fnp),game==="aos"?"aos":"40k",{...X.mods});
    return r.expectedDamage;
  }
  const memo=new Map();
  function grid(game,stack,deps){
    const stepKey=keysOf(game,stack).join("+"),k=game+"|"+stepKey;
    stack=keysOf(game,stack);
    if(!deps&&memo.has(k))return memo.get(k);
    const rows=[];
    for(const h of NEEDS)for(const w of NEEDS)rows.push({h,w,cells:SAVES.map(s=>{const base=perAttack(game,h,w,s,null,deps);return {s,base,val:stepKey?perAttack(game,h,w,s,stack,deps):base};})});
    if(!deps)memo.set(k,rows);
    return rows;
  }
  const rel=(base,val)=>base>1e-12?val/base-1:null;
  /* Why a change does nothing to a cell: the roll is already as good (or as bad) as it can get. Only asked
   * for cells where the kernel's change is zero; the reasons are the core rules the kernel applies. */
  const CAPS={
    best:{tag:"max",why:"Already the best roll: an unmodified 1 always fails, so a 2+ can't get any better (+1 to hit, +1 to wound or a better save does nothing)."},
    worst:{tag:"min",why:"Already the worst roll: an unmodified 6 always succeeds, so a 6+ can't get any worse (−1 to hit or −1 to wound does nothing)."},
    nosave:{tag:"no save",why:"There is no save to make worse or to skip, so better AP or Rend, or Devastating Wounds, changes nothing there."},
    cancel:{tag:"cancel",why:"A +1 and a −1 to the same roll (or a better and a worse save) cancel out: modifiers are added up first, and the total is capped at +1/−1."},
    overlap:{tag:"overlap",why:"Re-rolls of the same roll don't stack, and nor do Feel No Pain or ward rolls: only the better one counts."},
    balance:{tag:"±0",why:"What one change adds here, another takes away."}};
  // Why one change in the stack does nothing to a cell: the rules reason, without calling the kernel
  function idleWhy(game,key,keys,h,w,s){
    const has=k=>keys.includes(k),net=(p,m)=>(has(p)?1:0)-(has(m)?1:0);
    if((key==="hit+"||key==="hit-")&&has("hit+")&&has("hit-"))return "cancel";
    if((key==="wound+"||key==="wound-")&&has("wound+")&&has("wound-"))return "cancel";
    if((key==="ap"||key==="sv")&&has("ap")&&has("sv"))return "cancel";
    if((key==="hit+"&&h===2)||(key==="wound+"&&w===2)||(key==="sv"&&s+net("ap","sv")+1<=2))return "best";
    if((key==="hit-"&&h===6)||(key==="wound-"&&w===6))return "worst";
    if(key==="ap"&&s>=7)return "nosave";
    if(key==="dev"&&Math.min(7,s+net("ap","sv"))>=7)return "nosave";
    if((key==="rrh1"&&has("rrh"))||(key==="rrw1"&&has("rrw"))||(key==="fnp6"&&has("fnp5"))||(key==="ward6"&&has("ward5")))return "overlap";
    return null;
  }
  /* The reasons a cell doesn't move under a stack (only where the kernel's change is zero): every ticked change
   * is explained by a capped roll, a cancelling pair or an overlap, or else the gains and losses balance. */
  function capsOf(game,stack,h,w,s,d){
    const keys=keysOf(game,stack);
    if(!keys.length||d==null||Math.abs(d)>=0.0005)return [];
    const why=keys.map(k=>idleWhy(game,k,keys,h,w,s));
    return why.every(Boolean)?[...new Set(why)]:["balance"];
  }
  const capOf=(game,stack,h,w,s,d)=>capsOf(game,stack,h,w,s,d)[0]||null;
  /* For a cell that does move: the ticked changes that add nothing there (their removal leaves the result the same),
   * with the reason, so a wasted buff is visible. Uses the kernel. */
  function idle(game,stack,h,w,s,deps){
    const keys=keysOf(game,stack);if(keys.length<1)return [];
    const all=perAttack(game,h,w,s,keys,deps);
    return keys.filter(k=>Math.abs(perAttack(game,h,w,s,keys.filter(x=>x!==k),deps)-all)<1e-9).map(k=>({key:k,why:idleWhy(game,k,keys,h,w,s)}));
  }

  // the chance of each roll on its own, read from the kernel's reference attack (hit, wound, save failed)
  function parts(game,h,w,s,deps){
    const C=CALC(deps);
    const r=C.resolve([{weapon:refWeapon(game,h,w,C),firers:1}],refTarget(game,w,s),game==="aos"?"aos":"40k",{});
    const p=r.steps[0].probs;
    return {hit:p.hit,wound:p.wound,saveFail:s>=7?1:(Math.max(2,s)-1)/6,total:r.expectedDamage};
  }
  /* Rules of thumb, from the same grid: the gain from one step on a roll needed (hit, wound) and from the
   * target's save getting one worse. */
  function thumbs(game,deps){
    const g=k=>perAttack(game,k[0],k[1],k[2],k[3]||null,deps);
    const roll=NEEDS.map(n=>({need:n,p:parts(game,n,4,7,deps).hit,better:n>2?g([n-1,4,7])/g([n,4,7])-1:null,rr1:g([n,4,7,"rrh1"])/g([n,4,7])-1,rr:g([n,4,7,"rrh"])/g([n,4,7])-1}));
    const save=SAVES.slice(0,-1).map(s=>({save:s,fail:g([2,2,s])/g([2,2,7]),worse:g([2,2,s+1])/g([2,2,s])-1}));
    return {roll,save};
  }

  // ---------------------------------------------------------------- your numbers
  const clampInt=(v,lo,hi,d)=>{const n=Math.floor(+v);return Number.isFinite(n)?Math.max(lo,Math.min(hi,n)):d;};
  function needs(game,f){
    if(game==="aos")return {hit:clampInt(f.hit,2,6,4),wound:clampInt(f.wound,2,6,4),save:Math.min(7,clampInt(f.save,2,7,7)+clampInt(Math.abs(+f.rend||0),0,6,0))};
    const C=CALC();
    const ap=Math.abs(+f.ap||0),sv=clampInt(f.save,2,7,7)+ap,inv=+f.invuln||0;
    return {hit:f.hit==="auto"?null:clampInt(f.hit,2,6,3),wound:C.woundTarget40k(clampInt(f.S,1,30,4),clampInt(f.T,1,30,4)),
      save:Math.min(7,Math.max(2,inv?Math.min(sv,inv):sv)),invulnUsed:!!inv&&inv<sv};
  }
  function computeOwn(game,f,deps){
    const C=CALC(deps);
    const M=clampInt(f.models,1,100,1),W=clampInt(f.W,1,40,1),firers=clampInt(f.firers,1,100,1);
    let weapon,target,mods={};
    try{
      if(game==="aos"){
        weapon=C.parseWeapon({name:"Your attack",A:String(f.attacks||"1"),hit:clampInt(f.hit,2,6,4)+"+",wound:clampInt(f.wound,2,6,4)+"+",rend:String(Math.abs(+f.rend||0)),D:String(f.D||"1"),abilities:"",type:"Melee"},"aos");
        target={name:"Target",toughness:null,save:clampInt(f.save,2,7,7),invuln:null,wounds:W,models:M,modelWounds:Array(M).fill(W),fnp:+f.fnp||null,dr:0,halve:false,keywords:[],def:{}};
        if(f.crit)mods.critEffect=f.crit;
      }else{
        const ab=[f.lethal&&"Lethal Hits",+f.sus&&"Sustained Hits "+(+f.sus),f.dev&&"Devastating Wounds",f.hit==="auto"&&"Torrent"].filter(Boolean).join(", ");
        weapon=C.parseWeapon({name:"Your attack",A:String(f.attacks||"1"),skill:f.hit==="auto"?"N/A":String(clampInt(f.hit,2,6,3)),S:String(clampInt(f.S,1,30,4)),AP:String(Math.abs(+f.ap||0)),D:String(f.D||"1"),abilities:ab,type:f.melee?"Melee":"Ranged"},"40k");
        target={name:"Target",toughness:clampInt(f.T,1,30,4),save:clampInt(f.save,2,7,7),invuln:+f.invuln||null,wounds:W,models:M,modelWounds:Array(M).fill(W),fnp:+f.fnp||null,dr:0,halve:false,keywords:[],def:{}};
      }
      for(const k of ["hit","wound"])if(+f[k+"Mod"])mods[k]=+f[k+"Mod"];
      if(f.rrh)mods.rerollHits=f.rrh;if(f.rrw)mods.rerollWounds=f.rrw;
      C.dicePmf(weapon.attacks);C.dicePmf(weapon.damage);
      const r=C.resolve([{weapon,firers}],target,game==="aos"?"aos":"40k",mods),s=r.steps[0];
      return {status:"ok",needs:needs(game,f),attacks:s.attacks,hits:s.hits,wounds:s.wounds,unsaved:s.unsaved+s.mortal,
        expectedDamage:r.expectedDamage,expectedModels:r.expectedModels,pDestroy:r.pDestroy,models:M,woundsTotal:M*W,
        perAttack:s.attacks>0?(s.unsaved+s.mortal)/s.attacks:0,applied:s.probs.applied||[]};
    }catch(e){return {status:"error",reason:String(e.message||e)};}
  }

  /* Fill "your numbers" from a weapon profile and a target in the loaded lists. Returns the fields and what the
   * short form leaves out (the Attack calculator models those). */
  function fromLists(game,p,firers,t){
    const f={},left=[],w=p.weapon||{};
    f.attacks=String(w.attacks??"1");f.firers=firers;f.D=String(w.damage??"1");
    if(game==="aos"){
      f.hit=w.hit;f.wound=w.wound;f.rend=w.rend||0;
      f.crit=w.critMortal?"mortal":w.lethal?"auto":w.sustained?"2hits":"";
      if(w.antiRend&&w.antiRend.length||w.antiCharge)left.push("Anti-X (+1 Rend)");if(w.chargeDamage)left.push("Charge (+1 Damage)");if(w.companion)left.push("Companion");
    }else{
      f.melee=!!w.melee;f.hit=w.skill==null?"auto":w.skill;f.S=w.strength;f.ap=w.ap||0;
      f.lethal=!!w.lethal;f.dev=!!w.mortal;f.rrw=w.twin?"all":"";
      f.sus=typeof w.sustained==="number"?Math.min(2,w.sustained):0;
      if(w.sustained&&typeof w.sustained!=="number")left.push("Sustained Hits "+w.sustained);
      if(w.lethalCond||w.mortalCond||w.sustainedCond)left.push("abilities that apply only against some keywords");
      if(w.anti&&w.anti.length)left.push("Anti-X");if(w.blast)left.push("Blast");if(w.melta)left.push("Melta");if(w.rapid)left.push("Rapid Fire");
      if(w.heavy)left.push("Heavy");if(w.lance)left.push("Lance");if(w.indirect)left.push("Indirect Fire");if(w.precision)left.push("Precision");
    }
    if(t){
      const mw=t.modelWounds||[t.wounds];
      f.save=t.save||7;f.fnp=t.fnp||"";f.models=t.models||mw.length||1;f.W=Math.max(...mw);
      if(game!=="aos"){f.T=t.toughness;f.invuln=t.invuln||"";}
      if(t.perModel||new Set(mw).size>1)left.push("the target's mixed models (the short form uses its first profile and its biggest Wounds for every model)");
      const d=t.def||{};
      if(d.hitRanged||d.hitMelee||d.wound||d.woundIfStronger||d.stealth||d.apWorseRanged||d.apWorseMelee)left.push("the target's own hit, wound or AP modifiers");
      if(t.dr||t.halve)left.push("the target's damage reduction");
      if(t.fnpMortal)left.push("the target's Feel No Pain against mortal wounds");
    }
    return {fields:f,left};
  }

  // ---------------------------------------------------------------- page
  const pct=v=>{const x=v*100;return (x>=9.95||x===0?Math.round(x):x.toFixed(1))+"%";};
  const sgn=r=>r==null?"–":Math.abs(r)<0.0005?"±0":(r>0?"+":"−")+(Math.abs(r)*100>=9.95?Math.round(Math.abs(r)*100):(Math.abs(r)*100).toFixed(1))+"%";
  const fx=(v,d=1)=>(Math.round(v*10**d)/10**d).toFixed(d);
  const pf=p=>p>=.9995&&p<1?">99.9%":p>0&&p<.0005?"<0.1%":Math.round(p*100)+"%";
  const frac=p=>{const n=Math.round(p*6);return Math.abs(p-n/6)<1e-9?n+"/6":pct(p);};
  const svLabel=s=>s>=7?"none":s+"+";

  function tableHtml(game,stack,mark,esc){
    const keys=keysOf(game,stack),rows=grid(game,keys),st=keys.length?{label:keys.map(k=>stepOf(game,k).label).join(" + ")}:null,caps=new Set();
    const head=`<tr><th scope="col">Hit / wound</th>${SAVES.map(s=>`<th scope="col" class="num">${s>=7?"No save":"Sv "+s+"+"}</th>`).join("")}</tr>`;
    const body=rows.map(r=>`<tr${r.w===2?' class="ot-g"':""}><th scope="row">${r.h}+ / ${r.w}+</th>${r.cells.map(c=>{
      const on=mark&&mark.h===r.h&&mark.w===r.w&&mark.s===c.s,d=st?rel(c.base,c.val):null;
      const heat=Math.round(Math.min(1,c.val/0.75)*100);
      const cs=capsOf(game,keys,r.h,r.w,c.s,d),cap=cs[0]||null;cs.forEach(k=>caps.add(k));
      return `<td class="num"><button type="button" class="ot-c${on?" ot-on":""}${cap?" ot-cap":""}" data-c="${r.h},${r.w},${c.s}" style="--heat:${heat}%" aria-label="Hits on ${r.h}+, wounds on ${r.w}+, save ${svLabel(c.s)}: ${pct(c.val)}${st?", "+(cap?"no change, "+cs.map(k=>CAPS[k].why).join(" "):sgn(d)+" from "+pct(c.base)):""}">${pct(c.val)}${st?`<span class="${cap?"ot-tag":d>0.0005?"pos":d<-0.0005?"neg":"zero"}">${cs.length>1?"±0":cap?CAPS[cap].tag:sgn(d)}</span>`:""}</button></td>`;}).join("")}</tr>`).join("");
    const capNote=caps.size?`<ul class="ot-caps src">${[...caps].map(k=>`<li><span class="ot-tag">${CAPS[k].tag}</span> ${CAPS[k].why}</li>`).join("")}</ul>`:"";
    return `<div class="scroll"><table class="ot-t"><caption class="src">Share of attacks that become unsaved wounds${st?`, with <b>${esc(st.label)}</b> (small: change from the table without ${keys.length>1?"them":"it"})`:""}. ${game==="aos"?"Columns: the save after Rend.":"Columns: the save the target rolls, after AP, or its invulnerable save if that is better."} Tap a cell for the breakdown.</caption><thead>${head}</thead><tbody>${body}</tbody></table></div>${capNote}`;
  }
  function detailHtml(game,c,esc,stack){
    const P=parts(game,c.h,c.w,c.s),keys=keysOf(game,stack);
    const ranked=(STEPS[game]||STEPS["40k"]).map(st=>{const v=perAttack(game,c.h,c.w,c.s,st.key);const d=rel(P.total,v);return {st,v,d,cap:capOf(game,st.key,c.h,c.w,c.s,d)};}).sort((a,b)=>(b.d??-9)-(a.d??-9));
    let stackP="";
    if(keys.length){
      const v=perAttack(game,c.h,c.w,c.s,keys),d=rel(P.total,v),cs=capsOf(game,keys,c.h,c.w,c.s,d),id=cs.length?[]:idle(game,keys,c.h,c.w,c.s);
      stackP=`<p><b>With ${esc(keys.map(k=>stepOf(game,k).label).join(" + "))}:</b> ${pct(v)} (${cs.length?"no change":sgn(d)}).${cs.map(k=>" "+CAPS[k].why).join("")}${id.length?` Adds nothing here: ${id.map(x=>esc(stepOf(game,x.key).label)+(x.why&&CAPS[x.why]?" ("+CAPS[x.why].why.replace(/\.$/,"")+")":"")).join("; ")}.`:""}</p>`;
    }
    return `<p><b>Hits on ${c.h}+, wounds on ${c.w}+, save ${svLabel(c.s)}:</b> ${frac(P.hit)} hit × ${frac(P.wound)} wound × ${frac(P.saveFail)} ${c.s>=7?"no save":"fail the save"} = <b>${pct(P.total)}</b> of attacks are unsaved wounds, about ${fx(P.total*10)} in every 10 attacks${P.total>0?`, or one for every ${fx(1/P.total)} attacks`:""}.</p>${stackP}
<div class="scroll"><table class="pipe"><thead><tr><th>One change</th><th class="num">Unsaved</th><th class="num">Change</th></tr></thead><tbody>${ranked.map(x=>`<tr><td>${esc(x.st.label)}</td><td class="num">${pct(x.v)}</td><td class="num ${x.d>0.0005?"pos":x.d<-0.0005?"neg":"zero"}">${x.cap?`<span class="ot-tag">${CAPS[x.cap].tag}</span>`:sgn(x.d)}</td></tr>`).join("")}</tbody></table></div>
${[...new Set(ranked.map(x=>x.cap).filter(Boolean))].map(k=>`<p class="src"><span class="ot-tag">${CAPS[k].tag}</span> ${CAPS[k].why}</p>`).join("")}`;
  }
  function thumbsHtml(game){
    const T=thumbs(game);
    return `<div class="grid2 ot-thumbs"><div class="scroll"><table class="pipe"><caption class="src">A hit or wound roll needed: its chance, and the gain from one step better, re-rolling 1s, or re-rolling all fails</caption><thead><tr><th>Need</th><th class="num">Chance</th><th class="num">+1 step</th><th class="num">RR 1s</th><th class="num">RR fails</th></tr></thead><tbody>${T.roll.map(x=>`<tr><th scope="row">${x.need}+</th><td class="num">${pct(x.p)}</td><td class="num">${sgn(x.better)}</td><td class="num">${sgn(x.rr1)}</td><td class="num">${sgn(x.rr)}</td></tr>`).join("")}</tbody></table></div>
<div class="scroll"><table class="pipe"><caption class="src">The target's save</caption><thead><tr><th>Save</th><th class="num">Fails</th><th class="num">One worse</th></tr></thead><tbody>${T.save.map(x=>`<tr><th scope="row">${x.save}+</th><td class="num">${pct(x.fail)}</td><td class="num">${sgn(x.worse)}</td></tr>`).join("")}</tbody></table></div></div>
<p class="src">How to eyeball it: multiply the three chances (a 3+ is 4/6, a 4+ is 3/6, a 5+ is 2/6; a 5+ save fails 4/6). A one-step change multiplies the result, so its value depends on where you start: going from 6+ to 5+ doubles the damage, 3+ to 2+ adds only a quarter. The same holds for their save: AP turns a 2+ save from failing 1 in 6 to 2 in 6, double the damage, but a 5+ save only from 4 in 6 to 5 in 6, a quarter more. Re-rolling 1s always adds a sixth (+17%) when nothing else changes the roll. The hit rows are computed with a 4+ wound roll and no save, the save rows with 2+ rolls; Sustained Hits, Lethal Hits and Devastating Wounds change with the rolls around them, so use the table's change view for those.</p>`;
  }

  const FIELDS={
    "40k":[["attacks","Attacks per model","text"],["firers","Models attacking","number"],["hit","Hit on (BS/WS)","hit"],["S","Strength","number"],["ap","AP","number"],["D","Damage","text"],
      ["T","Target Toughness","number"],["save","Target save","save"],["invuln","Invulnerable save","inv"],["fnp","Feel No Pain","fnp"],["models","Target models","number"],["W","Wounds per model","number"]],
    aos:[["attacks","Attacks per model","text"],["firers","Models attacking","number"],["hit","Hit","need"],["wound","Wound","need"],["rend","Rend","number"],["D","Damage","text"],
      ["save","Target save","save"],["fnp","Ward","fnp"],["models","Target models","number"],["W","Health per model","number"]]};
  const DEFAULTS={"40k":{attacks:"2",firers:5,hit:3,S:4,ap:0,D:"1",T:4,save:3,invuln:"",fnp:"",models:5,W:2,hitMod:0,woundMod:0,rrh:"",rrw:"",lethal:false,sus:0,dev:false,melee:false},
    aos:{attacks:"2",firers:10,hit:4,wound:3,rend:1,D:"1",save:4,fnp:"",models:5,W:2,hitMod:0,woundMod:0,rrh:"",rrw:"",crit:""}};

  function ownHtml(game,f,R,left,esc){
    const opt=(vals,v)=>vals.map(([x,l])=>`<option value="${x}"${String(v)===String(x)?" selected":""}>${l}</option>`).join("");
    const input=([k,label,type])=>{const v=f[k]??"";
      if(type==="hit")return `<label>${label}<select data-f="${k}">${opt([["auto","auto (Torrent)"],...NEEDS.map(n=>[n,n+"+"])],v)}</select></label>`;
      if(type==="need")return `<label>${label}<select data-f="${k}">${opt(NEEDS.map(n=>[n,n+"+"]),v)}</select></label>`;
      if(type==="save")return `<label>${label}<select data-f="${k}">${opt(SAVES.map(s=>[s,s>=7?"none":s+"+"]),v)}</select></label>`;
      if(type==="inv")return `<label>${label}<select data-f="${k}">${opt([["","none"],...[2,3,4,5,6].map(n=>[n,n+"+"])],v)}</select></label>`;
      if(type==="fnp")return `<label>${label}<select data-f="${k}">${opt([["","none"],...[4,5,6].map(n=>[n,n+"+"])],v)}</select></label>`;
      return `<label>${label}<input data-f="${k}" ${type==="number"?'type="number" inputmode="numeric"':'type="text"'} value="${esc(String(v))}"></label>`;};
    const mods=`<label>Hit modifier<select data-f="hitMod">${opt([[1,"+1"],[0,"none"],[-1,"−1"]],f.hitMod||0)}</select></label>
<label>Wound modifier<select data-f="woundMod">${opt([[1,"+1"],[0,"none"],[-1,"−1"]],f.woundMod||0)}</select></label>
<label>Re-roll hits<select data-f="rrh">${opt([["","none"],["ones","1s"],["all","all fails"]],f.rrh||"")}</select></label>
<label>Re-roll wounds<select data-f="rrw">${opt([["","none"],["ones","1s"],["all","all fails"]],f.rrw||"")}</select></label>
${game==="aos"?`<label>Crit ability<select data-f="crit">${opt([["","none"],["2hits","Crit (2 Hits)"],["auto","Crit (Auto-wound)"],["mortal","Crit (Mortal)"]],f.crit||"")}</select></label>`
  :`<label>Sustained Hits<select data-f="sus">${opt([[0,"none"],[1,"1"],[2,"2"]],f.sus||0)}</select></label>
<label class="chk"><input type="checkbox" data-f="lethal"${f.lethal?" checked":""}> Lethal Hits</label>
<label class="chk"><input type="checkbox" data-f="dev"${f.dev?" checked":""}> Devastating Wounds</label>`}`;
    let out="";
    if(R&&R.status==="ok"){
      const n=R.needs;
      out=`<p class="ot-res">${n.hit==null?"Hits automatically":"Hits on "+n.hit+"+"}, wounds on ${n.wound}+, ${n.save>=7?"no save":"save "+n.save+"+"}${n.invulnUsed?" (the invulnerable save)":""}: <b>${pct(R.perAttack)}</b> of attacks get through. From ${fx(R.attacks)} attacks: ${fx(R.hits)} hits, ${fx(R.wounds)} wounds, <b>${fx(R.unsaved)} unsaved wounds</b>, <b>${fx(R.expectedDamage)} damage</b>${f.fnp?" after Feel No Pain":""} (of ${R.woundsTotal})${R.models>1?`, ${fx(R.expectedModels)} of ${R.models} models destroyed`:""}; ${pf(R.pDestroy)} chance to destroy the unit.</p>`;
    }else if(R)out=`<p class="miss">${esc(R.reason)}</p>`;
    return `<div class="ot-form">${FIELDS[game].map(input).join("")}${mods}</div>${out}
${left&&left.length?`<p class="warn">Filled from the lists. Not in this short form: ${esc(left.join("; "))}. The Attack calculator above includes them.</p>`:""}
<p class="src">Exact dice maths for one activation, damage spread model by model (${game==="aos"?"damage points carry over to the next model":"excess damage on a model is lost"}). The highlighted cell in the table is your attack before the modifiers and abilities above.</p>`;
  }

  // Panel controller for the page (browser only). ctx(): {game, match:{A,B}, names:{A,B}, deps}
  const MAGIC=()=>root.WHMagic||(()=>{try{return typeof module!=="undefined"&&typeof require==="function"?require("./aos_magic.js"):null;}catch(e){return null;}})();
  function mount(el,ctx,esc){
    const st={game:null,steps:[],cell:null,f:null,left:null,pick:{side:"A",w:"",t:""},names:{att:"",tgt:""},svMsg:""};
    let L=null,LK="";
    // the stack is shared with the Attack calculator (WHSharedBuffs); saved attacks and targets (WHSaved)
    const SB=c=>c.store||(root.WHSharedBuffs&&root.WHSharedBuffs.shared)||null,SVm=()=>root.WHSaved||near("./saved_units.js","WHSaved"),
      SV=c=>{const m=SVm();return c.saved||(m&&m.shared)||null;};
    // the Attack calculator's own settings that this table has no step for, in words
    function extrasText(game,sb){
      const defs=game==="aos"?root.WHAoS&&root.WHAoS.attack:root.WHAttackCalc;if(!sb||!defs)return [];
      return sb.extras(game).map(x=>{const f=(x.side==="b"?defs.BUFFS:defs.DEBUFFS).find(d=>d.key===x.field);if(!f)return null;
        if(f.type==="bool")return f.label;const o=(f.opts||[]).find(([v])=>String(v)===String(x.value));return f.label+": "+(o?o[1]:x.value);}).filter(Boolean);
    }
    function savedHtml(game,sv,M){
      if(!sv||!M)return "";
      const att=sv.list(game,"attacker"),tgt=sv.list(game,"target");
      return `<fieldset class="whatif ot-saved"><legend>Saved units (kept in this browser)</legend>
<div class="pins"><b class="pins-h">My units</b>${M.chipsHtml(att,esc,{empty:"none yet"})}</div>
<div class="pins"><b class="pins-h">Usual targets</b>${M.chipsHtml(tgt,esc,{empty:"none yet"})}</div>
<div class="ot-form"><label>Name to save as<input type="text" data-sv="name" maxlength="60" placeholder="${esc(st.names.att||st.names.tgt||"e.g. Immortals, or Terminators")}"></label></div>
<div class="pin-acts"><button type="button" class="sm" data-sv="att">Save the attack</button> <button type="button" class="sm" data-sv="tgt">Save the target</button></div>
${st.svMsg?`<p class="src" aria-live="polite">${esc(st.svMsg)}</p>`:""}<p class="src">Tap a saved unit to fill in its half of the form: your attack, or the target.</p></fieldset>`;
    }
    function lists(c){
      const key=c.game+(SVm()?.rosterKey(c.match)??JSON.stringify([c.match.A?.found,c.match.B?.found]));
      if(key===LK&&L)return L;
      // Picker indexes are relative to this roster. Preserve manually entered numbers.
      st.pick.w="";st.pick.t="";
      if(st.fromRoster){
        st.f={...DEFAULTS[st.game]};st.left=null;st.cell=null;st.names={att:"",tgt:""};st.fromRoster=false;
        st.svMsg="Lists changed. Choose a current weapon and target to fill the numbers again.";
      }
      LK=key;L={A:[],B:[]};
      try{
        if(c.game==="aos"){const W=root.WHAoS;if(W)for(const s of ["A","B"])L[s]=W.unitFacts(c.match[s],s,c.deps||{}).map(U=>({name:U.name,ps:[...W.attack.profiles(U,"ranged"),...W.attack.profiles(U,"melee")],t:U.defence&&(U.defence.target||U.defence)}));}
        else{const AC=root.WHAttackCalc;if(AC)for(const s of ["A","B"])L[s]=AC.units(c.match[s],c.deps||{}).map(U=>({name:U.name,ps:AC.profiles(U),t:U.defence&&U.defence.target}));}
      }catch(e){L={A:[],B:[],err:String(e.message||e)};}
      return L;
    }
    function draw(){
      const c=ctx(),game=c.game==="aos"?"aos":"40k";
      const sb=SB(c),sv=SV(c),M=SVm();
      if(st.game!==game){st.game=game;st.steps=[];st.f={...DEFAULTS[game]};st.left=null;st.cell=null;st.names={att:"",tgt:""};st.svMsg="";}
      if(sb)st.steps=sb.keys(game);
      const setSteps=list=>{if(sb)sb.setKeys(game,list);else st.steps=list;};
      const ex=extrasText(game,sb);
      const Lx=lists(c);
      const n=needs(game,st.f),mark={h:n.hit==null?2:n.hit,w:n.wound,s:n.save};
      const cell=st.cell||mark;
      const R=computeOwn(game,st.f,c.deps);
      const own=Lx[st.pick.side]||[],opp=Lx[st.pick.side==="A"?"B":"A"]||[];
      const wOpts=own.flatMap((u,i)=>u.ps.map((p,j)=>[i+":"+j,u.name+" — "+p.name+(p.melee?" (melee)":"")]));
      const picker=own.length&&opp.length?`<fieldset class="whatif ot-pick"><legend>Fill from the loaded lists</legend><div class="ot-form">
<label>Attacking army<select data-p="side">${["A","B"].map(s=>`<option value="${s}"${st.pick.side===s?" selected":""}>Army ${s}${c.names&&c.names[s]?": "+esc(c.names[s]):""}</option>`).join("")}</select></label>
<label>Weapon<select data-p="w"><option value="">choose</option>${wOpts.map(([v,l])=>`<option value="${v}"${st.pick.w===v?" selected":""}>${esc(l)}</option>`).join("")}</select></label>
<label>Target<select data-p="t"><option value="">choose</option>${opp.map((u,i)=>`<option value="${i}"${String(st.pick.t)===String(i)?" selected":""}>${esc(u.name)}</option>`).join("")}</select></label></div>
<button type="button" class="go sm" data-p="fill">Fill in</button></fieldset>`:`<p class="src">${Lx.err?"The lists could not be read here ("+esc(Lx.err)+").":"Match both lists in Lists and analysis to fill this in from your units."}</p>`;
      el.innerHTML=`<p class="note">Learn to read damage at a glance. ${game==="aos"?"Age of Sigmar 4th edition: unmodified 1s always fail, unmodified 6s are critical hits; hit and wound modifiers are capped at +1/−1, Rend worsens the save.":"11th edition core rules: the wound roll comes from Strength against Toughness (2+ at double, 3+ above, 4+ equal, 5+ below, 6+ at half or less); AP makes the save worse, an invulnerable save is used instead if it is better; unmodified 1s always fail and unmodified 6s always hit and wound; hit and wound modifiers are capped at +1/−1."} Every number is from the page's exact dice maths, Damage 1 per attack.</p>
<fieldset class="whatif ot-steps"><legend>Show the change from (tick one or more to stack them)</legend>${STEPS[game].map(s=>`<label class="chk"><input type="checkbox" data-step="${s.key}"${st.steps.includes(s.key)?" checked":""}> ${esc(s.label)}</label>`).join("")}
${st.steps.length?`<button type="button" class="sm" data-k="clear">Clear all</button>`:""}</fieldset>
${sb?`<p class="src">Shared with the Attack calculator: a change ticked here is ticked there too, and back.${ex.length?" Also set in the calculator, with no row here: "+esc(ex.join("; "))+".":""}</p>`:""}
<p class="src">Stacked as the core rules combine them: hit and wound modifiers are added up and capped at +1/−1, so a +1 and a −1 cancel; re-rolls${game==="aos"?", wards and Crit abilities (one per weapon)":" and Feel No Pain"} don't stack, so the better one is used.</p>
${tableHtml(game,st.steps,mark,esc)}
<div class="ot-detail" aria-live="polite">${detailHtml(game,cell,esc,st.steps)}</div>
<details><summary><b>Rules of thumb</b></summary>${thumbsHtml(game)}</details>
${game==="aos"&&MAGIC()?`<details><summary><b>Casting and chanting</b>: spells and prayers</summary>${MAGIC().oddsHtml(esc)}</details>`:""}
<details open><summary><b>Your numbers</b> — expected damage for one unit into another</summary>${savedHtml(game,sv,M)}${picker}${ownHtml(game,st.f,R,st.left,esc)}</details>`;
      const CRITS=["crit2","critA","critM"];
      el.querySelectorAll("[data-step]").forEach(b=>b.addEventListener("change",()=>{const k=b.dataset.step;
        const next=st.steps.filter(x=>x!==k&&!(b.checked&&CRITS.includes(k)&&CRITS.includes(x)));if(b.checked)next.push(k);setSteps(next);draw();}));
      const clr=el.querySelector('[data-k="clear"]');if(clr)clr.addEventListener("click",()=>{setSteps([]);draw();});
      if(sv&&M){
        el.querySelectorAll("[data-pin-use]").forEach(b=>b.addEventListener("click",()=>{const it=sv.get(b.dataset.pinUse);if(!it)return;
          st.fromRoster=false;st.f={...st.f,...it.data};st.left=null;st.cell=null;st.names[it.kind==="target"?"tgt":"att"]=it.label;st.svMsg=(it.kind==="target"?"Target":"Attack")+" filled in from "+it.label+".";draw();}));
        el.querySelectorAll("[data-pin-del]").forEach(b=>b.addEventListener("click",()=>{sv.remove(b.dataset.pinDel);st.svMsg="";draw();}));
        el.querySelectorAll('button[data-sv]').forEach(b=>b.addEventListener("click",()=>{
          const kind=b.dataset.sv==="tgt"?"target":"attacker",typed=(el.querySelector('[data-sv="name"]')||{}).value||"";
          const n=sv.list(game,kind).length+1,label=typed.trim()||(kind==="target"?st.names.tgt||"Target "+n:st.names.att||"My unit "+n);
          const it=sv.add(game,kind,label,st.f);st.svMsg=it?"Saved "+(kind==="target"?"target":"attack")+" "+it.label+".":"Could not save in this browser.";draw();}));
      }
      el.querySelectorAll("[data-c]").forEach(b=>b.addEventListener("click",()=>{const [h,w,s]=b.dataset.c.split(",").map(Number);st.cell={h,w,s};draw();}));
      el.querySelectorAll("[data-f]").forEach(i=>i.addEventListener("change",()=>{const k=i.dataset.f;st.fromRoster=false;st.f[k]=i.type==="checkbox"?i.checked:i.value;st.cell=null;draw();}));
      el.querySelectorAll("select[data-p]").forEach(s=>s.addEventListener("change",()=>{st.pick[s.dataset.p]=s.value;if(s.dataset.p==="side"){st.pick.w="";st.pick.t="";}draw();}));
      const fill=el.querySelector('[data-p="fill"]');
      if(fill)fill.addEventListener("click",()=>{
        if(!st.pick.w||st.pick.t==="")return;
        const [i,j]=st.pick.w.split(":").map(Number),u=own[i],p=u&&u.ps[j],t=opp[+st.pick.t];if(!p||!t)return;
        const X=fromLists(game,p,p.max||1,t.t);
        st.fromRoster=true;st.f={...DEFAULTS[game],...X.fields};st.left=X.left;st.cell=null;st.names={att:u.name+" — "+p.name,tgt:t.name};draw();
      });
    }
    return {draw};
  }

  const api={VERSION,NEEDS,SAVES,STEPS,CAPS,capOf,capsOf,idle,combine,perAttack,grid,parts,thumbs,needs,computeOwn,fromLists,tableHtml,mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHOddsTable=api;
})(typeof globalThis!=="undefined"?globalThis:this);
