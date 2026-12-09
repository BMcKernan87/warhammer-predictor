// Ranked moves in the real page markup (jsdom; same jsdom@26.1.0 pin as CI): the "Move candidates" panel
// on the matchup page and the "Likeliest moves, round by round" section that shows Pip's ranking, at phone
// and desktop widths. Synthetic rosters; no rules bundle needed.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const html=read("index.html"),app2=read("app2.js");
const X=require("./fixtures/ab_roster.js");
const at=f=>html.indexOf('src="'+f+'"');
assert.ok(at("move_candidates.js")>at("army_breakdown.js"),"module is loaded by the page after the breakdown");
// the coach prompt asks for the ranked section and carries the candidates; the plan converts them to JSON
assert.match(html,/## Ranked moves\n\$\{RANKED_MOVES_SPEC\}/);assert.match(html,/\$\{mcPrompt\(s\)\}/);
assert.match(app2,/"ranked_moves":\[\{"round":0/);assert.match(app2,/ranked_moves: PLAN\.ranked_moves \|\| \[\]/,"locked forecasts keep the ranking");
// page text never surfaces internal names
assert.doesNotMatch(html,/Know Thy Enemy/);
const rk=app2.slice(app2.indexOf("let RK_ROUND = 0;"),app2.indexOf("function initStepper()"));
assert.match(rk,/function renderRanked/);
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window,doc=w.document;
  Object.defineProperty(w,"innerWidth",{value:width});
  w.eval("var GAME='40k';");
  for(const f of ["calc.js","tactics.js","mission_planner.js"])w.eval(read(f));
  w.eval(read("board.js")+"\n"+read("rules_in_play.js")+"\n"+read("army_breakdown.js")+"\n"+read("move_candidates.js")+"\nwindow.__D=DEPLOY40K;");
  const M=w.WHMoves;assert.ok(M,"module exposes WHMoves in the browser");
  // ---- Move candidates panel
  const wrap=doc.getElementById("mc-wrap"),panel=doc.getElementById("mc-panel");
  assert.ok(wrap&&panel);assert.ok(doc.getElementById("v-predict").contains(wrap),"panel sits on the matchup page");
  assert.equal(wrap.previousElementSibling.id,"ab-wrap","after Army breakdown");
  const deck=JSON.parse(read("missions_40k.json"));
  const setup={lay:"Hammer and Anvil",ma:deck.force_dispositions[0],mb:deck.force_dispositions[1],ft:"B"};
  const deps={deckFn:()=>deck,loadout:X.loadout};
  const F=M.compute(setup,{game:"40k",ab:w.WHArmyBreakdown.compute(setup,X.A,X.B,deps),rip:w.WHRulesInPlay.compute(setup,X.A,X.B,deps)},{deployments:w.__D,rip:w.WHRulesInPlay});
  assert.equal(F.gap,24,"board.js cards found through the page globals");
  panel.innerHTML=M.html(F,{A:"Space Marines",B:"Orks"});
  assert.equal(panel.querySelectorAll("h4").length,6,"six decision windows");
  assert.equal(panel.querySelectorAll(".mc-grid").length,6);
  assert.ok(panel.querySelectorAll(".mc-col.a ol li").length>=6);
  assert.match(panel.textContent,/Boyz kills Gunline \+ Leader/);assert.match(panel.textContent,/not validated against real games/);
  assert.ok(panel.querySelector("details.mc-why li"),"each option can show its factors");
  // phone width: the two columns stack (CSS rule present; jsdom does not apply media queries)
  assert.match(html,/@media \(max-width:620px\)\{\.mc-grid\{grid-template-columns:1fr\}\}/);
  // ---- Pip's ranking, rendered by the page's own renderRanked
  const sec=doc.getElementById("ranked");assert.ok(sec&&sec.hidden,"ranked section starts hidden");
  assert.ok(sec.previousElementSibling.id==="stepper"||doc.getElementById("stepper").compareDocumentPosition(sec)&w.Node.DOCUMENT_POSITION_FOLLOWING);
  w.$=s=>doc.querySelector(s);w.esc=s=>String(s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  w.sideName=s=>s==="A"?"Space Marines":"Orks";
  const raw=[{round:0,side:"A",decision:"Deployment",options:[{move:"Deploy A:U3 to cover the centre",units:["A:U3"],p:0.5,why:"Lascannon reach [Maths]",recommended:true,candidate:"A-deploy-1"},{move:"Hide everything",p:0.3,why:"b"}]},
    {round:0,side:"B",decision:"Deployment",options:[{move:"Boyz forward behind ruins",units:["B:U1"],p:0.6,why:"c",recommended:true}]},
    {round:2,side:"B",decision:"Round 2",options:[{move:"Boyz into Gunline + Leader",units:["B:U1"],p:0.55,why:"88% [Maths]",recommended:true,candidate:"B-r2-1"},{move:"Hold objectives",p:0.35,why:"d"}]}];
  w.eval("var PLAN=null;"+rk.replace("let RK_ROUND = 0;","var RK_ROUND = 0;"));
  w.renderRanked();assert.ok(sec.hidden,"no plan, nothing shown");
  w.PLAN={ranked_moves:M.normalise(raw)};w.PLAN.ranked_check={flags:M.check(w.PLAN.ranked_moves,{sizes:{A:2,B:2},candidates:F,game:"40k"})};
  w.initRanked();w.renderRanked();
  assert.equal(sec.hidden,false);
  const btns=[...doc.querySelectorAll("#rk-rounds button")];
  assert.deepEqual(btns.map(b=>b.textContent),["Deploy","R1","R2","R3","R4","R5"]);
  assert.equal(btns[0].getAttribute("aria-pressed"),"true");
  const body=doc.getElementById("rk-body");
  assert.equal(body.querySelectorAll(".rk-list li").length,3);assert.ok(body.querySelector(".mc-col.a li.rk-pick"));
  assert.match(body.textContent,/Space Marines/);assert.match(body.textContent,/50%/);assert.match(body.textContent,/page option A-deploy-1/);
  assert.equal(body.querySelector(".rk-bar span").style.width,"50%");
  btns[2].click();
  assert.equal(doc.querySelector("#rk-rounds button[data-rk='2']").getAttribute("aria-pressed"),"true");
  assert.match(doc.getElementById("rk-body").textContent,/Boyz into Gunline/);
  assert.match(doc.getElementById("rk-body").textContent,/Pip gave no ranked options|No ranked options/,"Army A has no round-2 entry");
  // the check box: A:U3 does not exist in a 2-unit list, and rounds are missing
  const chk=doc.getElementById("rk-check");assert.match(chk.textContent,/Ranked-moves check: \d+ things to treat with care/);assert.match(chk.textContent,/A:U3 is not a unit/);
  doc.querySelector("#rk-rounds button[data-rk='4']").click();assert.match(doc.getElementById("rk-body").textContent,/no ranked options for round 4/);
}
console.log("Ranked moves: candidates panel and Pip's ranking render in the page markup at 400px and desktop widths");
