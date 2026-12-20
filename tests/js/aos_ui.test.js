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
  for(const f of ["calc.js","mission_planner.js","tactics.js","aos_magic.js","aos_commands.js","aos_play.js","tactics_ui.js"])w.eval(read(f));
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
  // spells, prayers, auras and battle traits (aos_magic.js): a lore spell for the attacker, ticked and weighted
  {
    const lore={name:"Blood Rage",kind:"Spell Lore",group:"Night Lore",points:"6",text:"Declare: Pick a friendly VAMPIRE WIZARD to cast this spell, pick a visible friendly VAMPIRE unit wholly within 12\" of them to be the target, then make a casting roll of 2D6.\nEffect: Add 1 to wound rolls for the target's combat attacks for the rest of the turn."};
    const rA={...R.rulesA,faction_rules:[...R.rulesA.faction_rules,lore]};
    const MG=w.WHMagic.compute({A:{rules:rA,match:R.A,lores:{"Spell Lore":"Night Lore"},formation:F.A},B:{rules:R.rulesB,match:R.B,lores:{}}},{A:w.WHAoS.unitFacts(R.A,"A"),B:w.WHAoS.unitFacts(R.B,"B")});
    const el2=doc.createElement("div");doc.body.appendChild(el2);
    const ui2=w.WHAoS.attack.mount(el2,()=>({match:{A:R.A,B:R.B},names:{A:"Testers",B:"Others"},formation:F,magic:MG,deps:{}}),esc);ui2.draw();
    assert.match(el2.textContent,/Spells, prayers, manifestations, auras, battle traits and enhancements/);assert.match(el2.textContent,/Blood Rage/);assert.match(el2.textContent,/goes off 72%/);
    const box=el2.querySelector('[data-m]');assert.ok(box&&!box.checked,"spells start unticked");box.checked=true;fire(box);
    assert.match(el2.textContent,/Weighted by the chance the ticked spells and prayers go off/);
    // a warscroll spell has no casting value in the data until the user types one
    const at=el2.querySelector('[data-k="att"]');at.value="1";fire(at);
    const cv=el2.querySelector('[data-cv]');if(cv){cv.value="7";fire(cv);}
    el2.remove();
  }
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
  // N7: run first (D6 + 2D6), At the Double (2D6 after 6"), and run odds
  q("tpa-dice").value="2";fire(q("tpa-dice"));q("tpa-run").value="d6";fire(q("tpa-run"));
  assert.match(q("tpa-charge-out").textContent,/target: 90\.7%\. Without the run: 58\.3%; with At the Double: 100%\..*charge after running/);
  q("tpa-run").value="double";q("tpa-dist").value="13.5";fire(q("tpa-run"));assert.match(q("tpa-charge-out").textContent,/target: 58\.3%/);
  q("tpa-beyond").value="3";fire(q("tpa-beyond"),"input");assert.match(q("tpa-run-out").textContent,/66\.7%\. With At the Double \(1 CP, the roll is 6\): 100%/);
  q("tpa-beyond").value="7";fire(q("tpa-beyond"),"input");assert.match(q("tpa-run-out").textContent,/covers it: 0%.*0% \(more than 6/);
  // casting and chanting odds under Rule checks
  q("tpm-cv").value="7";fire(q("tpm-cv"),"input");assert.match(q("tpm-out").textContent,/Cast: 58%/);
  q("tpm-unbind").value="0";fire(q("tpm-unbind"));assert.match(q("tpm-out").textContent,/goes off after the unbind attempt: 45%/);
  q("tpm-kind").value="prayer";q("tpm-cv").value="4";fire(q("tpm-kind"));assert.match(q("tpm-out").textContent,/Answered this turn: 50%/);
  assert.match(q("tp-aos-checks").textContent,/Chanting value/);
  // command checks under Rule checks (aos_commands.js): Forward to Victory, Power Through, CP budget
  q("tpc-kind").value="ftv";q("tpc-dist").value="9";fire(q("tpc-dist"),"input");assert.match(q("tpc-out").textContent,/27\.8%.*47\.8%/);
  assert.match(q("tpc-out").textContent,/1 of your 4 CP/);q("tpc-cp").value="ua";fire(q("tpc-cp"));assert.match(q("tpc-out").textContent,/of your 6 CP/);
  q("tpc-kind").value="power";q("tpc-health").value="3";q("tpc-thealth").value="5";fire(q("tpc-kind"));assert.match(q("tpc-out").textContent,/can't be used: the target's Health \(5\) is not lower/);
  // M3: eligibility ticks stop a calculation the rules don't allow; the round planner flags conflicts
  q("tpc-kind").value="counter";q("tpc-dist").value="7";q("tpc-ran").checked=true;fire(q("tpc-ran"));
  assert.match(q("tpc-out").textContent,/can't be used by a unit that used a RUN ability/);q("tpc-ran").checked=false;fire(q("tpc-ran"));assert.match(q("tpc-out").textContent,/Counter-charge \(2 CP\)/);
  q("tpc-incombat").checked=true;fire(q("tpc-incombat"));assert.match(q("tpc-out").textContent,/needs a unit that is not in combat/);q("tpc-incombat").checked=false;fire(q("tpc-incombat"));
  q("tpc-addrow").click();q("tpc-addrow").click();
  let rws=q("tpc-rows").querySelectorAll("[data-tpc-row]");assert.equal(rws.length,2);
  rws[0].querySelector("[data-tpc-cmd]").value="Redeploy";fire(rws[0].querySelector("[data-tpc-cmd]"));
  rws=q("tpc-rows").querySelectorAll("[data-tpc-row]");assert.equal(rws[0].querySelector("[data-tpc-turn]").value,"theirs","Redeploy is set to their turn");
  rws[1].querySelector("[data-tpc-cmd]").value="Counter-charge";fire(rws[1].querySelector("[data-tpc-cmd]"));
  rws=q("tpc-rows").querySelectorAll("[data-tpc-row]");for(const r of rws){r.querySelector("[data-tpc-unit]").value="Ardboyz";fire(r.querySelector("[data-tpc-unit]"),"input");}
  assert.match(q("tpc-planout").textContent,/3 of 6 CP planned, 3 left/);assert.match(q("tpc-planout").textContent,/Counter-charge after Redeploy/);
  assert.match(q("tp-aos-checks").textContent,/All ten core commands/);assert.equal(q("tpc-all").querySelectorAll("li").length,10);
  for(const [id,v] of [["tpa-mine-1",1],["tpa-theirs-1",2],["tpa-bt-1",1],["tpa-mine-2",3],["tpa-theirs-2",2],["tpa-bt-2",0]])q(id).value=String(v);
  q("tpa-calc").click();assert.match(q("tpa-out").textContent,/Option 1: 8 VP/);assert.match(q("tpa-out").textContent,/Option 2: 10 VP/);
  // the comparison goes to Pip as a decision prompt, as on the 40K side; changing an input makes it stale
  assert.equal(q("tpa-copy").disabled,false);q("tpa-option-1").value="Hold the home objective";q("tpa-copy").click();
  const dp=q("tpa-decision-prompt").value;assert.match(dp,/CONDITIONAL DECISION POINT \(Age of Sigmar/);
  const rec=JSON.parse(dp.slice(dp.indexOf("{")));assert.equal(rec.battleplan,"Into the Fire");assert.equal(rec.options[0].vp,8);assert.equal(rec.options[1].vp,10);
  assert.equal(rec.roster.A[0].name,"Night Knights");assert.equal(rec.options[0].description,"Hold the home objective");assert.equal(q("tpa-export").hidden,false);
  fire(q("tpa-context"),"input");assert.equal(q("tpa-copy").disabled,false,"free text does not make it stale");fire(q("tpa-mine-1"),"input");assert.equal(q("tpa-copy").disabled,true);assert.match(q("tpa-out").textContent,/compare again/);
  // A missing battle tactic count must survive the scoring form and the copied prompt.
  for(const [id,v] of [["tpa-mine-1",2],["tpa-theirs-1",1],["tpa-bt-1",0],["tpa-mine-2",2],["tpa-theirs-2",2],["tpa-bt-2",""]])q(id).value=String(v);
  q("tpa-calc").click();
  assert.match(q("tpa-out").textContent,/Option 1: 10 VP/);
  assert.match(q("tpa-out").textContent,/Option 2: 6 VP known/);
  assert.doesNotMatch(q("tpa-out").textContent,/scores more/);
  q("tpa-copy").click();
  const raw=q("tpa-decision-prompt").value, cond=JSON.parse(raw.slice(raw.indexOf("{")));
  assert.equal(cond.comparison.status,"conditional");assert.equal(cond.comparison.difference,null);
  assert.equal(cond.options[1].tactics,null);assert.equal(cond.options[1].maxVP,16);
  assert.match(cond.options[1].unresolved.join(" "),/battle tactics/);
  for(const [t,n] of [[0,1],[1,2]]){
    q("tpa-bt-2").value=String(t);fire(q("tpa-bt-2"),"input");assert.ok(q("tpa-export").hidden);
    q("tpa-calc").click();assert.match(q("tpa-out").textContent,new RegExp("option "+n+" scores more"));
  }
  // back to 40K: the 40K section returns and the AoS one hides
  w.eval("GAME='40k';");w.WHTacticalUI.render({fa:"A",fb:"B",ma:"",mb:"",la:"",lb:"",ft:""});
  assert.equal(q("tp-40k").hidden,false);assert.equal(q("tp-aos").hidden,true);
  assert.ok(!/know thy enemy/i.test(doc.body.textContent));
}
// page wiring: the AoS panels use aos_play.js
for(const re of [/RIP_API\(\)\.factsBlock/,/AB_API\(\)\.html/,/AP_API\(\)\.html/,/WHAoS\.attack\.mount/,/WHAoS\.tactics\.promptBlock/,/id="rip-sub"/,/id="ab-sub"/])assert.match(html,re);
assert.match(read("app2.js"),/WHAoS\.rip/);
assert.ok(html.indexOf('src="aos_magic.js"')<html.indexOf('src="aos_play.js"'),"aos_magic.js loads before aos_play.js");
assert.match(html,/magic:c\.magic/);
console.log("aos_ui: ok");
