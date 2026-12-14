/* Synthetic converted records. Import validation is tested separately in
 * game_interchange.test.js. These expectations use inches, never SVG pixels. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {inspect,lesson} = require("../../web/game_models.js");

function fixture(game = "40k") {
  const aos = game === "aos", source = "vtt-01234567";
  const unit = {id:"u",name:aos ? "Brutes" : "Immortals",side:"A"};
  const other = {id:"v",name:aos ? "Blood Knights" : "Boyz",side:"B"};
  const frame = (i,kind,actor) => ({sourceFrame:"f"+i,eventId:i ? "f"+i : "start",kind,spatial:{unitId:actor},modelChanges:[]});
  const observations = [], frames = [];
  const g = {game,simulation:true,source_hash:source,vtt:{recordingId:source,version:1,
    rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
    domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4"},
    spatial:{version:2,provenance:"simulation",width:60,height:44,evidence:"Practice simulation",units:[unit,other],
      objectives:[{id:"o1",name:"North",pos:[12.5,22]},{id:"o2",name:"South",pos:[8,22]}],observations}};
  function add(kind, actor = "u") {
    const f = frame(frames.length,kind,actor);
    frames.push(f);
    return f;
  }
  function observe(f,kind,value,id="u") {
    observations.push({subjectId:id,id:[f.sourceFrame,kind,id].join(":"),kind,value,
      occurredAtEventId:f.eventId,availableAtEventId:f.eventId,sourceHash:source,sourceRef:source+"/"+f.sourceFrame,
      provenance:"simulation",evidence:"VTT practice",precision:Array.isArray(value) ? "point" : "unknown"});
  }
  const round = n => ({shape:"round",widthMm:n,heightMm:n});
  const model = (id,x,base) => ({id,pos:[x,22],hp:2,maxHp:2,base});
  const models = [model("m1",8,round(32)),model("m2",18,aos ? {shape:"oval",widthMm:44,heightMm:32} : round(40))];
  function change(f) { f.modelChanges.push({unitId:"u",models:structuredClone(models)}); }
  function health(f,remaining,total,allocatedDamage=0) {
    observe(f,"health",{modelsRemaining:remaining,modelsLost:2-remaining,healthRemaining:total,...(aos ? {allocatedDamage} : {})});
  }
  const b = add(aos ? "deployment" : "opening","v");
  b.modelChanges.push({unitId:"v",models:[model("m3",32,round(32))]});
  observe(b,"position",[32,22],"v"); observe(b,"status","active","v");
  observe(b,"health",{modelsRemaining:1,modelsLost:0,healthRemaining:2,...(aos ? {allocatedDamage:0} : {})},"v");
  const initial = aos ? add("deployment") : b;
  change(initial); observe(initial,"position",[13,22]); observe(initial,"status","active"); health(initial,2,4);
  if (aos) add("opening");
  const move = add("tactical");
  models[0].path = [[8,22],[8.5,22.5],[9,22]];
  models[0].pos = [9,22];
  change(move); observe(move,"position",[13.5,22]);
  delete models[0].path;
  change(add("phase-end"));
  const hit = add(aos ? "aos-attack-resolve" : "tactical","v");
  if (!aos) { models[0].hp = 1; change(hit); }
  health(hit,2,3,1);
  const casualty = add("fight","v");
  models[0].hp = 0;
  change(casualty); health(casualty,1,2); observe(casualty,"position",[18,22]);
  const loss = add("fight","v");
  models[1].hp = 0;
  change(loss); health(loss,0,0); observe(loss,"position",null); observe(loss,"status","destroyed");
  [g.vtt.initial,...g.events] = frames;
  return g;
}

test("Formation numbers stay with the model through reordered deltas", () => {
  const g = fixture("40k");
  g.events[0].modelChanges[0].models.reverse();
  const moved = inspect(g,1,"u");
  assert.deepEqual(moved.models.map(m => m.id),["m1","m2"]);
  assert.deepEqual(moved.models[0].pos,[9,22]);
  assert.deepEqual(g.events[0].modelChanges[0].models.map(m => m.id),["m2","m1"]);
});

for (const game of ["40k","aos"]) test(game + " · cutoff, routes, casualties and rewind use source deltas only", () => {
  const g = fixture(game), original = structuredClone(g), aos = game === "aos", move = aos ? 3 : 1;
  const at = i => inspect(g,i,"u");
  if (aos) {
    assert.match(at(0).reason,/placement/);
    assert.deepEqual(at(0).models,[]);
    assert.equal(lesson(at(0),"o1"),null);
    assert.equal(inspect(g,0,"v").side,"B");
  }
  const start = at(move-1), moved = at(move);
  assert.deepEqual(start.models[0].pos,[8,22]);
  assert.equal(start.models[0].path,undefined);
  assert.deepEqual(moved.models[0].path,[[8,22],[8.5,22.5],[9,22]]);
  assert.equal(at(move+1).models[0].path,undefined);
  assert.equal(at(move+2).healthRemaining,3);
  assert.equal(at(move+2).models[0].hp,aos ? 2 : 1);
  assert.equal(at(move+2).allocatedDamage,aos ? 1 : undefined);
  const casualty = at(move+3), loss = at(move+4);
  assert.equal(casualty.models[0].hp,0);
  assert.equal(casualty.modelsLost,1);
  assert.deepEqual(lesson(casualty,"o1").rows.map(r => r.id),["m2"]);
  assert.equal(loss.modelsRemaining,0);
  assert.equal(loss.healthRemaining,0);
  assert.deepEqual(lesson(loss,"o1").rows,[]);
  assert.deepEqual(at(move-1),start);
  moved.models[0].path[0][1] = 0;
  moved.models[0].base.widthMm = 9;
  moved.models[0].pos[0] = 0;
  moved.objectives[0].pos[0] = 0;
  assert.deepEqual(g,original);
});

test("the group centre can sit on a marker with every model out of range", () => {
  const g = fixture(), s = inspect(g,0,"u"), a = lesson(s,"o1");
  assert.equal(a.radius,3);
  assert.equal(a.markerRadius,20/25.4);
  assert.deepEqual(a.rows.map(r => r.inRange),[false,false]);
  assert.ok(Math.abs(a.rows[0].gap-(4.5-36/25.4)) < 1e-12);
  assert.ok(Math.abs(a.rows[1].gap-(5.5-40/25.4)) < 1e-12);
  assert.equal(lesson(s,"o2").rows[0].gap,0);
  assert.equal(lesson(s,"missing"),null);
  assert.equal("owner" in a,false);
  assert.equal("legal" in a,false);
});

test("round edges use the inclusive VTT tolerance before display rounding", () => {
  const g = fixture();
  for (const [gap,inRange] of [[2.999,true],[3,true],[3.0000005,true],[3.000002,false],[3.01,false]]) {
    const d = gap + 36/25.4;
    g.spatial.objectives[0].pos = [8+d*0.6,22+d*0.8];
    const row = lesson(inspect(g,0,"u"),"o1").rows[0];
    assert.ok(Math.abs(row.gap-gap)<1e-12);
    assert.equal(row.inRange,inRange);
  }
  g.spatial.objectives[0].pos = [8+3.000001+36/25.4,22];
  const tie = lesson(inspect(g,0,"u"),"o1").rows[0];
  assert.equal(tie.inRange,null);
  assert.match(tie.reason,/rounding/);
});

test("AoS ovals stay unresolved, and practice checks stay system-specific", () => {
  const a = lesson(inspect(fixture("aos"),1,"u"),"o1");
  assert.equal(a.rows[0].inRange,false);
  assert.equal(a.rows[1].inRange,null);
  assert.equal(a.rows[1].gap,null);
  assert.match(a.rows[1].reason,/round base/);
  assert.match(a.checks.join(" "),/battleplan/);
  assert.doesNotMatch(a.checks.join(" "),/\bOC\b/);
  assert.match(lesson(inspect(fixture(),0,"u"),"o1").checks.join(" "),/\bOC\b/);
});

test("corrections and future facts cannot move source models or their markers", () => {
  const g = fixture(), before = inspect(g,0,"u");
  g.spatial.observations.push(...["position","objective-position"].map((kind,i) =>
    ({kind,subjectId:i ? "o1" : "u",value:[1,1],occurredAtEventId:"start",availableAtEventId:"start",provenance:"user-observation"})));
  Object.defineProperty(g.events,0,{get(){ throw new Error("Read unrevealed frame"); }});
  for (const o of g.spatial.observations) if (o.availableAtEventId !== "start")
    Object.defineProperty(o,"value",{get(){ throw new Error("Read unrevealed value"); }});
  assert.deepEqual(inspect(g,0,"u"),before);
});

test("missing and damaged sources cannot substitute a formation or a lesson", () => {
  assert.equal(inspect({game:"40k",spatial:{}},0,"u"),null);
  for (const i of [-1,0.5,6,"0"]) assert.ok(inspect(fixture(),i,"u").reason);
  const start = inspect(fixture(),0,"u");
  assert.equal(lesson({...start,domainVersion:"future"},"o1"),null);
  assert.equal(lesson({...start,models:[null]},"o1"),null);
  assert.equal(lesson({...start,objectives:{}},"o1"),null);
  const first = g => g.vtt.initial.modelChanges[1].models;
  const health = g => g.spatial.observations.find(o => o.subjectId === "u" && o.kind === "health");
  for (const damage of [
    g => g.game = "aos", g => g.vtt.version++, g => g.vtt.rulesVersion = "other", g => g.vtt.domainVersion = "other",
    g => g.source_hash = "vtt-e1234567", g => g.spatial.width = 44, g => g.spatial.objectives[0].pos = [61,20],
    g => g.vtt.initial.kind = "tactical", g => g.events[0].sourceFrame = "f2", g => g.events[0].eventId = "f2",
    g => first(g)[0].base.widthMm = 33, g => delete first(g)[0].base, g => first(g)[1].id = "m1",
    g => first(g)[0].hp = -1, g => first(g)[0].pos = [0,22], g => first(g)[0].maxHp = 3,
    g => g.events[0].modelChanges[0].models[0].path[0] = [9,22],
    g => g.events[0].modelChanges.push(g.events[0].modelChanges[0]),
    g => health(g).value.healthRemaining = 3, g => health(g).value.allocatedDamage = 0,
    g => health(g).sourceHash = "vtt-12345678", g => health(g).availableAtEventId = "f5",
    g => g.spatial.observations.push(health(g))
  ]) {
    const g = fixture();
    damage(g);
    const failed = inspect(g,4,"u");
    assert.ok(failed.reason,String(damage));
    assert.deepEqual(failed.models,[]);
    assert.equal(lesson(failed,"o1"),null);
  }
});
