"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
const {compare} = require("../../web/game_pressure.js");

function scene(game) {
  const threshold = 3+20/25.4+.5;
  function unit(side,name,points) {
    return {game,version:1,side,step:15,unitId:side,unitName:name,
      ...(game === "40k" ? {rulesVersion:"40k-11e-autonomous-practice-1",domainVersion:"40k-11e-practice-4"}
        : {rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9",allocatedDamage:1}),
      models:points.map(([x,hp=2,mm=25.4],i) => ({id:side+i,hp,maxHp:2,pos:[x,20],base:{shape:"round",widthMm:mm,heightMm:mm}})),
      objectives:[{id:"o1",pos:[30,20],name:"Middle"},{id:"o2",pos:[20,20],name:"Left"}]};
  }
  const aos = game === "aos";
  return {own:unit("A",aos ? "Brutes" : "Warriors",[[29,0],[30-threshold],[28],[22]]),
    foes:[unit("B",aos ? "Grave Guard" : "Boyz",[[32],[30+threshold+.000002]])]};
}

for (const game of ["40k","aos"]) {
  test(game+" · include 3″ ties, skip dead models and remove only one nearest living base", () => {
    const s = scene(game), before = structuredClone(s), r = compare(s,"B","o1");
    assert.deepEqual([r.own.count,r.foe.count,r.own.after,r.foe.after],[2,1,1,0]);
    assert.deepEqual([r.own.nearest.n,r.foe.nearest.n],[3,1]);
    assert.deepEqual(r.own.rows.map(m => m.n),[2,3,4]);
    assert.ok(Math.abs(r.own.rows[0].gap-3)<1e-12);
    assert.deepEqual(r.foe.rows.map(m => m.inRange),[true,false]);
    const left = compare(s,"B","o2");
    assert.deepEqual([left.own.count,left.foe.count,left.own.after,left.foe.after],[1,0,0,0]);
    assert.deepEqual(s,before);
  });

  test(game+" · the closest edge can differ from the closest centre, tied overlaps use badge order", () => {
    const s = scene(game), [a,b,c] = s.own.models;
    b.pos = [27,20];
    c.pos = [30,23.2];
    c.base.widthMm = c.base.heightMm = 50.8;
    assert.equal(compare(s,"B","o1").own.nearest.n,3);
    b.pos = [29.4,20];
    c.pos = [30,21.4];
    assert.equal(a.hp,0);
    const r = compare(s,"B","o1");
    assert.equal(r.own.nearest.n,2);
    assert.equal(r.own.nearest.gap,0);
  });
}

test("uncertain range, unsupported discs and mismatched markers or snapshots cannot produce partial counts", () => {
  for (const damage of [
    u => u.rulesVersion = "other", u => u.step--, u => u.side = "A", u => u.objectives = null,
    u => u.objectives[0].pos[0]++, u => u.objectives.push(u.objectives[0]),
    u => u.models[1].pos[0] = 30+3+20/25.4+.5+1e-6,
    u => u.models[0].base.shape = "oval", u => u.models[0].pos = [28,20]
  ]) {
    const s = scene("40k");
    damage(s.foes[0]);
    const r = compare(s,"B","o1");
    assert.ok(!r || r.reason && !r.own,String(damage));
  }
  assert.equal(compare(scene("40k"),"A","o1"),null);
  assert.equal(compare(scene("aos"),"B","o9"),null);
});

function setup(t,game) {
  const {window:w} = new JSDOM("<main></main><aside></aside>",{runScripts:"outside-only"});
  t.after(() => w.close());
  for (const name of ["game_interchange","game_models","game_screen","game_pressure","game_pressure_view"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const doc = w.document, q = name => doc.querySelector("[data-pressure-"+name+"]");
  const select = (name,value) => {
    q(name).value=String(value);
    q(name).dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  const mount = (s,id) => w.WHGamePressureView.mount(doc.querySelector("main"),doc.querySelector("aside"),s,id);
  return {doc,q,select,mount,s:scene(game)};
}

for (const game of ["40k","aos"]) {
  test(game+" · commit counts, inspect losses independently, retry and change marker", t => {
    const {doc,s,q,select,mount} = setup(t,game), before = structuredClone(s);
    mount(s,"o1");
    assert.equal(q("reveal").disabled,true);
    assert.equal(doc.querySelector(".model-range"),null);
    assert.equal(q("result").textContent,"");
    assert.equal(q("loss"),null);
    select("own",2);
    assert.equal(q("reveal").disabled,true);
    select("enemy",0);
    q("reveal").click();
    assert.match(q("result").textContent,/Both units.*2 of 3.*Correct.*1 of 2.*Recheck.*>3″Outside/);
    assert.match(q("result").textContent,game === "aos" ? /battleplan.*Control/ : /OC.*Battle-shock/);
    assert.doesNotMatch(q("result").textContent,game === "aos" ? /OC|Battle-shock/ : /battleplan/);
    assert.ok(doc.querySelector(".model-range"));
    select("loss","own");
    assert.match(q("trial").textContent,/Model 3.*2 → 1/);
    select("loss","foe");
    assert.match(q("trial").textContent,/E1.*1 → 0/);
    assert.equal(doc.querySelectorAll(".formation-omitted").length,1);
    q("reset").click();
    assert.equal(doc.activeElement,q("own"));
    assert.equal(q("loss"),null);
    assert.equal(q("own").value,"");
    assert.equal(q("enemy").value,"");
    select("enemy",0);
    select("objective","o2");
    assert.equal(q("reveal").disabled,true);
    assert.equal(q("enemy").value,"");
    select("enemy",0);
    select("own",1);
    q("reveal").click();
    assert.match(q("result").textContent,/Only the selected unit.*0 of 2.*Correct/);
    assert.deepEqual(s,before);
  });
}

test("escaped labels, two zeros, unsupported opponent switch and unavailable scenes", t => {
  const {doc,s,q,select,mount} = setup(t,"aos");
  s.own.objectives[1].name = s.foes[0].unitName = "<img src=x>";
  for (const u of [s.own,s.foes[0]]) u.objectives[1].pos = [40,40];
  const extra = structuredClone(s.foes[0]);
  extra.unitId = "C";
  extra.models[1].base.shape = "oval";
  s.foes.push(extra);
  mount(s,"o2");
  assert.equal(q("objective").value,"o2");
  assert.equal(doc.querySelector("img"),null);
  select("enemy",0);
  select("own",0);
  q("reveal").click();
  assert.match(q("result").textContent,/Neither unit.*Correct.*Correct/);
  select("foe","C");
  assert.equal(q("board"),null);
  assert.equal(q("result").textContent,"");
  assert.match(q("quiz").textContent,/round bases/);
  mount({reason:"No opponent revealed."});
  assert.equal(q("foe"),null);
  assert.equal(doc.querySelector("aside").textContent,"No opponent revealed.");
});
