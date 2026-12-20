/* Drill mode: a quick quiz to train instant reads of hit, wound and save odds. Each question shows an attack
 * (the rolls needed, or the profile to read them from, and at the top level one extra rule) and asks what share
 * of attacks become unsaved wounds; four choices, one right. The right answer and the explanation come from the
 * Damage odds table (WHOddsTable.perAttack, .parts, .needs), which runs the page's exact kernel in calc.js, so
 * the drill teaches exactly the numbers the table and the calculator show. Wrong choices are the usual slips:
 * a roll one step off, AP or Rend forgotten, the invulnerable save or the extra rule ignored.
 * 40K 11th edition and Age of Sigmar 4th; AoS level 4 asks about casting, chanting, banishing, charge and run
 * rolls instead (rollQuestion). No AI, no data. Exposes WHDrill.
 */
(function(root){
  "use strict";
  const VERSION="drill.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const OT=deps=>deps&&deps.odds||near("./odds_table.js","WHOddsTable");
  const MG=deps=>deps&&deps.magic||near("./aos_magic.js","WHMagic");
  const LEVELS={
    "40k":[{n:1,label:"Rolls only",hint:"hit, wound and save given"},{n:2,label:"Read the profile",hint:"BS, S against T, AP against the save, invulnerable saves"},{n:3,label:"Profile plus one rule",hint:"re-rolls, +1/−1, Lethal, Sustained, Devastating, Feel No Pain"}],
    aos:[{n:1,label:"Rolls only",hint:"hit, wound and save given"},{n:2,label:"Rend and wards",hint:"Rend against the save, sometimes a ward"},{n:3,label:"Plus one rule",hint:"re-rolls, +1/−1, Crit abilities"},
      {n:4,label:"Magic and movement",hint:"casting against unbinding, chanting with banked points, banishing, charge and run rolls"}]};
  const g=game=>game==="aos"?"aos":"40k";

  // seeded generator for tests (mulberry32); the page uses Math.random
  function seeded(seed){let a=seed>>>0;return ()=>{a=(a+0x6D2B79F5)>>>0;let t=a;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return ((t^t>>>14)>>>0)/4294967296;};}
  const pick=(rng,xs)=>xs[Math.floor(rng()*xs.length)%xs.length];

  const pct=v=>{const x=v*100;return (x>=9.95||x===0?Math.round(x):x.toFixed(1))+"%";};
  const frac=p=>{const n=Math.round(p*6);return Math.abs(p-n/6)<1e-9?n+"/6":pct(p);};
  const sv=s=>s>=7?"no save":s+"+";

  /* A question: the attack as shown, the rolls it comes to, an optional extra rule (an odds-table step key),
   * the answer (share of attacks that become unsaved wounds, Damage 1) and three wrong choices. */
  function question(game,level,rng=Math.random,deps){
    game=g(game);level=Math.max(1,Math.min(LEVELS[game].length,+level||1));
    if(level===4)return rollQuestion(rng,deps);
    const O=OT(deps);
    let h,w,s,show,why=[],stack=[],slips=[];
    if(level===1){
      h=pick(rng,[2,3,3,4,4,5,6]);w=pick(rng,[2,3,4,4,5,6]);s=pick(rng,[2,3,3,4,5,6,7]);
      show={kind:"rolls",text:`Hits on ${h}+, wounds on ${w}+, ${s>=7?"no save":"save "+s+"+"}`};
    }else if(game==="40k"){
      const f={hit:pick(rng,[2,3,3,4,4,5]),S:pick(rng,[3,4,4,5,6,7,8,9,10,12]),T:pick(rng,[3,4,4,5,6,8,9,10,11,12]),
        save:pick(rng,[2,3,3,4,5,6,7]),ap:pick(rng,[0,0,-1,-1,-2,-3]),invuln:""};
      if(f.save<7&&rng()<0.3)f.invuln=pick(rng,[4,5]);
      const n=O.needs("40k",f);h=n.hit;w=n.wound;s=n.save;
      const armour=Math.min(7,f.save+Math.abs(f.ap));
      show={kind:"profile",text:`BS ${f.hit}+, S${f.S}, AP ${f.ap?"−"+Math.abs(f.ap):"0"} into T${f.T}, ${f.save>=7?"no save":"Sv "+f.save+"+"}${f.invuln?" ("+f.invuln+"+ invulnerable)":""}`,f};
      why.push(`S${f.S} against T${f.T}: ${f.S>=2*f.T?"double or more, ":f.S>f.T?"higher, ":f.S===f.T?"equal, ":2*f.S<=f.T?"half or less, ":"lower, "}wounds on ${w}+.`);
      if(f.save<7)why.push(`Sv ${f.save}+ with AP ${f.ap?"−"+Math.abs(f.ap):"0"}: ${sv(armour)}${f.invuln?(n.invulnUsed?`, so the ${f.invuln}+ invulnerable save is better and is used`:`; the ${f.invuln}+ invulnerable save is not better`):""}.`);
      if(f.ap&&f.save<7)slips.push(["AP left out",Math.min(7,f.invuln?Math.min(f.save,f.invuln):f.save)]);
      if(n.invulnUsed)slips.push(["the invulnerable save left out",armour]);
    }else{
      const f={hit:pick(rng,[3,3,4,4,5]),wound:pick(rng,[2,3,3,4,4,5]),rend:pick(rng,[0,1,1,2,3]),save:pick(rng,[3,4,4,5,6,7])};
      h=f.hit;w=f.wound;s=Math.min(7,f.save+f.rend);
      if(rng()<0.3)stack.push(pick(rng,["ward6","ward5"]));
      show={kind:"profile",text:`Hit ${f.hit}+, Wound ${f.wound}+, Rend ${f.rend} into Save ${f.save>=7?"none":f.save+"+"}${stack.length?" with a "+(stack[0]==="ward5"?"5+":"6+")+" ward":""}`,f};
      if(f.save<7)why.push(`Save ${f.save}+ with Rend ${f.rend}: ${sv(s)}.`);
      if(f.rend&&f.save<7)slips.push(["Rend left out",f.save]);
    }
    let extra=null;
    if(level===3){
      const ok=O.STEPS[game].filter(st=>!stack.includes(st.key)&&!/^(ward|fnp)/.test(st.key)&&st.key!=="sv"&&st.key!=="ap");
      extra=pick(rng,ok).key;stack.push(extra);
    }
    const label=k=>O.STEPS[game].find(st=>st.key===k).label;
    const answer=O.perAttack(game,h,w,s,stack.length?stack:null,deps);
    const P=O.parts(game,h,w,s,deps);
    // the slips: one step off on each roll, the save one off, the extra rule left out, the save left out
    const val=(hh,ww,ss,st=stack)=>O.perAttack(game,hh,ww,ss,st.length?st:null,deps);
    const cands=[];
    if(extra)cands.push(["the extra rule left out",null,val(h,w,s,stack.filter(k=>k!==extra))]);
    if(stack.some(k=>/^ward/.test(k)))cands.push(["the ward left out",null,val(h,w,s,stack.filter(k=>!/^ward/.test(k)))]);
    for(const [what,ss] of slips)cands.push([what,null,val(h,w,ss)]);
    if(s<7)cands.push(["the save left out",null,val(h,w,7)]);
    if(s>2)cands.push(["the save one better",null,val(h,w,s-1)]);
    if(s<7)cands.push(["the save one worse",null,val(h,w,s+1)]);
    if(h>2)cands.push(["the hit roll one step better",null,val(h-1,w,s)]);if(h<6)cands.push(["the hit roll one step worse",null,val(h+1,w,s)]);
    if(w>2)cands.push(["the wound roll one step better",null,val(h,w-1,s)]);if(w<6)cands.push(["the wound roll one step worse",null,val(h,w+1,s)]);
    const shown=new Set([pct(answer)]),wrong=[];
    const far=v=>Math.abs(v-answer)>=Math.max(0.01,answer*0.08)&&wrong.every(x=>Math.abs(x.v-v)>=Math.max(0.008,v*0.06));
    const pool=cands.map(([why,,v])=>({why,v})).filter(c=>c.v>0&&c.v<=1);
    while(pool.length&&wrong.length<3){
      const i=Math.floor(rng()*pool.length)%pool.length,c=pool.splice(i,1)[0];
      if(!shown.has(pct(c.v))&&far(c.v)){shown.add(pct(c.v));wrong.push(c);}
    }
    for(const m of [1.5,0.6,2,0.4,2.5,0.3,3,0.2,1.25,0.8,4,0.15,5,0.1,1.15,0.88]){if(wrong.length>=3)break;const v=answer*m;if(v>0.95)continue;if(!shown.has(pct(v))&&far(v)){shown.add(pct(v));wrong.push({why:null,v});}}
    const options=[{v:answer,right:true},...wrong.map(x=>({v:x.v,right:false,why:x.why}))].sort((a,b)=>a.v-b.v);
    const explain={derive:why,parts:`${frac(P.hit)} hit × ${frac(P.wound)} wound × ${frac(P.saveFail)} ${s>=7?"(no save)":"fail the save"} = ${pct(P.total)}`,
      rule:stack.length?{label:stack.map(label).join(" + "),base:P.total,val:answer}:null,per10:answer*10};
    return {version:VERSION,game,level,h,w,s,stack,extra,show,answer,options,correct:options.findIndex(o=>o.right),explain};
  }
  const answerText=(Q,i)=>pct(Q.options[i].v);

  /* AoS level 4: one roll the game turns on, with the exact chance from aos_magic.js (casting, chanting and
   * banishing as summarised there from the core rules' Magic section) or 2D6 / D6 sums (charge roll, run roll).
   * Wrong choices are the usual slips: the unbind or the modifier forgotten, banked points or extra manifestations
   * ignored, the charge counted from the gap instead of the gap less half an inch, two charge dice instead of one. */
  const sum2=n=>{let p=0;for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)if(a+b>=n)p+=1/36;return p;};
  const sum1=n=>Math.max(0,Math.min(6,7-n))/6;
  function rollQuestion(rng,deps){
    const M=MG(deps),kind=pick(rng,["cast","cast","chant","banish","charge","charge","run"]),why=[],c=[];
    let text,answer;
    if(kind==="cast"){
      const cv=pick(rng,[5,6,6,7,7,8,9]),mod=pick(rng,[0,0,1,-1]),ub=rng()<0.6;
      const p=M.castOdds(cv,mod,ub?{mod:0}:null);answer=ub?p.goesOff:p.cast;
      text=`Casting value ${cv}${mod?`, ${mod>0?"+":"−"}1 to the casting roll`:""}${ub?", an enemy WIZARD within 30″ will try to unbind":""}: chance the spell goes off`;
      why.push(`Cast on 2D6${mod?(mod>0?" + 1":" − 1"):""} of ${cv} or more, and two unmodified 1s always miscast: ${pct(p.cast)}.`);
      if(ub)why.push(`The unbinder needs 2D6 above your roll, so higher casting rolls are safer: ${pct(p.goesOff)} cast and not unbound.`);
      if(ub)c.push(["the unbind ignored",p.cast]);
      if(mod)c.push(["the modifier left out",ub?M.castOdds(cv,0,{mod:0}).goesOff:M.castOdds(cv,0).cast]);
      c.push(["the casting value one lower",ub?M.castOdds(cv-1,mod,{mod:0}).goesOff:M.castOdds(cv-1,mod).cast],["the casting value one higher",ub?M.castOdds(cv+1,mod,{mod:0}).goesOff:M.castOdds(cv+1,mod).cast]);
    }else if(kind==="chant"){
      const cv=pick(rng,[3,4,4,5,6,7]),rp=pick(rng,[0,0,1,2,3]);
      const p=M.chantOdds(cv,0,rp,1);answer=p.thisTurn;
      text=`Chanting value ${cv}, ${rp?rp+" ritual point"+(rp===1?"":"s")+" banked":"no ritual points banked"}: chance the prayer is answered this turn`;
      why.push(`Chant on D6; an unmodified 1 always fails. Otherwise the roll${rp?" plus the "+rp+" banked":""} must reach ${cv}: ${pct(answer)}.`);
      if(rp)c.push(["the banked points left out",M.chantOdds(cv,0,0,1).thisTurn]);
      c.push(["a 1 counted as a success",sum1(Math.max(1,cv-rp))],["the value one lower",M.chantOdds(cv-1,0,rp,1).thisTurn]);
    }else if(kind==="banish"){
      const bv=pick(rng,[6,7,7,8,9,10]),n=pick(rng,[1,1,2,3]);
      answer=M.banishOdds(bv,n-1);
      text=`Banishment value ${bv}, the enemy has ${n} manifestation${n===1?"":"s"} on the battlefield: chance one is banished`;
      why.push(`Banish on 2D6${n>1?" + "+(n-1)+" (1 for each enemy manifestation after the first)":""}, ${bv} or more: ${pct(answer)}.`);
      if(n>1)c.push(["the extra manifestations left out",M.banishOdds(bv,0)]);
      c.push(["one manifestation too many counted",M.banishOdds(bv,n)],["the value one higher",M.banishOdds(bv+1,n-1)]);
    }else if(kind==="charge"){
      const gap=pick(rng,[4,5,6,7,8,9,10,11]),plus=rng()<0.3,one=!plus&&rng()<0.2,need=Math.ceil(gap-0.5)-(plus?1:0);
      answer=one?sum1(need):sum2(need);
      text=`The enemy unit is ${gap}″ away${plus?", +1 to your charge roll":""}${one?", and an ability lets you roll only 1 charge dice":""}: chance the charge reaches (within ½″)`;
      why.push(`A charge ends within ½″, so ${gap}″ needs ${gap-0.5}″: ${need} or more on ${one?"D6":"2D6"}${plus?" after the +1":""}, ${pct(answer)}.`);
      c.push(["the full gap counted, not the gap less ½″",one?sum1(need+1):sum2(need+1)]);
      if(plus)c.push(["the +1 left out",sum2(need+1)]);
      if(one)c.push(["two dice rolled",sum2(need)]);
    }else{
      const mv=pick(rng,[4,5,6,6,8,10]),extra=pick(rng,[2,3,4,5,6]),dist=mv+extra;
      answer=sum1(extra);
      text=`Move ${mv}″, the objective is ${dist}″ away: chance a run gets there this turn`;
      why.push(`A run adds D6 to the Move: you need ${extra} or more on the D6, ${pct(answer)}. At the Double (1 CP) makes the run roll a 6, so it is worth it here when the chance is low and the move matters (the replay uses it when you need 4 or more).`);
      c.push(["2D6 rolled instead of D6",sum2(extra)],["the run roll one short",sum1(extra+1)]);
    }
    const shown=new Set([pct(answer)]),wrong=[];
    const far=v=>Math.abs(v-answer)>=0.02&&wrong.every(x=>Math.abs(x.v-v)>=0.02);
    for(const [w,v] of c){if(wrong.length>=3)break;if(v>0&&v<=1&&!shown.has(pct(v))&&far(v)){shown.add(pct(v));wrong.push({why:w,v});}}
    const fill=[1.5,0.6,1.3,0.75,2,0.4,1.15,0.88].map(m=>answer*m).concat([-0.1,0.1,-0.2,0.2,-0.3,0.3,-0.45].map(d=>answer+d));
    for(const v of fill){if(wrong.length>=3)break;if(v<=0||v>=1)continue;if(!shown.has(pct(v))&&far(v)){shown.add(pct(v));wrong.push({why:null,v});}}
    const options=[{v:answer,right:true},...wrong.map(x=>({v:x.v,right:false,why:x.why}))].sort((a,b)=>a.v-b.v);
    return {version:VERSION,game:"aos",level:4,kind,stack:[],extra:null,show:{kind:"roll",text},answer,options,correct:options.findIndex(o=>o.right),
      explain:{derive:why,parts:null,rule:null,per10:null}};
  }

  // ---------------------------------------------------------------- page
  function explainHtml(Q,esc){
    const E=Q.explain,fx=v=>(Math.round(v*10)/10).toFixed(1);
    if(E.parts==null)return `<p>${esc(E.derive.join(" "))}</p>`;
    return `${E.derive.length?`<p>${esc(E.derive.join(" "))}</p>`:""}<p>${esc(E.parts)}.</p>
${E.rule?`<p>With <b>${esc(E.rule.label)}</b>: <b>${pct(E.rule.val)}</b> (${pct(E.rule.base)} without it).</p>`:""}
<p>That is about <b>${fx(E.per10)}</b> unsaved wounds for every 10 attacks.</p>`;
  }
  // Panel controller (browser). ctx(): {game}. opts: {rng, now, storage}
  function mount(el,ctx,esc,opts={}){
    const rng=opts.rng||Math.random,now=opts.now||(()=>Date.now());
    let store=opts.storage;if(!store){try{store=root.localStorage;}catch(e){store=null;}}
    const best=game=>{try{return +(store&&store.getItem("wh-drill-best-"+game))||0;}catch(e){return 0;}};
    const setBest=(game,v)=>{try{store&&store.setItem("wh-drill-best-"+game,String(v));}catch(e){}};
    const st={game:null,level:1,Q:null,chosen:null,t0:0,right:0,total:0,streak:0,times:[]};
    function next(){st.Q=question(st.game,st.level,rng);st.chosen=null;st.t0=now();}
    function draw(){
      const game=g(ctx().game);
      if(st.game!==game){st.game=game;st.level=Math.min(st.level,LEVELS[game].length);st.right=0;st.total=0;st.streak=0;st.times=[];next();}
      const Q=st.Q,L=LEVELS[game],avg=st.times.length?st.times.reduce((a,b)=>a+b,0)/st.times.length/1000:null;
      el.innerHTML=`<p class="note">${st.level===4?"Train the instant read on the rolls the game turns on: casting, chanting, banishing, charging and running. Pick the closest. Age of Sigmar 4th edition rules; the answers are the exact dice sums, and casting, chanting and banishing come from the same maths as the magic odds tables.":`Train the instant read: what share of attacks become unsaved wounds? Pick the closest. ${game==="aos"?"Age of Sigmar 4th edition rules":"11th edition core rules"}, Damage 1 per attack; the answers come from the same exact dice maths as the odds table.`}</p>
<div class="dr-bar"><label>Level<select data-dr="level">${L.map(l=>`<option value="${l.n}"${l.n===st.level?" selected":""}>${l.n}. ${esc(l.label)}</option>`).join("")}</select></label>
<p class="dr-score" aria-live="polite"><b>${st.right}</b> of ${st.total} right · streak <b>${st.streak}</b> · best ${best(game)}${avg!=null?` · ${avg.toFixed(1)} s a question`:""}</p></div>
<p class="src">${esc(L[st.level-1].hint)}.</p>
<div class="dr-q"><p class="dr-attack">${esc(Q.show.text)}${Q.extra?` <span class="chip">+ ${esc(OT().STEPS[Q.game].find(s=>s.key===Q.extra).label)}</span>`:""}</p>
<div class="dr-opts" role="group" aria-label="Choices">${Q.options.map((o,i)=>`<button type="button" class="dr-opt${st.chosen==null?"":o.right?" ok":i===st.chosen?" bad":""}" data-opt="${i}"${st.chosen!=null?" disabled":""}>${pct(o.v)}</button>`).join("")}</div></div>
<div class="dr-explain" aria-live="polite">${st.chosen==null?"":`<p class="${Q.options[st.chosen].right?"pos":"neg"}"><b>${Q.options[st.chosen].right?"Right":"Not quite"}</b>${Q.options[st.chosen].right?"":`: it's ${pct(Q.answer)}${Q.options[st.chosen].why?` (${esc(pct(Q.options[st.chosen].v))} is the answer with ${esc(Q.options[st.chosen].why)})`:""}`}.</p>${explainHtml(Q,esc)}<button type="button" class="go sm" data-dr="next">Next question</button>`}</div>`;
      el.querySelectorAll("[data-opt]").forEach(b=>b.addEventListener("click",()=>{
        if(st.chosen!=null)return;st.chosen=+b.dataset.opt;st.total++;st.times.push(Math.max(0,now()-st.t0));
        if(st.Q.options[st.chosen].right){st.right++;st.streak++;if(st.streak>best(st.game))setBest(st.game,st.streak);}else st.streak=0;
        draw();const n=el.querySelector('[data-dr="next"]');if(n&&n.focus)n.focus();}));
      const lv=el.querySelector('[data-dr="level"]');lv.addEventListener("change",()=>{st.level=+lv.value;next();draw();});
      const nx=el.querySelector('[data-dr="next"]');if(nx)nx.addEventListener("click",()=>{next();draw();const o=el.querySelector("[data-opt]");if(o&&o.focus)o.focus();});
    }
    return {draw,state:st};
  }

  const api={VERSION,LEVELS,seeded,question,answerText,mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHDrill=api;
})(typeof globalThis!=="undefined"?globalThis:this);
