"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {JSDOM}=require("jsdom");
const {unit,wpn}=require("./fixtures/ab_roster.js");
const B=require("../../web/battlefield.js");
const deck=require("../../web/missions_40k.json");
const rules={game:"40k",faction:"Orks",detachments:[{name:"Bully Boyz",dp:1,abilities:[]}],
  stratagems:[{name:"Armed to Da Teef",detachment:"Bully Boyz",cp:1,phase:"Fight phase",
    text:"TARGET: That MEGANOBZ/NOBZ unit. EFFECT: Re-roll hit rolls of 1. If your unit is riled up, re-roll hit rolls."}]};
const group=name=>({models:1,unit:unit(name,{W:1,Sv:4,n:1,weapons:[wpn("Club",{melee:true,BS:4})]})});
function opts(){
  const before={game:"40k",faction:"Orks",names:"Bully Boyz",rules,match:{found:[group("Meganobz"),group("Boyz")]}};
  return {game:"40k",side:"A",deck,first:"own",setup:{lay:"Tipping Point"},ownMission:"Battlefield Dominance",
    enemyMission:"Battlefield Dominance",before,after:{...before,names:"Green Tide"},
    enemy:{game:"40k",faction:"Necrons",rules:{},match:{found:[group("Wraiths")]}}};
}
test("fight budget and named recipient are enforced before applying a reroll",()=>{
  const o=opts(),l=B.roster(o);
  const run=(extra,which)=>B.resolve(o,{own:"G1",edit:"G1",enemy:"G1",first:"own",effects:true,reply:true,mode:"melee",
    score:{marker:"centre",round:3},teef:true,cp:1,...extra},l,which);
  const check=(x,p)=>{
    assert.equal(x.status,"ok",x.reason);
    assert.ok(Math.abs(x.commit.enemyWipe-p)<1e-9,x.commit.enemyWipe+" vs "+p);
  };
  // A single model hits, wounds and fails its save with independent 1/2 chances.
  check(run({teef:false}),1/8);
  check(run({}),7/48);
  check(run({ownRiled:true}),3/16);
  for(const diff of [{own:"G2"},{cp:0},{effects:false},{mode:"ranged",distance:4},{first:"enemy",reply:false}])
    assert.equal(run(diff).status,"unknown");
  assert.equal(run({},"after").status,"unknown");
  const charge={mode:"charge",roll:7,retry:true};
  assert.match(run(charge).reason,/CP/);
  check(run({...charge,freeRetry:true}),7/48);
  check(run({...charge,cp:2}),7/48);
});
test("paired form updates payment, keeps unresolved builds open and discards expired summaries",()=>{
  const dom=new JSDOM("<div id='host'></div>",{runScripts:"outside-only"});
  try {
    const w=dom.window,host=w.document.querySelector("#host"),o=opts();
    w.WHBattlefield=B;
    w.eval(require("node:fs").readFileSync(require.resolve("../../web/battle_ui.js"),"utf8"));
    let active=true;
    const panel=w.WHBattleUI.mount(host,{...o,active:()=>active});
    const get=k=>host.querySelector('[data-bf="'+k+'"]');
    const change=(k,v)=>{get(k).value=v;get(k).dispatchEvent(new w.Event("change",{bubbles:true}));};
    get("teef").click();
    get("retry").click();
    assert.equal(host.querySelector("[data-reserve]").hidden,false);
    get("run").click();
    assert.match(get("result").textContent,/CP/);
    assert.doesNotMatch(get("result").textContent,/Your expected VP/);
    change("cp","2");
    change("ownRiled","yes");
    get("run").click();
    assert.match(panel.brief(),/Re-roll failed hits/i);
    assert.match(panel.brief(),/Edited · Unresolved/);
    assert.match(get("result").textContent,/missed charge/);
    assert.equal(get("use").hidden,true);
    change("mode","ranged");
    assert.equal(host.querySelector("[data-teef]").hidden,true);
    assert.equal(panel.brief(),"");
    assert.equal(get("result").textContent,"");
    get("run").click();
    assert.match(panel.brief(),/"teef":false/);
    active=false;
    assert.equal(panel.brief(),"");
    w.WHBattleUI.mount(host,{...o,benchmark:true});
    assert.equal(host.textContent,"");
  }finally{dom.window.close();}
});
