/* Drill mode: a quick quiz to train instant reads of hit, wound and save odds. Each question shows an attack
 * (the rolls needed, or the profile to read them from, and at the top level one extra rule) and asks what share
 * of attacks become unsaved wounds; four choices, one right. The right answer and the explanation come from the
 * Damage odds table (WHOddsTable.perAttack, .parts, .needs), which runs the page's exact kernel in calc.js, so
 * the drill teaches exactly the numbers the table and the calculator show. Wrong choices are the usual slips:
 * a roll one step off, AP or Rend forgotten, the invulnerable save or the extra rule ignored.
 * 40K 11th edition and Age of Sigmar 4th. No AI, no data. Exposes WHDrill.
 */
(function(root){
  "use strict";
  const VERSION="drill.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const OT=deps=>deps&&deps.odds||near("./odds_table.js","WHOddsTable");
  const LEVELS={
    "40k":[{n:1,label:"Rolls only",hint:"hit, wound and save given"},{n:2,label:"Read the profile",hint:"BS, S against T, AP against the save, invulnerable saves"},{n:3,label:"Profile plus one rule",hint:"re-rolls, +1/−1, Lethal, Sustained, Devastating, Feel No Pain"}],
    aos:[{n:1,label:"Rolls only",hint:"hit, wound and save given"},{n:2,label:"Rend and wards",hint:"Rend against the save, sometimes a ward"},{n:3,label:"Plus one rule",hint:"re-rolls, +1/−1, Crit abilities"}]};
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
    game=g(game);level=Math.max(1,Math.min(3,+level||1));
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

  // ---------------------------------------------------------------- page
  function explainHtml(Q,esc){
    const E=Q.explain,fx=v=>(Math.round(v*10)/10).toFixed(1);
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
      if(st.game!==game){st.game=game;st.right=0;st.total=0;st.streak=0;st.times=[];next();}
      const Q=st.Q,L=LEVELS[game],avg=st.times.length?st.times.reduce((a,b)=>a+b,0)/st.times.length/1000:null;
      el.innerHTML=`<p class="note">Train the instant read: what share of attacks become unsaved wounds? Pick the closest. ${game==="aos"?"Age of Sigmar 4th edition rules":"11th edition core rules"}, Damage 1 per attack; the answers come from the same exact dice maths as the odds table.</p>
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
