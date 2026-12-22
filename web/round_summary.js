/* Local learning report. Show a count of observations, preserve ties and
 * separate incomplete scores from the paired comparisons. */
(function(root){
  "use strict";
  const T=root.WHRoundTrials||(typeof module!=="undefined"&&module.exports&&require("./round_trials.js"));
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const signed=n=>n>0?"+"+n:String(n);
  const turn=k=>k==="own"?"You first":"Opponent first";
  const choice=(id,text,picked)=>`<option value="${id}"${picked?" selected":""}>${esc(text)}</option>`;
  function direction(values,n){
    if(!n)return "No complete scores";
    if(values.same===n)return "Unchanged in all "+n;
    return [values.higher&&values.higher+" higher",values.same&&values.same+" same",
      values.lower&&values.lower+" lower"].filter(Boolean).join(", ");
  }
  function lesson(study){
    const {rows,key,plan}=study;
    const n=rows.length;
    if(key==="order"){
      const tried=rows.filter(r=>r.mark==="followed").length;
      const o=plan.configs[1].order;
      return `${o.id} · round ${o.round} · ${o.goal==="hold"?"hold":"approach "+o.goal}. Followed in ${tried}/${n} replays. ${tried<n?"Check whether engagement, a screen or an earlier loss stopped the order.":"Check which unit covered the old position."}`;
    }
    if(key==="strats"){
      const used=rows.filter(r=>r.spent).length,attempts=rows.reduce((n,r)=>n+r.spent,0),hits=rows.reduce((n,r)=>n+r.success,0);
      return used?`You used ${attempts} core stratagem${attempts===1?"":"s"} in ${used}/${n} replays; ${hits} did damage, destroyed a CHARACTER, reached a target, changed the fight order, brought in a reserve or gave cover. Check the CP each side had left at the next Command phase.`:
        "None of your core stratagems triggered. Try another approach or deployment before drawing a conclusion.";
    }
    if(["bravery","leap","fray"].includes(key)){
      const used=rows.filter(r=>r.spent).length;
      if(!used)return "Your chosen stratagem never triggered. Try another approach or deployment before drawing a conclusion.";
      const attempts=rows.reduce((n,r)=>n+r.spent,0),successful=rows.reduce((n,r)=>n+r.success,0);
      return key==="bravery"?`You used Insane Bravery in ${used}/${n} replays. Check whether protecting that marker changed a Command award.`:
        `You intervened in ${used}/${n} replays. ${successful} of ${attempts} charges reached their target. Check what the defender left uncovered.`;
    }
    if(key==="builds"){
      const d=T.differences(study.cases[0]);
      return `${d.changed.length} groups changed size or cost, ${d.added.length} added and ${d.removed.length} removed. Compare who covers the same objective after the edit.`;
    }
    const exits=i=>rows.filter(r=>r.emergencies[i]).length;
    const a=key==="foot"?"on foot":exits(0)+"/"+n;
    return `Emergency exits · ${plan.names[0]} ${a} · ${plan.names[1]} ${exits(1)}/${n}. Did the passengers reach a marker in time to help hold it?`;
  }
  function metrics(study,group){
    const {cases,plan}=study;
    const both=[0,1].map(i=>cases.map(p=>T.activity(p[i],group.key)));
    const fields=[["held","Helped hold a marker"],["pivotal","Decided control"],["ranged","Made a ranged attack"],["melee","Fought in melee"],["alive","Survived round 3"]];
    const count=(i,k)=>{
      const seen=both[i].filter(r=>typeof r?.[k]==="boolean");
      return !group.rows[i]?"Absent":seen.length?seen.filter(r=>r[k]).length+"/"+seen.length:"Unknown";
    };
    const head=plan.names.map((n,i)=>{
      const u=group.rows[i];
      return `<th scope="col">${esc(n)}${u?`<small>${esc(u.id)} · ${u.models} model${u.models===1?"":"s"}${u.points>0?" · "+u.points+" pts":""}</small>`:""}</th>`;
    }).join("");
    return `<table><thead><tr><th scope="col">By round 3</th>${head}</tr></thead>
      <tbody>${fields.map(([k,name])=>`<tr><th scope="row">${name}</th><td>${count(0,k)}</td><td>${count(1,k)}</td></tr>`).join("")}</tbody></table>
      <p class="src">Each replay counts once per row. Unknown observations are left out. A group helped hold a marker when it contributed control at a turn end. It decided control if removing just its contribution would change the holder.</p>`;
  }
  function opening({rows,pick,plan}){
    const row=rows[pick],other=rows.find(r=>r.seed===row.seed&&r.first!==row.first);
    if(!other)return "";
    const [own,enemy]=row.first==="own"?[row,other]:[other,row];
    if(row.partial||other.partial)return "At least one opening has incomplete scoring. Compare control and survival for seed "+row.seed+".";
    return "With seed "+row.seed+", "+plan.names[1]+" changed your score by "+signed(own.own)+
      " VP going first and "+signed(enemy.own)+" VP going second.";
  }
  function html(study){
    const {cases,plan,rows,groups,pick,unit}=study;
    const [a,b]=plan.names.map(esc),partial=rows.filter(r=>r.partial).length;
    const [a1,b1]=cases[0];
    const moved=T.differences([a1,b1]).moved;
    const line=first=>{
      const {n,total,own,enemy}=T.counts(rows,first);
      return `<tr><th scope="row">${turn(first)}<small>${n}/${total} complete</small></th><td>${direction(own,n)}</td><td>${direction(enemy,n)}</td></tr>`;
    };
    const pair=(row,i)=>{
      const delta=row.partial?"partial scores":`your VP ${signed(row.own)}, theirs ${signed(row.enemy)}`;
      return choice(i,`${turn(row.first)} · seed ${row.seed} · ${delta}`,i===pick);
    };
    const checks=Array.from(new Set(cases.flatMap(runs=>runs.flatMap(r=>r.frames.at(-1).checks))));
    const warnings=[partial&&`${partial} of ${rows.length} pairs had incomplete scoring. Those pairs are excluded from VP comparisons.`,
      rows.some(r=>r.skipped)&&"Some attacks were skipped. Check which profiles were available before comparing scores."].filter(Boolean);
    return `<section class="pip-study" aria-label="Paired practice results">
      <h3>${b} compared with ${a}</h3><p>${esc(lesson(study))}</p>
      <p class="src">${esc(plan.note)} ${moved.length?esc(moved.length+" other starting positions or assignments differ. Check "+moved.slice(0,3).join(", ")+"."):""}</p>
      ${warnings.length?`<p class="src miss">${esc(warnings.join(" "))}</p>`:""}
      ${checks.length?`<details><summary>${checks.length} checks across these replays</summary><ul class="plan">${checks.map(t=>`<li>${esc(t)}</li>`).join("")}</ul></details>`:""}
      <table><thead><tr><th scope="col">Five rounds</th><th scope="col">Your VP</th><th scope="col">Opponent VP</th></tr></thead>
        <tbody>${line("own")}${line("enemy")}</tbody></table>
      <p class="src">Counts show how often each side scored more, the same or fewer points with ${b}. These examples cannot establish win odds.</p>
      <details data-trial-group><summary>What did ${esc(groups[unit].name)} contribute?</summary>
        <label>Compare a group<select data-round="studyUnit">${groups.map((g,i)=>choice(i,
          (g.side==="own"?"You":"Opponent")+" · "+g.rows.map(u=>u?.id||"—").join(" / ")+" · "+g.name,i===unit)).join("")}</select></label>
        <div data-round="studyStats">${metrics(study,groups[unit])}</div>
      </details>
      <label>Inspect a pair<select data-round="studyPair">${rows.map(pair).join("")}</select></label>
      <p class="src" data-round="opening"></p>
      <button type="button" class="lnk" data-round="swapFirst">Switch first player with this seed</button>
      <button type="button" class="lnk" data-round="moment" hidden></button>
    </section>`;
  }
  const api={html,metrics,opening};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHRoundSummary=api;
})(typeof globalThis!=="undefined"?globalThis:this);
