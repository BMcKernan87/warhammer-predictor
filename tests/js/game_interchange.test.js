/* Synthetic observation fixtures only. The VTT runs its own domain tests. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const I = require("../../web/game_interchange.js"), S = require("../../web/game_stepper.js");
const R = require("../../web/game_record.js"), M = require("../../web/game_map.js");

function seal(payload) {
  const {checksum,...body} = payload;
  const text = JSON.stringify(body, (_,v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k,v[k]])) : v);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i),16777619) >>> 0;
  return {...body,checksum:h.toString(16).padStart(8,"0")};
}

function fixture(game) {
  const aos = game === "aos", frames = [];
  const unit = (side,name,pos) => ({side,name,id:"u"+side,pos,status:"active",modelsRemaining:1,modelsLost:0,
    healthRemaining:3,...(aos ? {allocatedDamage:0} : {}),models:[{id:"m"+side,pos,hp:3,maxHp:3,
      base:{widthMm:32,heightMm:32,shape:"round"}}]});
  const a = unit("A",aos ? "Brutes" : "Immortals",[8,8]), b = unit("B",aos ? "Blood Knights" : "Boyz",[24,22]);
  const objectives = [{id:"o1",name:"Central marker",pos:[30,22],owner:"unknown"}];
  const phases = aos ? ["start","hero","movement","shooting","charge","combat","end"] : ["command","movement","shooting","charge","fight"];
  const score = {A:0,B:0};
  function add(kind,round,turn,phase,extra={}) {
    frames.push(structuredClone({id:"f"+frames.length,round,turn,side:turn,kind,phase,event:kind,result:"Synthetic "+kind,
      score,units:[a,b],objectives,dice:[],draws:[],...extra}));
  }
  if (aos) {
    add("deployment",0,"A","deployment",{units:[a],unitId:a.id});
    add("deployment",0,"B","deployment",{unitId:b.id});
  }
  add("opening",1,"A",phases[0],{draws:[0.8,0.2]});
  for (const round of [1,2,3]) for (const side of aos && round === 2 ? ["B","A"] : ["A","B"]) for (const phase of phases) {
    if (phase === (aos ? "end" : "command")) {
      if (side === "A") { score.A += 2; objectives[0].owner = "A"; }
      add("score",round,side,phase);
    }
    if (phase === "movement" && round === 1 && side === "A") {
      const path = [a.pos,[11,11],[14,9]];
      a.pos = a.models[0].pos = path.at(-1);
      a.models[0].path = path;
      add("tactical",round,side,phase,{event:"Move",path,unitId:a.id,resources:{A:1,B:2}});
      delete a.models[0].path;
    }
    if (phase === "shooting" && side === "A" && round < 3) {
      b.healthRemaining = round === 1 ? 2 : 0;
      if (!aos) b.models[0].hp = b.healthRemaining;
      else b.allocatedDamage = round === 1 ? 1 : 0;
      if (round === 2) {
        b.models[0].hp = 0; b.pos = null; b.modelsLost = 1; b.modelsRemaining = 0; b.status = "destroyed";
      }
      add(aos ? "aos-attack-resolve" : "tactical",round,side,phase,{event:"Shoot",unitId:a.id,targetId:b.id,
        dice:[{attack:1,hit:5,wound:4,save:2,saved:false,damage:round,wardRolls:[],attackingModelId:"mA"}],
        draws:[0.8,0.6,0.2]});
    }
    add("phase-end",round,side,phase);
  }
  return seal({format:"coach-replay",version:1,source:"simulation",recordingId:"vtt-12345678",game,frames,winner:"A",
    rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
    domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",mission:"Synthetic test",
    sides:{A:{faction:aos ? "Orruk Warclans" : "Necrons"},B:{faction:aos ? "Soulblight Gravelords" : "Orks"}},
    board:{width:60,height:44,units:"in",origin:"upper-left",terrain:[{x:2,y:4,w:6,h:2,name:"Training wall"}]}});
}

for (const game of ["40k","aos"]) test(game + " · resolved simulation stays equivalent at every cutoff without new dice", () => {
  const source = fixture(game), original = JSON.stringify(source);
  const random = Math.random;
  let g;
  try {
    Math.random = () => { throw new Error("Do not roll during import"); };
    g = I.convert(source);
    assert.deepEqual(I.convert(original),g);
  } finally { Math.random = random; }
  assert.equal(JSON.stringify(source),original);
  assert.deepEqual(R.restore(R.exportText(g)).record,g);
  assert.equal(g.simulation,true);
  assert.equal(g.final.verified,false);
  const list = S.steps(g), changes = new Map(), records = [g.vtt.initial,...g.events];
  assert.equal(list.length,source.frames.length);
  for (const [i,f] of source.frames.entries()) {
    const event = records[i], state = M.frame(g,list,i), step = list[i], known = S.known(g,list,i);
    assert.equal(event.sourceFrame,f.id);
    assert.deepEqual([event.round,event.phase,event.turn,event.side],[f.round,f.phase,f.turn,f.side]);
    assert.deepEqual([step.round,step.phase,step.turn,step.side],[f.round,f.phase,f.turn,f.side]);
    assert.deepEqual([state.round,state.phase],[f.round,f.phase]);
    assert.equal(state.action?.actorId ?? undefined,f.unitId);
    assert.equal(state.action?.targetId ?? undefined,f.targetId);
    assert.equal(step.result,f.result);
    assert.deepEqual(event.score,{a:f.score.A,b:f.score.B});
    assert.deepEqual(step.score,event.score);
    assert.deepEqual([known.vp.a,known.vp.b,known.vp.snapshot],[f.score.A,f.score.B,true]);
    assert.equal(known.final?.winner,i === list.length-1 ? source.winner : undefined);
    assert.deepEqual(event.dice,f.dice);
    assert.deepEqual(event.draws,f.draws);
    assert.deepEqual(state.action?.path || [],f.path || []);
    assert.equal(state.terrain[0].x,2);
    assert.equal(state.objectives[0].owner,f.objectives[0].owner);
    assert.deepEqual(state.warnings,[]);
    for (const c of event.modelChanges) changes.set(c.unitId,c.models);
    assert.equal(changes.size,f.units.length);
    for (const u of state.units) {
      const raw = f.units.find(r => r.id === u.id);
      if (!raw) { assert.equal(u.status,"unknown"); assert.equal(u.pos,null); continue; }
      assert.deepEqual(changes.get(u.id),raw.models);
      assert.deepEqual(u.pos,raw.pos);
      assert.equal(u.status,raw.status);
      assert.equal(u.healthObservation.provenance,"simulation");
      for (const k of ["modelsRemaining","modelsLost","healthRemaining","allocatedDamage"])
        assert.equal(u.healthObservation.value[k],raw[k]);
    }
  }
});

test("Reject damaged or incompatible snapshots even with a recomputed transport checksum", () => {
  const game = fixture("40k"), original = I.convert(game);
  const mutations = [
    x => x.version++, x => x.source = "tabletop", x => x.game = "aos", x => x.rulesVersion = "new",
    x => x.board.units = "px", x => x.board.origin = "lower-left", x => x.board.height = 880,
    x => x.board.terrain[0].w = true, x => x.frames[1].score.B = 1,
    x => x.frames.find(f => f.path).phase = "command",
    x => x.frames[1].id = "f0", x => x.frames[1].turn = "X", x => x.frames[1].round = 3,
    x => x.frames[1].phase = "hero", x => x.frames[1].unitId = "missing", x => x.frames[1].targetId = "missing",
    x => x.frames[1].units[1].id = "uA", x => x.frames[1].units[0].models[0].id = "mB",
    x => x.frames[1].units[0].pos = [999,2], x => x.frames[1].units[0].models[0].pos = [1,1],
    x => x.frames[1].units[0].pos = x.frames[1].units[0].models[0].pos = [0.02,1],
    x => x.frames[1].units[0].allocatedDamage = 1, x => x.frames[1].objectives[0].owner = "neutral",
    x => x.frames[1].objectives[0].id = "o2", x => x.frames.find(f => f.path).path[0] = [4,1],
    x => x.frames.find(f => f.dice.length).dice[0].attackingModelId = "unknown",
    x => x.frames.find(f => f.dice.length).dice[0].attackingModelId = "mB",
    x => delete x.frames.find(f => f.path).unitId, x => delete x.frames.find(f => f.dice.length).targetId,
    x => x.frames[0].units = Array(9).fill(x.frames[0].units[0]), x => x.frames.pop(),
    x => x.frames = Array(818).fill(x.frames[0])
  ];
  for (const edit of mutations) {
    const copy = structuredClone(game); edit(copy);
    assert.throws(() => I.convert(seal(copy)), Error, String(edit));
  }
  assert.throws(() => I.convert({...game,checksum:"incorrect"}), /checksum/);
  assert.throws(() => I.convert("x".repeat(I.MAX_BYTES+1)), /16 MB/);
  assert.throws(() => I.convert("🔥".repeat(I.MAX_BYTES/4+1)), /16 MB/);
  assert.throws(() => I.convert({...game,mission:NaN}), /finite/);
  assert.deepEqual(I.convert(game),original);
});

test("Simulation details rewind model records and dice without revealing later placements", () => {
  const g = I.convert(fixture("aos"));
  assert.match(I.details(g,0),/mA · At 8″, 8″/);
  const first = I.details(g,0,"uB");
  assert.match(first,/No placement/);
  assert.doesNotMatch(first,/mB|24″|rolled damage/);
  const move = g.events.findIndex(e => e.spatial.path) + 1;
  const shot = g.events.findIndex(e => e.dice.length) + 1;
  assert.match(I.details(g,move,"uA"),/Route 8″, 8″ → 11″, 11″ → 14″, 9″/);
  assert.doesNotMatch(I.details(g,move+1,"uA"),/Route/);
  assert.match(I.details(g,shot,"uB"),/rolled damage 1/);
  assert.match(I.details(g,shot,"uB"),/3\/3 HP/);
  assert.match(I.details(g,g.events.length,"uB"),/Removed/);
  assert.equal(I.details(g,0,"uB"),first);
  g.events[shot-1].dice[0].weaponName = "<img onerror=x>";
  g.vtt.mission = '<script>bad()</script>';
  assert.doesNotMatch(I.details(g,shot,"uB"),/<img|<script>/);
  assert.equal(I.details(g,-1,"uA"),"");
  assert.equal(I.details({},0),"");
});

function viewer(t) {
  const {JSDOM} = require("jsdom"), fs = require("node:fs"), path = require("node:path");
  const {window:w} = new JSDOM("<main></main>", {runScripts:"outside-only",url:"https://example.invalid/#games"});
  t.after(() => w.close());
  const $ = selector => w.document.querySelector(selector);
  for (const name of ["game_map","game_map_view","game_record","game_interchange","game_models","game_formation_view","game_screen","game_screen_view",
    "game_traffic","game_detour","game_detour_view","game_reach","game_reach_view","game_reply","game_reply_view",
    "game_pressure","game_pressure_view","game_loss","game_loss_view","game_move","game_checkpoint","game_checkpoint_view","game_move_view","game_sequence","game_sequence_view","game_branch","game_model_view",
    "game_camera","game_decision","game_stepper","coach_record","practice","replay_practice","reasoning","decision_critique"])
    w.eval(fs.readFileSync(path.join(__dirname,"../../web",name+".js"),"utf8"));
  return {w,$,select:id => $('button[data-game-map-unit="'+id+'"]').click(),
    render:(g,options) => w.WHGameStepper.render($("main"),g,options)};
}

// Set up a lesson at its requested cutoff via the same explicit ungraded
// skip required by a Study jump. Do not reveal or score the next action.
function studyAt(stepper,$,at) {
  const before = stepper.tally();
  stepper.go(at);
  if (stepper.pending()!==null) $("[data-step-skip]").click();
  assert.equal(stepper.at(), at==="last" ? stepper.steps.length-1 : at);
  assert.deepEqual(stepper.tally(),before);
}

for (const game of ["40k","aos"]) {
  test(game+" · a model lesson follows the revealed cursor, including guesses and losses", t => {
    const {w,$,select,render} = viewer(t);
    const source = R.restore(R.exportText(I.convert(fixture(game)))).record;
    const original = JSON.stringify(source);
    const move = source.events.findIndex(e => e.spatial.path)+1;
    const shot = source.events.findIndex(e => e.dice.length)+1;
    const stepper = render(source,{guess:true});
    const panel = () => $("[data-model-inspector]");
    if (game === "aos") {
      select("uB");
      assert.equal(panel(),null);
      assert.doesNotMatch($("[data-vtt-details]").innerHTML,/mB|24″/);
    }
    studyAt(stepper,$,move-1); select("uA");
    assert.equal(panel().open,false);
    $("[data-play]").click();
    $("[data-inspect-models]").click();
    assert.equal($("[data-play]").textContent,"Play");
    assert.equal(panel().open,true);
    assert.match($("[data-model-stats]").textContent,/8″, 8″/);
    $("[data-model-reveal]").dispatchEvent(new w.KeyboardEvent("keydown",{key:"End",bubbles:true}));
    assert.equal(stepper.at(),move-1);
    $("[data-model-reveal]").click();
    stepper.go("next");
    assert.equal(stepper.pending(),move);
    assert.ok($("[data-model-reset]"));
    assert.doesNotMatch($("[data-step-map]").innerHTML,/14″, 9″|Recorded route/);
    $("[data-step-reveal]").click();
    assert.ok(panel().open);
    assert.equal($("[data-model-reset]"),null);
    assert.match($("[data-model-stats]").textContent,/14″, 9″.*Recorded route/);
    studyAt(stepper,$,move+1);
    assert.doesNotMatch($("[data-model-stats]").textContent,/Recorded route/);
    select("uB"); studyAt(stepper,$,shot-1); stepper.go("next");
    assert.doesNotMatch(panel().textContent,/2\/3 wounds|1 damage allocated/);
    $("[data-step-reveal]").click();
    assert.match(panel().textContent,game==="aos" ? /1 damage allocated.*3\/3 health/ : /2\/3 wounds/);
    studyAt(stepper,$,"last");
    assert.equal($("[data-model-pin]"),null);
    assert.equal($("[data-model-reveal]"),null);
    studyAt(stepper,$,shot-1);
    assert.ok($('[data-model-pin="mB"]'));
    assert.match(panel().textContent,/3\/3/);
    assert.doesNotMatch(panel().textContent,/1 damage allocated/);
    assert.equal(JSON.stringify(source),original);
    stepper.destroy();
  });

  test(game+" · decision practice hides routes through commitment and on retry", t => {
    const {w,$,select,render} = viewer(t);
    const source = R.revision(I.convert(fixture(game)));
    const move = source.events.findIndex(e => e.spatial.path)+1;
    const stepper = render(source,{practice:true,target:move});
    select("uA");
    $("[data-inspect-models]").click();
    $("[data-model-reveal]").click();
    for (const k of ["choice","reason","reply","fallback"]) $('[name="'+k+'"]').value = "My "+k;
    $("[data-decision-plan] button").click();
    assert.equal(stepper.at(),move-1);
    assert.doesNotMatch($("main").innerHTML,/14″, 9″|Recorded route/);
    assert.doesNotMatch(JSON.stringify(w.WHRecord.attempts(game)),/mA"|14″, 9″|Recorded route|vtt-model/);
    $("[data-decision-reveal]").click();
    assert.match($("[data-model-stats]").textContent,/Recorded route/);
    $("[data-decision-retry]").click();
    assert.doesNotMatch($("main").innerHTML,/14″, 9″|Recorded route/);
    assert.equal($("[data-model-reset]"),null);
    stepper.destroy();
  });
}

test("Group edits never move source models, and a transcript cannot open the model lesson", t => {
  const {$,select,render} = viewer(t);
  const source = I.convert(fixture("40k"));
  const reviewed = structuredClone(source);
  reviewed.spatial.observations.find(o => o.subjectId==="uA" && o.kind==="position").value = [20,30];
  const stepper = render(source,{review:{reviewed:()=>reviewed,current:{id:"reviewed"}}});
  select("uA");
  assert.match($(".pip-gmap-detail").textContent,/20″.*30″/);
  assert.match($("[data-model-stats]").textContent,/8″, 8″/);
  stepper.destroy();
  const transcript = render({...source,simulation:false});
  select("uA");
  assert.equal($("[data-inspect-models]"),null);
  assert.equal($("[data-model-board]"),null);
  transcript.destroy();
});

test("Rewind recalculates the nearest marker and remembers only explicit preferences", t => {
  const {w,$,select,render} = viewer(t);
  const g = fixture("40k");
  for (const f of g.frames) {
    f.objectives[0].pos = [8,7];
    f.objectives.push({id:"o2",name:"Other marker",pos:[14,10],owner:"unknown"});
  }
  const source = I.convert(seal(g));
  const move = source.events.findIndex(e => e.spatial.path)+1;
  const stepper = render(source);
  const marker = () => $("[data-model-objective]");
  select("uA");
  stepper.go(move);
  assert.equal(marker().value,"o2");
  stepper.go(0);
  assert.equal(marker().value,"o1");
  $("[data-inspect-models]").click();
  marker().value = "o2";
  marker().dispatchEvent(new w.Event("change",{bubbles:true}));
  stepper.go(1);
  assert.equal(marker().value,"o2");
  stepper.destroy();
});

test("An incomplete restored formation cannot leak into the source text view", t => {
  const {$,select,render} = viewer(t);
  const source = I.convert(fixture("40k"));
  delete source.vtt.initial.modelChanges[0].models[0].base;
  const stepper = render(source);
  select("uA");
  assert.equal($("[data-model-board]"),null);
  assert.match($("[data-vtt-details]").textContent,/Unresolved model data/);
  assert.doesNotMatch($("[data-vtt-details]").textContent,/mA · At|undefined/);
  stepper.destroy();
});

function pairFixture(game,y=12) {
  const replay = fixture(game);
  for (const frame of replay.frames) {
    const actor = frame.units.find(u => u.id === "uA"), model = actor.models[0];
    const pos = [model.pos[0],y];
    actor.models.push({...model,id:"companion",pos,...(model.path ? {path:[[8,y],pos]} : {})});
    actor.pos = [pos[0],(pos[1]+model.pos[1])/2];
    actor.healthRemaining = 6;
    actor.modelsRemaining = 2;
    delete frame.path; // Only the two model routes are recorded.
  }
  return R.restore(R.exportText(I.convert(seal(replay)))).record;
}

for (const game of ["40k","aos"]) {
  test(game+" · route study jumps only on request and stops at the recorded pair", t => {
    const {w,$,select,render} = viewer(t);
    const source = pairFixture(game), before = JSON.stringify(source);
    const move = source.events.findIndex(e => e.event === "Move")+1;
    assert.ok(move > 0);
    const stepper = render(source,{guess:true});
    const jump = $("[data-study-routes]");
    studyAt(stepper,$,move-1);
    select("uA");
    stepper.go("next");
    assert.equal(stepper.pending(),move);
    assert.equal(jump.disabled,true);
    jump.click();
    assert.equal(stepper.at(),move-1);
    assert.equal($('[data-model-view="compare"]'),null);
    $("[data-step-reveal]").click();
    assert.ok($('[data-model-view="compare"]'));
    stepper.go("first");
    $("[data-step-guess]").click();
    assert.equal(jump.disabled,false);
    $("[data-play]").click();
    jump.click();
    assert.equal(stepper.at(),move);
    assert.equal($("[data-play]").textContent,"Play");
    assert.equal(w.document.activeElement,$("[data-model-inspector] summary"));
    assert.equal($("[data-model-inspector]").open,true);
    assert.equal($("[data-route-drill]").hidden,false);
    const prior = stepper.tally();
    $('[data-route-guess="first"]').click();
    $("[data-route-reveal]").click();
    assert.match($("[data-route-winner]").textContent,/Correct/);
    assert.deepEqual(stepper.tally(),prior);
    jump.click();
    assert.match($("[data-route-status]").textContent,/No later move/);
    assert.equal(stepper.at(),move);
    // The shortcut followed the actor at its own step. It must not pin
    // that unit in the preceding frame or hint at the answer on retry.
    stepper.go("prev");
    $("[data-step-guess]").click();
    stepper.go("next");
    assert.equal(stepper.pending(),move);
    assert.equal($('[data-game-map-unit="uA"][aria-pressed="true"]'),null);
    assert.equal($('[data-model-pin="companion"]'),null);
    $("[data-step-reveal]").click();
    $("[data-step-guess]").click();
    stepper.go("next");
    assert.equal($("[data-route-status]").textContent,"");
    assert.equal($('[data-model-view="compare"]'),null);
    assert.equal($("[data-route-winner]"),null);
    studyAt(stepper,$,"last");
    assert.equal(jump.disabled,true);
    assert.equal(JSON.stringify(source),before);
    stepper.destroy();
  });

  test(game+" · decision practice cannot jump to a future pair or retain it on retry", t => {
    const {$,select,render} = viewer(t);
    const source = pairFixture(game);
    const move = source.events.findIndex(e => e.event === "Move")+1;
    const stepper = render(source,{practice:true,target:move});
    select("uA");
    assert.equal($("[data-study-routes]"),null);
    assert.equal($('[data-model-view="compare"]'),null);
    for (const k of ["choice","reason","reply","fallback"]) $('[name="'+k+'"]').value = "My "+k;
    $("[data-decision-plan] button").click();
    assert.equal($('[data-model-view="compare"]'),null);
    $("[data-decision-reveal]").click();
    $('[data-model-view="compare"]').click();
    $('[data-route-guess="tie"]').click();
    $("[data-route-reveal]").click();
    assert.ok($("[data-route-winner]"));
    $("[data-decision-retry]").click();
    assert.equal(stepper.at(),move-1);
    assert.equal($("[data-route-winner]"),null);
    assert.equal($('[data-model-view="compare"]'),null);
    stepper.destroy();
  });
}

for (const game of ["40k","aos"]) test(game+" · trial loss stays at the revealed step and outside the coaching record", t => {
  const {w,$,select,render} = viewer(t);
  const source = pairFixture(game), original = R.exportText(source);
  const move = source.events.findIndex(e => e.event === "Move")+1;
  const stepper = render(source,{guess:true});
  studyAt(stepper,$,move-1);
  select("uA");
  $("[data-inspect-models]").click();
  $('[data-model-view="coherency"]').click();
  const trial = $("[data-formation-omit]");
  trial.value = "companion";
  trial.dispatchEvent(new w.Event("change",{bubbles:true}));
  $('[data-formation-guess="yes"]').click();
  $("[data-formation-reveal]").click();
  assert.match($("[data-formation-verdict]").textContent,/Correct/);
  assert.equal($("[data-formation-contact]"),null);
  assert.equal(stepper.tally().tried,0);
  stepper.go("next");
  assert.equal(stepper.pending(),move);
  assert.equal($("[data-formation-omit]").value,"companion");
  assert.doesNotMatch($("[data-model-inspector]").textContent,/14″, 9″|Recorded route/);
  $("[data-step-reveal]").click();
  assert.equal($("[data-formation-verdict],.formation-omitted"),null);
  $('[data-model-view="coherency"]').click();
  assert.equal($("[data-formation-omit]").value,"");
  stepper.go("prev");
  assert.equal($("[data-formation-verdict],.formation-omitted"),null);
  assert.equal(w.WHRecord.attempts(game).length,0);
  assert.equal(R.exportText(source),original);
  stepper.destroy();
});

for (const game of ["40k","aos"]) {
  test(game+" · enemy screening uses the revealed prefix and cannot alter scores, maps or guesses", t => {
    const {w,$,select,render} = viewer(t);
    const record = R.restore(R.exportText(I.convert(fixture(game)))).record;
    const move = record.events.findIndex(f => f.event === "Move")+1;
    const original = R.exportText(record);
    const stepper = render(record,{guess:true});
    const open = () => $('[data-model-view="screen"]').click();
    if (game === "aos") {
      select("uA"); open();
      assert.match($("[data-screen-drill]").textContent,/No opposing/);
      assert.equal($("[data-screen-foe]"),null);
      assert.doesNotMatch($("[data-screen-drill]").textContent,/Blood Knights/);
    }
    studyAt(stepper,$,move-1);
    select("uA");
    $("[data-inspect-models]").click();
    open();
    assert.equal($("[data-screen-foe]").value,"uB");
    assert.equal($("[data-screen-reveal]").disabled,true);
    assert.equal($(".screen-zone"),null);
    assert.match($("[data-screen-drill]").textContent,game==="40k" ? /engagement range · 2″/ : /combat range · 3″/);
    assert.match($("[data-screen-map]").textContent,/8.00, 8.00/);
    $('[data-screen-unit][value=no]').click();
    assert.equal($("[data-screen-reveal]").disabled,true);
    stepper.go("next");
    assert.equal(stepper.pending(),move);
    $("[data-step-plan]").value = "Hold this space";
    $('[data-screen-line][value=no]').click();
    $("[data-screen-reveal]").click();
    assert.match($("[data-screen-start]").textContent,/Correct/);
    assert.equal($("[data-screen-path]").dataset.screenPath,"false");
    assert.ok($(".screen-zone"));
    assert.equal(stepper.at(),move-1);
    assert.equal($("[data-step-plan]").value,"Hold this space");
    assert.doesNotMatch($("[data-screen-map]").textContent,/14.00, 9.00/);
    $("[data-screen-reset]").click();
    assert.equal(w.document.activeElement,$("[data-screen-unit]"));
    assert.equal($(".screen-zone"),null);
    assert.equal($("[data-screen-start]"),null);
    assert.equal(stepper.tally().tried,0);
    $("[data-step-reveal]").click();
    assert.equal($("[data-screen-board]"),null);
    open();
    assert.match($("[data-screen-map]").textContent,/14.00, 9.00/);
    studyAt(stepper,$,"last");
    select("uA"); open();
    assert.equal($("[data-screen-foe]"),null);
    assert.ok($("[data-screen-drill]").textContent.includes("No opposing"));
    assert.equal(w.WHRecord.attempts(game).length,0);
    assert.equal(R.exportText(record),original);
    stepper.destroy();
  });

  test(game+" · committing a decision leaves the enemy screen on the earlier position until reveal", t => {
    const {$,render,select} = viewer(t);
    const source = R.revision(I.convert(fixture(game)));
    const move = source.events.findIndex(f => f.event === "Move")+1;
    const stepper = render(source,{practice:true,target:move});
    const inspect = () => {
      select("uB");
      $('[data-model-view="screen"]').click();
      return $("[data-screen-map]").textContent;
    };
    assert.match(inspect(),/E1\(8.00, 8.00\)/);
    for (const k of ["choice","reason","reply","fallback"]) $('[name="'+k+'"]').value = "My "+k;
    $("[data-decision-plan] button").click();
    assert.doesNotMatch(inspect(),/14.00, 9.00/);
    $("[data-decision-reveal]").click();
    assert.match(inspect(),/E1\(14.00, 9.00\)/);
    $("[data-decision-retry]").click();
    assert.doesNotMatch(inspect(),/14.00, 9.00/);
    stepper.destroy();
  });
}

for (const game of ["40k","aos"]) test(game+" · tactics drills share only the revealed formation and discard trial state", t => {
  const {w,$,select,render} = viewer(t);
  const replay = fixture(game);
  // Two living bases remain linked before and after the hidden move.
  for (const f of replay.frames) {
    const unit = f.units.find(u => u.id === "uA");
    const m = unit.models[0], pos = [m.pos[0]+1.5,m.pos[1]];
    unit.models.push({...m,id:"wing",pos,...(m.path ? {path:[[9.5,8],pos]} : {})});
    unit.pos = [m.pos[0]+.75,m.pos[1]];
    unit.healthRemaining = 6;
    unit.modelsRemaining = 2;
    delete f.path;
  }
  const record = R.restore(R.exportText(I.convert(seal(replay)))).record;
  const before = R.exportText(record), move = record.events.findIndex(e => e.event === "Move")+1;
  const stepper = render(record,{guess:true});
  const show = id => $('[data-model-view="'+id+'"]').click();
  if (game === "aos") {
    select("uA");
    for (const name of ["detour","pressure"]) {
      show(name);
      assert.match($("[data-trial-drill]").textContent,/No opposing/);
      assert.doesNotMatch($("[data-trial-drill]").textContent,/Blood Knights/);
    }
  }
  studyAt(stepper,$,move-1);
  select("uA");
  $("[data-inspect-models]").click();
  show("detour");
  $('[data-detour-guess][value=both]').click();
  stepper.go("next");
  $("[data-step-plan]").value = "Keep my existing decision";
  $("[data-detour-reveal]").click();
  assert.equal($("[data-detour-answer]").dataset.detourAnswer,"both");
  show("pressure");
  assert.equal($("[data-detour-answer],.screen-zone"),null);
  for (const k of ["own","enemy"]) {
    const input = $("[data-pressure-"+k+"]");
    input.value = "0";
    input.dispatchEvent(new w.Event("change",{bubbles:true}));
  }
  $("[data-pressure-reveal]").click();
  assert.equal(($("[data-pressure-result]").textContent.match(/Correct/g)||[]).length,2);
  show("loss");
  assert.equal($("[data-pressure-loss]"),null);
  $('[data-loss-guess][value=tie]').click();
  $("[data-loss-reveal]").click();
  assert.equal($("[data-loss-winner]").dataset.lossWinner,"tie");
  $('[data-loss-show="second"]').click();
  assert.equal($("[data-loss-board] .formation-omitted").dataset.modelPin,"wing");
  assert.doesNotMatch($("[data-trial-map]").textContent,/14.00, 9.00/);
  assert.equal(stepper.at(),move-1);
  assert.equal(stepper.pending(),move);
  assert.equal($("[data-step-plan]").value,"Keep my existing decision");
  assert.equal(stepper.tally().tried,0);
  assert.equal(w.WHRecord.attempts(game).length,0);
  show("detour");
  assert.equal($("[data-detour-reveal]").disabled,true);
  $("[data-step-reveal]").click();
  assert.equal($("[data-detour-map]"),null);
  show("loss");
  assert.match($("[data-trial-map]").textContent,/14.00, 9.00/);
  stepper.go("prev");
  assert.equal($("[data-loss-map]"),null);
  assert.equal(R.exportText(record),before);
  stepper.destroy();
});

for (const game of ["40k","aos"]) test(game+" · save the revealed formation during a guess and retry only the same drill", t => {
  const {w,$,select,render} = viewer(t);
  const record = R.restore(R.exportText(I.convert(fixture(game)))).record;
  const before = R.exportText(record), stepper = render(record,{guess:true});
  const at = record.events.findIndex(e => e.event === "Move");
  const cue = "Recheck <img src=bad> the second leg";
  const show = id => $('[data-model-view="'+id+'"]').click();
  const q = name => $("[data-detour-"+name+"]");
  const change = (key,value) => {
    q(key).value=value;
    q(key).dispatchEvent(new w.Event("change",{bubbles:true}));
  };
  if (game === "aos") {
    select("uA");
    show("reply");
    assert.equal($("[data-reply-foe]"),null);
    assert.doesNotMatch($("[data-trial-drill]").textContent,/Blood Knights/);
    show("detour");
    assert.equal(q("foe"),null);
    assert.equal(q("friendly"),null);
  }
  studyAt(stepper,$,at);
  select("uA");
  stepper.go("next");
  assert.equal(stepper.pending(),at+1);
  show("reply");
  assert.equal($("[data-reply-foe]").value,"uB");
  assert.equal($("[data-reply-answer]"),null);
  show("reach");
  assert.equal($("[data-reach-count],[data-reply-board]"),null);
  assert.ok($("[data-reach-board]"));
  show("detour");
  change("budget",6);
  assert.equal(q("save"), null);
  q("guess][value=direct").click(); q("reveal").click();
  assert.equal(q("answer").dataset.detourAnswer,"direct");
  q("cue").value = cue;
  q("save").click();
  const [card] = w.WHRecord.detours(game,R.identity(record));
  assert.equal(card.ref.cutoffId,stepper.steps[at].eventId);
  assert.equal(card.ref.mapRevision,"original");
  assert.equal(card.unitId,"uA");
  assert.equal(card.trial.budget,6);
  assert.equal(card.cue,cue);
  assert.equal(stepper.pending(),at+1);
  assert.equal(w.WHRecord.attempts(game).length,0);
  stepper.destroy();
  const retry = render(record);
  for (const changed of [{gameId:"different"},{revisionId:"different"},{cutoffId:"missing"},{mapRevision:"new"}])
    assert.equal(retry.retryDetour({...card,ref:{...card.ref,...changed}}),false);
  assert.equal(retry.retryDetour({...card,trial:{...card.trial,foeIds:["missing"]}}),false);
  assert.equal(retry.retryDetour(card),true);
  assert.equal(retry.at(),at);
  assert.equal(q("budget").value,"6");
  assert.equal(q("guess").checked,false);
  assert.equal(q("reveal").disabled,true);
  assert.equal(q("answer"),null);
  assert.doesNotMatch($("main").innerHTML,/second leg/);
  q("guess").click();q("reveal").click();
  assert.ok(q("note").textContent.includes(cue));
  assert.equal(q("note").querySelector("img"),null);
  q("reset").click();
  assert.equal(q("note"),null);
  change("budget",8);
  q("guess").click();q("reveal").click();
  assert.doesNotMatch($("main").innerHTML,/second leg/);
  assert.ok(q("save"));
  assert.equal(R.exportText(record),before);
  retry.destroy();
});

for (const game of ["40k","aos"]) test(game+" · a committed comparison stays at its exact cutoff and reopens blind", t => {
  const {w,$,select,render} = viewer(t);
  const record = R.restore(R.exportText(I.convert(fixture(game)))).record;
  const before = R.exportText(record), at = record.events.findIndex(e => e.event === "Move");
  const q = k => $("[data-move-"+k+"]");
  const open = () => $('[data-model-view="move"]').click();
  const choose = () => { q("choice][value=a").click(); q("commit").click(); };
  const st = render(record,{guess:true});
  studyAt(st,$,at); select("uA"); open();
  assert.equal(q("result").textContent,"");
  assert.equal(q("recorded"),null);
  q("second").click(); q("counter").click();
  q("fallback").value="<img src=bad> fall back";
  choose();
  assert.match(q("result").textContent,/PlanHoldAB/);
  assert.match(q("result").textContent,/After reply/);
  assert.equal(q("result").querySelector("img"),null);
  $("[data-checkpoint-example]").click();
  q("save").click();
  const [saved] = w.WHRecord.branches(game);
  assert.equal(saved.plan.kind,"formation");
  assert.equal(saved.plan.trial.version,2);
  assert.equal(saved.plan.trial.fallback,"<img src=bad> fall back");
  assert.equal(saved.plan.trial.scoring.round,2);
  assert.equal(saved.ref.cutoffId,st.steps[at].eventId);
  assert.equal(saved.ref.eventId,st.steps[at+1].eventId);
  assert.ok(saved.plan.trial.reply && saved.plan.trial.b);
  q("recorded").click();
  assert.match(q("extra").textContent,/Recorded centre/);
  st.go("next");
  assert.equal(st.pending(),at+1);
  assert.doesNotMatch($("main").textContent,/Recorded centre/);
  open(); choose(); q("recorded").click();
  assert.match(q("extra").textContent,/pending guess/);
  assert.equal(st.at(),at);
  assert.equal(st.pending(),at+1);
  st.destroy();
  const next = render(record);
  for (const key of ["gameId","revisionId","mapRevision","cutoffId","eventId"])
    assert.equal(next.retryMove({...saved,ref:{...saved.ref,[key]:"missing"}}),false);
  assert.equal(next.retryMove(saved),true);
  assert.equal(next.at(),at);
  assert.equal(q("commit").disabled,true);
  assert.equal(q("result").textContent,"");
  assert.equal(q("fallback").value,"");
  assert.equal(q("counter").checked,true);
  assert.equal(q("second").checked,true);
  assert.equal(q("saved-route").options.length,3);
  assert.equal(q("choice").checked,false);
  assert.equal(q("previous"),null);
  assert.equal($("[data-checkpoint-round]"),null);
  assert.doesNotMatch($("main").innerHTML,/fall back/);
  choose();
  assert.match(q("previous").textContent,/<img src=bad> fall back/);
  assert.equal(q("previous").querySelector("img"),null);
  assert.equal($("[data-checkpoint-round]").value,"2");
  q("reset").click();
  q("budget").value="0";
  q("budget").dispatchEvent(new w.Event("change",{bubbles:true}));
  assert.equal(q("result").textContent,"");
  assert.equal(q("saved-route"),null);
  assert.equal(q("commit").disabled,true);
  choose();
  assert.match(q("result").textContent,/Blocked/);
  assert.equal(q("previous"),null);
  assert.equal($("[data-checkpoint-round]").value,"");
  assert.equal(R.exportText(record),before);
  assert.equal(w.WHRecord.attempts(game).length,0);
  next.destroy();
});

test("Changing a reviewed map preserves formation study but invalidates any pinned movement trial", t => {
  const {w,$,select,render} = viewer(t);
  const record = pairFixture("40k",10);
  const review = {reviewed:()=>record,current:{id:"original"}};
  const st = render(record,{review});
  st.go(record.events.findIndex(e => e.event === "Move"));
  select("uA");
  $('[data-model-view="coherency"]').click();
  const inspector = $("[data-model-inspector]"), board = $("[data-model-board]").innerHTML;
  review.current = {id:"map-one"};
  st.refresh();
  assert.equal($("[data-model-inspector]"),inspector);
  assert.equal($("[data-model-board]").innerHTML,board);
  function commit() {
    $('[data-model-view="move"]').click();
    $('[data-move-choice][value=a]').click();
    $('[data-move-commit]').click();
    assert.ok($("[data-move-save]"),$("[data-move-result]").textContent);
    return $('[data-move-save]');
  }
  commit().click();
  assert.equal(w.WHRecord.branches("40k")[0].ref.mapRevision,"map-one");
  $('[data-move-reset]').click();
  const oldSave = commit();
  review.current = {id:"map-two"};
  st.refresh();
  assert.equal($("[data-move-save]"),null);
  oldSave.click();
  assert.equal(w.WHRecord.branches("40k").length,1);
  commit().click();
  assert.equal(w.WHRecord.branches("40k").length,2);
  st.destroy();
});

for (const game of ["40k","aos"]) test(game+" · other threats appear on commitment only, including one reply against a stationary ally",t => {
  const {w,$} = viewer(t);
  const g = I.convert(fixture(game));
  const step = g.events.findIndex(e => e.event === "Move");
  function unit(side,id,pos,name) {
    const u = w.WHGameModels.inspect(g,step,"u"+side);
    assert.ok(!u.reason);
    return {...u,unitName:name,unitId:id,models:[{...u.models[0],id:id+"0",pos}]};
  }
  const scene = {own:unit("A","holder",[10,10],"Holder"),
    allies:[unit("A","relief",[16,20],"Relief <img>")],
    foes:[unit("B","foe",[22,20],"Screen"),unit("B","other",[20,14],"Screen")]};
  const original = JSON.stringify(scene);
  $("main").innerHTML = "<div id='map'></div><section></section>";
  const q = k => $("[data-move-"+k+"]");
  w.WHGameMoveView.mount($("#map"),$("section"),scene,[],"o1");
  const choose = () => {
    q("choice][value=a").click();
    assert.equal(q("threats"),null);
    q("commit").click();
    assert.equal(q("threats").open,false);
    q("threats").querySelector("summary").click();
  };
  choose();
  assert.match(q("threats").textContent,/Enemy E2 · Screen/);
  assert.doesNotMatch(q("threats").textContent,/Ally F|Relief/);
  assert.equal(q("threats").querySelectorAll("dd").length,2);
  q("reset").click();
  q("counter").click();
  q("second").click();
  choose();
  const panel = q("threats");
  assert.match(panel.textContent,/Ally F1 · Relief <img>/);
  assert.equal(panel.querySelector("img"),null);
  assert.match(panel.querySelector("svg").textContent,/E2/);
  assert.match(panel.querySelector("svg").textContent,/F1/);
  assert.equal(panel.querySelectorAll("section").length,2);
  const [other,ally] = panel.querySelectorAll("section");
  assert.deepEqual([...other.querySelectorAll("dt")].map(e=>e.textContent),["Hold","A","B"]);
  assert.equal(other.querySelector("[aria-current]").textContent,"A");
  assert.deepEqual([...ally.querySelectorAll("dt")].map(e=>e.textContent),["Before","After"]);
  assert.match(ally.textContent,/\/36/);
  assert.equal(w.WHRecord.attempts(game).length,0);
  q("reset").click();
  assert.equal(q("threats"),null);
  assert.equal(JSON.stringify(scene),original);
});
