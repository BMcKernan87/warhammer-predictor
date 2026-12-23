// Compare to winning lists in the real page: the panel compares each pasted list with a synthetic winning-list
// summary (no tournament data), switches to the AoS summary in Age of Sigmar (no transport row), hides in benchmark mode, scores against the reference units
// (urReview {ref:true}), feeds Pip's prompts and checks Pip's identity. 400px and desktop (jsdom@26.1.0).
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const html=read("index.html");
const X=require("./fixtures/ab_roster.js");
const WM=require("../../web/winmix.js");
assert.ok(html.indexOf('src="winmix.js"')>html.indexOf('src="coaching.js"')&&html.indexOf('src="winmix.js"')<html.indexOf("<script>\n"),"winmix.js loads before the page script");
assert.ok(html.indexOf('id="wm-wrap"')>html.indexOf('id="mc-wrap"')&&html.indexOf('id="wm-wrap"')<html.indexOf('id="mrbox"'),"panel sits after Army breakdown and Move candidates");
const ur=read("unitreview.js");assert.match(ur,/async function urReview\(side, opts = \{\}\)/);assert.match(ur,/if \(!opts\.ref && other && other\.found\.length\)/);
// synthetic winners: four lists, mixes worked by hand
const u=(pts,role,oc=5)=>({name:role,n:5,pts,role,oc,ldr:null});
const SUM=WM.summarize([["Space Marines",1000,600,400],["Space Marines",800,800,400],["Orks",1200,400,400],["Orks",600,1000,400]]
  .map(([f,d,h,m])=>({faction:f,record:"5-0",detachments:["Det"],disposition:"Take and Hold",rows:[u(d,"hammer"),u(h,"holder",20),u(m,"harasser")]})),{source:"synthetic",collected:"2026-12-12"});
const SUM_AOS=WM.summarize([["Stormcast Eternals",600,1000,400],["Stormcast Eternals",700,900,400],["Orruk Warclans",900,700,400],["Orruk Warclans",500,1100,400]]
  .map(([f,d,h,m])=>({faction:f,record:"5-0",detachments:["Formation"],rows:[u(d,"hammer"),u(h,"holder",20),u(m,"harasser")]})),{source:"synthetic AoS",collected:"2026-11-29",game:"aos"});
