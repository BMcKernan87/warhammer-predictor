// Fully synthetic evidence, no shared database, model calls, public reports or private rules.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path");
const {test} = require("node:test"), {JSDOM} = require("jsdom");
const read = file => fs.readFileSync(path.join(__dirname,"../../web",file),"utf8");
const X = require("./fixtures/ab_roster.js"), AOS = require("./fixtures/aos_roster.js");
const WM = require("../../web/winmix.js");
function harness(width=400) {
  const dom = new JSDOM(read("index.html"),{runScripts:"outside-only",url:"https://example.org/#scouting"});
  const w = dom.window;
  Object.defineProperty(w,"innerWidth",{value:width});
  const rules = {units:[X.leader,X.gunline,X.tank,X.termies,X.boyz],detachments:[],enhancements:[]};
  const meta = {collected:"2026-11-02",factions:{Focus:{stats:{range:"November"},lists:[
    {text:"5 Terminators",date:"2026-11-01",detachments:["Alpha <img>"]},
    {text:"Gunline",date:"2026-11-02",detachments:["Beta"]}]}}};
  Object.assign(w,{
    GAME:"40k", IDX:{"40k":{last_update:"v1"},aos:{last_update:"v2"}}, RELEASE:{files:{}}, D:{meta:{}},
    RS:{a:rules,b:rules}, MATCH:{a:X.A,b:X.A}, $:s=>w.document.querySelector(s), esc:s=>String(s??"").replace(/</g,"&lt;"),
    slug:s=>s.toLowerCase(), norm:s=>String(s||"").toLowerCase().replace(/[^a-z0-9 ]/g," ").trim(),
    state:()=>({fa:"Focus",fb:"Other",da:"Test",db:"Other"}), benchmarkMode:()=>false, META_SYNC:{"40k":meta},
    loadMeta:async()=>meta,metaFor:(f,m)=>m.factions[f],rulesFor:async()=>rules,
    matchUnits:(r,t)=>w.ListParse.parse(r,t,w.GAME), leadersOf:(m,e)=>e.group==null?[]:m.found.filter(l=>l!==e&&l.group===e.group&&l.role!=="bodyguard"),
    enhAbility:()=>null, C:require("../../web/calc.js"), pct:v=>Math.round(v*100)+"%",fx:v=>v.toFixed(1),
    TAG_LEGEND:()=>"", pipSay:s=>s
  });
  w.eval(read("listparse.js"));
  w.eval(read("army_rules.js"));
  w.eval(read("unitreview.js")+"\n"+read("kte.js")+"\nwindow.urEval=window.ktEval=s=>eval(s)");
  w.$("#kte-f").innerHTML="<option>Focus</option>";
  return w;
}

test("side-by-side openings use current units, archived lists and snapshot-scoped reports",async()=>{
  for (const width of [400,1280]){
    const w = harness(width);
    await w.ktEval("kteReadPanel()");
    const panel = w.$("#kte-read"), [l,r] = panel.querySelectorAll("select");
    assert.equal(l.options.length,3);
    assert.equal(r.options[0].disabled,true);
    assert.match(panel.textContent,/2 archived lists.*November/);
    assert.match(panel.textContent,/Deep Strike/);
    assert.ok(!panel.querySelector("img"));
    l.value = "2";
    l.dispatchEvent(new w.Event("change"));
    assert.equal(r.options[2].disabled,true);
    assert.match(panel.textContent,/24″ ranged profile/);
    assert.ok(!panel.querySelector("[data-brief]").textContent.includes("Lascannon Tank"));
    await w.ktEval("kteReadPanel()");
    assert.equal(panel.querySelector("select").value,"2","preserve comparison when returning to Scouting");
    w.ktEval('KTE["40k-focus"]={headline:"Earlier",game:GAME,faction:"Focus",scope:kteScope()}');
    assert.match(w.ktEval('kteBrief("Focus")'),/Earlier/);
    w.IDX["40k"].last_update="v3";
    assert.equal(w.ktEval('kteBrief("Focus")'),"");
    w.ktEval("kteRender()");
    assert.match(w.$("#kte-body").textContent,/Historical report/);
    w.benchmarkMode=()=>true;
    await w.ktEval("kteReadPanel()");
    assert.match(panel.textContent,/excluded/);
    assert.equal(panel.querySelector("select"),null);
    w.GAME="aos"; w.MATCH={a:AOS.A}; w.benchmarkMode=()=>false; w.loadMeta=async()=>({factions:{}});
    await w.ktEval("kteReadPanel()");
    assert.match(panel.textContent,/Night Knights/);
    assert.match(panel.textContent,/priority/);
    assert.equal(panel.querySelectorAll("select").length,1);
    w.close();
  }
});

