"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {JSDOM} = require("jsdom"), fs = require("node:fs"), path = require("node:path");
const read = file => fs.readFileSync(path.join(__dirname,"../../web",file),"utf8");
function app(game) {
  const {window:w} = new JSDOM(read("index.html"),{runScripts:"outside-only",url:"https://example.invalid/#games"});
  const $ = sel => w.document.querySelector(sel);
  Object.assign(w,{$,GAME:game,benchmarkMode:()=>false,armyList:()=>[],rulesFor:async()=>({units:[]}),
    esc:x=>String(x).replace(/</g,"&lt;")});
  for (const name of ["game_map","game_map_view","game_record","game_map_editor","game_reviews",
    "game_camera","game_branch","game_branch_ui","game_decision","game_stepper","coach_record","practice","replay_practice","reasoning","decision_critique"])
    w.eval(read(name+".js"));
  w.eval(read("app2.js") + "\nwindow.load = (...games) => { GAMES=games; renderGames(); };");
  const g = {id:"game",title:"HIDDEN",game,source_hash:"synthetic",
    armies:{A:{faction:game==="aos"?"Orruk Warclans":"Necrons",list:["Squad"]},B:{faction:"Enemy"}},
    events:[{unit:"Squad",event:"FIRST MOVE",result:"FIRST RESULT",round:1,side:"A",phase:"Movement"},
      {unit:"HIDDEN squad",event:"HIDDEN move",round:2,side:"B",phase:"Shooting"}],
    final:{a:999,b:111,note:"HIDDEN result"}};
  $("#v-games").hidden = false;
  w.load(g);
  return {w,$,g};
}
for (const game of ["40k","aos"]) test(game+" archive isolation and pinned pause, commit, reveal, review and retry",()=>{
  const {w,$,g} = app(game);
  const safe = () => assert.doesNotMatch($("#v-games").innerHTML,/HIDDEN|FIRST RESULT|FIRST MOVE|999/);
  $("[data-try-game]").click();
  assert.equal($("[data-step-seek]"),null);
  safe();
  for (const k of ["choice","reason","reply","fallback"]) $('[name="'+k+'"]').value = "My "+k;
  w.load({...g,events:[{...g.events[0],result:"HIDDEN replacement"}]});
  $("[data-decision-plan] button").click(); safe();
  const row = () => w.WHRecord.attempts(game).at(-1);
  assert.equal(row().replay.revealed,false);
  $(".pip-stepper").dispatchEvent(new w.KeyboardEvent("keydown",{key:"End",bubbles:true})); safe();
  $("[data-decision-reveal]").click();
  assert.match($("#v-games").textContent,/FIRST RESULT/);
  assert.doesNotMatch($("#v-games").innerHTML,/HIDDEN|999/);
  $('[name="lesson"]').value = "Check the reply";
  $("[data-decision-lesson] button").click();
  assert.equal(row().lesson,"Check the reply");
  $("[data-decision-retry]").click(); safe();
  $("[data-replay-close]").click();
  assert.ok($("[data-study-game]"));
  w.close();
});
test("Study bookmarks pin the pre-action map, autoplay stops before an actor and teardown cancels playback",()=>{
  const {w,$} = app("40k");
  const timers = new Map(); let count = 0;
  w.setTimeout = f => { timers.set(++count,f);return count; }; w.clearTimeout = id => timers.delete(id);
  $("[data-study-game]").click();
  $("[data-play]").click(); timers.get(count)();
  assert.equal($("[data-step-map]").dataset.mapStep,"0");
  assert.equal($("[data-play]").textContent,"Play");
  assert.equal($('[data-stop="compare"]').textContent,"After this action");
  $("[data-bookmark]").click();
  $("[data-play]").click(); const last = count;
  $("[data-replay-close]").click(); assert.equal(timers.has(last),false);
  $("[data-pin]").click();
  assert.ok($("[data-decision-plan]"));assert.equal($("[data-step-map]").dataset.mapStep,"0");
  w.close();
});
for (const game of ["40k","aos"]) test(game+" alternative reopens the original action and stays outside the blind decision",()=>{
  const {w,$,g} = app(game);
  const sourceCopy = JSON.stringify(g);
  $("[data-study-game]").click();
  $("[data-branch-next]").click();
  assert.ok($("[data-branch-panel]").open);
  assert.equal(w.document.activeElement,$('[data-branch-field="unitId"]'));
  const input = $('[data-branch-field="kind"]');
  input.value = "move";
  input.dispatchEvent(new w.Event("input",{bubbles:true}));
  $('[data-branch-field="region"]').value = "left";
  $("[data-branch-commit]").click();
  const first = w.WHRecord.attempts(game)[0];
  assert.ok(first.replay.branchId);
  assert.equal(first.replay.revealed,false);
  assert.match(first.choice,/Move.*Squad.*Left/);
  const pin = w.WHGameStepper.reference(g,g.events[0]);
  const saved = w.WHRecord.branches(game,pin)[0];
  assert.equal(saved.id,first.replay.branchId);
  assert.doesNotMatch($("#v-games").innerHTML,/FIRST MOVE|FIRST RESULT|HIDDEN|999/);
  assert.equal($("[data-branch-comparison]").childElementCount,0);
  $("[data-decision-reveal]").click();
  assert.match($("[data-branch-comparison]").textContent,/FIRST MOVE/);
  assert.doesNotMatch($("[data-branch-comparison]").innerHTML,/HIDDEN|999/);
  $("[data-replay-close]").click();

  const revised = {...g,events:[{...g.events[0],result:"REVISED FIRST RESULT"},g.events[1]]};
  w.load(revised,g);
  const reentry = $("[data-branch-id]");
  assert.equal(reentry.dataset.tryGame,"1");
  reentry.click();
  assert.equal($("[data-branch-saved]").value,saved.id);
  assert.equal($('[data-branch-field="region"]').value,"left");
  assert.equal($("[data-step-map]").dataset.mapStep,"0");
  assert.doesNotMatch($("#v-games").innerHTML,/REVISED FIRST RESULT|FIRST MOVE|FIRST RESULT|HIDDEN/);
  $("[data-branch-commit]").click();
  assert.equal(w.WHRecord.attempts(game).at(-1).retry,true);
  $("[data-decision-reveal]").click();
  assert.match($("#v-games").textContent,/FIRST RESULT/);
  assert.doesNotMatch($("#v-games").innerHTML,/REVISED FIRST RESULT/);
  assert.equal(JSON.stringify(g),sourceCopy);
  w.close();
});