assert.equal(SUM_AOS.game,"aos");assert.equal(SUM.game,"40k");
const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(b=>b.includes("function renderPlan"));
const bootAt=inline.lastIndexOf('window.addEventListener("hashchange", route);');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window;Object.defineProperty(w,"innerWidth",{value:width});
  for(const f of ["calc.js","army_limits.js","listparse.js","tactics.js","rules_in_play.js","army_breakdown.js","army_profile.js","evidence.js","coaching.js","balance_notes.js","winmix.js"])w.eval(read(f));
  const asked=[];
  w.fetch=async u=>{asked.push(String(u));const S={"meta_winmix_40k.json":SUM,"meta_winmix_aos.json":SUM_AOS}[String(u)];return S?{ok:true,json:async()=>JSON.parse(JSON.stringify(S))}:{ok:false,json:async()=>null};};
  w.eval(inline.slice(0,bootAt)+"\n;window.__run=code=>eval(code);");
  w.FIX=X;const run=c=>w.__run(c);
  // urReview stub: records the options and returns role rows (a damage-heavy, hold-light 2,000-pt list)
  w.REVIEWS=[];
  run(`MATCH={a:{found:FIX.A.found},b:{found:[{unit:FIX.boyz,models:20},{unit:FIX.termies,models:5}]}};urLoadout=FIX.loadout;GAME="40k";
    state=()=>({fa:"Space Marines",fb:"Orks",la:"list a",lb:"list b",da:"",db:"",ma:"",mb:"",ft:"",lay:"",benchmark:benchmarkMode()});
    urReview=async(side,opts)=>{REVIEWS.push([side,opts&&opts.ref]);return {rows:[
      {name:"Tank",n:1,pts:1400,ranked:["hammer"],me:{oc:6},e:{role:null}},
      {name:"Leader",n:1,pts:100,ranked:["support"],me:{oc:1},e:{role:"leader"}},
      {name:"Squad",n:5,pts:200,ranked:["holder"],me:{oc:10},e:{role:"bodyguard"}},
      {name:"Bikes",n:3,pts:300,ranked:["harasser"],me:{oc:6},e:{role:null}}]};};`);
  const doc=w.document,wrap=doc.getElementById("wm-wrap"),panel=doc.getElementById("wm-panel");
  wrap.open=true;await run("wmRender()");
  assert.ok(asked.includes("meta_winmix_40k.json"));
  assert.deepEqual(w.REVIEWS.map(x=>x[1]),[true,true],"both lists scored against the reference units");
  const t=panel.textContent;
  assert.match(t,/Army A: Space Marines/);assert.match(t,/Army B: Orks/);
  assert.match(t,/Damage \(hammer \+ ranged\) 70%: higher than 100% of winning lists/);
  assert.match(t,/Hold \(objective holder \+ anvil\) 10%: lower than 100% of winning lists/);
  assert.match(t,/Space Marines winning lists in the data/);assert.match(t,/Examples only: 2 lists/);
  assert.match(t,/not what makes a list win/);
  for(const tb of panel.querySelectorAll("table"))assert.ok(tb.parentElement.classList.contains("scroll"),"tables scroll sideways on a phone");
  assert.ok(!/know thy enemy/i.test(t));
  // prompts: the analysis prompt and the plan prompt both carry the block once it is computed
  const block=run("wmPrompt(state())");
  assert.match(block,/WINNING-LIST MIX: Space Marines \(Army A\)/);assert.match(block,/WINNING-LIST MIX: Orks \(Army B\)/);
  for(const fn of ["function gamePlanPrompt","async function coachPrompt"]){const i=inline.indexOf(fn),j=inline.indexOf("\n}\n",i);assert.ok(inline.slice(i,j).includes("${wmPrompt(s)}"),fn+" carries the block");}
  assert.match(inline,/if \(wmOn\(\)\) \{ await wmFacts\("a"\); await wmFacts\("b"\); \}/,"the analysis prompt computes both lists first");
  // identity claim check on Pip's plan card
  const ck=run(`wmCheckHtml({summary:"Light on damage; it wins by holding.",principles:[],engine:[]},"A")`);
  assert.match(ck,/1 claim to treat with care/);assert.match(ck,/light on damage/);
  assert.match(run(`wmCheckHtml({summary:"Light on holders, so it trades.",principles:[],engine:[]},"A")`),/no contradiction found/);
  // a changed list is re-scored; the cached facts are not reused
  run(`MATCH.a={found:[{unit:FIX.boyz,models:20}]}`);assert.equal(run("wmCached('a')"),null);
  // benchmark mode: excluded everywhere
  doc.getElementById("benchmark-mode").checked=true;await run("wmRender()");
  assert.match(panel.textContent,/Excluded in rules-only benchmark mode/);assert.equal(run("wmPrompt(state())"),"");
  doc.getElementById("benchmark-mode").checked=false;
  // Age of Sigmar: its own summary file, no transport row, the 40K figures never reused
  run(`GAME="aos";state=()=>({fa:"Stormcast Eternals",fb:"Orruk Warclans",la:"list a",lb:"list b",da:"",db:"",ma:"",mb:"",ft:"",lay:"",benchmark:benchmarkMode()});`);
  await run("wmRender()");assert.equal(wrap.hidden,false);assert.ok(asked.includes("meta_winmix_aos.json"));
  const ta=panel.textContent;
  assert.match(ta,/Army A: Stormcast Eternals/);assert.match(ta,/synthetic AoS/);assert.match(ta,/Stormcast Eternals winning lists in the data/);
  assert.ok(!/Transport/.test(ta),"no transport row for AoS");
  assert.match(run("wmPrompt(state())"),/WINNING-LIST MIX: Stormcast Eternals \(Army A\)/);
  assert.ok(!/Transport/.test(run("wmPrompt(state())")));
  // Orruk Warclans (Big Waaagh!) is compared with the Ironjawz and Kruleboyz winners
  run(`IDX={aos:{factions:[{id:"IJ",faction:"Ironjawz"},{id:"KB",faction:"Kruleboyz"}]}}`);
  assert.deepEqual([...run("wmFaction('Orruk Warclans',{lists:[]})")],["Ironjawz","Kruleboyz"]);
  assert.equal(run("wmFaction('Stormcast Eternals',{lists:[{faction:'Stormcast Eternals'}]})"),"Stormcast Eternals");
  run(`GAME="40k"`);
}
// no summary file: the panel says so
{
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true});const w=dom.window;
  for(const f of ["calc.js","army_limits.js","listparse.js","tactics.js","rules_in_play.js","army_breakdown.js","army_profile.js","evidence.js","coaching.js","balance_notes.js","winmix.js"])w.eval(read(f));
  w.fetch=async()=>({ok:false,json:async()=>null});
  w.eval(inline.slice(0,bootAt)+"\n;window.__run=code=>eval(code);");w.FIX=X;
  w.__run(`MATCH={a:{found:FIX.A.found},b:{found:[]}};GAME="40k";state=()=>({fa:"Space Marines",fb:"Orks",benchmark:false});`);
  w.document.getElementById("wm-wrap").open=true;await w.__run("wmRender()");
  assert.match(w.document.getElementById("wm-panel").textContent,/not part of this build/);
}
console.log("Compare to winning lists: panel, prompts, identity check, benchmark mode and the AoS summary, at 400px and desktop widths");
})().catch(e=>{console.error(e);process.exit(1);});
