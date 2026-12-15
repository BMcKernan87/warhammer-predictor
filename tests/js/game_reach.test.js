/* Source snapshots use inch centres and 1″ discs unless specified. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const {JSDOM} = require("jsdom");
const {compare} = require("../../web/game_reach.js");

function unit(game="40k",positions=[[10,10],[11,10]],marker=[20,10]) {
  return {game,step:2,version:1,unitId:"ours",side:"A",
    ...(game === "40k" ? {rulesVersion:"40k-11e-autonomous-practice-1",domainVersion:"40k-11e-practice-4"} :
      {rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9"}),
    models:positions.map(([x,y,hp=1,mm=25.4],i) => ({id:"m"+i,hp,maxHp:1,pos:[x,y],
      base:{shape:"round",widthMm:mm,heightMm:mm}})),
    objectives:[{id:"o1",name:"East <img>",pos:marker},{id:"o2",name:"Far",pos:[57,10]}]};
}
const wall = {name:"Wall <img>",x:16.75,y:9,w:1,h:2};

for (const game of ["40k","aos"]) {
  test(game+" · count only the survivors, preserving badge numbers and source observations", () => {
    const u = unit(game,[[10,10],[20,10,0],[11,10]]);
    const saved = structuredClone(u);
    const result = compare(u,"o1",6);
    assert.deepEqual(result.centre,[10.5,10]);
    assert.equal(result.before.count,0);
    assert.equal(result.best.count,2);
    assert.equal(result.best.distance,6);
    assert.deepEqual(result.best.rows.map(m => [m.n,m.pos]),[[1,[16,10]],[3,[17,10]]]);
    assert.equal(compare(u,"o1",5).best.count,1);
    assert.equal(compare(u,"o1",4.5).best.distance,0);
    const trial = compare(u,"o1",6,[wall]);
    assert.equal(trial.blocked.model,3);
    assert.equal(trial.blocked.terrain,1);
    assert.equal(trial.blocked.distance,5.5);
    assert.equal(trial.best.count,1);
    assert.equal(trial.best.distance,5);
    assert.deepEqual(u,saved);
  });
}

test("stop short when spending the allowance loses coverage, include the exact centre, favour hold on a tie", () => {
  const u = unit("40k",[10,11,12,15,18].map(x => [x,10]),[19.6,10]);
  const {best,stops} = compare(u,"o1",7);
  assert.equal(best.count,5);
  assert.equal(best.distance,5.5);
  assert.equal(stops.at(-1).count,4);
  assert.ok(Math.abs(stops.at(-1).distance-6.4) < 1e-9);
  const atMarker = compare(unit("aos",[[10,10],[11,10]],[10.5,10]),"o1",24);
  assert.equal(atMarker.best.distance,0);
  assert.equal(atMarker.best.count,2);
  assert.equal(atMarker.stops.length,1);
  assert.equal(compare(unit(),"o2",24).stops.length,49);
});

test("board edges, a diagonal move, a thin obstacle between stops and contact at the start", () => {
  const corner = compare(unit("40k",[[1,1]],[0,0]),"o1",6);
  assert.equal(corner.blocked.distance,1);
  assert.ok(Math.abs(corner.stops.at(-1).rows[0].pos[0]-(1-Math.SQRT1_2*.5)) < 1e-12);
  const tiny = unit("40k",[[10,10,1,5]]);
  assert.equal(compare(tiny,"o1",6,[{...wall,x:10.2,w:.05}]).stops.length,1);
  assert.equal(compare(unit(),"o1",6,[{...wall,x:11.5}]).blocked.fraction,0);
});

test("retain the VTT marker boundary and withhold uncertain stops", () => {
  const measure = extra => compare(unit("40k",[[10,10]],[14+20/25.4+extra,10]),"o1",.5);
  assert.equal(measure(0).best.count,1);
  assert.equal(measure(.000002).best.count,0);
  assert.match(measure(.000001).reason,/rounding/);
});

test("validate exercise inputs, version and system-specific formation before grading", () => {
  for (const n of [NaN,.1,0,1.25,24.5,"6",null,undefined]) assert.ok(compare(unit(),"o1",n).reason);
  for (const terrain of [null,{},[null],[{...wall,w:-3}]]) assert.ok(compare(unit(),"o1",6,terrain).reason);
  const u = unit();
  assert.ok(compare(u,"missing",6).reason);
  assert.ok(compare({...u,domainVersion:"unknown"},"o1",6).reason);
  assert.ok(compare({...u,objectives:[u.objectives[0],u.objectives[0]]},"o1",6).reason);
  const spaced = [[10,10],[12,10]];
  assert.match(compare(unit("aos",spaced),"o1",6).reason,/coherency/);
  assert.ok(compare(unit("40k",spaced),"o1",6).best);
  u.models[0].base.shape = "oval";
  assert.match(compare(u,"o1",6).reason,/round/);
});

for (const game of ["40k","aos"]) {
  test(game+" · commit a count, compare stops, reset and change assumptions without leaking the answer", t => {
    const {window:w} = new JSDOM("<main></main>",{runScripts:"outside-only"});
    t.after(() => w.close());
    for (const name of ["game_interchange","game_models","game_screen","game_detour","game_reach","game_reach_view","game_model_view"])
      w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
    const find = query => w.document.querySelector(query), q = key => find("[data-reach-"+key+"]");
    const choose = (key,value) => {
      q(key).value = value;
      q(key).dispatchEvent(new w.Event("change",{bubbles:true}));
    };
    const u = unit(game), saved = structuredClone(u);
    const inspector = w.WHGameModelView.mount(find("main"),u,{open:true,terrain:[wall]});
    find('[data-model-view="reach"]').click();
    assert.ok(q("board"));
    assert.ok(find(".detour-wall"));
    assert.equal(find("img"),null);
    assert.equal(q("reveal").disabled,true);
    assert.equal(q("count"),null);
    assert.equal(find(".model-range"),null);
    assert.equal(q("stop"),null);
    choose("guess",1);
    q("reveal").click();
    assert.match(q("count").textContent,/Correct/);
    assert.equal(q("count").dataset.reachCount,"1");
    assert.equal(q("guess").disabled,true);
    assert.ok(find(".model-range"));
    assert.match(q("result").textContent,/meets T1/);
    assert.match(q("result").textContent,game==="40k" ? /Battle-shock/ : /battleplan/);
    assert.doesNotMatch(q("result").textContent,game==="40k" ? /battleplan/ : /Battle-shock/);
    assert.match(q("detail").textContent,/#2/);
    choose("stop",0);
    assert.match(q("detail").textContent,/No bases/);
    q("reset").click();
    assert.equal(q("guess"),w.document.activeElement);
    assert.equal(q("count"),null);
    choose("guess",1);
    choose("objective","o2");
    assert.equal(q("guess").value,"");
    choose("guess",0);
    q("reveal").click();
    assert.equal(q("count").dataset.reachCount,"0");
    choose("budget",.5);
    assert.equal(q("result").textContent,"");
    assert.equal(find(".model-range"),null);
    choose("guess",0);
    q("reveal").click();
    find('[data-model-view="formation"]').click();
    assert.equal(q("result"),null);
    assert.equal(inspector.objectiveId,"o1");
    find('[data-model-view="reach"]').click();
    assert.equal(q("objective").value,"o1");
    assert.equal(q("budget").value,"6");
    assert.equal(q("reveal").disabled,true);
    assert.deepEqual(u,saved);
  });
}
