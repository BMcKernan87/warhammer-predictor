// Exercise the real page wiring with a deliberately small, synthetic catalog.
// Run it with both orders of arrival for the lists and the mission deck.
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const {unit, boyz, leader, termies, gunline} = require("./fixtures/ab_roster.js");
const aos = require("./fixtures/aos_roster.js");
const web = file => fs.readFileSync(path.join(__dirname,"../../web",file),"utf-8");
const html = web("index.html");
const index = {
  "40k":{last_update:"test",factions:[{id:"ORK",faction:"Orks"},{id:"NEC",faction:"Necrons"}]},
  aos:{last_update:"test",factions:[{id:"IJ",faction:"Ironjawz"},{id:"KB",faction:"Kruleboyz"},{id:"SB",faction:"Soulblight Gravelords"}]}
};
const units = {
  ORK:[boyz,{...leader,name:"Nazdreg",leads:["Meganobz"]},{...termies,name:"Meganobz"},unit("Gretchin",{n:10,pts:40})],
  NEC:[{...gunline,name:"Immortals"},unit("Canoptek Wraiths",{n:6})],
  IJ:[{...aos.knights,name:"Gore-gruntas"},{...aos.knights,name:"Kragnos, the End of Empires"}],KB:[aos.archers],SB:[{...aos.knights,name:"Blood Knights"}]
};
const rules = {"rules/index.json":index};
for (const [game,info] of Object.entries(index)) {
  for (const {id,faction} of info.factions) {
    const names = id==="ORK" ? ["Brute Bosses","Bully Boyz","Green Tide","Runt Swarm"] : ["Awakened Dynasty"];
    rules["rules/"+game+"/"+id+".json"] = {
      game,id,faction,units:units[id],enhancements:[],army_rules:[],faction_rules:[],stratagems:[],
      detachments:names.map(name=>({name,dp:1,abilities:[],force_disposition:"Take and Hold"}))
    };
  }
}
async function run(late){
  const errors=[], log = new VirtualConsole();
  log.on("jsdomError", e=>errors.push(e.detail?.stack||e.message));
  const dom = new JSDOM(html.replace(/<script[\s\S]*?<\/script>/g,""), {
    url:"https://coach.invalid/",runScripts:"dangerously",pretendToBeVisual:true,virtualConsole:log
  });
  const w=dom.window,d=w.document,q=sel=>d.querySelector(sel);
  let release;
  const gate=new Promise(ok=>{release=ok;});
  w.fetch=async file=>{
    if(late&&file==="missions_40k.json")await gate;
    const data=rules[file]||(/^meta_|^release\./.test(file)?null:JSON.parse(web(file)));
    return {ok:true,json:async()=>JSON.parse(JSON.stringify(data))};
  };
  try {
    // Load exactly the same local scripts in page order. No CDN or web access.
    for(const [,src,inline] of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)){
      if(src?.startsWith("https:"))continue;
      const script=d.createElement("script");
      script.textContent=src?web(src):inline.replace("boot().catch(","window.ready = boot().catch(");
      d.body.appendChild(script);
    }
    // The expensive background analysis panels have independent tests.
    for(const panel of ["acRender","otRender","mcRender","abRender","drRender","scRender","urRenderComposition","wmRender","tpContext","renderDets","renderFactions","renderMethod"]){
      w[panel]=()=>{};
    }
    await w.ready;
    assert.deepEqual(errors,[]);
    const header=()=>q("#pip-context").textContent, banner=()=>q("#mr-status").textContent;
    assert.ok(q("#pip-start"),d.querySelector("main")?.textContent.slice(0,130));
    if(late)assert.match(header(),/Scoring unresolved/);
    release();
    await w.loadDeck("40k");
    await new Promise(ok=>w.setTimeout(ok,0));
    assert.match(header(),/Battlefield Dominance/);
    assert.match(banner(),/Orks plays Battlefield Dominance, Necrons plays Battlefield Dominance/);
    assert.equal(q("#assistant-settings").open,false);
    assert.equal(q("#pip-next-action").textContent,"Try the sample");
    q("#pip-paste").click();
    assert.equal(d.activeElement,q("#la"));
    assert.equal(q("#la").selectionEnd,q("#la").value.length);
    q("#pip-next-action").click();
    await new Promise(ok=>w.setTimeout(ok,10));
    assert.equal(w.location.hash,"#matchup");
    assert.equal(q("#assistant-settings").open,false);
    await w.WHLearning.open("close");
    const change=(selector,value)=>{
      const el=q(selector);
      el.value=value;
      el.dispatchEvent(new w.Event("change",{bubbles:true}));
    };
    change("#ma","");
    assert.match(header(),/Scoring unresolved/);
    assert.doesNotMatch(banner(),/Battlefield Dominance/);
    change("#ma","Purge the Foe");
    assert.match(banner(),/Orks plays Unstoppable Force, Necrons plays Immovable Object/);
    assert.match(header(),/Unstoppable Force/);
    await w.WHLearning.open("prepare");
    assert.equal(w.location.hash,"#matchup");
    const field=k=>q('#pip-battle [data-bf="'+k+'"]');
    const exercise=()=>w.WHFieldContext.prompt(w.state());
    const attach=()=>{
      field("run").click();
      assert.equal(field("use").hidden,false,field("result").textContent||field("status").textContent);
      assert.doesNotMatch(exercise(),/CONDITIONAL OBJECTIVE EXERCISE/);
      field("use").click();
      assert.equal(q("#pip-setup").hidden,false);
      assert.equal(w.location.hash,"#predict");
      assert.equal(q("#pip-field-attached").hidden,false);
      assert.match(exercise(),/CONDITIONAL OBJECTIVE EXERCISE/);
      assert.equal(w.WHFieldContext.prompt({...w.state(),benchmark:true}),"");
    };
    field("run").click();
    change('#pip-battle [data-bf="roll"]',"9");
    assert.equal(field("result").textContent,"");
    assert.equal(field("use").hidden,true);
    attach();
    q("#pip-field-clear").click();
    assert.doesNotMatch(exercise(),/CONDITIONAL OBJECTIVE EXERCISE/);
    await w.WHLearning.open("prepare");
    attach();
    change("#ma","Take and Hold");
    assert.equal(q("#pip-field-attached").hidden,true);
    assert.doesNotMatch(exercise(),/CONDITIONAL OBJECTIVE EXERCISE/);
    change("#ma","Purge the Foe");
    await w.WHLearning.open("flip");
    assert.match(header(),/Immovable Object/);
    assert.match(q("#pip-title").textContent,/Necrons/);
    change("#pip-side","A");
    change("#ma","Take and Hold");
    const packs = () => [...d.querySelectorAll("#game-course [data-course-army]")].map(b=>b.dataset.courseArmy);
    assert.deepEqual(packs(),["necrons","orks"]);
    q("[data-course-army=necrons]").click();
    assert.ok(q("#game-course [data-course-commit]"));
    await w.setGame("aos");
    assert.match(q("#ua").textContent,/General/);
    assert.doesNotMatch(q("#ua").textContent,/Warlord/);
    assert.doesNotMatch(q("#rb").placeholder,/Terminator|Impulsor/);
    assert.match(q("#ua [title*='Herald']").title,/AoS/);
    assert.doesNotMatch(q("#call").textContent,/leans [^%]+49% to 49%/);
    assert.equal(q("#game-course [data-course-commit]"),null);
    assert.deepEqual(packs(),["orruks","soulblight"]);
    assert.doesNotMatch(banner(),/Battlefield Dominance/);
    assert.equal(q("#pip-load-a").hidden,true);
    await w.setGame("40k");
    assert.match(q("#ra").placeholder,/Impulsor/);
    assert.deepEqual(packs(),["necrons","orks"]);
    assert.match(banner(),/Orks plays Battlefield Dominance, Necrons plays Battlefield Dominance/);
    if(!late){
      change("#pip-load-a select","ork3");
      q("[data-load=a]").click();
      await new Promise(ok=>w.setTimeout(ok,0));
      const info=q("#pip-roster-a").textContent;
      assert.match(info,/Comparison · Nazdreg \+ three/);
      assert.match(info,/supplied 45, catalog 40/);
      assert.match(info,/Unmatched entries/);
      q("#lb").value="";
      await w.WHLearning.open("learn");
      const jobs=q("#pip-jobs"), menu=q("[data-duty='0']");
      assert.match(menu.textContent,/Gretchin #1/);
      assert.match(menu.textContent,/Gretchin #2/);
      assert.match(menu.textContent,/Nazdreg.*Meganobz.*295 pts/);
      change("[data-duty='0']",menu.options[1].value);
      change("[data-duty='1']",menu.value);
      assert.match(jobs.textContent,/two places/);
      change("[data-place='1']","Home");
      assert.doesNotMatch(jobs.textContent,/two places/);
      q("[data-out='0']").click();
      assert.match(jobs.textContent,/Unavailable/);
      await w.WHLearning.open("prepare");
      assert.match(q("#pip-session").textContent,/match an opponent/);
      await w.WHLearning.open("practice");
      assert.ok(q('input[name="pip-choice"]'));
      assert.equal(q(".pip-feedback"),null);
      const pending=q(".pip-drill h3").textContent;
      await w.WHLearning.open("close");
      assert.equal(q("#pip-next-action").textContent,"Resume practice");
      q("#pip-next-action").click();
      assert.equal(q(".pip-drill h3").textContent,pending);
      assert.ok(q('input[name="pip-choice"]'));
      // Even a correct move can conceal a flaw. Follow that gap from the
      // separate player history to a different position testing the same idea.
      w.WHPractice.record({game:"40k",id:"seed",source:"drill",skill:"Delivery",ok:true,
        checks:[{key:"counterplay",ok:false,prompt:"Which reply?",answer:"Out of range"}]});
      w.location.hash="#ledger";
      await new Promise(ok=>w.setTimeout(ok,10));
      q('#player-log [data-practice-target="counterplay"]').click();
      await new Promise(ok=>w.setTimeout(ok,10));
      assert.equal(w.location.hash,"#practice");
      assert.equal(q("#pip-stage").hidden,false);
      assert.match(q(".pip-drill h3").textContent,/One response across two lanes/);
      assert.equal(q(".pip-feedback"),null);
      const R=w.WHRecord;
      assert.equal(R.armies("40k").length,0,"samples are never saved on load");
      R.saveArmy({game:"40k",faction:"Necrons",text:"6 Canoptek Wraiths",detachments:"Awakened Dynasty"});
      R.saveArmy({game:"40k",faction:"Necrons",text:"10 Immortals",detachments:"Awakened Dynasty"});
      await w.WHLearning.open("learn");
      const enemy=q("#lb").value;
      change("[data-army-choice]","0");
      q("[data-army-lessons]").click();
      await new Promise(ok=>w.setTimeout(ok,15));
      assert.equal(q("#la").value,"6 Canoptek Wraiths");
      assert.equal(q("#lb").value,enemy);
      assert.match(q("#pip-title").textContent,/Necrons/);
      assert.ok(q("#pip-book-box"));
    }
    assert.deepEqual(errors,[]);
  } finally {
    release();
    await new Promise(ok=>w.setTimeout(ok,10));
    dom.window.close();
  }
}
run(false).then(()=>run(true)).then(()=>console.log("Learning and mission integration passed")).catch(e=>{console.error(e);process.exitCode=1;});
