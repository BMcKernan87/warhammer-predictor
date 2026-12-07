// Age of Sigmar panels on the page with jsdom at phone and desktop widths: the attack calculator, the AoS
// section of the tactical planner, and the page wiring (Rules in play, Army breakdown, list profile).
// Synthetic warscrolls from tests/js/fixtures/aos_roster.js; no rules bundle needed.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const R=require("./fixtures/aos_roster.js");
const html=read("index.html");
assert.ok(html.indexOf('src="aos_play.js"')>html.indexOf('src="calc.js"'),"aos_play.js loads after calc.js");
assert.ok(html.indexOf('src="aos_play.js"')<html.indexOf('src="tactics_ui.js"'),"aos_play.js loads before tactics_ui.js");
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
for(const width of [400,1280]){
  const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window;
  Object.defineProperty(w,"innerWidth",{value:width});
  w.eval("var GAME='aos';");w.esc=esc;
  for(const f of ["calc.js","mission_planner.js","tactics.js","aos_play.js","tactics_ui.js"])w.eval(read(f));
  const doc=w.document,q=id=>{const e=doc.getElementById(id);assert.ok(e,id);return e;};
  const fire=(el,ev="change")=>el.dispatchEvent(new w.Event(ev,{bubbles:true}));
  // attack calculator
  const el=q("tp-attack"),F={A:w.WHAoS.formationEffects(R.rulesA,"Night Riders"),B:null};
  const ui=w.WHAoS.attack.mount(el,()=>({match:{A:R.A,B:R.B},names:{A:"Testers",B:"Others"},formation:F,deps:{}}),esc);
  ui.draw();
  assert.match(el.textContent,/Base attack/);assert.match(el.textContent,/With buffs and enemy debuffs/);
  assert.ok(el.querySelector("table.pipe").parentElement.classList.contains("scroll"),"result table scrolls sideways on a phone");
  assert.match(el.textContent,/Lance/);
  const before=el.querySelector(".ac-out").textContent;
  const ch=el.querySelector('[data-b="charged"]');ch.checked=true;fire(ch);
  assert.notEqual(el.querySelector(".ac-out").textContent,before,"ticking charged recomputes");
  assert.match(el.textContent,/Thirst: \+1 to wound/);assert.match(el.textContent,/Charge \+1 Damage/);
  const ward=el.querySelector('[data-d="ward"]');ward.value="5";fire(ward);assert.match(el.textContent,/Ward 5\+/);
  const tgt=el.querySelector('[data-k="tgt"]');tgt.value="1";fire(tgt);assert.match(el.textContent,/Bone Beast/);
  const side=el.querySelector('[data-k="side"]');side.value="B";fire(side);assert.match(el.querySelector('[data-k="att"]').textContent,/Shield Spearmen/);
  // tactical planner, AoS section
  w.MATCH={a:{found:R.A.found.map((e,i)=>({...e,key:"a"+i}))},b:{found:R.B.found.map((e,i)=>({...e,key:"b"+i}))}};
  w.deck=()=>JSON.parse(read("missions_aos.json"));
  w.aosPlan=x=>Object.keys(w.deck().battleplans).find(n=>String(x||"").includes(n))||null;
  w.state=()=>({lay:"Into the Fire"});
  w.WHTacticalUI.init();w.WHTacticalUI.render({fa:"Testers",fb:"Others",ma:"",mb:"",la:"",lb:"",ft:"",lay:"Into the Fire"});
  assert.equal(q("tactical-planner").hidden,false);assert.equal(q("tp-40k").hidden,true);assert.equal(q("tp-aos").hidden,false);
  assert.match(q("tp-aos").textContent,/Bone Beast: in reserve \(Lurk\)/);
  q("tpa-dist").value="7.5";fire(q("tpa-dist"),"input");assert.match(q("tpa-charge-out").textContent,/58\.3%/);
  q("tpa-dice").value="3";fire(q("tpa-dice"));assert.match(q("tpa-charge-out").textContent,/90\.7%/);
  for(const [id,v] of [["tpa-mine-1",1],["tpa-theirs-1",2],["tpa-bt-1",1],["tpa-mine-2",3],["tpa-theirs-2",2],["tpa-bt-2",0]])q(id).value=String(v);
  q("tpa-calc").click();assert.match(q("tpa-out").textContent,/Option 1: 8 VP/);assert.match(q("tpa-out").textContent,/Option 2: 10 VP/);
  // back to 40K: the 40K section returns and the AoS one hides
  w.eval("GAME='40k';");w.WHTacticalUI.render({fa:"A",fb:"B",ma:"",mb:"",la:"",lb:"",ft:""});
  assert.equal(q("tp-40k").hidden,false);assert.equal(q("tp-aos").hidden,true);
  assert.ok(!/know thy enemy/i.test(doc.body.textContent));
}
// page wiring: the AoS panels use aos_play.js
for(const re of [/RIP_API\(\)\.factsBlock/,/AB_API\(\)\.html/,/AP_API\(\)\.html/,/WHAoS\.attack\.mount/,/WHAoS\.tactics\.promptBlock/,/id="rip-sub"/,/id="ab-sub"/])assert.match(html,re);
assert.match(read("app2.js"),/WHAoS\.rip/);
console.log("aos_ui: ok");
