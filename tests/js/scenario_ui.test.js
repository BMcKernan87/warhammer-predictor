// Scenario sub-tab on the page with jsdom at phone and desktop widths, 40K and AoS, with the synthetic rosters
// from tests/js/fixtures (no rules bundle). Run: NODE_PATH=/tmp/wh-ui/node_modules node tests/js/scenario_ui.test.js
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {JSDOM}=require("jsdom");
const read=p=>fs.readFileSync(path.join(__dirname,"../../web",p),"utf8");
const X=require("./fixtures/ab_roster.js"),Y=require("./fixtures/aos_roster.js");
const html=read("index.html");
assert.ok(html.indexOf('src="scenario.js"')>html.indexOf('src="attack_calc.js"')&&html.indexOf('src="scenario.js"')>html.indexOf('src="calc.js"'),"scenario.js loads after the calculators");
const esc=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
const tick=()=>new Promise(r=>setTimeout(r,0));
(async()=>{
  for(const width of [400,1280]){
    const dom=new JSDOM(html,{runScripts:"outside-only",pretendToBeVisual:true}),w=dom.window,doc=w.document;
    Object.defineProperty(w,"innerWidth",{value:width});
    w.eval("var GAME='40k';");
    for(const f of ["calc.js","rules_in_play.js","army_breakdown.js","attack_calc.js","aos_magic.js","aos_play.js","scenario.js"])w.eval(read(f));
    const el=doc.getElementById("tp-scenario");assert.ok(el);
    const fire=(e,ev="change")=>e.dispatchEvent(new w.Event(ev,{bubbles:true}));
    // 40K: two made-up armies; the default units are not in them, so the first units are picked
    let game="40k";
    const rules={"40k":{"Army A":{units:[X.gunline,X.leader,X.tank]},"Army B":{units:[X.boyz,X.wagon]}},aos:{"Testers":Y.rulesA,"Others":Y.rulesB}};
    const ui=w.WHScenario.mount(el,()=>({game,armies:Object.keys(rules[game]),rulesFor:a=>Promise.resolve(rules[game][a]),deps:{loadout:X.loadout}}),esc);
    await ui.draw();
    const sel=k=>el.querySelector(`[data-sc="${k}"]`);
    assert.equal(sel("A-army").value,"Army A");assert.equal(sel("B-army").value,"Army B");
    // units without weapons (the Battlewagon) are not offered
    assert.deepEqual([...sel("B-unit").options].map(o=>o.value),["Boyz"]);
    sel("A-unit").value="Leader";fire(sel("A-unit"));await tick();
    sel("A-army").value="Army B";fire(sel("A-army"));await tick();
    assert.equal(sel("A-unit").value,"Boyz");assert.equal(sel("A-models").value,"20","datasheet size by default");
    sel("B-army").value="Army A";fire(sel("B-army"));await tick();
    sel("B-unit").value="Leader";fire(sel("B-unit"));await tick();
    const out=()=>el.querySelector(".sc-out").textContent;
    assert.match(out(),/20 Boyz charge and fight Leader: expected/);assert.match(out(),/Leader fights back/);
    assert.match(out(),/Target profile used: T4, save 3\+/);
    // fewer models: flagged as not a datasheet size, and the numbers change
    const before=out();sel("A-models").value="12";fire(sel("A-models"));await tick();
    assert.match(el.textContent,/12 is not a datasheet unit size/);assert.notEqual(out(),before);assert.match(out(),/^12 Boyz/);
    // who strikes first appears only when both sides fight
    assert.ok(sel("first"));sel("first").value="target";fire(sel("first"));await tick();
    assert.match(out(),/^Leader strikes first against 12 Boyz/);
    sel("reply").value="none";fire(sel("reply"));await tick();
    assert.equal(sel("first"),null);assert.match(out(),/No reply/);
    // optional buffs per side: the attack calculator's list (charge flags left to the scenario); ticking one changes the numbers
    assert.ok(el.querySelector('details.sc-buffs [data-sc="A-buff-hit"]'));
    assert.equal(el.querySelector('[data-sc="A-buff-charged"]'),null);
    const plain=out();sel("A-buff-hit").checked=true;fire(sel("A-buff-hit"));await tick();
    assert.notEqual(out(),plain);assert.match(out(),/with the buffs ticked for each side \(Boyz: \+1 to hit\)/);
    assert.match(el.querySelector("details.sc-buffs summary").textContent,/buffs \(1\)/);
    sel("A-buff-rerollHits").value="ones";fire(sel("A-buff-rerollHits"));await tick();
    assert.match(out(),/Boyz: \+1 to hit, Re-roll hits 1s/);
    // tables scroll sideways on a phone; nothing uses the forbidden name
    el.querySelectorAll("table").forEach(t=>assert.ok(t.parentElement.classList.contains("scroll")));
    // AoS: switching game resets to that game's armies
    game="aos";await ui.draw();
    assert.equal(sel("A-army").value,"Testers");assert.deepEqual([...sel("A-models").parentElement.textContent.matchAll(/Datasheet sizes?: ([^\n]+)/g)].length,1);
    sel("B-army").value="Others";fire(sel("B-army"));await tick();
    assert.equal(sel("B-unit").value,"Bone Beast");
    sel("B-unit").value="Shield Spearmen";fire(sel("B-unit"));await tick();
    assert.equal(sel("B-models").value,"20","reinforced size by default");
    assert.equal(sel("A-unit").value,"Blood Lord","units in name order");sel("A-unit").value="Night Knights";fire(sel("A-unit"));await tick();
    assert.match(out(),/10 Night Knights charge and fight 20 Shield Spearmen/);assert.match(out(),/survivors fight back/);
    assert.match(out(),/STRIKE-FIRST units fight before others/);
    assert.ok(!/know thy enemy/i.test(doc.body.textContent));
  }
  console.log("scenario_ui: ok");
})().catch(e=>{console.error(e);process.exit(1);});
