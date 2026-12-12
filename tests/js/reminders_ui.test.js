// Synthetic detachment names use public examples. Ability text here is invented for testing.
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const read = name => fs.readFileSync(path.join(__dirname, "../../web", name), "utf8");
const R = require("./fixtures/aos_roster.js");
const ListParse = require("../../web/listparse.js");
const deck = JSON.parse(read("missions_aos.json"));
const orks = ["Brute Bosses","Bully Boyz","Green Tide"];
const necrons = ["Canoptek Court","Hand of the Dynasty"];
const faction = (faction, names) => ({
  faction, units:[{name:"Runners",keywords:["INFANTRY"],abilities:[{name:"Recover",text:"Once per battle round in your Movement phase."}]}],
  detachments:names.map(name=>({name,abilities:[{name:name+" plan",text:"Once per battle in your Movement phase."}]})),
  stratagems:names.map(detachment=>({name:detachment+" trigger",detachment,cp:"1",phase:"Movement phase",turn:"Your turn",text:"WHEN: Your Movement phase. TARGET: A friendly unit. EFFECT: This is a test."}))
});
const rules = {Orks:faction("Orks",orks),Necrons:faction("Necrons",necrons)};
const saved = {fa:"Orks",fb:"Necrons",da:orks.join(" + "),db:necrons.join(" + "),la:"Runners",lb:"Runners"};
const tick = () => new Promise(resolve=>setImmediate(resolve));
async function start(pre, width) {
  const {window:w} = new JSDOM(read("index.html"),{url:"https://example.org/#reminders",runScripts:"outside-only"});
  Object.defineProperty(w,"innerWidth",{value:width});
  const q = id=>w.document.getElementById(id);
  Object.assign(w,{GAME:"40k", IDX:{"40k":{last_update:"demo"}}, fetch:async()=>({ok:false}),
    norm:ListParse.norm, detAlias:x=>x, esc:s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll('"',"&quot;"),
    state:()=>saved, armyList:()=>Object.keys(rules), rulesFor:async f=>rules[f], matchUnits:(r,t)=>ListParse.parse(r,t)});
  if (pre) w.localStorage.setItem("rem40k-v1",JSON.stringify(pre));
  for (const f of ["calc.js","aos_magic.js","aos_play.js","reminders.js"]) w.eval(read(f));
  w.initReminders();
  await tick();
  const state = ()=>JSON.parse(w.localStorage.getItem("rem40k-v1"));
  const fire = (id,event="change")=>q(id).dispatchEvent(new w.Event(event,{bubbles:true}));
  const check = names=>{
    assert.deepEqual(state().dets,names);
    assert.equal(q("rm-dets").querySelectorAll("[data-rm-remove]").length,names.length);
    for(const n of names)assert.ok(q("rm-out").textContent.includes(n+" plan"),n+" ability");
  };
  return {w,q,fire,check,state};
}
async function run(width) {
  const old = {f:"Orks",d:"Green Tide",list:"Runners",turn:"your",aura:true,strats:true};
  let ui = await start(old,width);
  ui.check(["Green Tide"]);
  ui.q("rm-a").click();await tick();ui.check(orks);
  for(const n of orks)assert.ok(ui.q("rm-out").textContent.includes(n+" trigger"),n+" stratagem");
  assert.equal(ui.q("rm-out").querySelector('input[data-used$="Recover"]'),null,"exclude a once-per-round ability from the once-per-game tracker");
  if(ui.q("rm-recall")){
    ui.q("rm-recall").click();await tick();
    assert.ok(ui.q("rm-out").querySelector("summary").textContent.includes("Name the trigger"));
    assert.ok(!ui.q("rm-out").querySelector("details[open]"));
    ui.q("rm-open").click();await tick();
    assert.ok(!ui.q("rm-recall").checked);
    assert.ok(ui.q("rm-out").querySelector("details[open]"));
  }
  ui.q("rm-turn").querySelector('[data-turn="both"]').click();await tick();ui.check(orks);
  ui.q("rm-out").querySelector("input[data-used]").click();
  const before=ui.state();ui.w.close();
  const {w,q,fire,check,state}=await start(before,width);
  check(orks);
  q("rm-b").click();await tick();check(necrons);
  assert.ok(!q("rm-out").textContent.includes("Green Tide"));
  q("rm-a").click();await tick();check(orks);
  q("rm-dets").querySelector('[data-rm-remove="1"]').click();await tick();check([orks[0],orks[2]]);
  q("rm-d").value=orks[1];fire("rm-d");await tick();check([orks[0],orks[2],orks[1]]);
  q("rm-list").value="Detachments: Brute Bosses — 1 DP, Bully Boyz — 1 DP, Green Tide — 1 DP\nRunners";
  fire("rm-list","input");
  q("rm-turn").querySelector('[data-turn="both"]').click();await tick();check(orks);
  q("rm-dets").querySelector('[data-rm-remove="2"]').click();await tick();
  q("rm-aura").click();await tick();check(orks.slice(0,2));
  q("rm-list").value="Detachments: Missing detachment, Green Tide\nRunners";
  fire("rm-list","input");
  await new Promise(r=>setTimeout(r,360));
  assert.ok(q("rm-dets").textContent.includes("rule unavailable"));
  assert.ok(q("rm-out").textContent.includes("Green Tide plan"));
  assert.ok(!q("rm-out").textContent.includes("Brute Bosses plan"));
  // Switching game must suppress the previous game's delayed network reply.
  let release;
  w.rulesFor=()=>new Promise(resolve=>{release=resolve;});
  q("rm-b").click();
  const firstCard=Object.keys(deck.battle_tactics)[0];
  Object.assign(w,{GAME:"aos",MATCH:{a:R.A,b:R.B},RS:{a:R.rulesA,b:R.rulesB},
    state:()=>({fa:"Testers",fb:"Others",da:"Night Riders",db:"Grand Host",la:"",lb:"",ma:firstCard,mb:"",lay:"Into the Fire"}),
    deck:()=>deck,aosCards:x=>x?[x]:[],aosPlan:x=>x});
  w.WHReminders.render();release(rules.Necrons);await tick();
  const text=()=>q("rm-out").textContent;
  assert.ok(q("rm-tools").hidden);
  for(const x of ["Priority","Into the Fire","Ride Down","Quickblood","Thirst","Redeploy",firstCard]) assert.ok(text().includes(x),x);
  for(const x of ["Rally Cry","Fire Overwatch","Heroic Intervention","Fog"])assert.ok(!text().includes(x),x);
  q("rm-out").querySelector('[data-rm-side="b"]').click();
  assert.ok(text().includes("Regrow"));assert.ok(!text().includes("Quickblood"));
  assert.equal(text().split("Rally Cry").length-1,1);
  w.GAME="40k";w.rulesFor=async f=>rules[f];w.WHReminders.render();await tick();check(necrons);
  assert.equal(state().aosSide,"b");
  w.close();
}
(async()=>{for(const w of [400,1280])await run(w);console.log("reminders_ui: ok");})().catch(e=>{console.error(e);process.exitCode=1;});
