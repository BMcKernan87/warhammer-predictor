// Army-breakdown panel, swap controls and claim box in the real page markup (jsdom; needs jsdom@26.1.0 like tactical_ui.test.js).
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const html=read("index.html");
const X=require("./fixtures/ab_roster.js");
assert.ok(html.indexOf('src="army_breakdown.js"')>html.indexOf('src="rules_in_play.js"'),"loads after rules_in_play.js");
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window;
  Object.defineProperty(w,"innerWidth",{value:width});
  w.eval("var GAME='40k';");
  for(const f of ["calc.js","tactics.js","mission_planner.js"])w.eval(read(f));
  w.eval(read("board.js")+"\n"+read("rules_in_play.js")+"\n"+read("army_breakdown.js"));
  const deck=JSON.parse(read("missions_40k.json"));
  const AB=w.WHArmyBreakdown;assert.ok(AB,"module exposes WHArmyBreakdown in the browser");
  const F=AB.compute({lay:"Hammer and Anvil"},X.A,X.B,{deckFn:()=>deck,loadout:X.loadout});
  assert.equal(F.A.threats.deployment,"Hammer and Anvil","board.js cards found through the page globals");
  const doc=w.document,wrap=doc.getElementById("ab-wrap"),panel=doc.getElementById("ab-panel");
  assert.ok(wrap&&panel,"panel markup present");
  assert.ok(doc.getElementById("v-predict").contains(wrap),"panel sits on the matchup page");
  assert.equal(wrap.previousElementSibling.id,"rip-wrap","next to Rules in play");
  for(const id of ["ab-side","ab-rem","ab-add","ab-n","ab-go","ab-swap"])assert.ok(doc.getElementById(id),id);
  panel.innerHTML=AB.html(F,{A:"Army A",B:"Army B"});
  const tables=[...panel.querySelectorAll("table")];
  assert.equal(tables.length,8,"roles, efficiency, key pieces, two durability, secondary fit, objectives, threat ranges");
  for(const t of tables){assert.ok(t.parentElement.classList.contains("scroll"),"each table scrolls sideways on a phone");assert.equal(t.getAttribute("style"),null);}
  assert.match(panel.textContent,/Lascannon Tank/);assert.match(panel.textContent,/missing/);
  doc.getElementById("ab-swap").innerHTML=AB.swapHtml(AB.swapImpact({lay:"Hammer and Anvil"},X.A,X.B,"A",{remove:[2]},{deckFn:()=>deck,loadout:X.loadout,before:F}),{A:"Army A",B:"Army B"});
  assert.equal(doc.querySelectorAll("#ab-swap .scroll table").length,1);
  const box=doc.getElementById("ab-claims");assert.ok(box&&box.hidden,"claim box starts hidden");
  assert.equal(box.previousElementSibling.id,"rip-claims");
  box.hidden=false;box.innerHTML=AB.claimsHtml(AB.checkClaims({moves:[{reasoning:"The Gunline grabs the centre on turn 1."}]},F,{A:"Army A",B:"Army B"}));
  assert.match(box.textContent,/1 claim contradict/);assert.match(box.textContent,/round 2/);
  assert.ok(!/know thy enemy/i.test(panel.textContent+box.textContent));
}
console.log("Army-breakdown panel renders in the page markup at 400px and desktop widths");
