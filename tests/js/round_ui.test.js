// Mount the real local scripts in page order. Leave the online assistant,
// catalog fetch and unrelated application boot out of this exercise.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs");
const {JSDOM,VirtualConsole}=require("jsdom");
const {unit,wpn}=require("./fixtures/ab_roster.js"),aos=require("./fixtures/aos_roster.js");
const source=file=>fs.readFileSync(require.resolve("../../web/"+file),"utf8");
const scripts=[...source("index.html").matchAll(/<script src="([^"]+\.js)"><\/script>/g)]
  .map(m=>m[1]).filter(f=>!f.includes(":")).map(source);
function setup(paired=false){
  const row=(name,n)=>({models:n,unit:unit(name,{n,W:2,Sv:4,M:7,OC:2,pts:n*40,weapons:[
    wpn("Club",{melee:true,A:2,BS:3}),wpn("Bolt",{range:72,A:2,BS:3})
  ]})});
  const roster=(...found)=>({game:"40k",match:{found},rules:{},names:""});
  return {game:"40k",side:"A",first:"own",setup:{lay:"Tipping Point, map 1"},
    deck:require("../../web/missions_40k.json"),ownMission:"Battlefield Dominance",enemyMission:"Battlefield Dominance",
    before:roster(row("Meganobz",3),row("Guard",1)),after:paired?roster(row("Meganobz",5),row("Guard",1)):null,
    enemy:roster(row("Wraiths",3),row("Watch <unit>",1))};
}
function mount(t,o=setup()){
  const errors=[],log=new VirtualConsole();
  log.on("jsdomError",e=>errors.push(e.detail?.stack||e.message));
  const dom=new JSDOM('<div id="host"></div>',{runScripts:"dangerously",url:"https://pip.invalid/",virtualConsole:log});
  const w=dom.window,d=w.document,host=d.querySelector("#host");
  t.after(()=>{w.close();assert.deepEqual(errors,[]);});
  for(const text of scripts){
    const s=d.createElement("script");
    s.textContent=text;d.body.appendChild(s);
  }
  const timers=new Map();
  let serial=0;
  w.setTimeout=(f,ms)=>{timers.set(++serial,{f,ms});return serial;};
  w.clearTimeout=k=>timers.delete(k);
  async function tick(){
    const [key,v]=timers.entries().next().value;
    timers.delete(key);v.f();
    await Promise.resolve();
  }
  async function finish(){
    // Each automatic run yields before calculating a turn. Flush only the
    // scheduled work, without depending on the speed of the machine.
    for(let i=0;timers.size&&i<80;i++)await tick();
    assert.equal(timers.size,0);
  }
  const q=sel=>host.querySelector(sel),all=sel=>Array.from(host.querySelectorAll(sel));
  const get=k=>q('[data-round="'+k+'"]'),click=k=>get(k).click(),text=k=>get(k).textContent;
  const change=(k,value,type="change")=>{
    const el=get(k);
    el.value=String(value);
    el.dispatchEvent(new w.Event(type,{bubbles:true}));
  };
  const ui=w.WHRoundUI.mount(host,o);
  if(ui)q("[data-round-panel]").open=true;
  return {w,host,o,ui,get,click,q,all,text,change,tick,finish,timers};
}

