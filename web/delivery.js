/* A charge and the result it needs to earn. Live engagements use the existing
 * attack calculators. The two fixed 40K exercises use small declared inputs,
 * independent of the active lists, their prices and the staged rules files. */
(function(root){
  "use strict";
  const moduleFor=(name,file)=>root[name]||(typeof module!=="undefined"&&module.exports?require(file):null);
  const calc=()=>moduleFor("WHCalc","./calc.js");
  const sum=xs=>xs.reduce((s,p)=>s+p,0);
  const prob=p=>Math.max(0,Math.min(1,p));
  function roll(need,dice=2){
    if(![2,3].includes(dice)||!Number.isInteger(need)||need<2||need>dice*6)throw Error("Choose a valid required roll.");
    return prob(sum(calc().dicePmf(dice+"D6").slice(need)));
  }
  // Separate branches so the same CP can never buy both a reroll and a fight buff.
  function sequence(need,policy,base,boosted,dice=2){
    const p=roll(need,dice);
    const retry=policy==="retry"||policy==="flex";
    const first=policy==="boost"||policy==="flex"?boosted:base;
    const r=retry?(1-p)*p:0;
    const contact=p+r;
    const value=key=>first[key]*p+base[key]*r;
    return {contact,conditional:prob(value("chance")/contact),overall:prob(value("chance")),
      damage:value("damage"),damageOnContact:value("damage")/contact};
  }

  // Reference exercises from the December 2026 comparison. The model order
  // and volley order are part of these examples. No whole-game projection.
  const foe=(name,models,toughness,save,wounds,invuln,other={})=>
    ({name,models,toughness,save,wounds,invuln,...other});
  function meleeTarget(target){
    if(target==="term")return foe("Terminators",5,6,2,3,4);
    if(target==="shard")return foe("Nightbringer",1,11,3,16,4,{fnp:5,dr:1});
    if(target!=="wraith")throw Error("Choose a reference target.");
    return calc().attachedTarget(foe("Wraiths",6,6,3,4,4,{fnp:5}),
      [foe("Technomancer",1,4,4,4,null,{fnp:5,keywords:["CHARACTER"]})]);
  }
  function nazFight({fighters,target,riled=true,ghaz=false,boost=false,goal}){
    if(!Number.isInteger(fighters)||fighters<0||fighters>5)throw Error("Choose how many Meganobz fight.");
    const t=meleeTarget(target);
    const hit=(name,attacks,skill,strength,ap,damage,cleave,twin,firers=1)=>({
      firers,weapon:{name,attacks,skill,strength,ap,damage,cleave,twin,melee:true,anti:[]}});
    const entries=[hit("Moonchewa","5",2,12,2,"3",1,true),
      hit("Twin killsaws","3",4,10,2,"3",0,true,fighters),
      hit("Kustom Blasta X","6",2,5,1,"1",1,false)].filter(x=>x.firers);
    const r=calc().resolve(entries,t,"40k",{
      sustained:1,hit:+(riled||ghaz),wound:+ghaz,lethal:target!=="shard",
      rerollHits:boost?(riled?"all":"ones"):undefined
    },{fixedOrder:true});
    const wounds=target==="shard",maximum=wounds?t.wounds:t.models;
    const k=goal??maximum;
    if(!Number.isInteger(k)||k<1||k>maximum)throw Error("Choose a valid target threshold.");
    return {chance:wounds?r.pAtLeastDamage(k):r.pAtLeastModels(k),damage:r.expectedDamage,
      wipe:r.pDestroy,three:r.pAtLeastModels(3),six:r.pAtLeastModels(6)};
  }
  function gauss({awake,near,inside,riled,firers=10}){
    if(!Number.isInteger(firers)||firers<1||firers>10)throw Error("Choose 1 to 10 Immortals.");
    const t=calc().attachedTarget(foe("Boyz",20,5,5,1,riled?5:null,{modelWounds:[...Array(18).fill(1),3,3]}),
      [foe("Warboss",1,6,4,6,5,{keywords:["CHARACTER"]})]);
    const weapon={name:"Gauss blaster",attacks:"2",skill:3,strength:5,ap:1,damage:"1",lethal:true,rapid:awake?0:1,anti:[]};
    const r=calc().resolve([{weapon,firers}],t,"40k",{
      halfRange:!!near,critHitOn:5,rerollWounds:"all",hit:+awake,rerollHits:awake?null:inside?"all":"ones"
    },{fixedOrder:true});
    return {damage:r.expectedDamage,models:r.expectedModels,chance:r.pAtLeastModels(10)};
  }

  function roster(ctx){
    const {game,side,match,deps={}}=ctx;
    const aos=game==="aos",other=side==="B"?"A":"B";
    const rules=aos?moduleFor("WHAoS","./aos_play.js"):null;
    const attack=aos?rules.attack:moduleFor("WHAttackCalc","./attack_calc.js");
    const units=s=>!match?.[s]?.found?.length?[]:aos?rules.unitFacts(match[s],s,deps):attack.units(match[s],deps);
    const profiles=u=>attack.profiles(u,"melee").filter(p=>p.melee);
    return {attack,profiles,own:units(side).filter(u=>!u.static&&profiles(u).length),enemy:units(other),deps};
  }
  function engage(R,u,t,sel,goal){
    if(!u||!t)throw Error("Choose a fighting unit and a target.");
    const r=R.attack.compute(u,t,{mode:"melee",sel,buffs:{charged:true}},R.deps);
    if(r.status!=="ok")throw Error(r.reason||"Check the selected profiles.");
    if(r.overMelee?.length)throw Error("More fighters selected than models available.");
    const result=r.withBuffs;
    if(!Number.isInteger(goal)||goal<1||goal>result.models)throw Error("Check the casualty goal against this group.");
    const skipped=Object.values(r.notModelled||{}).flat().concat(r.leader?.unquantified||[]);
    return {chance:prob(sum(result.modelsDestroyed.slice(goal))),damage:result.expectedDamage,
      applied:[...result.applied,...(r.leader?.applied||[])],skipped};
  }
  // The form is local to each view. Changing a threshold does not touch the
  // selected lists, shared attack buffs, saved forecast or benchmark prompts.
  const esc=x=>String(x??"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const pct=p=>p>0&&p<.0001?"&lt;0.01%":p<1-1e-12&&p>.9995?"&gt;99.9%":(100*p).toFixed(p<.1?2:1)+"%";
  const range=(lo,hi,fmt=i=>i)=>Array.from({length:hi-lo+1},(_,j)=>[lo+j,fmt(lo+j)]);
  const opts=(items,v)=>items.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===v?' selected':'')+'>'+esc(label)+'</option>').join("");
  const select=(key,label,items,v)=>'<label style="min-width:0">'+esc(label)+'<select style="min-width:0" data-del="'+key+'">'+opts(items,v)+'</select></label>';
  const check=(key,label,on=false)=>'<label class="chk"><input type="checkbox" data-del="'+key+'"'+(on?' checked':'')+'> '+label+'</label>';
  const rolls=dice=>range(2,6*dice,i=>i+"+");
  const row=(label,z)=>'<p><b>'+label+' &nbsp;·&nbsp; '+pct(z.overall)+' overall</b><br>Make the roll '+pct(z.contact)+' &nbsp;·&nbsp; Meet goal after contact '+pct(z.conditional)+'<br><span class="src">Mean damage '+z.damageOnContact.toFixed(2)+' after contact, '+z.damage.toFixed(2)+' including failed charges.</span></p>';
  const get=(el,id)=>el.querySelector('[data-del="'+id+'"]');
  const result='<div data-del="out" aria-live="polite"></div>';

  function activeForm(el,ctx){
    const R=roster(ctx),aos=ctx.game==="aos";
    if(!R.own.length||!R.enemy.length){
      el.innerHTML='<p class="note">Match two lists with an available melee profile on your side to calculate a charge.</p>';
      return;
    }
    const unitOptions=list=>list.map((u,i)=>[i,u.name+" · "+u.models+" ("+u.id+")"]);
    el.innerHTML='<p class="note">Use the roll you need after accounting for modifiers and the path. Check the actual charge and reroll are allowed. Assume the target is at full health and your group fights first.</p>'+
      '<div class="grid2">'+select("unit","Army "+ctx.side+" · charging group",unitOptions(R.own))+
      select("target","Enemy group",unitOptions(R.enemy))+'</div>'+
      '<div class="whatif" data-del="fighters"></div><div class="whatif">'+
      select("goal","Remove at least",[])+(aos?select("dice","Charge dice",[[2,"2D6"],[3,"3D6 with a rule"]]):"")+
      select("roll","Required roll",[["","Unknown"],...rolls(2)])+
      check("retry","One full reroll if available")+'</div>'+result+
      '<p class="src">One fight with the selected profiles, charge effects the calculator reads and supported leader buffs. '+(aos?'Champion assumed present where applicable. ':'')+
      'No extra manual buffs, formations, detachment effects, reactions or movement checks. Use Attack calc to test other effects. An enemy model removed does not guarantee objective control.</p>';
    const field=id=>get(el,id);
    function update(trigger){
      const u=R.own[+field("unit").value],t=R.enemy[+field("target").value];
      const dice=aos?+field("dice").value:2;
      if(trigger==="dice")field("roll").innerHTML=opts([["","Unknown"],...rolls(dice)],+field("roll").value);
      const profiles=R.profiles(u);
      if(!trigger||trigger==="unit"||trigger==="target"){
        const selected=R.attack.defaultSelection(u,t,"melee",R.deps);
        field("fighters").innerHTML=profiles.map((p,j)=>selected[p.key]?select("p"+j,(p.unit?p.unit+" · ":"")+p.name+" fighters",range(0,selected[p.key]),selected[p.key]):"").join("");
        const n=t.defence?.target?.models||t.models;
        field("goal").innerHTML=opts(range(1,n,i=>i===n?"All "+n:String(i)),Math.ceil(n/2));
      }
      const sel=Object.fromEntries(profiles.map((p,j)=>[p.key,Number(field("p"+j)?.value||0)]));
      const base=engage(R,u,t,sel,+field("goal").value);
      const need=+field("roll").value;
      field("out").innerHTML=(need?row("Meet goal",sequence(need,field("retry").checked?"retry":"none",base,null,dice)):
        '<p>Meet goal after contact <b>'+pct(base.chance)+'</b>. Choose the required roll to include failed charges.</p>')+
        (base.applied.length?'<p class="src">Applied · '+esc(base.applied.join(", "))+'</p>':'')+
        (base.skipped.length?'<p class="src">Outside this calculation · '+esc(base.skipped.join(", "))+'</p>':'');
    }
    return update;
  }

  function orkForm(el){
    const sizes=[2,3,5];
    el.innerHTML='<p class="note">Fixed example · Brute Bosses, Bully Boyz and Green Tide. Nazdreg fights in each case. Adjust the number of Meganobz who can fight and the roll required from each staging spot.</p>'+
      '<div class="grid2">'+select("target","Reference target",[["term","5 Terminators"],["wraith","6 Wraiths + Technomancer"],["shard","Nightbringer"]])+select("goal","Goal",[])+'</div>'+
      '<div class="whatif">'+check("riled","Riled up",true)+check("ghaz","Ghaz bonus active")+'</div>'+
      select("policy","Command point (CP) use",[["none","Spend none"],["retry","Reroll a failed charge"],["boost","Save 1 CP for Armed to Da Teef"],["flex","Boost a first success or reroll a failure"]])+
      sizes.map(n=>'<div class="whatif">'+select("need"+n,"Group of "+n+" · roll",rolls(2),9)+select("fight"+n,"Meganobz fighting",range(0,n),n)+'</div>').join("")+
      result+'<details><summary>Check the assumptions</summary><p class="src">December 2026 exercise, separate from your active roster. Moonchewa, twin killsaws, then extra attacks. Cleave 1 on Nazdreg’s profiles, Sustained Hits 1 and Green Tide’s charge bonus except against the C’tan. Riled or Ghaz gives +1 hit, Ghaz adds +1 wound. Armed to Da Teef rerolls hit rolls of 1 or all misses when riled. Assume access to the selected option. One CP can fund either a full reroll or the melee boost on that branch.</p>'+
      '<p class="src">T6 Terminators have 3 wounds, 2+ armour and a 4+ invulnerable save. T6 Wraiths have 4 wounds, 3+ armour, a 4+ invulnerable save and 5+ Feel No Pain. The Technomancer takes damage last. The T11 Nightbringer has 16 wounds, 4+ invulnerable, 5+ Feel No Pain and −1 damage. All start at full health. No shooting, enemy reactions or defensive CP.</p></details>';
    const field=id=>get(el,id);
    return trigger=>{
      const target=field("target").value,policy=field("policy").value;
      if(!trigger||trigger==="target"){
        const [max,goal]=({term:[5,5],wraith:[7,3],shard:[16,8]})[target];
        field("goal").innerHTML=opts(range(1,max,i=>target==="shard"?i+"+ damage":i===max?"Clear whole group":"Remove "+i+"+"),goal);
      }
      const rows=sizes.map(n=>{
        const args={fighters:+field("fight"+n).value,target,goal:+field("goal").value,
          riled:field("riled").checked,ghaz:field("ghaz").checked};
        const base=nazFight(args),buff=policy==="flex"||policy==="boost"?nazFight({...args,boost:true}):null;
        const z=sequence(+field("need"+n).value,policy,base,buff);
        return row("Nazdreg + "+n,z);
      });
      field("out").innerHTML=rows.join("")+'<p class="note">'+(target==="wraith"?'Clearing the Wraiths still leaves the Technomancer unless you remove all seven. ':'')+
        'Try a 7+ with three and a 9+ with five. Which setup is more likely to change the next score?</p>';
    };
  }

  function necronForm(el){
    el.innerHTML='<p class="note">December 2026 exercise · Immortals into 20 Boyz and a Warboss on an objective. Ten gauss blasters are available. Both groups have a Plasmancer for critical hits on 5+ and reroll wound rolls. Excludes leader attacks, cover, Ghaz and CP.</p>'+
      '<div class="whatif">'+select("guns","Immortals firing",range(1,10),10)+check("near","Within 12″ (else 12–24″)")+
      check("inside","Wholly in the Power Matrix")+check("riled","Boyz riled up")+'</div>'+result+
      '<p class="src">Awakened gives +1 to hit. Canoptek Court with Hand of the Dynasty rerolls hit rolls of 1, or misses inside the Matrix. Tools of Dominion adds a shot per model within 12″. Count 18 Boyz, then two Nobz, then the Warboss. Ask whether the extra casualties are worth exposing the Immortals and giving up the Wraiths’ Casket.</p>';
    const field=id=>get(el,id);
    return ()=>{
      field("out").innerHTML=[true,false].map(awake=>{
        const z=gauss({awake,firers:+field("guns").value,near:field("near").checked,inside:field("inside").checked,riled:field("riled").checked});
        return '<p><b>'+(awake?'Awakened Dynasty':'Court + Hand')+' · '+z.models.toFixed(2)+' mean casualties</b><br>'+z.damage.toFixed(2)+' mean wounds · '+pct(z.chance)+' chance to remove 10+ models</p>';
      }).join("");
    };
  }

  function render(el,ctx){
    const modes=[["active","Your matchup · charge and fight"]];
    if(ctx.game==="40k"&&!ctx.benchmark)modes.push(["ork","Example · Nazdreg and Meganobz"],["necron","Example · Immortals and Boyz"]);
    const open=el.querySelector("details")?.open;
    el.innerHTML='<details class="card" style="overflow-wrap:anywhere"><summary style="cursor:pointer"><b>Can you reach the target and do enough?</b></summary>'+
      (modes.length>1?select("mode","Choose an engagement",modes):"")+'<div data-del="body"></div></details>';
    const panel=el.querySelector("details"),body=get(el,"body");
    let update;
    function draw(trigger){
      try{
        if(!trigger||trigger==="mode"){
          const mode=get(el,"mode")?.value||"active";
          update=null;
          update=({active:activeForm,ork:orkForm,necron:necronForm})[mode](body,ctx);
          trigger=null;
        }
        update?.(trigger);
      }catch(e){
        (get(body,"out")||body).textContent="Check the engagement. "+e.message;
      }
    }
    panel.addEventListener("toggle",()=>{if(panel.open&&!body.childElementCount)draw();});
    panel.addEventListener("change",e=>draw(e.target.dataset.del));
    if(open){panel.open=true;draw();}
  }
  // A composition answer carries the exact roster entries, not a name match.
  // Reuse the calculator in a private scenario so edits never change shared buffs.
  function trade(el,ctx,answer) {
    const {game,side,match,deps={}}=ctx, aos=game==="aos", melee=answer.mode==="melee";
    const rules=aos?moduleFor("WHAoS","./aos_play.js"):null;
    const calc=aos?rules.attack:moduleFor("WHAttackCalc","./attack_calc.js");
    const resolve=(s,e)=>(aos?rules.unitFacts(match[s],s,deps):calc.units(match[s],deps))
      .find(u=>aos?u.e===e:u.members.includes(e));
    const U=resolve(side,answer.attacker), T=resolve(side==="A"?"B":"A",answer.defender);
    if(!U||!T){el.textContent="The roster changed. Refresh the composition before testing this trade.";return;}
    const sel=calc.defaultSelection(U,T,answer.mode,deps);
    const shots=calc.profiles(U,answer.mode).filter(x=>sel[x.key]>0 && x.melee===melee).map(p=>{
      const w=aos?p.w:U.weapons[p.member].list.find(x=>x.name===p.name && x.melee===p.melee);
      return {...p,range:w?.range};
    });
    el.innerHTML='<h4 tabindex="-1">'+esc(U.id+" "+U.name+" → "+T.id+" "+T.name)+'</h4>'+
      '<p>'+ (melee?'Melee after contact':'Shooting from the firing point') +' · '+esc(shots.map(p=>sel[p.key]+" × "+p.name+(melee?"":" ("+(p.range?p.range+"″":"unknown range")+")")).join(", "))+'</p>'+
      '<div class="whatif">'+(melee?select("charge","Required charge roll",[["","Unknown"],...rolls(2)],""):
      '<label>Distance after movement (inches)<input data-del="gap" type="number" min="0" step="any" value="'+esc(answer.distance??"")+'"></label>'+
      select("sight","Line of sight",[["","Unknown"],["clear","Clear"],["blocked","Blocked"]],answer.sight||""))+
      ((!melee||aos)?check("cover","Target has cover",!!answer.cover):"")+'</div>'+result+
      '<p class="src">One full-strength group using the calculator’s default profiles and supported leader effects. The composition estimate can use the bodyguard alone. Check eligibility, available models, terrain and reactions at the table. This test leaves faction history unchanged.</p>';
    const field=id=>get(el,id), draw=()=>{
      const out=field("out"), warnings=[], picked={...sel};
      const need=Number(field("charge")?.value);
      if(melee&&!need) warnings.push("Charge roll unknown. Check the route and who can fight.");
      if(!melee){
        const gap=field("gap"), sight=field("sight").value;
        if(sight==="blocked"){out.textContent="Line of sight blocked. Find a different firing point or confirm an exception.";return;}
        if(!sight)warnings.push("Line of sight unverified.");
        if(!gap.validity.valid){out.textContent="Enter a valid firing distance.";return;}
        if(!gap.value)warnings.push("Range unverified. Measure from the firing point.");
        else for(const p of shots){
          if(!p.range)warnings.push("Range unknown for "+p.name+".");
          else if(p.range < +gap.value){picked[p.key]=0;warnings.push(p.name+" is out of range.");}
        }
        if(!shots.some(p=>picked[p.key])){out.textContent="No selected weapon in range. Check the firing point.";return;}
      }
      const r=calc.compute(U,T,{mode:answer.mode,sel:picked,buffs:{charged:melee},debuffs:{cover:!!field("cover")?.checked}},deps);
      if(r.status!=="ok"){out.textContent=r.reason||"Check these profiles.";return;}
      const skipped=Object.values(r.notModelled||{}).flat().concat(r.leader?.unquantified||[]);
      out.innerHTML='<p>'+esc(warnings.join(" "))+'</p><p><b>Assuming delivery · '+r.full.expectedDamage.toFixed(2)+' mean damage · '+pct(r.full.pDestroy)+' chance to destroy the group</b></p>'+
        (melee&&need?'<p>2D6 without rerolls · '+pct(roll(need))+' to connect · '+pct(roll(need)*r.full.pDestroy)+' to connect and destroy.</p>':'')+
        (skipped.length?'<p class="warn">Unmodelled effects · '+esc(skipped.join(", "))+'</p>':'');
    };
    el.onchange=draw;draw();
    el.querySelector("h4").focus?.();
  }
  const api={roll,sequence,nazFight,gauss,roster,engage,render,trade};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHDelivery=api;
})(typeof globalThis!=="undefined"?globalThis:this);
