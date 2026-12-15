"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
const {compare} = require("../../web/game_reply.js");

function scene(game,gap=8.01) {
  const aos = game === "aos";
  function unit(side,unitName,x) {
    return {game,version:1,step:4,unitId:side,unitName,side,
      rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
      domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",
      models:[model(side+"1",x,20)]};
  }
  return {own:unit("A",aos ? "Brutes" : "Necron Warriors",5),
    foes:[unit("B",aos ? "Grave Guard" : "Boyz",6+gap)]};
}

function model(id,x,y,mm=25.4,hp=1) {
  return {id,pos:[x,y],hp,maxHp:1,base:{shape:"round",widthMm:mm,heightMm:mm}};
}

for (const game of ["40k","aos"]) {
  const aos = game === "aos", extra = aos ? .5 : 0, zone = aos ? 3 : 2;
  test(game+" · compare plain dice with the existing tactical calculator and apply the VTT tolerance", () => {
    const odds = aos ? require("../../web/aos_play.js").chargeChance : require("../../web/tactics.js").chargeChance;
    for (let i=0;i<=48;i++) {
      const gap = 3.25+i/4;
      const {hold,move} = compare(scene(game,gap),"B",6,2);
      assert.equal(hold.ways,Math.round(36*odds(gap)));
      assert.equal(move.ways,Math.round(36*odds(gap+2)));
    }
    const check = compare(scene(game),"B",2,3);
    assert.deepEqual([check.hold.need,check.hold.ways,check.move.need,check.move.ways,check.answer],
      aos ? [8,15,5,30,"hold"] : [9,10,6,26,"hold"]);
    const at = delta => compare(scene(game,12+extra+delta),"B",6,2);
    assert.equal(at(0).hold.ways,1);
    assert.equal(at(.9e-6).answer,"move");
    assert.match(at(1e-6).reason,/rounding/);
    assert.equal(at(1.1e-6).hold.ways,0);
    assert.equal(at(1.1e-6).answer,"tie");
  });

  test(game+" · translate the living formation and recompute both nearest badges before comparing dice", () => {
    const s = scene(game,8);
    s.own.models.push(model("A2",5,21.2));
    s.own.models.unshift(model("A0",10,20,25.4,0));
    s.foes[0].models = [model("B1",14,19),model("B2",14,20.2),model("B3",8,18,25.4,0)];
    const before = structuredClone(s);
    const {hold,move,answer} = compare(s,"B",0,3);
    assert.deepEqual([hold.mover.n,hold.enemy.n,move.mover.n,move.enemy.n],[2,2,3,1]);
    assert.deepEqual(move.friends.map(m => m.pos),[[5,17],[5,18.2]]);
    assert.ok(move.gap > hold.gap);
    assert.equal(answer,"tie");
    assert.deepEqual(s,before);
    s.foes[0].models = [model("B1",14,20),model("B2",14.1,21.5,50.8)];
    assert.equal(compare(s,"B",0,3).hold.enemy.n,2);
  });

  test(game+" · reject engaged positions, disputed boundaries and off-board bases", () => {
    assert.match(compare(scene(game,zone-.1),"B",6,3).reason,/outside/);
    assert.match(compare(scene(game,zone+2.9),"B",2,3).reason,/outside/);
    assert.match(compare(scene(game,zone+3),"B",2,3).reason,/boundary/);
    assert.match(compare(scene(game),"B",6,5).reason,/board/);
    assert.equal(compare(scene(game),"B",8,1),null);
    assert.equal(compare(scene(game),"B",6,12.5),null);
  });
}

test("withhold the entire grade on conflicting source evidence or unsupported formations", () => {
  for (const damage of [
    u => u.rulesVersion = "unknown", u => u.domainVersion = "unknown", u => u.step--,
    u => u.side = "A", u => u.models[0].base.shape = "oval", u => u.models[0].hp = 0,
    u => u.models[0].pos = [NaN,4], u => u.models[0].id = "A1", u => u.models[0].pos = [5,20],
    u => u.models.push(model("B2",20,25)), u => u.models.push(model("B2",14,20))
  ]) {
    const s = scene("aos");
    damage(s.foes[0]);
    const r = compare(s,"B",2,3);
    assert.ok(!r || r.reason && !r.hold && !r.answer,String(damage));
  }
  const s = scene("40k");
  s.foes.push(s.foes[0]);
  assert.ok(compare(s,"B",2,3).reason);
  assert.ok(compare(s,"future",2,3).reason);
  assert.ok(compare({reason:"Unavailable"},"B",2,3).reason);
});

