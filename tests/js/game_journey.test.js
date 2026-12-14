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
    "game_camera","game_decision","game_stepper","coach_record","practice","replay_practice","reasoning","decision_critique"])
    w.eval(read(name+".js"));
  w.eval(read("app2.js") + "\nwindow.load = g => { GAMES=[g]; renderGames(); };");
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