for (const game of ["40k","aos"]) test(game+" a table report returns to the same decision without leaking the cue or new results",()=>{
  const {w,$,g} = app(game);
  w.eval(read("today.js"));
  const S = w.WHRecord, system = game === "aos" ? "AoS" : "40K";
  const other = game === "aos" ? "40k" : "aos";
  let opened;
  w.WHLearning = {openTable: value => { opened = value; }};
  const commit = () => {
    for (const k of ["choice","reason","reply","fallback"]) $('#replay-open [name="'+k+'"]').value = "My "+k;
    $("[data-decision-plan] button").click();
  };
  $("[data-try-game]").click();
  commit();
  assert.equal($("[data-decision-pin]"),null);
  $("[data-decision-reveal]").click();
  $('[name="assessment"]').value = "counterplay";
  $('[name="lesson"]').value = "Cue at home <img>";
  $("[data-decision-lesson] button").click();
  const a = S.attempts(game)[0];
  assert.equal(a.replay.faction,g.armies.A.faction);
  assert.equal(S.pinnedLesson(game),null);
  w.benchmarkMode = () => true;
  $("[data-decision-pin]").click();
  assert.equal(S.pinnedLesson(game),null);
  w.benchmarkMode = () => false;
  $("[data-decision-pin]").click();
  assert.equal(S.pinnedLesson(game).attemptId,a.attemptId);
  assert.equal(S.pinnedLesson(other),null);
  assert.equal($("#replay-open img"),null);
  const go = $("[data-decision-today]");
  assert.ok(go.textContent.includes(system)); go.click();
  assert.equal(opened,game);
  $("[data-replay-close]").click();
  opened=null;go.click();assert.equal(opened,null);

  const skill = game === "aos" ? "Priority" : "Counterplay";
  const items = [{id:"reply",skill,title:"Anticipate a reply"}];
  const unknown = S.addAttempt({game,source:"drill",skill,id:"legacy",ok:true,at:a.at+1});
  assert.equal(unknown.seen,"unknown");
  assert.ok(S.recommend(game,items).some(x=>x.kind==="replay"),"an unverified encounter does not clear a cue");
  const first = S.addAttempt({game,source:"drill",skill,id:"first",ok:true,at:a.at+2},{title:"Screen a flank"});
  assert.equal(first.seen,"new");
  assert.ok(!S.recommend(game,items).some(x=>x.kind==="replay"));
  w.WHToday.renderTable($("#pip-session"), game);
  const form = $("[data-today-game]");
  assert.equal(form.elements.lessonId.value,a.attemptId);
  form.elements.custom.value = "A separate goal";
  form.querySelector('[type="submit"]').click();
  assert.equal(S.pinnedLesson(game),null);
  const review = $("[data-today-result]");
  assert.equal(review.elements.lessonOutcome.value,"");
  review.elements.lessonOutcome.value="missed";
  review.elements.lessonNote.value="Table note";
  review.elements.result.value="win";
  review.querySelector('[type="submit"]').click();
  const logged = S.games(game)[0];
  assert.equal(logged.tableLesson.note,"Table note");
  assert.equal(logged.tableLesson.outcome,"missed");
  assert.equal(logged.goal,"A separate goal");
  assert.equal(logged.goalMet,"");
  assert.equal(S.recommend(game,items)[0].kind,"table");
  assert.equal(S.attempts(game).length,3);
  const revision={...g,events:[{...g.events[0],result:"REVISED"},g.events[1]]};
  w.load(revision);
  $("[data-today-retry]").click();
  assert.match($("[data-today-result] [data-today-status]").textContent,/Restore the original replay/);
  assert.equal($("[data-decision-plan]"),null);
  w.load(revision,g);
  $("[data-today-retry]").click();
  assert.equal($("[data-step-map]").dataset.mapStep,"0");
  assert.doesNotMatch($("#v-games").innerHTML,/HIDDEN|FIRST RESULT|FIRST MOVE|Cue at home|Table note|REVISED/);
  commit();
  const again=S.attempts(game).find(x=>x.retry);
  assert.ok(again);
  assert.equal(again.replay.revisionId,a.replay.revisionId);
  assert.equal(again.replay.cutoffId,a.replay.cutoffId);
  assert.equal(again.replay.mapRevision,a.replay.mapRevision);
  assert.doesNotMatch($(".pip-packet").textContent,/Cue at home|Table note|FIRST RESULT|REVISED/);
  $("[data-decision-reveal]").click();
  assert.match($("#replay-open").textContent,/FIRST RESULT/);
  assert.doesNotMatch($("#replay-open").textContent,/REVISED/);
  const fresh = S.addAttempt({game,source:"drill",skill,id:"reply",ok:true,at:logged.tableLesson.updated+1},{title:items[0].title});
  assert.equal(fresh.seen,"new");
  assert.ok(!S.recommend(game,items).some(x=>x.kind==="table"));
  assert.equal(S.games(game)[0].tableLesson.outcome,"missed");
  w.close();
});

