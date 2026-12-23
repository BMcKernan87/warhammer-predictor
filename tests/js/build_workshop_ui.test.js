// Exercise the complete What if path with page code and synthetic profiles only.
"use strict";
const {test}=require("node:test"), assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{JSDOM}=require("jsdom");
const X=require("./fixtures/ab_roster.js"), AO=require("./fixtures/aos_roster.js");
const read=f=>fs.readFileSync(path.join(__dirname,"../../web",f),"utf8");
const html=read("index.html");
const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(b=>b.includes("function renderPlan"));
const script=inline.slice(0,inline.lastIndexOf('window.addEventListener("hashchange", route);'));
function page(width,game="40k"){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window;
  Object.defineProperty(w,"innerWidth",{value:width});
  for(const f of ["calc.js","army_limits.js","listparse.js","rules_in_play.js","army_breakdown.js","aos_play.js","builds.js"])w.eval(read(f));
  const a={faction:"Orks",units:[X.gunline,{...X.leader,leads:["Gunline"]},X.tank,X.sniper],
    detachments:[{name:"Original",dp:2,abilities:[]},{name:"New",dp:1,abilities:[
      {name:"Charge",text:"Attacks made by friendly INFANTRY units have [Sustained Hits 1]."}]}],stratagems:[]};
  const b={faction:"Necrons",units:[X.boyz,X.wagon],detachments:[]};
  w.rules=game==="40k"?{a,b}:{a:AO.rulesA,b:AO.rulesB};
  w.setup=game==="40k"?{fa:"Orks",fb:"Necrons",da:"Original",db:"",la:"Leader\n5 Gunline\nLascannon Tank",lb:"20 Boyz\nBattlewagon",ma:"",mb:"",ft:"A",lay:"",benchmark:false}:
    {fa:"Testers",fb:"Others",da:"Night Riders",db:"",la:"5 Night Knights\nBlood Lord",lb:"Shield Spearmen\nBone Beast",lay:"",benchmark:false};
  Object.assign(w,{system:game,metaFor:()=>null,META_SYNC:{},loadMeta:async()=>null});
  w.eval(["const C=WHCalc;",read("unitreview.js"), read("whatif.js"),script,
    'window.run=code=>eval(code);'].join("\n"));
  const run=x=>w.run(x);
  run(`GAME=system; RS=rules; IDX={[GAME]:{factions:Object.values(RS)}};
    state=()=>setup;rulesFor=async f=>f===setup.fa?RS.a:RS.b;alliesFor=async()=>[];
    ATTACH.a=GAME==="40k"?{"Leader#1":"Gunline#1"}:{};
    MATCH={a:matchUnits(RS.a,setup.la,[],"a"),b:matchUnits(RS.b,setup.lb,[],"b")};
    WI.impact=null;initWhatIf();`);
  const q=id=>w.document.querySelector("#"+id);
  const change=(id,value,type="change")=>{q(id).value=value;q(id).dispatchEvent(new w.Event(type,{bubbles:true}));};
  return {w,run,q,change};
}
for(const width of [400,1280])test("Roster comparison and private trial notes at "+width+"px",async()=>{
  const {w,run,q,change}=page(width);
  run('wiOpen("A")');
  assert.equal(q("wi-build").options.length,4);
  change("wi-build","ork5");
  assert.match(q("wi-text").value,/5x Meganob/);
  run('wiOpen("b")');assert.equal(q("wi-build").options.length,3);
  run('wiOpen("a")');assert.equal(q("wi-build").value,"ork5");
  const before=run('MATCH.a');
  change("wi-text","New\nLeader\n5 Gunline\nSniper Team (65 Points)","input");
  await run("wiCompare()");
  const out=q("wi-out").textContent;
  assert.match(out,/Jobs gained and lost/,q("wi-st").textContent);
  for(const term of ["Fast pressure","Tough centre","Ranged control","Late scoring","Kept manual choice","Sniper Team 65 pasted / 60 base","Lascannon Tank","180 pts","INFANTRY → Gunline"])assert.ok(out.includes(term),term);
  const resource=q("wi-out").querySelector("[data-wi-resources]");
  const lanes=resource.querySelectorAll("select");
  lanes[0].selectedIndex=lanes[1].selectedIndex=1;
  resource.querySelectorAll("input").forEach(el=>el.value="1");
  lanes[0].dispatchEvent(new w.Event("input",{bubbles:true}));
  assert.match(resource.textContent,/cannot reach both lanes/);assert.match(resource.textContent,/Short by 1 CP/);
  assert.equal(run("MATCH.a"),before);
  assert.equal(run("WI.last.after.build.teams.length"),2);
  assert.equal(run('WI.last.after.build.names'),"New");
  for(const tbl of q("wi-out").querySelectorAll("table"))assert.ok(tbl.parentElement.classList.contains("scroll"));
  change("wi-vp-0","8","input");change("wi-vp-1","13","input");change("wi-log-0","trial secret","input");
  assert.match(q("wi-observation").textContent,/\+5 VP/);
  assert.doesNotMatch(run("wiText(WI.last)"),/trial secret/);
  run('ATTACH.a={};wiRefresh()');assert.equal(q("wi-out").textContent,"");
  run('ATTACH.a={"Leader#1":"Gunline#1"};wiRefresh()');await run('wiCompare()');
  assert.equal(q("wi-log-0").value,"trial secret");
  change("wi-text","5 Gunline\n5 Gunline\nLeader","input");await run('wiCompare()');
  assert.match(q("wi-out").textContent,/copy or declaration changed/);
  assert.equal(run("WI.last.after.build.teams.length"),3);
  run("setup.benchmark=true;wiRefresh()");assert.equal(q("wi-build").options.length,1);
  assert.equal(q("wi-out").textContent,"");
  await new Promise(resolve=>setTimeout(resolve,0));w.close();
});
test("AoS comparison checks formation recipients and priority",async()=>{
  const {w,run,q,change}=page(400,"aos");
  change("wi-text","Battle Formation: Ghost March\n5 Night Knights\nBlood Lord\nGrave Archers","input");
  await run("wiCompare()");
  const out=q("wi-out").textContent;
  assert.match(out,/Ghost March/, q("wi-st").textContent);assert.match(out,/priority decision/);
  assert.match(out,/Night Knights/);assert.match(out,/charged this turn/);
  assert.doesNotMatch(out,/Transports ·|German tournament games/);
  await new Promise(resolve=>setTimeout(resolve,0));w.close();
});
test("Edits during a comparison cancel it without publishing a stale result",async()=>{
  const {w,run,q,change}=page(400);
  const current=run("MATCH.a");
  const pending=run("wiCompare()");
  change("wi-text","Gunline","input");
  await pending;
  assert.equal(run("MATCH.a"),current);
  assert.equal(q("wi-out").textContent,"");
  assert.match(q("wi-st").textContent,/Inputs changed/);
  await new Promise(resolve=>setTimeout(resolve,0));w.close();
});
test("All comparison rosters keep their distinct packages and expose the actual job trade",()=>{
  const {w,run}=page(400);
  const builds={};
  for(const preset of w.WHBuilds){
    // Only exercise the structure and supplied prices. No external profiles are needed.
    const names=[...preset.text.matchAll(/^(.+?) \(\d+ Points\)$/gm)].map(m=>m[1]).filter(name=>name!=="Strike Force");
    const rules={faction:preset.faction,units:[...new Set(names)].map(name=>X.unit(name)),
      detachments:preset.dets.map(name=>({name,abilities:[]}))};
    const m=w.ListParse.parse(rules,preset.text,"40k");
    const rows=m.found.map(e=>({e,name:e.unit.name,pts:e.pts,n:e.models,ranked:["screen"],pcts:{screen:72}}));
    const teams=run("wiTeams")({rows},rules);
    builds[preset.id]={build:{teams,names:m.dets.join(" + ")}};
    assert.equal(teams.length,preset.faction==="Necrons"?11:14,preset.name);
    assert.equal(teams.reduce((s,t)=>s+t.points,0),["ork3","court"].includes(preset.id)?1995:2000,preset.name);
  }
  const find=(id,name)=>builds[id].build.teams.find(t=>t.body===name);
  assert.equal(find("ork3","Meganobz").points,295);
  assert.equal(find("ork5","Meganobz").points,375);
  const compare=(a,b)=>run("wiExercises")({before:builds[a],after:builds[b]}).join(" ");
  assert.match(compare("ork3","ork5"),/Nobz 1, Gretchin 2 → Meganobz 5, Nobz 0, Gretchin 3/);
  assert.match(compare("ork5","runt5"),/Battlewagon delivery/);
  assert.match(compare("awake","court"),/Power Matrix.*Wraiths/);
  assert.doesNotMatch(compare("awake","court"),/Nightbringer changed/);
  w.close();
});
