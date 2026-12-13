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
    for(let i=0;timers.size&&i<25;i++)await tick();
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
  assert.equal(get("ingress"),null);
  assert.equal(get("layout").value,"Into the Fire");
  click("run");await finish();
  assert.match(text("totals"),/Partial score/);
  assert.match(text("stage"),/Into the Fire/);
  assert.equal(all("[data-step]")[1].textContent,"1A");
  assert.equal(all("[data-step]")[10].textContent,"5B");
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
