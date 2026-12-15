"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
const W = require("../../web/coach_record"), C = require("../../web/game_course");
const contract = require("../../web/scenario_contract");
function record(storage = null) {
  let at = Date.UTC(2026,11,2,12);
  const S = W.create({storage,now:() => ++at});
  S.init();
  return S;
}
const miss = q => q.choices.findIndex((v,i) => !contract.isRight(q,i));
const answer = (S,q,pick = q.answer) => C.commit(S,q,pick,C.open(S,q));

test("sixteen army decisions and eight different transfer boards use the graded scenario contract", () => {
  const cards = Object.keys(C.armies).flatMap(C.deck);
  assert.equal(new Set(cards.map(q => q.id)).size,24);
  assert.equal(cards.filter(q => !q.transfer).length,16);
  assert.deepEqual(new Set(cards.map(q => q.grade)),new Set(Object.keys(contract.GRADES)));
  for (const q of cards) {
    assert.deepEqual(contract.check(q),[]);
    assert.ok(q.check && q.fallback && q.cue && q.lanes.length === 3 && q.source.startsWith("Synthetic"));
    if (q.game === "aos") assert.doesNotMatch(JSON.stringify(q),/\bOC\b|40[kK]/);
    else assert.doesNotMatch(JSON.stringify(q),/Priority|activation|AoS/);
    for (const i of contract.accepted(q)) {
      const S = record(), a = answer(S,q,i);
      assert.ok(a.ok);
      assert.equal(C.source(a).id,q.id);
      assert.equal(C.suggest(S,q.game),null);
    }
  }
});

for (const [army,result] of Object.entries({necrons:"used",orks:"missed",orruks:"no-chance",soulblight:""})) {
  test(army+" first attempt, transfer, table report and retry reconcile after restore",() => {
    const S = record(), cards = C.deck(army), [q,,,alt] = cards, game = q.game;
    assert.equal(cards.filter(q => !q.transfer).length,4);
    assert.equal(cards.filter(q => q.transfer).length,2);
    assert.equal(q.family,alt.family);
    assert.notEqual(q.answer,alt.answer);
    assert.equal(C.suggest(S,game),null);
    const first = answer(S,q,miss(q));
    assert.equal(first.ok,false);
    assert.equal(first.seen,"new");
    assert.equal(C.suggest(S,game === "40k" ? "aos" : "40k"),null);
    const offer = C.suggest(S,game);
    assert.deepEqual(C.suggest(S,game),offer);
    assert.ok(offer.reason && !offer.retry && offer.q.transfer);
    assert.equal(offer.q.army,army);
    assert.equal(offer.q.skill,q.skill);
    assert.notEqual(offer.q.family,q.family);
    assert.equal(answer(S,alt).seen,"familiar");
    assert.deepEqual(C.suggest(S,game),offer);
    const a = answer(S,offer.q);
    assert.ok(a.ok);
    assert.equal(a.seen,"new");
    assert.equal(C.suggest(S,game),null);
    assert.ok(S.pinLesson(game,a.attemptId));
    const g = S.saveGame({game,next:true,date:S.today(),lessonId:S.pinnedLesson(game).attemptId});
    assert.equal(g.tableLesson.text,offer.q.cue);
    assert.equal(g.tableLesson.ref.course,offer.q.id);
    assert.equal(S.pinnedLesson(game),null);
    S.saveGame({...g,result:"win",lessonOutcome:result});
    const T = record();
    assert.ok(T.importText(S.exportText()).ok);
    assert.equal(T.games(game)[0].tableLesson.outcome,result);
    if (result === "missed") {
      assert.match(C.suggest(T,game).reason,/missed at the table/);
      assert.notEqual(C.suggest(T,game).q.family,q.family);
    } else assert.equal(C.suggest(T,game),null);
    assert.equal(answer(T,offer.q).seen,"retry");
    const ledger = W.progress(T.record(),game);
    const [{newN,newOk,retries,famN}] = ledger.skills;
    assert.deepEqual([ledger.total,newN,newOk,retries,famN],[4,2,1,1,1]);
    assert.equal(T.games(game).length,1);
    assert.equal(W.validate(W.compact(T.record(),0)).ok,true);
  });
}

