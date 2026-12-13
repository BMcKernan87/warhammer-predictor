/* One activation, then the surviving models' response. Branches track
 * casualties, not rounded expected damage. Neither side takes two hits, so
 * wounds on surviving models never need to become a second target profile. */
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
      result.push({index,oc:number(model.OC)});
    }
    return result;
  }
  function ocAt(unit,lost){
    if(lost===unit.models)return 0;
    const slots=unit.allocation?.slice(lost);
    return slots&&slots.every(m=>m.oc!==null)?total(slots.map(m=>m.oc)):null;
  }
  function units({game,match,side="A",deps={}}){
    if(!["40k","aos"].includes(game)||!match?.found?.length)return [];
    const {aos,attack,calc}=libs(game,deps);
    const groups=aos?aos.unitFacts(match,side,deps):attack.units(match,deps);
    return groups.map(u=>{
      const weapons=aos?u.weapons:u.weapons.flatMap(w=>w.list);
      const allocation=aos?Array.from({length:u.models},()=>({index:0,oc:number(u.unit.stats?.Control)})):order(u,calc);
      const moves=aos?[]:u.members.flatMap(m=>(m.unit.models||[]).map(x=>parseInt(x.M)));
      return {...u,game,side,static:!!u.static,members:aos?[u.e]:u.members,
        move:moves.length?(moves.every(Number.isFinite)?Math.min(...moves):null):u.move,
        allocation,oc:ocAt({...u,allocation},0),
        melee:weapons.some(w=>w.melee),ranged:weapons.some(w=>!w.melee),
        maxRange:Math.max(0,...weapons.filter(w=>!w.melee).map(w=>w.range||0))};
    });
  }
  function distribution(pmf,max){
    const sum=total(pmf);
    if(pmf.length!==max+1||!Number.isFinite(sum)||Math.abs(sum-1)>1e-6||
      pmf.some(x=>x<0))throw Error("Casualty distribution could not be resolved.");
    return pmf.map(x=>x/sum);
  }
  function noLoss(models){return [1,...Array(models).fill(0)];}

  function prepare(ctx,side,notes) {
    const {game,mode,deps={},distance}=ctx,{aos,attack,calc}=libs(game,deps);
    const other=sideOf(side),U=ctx[side],T=ctx[other],melee=mode==="melee";
    if(!T.allocation)throw Error(T.name+" · "+(T.defence?.reason||"model allocation unresolved"));
    const ranges=new Map(),target=T.defence.target;
    let unknownRange=false;
    function eligible(w){
      if(w.melee!==melee)return false;
      if(!calc.profileEligible(w.weapon,target,game)){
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
    const source={...U,weapons:aos?U.weapons.filter(eligible):
      U.weapons.map(m=>({...m,list:m.list.filter(eligible)}))};
    if(unknownRange)throw Error(U.name+" · missing weapon range.");
    const profiles=attack.profiles(source,mode).filter(p=>p.melee===melee);
    if(!profiles.length){
      if(!U[mode]&&U.members.some(e=>(e.unit.weapons||[]).some(w=>/melee/i.test(w.type||w.range)===melee)))
        throw Error(U.name+" · check missing profiles or loadout.");
      notes.add(U.name+" has no eligible "+mode+" profile for this activation.");
      return ()=>noLoss(T.models);
    }
    if(new Set(profiles.map(p=>p.key)).size!==profiles.length)
      throw Error(U.name+" · duplicate profile keys.");
    // Feeding the same target to the existing calculator several times can be
    // expensive. Cache identical base/buffed/final calls for this activation.
    const memo=new Map();
    const local={...deps,calc:{...calc,resolve(volley,t,g,mods,options){
      const payload=(!aos&&!melee)?volley.map(x=>({...x,mods:{...x.mods,halfRange:distance<=ranges.get(x.weapon)/2}})):volley;
      const key=JSON.stringify([payload,t,g,mods,options]);
      if(!memo.has(key))memo.set(key,calc.resolve(payload,t,g,mods,{...options,fixedOrder:true}));
      return memo.get(key);
    }}};
    const base=attack.defaultSelection(source,T,mode,local);
    const active=profiles.filter(p=>base[p.key]>0);
    if(!active.length)throw Error(U.name+" · profile counts unresolved.");
    if(active.some(p=>!Number.isSafeInteger(base[p.key])||base[p.key]>100))throw Error(U.name+" · check model and attack counts.");
    const ceiling=total(active.map(p=>base[p.key]*(p.w?.meanA||source.weapons[p.member]?.list?.find(w=>w.weapon===p.weapon)?.meanA||1)));
    if(ceiling>180||target.perModel&&ceiling>100)
      throw Error("This volley exceeds the interactive calculation limit. Use Attack calc for "+U.name+".");
    notes.add(U.name+" · "+active.map(p=>base[p.key]+"× "+p.name).join(", ")+" at full strength.");
    if(aos&&U.keywords.includes("CHAMPION"))notes.add(U.name+" keeps its champion until last.");
    return lost=>{
      if(lost>=U.models)return noLoss(T.models);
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
      if(!Object.values(sel).some(n=>n>0))return noLoss(T.models);
      const bodyPresent=!aos&&U.G.bodyguard&&live[U.members.indexOf(U.G.bodyguard)]>0;
      const leaderAlive=bodyPresent&&U.G.characters.some(c=>live[U.members.indexOf(c)]>0);
      const solo=!aos&&U.G.bodyguard&&!bodyPresent;
      const groupMods=solo&&ctx.soloBuffs?.[side]!=null?ctx.soloBuffs[side]:ctx.buffs?.[side];
      const buffs=aos?{...groupMods}:attack.mergeBuffs(groupMods,leaderAlive?ctx.ledBuffs?.[side]:null);
      if(solo){
        notes.add(U.name+" · surviving characters lose the group's leadership bonuses after the last bodyguard falls.");
        if(live.filter(n=>n>0).length>1)notes.add(U.name+" · assume all surviving characters can respond before the check. Verify their separate activations.");
      }
      buffs.charged=melee&&ctx.charged===side;
      buffs.targetCharged=melee&&ctx.charged===other;
      delete buffs.halfRange;
      // Keep profile keys aligned with their original roster indices. Clear
      // the leadership link explicitly as soon as the last bodyguard falls.
      const actor=aos||leaderAlive||!U.G.bodyguard?source:
        {...source,G:{...source.G,bodyguard:null,characters:[]},leader:[]};
      const result=attack.compute(actor,T,{mode,sel,buffs,debuffs:ctx.debuffs?.[other],formation:aos?ctx.formations?.[side]:null},local);
      if(result.status!=="ok")throw Error(result.reason||"Attack unresolved.");
      if(result.overMelee?.length)throw Error(U.name+" · too many fighting models.");
      if(result.precision)notes.add("Precision allocation excluded.");
      for(const item of [...Object.values(result.notModelled||{}).flat(),...(result.leader?.unquantified||[]),...(result.formation?.unquantified||[])])
        notes.add("Excluded · "+item);
      for(const item of result.full.applied||[])notes.add(U.name+" · "+item);
      return distribution(result.full.modelsDestroyed,T.models);
    };
  }
  function resolve(ctx={}){
    const notes=new Set();
    const failure=reason=>({status:"unknown",reason,notes:[...notes],branches:[]});
    const {game,own,enemy,mode,first="own",reply=true,distance,charged}=ctx;
    if(!["40k","aos"].includes(game)||!["melee","ranged"].includes(mode)||
      !["own","enemy"].includes(first)||!["own","enemy",undefined,null].includes(charged)||typeof reply!=="boolean")
      return failure("Check game, activation order and attack type.");
    if(mode==="ranged"&&(!Number.isFinite(distance)||distance<0))return failure("Enter a measured shooting distance.");
    for(const unit of [own,enemy]){
      if(!unit||unit.game!==game||unit.static||!Number.isSafeInteger(unit.models)||unit.models<1)return failure("Choose two matched combat groups from this system.");
      if(!unit.allocation)return failure(unit.name+" · "+(unit.defence?.reason||"model allocation unresolved"));
      if(unit.oc===null)notes.add(unit.name+" · control unresolved.");
      if(unit.models>50)return failure(unit.name+" exceeds the 50-model interactive limit.");
    }
    if(game==="40k")notes.add("Listed allocation order, bodyguard first. Ignore changes to profiles from partial damage.");
    if(reply)notes.add(mode==="ranged"?"Survivors fire in a later window at the same range.":"Survivors fight back in the selected order.");
    try{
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
  const api={units,resolve};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHBattleExchange=api;
})(typeof globalThis!=="undefined"?globalThis:this);
