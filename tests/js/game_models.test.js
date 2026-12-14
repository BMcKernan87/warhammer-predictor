/* Synthetic converted records. Import validation is tested separately in
 * game_interchange.test.js. These expectations use inches, never SVG pixels. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {inspect,lesson,routes,compareRoutes,roundInches,formation} = require("../../web/game_models.js");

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
  move.phase = "movement";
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

// Synthetic centres in inches. Use 1″ round bases except where specified.
function squad(game, points) {
  const {version,rulesVersion,domainVersion} = fixture(game).vtt;
  const models = points.map(([x,y=20,mm=25.4],i) => ({id:"m"+(i+1),pos:[x,y],hp:2,maxHp:2,
    base:{shape:"round",widthMm:mm,heightMm:mm}}));
  return {game,version,rulesVersion,domainVersion,step:0,models};
}

for (const [game,near] of [["40k",2],["aos",0.5]]) {
  test(game+" · losing a link can isolate two models, losing an end can preserve the unit", () => {
    const s = squad(game,[[8],[9],[9.75+near]]), original = structuredClone(s);
    const before = formation(s);
    assert.equal(before.near,near);
    assert.equal(before.required,1);
    assert.equal(before.coherent,true);
    assert.deepEqual(before.groups,[["m1","m2","m3"]]);
    assert.deepEqual(before.rows,[
      {id:"m1",neighbors:["m2"],contacts:["m2"]},
      {id:"m2",neighbors:["m1","m3"],contacts:["m1"]},
      {id:"m3",neighbors:["m2"],contacts:[]}
    ]);
    assert.deepEqual(before.pairs,[
      {a:"m1",b:"m2",gap:0,touching:true,linked:true},
      {a:"m1",b:"m3",gap:near+0.75,touching:false,linked:false},
      {a:"m2",b:"m3",gap:near-0.25,touching:false,linked:true}
    ]);
    const split = formation(s,"m2");
    assert.equal(split.coherent,false);
    assert.deepEqual(split.groups,[["m1"],["m3"]]);
    assert.deepEqual(split.pairs,[before.pairs[1]]);
    assert.deepEqual(split.rows.map(row => row.neighbors),[[],[]]);
    assert.equal(formation(s,"m1").coherent,true);
    assert.deepEqual(formation(s),before);
    assert.deepEqual(s,original);
  });

  test(game+" · mixed bases use edge gaps, distinguish contact and compare before rounding", () => {
    const at = gap => formation(squad(game,[[8,8,32],[8+0.6*(gap+72/50.8),8+0.8*(gap+72/50.8),40]]));
    for (const [gap,linked] of [[0,true],[1e-8,true],[near,true],[near+0.5e-6,true],[near+2e-6,false]]) {
      const check = at(gap), [pair] = check.pairs;
      assert.ok(Math.abs(pair.gap-gap)<1e-12);
      assert.equal(pair.touching,gap===0);
      assert.equal(pair.linked,linked);
      assert.equal(check.coherent,linked);
    }
    assert.equal(at(-1e-10).pairs[0].touching,true);
    assert.match(at(-1e-7).reason,/overlap/);
    assert.match(at(near+1e-6).reason,/rounding/);
  });

  test(game+" · intact pairs in separate clusters fail even with all neighbour counts met", () => {
    const check = formation(squad(game,[[8],[14],[9],[15]]));
    assert.ok(check.rows.every(row => row.neighbors.length === 1));
    assert.deepEqual(check.groups,[["m1","m3"],["m2","m4"]]);
    assert.equal(check.overSpan,false);
    assert.equal(check.coherent,false);
    const connected = formation(squad(game,[[8],[11],[9],[10]]));
    assert.deepEqual(connected.groups,[["m1","m2","m3","m4"]]);
    assert.equal(connected.coherent,true);
  });
}

test("40k · the widest pair can break the span even in one linked formation", () => {
  const at = last => formation(squad("40k",[[8],[10.5],[13],[15.5],[last]]));
  const wide = at(18.25);
  assert.deepEqual(wide.widest,{a:"m1",b:"m5",gap:9.25});
  assert.equal(wide.groups.length,1);
  assert.ok(wide.rows.every(row => row.neighbors.length >= 1));
  assert.equal(wide.overSpan,true);
  assert.equal(wide.coherent,false);
  assert.equal(at(18+1e-8).overSpan,true);
  assert.equal(at(18-1e-8).coherent,true);
  assert.match(at(18).reason,/rounding/);
});

test("aos · seven survivors need two neighbours, six need one, and no 40K span applies", () => {
  const s = squad("aos",Array.from({length:7},(_,i) => [8+i]));
  const seven = formation(s);
  assert.equal(seven.groups.length,1);
  assert.equal(seven.required,2);
  assert.deepEqual(seven.rows.map(m => m.neighbors.length),[1,2,2,2,2,2,1]);
  assert.equal(seven.coherent,false);
  const six = formation(s,"m1");
  assert.equal(six.required,1);
  assert.equal(six.coherent,true);
  s.models[0].hp = 0;
  assert.deepEqual(formation(s),six);
  assert.equal(formation(s,"m1"),null);
  const blocks = squad("aos",Array.from({length:20},(_,i) => [8+Math.floor(i/2)*1.25,8+(i%2)]));
  const full = formation(blocks);
  assert.equal(full.pairs.length,190);
  assert.equal(full.required,2);
  assert.ok(full.widest.gap > 9);
  assert.equal(full.overSpan,false);
  assert.equal(full.coherent,true);
});

test("recorded casualties leave a singleton or no check, and rewind restores the original links", () => {
  const g = fixture(), at = i => formation(inspect(g,i,"u"));
  const initial = at(0);
  assert.equal(initial.rows.length,2);
  assert.equal(at(3).rows.length,2);
  assert.deepEqual(at(4),{near:2,required:0,coherent:true,groups:[["m2"]],
    rows:[{id:"m2",neighbors:[],contacts:[]}],pairs:[],widest:null,overSpan:false});
  assert.deepEqual(formation(inspect(g,0,"u"),"m1"),at(4));
  assert.equal(formation(inspect(g,4,"u"),"m2"),null);
  assert.equal(at(5),null);
  Object.defineProperty(g.events,0,{get(){ throw new Error("Read future casualty"); }});
  assert.deepEqual(at(0),initial);
});

test("unsupported geometry is unresolved even if a hypothetical casualty could conceal the problem", () => {
  const oval = inspect(fixture("aos"),1,"u");
  const overlap = squad("40k",[[8],[8.99],[10]]);
  for (const omit of [null,"m2"]) {
    assert.match(formation(oval,omit).reason,/round base/);
    assert.match(formation(overlap,omit).reason,/overlap/);
  }
  const dead = squad("aos",[[6],[8],[9]]);
  Object.assign(dead.models[0],{hp:0,base:{shape:"oval",widthMm:44,heightMm:32}});
  assert.equal(formation(dead).coherent,true);
});

test("corrupt identities, footprints and unsupported practice revisions cannot give a grade", () => {
  const s = squad("40k",[[8],[9]]);
  assert.equal(formation(null),null);
  assert.equal(formation(s,"missing"),null);
  assert.equal(formation(s,["m1","m2"]),null);
  assert.equal(formation(squad("40k",[[1],[2],[3],[4],[5],[6]])),null);
  assert.equal(formation(squad("aos",Array.from({length:21},(_,i) => [1+i]))),null);
  for (const damage of [
    x => x.version++, x => x.game = "aos", x => x.rulesVersion = "future", x => x.domainVersion = "future",
    x => x.reason = "Unresolved", x => x.step = -1, x => x.step = 817, x => x.step = 0.5,
    x => x.modelsRemaining = 3, x => x.modelsLost = 1,
    x => delete x.models[1], x => x.models[0].id = "m2", x => x.models[0].id = "",
    x => x.models[1].hp = -1, x => x.models[1].hp = 3, x => delete x.models[1].maxHp,
    x => delete x.models[1].pos, x => x.models[1].pos[1] = NaN, x => x.models[1].pos[0] = 59.75,
    x => x.models[1].pos[1] = 0, x => x.models[1].base.heightMm = 45, x => delete x.models[1].base,
    x => x.models[1].base.widthMm = 0
  ]) {
    const x = structuredClone(s);
    damage(x);
    assert.equal(formation(x),null,String(damage));
  }
});

// One model takes two legs of a 3-4-5 triangle. Its neighbour moves
// farther from its start but follows the shorter route.
function pair(game) {
  const g = fixture(game), step = game === "aos" ? 3 : 1;
  const f = g.events[step-1], models = f.modelChanges[0].models;
  Object.assign(models[0],{pos:[11,26],path:[[8,22],[11,22],[11,26]]});
  Object.assign(models[1],{pos:[24,22],path:[[18,22],[24,22]]});
  models.reverse();
  const pos = g.spatial.observations.find(o => o.kind === "position" && o.sourceRef.endsWith("/"+f.sourceFrame));
  pos.value = [17.5,24];
  g.events.length = step;
  return {g,step,f,models};
}

for (const game of ["40k","aos"]) test(game + " · route length compares supplied model paths, including bends and oval centres", () => {
  const {g,step,f} = pair(game);
  const source = structuredClone(g), snapshot = inspect(g,step,"u");
  assert.deepEqual(routes(inspect(g,step-1,"u")),[]);
  assert.deepEqual(routes(inspect(g,step,"v")),[]);
  assert.deepEqual(routes(snapshot).map(r => r.id),["m1","m2"]);
  const result = compareRoutes(snapshot,"m1","m2");
  assert.deepEqual(result.first,{id:"m1",path:[[8,22],[11,22],[11,26]],length:7,direct:5,extra:2,segments:[3,4]});
  assert.deepEqual(result.second,{id:"m2",path:[[18,22],[24,22]],length:6,direct:6,extra:0,segments:[6]});
  assert.equal(result.winner,"first");
  assert.equal(result.difference,1);
  assert.equal(compareRoutes(snapshot,"m2","m1").winner,"second");
  assert.equal(compareRoutes(snapshot,"m1","m1"),null);
  assert.equal(compareRoutes(snapshot,"m1","missing"),null);
  result.first.path[0][0] = 0;
  result.second.segments[0] = 100;
  assert.deepEqual(routes(snapshot)[0].path[0],[8,22]);
  assert.equal(routes(snapshot)[1].length,6);
  assert.deepEqual(g,source);

  // Raw group geometry and a new group correction cannot fill in a missing model route.
  f.spatial.path = [[13,22],[17.5,24]];
  delete f.modelChanges[0].models[0].path;
  g.spatial.observations.push({kind:"position",subjectId:"u",value:[50,40],occurredAtEventId:f.eventId,
    availableAtEventId:f.eventId,provenance:"user-observation"});
  const partial = inspect(g,step,"u");
  assert.deepEqual(routes(partial).map(r => r.id),["m1"]);
  assert.equal(compareRoutes(partial,"m1","m2"),null);
});

test("display precision compares totals after summing unrounded segments", () => {
  const s = inspect(pair("40k").g,1,"u"), [a,b] = s.models;
  a.path = [[10,26],[10.004,26],[10.008,26],[11,26]];
  b.path = [[22.996,22],[24,22]];
  assert.equal(routes(s)[0].length,1);
  const tie = compareRoutes(s,"m1","m2");
  assert.equal(tie.winner,"tie");
  assert.equal(tie.difference,0);
  b.path[0][0] = 22.995;
  assert.equal(roundInches(1.005),1.01);
  assert.equal(roundInches(1.0049999),1);
  assert.equal(compareRoutes(s,"m1","m2").difference,0.01);
  // The displayed difference comes from the two displayed totals.
  a.path = [[9.996,26],[11,26]];
  b.path = [[22.994,22],[24,22]];
  assert.equal(compareRoutes(s,"m1","m2").difference,0.01);
  b.path = [[24,22],[24,23],[24,22]];
  const loop = compareRoutes(s,"m1","m2");
  assert.equal(loop.second.direct,0);
  assert.equal(loop.second.extra,2);
  assert.equal(loop.winner,"second");
});

test("routes are scoped to one revealed action, supported commands and models alive at both ends", () => {
  for (const game of ["40k","aos"]) {
    const g = fixture(game), step = game === "40k" ? 1 : 3;
    const f = g.events[step-1];
    const at = () => routes(inspect(g,step,"u"));
    g.events[step].modelChanges = [];
    assert.equal(at().length,1);
    assert.deepEqual(routes(inspect(g,step+1,"u")),[]);
    for (const kind of ["phase-end","score",game === "40k" ? "aos-retreat" : "40k-melee-move"]) {
      f.kind = kind;
      assert.deepEqual(at(),[]);
    }
    const specific = game === "40k" ? [["40k-melee-move","fight"]] :
      [["aos-redeploy","movement"],["aos-run-move","movement"],["aos-retreat","movement"],
        ["aos-at-the-double","movement"],["aos-counter-charge","charge"],["aos-power-through","end"]];
    for (const [kind,phase] of [["charge-end","charge"],...specific]) {
      f.kind = kind;
      f.phase = phase === "movement" ? "charge" : "movement";
      assert.deepEqual(at(),[]);
      f.phase = phase;
      assert.equal(at().length,1);
    }
    f.kind = "tactical";
    delete f.phase;
    assert.deepEqual(at(),[]);
    f.phase = "shooting";
    assert.deepEqual(at(),[]);
    f.phase = "movement";
    Object.defineProperty(g.events,step,{get(){ throw new Error("Read future movement"); }});
    assert.equal(at().length,1);
  }
  for (const returning of [false,true]) {
    const {g,step,f} = pair("40k"), before = g.vtt.initial;
    const observations = g.spatial.observations;
    const original = observations.find(o => o.kind === "health" && o.subjectId === "u");
    const changed = {...structuredClone(original),id:"f1:health:u",occurredAtEventId:"f1",availableAtEventId:"f1",sourceRef:g.source_hash+"/f1"};
    observations.push(changed);
    const casualty = returning ? before : f;
    casualty.modelChanges.find(c => c.unitId === "u").models.find(m => m.id === "m1").hp = 0;
    (returning ? original : changed).value = {modelsLost:1,modelsRemaining:1,healthRemaining:2};
    observations.find(o => o.subjectId === "u" && o.kind === "position" &&
      o.availableAtEventId === casualty.eventId).value = returning ? [18,22] : [24,22];
    const current = inspect(g,step,"u");
    assert.equal(current.models[0].hp,returning ? 2 : 0);
    assert.equal(current.models[0].path,undefined);
    assert.deepEqual(routes(current).map(row => row.id),["m2"]);
    assert.equal(compareRoutes(current,"m1","m2"),null);
  }
});

test("route measurements reject damaged paths, duplicate identities and unsupported versions", () => {
  const snapshot = inspect(pair("40k").g,1,"u");
  assert.deepEqual(routes(null),[]);
  for (const damage of [
    s => s.step = 0, s => s.step = 817, s => s.reason = "Unresolved", s => s.game = "aos",
    s => s.version++, s => s.domainVersion = "future", s => s.rulesVersion = "future",
    s => s.models[0] = null, s => s.models[0].id = "m2", s => s.models[0].pos[1]++,
    s => s.models[0].hp++, s => s.models[0].hp = -1, s => delete s.models[0].maxHp,
    s => s.models[0].path = null,
    s => s.models[0].path[1] = [0,45], s => s.models[0].path[1] = [Infinity,10],
    s => s.models[0].path[1] = ["0",22], s => delete s.models[0].path[1],
    s => s.models[0].path = [[11,26]], s => s.models[0].path = Array(52).fill([11,26])
  ]) {
    const s = structuredClone(snapshot);
    damage(s);
    assert.deepEqual(routes(s),[],String(damage));
    assert.equal(compareRoutes(s,"m1","m2"),null);
  }
  const max = structuredClone(snapshot);
  max.models[0].path = Array.from({length:51},(_,i) => [1+i/5,26]);
  assert.equal(routes(max)[0].segments.length,50);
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

const screen = require("../../web/game_screen.js");
function opponents(game,ours,theirs) {
  const own = {...squad(game,ours),side:"A",unitId:"a"};
  const foe = {...squad(game,theirs),side:"B",unitId:"b"};
  foe.models.forEach(m => { m.id = "e"+m.id; });
  return {own,foes:[foe]};
}

for (const [game,range] of [["40k",2],["aos",3]]) {
  test(game+" · the middle of a line can cross a screen with both ends outside", () => {
    const scene = opponents(game,[[8]],[[14,20+range+.8]]);
    const before = structuredClone(scene);
    const board = screen.pair(scene,"b");
    const trial = screen.measure(board,"m1",[20,20]);
    assert.equal(board.range,range);
    assert.equal(trial.engaged,false);
    assert.equal(trial.startsInside,false);
    assert.equal(trial.endsInside,false);
    assert.equal(trial.screened,true);
    assert.deepEqual(trial.path.point,[14,20]);
    assert.ok(Math.abs(trial.path.gap-(range-.2)) < 1e-9);
    assert.equal(screen.measure(board,"m1",[8,32]).screened,false);
    assert.equal(screen.measure(board,"m1",[14,20]).endsInside,true);
    assert.deepEqual(scene,before);
  });

  test(game+" · an engaged unit may have a clear individual line and a different closest enemy", () => {
    const scene = opponents(game,[[10],[15,20,50.8]],[[10,26],[15,22.5]]);
    const board = screen.pair(scene,"b");
    const trial = screen.measure(board,"m1",[10,21]);
    assert.equal(trial.engaged,true);
    assert.equal(trial.screened,false);
    assert.equal(trial.start.mover.id,"m2");
    assert.equal(trial.start.enemy.id,"em2");
    assert.equal(trial.path.enemy.id,"em1");
    assert.equal(trial.start.gap,1);
    assert.equal(trial.path.gap,4);
    const leaving = screen.measure(board,"m2",[15,9]);
    assert.ok(leaving.startsInside && leaving.screened && !leaving.endsInside);
    assert.deepEqual(leaving.path.point,[15,20]);
    scene.foes[0].models[1].hp = 0;
    assert.equal(screen.measure(screen.pair(scene,"b"),"m1",[10,21]).engaged,false);
    scene.own.models[0].hp = 0;
    assert.equal(screen.pair(scene,"b").friends[0].n,2);
    assert.equal(screen.measure(screen.pair(scene,"b"),"m1",[10,21]),null);
  });

  test(game+" · disputed thresholds and off-board endpoints stay ungraded", () => {
    function at(delta) {
      const board = screen.pair(opponents(game,[[8]],[[14,21+range+delta]]),"b");
      return screen.measure(board,"m1",[20,20]);
    }
    for (const delta of [-.00005,-.00001,0,.000001]) assert.match(at(delta).reason,/boundary/);
    assert.equal(at(-.000051).screened,true);
    assert.equal(at(.000002).screened,false);
    const board = screen.pair(opponents(game,[[8]],[[14]]),"b");
    assert.match(screen.measure(board,"m1",[.499,10]).reason,/off the board/);
    assert.equal(screen.measure(board,"m1",[.5,10]).screened,false);
    assert.equal(screen.measure(board,"m1",[8,20]).screened,false);
    for (const invalid of [null,[NaN,0],[Infinity,9],[10],["10",2]])
      assert.equal(screen.measure(board,"m1",invalid),null);
  });
}

test("the same two positions have different practice outcomes in 40K and AoS", () => {
  for (const game of ["40k","aos"]) {
    const board = screen.pair(opponents(game,[[8]],[[11.5]]),"b");
    assert.equal(screen.measure(board,"m1",[5,20]).engaged,game === "aos");
  }
});

test("no cross-unit grade for mixed versions, same-side models, incomplete discs, overlap or ovals", () => {
  for (const damage of [
    foe => foe.side = "A", foe => foe.step++, foe => foe.game = "aos",
    foe => foe.rulesVersion = "wrong", foe => foe.models[0].id = "m1",
    foe => foe.models[0].hp = 0, foe => foe.models[0].pos = null,
    foe => foe.models[0].pos = [8,20], foe => foe.models[0].base.shape = "oval",
    foe => delete foe.models[0].base
  ]) {
    const scene = opponents("40k",[[8]],[[14]]);
    damage(scene.foes[0]);
    assert.equal(screen.measure(screen.pair(scene,"b"),"m1",[14,20]),null,String(damage));
  }
});

test("an opponent is available only after deployment, disappears on loss and returns on rewind", () => {
  const g = fixture("aos");
  assert.match(screen.read(g,0,"v").reason,/No opposing/);
  const seen = screen.read(g,1,"v");
  assert.deepEqual(seen.foes.map(u=>u.unitId),["u"]);
  assert.match(screen.pair(seen,"u").reason,/round bases/);
  const sim = fixture("40k");
  assert.ok(screen.read(sim,sim.events.length,"v").reason);
  Object.defineProperty(sim.events,1,{get(){throw Error("Read future screen");}});
  assert.equal(screen.read(sim,1,"v").foes[0].models[0].pos[0],9);
  sim.vtt.domainVersion = "unknown";
  assert.ok(screen.read(sim,1,"v").reason);
});
