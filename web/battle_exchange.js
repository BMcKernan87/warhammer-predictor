/* resolve() enumerates an exchange and the surviving models' response.
 * activate() samples one activation at the current wound totals. The same
 * listed casualty order determines the next target, attacks and control. */
(function(root) {
  "use strict";
  const moduleFor=(name,file)=>root[name]||(typeof module!=="undefined"&&module.exports&&require(file));
  const libs=(game,deps={})=>{
    const aos=game==="aos"?moduleFor("WHAoS","./aos_play.js"):null;
    return {calc:deps.calc||moduleFor("WHCalc","./calc.js"),aos,
      attack:aos?aos.attack:moduleFor("WHAttackCalc","./attack_calc.js")};
  };
  const total=xs=>xs.reduce((a,b)=>a+b,0);
  const number=s=>/^\s*\d+\s*$/.test(String(s))?Number(s):null;
  const sideOf=s=>s==="own"?"enemy":"own";

  // Use the exact listed allocation order for the save rolls AND for which
  // models get to reply. Per-model groups are tagged B: and L0:, L1: by calc.
  function order(U,C) {
    const t=U.defence?.target;
    if(!t||t.models!==U.models||U.defence.status!=="exact")return null;
    const slots=U.members.map(e=>{
      const allocation=C.modelAllocation(e.unit,"40k",e.models||1);
      return allocation.issue?[]:allocation.profiles.slice();
    });
    const result=[];
    for(let i=0;i<U.models;i++){
      const p=t.perModel?.[i];
      const l=p?.group?.match(/^L(\d+):/);
      const entry=l?U.G.characters[+l[1]]:U.G.bodyguard||U.members[0];
      const index=U.members.indexOf(entry);
      if(index<0||!slots[index].length)return null;
      const models=slots[index];
      let j=0;
      if(p&&new Set(models.map(m=>m.name)).size>1){
        j=models.findIndex(m=>m.name===p.label&&parseInt(m.W)===p.W);
        if(j<0)return null;
      }
      const model=models.splice(j,1)[0];
      result.push({index,ld:model.Ld??null,name:model.name||entry.unit.name,oc:number(model.OC),wounds:number(model.W)});
    }
    return result;
  }
  function ocAt(unit,lost){
    if(lost===unit.models)return 0;
    const slots=unit.allocation?.slice(lost);
    return slots&&slots.every(m=>m.oc!==null)?total(slots.map(m=>m.oc)):null;
  }
  // 19.03. An attached unit has the keywords of the models still in it.
  const keywords=members=>[...new Set(members.flatMap(e=>e.unit.keywords||[]).map(k=>k.toUpperCase()))];
  function units({game,match,side="A",deps={}}){
    if(!["40k","aos"].includes(game)||!match?.found?.length)return [];
    const {aos,attack,calc}=libs(game,deps);
    const groups=aos?aos.unitFacts(match,side,deps):attack.units(match,deps);
    return groups.map(u=>{
      const weapons=aos?u.weapons:u.weapons.flatMap(w=>w.list);
      const allocation=aos?Array.from({length:u.models},()=>({index:0,oc:number(u.unit.stats?.Control),wounds:number(u.unit.stats?.Health)})):order(u,calc);
      const moves=aos?[]:u.members.flatMap(m=>(m.unit.models||[]).map(x=>parseInt(x.M)));
      const defence=!aos&&u.G.bodyguard&&allocation?
        {...u.defence,target:{...u.defence.target,keywords:keywords(u.members)}}:u.defence;
      return {...u,defence,game,side,static:!!u.static,members:aos?[u.e]:u.members,
        move:moves.length?(moves.every(Number.isFinite)?Math.min(...moves):null):u.move,
        allocation,oc:ocAt({...u,allocation},0),
        melee:weapons.some(w=>w.melee),ranged:weapons.some(w=>!w.melee),
        maxRange:Math.max(0,...weapons.filter(w=>!w.melee).map(w=>w.range||0))};
    });
  }
  // Slots remain in starting order. A wound total determines exactly one
  // damage state, including a partially wounded model at the front.
  function health(unit){
    const t=unit?.defence?.target,a=unit?.allocation;
    if(unit?.static||unit?.defence?.status!=="exact"||!t||!Array.isArray(a)||!a.length||
      a.length!==unit.models||t.models!==a.length)return null;
    let h=0;
    for(const [i,slot] of a.entries()){
      const w=slot?.wounds;
      if(!Number.isSafeInteger(w)||w<1||w!==(t.modelWounds?t.modelWounds[i]:t.wounds))return null;
      h+=w;
    }
    return Number.isSafeInteger(h)?h:null;
  }
  function remaining(unit,wounds){
    const h=health(unit);
    if(h===null||!Number.isSafeInteger(wounds)||wounds<0||wounds>h)return null;
    let lost=0,damage=h-wounds;
    while(lost<unit.models&&damage>=unit.allocation[lost].wounds)damage-=unit.allocation[lost++].wounds;
    return {lost,first:wounds?unit.allocation[lost].wounds-damage:0,models:unit.models-lost,oc:ocAt(unit,lost)};
  }
  function alive(unit,wounds){
    const r=remaining(unit,wounds);
    return r&&{models:r.models,oc:r.oc};
  }
  // 19.01–19.04. The original attachment persists. Recompute defensive
  // grants from surviving leaders only, keeping each model's own saves and
  // listed allocation group, even when two characters have identical stats.
  function leaderDefence(unit,t,slots,calc){
    const indices=[...new Set(slots.map(s=>s.index))];
    const members=indices.map(i=>unit.members[i]);
    const cards=members.map(e=>e.enhRule?{...e.unit,abilities:[...(e.unit.abilities||[]),e.enhRule]}:e.unit);
    const leaders=cards.filter((_,j)=>members[j]!==unit.G.bodyguard);
    const byMember=new Map(indices.map((i,j)=>[i,calc.parseDefence(cards[j],{leaders})]));
    const perModel=t.perModel.map((p,i)=>{
      const {fnp,fnpMortal,dr,halve}=byMember.get(slots[i].index);
      return {...p,fnp,fnpMortal,dr,halve};
    });
    // Shared Stealth is parsed as a grant to the unit, including its source.
    const {def}=byMember.get(indices[0]);
    if(!def.stealth&&calc.parseDefence({},{leaders}).def.stealth)def.stealth=true;
    return {...t,perModel,def,keywords:keywords(members),
      notModelled:[...new Set([...byMember.values()].flatMap(d=>d.notModelled))]};
  }
  const leading=p=>({wounds:p.W,save:p.save,invuln:p.invuln,fnp:p.fnp,fnpMortal:p.fnpMortal,dr:p.dr,halve:p.halve});
  function targetAt(unit,r,calc,notes){
    if(!r.lost)return unit;
    let t=unit.defence.target;
    const slots=unit.allocation.slice(r.lost);
    if(unit.game==="aos"){
      t={...t,models:r.models};
    }else{
      t={...t,models:r.models,modelWounds:t.modelWounds.slice(r.lost)};
      if(t.perModel){
        t.perModel=t.perModel.slice(r.lost);
        if(unit.G.bodyguard&&!slots.some(s=>unit.members[s.index]===unit.G.bodyguard)){
          t=leaderDefence(unit,t,slots,calc);
          notes.add(unit.name+" · surviving leaders remain one unit. Use their highest Toughness.");
        }else if(unit.G.bodyguard&&unit.members.some((_,i)=>!slots.some(s=>s.index===i))){
          // Precision can destroy a leader while its bodyguard still stands
          t=leaderDefence(unit,t,slots,calc);
          notes.add(unit.name+" · a leader is destroyed. Its abilities no longer protect the unit.");
        }
        // The kernel can collapse identical survivors to a uniform profile.
        // Its scalar fields must describe the new leading model as well.
        const bg=t.perModel.filter(x=>x.bodyguard!==false);
        Object.assign(t,leading(t.perModel[0]),{
          toughness:Math.max(...(bg.length?bg:t.perModel).map(x=>x.T))});
      }
    }
    if(t.compositionIssue||slots.length!==t.models||slots.some((s,i)=>s.wounds!==(t.modelWounds?t.modelWounds[i]:t.wounds)))
      throw Error("Survivors do not match the remaining defensive profiles.");
    return {...unit,models:t.models,defence:{...unit.defence,target:t,notModelled:t.notModelled||unit.defence.notModelled}};
  }
  function distribution(pmf,max){
    const sum=total(pmf);
    if(pmf.length!==max+1||!Number.isFinite(sum)||Math.abs(sum-1)>1e-6||
      pmf.some(x=>x<0))throw Error("Casualty distribution could not be resolved.");
    return pmf.map(x=>x/sum);
  }
  function noLoss(models){return [1,...Array(models).fill(0)];}

  function prepare(ctx,side,notes,sample=null) {
    const {game,mode,deps={},distance}=ctx,{aos,attack,calc}=libs(game,deps);
    const other=sideOf(side),U=ctx[side],T=ctx[other],melee=mode==="melee";
    if(!T.allocation)throw Error(T.name+" · "+(T.defence?.reason||"model allocation unresolved"));
    const ranges=new Map(),target=T.defence.target;
    const max=sample?sample.wounds:T.models;
    // A staged activation chooses its weapons once, against the whole unit, before the Precision attacks land.
    const chosenFor=sample?.chosenFor||T;
    let first=sample?.chosenFor?sample.chosenFirst:sample?.first;
    let unknownRange=false;
    function eligible(w){
      if(w.melee!==melee)return false;
      if(!calc.profileEligible(w.weapon,chosenFor.defence.target,game)){
        notes.add(w.name+" excluded for this target.");
        return false;
      }
      if(!melee){
        if(!(w.range>0)){unknownRange=true;return false;}
        if(w.range<distance){notes.add(w.name+" out of range.");return false;}
        ranges.set(w.weapon,w.range);
      }
      return true;
    }
    const survivors=sample&&new Set(U.allocation.slice(sample.lost).map(x=>x.index));
    const source={...U,weapons:aos?U.weapons.filter(eligible):
      U.weapons.map((m,i)=>({...m,list:survivors&&!survivors.has(i)?[]:m.list.filter(eligible)}))};
    if(unknownRange)throw Error(U.name+" · missing weapon range.");
    const profiles=attack.profiles(source,mode).filter(p=>p.melee===melee);
    if(!profiles.length){
      if(!U[mode]&&U.members.some(e=>(e.unit.weapons||[]).some(w=>/melee/i.test(w.type||w.range)===melee)))
        throw Error(U.name+" · check missing profiles or loadout.");
      notes.add(U.name+" has no eligible "+mode+" profile for this activation.");
      return ()=>noLoss(max);
    }
    if(new Set(profiles.map(p=>p.key)).size!==profiles.length)
      throw Error(U.name+" · duplicate profile keys.");
    // Feeding the same target to the existing calculator several times can be
    // expensive. Cache identical base/buffed/final calls for this activation.
    const memo=new Map();
    const local={...deps,calc:{...calc,resolve(volley,t,g,mods,options){
      const payload=(!aos&&!melee)?volley.map(x=>({...x,mods:{...x.mods,halfRange:distance<=ranges.get(x.weapon)/2}})):volley;
      const key=JSON.stringify([payload,t,g,mods,options,first]);
      if(!memo.has(key))memo.set(key,calc.resolve(payload,t,g,mods,{...options,fixedOrder:true,woundsRemaining:first}));
      return memo.get(key);
    }}};
    const base=attack.defaultSelection(source,chosenFor,mode,local);
    first=sample?.first;
    const active=profiles.filter(p=>base[p.key]>0);
    if(!active.length)throw Error(U.name+" · profile counts unresolved.");
    if(active.some(p=>!Number.isSafeInteger(base[p.key])||base[p.key]>100))throw Error(U.name+" · check model and attack counts.");
    if(!sample)notes.add(U.name+" · "+active.map(p=>base[p.key]+"× "+p.name).join(", ")+" at full strength.");
    if(aos&&U.keywords.includes("CHAMPION"))notes.add(U.name+" keeps its champion until last.");
    return lost=>{
      if(lost>=U.models)return noLoss(max);
      const sel={...base},live=U.members.map(()=>0);
      for(const slot of U.allocation.slice(lost))live[slot.index]++;
      if(aos)for(const p of active)sel[p.key]=Math.min(sel[p.key],live[0]);
      else if(lost){
        for(let i=0;i<live.length;i++){
          const ps=active.filter(p=>p.member===i),size=U.members[i].models||1;
          if(!live[i]){for(const p of ps)sel[p.key]=0;continue;}
          if(live[i]===size)continue;
          // A roster provides loadout counts, not which individual was removed.
          // Choose a transparent allocation policy instead of firing dead models.
          if(ps.some(p=>base[p.key]!==size))notes.add(U.name+" · assumed rarer equipment retained first. Verify the actual carriers.");
          // If the selected ranged loadout fits one profile per model, use
          // distinct carriers. More profiles require a stated overlap assumption.
          const distinct=melee||total(ps.map(p=>base[p.key]))<=size;
          if(!distinct&&ps.length>1)notes.add(U.name+" · overlapping ranged profiles assume shared carriers.");
          let slots=live[i];
          for(const p of ps.sort((a,b)=>base[a.key]-base[b.key])){
            if(!distinct||melee&&p.extra)sel[p.key]=Math.min(base[p.key],Math.ceil(base[p.key]/size)*live[i]);
            else{sel[p.key]=Math.min(base[p.key],slots);slots-=sel[p.key];}
          }
        }
      }
      // Precision stage: only the weapons that may pick out a CHARACTER; then the others.
      if(sample?.stage)for(const p of active)
        if((!!p.weapon.precision||p.member===sample.epic)!==(sample.stage==="precision"))sel[p.key]=0;
      if(!Object.values(sel).some(n=>n>0))return noLoss(max);
      // An isolated sample computes one volley. The paired odds calculator
      // may need a mixed defence for every casualty branch in the reply.
      const ceiling=total(active.map(p=>sel[p.key]*(p.w?.meanA||source.weapons[p.member]?.list?.find(w=>w.weapon===p.weapon)?.meanA||1)));
      if(ceiling>180||!sample&&target.perModel&&ceiling>100)
        throw Error("This volley exceeds the interactive calculation limit. Use Attack calc for "+U.name+".");
      if(sample)notes.add(U.name+" · "+active.filter(p=>sel[p.key]).map(p=>sel[p.key]+"× "+p.name).join(", ")+".");
      const bodyPresent=!aos&&U.G.bodyguard&&live[U.members.indexOf(U.G.bodyguard)]>0;
      const leader=aos?[]:U.leader.filter((_,i)=>live[U.members.indexOf(U.G.characters[i])]>0);
      const solo=!aos&&U.G.bodyguard&&!bodyPresent;
      const groupMods=solo&&ctx.soloBuffs?.[side]!=null?ctx.soloBuffs[side]:ctx.buffs?.[side];
      // Detachment modifiers can depend on lost keywords. The caller checks
      // those separately. A live leader's own unit-wide rules remain active,
      // including when no bodyguard weapon is firing (19.04).
      const buffs=aos?{...groupMods}:attack.mergeBuffs(groupMods,
        bodyPresent&&leader.length?ctx.ledBuffs?.[side]:null,...leader.map(b=>b[mode]));
      if(solo)notes.add(U.name+" · surviving leaders keep their own leading abilities.");
      buffs.charged=melee&&ctx.charged===side;
      buffs.targetCharged=melee&&ctx.charged===other;
      delete buffs.halfRange;
      const actor=aos?source:{...source,leader};
      // AoS spell and prayer effects in force (round_game, 2026-12-19): ctx.magic[side] lists {role, mods, scope,
      // friendly} entries for this attack: the attacker's "attack" effects and the target's "defence" effects.
      // A friendly entry is tagged with the attacker's side so Companion weapons ignore its hit modifier.
      const attSide=actor.side||"A";
      const magic=aos&&Array.isArray(ctx.magic?.[side])?ctx.magic[side].map(x=>({...x,kind:"effect",side:x.friendly?attSide:"other"})):null;
      const result=attack.compute(actor,T,{mode,sel,buffs,debuffs:ctx.debuffs?.[other],formation:aos?ctx.formations?.[side]:null,noPrecision:!aos,...(magic?.length?{magic}:{})},local);
      if(result.status!=="ok")throw Error(result.reason||"Attack unresolved.");
      if(result.overMelee?.length)throw Error(U.name+" · too many fighting models.");
      // resolve() removes models in the listed order, bodyguard first. activate() stages Precision itself.
      if(result.precision&&!sample?.stage)notes.add("Precision allocation excluded.");
      for(const item of [...Object.values(result.notModelled||{}).flat(),...(result.leader?.unquantified||[]),...(result.formation?.unquantified||[])])
        notes.add("Excluded · "+item);
      for(const item of result.full.applied||[])notes.add(U.name+" · "+item);
      // The kernel zero-pads woundsLost up to full capacity even for an
      // already wounded model. Only new damage is sampled here.
      return distribution(sample?result.full.woundsLost.slice(0,max+1):result.full.modelsDestroyed,max);
    };
  }
  function validate(ctx,notes){
    const {game,own,enemy,mode,first="own",reply=true,distance,charged}=ctx;
    if(!["40k","aos"].includes(game)||!["melee","ranged"].includes(mode)||
      !["own","enemy"].includes(first)||!["own","enemy",undefined,null].includes(charged)||typeof reply!=="boolean")
      throw Error("Check game, activation order and attack type.");
    if(mode==="ranged"&&(!Number.isFinite(distance)||distance<0))throw Error("Enter a measured shooting distance.");
    for(const unit of [own,enemy]){
      if(!unit||unit.game!==game||unit.static||!Number.isSafeInteger(unit.models)||unit.models<1)throw Error("Choose two matched combat groups from this system.");
      if(!unit.allocation)throw Error(unit.name+" · "+(unit.defence?.reason||"model allocation unresolved"));
      if(unit.oc===null)notes.add(unit.name+" · control unresolved.");
      if(unit.models>50)throw Error(unit.name+" exceeds the 50-model interactive limit.");
    }
    if(game==="40k")notes.add("Listed allocation order, bodyguard first. Ignore changes to profiles from partial damage.");
  }
  function pick(pmf,roll){
    let cumulative=0,wounds=0;
    for(let i=0;i<pmf.length;i++){
      if(!pmf[i])continue;
      wounds=i;cumulative+=pmf[i];
      if(roll<cumulative)break;
    }
    return wounds;
  }
  // The states one activation starts from: attacker and target at their current wounds.
  function opening(ctx,notes){
    const {first="own"}=ctx,other=sideOf(first);
    const actor=remaining(ctx[first],ctx[first+"Wounds"]),victim=remaining(ctx[other],ctx[other+"Wounds"]);
    if(!actor?.models||!victim?.models)throw Error("Both groups need valid remaining wounds and a surviving model.");
    const {calc}=libs(ctx.game,ctx.deps);
    return {first,other,actor,victim,target:targetAt(ctx[other],victim,calc,notes)};
  }
  const isCharacter=e=>(e?.unit?.keywords||[]).some(k=>String(k).toUpperCase()==="CHARACTER");
  // Precision (40K, 2026-12-22). A group is one wound pool in a fixed order, bodyguard first. Precision attacks are
  // resolved first with the CHARACTER models at the front; the other weapons then meet what is left. Returns null when
  // there is nothing to choose (no surviving CHARACTER beside other models, or no surviving Precision weapon).
  function precisionStage(ctx,o,epic){
    const {game,mode}=ctx,pm=o.target.defence.target.perModel;
    if(game!=="40k"||ctx.precision===false||!pm?.some(p=>p.character)||!pm.some(p=>!p.character))return null;
    const U=ctx[o.first],alive=new Set(U.allocation.slice(o.actor.lost).map(s=>s.index)),melee=mode==="melee";
    const list=i=>U.weapons[i]?.list?.filter(w=>w.melee===melee)||[];
    if(epic!=null&&!(alive.has(epic)&&list(epic).length))epic=null;
    if(epic==null&&![...alive].some(i=>list(i).some(w=>w.weapon?.precision)))return null;
    const models=pm.map((p,i)=>i?p:{...p,W:o.victim.first});
    const order=[...pm.keys()].filter(i=>pm[i].character).concat([...pm.keys()].filter(i=>!pm[i].character));
    const as=(ids,w)=>{
      const perModel=ids.map(i=>({...models[i],W:w[i]}));
      const t={...o.target.defence.target,...leading(perModel[0]),models:perModel.length,perModel,modelWounds:perModel.map(p=>p.W)};
      return {...o.target,models:t.models,defence:{...o.target.defence,target:t}};
    };
    const full=models.map(p=>p.W);
    return {epic,order,full,as,sample:{stage:"precision",epic,first:full[order[0]],lost:o.actor.lost,wounds:total(full),
      chosenFor:o.target,chosenFirst:o.victim.first}};
  }
  // The same group after Precision damage: a destroyed CHARACTER moves to the front of the casualty order, a wounded one
  // keeps its lower wound total. The pool then still describes one exact state (and healing can't revive a CHARACTER).
  function reordered(unit,lost,left){
    const t=unit.defence.target,at=i=>left[i-lost];
    const ids=[...unit.allocation.keys()],live=ids.slice(lost),hero=i=>t.perModel[i].character;
    const order=[...live.filter(i=>hero(i)&&!at(i)),...ids.slice(0,lost),...live.filter(i=>!hero(i)),...live.filter(i=>hero(i)&&at(i))];
    const W=i=>i>=lost&&hero(i)&&at(i)?at(i):t.modelWounds[i];
    return {...unit,allocation:order.map(i=>({...unit.allocation[i],wounds:W(i)})),
      defence:{...unit.defence,target:{...t,perModel:order.map(i=>({...t.perModel[i],W:W(i)})),modelWounds:order.map(W)}}};
  }
  // Epic Challenge odds before paying for it: the CHARACTER model that would use it and the chance that its attacks
  // (with any other Precision weapons) destroy the first CHARACTER in the target. null when it would change nothing.
  function epicOdds(ctx={}){
    const notes=new Set();
    try{
      validate(ctx,notes);
      if(ctx.mode!=="melee")return null;
      const o=opening(ctx,notes),U=ctx[o.first],alive=new Set(U.allocation.slice(o.actor.lost).map(s=>s.index));
      let best=null;
      for(const i of alive){
        if(!isCharacter(U.members[i])||!U.weapons[i]?.list?.some(w=>w.melee&&!w.weapon?.precision))continue;
        const s=precisionStage(ctx,o,i);
        if(!s)continue;
        const pmf=prepare({...ctx,[o.other]:s.as(s.order,s.full)},o.first,notes,s.sample)(o.actor.lost);
        const chance=total(pmf.slice(s.full[s.order[0]]));
        if(!best||chance>best.chance)best={member:i,name:U.members[i].unit.name,chance};
      }
      return best;
    }catch(error){return null;}
  }
  // roll is a caller-supplied uniform variate in [0,1). No hidden randomness
  // or mutation of either roster, so the campaign can replay every decision.
  // precisionRoll samples the Precision attacks when there are any; group is then the target's new casualty order.
  function activate(ctx={}){
    const notes=new Set();
    try{
      validate(ctx,notes);
      const {roll,precisionRoll}=ctx,uniform=x=>Number.isFinite(x)&&x>=0&&x<1;
      if(!uniform(roll))throw Error("Supply a sample from zero up to, but excluding, one.");
      const o=opening(ctx,notes),{first,other,actor,victim,target}=o;
      const s=precisionRoll==null?null:precisionStage(ctx,o,ctx.epic);
      if(!s){
        const sample={first:victim.first,lost:actor.lost,wounds:ctx[other+"Wounds"]};
        return {status:"ok",wounds:pick(prepare({...ctx,[other]:target},first,notes,sample)(actor.lost),roll),notes:[...notes]};
      }
      if(!uniform(precisionRoll))throw Error("Supply a Precision sample from zero up to, but excluding, one.");
      const dealt=pick(prepare({...ctx,[other]:s.as(s.order,s.full)},first,notes,s.sample)(actor.lost),precisionRoll);
      const left=s.full.slice();
      let damage=dealt;
      for(const i of s.order){const n=Math.min(damage,left[i]);left[i]-=n;damage-=n;}
      const rest=[...left.keys()].filter(i=>left[i]);
      const more=rest.length?pick(prepare({...ctx,[other]:s.as(rest,left)},first,notes,
        {...s.sample,stage:"rest",first:left[rest[0]],wounds:total(left)})(actor.lost),roll):0;
      const pm=target.defence.target.perModel,slots=ctx[other].allocation.slice(victim.lost);
      const heroes=s.order.filter(i=>pm[i].character),fallen=heroes.filter(i=>!left[i]);
      const nameAt=i=>slots[i].name||ctx[other].members[slots[i].index].unit.name;
      const hurt=total(heroes.map(i=>s.full[i]-left[i]));
      notes.add("Precision attacks go to a CHARACTER first (assumed visible), then the other weapons.");
      return {status:"ok",wounds:dealt+more,precision:{damage:hurt,destroyed:fallen.map(nameAt),target:nameAt(heroes[0])},
        ...(hurt?{group:reordered(ctx[other],victim.lost,left)}:{}),notes:[...notes]};
    }catch(error){return {status:"unknown",reason:error.message||"Activation unresolved.",notes:[...notes]};}
  }
  function resolve(ctx={}){
    const notes=new Set();
    const failure=reason=>({status:"unknown",reason,notes:[...notes],branches:[]});
    try{
      validate(ctx,notes);
      const {own,enemy,mode,first="own",reply=true}=ctx;
      if(reply)notes.add(mode==="ranged"?"Survivors fire in a later window at the same range.":"Survivors fight back in the selected order.");
      const other=sideOf(first),branches=[],firstDist=prepare(ctx,first,notes)(0);
      const respond=reply?prepare(ctx,other,notes):null;
      for(let i=0;i<firstDist.length;i++){
        if(!firstDist[i])continue;
        const secondDist=respond&&i<ctx[other].models?respond(i):noLoss(ctx[first].models);
        for(let j=0;j<secondDist.length;j++){
          if(!secondDist[j])continue;
          const a=first==="own"?j:i,b=first==="own"?i:j;
          branches.push({p:firstDist[i]*secondDist[j],ownLeft:own.models-a,enemyLeft:enemy.models-b,
            ownOC:ocAt(own,a),enemyOC:ocAt(enemy,b)});
        }
      }
      return {status:"ok",notes:[...notes],branches};
    }catch(error){return failure(error.message||"Exchange unresolved.");}
  }
  const api={units,resolve,health,alive,activate,epicOdds};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHBattleExchange=api;
})(typeof globalThis!=="undefined"?globalThis:this);
