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
      fallback:"Hold the flank",feasibility:"Measure first <svg>",confidence:"75"})) q('[name="'+key+'"]').value = value;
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
  test(game+" simulated pauses cover deployment, field play and a new turn without peeking",() => {
    const opening=game==="aos" ? "hero" : "command";
    const phases = ["deploy","deploy","deploy","start",opening,"move","shoot","start",opening,"move"];
    const view = i => {
      const side = i>=7 && game==="40k" ? "B" : "A";
      const round = i<3 ? 0 : i>=7 && game==="aos" ? 2 : 1;
      const units = (i<2 ? ["A"] : ["A","B"]).map(s=>({side:s,id:"unit"+s,name:"Group "+s,
        status:"active",pos:[5,4],observedAt:i,locationKind:"simulated"}));
      return {game,history:[{turn:side}],known:{commandPoints:{a:1,b:2}},
        frame:{stepIndex:i,simulation:true,objectives:[],units,phase:phases[i],round,
          action:[5,6,9].includes(i) ? {actorId:"unit"+side} : null}};
    };
    for (const side of [undefined,"B"]) {
      const previous = [];
      for (const cutoff of [side ? 2 : 0,5,9]) {
        const pause = Guide.next(previous.length ? previous.at(-1).index+1 : 0,999,previous,i=>{
          assert.ok(i<=cutoff,"the next frame must stay hidden");
          return view(i);
        },null,side);
        assert.equal(pause.index,cutoff);
        if (side) assert.equal(pause.unitId,"unitB");
        previous.push(pause);
      }
      assert.equal(Guide.next(10,999,previous,()=>assert.fail("session is complete")),null);
    }
    assert.equal(Guide.next(0,2,[],view,null,"B"),null);
    const transcript = i => {
      const v = view(i);
      Object.assign(v.frame,{simulation:false,phase:"Movement",round:1});
      v.history[0].turn="A";
      return v;
    };
    const pauses = [];
    for (const cutoff of [0,3,6]) {
      const pause=Guide.next(pauses.length ? pauses.at(-1).index+1 : 0,7,pauses,transcript);
      assert.equal(pause.index,cutoff);
      pauses.push(pause);
    }
  });

  test(game+" an army-specific guide keeps its perspective after backup and blind retry",t => {
    const g=fixture(game);
    g.spatial.units.push({id:"screen",side:"B",name:"Screen",region:"right",evidence:"Deployment"});
    const {open,q,answer,S} = session(t);
    open(g,{guideSide:"B"});
    const prompt = q("[data-guide-prompt]").textContent;
    const why = q("[data-guide-prompt] p").textContent;
    assert.ok(prompt.includes(g.armies.B.faction));
    assert.match(why,/Screen · recorded right region/);
    assert.doesNotMatch(why,/West/);
    answer();
    q("[data-decision-reveal]").click();
    const {replay} = S.attempts(game)[0];
    assert.equal(replay.side,"B");
    const after = session(t,S.exportText());
    after.open(g,{guide:replay.guide.sessionId});
    after.q("[data-guide-retry]").click();
    assert.equal(after.q("[data-guide-prompt] p").textContent,why);
    assert.ok(after.q("[data-guide-prompt]").textContent.includes(g.armies.B.faction));
    assert.doesNotMatch(after.host.innerHTML,/My choice|First result|SECRET/);
  });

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
    const g = fixture(game);
    g.events[0].turn="A";
    const copy = JSON.stringify(g);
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
    assert.match(summary.textContent,/Round 1 · Movement · Turn A · Plan for A/);
    assert.ok(summary.textContent.includes("Timing and cost · Measure first <svg>"));
    assert.ok(summary.textContent.includes("Remember backup <svg>"));
    assert.equal(summary.querySelector("svg"),null);
    assert.doesNotMatch(summary.innerHTML,/SECRET/);
    const sessions = w.WHGameGuide.sessions(game,ref);
    assert.equal(sessions.length,1);
    assert.equal(sessions[0].count,3);
    const attempts = S.attempts(game);
    assert.ok(attempts.every(a => a.replay.guide.sessionId===sessions[0].id && a.confidence===75));
    assert.equal(q("[data-guide-cue]").value,"Remember backup <svg>");
    const takeaway = q("[data-guide-takeaway]"), select = q("[data-guide-choice]");
    assert.equal(takeaway.hidden,false);
    assert.match(takeaway.textContent,game==="aos" ? /screen or reserve/ : /replacement/);
    for (const n of ["1","2"]) {
      select.value=n;
      select.dispatchEvent(new w.Event("change"));
      assert.equal(takeaway.hidden,true);
      assert.equal(takeaway.textContent,"");
    }
    select.value="0";
    select.dispatchEvent(new w.Event("change"));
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
  const snapshot = {version:1,game:"aos",step:0,unitId:"one",rulesVersion:"aos-4e-autonomous-practice-15",domainVersion:"aos-4e-practice-9",
    objectives:[{id:"o1",name:"West",pos:[10,10]}],
    models:[{id:"model",hp:1,base:{shape:"round",widthMm:32,heightMm:32},pos:[11,10]}]};
  v.frame.simulation=true;
  assert.equal(w.WHGameGuide.suggest(v,[],()=>snapshot).scenarioId,"bases");
  assert.equal(w.WHGameGuide.suggest(v,[],()=>({...snapshot,step:1})).scenarioId,"place");
  assert.equal(w.WHGameGuide.suggest(v,[],()=>({...snapshot,unitId:"other"})).scenarioId,"place");
  snapshot.models[0].base.shape="oval";
  assert.equal(w.WHGameGuide.suggest(v,[],()=>snapshot).scenarioId,"place");
  v.frame.simulation=false;
  const unknown = Step.view({...g,spatial:null},0);
  assert.equal(Guide.suggest(unknown).scenarioId,"role");
  assert.match(Guide.suggest(unknown).why,/no confirmed position/);
  v.frame.stepIndex++;
  assert.equal(Guide.suggest(v).scenarioId,"stale");
  assert.match(Guide.suggest(v).why,/last seen/);
  v.frame.simulation=true;
  const holder=v.frame.units.find(u=>u.id==="one");
  holder.locationKind="simulated";
  const current = {...snapshot,unitId:"one",step:v.frame.stepIndex};
  assert.equal(Guide.suggest(v,[],()=>current).scenarioId,"place");
  assert.equal(Guide.suggest(v,[],()=>current,"stale").scenarioId,"stale");
  assert.equal(Guide.suggest(v,[],()=>({...current,step:0})).scenarioId,"stale");
  assert.equal(Guide.suggest(v,[],()=>({...current,unitId:"other"})).scenarioId,"stale");
  v.frame.simulation=false;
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
  assert.equal(other.q("[data-guide-takeaway]"),null);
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

