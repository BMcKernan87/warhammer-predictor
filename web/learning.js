/* Local coaching surfaces. The page owns setup and evidence. No external calls,
 * player names or transcript data belong in this module. */
(function (root) {
  "use strict";
  const q = id => document.getElementById(id);
  const modes = {today:"Today",plans:"Prepare",learn:"Learn my army",prepare:"Prepare a matchup",practice:"Practice decisions",review:"Review"};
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
  // One state for each subset of jobs (at most 32). Maximise staffed jobs first,
  // then prefer earlier jobs and their existing scores. A group enters only once.
  function assign(units,jobs){
    const states=new Map([[0,Array(jobs.length).fill(null)]]);
    const better=(a,b)=>{
      if(!b)return true;
      const more=a.filter(Boolean).length-b.filter(Boolean).length;
      if(more)return more>0;
      for(let i=0;i<jobs.length;i++){
        if(!a[i]&&!b[i])continue;
        if(!a[i]||!b[i])return !!a[i];
        const diff=jobs[i].score(a[i])-jobs[i].score(b[i]);
        if(diff)return diff>0;
      }
      return false;
    };
    for(const u of units.filter(available)){
      for(const [mask,selection] of [...states]){
        jobs.forEach((r,i)=>{
          if(selection[i]||!r.ok(u))return;
          const target=mask|(1<<i), next=selection.slice();
          next[i]=u;
          if(better(next,states.get(target)))states.set(target,next);
        });
      }
    }
    return [...states.values()].reduce((best,row)=>better(row,best)?row:best);
  }
  function arrange(units,aos){
    const jobs=roles(aos), chosen=assign(units,jobs);
    return {slots:jobs.map((r,i)=>({id:chosen[i]?.id||"",place:r.where})),out:new Set()};
  }
  function assess(units,plan,aos){
    const taken=new Set(plan.slots.map(x=>x.id)),jobs=roles(aos);
    const free=units.filter(v=>available(v)&&!taken.has(v.id)&&!plan.out.has(v.id));
    const gaps=jobs.filter((_,i)=>plan.out.has(plan.slots[i].id));
    const replacements=assign(free,gaps);
    return plan.slots.map(({id,place},index)=>{
      const u=units.find(x=>x.id===id),r=jobs[index];
      const backup=gaps.length?replacements[gaps.indexOf(r)]:best(free.filter(r.ok),r.score);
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

  function lossPlan(units,plan,issues){
    const lost=units.filter(u=>plan.out.has(u.id)).map(u=>u.name);
    const gaps=issues.filter(r=>r.status==="Unavailable");
    if(!gaps.length)return "";
    return "If unavailable ("+lost.join(", ")+") · "+gaps.map(r=>r.name+" → "+(r.backup?.name||"exposed")).join(" · ");
  }
  function contingency(host,c,plan,issues){
    const S=root.WHRecord,line=lossPlan(c.own,plan,issues);
    host.replaceChildren();
    if(!line)return;
    host.innerHTML=`<p>${safe(line)}</p>`;
    if(c.benchmark||!S?.savePlaybook)return;
    const cards=S.playbooks(c.game).filter(b=>!b.army||b.army.id===c.army?.id&&b.army.v===c.army.v);
    host.insertAdjacentHTML("beforeend",`<div class="tools"><label>Battle card<select data-loss-card>
      <option value="">New draft · ${safe(c.enemyName||"Next opponent")}</option>
      ${cards.map(b=>opt(b.id,b.opponent+" · "+b.plan.slice(0,50))).join("")}</select></label>
      <button type="button" class="lnk" data-save-loss>Save contingency to battle card</button></div>
      <p class="src" role="status" data-loss-msg></p>`);
    host.querySelector("[data-save-loss]").onclick=()=>{
      const id=host.querySelector("[data-loss-card]").value,msg=host.querySelector("[data-loss-msg]");
      const b=id?S.playbooks(c.game).find(x=>x.id===id):{game:c.game,army:c.army,opponent:c.enemyName||"Next opponent",
        plan:issues.map((r,i)=>r.name+" → "+(c.own.find(u=>u.id===plan.slots[i].id)?.name||"unfilled")).join(" · ")};
      if(!b){msg.textContent="The selected card is no longer saved.";return;}
      const failure=[b.failure,line].filter(Boolean).join("\n");
      if(failure.length>600){msg.textContent="This contingency would exceed the card’s 600-character limit. Choose a new draft or shorten the existing plan.";return;}
      const saved=S.savePlaybook({...b,failure});
      msg.textContent=saved?"Contingency saved. Open the battle card for "+b.opponent+" in Prepare.":"Could not save this card.";
      if(saved)host.querySelector("[data-save-loss]").disabled=true;
    };
  }

  // One price reading for the whole page (army_rules.js): a printed 0 is free, a missing price stays unknown.
  function costOf(e,rules,game){return root.WHArmyRules.priceOf(e,rules,game);}
  function groupUnits(match,profile,rules,game){
    const found=match?.found||[];
    const groups=game==="40k"?WHRulesInPlay.groups(match):found.map(e=>({name:e.unit.name,members:[e]}));
    const copies=new Map();
    return groups.map((g,i)=>{
      const u=profile?.units?.[i]||{},price=root.WHArmyRules.totalOf(g.members,rules,game);
      const num=(copies.get(g.name)||0)+1;copies.set(g.name,num);
      const name=g.name+(groups.filter(h=>h.name===g.name).length>1?" #"+num:"");
      return {...u,id:u.id||"G"+(i+1),name,oc:u.oc??u.control??null,tags:u.tags||[],leaders:u.leaders||[],
        points:price.complete?price.total:null,
        transport:g.members.some(e=>(e.unit.keywords||[]).some(k=>/TRANSPORT/i.test(k))),
        abilities:g.members.flatMap(e=>(e.unit.abilities||[]).map(a=>({...a,source:e.unit.name})))};
    });
  }
  /* Each view of this page has its own address, so the URL, the selected tab and what is shown agree (burndown 20). */
  const HASH={"":"#predict",today:"#today",learn:"#armies",plans:"#prepare",prepare:"#matchup",practice:"#practice",review:"#review"};
  const modeAt=hash=>Object.keys(HASH).find(k=>k&&HASH[k]===hash)||"";
  let landed="";
  function address(){
    const want=HASH[mode];
    if(location.hash===want||!mode&&!location.hash)return;
    landed=want;location.hash=want;
  }
  const arrived=hash=>{const was=landed===hash;if(was)landed="";return was;};
  const stored=new Map(), plans=new Map(), undo=new Map();
  let mode="",ready=false,rendered="",deliveryKey="",lastSetup="";
  const keyFor=side=>GAME+":"+side;
  // the exact saved version loaded or picked for a side, so practice and results go to that version
  const using=new Map();
  // naming another saved version of the army you train makes that the version you train with
  const train=(id,v)=>{const S=root.WHRecord;if(S?.active?.(GAME)?.id===id)S.setActive(GAME,id,v);};
  const useArmy=(side,id,v)=>{train(id,v);using.set(keyFor(side),{id,v});rendered="";refresh();};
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
    const checks=listCheck(m,side,s),cost=checks?.cost;
    const tally=cost?.complete?cost.total:null;
    const ptLabel=!cost?"No units":(cost.complete?"":"at least ")+cost.total.toLocaleString("en-US")+" / "+checks.limit.toLocaleString("en-US")+" pts"
      +(cost.complete?"":", no price for "+[...new Set(cost.missing)].join(", "))+(m.missed.length?" (part of the list)":"");
    const limitBox=q("pl"+side);if(limitBox&&checks)limitBox.placeholder=checks.limit+(checks.limitSource==="assumed"?" (assumed)":" (from the list)");
    // "not attached" is advice, not a fault: it is listed apart and never counts as something to fix
    const advice=[...new Set(Object.values(m.issues||{}).flat().filter(t=>/^not attached/.test(t)))];
    const warnings=[...new Set([...(checks?.issues||[]),...Object.values(m.issues||{}).flat().filter(t=>!/^not attached/.test(t)&&!(checks?.issues||[]).some(i=>i.includes(t)))])];
    for(const e of m.found)if(e.choose)warnings.push(e.unit.name+" · which one? "+e.choose.join(" or "));
    if(m.missed.length)warnings.push("Unmatched entries · "+m.missed.join(", "));
    if(m.loose?.length)warnings.push("Read by one word only · "+m.loose.map(x=>x.line+" as "+x.unit).join(", "));
    if(build&&tally!=null&&build.points!==tally)warnings.push("Compare the matched total with "+build.points+" supplied points.");
    const wanted=build?.dets||m.dets||[];
    const actual=s["d"+side].split(" + ").map(norm);
    if(!m.importKept&&wanted.length&&(actual.length!==wanted.length||wanted.some(d=>!actual.includes(norm(detAlias(d))))))warnings.push("Selector differs from list · "+wanted.join(" + ")+". Check the active rules.");
    const date=IDX[GAME].points_update?.date||IDX[GAME].last_update||"unknown";
    const source=rows.filter(x=>x.supplied).length;
    const html=`<b>${safe(type)}</b>${n?` · ${ptLabel} · ${n} groups · ${m.found.length-n} attached
      <div class="src">${safe(upgrades.join(" · ")||"No upgrades read")} · ${source===rows.length?"Supplied costs":source?"Mixed costs":"Estimated costs"} · Catalog ${safe(String(date).slice(0,10))}</div>`:""}
      ${warnings.length?`<div class="miss">${safe(warnings.join(" · "))}</div>`:""}
      ${advice.length?`<div class="src">Optional · ${safe(advice.join(" · "))}</div>`:""}
      ${review.length?`<details><summary>Review ${review.length} supplied price${review.length===1?"":"s"}</summary>
        <ul class="plan">${review.map(x=>`<li>${safe(x.e.key||x.e.unit.name)} · supplied ${x.amount}, catalog ${x.priced??"unresolved"}${x.e.enh&&x.base?" (base "+x.base+")":""}</li>`).join("")}</ul>
        <p class="src">The export takes precedence. Compare sizes, upgrades, equipment and repeat costs before deciding which price applies.</p></details>`:""}`;
    const target=q("pip-roster-"+side);
    const waiting=typeof listPending==="function"&&listPending(side); // the text has changed since: the total stays marked as updating
    if(!waiting&&target.innerHTML!==html&&target.dataset.last!==html){target.innerHTML=html;target.dataset.last=html;}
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
      <button type="button" class="lnk" data-load="${side}">Load</button>${undo.has(keyFor(side))?`<button class="lnk" type="button" data-undo="${side}">Undo</button>`:""}`;
    }
    root.WHCompact?.set?.(side,{n,type,ptLabel,warnings,faction:f,key:GAME+":"+f+"|"+text.length});
    return {n,type,ptLabel,warnings,review};
  }
  // load one comparison build by id; Undo on the army card brings the earlier list back
  const loadPreset=(side,id)=>loadBuild(side,false,id);
  async function loadBuild(side,revert,id){
    const key=keyFor(side),s=state(),item=revert?undo.get(key):root.WHBuilds.find(b=>b.id===(id||q("pip-load-"+side).querySelector("select").value));
    if(!item||item.faction!==s["f"+side]||GAME!=="40k"||s.benchmark)return;
    if(!revert)undo.set(key,{text:s["l"+side],attach:ATTACH[side],dets:s["d"+side].split(" + "),res:s["r"+side],limit:s["pl"+side],faction:item.faction});
    else undo.delete(key);
    clearTimeout(mt);clearMatchAdvice();
    ATTACH[side]=item.attach||{};
    q("l"+side).value=item.text;q("r"+side).value=item.res||"";q("pl"+side).value=item.limit||"";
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
      army:root.WHRecord?.armyFor?.(GAME,s["f"+k],s["l"+k],{detachments:s["d"+k],active:using.get(keyFor(k))})||null,
      armyUse:side=>({detachments:s["d"+side],active:using.get(keyFor(side))}),
      deps:GAME==="40k"?{loadout:urLoadout}:{}};
  }

  function trigger(u){
    const ability=u.abilities.find(a=>a?.text&&/(phase|end of|start of|once per|while this|when |after |before |instead of)/i.test(a.text))||u.abilities.find(a=>a?.text);
    if(ability)return `<details><summary>${safe(ability.source)} · ${safe(ability.name||"Rule")}</summary><p>${safe(ability.text)}</p></details>`;
    return `<span class="src">Timing unresolved · check the unit rules</span>`;
  }
  // Saved armies and their versions, above the army book: opening one never touches the other side (burndown 21).
  function armies(el,c){
    const S=root.WHRecord;
    if(!S?.armies)return;
    const box=document.createElement("div"),all=c.benchmark?[]:S.armies(c.game),act=S.active(c.game),now=c.army;
    box.className="pip-card pip-armies";
    const name=a=>a.name===a.faction?a.name:a.name+" · "+a.faction;
    const on=now&&all.find(a=>a.id===now.id),type=q("pip-roster-"+c.k)?.querySelector("b")?.textContent||"";
    box.innerHTML=`<p>${on?`Training army on screen · <b>${safe(name(on))}</b> v${now.v}`:`On screen for your side · <b>${safe(c.ownName||"no army")}</b>${c.own.length?` · ${type==="Example"?"the page’s sample, not saved":"not saved as your army"}`:" · no list"}`}
      <br><span class="src">Opponent on screen · ${safe(c.enemy.length?c.enemyName+" (Army "+c.opp.toUpperCase()+")":"none")}</span></p>
      ${all.length?`<div class="tools"><label>My saved armies<select data-army-pick>${all.flatMap(a=>a.versions.slice().reverse().map(v=>opt(a.id+"|"+v.v,name(a)+" · v"+v.v+(v.detachments?" · "+v.detachments:""),on?now.id+"|"+now.v:act?act.id+"|"+act.current:""))).join("")}</select></label>
      <button type="button" class="go sm" data-army-open>Open its lessons</button></div>`:`<p class="src">No army saved for this game yet.</p>`}
      ${!on&&c.own.length&&!c.benchmark?`<button type="button" class="lnk" data-army-save>Save the list on screen as my army</button>`:""}`;
    el.append(box);
    box.querySelector("[data-army-open]")?.addEventListener("click",async()=>{
      const [id,v]=box.querySelector("[data-army-pick]").value.split("|"),a=all.find(x=>x.id===id),row=a?.versions.find(x=>x.v===+v);
      if(!row)return;
      S.setActive(c.game,id,row.v);await loadArmy(c.k,{...a,versions:[row]});
      q("pip-title").focus({preventScroll:true});
    });
    box.querySelector("[data-army-save]")?.addEventListener("click",()=>{
      const s=c.setup,a=S.saveArmy({game:c.game,faction:s["f"+c.k],detachments:s["d"+c.k],text:s["l"+c.k]});
      if(a)useArmy(c.k,a.id,a.versions.at(-1).v);
    });
    const shared=document.createElement("div");
    shared.className="pip-card pip-saved";shared.dataset.k=c.k;el.append(shared);
    savedLists();
  }
  // The page's shared saved lists, by name, on My armies: until 2026-12-29 only Lists and analysis offered them.
  // Loading one fills your side of setup and nothing else; it is not saved as an army until you press that button.
  function savedLists(){
    const box=document.querySelector("#pip-session .pip-saved");if(!box)return;
    const s=state(),k=box.dataset.k,mine=s.benchmark||typeof LISTS==="undefined"?[]:LISTS.filter(l=>(l.game||"40k")===GAME);
    box.hidden=!mine.length;
    const shown=l=>l.faction===s["f"+k]&&String(l.text||"").trim()===s["l"+k].trim();
    box.innerHTML=mine.length?`<h3>Saved lists</h3><p class="src">Load one as your army (Army ${k.toUpperCase()}). The opponent stays as it is.</p>
      <ul>${mine.map(l=>`<li><span><b>${safe(l.name||l.faction)}</b><span class="src">${safe(l.faction)}${l.detachments?" · "+safe(l.detachments):""}</span></span>
        ${shown(l)?'<span class="pip-on">On screen</span>':`<button type="button" class="go sm" data-list-load="${safe(l.id)}" aria-label="Load ${safe(l.name||l.faction)}">Load</button>`}</li>`).join("")}</ul>
      <p class="src" role="status" data-list-status></p>`:"";
    box.querySelectorAll("[data-list-load]").forEach(b=>b.addEventListener("click",async()=>{
      const name=mine.find(l=>l.id===b.dataset.listLoad)?.name||"the list";
      box.querySelectorAll("button").forEach(x=>x.disabled=true);
      try{await loadSavedList(k,b.dataset.listLoad);q("pip-title").focus({preventScroll:true});}
      catch(e){savedLists();const st=document.querySelector("#pip-session [data-list-status]");if(st)st.textContent="Couldn't load "+name+" ("+(e?.message||"unknown error")+").";}
    }));
  }
  // Prepare opens on the two armies on the table; practice opponents and saved plans come after (burndown 22).
  function pairing(el,c){
    if(c.benchmark)return;
    if(!c.enemy.length||!c.own.length){
      el.innerHTML=`<p class="pip-note">${c.own.length?"No opponent on the table yet.":"No list for your side yet."} Pick a practice opponent below, or <button type="button" class="lnk" data-pip="close">add a list in setup</button>.</p>`;return;}
    const threat=rankedThreat(c.enemy),anchor=best(c.own.filter(available),u=>u.oc||0),name=c.game==="aos"?aosPlan(c.setup.lay):primaryFor(c.setup["m"+c.k],c.setup["m"+c.opp]);
    el.innerHTML=`<div class="pip-card pip-pair"><h3>${safe(c.ownName)} into ${safe(c.enemyName)}</h3>
      <p>${name?`<b>${safe(name)}</b> · `:""}${threat?`on-board threat ${safe(threat.name)}`:"threat unresolved"}${anchor?` · your marker holder ${safe(anchor.name)}`:""}${c.setup.ft?` · Army ${safe(c.setup.ft)} goes first`:""}</p>
      ${threatTiming(c.enemy,c.game)}
      <div class="tools"><button type="button" class="go" data-pip="prepare">Open the opening plan</button><button type="button" class="lnk" data-pip="swap">Play the other side</button><button type="button" class="lnk" data-pip="build">Improve my list</button></div>
      ${root.WHTabletop?`<p class="tools">${root.WHTabletop.link(root.WHRecord,c.game)}</p>`:""}</div>
      <h3 class="pip-other">Practice opponents and saved plans</h3>`;
  }
  // The opening screen's one next step (burndown 19)
  function nextStep(s,a,b){
    const N=root.WHNextStep,el=q("pip-next"),S=root.WHRecord;
    if(!N||!el)return;
    el.hidden=!!s.benchmark||!!mode;
    if(el.hidden)return;
    const act=S?.active?.(GAME),k=q("pip-side").value.toLowerCase(),other=k==="a"?"b":"a",R={a,b};
    let rows=[];try{rows=reviewRows();}catch(_){}
    const pick=N.choose({sample:["a","b"].every(x=>!s["l"+x].trim()||R[x].type==="Example")&&R[k].type==="Example",
      issues:rows.reduce((t,r)=>t+root.WHRosterReview.count(r),0),own:R[k].n?s["f"+k]:"",enemy:R[other].n?s["f"+other]:"",
      army:act?{name:act.name,v:act.current}:null,drill:N.drill.get(store(),GAME),
      games:S?.games?.(GAME)||[],followUps:(S?.assignments?.(GAME)||[]).filter(x=>!x.done),today:S?.today?.()||""});
    const html=N.html(pick);
    if(el.dataset.last!==html){el.innerHTML=html;el.dataset.last=html;}
    el.dataset.id=pick.open?.id||"";
  }
  const store=()=>{try{return root.localStorage;}catch(_){return null;}};
  let requestedGame=null;
  async function takeStep(key){
    const side=q("pip-side").value.toLowerCase();
    if(key==="paste"||key==="opponent"){const k=key==="paste"?side:side==="a"?"b":"a";root.WHCompact?.open?.(k);const box=q("l"+k);box.scrollIntoView?.({block:"center"});box.focus({preventScroll:true});box.select?.();}
    else if(key==="ask"){q("go").scrollIntoView?.({block:"center"});q("go").focus({preventScroll:true});}
    else if(key==="issues"){const r=q("roster-review"),d=r.querySelector("details");if(d)d.open=true;r.scrollIntoView?.({block:"start"});(r.querySelector("button")||r).focus?.({preventScroll:true});}
    else if(key==="drill"){const x=root.WHNextStep.drill.get(store(),GAME);if(x&&["A","B"].includes(x.side))q("pip-side").value=x.side;start(q("pip-next").dataset.id);}
    else if(key==="game"||key==="follow"){
      const id=q("pip-next").dataset.id,S=root.WHRecord;
      const fresh=async message=>{
        await open("today");
        q("pip-session").insertAdjacentHTML("afterbegin",'<p class="note" role="status">'+safe(message)+' Choose a new exercise below.</p>');
      };
      if(key==="game"){
        if(!S.games(GAME).some(g=>g.id===id&&!g.result))return fresh("That unfinished game is no longer available.");
        requestedGame=id;rendered="";await open("review");
        const h=q("pip-session").querySelector("[data-review-game] h3");
        h?.focus({preventScroll:true});h?.scrollIntoView?.({block:"start"});return;
      }
      const task=S.assignments(GAME).find(a=>a.id===id&&!a.done);
      const g=task&&S.games(GAME).find(x=>x.id===task.gameId);
      if(!g)return fresh("That follow-up is no longer open.");
      if(g.army){
        const a=S.armies(GAME).find(a=>a.id===g.army.id), v=a?.versions.find(v=>v.v===g.army.v);
        if(!v)return fresh("The saved army version for that game is unavailable.");
        await loadArmy(side,{...a,current:v.v,versions:[v]});
      }
      const c=context(state()), exercises=root.WHPractice.cases(c).filter(x=>x.skill.toLowerCase()===task.skill.toLowerCase()&&!x.focus);
      const seen=new Set(S.attempts(GAME).map(a=>a.id));
      const choice=exercises.find(x=>!seen.has(x.id))||exercises[0];
      if(!choice || g.army && (c.army?.id!==g.army.id || c.army.v!==g.army.v))return fresh("No matching drill for the saved setup.");
      start(choice.id);
    }
    else open(key==="sample"||key==="matchup"?"prepare":"today");
  }
  function learn(el,c){
    armies(el,c);
    if(!c.own.length){el.insertAdjacentHTML("beforeend",'<p class="note">Add a matched list for this side in setup, or open a saved army.</p>');return;}
    el=el.appendChild(document.createElement("div"));
    const aos=c.game==="aos",units=c.own;
    const planKey=keyFor(c.k),sig=JSON.stringify([c.ownName,c.setup["l"+c.k],units.map(u=>u.name),c.benchmark]);
    if(plans.get(planKey)?.sig!==sig)plans.set(planKey,{sig,...arrange(units,aos)});
    const plan=plans.get(planKey),lead=best(units,u=>u.outputShare||0);
    const strength=c.profile?.rangedShare;
    el.innerHTML=`<p class="pip-note">${safe(c.ownName)} · ${units.length} independent groups. ${strength==null?"":`Shooting supplies ${Math.round(strength*100)}% of measured output across the reference targets. `}${lead?.outputShare>0?`${safe(lead.name)} supplies ${Math.round(lead.outputShare*100)}% of total output. Plan for losing it.`:""}</p>
    <details id="pip-book-box" open><summary>Army book · themes, lessons and my notes</summary><div id="pip-book"></div></details>
    <h3>Staff the next scoring check</h3>
    <p class="note">These are suggested jobs. Move a job, assign a different group or mark a loss to see who can take over. Only units free from other assignments count as backups. Check positioning, timing and actual eligibility at the table.</p>
    <div class="pip-grid" id="pip-jobs"></div>
    <div class="pip-note" role="status" id="pip-assessment"></div>
    <div data-contingency></div>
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
      const testing=issues.some(r=>r.status==="Unavailable");
      const backups=issues.map(r=>r.backup?.id).filter(Boolean);
      const repeated=units.filter(u=>backups.filter(id=>id===u.id).length>1);
      const free=units.filter(u=>available(u)&&!taken.has(u.id)&&!plan.out.has(u.id));
      issues.forEach((r,i)=>{
        const row=container.querySelector(`[data-status="${i}"]`);
        row.classList.toggle("miss",r.problem);
        row.textContent=r.status+(testing?(r.status==="Unavailable"?(r.backup?" · Replacement · "+r.backup.name:" · Exposed job"):""):
          (r.backup?" · Backup candidate · "+r.backup.name:" · No free backup identified"));
      });
      contingency(el.querySelector("[data-contingency]"),c,plan,issues);
      q("pip-assessment").textContent=`${count?count+" assignments to check":"All five jobs assigned"} · ${free.length-(testing?backups.length:0)} free groups. ${testing?"Each replacement covers one job.":repeated.length?"Shared backups need a second plan for simultaneous losses · "+repeated.map(r=>r.name).join(", "):"Remove a key group to see where you need cover."}`;
      units.forEach((u,i)=>{
        const replacement=free.find(x=>x.id!==u.id&&(!testing||!backups.includes(x.id))&&job(x)===job(u));
        const assigned=jobs.filter((_,j)=>plan.slots[j].id===u.id).map(j=>j.name);
        el.querySelector(`[data-substitute="${i}"]`).textContent=assigned.length?"Assigned · "+assigned.join(", "):
          replacement?"Similar free group · "+replacement.name:"No other free group with this suggested job";
      });
    }
    el.onchange=e=>{
      const t=e.target,d=t.dataset;
      if(d.duty==null&&d.place==null&&d.out==null)return;
      if(d.duty!=null)plan.slots[d.duty].id=t.value;
      if(d.place!=null)plan.slots[d.place].place=t.value;
      if(d.out!=null)plan.out[t.checked?"add":"delete"](units[d.out].id);
      update();
    };
    q("pip-reset").onclick=()=>{
      Object.assign(plan,arrange(units,aos));
      plan.slots.forEach((s,i)=>{
        el.querySelector(`[data-duty="${i}"]`).value=s.id;
        el.querySelector(`[data-place="${i}"]`).value=s.place;
      });
      el.querySelectorAll("[data-out]").forEach(t=>t.checked=false);
      update();
    };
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
  const rankedThreat=units=>best(units.filter(available),u=>(u.outputShare||0)*100+(fast(u)?8:0));
  function threatTiming(units,game){
    const aos=game==="aos";
    const deny=best(units.filter(u=>available(u)&&u.oc>0),u=>u.oc);
    const hit=best(units.filter(u=>available(u)&&u.outputShare>0),u=>u.outputShare);
    const pct=u=>u.outputShare>0?` · ${Math.round(100*u.outputShare)}% of reference damage`:"";
    const later=units.filter(u=>["reserves","embarked"].includes(u.deploy)).sort((a,b)=>(b.outputShare||0)-(a.outputShare||0));
    return `<div data-threat-timing><p><b>Next score</b> · ${deny?`${safe(deny.name)} could deny it with ${deny.oc} ${aos?"Control":"OC"}${pct(deny)}. Measure its route and compare control at the scoring check.`:"No on-board mobile group has known positive control."}</p>
      <p><b>Damage on board</b> · ${hit?safe(hit.name)+pct(hit):"No measured mobile threat yet."}</p>
      ${later.map(u=>`<p><b>${u.deploy==="reserves"?"In reserve":"Embarked"}</b> · ${safe(u.name)}${pct(u)}. ${u.deploy==="embarked"?"Needs a legal disembarkation and space to deploy.":aos?"Check the warscroll’s set-up ability and its arrival window.":`Ordinary initial reserves need a legal landing zone in rounds 2–3. Check ${u.deepStrike?"Deep Strike spacing":"edge access"}, enemy screens and any timing exceptions.`}</p>`).join("")}</div>`;
  }
  /* The plan in five lines, from what the page measured: damage against its reference targets, printed control and Move.
   * A line without a group to name is left out. Unit choice is a suggestion; reach and legality are checked at the table. */
  function brief(c){
    const oc=c.game==="aos"?"Control":"OC",on=c.own.filter(available),them=c.enemy.filter(available);
    const hits=us=>best(us.filter(u=>u.outputShare>0),u=>u.outputShare),holds=us=>best(us.filter(u=>u.oc>0),u=>u.oc);
    const share=u=>Math.round(100*u.outputShare)+"%",out=[];
    const kill=hits(them),guard=hits(on),others=on.filter(u=>u!==guard),score=holds(others)||holds(on),deny=holds(them);
    const quick=best(them.filter(u=>u!==deny&&fast(u)&&(u.oc>0||u.outputShare>0)),u=>u.move||0);
    const screen=best(others.filter(u=>u!==score&&has(u,"screen")),u=>-(u.points??999));
    if(kill)out.push(["Deal with first",`${kill.name}. It does the most damage of their groups on the board (${share(kill)} of what their army does). Kill it, or block it if you can't.`]);
    if(guard)out.push(["Protect",`${guard.name}. It is your hardest hitter (${share(guard)} of your damage), so don't trade it early.`]);
    if(score)out.push(["Score with",`${score.name}. It brings ${score.oc} ${oc}${score===guard?", and it is also your hardest hitter":""}.`]);
    const later=best(c.enemy.filter(u=>["reserves","embarked"].includes(u.deploy)&&u.outputShare>(kill?.outputShare||0)),u=>u.outputShare);
    if(deny||quick||later)out.push(["Their best play",[deny?`Contest your marker with ${deny.name} (${deny.oc} ${oc}).`:"",quick?`Send ${quick.name} round the side${quick.move?` (Move ${quick.move}″)`:""}.`:"",later?`${later.deploy==="reserves"?"Bring in":"Unload"} ${later.name} (${share(later)} of their damage)${later.deploy==="reserves"?" from reserve":""}.`:""].filter(Boolean).join(" ")]);
    const target=kill||deny||quick;
    if(target&&guard)out.push(["Your answer",`${screen?`Screen with ${screen.name}. `:""}Hold ${guard.name} back, then hit ${target.name} when it commits.`]);
    return out;
  }
  function prepare(el,c){
    const {own,enemy,setup:s}=c,aos=c.game==="aos";
    if(!enemy.length){el.innerHTML='<p class="note">Choose and match an opponent in setup. You can still learn your own army or practise decisions.</p>';return;}
    const threat=rankedThreat(enemy),answer=rankedThreat(own);
    if(!threat||!answer){el.innerHTML=threatTiming(enemy,c.game)+"<p>A mobile group on the board for each side is needed to propose an opening.</p>";return;}
    const anchor=best(own.filter(available),u=>u.oc||0),sweep=best(enemy.filter(available),u=>u.move||0);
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
      <dl class="pip-brief" data-brief>${brief(c).map(([k,v])=>`<div><dt>${k}</dt><dd>${safe(v)}</dd></div>`).join("")}</dl>
      <p class="src">Picked from both lists by measured damage, ${aos?"Control":"OC"} and Move. A starting point: check reach, reserves and special rules at the table.</p>
      <details><summary>Numbers and arrivals behind these lines</summary>${threatTiming(enemy,c.game)}</details>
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
      target.innerHTML=bits+'<p class="src">Historical labels may be shortened. Compare complete builds in Lists and analysis before drawing conclusions.</p>';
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
    landed="#today";location.hash="#today";
  }
  function route(view){
    if(!ready)return;
    if(requestedTable){
      const game=requestedTable;
      requestedTable=null;
      if(view==="predict"&&GAME===game&&!state().benchmark){
        mode="today";rendered="";refresh();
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
      mode="practice";rendered="";
      refresh();
      requestedTest=null;
      q("pip-title").focus({preventScroll:true});
      q("pip-start").scrollIntoView?.({block:"start"});
      return;
    }
    if(view==="tactics")refresh();
    if(view==="predict"&&mode!==modeAt(location.hash)){mode=modeAt(location.hash);rendered="";refresh();}
  }
  function showSession(s,key){
    q("pip-setup").hidden=!!mode;
    q("pip-stage").hidden=!mode;
    if(!mode){rendered="";return;}
    if(rendered===key+mode)return;
    const c=context(s),el=q("pip-session");
    el.onchange=null;el.replaceChildren();
    q("pip-title").textContent=modes[mode]+" · "+c.ownName;
    if(!c.own.length&&mode!=="practice"&&mode!=="today"&&mode!=="plans"&&mode!=="learn"&&mode!=="review")el.innerHTML='<p class="note">Add a matched list for this side in setup to begin.</p>';
    else if(mode==="learn")learn(el,c);
    else if(mode==="prepare")prepare(el,c);
    else if(mode==="today")root.WHToday?.render(el,c,{start,loadArmy,open,useArmy,now:()=>context(state())});
    else if(mode==="review"){root.WHToday?.renderReview(el,c,{start,gameId:requestedGame});requestedGame=null;}
    else if(mode==="plans"){
      const pair=document.createElement("div"),library=document.createElement("div");
      pair.id="pip-pair";el.append(pair,library);
      pairing(pair,c);root.WHPrep?.render(library,c,{start,loadArmy,open});
    }
    else {root.WHPractice.render(el,c,requestedTest);requestedTest=null;}
    rendered=key+mode;
  }
  function refresh(){
    if(!ready||!IDX||!D||!RS.a&&!RS.b)return;
    const s=state(),side=q("pip-side"),k=side.value.toLowerCase();
    const key=JSON.stringify([GAME,s,ATTACH,side.value,!!deck(),MATCH.a.found.length,MATCH.b.found.length]);
    if(lastSetup&&lastSetup!==GAME){mode=modeAt(location.hash);rendered="";}
    lastSetup=GAME;
    side.options[0].textContent="A · "+s.fa;side.options[1].textContent="B · "+s.fb;
    const a=roster("a",s),b=roster("b",s),ours=k==="a"?a:b;
    const primary=GAME==="aos"?aosPlan(s.lay):primaryFor(s["m"+k],s["m"+(k==="a"?"b":"a")]);
    q("pip-context").textContent=[ours.type,ours.ptLabel,primary||"Scoring unresolved",
      s.benchmark?"Rules-only benchmark":"",ours.review.length?"Check supplied costs":"",ours.warnings.length?"Review list checks":""].filter(Boolean).join(" · ");
    q("pip-start").hidden=false;
    rulesCards(s);
    nextStep(s,a,b);
    root.WHFieldContext?.renderDetachment(s,key);
    showSession(s,key);
    if(location.hash==="#tactics"&&deliveryKey!==key){
      root.WHDelivery?.render(q("pip-delivery"),context(s));deliveryKey=key;
    }
  }
  // Today hands over one exercise by id, or loads the saved army into a side.
  function start(id){requestedTest="id:"+id;mode="practice";rendered="";refresh();address();q("pip-title").focus({preventScroll:true});q("pip-start").scrollIntoView?.({block:"start"});}
  async function loadArmy(side,army){
    const v=army?.versions?.find(x=>x.v===army.current)||army?.versions?.at(-1);
    if(!v||state().benchmark)return;
    if(army.game!==GAME)await setGame(army.game);
    clearTimeout(mt);clearMatchAdvice();
    q("f"+side).value=army.faction;
    await fillDets(q("d"+side),army.faction,v.detachments||"");
    ATTACH[side]={};q("l"+side).value=v.text;q("r"+side).value="";q("pl"+side).value="";
    if(army.id){train(army.id,v.v);using.set(keyFor(side),{id:army.id,v:v.v});}else using.delete(keyFor(side));
    saved(side,{text:v.text,faction:army.faction,name:army.name+(v.v?" v"+v.v:"")});
    rendered="";await refreshMatches();render();refresh();
  }
  // What setup holds for the table view: my list and the opponent, or null for a side still on the page's sample.
  function onScreen(){
    const s=state(),k=q("pip-side").value.toLowerCase(),opp=k==="a"?"b":"a",e=EXAMPLES[GAME];
    const own=x=>s["l"+x].trim()&&!(e["f"+x]===s["f"+x]&&e["l"+x].trim()===s["l"+x].trim());
    return {mine:own(k)?{game:GAME,faction:s["f"+k],detachments:s["d"+k],text:s["l"+k],mission:s["m"+k]}:null,opponent:own(opp)?s["f"+opp]:""};
  }
  async function open(action){
    if(action==="swap"){
      q("pip-side").value=q("pip-side").value==="A"?"B":"A";
      action="plans";
    }
    if(action==="flip"){
      q("pip-side").value=q("pip-side").value==="A"?"B":"A";
      action="prepare";
    }
    if(["a","b"].some(k=>LASTLIST[k]!==q("l"+k).value)){
      clearTimeout(mt);await refreshMatches();render();
    }
    mode=modes[action]?action:"";
    refresh();address();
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
      landed="#practice";location.hash="#practice";
    });
    q("pip-side").addEventListener("change",refresh);
    q("v-predict").addEventListener("click",e=>{
      const b=e.target.closest("button,a");if(!b)return;
      if(b.dataset.next)takeStep(b.dataset.next);
      if(b.dataset.pip)open(b.dataset.pip);
      if(b.dataset.load||b.dataset.undo)loadBuild(b.dataset.load||b.dataset.undo,!!b.dataset.undo);
      if(b.dataset.pipTool)tpSub(b.dataset.pipTool);
    });
  }
  const api={init,saved,savedLists,useArmy,route,refresh,arrange,assess,lossPlan,threatTiming,groupUnits,job,brief,context,open,openTable,arrived,loadPreset,loadArmy,onScreen};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHLearning=api;
})(typeof globalThis!=="undefined"?globalThis:this);
