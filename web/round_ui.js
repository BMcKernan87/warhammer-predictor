/* Run and inspect a local replay. No outcome is added to the pregame
 * evidence, the ledger or the prompts used for a blind comparison. */
(function(root){
  "use strict";
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const army=(side,k)=>k==="own"?side:side==="A"?"B":"A";
  const label=k=>k==="own"?"You":k==="enemy"?"Opponent":k==="neutral"?"Neither":"Open";
  const option=(key,title,v)=>`<option value="${esc(key)}"${key===v?" selected":""}>${esc(title)}</option>`;
  const combo=(key,title,items,v)=>`<label>${title}<select data-round="${key}">${items.map(([k,t])=>option(k,t,v)).join("")}</select></label>`;
  const button=(k,t,primary=false)=>`<button type="button" class="${primary?"go sm":"lnk"}" data-round="${k}">${esc(t)}</button>`;
  const list=items=>`<ul class="plan">${items.map(n=>`<li>${esc(n)}</li>`).join("")}</ul>`;
  const fmt=n=>n>0?"+"+n:String(n);
  const score=(f,k)=>String(f.vp[k])+(f.open[k]?"*":"");
  function obstacles(text){
    const rows=text.split(/\n/).map(s=>s.trim()).filter(Boolean);
    return rows.map((s,i)=>{
      const values=s.split(/[,\s]+/);
      if(values.length!==4||values.some(x=>!/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(x)))
        throw Error("Use four positive measurements per rectangle. Check row "+(i+1)+".");
      const [x,y,w,h]=values.map(Number);
      return {x,y,w,h};
    });
  }
  function controls(o,choices){
    const found=choices.find(n=>(o.game==="aos"?o.ownMission:o.setup?.lay)?.toLowerCase().includes(n.toLowerCase()));
    return `<details class="pip-field pip-rounds" data-round-panel>
      <summary>${o.after?"Compare five rounds with both builds":"Play five rounds on the map"}</summary>
      <p>${o.after?"Both builds face the same deployment and opponent. Switch maps to inspect where their plans diverge.":"Deploy both armies, then step through one turn at a time or play all five rounds. Select a group on the map to follow its decisions."}</p>
      <p class="src">Local practice · one token per group. The plans are automatic. The same seed repeats the dice for the same group, turn and action. Scores cover supported mission points only.</p>
      <div class="pip-grid">${combo("layout",o.game==="aos"?"Battleplan":"Deployment",choices.map(n=>[n,n]),found||choices[0])}
        ${combo("first",o.game==="aos"?"First in round 1":"First each round",[["own","You"],["enemy","Opponent"]],o.first==="enemy"?"enemy":"own")}
        <label>Dice seed<input type="number" value="41" min="0" max="999999999" step="1" data-round="seed"></label>
      </div>
      <p class="src">${!found?"Using an example map. ":""}${o.first==="unknown"?"You go first by default in this exercise. ":""}${o.game==="40k"?esc(o.ownMission||"Your mission open")+" vs "+esc(o.enemyMission||"Opponent mission open"):"The selected battleplan applies to both armies."}</p>
      ${o.game==="aos"?`<details><summary>Priority in rounds 2–5</summary>
        <p class="src">Set who takes the first turn in each later round to test a priority result. When the side that went second goes first next round, it takes two turns in a row. This replay does not roll priority for you.</p>
        <div class="pip-grid">${[2,3,4,5].map(r=>combo("p"+r,"Round "+r,[["","Same as round 1"],["own","You first"],["enemy","Opponent first"]],"")).join("")}</div>
      </details>`:""}
      <details><summary>Terrain and rules</summary>
        <p class="src">Sample solid walls block movement and sight. Enter one rectangle per line in inches from the map’s upper left, in the order x, y, width, height. Clear the box for an open board. Changing the map restores its example walls.</p>
        <label>Rectangles<textarea rows="5" data-round="terrain" spellcheck="false"></textarea></label>
        ${button("preset","Restore example walls")}
        <label class="pip-out"><input type="checkbox" checked data-round="effects">Use supported passive effects from the loaded rules</label>
        ${o.game==="40k"?'<label class="pip-out"><input type="checkbox" data-round="ingress">Try ordinary edge arrivals for declared reserves in rounds 2–3</label>':""}
        ${o.game==="aos"?'<label class="pip-out"><input type="checkbox" data-round="spells">Cast spells, chant prayers and summon manifestations from the warscrolls and the lores named in each list</label>':""}
        ${o.game==="aos"?'<label class="pip-out"><input type="checkbox" data-round="ingress">Bring declared reserves on with their warscroll’s set-up ability</label>'+combo("reserveRound","Earliest arrival round",[["1","Round 1"],["2","Round 2"],["3","Round 3"]],"2")+'<p class="src">Read from the unit’s warscroll or the army’s battle traits: edge, anywhere or enemy-territory set-ups more than the stated distance from enemy units. Set-ups beside faction terrain or another unit are listed as off the board. Units still in reserve at the start of round 4 are destroyed (core rule 24.1).</p>':""}
      </details>
      ${root.WHRoundOptions.controls(o)}
      <div class="coach-bar">${button("run",o.after?"Run both builds":"Play five rounds",true)}${button("deploy","Deploy only")}${button("roll","New dice")}
        ${o.game==="40k"&&!o.after?'<button type="button" hidden class="lnk" data-round="delivery">Compare rapid round 1 with tactical round 2</button>':""}</div>
      <details data-round="study" hidden><summary>Does it still work going second?</summary>
        <p class="src">Try the current seed and the next two with each side going first. The board and opponent stay the same. Select any pair to replay it.</p>
        <label>Decision to test<select data-round="plan"></select></label>
        <div class="coach-bar">${o.after?"":button("once","Compare once")}${button("batch","Test six pairs",true)}</div>
      </details>
      <div role="status" class="src" data-round="status"></div>
      <button type="button" class="lnk" data-round="cancel" hidden>Stop comparison</button>
      <div data-round="studyOutput"></div>
      <div data-round="viewer" hidden>
        <div class="coach-bar">${button("back","Previous") }${button("next","Next turn",true)}${button("replay","Replay")}
          <span data-round="current" aria-live="polite"></span></div>
        <label class="pip-out"><input type="checkbox" data-round="planFirst">Plan my selected group's move before each of my turns</label>
        <div data-round="planAsk" class="pip-plan-ask" hidden></div>
        <div data-round="rail" class="pip-rail"></div>
        <div data-round="totals"></div>
        <div data-round="view"></div>
        <div data-round="stage"></div>
        ${o.after?"":`<details data-round="try"><summary>Test a different order with the same dice</summary>
          <p>Choose one group and one round. Compare its automatic plan with a different move. An engaged or destroyed group may be unable to follow the order.</p>
          <div class="pip-grid"><label>Your group<select data-round="unit"></select></label>
          ${combo("round","Give the order in round",[1,2,3,4,5].map(i=>[i,i]),1)}
          <label>Order<select data-round="goal"></select></label></div>
          ${button("rerun","Compare orders",true)}${button("batchOrder","Test this order across six pairs")}${button("clear","Clear order")}</details>`}
      </div>
      <details><summary>What the exercise assumes</summary>
        <p>Groups deploy to cover home and approach objectives. They follow the shortest available path around the rectangles with a ¼″ margin. Opposing groups can stop a move. A group counts all surviving control within 3″ of a marker. Friendly models may overlap in this simplified view.</p>
        <p>Groups choose visible targets and attempt nearby charges. Successful 40K chargers fight first. The active side starts the fight and the sides alternate, using each surviving group once. The replay carries wounds and casualties into later turns. Review the activation notes for effects, omissions and equipment assumptions.</p>
        ${o.game==="40k"?`<p>Both sides gain 1 core CP each turn. Battle-shock uses the original group size and the best surviving Leadership. Check Command control before moving. Reanimation follows the casualty order in reverse, including a named Reanimator beam within 3″. Confirm returned models fit and recheck leader effects if bodyguards fall.</p>
        <p>Only the selected passenger group can disembark. An emergency exit tests each model for hazards and samples the nearest position. Check placement, combat exits, Deadly Demise and other reactions separately. Declared reserves stay off board unless you enable edge arrivals.</p>`:""}
        <p>Check bases, coherency, terrain keywords, actual visibility, timing exceptions, pile-ins, special moves and additional faction rules at the table. The replay does not assign unsupported VP or estimate win rates.</p>
      </details>
    </details>`;
  }
  function totals(runs,index,names){
    const frames=runs.map(r=>r.frames[index]),left=frames[0],right=frames[1];
    const count=(f,k)=>f.markers.filter(m=>m.owner===k).length;
    const card=(f,i)=>`<div class="pip-card"><small>${esc(names[i])} · supported VP</small><div class="pip-tally"><b>You ${score(f,"own")}</b><b>Opponent ${score(f,"enemy")}</b></div>
        <span class="src">Markers held · ${count(f,"own")} to ${count(f,"enemy")}</span></div>`;
    const different=right&&right.markers.filter((m,i)=>m.owner!==left.markers[i].owner).map(m=>m.id);
    return `<div class="pip-grid">${frames.map(card).join("")}</div>
      ${right?`<p class="pip-note">${esc(names[1])} vs ${esc(names[0].toLowerCase())} · ${frames.some(f=>f.open.own||f.open.enemy)?"VP difference not shown: a partial score (*) can't be compared.":fmt(right.vp.own-left.vp.own)+" VP for you, "+fmt(right.vp.enemy-left.vp.enemy)+" for the opponent."} ${different.length?"Different control on "+esc(different.join(", "))+".":"Same marker control at this step."}</p>`:""}
      ${frames.some(f=>f.open.own||f.open.enemy)?'<p class="src">* Partial score. Check missing mission conditions under Scoring.</p>':""}`;
  }
  function eventText(e){
    const row=`<b>${esc(e.id)}</b> · ${esc(e.text)}`;
    return e.notes?.length?`<details><summary>${row}</summary>${list(e.notes)}</details>`:`<p>${row}</p>`;
  }
  // Remove only this group's control at each recorded turn end. A change
  // here says nothing about future movement or the next scoring window.
  function contribution(run,index,id){
    const critical=[];
    let damage=0,charges=0,attempts=0;
    for(const f of run.frames.slice(1,index+1)){
      const u=f.units.find(x=>x.id===id);
      for(const e of f.events.filter(e=>e.id===id)){
        if(e.kind==="charge"||e.kind==="reaction"){attempts++;charges+=Number(e.success);}
        // attacks, plus mortal damage from a command (AoS Power Through)
        if(e.damage&&(["ranged","melee"].includes(e.kind)||e.kind==="command"||e.kind==="stratagem"))damage+=e.damage;
      }
      if(!u?.pos||!u.models||!u.oc)continue;
      for(const m of f.markers){
        if(m.owner!==u.side||Math.hypot(u.pos[0]-m.pos[0],u.pos[1]-m.pos[1])>3+1e-8)continue;
        const mine=m[u.side+"OC"]-u.oc,opposing=m[u.side==="own"?"enemyOC":"ownOC"];
        if(mine<opposing||mine===opposing&&(run.board.game!=="aos"||m.previous!==u.side))
          critical.push({turn:f.turn,round:f.round,active:f.active,marker:m.id});
      }
    }
    return {critical,damage,charges,attempts};
  }
  function impact(run,index,u){
    if(!index||u.excluded)return "";
    const {critical,damage,charges,attempts}=contribution(run,index,u.id);
    const first=critical[0];
    return `<p class="src">Through this step · ${damage} damage dealt · ${charges} of ${attempts} charges made.</p>
      ${first?`<p>Without this group’s control, its side would lose a marker at ${new Set(critical.map(x=>x.turn)).size} turn end${new Set(critical.map(x=>x.turn)).size===1?"":"s"} with all other positions fixed. <button class="lnk" type="button" data-jump="${first.turn}">Inspect ${esc(first.marker)} in round ${first.round}</button></p>`:
      '<p class="src">No confirmed change of holder from removing this group’s control alone at a recorded turn end. Check its screening and damage too.</p>'}`;
  }
  function timeline(runs,index,names){
    if(!index)return "";
    const frames=runs[0].frames.slice(1,index+1);
    const row=f=>{
      const sums=runs.map(r=>r.frames[f.turn]);
      const scores=sums.map(x=>`<td>${score(x,"own")} / ${score(x,"enemy")}</td>`).join("");
      return `<tr><td><button type="button" class="lnk" data-jump="${f.turn}">${f.round} · ${label(f.active)}</button></td>${scores}</tr>`;
    };
    const review=root.WHRoundReview.html(runs,names,index);
    const exits=runs.map((r,i)=>{
      const rider=r.frames[0].events.find(e=>e.kind==="embark");
      if(!rider)return "";
      const steps=r.frames.slice(1,index+1),event=(f,kind)=>f.events.find(e=>e.id===rider.id&&kind.includes(e.kind));
      const exit=steps.find(f=>event(f,["exit","emergency"]));
      const firstFight=steps.find(f=>event(f,["melee"]));
      const held=contribution(r,index,rider.id).critical[0];
      const jump=(turn,t)=>`<button type="button" class="lnk" data-ride="${i}" data-jump="${turn}">${t} · R${r.frames[turn].round}</button>`;
      const when=exit&&event(exit,["exit","emergency"]);
      return `<div><b>${esc(names[i])} · ${esc(rider.id)}</b> ${when?jump(exit.turn,when.kind==="emergency"?"Emergency exit":when.rapid?"Rapid exit":"Tactical exit"):"No exit yet"}
        · ${firstFight?jump(firstFight.turn,"First fight"):"No melee attack yet"}
        · ${held?jump(held.turn,"Decisive control at "+esc(held.marker)):"No decisive turn-end control yet"}</div>`;
    }).join("");
    return `${exits?`<details><summary>When did the passengers matter?</summary><p class="src">Decisive control means removing just this group’s contribution would change the holder. Select a moment to inspect it.</p>${exits}</details>`:""}${review}
      <details><summary>Score by turn</summary><p class="src">Cumulative VP · you / opponent. Choose a turn to inspect its scoring windows.</p>
      <div class="scroll"><table><thead><tr><th>Turn</th>${names.slice(0,runs.length).map(n=>`<th>${esc(n)}</th>`).join("")}</tr></thead>
        <tbody>${frames.map(row).join("")}</tbody></table></div></details>`;
  }
  function lesson(f){
    if(!f.turn)return "Check the deployment. Which group protects home, and which one can reach the centre first?";
    const flips=f.markers.filter(m=>m.owner!==m.previous&&m.owner!=="unknown");
    const missed=f.events.find(e=>e.kind==="charge"&&!e.success);
    const blocked=f.events.find(e=>e.blocker);
    const lost=f.events.find(e=>e.destroyed);
    const close=f.markers.find(m=>m.ownOC>0&&m.enemyOC>0);
    const change=flips.map(m=>m.id+" · "+label(m.previous)+" → "+label(m.owner)).join(" / ");
    const critical=f.events.find(e=>e.kind==="emergency"||e.kind==="exit"||e.kind==="reaction"||e.kind==="shock"&&e.shocked===true||e.kind==="recovery"&&e.returned);
    const hint=critical&&({
      emergency:"lost its transport. Which group can cover the objective now?",
      exit:critical.rapid?"can’t charge after this exit. Can it survive the reply?":"can move and charge. Is the objective worth exposing the group?",
      reaction:"used a reaction. Did leaving its position open another scoring opportunity?",
      shock:critical?.couldProtect?"lost control of a marker. Would Insane Bravery have saved points?":"is Battle-shocked. Which other group can cover the objective?",
      recovery:"returned models. Check how many are in range before counting their control."
    })[critical.kind];
    const advice=hint?critical.id+" "+hint:close?close.id+" is contested at "+close.ownOC+" to "+close.enemyOC+" control. Could a second group swing it without leaving another marker?":
      missed?missed.id+" missed a "+missed.required+"+ charge. Who could score if that happens again?":
      blocked?blocked.blocker+" stopped "+blocked.id+". Can a different approach reach the marker before the scoring check?":
      lost?lost.target+" was destroyed. Which group takes over its job?":
      "Compare the objectives held with the points awarded. Which marker matters at the next scoring check?";
    return [change,advice].filter(Boolean).join(". ");
  }
  function stage(run,index,focus,decisions=false){
    const f=run.frames[index],u=f.units.find(x=>x.id===focus)||f.units[0],b=run.board;
    const actions=f.events.filter(e=>e.id===u.id||e.target===u.id);
    const map=root.WHRoundMap.render({...b,terrain:run.terrain,...f,focus:u.id});
    const scoreRows=f.awards.map(a=>`<div><b>${esc(label(a.side))} · ${esc(a.label)} · +${a.points} VP${a.open?"*":""}</b> <span class="src">${esc(a.mission||"Mission open")}</span>${list(a.notes)}</div>`);
    const markers=`<table><thead><tr><th>Marker</th><th>Control<br>You / them</th><th>Held by</th></tr></thead><tbody>${f.markers.map(m=>`<tr><td>${esc(m.id)} · ${esc(m.name)}</td><td>${m.ownOC??"?"} / ${m.enemyOC??"?"}</td><td>${label(m.owner)}</td></tr>`).join("")}</tbody></table>`;
    const changes=f.events.filter(e=>["embark","exit","emergency","reaction","shock","recovery","command","spell","tactic","arrival","destroyed","stratagem"].includes(e.kind)||e.command||e.stratagem);
    // M9: your commands this turn, each with a replay without it (same dice, same everything else)
    const mine=(f.spent||[]).filter(x=>x.side==="own"),seenCmd=new Set();
    // M3: your spells, prayers, summons and banishes this turn, each with a replay without it
    const ownIds=new Set(f.units.filter(x=>x.side==="own").map(x=>x.id)),seenMagic=new Set(mine.map(x=>x.command));
    const magicDone=f.events.filter(e=>e.kind==="spell"&&e.spell&&ownIds.has(e.id)&&["spell","prayer","banish"].includes(e.magic)&&!seenMagic.has(e.spell)&&seenMagic.add(e.spell));
    const magicRow=magicDone.length&&decisions?`<div class="pip-decide" data-round-magic><b>Your magic this turn</b> · ${magicDone.map(e=>`<span>${esc(e.spell)}${e.intervention?" (Magical Intervention)":""} <button type="button" class="lnk" data-round="decline" data-cmd="${esc(e.spell)}" data-turn="${f.turn}">Replay without it</button></span>`).join(" · ")}</div>`:"";
    const decide=(mine.length&&decisions?`<div class="pip-decide" data-round-decisions><b>Your command decisions this turn</b> · ${mine.map(x=>{
      if(x.declined)return `<span>${esc(x.command)} · declined</span>`;
      if(seenCmd.has(x.command))return "";seenCmd.add(x.command);
      return `<span>${esc(x.command)} (${x.cost} CP, ${esc(x.phase)}) <button type="button" class="lnk" data-round="decline" data-cmd="${esc(x.command)}" data-turn="${f.turn}">Replay without it</button></span>`;}).filter(Boolean).join(" · ")}</div>`:"")+magicRow;
    const onField=(f.manifestations||[]).length?`<p class="src"><b>Manifestations on the battlefield:</b> ${f.manifestations.map(m=>esc(m.id+" "+m.name+" ("+label(m.side)+((m.parts||[]).length>1?", "+m.parts.length+" parts":"")+", banishment "+m.banish+"+): "+m.effects)).join("; ")}</p>`:"";
    const summary=f.cp?`<div class="src">Core CP left · You ${f.cp.own} / Opponent ${f.cp.enemy}</div>${onField}${decide}
      ${changes.length?`<details><summary>Commands, spells, battle tactics, arrivals, transport and reactions · ${changes.length}</summary>${changes.map(eventText).join("")}</details>`:""}`:"";
    return `<p class="pip-note">${esc(lesson(f))}</p>${summary}${f.cp?"":onField+magicRow}
      <div class="pip-replay-grid"><div>${map}</div><div>
        ${combo("focus","Follow a group",f.units.map(x=>[x.id,x.id+" · "+x.name+(x.manifestation?" · manifestation":"")+(x.removed?" · banished":x.excluded||x.waiting?" · off board":!x.models?" · destroyed":"")]),u.id)}
        <div class="pip-follow"><h3>${esc(u.id+" · "+u.name)}</h3>
          <b>${u.excluded?esc(u.excluded):u.waiting==="embarked"?"Aboard "+esc(u.carrier):u.waiting?"In reserve":!u.models?"Destroyed":u.models+" models · "+u.wounds+" / "+u.max+" wounds · "+(u.oc??"unknown")+" control"+(u.shocked?" · Battle-shocked":u.shocked===null?" · Check Leadership":"")}</b>
          ${u.ocCut?`<p class="src"><b>Control score changed by manifestations:</b> ${u.ocCut>0?"+":"−"}${Math.abs(u.ocCut)} on its marker (never below 0).</p>`:""}
          ${u.magic?.length?`<p class="src"><b>Spell and prayer effects in force:</b> ${u.magic.map(m=>esc(m.name+": "+m.label+(m.untilSide?" (until the start of "+(m.untilSide==="own"?"your":"the opponent’s")+" next turn)":" (this turn)"))).join("; ")}</p>`:""}
          ${actions.map(eventText).join("")||"<p class='src'>No activation involving this group in this step.</p>"}
          ${impact(run,index,u)}
        </div>
        <div data-control-host></div>
        <details open><summary>Scoring · ${f.awards.reduce((s,a)=>s+a.points,0)} VP awarded</summary>
        ${scoreRows.join("")||'<p class="src">No scoring window at this step.</p>'}<div class="scroll">${markers}</div></details>
        </div></div>
        <details><summary>${f.turn?"Turn log":"Deployment decisions"} · ${f.events.length} entries</summary>${f.events.map(eventText).join("")}</details>
        ${f.checks.length?`<details class="miss"><summary>${f.checks.length} exclusions or checks</summary>${list(f.checks)}</details>`:""}`;
  }
  function mount(host,o){
    if(!host)return;
    host.replaceChildren();
    const setup=root.WHRoundSetup,engine=root.WHRoundGame,plans=root.WHRoundPlans;
    const trials=root.WHRoundTrials,summary=root.WHRoundSummary;
    const blocked=()=>o.benchmark||o.setup?.benchmark||typeof benchmarkMode==="function"&&benchmarkMode();
    if(blocked()||!engine||!setup||!root.WHRoundMap)return;
    const choices=setup.layouts(o.game,o.boardDeps);
    if(!choices.length)return;
    host.innerHTML=controls(o,choices);
    const panel=host.firstElementChild,get=k=>panel.querySelector('[data-round="'+k+'"]');
    const valid=()=>host.contains(panel)&&!blocked()&&(!o.active||o.active());
    let runs=[],names=[],index=0,selected=0,focus="",epoch=0,busy=false,timer=null,study=null;
    const out=s=>{get("status").textContent=s;};
    const stop=()=>{clearTimeout(timer);timer=null;get("replay").textContent="Replay";};
    function reset(){
      ++epoch;stop();busy=false;runs=[];index=selected=0;focus="";
      study=null;get("studyOutput").replaceChildren();get("cancel").hidden=true;
      get("viewer").hidden=true;
      if(get("planAsk")){get("planAsk").hidden=true;get("planAsk").replaceChildren();get("planAsk").dataset.mode="";}
      for(const field of ["rail","totals","stage","view"])get(field).replaceChildren();
      out("");
    }
    function preset(){
      const board=setup.board(o.game,get("layout").value,o.side,o.boardDeps);
      get("terrain").value=setup.preset(board).map(r=>[r.x,r.y,r.w,r.h].join(", ")).join("\n");
    }
    function render(){
      if(!valid()||!runs.length)return;
      const run=runs[selected],f=run.frames[index];
      get("back").disabled=index===0||busy;get("next").disabled=index===10||busy;
      get("replay").disabled=run.frames.length<2||busy;
      get("current").textContent=index?"Round "+f.round+" · "+(f.active==="own"?"Your turn":"Opponent’s turn")+(f.priority?.double?" · second turn in a row":""):"Deployment";
      get("rail").innerHTML=run.frames.map((x,i)=>
        `<button type="button" data-step="${i}" aria-pressed="${i===index}" ${busy?"disabled":""} aria-label="${i?"Round "+x.round+" army "+army(o.side,x.active):"Deployment"}">${i?x.round+army(o.side,x.active):"Start"}</button>`).join("");
      get("totals").innerHTML=totals(runs,index,names)+timeline(runs,index,names);
      get("view").innerHTML=runs.length===2?`<div class="pip-rail">${names.map((name,i)=>`<button type="button" data-build="${i}" aria-pressed="${selected===i}">${esc(name)} map</button>`).join("")}</div>`:"";
      if(!f.units.some(x=>x.id===focus))focus=(f.units.find(x=>x.pos&&/Nazdreg|Nightbringer|Blood Knights|Gore.gruntas/i.test(x.name)&&x.side==="own")||f.units.find(x=>x.pos)).id;
      get("stage").innerHTML=stage(run,index,focus,!o.after&&!study&&runs.length===1);
      root.WHRoundControl.mount(get("stage").querySelector("[data-control-host]"),run,index,focus);
      get("viewer").hidden=false;
    }
    // Plan first (WC-039): before one of your turns, ask for the selected group's
    // move, then show the automatic move beside it. The automatic plan is not a
    // model answer; "Test my plan" replays the same dice with your order.
    let pending=null;
    function askPlan(){
      const box=get("planAsk");
      if(box.dataset.mode==="show"){box.hidden=true;box.replaceChildren();box.dataset.mode="";}
      if(!get("planFirst").checked||runs.length!==1||!box.hidden)return false;
      const run=runs[0],f=run.frames[index],nextOwn=(index===run.frames.length-1?null:run.frames[index+1]);
      const u=f.units.find(x=>x.id===focus&&x.side==="own"&&x.pos);
      // Only ask when the coming turn is yours. An unplayed turn follows the run's priority.
      const t=index+1,r=Math.ceil(t/2),lead=run.priority?.[r]||run.first,other=lead==="own"?"enemy":"own";
      const ownNext=(nextOwn?nextOwn.active:(t%2?lead:other))==="own";
      if(!u||!ownNext)return false;
      const round=Math.floor(index/2)+1;
      box.innerHTML=`<p><b>Plan first · round ${round}</b> · What should ${esc(u.id+" · "+u.name)} do this turn?</p>
        <label>Your plan<select data-round="planGoal">${option("hold","Hold position")}${f.markers.map(m=>option(m.id,"Approach "+m.id+" · "+m.name)).join("")}</select></label>
        <div class="coach-bar">${button("planShow","Show the turn",true)}${button("planSkip","Skip")}</div>`;
      box.dataset.unit=u.id;box.dataset.roundNo=String(round);box.dataset.mode="ask";box.hidden=false;
      box.querySelector("select").focus({preventScroll:true});
      return true;
    }
    function readPlan(){
      const box=get("planAsk");
      if(box.hidden)return null;
      const p={id:box.dataset.unit,round:+box.dataset.roundNo,goal:get("planGoal").value};
      box.hidden=true;box.replaceChildren();
      return p;
    }
    function showPlan(p){
      const f=runs[0].frames[index],box=get("planAsk");
      const held=f.events.some(e=>e.id===p.id&&e.kind==="hold"),u=f.units.find(x=>x.id===p.id);
      const auto=!u?.pos?"destroyed":held?"hold":u.goal||"hold";
      const say=g=>g==="hold"?"hold position":g==="destroyed"?"(group destroyed)":"approach "+g;
      pending=p;box.dataset.mode="show";
      box.innerHTML=`<p><b>Round ${p.round}</b> · Your plan: ${esc(say(p.goal))}. Automatic plan: ${esc(say(auto))}.${p.goal===auto?" They agree.":" They differ. The automatic plan is a simple rule, not the best move."}</p>
        <div class="coach-bar">${p.goal!==auto&&get("try")&&auto!=="destroyed"?button("planTest","Test my plan with the same dice",true):""}${button("planSkip","Close")}</div>`;
      box.hidden=false;
    }
    function configureOrder(){
      if(!get("try"))return;
      const f=runs[0].frames[0];
      get("unit").innerHTML=f.units.filter(u=>u.pos&&u.side==="own").map(u=>option(u.id,u.id+" · "+u.name,focus)).join("");
      get("goal").innerHTML=option("hold","Hold position")+f.markers.map(m=>option(m.id,"Approach "+m.id+" · "+m.name)).join("");
      get("round").value="1";
    }
    function config(){
      const seed=get("seed").valueAsNumber;
      return {layout:get("layout").value,first:get("first").value,terrain:obstacles(get("terrain").value),
        ...root.WHRoundOptions.config(panel),seed,effects:get("effects").checked,ingress:!!get("ingress")?.checked,reserveRound:o.game==="aos"?+(get("reserveRound")?.value||2):undefined,spells:o.game==="aos"&&!!get("spells")?.checked,
        priority:o.game==="aos"?Object.fromEntries([2,3,4,5].map(r=>[r,get("p"+r)?.value||""])):undefined};
    }
    function failure(e){
      reset();out(e.message||"Check the map and roster inputs.");
    }
    function showPair(pick,keep=false){
      const pair=study.cases[pick];
      if(!pair)return;
      stop();study.pick=pick;
      runs=pair;names=study.plan.names;
      get("studyPair").value=String(pick);
      get("opening").textContent=summary.opening(study);
      study.moment=trials.moment(pair,study.key);
      get("moment").hidden=!study.moment;
      get("moment").textContent=study.moment?"Inspect "+study.moment.label:"";
      if(!keep){
        const g=study.groups[study.unit];
        index=10;selected=g.rows[0]?0:1;focus=g.rows[selected].id;
      }
      render();
      if(!keep&&study.key!=="order")configureOrder();
      out("Showing pair "+(pick+1)+" of 6 · "+(pair[0].first==="own"?"you first":"opponent first")+" · seed "+pair[0].seed+".");
    }
    function finishStudy(cases,plan,key){
      const rows=cases.map(pair=>trials.summary(pair,key));
      const groups=trials.groups(cases[0]);
      const chosen=trials.initialGroup(cases[0],plan.focus,key);
      study={cases,plan,key,rows,groups,pick:0,unit:groups.findIndex(g=>g.key===chosen.key)};
      get("studyOutput").innerHTML=summary.html(study);
      showPair(0);
    }
    async function start(full,order,key="",batch=false,without=null){
      reset();
      const token=epoch;
      try{
        if(!valid())return;
        busy=true;
        const cfg=config(),kind=without?"":o.after?"builds":order?"order":key;
        const plan=without?{names:["As played","Without "+without.command],configs:[cfg,{...cfg,decline:[{side:"own",turn:without.turn,command:without.command}]}],builds:["before","before"],focus:""}:
          kind?plans.pair(o,cfg,order,kind):
          {names:["Current"],configs:[cfg],builds:["before"],focus:cfg.ride?.passenger||""};
        const schedule=batch?trials.schedule(cfg.seed,cfg.first):[{seed:cfg.seed,first:cfg.first}];
        const cases=[];
        get("cancel").hidden=!batch;
        // Build one pair at a time. Yield between turns and discard the whole
        // comparison if the roster, rules, controls or benchmark mode change.
        for(const [i,scenario] of schedule.entries()){
          const pair=plan.configs.map((c,j)=>engine.create(o,{...c,...scenario},plan.builds[j]));
          if(full)for(let step=0;step<10;step++){
            if(step%2===0)out((batch?"Pair "+(i+1)+" of 6 · ":"")+"Playing round "+(1+step/2)+" of 5…");
            await new Promise(resolve=>setTimeout(resolve,0));
            if(epoch!==token)return;
            if(!valid()){reset();return;}
            for(const run of pair)run.next();
          }
          cases.push(pair);
        }
        busy=false;get("cancel").hidden=true;
        if(batch){finishStudy(cases,plan,kind);return;}
        runs=cases[0];names=plan.names;index=full?10:0;
        focus=plan.focus;
        if(without){
          index=Math.min(10,Math.max(0,without.turn));render();
          const d=runs.map(r=>r.frames[10]),open=d.some(f=>f.open.own||f.open.enemy);
          out("Replayed the same dice without your "+without.command+" in turn "+without.turn+". "+
            (open?"One of the scores is partial, so the VP change is not shown.":"Final VP · as played "+d[0].vp.own+" to "+d[0].vp.enemy+", without it "+d[1].vp.own+" to "+d[1].vp.enemy+".")+
            " Use the maps to see what changed. Seed "+cfg.seed+".");
          return;
        }
        render();
        if(!order)configureOrder();
        out((full?"Five rounds complete. Select Start to inspect deployment.":"Deployed. Step through both armies’ turns.")+
          (kind==="timing"?" Comparing exit timing with the same passenger and carrier.":key?" "+plan.note:"")+
          " Seed "+cfg.seed+"."+ (order?" "+order.id+" · round "+order.round+" · "+order.goal+".":""));
      }catch(e){if(epoch===token)failure(e);}
    }
    function play(){
      if(timer!==null){stop();return;}
      if(index>=runs[0].frames.length-1)index=0;
      const tick=()=>{
        if(!valid()||!panel.open||!runs.length){stop();return;}
        render();
        if(index>=runs[0].frames.length-1){stop();return;}
        get("replay").textContent="Pause";
        timer=setTimeout(()=>{index++;tick();},1600);
      };
      tick();
    }
    function selectUnit(id){
      focus=id;stop();render();
      if(runs.length===1&&get("unit")&&Array.from(get("unit").options).some(x=>x.value===id))get("unit").value=id;
    }
    function refresh(){
      root.WHRoundOptions.refresh(panel,o);
      const select=get("plan"),previous=select.value;
      let options=[];
      try{options=plans.choices(o,{...root.WHRoundOptions.config(panel),spells:o.game==="aos"&&!!get("spells")?.checked});}catch{/* Waiting for a passenger. */}
      select.innerHTML=options.map(p=>option(p.key,p.label,previous)).join("");
      get("study").hidden=!options.length;
      if(get("delivery"))get("delivery").hidden=!options.some(p=>p.key==="timing");
    }
    panel.onchange=panel.oninput=e=>{
      if(e.target.closest("[data-round-options]")){reset();refresh();return;}
      const k=e.target.dataset.round;
      if(k==="plan"){reset();return;}
      if(k==="studyPair"||k==="studyUnit"){
        if(e.type!=="change"||!study||!valid())return;
        if(k==="studyPair"){showPair(+e.target.value);return;}
        const g=study.groups[+e.target.value];
        if(!g)return;
        study.unit=+e.target.value;
        get("studyStats").innerHTML=summary.metrics(study,g);
        panel.querySelector("[data-trial-group] summary").textContent="What did "+g.name+" contribute?";
        if(!g.rows[selected])selected=1-selected;
        selectUnit(g.rows[selected].id);return;
      }
      if(k==="focus"){if(e.type==="change")selectUnit(e.target.value);return;}
      if(["unit","goal","round"].includes(k)){
        if(runs.length===2&&names[0]==="Automatic"){
          study=null;get("studyOutput").replaceChildren();runs=runs.slice(0,1);selected=0;
          out("Order changed. Compare again to test it.");render();
        }
        return;
      }
      if(["layout","first","seed","terrain","effects","ingress","reserveRound","spells","p2","p3","p4","p5"].includes(k)){
        reset();if(k==="layout")preset();
        if(k==="spells")refresh();
      }
    };
    panel.onkeydown=e=>{
      const u=e.target.closest("[data-round-unit]");
      if(u&&["Enter"," "].includes(e.key)&&valid()){
        e.preventDefault();selectUnit(u.dataset.roundUnit);get("focus").focus({preventScroll:true});
      }
    };
    panel.onclick=e=>{
      if(!valid())return;
      const target=e.target.closest("[data-round-unit],button");
      if(!target)return;
      const d=target.dataset,k=d.round;
      if(k!=="replay")stop();
      try{
        if(k==="preset"){reset();preset();return;}
        if(k==="roll"){reset();get("seed").value=String(Math.floor(Math.random()*1000000000));return;}
        if(k==="cancel"){reset();out("Comparison stopped. No partial results kept.");return;}
        if(k==="once"||k==="batch"){start(true,null,get("plan").value,k==="batch");return;}
        if(k==="decline"&&runs.length===1&&!busy){start(true,null,"",false,{command:d.cmd,turn:+d.turn});return;}
        if(k==="delivery"){start(true,null,"timing");return;}
        if(k==="run"||k==="deploy"||k==="clear"){start(k!=="deploy");return;}
        if(!runs.length||busy)return;
        if(k==="rerun"||k==="batchOrder"){
          start(true,{id:get("unit").value,round:+get("round").value,goal:get("goal").value},"order",k==="batchOrder");return;
        }
        if(k==="swapFirst"&&study){
          const {first,seed}=study.rows[study.pick];
          showPair(study.rows.findIndex(r=>r.seed===seed&&r.first!==first),true);return;
        }
        if(k==="moment"&&study?.moment){
          selected=1;index=study.moment.turn;focus=study.moment.id;render();
          get("focus").focus();return;
        }
        if(k==="replay"){play();return;}
        if(k==="planSkip"){
          const asking=get("planAsk").dataset.mode==="ask";
          get("planAsk").hidden=true;get("planAsk").replaceChildren();get("planAsk").dataset.mode="";
          if(!asking||index>=10)return;
          if(index===runs[0].frames.length-1)for(const run of runs)run.next();
          index++;render();return;
        }
        if(k==="planTest"&&get("try")){
          const p=pending;get("unit").value=p.id;get("round").value=String(p.round);get("goal").value=p.goal;get("try").open=true;
          start(true,{id:p.id,round:p.round,goal:p.goal},"order");return;
        }
        if(d.roundUnit){selectUnit(d.roundUnit);return;}
        if(d.step!=null||d.jump!=null){
          index=+(d.step??d.jump);
          if(d.ride!=null){
            selected=+d.ride;
            focus=runs[selected].frames[0].events.find(e=>e.kind==="embark").id;
          }
        }
        else if(d.build!=null){
          const identity=runs[selected].frames[0].units.find(x=>x.id===focus)?.key;
          selected=+d.build;
          focus=runs[selected].frames[0].units.find(x=>JSON.stringify(x.key)===JSON.stringify(identity))?.id||"";
        }
        else if(k==="next"&&index<10&&askPlan())return;
        else if((k==="next"||k==="planShow")&&index<10){
          const plan=k==="planShow"?readPlan():null;
          if(index===runs[0].frames.length-1)for(const run of runs)run.next();
          index++;
          if(plan){render();showPlan(plan);return;}
          if(index===10)out("Five rounds complete. Seed "+runs[0].seed+".");
        }
        else if(k==="back"&&index>0){index--;const b=get("planAsk");b.hidden=true;b.replaceChildren();b.dataset.mode="";}
        else return;
        render();
      }catch(err){failure(err);}
    };
    panel.ontoggle=()=>{if(!panel.open)stop();};
    preset();refresh();
    return {reset};
  }
  const api={mount,obstacles,lesson,contribution};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundUI=api;
})(typeof globalThis!=="undefined"?globalThis:this);