test("deployment, stepping, replay and selecting a group from the map or menu",async t=>{
  const {w,get,click,text,q,all,change,timers,tick}=mount(t);
  assert.equal(get("layout").value,"Tipping Point");
  assert.ok(get("terrain").value.trim());
  change("terrain","");
  click("deploy");
  assert.equal(get("viewer").hidden,false,text("status"));
  assert.equal(text("current"),"Deployment");
  assert.equal(all("[data-step]").length,1);
  assert.equal(get("back").disabled,true);
  assert.equal(get("replay").disabled,true);
  assert.equal(all("[data-round-unit]").length,4);
  q('[data-round-unit="B2"]').dispatchEvent(new w.MouseEvent("click",{bubbles:true}));
  assert.equal(get("focus").value,"B2");
  assert.match(q(".pip-follow").textContent,/Watch <unit>/);
  assert.equal(q("unit"),null);
  q('[data-round-unit="A2"]').dispatchEvent(new w.KeyboardEvent("keydown",{key:"Enter",bubbles:true}));
  assert.equal(get("focus").value,"A2");
  assert.equal(get("unit").value,"A2");
  change("focus","A1");
  assert.equal(q('[data-round-unit="A1"]').getAttribute("aria-pressed"),"true");
  click("next");
  assert.match(text("current"),/Round 1.*Your turn/);
  assert.ok(q('[data-route="A1"]'));
  const step=text("stage");
  click("back");
  assert.equal(text("current"),"Deployment");
  click("next");
  assert.equal(text("stage"),step);
  assert.equal(all("[data-step]").length,2);
  click("next");
  assert.match(text("current"),/Round 1.*Opponent/);
  click("replay");
  assert.equal(text("current"),"Deployment");
  assert.equal(text("replay"),"Pause");
  await tick();
  assert.equal(text("stage"),step);
  click("replay");
  assert.equal(timers.size,0);
  for(let i=1;i<10;i++)click("next");
  assert.equal(all("[data-step]").length,11);
  assert.equal(get("next").disabled,true);
  assert.match(text("current"),/Round 5.*Opponent/);
});
test("the five-round result matches manual stepping and an alternate order uses the same opening",async t=>{
  const {get,click,text,q,all,change,finish}=mount(t);
  change("terrain","");
  click("deploy");
  for(let i=0;i<10;i++)click("next");
  const manual=text("totals");
  click("run");await finish();
  assert.match(text("status"),/Five rounds complete/);
  assert.equal(text("totals"),manual);
  assert.equal(all("[data-step]").length,11);
  assert.equal(get("next").disabled,true);
  change("unit","A1");change("round",1);change("goal","hold");
  click("rerun");await finish();
  assert.match(text("status"),/A1.*round 1.*hold/);
  assert.equal(all("[data-build]").length,2);
  assert.match(text("totals"),/Your order vs automatic/);
  q('[data-step="1"]').click();
  assert.ok(q('[data-route="A1"]'));
  q('[data-build="1"]').click();
  assert.equal(q('[data-route="A1"]'),null);
  assert.match(q(".pip-follow").textContent,/Your order/);
  change("goal","M4");
  assert.match(text("status"),/Order changed/);
  assert.equal(all("[data-build]").length,0);
  assert.ok(q('[data-route="A1"]'));
  click("rerun");await finish();
  q('[data-step="1"]').click();q('[data-build="1"]').click();
  assert.match(q(".pip-follow").textContent,/Your order.*M4/);
  click("clear");await finish();
  assert.equal(text("totals"),manual);
  assert.equal(all("[data-build]").length,0);
});
test("current and edited builds share a timeline and show the right group sizes on each map",async t=>{
  const o=setup(true);
  o.after.match.found.reverse();
  const original=JSON.stringify(o);
  const {get,click,text,q,all,change,finish}=mount(t,o);
  assert.equal(get("rerun"),null);
  change("terrain","");change("first","enemy");
  click("run");await finish();
  assert.match(text("status"),/Five rounds complete/);
  assert.equal(all("[data-step]").length,11);
  assert.match(text("totals"),/Edited vs current/);
  assert.equal(all(".pip-tally").length,2);
  assert.match(text("current"),/Round 5.*Your turn/);
  const rows=get("totals").querySelectorAll("tbody tr");
  assert.equal(rows.length,10);
  const firstChange=Array.from(rows).find(r=>r.cells[1].textContent!==r.cells[2].textContent);
  assert.ok(firstChange);
  const turn=firstChange.querySelector("button").dataset.jump;
  const jump=get("totals").querySelector(":scope > button[data-jump]");
  assert.equal(jump.dataset.jump,turn);
  jump.click();
  assert.equal(q('[data-step][aria-pressed="true"]').dataset.step,turn);
  assert.equal(get("totals").querySelectorAll("tbody tr").length,Number(turn));
  q('[data-step="0"]').click();
  assert.match(q(".pip-follow").textContent,/Meganobz\s*3 models/);
  q('[data-build="1"]').click();
  assert.equal(get("focus").value,"A2");
  assert.match(q(".pip-follow").textContent,/Meganobz\s*5 models/);
  q('[data-step="10"]').click();
  change("focus","A1");
  const critical=q(".pip-follow [data-jump]");
  assert.match(critical.textContent,/M2/);
  critical.click();
  assert.match(text("current"),/Round 1.*Opponent/);
  assert.equal(q('[data-build="1"]').getAttribute("aria-pressed"),"true");
  assert.equal(JSON.stringify(o),original);
});
test("new inputs reject expired async results, including a replacement deployment and a stale matchup",async t=>{
  let active=true;
  const {get,click,text,q,all,change,tick,finish}=mount(t,{...setup(true),active:()=>active});
  click("run");await tick();
  change("seed",49,"input");
  await finish();
  assert.equal(text("status"),"");
  assert.equal(get("viewer").hidden,true);
  assert.equal(text("stage"),"");
  click("run");
  change("seed",50,"input");click("deploy");
  await finish();
  assert.match(text("status"),/Deployed.*Seed 50/);
  assert.equal(all("[data-step]").length,1);
  click("effects");
  assert.equal(get("viewer").hidden,true);
  change("terrain","");change("layout","Dawn of War");
  assert.ok(get("terrain").value.length);
  click("deploy");assert.ok(q("[data-ruin]"));
  click("run");await tick();active=false;await finish();
  assert.equal(get("viewer").hidden,true);
  assert.equal(text("stage"),"");
  assert.equal(text("status"),"");
});
test("invalid terrain and seeds leave no playable map and restoring the preset recovers",async t=>{
  const {click,text,get,change,q,finish}=mount(t);
  click("deploy");
  for(const [value,re] of [["1 2 3 4\n1 2 3",/row 2/],["21,29,2,2",/marker/],["2 4 999 1",/table/],["2,4,0,1",/table/]]){
    change("terrain",value,"input");click("run");await finish();
    assert.match(text("status"),re);
    assert.equal(get("viewer").hidden,true);
    assert.equal(q("svg"),null);
  }
  click("preset");change("seed",-3);click("deploy");
  assert.match(text("status"),/seed/i);
  change("seed",12);click("deploy");
  assert.ok(q("[data-ruin]"));
  assert.equal(get("viewer").hidden,false);
});
test("AoS keeps its battleplan, side B perspective and incomplete tactic score",async t=>{
  const team=(rules,unit,n)=>({game:"aos",match:{found:[{unit,models:n}]},rules,names:""});
  const {get,click,text,all,finish}=mount(t,{game:"aos",first:"enemy",side:"B",deck:require("../../web/missions_aos.json"),
    ownMission:"Into the Fire",enemyMission:"Into the Fire",before:team(aos.rulesA,aos.knights,5),enemy:team(aos.rulesB,aos.spearmen,5)});
  assert.equal(get("layout").options.length,12);
  // AoS reserve arrivals (2026-12-19): opt-in, with the earliest arrival round (default 2).
  assert.equal(get("ingress").checked,false);
  assert.equal(get("reserveRound").value,"2");
  assert.equal(get("layout").value,"Into the Fire");
  click("run");await finish();
  assert.match(text("totals"),/Partial score/);
  assert.match(text("stage"),/Into the Fire/);
  assert.equal(all("[data-step]")[1].textContent,"1A");
  assert.equal(all("[data-step]")[10].textContent,"5B");
});
test("M4: two AoS lists with a partial score show no VP difference",async t=>{
  const team=(rules,unit,n)=>({game:"aos",match:{found:[{unit,models:n}]},rules,names:""});
  const {click,text,finish}=mount(t,{game:"aos",first:"enemy",side:"B",deck:require("../../web/missions_aos.json"),
    ownMission:"Into the Fire",enemyMission:"Into the Fire",before:team(aos.rulesA,aos.knights,5),after:team(aos.rulesA,aos.knights,10),enemy:team(aos.rulesB,aos.spearmen,5)});
  click("run");await finish();
  assert.match(text("totals"),/Partial score/);assert.match(text("totals"),/ vs /);
  assert.match(text("totals"),/VP difference not shown/);assert.doesNotMatch(text("totals"),/VP for you/);
});
test("M9: replay without one of your AoS commands, same dice, side by side",async t=>{
  const team=(rules,...found)=>({game:"aos",match:{found},rules,names:""});
  const o={game:"aos",first:"own",side:"A",deck:require("../../web/missions_aos.json"),ownMission:"Into the Fire",enemyMission:"Into the Fire",
    before:team(aos.rulesA,{unit:aos.knights,models:5},{unit:aos.lord,models:1}),enemy:team(aos.rulesB,{unit:aos.spearmen,models:5},{unit:aos.beast,models:1})};
  let found=null;
  for(let seed=1;seed<=12&&!found;seed++){
    const m=mount(t,o);m.change("seed",seed);m.click("run");await m.finish();
    for(let i=1;i<=10;i++){m.all("[data-step]")[i].click();if(m.q('[data-round="decline"]')){found=m;break;}}
  }
  assert.ok(found,"a turn with one of your commands");
  const {q,all,finish,text}=found,btn=q('[data-round="decline"]'),cmd=btn.dataset.cmd,turn=+btn.dataset.turn;
  btn.click();await finish();
  assert.match(text("status"),new RegExp("Replayed the same dice without your "+cmd+" in turn "+turn));
  assert.equal(all("[data-build]").length,2);assert.match(all("[data-build]")[1].textContent,new RegExp("Without "+cmd));
  assert.equal(q('[data-round="decline"]'),null,"no nested decisions while comparing");
  all("[data-build]")[1].click();
  assert.match(q("[data-round-decisions]")?.textContent||text("stage"),new RegExp(cmd+" · declined|Command"));
});
test("40K reserves can enter from the edge in round two only when explicitly enabled",t=>{
  const o=setup();
  o.before.match.found.push({models:1,unit:unit("Reserve",{n:1}),deploy:{kind:"reserves"}});
  const {q,get,click,change}=mount(t,o);
  change("terrain","");
  const placed=()=>!!q('[data-round-unit="A3"]');
  assert.equal(get("ingress").checked,false);
  click("deploy");
  for(let i=1;i<=3;i++)click("next");
  assert.equal(placed(),false);
  click("ingress");
  assert.equal(get("viewer").hidden,true);
  click("deploy");change("focus","A3");
  assert.match(q(".pip-follow").textContent,/In reserve/);
  for(let i=1;i<=2;i++){
    click("next");assert.equal(placed(),false);
  }
  click("next");
  assert.ok(placed());
  assert.match(q(".pip-follow").textContent,/edge/);
  click("back");
  assert.equal(placed(),false);
});
test("benchmark mode removes the panel and cancels pending practice",async t=>{
  const {w,host,get,click,finish}=mount(t);
  click("run");w.benchmarkMode=()=>true;
  await finish();
  assert.equal(get("viewer").hidden,true);
  assert.equal(w.WHRoundUI.mount(host,setup()),undefined);
  assert.equal(host.childElementCount,0);
  w.benchmarkMode=()=>false;
  for(const patch of [{benchmark:true},{setup:{benchmark:true}}]){
    assert.equal(w.WHRoundUI.mount(host,{...setup(),...patch}),undefined);
    assert.equal(host.childElementCount,0);
  }
});

