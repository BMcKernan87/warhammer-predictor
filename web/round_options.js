/* Optional 40K replay decisions. The transport plan is local to one
 * simulation. Always identify the selected group, including duplicate copies. */
(function(root){
  "use strict";
  const lib=(k,f)=>root[k]||(typeof module!=="undefined"&&module.exports&&require(f));
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const key=x=>String(x??"").toLowerCase().trim();
  const other=side=>side==="A"?"B":"A";
  const allowed=o=>o?.game==="40k"&&!o.benchmark&&!o.setup?.benchmark;
  const input=(el,k)=>el.querySelector('[data-round="'+k+'"]');
  const checkbox=(name,label,on=false)=>'<label class="pip-out"><input type="checkbox" data-round="'+name+'"'+(on?" checked":"")+'>'+label+'</label>';
  const roster=o=>lib("WHBattlefield","./battlefield.js").roster(o);
  // IDs in the replay are based on deployment order. Match by name and
  // occurrence so a list edit cannot silently substitute another unit.
  function remap(teams,side,id){
    if(!["A","B"].includes(side)||typeof id!=="string"||!/^([AB])[1-9]\d*$/.test(id))return null;
    const i=Number(id.slice(1))-1;
    if(id[0]!==side)return teams.enemy?.[i]?id:null;
    const name=teams.before?.[i]?.name;
    if(!name)return null;
    let n=teams.before.slice(0,i+1).filter(g=>g.name===name).length;
    for(const [j,g] of (teams.after||[]).entries())if(g.name===name&&--n===0)return side+(j+1);
    return null;
  }
  function options(o){
    if(!["A","B"].includes(o.side)||![o.before,o.enemy].some(x=>key(x?.faction)==="orks"))return "";
    let t;
    try{t=roster(o);}catch{return '<p class="src">Match both armies before choosing a transport.</p>';}
    const carriers=[],passengers=[];
    for(const k of ["before","enemy"]){
      if(key(o[k]?.faction)!=="orks")continue;
      const side=k==="before"?o.side:other(o.side),vehicles=[],groups=[];
      for(const [i,g] of t[k].entries()){
        if(g.deploy==="reserves"||g.members.some(e=>e.ally||e.deploy?.kind==="reserves"))continue;
        const id=side+(i+1),tags=g.members.flatMap(e=>e.unit.keywords||[]).map(key);
        const label='<option value="'+id+'">'+esc(id+" · "+g.name+" · "+g.models+(g.models===1?" model":" models"))+'</option>';
        if(g.members.length===1&&(tags.includes("transport")||g.members[0].unit.transport)){
          if(g.deploy!=="embarked"&&g.members[0].deploy?.kind!=="embarked")vehicles.push(label);
        }else if(tags.includes("infantry"))groups.push(label);
      }
      if(vehicles.length&&groups.length){carriers.push(...vehicles);passengers.push(...groups);}
    }
    if(!carriers.length||!passengers.length)return "";
    return '<h3>Test one Ork transport</h3><div class="pip-grid">'+
      '<label>Carrier<select data-round="carrier"><option value="">No transport plan</option>'+carriers.join("")+'</select></label>'+
      '<label>Passenger group<select data-round="passenger" disabled><option value="">Choose a group</option>'+passengers.join("")+'</select></label>'+
      '<label>Disembark<select data-round="exitMode" disabled><option value="tactical">Tactical · before carrier moves</option><option value="rapid">Rapid · after carrier moves</option></select></label>'+
      '<label>Exit round<select data-round="exitRound" disabled>'+[1,2,3,4,5].map(r=>'<option'+(r===2?" selected":"")+'>'+r+'</option>').join("")+'</select></label></div>'+
      '<div class="src" role="status" data-round="seatCheck"></div>'+
      '<p class="src">The entire group rides together. After a normal carrier move, a rapid exit allows no further move or charge. If the carrier stays still, the exit is tactical and passengers can move and charge. Check that every model fits at the table.</p>';
  }
  function controls(o){
    if(!allowed(o))return "";
    const necrons=[o.before,o.enemy].some(x=>key(x?.faction)==="necrons");
    const rides=options(o);
    return '<details data-round-options><summary>Command and reactions'+(rides?" · Ork transport":"")+'</summary>'+
      checkbox("shock","Resolve Battle-shock before scoring",true)+
      (necrons?checkbox("reanimation","Use Reanimation Protocols where named on the loaded card",true):"")+
      checkbox("bravery","Insane Bravery · 1 CP once per side")+
      checkbox("strats","More core stratagems · Command Re-roll, Explosives, Crushing Impact, Counteroffensive, Epic Challenge, Fire Overwatch, Rapid Ingress, Smokescreen")+
      '<label>Heroic Intervention<select data-round="intervention"><option value="off">Off</option><option value="leap">Leap to Defend · 1 CP · chargers within 12″</option><option value="fray">Into the Fray · 2 CP · enemies within 6″</option></select></label>'+
      '<p class="src">Each side spends its own core CP. Insane Bravery is declared before the first eligible test where losing OC would cost a held marker. Interventions favour defenders of held markers, then the easiest eligible charge. Core stratagems follow fixed rules: Command Re-roll on a failed charge that needed 9 or less, Explosives at the closest marker holder within 8″, Crushing Impact after a MONSTER or VEHICLE charge, Counteroffensive while the enemy has another charger to fight. Fire Overwatch (hits on unmodified 6s) at an enemy that moved within 24″ and Smokescreen on a SMOKE unit an enemy can shoot, both only while 2 CP stay in hand; Rapid Ingress for one waiting reserve in rounds 2 and 3 when reserve arrivals are on. Epic Challenge when a CHARACTER has at least a 1 in 4 chance to destroy the CHARACTER in the unit it fights. Precision attacks, with or without the stratagem, always go to that CHARACTER first.</p>'+
      rides+'</details>';
  }
  function config(panel){
    const box=panel.querySelector("[data-round-options]");
    if(!box)return {};
    const get=k=>input(box,k),shock=get("shock").checked;
    const c={shock,reanimation:get("reanimation")?.checked??true,bravery:shock&&get("bravery").checked,strats:!!get("strats")?.checked,
      intervention:get("intervention").value,ride:null};
    const carrier=get("carrier")?.value;
    if(carrier){
      const passenger=get("passenger").value;
      if(!passenger||passenger[0]!==carrier[0])throw Error("Choose a passenger on the carrier’s side or clear the transport plan.");
      c.ride={carrier,passenger,mode:get("exitMode").value,round:Number(get("exitRound").value)};
    }
    return c;
  }
  function refresh(panel,o){
    const box=panel.querySelector("[data-round-options]");
    if(!box||!allowed(o))return;
    const get=k=>input(box,k);
    get("bravery").disabled=!get("shock").checked;
    if(!get("carrier"))return;
    const carrier=get("carrier").value,passengers=get("passenger"),status=get("seatCheck");
    for(const k of ["passenger","exitMode","exitRound"])get(k).disabled=!carrier;
    for(const option of passengers.options)if(option.value)
      option.disabled=option.hidden=option.value[0]!==carrier[0];
    if(!carrier||passengers.value[0]!==carrier[0])passengers.value="";
    const passenger=passengers.value;
    status.textContent=carrier&&!passenger?"Choose a group to check capacity.":"";
    if(!carrier||!passenger)return;
    const own=carrier[0]===o.side;
    const teams=roster(o),transport=lib("WHRoundTransport","./round_transport.js");
    const show=(label,build,a,b)=>{
      if(!a||!b)return label+" · The selected carrier or passenger is missing. Choose a group present in both builds.";
      const list=teams[build];
      const report=transport.capacity(list[Number(a.slice(1))-1],list[Number(b.slice(1))-1],{faction:o[build].faction});
      const verdict={eligible:"Fits",unknown:"Check card",blocked:"Blocked"}[report.status];
      return [label+" · "+a+" ← "+b,verdict,report.reason,report.source].join(" · ");
    };
    const lines=[show(own?"Current":o.after?"Opponent in both builds":"Opponent",own?"before":"enemy",carrier,passenger)];
    if(o.after&&own)lines.push(show("Edited","after",remap(teams,o.side,carrier),remap(teams,o.side,passenger)));
    status.replaceChildren(...lines.map(text=>{
      const p=status.ownerDocument.createElement("p");p.textContent=text;return p;
    }));
  }
  const api={controls,config,refresh,remap};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundOptions=api;
})(typeof globalThis!=="undefined"?globalThis:this);
