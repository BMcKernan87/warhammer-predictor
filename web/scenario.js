/* Matchup scenario (Tactics tab): any unit of any army, at a chosen model count, attacks any other unit, and
 * the target replies with whatever survives. "20 Boyz charge the C'tan Shard of the Nightbringer: what happens?"
 *
 * Step 1 is one activation from the page's attack calculators (WHAttackCalc for 40K, WHAoS.attack for AoS), so
 * every number comes from the exact kernel in calc.js. Step 2 is exact over step 1's casualties: for each number
 * of models the first strike can destroy (0, 1, ... all), the survivors' reply against the full-strength first
 * unit is computed and weighted by that number's chance. The wounds left on a damaged survivor do not change its
 * attacks, except a single 40K model's "subtract 1 from the Hit roll" damaged profile, which splits its reply by wounds left. Survivors keep the unit's special weapons while the
 * model count allows it (casualties are taken from the rank and file first), which is the usual choice.
 *
 * The page does not decide range, visibility, whether a charge succeeds or which rules apply at that moment:
 * the user sets the attack, the reply and the order. No AI, no tournament or player data.
 * In Node pass {calc, ab, rip, ac, aos, loadout} in deps.
 */
(function(root){
  "use strict";
  const VERSION="scenario.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const AC=d=>d&&d.ac||near("./attack_calc.js","WHAttackCalc");
  const AOS=d=>d&&d.aos||near("./aos_play.js","WHAoS");
  const num=x=>{const v=parseInt(String(x??"").replace(/[^\d]/g,""));return Number.isFinite(v)?v:null;};
  const g=game=>game==="aos"?"aos":"40k";
  const EPS=1e-9;

  /* Model counts the datasheet allows. 40K: the points rows ("10 models", "20 models"); AoS: the warscroll's
   * unit size and, unless it is a HERO or MONSTER (which cannot be reinforced), twice that. */
  function sizes(game,unit){
    if(!unit)return [1];
    if(g(game)==="aos"){
      const n=num(unit.stats&&unit.stats.UnitSize)||1,kw=(unit.keywords||[]).map(k=>String(k).toUpperCase());
      return n>1&&!kw.includes("HERO")&&!kw.includes("MONSTER")&&!kw.includes("UNIQUE")?[n,n*2]:[n];
    }
    const out=[...new Set((unit.points||[]).map(p=>num(p.models)).filter(v=>v>0))].sort((a,b)=>a-b);
    return out.length?out:[1];
  }
  function entry(unit,models){return {unit,models,line:unit.name,wargear:[],role:null,group:null,key:"scenario:"+unit.name};}
  // the unit's facts as the attack calculators read them, at a given model count
  function unitOf(game,unit,models,side,deps){
    const m={found:[entry(unit,models)]};
    if(g(game)==="aos"){const U=AOS(deps).unitFacts(m,side,deps)[0];return U?{...U,side}:null;}
    return AC(deps).units(m,deps)[0]||null;
  }
  // one activation; the "with buffs" column of the calculators is used, with only the buffs set here.
  // 40K Precision is resolved without its choice: the reply is worked out from survivors removed bodyguard first.
  function strike(game,U,T,mode,buffs,deps,debuffs){
    const melee=mode==="melee";
    const R=g(game)==="aos"?AOS(deps).attack.compute(U,T,{mode:melee?"melee":"ranged",buffs},deps):AC(deps).compute(U,T,{mode:melee?"melee":"ranged",buffs,noPrecision:true,...(debuffs?{debuffs}:{})},deps);
    if(R.status!=="ok")return {status:R.status,reason:R.reason};
    const s=debuffs&&R.full?R.full:R.withBuffs; // "full" = with buffs and the defender's debuffs
    return {status:"ok",mode:melee?"melee":"ranged",volley:R.volley,expectedDamage:s.expectedDamage,expectedModels:s.expectedModels,pDestroy:s.pDestroy,
      pHalfModels:s.pHalfModels,models:s.models,wounds:s.wounds,modelsDestroyed:s.modelsDestroyed,woundsLost:s.woundsLost,applied:s.applied,
      notModelled:[...(R.notModelled.target||[]).map(x=>T.name+": "+x),...(R.notModelled.attacker||[]).map(x=>U.name+": "+x),...(R.notModelled.weapons||[]).map(x=>U.name+" "+x)],
      leader:R.leader||null,defence:defenceLine(game,T.defence&&T.defence.target)};
  }
  // the target's defensive profile as the kernel uses it, so the user can see what was counted
  function defenceLine(game,t){
    if(!t)return "";
    const L=[];
    if(g(game)!=="aos"&&t.toughness!=null)L.push("T"+t.toughness);
    if(t.save&&t.save<7)L.push("save "+t.save+"+");
    if(t.invuln)L.push("invulnerable "+t.invuln+"+");
    if(t.fnp)L.push((g(game)==="aos"?"ward ":"Feel No Pain ")+t.fnp+"+");
    if(t.dr)L.push("−"+t.dr+" Damage");
    if(t.halve)L.push("halve Damage");
    const d=t.def||{};
    if(d.hitMelee)L.push((d.hitMelee>0?"+":"")+d.hitMelee+" to be hit in melee");
    if(d.hitRanged)L.push((d.hitRanged>0?"+":"")+d.hitRanged+" to be hit by shooting");
    if(d.wound)L.push((d.wound>0?"+":"")+d.wound+" to be wounded");
    return L.join(", ");
  }
  /* 40K damaged profile, the one shape read: "While this model has X-Y wounds remaining, ... each time this model
   * makes an attack, subtract 1 from the Hit roll" (250 of 254 damaged profiles in the 2026-12-20 export). */
  function damagedHit(u){
    const t=String(u&&u.damaged||"").replace(/[\u2010-\u2015]/g,"-"),m=t.match(/while this model has (\d+)-(\d+) wounds? remaining,[^.]*?\b(?:this model|it) makes an attack, subtract 1 from the hit roll/i);
    return m?{lo:+m[1],hi:+m[2]}:null;
  }
  /* Casualty order (2026-12-22). The defender picks which models are removed. Survivors' weapons, from the full
   * unit's loadout (deps.loadout at full strength): "keep" removes the most common weapons first, so the rarest
   * (special weapons) stay; "lose" removes the rarest first. A weapon every model has is kept by every survivor.
   * Counts only: the page has no per-model loadout, so a model is assumed to carry one of the limited weapons.
   * "datasheet" (the default) is the datasheet's loadout for the surviving number of models, as before. */
  function survivorCounts(full,nFull,surv,order){
    const k=nFull-surv,out=new Map();let left=k;
    const limited=[...full].filter(([,c])=>c>0&&c<nFull).sort((a,b)=>order==="lose"?a[1]-b[1]:b[1]-a[1]);
    for(const [name,c] of full)if(!(c>0&&c<nFull))out.set(name,Math.min(c,surv));
    for(const [name,c] of limited){const r=Math.min(left,c);out.set(name,Math.min(c-r,surv));left-=r;}
    return out;
  }
  const damagedNote=u=>u&&u.damaged&&String(u.damaged).trim()?u.name+" has a damaged profile ("+String(u.damaged).replace(/\s+/g," ").trim().slice(0,160)+"): not applied, so its reply may be a little high once it is wounded.":null;
  function strikeFirstNames(game,unit){
    if(g(game)!=="aos")return (unit.abilities||[]).filter(a=>/\bfights first\b/i.test((a.name||"")+" "+(a.text||""))).map(a=>a.name);
    return (unit.abilities||[]).filter(a=>/STRIKE-FIRST/.test(a.text||"")&&!/enemy/i.test((a.text||"").split(/STRIKE-FIRST/)[0].slice(-60))).map(a=>a.name);
  }

  /* spec: {game, attacker:{unit, models}, target:{unit, models}, attack:"shoot"|"charge"|"fight",
   *        reply:"melee"|"ranged"|"none", first:"attacker"|"target"}
   * "first: target" applies only when both sides fight in melee (Fights First, STRIKE-FIRST and the like). */
  function run(spec,deps={}){
    const game=g(spec.game),A=spec.attacker||{},B=spec.target||{};
    if(!A.unit||!B.unit)return {status:"error",reason:"Choose both units."};
    const nA=Math.max(1,Math.floor(+A.models||1)),nB=Math.max(1,Math.floor(+B.models||1));
    const attack=["shoot","charge","fight"].includes(spec.attack)?spec.attack:"charge";
    const amode=attack==="shoot"?"ranged":"melee",reply=["melee","ranged","none"].includes(spec.reply)?spec.reply:(amode==="melee"?"melee":"ranged");
    const charged=attack==="charge";
    const targetFirst=spec.first==="target"&&amode==="melee"&&reply==="melee";
    // buffs the scenario itself sets: the charge (40K Lance, AoS Charge +1 Damage); in AoS the defender's
    // Anti-charge weapons get +1 Rend against a unit that charged this turn
    // plus any buffs the user ticks for each side (the attack calculator's list, spec.buffs.A / spec.buffs.B)
    const own=w=>{const b={...((spec.buffs||{})[w]||{})};delete b.charged;delete b.targetCharged;for(const k of Object.keys(b))if(!b[k])delete b[k];return b;};
    const aBuffs={...own("A"),...(charged?{charged:true}:{})},bBuffs={...own("B"),...(charged&&game==="aos"?{targetCharged:true}:{})};
    const cache=new Map();
    const order=game!=="aos"&&["keep","lose"].includes(spec.casualties)&&typeof deps.loadout==="function"?spec.casualties:"datasheet";
    const full={A:nA,B:nB},raw={A:A.unit,B:B.unit};
    const depsFor=(who,n)=>{
      if(order==="datasheet"||n>=full[who])return deps;
      const all=deps.loadout(raw[who],full[who],entry(raw[who],full[who]));
      return {...deps,loadout:(u,m,e)=>u===raw[who]?survivorCounts(all,full[who],m,order):deps.loadout(u,m,e)};
    };
    const unit=(who,n)=>{const k=who+"|"+n;if(!cache.has(k))cache.set(k,unitOf(game,raw[who],n,who,depsFor(who,n)));return cache.get(k);};
    const UA=unit("A",nA),UB=unit("B",nB);
    if(!UA||!UB)return {status:"error",reason:"A unit could not be read from the rules data."};
    // first and second: who strikes in which order
    const first=targetFirst?{who:"B",n:nB,mode:"melee",buffs:bBuffs}:{who:"A",n:nA,mode:amode,buffs:aBuffs};
    const second=targetFirst?{who:"A",n:nA,mode:"melee",buffs:aBuffs}:{who:"B",n:nB,mode:reply,buffs:bBuffs};
    const s1=strike(game,unit(first.who,first.n),unit(second.who,second.n),first.mode,first.buffs,deps);
    if(s1.status!=="ok")return {status:s1.status,reason:s1.reason,step:1};
    let s2=null;
    if(second.mode!=="none"){
      var damagedUsed=null;
      const dist=s1.modelsDestroyed;let pReply=0,ed=0,em=0,pd=0,ph=0,any=null;const parts=[];const notes=new Set();
      for(let k=0;k<second.n;k++){
        const p=dist[k]||0;if(p<EPS)continue;
        // a single-model 40K unit with a damaged profile: its reply is split by the wounds the first strike left it
        const dmg=game!=="aos"&&second.n===1&&k===0?damagedHit(second.who==="A"?A.unit:B.unit):null;
        let r=strike(game,unit(second.who,second.n-k),unit(first.who,first.n),second.mode,second.buffs,deps);
        if(dmg&&r.status==="ok"&&s1.woundsLost){
          const W=s1.woundsLost.length-1;let pd=0;for(let L=0;L<W;L++)if(W-L>=dmg.lo&&W-L<=dmg.hi)pd+=s1.woundsLost[L]||0;
          if(pd>EPS){
            const rd=strike(game,unit(second.who,1),unit(first.who,first.n),second.mode,second.buffs,deps,{hit:true});
            if(rd.status==="ok"){const a=(p-pd)/p,b=pd/p;r={...r,expectedDamage:a*r.expectedDamage+b*rd.expectedDamage,expectedModels:a*r.expectedModels+b*rd.expectedModels,pDestroy:a*r.pDestroy+b*rd.pDestroy,pHalfModels:a*r.pHalfModels+b*rd.pHalfModels};damagedUsed={p:pd,lo:dmg.lo,hi:dmg.hi};}
          }
        }
        if(r.status!=="ok"){if(r.status==="flagged"||!any)any=r;continue;}
        if(!any||any.status!=="ok")any=r;
        pReply+=p;ed+=p*r.expectedDamage;em+=p*r.expectedModels;pd+=p*r.pDestroy;ph+=p*r.pHalfModels;
        r.notModelled.forEach(x=>notes.add(x));
        parts.push({survivors:second.n-k,p,expectedDamage:r.expectedDamage,pDestroy:r.pDestroy});
      }
      const wiped=dist.slice(second.n).reduce((a,b)=>a+b,0);
      if(any&&any.status!=="ok"&&!parts.length)s2={status:any.status,reason:any.reason};
      else if(!parts.length)s2={status:"ok",mode:second.mode,pReply:0,pWiped:wiped,expectedDamage:0,expectedModels:0,pDestroy:0,pHalfModels:0,parts:[],models:first.n,wounds:s1&&any?any.wounds:null,notModelled:[],applied:[],volley:[]};
      else s2={status:"ok",mode:second.mode,pReply,pWiped:wiped,expectedDamage:ed,expectedModels:em,pDestroy:pd,pHalfModels:ph,parts,models:first.n,wounds:any.wounds,
        notModelled:[...notes],applied:any.applied,volley:any.volley,defence:any.defence,full:parts.find(x=>x.survivors===second.n)||null};
    }
    const dU=second.mode==="none"?null:(second.who==="A"?A.unit:B.unit);
    const notes=[typeof damagedUsed!=="undefined"&&damagedUsed?`${dU.name}'s damaged profile is applied: with ${damagedUsed.lo}-${damagedUsed.hi} wounds left (${pf(damagedUsed.p)} of games) its reply is at −1 to hit.`:damagedNote(dU),order!=="datasheet"&&second.mode!=="none"?(order==="keep"?"Casualties remove the most common weapons first, so survivors keep the special weapons (from the full unit's loadout; one limited weapon per model assumed).":"Casualties remove the special weapons first (the rarest weapons in the full unit's loadout; one limited weapon per model assumed)."):null].filter(Boolean);
    const sf={A:strikeFirstNames(game,A.unit),B:strikeFirstNames(game,B.unit)};
    const BL=((game==="aos"?(AOS(deps)||{}).attack:AC(deps))||{}).BUFFS||[];
    const bl=w=>Object.entries(own(w)).map(([k,v])=>{const f=BL.find(x=>x.key===k);if(!f)return k;const l=f.label.replace(/\s*\(.*\)$/,"");return f.type==="pick"?l+" "+((f.opts.find(o=>o[0]===String(v))||[])[1]||v):l;});
    const buffed=[bl("A").length?A.unit.name+": "+bl("A").join(", "):"",bl("B").length?B.unit.name+": "+bl("B").join(", "):""].filter(Boolean).join("; ");
    return {status:"ok",version:VERSION,game,attack,reply,targetFirst,charged,buffed,
      names:{A:A.unit.name,B:B.unit.name},models:{A:nA,B:nB},wounds:{A:targetFirst?s1.wounds:(s2&&s2.wounds),B:targetFirst?(s2&&s2.wounds):s1.wounds},
      order:[first.who,second.who],first:s1,second:s2,strikeFirst:sf,notes,casualties:order,
      expectedLeft:{[first.who]:first.n-(s2&&s2.status==="ok"?s2.expectedModels:0),[second.who]:second.n-s1.expectedModels}};
  }

  // ---------------------------------------------------------------- page
  const fx=(v,d=1)=>v==null||!Number.isFinite(v)?"?":(Math.round(v*10**d)/10**d).toFixed(d);
  const pf=p=>p==null?"?":p>=.9995&&p<1?">99.9%":p>0&&p<.0005?"<0.1%":Math.round(p*100)+"%";
  const ATTACKS={shoot:"shoot",charge:"charge and fight",fight:"fight"};
  function headline(R){
    const [f,s]=R.order,F=R.first,S=R.second,n=w=>R.models[w],name=w=>R.names[w];
    const lbl=w=>(n(w)>1?n(w)+" ":"")+name(w),pl=w=>n(w)>1;
    const what=(w,r)=>`expected ${fx(r.expectedDamage)} damage of ${r.wounds} wounds${n(w)>1?" ("+fx(r.expectedModels)+" of "+n(w)+" models)":""}, ${pf(r.pDestroy)} chance to destroy ${n(w)>1?"the unit":"it"}`;
    const ACT={first:["strike first against","strikes first against"],shoot:["shoot","shoots"],charge:["charge and fight","charges and fights"],fight:["fight","fights"]};
    const act=ACT[R.targetFirst?"first":R.attack][pl(f)?0:1];
    const out=[`${lbl(f)} ${act} ${lbl(s)}: ${what(s,F)}.`];
    if(S&&S.status==="ok")out.push(S.pReply<EPS?`${lbl(s)} ${pl(s)?"are":"is"} always destroyed before ${pl(s)?"they":"it"} can reply.`
      :`${S.pWiped>=.005?"In the "+pf(S.pReply)+" of games where some survive, t":"T"}he ${pl(s)?"survivors":name(s)} ${S.mode==="melee"?(pl(s)?"fight":"fights"):(pl(s)?"shoot":"shoots")} back: ${what(f,S)}${S.pWiped>=.005?" (counting every game)":""}.`);
    return out;
  }
  function stepTable(title,r,n,esc){
    if(!r)return "";
    if(r.status!=="ok")return `<h4>${esc(title)}</h4><p class="miss">${esc(r.reason||"Not resolved.")}</p>`;
    const rows=[["Expected damage","<b>"+fx(r.expectedDamage)+"</b> of "+r.wounds+" wounds"]];
    if(n>1)rows.push(["Expected models destroyed",fx(r.expectedModels)+" of "+n],["At least half the models",pf(r.pHalfModels)]);
    rows.push(["Chance the unit is destroyed","<b>"+pf(r.pDestroy)+"</b>"]);
    if(r.pReply!=null&&r.pWiped>=.005)rows.unshift(["Chance any survive to reply",pf(r.pReply)]);
    return `<h4>${esc(title)}</h4><div class="scroll"><table class="pipe"><tbody>${rows.map(([k,v])=>`<tr><th scope="row">${k}</th><td class="num">${v}</td></tr>`).join("")}</tbody></table></div>
<p class="src">${r.defence?"Target profile used: "+esc(r.defence)+". ":""}Weapons: ${esc((r.volley||[]).map(v=>v.name+" ×"+v.firers).join(", ")||"none")}${r.parts&&r.parts.length>1?" (at full strength; fewer when models are lost)":""}. ${r.applied&&r.applied.length?"Applied: "+esc(r.applied.join(", "))+".":""}</p>`;
  }
  function html(R,esc){
    if(R.status!=="ok")return `<p class="miss">${esc(R.reason)}</p>`;
    const [f,s]=R.order,nm=w=>(R.models[w]>1?R.models[w]+" ":"")+R.names[w];
    const left=w=>R.models[w]>1?`${nm(w).replace(/^\d+ /,"")}: ${fx(R.expectedLeft[w])} of ${R.models[w]} models left on average`:null;
    const sfNote=["A","B"].filter(w=>R.strikeFirst[w].length).map(w=>`${R.names[w]} has ${R.game==="aos"?"a STRIKE-FIRST":"a Fights First"} ability (${R.strikeFirst[w].join(", ")}): check whether it applies, then set who strikes first.`);
    const nmod=[...new Set([...(R.first.notModelled||[]),...(R.second&&R.second.notModelled||[])])];
    return `<div class="card sc-head"><p><b>${esc(headline(R)[0])}</b></p>${headline(R).slice(1).map(l=>`<p><b>${esc(l)}</b></p>`).join("")}
${[left("A"),left("B")].filter(Boolean).length?`<p class="src">${esc([left(f),left(s)].filter(Boolean).join("; "))}.</p>`:""}</div>
<div class="grid2"><div>${stepTable("1. "+nm(f)+" "+(R.targetFirst?(R.models[f]>1?"strike first":"strikes first"):R.models[f]>1?ATTACKS[R.attack]:ATTACKS[R.attack].replace(/^(\w+)/,"$1s").replace(/and fight$/,"and fights")),R.first,R.models[s],esc)}</div>
<div>${R.second?stepTable("2. "+R.names[s]+(R.models[s]>1?(R.second.mode==="melee"?" fight back":" shoot back")+" with what survives":(R.second.mode==="melee"?" fights back":" shoots back")+(R.first.pDestroy>=.005?" if it survives":"")),R.second,R.models[f],esc):`<h4>2. No reply</h4><p class="src">The target's reply is switched off.</p>`}</div></div>
${sfNote.map(x=>`<p class="warn">${esc(x)}</p>`).join("")}
${R.notes.map(x=>`<p class="src">${esc(x)}</p>`).join("")}
${nmod.length?`<p class="src">Not included (a condition, choice, aura or rule the page can't check): ${esc(nmod.join("; "))}.</p>`:""}
<p class="src">Exact dice maths from the datasheets${R.game==="aos"?" and warscrolls":""}: one activation each, ${R.charged?"the charge assumed to succeed (the Rule checks tab has the charge odds), ":""}${R.buffed?"with the buffs ticked for each side ("+R.buffed+"), and ":""}no other army, detachment, formation, command, spell or aura buffs. The reply is computed for every number of survivors and weighted by its chance; survivors keep the special weapons while there are enough models. ${R.game==="aos"?"In the combat phase the active player picks first, then the players alternate; STRIKE-FIRST units fight before others.":""}</p>`;
  }

  // Panel controller (browser). ctx(): {game, armies:[names], rulesFor(name)->Promise<rules>, deps}
  const DEFAULTS={"40k":{A:["Orks","Boyz",20],B:["Necrons","C’tan Shard of the Nightbringer",1]},aos:{A:["Orruk Warclans","Ardboyz",10],B:["Soulblight Gravelords","Blood Knights",5]}};
  function mount(el,ctx,esc){
    const st={game:null,buffs:{A:{},B:{}},A:{army:"",unit:"",models:null},B:{army:"",unit:"",models:null},attack:"charge",reply:"melee",first:"attacker",casualties:"datasheet",rules:{},busy:false};
    const load=async army=>{if(!army)return null;if(!st.rules[st.game+"|"+army])st.rules[st.game+"|"+army]=Promise.resolve(ctx().rulesFor(army)).catch(()=>null);return st.rules[st.game+"|"+army];};
    const unitsOf=r=>(r&&r.units||[]).filter(u=>(u.weapons||[]).length).slice().sort((a,b)=>a.name.localeCompare(b.name));
    async function reset(){
      const c=ctx();st.game=g(c.game);const d=DEFAULTS[st.game],arm=c.armies||[];
      for(const w of ["A","B"]){const [army,unit,n]=d[w],ok=arm.includes(army);st[w]={army:ok?army:arm[w==="A"?0:Math.min(1,arm.length-1)]||"",unit:ok?unit:"",models:ok?n:null};}
      st.attack="charge";st.reply="melee";st.first="attacker";st.buffs={A:{},B:{}};
    }
    // the attack calculator's buffs for this game, without the charge flags the scenario sets itself
    const buffList=()=>((st.game==="aos"?(AOS(ctx().deps)||{}).attack:AC(ctx().deps))||{}).BUFFS||[];
    async function draw(){
      const c=ctx();if(g(c.game)!==st.game)await reset();
      const R={A:await load(st.A.army),B:await load(st.B.army)},opts={};
      for(const w of ["A","B"]){
        const us=unitsOf(R[w]);opts[w]=us;
        let u=us.find(x=>x.name===st[w].unit);if(!u){u=us[0]||null;st[w].unit=u?u.name:"";st[w].models=null;}
        const sz=sizes(st.game,u);if(!st[w].models)st[w].models=sz[sz.length-1];
        st[w].u=u;st[w].sizes=sz;
      }
      const both=st.attack!=="shoot"&&st.reply==="melee";if(!both)st.first="attacker";
      let res=null;
      if(st.A.u&&st.B.u){try{res=run({game:st.game,attacker:{unit:st.A.u,models:st.A.models},target:{unit:st.B.u,models:st.B.models},attack:st.attack,reply:st.reply,first:st.first,buffs:st.buffs,casualties:st.casualties},c.deps);}catch(e){res={status:"error",reason:String(e.message||e)};}}
      const armySel=w=>`<label>${w==="A"?"Attacker's army":"Target's army"}<select data-sc="${w}-army">${(c.armies||[]).map(a=>`<option${a===st[w].army?" selected":""}>${esc(a)}</option>`).join("")}</select></label>`;
      const unitSel=w=>`<label>${w==="A"?"Attacking unit":"Target unit"}<select data-sc="${w}-unit">${opts[w].map(u=>`<option${u.name===st[w].unit?" selected":""}>${esc(u.name)}</option>`).join("")}</select></label>`;
      const modelsIn=w=>`<label>Models<input type="number" min="1" max="60" value="${st[w].models}" data-sc="${w}-models" aria-label="${w==="A"?"Attacking":"Target"} models"><span class="src" style="text-transform:none;letter-spacing:0;font-weight:400">Datasheet size${st[w].sizes.length>1?"s":""}: ${st[w].sizes.join(" or ")}</span></label>`;
      const BL=buffList().filter(f=>!["charged","targetCharged"].includes(f.key));
      const nb=w=>Object.values(st.buffs[w]).filter(Boolean).length;
      const buffBox=w=>BL.length?`<details class="sc-buffs"${nb(w)?" open":""}><summary>${w==="A"?"Attacker's":"Target's"} buffs${nb(w)?" ("+nb(w)+")":""}</summary>${BL.map(f=>f.type==="pick"
        ?`<label>${esc(f.label)}<select data-sc="${w}-buff-${f.key}">${f.opts.map(([v,l])=>`<option value="${esc(v)}"${String(st.buffs[w][f.key]||"")===v?" selected":""}>${esc(l)}</option>`).join("")}</select></label>`
        :`<label class="chk"><input type="checkbox" data-sc="${w}-buff-${f.key}"${st.buffs[w][f.key]?" checked":""}> ${esc(f.label)}</label>`).join("")}</details>`:"";
      const odd=w=>st[w].u&&!st[w].sizes.includes(st[w].models)?`<p class="warn">${esc(st[w].unit)}: ${st[w].models} is not a datasheet unit size (use it for a unit that has already lost models).</p>`:"";
      el.innerHTML=`<div class="grid2 sc-pick"><fieldset class="whatif"><legend>Attacker</legend>${armySel("A")}${unitSel("A")}${modelsIn("A")}${buffBox("A")}</fieldset>
<fieldset class="whatif"><legend>Target</legend>${armySel("B")}${unitSel("B")}${modelsIn("B")}${buffBox("B")}</fieldset></div>
<div class="grid2"><label>Attack<select data-sc="attack"><option value="charge"${st.attack==="charge"?" selected":""}>Charge, then fight</option><option value="fight"${st.attack==="fight"?" selected":""}>Fight (already in combat)</option><option value="shoot"${st.attack==="shoot"?" selected":""}>Shoot</option></select></label>
<label>Target's reply<select data-sc="reply"><option value="melee"${st.reply==="melee"?" selected":""}>Fights back</option><option value="ranged"${st.reply==="ranged"?" selected":""}>Shoots back (its next turn)</option><option value="none"${st.reply==="none"?" selected":""}>No reply</option></select></label>
${st.game!=="aos"&&st.reply!=="none"?`<label>Survivors' weapons (the defender removes the casualties)<select data-sc="casualties"><option value="datasheet"${st.casualties==="datasheet"?" selected":""}>Datasheet loadout for that many models</option><option value="keep"${st.casualties==="keep"?" selected":""}>Keep the special weapons (common ones die first)</option><option value="lose"${st.casualties==="lose"?" selected":""}>Lose the special weapons first</option></select></label>`:""}
${both?`<label>Who strikes first<select data-sc="first"><option value="attacker"${st.first==="attacker"?" selected":""}>Attacker</option><option value="target"${st.first==="target"?" selected":""}>Target (${st.game==="aos"?"STRIKE-FIRST":"Fights First"})</option></select></label>`:""}</div>
${odd("A")}${odd("B")}
<div class="sc-out" aria-live="polite">${res?html(res,esc):'<p class="src">Choose both units.</p>'}</div>`;
      el.querySelectorAll("[data-sc]").forEach(x=>x.addEventListener("change",()=>{
        const [w,k,...rest]=x.dataset.sc.split("-");
        if(!k)st[w]=x.value;
        else if(k==="buff"){const key=rest.join("-");st.buffs[w][key]=x.type==="checkbox"?x.checked:x.value;}
        else if(k==="army"){st[w].army=x.value;st[w].unit="";st[w].models=null;}
        else if(k==="unit"){st[w].unit=x.value;st[w].models=null;}
        else st[w].models=Math.max(1,Math.min(60,Math.floor(+x.value||1)));
        draw();
      }));
    }
    return {draw};
  }

  const api={VERSION,sizes,unitOf,strike,run,headline,html,mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHScenario=api;
})(typeof globalThis!=="undefined"?globalThis:this);
