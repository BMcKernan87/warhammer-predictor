/* Attack calculator in the Tactical decision planner: one unit of one list attacks one unit of the other.
 * Three columns from the exact kernel in calc.js (resolve): the base attack from the datasheets, the
 * attack with buffs (attached leaders' unconditional attack modifiers, read from their datasheets, plus
 * any the user ticks for army, detachment, stratagem or aura effects), and the same attack after the
 * defender's debuffs that the user ticks. The page never decides that a buff or debuff is legal in a
 * given moment: the user picks them, and each column lists what was applied. No AI, no tournament data.
 * Depends on WHCalc, WHRulesInPlay (unit groups) and WHArmyBreakdown (weapons, defensive profiles,
 * leader buffs). In Node pass them in `deps`. 40K only.
 */
(function(root){
  "use strict";
  const VERSION="attack-calc.v1";
  const near=(file,name)=>{if(root[name])return root[name];try{return typeof module!=="undefined"&&module.exports&&typeof require==="function"?require(file):undefined;}catch(e){return undefined;}};
  const GLOBALS={WHCalc:()=>near("./calc.js","WHCalc"),WHRulesInPlay:()=>near("./rules_in_play.js","WHRulesInPlay"),WHArmyBreakdown:()=>near("./army_breakdown.js","WHArmyBreakdown")};
  const dep=(deps,key,name)=>deps&&deps[key]||(GLOBALS[name]?GLOBALS[name]():undefined);

  // Buffs the user can add (attacker) and debuffs (defender). Values are what calc.js understands.
  const BUFFS=[
    {key:"hit",label:"+1 to hit",type:"bool"},{key:"wound",label:"+1 to wound",type:"bool"},
    {key:"rerollHits",label:"Re-roll hits",type:"pick",opts:[["","none"],["ones","1s"],["all","all fails"]]},
    {key:"rerollWounds",label:"Re-roll wounds",type:"pick",opts:[["","none"],["ones","1s"],["all","all fails"]]},
    {key:"critHitOn",label:"Critical hits on 5+",type:"bool"},
    {key:"ap",label:"Improve AP by 1",type:"bool"},{key:"strength",label:"+1 Strength",type:"bool"},
    {key:"attacks",label:"+1 Attack per model",type:"bool"},{key:"extraDamage",label:"+1 Damage",type:"bool"},
    {key:"lethal",label:"Lethal Hits",type:"bool"},
    {key:"sustained",label:"Sustained Hits",type:"pick",opts:[["","none"],["1","1"],["2","2"]]},
    {key:"dev",label:"Devastating Wounds",type:"bool"},{key:"ignoresCover",label:"Ignores Cover",type:"bool"},
    {key:"stationary",label:"Remained stationary (Heavy)",type:"bool"},{key:"charged",label:"Charged this turn (Lance)",type:"bool"},
    {key:"halfRange",label:"Within half range (Melta, Rapid Fire)",type:"bool"},
    {key:"indirect",label:"Indirect shooting (only 6s hit)",type:"bool"},
    {key:"spotted",label:"…stationary, target spotted (4+)",type:"bool"},
    {key:"epic",label:"Epic Challenge (a CHARACTER's melee weapons gain Precision)",type:"bool"}];
  const DEBUFFS=[
    {key:"hit",label:"−1 to be hit",type:"bool"},{key:"wound",label:"−1 to be wounded",type:"bool"},
    {key:"cover",label:"Benefit of cover (ranged: BS worse by 1)",type:"bool"},
    {key:"apWorse",label:"Worsen AP by 1",type:"bool"},
    {key:"dr",label:"−1 Damage",type:"bool"},{key:"halve",label:"Halve Damage",type:"bool"},
    {key:"fnp",label:"Feel No Pain",type:"pick",opts:[["","none"],["6","6+"],["5","5+"],["4","4+"]]},
    {key:"invuln",label:"Invulnerable save",type:"pick",opts:[["","none"],["6","6+"],["5","5+"],["4","4+"],["3","3+"]]}];
  const SCOPE_NOTE="Hit and wound roll modifiers are capped at +1/−1 in total (core rules 02.02.01), after adding them all up, so a ticked −1 on top of the datasheet's matters only against an attacker with +1. Other modifiers are cumulative too: −1 Damage and worsened AP stack with the datasheet's (AP is never worse than 0, Damage never below 1). Feel No Pain and invulnerable saves do not stack: the better one is used.";

  // ---------------------------------------------------------------- units and weapons
  function units(match,deps={}){
    const AB=dep(deps,"ab","WHArmyBreakdown");
    return AB.unitFacts(match,deps).map(U=>({...U,leader:U.G.bodyguard?U.G.characters.map(c=>AB.leaderBuffs(c.unit)):[]}));
  }
  // Every attacking profile of a unit, with the most models that can use it (the page's loadout).
  function profiles(U){
    const out=[];
    // a model fights with one melee weapon, so a melee profile is never used by more models than the unit has
    U.weapons.forEach(({e,list},mi)=>list.forEach(w=>out.push({key:mi+":"+w.name+(w.melee?":m":":r"),member:mi,models:e.models||1,unit:e.unit?.name||"",name:w.name,base:w.base,melee:w.melee,
      max:w.melee?Math.min(w.firers,e.models||1):w.firers,range:w.range,extra:!!w.extra,weapon:w.weapon})));
    return out;
  }
  /* Profiles that are ways of using the same weapon ("– standard" / "– supercharge", "– strike" / "– sweep") share its uses:
   * [{key, member, base, melee, keys, names, max, used, left}] for the weapons with more than one profile. */
  function shared(U,sel={},ps=profiles(U),counts=dep({},"calc","WHCalc").profileAllowances(ps,sel).counts){
    const g=new Map();
    for(const p of ps){const k=p.member+"|"+p.base+"|"+p.melee;(g.get(k)||g.set(k,[]).get(k)).push(p);}
    return [...g].filter(([,ps])=>ps.length>1&&new Set(ps.map(p=>p.name)).size>1).map(([key,ps])=>{
      const max=Math.max(...ps.map(p=>p.max)),used=ps.reduce((t,p)=>t+counts[p.key],0);
      return {key,member:ps[0].member,base:ps[0].base,melee:ps[0].melee,keys:ps.map(p=>p.key),names:ps.map(p=>p.name),max,used,left:max-used};});
  }
  /* Default selection for one mode against one target. Shooting: every ranged profile at its loadout count,
   * except that only the best variant of a weapon ("– standard" / "– supercharge") is used. Melee: each
   * model fights with one melee weapon (Extra Attacks weapons come on top), so the unit's models are given
   * to the strongest profiles first, up to each profile's loadout count. The user can change every count. */
  function defaultSelection(U,T,mode,deps={}){
    const C=dep(deps,"calc","WHCalc"),melee=mode==="melee",sel={},tgt=T&&T.defence&&T.defence.target;
    const per=p=>{if(!tgt)return 0;try{return C.resolve([{weapon:p.weapon,firers:1}],tgt,"40k",{}).expectedDamage;}catch(er){return -1;}};
    const ps=profiles(U).filter(p=>p.melee===melee);
    if(!melee){
      const groups=new Map();
      for(const p of ps){const k=p.member+"|"+p.base;(groups.get(k)||groups.set(k,[]).get(k)).push(p);}
      for(const vs of groups.values()){let best=vs[0],bv=-Infinity;if(vs.length>1)for(const v of vs){const x=per(v);if(x>bv){bv=x;best=v;}}for(const v of vs)sel[v.key]=v===best?v.max:0;}
      return sel;
    }
    for(const mi of new Set(ps.map(p=>p.member))){
      const mine=ps.filter(p=>p.member===mi).map(p=>({p,v:per(p)})).sort((a,b)=>b.v-a.v);
      let left=mine[0]?mine[0].p.models:0;
      const used=new Map();
      for(const {p} of mine){
        const allocated=used.get(p.base)||0,available=Math.max(0,p.max-allocated);
        const n=p.extra?available:Math.min(available,left);
        sel[p.key]=n;used.set(p.base,allocated+n);if(!p.extra)left-=n;
      }
    }
    return sel;
  }

  // ---------------------------------------------------------------- the three scenarios
  const rrRank={"":0,ones:1,all:2};
  function mergeBuffs(...list){
    const m={};
    for(const b of list)for(const [k,v] of Object.entries(b||{})){
      if(v==null||v===""||v===false||v===0)continue;
      if(k==="rerollHits"||k==="rerollWounds"){if((rrRank[v]||0)>(rrRank[m[k]||""]||0))m[k]=v;}
      else if(k==="sustained")m[k]=Math.max(m[k]||0,+v);
      else if(k==="critHitOn")m[k]=v===true||+v===5?5:6;
      else if(typeof v==="boolean")m[k]=true;
      else m[k]=Math.max(m[k]||0,+v);
    }
    return m;
  }
  // calc.js mods from merged buffs: booleans to numbers where it expects them
  function toMods(b){
    const m={};
    if(b.hit)m.hit=1;if(b.wound)m.wound=1;
    if(b.rerollHits)m.rerollHits=b.rerollHits;if(b.rerollWounds)m.rerollWounds=b.rerollWounds;
    if(b.critHitOn===5)m.critHitOn=5;
    if(b.strength)m.strength=1;if(b.attacks)m.attacks=1;if(b.extraDamage)m.extraDamage=1;
    if(b.lethal)m.lethal=true;if(b.sustained)m.sustained=b.sustained;if(b.dev)m.dev=true;
    if(b.indirect)m.indirect=true;if(b.indirect&&b.spotted)m.spotted=true;
    if(b.ignoresCover)m.ignoresCover=true;if(b.stationary)m.stationary=true;if(b.charged)m.charged=true;if(b.halfRange)m.halfRange=true;
    if(b.snap)m.snap=true;
    return m;
  }
  function debuffTarget(t,d,melee){
    if(!d)return t;
    const def={...(t.def||{})},x={...t,def};
    if(d.hit){if(melee)def.hitMelee=(def.hitMelee||0)-1;else def.hitRanged=(def.hitRanged||0)-1;}
    if(d.wound)def.wound=(def.wound||0)-1;
    // 02.02.01: modifiers are cumulative (−1 Damage stacks with the datasheet's); Feel No Pain and
    // invulnerable saves are not, so the better one is used. Applied to every model of a mixed unit.
    const one=p=>{const y={...p};
      if(d.dr)y.dr=(y.dr||0)+1;
      if(d.halve)y.halve=true;
      if(d.fnp)y.fnp=y.fnp?Math.min(y.fnp,+d.fnp):+d.fnp;
      if(d.invuln)y.invuln=y.invuln?Math.min(y.invuln,+d.invuln):+d.invuln;
      return y;};
    const y=one(t);for(const k of ["dr","halve","fnp","invuln"])x[k]=y[k];
    if(t.perModel)x.perModel=t.perModel.map(one);
    return x;
  }
  function scenario(volley,target,buffs,debuffs,melee,C,ro={}){
    const mods=toMods(buffs);
    if(debuffs&&debuffs.cover&&!melee)mods.cover=true;
    const ap=buffs.ap?1:0;
    // AP is per weapon: "worsen AP by 1" never takes a weapon below AP 0
    // what was added, in words (calc.js itself reports Heavy, Lance, cover and the target's own modifiers)
    const LABEL={hit:"+1 to hit",wound:"+1 to wound",critHitOn:"critical hits on 5+",strength:"+1 Strength",attacks:"+1 Attack per model",extraDamage:"+1 Damage",
      lethal:"Lethal Hits",dev:"Devastating Wounds",ignoresCover:"Ignores Cover",halfRange:"within half range"};
    const extra=Object.keys(LABEL).filter(k=>buffs[k]&&!(k==="critHitOn"&&buffs[k]!==5)).map(k=>LABEL[k]);
    if(buffs.rerollHits)extra.push("re-roll hits"+(buffs.rerollHits==="ones"?" of 1":""));if(buffs.rerollWounds)extra.push("re-roll wounds"+(buffs.rerollWounds==="ones"?" of 1":""));
    if(buffs.sustained)extra.push("Sustained Hits "+buffs.sustained);if(ap)extra.push("AP improved by 1");
    // AP: improvements and the target's worsening are cumulative, and AP is never worse than 0 (calc.js)
    if(ap)mods.ap=1;
    if(debuffs&&debuffs.apWorse)mods.apWorse=1;
    const v=volley.map(x=>({weapon:x.weapon,firers:x.firers}));
    const t=debuffTarget(target,debuffs,melee);
    const r=C.resolve(v,t,"40k",mods,ro);
    if(t.dr&&t.dr!==(target.dr||0))extra.push("−1 Damage");if(t.halve&&!target.halve)extra.push("Halve Damage");
    if(t.fnp&&t.fnp!==target.fnp)extra.push("Feel No Pain "+t.fnp+"+");if(t.invuln&&t.invuln!==target.invuln)extra.push(t.invuln+"+ invulnerable save");
    const lost=r.woundsLost,total=lost.length-1;
    return {expectedDamage:r.expectedDamage,expectedModels:r.expectedModels,pDestroy:r.pDestroy,
      pHalfModels:r.pAtLeastModels(Math.ceil((t.models||1)/2)),models:t.models||1,wounds:total,
      modelsDestroyed:r.modelsDestroyed,woundsLost:r.woundsLost,
      steps:r.steps.map(s=>({weapon:s.weapon,firers:s.firers,attacks:s.attacks,hits:s.hits,wounds:s.wounds,unsaved:s.unsaved+s.mortal,saveNeed:s.probs.saveNeed,applied:s.probs.applied||[]})),
      applied:[...new Set([...extra,...r.steps.flatMap(s=>s.probs.applied||[])])],allocation:r.allocation||null,
      precisionCharacter:r.precision?r.precision.pCharacterDestroyed:null};
  }
  function compute(U,T,opts={},deps={}){
    const C=dep(deps,"calc","WHCalc");
    const mode=opts.mode==="melee"?"melee":"ranged",melee=mode==="melee";
    if(!T||!T.defence)return {status:"error",reason:"Choose a target."};
    if(T.defence.status==="flagged")return {status:"flagged",reason:"Target not resolved exactly: "+T.defence.reason};
    const sel=opts.sel||defaultSelection(U,T,mode,deps);
    const volley=[];
    const ps=profiles(U).filter(p=>p.melee===melee),allocation=C.profileAllowances(ps,sel);
    if(allocation.error){
      const over=shared(U,sel,ps,allocation.counts).filter(g=>g.left<0);
      const why=over.map(g=>g.names.join(" and ")+" draw on the same weapons. For these profiles this unit has "+g.max+", and "+g.used+" are selected.").join(" ");
      return {status:"error",invalid:true,reason:[why,allocation.error].filter(Boolean).join(" ")};
    }
    for(const p of ps){
      const n=allocation.counts[p.key];
      if(n)volley.push({weapon:p.weapon,firers:n,key:p.key});
    }
    if(!volley.length)return {status:"error",reason:`No ${melee?"melee":"ranged"} weapons selected.`};
    // Ordinary melee profiles compete for fighters within each member of an attached unit.
    // Extra Attacks still use their own profile limits, but never consume an ordinary fighter.
    const over=[];
    if(melee)for(const mi of new Set(ps.map(p=>p.member))){
      const ordinary=ps.filter(p=>p.member===mi&&!p.extra);
      if(ordinary.length&&ordinary.reduce((n,p)=>n+allocation.counts[p.key],0)>ordinary[0].models)over.push(ordinary[0].unit);
    }
    if(over.length)return {status:"error",invalid:true,overMelee:over,
      reason:`More fighters selected than models available for ${over.join(", ")}. Choose one ordinary melee weapon per model. Extra Attacks can be added separately.`};
    // Epic Challenge (core stratagem, 2026-12-22): one CHARACTER model's melee weapons gain Precision for the phase.
    // The first selected CHARACTER entry is that model.
    // The unbuffed column keeps the weapons as they are; "With buffs" and the last column use the Precision copy.
    let epic=null,epicVolley=volley;
    if(melee&&(opts.epic||(opts.buffs||{}).epic)){
      const isChar=v=>((U.weapons[+v.key.split(":")[0]]||{}).e?.unit?.keywords||[]).some(k=>String(k).toUpperCase()==="CHARACTER");
      const first=volley.find(isChar);
      if(first){const mi=first.key.split(":")[0];epicVolley=volley.map(v=>v.key.split(":")[0]===mi&&!v.weapon.precision?{...v,weapon:{...v.weapon,precision:true}}:v);epic=U.weapons[+mi].e.unit.name;}
    }
    const lb=(U.leader||[]),leaderMods=mergeBuffs(...lb.map(b=>b[mode]));
    const usesBodyguard=U.G.bodyguard&&volley.some(v=>U.weapons[+v.key.split(":")[0]].e===U.G.bodyguard);
    const leaderApplied=usesBodyguard?leaderMods:{};
    const user=opts.buffs||{},debuffs=opts.debuffs||{};
    const buffed=mergeBuffs(leaderApplied,user);
    const tgt=T.defence.target;
    try{
      // opts.noPrecision: allocate as if no weapon had Precision (the five-round replay, which removes the bodyguard first)
      const ro=opts.noPrecision?{noPrecision:true}:{};
      const base=scenario(volley,tgt,{},null,melee,C,ro);
      const withBuffs=scenario(epicVolley,tgt,buffed,null,melee,C,ro);
      const full=scenario(epicVolley,tgt,buffed,debuffs,melee,C,ro);
      return {status:"ok",version:VERSION,mode,attacker:U.name,target:T.name,scope:T.defence.scope,partial:T.defence.status==="partial",
        volley:volley.map(v=>({key:v.key,name:v.weapon.name,firers:v.firers})),overMelee:over,
        leader:{applied:usesBodyguard?lb.flatMap(b=>b.quantified):[],unquantified:lb.flatMap(b=>b.unquantified),idle:!usesBodyguard&&lb.some(b=>b.quantified.length)},
        buffs:buffed,debuffs,base,withBuffs,full,
        notModelled:{target:T.defence.notModelled||[],weapons:[...new Set(volley.flatMap(v=>(C.notModelled?C.notModelled(v.weapon):[]).map(x=>v.weapon.name+": "+x)))]},
        precision:epicVolley.some(v=>v.weapon.precision)&&(tgt.perModel||[]).some(p=>p.character),precisionApplied:!opts.noPrecision,epic};
    }catch(e){return {status:"error",reason:String(e.message||e)};}
  }

  // ---------------------------------------------------------------- page
  const fx=(v,d=1)=>(Math.round(v*10**d)/10**d).toFixed(d);
  const pf=p=>p>=.9995&&p<1?">99.9%":p>0&&p<.0005?"<0.1%":Math.round(p*100)+"%";
  function html(R,esc){
    if(R.status!=="ok")return `<p role="alert" class="miss">${esc(R.reason)}</p>`;
    const cols=[["Base attack",R.base],["With buffs",R.withBuffs],["With buffs and enemy debuffs",R.full]];
    const row=(label,f)=>`<tr><th scope="row">${label}</th>${cols.map(([,s])=>`<td class="num">${f(s)}</td>`).join("")}</tr>`;
    const weaponRows=R.base.steps.map((_,i)=>row(esc(R.base.steps[i].weapon)+" ×"+R.base.steps[i].firers+" <span class=\"src\">unsaved wounds</span>",s=>fx(s.steps[i].unsaved,2)));
    const applied=cols.map(([l,s])=>`<li><b>${l}:</b> ${esc(s.applied.join(", ")||"nothing beyond the weapon profiles")}</li>`).join("");
    return `<p class="src">${esc(R.attacker)} ${R.mode==="melee"?"fights":"shoots"} ${esc(R.target)}${R.scope?" ("+esc(R.scope)+")":""}: ${R.base.models} model${R.base.models>1?"s":""}, ${R.base.wounds} wounds. One activation, exact dice maths; range, visibility and whether each buff applies at that moment are up to you.</p>
<div class="scroll"><table class="pipe"><thead><tr><th></th>${cols.map(([l])=>`<th class="num">${l}</th>`).join("")}</tr></thead><tbody>
${row("Expected damage",s=>"<b>"+fx(s.expectedDamage)+"</b>")}
${R.base.models>1?row("Expected models destroyed",s=>fx(s.expectedModels)+" of "+s.models)+row("At least half the models",s=>pf(s.pHalfModels)):""}
${row("Chance the unit is destroyed",s=>"<b>"+pf(s.pDestroy)+"</b>")}
${weaponRows.join("")}
</tbody></table></div>
<ul class="plan">${applied}</ul>
${R.leader.applied.length?`<p class="src">Leader buffs read from the datasheets and included under "With buffs": ${esc(R.leader.applied.join("; "))}.</p>`:""}
${R.leader.idle?`<p class="src">The leader's buffs apply only to attacks by models in the unit it leads; none of the selected weapons belong to that unit.</p>`:""}
${R.leader.unquantified.length?`<p class="src">Leader abilities not modelled (conditions the page can't check; tick the matching buff if it applies): ${esc(R.leader.unquantified.join("; "))}.</p>`:""}
${R.full.allocation?`<p class="src">Allocation groups (core rules 05.03), in the order used: ${esc(R.full.allocation.order.join(" → "))}. Order: ${esc(R.full.allocation.chosen)}. Saves are rolled together and applied lowest first, each to the current group; wound rolls use the highest Toughness among the bodyguard models still on the table.</p>`:""}
${R.precision&&R.precisionApplied!==false?`<p class="src">Precision is applied: those weapons are resolved first, with their attacks allocated to the CHARACTER first (assumed visible), then the other weapons in the defender's order.${R.full.precisionCharacter!=null?" Chance the CHARACTER is destroyed: "+fx(100*R.full.precisionCharacter,0)+"%.":""}</p>`:""}
${R.notModelled.target.length?`<p class="src">Target abilities not included (a condition, a choice, an aura or wargear the page can't check; tick the matching debuff if it applies): ${esc(R.notModelled.target.join("; "))}.</p>`:""}
${R.notModelled.weapons.length?`<p class="warn">Weapon abilities not modelled: ${esc(R.notModelled.weapons.join("; "))}.</p>`:""}
<p class="src">${SCOPE_NOTE}</p>`;
  }

  // Panel controller for the page (browser only). ctx(): {match:{A,B}, names:{A,B}, deps}
  function mount(el,ctx,esc){
    const st={side:"A",att:0,tgt:0,mode:"ranged",sel:null,selKey:"",buffs:{},debuffs:{},key:"",pinMsg:""};
    let U=null;
    // buffs shared with the odds table, and saved pins (when the page has them)
    const SB=()=>{const c=ctx();return c.store||(root.WHSharedBuffs&&root.WHSharedBuffs.shared)||null;},SVm=()=>root.WHSaved||near("./saved_units.js","WHSaved"),
      SV=()=>{const c=ctx(),m=SVm();return c.saved||(m&&m.shared)||null;};
    const field=(prefix,f,val)=>f.type==="bool"
      ?`<label class="chk"><input type="checkbox" data-${prefix}="${f.key}"${val?" checked":""}> ${esc(f.label)}</label>`
      :`<label>${esc(f.label)}<select data-${prefix}="${f.key}">${f.opts.map(([v,l])=>`<option value="${v}"${String(val??"")===v?" selected":""}>${l}</option>`).join("")}</select></label>`;
    function facts(){
      const c=ctx(),other=st.side==="A"?"B":"A";
      const data=SVm()?.rosterKey(c.match);
      const key=JSON.stringify([data, ...["A","B"].map(s=>(c.match[s]?.found||[]).map(e=>data?e.unit?.weapons:e))]);
      if(key!==st.key||!U){
        const oldA=U?.[st.side][st.att],oldT=U?.[other][st.tgt],mine=st.touched&&st.sel;
        st.key=key; U={A:units(c.match.A,c.deps),B:units(c.match.B,c.deps)}; st.sel=null;
        // Stay on the same units after a roster edit. Prefer the current index when names repeat.
        const locate=(list,old,i)=>list[i]?.name===old?.name&&old?i:list.findIndex(u=>u.name===old?.name);
        const i=locate(U[st.side],oldA,st.att),j=locate(U[other],oldT,st.tgt);
        if(i>=0)st.att=i;
        if(j>=0)st.tgt=j;
        if(i>=0&&mine){
          const ps=profiles(U[st.side][i]).filter(p=>p.melee===(st.mode==="melee"));
          if(ps.length===Object.keys(mine).length && ps.every(p=>Object.hasOwn(mine,p.key))){
            st.sel=Object.fromEntries(ps.map(p=>[p.key,Math.min(p.max,mine[p.key])]));
            st.selKey=st.side+"|"+st.att+"|"+st.tgt+"|"+st.mode;
          }
        }
      }
      return c;
    }
    function draw(){
      const c=facts(),own=U[st.side],opp=U[st.side==="A"?"B":"A"];
      if(!own.length||!opp.length){el.innerHTML='<p class="src">Paste and match both lists first.</p>';return;}
      st.att=Math.min(st.att,own.length-1);st.tgt=Math.min(st.tgt,opp.length-1);
      const A=own[st.att],T=opp[st.tgt],ps=profiles(A).filter(p=>p.melee===(st.mode==="melee"));
      const selKey=st.side+"|"+st.att+"|"+st.tgt+"|"+st.mode;
      // a pinned weapon choice applies only if it still names this unit's weapons
      if(st.pinSel){st.pinSel=false;st.touched=true;st.sel=SVm().validSelection(st.sel,ps);}
      if(!st.sel||st.selKey!==selKey){st.sel=defaultSelection(A,T,st.mode,c.deps);st.selKey=selKey;st.touched=false;}
      const allowance=dep(c.deps,"calc","WHCalc").profileAllowances(ps,st.sel);
      const groups=shared(A,st.sel,ps,allowance.counts);
      const uses=p=>{
        const g=groups.find(g=>g.keys.includes(p.key));
        if(!g)return "";
        const others=g.names.filter(n=>n!==p.name).join(", ");
        return ' <span class="'+(g.left<0?"miss":"src")+'">shares '+g.max+' use'+(g.max===1?"":"s")+' with '+esc(others)+' · '+(g.left<0?-g.left+" too many":g.left+" left")+'</span>';
      };
      const sb=SB();if(sb){const v=sb.view("40k");st.buffs=v.buffs;st.debuffs=v.debuffs;}
      const sv=SV(),M=SVm();
      const shot=c.trade&&near("./trade_test.js","WHTradeTest")?.shot(c.trade,A,T,st.mode,ps,st.sel);
      const R=compute(A,T,{mode:st.mode,sel:shot?.sel||st.sel,buffs:st.buffs,debuffs:st.debuffs},c.deps);
      const other=st.side==="A"?"B":"A",used=ps.filter(p=>+st.sel[p.key]>0).map(p=>p.range||0);
      st.view={names:{att:A.name,tgt:T.name},mode:st.mode,game:"40k",move:A.move??null,range:Math.max(0,...used),shot,result:R,cover:!!st.debuffs.cover};
      el.innerHTML=`${sv&&M?M.pinBar(sv,"40k",U,esc,st.pinMsg):""}<div class="grid2">
<label>Attacking army<select data-k="side"><option value="A"${st.side==="A"?" selected":""}>Army A${c.names.A?": "+esc(c.names.A):""}</option><option value="B"${st.side==="B"?" selected":""}>Army B${c.names.B?": "+esc(c.names.B):""}</option></select></label>
<label>Attack<select data-k="mode"><option value="ranged"${st.mode==="ranged"?" selected":""}>Shooting</option><option value="melee"${st.mode==="melee"?" selected":""}>Melee</option></select></label>
<label>Attacking unit<select data-k="att">${own.map((u,i)=>`<option value="${i}"${i===st.att?" selected":""}>${esc(u.name)}</option>`).join("")}</select></label>
<label>Target (Army ${other})<select data-k="tgt">${opp.map((u,i)=>`<option value="${i}"${i===st.tgt?" selected":""}>${esc(u.name)}</option>`).join("")}</select></label></div>
${ps.length?`<div class="scroll"><table><thead><tr><th>Weapon</th><th class="num">Models using it</th></tr></thead><tbody>${ps.map(p=>`<tr><td>${esc(p.name)}${A.members.length>1?` <span class="src">${esc(p.unit)}</span>`:""}${uses(p)}</td><td class="num"><input type="number" min="0" max="${p.max}" value="${st.sel[p.key]??0}" data-w="${esc(p.key)}" aria-label="${esc(p.name)} models"></td></tr>`).join("")}</tbody></table></div>`:`<p class="src">This unit has no ${st.mode==="melee"?"melee":"ranged"} weapons.</p>`}
<div aria-live="polite">${allowance.messages.map(t=>`<p class="src">${esc(t)}</p>`).join("")}${allowance.error?`<p class="miss" role="alert">${esc(allowance.error)}</p>`:""}</div>
<fieldset class="whatif"><legend>Buffs (army, detachment, stratagems, auras)</legend>${BUFFS.map(f=>field("b",f,st.buffs[f.key])).join("")}</fieldset>
<fieldset class="whatif"><legend>Enemy debuffs</legend>${DEBUFFS.map(f=>field("d",f,st.debuffs[f.key])).join("")}</fieldset>
${sb?`<p class="src">Buffs and debuffs are shared with the Damage odds table: one ticked there is ticked here, and back.</p>`:""}
<div class="ac-out">${ps.length&&!allowance.error?html(R,esc):""}</div>`;
      el.querySelectorAll("[data-k]").forEach(s=>s.addEventListener("change",()=>{const k=s.dataset.k;st[k]=k==="att"||k==="tgt"?+s.value:s.value;if(k==="side"){st.att=0;st.tgt=0;}st.pinMsg="";draw();}));
      el.querySelectorAll("[data-w]").forEach(s=>s.addEventListener("change",()=>{st.sel[s.dataset.w]=Math.max(0,Math.min(+s.max,Math.floor(+s.value||0)));st.touched=true;draw();}));
      el.querySelectorAll("[data-b],[data-d]").forEach(s=>s.addEventListener("change",()=>{const side=s.dataset.b?"b":"d",into=s.dataset.b?st.buffs:st.debuffs,k=s.dataset.b||s.dataset.d,v=s.type==="checkbox"?s.checked:s.value;
        if(sb)sb.setCalc("40k",side,k,v);else into[k]=v;draw();}));
      c.drawn?.();
      if(sv&&M)M.wire(el,{use:id=>{st.pinMsg=M.applyPin(sv,id,U,st);draw();},del:id=>{sv.remove(id);st.pinMsg="";draw();},
        add:()=>{const d=M.pinData(st,A,T);sv.add("40k","matchup",M.pinLabel(d,"melee"),d);st.pinMsg="Pinned. Tap it to come back to this attack.";draw();}});
    }
    // open on one pair (burndown 27), found by the names of the units in each group
    function pick(o){
      facts();const key=n=>String(n||"").replace(/ #\d+$|\s*\(\d+\)$/g,"").toLowerCase().split(" + ").sort().join("+"),side=o.side==="B"?"B":"A";
      const at=(xs,n)=>{const i=xs.findIndex(u=>key(u.name)===key(n));return i>=0?i:xs.findIndex(u=>key(u.name).split("+").some(p=>key(n).split("+").includes(p)));};
      const i=at(U[side],o.att),j=at(U[side==="A"?"B":"A"],o.tgt);if(i<0||j<0)return false;
      st.side=side;st.att=i;st.tgt=j;st.mode=o.mode==="ranged"?"ranged":"melee";st.sel=null;draw();return true;
    }
    const view=()=>st.view||null;
    const cover=v=>{const sb=SB();if(sb)sb.setCalc("40k","d","cover",v);else st.debuffs.cover=v;draw();};
    return {draw,pick,view,cover};
  }

  const api={VERSION,BUFFS,DEBUFFS,units,profiles,shared,defaultSelection,mergeBuffs,compute,html,mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;else root.WHAttackCalc=api;
})(typeof globalThis!=="undefined"?globalThis:this);
