// Real drill/history UI. Only the responder is a test double.
"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom"), fs=require("node:fs");
const deck=require("../../web/missions_40k.json");
const c={game:"40k",side:"B",deck,setup:{ma:"Take and Hold",mb:"Take and Hold"},
  own:[{name:"Immortals"},{name:"Wraiths"},{name:"Hexmark"}],enemy:[{name:"Boyz"}]};
function init(){
  const {window:w}=new JSDOM('<section><div id="host"></div></section>',{url:"https://review.invalid/",runScripts:"outside-only"});
  const load=s=>w.eval(fs.readFileSync(require.resolve("../../web/"+s+".js"),"utf8"));
  for(const name of ["calc","tactics","mission_planner","delivery","field_tests","reasoning_cases","decision_critique","reasoning","practice"])load(name);
  w.GAME="40k";w.benchmarkMode=()=>false;
  const el=w.document.querySelector("#host"),q=s=>el.querySelector(s);
  const P=w.WHPractice,R=w.WHReasoning;
  P.render(el,c);
  const submit=i=>{q('[name=pip-choice][value="'+i+'"]').click(); q('[type=submit]').click();};
  return {w,load,P,R,q,submit,el};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const fields={reason:"Hold both for scoring.",feasibility:"No path measured.",reply:"Boyz contest home.",fallback:"Send the spare unit."};
function review(){
  const axes={};
  for(const [key,field] of Object.entries({scoring:"reason",feasibility:"feasibility",counterplay:"reply",fallback:"fallback"})){
    axes[key]={level:key==="feasibility"?"partial":"sound",quote:fields[field],feedback:"Compare distances at scoring."};
  }
  return {axes,alternative:"Keep a second group near home.",trigger:"If the screen gets removed.",tradeoff:"One less option on the flank.",question:"Which route is open?"};
}
test("a good move can have weak counterplay, followed by a new position and a separate retry",()=>{
  const {w,load,P,R,q,submit,el}=init();
  try{
    assert.equal(el.querySelectorAll("fieldset[data-axis]").length,4);
    assert.equal(q("[data-plan-result]"),null);
    const keys=w.WHReasoningCases.forDrill(P.cases(c)[0],c);
    for(const k of keys){
      const index=k.options.findIndex(o=>o.ok===(k.key!=="counterplay"));
      q('[name=plan-'+k.key+'][value="'+index+'"]').click();
      assert.ok(!el.textContent.includes(k.options[index].why));
    }
    q("[name=confidence]").value="90";submit(0);
    assert.match(q(".pip-feedback").textContent,/met the goal/);
    assert.match(q("[data-plan-result]").textContent,/Revisit counterplay.*3 of 4/);
    const first=P.history("40k");
    assert.equal(first[0].ok,true);
    assert.equal(R.focus(first),"counterplay");
    assert.match(q("[data-progress]").textContent,/still missed at least one/);
    first[0].checks[2].ok=true;
    assert.equal(P.history("40k")[0].checks[2].ok,false,"snapshot is independent");
    assert.equal(q("[data-test-focus]").hidden,false);
    q("[data-test-focus]").click();
    assert.match(q(".pip-drill h3").textContent,/two lanes/);
    assert.equal(q("[data-plan]"),null);
    assert.equal(q(".pip-feedback"),null);
    submit(1);q("[data-retry]").click();submit(0);
    const rows=P.history("40k");
    assert.equal(rows[1].retry,false);
    assert.equal(rows[2].retry,true);
    assert.equal(R.focus(rows),"");
    assert.deepEqual([...q("[data-progress] tbody tr:nth-child(3)").querySelectorAll("td")].map(x=>x.textContent),["0 / 1","—","0 / 1","1 / 1"]);
    load("practice");
    assert.equal(w.WHPractice.history("40k")[2].focus,"counterplay");
    assert.equal(w.WHPractice.history("aos").length,0);
  }finally{w.close();}
});
test("skips stay open and a written review is pinned to the original choice across retries",async()=>{
  const {w,P,R,q,submit}=init();
  try{
    let sent;
    w.askFor=async()=>({json:async text=>{sent=JSON.parse(text.split("\n").at(-1)); return review();}});
    for(const [name,text] of Object.entries(fields))q("[name="+name+"]").value=text;
    q('[data-axis=scoring] input').click();
    submit(1);
    assert.match(q("[data-plan-result]").textContent,/3 skipped/);
    assert.equal(sent,undefined);
    q('[name=reason]').value="New information after the fact";
    q("[data-critique]").click();await tick();
    assert.equal(sent.reason,fields.reason);
    assert.equal(sent.choice,P.cases(c)[0].choices[1]);
    assert.doesNotMatch(JSON.stringify(sent),/Stay for 8 VP|New information|answer|assessment/);
    assert.match(q("[data-critique-result]").textContent,/One less option/);
    const [one]=P.history("40k");
    assert.ok(one.review);
    assert.equal(one.ok,false);
    q("[data-retry]").click();submit(0);
    const retry=P.history("40k")[1];
    assert.ok(retry.attemptId!==one.attemptId);
    assert.equal(retry.review,undefined);
    assert.equal(P.attachReview("40k",retry.attemptId,review()).saved,false);
    assert.equal(P.attachReview("40k",one.attemptId,review()).saved,false);
    assert.equal(P.attachReview("aos",one.attemptId,review()).saved,false);
    assert.equal(R.accepted({...review(),tradeoff:"<iframe>bad</iframe>"},one),null);
    assert.equal(q("[data-critique]"),null);
    assert.match(P.progressHTML("40k",true),/data-practice-target/);
    w.benchmarkMode=()=>true;
    assert.equal(P.progressHTML("40k",true),"");
    assert.equal(P.attachReview("40k",one.attemptId,review()).saved,false);
  }finally{w.close();}
});
test("a late critique is discarded after leaving the position",async()=>{
  const {w,P,q,submit}=init();
  try{
    let finish,signal;
    w.askFor=async()=>({json:async(text,opts)=>{signal=opts.signal;return new Promise(resolve=>{finish=resolve;});}});
    for(const [name,text] of Object.entries(fields))q("[name="+name+"]").value=text;
    submit(0);q("[data-critique]").click();await tick();
    q("[data-retry]").click();await tick();
    assert.equal(signal.aborted,true);
    finish(review());await tick();
    assert.equal(P.history("40k")[0].review,undefined);
    assert.equal(q("[data-critique-result]"),null);
  }finally{w.close();}
});