test("a saved cue requires its own map, source, cutoff and action even when the revision is available",()=>{
  const {w,g,$} = app("40k");
  const S=w.WHRecord, game=g.game, ref=w.WHGameStepper.reference(g,g.events[0]);
  for (const [key,value] of Object.entries({mapRevision:"map-unavailable",sourceHash:"other",gameId:"other",cutoffId:"old",eventId:"changed"})){
    const pin = S.replayPin(game,{...ref,[key]:value});
    const a=S.addAttempt({game,source:"game",skill:"Movement",...pin});
    S.revealReplay(a.attemptId);S.replayLesson(a.attemptId,"Leave a reserve","fallback");
    assert.match(w.retryTableLesson(game,a.attemptId),key==="mapRevision"?/Restore the saved map/:/Restore the original replay/);
    assert.equal($("[data-decision-plan]"),null);
  }
  w.close();
});

test("Study filters group revisions and resume the exact visible event without spoilers", () => {
  const {w,$,g}=app("40k");
  const a={...g,armies:{...g.armies,B:{faction:"Orks"}},mission:"Take and Hold"};
  const b={...a,source_hash:"other",mission:"Sweep"};
  const newer={...a,events:[{...g.events[0],event:"New opening"},g.events[1]]};
  w.load(a,b,{...g,game:"aos"},newer);
  assert.equal(w.document.querySelectorAll("[data-replay-group]").length,3);
  const filter=(key,value)=>{
    const el=$('[data-replay-filter="'+key+'"]');
    el.value=value;
    el.dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  filter("system","40k");filter("opponent","Orks");filter("mission","Take and Hold");
  assert.match($("[data-replay-count]").textContent,/2 of 4/);
  filter("source",$('[data-replay-filter="source"]').options[1].value);
  filter("source","");
  $('[data-study-game="0"]').click();
  $('[data-step-go="next"]').click();
  $("[data-replay-close]").click();
  assert.doesNotMatch($("#replay-menu").textContent,/HIDDEN|FIRST RESULT|FIRST MOVE/);
  assert.equal(w.document.querySelectorAll("[data-resume]").length,1);
  $("[data-resume]").click();
  assert.equal($("[data-step-map]").dataset.mapStep,"1");
  assert.match($("#replay-open").textContent,/FIRST MOVE/);
  assert.doesNotMatch($("#replay-open").textContent,/HIDDEN/);
  $("[data-replay-close]").click();
  w.load(newer);
  assert.equal($("[data-resume]"),null);
  $('[data-study-game="0"]').click();
  assert.equal($("[data-step-map]").dataset.mapStep,"0");
  w.close();
});