test("same-dice rapid and tactical exits can be inspected by passenger without changing the matchup",async t=>{
  const o=setup(),[passenger,anchor]=o.before.match.found;
  o.before.faction="Orks";
  passenger.unit.keywords=["Orks","Infantry","Mega Armour"];
  const truck={unit:unit("Trukk",{n:1,M:12,W:30,kw:["Orks","Transport","Vehicle"]}),models:1};
  o.before.match.found=[passenger,truck,anchor];
  const {get,click,text,q,change,finish}=mount(t,o);
  assert.ok(get("delivery").hidden);
  assert.ok(get("shock").checked);
  change("terrain","");
  change("carrier","A2");
  change("passenger","A1");
  assert.match(text("seatCheck"),/Fits/);
  assert.equal(get("delivery").hidden,false);
  click("delivery");await finish();
  assert.match(text("status"),/Comparing exit timing/);
  assert.match(text("totals"),/Rapid R1/);
  assert.match(text("totals"),/Tactical R2/);
  assert.match(text("totals"),/When did the passengers matter/);
  assert.equal(get("focus").value,"A1");
  change("focus","B1");
  q('[data-ride="1"]').click();
  assert.equal(get("focus").value,"A1");
  assert.equal(q('[data-build="1"]').getAttribute("aria-pressed"),"true");
  assert.match(text("stage"),/Core CP left/);
  assert.match(q(".pip-follow").textContent,/exit/i);
  q('[data-step="0"]').click();
  assert.match(q(".pip-follow").textContent,/Aboard A2/);
  assert.equal(q('[data-round-unit="A1"]'),null);
  change("intervention","leap");
  assert.equal(get("viewer").hidden,true);
  change("carrier","");
  assert.equal(get("delivery").hidden,true);
  assert.equal(get("passenger").value,"");
  assert.equal(o.before.match.found[0].deploy,undefined);
});