test("side-free legacy sessions can retry, conflicting sides cannot share a pause",t => {
  const g = fixture("40k"), {S,open,answer,q} = session(t);
  open(g);
  answer();
  q("[data-decision-reveal]").click();
  q("[data-guide-finish]").click();
  q("[data-guide-retry]").click();
  answer();
  const saved = JSON.parse(S.exportText());
  const [first,again] = Object.values(saved.record.attempts);
  const guide=first.replay.guide.sessionId;
  again.replay.side="B";
  const conflict = session(t,JSON.stringify(saved));
  conflict.open(g,{guide});
  assert.equal(conflict.q("[data-guide-retry]"),null);
  assert.equal(conflict.q("[data-guide-pin]"),null);
  assert.match(conflict.q("[data-guide-summary]").textContent,/Restore the original/);
  delete first.replay.side;
  delete again.replay.side;
  const legacy = session(t,JSON.stringify(saved));
  legacy.open(g,{guide});
  legacy.q("[data-guide-retry]").click();
  assert.match(legacy.q("[data-guide-prompt]").textContent,/Necrons/);
  assert.doesNotMatch(legacy.host.innerHTML,/My choice|First result|SECRET/);
});

// Exercise the real Games menu against the same history and map stores as
// the stepper. No Claude, network or private army data in these fixtures.
function menu(t,records) {
  const h = session(t), {w} = h;
  w.eval(fs.readFileSync(path.join(__dirname,"../../web/game_course.js"),"utf8"));
  w.GAMES = records;
  w.$ = s => w.document.querySelector(s);
  w.esc = x => String(x);
  w.document.body.insertAdjacentHTML("beforeend",
    '<div id="replay-menu"></div><details><summary>Backups</summary><input type="file" id="gx-restore"></details>');
  const app = fs.readFileSync(path.join(__dirname,"../../web/app2.js"),"utf8");
  w.eval(app.slice(app.indexOf("const mapReviews ="),app.indexOf("function closeReplay()")) +
    "\nwindow.menu = replayMenu; window.reviews = mapReviews;");
  return h;
}

