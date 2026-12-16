/* Synthetic practice only. Rechecking an assumption must leave the original
 * grade, position exposure, private notes and saved cue untouched. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom");
const fs = require("node:fs"), path = require("node:path");

function page(t) {
  const {window:w} = new JSDOM('<main></main><aside><div class="pip-today"></div></aside>',
    {runScripts:"outside-only",url:"https://example.invalid/#games"});
  const errors = [];
  w.addEventListener("error",e => errors.push(e.message));
  t.after(() => { w.close(); assert.deepEqual(errors,[]); });
  for (const file of ["scenario_contract","coach_record","game_course","game_course_view"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",file+".js"),"utf8"));
  const host = w.document.querySelector("main"), today = w.document.querySelector("aside");
  const S = w.WHRecord, C = w.WHGameCourse, V = w.WHGameCourseView;
  const get = (key,area=host) => area.querySelector("[data-course-"+key+"]");
  V.mount(host);
  get("home").open = true;
  function commit(q,area=host) {
    assert.equal(get("check",area),null);
    assert.equal(get("replay",area),null);
    assert.ok(!area.innerHTML.includes(q.check));
    area.querySelector(`[data-course-pick][value="${q.answer}"]`).click();
    get("commit",area).click();
    assert.ok(get("result",area).textContent.includes(q.check));
    const saved = JSON.stringify(S.record());
    const options = [...area.querySelectorAll("[data-course-test]")];
    assert.ok(options.length >= 2,q.id);
    assert.equal(get("effect",area).textContent,"");
    const effects = options.map(input => {
      input.click();
      assert.equal(area.querySelector("[data-course-pick]:checked").value,String(q.answer));
      const text = get("effect",area).textContent;
      assert.ok(text.length > 8,q.id);
      assert.doesNotMatch(text,/undefined|NaN/);
      return text;
    });
    assert.equal(new Set(effects).size,options.length,q.id);
    assert.equal(JSON.stringify(S.record()),saved,q.id);
    return effects;
  }
  return {w,get,commit,C,S,V,today};
}

for (const army of ["necrons","orks","orruks","soulblight"]) {
  test(army+" · check four decisions and the changed opening without earning further grades", t => {
    const {w,get,commit,C,S} = page(t);
    const {game,faction} = C.armies[army];
    const cards = C.deck(army).filter(q=>!q.transfer);
    const seen = [];
    w.courseReplay = (...args) => { seen.push(args); return () => true; };
    get("army="+army).click();
    const results = {};
    for (const [i,q] of cards.entries()) {
      if (i) get("next").click();
      assert.equal(seen.length,i);
      results[q.id.slice(("field-"+army+"-").length)] = commit(q);
      assert.ok(get("replay"));
      assert.deepEqual(seen[i],[game,faction,q.skill]);
    }
    assert.equal(S.attempts(game).length,4);
    assert.equal(S.attempts(game).at(-1).seen,"familiar");
    if (army==="necrons") {
      assert.match(results.anchor[0],/= 1 point\.$/);
      assert.match(results.relief[0],/= 3 points/);
      assert.deepEqual(results.margin.map(x=>x.match(/= (\d+) OC/)[1]),["4","6","8"]);
    } else if (army==="orks") {
      assert.match(results.stage[1],/= -1 net/);
      assert.match(results.clear[1],/= 2 net/);
      assert.match(results.route[0],/7″ against 6″ · 1″ too far/);
      assert.match(results.route[1],/5″ against 6″ · 1″ left/);
    } else if (army==="orruks") {
      assert.match(results.priority[0],/drops to 0/);
      assert.match(results.first[0],/keeps its 2-point/);
      assert.match(results.control[1],/West 5 vs 3 · ahead. East 5 vs 4 · ahead/);
    } else {
      assert.match(results.screen[1],/unconfirmed/);
      assert.match(results.returned[1],/are confirmed/);
      assert.ok(results.allocation.every(x=>x.includes("6 Control against 5")));
    }
  });

  test(army+" · transfer exercises from Today have their own checks and cannot launch a recording", t => {
    const {w,get,commit,C,S,V,today} = page(t);
    const {game} = C.armies[army];
    const retry = V.followUp(today,game);
    const cards = C.deck(army).filter(q=>q.transfer);
    let requests = 0;
    w.courseReplay = () => { requests++; };
    const results = {};
    for (const q of cards) {
      const a = C.commit(S,q,q.answer,C.open(S,q));
      assert.equal(retry(a),"");
      results[q.id.slice(("field-"+army+"-transfer-").length)] = commit(q,today);
      assert.equal(get("replay",today),null);
      get("leave",today).click();
      assert.ok(today.querySelector(".pip-today"));
    }
    assert.equal(requests,0);
    if (army==="necrons") assert.deepEqual(results.ring.map(x=>+x.match(/Win (\d)/)[1]),[1,1,2,1]);
    if (army==="orks") assert.match(results.timing[1],/1 CP short/);
    if (army==="orruks") {
      assert.match(results.narrow[1],/6 Control against 6. A tie/);
      assert.match(results.roles[0],/3″ too far/);
    }
    if (army==="soulblight") {
      assert.match(results.brink[0],/5 vs 5 · tied/);
      assert.match(results.gap[0],/^21 of 36/);
      assert.match(results.gap[1],/^10 of 36/);
    }
  });
}

test("Replay handoff is optional and never sends a note, a challenge or a recorded outcome", t => {
  const {w,get,commit,C,S} = page(t);
  const [first,second,third] = C.deck("necrons");
  S.saveArmy({game:first.game,faction:first.faction,text:"10 Necron Warriors"});
  S.setNote(first.game,first.faction,first.unit,"Private <img> note");
  let args, calls = 0;
  w.courseReplay = (...params) => {
    args = params;
    return (...extra) => { calls++; assert.deepEqual(extra,[]); return false; };
  };
  get("army=necrons").click();
  assert.equal(args,undefined);
  commit(first);
  assert.deepEqual(args,["40k","Necrons",first.skill]);
  assert.doesNotMatch(get("replay-link").innerHTML,/Private|img/);
  get("dispute").click();
  assert.equal(get("replay-link").hidden,true);
  get("replay").click();
  assert.equal(calls,0);
  get("withdraw").click();
  get("replay").click();
  assert.equal(calls,1);
  assert.match(get("replay-link").textContent,/Replay unavailable/);
  get("next").click();
  commit(second);
  const stale = get("replay");
  get("next").click();
  stale.click();
  assert.equal(calls,1);
  w.courseReplay = () => null;
  commit(third);
  assert.equal(get("replay"),null);
  assert.match(get("replay-link").textContent,new RegExp("No replay position for "+third.skill+" with Necrons yet"));
});
