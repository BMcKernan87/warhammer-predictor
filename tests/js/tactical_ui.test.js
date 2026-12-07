const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const dom=new JSDOM(read("index.html"),{runScripts:"outside-only"});
const w=dom.window;
w.GAME="40k";w.MATCH={a:{found:[{key:"a1",unit:{name:"Unit A",abilities:[]}}]},b:{found:[{key:"b1",unit:{name:"Unit B",abilities:[]}}]}};
w.esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
w.deck=()=>JSON.parse(read("missions_40k.json"));
for(const file of ["mission_planner.js","tactics.js","tactics_ui.js"])w.eval(read(file));
const q=id=>{const e=w.document.getElementById(id);assert.ok(e,id);return e;};
const set=(id,v)=>q(id).value=String(v);
const change=(id,v)=>{set(id,v);q(id).dispatchEvent(new w.Event("change",{bubbles:true}));};
const setup={fa:"Army A",fb:"Army B",ma:"Purge the Foe",mb:"Disruption",la:"",lb:"",ft:""};
w.WHTacticalUI.init();w.WHTacticalUI.render(setup);
assert.equal(q("tp-pair").value,"0");
set("tp-rules","base");change("tp-window","A:end");
set("tp-f-A-condemnedLeft-1","0");set("tp-f-A-condemnedLeft-2","1");
q("tp-calc").click();assert.match(q("tp-out").textContent,/Unresolved/);
for(const side of ["A","B"]){set("tp-total-"+side,0);set("tp-round-"+side,0);}
for(const b of [1,2]){set("tp-cp-"+b,0);set("tp-act-"+b,b);set("tp-protect-"+b,3);}
q("tp-calc").click();assert.match(q("tp-out").textContent,/Army A: 5 VP/);assert.match(q("tp-out").textContent,/Your primary VP: \+5/);
assert.equal(q("tp-copy").disabled,false);q("tp-copy").click();assert.match(q("tp-decision-prompt").value,/CONDITIONAL DECISION POINT/);
q("tp-context").dispatchEvent(new w.Event("input",{bubbles:true}));assert.equal(q("tp-copy").disabled,true);
change("tp-reaction","precision");for(const key of ["weaponPrecision","characterInTarget","visible","attackEligible","allocationStep"])set("rx-"+key,"yes");
set("rx-visible","no");q("tp-reaction-check").click();assert.match(q("tp-reaction-result").textContent,/^INELIGIBLE/);
set("rx-visible","yes");q("tp-reaction-check").click();assert.match(q("tp-reaction-result").textContent,/^ELIGIBLE/);
set("cd-on-0","yes");set("cd-near-0","yes");set("cd-kill-0","no");q("cd-pick-0").checked=true;q("tp-condemn-check").click();assert.match(q("tp-condemn-result").textContent,/^ELIGIBLE/);
w.MATCH.b.found=[{key:"b1",unit:{name:"Bodyguard",abilities:[]},group:1,role:"bodyguard"},{key:"b2",unit:{name:"Leader",abilities:[]},group:1,role:"leader"}];
w.WHTacticalUI.render(setup);
assert.ok(q("tp-condemn-fields").textContent.includes("Bodyguard + Leader"));
assert.equal(w.document.querySelectorAll("#tp-condemn-fields input[type=checkbox]").length,1);
w.GAME="aos";w.WHTacticalUI.render(setup);assert.equal(q("tactical-planner").hidden,true);
// Attack calculator panel inside the planner, driven through its controls at phone and desktop widths
{
  const html=read("index.html");
  assert.ok(html.indexOf('src="attack_calc.js"')>html.indexOf('src="army_breakdown.js"'),"attack_calc.js loads after army_breakdown.js");
  const X=require("./fixtures/ab_roster.js");
  for(const width of [400,1280]){
    const d2=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true}),w2=d2.window;
    Object.defineProperty(w2,"innerWidth",{value:width});
    w2.eval("var GAME='40k';");
    for(const f of ["calc.js","tactics.js","mission_planner.js","board.js","rules_in_play.js","army_breakdown.js","attack_calc.js"])w2.eval(read(f));
    const doc=w2.document,wrap=doc.getElementById("tp-attack-wrap");
    assert.ok(wrap&&doc.getElementById("tactical-planner").contains(wrap),"calculator sits in the tactical planner");
    const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
    const el=doc.getElementById("tp-attack");
    const ui=w2.WHAttackCalc.mount(el,()=>({match:{A:X.A,B:X.B},names:{A:"Army A",B:"Army B"},deps:{loadout:X.loadout}}),esc);
    ui.draw();
    assert.match(el.textContent,/Base attack/);assert.match(el.textContent,/With buffs and enemy debuffs/);
    assert.ok(el.querySelector("table.pipe").parentElement.classList.contains("scroll"),"result table scrolls sideways on a phone");
    const before=el.querySelector(".ac-out").textContent;
    const box=el.querySelector('[data-d="hit"]');box.checked=true;box.dispatchEvent(new w2.Event("change",{bubbles:true}));
    assert.notEqual(el.querySelector(".ac-out").textContent,before,"ticking an enemy debuff recomputes");
    assert.match(el.textContent,/target -1 to be hit/);
    const mode=el.querySelector('[data-k="mode"]');mode.value="melee";mode.dispatchEvent(new w2.Event("change",{bubbles:true}));
    assert.match(el.textContent,/Sword/);
    const side=el.querySelector('[data-k="side"]');side.value="B";side.dispatchEvent(new w2.Event("change",{bubbles:true}));
    assert.match(el.querySelector('[data-k="att"]').textContent,/Boyz/);
    assert.ok(!/know thy enemy/i.test(el.textContent));
  }
}
console.log("Tactical planner DOM interaction, uncertainty, export, reaction and attack calculator tests passed.");