for (const game of ["40k","aos"]) {
  test(game+" course handoff skips sparse and ambiguous sources and rechecks the selected revision",t => {
    const g=fixture(game), army=g.armies.B.faction;
    const mirror=fixture(game);
    mirror.armies.A.faction=army;
    const sparse=fixture(game);
    sparse.events=sparse.events.slice(0,1);
    sparse.armies.B.list=[];
    const {w}=menu(t,[mirror,sparse]);
    w.openReplay=(...args) => { w.called=args; return true; };
    assert.equal(w.courseReplay(game,army),null);
    g.spatial.units.push({id:"screen",side:"B",name:"Screen",region:"right",evidence:"Deployment"});
    w.GAMES.push(g);
    const open=w.courseReplay(game,army);
    assert.ok(open());
    assert.equal(w.called[0],g);
    assert.deepEqual(w.called.slice(1),[true,undefined,"original",undefined,true,"B",undefined]);
    g.events[1].event="Another extraction";
    assert.equal(open(),false);
    w.benchmarkMode=()=>true;
    assert.equal(w.courseReplay(game,army),null);
  });

  test(game+" missing session boards offer restore once and never substitute another edition of the source",t => {
    const g=fixture(game), {w,open,answer,q,S}=menu(t,[]);
    open(g); answer(); q("[data-decision-reveal]").click();
    const ref=S.attempts(game)[0].replay;
    const after=menu(t,[{...g,source_hash:"another"}]);
    assert.ok(after.S.importText(S.exportText()).ok);
    const doc=after.w.document, el=doc.querySelector("#replay-menu");
    after.w.menu();
    assert.match(el.textContent,/1 saved board is missing/);
    assert.doesNotMatch(el.innerHTML,/SECRET|My choice|First result/);
    el.querySelector("button").click();
    assert.equal(doc.activeElement.id,"gx-restore");
    assert.ok(doc.querySelector("details").open);
    after.w.GAMES.push(g); after.w.menu();
    assert.doesNotMatch(el.textContent,/missing/);
    assert.match(el.textContent,/Session reviews/);
    assert.equal(ref.revisionId,w.WHGameRecord.identity(g).revisionId);
  });
}

// An army exercise asks for one skill. The handoff opens a pause in that
// skill or none at all, never one for a different skill.
for (const game of ["40k","aos"]) {
  test(game+" course handoff keeps the exercise's skill or offers nothing",t => {
    const g=fixture(game), army=g.armies.A.faction;
    const {w}=menu(t,[g]);
    w.openReplay=(...args) => { w.called=args; return true; };
    const steps=Step.steps(g), read=n => Step.view(g,n,steps);
    const any=Guide.next(0,steps.length-1,[],read,undefined,"A");
    assert.ok(any);
    const same=Guide.next(0,steps.length-1,[],read,undefined,"A",any.skill);
    assert.equal(same.skill,any.skill);
    for (const skill of ["Scoring","Counterplay","Roles","Timing","Priority"]) {
      const p=Guide.next(0,steps.length-1,[],read,undefined,"A",skill);
      if (p) assert.equal(p.skill,skill);
      const open=w.courseReplay(game,army,skill);
      assert.equal(typeof open === "function",!!p,skill);
      if (open) { assert.ok(open()); assert.equal(w.called[7],skill); }
    }
    // The guided replay has no Priority pause yet, so nothing opens.
    assert.equal(w.courseReplay(game,army,"Priority"),null);
  });
}

