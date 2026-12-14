"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");

function setup(t, game = "40k") {
  const {window:w} = new JSDOM("<main></main>", {runScripts:"outside-only"});
  t.after(() => w.close());
  for (const name of ["game_interchange","game_models","game_formation_view","game_screen","game_screen_view","game_model_view"]) {
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  }
  const host = w.document.querySelector("main");
  const aos = game === "aos";
  const model = (id,x,hp,extra={}) => ({id,pos:[x,10],hp,maxHp:3,
    base:{shape:"round",widthMm:32,heightMm:32},...extra});
  const snapshot = {game,version:1,step:2,unitName:aos ? "Grave Guard" : "Warriors",side:aos ? "B" : "A",
    ...(aos ? {rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9",allocatedDamage:2}
      : {rulesVersion:"40k-11e-autonomous-practice-1",domainVersion:"40k-11e-practice-4"}),
    models:[model("one",12,3,{path:[[9,6],[9,10],[12,10]]}),model("two",33,0),model("three",16,2)],
    objectives:[{id:"o1",name:"Far",pos:[33,10]},{id:"o2",name:"Centre",pos:[10,10]}]};
  const mount = (opts,data=snapshot) => w.WHGameModelView.mount(host,data,opts);
  const q = name => host.querySelector("[data-model-" + name + "]");
  const all = name => [...host.querySelectorAll("[data-model-" + name + "]")];
  function change(id) {
    q("objective").value = id;
    q("objective").dispatchEvent(new w.Event("change",{bubbles:true}));
  }
  return {w,host,snapshot,mount,q,all,change};
}

test("close-up picks the nearest living formation, scales its footprints and shows only current routes", t => {
  const {w,host,snapshot,mount,q,all} = setup(t);
  const before = JSON.stringify(snapshot);
  const view = mount({modelId:"two",objectiveId:"gone"});
  assert.equal(view.open,false);
  q("inspector").open = true;
  assert.equal(view.open,true);
  assert.equal(view.modelId,"one");
  assert.equal(view.objectiveId,"o2");
  assert.equal(view.chosenModelId,undefined);
  assert.equal(view.chosenObjectiveId,undefined);
  assert.equal(q("objective").value,"o2");
  assert.deepEqual(all("id").map(m => m.textContent),["1","3"]);
  assert.equal(all("pin").length,2);
  assert.equal(host.querySelector("[data-game-map-unit]"),null);
  assert.match(q("stats").textContent,/3\/3 wounds.*round · 32 mm.*7″ from \(9″, 6″\)/);
  const base = q("board").querySelector("ellipse"), marker = host.querySelector(".model-marker");
  assert.ok(Math.abs(base.getAttribute("rx")/marker.getAttribute("r") - 32/40) < 1e-6);
  q('view="route"').click();
  assert.equal(q("board").querySelector("polyline").getAttribute("points").split(" ").length,3);
  q('pin="three"').dispatchEvent(new w.MouseEvent("click",{bubbles:true}));
  assert.equal(view.modelId,"three");
  assert.equal(view.chosenModelId,"three");
  assert.equal(q('id="three"').getAttribute("aria-pressed"),"true");
  assert.match(q("stats").textContent,/2\/3 wounds.*No route supplied/);
  assert.equal(q('view="route"').hidden,true);
  assert.equal(q("board").querySelector("polyline"),null);
  assert.equal(JSON.stringify(snapshot),before);
});

test("guess first, reveal edge gaps, retry and reset on another objective or step", t => {
  const {host,mount,q,all,change} = setup(t);
  const view = mount({open:true,modelId:"three",objectiveId:"o1"});
  assert.equal(view.modelId,"three");
  assert.equal(view.objectiveId,"o1");
  assert.equal(view.chosenModelId,"three");
  assert.equal(view.chosenObjectiveId,"o1");
  assert.equal(q("result").textContent,"");
  assert.equal(host.querySelector(".model-range"),null);
  assert.doesNotMatch(host.innerHTML,/0\.58″|4\.58″|Outside|contribute OC/);
  q("reveal").click(); // none is a valid answer
  assert.match(q("result").textContent,/2 of 2.*Outside/);
  change("o2");
  assert.equal(q("result").textContent,"");
  assert.equal(view.objectiveId,"o2");
  assert.equal(view.chosenObjectiveId,"o2");
  assert.equal(view.modelId,"three");
  assert.equal(host.querySelector(".model-range"),null);
  assert.deepEqual(all("guess").map(m => m.value),["one","three"]);
  q("guess").click();
  q('id="one"').click();
  const marker = host.querySelector(".model-marker").outerHTML;
  assert.equal(q("guess").checked,true);
  q('view="formation"').click();
  q("reveal").click();
  assert.ok(all("guess").every(input => input.disabled));
  const ring = host.querySelector(".model-range");
  assert.equal(host.querySelector(".model-marker").outerHTML,marker);
  const [x,y,r] = ["cx","cy","r"].map(attr => Number(ring.getAttribute(attr)));
  assert.ok(x-r > 0 && x+r < 600 && y-r > 0 && y+r < 360);
  assert.match(q("result").textContent,/2 of 2.*0\.58″In range.*4\.58″Outside.*contribute OC/);
  q("reset").click();
  assert.equal(q("result").textContent,"");
  assert.ok(all("guess").every(input => !input.checked && !input.disabled));
  q("reveal").click();
  assert.match(q("result").textContent,/1 of 2.*Recheck/);
  mount(view);
  assert.equal(q("result").textContent,"");
  assert.equal(q("inspector").open,true);
});

test("AoS unit damage stays separate and unsupported bases are left ungraded", t => {
  const {host,snapshot,mount,q,all} = setup(t,"aos");
  snapshot.models[2].base = {shape:"oval",widthMm:60,heightMm:35};
  mount({modelId:"three"});
  assert.match(host.textContent,/2 damage allocated to the unit/);
  assert.match(q("stats").textContent,/2\/3 health.*oval · 60 × 35 mm/);
  assert.match(q("drill").textContent,/Model 3 · Unresolved/);
  assert.deepEqual(all("guess").map(m => m.value),["one"]);
  q("reveal").click();
  assert.match(q("result").textContent,/0 of 1.*battleplan.*Control/);
  assert.doesNotMatch(host.textContent,/OC|wounds/);
  snapshot.models[0].base = snapshot.models[2].base;
  mount();
  assert.equal(q("reveal"),null);
  assert.match(q("drill").textContent,/No measurable bases/);
});

test("close calls do not print a misleading rounded 3 inches outside", t => {
  const {snapshot,mount,q} = setup(t);
  snapshot.models[0].pos[0] = 10 + 36/25.4 + 3.0001;
  mount();
  q("reveal").click();
  assert.match(q("result").textContent,/>3″Outside/);
});

test("rendering is safe for imported names and handles unavailable data without stale controls", t => {
  const {host,snapshot,mount,q} = setup(t);
  snapshot.unitName = '<img src=x onerror="fail()">';
  snapshot.objectives[1].name = '</option></select><script>fail()</script>';
  mount();
  assert.match(host.textContent,/onerror/);
  assert.equal(host.querySelector("script,img"),null);
  mount({}, {reason:"No placement recorded yet."});
  assert.match(host.textContent,/No placement recorded yet/);
  assert.equal(q("board"),null);
  snapshot.models.forEach(m => m.hp = 0);
  mount();
  assert.match(host.textContent,/No surviving models/);
  assert.equal(q("reveal"),null);
  assert.equal(mount({},null),null);
  assert.equal(host.innerHTML,"");
});

for (const game of ["40k","aos"]) test(game+" · route comparison commits before revealing the longer detour", t => {
  const {w,host,snapshot,mount,q} = setup(t,game);
  snapshot.models[2].path = [[16,4],[16,10]];
  const before = JSON.stringify(snapshot);
  const route = name => host.querySelector("[data-route-"+name+"]");
  const view = mount({open:true});
  assert.doesNotMatch(q("stats").textContent,/7″/);
  q("guess").click();
  q('view="compare"').click();
  assert.equal(q("drill").hidden,true);
  assert.equal(q("picker").hidden,true);
  assert.deepEqual([...route("first").options].map(o => o.textContent),["Model 1","Model 3"]);
  assert.equal(route("second").value,"three");
  assert.equal(host.querySelectorAll("polyline.model-route").length,2);
  assert.equal(host.querySelector(".model-direct"),null);
  assert.equal(route("reveal").disabled,true);
  route("reveal").click();
  assert.doesNotMatch(host.innerHTML,/7\.00″|6\.00″|data-route-winner/);
  route('guess="second"').click();
  assert.equal(route("result").textContent,"");
  route("reveal").click();
  assert.match(route("winner").textContent,/Check the paths.*Model 1 travelled 1\.00″ farther/);
  assert.match(route("result").textContent,/7\.00″5\.00″2\.00″.*6\.00″6\.00″0\.00″.*Model 3 ended farther/);
  assert.match(route("result").textContent,/4\.00″ \+ 3\.00″/);
  assert.match(route("result").textContent,game === "40k" ? /contribute OC/ : /contribute Control/);
  assert.ok(route("guess").matches(":disabled"));
  assert.equal(host.querySelectorAll(".model-direct").length,1);
  // Choosing the other model swaps the pair instead of comparing a model with itself.
  route("first").value = "three";
  route("first").dispatchEvent(new w.Event("change",{bubbles:true}));
  assert.equal(route("second").value,"one");
  assert.equal(view.modelId,"three");
  assert.equal(route("result").textContent,"");
  assert.equal(route("reveal").disabled,true);
  assert.equal(w.document.activeElement,route("first"));
  route('guess="second"').click();
  route("reveal").click();
  assert.match(route("winner").textContent,/Correct.*Model 1/);
  route("reset").click();
  assert.equal(host.querySelector(".model-direct"),null);
  assert.equal(w.document.activeElement,route("guess"));
  assert.equal(route("reveal").disabled,true);
  q('view="objective"').click();
  assert.equal(q("guess").checked,true);
  assert.equal(q("drill").hidden,false);
  assert.equal(route("first"),null);
  assert.equal(JSON.stringify(snapshot),before);
});

test("pairs use the displayed precision, omit missing paths and forget answers on remount", t => {
  const {host,snapshot,mount,q} = setup(t);
  mount();
  assert.equal(q('view="compare"'),null);
  snapshot.models[2].path = [[16,2.996],[16,10]];
  snapshot.objectives = [];
  const view = mount({open:true});
  q('view="compare"').click();
  host.querySelector('[data-route-guess="tie"]').click();
  host.querySelector("[data-route-reveal]").click();
  assert.match(host.querySelector("[data-route-winner]").textContent,/Correct.*Same distance/);
  mount(view);
  assert.equal(host.querySelector("[data-route-winner]"),null);
  q('view="compare"').click();
  assert.equal(host.querySelector("[data-route-reveal]").disabled,true);
  assert.equal(host.querySelector("[data-route-guess]:checked"),null);
});

function formationUI(t, game, positions) {
  const {w,host,snapshot,mount,q} = setup(t,game);
  // Use one-inch round bases. Keep a dead model between active badges.
  const member = (id,x,hp=3) => ({id,pos:[x,10],hp,maxHp:3,
    base:{shape:"round",widthMm:25.4,heightMm:25.4}});
  snapshot.models = positions.map((x,i) => member("p"+i,x));
  snapshot.models.splice(1,0,member("removed",8,0));
  const before = structuredClone(snapshot);
  const form = name => host.querySelector("[data-formation-"+name+"]");
  const omit = id => {
    form("omit").value = id;
    form("omit").dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  const pin = id => q('pin="'+id+'"').dispatchEvent(new w.MouseEvent("click",{bubbles:true}));
  const check = (guess,contact) => {
    form('guess="'+guess+'"').click();
    if (contact) form('contact="'+contact+'"').click();
    form("reveal").click();
  };
  return {w,host,snapshot,mount,q,before,form,omit,pin,check};
}

for (const game of ["40k","aos"]) test(game+" · contact, links and a reversible trial casualty", t => {
  // The span of the two outer bases exceeds the system's neighbour limit.
  const {w,host,snapshot,mount,q,before,form,omit,pin,check} =
    formationUI(t,game,[10,11,game === "40k" ? 13.25 : 12.25]);
  const view = mount({open:true,modelId:"p1"});
  q("guess").click();
  q('view="coherency"').click();
  assert.deepEqual([...form("omit").options].map(o => o.textContent),
    ["As recorded","Remove model 1","Remove model 3","Remove model 4"]);
  assert.equal(q("drill").hidden,true);
  assert.match(form("drill").textContent,game === "40k" ? /40K practice.*2″.*9″/ : /AoS practice.*0.5″/);
  assert.equal(form("reveal").disabled,true);
  form('contact="yes"').click();
  form("reveal").click();
  assert.equal(form("result").textContent,"");
  assert.equal(host.querySelector(".formation-link,.formation-contact,.formation-short"),null);
  check("yes");
  assert.match(form("verdict").textContent,/Correct.*In coherency/);
  assert.ok(form("guess").matches(":disabled"));
  assert.match(form("touching").textContent,/prediction correct.*1 and 3/);
  assert.equal(host.querySelectorAll(".formation-link").length,2);
  assert.equal(host.querySelectorAll(".formation-contact").length,1);
  assert.ok(form("result").querySelector("details"));
  const recorded = q("board").outerHTML;
  omit("p1");
  assert.equal(form("result").textContent,"");
  assert.equal(form("reveal").disabled,true);
  assert.equal(host.querySelector(".formation-contact,.formation-short"),null);
  assert.equal(host.querySelector(".formation-omitted").dataset.modelPin,"p1");
  assert.match(host.querySelector("figcaption").textContent,/Hypothetical loss.*Model 3/);
  check("yes","yes");
  assert.match(form("verdict").textContent,/Check the links.*Out of coherency/);
  assert.match(form("result").textContent,/recorded formation passed.*Model 1 is isolated.*Model 4 is isolated.*2 separate groups/);
  assert.match(form("touching").textContent,/Recheck contact.*No bases touch/);
  assert.equal(host.querySelectorAll(".formation-short").length,2);
  assert.equal(host.querySelector(".formation-link"),null);
  form("reset").click();
  assert.equal(w.document.activeElement,form("guess"));
  assert.equal(form("omit").value,"p1");
  assert.equal(form("result").textContent,"");
  assert.equal(host.querySelector(".formation-short"),null);
  pin("p2");
  assert.equal(form("omit").value,"p2");
  check("yes");
  assert.match(form("verdict").textContent,/Correct/);
  pin("p2");
  assert.equal(form("omit").value,"");
  check("yes");
  assert.equal(q("board").outerHTML,recorded);
  assert.equal(view.chosenModelId,"p1");
  q('view="objective"').click();
  assert.equal(q("guess").checked,true);
  assert.equal(form("verdict"),null);
  assert.equal(host.querySelector(".formation-link,.formation-contact"),null);
  assert.deepEqual(snapshot,before);
});

test("separated pairs and a long connected line fail for different reasons", t => {
  const {mount,q,form,check,snapshot} = formationUI(t,"40k",[8,9,14,15]);
  mount();
  q('view="coherency"').click();
  check("no");
  assert.match(form("result").textContent,/2 separate groups.*1, 3 \/ 4, 5.*4.00″/);
  assert.doesNotMatch(form("result").textContent,/isolated/);
  snapshot.models = [8,10.75,13.5,16.25,19].map((x,i) =>
    ({...snapshot.models[0],pos:[x,10],id:"m"+i}));
  mount();
  q('view="coherency"').click();
  check("no");
  assert.match(form("result").textContent,/Correct.*one connected group.*10.00″.*exceeds the 9″/);
  assert.doesNotMatch(form("result").textContent,/separate groups|isolated/);
});

test("AoS recomputes neighbours at six survivors without importing span or wound checks", t => {
  const {mount,q,form,omit,check} = formationUI(t,"aos",[7,8,9,10,11,12,13]);
  mount();
  q('view="coherency"').click();
  assert.match(form("drill").textContent,/two neighbours/);
  check("no");
  assert.match(form("result").textContent,/Correct.*only one neighbour/);
  omit("p0");
  assert.match(form("drill").textContent,/one neighbour/);
  check("yes");
  assert.match(form("result").textContent,/Correct.*recorded formation failed.*With six left/);
  assert.doesNotMatch(form("drill").textContent,/9″|40K|wounds/);
});

test("unsupported bases have no grade and can never be removed to unlock a partial answer", t => {
  const {mount,q,form,pin,snapshot} = formationUI(t,"aos",[8,10]);
  snapshot.models[2].base = {shape:"oval",widthMm:44,heightMm:32};
  mount();
  q('view="coherency"').click();
  pin("p1");
  assert.match(form("drill").textContent,/Unresolved.*round base/);
  assert.equal(form("reveal"),null);
  assert.equal(form("omit"),null);
  snapshot.models[2].hp = 0;
  mount();
  assert.equal(q('view="coherency"'),null);
});

test("contact and small non-zero gaps have consistent labels in both summary and breakdown", t => {
  for (const [gap,widest,entry] of [[0,"0″","0″Touching"],[0.0004,"<0.01″","<0.01″Linked"],
      [2.0002,">2″",">2″No link"],[9.0002,">9″",">9″No link"]]) {
    const {mount,q,form,check} = formationUI(t,"40k",[10,11+gap]);
    mount();
    q('view="coherency"').click();
    check("yes");
    assert.ok(form("result").textContent.includes("Widest gap · " + widest));
    assert.ok(form("result").textContent.includes(entry));
  }
});

test("a long formation has a readable position key even if labels cannot fit the bases", t => {
  const {mount,q,form,snapshot,check} = formationUI(t,"aos",Array.from({length:19},(_,i) => 3+i*2));
  snapshot.models.forEach(m => { m.base.widthMm = m.base.heightMm = 10; });
  mount();
  q('view="coherency"').click();
  assert.equal(q("board").querySelector("text"),null);
  const key = form("key");
  assert.equal(key.hidden,false);
  assert.match(key.textContent,/Model 20\(39″, 10″\)round · 10 mm/);
  assert.equal(key.querySelectorAll("li").length,19);
  key.open = true;
  check("no");
  assert.equal(key.open,true);
  q('view="formation"').click();
  assert.equal(key.hidden,true);
  assert.equal(key.open,false);
});

test("screen compares a crossing with a clear direction, escapes labels and resets on edits", t => {
  const {w,host,snapshot,mount,q} = setup(t);
  snapshot.models = [snapshot.models[0]];
  snapshot.unitId="uA";
  const foe = structuredClone(snapshot);
  Object.assign(foe,{unitId:"uB",side:"B",unitName:'</option><img onerror=x>'});
  Object.assign(foe.models[0],{id:"enemy",pos:[17,12.5]});
  const before = JSON.stringify([snapshot,foe]);
  mount({open:true,screen:()=>({own:snapshot,foes:[foe]})});
  const get = key => host.querySelector("[data-screen-"+key+"]");
  const change = (key,value) => {
    get(key).value=value;
    get(key).dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  q('view="screen"').click();
  assert.equal(host.querySelector("img"),null);
  assert.match(get("foe").textContent,/onerror/);
  change("dir","2");
  change("length","10");
  get("unit").click();
  get("line").click();
  get("reveal").click();
  assert.equal(get("path").dataset.screenPath,"true");
  assert.match(get("path").textContent,/Both ends are clear/);
  assert.ok(get("unit").matches(":disabled"));
  get("alternative").click();
  assert.equal(w.document.activeElement,get("dir"));
  assert.equal(get("reveal").disabled,true);
  assert.equal(get("path"),null);
  get("unit").click();
  get("line").click();
  get("reveal").click();
  assert.equal(get("path").dataset.screenPath,"false");
  change("dir","0");
  assert.match(get("quiz").textContent,/off the board/);
  assert.equal(get("reveal"),null);
  q('view="objective"').click();
  assert.equal(get("board"),null);
  assert.equal(get("result"),null);
  assert.equal(JSON.stringify([snapshot,foe]),before);
});
