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
function replay(S,army,gap,skill = "Scoring") {
  const {game,faction} = C.armies[army], sourceHash = "pin-"+army;
  const pin = S.replayPin(game,{gameId:game+"-"+sourceHash,sourceHash,revisionId:"rev-test",mapRevision:"m-2",
    eventId:"event-2",cutoffId:"event-1",faction});
  const a = S.addAttempt({game,source:"game",skill,...pin});
  if (gap) {
    S.revealReplay(a.attemptId);
    S.replayLesson(a.attemptId,"Private <img> cue",gap);
  }
  return a;
}
function report(S,a,outcome,result="win") {
  const g = S.saveGame({game:a.game,next:true,date:S.today(),lessonId:a.attemptId});
  return S.saveGame({...g,result,lessonOutcome:outcome});
}

test("sixteen army decisions and sixteen different transfer boards use the graded scenario contract", () => {
  const cards = Object.keys(C.armies).flatMap(C.deck);
  assert.equal(new Set(cards.map(q => q.id)).size,32);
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
    assert.equal(cards.filter(q => q.transfer).length,4);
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
    const [group] = C.progress(T,game);
    assert.deepEqual([group.army,group.newN,group.newOk,group.retries,group.retryOk,group.famN,group.famOk],
      [army,2,1,1,1,1,1]);
    assert.equal(group.exact + group.conditional + group.judgment,4);
    assert.equal(group[{"":"unrated","no-chance":"noChance",used:"used",missed:"missed"}[result]],1);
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

test("timing and replacement gaps lead each army to its own board and skip challenged retries",() => {
  for (const [army,{game}] of Object.entries(C.armies)) {
    for (const [gap,skill] of [["feasibility","Timing"],["fallback","Roles"]]) {
      const S = record(), next = () => C.suggest(S,game,army,() => true);
      replay(S,army,gap);
      const {q,retry} = next();
      assert.equal(q.id,"field-"+army+"-transfer-"+skill.toLowerCase());
      assert.equal(q.skill,skill);
      assert.equal(retry,false);
      assert.equal(C.suggest(S,game,army,() => false),null);
      assert.equal(C.progress(S,game)[0].reviewed,1);
      assert.equal(C.progress(S,game)[0].newN,0);
      const a = answer(S,q,miss(q));
      assert.equal(a.seen,"new");
      assert.equal(next().retry,true);
      S.dispute(a.attemptId,{reason:"missing"});
      assert.equal(next(),null);
      S.withdraw(a.attemptId);
      assert.equal(answer(S,q).seen,"retry");
      assert.equal(next(),null);
    }
  }
});

test("each linked game is counted once and only Used and Missed enter the opportunity rate",() => {
  const S = record(), [q] = C.deck("necrons"), a = answer(S,q);
  const html = () => C.progressHTML(S,q.game);
  report(S,a,"no-chance");
  report(S,a,"");
  S.saveGame({game:q.game,next:true,date:"2099-03-01",lessonId:a.attemptId});
  assert.match(html(),/Used 0 · Missed 0 · No chance 1 · Unrated 1 · Upcoming 1/);
  assert.doesNotMatch(html(),/%/);
  assert.equal(C.suggest(S,q.game),null);
  const miss = report(S,a,"missed");
  assert.match(C.suggest(S,q.game).reason,/missed/);
  assert.match(html(),/Used on 0 of 1 opportunity \(0%\)/);
  report(S,a,"used","loss");
  assert.equal(C.suggest(S,q.game),null);
  assert.match(html(),/Used on 1 of 2 opportunities \(50%\)/);
  S.saveGame({...miss,result:"draw",lessonOutcome:"no-chance"});
  assert.match(html(),/Used on 1 of 1 opportunity \(100%\)/);
  S.dispute(a.attemptId,{reason:"missing"});
  assert.doesNotMatch(html(),/Drill goals met/);
  assert.match(html(),/Challenged 1/);
  assert.match(html(),/Used 1 · Missed 0 · No chance 2 · Unrated 1/);
});

test("a clean restore separates old, missing, unfinished, challenged and mixed-army evidence",() => {
  const S = record();
  const [q] = C.deck("necrons"), [o] = C.deck("orks");
  const first = answer(S,q);
  const stale = answer(S,o,miss(o));
  replay(S,"necrons");
  const keep = replay(S,"orruks","keep","Roles");
  report(S,keep,"missed");
  replay(S,"soulblight","keep","<img onerror=alert(1)>");
  S.addAttempt({game:"aos",source:"drill",id:"unrelated",skill:"Roles",ok:true});
  S.dispute(first.attemptId,{reason:"missing"});
  const backup = JSON.parse(S.exportText());
  backup.record.attempts[stale.attemptId].id = "field-orks-no-longer-here";
  W.compact(backup.record,0);
  const T = record();
  assert.ok(T.importText(JSON.stringify(backup)).ok);
  const n = C.progress(T,"40k"), a = C.progress(T,"aos");
  assert.deepEqual(n.map(t => [t.army,t.unresolved,t.challenged,t.newN]),[["necrons",1,1,0],["orks",1,0,0]]);
  assert.deepEqual(a.map(t => [t.army,t.skill,t.reviewed,t.missed,t.newN]),[["orruks","Roles",1,1,0],["soulblight","Other",1,0,0]]);
  assert.equal(C.suggest(T,"40k"),null);
  assert.equal(C.suggest(T,"aos","orruks",() => true).q.skill,"Roles");
  assert.doesNotMatch(C.progressHTML(T,"aos"),/Necrons|Orks|Private|<img|onerror/);
  assert.doesNotMatch(C.progressHTML(T,"40k"),/Orruk|Soulblight/);
  assert.deepEqual(C.progress(T,"other"),[]);
});

test("a corrected replay and renamed extraction do not count as new drills or new reviews",() => {
  const S = record(), a = replay(S,"necrons","keep"), game = a.game;
  for (const change of [{mapRevision:"m-3"},{revisionId:"new-extraction",eventId:"renamed"}]) {
    const pin = S.replayPin(game,{...a.replay,...change});
    const again = S.addAttempt({game,source:"game",skill:a.skill,...pin});
    S.revealReplay(again.attemptId);
    S.replayLesson(again.attemptId,"Check the next scoring window","keep");
  }
  const [t] = C.progress(S,game);
  assert.deepEqual([t.reviewed,t.replayNew,t.replaySeen,t.replayRetries],[3,1,1,1]);
  assert.deepEqual([t.newN,t.famN,t.retries],[0,0,0]);
  assert.match(C.progressHTML(S,game),/self-reviews 3 · New 1 · Previously seen 1 · Retries 1/);
  assert.equal(C.suggest(S,game,"necrons",() => assert.fail("No eligible gap")),null);
});

test("Today and Ledger expose the same optional army totals without replacing a draft",() => {
  const {window:w} = new JSDOM("<main></main><aside></aside>",{runScripts:"outside-only",url:"https://example.invalid"});
  w.localStorage.setItem("pip-practice-v1-40k",JSON.stringify([{game:"40k",id:"prior",source:"drill",skill:"Timing",ok:true,at:1}]));
  for (const file of ["scenario_contract","coach_record","game_course","practice","today"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",file+".js"),"utf8"));
  const S = w.WHRecord, [q,,,variant] = C.deck("orks"), game = q.game;
  const today = w.document.querySelector("main"), ledger = w.document.querySelector("aside");
  assert.equal(C.progressHTML(S,game),"");
  const first = answer(S,q,miss(q));
  report(S,first,"used");
  w.WHToday.renderTable(today,game);
  const form = today.querySelector("[data-today-game]");
  form.querySelector("[name=opponent]").value = "Draft";
  const summary = el => el.querySelector("[data-army-progress]");
  assert.equal(summary(today).open,false);
  assert.match(today.querySelector("[data-today-lessons]").textContent,/Used on 1 of 1 opportunity/);
  summary(today).open = true;
  answer(S,variant);
  form.refreshCourseCue(game);
  assert.equal(today.querySelectorAll("[data-army-progress]").length,1);
  assert.equal(summary(today).open,true);
  assert.equal(today.querySelector("[name=opponent]").value,"Draft");
  ledger.innerHTML = w.WHPractice.progressHTML(game,true);
  assert.match(ledger.textContent,/first attempts 0 \/ 1/);
  assert.match(ledger.textContent,/older practice 1 \/ 1/);
  assert.match(summary(ledger).textContent,/New 0\/1 · Familiar 1\/1 · Retries —/);
  assert.equal(summary(ledger).textContent,summary(today).textContent);
  w.close();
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

test("independent devices cannot earn two new credits for the same army board or a changed fact",() => {
  for (const army of Object.keys(C.armies)) {
    const [one,,,sibling] = C.deck(army);
    for (const second of [one,sibling]) {
      const left = record(), right = record();
      answer(left,one); answer(right,second);
      const data = [left.exportText(),right.exportText()];
      let comparison;
      for (const order of [data,[...data].reverse()]) {
        const S = record();
        for (const payload of [...order,...order]) assert.ok(S.importText(payload).ok);
        const attempts = S.attempts(one.game);
        assert.equal(attempts.length,2);
        const status = attempts.map(a => [a.attemptId,a.seen]).sort();
        if (comparison) assert.deepEqual(status,comparison);
        comparison = status;
        assert.deepEqual(status.map(x => x[1]).sort(),["new",one === second ? "retry" : "familiar"].sort());
        const [summary] = C.progress(S,one.game);
        assert.equal(summary.newN,1);
        assert.equal(summary.retries + summary.famN,1);
      }
    }
  }
});

test("replay challenge updates merge separately from a reveal, and a renamed extraction remains familiar",() => {
  const local = record(), other = record(), restored = record();
  const a = replay(local,"necrons","scoring"), game = a.game;
  assert.ok(restored.importText(local.exportText()).ok);
  local.dispute(a.attemptId,{reason:"missing"});
  const challenged = local.exportText();
  assert.ok(restored.importText(challenged).ok);
  assert.equal(restored.disputes(game).length,1);
  local.withdraw(a.attemptId);
  assert.ok(restored.importText(local.exportText()).ok);
  assert.ok(restored.importText(challenged).ok);
  assert.equal(restored.disputes(game).length,0);
  const pin = other.replayPin(game,{...a.replay,revisionId:"new",eventId:"replacement"});
  const b = other.addAttempt({game,source:"game",skill:a.skill,...pin});
  other.revealReplay(b.attemptId);
  other.replayLesson(b.attemptId,"Check the marker","keep");
  assert.ok(restored.importText(other.exportText()).ok);
  const [summary] = C.progress(restored,game);
  assert.deepEqual([summary.replayNew,summary.replaySeen],[1,1]);
});
