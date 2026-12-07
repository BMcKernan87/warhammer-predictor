// Rules-in-play panel and claim-check box in the real page markup (jsdom; needs jsdom@26.1.0 like tactical_ui.test.js).
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const html=read("index.html");
const {A,B,loadout}=require("./fixtures/rip_roster.js");
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window;
  Object.defineProperty(w,"innerWidth",{value:width});
  w.eval("var GAME='40k';");
  for(const f of ["calc.js","tactics.js","mission_planner.js"])w.eval(read(f));
  // one eval, so board.js's top-level const cards are visible as they are between page scripts
  w.eval(read("board.js")+"\n"+read("rules_in_play.js"));
  const deck=JSON.parse(read("missions_40k.json"));
  const R=w.WHRulesInPlay;assert.ok(R,"module exposes WHRulesInPlay in the browser");
  const F=R.compute({lay:"Search and Destroy",ma:"Take and Hold",mb:"Purge the Foe",ft:"A"},A,B,{deckFn:()=>deck,loadout});
  assert.equal(F.deployment,"Search and Destroy","board.js cards found through the page globals");
  const wrap=w.document.getElementById("rip-wrap"),panel=w.document.getElementById("rip-panel");
  assert.ok(wrap&&panel,"panel markup present");
  assert.ok(w.document.getElementById("v-predict").contains(wrap),"panel sits on the matchup page");
  panel.innerHTML=R.html(F,{A:"Army A",B:"Army B"});
  const tables=[...panel.querySelectorAll("table")];
  assert.equal(tables.length,5,"Precision, Heroic Intervention, reserves, tempo and secondaries tables");
  for(const t of tables){assert.ok(t.parentElement.classList.contains("scroll"),"each table scrolls sideways on a phone");assert.equal(t.getAttribute("width"),null);assert.equal(t.getAttribute("style"),null);}
  assert.match(html,/\.scroll\{overflow-x:auto\}/,"page CSS gives .scroll horizontal overflow");
  assert.match(panel.textContent,/Eliminator Squad/);assert.match(panel.textContent,/Battle Tank/);
  assert.equal(panel.querySelectorAll("h4").length,5);
  // tempo with a fixed first turn shows only that branch
  assert.equal(Object.keys(F.tempo.branches).join(),"A");
  const box=w.document.getElementById("rip-claims");assert.ok(box&&box.hidden,"claim box starts hidden");
  const flags=R.checkClaims({moves:[{reasoning:"The Captain is safe behind the Intercessors."}]},F);
  box.hidden=false;box.innerHTML=R.claimsHtml(flags);
  assert.match(box.textContent,/1 claim contradict/);assert.match(box.textContent,/Precision/);
}
console.log("Rules-in-play panel renders in the page markup at 400px and desktop widths");
