// "How this list functions" in the real page: the plan cards show Pip's identity, the claim check and the
// page's measured list profile, at 400px and desktop widths (jsdom; needs jsdom@26.1.0 like tactical_ui.test.js).
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const html=read("index.html");
const X=require("./fixtures/ab_roster.js");
assert.ok(html.indexOf('src="army_profile.js"')>html.indexOf('src="army_breakdown.js"'),"loads after army_breakdown.js");
const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(b=>b.includes("function renderPlan"));
const bootAt=inline.lastIndexOf('window.addEventListener("hashchange", route);');
assert.ok(bootAt>0);
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window;Object.defineProperty(w,"innerWidth",{value:width});
  for(const f of ["calc.js","army_limits.js","listparse.js","tactics.js","rules_in_play.js","army_breakdown.js","army_profile.js","evidence.js"])w.eval(read(f));
  // the inline script's own lexical scope (its const/let bindings) through a direct eval
  w.eval(inline.slice(0,bootAt)+"\n;window.__run=code=>eval(code);");
  w.FIX=X;
  const run=c=>w.__run(c);
  run(`MATCH={a:{found:FIX.A.found},b:{found:[{unit:FIX.boyz,models:20},{unit:FIX.termies,models:5}]}};urLoadout=FIX.loadout;
    state=()=>({fa:"Space Marines",fb:"Orks",la:"list a",lb:"list b",da:"",db:"",ma:"",mb:"",ft:"",lay:"",benchmark:false});`);
  const doc=w.document,a=doc.getElementById("plan-a"),b=doc.getElementById("plan-b");
  // before Pip answers: the measured profile is already there
  run(`renderPlan($("#plan-a"),"Space Marines","Army A","A")`);
  assert.match(a.textContent,/What the page measured in this list/);assert.match(a.textContent,/Shooting supplies 85%/);
  assert.equal(a.querySelectorAll(".gp-prof .scroll table").length,1,"profile table scrolls sideways on a phone");
  // Pip's answer: identity first, then the matchup plan; the check flags the matchup leak and the wrong lean
  run(`GP={key:matchKey(state()),A:{identity:{summary:"A gunline: the Lascannon Tank kills armour while the Gunline holds home.",engine:[{unit:"Lascannon Tank",job:"Armour kill piece (4.4 of 12 wounds)."}],principles:["Keep the Leader with the Gunline."]},role:"Shoot first.",game_plan:["Hold home."]},
    B:{identity:{summary:"A gunline that outshoots the Space Marines.",engine:[{unit:"Boyz",job:"Screen and hold."}],principles:[]},role:"Charge.",game_plan:["Run at them."]}};
    renderPlan($("#plan-a"),"Space Marines","Army A","A");renderPlan($("#plan-b"),"Orks","Army B","B");`);
  const hs=[...a.querySelectorAll("h4.gp-h")].map(h=>h.textContent);
  assert.match(hs[0],/How this list functions/);assert.match(hs[1],/In this matchup/);
  assert.match(a.textContent,/What each piece does/);assert.match(a.textContent,/no contradiction found/);
  assert.match(b.textContent,/2 claims to treat with care/);assert.match(b.textContent,/Names the opponent \(Space Marines\)/);assert.match(b.textContent,/Shooting supplies only/);
  assert.ok(a.textContent.indexOf("How this list functions")<a.textContent.indexOf("Game plan"));
  for(const t of doc.querySelectorAll("#plan-a table, #plan-b table"))assert.ok(t.parentElement.classList.contains("scroll"));
  assert.ok(!/know thy enemy/i.test(a.textContent+b.textContent));
}
console.log("List identity and measured profile render in the plan cards at 400px and desktop widths");