test("skips, renamed or mirrored variants and reopened tabs cannot earn fresh credit",() => {
  const mem = new Map(), storage = {getItem:k => mem.get(k),setItem:(k,v) => mem.set(k,v)};
  const S = record(storage), T = record(storage), [q,, ,alt] = C.deck("necrons");
  assert.ok(C.open(S,q));
  assert.equal(C.open(T,alt),null);
  assert.equal(S.attempts(q.game).length,0);
  const mirrored = {...alt,title:"A new title",unit:"Rename",lanes:[...alt.lanes].reverse()};
  assert.equal(answer(T,mirrored).seen,"familiar");
  assert.equal(answer(S,alt).seen,"retry");
  assert.equal(C.suggest(S,q.game),null);
  const U = record(), a = answer(U,q,miss(q));
  for (const c of C.deck(q.army)) C.open(U,c);
  const offer = C.suggest(U,q.game);
  assert.equal(offer.retry,true);
  assert.equal(offer.q.id,a.id);
  assert.equal(answer(U,offer.q).seen,"retry");
  assert.equal(C.suggest(U,q.game),null);
});

test("interrupted profile sync still preserves identity, exposure and the latest challenge",() => {
  const S = record(), [q,,,alt] = C.deck("orks"), game = q.game;
  const a = answer(S,q,miss(q)), original = S.exportText();
  assert.equal(a.title,q.title);
  const partial = JSON.parse(original);
  partial.record.exposure = {};
  const T = record();
  assert.ok(T.importText(JSON.stringify(partial)).ok);
  assert.equal(answer(T,alt).seen,"familiar");
  assert.equal(answer(T,q).seen,"retry");
  S.dispute(a.attemptId,{reason:"missing"});
  const challenged = S.exportText();
  assert.ok(T.importText(challenged).ok);
  assert.equal(C.suggest(T,game),null);
  S.withdraw(a.attemptId);
  assert.ok(T.importText(S.exportText()).ok);
  assert.ok(T.importText(challenged).ok);
  assert.equal(T.record().attempts[a.attemptId].dispute.status,"withdrawn");
  partial.record.attempts[a.attemptId].course.option = q.answer;
  assert.equal(T.importText(JSON.stringify(partial)).ok,false);
  assert.equal(T.record().attempts[a.attemptId].course.option,miss(q));
});

test("challenges, unavailable exercises, conflicting versions and wrong armies do not drive follow-up",() => {
  const S = record(), [q] = C.deck("necrons"), game = q.game;
  const a = answer(S,q,miss(q));
  S.dispute(a.attemptId,{reason:"rules"});
  assert.equal(C.suggest(S,game),null);
  assert.equal(S.pinLesson(game,a.attemptId),false);
  assert.equal(S.saveGame({game,next:true,lessonId:a.attemptId}),null);
  assert.equal(W.progress(S.record(),game).disputed,1);
  S.withdraw(a.attemptId);
  assert.ok(S.pinLesson(game,a.attemptId));
  const damaged = S.record();
  damaged.profile.lessonPins[game].lesson.ref.family = "different";
  assert.equal(W.validate(damaged).ok,false);
  assert.equal(C.source({...a,id:"field-necrons-missing"}),null);
  assert.equal(C.source({...a,course:{...a.course,version:2}}),null);
  S.saveArmy({game,faction:"Orks",text:"20 Boyz"});
  assert.equal(C.suggest(S,game),null);
  assert.equal(S.pinLesson(game,a.attemptId),false);
  assert.equal(S.saveGame({game,next:true,lessonId:a.attemptId}),null);
  assert.equal(C.active(S,q),null);
});

