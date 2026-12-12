/* Local tactical checks and optional critique of a frozen decision.
 * The answer key, observed move and outcome never enter a critique packet. */
(function(root) {
  "use strict";
  const axes = Object.freeze({
    scoring:["Scoring","reason","What changes at the next scoring check?"],
    feasibility:["Feasibility","feasibility","Which distance, resource or timing must you check?"],
    counterplay:["Counterplay","reply","What could the opponent do to break your plan?"],
    fallback:["Fallback","fallback","If that happens, which group still has a job?"]
  });
  const keys=Object.keys(axes);
  const labels={sound:"Supported",partial:"Incomplete",gap:"Revisit",unknown:"Open"};
  const escape=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const str=(value,limit)=>typeof value==="string"?value.trim().slice(0,limit):"";
  const blocked=()=>typeof benchmarkMode==="function"&&benchmarkMode();
  function snapshot(entry){
    const data={};
    for(const k of ["game","source","skill","position","choice","reason","feasibility","reply","fallback"]){
      data[k]=str(entry[k],k==="position"?4000:k==="skill"?120:1200);
    }
    return Object.freeze(data);
  }
  function accepted(review,entry){
    if(!review||!root.WHCritique?.validate)return null;
    try {return root.WHCritique.validate(review,snapshot(entry));}catch {return null;}
  }
  function questions(checks){
    if(!checks?.length)return "";
    return `<details data-plan class="pip-extend">
      <summary>Test my plan · four quick checks</summary>
      <p class="src">Each question adds a hypothetical condition for that check only. Skipped checks stay open.</p>
      ${checks.map(({key,prompt,options})=>`<fieldset data-axis="${key}">
        <legend><b>${axes[key][0]}</b> · ${escape(prompt)}</legend>
        ${options.map((o,i)=>`<label><input type="radio" name="plan-${key}" value="${i}"><span>${escape(o.text)}</span></label>`).join("")}
      </fieldset>`).join("")}
    </details>`;
  }
  function mark(form,checks){
    const rows=[];
    for(const check of checks||[]){
      const index=form.elements.namedItem("plan-"+check.key)?.value;
      if(!index)continue;
      const option=check.options[Number(index)], best=check.options.find(o=>o.ok);
      if(!option||!best)continue;
      rows.push({key:check.key,prompt:check.prompt,answer:option.text,ok:option.ok,why:option.why,better:option.ok?"":best.text});
    }
    return rows;
  }
  function pack(rows){
    if(!Array.isArray(rows))return [];
    const out=[];
    for (const key of keys){
      const r=rows.find(x=>x?.key===key&&typeof x.ok==="boolean");
      if(r)out.push({key,ok:r.ok,prompt:str(r.prompt,420),answer:str(r.answer,420),why:str(r.why,600),better:str(r.better,420)});
    }
    return out;
  }
  function results(rows,compact=false){
    const plan=pack(rows);
    if(!plan.length)return "";
    const missed=plan.filter(r=>!r.ok),passed=plan.length-missed.length;
    const title=missed.length?"Revisit "+axes[missed[0].key][0].toLowerCase():
      plan.length===4?"All four checks met":"All attempted checks met";
    return `<div class="pip-reason" data-plan-result>
      <b>${title}</b> · ${passed} of ${plan.length} correct${plan.length<4?" · "+(4-plan.length)+" skipped":""}
      ${plan.map(r=>`<details ${!compact&&!r.ok?"open":""}>
        <summary>${axes[r.key][0]} · ${r.ok?"Sound":"Revisit"}</summary>
        <p class="src">${escape(r.prompt)}</p><p>Your answer · ${escape(r.answer)}</p>
        <p>${escape(r.why)}</p>${r.better?`<p><b>Try this</b> · ${escape(r.better)}</p>`:""}
      </details>`).join("")}
    </div>`;
  }
  function critiqueHTML(review){
    const {axes:grades,alternative,trigger,tradeoff,question}=review;
    return `<section class="pip-reason" data-critique-result>
      <h3>Pip’s review <span class="gtag t-judgement">Judgement</span></h3>
      <p class="src">Based on your position and written plan. Verify rules, costs and distances at the table.</p>
      ${keys.map(k=>{
        const g=grades[k];
        return `<div class="pip-axis"><b>${axes[k][0]}</b> · ${labels[g.level]}
          ${g.quote?`<p class="src">“${escape(g.quote)}”</p>`:""}
          <p>${escape(g.feedback)}</p></div>`;
      }).join("")}
      <h3>Another line to test</h3>
      <p>${escape(alternative)}</p>
      <p><b>When to switch</b> · ${escape(trigger)}</p>
      <p><b>What it costs</b> · ${escape(tradeoff)}</p>
      <p class="pip-note">${escape(question)}</p>
    </section>`;
  }

  // Only the most recent attempt on an axis sets its next practice priority.
  // A skipped item, self-rating or unanswered prose cannot clear an earlier gap.
  function focus(rows){
    const done=new Set();
    for(let i=rows.length-1;i>=0;i--){
      const r=rows[i],plan=pack(r.checks),critique=accepted(r.review,r);
      for(const k of keys){
        if(done.has(k))continue;
        const level=critique?.axes[k].level, check=plan.find(o=>o.key===k);
        const probe=r.focus===k&&typeof r.ok==="boolean";
        if(probe&&!r.ok||check&&!check.ok||level==="gap"||level==="partial")return k;
        if(probe||check||level==="sound")done.add(k);
      }
    }
    return "";
  }
  function summary(rows,fromLedger=false){
    const drills=rows.filter(r=>r.source==="drill");
    const attempts=drills.filter(r=>!r.retry);
    const count=xs=>xs.length?xs.filter(x=>x.ok).length+" / "+xs.length:"—";
    const byAxis=(xs,k)=>xs.flatMap(r=>pack(r.checks).filter(x=>x.key===k));
    const data=keys.map(k=>{
      const first=byAxis(attempts,k), retries=byAxis(drills.filter(r=>r.retry),k);
      const fresh=attempts.filter(r=>r.focus===k),again=drills.filter(r=>r.retry&&r.focus===k);
      if(!(first.length+retries.length+fresh.length+again.length))return "";
      return `<tr><th scope="row">${axes[k][0]}</th><td>${count(first)}</td><td>${count(retries)}</td><td>${count(fresh)}</td><td>${count(again)}</td></tr>`;
    }).join("");
    const next=focus(rows), reviews=rows.filter(r=>accepted(r.review,r)).length;
    const full=attempts.filter(r=>!r.focus&&pack(r.checks).length===4&&r.ok);
    const missed=full.filter(r=>pack(r.checks).some(x=>!x.ok));
    const sure=attempts.filter(r=>!r.focus&&r.confidence>=75&&typeof r.ok==="boolean");
    const misses=sure.filter(r=>!r.ok);
    if(!data&&!reviews&&!sure.length)return "";
    return `<div class="pip-reason" data-progress>
      <h3>How you made the decision</h3>
      ${full.length?`<p>You chose the right move in ${full.length} fully checked first attempt${full.length===1?"":"s"}. ${missed.length?"You still missed at least one reasoning check in "+missed.length+" of them.":"You also passed every reasoning check on those attempts."}</p>`:""}
      ${sure.length?`<p class="src">With at least 75% confidence, you missed the move on ${misses.length} of ${sure.length} first attempts.</p>`:""}
      ${next?`<p>Next focus · <b>${axes[next][0]}</b>. ${axes[next][2]}</p>`:""}
      ${next&&fromLedger?`<button class="lnk" type="button" data-practice-target="${next}">Practise ${axes[next][0].toLowerCase()}</button>`:""}
      ${data?`<div class="scroll"><table><thead><tr><th>Check</th><th>First</th><th>Retry</th><th>New test</th><th>Test retry</th></tr></thead><tbody>${data}</tbody></table></div>
      <p class="src">Correct / attempted. A new test is a separate scenario on its first attempt in this history. Skips and written reviews are excluded. A small sample cannot establish improvement.</p>`:""}
      ${reviews?`<p class="src">${reviews} written plan review${reviews===1?"":"s"} saved. Open a recent decision for the reasoning.</p>`:""}
    </div>`;
  }
  function mount(host,entry,onReview){
    if(!host||blocked())return;
    const p=snapshot(entry);
    const missing=keys.filter(k=>!p[axes[k][1]]),any=missing.length<4;
    const available=root.WHCritique?.request;
    const reminder=missing.length?`<p data-open-question><b>Still open · ${axes[missing[0]][0]}</b> · ${axes[missing[0]][2]}</p>`:"";
    if(!any&&p.source==="drill"){
      host.innerHTML='<p class="src">For a written critique, retry and add your reasoning before revealing the answer.</p>';
      return;
    }
    host.innerHTML=`<div class="pip-reason">
      ${reminder}
      ${available?`<div class="coach-bar"><button type="button" class="go sm" data-critique>Ask Pip to critique my plan</button>
        <button type="button" class="lnk" data-cancel hidden>Cancel</button></div>
        <p class="src">Optional AI review uses your selected assistant or the manual prompt. It shares only this position, your choice and your written reasoning. Leave out personal details. API usage may incur charges.</p>
        <details><summary>Preview what Pip receives</summary><pre class="pip-packet"></pre></details>`:""}
      <p class="src" role="status" data-critique-status></p><div data-response></div>
    </div>`;
    if(!available)return;
    const find=sel=>host.querySelector(sel);
    const button=find("[data-critique]"),stop=find("[data-cancel]"),status=find("[data-critique-status]");
    const preview=find(".pip-packet");
    try {preview.textContent=root.WHCritique.prompt(p);}
    catch {status.textContent="The position needs more detail for a review.";button.disabled=true;return;}
    const active=()=>host.contains(button)&&host.isConnected&&!host.closest("section[hidden]")&&!blocked()&&
      (typeof GAME==="undefined"||GAME===p.game);
    button.onclick=async()=>{
      if(button.disabled||!active())return;
      const abort=new AbortController();
      const guard=()=>{if(!active())abort.abort();};
      const observer=new MutationObserver(guard);
      observer.observe(host.ownerDocument.body,{childList:true,subtree:true,attributes:true,attributeFilter:["hidden"]});
      button.disabled=true;stop.hidden=false;stop.onclick=()=>abort.abort();
      status.textContent="Reviewing your decision…";
      try{
        const review=await root.WHCritique.request(p,{signal:abort.signal});
        if(!active()||abort.signal.aborted)return;
        const valid=accepted(review,p);
        if(!valid)throw new Error("invalid_critique");
        find("[data-response]").innerHTML=critiqueHTML(valid);
        button.hidden=true;
        const result=onReview?.(valid);
        status.textContent=result?.saved===false?"Review kept for this session.":
          result?.saved?"Review saved with this attempt.":"Review ready. Save this decision to keep it.";
      }catch(e){
        if(!active())return;
        const cancelled=abort.signal.aborted||e?.name==="AbortError"||["aborted","cancelled"].includes(e?.code);
        status.textContent=cancelled?"Review cancelled. Your decision is unchanged.":
          "Pip couldn’t verify the response against your notes. Check the assistant settings or try again.";
      }finally{
        observer.disconnect();button.disabled=false;stop.hidden=true;
        if(abort.signal.aborted&&active())status.textContent="Review cancelled. Your decision is unchanged.";
      }
    };
  }
  const api={axes,snapshot,accepted,questions,mark,pack,results,critiqueHTML,focus,summary,mount};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.WHReasoning=api;
})(typeof globalThis!=="undefined"?globalThis:this);
