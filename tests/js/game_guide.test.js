"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), {JSDOM} = require("jsdom");
const Guide = require("../../web/game_guide.js");
const Step = require("../../web/game_stepper.js");

function fixture(game) {
  return {game,source_hash:"test-guide",armies:{
    A:{faction:game === "40k" ? "Necrons" : "Orruk Warclans",list:["Holder","Backup"]},
    B:{faction:game === "40k" ? "Orks" : "Soulblight Gravelords",list:["Screen"]}},
    first_turn:"A",spatial:{version:1,
      units:[{id:"one",name:"Holder",side:"A",region:"left",evidence:"Deployment"}],
      objectives:[{id:"o1",name:"West",owner:"A",evidence:"Opening control"}]},
    events:[
      {eventId:"a",round:1,phase:"Movement",unit:"Holder",side:"A",event:"Moved",result:"First result",
        spatial:{unitId:"one",region:"centre",evidence:"Observed placement"}},
      {eventId:"b",round:1,phase:"Charge",unit:"Screen",side:"B",event:"Waited",result:"Second result"},
      {eventId:"c",round:2,phase:"Scoring",unit:"Backup",side:"A",event:"Checked",result:"Third result"},
      {eventId:"d",round:2,phase:"Scoring",unit:"Backup",side:"A",event:"Waited",result:"SECRET-FINAL"}],
    final:{note:"SECRET-WINNER",winner:"B"}};
}

