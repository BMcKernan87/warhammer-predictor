/* Local, reproducible contest. The board elsewhere is supplied by the player.
 * A comparison always evaluates both rosters against the same enemy and facts.
 * Keep this sandbox out of the benchmark and the locked forecast. */
(function(root){
  "use strict";
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const blocked=o=>!!(o.benchmark||o.setup?.benchmark||typeof benchmarkMode==="function"&&benchmarkMode());
  const pct=n=>n==null?"Open":n>0&&n<.001?"<0.1%":n<1&&n>.999?">99.9%":(100*n).toFixed(1)+"%";
  const num=n=>n==null?"Open":n.toFixed(2);
  const signed=n=>n==null?"Open":Math.abs(n)<.005?"0.00":(n>0?"+":"")+num(n);
  const price=(z,k)=>z[k+"VP"]!=null?num(z[k+"VP"]):
    z[k+"Lower"]!=null&&z[k+"Upper"]!=null?num(z[k+"Lower"])+"–"+num(z[k+"Upper"])+" conditional":"Open";
  const select=(k,label,items,val)=>`<label>${esc(label)}<select data-bf="${k}">${items.map(([v,l])=>`<option value="${esc(v)}"${v===val?" selected":""}>${esc(l)}</option>`).join("")}</select></label>`;
  const input=(k,label,value,min=0,max=60,step=1)=>`<label>${esc(label)}<input type="number" data-bf="${k}" value="${value}" min="${min}" max="${max}" step="${step}"></label>`;
  const box=(k,label,on=false)=>`<label class="pip-out"><input type="checkbox" data-bf="${k}"${on?" checked":""}>${esc(label)}</label>`;
  const teamLabel=u=>u.name+" · "+u.models+" models · "+(u.oc??"?")+" control · "+u.id;
  const teams=L=>L.map(u=>[u.id,teamLabel(u)]);
  const same=(a,L)=>{
    const key=u=>u.members.map(e=>e.unit.name).sort().join("|");
    const body=u=>u.G?.bodyguard?.unit?.name||u.members[0].unit.name;
    return L.find(b=>key(b)===key(a))||L.find(b=>body(b)===body(a));
  };
  const flag=(k,label)=>select(k,label,[["","Unknown"],["yes","Yes"],["no","No"]],"");
  const get=(el,k)=>el.querySelector('[data-bf="'+k+'"]');
  function controls(o,L){
    const aos=o.game==="aos", edited=!!o.after;
    const best=(L,re)=>L.find(u=>re.test(u.name))||L.find(u=>u.melee)||L[0];
    const own=best(L.before,/Nazdreg|Immortals|Gore.gruntas|Blood Knights/i);
    const enemy=best(L.enemy,/Wraiths|\bBoyz\b|Gore.gruntas|Blood Knights/i);
    const shooting=/Immortals/i.test(own.name)||(!own.melee&&own.ranged);
    const supports=(k,label,list)=>select(k,label,[["","No extra group"],...teams(list)],"");
    const order=o.first==="own"?"You take first turn":o.first==="enemy"?"Opponent takes first turn":"Turn order open";
    const aura=(k,f)=>{
      if(aos)return "";
      if(/necron/i.test(f))return flag(k+"Matrix",f+" · wholly within Power Matrix");
      return "";
    };
    const paid=!aos&&/orks/i.test(o.before.faction)&&o.before.rules?.stratagems?.some(a=>/^armed to da teef$/i.test(a.name));
    return `<details class="pip-field" data-field-panel>
      <summary>${edited?"Test both builds on an objective":"Simulate an objective contest"}</summary>
      <p class="src">${esc(o.ownMission||"Mission open")} vs ${esc(o.enemyMission||"Mission open")} · ${esc(order)} · ${esc(o.setup.lay||"No layout supplied")}</p>
      <p>The opponent holds the marker. Choose one group to challenge it. Pip resolves casualties, lets the survivors respond, then checks control and VP. Change the example distances to match your table.</p>
      <div class="pip-grid">${select("own",edited?"Current group":"Your group",teams(L.before),own.id)}
        ${edited?select("edit","Edited group",[["","Choose a replacement"],...teams(L.after)],same(own,L.after)?.id||""):""}
        ${select("enemy","Opponent holding the marker",teams(L.enemy),enemy.id)}</div>
      <div class="pip-grid">${select("mode","How will you contest it?",[["charge","Charge onto the marker"],["melee","Already fighting on the marker"],["ranged","Shoot from off the marker"]],shooting?"ranged":"charge")}
        ${select("first","First activation in this exchange",[["own","You act first"],["enemy","They act first"]],"own")}
        <div data-charge>${input("roll","Required roll after movement",7,2,aos?18:12)}
          ${box("retry","Full reroll available on a miss")}${aos?box("three","3D6 permitted by a rule"):""}</div>
        <div data-range>${input("distance","Shooting distance in inches",12,0.5,120,0.5)}</div>
      </div>
      <p data-bf="mode-note" class="src"></p>
      <div class="pip-grid">${select("marker","Disputed marker",aos?[["centre","Contested objective"]]:[["centre","Centre"],["expansion","Expansion"],["home","Your home"],["enemyHome","Their home"]],"centre")}
      ${input("round","Battle round",3,1,5)}${aos?select("prior","Previous controller if tied",[["enemy","Opponent"],["own","You"],["neutral","Neither"]],"enemy"):
        select("secured","40K tie handling",[["","Unsecured"],["own","Secured by you"],["enemy","Secured by opponent"]],"")}</div>
      <details><summary>Other markers and scoring limits</summary>
        <p class="src">Count only markers held elsewhere after these moves. Exclude the disputed marker. ${aos?"Tactics left blank make VP conditional.":"Home markers are counted separately. A home under contest is counted only through this exchange."}</p>
        <div class="pip-grid">${["own","enemy"].map((k,i)=>`<div><b>${i?"Opponent":"You"}</b>
          ${!aos?box(k+"Home","Hold own home",true):""}
          ${input(k+"Other",aos?"Other objectives":"Other non-home markers",aos?1:0,0,5)}
          ${aos?input(k+"Tactics","Completed eligible tactics","",0,2):
            input(k+"Prior","Prior primary VP incl. this round",0,0,45)+input(k+"Round","Of which this round",0,0,15)}</div>`).join("")}</div>
        ${aos?"":box("doubleCentre","Layout has two central objectives")}
      </details>
      <details><summary>Bring a second group to support</summary>
        <p class="src">A different group can move onto the marker if its listed Move covers your measured legal route. It contributes control only and stays untouched. Count every model in range. Remove any objective it leaves from the other markers above.</p>
        <div class="pip-grid">${supports("ownSupport","Your support",L.before)}${edited?supports("editSupport","Edited support",L.after):""}
          ${input("ownRoute","Your route in inches",6,0,72,.5)}
          ${supports("enemySupport","Enemy support",L.enemy)}${input("enemyRoute","Enemy route in inches",6,0,72,.5)}</div>
      </details>
      <details><summary>Rules and responses</summary>
        ${box("effects",aos?"Use supported formation effects":"Use supported passive detachment effects",true)}
        ${box("reply","Survivors get one reply",true)}
        ${box("arrived","Selected reserves or passengers are now on the table")}
        <div class="pip-grid">${aura("own",o.before.faction)}${aura("enemy",o.enemy.faction)}</div>
        ${paid?`<div data-teef>${box("teef","Test Armed to da Teef in the Fight phase")}
          <div class="pip-grid" data-teef-conditions>${input("cp","CP available before charging or fighting",1,0,20)}
          ${flag("ownRiled","Orks · Riled Up")}<div data-reserve>${box("freeRetry","Charge reroll is free under a separate rule")}
          <p class="src">Reserve 1 CP for a possible reroll unless it is free.</p></div></div></div>`:""}
        <p class="src">Only confirmed attack effects from loaded rules enter the calculation. Check the effect list below. Optional stratagems need explicit selection here. Verify any reroll cost, timing and eligibility.</p>
      </details>
      <div class="coach-bar"><button type="button" class="go sm" data-bf="run">${edited?"Simulate both builds":"Simulate contest"}</button>
        <span class="src" data-bf="status" role="status"></span></div>
      <div data-bf="result" aria-live="polite"></div>
      <button type="button" class="lnk" data-bf="use" hidden>Use in full analysis</button>
      <p class="src">Conditional exercise · full starting groups, default matched profiles, all surviving contestants in control range. Verify actual placement, visibility, paths, engagement limits and activation order. Other markers stay fixed for each side’s separate scoring check. No full-game result is inferred.</p>
    </details>`;
  }
  function read(el,o){
    const e=k=>get(el,k), val=k=>e(k)?.value||"",on=k=>!!e(k)?.checked;
    const n=k=>{
      const t=e(k);
      if(!t||t.value==="")return null;
      if(!t.validity.valid)throw Error("Check "+t.parentElement.firstChild.textContent+" and its allowed range.");
      return t.valueAsNumber;
    };
    const p={mode:val("mode"),own:val("own"),edit:val("edit"),enemy:val("enemy"),first:val("first"),
      effects:on("effects"),reply:on("reply"),arrived:on("arrived"),three:on("three"),retry:on("retry"),
      roll:val("mode")==="charge"?n("roll"):null,distance:val("mode")==="ranged"?n("distance"):null,
      ownSupport:val("ownSupport"),editSupport:val("editSupport"),enemySupport:val("enemySupport"),
      ownRoute:val("ownSupport")||val("editSupport")?n("ownRoute"):null,enemyRoute:val("enemySupport")?n("enemyRoute"):null,
      score:{round:n("round"),marker:val("marker"),secured:val("secured"),prior:val("prior"),centres:on("doubleCentre")?2:1}};
    p.teef=p.effects&&p.mode!=="ranged"&&on("teef");
    if(p.teef){
      p.cp=n("cp");
      p.freeRetry=p.mode==="charge"&&p.retry&&on("freeRetry");
      p.ownRiled=val("ownRiled")?val("ownRiled")==="yes":null;
    }
    for(const k of ["own","enemy"]){
      p[k+"Matrix"]=val(k+"Matrix")?val(k+"Matrix")==="yes":null;
      for(const s of ["Other","Prior","Round","Tactics"])p.score[k+s]=n(k+s);
      p.score[k+"Home"]=on(k+"Home");
    }
    return p;
  }
  function row(title,results,fmt){
    return `<tr><th scope="row">${esc(title)}</th>${results.map(x=>`<td class="num">${esc(x.status==="ok"?fmt(x):"Open")}</td>`).join("")}</tr>`;
  }
  function insight(x,p){
    if(x.status!=="ok")return x.reason;
    const z=x.total;
    if(z.own==null)return "Check the models’ effective control before choosing this line.";
    if(p.mode==="ranged"&&z.own===0&&!p.ownSupport&&!p.editSupport)
      return "Shooting can remove their holder, but your firing group stays off the marker. Test a second group that can reach it.";
    if(p.mode==="charge"&&x.contact<.5&&x.commit.own>z.own+.1)
      return "Arrival is the bottleneck. At contact you hold "+pct(x.commit.own)+" of the time. Test a shorter approach or a separate scorer.";
    if(z.enemyWipe>z.own+.05)return "Clearing the enemy and holding the marker differ. Check which surviving models can actually score.";
    if(z.ownVP==null||z.enemyVP==null)return "The control result is available. Resolve the missing mission facts below before assigning a VP swing.";
    if(Math.abs(x.swing)<.001&&Math.abs(x.denial)<.001)return "The marker changes neither scoring check on these inputs. Check the cap and the cost of exposing this group.";
    return "Compare the scoring gain with losing your group ("+pct(z.ownWipe)+"). Swap the activation order to test the opponent’s best reply.";
  }
  function resultHTML(o,p,results){
    const edited=results.length===2,main=results[0],z=main.total;
    const map=root.WHFieldMap?.render({game:o.game,layout:o.setup.lay,marker:p.score.marker,side:o.side,mode:p.mode,
      distance:p.mode==="charge"?p.roll:p.distance,ownName:main.own||"Your group",enemyName:main.enemy||"Enemy",
      ownControl:z?.own??null,enemyControl:z?.enemy??null,neutral:z?.neutral??null})||"";
    const metrics=[
      ...(p.mode==="charge"?[["Make contact",x=>pct(x.contact)],["Hold if charge succeeds",x=>pct(x.commit.own)]]:[]),
      ["You control",x=>pct(x.total.own)],["Opponent controls",x=>pct(x.total.enemy)],["Neutral",x=>pct(x.total.neutral)],
      ["Your models left on average",x=>num(x.total.ownLeft)+" / "+x.models],
      ["Enemy models left on average",x=>num(x.total.enemyLeft)+" / "+x.enemyModels],
      ["Your group destroyed",x=>pct(x.total.ownWipe)],["Enemy group destroyed",x=>pct(x.total.enemyWipe)],
      ["Your expected VP",x=>price(x.total,"own")],["Opponent’s expected VP",x=>price(x.total,"enemy")],
      ["Extra VP vs no exchange",x=>signed(x.swing)],["VP denied vs no exchange",x=>signed(x.denial)]];
    const details=results.map((x,i)=>{
      const label=i?"Edited":"Current";
      if(x.status!=="ok")return `<p class="miss">${label} · ${esc(x.reason)}</p>`;
      const controller={own:"You",enemy:"Opponent",neutral:"Neither",unknown:"Open"};
      return `<div><b>${label} · ${esc(x.own)}</b>
        <p class="pip-note">${esc(insight(x,p))}</p>
        <details><summary>Most likely outcomes and rule checks</summary>
          <p class="src">Most likely individual branches. Totals use every branch. Models left include surviving characters.</p>
          <div class="scroll"><table><thead><tr><th>Chance</th><th>Models left<br>you / them</th><th>Control<br>you / them</th><th>Holder</th></tr></thead><tbody>
          ${x.sample.map(t=>`<tr><td>${esc(pct(t.p))}${t.failedCharge?" · missed charge":""}</td><td>${t.ownLeft} / ${t.enemyLeft}</td><td>${t.ownOC??"?"} / ${t.enemyOC??"?"}</td><td>${controller[t.control]}</td></tr>`).join("")}
          </tbody></table></div><ul class="plan">${x.notes.map(n=>`<li>${esc(n)}</li>`).join("")}</ul>
        </details></div>`;
    }).join("");
    if(!results.some(x=>x.status==="ok"))return details;
    const delta=edited&&results.every(x=>x.total?.own!=null)?100*(results[1].total.own-z.own):null;
    return `<div class="pip-field-output"><h3>${p.reply?"After the reply":"After one activation"}</h3>
      ${delta===null?"":`<p class="pip-note">Edited minus current · ${signed(delta)} percentage points of control. Both builds face the same opponent under the same conditions.</p>`}
      <div class="pip-field-pair"><div>${edited?"<b>Current build</b>":""}${map}</div>
      <div class="scroll"><table><thead><tr><th>One marker</th><th>Current</th>${edited?"<th>Edited</th>":""}</tr></thead><tbody>${metrics.map(([k,f])=>row(k,results,f)).join("")}</tbody></table></div></div>
      <p class="src">No exchange keeps all starting models and the same support moves. A failed charge leaves both groups untouched and the charger off the marker. Denial is the change to their own scoring window.</p>
      <div class="pip-grid">${details}</div></div>`;
  }
  function brief(o,p,results){
    if(blocked(o))return "";
    const lines=results.map((x,i)=>[i?"Edited":"Current",x.status==="ok"?
      x.own+" into "+x.enemy+" · contact "+(p.mode==="charge"?pct(x.contact):"already in position")+
      " · hold "+pct(x.total.own)+" · enemy holds "+pct(x.total.enemy)+" · your group lost "+pct(x.total.ownWipe)+
      " · VP "+price(x.total,"own")+" vs "+price(x.total,"enemy")+" · extra VP "+signed(x.swing)+" · denied "+signed(x.denial)+
      ". "+x.notes.join(" ").slice(0,500):"Unresolved · "+x.reason].join(" · "));
    return ["CONDITIONAL OBJECTIVE EXERCISE · fixed marker and separate scoring windows. No tournament forecast. Only matched groups. Unchecked movement, terrain, timing and legal access. Never infer unsupported effects.",
      "Own and enemy missions "+(o.ownMission||"unknown")+" / "+(o.enemyMission||"unknown"),
      JSON.stringify(p),...lines].join("\n").slice(0,2600);
  }
  function mount(host,o){
    if(!host||!root.WHBattlefield)return;
    host.replaceChildren();
    if(blocked(o))return;
    const B=root.WHBattlefield;
    let L;
    try{L=B.roster(o);}catch{host.textContent="Check the roster profiles before testing the marker.";return;}
    if(!L.before.length||!L.enemy.length||o.after&&!L.after.length){
      host.textContent="Match a group on each side to test a contest.";return;
    }
    host.innerHTML=controls(o,L);
    const find=k=>get(host,k),panel=host.firstElementChild;
    let latest="",label="";
    const valid=()=>host.contains(panel)&&!blocked(o)&&(!o.active||o.active());
    function reset(k){
      latest="";find("result").replaceChildren();find("status").textContent="";find("use").hidden=true;
      const mode=find("mode").value;
      host.querySelector("[data-charge]").hidden=mode!=="charge";
      host.querySelector("[data-range]").hidden=mode!=="ranged";
      if(find("teef")){
        host.querySelector("[data-teef]").hidden=mode==="ranged"||!find("effects").checked;
        host.querySelector("[data-teef-conditions]").hidden=!find("teef").checked;
        host.querySelector("[data-reserve]").hidden=mode!=="charge"||!find("retry").checked;
      }
      find("mode-note").textContent=mode==="charge"?"Use the final roll after movement and modifiers. Assume all fighters can engage on success and nobody attacks on a miss.":
        mode==="ranged"?"The holder is in range of the marker. Shooters stay off it. A surviving opponent can fire in a later window at the same distance.":
          "Both fighting groups are already in control range. No charge bonuses apply.";
      for(const side of ["own","enemy"])if(find(side+"Home"))find(side+"Home").disabled=find("marker").value===(side==="own"?"home":"enemyHome");
      if(o.after&&(k==="own"||k==="ownSupport")){
        const u=L.before.find(x=>x.id===find(k).value);
        find(k==="own"?"edit":"editSupport").value=u?same(u,L.after)?.id||"":"";
      }
    }
    panel.oninput=e=>reset(e.target.dataset.bf);
    panel.onchange=e=>reset(e.target.dataset.bf);
    reset();
    find("use").onclick=()=>{if(valid()&&latest&&!find("use").hidden)o.onUse(latest,label);};
    find("run").onclick=()=>{
      if(!valid())return;
      reset();
      try{
        const p=read(host,o);
        const results=(o.after?["before","after"]:["before"]).map(k=>B.resolve(o,p,L,k));
        find("result").innerHTML=resultHTML(o,p,results);
        latest=brief(o,p,results);
        if(o.onUse&&results[0].status==="ok"){
          label=results[0].own+" vs "+results[0].enemy+" · round "+p.score.round+" "+p.mode;
          find("use").hidden=false;
        }
        find("status").textContent=results.some(x=>x.status!=="ok")?"Some inputs need review.":"Calculated locally.";
      }catch(e){find("status").textContent=e.message||"Check the roster and scenario.";}
    };
    return {brief:()=>valid()?latest:""};
  }
  const api={mount,brief,resultHTML};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHBattleUI=api;
})(typeof globalThis!=="undefined"?globalThis:this);