test("only an available, revealed replay with a declared matching gap can seed an army lesson",() => {
  const S = record(), game = "40k", army = "necrons";
  const ref = {gameId:"40k-test",sourceHash:"test",revisionId:"rev-source",mapRevision:"m-2",
    eventId:"event-2",cutoffId:"event-1",faction:"Necrons"};
  const available = (g,pin) => g === game && pin.mapRevision === ref.mapRevision && pin.revisionId === ref.revisionId;
  const a = S.addAttempt({game,source:"game",skill:"Scoring",...S.replayPin(game,ref)});
  assert.equal(C.suggest(S,game,army,available),null);
  S.revealReplay(a.attemptId);
  assert.equal(C.suggest(S,game,army,available),null);
  S.replayLesson(a.attemptId,"Check who holds the point","scoring");
  assert.equal(C.suggest(S,game,army),null);
  assert.equal(C.suggest(S,game,army,() => false),null);
  assert.equal(C.suggest(S,game,"orks",available),null);
  assert.equal(C.suggest(S,game,army,available).q.skill,"Scoring");
  assert.equal(C.suggest(S,game,army,available).q.army,army);
  S.dispute(a.attemptId,{reason:"missing"});
  assert.equal(C.suggest(S,game,army,available),null);
});

test("exact matches, private notes after commitment, challenge withdrawal and Today handoff",() => {
  const {window:w} = new JSDOM("<main></main><aside></aside>",{runScripts:"outside-only",url:"https://example.invalid"});
  for (const file of ["scenario_contract","coach_record","game_course","game_course_view","today"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",file+".js"),"utf8"));
  const S = w.WHRecord, game = "40k", [q] = C.deck("necrons"), faction = q.faction;
  const host = w.document.querySelector("main"), plan = w.document.querySelector("aside");
  const get = k => host.querySelector("[data-course-"+k+"]");
  S.saveArmy({game,faction,text:"10 Necron Warriors\n10 Necron Warriors"});
  S.setNote(game,faction,q.unit,"Private <img> note");
  assert.equal(C.active(S,q).unitId,null);
  assert.equal(C.active(S,q).note,"");
  S.saveArmy({game,faction,text:"10 Necron Warriors"});
  const uid = C.active(S,q).unitId;
  assert.ok(uid);
  w.WHToday.renderTable(plan,game);
  w.WHGameCourseView.mount(host,game);
  assert.equal(host.querySelectorAll("[data-course-army]").length,2);
  get("home").open = true;
  get("army=necrons").click();
  assert.equal(host.querySelectorAll("[data-course-start]").length,4);
  assert.equal(get("commit").disabled,true);
  assert.ok(!host.innerHTML.includes(q.cue) && !host.innerHTML.includes("Private"));
  get("pick").click();
  get("commit").click();
  assert.equal(S.attempts(game)[0].course.unitId,uid);
  assert.match(get("result").textContent,/Private <img> note/);
  assert.doesNotMatch(JSON.stringify(S.attempts(game)),/Private/);
  assert.equal(host.querySelector("img"),null);
  get("dispute").click();
  assert.equal(get("pin").disabled,true);
  assert.equal(get("practise").hidden,true);
  get("withdraw").click();
  get("pin").click();
  assert.equal(plan.querySelector("[name=lessonId]").value,S.attempts(game)[0].attemptId);
  plan.querySelector("[data-today-game] button[type=submit]").click();
  plan.querySelector("[name=opponent]").value = "Draft opponent";
  plan.querySelector("[data-today-retry]").click();
  assert.ok(!plan.textContent.includes(q.cue));
  plan.querySelector("[data-course-leave]").click();
  assert.equal(plan.querySelector("[name=opponent]").value,"Draft opponent");
  w.close();
});

test("the practice ledger separates first positions, familiar variants and retries, excluding challenges",() => {
  const {window:w} = new JSDOM("",{runScripts:"outside-only",url:"https://example.invalid"});
  for (const file of ["coach_record","practice"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",file+".js"),"utf8"));
  const S = w.WHRecord, [q,,,variant] = C.deck("orks"), ledger = () => w.WHPractice.progressHTML("40k");
  const first = answer(S,q,miss(q));
  answer(S,variant);
  answer(S,q);
  assert.match(ledger(),/first attempts <b>0 \/ 1.*familiar positions <b>1 \/ 1.*retries <b>1 \/ 1/);
  assert.match(ledger(),/Previously seen/);
  S.dispute(first.attemptId,{reason:"missing"});
  assert.match(ledger(),/first attempts <b>0 \/ 0/);
  assert.match(ledger(),/Open challenges excluded · 1/);
  assert.doesNotMatch(ledger(),/Revisit/);
  S.withdraw(first.attemptId);
  assert.match(ledger(),/first attempts <b>0 \/ 1/);
  w.close();
});