function session(t,backup) {
  const {window:w} = new JSDOM('<main id="replay-open"></main>',{runScripts:"outside-only",url:"https://example.invalid"});
  t.after(() => w.close());
  w.benchmarkMode = () => false;
  const errors = [];
  w.addEventListener("error",e => errors.push(e.error));
  t.after(() => assert.deepEqual(errors,[]));
  for (const name of ["game_record","game_reviews","game_map","game_map_view","game_camera","game_interchange","game_models","game_guide","game_stepper",
    "game_branch","game_branch_ui","replay_practice","coach_record","practice","decision_critique","reasoning","game_decision"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  const host = w.document.querySelector("main"), q = selector => host.querySelector(selector);
  const S = w.WHRecord;
  if (backup) assert.ok(S.importText(backup).ok);
  let active;
  function open(g,opts={}) {
    active?.destroy();
    return active = w.WHGameStepper.render(host,g,{practice:true,guide:true,...opts});
  }
  function answer() {
    for (const [key,value] of Object.entries({choice:"My choice <svg>",reason:"Deny the next score",reply:"Block the marker",
      fallback:"Hold the flank",confidence:"75"})) q('[name="'+key+'"]').value = value;
    q("[data-decision-plan] button").click();
    assert.ok(q("[data-decision-reveal]"));
  }
  function lesson(assessment,text) {
    q('[name="assessment"]').value = assessment;
    q('[name="lesson"]').value = text;
    q("[data-decision-lesson] button").click();
  }
  return {w,S,q,host,open,answer,lesson};
}

for (const game of ["40k","aos"]) {
  test(game+" guided precommit HTML and optional critique ignore the entire hidden suffix",t => {
    const first = fixture(game), other = structuredClone(first);
    other.source_hash = "UNSEEN-source";other.title = "UNSEEN-data";other.final.note = "UNSEEN-winner";
    other.events = [{round:4,turn:"B",unit:"UNSEEN-unit",side:"B",event:"UNSEEN-roll",phase:"Shooting",
      spatial:{to:[35,24],evidence:"UNSEEN-evidence"},target:"UNSEEN-target",result:"UNSEEN-result",dice:[6]}];
    const hosts = [first,other].map(g => {
      const x = session(t);
      x.w.GAME = game;
      const stepper = x.open(g);
      assert.equal(stepper.at(),0);
      assert.match(x.q("[data-guide-prompt]").textContent,/West/);
      assert.equal(x.q("[data-step-seek]"),null);
      assert.doesNotMatch(x.host.innerHTML,/UNSEEN|First result|SECRET| of \d+ moves/);
      const html = x.host.innerHTML;
      x.answer();
      assert.equal(x.q("[data-guide-skip]"),null);
      assert.doesNotMatch(x.host.innerHTML,/UNSEEN|First result|SECRET/);
      return {html,critique:x.q(".pip-packet").textContent};
    });
    assert.deepEqual(hosts[0],hosts[1]);
    // The next prompt after a skip can include a disclosed timestamp, but
    // cannot embed archive metadata (including query strings) or seek ahead.
    first.events[0].ts = "01:00";
    other.events.unshift(first.events[0]);
    other.source_url = "https://www.youtube.com/watch?v=UNSEEN-metadata";
    const skipped = [first,other].map(g => {
      const x=session(t), stepper=x.open(g);
      x.q("[data-guide-skip]").click();
      x.q(".pip-stepper").dispatchEvent(new x.w.KeyboardEvent("keydown",{key:"End",bubbles:true}));
      assert.equal(stepper.at(),1);
      assert.match(x.host.innerHTML,/Transcript time 01:00/);
      assert.doesNotMatch(x.host.innerHTML,/UNSEEN|Second result|SECRET/);
      return x.host.innerHTML;
    });
    assert.equal(skipped[0],skipped[1]);
  });

  test(game+" one private session, exact retries, selected cue and backup restore",t => {
    const g = fixture(game), copy = JSON.stringify(g);
    const {w,S,open,q,answer,lesson,host} = session(t);
    const stepper = open(g), ref = w.WHGameRecord.identity(g);
    assert.equal(q("[data-guide-summary]"),null);
    const skills = [];
    for (let i=0; i<3; i++) {
      skills.push(q("[data-guide-prompt] b").textContent);
      answer();
      q("[data-decision-reveal]").click();
      if (i===0) lesson("keep","Count your holders");
      if (i===1) lesson("fallback","Remember backup <svg>");
      if (i<2) q("[data-guide-next]").click();
    }
    assert.ok(new Set(skills).size>=2);
    assert.equal(stepper.at(),3);
    assert.equal(q("[data-guide-next]"),null);
    q("[data-guide-finish]").click();
    const summary = q("[data-guide-summary]");
    assert.equal(summary.querySelectorAll("[data-guide-retry]").length,3);
    assert.match(summary.textContent,/First result/);
    assert.match(summary.textContent,/Destination · Centre/);
    assert.match(summary.textContent,/Third result/);
    assert.ok(summary.textContent.includes("Remember backup <svg>"));
    assert.equal(summary.querySelector("svg"),null);
    assert.doesNotMatch(summary.innerHTML,/SECRET/);
    const sessions = w.WHGameGuide.sessions(game,ref);
    assert.equal(sessions.length,1);
    assert.equal(sessions[0].count,3);
    const attempts = S.attempts(game);
    assert.ok(attempts.every(a => a.replay.guide.sessionId===sessions[0].id && a.confidence===75));
    assert.equal(q("[data-guide-cue]").value,"Remember backup <svg>");
    q("[data-guide-pin]").click();
    assert.equal(S.pinnedLesson(game).lesson,"Remember backup <svg>");
    assert.equal(S.pinnedLesson(game==="aos" ? "40k" : "aos"),null);
    assert.equal(JSON.stringify(g),copy);
    const after = session(t,S.exportText());
    const reopened = after.open(g,{guide:sessions[0].id});
    assert.equal(after.q("[data-guide-summary]").querySelectorAll("[data-guide-retry]").length,3);
    after.q("[data-guide-retry]").click();
    assert.equal(reopened.at(),0);
    assert.equal(after.q('[name="choice"]').value,"");
    assert.doesNotMatch(after.host.innerHTML,/Remember backup|First result|Third result|SECRET/);
    after.answer();
    assert.equal(after.S.attempts(game).at(-1).seen,"retry");
    after.q("[data-decision-reveal]").click();
    after.q("[data-guide-finish]").click();
    assert.match(after.q("[data-guide-summary]").textContent,/Later attempts/);
    assert.equal(after.w.WHGameGuide.sessions(game,ref)[0].count,3);
    assert.equal(after.w.WHGameGuide.sessions(game,{...ref,revisionId:"unrelated"}).length,0);
    assert.equal(host.querySelector("[data-decision-plan]"),null);
  });
}

test("short sessions handle skips, a missing pause, held study position and unrevealed plans",t => {
  const g = fixture("40k"), {w,S,q,host,open,answer} = session(t);
  g.events = g.events.slice(0,2);
  const stepper = open(g);
  q("[data-guide-skip]").click();
  assert.equal(stepper.at(),1);
  assert.equal(S.attempts("40k").length,0);
  answer();
  const [s] = w.WHGameGuide.sessions("40k",w.WHGameRecord.identity(g));
  open(g,{guide:s.id});
  assert.match(q("[data-guide-summary]").textContent,/Unrevealed/);
  assert.doesNotMatch(host.innerHTML,/Second result/);
  assert.equal(q("[data-guide-pin]"),null);
  q("[data-guide-retry]").click();
  answer();q("[data-decision-reveal]").click();
  assert.equal(q("[data-guide-next]"),null);
  q("[data-guide-finish]").click();
  q("[data-guide-cue]").value="Take only this";
  q("[data-guide-pin]").click();
  assert.equal(S.pinnedLesson("40k").lesson,"Take only this");
  const args=[];
  open(g,{study:(...values)=>args.push(...values)});
  q("[data-guide-study]").click();
  assert.deepEqual(args,[0,"original"]);
  open({game:"40k",events:[{event:"Unidentified action"}]});
  assert.ok(q("[data-step-seek]"));
  assert.equal(q("[data-guide-prompt]"),null);
});

test("region, model, stale, unknown and incomplete evidence require different questions",t => {
  const g = fixture("aos");
  g.spatial.objectives[0].owner="unknown";
  const v=Step.view(g,0);
  assert.equal(Guide.suggest(v).scenarioId,"place");
  assert.match(Guide.suggest(v).question,/region/);
  assert.doesNotMatch(Guide.suggest(v).why,/″|inches|held/);
  const {w} = session(t);
  const snapshot = {version:1,game:"aos",rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9",
    objectives:[{id:"o1",name:"West",pos:[10,10]}],
    models:[{id:"model",hp:1,base:{shape:"round",widthMm:32,heightMm:32},pos:[11,10]}]};
  v.frame.simulation=true;
  assert.equal(w.WHGameGuide.suggest(v,[],()=>snapshot).scenarioId,"bases");
  snapshot.models[0].base.shape="oval";
  assert.equal(w.WHGameGuide.suggest(v,[],()=>snapshot).scenarioId,"place");
  v.frame.simulation=false;
  const unknown = Step.view({...g,spatial:null},0);
  assert.equal(Guide.suggest(unknown).scenarioId,"role");
  assert.match(Guide.suggest(unknown).why,/no confirmed position/);
  v.frame.stepIndex++;
  assert.equal(Guide.suggest(v).scenarioId,"stale");
  assert.match(Guide.suggest(v).why,/last seen/);
  v.known.commandPoints={a:1,b:2};
  assert.equal(Guide.suggest(v,[{skill:"Roles"}]).scenarioId,"resource");
  assert.match(Guide.suggest(v,[{skill:"Roles"}]).question,/priority/);
});

test("altered, missing or disputed replay evidence never becomes a recommended gap",t => {
  const {S,w,open,q,answer,lesson} = session(t),g=fixture("40k");
  open(g);
  answer();q("[data-decision-reveal]").click();lesson("scoring","Easy to overlook");
  const saved = JSON.parse(S.exportText());
  const entry = Object.values(saved.record.attempts)[0];
  const id = entry.replay.guide.sessionId;
  entry.replay.guide.ordinal=4;
  assert.equal(S.importText(JSON.stringify(saved)).ok,false);
  entry.replay.guide.ordinal=1;
  entry.dispute={status:"open"};
  const other = session(t,JSON.stringify(saved));
  other.open(g,{guide:id});
  assert.equal(other.q("[data-guide-pin]"),null);
  assert.match(other.q("[data-guide-summary]").textContent,/Challenged/);
  open(g,{guide:id,review:{reviewed:()=>g,current:{id:"other"}}});
  assert.equal(q("[data-guide-retry]"),null);
  assert.equal(q("[data-guide-pin]"),null);
  const altered = structuredClone(g);
  altered.events.unshift({...g.events[0],eventId:"other"});
  open(altered,{guide:id});
  assert.equal(q("[data-guide-retry]"),null);
  assert.equal(q("[data-guide-pin]"),null);
  assert.equal(w.WHGameGuide.sessions("40k",w.WHGameRecord.identity(altered)).length,0);
});
