/* Local coaching surfaces. The page owns setup and evidence. No external calls,
 * player names or transcript data belong in this module. */
(function (root) {
  "use strict";
  const q = id => document.getElementById(id);
  const modes = {today:"Today",review:"Review",plans:"Opponents and plans",learn:"Learn my army",prepare:"Prepare a matchup",practice:"Practice decisions"};
  const safe = x => String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const opt = (id,label,current) => `<option value="${safe(id)}"${id===current?" selected":""}>${safe(label)}</option>`;
  const best = (list,score) => list.slice().sort((a,b)=>score(b)-score(a))[0];
  const has = (u,t) => (u.tags||[]).includes(t);
  const points = u => u.points!=null?u.points+" pts":"Cost unresolved";
  const available = u => !u.static && u.deploy!=="embarked" && u.deploy!=="reserves";
  const holder = u => has(u,"holder") || (u.oc??0)>0;
  const fast = u => (u.move??0)>=10 || u.deepStrike || u.scouts || u.infiltrators;
  const punch = u => u.outputShare>0 || has(u,"antiTank") || has(u,"monsterKiller");
  const job = u => {
    if(u.static)return "Support from position";
    if(u.transport)return "Deliver a unit";
    if(has(u,"caster")||u.auras?.length&&!punch(u))return "Support nearby units";
    if(has(u,"screen")&&u.points!=null&&u.points<=100)return "Screen an approach";
    if(u.outputShare>=.15||has(u,"antiTank")||has(u,"monsterKiller"))return "Remove a key threat";
    if(has(u,"holder"))return "Hold a marker";
    if(fast(u))return "Reach a flank";
    if(has(u,"actionDoer"))return "Keep free for an action";
    return punch(u)?"Support a trade":"Protect a scoring lane";
  };
  const roles=(aos)=>[
    {name:"Hold home",where:"Home",ok:holder,score:u=>Math.min(6,u.oc||0)-(u.points??200)/35},
    {name:"Contest centre",where:"Centre",ok:holder,score:u=>(u.oc||0)+(u.wounds||0)/3},
    {name:"Screen an approach",where:"Centre",ok:u=>has(u,"screen"),score:u=>-(u.points??999)},
    {name:aos?"Reach a flank":"Flank action",where:"Flank",ok:u=>aos?holder(u):has(u,"actionDoer"),score:u=>(fast(u)?12:0)+(u.move||0)-(u.points??200)/35},
    {name:"Counterattack",where:"Centre",ok:punch,score:u=>u.outputShare||0}
  ];
  function arrange(units,aos){
    const used=new Set();
    const slots=roles(aos).map(r=>{
      const primary=best(units.filter(u=>r.ok(u)&&available(u)&&!used.has(u.id)),r.score);
      if(primary)used.add(primary.id);
      return {id:primary?.id||"",place:r.where};
    });
    return {slots,out:new Set()};
  }
  function assess(units,plan,aos){
    const taken=new Set(plan.slots.map(x=>x.id)),jobs=roles(aos);
    return plan.slots.map(({id,place},index)=>{
      const u=units.find(x=>x.id===id),r=jobs[index];
      const backup=best(units.filter(v=>available(v)&&!taken.has(v.id)&&!plan.out.has(v.id)&&r.ok(v)),r.score);
      let status="",problem=true;
      if(!u)status="Unfilled";
      else if(plan.out.has(id))status="Unavailable";
      else if(plan.slots.some(x=>x.id===id&&x.place!==place))status="Needed in two places";
      else if(!available(u))status="Check arrival or disembarkation";
      else if(!r.ok(u))status="Check eligibility and reach";
      else if(plan.slots.filter(x=>x.id===id).length>1)status="Same place · check timing and action limits";
      else {status="Assigned";problem=false;}
      return {name:r.name,status,problem,backup};
    });
  }

  // Prices in a pasted export include upgrades. An independent size-price
  // comparison can highlight a discrepancy without declaring a list illegal.
  function costOf(e,rules,game){
    const n=e.models||urDefaultModels(e.unit),supplied=e.pts!=null&&Number.isFinite(+e.pts);
    const cost=urPoints(e.unit,n,{...e,pts:null});
    const upgrade=e.enh&&(rules?.enhancements||[]).find(x=>norm(x.name)===norm(e.enh));
    const extra=game==="40k"&&e.enh?parseInt(upgrade?.cost,10):0;
    const base=cost>0?cost:null,priced=base!=null&&Number.isFinite(extra)?base+extra:null;
    return {amount:supplied?+e.pts:priced,base,priced,supplied};
  }
  function groupUnits(match,profile,rules,game){
    const found=match?.found||[];
    const groups=game==="40k"?WHRulesInPlay.groups(match):found.map(e=>({name:e.unit.name,members:[e]}));
    const copies=new Map();
    return groups.map((g,i)=>{
      const u=profile?.units?.[i]||{},price=g.members.map(e=>costOf(e,rules,game).amount);
      const num=(copies.get(g.name)||0)+1;copies.set(g.name,num);
      const name=g.name+(groups.filter(h=>h.name===g.name).length>1?" #"+num:"");
      return {...u,id:u.id||"G"+(i+1),name,oc:u.oc??u.control??null,tags:u.tags||[],leaders:u.leaders||[],
        points:price.every(x=>x!=null)?price.reduce((a,b)=>a+b,0):null,
        transport:g.members.some(e=>(e.unit.keywords||[]).some(k=>/TRANSPORT/i.test(k))),
        abilities:g.members.flatMap(e=>(e.unit.abilities||[]).map(a=>({...a,source:e.unit.name})))};
    });
  }
  const stored=new Map(), plans=new Map(), undo=new Map();
  let mode="",ready=false,rendered="",deliveryKey="",lastSetup="";
  const keyFor=side=>GAME+":"+side;
  const saved=(side,item)=>stored.set(keyFor(side),{text:item.text,faction:item.faction,name:item.name||"Saved list"});
  function roster(side,s){
    const f=s["f"+side],m=MATCH[side],text=s["l"+side].trim();
    const build=GAME==="40k"&&root.WHBuilds?.find(x=>x.faction===f&&x.text===text);
    const original=EXAMPLES[GAME],item=stored.get(keyFor(side));
    const type=!text?"No list":item&&item.faction===f&&item.text.trim()===text?"Saved · "+item.name:
      build?"Comparison · "+build.name+" · "+build.version:
      original["f"+side]===f&&original["l"+side].trim()===text?"Example":"Pasted or edited";
    const rows=m.found.map(e=>({e,...costOf(e,RS[side],GAME)}));
    const review=rows.filter(x=>x.supplied&&(x.priced==null||x.amount!==x.priced));
    const units=groupUnits(m,null,RS[side],GAME);
    const n=units.length,upgrades=m.found.filter(e=>e.enh).map(e=>e.enh);
    const complete=n&&rows.every(x=>x.amount!=null);
    const tally=complete?rows.reduce((a,x)=>a+x.amount,0):null;
    const ptLabel=tally==null?"Cost unresolved":tally+" pts"+(m.missed.length?" matched":"");
    const checks=listCheck(m,side,s);
    const warnings=[...new Set([...(checks?.issues||[]),...Object.values(m.issues||{}).flat()])];
    if(m.missed.length)warnings.push("Unmatched entries · "+m.missed.join(", "));
    if(m.loose?.length)warnings.push("Read by one word only · "+m.loose.map(x=>x.line+" as "+x.unit).join(", "));
    if(build&&build.points!==tally)warnings.push("Compare the matched total with "+build.points+" supplied points.");
    const wanted=build?.dets||m.dets||[];
    const actual=s["d"+side].split(" + ").map(norm);
    if(!m.importKept&&wanted.length&&(actual.length!==wanted.length||wanted.some(d=>!actual.includes(norm(detAlias(d))))))warnings.push("Selector differs from list · "+wanted.join(" + ")+". Check the active rules.");
    const date=IDX[GAME].points_update?.date||IDX[GAME].last_update||"unknown";
    const source=rows.filter(x=>x.supplied).length;
    const html=`<b>${safe(type)}</b>${n?` · ${ptLabel} · ${n} groups · ${m.found.length-n} attached
      <div class="src">${safe(upgrades.join(" · ")||"No upgrades read")} · ${source===rows.length?"Supplied costs":source?"Mixed costs":"Estimated costs"} · Catalog ${safe(String(date).slice(0,10))}</div>`:""}
      ${warnings.length?`<div class="miss">${safe(warnings.join(" · "))}</div>`:""}
      ${review.length?`<details><summary>Review ${review.length} supplied price${review.length===1?"":"s"}</summary>
        <ul class="plan">${review.map(x=>`<li>${safe(x.e.key||x.e.unit.name)} · supplied ${x.amount}, catalog ${x.priced??"unresolved"}${x.e.enh&&x.base?" (base "+x.base+")":""}</li>`).join("")}</ul>
        <p class="src">The export takes precedence. Compare sizes, upgrades, equipment and repeat costs before deciding which price applies.</p></details>`:""}`;
    const target=q("pip-roster-"+side);
    if(target.innerHTML!==html&&target.dataset.last!==html){target.innerHTML=html;target.dataset.last=html;}
    const sheet=q("pip-sheet-"+side);
    if(warnings.length&&sheet.dataset.last!==text)sheet.open=true;
    sheet.dataset.last=text;
    const el=q("pip-load-"+side);
    const builds=(root.WHBuilds||[]).filter(b=>b.faction===f);
    el.hidden=GAME!=="40k"||!builds.length||s.benchmark;
    const k=f+":"+!!undo.get(keyFor(side));
    if(!el.hidden&&el.dataset.kind!==k){
      el.dataset.kind=k;
      el.innerHTML=`<select aria-label="Comparison build for Army ${side.toUpperCase()}"><option value="">Choose a comparison build…</option>${builds.map(b=>opt(b.id,b.name+" · "+b.points)).join("")}</select>
      <button type="button" class="lnk" data-load="${side}">Load</button>${undo.has(keyFor(side))?`<button class="lnk" type="button" data-undo="${side}">Undo</button>`:""}
      ${f==="Orks"?`<button type="button" class="lnk" data-naz-pair="${side}">Compare Nazdreg · three vs five</button><div data-pair-host></div>`:""}`;
    }
    root.WHCompact?.set?.(side,{n,type,ptLabel,warnings,faction:f,key:GAME+":"+f+"|"+text.length});
    return {n,type,ptLabel,warnings,review,rows,checks};
  }
  async function loadBuild(side,revert){
    const key=keyFor(side),s=state(),item=revert?undo.get(key):root.WHBuilds.find(b=>b.id===q("pip-load-"+side).querySelector("select").value);
    if(!item||item.faction!==s["f"+side]||GAME!=="40k"||s.benchmark)return;
    if(!revert)undo.set(key,{text:s["l"+side],attach:ATTACH[side],dets:s["d"+side].split(" + "),res:s["r"+side],faction:item.faction});
    else undo.delete(key);
    clearTimeout(mt);clearMatchAdvice();
    ATTACH[side]=item.attach||{};
    q("l"+side).value=item.text;q("r"+side).value=item.res||"";
    await fillDets(q("d"+side),item.faction,item.dets.join(" + "));
    await refreshMatches();render();
  }
  function context(s){
    const side=q("pip-side").value,k=side.toLowerCase(),opp=k==="a"?"b":"a";
    const profile=apFacts(k),opProfile=apFacts(opp);
    const own=groupUnits(MATCH[k],profile,RS[k],GAME),enemy=groupUnits(MATCH[opp],opProfile,RS[opp],GAME);
    const extra=GAME==="aos"?aosCtx(s):{};
    return {game:GAME,setup:s,side,k,opp,deck:deck(),benchmark:s.benchmark,own,enemy,profile,opProfile,
      ownName:s["f"+k],enemyName:s["f"+opp],match:{A:MATCH.a,B:MATCH.b},ownMatch:MATCH[k],
      battleplan:extra.battleplan||null,formation:extra.formation,magic:extra.magic,
      army:root.WHRecord?.armyFor?.(GAME,s["f"+k],s["l"+k],s["d"+k])||null,
      deps:GAME==="40k"?{loadout:urLoadout}:{}};
  }

  function trigger(u){
    const ability=u.abilities.find(a=>a?.text&&/(phase|end of|start of|once per|while this|when |after |before |instead of)/i.test(a.text))||u.abilities.find(a=>a?.text);
    if(ability)return `<details><summary>${safe(ability.source)} · ${safe(ability.name||"Rule")}</summary><p>${safe(ability.text)}</p></details>`;
    return `<span class="src">Timing unresolved · check the unit rules</span>`;
  }
  function armyPicker(el,c){
    const R=root.WHRecord;
    if(!R?.armies||c.benchmark)return;
    const active=R.active(c.game), current=active?.current??active?.versions.at(-1)?.v;
    const choices=R.armies(c.game).flatMap(army=>army.versions.map(v=>({army,v})));
    const selected=choices.findIndex(x=>x.army.id===active?.id&&x.v.v===current);
    const label=active?active.name+" · v"+current:"None selected";
    const opponent=c.setup["l"+c.opp]?.trim()?c.enemyName:"None loaded";
    el.insertAdjacentHTML("afterbegin",`<section class="pip-card" data-army-picker><h3>My armies</h3>
      <p>Active training army · <b>${safe(label)}</b><br>Loaded opponent · ${safe(opponent)} (Army ${c.opp.toUpperCase()})</p>
      ${choices.length?`<div class="tools"><label>Saved army and version<select data-army-choice>
        ${choices.map(({army,v},i)=>opt(String(i),army.name+" · "+army.faction+" · v"+v.v,String(selected))).join("")}
        </select></label><button type="button" class="go sm" data-army-lessons>Load into Army ${c.side} and open lessons</button></div>`:
        '<p class="note">Save a roster to start a training history. Example armies stay unsaved unless you choose to save.</p>'}
      <button type="button" class="lnk" data-army-save ${c.setup["l"+c.k]?.trim()?"":"disabled"}>Save Army ${c.side} (${safe(c.ownName)}) as my army</button>
      <p role="status" data-army-msg></p></section>`);
    const load=el.querySelector("[data-army-lessons]");
    if(load)load.onclick=async()=>{
      const x=choices[+el.querySelector("[data-army-choice]").value];
      if(!x)return;
      load.disabled=true;
      try{await loadArmy(c.k,x.army,x.v.v);q("pip-book-box")?.querySelector("summary")?.focus();}
      finally{load.disabled=false;}
    };
    el.querySelector("[data-army-save]").onclick=()=>{
      const army=R.saveArmy({game:c.game,faction:c.ownName,detachments:c.setup["d"+c.k],text:c.setup["l"+c.k]});
      if(army){saved(c.k,{...army,text:c.setup["l"+c.k]});rendered="";refresh();}
      el.querySelector("[data-army-msg]").textContent=army?R.savedLabel?.()||"Army saved.":"Check your list before saving.";
    };
  }
  function learn(el,c){
    const aos=c.game==="aos",units=c.own;
    const planKey=keyFor(c.k),sig=JSON.stringify([c.ownName,c.setup["l"+c.k],units.map(u=>u.name),c.benchmark]);
    if(plans.get(planKey)?.sig!==sig)plans.set(planKey,{sig,...arrange(units,aos)});
    const plan=plans.get(planKey),top=best(units,u=>u.outputShare||0);
    const strength=c.profile?.rangedShare;
    el.innerHTML=`<p class="pip-note">${safe(c.ownName)} · ${units.length} independent groups. ${strength==null?"":`Shooting supplies ${Math.round(strength*100)}% of measured output across the reference targets. `}${top?.outputShare>0?`${safe(top.name)} supplies ${Math.round(top.outputShare*100)}% of total output. Plan for losing it.`:""}</p>
    <details id="pip-book-box" open><summary>Army book · themes, lessons and my notes</summary><div id="pip-book"></div></details>
    <h3>Staff the next scoring check</h3>
    <p class="note">These are suggested jobs. Move a job, assign a different group or mark a loss to see who can take over. Only units free from other assignments count as backups. Check positioning, timing and actual eligibility at the table.</p>
    <div class="pip-grid" id="pip-jobs"></div>
    <div class="pip-note" role="status" id="pip-assessment"></div>
    <div class="pip-heading"><h3>Unit jobs and timing</h3><button type="button" id="pip-reset" class="lnk">Reset assignments</button></div>
    <p class="src">Each attached group includes its characters. Open a rule to check a trigger. Select “Unavailable” to test a loss or a commitment elsewhere.</p>
    <div class="pip-grid">${units.map((u,i)=>`<div class="pip-card">
      <b>${safe(u.name)}</b> · ${points(u)}<div class="src">${safe(job(u))} · ${aos?"Control":"OC"} ${u.oc??"?"} · Move ${u.move??"?"}″</div>
      <label class="pip-out"><input type="checkbox" data-out="${i}" ${plan.out.has(u.id)?"checked":""}>Unavailable</label>
      <div class="src" data-substitute="${i}"></div>${trigger(u)}
    </div>`).join("")}</div>
    <p class="note">Assignments use control, roles, movement and reference damage as clues. Confirm any unpriced gear. <a href="#units">Review role scores</a> · <a href="#reminders">Review all phase triggers</a></p>`;
    const jobs=roles(aos),container=el.querySelector("#pip-jobs");
    container.innerHTML=plan.slots.map((s,i)=>`<div class="pip-card">
      <label>${jobs[i].name}<select data-duty="${i}">${opt("","No assignment",s.id)}${units.map(u=>opt(u.id,u.name+" · "+points(u),s.id)).join("")}</select></label>
      <label>Location<select data-place="${i}">${["Home","Centre","Flank","Far flank"].map(p=>opt(p,p,s.place)).join("")}</select></label>
      <div class="src" data-status="${i}"></div>
    </div>`).join("");
    function update(){
      const issues=assess(units,plan,aos);
      const count=issues.filter(r=>r.problem).length;
      const taken=new Set(plan.slots.map(x=>x.id));
      const backups=issues.map(r=>r.backup?.id).filter(Boolean);
      const repeated=units.filter(u=>backups.filter(id=>id===u.id).length>1);
      const free=units.filter(u=>available(u)&&!taken.has(u.id)&&!plan.out.has(u.id));
      issues.forEach((r,i)=>{
        const row=container.querySelector(`[data-status="${i}"]`);
        row.classList.toggle("miss",r.problem);
        row.textContent=r.status+" · "+(r.backup?"Backup candidate · "+r.backup.name:"No free backup identified");
      });
      q("pip-assessment").textContent=`${count?count+" assignments to check":"All five jobs assigned"} · ${free.length} free groups. ${repeated.length?"Shared backups need a second plan for simultaneous losses · "+repeated.map(r=>r.name).join(", "):"Remove a key group to see where you need cover."}`;
      units.forEach((u,i)=>{
        const replacement=free.find(x=>x.id!==u.id&&job(x)===job(u));
        const assigned=jobs.filter((_,j)=>plan.slots[j].id===u.id).map(j=>j.name);
        el.querySelector(`[data-substitute="${i}"]`).textContent=assigned.length?"Assigned · "+assigned.join(", "):
          replacement?"Similar free group · "+replacement.name:"No other free group with this suggested job";
      });
    }
    el.onchange=e=>{
      const t=e.target,d=t.dataset;
      if(d.duty!=null)plan.slots[d.duty].id=t.value;
      if(d.place!=null)plan.slots[d.place].place=t.value;
      if(d.out!=null)plan.out[t.checked?"add":"delete"](units[d.out].id);
      update();
    };
    q("pip-reset").onclick=()=>{plans.delete(planKey);learn(el,c);armyPicker(el,c);};
    update();
    root.WHArmyBook?.render(q("pip-book"),c,{start,job});
  }

  function mission(c,k){
    const s=c.setup,other=k==="a"?"b":"a",aos=c.game==="aos";
    const name=aos?c.battleplan:primaryFor(s["m"+k],s["m"+other]);
    const lines=aos?c.deck?.battleplans?.[name]?.scoring:c.deck?.primaries?.[name];
    if(!name||!lines?.length)return `<p class="miss">${aos?"Choose a known battleplan":"Choose both force dispositions"} to resolve scoring. Keep the opening conditional.</p>`;
    return `<b>${safe(name)}</b>${aos?" · "+safe(s["m"+k]||"No tactic cards selected"):""}
      <ul class="plan">${lines.map(l=>`<li>${safe(l.when)} · ${safe(l.what)} · ${safe(l.vp)} VP</li>`).join("")}</ul>`;
  }
  const rankedThreat=units=>best(units.filter(u=>!u.static),u=>(u.outputShare||0)*100+(fast(u)?8:0));
  function prepare(el,c){
    const {own,enemy,setup:s}=c,aos=c.game==="aos";
    if(!enemy.length){el.innerHTML='<p class="note">Choose and match an opponent in setup. You can still learn your own army or practise decisions.</p>';return;}
    const threat=rankedThreat(enemy),answer=rankedThreat(own);
    if(!threat||!answer){el.textContent="A mobile unit on each side is needed to propose an opening.";return;}
    const anchor=best(own.filter(available),u=>u.oc||0),sweep=best(enemy.filter(u=>!u.static),u=>u.move||0);
    const screen=best(own.filter(u=>u!==anchor&&available(u)&&has(u,"screen")),u=>-(u.points??999));
    const strong=best(enemy.filter(available),u=>u.oc||0);
    const fastEnemy=fast(sweep),gun=(c.opProfile?.rangedShare??0)>.55;
    const primary=(k,unit)=>`<div class="pip-card"><h3>${safe(s["f"+k])}</h3>${mission(c,k)}
      <p>${unit?`Check whether ${safe(unit.name)} can contest the next marker with ${unit.oc??"unknown"} ${aos?"control":"OC"} before losses.`:"Identify a group available at scoring."}</p>
      ${s["r"+k]?`<p class="src">Your deployment note · ${safe(s["r"+k])}</p>`:""}</div>`;
    const danger=fastEnemy?`Can ${safe(sweep.name)} reach a side objective or get past your screen? Its listed move is ${sweep.move??"unknown"}″. Allow for special moves.`:
      gun?`Which firing lane can ${safe(threat.name)} cover if your first unit steps out?`:
      `What can ${safe(threat.name)} do if you commit to the centre first?`;
    const branch=(first,title,body)=>`<div class="pip-card"><b>${title}${s.ft&&first===(s.ft===c.side)?" · selected":""}</b><p>${body}</p></div>`;
    el.innerHTML=`<div class="pip-heading"><h3>${safe(c.ownName)} into ${safe(c.enemyName)}</h3><button type="button" class="lnk" data-pip="flip">Play the other side</button></div>
      <p class="pip-note"><b>Ask before deployment</b> · ${danger}</p>
      <div class="pip-grid">${primary(c.k,anchor)}${primary(c.opp,strong)}</div>
      <p class="src">${aos?"Check the battleplan twist, tactic conditions and priority separately.":"Use the deck’s caps. Round five moves end-of-Command scoring to your turn end."} ${s.lay?"Setup · "+safe(s.lay):"No layout supplied."}</p>
      <h3>Opening choices <span class="gtag t-judgement">Judgement</span></h3>
      <div class="pip-grid">${branch(true,"You go first",
        (screen?`Test ${safe(screen.name)} as the first screen.`:"Identify your cheapest reachable screen.")+
        ` Keep ${safe(answer.name)} protected until a trade would change control. If ${safe(threat.name)} can immediately remove your scorer, take the safer lane.`)}
      ${branch(false,"They go first",
        `Plan for ${safe(threat.name)} to ${gun?"control a firing lane":"contest the approach"}. Check what it leaves unguarded. ${anchor&&anchor!==answer?`Keep ${safe(anchor.name)} available to score while ${safe(answer.name)} covers a reply.`:"Do not rely on the same unit to counterattack and score far away."}`)}</div>
      <p>${aos?`<b>Priority check</b> · If they act next, can ${safe(threat.name)} take back the marker? If you act next, which battle tactic does holding a unit back unlock?`:
        `<b>Before you commit</b> · Check reserve arrival, screening, reactive moves and CP. Determine what you still score if the charge fails.`}</p>
      <details><summary>Why these groups?</summary><p>${safe(threat.name)} · ${threat.outputShare!=null?Math.round(100*threat.outputShare)+"% of enemy reference output":"output unresolved"}. ${safe(answer.name)} · ${answer.outputShare!=null?Math.round(100*answer.outputShare)+"% of friendly reference output":"output unresolved"}. The shortlist adds weight for mobility. The marker candidates use printed control. None of these confirms actual reach, survival or a legal trade.</p></details>
      <div id="pip-battle"></div>
      <div id="pip-rounds"></div>
      <div id="pip-engage"></div>
      <div class="coach-bar"><button type="button" class="go sm" data-pip="practice">Practice decisions</button>
      <a href="#tactics" data-pip-tool="scoring">Compare scoring</a>
      <a href="#scouting" data-kte="${safe(c.enemyName)}">Scout ${safe(c.enemyName)}</a>
      <button class="lnk" data-pip="moves" type="button">See move candidates</button></div>`;
    root.WHFieldContext?.prepare(q("pip-battle"),c);
    root.WHDelivery?.render(q("pip-engage"),c);
  }

  function rulesCards(s){
    const target=q("pip-det");
    const bits=["a","b"].map(k=>{
      const names=s["d"+k].split(" + ").filter(Boolean);
      if(!names.length)return "";
      const r=RS[k],m=MATCH[k];
      return `<h3>${safe(s["f"+k])} · active choices</h3>`+names.map(name=>{
        const abs=GAME==="40k"?(r?.detachments||[]).find(d=>d.name===name)?.abilities:
          (r?.faction_rules||[]).filter(x=>x.group===name&&x.kind==="Battle Formations");
        const ench=m.found.filter(e=>e.enh&&(r?.enhancements||[]).some(x=>norm(x.name)===norm(e.enh)&&norm(x.detachment)===norm(name)));
        return `<details><summary>${safe(name)}</summary>${abs?.length?abs.map(a=>`<p><b>${safe(a.name)}</b> ${safe(a.text)}</p>`).join(""):"<p>Rule unavailable for this selection.</p>"}
          ${ench.length?"Check the following upgrades before switching · "+safe(ench.map(e=>e.unit.name+" — "+e.enh).join(", ")):""}
          <p class="src">Which models qualify, when does the benefit apply, and what would they lose? Verify recipient keywords and CP at the table.</p></details>`;
      }).join("");
    }).join("");
    if(bits!==target.dataset.key){
      target.dataset.key=bits;target.hidden=!bits;
      target.innerHTML=bits+'<p class="src">Historical labels may be shortened. Compare complete builds from Matchup before drawing conclusions.</p>';
    }
  }
  let requestedTest=null, requestedTable=null;
  async function openTable(game){
    if(!ready || !["40k","aos"].includes(game) || state().benchmark)return;
    // The Games archive can contain replays from either system.
    closeReplay();
    if(GAME!==game)await setGame(game);
    if(GAME!==game || location.hash!=="#games" || state().benchmark)return;
    requestedTable=game;
    location.hash="#predict";
  }
  function route(view){
    if(!ready)return;
    if(view==="review"){mode="review";refresh();return;}
    if(requestedTable){
      const game=requestedTable;
      requestedTable=null;
      if(view==="predict"&&GAME===game&&!state().benchmark){
        mode="today";root.WHNav?.select(mode,true);rendered="";refresh();
        const card=q("pip-session").querySelector("[data-today-game]")?.closest(".pip-card");
        if(card){
          card.tabIndex=-1;
          card.focus({preventScroll:true});
          card.scrollIntoView?.({block:"start"});
        }
        return;
      }
    }
    if(view==="predict"&&requestedTest){
      mode="practice";root.WHNav?.select(mode,true);rendered="";
      refresh();
      requestedTest=null;
      q("pip-title").focus({preventScroll:true});
      q("pip-start").scrollIntoView?.({block:"start"});
      return;
    }
    if(view==="tactics")refresh();
    if(view==="predict"&&mode){mode="";rendered="";refresh();}
  }
  // Only a drill identifier, side and display title are kept. No notes,
  // answers or roster text are saved when the player opens a task.
  const continuation=game=>"pip-practice-resume:"+game;
  function drill(c,item,done){
    if(c.benchmark)return;
    try{
      if(done)root.localStorage.removeItem(continuation(c.game));
      else root.localStorage.setItem(continuation(c.game),JSON.stringify({id:item.id,title:item.title,side:c.side,at:Date.now()}));
    }catch(_){}
  }
  function pasteRoster(){
    const k=q("pip-side").value.toLowerCase(),list=q("l"+k);
    document.querySelector(".side."+k+".is-min .side-head")?.click();
    list.focus({preventScroll:true});list.select();
    list.scrollIntoView?.({block:"center"});
  }
  function nextStep(s,k,a,b){
    const R=s.benchmark?null:root.WHRecord,active=R?.active?.(GAME);
    const example=a.type==="Example"&&b.type==="Example",ours=k==="a"?a:b;
    const version=active?.current??active?.versions.at(-1)?.v;
    const title=active?"Training with "+active.name+" · v"+version:s["f"+k]+" into "+s[k==="a"?"fb":"fa"];
    const button=q("pip-next-action"), tasks=[];
    if(!button)return;
    let last;
    try{if(R)last=JSON.parse(root.localStorage.getItem(continuation(GAME)));}catch(_){}
    if(last?.id&&["A","B"].includes(last.side))tasks.push({at:last.at,label:"Resume practice",detail:last.title,run:()=>{
      q("pip-side").value=last.side;start(last.id);
    }});
    const assignment=R?.assignments?.(GAME).filter(x=>!x.done).at(-1);
    if(assignment)tasks.push({at:assignment.created,label:"Practice "+assignment.skill,detail:"Unfinished follow-up · "+assignment.note,run:()=>{
      const item=root.WHPractice?.cases?.(context(s)).find(x=>x.skill===assignment.skill);
      if(item)start(item.id);else open("today");
    }});
    const pending=g=>!g.result||(g.bookmarks?.length&&!g.review?.lesson)||(g.tableLesson&&!g.tableLesson.outcome);
    const game=R?.games?.(GAME).filter(g=>pending(g)&&g.date<=R.today()).sort((a,b)=>b.updated-a.updated)[0];
    if(game)tasks.push({at:game.updated||game.created,label:"Review game",detail:[game.date,game.opponent,"Review unfinished"].filter(Boolean).join(" · "),run:async()=>{
      await open("review");
      [...document.querySelectorAll("[data-review-id]")].find(b=>b.dataset.reviewId===game.id)?.click();
    }});
    const next=best(tasks,t=>t.at||0);
    const action=(label,detail,run)=>{
      q("pip-next-title").textContent=title;q("pip-next-detail").textContent=detail;
      button.textContent=label;button.onclick=run;
    };
    if(next)return action(next.label,next.detail,next.run);
    if(active&&example)return action("Open my army","Load the active version into Army "+k.toUpperCase()+" and open its lessons.",async()=>{
      await loadArmy(k,active,version);await open("learn");
    });
    if(example)return action("Try the sample","Explore the first turn on both sides of the matchup. Runs locally.",()=>open("prepare"));
    if(!ours.n)return action("Start my list","Paste a roster into Army "+k.toUpperCase()+" to see its jobs and costs.",pasteRoster);
    const count=ours.review.length+ours.warnings.length;
    if(count)return action("Check my list",count+" price or roster checks for Army "+k.toUpperCase()+".",()=>{
      document.querySelector(".side."+k+".is-min .side-head")?.click();
      const target=q("pip-roster-"+k);
      const details=target.querySelector("details");if(details)details.open=true;
      target.tabIndex=-1;target.focus();target.scrollIntoView?.({block:"center"});
    });
    if(!a.n||!b.n)return action("Learn my army","Try assigning jobs before you choose an opponent.",()=>open("learn"));
    action("Prepare this matchup","Compare opening choices and the opposing reply.",()=>open("prepare"));
  }
  function showSession(s,key){
    q("pip-setup").hidden=!!mode;
    q("pip-stage").hidden=!mode;
    for(const button of document.querySelectorAll(".pip-shortcuts button"))
      button.setAttribute("aria-pressed",String(mode===button.dataset.pip));
    if(!mode){rendered="";return;}
    if(rendered===key+mode)return;
    const c=context(s),el=q("pip-session");
    el.onchange=null;el.replaceChildren();
    q("pip-title").textContent=modes[mode]+" · "+(mode==="review"?(GAME==="aos"?"AoS":"40K"):c.ownName);
    if(mode==="review")root.WHToday?.renderReview(el,c,{start,loadArmy,open});
    else if(!c.own.length&&mode!=="practice"&&mode!=="today"&&mode!=="plans")el.innerHTML='<p class="note">Add a matched list for this side in setup to begin.</p>';
    else if(mode==="learn")learn(el,c);
    else if(mode==="prepare")prepare(el,c);
    else if(mode==="today")root.WHToday?.render(el,c,{start,loadArmy,open});
    else if(mode==="plans")root.WHPrep?.render(el,c,{start,loadArmy,open});
    else {
      let requested=requestedTest;
      c.onPractice=(item,done)=>{
        drill(c,item,done);
        if(requested?.startsWith("id:")&&requested!=="id:"+item.id&&!done){
          el.insertAdjacentHTML("afterbegin",'<p class="note">That position needs a different setup. Here is an available exercise.</p>');
        }
        requested=null;
      };
      root.WHPractice.render(el,c,requestedTest);requestedTest=null;
    }
    if(mode==="learn")armyPicker(el,c);
    rendered=key+mode;
  }
  function rosterChecks(a,b) {
    const host=q("pip-roster-checks");
    if(!host)return;
    const groups=new Map(), actions=[];
    function add(group,side,label,id,line){
      const key=side+"|"+id+"|"+label;
      const items=groups.get(group)||new Map();
      if(items.has(key))return;
      const ix=actions.push({side,id,line})-1;
      items.set(key,'<button type="button" class="lnk" data-check="'+ix+'">Army '+side.toUpperCase()+' · '+safe(label)+'</button>');
      groups.set(group,items);
    }
    for(const [side,info] of [["a",a],["b",b]]){
      const m=MATCH[side], field="l"+side;
      const row=e=>"matched-"+side+"-"+m.found.indexOf(e);
      if(!m.found.length && !m.missed.length)add("Import",side,"Add a list",field);
      for(const line of m.missed)add("Import",side,"Unmatched · "+line,field,line);
      for(const x of m.loose||[])add("Import",side,"Confirm "+x.line+" as "+x.unit,field,x.line);
      for(const r of info.rows){
        const name=r.e.key||r.e.unit.name;
        if(r.amount==null)add("Prices",side,name+" · missing price",row(r.e));
        else if(r.supplied&&r.priced!==r.amount)add("Prices",side,name+" · supplied "+r.amount+", catalog "+(r.priced??"unknown"),row(r.e));
        for(const issue of m.issues?.[r.e.key]||[])add(/not attached/.test(issue)?"Optional advice":"Eligibility",side,name+" · "+issue,row(r.e));
      }
      for(const issue of info.checks?.issues||[]){
        if(Object.values(m.issues||{}).flat().some(i=>issue.includes(i)))continue;
        const entry=m.found.find(e=>issue.includes(e.unit.name)||(e.enh&&issue.includes(e.enh)));
        add("Eligibility",side,issue,entry?row(entry):/detachment/i.test(issue)?"d"+side+"-sum":field);
      }
      const conflict=typeof pendingImport==="function" && pendingImport(side);
      if(conflict?.mission)add("Import",side,"Resolve mission","m"+side);
      if(conflict?.detachment || info.warnings.some(w=>w.startsWith("Selector differs")))add("Import",side,"Resolve detachment","d"+side+"-sum");
    }
    const count=actions.length-(groups.get("Optional advice")?.size||0);
    const heading=count ? count+" item"+(count===1?"":"s")+" to review across both armies" : "Both lists read · "+a.ptLabel+" vs "+b.ptLabel;
    const html='<strong>'+safe(heading)+'</strong>'+[...groups].map(([name,items])=>
      '<details'+(name!=="Optional advice"&&count<=3?" open":"")+'><summary>'+name+' ('+items.size+')</summary><ul>'+
      [...items.values()].map(x=>"<li>"+x+"</li>").join("")+"</ul></details>").join("");
    if(host.dataset.rendered!==html){host.innerHTML=html;host.dataset.rendered=html;}
    host.dataset.count=String(count);
    host.onclick=event=>{
      const action=actions[event.target.closest("[data-check]")?.dataset.check];
      if(!action)return;
      const {side,id,line}=action;
      const field=q(id)||q("l"+side);
      field.closest(".side.is-min")?.querySelector(".side-head")?.click();
      for(let p=field.parentElement;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;
      field.focus({preventScroll:true});
      if(line && field.setSelectionRange){
        const i=field.value.indexOf(line);
        if(i>=0)field.setSelectionRange(i,i+line.length);
      }
      field.scrollIntoView?.({block:"center"});
    };
  }
  function refresh(){
    if(!ready||!IDX||!D||!RS.a&&!RS.b)return;
    const s=state(),side=q("pip-side"),k=side.value.toLowerCase();
    const key=JSON.stringify([GAME,s,ATTACH,root.WHRecord?.active?.(GAME)?.current,side.value,!!deck(),MATCH.a.found.length,MATCH.b.found.length]);
    if(lastSetup&&lastSetup!==GAME){mode="";rendered="";}
    lastSetup=GAME;
    side.options[0].textContent="A · "+s.fa;side.options[1].textContent="B · "+s.fb;
    const a=roster("a",s),b=roster("b",s),ours=k==="a"?a:b;
    rosterChecks(a,b);
    const primary=GAME==="aos"?aosPlan(s.lay):primaryFor(s["m"+k],s["m"+(k==="a"?"b":"a")]);
    q("pip-context").textContent=[ours.type,ours.ptLabel,primary||"Scoring unresolved",
      s.benchmark?"Rules-only benchmark":"",ours.review.length?"Check supplied costs":"",ours.warnings.length?"Review list checks":""].filter(Boolean).join(" · ");
    if(!mode)nextStep(s,k,a,b);
    q("pip-start").hidden=false;
    rulesCards(s);
    root.WHFieldContext?.renderDetachment(s,key);
    showSession(s,key);
    if(location.hash==="#tactics"&&deliveryKey!==key){
      root.WHDelivery?.render(q("pip-delivery"),context(s));deliveryKey=key;
    }
  }
  // Today hands over one exercise by id, or loads the saved army into a side.
  function start(id){requestedTest="id:"+id;mode="practice";root.WHNav?.select(mode);rendered="";refresh();q("pip-title").focus({preventScroll:true});q("pip-start").scrollIntoView?.({block:"start"});}
  async function loadArmy(side,army,version){
    const v=version!=null?army?.versions?.find(x=>x.v===version):
      army?.versions?.find(x=>x.v===army.current)||army?.versions?.at(-1);
    if(!v||state().benchmark)return;
    if(army.game!==GAME)await setGame(army.game);
    clearTimeout(mt);clearMatchAdvice();
    q("f"+side).value=army.faction;
    await fillDets(q("d"+side),army.faction,v.detachments||"");
    ATTACH[side]={};q("l"+side).value=v.text;q("r"+side).value="";
    if(army.id)root.WHRecord?.setActive?.(GAME,army.id,v.v);
    saved(side,{text:v.text,faction:army.faction,name:army.name+(v.v?" · v"+v.v:"")});
    rendered="";await refreshMatches();render();refresh();
  }
  async function open(action,fromHash){
    if(action==="flip"){
      q("pip-side").value=q("pip-side").value==="A"?"B":"A";
      action="prepare";
    }
    if(["a","b"].some(k=>LASTLIST[k]!==q("l"+k).value)){
      clearTimeout(mt);await refreshMatches();render();
    }
    if(fromHash&&fromHash!==location.hash)return;
    if(q("pip-local"))q("pip-local").open=false;
    mode=modes[action]?action:"";
    root.WHNav?.select(mode);
    refresh();
    if(action==="build")wiOpen(q("pip-side").value.toLowerCase());
    else if(action==="moves"){q("mc-wrap").open=true;q("mc-wrap").scrollIntoView?.({block:"start"});}
    else if(mode)q("pip-title").focus({preventScroll:true});
    if(mode||action==="close")q("pip-start").scrollIntoView?.({block:"start"});
  }
  function init(){
    if(ready||!q("pip-start"))return;
    ready=true;
    q("player-log")?.addEventListener("click",e=>{
      const focus=e.target.closest("[data-practice-target]")?.dataset.practiceTarget;
      if(!focus||state().benchmark||!Object.hasOwn(root.WHReasoning?.axes||{},focus))return;
      requestedTest=focus;
      location.hash="#predict";
    });
    q("pip-side").addEventListener("change",refresh);
    q("pip-paste")?.addEventListener("click",pasteRoster);
    q("v-predict").addEventListener("click",e=>{
      const b=e.target.closest("button,a");if(!b)return;
      if(b.dataset.pip)open(b.dataset.pip);
      if(b.dataset.load||b.dataset.undo)loadBuild(b.dataset.load||b.dataset.undo,!!b.dataset.undo);
      if(b.dataset.nazPair){
        const k=b.dataset.nazPair;
        root.WHPrep?.nazPair(b.parentElement.querySelector("[data-pair-host]"),k,state(),ATTACH[k==="a"?"b":"a"]);
      }
      if(b.dataset.pipTool)tpSub(b.dataset.pipTool);
    });
  }
  const api={rosterChecks,init,saved,route,refresh,arrange,assess,groupUnits,job,context,open,openTable,loadArmy};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHLearning=api;
})(typeof globalThis!=="undefined"?globalThis:this);
