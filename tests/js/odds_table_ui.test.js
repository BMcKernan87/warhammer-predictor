// Damage odds table on the page with jsdom at phone and desktop widths: the table, the change view, the cell
// breakdown, "your numbers" and filling from synthetic 40K and AoS lists. No rules bundle needed.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const X=require("./fixtures/ab_roster.js"),A=require("./fixtures/aos_roster.js");
const html=read("index.html");
assert.ok(html.indexOf('src="odds_table.js"')>html.indexOf('src="calc.js"'),"odds_table.js loads after calc.js");
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window;
  Object.defineProperty(w,"innerWidth",{value:width});
  w.eval("var GAME='40k';");
  for(const f of ["calc.js","tactics.js","mission_planner.js","rules_in_play.js","army_breakdown.js","attack_calc.js","aos_magic.js","aos_play.js","odds_table.js"])w.eval(read(f));
  const doc=w.document,wrap=doc.getElementById("tp-odds-wrap"),el=doc.getElementById("tp-odds");
  assert.ok(wrap&&doc.getElementById("tactical-planner").contains(wrap),"odds table sits in the tactical planner");
  const fire=(e,ev="change")=>e.dispatchEvent(new w.Event(ev,{bubbles:true}));
  let game="40k",match={A:X.A,B:X.B},deps={loadout:X.loadout};
  const ui=w.WHOddsTable.mount(el,()=>({game,match,names:{A:"Army A",B:"Army B"},deps}),esc);
  ui.draw();
  const t=el.querySelector("table.ot-t");
  assert.ok(t.parentElement.classList.contains("scroll"),"the table scrolls sideways if a phone is narrower than it");
  assert.equal(t.querySelectorAll("tbody tr").length,25);assert.equal(t.querySelectorAll("thead th").length,7);
  const cell=(h,wd,s)=>el.querySelector(`[data-c="${h},${wd},${s}"]`);
  assert.equal(cell(3,4,5).textContent,"22%");assert.equal(cell(2,2,7).textContent,"69%");
  // default "your numbers": BS3+ S4 into T4 Sv3+ AP0, highlighted
  assert.ok(cell(3,4,3).classList.contains("ot-on"));
  // the change view: +1 to hit on a 3+ is +25%
  const tick=k=>{const b=el.querySelector(`[data-step="${k}"]`);b.checked=!b.checked;fire(b);};
  tick("hit+");
  assert.match(cell(3,4,5).textContent,/28%\+25%/);assert.match(cell(6,4,7).textContent,/\+100%/);
  // 2+ to hit can't get better: those cells say "max", and the note under the table says why
  assert.equal(cell(2,4,3).textContent,"14%max");assert.ok(cell(2,4,3).classList.contains("ot-cap"));
  assert.match(el.querySelector(".ot-caps").textContent,/unmodified 1 always fails/);
  assert.equal(el.querySelectorAll(".ot-cap").length,30,"all 2+ hit rows");
  // stacking: +1 to hit and −1 to hit cancel (modifiers capped at ±1), shown as "cancel"
  tick("hit-");assert.match(cell(3,4,5).textContent,/22%cancel/);assert.match(el.querySelector(".ot-caps").textContent,/cancel out/);
  tick("hit-");tick("rrh1");assert.match(cell(3,4,5).textContent,/32%\+46%/,"+1 to hit and re-roll 1s: 5/6 x 7/6");
  // a wasted change in the stack is named in the breakdown
  cell(2,4,3).click();assert.match(el.querySelector(".ot-detail").textContent,/Adds nothing here: \+1 to hit/);
  el.querySelector('[data-k="clear"]').click();assert.equal(el.querySelectorAll("[data-step]:checked").length,0);
  // a cell's breakdown lists every change, biggest first
  cell(4,4,4).click();
  assert.match(el.querySelector(".ot-detail").textContent,/3\/6 hit × 3\/6 wound × 3\/6 fail the save = 13%/);
  assert.match(el.querySelector(".ot-detail").textContent,/Re-roll failed hits/);
  // your numbers: change AP to -2 and the highlight moves to save 5+
  const ap=el.querySelector('[data-f="ap"]');ap.value="-2";fire(ap);
  assert.ok(cell(3,4,5).classList.contains("ot-on"));assert.match(el.querySelector(".ot-res").textContent,/save 5\+/);
  // fill from the lists
  const pw=el.querySelector('select[data-p="w"]'),pt=el.querySelector('select[data-p="t"]');
  pw.value=[...pw.options].find(o=>/Bolter/i.test(o.textContent)).value;fire(pw);
  const pt2=el.querySelector('select[data-p="t"]');pt2.value=[...pt2.options].find(o=>o.textContent==="Boyz").value;fire(pt2);
  el.querySelector('[data-p="fill"]').click();
  assert.equal(el.querySelector('[data-f="T"]').value,"5");assert.match(el.querySelector(".ot-res").textContent,/wounds on 5\+, save 5\+/);
  // rules of thumb
  assert.match(el.textContent,/6\+ to 5\+ doubles the damage/);
  assert.ok(!/know thy enemy/i.test(el.textContent));
  // Age of Sigmar: same table from the AoS kernel, AoS steps and fields, fill from AoS lists
  assert.ok(!/Casting and chanting/.test(el.textContent),"no casting table in 40K");
  game="aos";match={A:A.A,B:A.B};deps={};ui.draw();
  assert.match(el.textContent,/Age of Sigmar 4th edition/);
  assert.match(el.textContent,/Casting and chanting/);assert.match(el.textContent,/Casting value/);
  assert.ok(el.querySelector("details .ot-t").parentElement.classList.contains("scroll"),"casting table scrolls sideways on a phone");
  assert.ok(el.querySelector('[data-step="critM"]'),"AoS Crit steps offered");
  {const t=k=>{const b=el.querySelector(`[data-step="${k}"]`);b.checked=true;fire(b);};t("crit2");t("critM");
   assert.equal(el.querySelector('[data-step="crit2"]').checked,false,"one Crit ability per weapon");el.querySelector('[data-k="clear"]').click();}assert.ok(el.querySelector('[data-f="rend"]'));
  const pw2=el.querySelector('select[data-p="w"]');pw2.value=[...pw2.options].find(o=>/Lance/.test(o.textContent)).value;fire(pw2);
  const pt3=el.querySelector('select[data-p="t"]');pt3.value="0";fire(pt3);
  el.querySelector('[data-p="fill"]').click();
  assert.equal(el.querySelector('[data-f="hit"]').value,"3");assert.match(el.querySelector(".warn").textContent,/Anti-X/);
  assert.match(el.querySelector(".ot-res").textContent,/damage/);
}
// page wiring: the planner, calculator and odds table have their own Tactics tab, not the Matchup page
{
  const doc=new JSDOM(html).window.document,tab=doc.getElementById("v-tactics");
  assert.ok(tab&&tab.contains(doc.getElementById("tactical-planner")),"planner is in the Tactics tab");
  for(const id of ["tp-attack-wrap","tp-odds-wrap","tp-40k","tp-aos"])assert.ok(tab.contains(doc.getElementById(id)),id+" in the Tactics tab");
  assert.ok(!doc.getElementById("v-predict").contains(doc.getElementById("tactical-planner")),"no longer on the Matchup page");
  assert.ok(doc.querySelector('#v-predict a[href="#tactics"]'),"Matchup page points to the tab");
  assert.ok(doc.querySelector('nav a[data-view="tactics"]'),"nav link");
  assert.match(html,/const view = \["predict", "tactics",/);
}
assert.match(html,/WHOddsTable\.mount/);assert.match(html,/otRender\(\)/);
console.log("odds_table_ui: ok");