// Coverage over all 32 army exercises: each opens a pause in its own skill
// or offers nothing. A richer replay with recorded turns supplies Priority
// (AoS) and Timing pauses without command points.
function rich(game) {
  const g = fixture(game);
  g.source_hash = "rich-" + game;
  g.spatial.units.push({id:"screen",side:"B",name:"Screen",region:"right",evidence:"Deployment"});
  g.spatial.objectives.push({id:"o2",name:"East",owner:"B",evidence:"Opening control"});
  g.events = [
    {eventId:"a",round:1,turn:"A",phase:"Movement",unit:"Holder",side:"A",event:"Moved",result:"r1",
      spatial:{unitId:"one",region:"centre",evidence:"Observed placement"}},
    {eventId:"b",round:1,turn:"B",phase:"Movement",unit:"Screen",side:"B",event:"Moved",result:"r2",
      spatial:{unitId:"screen",region:"centre",evidence:"Observed placement"}},
    {eventId:"c",round:1,turn:"B",phase:"Charge",unit:"Screen",side:"B",event:"Charged",result:"r3"},
    {eventId:"d",round:2,turn:"A",phase:"Movement",unit:"Backup",side:"A",event:"Moved",result:"r4"},
    {eventId:"e",round:2,turn:"B",phase:"Shooting",unit:"Screen",side:"B",event:"Shot",result:"r5"},
    {eventId:"f",round:2,turn:"B",phase:"Charge",unit:"Screen",side:"B",event:"Waited",result:"SECRET-FINAL"}];
  g.destroyed = [{side:"A",unit:"Holder",round:1,by:"Screen"}];
  return g;
}
test("all 32 army exercises open a same-skill pause or none",t => {
  const C = require("../../web/game_course.js");
  const tally = {};
  for (const army of Object.keys(C.armies)) {
    const {game,faction} = C.armies[army];
    const g = rich(game);
    if (C.identify(game,g.armies.B.faction) === army) { const a = g.armies.A; g.armies.A = g.armies.B; g.armies.B = a; }
    const {w} = menu(t,[g]);
    w.openReplay = (...args) => { w.called = args; return true; };
    const side = ["A","B"].find(s => C.identify(game,g.armies[s].faction) === army);
    const steps = Step.steps(g), read = n => Step.view(g,n,steps);
    for (const q of C.deck(army)) {
      const open = w.courseReplay(game,faction,q.skill);
      const p = Guide.next(0,steps.length-1,[],read,undefined,side,q.skill);
      assert.equal(typeof open === "function",!!p,q.id);
      if (p) assert.equal(p.skill,q.skill,q.id);
      if (open) { w.called = null; assert.ok(open()); assert.equal(w.called[7],q.skill,q.id); }
      const k = open ? "match" : "none";
      tally[k] = (tally[k] || 0) + 1;
    }
  }
  assert.equal((tally.match || 0) + (tally.none || 0),32);
  // The richer replay covers every skill the four decks use.
  assert.equal(tally.none || 0,0,JSON.stringify(tally));
});

test("aos priority pause reads only turns already revealed in this round",() => {
  const g = rich("aos"), steps = Step.steps(g), read = n => Step.view(g,n,steps);
  const firstTurn = steps.findIndex(s => s.eventId === "a");
  assert.equal(Guide.suggest(read(firstTurn),[],undefined,"priority","A"),null,"one turn revealed: no priority pause yet");
  const p = Guide.next(0,steps.length-1,[],read,undefined,"A","Priority");
  assert.equal(p.scenarioId,"priority");
  assert.match(p.why,/^Round 1 · side B has the second turn\. A priority roll comes before round 2\./);
  assert.doesNotMatch(JSON.stringify(p),/SECRET|r4|r5/);
  const k = rich("40k"), ks = Step.steps(k);
  assert.equal(Guide.next(0,ks.length-1,[],n => Step.view(k,n,ks),undefined,"A","Priority"),null,"40K has no priority roll");
});

