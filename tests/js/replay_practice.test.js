/* Round-trip a synthetic locked plan and rehearse an extracted report.
 * jsdom uses only fixture data and a memory-backed forecast store. */
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom"), {webcrypto} = require("node:crypto");
const read = name => fs.readFileSync(path.join(__dirname, "../../web", name), "utf8");
const html = read("index.html");
const game = {
  game:"40k", id:"LEAK-title", title:"LEAK-title", deployment:"LEAK-context", decisive:["LEAK-late"], round_vp:[{round:1,a:33,b:12}],
  armies:{A:{faction:"Orks"},B:{faction:"Necrons"}}, final:{a:81,b:79,note:"LEAK-concession",verified:true},
  events:[
    {side:"B",round:1,phase:"Shooting",unit:"Immortals",event:"LEAK-past-prose",result:"LEAK-past"},
    {side:"A",round:1,phase:"Fight",unit:"LEAK-actor",event:"LEAK-title"},
    {side:"A",round:2,phase:"Movement",unit:"Boyz",event:"Commit Boyz",result:"Gain centre",target:"Wraiths"},
    {side:"B",round:3,phase:"Fight",unit:"Immortals",event:"LEAK-future"}
  ],
  destroyed:[{side:"A",round:2,unit:"Boyz"},{side:"A",round:3,unit:"Warboss"}],
  reserves:[{side:"B",unit:"Hexmark",arrived_round:1}]
};
async function test(width) {
  const dom=new JSDOM(html,{url:"https://example.invalid",runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window, $=s=>w.document.querySelector(s);
  Object.defineProperty(w,"innerWidth",{value:width});
  Object.defineProperty(w,"crypto",{value:webcrypto});
  const saved=[];
  const setup={fa:"Orks",fb:"Necrons",da:"First + Second",db:"Dynasty",la:"Boyz",lb:"Immortals",ma:"Take and Hold",mb:"Take and Hold",ska:"low",skb:"strong",ra:"On board",rb:"Reserve",ft:"B",lay:"A",benchmark:true};
  const controls=["fa","fb","ma","mb"];
  for (const key of controls) $("#"+key).add(new w.Option(setup[key],setup[key]));
  const database={
    doc:()=>({set:async f=>saved.push(f)}),
    collection:()=>({onSnapshot:cb=>cb({docs:[]})})
  };
  let missionCalls=0;
  Object.assign(w,{$,TextEncoder,claude:{use:type=>{assert.equal(type,"db");return database;}},
    GAME:"40k",IDX:{"40k":{last_update:"december"}},UR:{},GP:null,ATTACH:{a:{"Boss#1":"Boyz#2"},b:{}},LASTLIST:{a:"old",b:"old"},
    esc:x=>String(x).replace(/</g,"&lt;"),norm:x=>String(x).toLowerCase(),pct:x=>x==null?"?":Math.round(100*x)+"%",
    armyList:()=>["Orks","Necrons"],rulesFor:async f=>({units:(f==="Orks"?["Boyz","Warboss"]:["Immortals","Hexmark"]).map(name=>({name}))}),
    state:()=>({...Object.fromEntries(Object.keys(setup).filter(x=>x!=="benchmark").map(k=>[k,$("#"+k).value])),benchmark:w.benchmarkMode()}),
    benchmarkMode:()=>$("#benchmark-mode").checked,fillDets:async(el,army,val)=>{el.value=val;},setMission:(el,val)=>{el.value=val;},
    refreshMatches:async()=>{},render:()=>w.syncReplayPractice(),matchKey:s=>JSON.stringify(s),missionStatus:()=>missionCalls++,
    WHMarkdown:{html:x=>x},DOMPurify:{sanitize:x=>x},marked:{parse:x=>x}
  });
  for(const f of ["game_stepper.js","forecast_ledger.js","move_candidates.js","engagement.js","replay_practice.js","practice.js"])w.eval(read(f));
  w.eval(read("app2.js")+`
    window.testHooks={openForecast,lockForecast,initApp2,syncReplayPractice,
      getPlan:()=>PLAN, initPlan:p=>{PLAN=p;buildItems();}, forecasts:rows=>FORECASTS=rows,
      records:rows=>{GAMES=rows;renderGames();}, stats:()=>ledgerStats().rows.length};
    window.syncReplayPractice=syncReplayPractice;`);
  const hooks=w.testHooks;
  hooks.initApp2();
  await new Promise(r=>setImmediate(r));
  const original={
    setup, game:"40k",created:"then",analysis:"original analysis",forecast:{p_a:.59,p_b:.41,source:"Pip, rules-only judgement"},
    evidence:{packet:{schema_version:1,prompt_version:"archived",provenance:{rule:"v1"},limitations:[]},prompt_sha256:"abcd"},
    ranked_moves:[{round:2,side:"A",decision:"Where",options:[{move:"Staged",p:.66,recommended:true,why:"Protect"}]}],
    ranked_check:{flags:[{text:"Caution",where:"Deploy"}]},rules_in_play:{flags:[]},army_breakdown:{flags:[]},
    game_plans:{A:{plan:"set up"},B:{plan:"defend"}},
    predictions:[{id:"p",statement:"Could happen",probability:.71}],moves:[{round:1,side:"A",unit:"Boyz",action:"Move"}]
  };
  hooks.initPlan(original);await hooks.lockForecast();
  assert.equal(saved.length,1);
  const record=saved[0],snapshot=JSON.stringify(record);
  hooks.forecasts(saved);w.ATTACH={a:{},b:{bad:"value"}};
  await hooks.openForecast(record.id);
  const plan=hooks.getPlan();
  assert.equal(w.ATTACH.a["Boss#1"],"Boyz#2");
  assert.equal(w.ATTACH.b.bad,undefined);
  assert.equal(JSON.stringify(plan.ranked_moves),JSON.stringify(original.ranked_moves));
  assert.equal(plan.evidence.prompt_sha256,"abcd");assert.equal(w.GP.A.plan,"set up");
  assert.match($("#rk-body").textContent,/Staged/);assert.match($("#rk-check").textContent,/Caution/);
  assert.match($("#pred-body").textContent,/71%/);assert.match($("#plan-status").textContent,/archived/);
  assert.equal($("#benchmark-mode").checked,true);assert.equal($("#ska").value,"low");assert.equal($("#skb").value,"strong");
  assert.equal($("#game-practice").hidden,true);assert.equal($("#player-history").hidden,true);
  assert.equal(missionCalls,1);assert.equal(JSON.stringify(record),snapshot);
  await hooks.lockForecast();assert.equal(saved.length,1,"a reopened plan cannot be relocked");
  const legacy={id:"old",game:"40k",setup:{fa:"Orks",fb:"Necrons"},predictions:[{id:"only",probability:.58,conditional_attack_probability:.3}]};
  hooks.forecasts([legacy]); await hooks.openForecast("old");
  assert.equal($("#ranked").hidden,true);assert.equal($("#coach").hidden,true);assert.equal($("#benchmark-mode").checked,false);
  assert.equal($("#ska").value,"");assert.equal(w.GP,null);
  assert.match($("#plan-status").textContent,/Unknown/);assert.match($("#pred-body").textContent,/30%/);
  assert.equal($("#game-practice").hidden,false);assert.equal($("#game-archive").open,false);
  const q=k=>$('#game-practice [data-r="'+k+'"]');
  const run=async()=>{q("start").click(); await new Promise(r=>setImmediate(r));};
  const answer=()=>{
    for(const id of ["choice","reason","reply","fallback"])q(id).value="my "+id;
    q("answer").querySelector("button").click();
  };
  hooks.records([game,{...game,game:"aos"}]);
  assert.equal(q("game").options.length,2);
  q("game").value="0";q("game").dispatchEvent(new w.Event("change"));
  q("round").value="2";q("phase").value="Movement";await run();
  const pre=$("#game-practice").innerHTML;
  assert.match(pre,/Immortals/);assert.match(pre,/Hexmark/);
  assert.doesNotMatch(pre,/LEAK|Boyz|Wraiths|Warboss|Gain centre|81–79/);
  answer();
  assert.match(q("feedback").textContent,/Gain centre/);assert.match(q("feedback").textContent,/81–79/);
  assert.match(q("feedback").textContent,/Pip’s practice cue/);
  q("assessment").value="retry"; q("save").click();
  assert.equal(hooks.stats(),0);assert.equal(w.WHPractice.history("40k")[0].ok,false);
  assert.doesNotMatch(JSON.stringify(w.WHPractice.history("40k")),/LEAK|Gain centre/);
  assert.match($("#player-log").textContent,/my reply/);
  await run();answer();q("save").click();assert.equal(w.WHPractice.history("40k")[1].retry,true);
  q("game").value="";q("game").dispatchEvent(new w.Event("change"));
  assert.equal(q("feedback"),null);q("position").value="Own position";await run();answer();q("save").click();
  assert.equal(w.WHPractice.history("40k")[2].source,"manual");
  assert.equal(w.WHPractice.history("40k")[2].ok,null);
  assert.equal(saved.length,1,"no practice write to the remote store");
  $("#benchmark-mode").checked=true;hooks.syncReplayPractice();
  assert.equal($("#game-practice").textContent,"");assert.equal($("#player-log").textContent,"");
  dom.window.close();
}
(async()=>{
  for (const width of [400,1280])await test(width);
  console.log("Locked forecast round trip, cutoff isolation and local practice recording passed");
})().catch(e=>{console.error(e);process.exitCode=1;});
