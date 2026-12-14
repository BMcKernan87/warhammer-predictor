"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const {compare} = require("../../web/game_loss.js");

// One-inch bases with gaps of 2″ or 0.5″. The west marker reaches model 1 only.
function unit(game = "40k", n = 3) {
  const aos = game === "aos";
  return {game,step:2,version:1,side:"A",unitName:aos ? "Brutes" : "Warriors",
    ...(aos ? {rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9",allocatedDamage:2} :
      {rulesVersion:"40k-11e-autonomous-practice-1",domainVersion:"40k-11e-practice-4"}),
    models:Array.from({length:n},(_,i) => ({id:"m"+i,hp:3,maxHp:3,pos:[10+i*(aos ? 1.5 : 3),10],
      base:{shape:"round",widthMm:25.4,heightMm:25.4}})),
    objectives:[{id:"o1",name:"West",pos:[6,10]},{id:"o2",name:"Centre",pos:[13,10]}]};
}

for (const game of ["40k","aos"]) {
  test(game + " · a coherent group beats a split with more bases on the marker", () => {
    const s = unit(game), original = structuredClone(s);
    const r = compare(s,"o1","m0","m1");
    assert.equal(r.winner,"first");
    assert.deepEqual(r.first.inRange,[]);
    assert.deepEqual(r.second.inRange,["m0"]);
    assert.equal(r.second.check.groups.length,2);
    assert.equal(compare(s,"o1","m1","m0").winner,"second");
    assert.deepEqual(s,original);
  });

  test(game + " · break ties only between coherent survivors, otherwise neither", () => {
    const s = unit(game);
    const r = compare(s,"o1","m0","m2");
    assert.ok(r.first.coherent && r.second.coherent);
    assert.deepEqual([r.first.count,r.second.count,r.winner],[0,1,"second"]);
    assert.equal(compare(s,"o2","m0","m2").winner,"tie");
    const broken = compare(unit(game,4),"o1","m1","m2");
    assert.equal(broken.winner,"neither");
    const lone = compare(unit(game,2),"o1","m0","m1");
    assert.equal(lone.winner,"second");
    assert.equal(lone.first.check.required,0);
  });
}

test("AoS changes the neighbour count after a single loss. 40K still measures the full span", () => {
  const seven = compare(unit("aos",7),"o1","m0","m6");
  assert.equal(seven.before.required,2);
  assert.equal(seven.before.coherent,false);
  assert.equal(seven.first.check.required,1);
  assert.equal(seven.winner,"second");
  assert.equal(compare(unit("aos",8),"o1","m0","m7").winner,"neither");
  const five = compare(unit("40k",5),"o1","m0","m1");
  assert.ok(five.before.overSpan && five.second.check.overSpan && !five.first.check.overSpan);
  assert.equal(five.winner,"first");
});

test("unsupported variants, ambiguous identities and questionable placements never get a grade", () => {
  const invalid = (s,marker="o1",a="m0",b="m1") => {
    const r = compare(s,marker,a,b);
    assert.ok(r.reason);
    assert.equal(r.winner,undefined);
  };
  invalid(null);
  invalid(unit(),"gone");
  invalid(unit(),"o1","m0","m0");
  invalid(unit(),"o1","m1","gone");
  for (const change of [
    s => s.rulesVersion = "future",
    s => s.models[0].hp = 0,
    s => s.models[2].id = "m0",
    s => s.models[0].pos = [13,10],
    s => s.models[0].base.shape = "oval",
    s => s.models[0].pos[0] = 0,
    s => s.modelsRemaining = 2,
    s => s.objectives.push(s.objectives[0]),
    s => s.objectives[0].pos = [NaN,10],
    s => s.objectives[0].pos[0] = 10 - .5 - 20/25.4 - 3.000001
  ]) {
    const s = unit();
    change(s);
    invalid(s);
  }
});

function setup(t,s) {
  const {window:w} = new JSDOM("<main></main>",{runScripts:"outside-only"});
  t.after(() => w.close());
  for (const name of ["game_interchange","game_models","game_model_view","game_loss","game_loss_view"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const host = w.document.querySelector("main");
  const q = key => host.querySelector("[data-loss-"+key+"]");
  const enter = () => host.querySelector('[data-model-view="loss"]').click();
  const change = (key,value) => {
    q(key).value = value;
    q(key).dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  const mount = () => w.WHGameModelView.mount(host,s,{open:true,objectiveId:"o1"});
  const view = mount();
  enter();
  return {w,host,q,view,enter,change,mount};
}

test("loss choices keep recorded numbers, wait for a guess, then show two independent diagrams", t => {
  const s = unit();
  s.models.splice(1,0,{...s.models[0],id:"past",hp:0});
  s.objectives[1].name = "<img src=x>";
  const original = structuredClone(s);
  const {w,host,q,view,enter,change,mount} = setup(t,s);
  assert.equal(host.querySelector("img"),null);
  assert.deepEqual([...q("first").options].map(o => o.text),["Model 1","Model 3","Model 4"]);
  assert.equal(q("winner"),null);
  assert.ok(q("reveal").disabled);
  assert.equal(q("board").querySelector(".model-range,.formation-link,.formation-omitted"),null);
  q("guess").click();
  assert.equal(q("result").textContent,"");
  q("reveal").click();
  assert.equal(q("winner").dataset.lossWinner,"first");
  assert.match(q("result").textContent,/Correct.*Without #1.*0 in range.*Without #3.*2 separate groups.*OC/);
  const omitted = () => q("board").querySelector(".formation-omitted").dataset.modelPin;
  assert.equal(omitted(),"m0");
  assert.ok(q("board").querySelector(".model-range"));
  assert.equal(q("board").querySelectorAll(".formation-link").length,1);
  q('show="second"').click();
  assert.equal(omitted(),"m1");
  assert.equal(q("board").querySelectorAll(".formation-short").length,2);
  assert.equal(view.modelId,"m0");
  q("reset").click();
  assert.equal(w.document.activeElement,q("guess"));
  assert.equal(q("winner"),null);
  assert.ok(q("reveal").disabled);
  change("first","m1");
  assert.equal(q("second").value,"m0");
  q("guess").click();
  q("reveal").click();
  assert.match(q("result").textContent,/Recheck/);
  change("objective","o2");
  assert.equal(q("winner"),null);
  assert.ok(q("reveal").disabled);
  assert.equal(view.objectiveId,"o1");
  q("guess").click();
  host.querySelector('[data-model-view="formation"]').click();
  assert.equal(q("board"),null);
  enter();
  assert.equal(q("first").value,"m0");
  assert.ok(q("reveal").disabled);
  assert.deepEqual(s,original);
  mount();
  assert.equal(q("quiz"),null);
});

test("AoS keeps unit damage separate and an unsupported trial offers no answer", t => {
  const s = unit("aos",7);
  const {q,host,mount,enter,change} = setup(t,s);
  change("second","m6");
  assert.match(q("quiz").textContent,/one neighbour within 0.5″/);
  q("guess").click();
  q("reveal").click();
  assert.equal(q("winner").dataset.lossWinner,"second");
  assert.match(q("result").textContent,/Control/);
  assert.doesNotMatch(q("result").textContent,/OC/);
  assert.match(host.textContent,/2 damage allocated/);
  s.models[0].base.shape = "oval";
  mount();
  enter();
  assert.match(q("quiz").textContent,/round base/);
  assert.equal(q("reveal"),null);
  assert.equal(q("board"),null);
  s.models.length = 1;
  mount();
  assert.equal(host.querySelector('[data-model-view="loss"]'),null);
});