test("attached cost, duplicate groups, independent backups, unit-only targets and scores",async()=>{
  const w=harness();
  const rows=[{name:"Shooter",pts:100,e:{group:0,role:"bodyguard"},pcts:{hammer:85}},
    {name:"Guide",pts:65,e:{group:0,role:"leader",enh:"Shield"},pcts:{hammer:88}},
    {name:"Runner",pts:60,e:{},pcts:{hammer:40}},{name:"Runner",pts:60,e:{},pcts:{hammer:50}}];
  w.rows=rows;
  const g=w.urEval('urGroups(rows,{enhancements:[{name:"Shield",cost:20}]})');
  assert.equal(g[0].pts,185);
  assert.equal(g.length,3); assert.equal(g[2].name,"Runner #2");
  assert.equal(w.urEval('urCoverage(rows).find(x=>x.role==="hammer").depth'),1);
  assert.equal(w.urEval('urCoverage(rows).find(x=>x.role==="hammer").lvl'),"Adequate");
  rows[0].pcts.hammer=97;
  assert.equal(w.urEval('urCoverage(rows).find(x=>x.role==="hammer").lvl'),"Good");
  rows[2].pcts.hammer=65;
  assert.equal(w.urEval('urCoverage(rows).find(x=>x.role==="hammer").depth'),2);
  rows[1].e.pts=65;
  assert.equal(w.urEval('urGroups(rows,{enhancements:[{name:"Shield",cost:20}]})')[0].pts,165);
  w.META_SYNC["40k"].factions.Focus.lists=[{text:"3 Meganobz"},{text:"Nobz115 Points"}];
  assert.equal(w.urEval('urInLists("Focus","Nobz")').n,1);
  await w.urEval('urRender()');
  const t=w.$("#ur-body").textContent;
  assert.match(t,/180 pts together/);
  assert.match(t,/role score/); assert.match(t,/\/100/);
  const target=w.urEval('UR.last.targets');
  assert.equal(target.length,2); assert.match(target.find(x=>x.unit.name==="Gunline").label,/bodyguard only/);
  assert.equal(target.some(x=>x.unit.name==="Leader"),false);
  w.close();
});

test("winner comparison uses explicit patch, exact detachment combination, dominant role and independent prices",()=>{
  const rows=[{group:1,pts:95,ldr:"bodyguard",role:"holder"},{group:1,pts:65,ldr:"leader",role:"support"},
    {pts:90,role:"ranged"},{pts:1750,role:"hammer"}];
  const mine=WM.profile(rows);
  assert.equal(mine.cheap,2);
  assert.equal(mine.independentCheap,1);
  const list={faction:"Focus",patch:"r1",detachments:["A","B"],rows};
  const S=WM.summarize([list,list,list,list,{...list,patch:"r2"},{...list,patch:null},{...list,detachments:["A"]},
    {...list,rows:[{pts:2000,role:"screen"}]}],{collected:"r1"});
  const C=WM.compare(mine,S,"Focus",{dets:"B + A",patch:"r1"});
  assert.equal(C.peer.matched,4);
  assert.equal(C.peer.formation,7);
  assert.match(WM.html(C,String),/Matched median/);
  assert.match(WM.factsBlock(C,"Example"),/4 also match/);
  const sparse=WM.compare(mine,S,"Focus",{dets:"A + B",patch:"r2"});
  assert.equal(sparse.peer.matched,1);
  assert.equal(sparse.peer.medians,null);
  assert.equal(WM.compare(mine,S,"Focus",{dets:"A + B"}).peer.matched,0);
});
