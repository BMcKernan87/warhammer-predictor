"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
const {compare,timing} = require("../../web/game_sequence.js");

function board(game,first=[20,20],second=[14,20]) {
  const aos = game === "aos";
  function unit(id,unitName,pos,side="A") {
    return {game,step:6,unitId:id,unitName,side,version:1,
      rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
      domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",
      models:[{id:id+"1",pos,hp:1,maxHp:1,base:{shape:"round",widthMm:25.4,heightMm:25.4}}],
      objectives:[{id:"o1",name:"Centre",pos:[20,20]}]};
  }
  return {own:unit("u1",aos ? "Brutes" : "Warriors",first),
    allies:[unit("u2",aos ? "Ardboyz" : "Immortals",second)],
    foes:[unit("e",aos ? "Grave Guard" : "Boyz",[30,29],"B")]};
}
function order(dir,length,bend=0,budget=8) { return {dir,length,bend,budget}; }
function plan(game,a=order(2,4),b=order(2,6),window="clear") {
  return {a,b,clock:game==="aos" ? "first-first" : "first",window,allyId:"u2",objectiveId:"o1",foeId:"e"};
}
for (const game of ["40k","aos"]) {
  test(game+" · a replacement uses a vacated base but cannot arrive first", () => {
    const scene = board(game), inputs = plan(game);
    const before = structuredClone({scene,inputs});
    const {ab,ba,answer,initial} = compare(scene,[],inputs);
    assert.equal(answer,"ab");
    assert.equal(ba.blocked,"b");
    assert.match(ba.why,/friendly/);
    assert.equal(ba.steps.length,0);
    assert.deepEqual(ab.steps.map(s => s.unit),["a","b"]);
    assert.deepEqual(ab.steps.map(s=>s.b.snapshot.models[0].pos),[[14,20],[20,20]]);
    assert.deepEqual(ab.steps[1].a.snapshot.models[0].pos,[24,20]);
    assert.deepEqual(initial.a.snapshot.models[0].pos,[20,20]);
    assert.ok(ab.steps[0].a.ways > initial.a.ways);
    assert.deepEqual({scene,inputs},before);
  });

  test(game+" · moving first can close the partner’s bend and reversing frees the lane", () => {
    const scene = board(game,[20,14],[17,20]);
    const p = plan(game,order(4,4),order(2,6,-2));
    const result = compare(scene,[],p);
    assert.equal(result.answer,"ba");
    assert.equal(result.ab.steps.length,1);
    assert.equal(result.ab.blocked,"b");
    assert.match(result.ab.why,/friendly/);
    p.b.bend = 0;
    assert.equal(compare(scene,[],p).answer,"both");
    p.b.budget = 5.5;
    const short = compare(scene,[],p);
    assert.equal(short.answer,"neither");
    assert.match(short.ba.why,/allowance/);
  });

  test(game+" · first checkpoint breaks a tie with identical final positions", () => {
    const s = board(game,[20,20],[26,22]);
    const p = plan(game,order(6,6),order(6,4),"each");
    const handoff = compare(s,[],p);
    assert.equal(handoff.answer,"ba");
    assert.equal(handoff.ab.missed,"a");
    assert.deepEqual(handoff.ab.steps.map(f=>f.count),[0,1]);
    assert.deepEqual(handoff.ba.steps.map(f=>f.count),[2,1]);
    p.window = "end";
    assert.equal(compare(s,[],p).answer,"both");
    p.a = order(0,0,0,0);
    assert.equal(compare(s,[],p).answer,"both");
    if (game==="40k") {
      p.window = "command";
      p.a = order(2,6);
      p.b = order(6,4);
      assert.equal(compare(board(game,[14,20],[26,22]),[],p).answer,"neither");
    }
  });

  test(game+" · all other placements count, and unrecorded opponents need no replacement", () => {
    const s = board(game);
    const p = plan(game);
    s.foes = [];
    p.foeId = "";
    assert.equal(compare(s,[],p).answer,"ab");
    const third = board(game,[24,20]).own;
    third.unitId = "u3"; third.models[0].id = "u31";
    s.allies.push(third);
    assert.equal(compare(s,[],p).answer,"neither");
    s.allies.pop();
    assert.equal(compare(s,[{x:21,y:19,w:1,h:2,name:"Wall"}],p).answer,"neither");
  });

  test(game+" · do not grade a missing or inconsistent second unit, marker or ruleset", () => {
    const p = plan(game);
    for (const damage of [
      s=>s.allies[0].unitId="u1", s=>s.allies[0].side="B", s=>s.allies[0].step++,
      s=>s.allies[0].models[0].hp=0, s=>s.allies[0].objectives[0].pos=[21,20],
      s=>s.own.objectives=[], s=>s.allies[0].models[0].base.shape="oval",
      s=>s.foes[0].domainVersion="different",s=>s.allies=[]
    ]) {
      const s = board(game);damage(s);
      assert.ok(compare(s,[],p).reason);
    }
    assert.ok(compare(board(game),[],{...p,clock:"unconfirmed"}).reason);
    const s = board(game,[20+3+20/25.4+.5+1e-6,20],[14,20]);
    assert.ok(compare(s,[],plan(game,order(0,0),order(0,0),"end")).reason);
  });
}