// M6 (2026-12-19): a new guided session opens at a pause not yet answered in this replay,
// and only falls back to an answered one (marked seen) when none is left.
for (const game of ["40k","aos"]) {
  test(game+" fresh pauses: scan past answered ones, then fall back marked seen",() => {
    const g = rich(game), steps = Step.steps(g), read = n => Step.view(g,n,steps);
    const all = [];
    for (let at = 0;;) { const p = Guide.next(at,steps.length-1,[],read,undefined,"A"); if (!p) break; all.push(p); at = p.index+1; }
    assert.ok(all.length >= 2,"the rich replay has at least two pauses for A");
    assert.deepEqual(Guide.fresh(0,steps.length-1,[],read,undefined,"A",undefined,() => false),all[0]);
    const first = Guide.fresh(0,steps.length-1,[],read,undefined,"A",undefined,p => p.index === all[0].index);
    assert.equal(first.index,all[1].index,"the second pause, not the answered first");
    const none = Guide.fresh(0,steps.length-1,[],read,undefined,"A",undefined,() => true);
    assert.equal(none.index,all[0].index);assert.equal(none.seen,true);
    assert.equal(Guide.fresh(0,0,[],read,undefined,"A",undefined,() => false),null);
  });
  test(game+" a second guided session opens where the first one did not",t => {
    const g = rich(game);
    const {open,q,answer,S} = session(t);
    open(g,{guideSide:"A"});
    const firstPrompt = q("[data-guide-prompt] p").textContent;
    answer();q("[data-decision-reveal]").click();
    const done = S.attempts(game);assert.equal(done.length,1);
    open(g,{guideSide:"A"});
    assert.ok(q("[data-guide-prompt]"),"a pause is offered");
    assert.notEqual(q("[data-guide-prompt] p").textContent,firstPrompt,"a different position");
  });
}
// M6: the Train with Pip handoff knows which pauses you answered (saved against the action after the pause)
for (const game of ["40k","aos"]) {
  test(game+" course handoff marks a replay seen only when every pause for the skill is answered",t => {
    const g = rich(game), army = g.armies.A.faction;
    const h = menu(t,[g]), {w} = h;
    const real = w.openReplay;w.openReplay = (...args) => { w.called = args; return true; };
    const steps = Step.steps(g), read = n => Step.view(g,n,steps), pauses = [];
    for (let at = 0;;) { const p = Guide.next(at,steps.length-1,[],read,undefined,"A","Roles"); if (!p) break; pauses.push(p); at = p.index+1; }
    assert.ok(pauses.length >= 2);
    for (let k = 0; k < pauses.length; k++) {
      const open = w.courseReplay(game,army,"Roles");assert.equal(typeof open,"function");assert.equal(open.seen,undefined,"fresh pause left after "+k);
      h.open(g,{guideSide:"A",guideSkill:"Roles"});
      assert.ok(h.q("[data-guide-prompt]"),"Roles pause "+(k+1));
      h.answer();h.q("[data-decision-reveal]").click();
    }
    const eventIds = [...h.S.attempts(game).map(a => a.replay.eventId)].sort();
    assert.deepEqual(eventIds,pauses.map(p => steps[p.index+1].eventId),"each session opened the next unanswered pause");
    assert.equal(w.courseReplay(game,army,"Roles").seen,true,"every Roles pause answered");
    h.open(g,{guideSide:"A",guideSkill:"Roles"});assert.ok(h.q("[data-guide-prompt]"),"still offers one when all are answered");
    w.openReplay = real;
  });
}
