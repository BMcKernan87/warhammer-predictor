/* Define both halves of a replay exercise before drawing any dice.
 * Group IDs refer to the current roster. The replay engine remaps them
 * by name and occurrence when running an edited build. */
(function(root){
  "use strict";
  const lib=(name,path)=>root[name]||(typeof module!=="undefined"&&module.exports&&require(path));
  const idOK=id=>typeof id==="string"&&/^[AB][1-9]\d*$/.test(id);
  const roundOK=n=>Number.isInteger(n)&&n>=1&&n<=5;
  const need=(ok,message)=>{if(!ok)throw Error(message);};
  const deployment=g=>[g.deploy,...g.members.map(m=>m.deploy?.kind)];
  const off=g=>deployment(g).some(d=>d==="embarked"||d==="reserves");
  const ready=g=>g&&g.models<=50&&Number.isFinite(g.move)&&g.move>=0&&
    !!lib("WHBattleExchange","./battle_exchange.js").health(g);

  function transportPlan(o,teams,ride){
    const {carrier,passenger,round,mode}=ride;
    need(idOK(carrier)&&idOK(passenger)&&carrier[0]===passenger[0],"Choose a carrier and passenger from the same army.");
    need(roundOK(round)&&["rapid","tactical"].includes(mode),"Check the exit mode and round.");
    const transport=lib("WHRoundTransport","./round_transport.js");
    const build=carrier[0]===o.side?"before":"enemy",list=teams[build];
    const fit=(k,vehicle,rider)=>{
      need(ready(vehicle)&&!off(vehicle)&&ready(rider)&&!deployment(rider).includes("reserves"),
        "Check carrier, passenger, deployment and model profiles.");
      const result=transport.capacity(vehicle,rider,{faction:o[k].faction});
      need(result.status==="eligible",result.reason);
    };
    const rider=list[+passenger.slice(1)-1];
    fit(build,list[+carrier.slice(1)-1],rider);
    if(o.after&&build==="before"){
      const edited=id=>{
        const mapped=lib("WHRoundOptions","./round_options.js").remap(teams,o.side,id);
        need(mapped,"Choose a carrier and passenger present in both builds.");
        return teams.after[+mapped.slice(1)-1];
      };
      fit("after",edited(carrier),edited(passenger));
    }
    const others=[];
    if(!o.after)for(const [i,g] of list.entries()){
      const id=carrier[0]+(i+1);
      if(id===carrier||id===passenger||!ready(g)||off(g))continue;
      if(transport.capacity(g,rider,{faction:o[build].faction}).status==="eligible")others.push({id,name:g.name});
    }
    return {walk:!off(rider),others};
  }

  function plans(o,cfg={},order){
    need(!o?.benchmark&&!o?.setup?.benchmark&&!(typeof benchmarkMode==="function"&&benchmarkMode()),
      "Practice is unavailable in benchmark mode.");
    need(["40k","aos"].includes(o?.game)&&["A","B"].includes(o.side),"Choose a game and army.");
    const {order:ignored,...base}=cfg;
    const ride=o.game==="40k"&&base.ride;
    const teams=ride||order&&!o.after?lib("WHBattlefield","./battlefield.js").roster(o):null;
    const seats=ride&&transportPlan(o,teams,ride);
    const all=[];
    const add=(key,label,names,a,b,focus,note)=>{
      all.push({key,label,names,configs:[{...base,...a},{...base,...b}],
        builds:["before",key==="builds"?"after":"before"],focus,
        note:note+" Both plans use the same first player and dice seed in each pair."});
    };
    if(o.after){
      add("builds","Current vs edited build",["Current","Edited"],{},{},ride?.passenger||"",
        "Compare the complete lists. Edits can change the starting positions of other groups.");
      return all;
    }
    if(ride){
      const aboard=changes=>({ride:{...ride,...changes}});
      const exit=(ride.mode==="rapid"?"rapid":"tactical")+" exit in round "+ride.round;
      add("timing","Rapid round 1 vs tactical round 2",["Rapid R1","Tactical R2"],
        aboard({mode:"rapid",round:1}),aboard({mode:"tactical",round:2}),ride.passenger,
        "Use "+ride.carrier+" in both plans. Check the actual exit before judging the timing.");
      for(const {id,name} of seats.others)add("carrier:"+id,"Swap "+ride.carrier+" for "+id+" · "+name,
        [ride.carrier,id],aboard({}),aboard({carrier:id}),ride.passenger,
        "Keep "+ride.passenger+" and the planned "+exit+". Compare the carriers’ starting positions and routes.");
      if(seats.walk)add("foot","On foot vs riding in "+ride.carrier,["On foot","In "+ride.carrier],
        {ride:null},aboard({}),ride.passenger,"Plan a "+exit+". Starting on foot can change where other groups deploy.");
    }
    if(idOK(order?.id)&&order.id[0]===o.side&&order.id!==ride?.passenger&&roundOK(order.round)&&
       (order.goal==="hold"||/^M[1-9]\d*$/.test(order.goal))){
      const g=teams.before[+order.id.slice(1)-1];
      if(ready(g)&&!off(g))add("order","Automatic movement vs your order",["Automatic","Your order"],{},
        {order:{...order}},order.id,"Check whether "+order.id+" could follow your order in round "+order.round+" and which groups moved in response.");
    }
    // AoS magic (M4, M15): your spells, prayers and manifestations off vs on, and each other lore your army can take in
    // place of the one in your list. Only with spells switched on; your opponent keeps theirs.
    if(o.game==="aos"&&base.spells===true){
      add("magic","Your magic off vs on",["Your magic off","Your magic on"],{ownMagic:false},{},"",
        "Only your spells, prayers, summons and banishing change. Compare the damage, control and VP the magic phase adds.");
      add("severed","Manifestations go vs stay when their caster dies",["They go (the rule)","They stay (what-if)"],{},{severed:false},"",
        "Severed Connection (Magic 7.1): a manifestation is removed when the unit that summoned it is destroyed. The second run keeps them, to show how much killing the caster is worth.");
      const M=lib("WHMagic","./aos_magic.js"),rules=o.before?.rules;
      if(M&&rules){
        const listed=M.loresInList(rules,o.before.list||""),all_=M.loresOf(rules);
        for(const kind of ["Spell Lore","Prayer Lore","Manifestation Lore"])for(const g of all_[kind]||[]){
          if(g===listed[kind])continue;
          const short=kind.replace(" Lore","").toLowerCase();
          add("lore:"+kind+":"+g,"Your "+short+" lore: "+(listed[kind]||"none")+" vs "+g,[listed[kind]||"No "+short+" lore",g],{},{lores:{own:{[kind]:g}}},"",
            "Only your "+short+" lore changes. Each replay casts from the lore it is given; check which spells it could use in the checks.");
        }
      }
    }
    if(o.game!=="40k")return all;
    if(cfg.shock!==false)add("bravery","Your Insane Bravery off vs on",["Yours off","Bravery"],
      {ownBravery:false},{ownBravery:true},"",
      "Only your Insane Bravery setting changes. Your opponent keeps it "+(cfg.bravery?"on":"off")+". Check control at Command and the CP remaining.");
    add("strats","Your core stratagems off vs on",["Yours off","Stratagems"],{ownStrats:false},{ownStrats:true},"",
      "Only your core stratagems change (Command Re-roll on a failed charge, Explosives, Crushing Impact, Counteroffensive, Fire Overwatch, Rapid Ingress, Smokescreen, Epic Challenge). Your opponent keeps them "+(cfg.strats?"on":"off")+". Check the CP each side has left.");
    const modes=[["leap","Leap to Defend"],["fray","Into the Fray"]];
    const enemy=modes.find(([mode])=>mode===cfg.intervention)?.[1]||"interventions off";
    for(const [mode,name] of modes){
      add(mode,"Your intervention off vs "+name,["Yours off",name],{ownIntervention:"off"},{ownIntervention:mode},"",
        "Only your Heroic Intervention setting changes. Your opponent keeps "+enemy+". Check the objective your reacting group left behind.");
    }
    return all;
  }
  function choices(o,cfg,order){
    try{return plans(o,cfg,order).map(({key,label})=>({key,label}));}
    catch{return [];} // An incomplete selection is normal during setup.
  }
  function pair(o,cfg,order,key){
    const plan=plans(o,cfg,order).find(p=>p.key===key);
    need(plan,"Choose a comparison available for these armies and settings.");
    const {names,configs,builds,focus,note}=plan;
    return {names,configs,builds,focus,note};
  }
  const api={choices,pair};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundPlans=api;
})(typeof globalThis!=="undefined"?globalThis:this);
