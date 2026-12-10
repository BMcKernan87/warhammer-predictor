// Tactics tab with jsdom at phone and desktop widths: the sub-tabs (Attack calc, Odds table, Drill, Scoring,
// Rule checks), buffs shared between the odds table and the attack calculator (40K and AoS), pinned matchups,
// saved attacks and targets, and the drill. Synthetic rosters; no rules bundle needed.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const X=require("./fixtures/ab_roster.js"),R=require("./fixtures/aos_roster.js");
const html=read("index.html");
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
// script order: the shared modules load before the panels that use them
const at=f=>html.indexOf('src="'+f+'"');
assert.ok(at("shared_buffs.js")>0&&at("shared_buffs.js")<at("attack_calc.js")&&at("saved_units.js")<at("attack_calc.js"));
assert.ok(at("drill.js")>at("odds_table.js"));
// the tab controller from the page's script
const ctl=html.slice(html.indexOf("let DR=null;"),html.indexOf("function initArmyBreakdown(){"));
assert.match(ctl,/function tpSub/);assert.match(ctl,/function initTpTabs/);
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true,url:"https://coach.example/"}),w=dom.window,doc=w.document;
  Object.defineProperty(w,"innerWidth",{value:width});
  const q=id=>{const e=doc.getElementById(id);assert.ok(e,id);return e;};
  const fire=(e,ev="change")=>e.dispatchEvent(new w.Event(ev,{bubbles:true}));
  // ---- structure: six tabs, one panel each, the tools in the right panel
  const tabs=[...doc.querySelectorAll("#tp-tabs [role=tab]")];
  assert.deepEqual(tabs.map(t=>t.textContent),["Attack calc","Scenario","Odds table","Drill","Scoring","Rule checks"]);
  for(const t of tabs)assert.ok(q(t.getAttribute("aria-controls")).getAttribute("role")==="tabpanel");
  const inPanel=(panel,ids)=>ids.forEach(id=>assert.ok(q(panel).contains(q(id)),id+" in "+panel));
  inPanel("tp-attack-wrap",["tp-attack"]);inPanel("tp-scenario-wrap",["tp-scenario"]);inPanel("tp-odds-wrap",["tp-odds"]);inPanel("tp-drill-wrap",["tp-drill"]);
  inPanel("tp-scoring-wrap",["tp-40k","tp-aos","tp-form","tp-branches"]);
  inPanel("tp-checks-wrap",["tp-40k-checks","tp-aos-checks","tp-reaction","tp-condemn-fields"]);
  assert.ok(q("tactical-planner").contains(q("tp-tabs")));
  // ---- the controller: one panel at a time, arrow keys, remembered
  const calls=[];w.$=s=>doc.querySelector(s);
  w.acRender=()=>calls.push("attack");w.scRender=()=>calls.push("scenario");w.otRender=()=>calls.push("odds");w.WHDrill=undefined;
  w.eval(ctl.replace("let DR=null;","var DR=null;").replace(/^const TP_SUBS/m,"var TP_SUBS"));
  w.initTpTabs();
  const shown=()=>[...doc.querySelectorAll("#tactical-planner .subpanel")].filter(p=>!p.hidden).map(p=>p.dataset.sub);
  assert.deepEqual(shown(),["attack"]);assert.deepEqual(calls,["attack"]);
  q("tpt-odds").click();assert.deepEqual(shown(),["odds"]);assert.equal(q("tpt-odds").getAttribute("aria-selected"),"true");assert.equal(q("tpt-attack").getAttribute("aria-selected"),"false");
  assert.equal(calls.at(-1),"odds");assert.equal(w.localStorage.getItem("tp-sub"),"odds");
  q("tpt-odds").focus();q("tp-tabs").dispatchEvent(new w.KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));assert.deepEqual(shown(),["drill"]);
  q("tp-tabs").dispatchEvent(new w.KeyboardEvent("keydown",{key:"End",bubbles:true}));assert.deepEqual(shown(),["checks"]);
  q("tpt-attack").click();q("tpt-attack").focus();q("tp-tabs").dispatchEvent(new w.KeyboardEvent("keydown",{key:"ArrowRight",bubbles:true}));assert.deepEqual(shown(),["scenario"]);assert.equal(calls.at(-1),"scenario");
  w.tpSub("nonsense");assert.deepEqual(shown(),["attack"]);
  w.localStorage.setItem("tp-sub","scoring");w.initTpTabs();assert.deepEqual(shown(),["scoring"],"last sub-tab comes back");
  // ---- shared buffs: the odds table and the attack calculator, 40K
  w.eval("var GAME='40k';");
  for(const f of ["calc.js","tactics.js","mission_planner.js","rules_in_play.js","army_breakdown.js","shared_buffs.js","saved_units.js","attack_calc.js","aos_play.js","odds_table.js","drill.js"])w.eval(read(f));
  let game="40k",match={A:X.A,B:X.B},deps={loadout:X.loadout};
  const ac=w.WHAttackCalc.mount(q("tp-attack"),()=>({match,names:{A:"Army A",B:"Army B"},deps}),esc);
  const ot=w.WHOddsTable.mount(q("tp-odds"),()=>({game,match,names:{A:"Army A",B:"Army B"},deps}),esc);
  ac.draw();ot.draw();
  const O=q("tp-odds"),A=q("tp-attack");
  const step=k=>O.querySelector(`[data-step="${k}"]`);
  step("hit+").checked=true;fire(step("hit+"));step("rrw1").checked=true;fire(step("rrw1"));step("fnp5").checked=true;fire(step("fnp5"));
  ac.draw();
  assert.equal(A.querySelector('[data-b="hit"]').checked,true,"+1 to hit ticked in the table is ticked in the calculator");
  assert.equal(A.querySelector('[data-b="rerollWounds"]').value,"ones");assert.equal(A.querySelector('[data-d="fnp"]').value,"5");
  assert.match(A.querySelector(".ac-out").textContent,/\+1 to hit/);assert.match(A.textContent,/shared with the Damage odds table/);
  // and back: the calculator's change shows in the table
  const ap=A.querySelector('[data-b="ap"]');ap.checked=true;fire(ap);
  const sus=A.querySelector('[data-b="sustained"]');sus.value="2";fire(sus);
  const hit=A.querySelector('[data-b="hit"]');hit.checked=false;fire(hit);
  ot.draw();
  assert.equal(step("ap").checked,true);assert.equal(step("hit+").checked,false);assert.equal(step("sus1").checked,false,"Sustained Hits 2 is not shown as 1");
  assert.match(O.textContent,/Also set in the calculator, with no row here: Sustained Hits: 2/);
  O.querySelector('[data-k="clear"]').click();ac.draw();
  assert.equal(A.querySelector('[data-b="ap"]').checked,false);assert.equal(A.querySelector('[data-b="sustained"]').value,"2","the calculator's own value stays");
  // ---- pins in the attack calculator
  assert.match(A.querySelector(".pins").textContent,/Nothing pinned yet/);
  const sel=(k,v)=>{const s=A.querySelector(`[data-k="${k}"]`);s.value=v;fire(s);};
  sel("att","1");sel("tgt","1");
  A.querySelector("[data-pin-add]").click();
  assert.match(A.querySelector(".pins").textContent,/Lascannon Tank → Battlewagon \(shooting\)/);
  sel("att","0");sel("tgt","0");assert.match(A.querySelector(".ac-out").textContent,/shoots Boyz/);
  A.querySelector("[data-pin-use]").click();
  assert.match(A.querySelector(".ac-out").textContent,/Lascannon Tank shoots Battlewagon/,"one tap brings the pinned attack back");
  assert.ok(w.localStorage.getItem("wh-saved-v1").includes("Battlewagon"),"kept in this browser");
  // lists without those units: the pin says so
  match={A:{found:[X.A.found[0],X.A.found[1]]},B:{found:[{unit:X.boyz,models:20}]}};ac.draw();
  assert.equal(A.querySelector("[data-pin-use]").getAttribute("aria-disabled"),"true");
  A.querySelector("[data-pin-use]").click();assert.match(A.textContent,/isn't in the loaded lists/);
  A.querySelector("[data-pin-del]").click();assert.match(A.querySelector(".pins").textContent,/Nothing pinned yet/);
  match={A:X.A,B:X.B};
  // ---- saved attacks and targets in the odds table's "your numbers"
  ot.draw();
  const pw=O.querySelector('select[data-p="w"]');pw.value=[...pw.options].find(o=>/Lascannon/.test(o.textContent)).value;fire(pw);
  const pt=O.querySelector('select[data-p="t"]');pt.value=[...pt.options].find(o=>o.textContent==="Battlewagon").value;fire(pt);
  O.querySelector('[data-p="fill"]').click();
  O.querySelector('button[data-sv="att"]').click();O.querySelector('button[data-sv="tgt"]').click();
  assert.match(O.querySelector(".ot-saved").textContent,/Lascannon Tank — Lascannon/);assert.match(O.querySelector(".ot-saved").textContent,/Battlewagon/);
  const T=O.querySelector('[data-f="T"]');T.value="3";fire(T);const S=O.querySelector('[data-f="S"]');S.value="2";fire(S);
  const chip=lbl=>[...O.querySelectorAll("[data-pin-use]")].find(b=>b.textContent===lbl);
  chip("Battlewagon").click();assert.equal(O.querySelector('[data-f="T"]').value,"10","target filled with one tap");assert.equal(O.querySelector('[data-f="S"]').value,"2","the attack half is left alone");
  chip("Lascannon Tank — Lascannon").click();assert.equal(O.querySelector('[data-f="S"]').value,"12");
  const nm=O.querySelector('[data-sv="name"]');nm.value="Big gun";O.querySelector('button[data-sv="att"]').click();assert.ok(chip("Big gun"));
  // ---- AoS: same sharing with the AoS calculator
  game="aos";match={A:R.A,B:R.B};deps={};
  const aac=w.WHAoS.attack.mount(A,()=>({match,names:{A:"Testers",B:"Others"},formation:{A:null,B:null},deps}),esc);
  ot.draw();assert.equal(step("hit+")&&step("hit+").checked,false,"AoS has its own stack");
  step("critM").checked=true;fire(step("critM"));step("ward5").checked=true;fire(step("ward5"));
  aac.draw();
  assert.equal(A.querySelector('[data-b="critEffect"]').value,"mortal");assert.equal(A.querySelector('[data-d="ward"]').value,"5");
  const sv=A.querySelector('[data-d="save"]');sv.checked=true;fire(sv);ot.draw();assert.equal(step("sv").checked,true);
  assert.match(O.textContent,/Shared with the Attack calculator/);assert.ok(!chip("Battlewagon"),"saved units kept per game");
  // ---- drill
  game="40k";
  let t0=0;const dr=w.WHDrill.mount(q("tp-drill"),()=>({game}),esc,{rng:w.WHDrill.seeded(7),now:()=>t0});
  dr.draw();const Dl=q("tp-drill");
  assert.equal(Dl.querySelectorAll(".dr-opt").length,4);
  const right=dr.state.Q.correct,wrong=(right+1)%4;
  t0=2500;Dl.querySelectorAll(".dr-opt")[right].click();
  assert.match(Dl.querySelector(".dr-score").textContent,/1 of 1 right · streak 1 · best 1 · 2\.5 s/);
  assert.match(Dl.querySelector(".dr-explain").textContent,/Right/);assert.match(Dl.querySelector(".dr-explain").textContent,/hit × .* wound/);
  assert.ok(Dl.querySelector(".dr-opt.ok"));assert.ok([...Dl.querySelectorAll(".dr-opt")].every(b=>b.disabled));
  Dl.querySelector('[data-dr="next"]').click();
  Dl.querySelectorAll(".dr-opt")[(dr.state.Q.correct+1)%4].click();
  assert.match(Dl.querySelector(".dr-score").textContent,/1 of 2 right · streak 0 · best 1/);assert.match(Dl.querySelector(".dr-explain").textContent,/Not quite: it's/);
  assert.ok(Dl.querySelector(".dr-opt.bad")&&Dl.querySelector(".dr-opt.ok"));
  const lv=Dl.querySelector('[data-dr="level"]');lv.value="2";fire(lv);assert.match(Dl.querySelector(".dr-attack").textContent,/^BS \d\+, S\d+, AP/);
  game="aos";dr.draw();assert.match(Dl.textContent,/Age of Sigmar/);assert.match(Dl.querySelector(".dr-score").textContent,/0 of 0/);
  for(const el of [A,O,Dl])assert.ok(!/know thy enemy/i.test(el.textContent));
}
console.log("tactics_tabs_ui: ok");