test("six pairs replay both openings using the displayed seeds and matching the changed group across builds",async t=>{
  const o=setup(true);o.after.match.found.reverse();
  const {get,click,text,q,change,finish,all}=mount(t,o);
  assert.ok(!get("study").hidden);
  assert.equal(get("plan").value,"builds");
  change("first","enemy");change("terrain","");change("seed",999999999);
  click("batch");await finish();
  assert.equal(get("studyPair").options.length,6);
  assert.equal(get("studyUnit").selectedOptions[0].textContent.includes("Meganobz"),true);
  assert.match(text("studyStats"),/3 models/);assert.match(text("studyStats"),/5 models/);
  assert.match(text("status"),/pair 1 of 6.*opponent first.*seed 999999999/);
  assert.ok(get("cancel").hidden);
  const opening=text("totals");
  for(const [i,first] of ["Opponent","Your"].entries()){
    change("studyPair",i+2);
    assert.match(text("status"),/seed 0/);
    assert.equal(get("focus").value,"A1");
    q('[data-step="1"]').click();
    assert.match(text("current"),new RegExp(first));
    q('[data-build="1"]').click();
    assert.equal(get("focus").value,"A2");
  }
  change("studyPair",0);
  assert.equal(text("totals"),opening);
  assert.equal(get("seed").value,"999999999");
  const selected=Array.from(get("studyUnit").options).find(x=>x.textContent.includes("<unit>"));
  change("studyUnit",selected.value);
  assert.equal(get("focus").value,"B2");
  assert.ok(!q("unit"));
  change("studyPair",1);
  assert.equal(get("focus").value,"B2");
  assert.match(text("studyOutput"),/Watch <unit>/);
  assert.equal(all("[data-step]").length,11);
  change("terrain","12, 10, 1, 2");
  assert.equal(text("studyOutput"),"");
  assert.equal(text("totals"),"");
});