function setup(t) {
  const {window:w} = new JSDOM("<main></main><aside></aside>",{runScripts:"outside-only"});
  t.after(() => w.close());
  for (const name of ["game_interchange","game_models","game_screen","game_detour","game_reply","game_reply_view"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const doc = w.document, q = name => doc.querySelector("[data-reply-"+name+"]");
  function select(name,value) {
    q(name).value = value;
    q(name).dispatchEvent(new w.Event("change",{bubbles:true}));
  }
  const mount = s => w.WHGameReplyView.mount(doc.querySelector("main"),doc.querySelector("aside"),s);
  return {doc,q,select,mount};
}

for (const game of ["40k","aos"]) {
  test(game+" · commit before revealing, inspect each gap and reset when a control changes", t => {
    const {doc,q,select,mount} = setup(t), s = scene(game), before = structuredClone(s);
    mount(s);
    select("dir",2);
    assert.match(doc.body.textContent,game === "40k" ? /40K.*full gap/ : /AoS.*½″/);
    assert.doesNotMatch(doc.body.textContent,game === "40k" ? /AoS|½″/ : /40K|full gap/);
    assert.equal(q("reveal").disabled,true);
    assert.equal(q("answer"),null);
    assert.equal(q("result").textContent,"");
    assert.equal(doc.querySelector(".screen-gap"),null);
    q("show=move").click();
    assert.equal(q("show=move").getAttribute("aria-pressed"),"true");
    q("guess").click();
    assert.equal(q("answer"),null);
    q("reveal").click();
    assert.equal(q("answer").dataset.replyAnswer,"hold");
    assert.match(q("result").textContent,game === "40k" ? /Correct.*9\+.*10\/36.*6\+.*26\/36/ : /Correct.*8\+.*15\/36.*5\+.*30\/36/);
    const line = () => doc.querySelector(".screen-gap").getAttribute("x1"), x = line();
    q("show=hold").click();
    assert.notEqual(line(),x);
    assert.ok(q("guess").matches(":disabled"));
    q("reset").click();
    assert.equal(doc.activeElement,q("guess"));
    assert.equal(q("answer"),null);
    q("guess").click();
    select("dir",6);
    assert.equal(q("reveal").disabled,true);
    q("guess").click();
    q("reveal").click();
    assert.match(q("answer").textContent,/Recheck.*Move/);
    select("length",1);
    assert.equal(q("answer"),null);
    assert.equal(doc.querySelector(".screen-gap"),null);
    assert.deepEqual(s,before);
  });
}

test("escaped labels, narrow rounding, impossible rolls and unsupported opponent selection", t => {
  const {doc,q,select,mount} = setup(t), s = scene("40k",8.0002);
  s.foes[0].unitName = "<img src=x>";
  const extra = scene("40k",17).foes[0];
  extra.unitId = "C";
  const oval = scene("40k").foes[0];
  oval.unitId = "D";
  oval.models[0].base.shape = "oval";
  s.foes.push(extra,oval);
  mount(s);
  assert.equal(doc.querySelector("img"),null);
  q("guess").click();
  q("reveal").click();
  assert.match(q("result").textContent,/>8.00″9\+/);
  select("foe","C");
  assert.equal(q("answer"),null);
  doc.querySelector("[data-reply-guess][value=tie]").click();
  q("reveal").click();
  assert.match(q("result").textContent,/Correct.*Neither.*Beyond 2D6.*0\/36/);
  select("foe","D");
  assert.equal(q("answer"),null);
  assert.equal(q("board"),null);
  assert.equal(q("reveal"),null);
  assert.match(q("result").textContent,/round/);
  mount({reason:"No revealed opponent."});
  assert.equal(doc.body.textContent,"No revealed opponent.");
});
