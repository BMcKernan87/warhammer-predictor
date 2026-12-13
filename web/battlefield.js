/* Resolve one contested marker. The position and choices are conditional,
 * not generated from a winner estimate. Each casualty branch gets its own
 * control comparison and two independent mission checks. */
(function(root){
  "use strict";
  const lib=(global,file)=>root[global]||(typeof module!=="undefined"&&module.exports&&require(file));
  const exchange=()=>lib("WHBattleExchange","./battle_exchange.js");
  const scoring=()=>lib("WHBattleScore","./battle_score.js");
  const audit=()=>lib("WHDetachmentAudit","./detachment_audit.js");
  const valid=n=>Number.isFinite(n)&&n>=0;
  const ok=(condition,reason)=>{if(!condition)throw Error(reason);};
  const away=u=>["reserves","embarked"].includes(u.deploy)||u.members.some(m=>["reserves","embarked"].includes(m.deploy?.kind));
  const rows=(p,side,deps)=>exchange().units({game:p.game,match:p.match,side,deps}).filter(u=>!u.static);
  function roster(o){
    if(o.benchmark||o.setup?.benchmark)return {before:[],after:[],enemy:[]};
    return {before:rows(o.before,o.side,o.deps),after:o.after?rows(o.after,o.side,o.deps):[],
      enemy:rows(o.enemy,o.side==="A"?"B":"A",o.deps)};
  }
  function charge(need,retry=false,dice=2){
    ok([2,3].includes(dice)&&Number.isInteger(need)&&need>=2&&need<=dice*6,"Check the required charge roll.");
    const p=lib("WHCalc","./calc.js").dicePmf(dice+"D6").slice(need).reduce((a,b)=>a+b,0);
    return Math.min(1,retry?p+(1-p)*p:p);
  }
  const names=u=>u.members.map(e=>e.unit.name);
  const teef="Armed to da Teef";
  function profile(data,u,v,mode,charging,plan,who,notes){
    const labels=who==="own"?"Your":"Opponent’s";
    const base={buffs:{},led:{},defence:{}};
    const paid=who==="own"&&plan.teef;
    if(paid)ok(plan.effects&&data.game==="40k"&&mode==="melee"&&(plan.reply!==false||plan.first!=="enemy"),
      "Choose an active melee group and enable supported effects to test "+teef+".");
    if(!plan.effects)return base;
    if(data.game==="aos"){
      const formation=lib("WHAoS","./aos_play.js").formationEffects(data.rules,data.names);
      if(formation?.unquantified?.length)notes.add(labels+" formation · check "+formation.unquantified.join(", "));
      return {...base,formation};
    }
    const kw=v.members.every(e=>e.unit.keywords?.length)?v.members.flatMap(e=>e.unit.keywords):[];
    const ranges=mode==="ranged"?u.weapons.flatMap(m=>m.list)
      .filter(w=>!w.melee&&w.range>=plan.distance).map(w=>w.range):[];
    const halfRange=ranges.length&&ranges.every(r=>r>=2*plan.distance)?true:
      ranges.length&&ranges.every(r=>r<2*plan.distance)?false:undefined;
    const context={mode,charged:charging,matrix:plan[who+"Matrix"],riled:plan[who+"Riled"],
      stationary:plan[who+"Stationary"],turn:plan[who+"Turn"],
      phase:mode==="melee"?"Fight":"Shooting",targetKeywords:kw,halfRange,groupId:u.id};
    if(paid){
      ok(valid(plan.cp)&&Number.isInteger(plan.cp),"Enter the CP available for "+teef+".");
      const reserve=charging&&plan.retry&&!plan.freeRetry?1:0;
      ok(plan.cp>=reserve,"Reserve 1 CP for the charge reroll first.");
      context.cp=plan.cp-reserve;
      context.selected=[teef];
      if(reserve)notes.add("1 CP reserved for a possible charge reroll.");
    }
    const report=audit().audit({...data,context});
    const g=report.groups.find(x=>x.id===u.id);
    if(paid){
      ok(g?.applied.some(n=>/· armed to da teef ·/i.test(n)),teef+
        " unavailable. "+(report.issues.join(" · ")||"Check Bully Boyz, recipient, Fight phase and loaded rule text."));
      notes.add(teef+" · "+report.cpSpent+" CP on activation, "+report.cpRemaining+" unallocated."+
        (context.riled==null?" Riled Up unconfirmed. Only re-roll ones.":""));
    }
    if(!g){notes.add(labels+" detachment recipient unresolved.");return base;}
    const reasons=report.rows.filter(r=>r.conditional.includes(g.name)||r.unresolved.includes(g.name));
    if(reasons.length)notes.add(labels+" conditional or unresolved · "+[...new Set(reasons.map(r=>r.name))].join(", ")+". Check Detachments.");
    if(report.issues.length||report.unknown.length)notes.add(labels+" rule checks · "+[...report.issues,...report.unknown].join(" · "));
    if(g.applied.length)notes.add(labels+" supported effects · "+g.applied.join(", "));
    const led=g.ledMods||{}, buffs={...g.mods};
    for(const k of Object.keys(led))delete buffs[k];
    return {buffs,led,solo:g.soloMods||{},defence:g.debuffs||{}};
  }

  function support(unit,striker,route,arrived,notes,who){
    if(!unit)return 0;
    ok(unit.id!==striker.id,"A fighting group cannot also be the separate support group.");
    ok(valid(route),"Measure the supporting group’s route in inches.");
    ok(!away(unit)||arrived,"A support group is in reserve or embarked. Confirm it is on the table.");
    ok(valid(unit.move),unit.name+" has no measured Move value.");
    const reaches=unit.move>=route;
    notes.add(who+" · "+unit.name+" moves "+unit.move+"″ against a "+route+"″ route. "+
      (reaches?"Add "+(unit.oc??"unknown")+" control.":"Too far to contribute."));
    if(!reaches)return 0;
    ok(valid(unit.oc),"Check control for "+unit.name+".");
    return unit.oc;
  }
  function aggregate(c,branches,notes){
    const weight=branches.reduce((s,b)=>s+b.p,0);
    ok(Math.abs(weight-1)<1e-6&&branches.every(b=>valid(b.p)),"Incomplete probability tree.");
    const out={own:0,enemy:0,neutral:0,unknown:0,ownLeft:0,enemyLeft:0,ownWipe:0,enemyWipe:0,
      ownVP:0,enemyVP:0,ownLower:0,ownUpper:0,enemyLower:0,enemyUpper:0};
    // Score each distinct control state once. Kill and mission-specific events
    // outside this exchange remain unresolved in the mission evaluator.
    const winners=new Map();
    for(const b of branches){
      if(b.p===0)continue;
      const p=b.p/weight;
      out.ownLeft+=b.ownLeft*p;out.enemyLeft+=b.enemyLeft*p;
      if(!b.ownLeft)out.ownWipe+=p;
      if(!b.enemyLeft)out.enemyWipe+=p;
      const key=b.ownOC==null||b.enemyOC==null?"?":Math.sign(b.ownOC-b.enemyOC);
      if(!winners.has(key))winners.set(key,scoring().evaluate({...c,ownOC:b.ownOC,enemyOC:b.enemyOC}));
      const result=winners.get(key);
      out[result.control]+=p;
      result.notes.forEach(s=>notes.add(s));
      for(const side of ["own","enemy"])for(const suffix of ["VP","Lower","Upper"]){
        const value=result[side+(suffix==="VP"?"":suffix)],k=side+suffix;
        if(out[k]!==null)out[k]=valid(value)?out[k]+p*value:null;
      }
    }
    for(const key of ["own","enemy","neutral","unknown","ownWipe","enemyWipe"])out[key]=Math.min(1,out[key]);
    if(out.unknown>0)out.own=out.enemy=out.neutral=null;
    return out;
  }
  function resolve(o,plan,list,which="before"){
    const notes=new Set();
    try{
      ok(!o.benchmark&&!o.setup?.benchmark,"Practice is off in benchmark mode.");
      ok(["40k","aos"].includes(o.game)&&["before","after"].includes(which),"Choose a game and roster.");
      const teams=list[which],edited=which==="after",own=teams.find(u=>u.id===plan[edited?"edit":"own"]),
        enemy=list.enemy.find(u=>u.id===plan.enemy);
      ok(own&&enemy,"Choose the two groups taking part.");
      ok(own.game===o.game&&enemy.game===o.game,"Select groups from this game.");
      ok(plan.arrived||(!away(own)&&!away(enemy)),"A selected group starts embarked or in reserve. Confirm its arrival first.");
      const chargeMode=plan.mode==="charge",ranged=plan.mode==="ranged";
      ok(chargeMode||ranged||plan.mode==="melee","Choose an exchange.");
      ok(!ranged||(valid(plan.distance)&&plan.distance>0),"Measure the shooting distance.");
      const ownBackup=plan[edited?"editSupport":"ownSupport"],enemyBackup=plan.enemySupport;
      const get=(groups,id)=>{
        if(!id)return null;
        const u=groups.find(x=>x.id===id);
        ok(u,"Check the supporting group in this version.");
        return u;
      };
      const ownExtra=support(get(teams,ownBackup),own,plan.ownRoute,plan.arrived,notes,"Your support");
      const enemyExtra=support(get(list.enemy,enemyBackup),enemy,plan.enemyRoute,plan.arrived,notes,"Enemy support");
      const first=plan.first||"own",mode=ranged?"ranged":"melee";
      const contact=chargeMode?charge(plan.roll,plan.retry,o.game==="aos"&&plan.three?3:2):1;
      const A=profile(o[which],own,enemy,mode,chargeMode,plan,"own",notes);
      const B=profile(o.enemy,enemy,own,mode,false,plan,"enemy",notes);
      const X=exchange().resolve({game:o.game,own,enemy,mode,first,distance:plan.distance,charged:chargeMode?"own":null,
        reply:plan.reply!==false,buffs:{own:A.buffs,enemy:B.buffs},ledBuffs:{own:A.led,enemy:B.led},
        soloBuffs:{own:A.solo,enemy:B.solo},debuffs:{own:A.defence,enemy:B.defence},formations:{own:A.formation,enemy:B.formation},deps:o.deps});
      X.notes.forEach(n=>notes.add(n));
      ok(X.status==="ok",X.reason||"Cannot resolve this activation.");
      const c={...plan.score,game:o.game,deck:o.deck,ownMission:o.ownMission,enemyMission:o.enemyMission,first:o.first};
      const add=(x,y)=>x==null?null:x+y;
      const entries=X.branches.map(b=>({...b,ownOC:ranged?ownExtra:add(b.ownOC,ownExtra),enemyOC:add(b.enemyOC,enemyExtra)}));
      // The holding group is already in range. A shooter and a failed charger
      // stay off the marker. Support moves independently and never attacks.
      const miss={ownLeft:own.models,enemyLeft:enemy.models,ownOC:ownExtra,enemyOC:add(enemy.oc,enemyExtra),p:1};
      const commit=aggregate(c,entries,notes);
      const branches=entries.map(b=>({...b,p:b.p*contact,failedCharge:false}));
      if(contact<1)branches.push({...miss,p:1-contact,failedCharge:true});
      const total=aggregate(c,branches,notes);
      const hold=aggregate(c,[{...miss,ownOC:plan.mode==="melee"?add(own.oc,ownExtra):ownExtra}],notes);
      const delta=(x,y)=>x==null||y==null?null:Math.abs(x-y)<1e-10?0:x-y;
      const swing=delta(total.ownVP,hold.ownVP);
      const denial=delta(hold.enemyVP,total.enemyVP);
      const sample=branches.filter(b=>b.p>0).sort((a,b)=>b.p-a.p).slice(0,4).map(b=>{
        const z=scoring().evaluate({...c,ownOC:b.ownOC,enemyOC:b.enemyOC});
        return {...b,control:z.control,ownVP:z.own,enemyVP:z.enemy};
      });
      return {status:"ok",contact,commit,total,hold,swing,denial,sample,own:own.name,enemy:enemy.name,models:own.models,
        enemyModels:enemy.models,group:names(own),notes:[...notes]};
    }catch(e){return {status:"unknown",reason:e.message||"Check the selected groups.",notes:[...notes]};}
  }
  const api={roster,charge,aggregate,resolve,profile};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHBattlefield=api;
})(typeof globalThis!=="undefined"?globalThis:this);