test("a cancelled, changed or superseded practice comparison never publishes partial results",async t=>{
  const {get,click,change,text,tick,finish,w}=mount(t);
  click("batch");await tick();assert.equal(get("cancel").hidden,false);
  click("cancel");await finish();
  assert.match(text("status"),/stopped/);
  assert.equal(text("studyOutput"),"");
  click("batch");await tick();change("plan","fray");await finish();
  assert.equal(get("viewer").hidden,true);
  click("batch");await tick();click("deploy");await finish();
  assert.match(text("status"),/Deployed/);
  assert.equal(get("studyPair"),null);
  click("batch");await tick();w.benchmarkMode=()=>true;await finish();
  assert.ok(get("viewer").hidden);
  assert.equal(get("studyPair"),null);
  assert.equal(text("studyOutput"),"");
  assert.equal(text("status"),"");
  w.benchmarkMode=()=>false;
  change("seed",-2);click("batch");await finish();
  assert.match(text("status"),/seed/);
  assert.equal(get("studyPair"),null);
});

test("orders and CP exercises retain the selected settings and allow a fresh replay",async t=>{
  const {get,click,change,text,finish}=mount(t);
  change("intervention","leap");change("plan","fray");
  click("once");await finish();
  assert.match(text("status"),/opponent keeps Leap/);
  assert.match(text("totals"),/Into the Fray vs yours off/);
  change("unit","A2");change("round",2);change("goal","M4");
  click("batchOrder");await finish();
  assert.match(text("studyOutput"),/A2.*round 2.*M4/);
  assert.match(text("studyOutput"),/Followed in \d\/6/);
  assert.equal(get("focus").value,"A2");
  assert.equal(get("unit").value,"A2");
  assert.equal(get("round").value,"2");
  assert.equal(get("intervention").value,"leap");
  change("goal","hold");
  assert.match(text("status"),/Order changed/);
  assert.equal(get("studyPair"),null);
  click("rerun");await finish();
  assert.match(text("status"),/round 2.*hold/);
});