test("40K allows passage through a friendly that blocks AoS ground movement", () => {
  const answer = game => compare(board(game,[20,20],[17,20]),[],plan(game,order(0,0),order(2,6))).answer;
  assert.equal(answer("40k"),"both");
  assert.equal(answer("aos"),"neither");
});

test("first player and declared priority order bound the number of intervening turns", () => {
  assert.equal(timing("40k","first","round").between,1);
  assert.equal(timing("40k","second","round").between,0);
  assert.equal(timing("40k","second","next").between,1);
  assert.equal(timing("40k","first-second","end"),null);
  assert.equal(timing("aos","second-first","command"),null);
  assert.deepEqual(timing("aos","first-second","next"),{between:2,replies:2,consecutive:"opponent"});
  assert.deepEqual(timing("aos","second-first","next"),{between:0,replies:0,consecutive:"own"});
  assert.deepEqual(timing("aos","first-second","round"),{between:1,replies:2,consecutive:"opponent"});
});

function screen(t) {
  const dom = new JSDOM('<div data-trial-map></div><div data-trial-drill></div>',{runScripts:"outside-only"});
  const w = dom.window;
  t.after(() => w.close());
  for (const name of ["interchange","models","screen","traffic","detour","reply","move","sequence","sequence_view"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web/game_"+name+".js"),"utf8"));
  const q = s => w.document.querySelector("[data-sequence-"+s+"]");
  const change = (s,v) => {
    q(s).value=v;
    q(s).dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  const [map,host] = w.document.body.children;
  const mount = (s,phase) => w.WHGameSequenceView.mount(map,host,s,[],"o1",phase);
  return {w,q,host,map,change,mount};
}

for (const game of ["40k","aos"]) test(game+" · hide comparison, review each order, restore positions and replan", t => {
  const {w,q,host,map,change,mount} = screen(t);
  const s = board(game);
  s.allies[0].unitName = "Other <img src=bad>";
  const before = structuredClone(s);
  mount(s);
  assert.equal(host.querySelector("img"),null);
  assert.equal(q("reveal").disabled,true);
  assert.equal(q("answer"),null);
  assert.equal(q("steps").childElementCount,0);
  assert.equal(map.querySelector(".model-range"),null);
  change("a-dir",2);change("a-length",4);
  change("b-dir",2);change("b-length",6);
  change("clock",game === "40k" ? "first" : "first-second");
  const preview = q("board").outerHTML;
  q("guess][value=ab").click();
  assert.equal(q("reveal").disabled,false);
  assert.equal(q("answer"),null);
  q("reveal").click();
  assert.equal(q("answer").dataset.sequenceAnswer,"ab");
  assert.match(q("result").textContent,/Correct/);
  assert.match(q("result").textContent,/Unit 2 blocked/);
  assert.match(q("result").textContent,/Enemy rolls/);
  assert.match(q("result").textContent,game === "aos" ? /consecutive/ : /one enemy turn/);
  assert.equal(q("steps").childElementCount,3);
  const start = q("board").outerHTML;
  q("steps").lastChild.click();
  assert.notEqual(q("board").outerHTML,start);
  q("steps").firstChild.click();
  assert.equal(q("board").outerHTML,start);
  q("reset").click();
  assert.equal(q("board").outerHTML,preview);
  assert.equal(q("answer"),null);
  assert.equal(w.document.activeElement,q("guess"));
  q("guess").click();q("reveal").click();
  change("a-length",0);
  assert.equal(q("answer"),null);
  assert.equal(q("a-bend").disabled,true);
  assert.equal(q("reveal").disabled,true);
  assert.equal(q("steps").childElementCount,0);
  assert.deepEqual(s,before);
});

test("deployment remains qualitative, missing allies and setup review never expose a grade",t => {
  const {q,host,mount,change} = screen(t);
  const s = board("aos");
  mount(s,"Deployment");
  assert.equal(q("orders").hidden,true);
  assert.equal(q("answer"),null);
  assert.equal(q("reveal"),null);
  assert.match(host.textContent,/deployment legality/);
  change("mode","move");
  q("guess").click();q("reveal").click();
  assert.ok(q("answer"));
  change("mode","setup");
  assert.equal(q("answer"),null);
  assert.equal(q("board"),null);
  mount({...s,allies:[]});
  assert.match(host.textContent,/two living friendly/);
  assert.equal(q("guess"),null);
});
