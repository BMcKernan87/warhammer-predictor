// How Pip coaches, in the real page: plan cards show archetype and tempo, the course correction, the coaching
// check and mission fit; the method list shows the five principles; the evidence card shows the reported
// December changes; the analysis and plan prompts carry them. 400px and desktop (jsdom@26.1.0, like the other UI tests).
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const html=read("index.html");
const X=require("./fixtures/ab_roster.js");
for(const f of ["coaching.js","balance_notes.js"])assert.ok(html.indexOf(`src="${f}"`)>html.indexOf('src="army_profile.js"')&&html.indexOf(`src="${f}"`)<html.indexOf("<script>\n"),f+" loads before the page script");
const inline=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).find(b=>b.includes("function renderPlan"));
const bootAt=inline.lastIndexOf('window.addEventListener("hashchange", route);');
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true});
  const w=dom.window;Object.defineProperty(w,"innerWidth",{value:width});
  for(const f of ["calc.js","army_limits.js","listparse.js","tactics.js","rules_in_play.js","army_breakdown.js","army_profile.js","evidence.js","coaching.js","balance_notes.js"])w.eval(read(f));
  w.DECK=JSON.parse(read("missions_40k.json"));w.deck=()=>w.DECK;
  w.eval(inline.slice(0,bootAt)+"\n;window.__run=code=>eval(code);");
  w.FIX=X;
  const run=c=>w.__run(c);
  run(`MATCH={a:{found:FIX.A.found},b:{found:[{unit:FIX.boyz,models:20},{unit:FIX.termies,models:5}]}};urLoadout=FIX.loadout;
    state=()=>({fa:"Space Marines",fb:"Orks",la:"list a",lb:"list b",da:"",db:"",ma:"Priority Assets",mb:"Take and Hold",ft:"",lay:"",benchmark:false});`);
  const doc=w.document,a=doc.getElementById("plan-a"),b=doc.getElementById("plan-b");
  run(`GP={key:matchKey(state()),A:{identity:{summary:"Shoots from home.",archetype:"reactive",tempo:"Hold until round 3, then commit the tank.",engine:[{unit:"Lascannon Tank",job:"Armour kill piece."}],principles:[]},role:"Shoot first.",game_plan:["Hold home."],if_behind:"If no Ork vehicle is dead by round 2, move the tank up and take the trade."},
    B:{identity:{summary:"Runs at them.",archetype:"proactive",engine:[{unit:"Boyz",job:"Screen and hold."},{unit:"Terminator",job:"Anvil."}],principles:[]},role:"Charge.",game_plan:["Run at them."]}};
    renderPlan($("#plan-a"),"Space Marines","Army A","A");renderPlan($("#plan-b"),"Orks","Army B","B");`);
  assert.match(a.textContent,/Archetype: Reactive · Tempo: Hold until round 3/);
  assert.match(a.textContent,/If it's going wrong: If no Ork vehicle is dead by round 2/);
  assert.match(a.textContent,/Coaching check/);
  assert.match(a.textContent,/Mission fit.*Priority Assets: 4 of its 5 possible primaries use actions/);
  assert.match(a.textContent,/10 units or fewer/,"a small list on an action-heavy disposition is flagged");
  assert.match(a.textContent,/Units with no standing job named/,"units Pip gave no job are named");
  assert.match(b.textContent,/Take and Hold: 0 of its 5 possible primaries use actions/);
  assert.match(b.textContent,/No course correction given/);
  assert.ok(a.textContent.indexOf("Archetype")<a.textContent.indexOf("In this matchup"),"archetype sits with the list identity");
  // method list: the five principles, unattributed
  run(`D={framework:{about:"Method.",principles:[{area:"Access",principle:"Reach it."}]}};$("#fw-about").textContent=D.framework.about;`);
  run(`$("#fw-list").innerHTML = D.framework.principles.map(x => "<li>"+x.area+"</li>").join("") + COACH().PRINCIPLES.map(x => "<li><b>"+x.area+".</b></li>").join("");`);
  assert.equal(doc.querySelectorAll("#fw-list li").length,6);
  // prompts: framework, pace section, preparation, micro checklist, schema fields, reported changes
  const fw=run("frameworkText()");for(const k of ["[Intent]","[Macro]","[Tempo]","[Micro]","[Preparation]"])assert.ok(fw.includes(k),k);
  assert.match(run("GP_SCHEMA"),/"archetype":"proactive\|reactive\|mixed","tempo":/);assert.match(run("GP_SCHEMA"),/"if_behind":/);
  assert.doesNotMatch(run("GP_SCHEMA"),/COACH_/);
  assert.ok(JSON.parse(run("GP_SCHEMA").replace(/"<[^>]*>"/g,'""').replace(/\{\.\.\.\}/,"{}").replace(/"[^"]*\|[^"]*"/g,'""')),"schema is still JSON-shaped");
  const src=inline;assert.match(src,/## Who controls the pace\n\$\{COACH\(\) \? COACH\(\)\.PACE_SPEC/);assert.match(src,/COACH\(\)\.PREP_SPEC/);assert.match(src,/COACH\(\)\.CHECKLIST_SPEC/);
  assert.equal((src.match(/\$\{BALNOTES\(s\)\}/g)||[]).length,2,"analysis and game-plan prompts carry the reported changes");
  run(`GAME="40k"`);assert.match(run(`BALNOTES({fa:"Orks",fb:"Necrons"})`),/Necrons:\n- /);
  // evidence card: reported December changes for both factions
  const bn=doc.getElementById("balnotes");assert.ok(bn,"balnotes container");
  bn.innerHTML=run(`WHBalanceNotes.html("Space Marines","Orks",esc)`);
  assert.match(bn.textContent,/December update: reported changes/);assert.match(bn.textContent,/Grot Shields/);assert.match(bn.textContent,/Phobos Shadow Force/);
  assert.ok(!/know thy enemy/i.test(a.textContent+b.textContent+bn.textContent));
}
console.log("Coaching principles, plan checks and reported December changes render at 400px and desktop widths");