test("incomplete battleplans keep scores open in the six-pair review",async t=>{
  const team=(rules,unit,n)=>({game:"aos",match:{found:[{unit,models:n}]},rules,names:""});
  const {get,click,text,finish}=mount(t,{game:"aos",first:"enemy",side:"B",deck:require("../../web/missions_aos.json"),
    ownMission:"Into the Fire",before:team(aos.rulesA,aos.knights,5),enemy:team(aos.rulesB,aos.spearmen,5)});
  assert.ok(get("study").hidden);
  click("deploy");click("batchOrder");await finish();
  assert.ok(get("studyPair"),text("status"));
  assert.match(text("studyOutput"),/6 of 6 pairs had incomplete/);
  assert.match(text("studyOutput"),/No complete scores/);
  assert.doesNotMatch(text("studyOutput"),/Unchanged in all|Higher in|Bravery|intervened/);
  assert.match(text("studyStats"),/Survived round 3/);
});

test("the other opening reuses the same seed, step, group and plan, and the event link finds the actual exit",async t=>{
  const o=setup(),[riders]=o.before.match.found;
  riders.unit.keywords=["Orks","Infantry","Mega Armour"];
  const truck={models:1,unit:unit("Trukk",{n:1,M:11,W:24,kw:["Orks","Transport","Vehicle"]})};
  o.before.faction="Orks";o.before.match.found.push(truck,structuredClone(truck));
  const {get,click,text,q,finish,change}=mount(t,o);
  change("terrain","");change("carrier","A3");change("passenger","A1");
  assert.ok(Array.from(get("plan").options).some(x=>x.value==="foot"));
  change("plan","carrier:A4");change("exitMode","rapid");change("exitRound",1);
  assert.equal(get("plan").value,"carrier:A4");
  click("batch");await finish();
  assert.match(text("studyOutput"),/A4 compared with A3/);
  assert.match(text("opening"),/seed 41.*going first.*going second/);
  assert.equal(get("moment").hidden,false);
  click("moment");
  assert.equal(get("focus").value,"A1");
  assert.match(q(".pip-follow").textContent,/exit from A4/);
  assert.equal(q('[data-build="1"]').getAttribute("aria-pressed"),"true");
  const current=q('[data-step][aria-pressed="true"]').dataset.step;
  click("swapFirst");
  assert.equal(get("studyPair").value,"1");
  assert.match(text("status"),/opponent first.*seed 41/);
  assert.equal(get("focus").value,"A1");
  assert.equal(q('[data-build="1"]').getAttribute("aria-pressed"),"true");
  assert.equal(q('[data-step][aria-pressed="true"]').dataset.step,current);
  click("swapFirst");
  assert.equal(get("studyPair").value,"0");
  assert.match(q(".pip-follow").textContent,/exit from A4/);
  change("studyPair",4);
  click("swapFirst");
  assert.equal(get("studyPair").value,"5");
  assert.match(text("opening"),/seed 43/);
  assert.equal(get("seed").value,"41");
});

test("plan first asks before your turn, shows the automatic move beside yours and can test it",async t=>{
  const {get,click,text,q,finish}=mount(t);
  click("deploy");
  get("planFirst").checked=true;
  click("next");
  assert.equal(get("planAsk").hidden,false);
  assert.match(text("planAsk"),/Plan first · round 1/);
  assert.match(text("current"),/Deployment/,"the turn is not shown before the plan");
  const goal=get("planGoal");goal.value="hold";
  click("planShow");
  assert.match(text("current"),/Round 1 · Your turn/);
  assert.match(text("planAsk"),/Your plan: hold position\. Automatic plan: (hold position\. They agree|approach \S+\. They differ)/);
  const differs=/They differ/.test(text("planAsk"));
  // The opponent's turn is not asked about.
  click("next");
  assert.equal(get("planAsk").hidden,true);
  assert.match(text("current"),/Opponent’s turn/);
  // Skip still advances.
  click("next");
  assert.equal(get("planAsk").hidden,false);
  click("planSkip");
  assert.match(text("current"),/Round 2 · Your turn/);
  if(differs){
    click("back");click("back");click("back");
    get("planFirst").checked=true;click("next");get("planGoal").value="hold";click("planShow");
    assert.ok(get("planTest"));
    click("planTest");await finish();
    assert.equal(get("try").open,true);
    assert.equal(get("goal").value,"hold");
  }
});
