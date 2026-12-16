"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {compare,respond,threats} = require("../../web/game_move.js");
const charge = require("../../web/game_reply.js");

function scene(game="40k",ours=[[10,20]],theirs=[[20,20]],marker=[16,20],mm=25.4) {
  const aos = game === "aos";
  function unit(side,points) {
    return {game,version:1,step:4,unitId:side,side,
      rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
      domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",
      objectives:[{id:"o1",pos:[...marker]}],
      models:points.map(([x,y],i) => ({id:side+i,pos:[x,y],hp:1,maxHp:1,
        base:{shape:"round",widthMm:mm,heightMm:mm}}))};
  }
  return {own:unit("A",ours),foes:[unit("B",theirs)],allies:[]};
}
function extra(unit,id,x,y) {
  return {...unit,unitId:id,models:[{...unit.models[0],id:id+"0",pos:[x,y]}]};
}

const trial = {objectiveId:"o1",foeId:"B",budget:6,dir:2,length:4,bend:0};
const summary = r => [r.hold.count,r.move.count,r.hold.ways,r.move.ways];

// Small reproductions of the four synthetic starting positions. Only
// surviving bases, a marker and each selected opponent are needed here.
for (const [game,army,ours,theirs,marker,dir,length,expected] of [
  ["40k","Necrons",[[32.39,15.31],[31.36,13.23],[33.67,13.03]],
    [[30,29.3],[28.62,27.12],[30.68,26.82]],[36,22],4,6,[0,2,3,30]],
  ["40k","Orks",[[21.88,23.49],[21.2,24.67]],
    [[11.61,19.89],[10.93,18.71],[12.29,18.71]],[12,22],6,6,[0,2,6,30]],
  ["aos","Orruk Warclans",[[26.93,14.56],[26.25,13.21],[27.61,13.08]],
    [[28.23,23.23],[27.55,21.8],[28.91,21.95]],[30,10],0,5,[1,3,26,3]],
  ["aos","Soulblight Gravelords",[[20.12,24.68],[21.48,24.68],[20.8,25.85]],
    [[23.88,18.32],[23.2,17.15],[24.56,17.15]],[16,32],5,6,[0,3,26,3]]
]) test(army+" · compare marker coverage and exposure at one chosen endpoint", () => {
  const s = scene(game,ours,theirs,marker,32);
  const result = compare(s,[],{...trial,dir,length});
  assert.deepEqual(summary(result),expected);
  assert.equal(result.move.blocked,false);
  assert.ok(Math.abs(result.move.remaining - (6-length)) < 1e-12);
});

for (const game of ["40k","aos"]) {
  test(game+" · direct and bent paths use the same endpoint and unrounded centre distances", () => {
    const s = scene(game);
    const direct = compare(s,[],trial);
    const bent = compare(s,[],{...trial,bend:2});
    assert.deepEqual(summary(direct),summary(bent));
    assert.deepEqual(direct.move.snapshot,bent.move.snapshot);
    assert.equal(direct.move.distance,4);
    assert.equal(bent.move.distance,Math.hypot(4,4));
    const short = compare(s,[],{...trial,bend:2,budget:5});
    assert.ok(short.move.blocked && short.move.remaining < 0);
    assert.match(short.move.reason,/allowance/);
    assert.equal(short.move.snapshot,null);
    assert.equal(short.move.count,null);
    assert.equal(short.move.ways,null);
    assert.deepEqual(short.hold,{...direct.hold,remaining:5});
    const hold = compare(s,[],{...trial,budget:0,length:0});
    assert.deepEqual(hold.hold,hold.move);
    assert.equal(compare(s,[],{...trial,budget:0}).move.blocked,true);
  });

  test(game+" · preserve health, casualty badges and the original replay through translation and reply", () => {
    const s = scene(game);
    s.own.models.unshift({...s.own.models[0],id:"casualty",pos:[12,19],hp:0});
    s.own.models[1].path = [[11,20],[10,20]];
    if (game === "aos") s.own.allocatedDamage = 1;
    const before = structuredClone(s);
    const result = respond(s,[],trial,{dir:0,length:1,budget:1});
    const row = result.move.stationary;
    assert.equal(row.mover,2);
    assert.equal(row.snapshot.allocatedDamage,s.own.allocatedDamage);
    assert.deepEqual(row.snapshot.models.map(m => m.pos),[[12,19],[14,20]]);
    assert.equal(row.snapshot.models[1].path,undefined);
    row.snapshot.objectives[0].pos[0]++;
    row.snapshot.models[1].pos[1]++;
    row.snapshot.models[1].base.widthMm++;
    assert.deepEqual(s,before);
  });

  test(game+" · stationary enemy agrees with the pair comparison, a reply rechecks the changed board", () => {
    const s = scene(game);
    const baseline = charge.compare(s,"B",2,4);
    const still = respond(s,[],trial,{dir:6,length:0,budget:0});
    for (const key of ["hold","move"]) {
      for (const row of [still[key].stationary,still[key].response]) {
        assert.equal(row.ways,baseline[key].ways);
        assert.equal(row.gap,baseline[key].gap);
        assert.equal(row.need,baseline[key].need);
      }
    }
    const result = respond(s,[],trial,{dir:6,length:5,budget:5});
    assert.equal(result.hold.response.blocked,false);
    assert.ok(result.hold.response.ways > result.hold.stationary.ways);
    assert.equal(result.hold.response.count,1);
    assert.equal(result.move.response.blocked,true);
    assert.match(result.move.response.reason,/enemy range/);
    assert.equal(result.move.response.snapshot,null);
    assert.equal(result.move.response.ways,null);
    const over = respond(s,[],trial,{dir:6,length:2,budget:1});
    assert.match(over.hold.response.reason,/allowance/);
    assert.equal(over.move.response.blocked,true);
    const blocked = respond(s,[],{...trial,budget:1},{dir:6,length:1,budget:2});
    assert.equal(blocked.move.response.snapshot,null);
    assert.match(blocked.move.response.reason,/player route/);
    assert.equal(blocked.hold.response.blocked,false);
  });

  test(game+" · other formations on both sides and all blocking terrain still count", () => {
    const s = scene(game);
    const wall = {x:11.8,y:19.8,w:.4,h:.4,name:"Block"};
    assert.match(compare(s,[wall],trial).move.reason,/terrain T1/);
    assert.equal(compare(s,[wall],{...trial,bend:2}).move.blocked,false);
    s.foes.push(extra(s.foes[0],"C",15,21));
    assert.match(compare(s,[],trial).move.reason,/enemy range/);
    s.foes.pop();
    s.allies.push(extra(s.own,"D",14,20));
    assert.match(compare(s,[],trial).move.reason,/friendly/);
    s.allies[0].models[0].pos = [12,20];
    assert.equal(compare(s,[],trial).move.blocked,game === "aos");
    s.allies.length = 0;
    s.foes.push(extra(s.foes[0],"E",20,23));
    const response = {dir:4,length:3,budget:3};
    assert.match(respond(s,[],trial,response).move.response.reason,/friendly/);
    s.foes.pop();
    s.allies.push(extra(s.own,"F",20,25));
    assert.match(respond(s,[],trial,response).move.response.reason,/enemy range/);
    s.allies.length = 0;
    assert.match(respond(s,[{...wall,x:19.8,y:21}],trial,response).move.response.reason,/terrain/);
  });

  test(game+" · withhold unresolved exposures without turning them into zero or losing marker counts", () => {
    const s = scene(game);
    s.foes[0].models.push({...s.foes[0].models[0],pos:[26,20],id:"B2"});
    const result = compare(s,[],trial);
    assert.deepEqual(summary(result),[0,1,null,null]);
    assert.match(result.move.exposureReason,/coherency/);
    const engaged = scene(game,[[10,20]],[[12,20]],[10,20]);
    const check = compare(engaged,[],{...trial,dir:6});
    assert.equal(check.hold.count,1);
    assert.equal(check.hold.ways,null);
    assert.equal(check.move.blocked,true);
    const at = scene(game,[[10,20]],[[game === "aos" ? 18 : 17,20]]);
    assert.equal(compare(at,[],trial).move.unresolved,true);
  });
}

test("no arbitrary bend, extra midpoint or unused direct line can invalidate a selected path", () => {
  const edge = scene("40k",[[10,.5]],[[30,20]]);
  assert.equal(compare(edge,[],trial).move.blocked,false);
  assert.match(compare(edge,[],{...trial,bend:-1}).move.reason,/off the board/);
  const tangent = scene("40k",[[10,20]],[[12,17]]);
  assert.equal(compare(tangent,[],trial).move.unresolved,true);
  assert.equal(compare(tangent,[],{...trial,bend:2}).move.blocked,false);
  const middle = scene("40k");
  middle.allies.push(extra(middle.own,"C",12,20));
  assert.equal(compare(middle,[],trial).move.blocked,false);
});

test("recompute both closest badges on the second move, including a different nearest player model", () => {
  const s = scene("40k",[[10,20],[10,22]],[[20,18],[20,20]]);
  const {move} = respond(s,[],trial,{dir:4,length:4,budget:4});
  assert.deepEqual([move.stationary.mover,move.stationary.enemy],[1,2]);
  assert.deepEqual([move.response.mover,move.response.enemy],[2,1]);
  assert.equal(move.response.gap,move.stationary.gap);
  assert.equal(move.response.ways,move.stationary.ways);
});

test("absent enemies and marker uncertainty are independent, hidden IDs cannot be requested", () => {
  const s = scene();
  const at = scene("40k",[[10,20]],[[20,20]],[14 + .5+20/25.4+3+1e-6,20]);
  assert.equal(compare(at,[],trial).move.count,null);
  assert.ok(compare(at,[],trial).move.ways > 0);
  assert.ok(compare(s,[],{...trial,objectiveId:"future"}).reason);
  assert.ok(compare(s,[],{...trial,foeId:"future"}).reason);
  const ownOnly = {...s,foes:[],reason:"No opposing formation."};
  assert.deepEqual(summary(compare(ownOnly,[],{...trial,foeId:""})),[0,1,null,null]);
  assert.equal(compare(s,[],{...trial,objectiveId:""}).move.count,null);
  assert.ok(respond(ownOnly,[],{...trial,foeId:""},{dir:6,length:1,budget:2}).reason);
});

test("reject malformed inputs, stale snapshots, unsupported bases and missing reply allowance", () => {
  assert.ok(respond(undefined).reason);
  for (const edit of [{budget:-1},{budget:24.5},{budget:1.1},{budget:null},{budget:"3"},
    {length:-1},{length:13},{length:2.5},{dir:null},{dir:8},{bend:13},{bend:1,length:0}])
    assert.ok(compare(scene(),[],{...trial,...edit}).reason);
  for (const bad of [{dir:2,length:3},{dir:2,length:3,budget:-1},{dir:2,length:3,bend:1,budget:4}])
    assert.ok(respond(scene(),[],trial,bad).reason);
  for (const change of [u=>u.step--,u=>u.game="aos",u=>u.models[0].base.shape="oval",u=>u.unitId="A"]) {
    const s = scene();
    change(s.foes[0]);
    assert.ok(compare(s,[],trial).reason);
  }
  assert.ok(compare(scene(),null,trial).reason);
});

test("versioned budgets respect precision and spent zero, terrain classification is explicit", () => {
  const s = scene();
  const wall = {x:11.8,y:19.8,w:.4,h:.4,name:"Ruin",kind:"decorative"};
  assert.match(compare(s,[wall],trial).move.reason,/terrain T1/);
  for (const u of [s.own,...s.foes]) Object.assign(u,{version:2,movementVersion:1,
    movement:{allowance:u.side==="A" ? 4.125 : null}});
  assert.equal(compare(s,[wall],{...trial,budget:4.125}).move.remaining,.125);
  assert.ok(compare(s,[wall],{...trial,budget:4.13}).reason);
  const walls = [wall,{...wall,kind:"impassable"}];
  assert.match(compare(s,walls,trial).move.reason,/terrain T2/);
  assert.ok(respond(s,[wall],trial,{dir:4,length:1,budget:4.125}).reason);
  s.own.movement.allowance = 0;
  assert.equal(compare(s,[wall],{...trial,budget:0}).move.blocked,true);
  s.own.movement.allowance = 32;
  assert.equal(compare(s,[wall],{...trial,budget:32}).move.remaining,28);
  assert.ok(compare(s,[wall],{...trial,budget:33}).reason);
  s.foes[0].version = 1;
  assert.ok(compare(s,[wall],trial).reason);
});

function multiple(game,response={dir:4,length:4,budget:4}) {
  const s = scene(game,[[10,20],[10,21]],[[20,20],[20,21]]);
  const b = s.foes[0];
  s.foes.unshift(extra(b,"Z",1,20));
  s.foes.push(extra(b,"C",10,31));
  const e = extra(s.own,"E",29,20);
  e.models.push({...e.models[0],id:"E1",pos:[29,21]});
  s.allies.push(e,extra(s.own,"D",20,31));
  const a = respond(s,[],trial,response), other = respond(s,[],{...trial,dir:4},response);
  const plans = [["hold",a.hold],["a",a.move],["b",other.move]]
    .map(([key,{stationary:row,response}]) => ({key,row,response}));
  return {s,plans};
}

for (const game of ["40k","aos"]) {
  test(game+" · separate rolls for each revealed opponent and each ally in the reply", () => {
    const {s,plans} = multiple(game);
    const original = structuredClone({s,plans});
    const {others,allies} = threats(s,"B",plans);
    assert.deepEqual({s,plans},original);
    assert.deepEqual(others.map(u => u.unitId),["Z","C"]);
    assert.deepEqual(others.map(u => u.rows.map(r => r.ways)),[[15,1,10],[10,6,30]]);
    assert.deepEqual(allies.map(u => u.unitId),["E","D"]);
    const [e,d] = allies;
    assert.deepEqual(e.before,{gap:8,ways:15,need:8,mover:1,enemy:1});
    for (const row of e.after) {
      assert.ok(Math.abs(row.gap-(Math.sqrt(90)-1)) < 1e-10);
      assert.deepEqual([row.mover,row.enemy,row.need,row.ways],game === "40k" ? [2,1,9,10] : [2,1,8,15]);
    }
    assert.deepEqual(d.before,{gap:9,ways:10,need:9,mover:1,enemy:2});
    assert.deepEqual(d.after.map(r => [r.gap,r.ways]),[[5,30],[5,30],[5,30]]);
    const still = multiple(game,{dir:4,length:0,budget:0});
    for (const u of threats(still.s,"B",still.plans).allies)
      assert.deepEqual(u.after,[u.before,u.before,u.before]);
    assert.deepEqual(threats(s,"B",plans.map(({key,row}) => ({key,row}))),{others,allies:[]});
  });

  test(game+" · blocked, engaged and non-coherent units withhold only affected rolls", () => {
    const {s,plans} = multiple(game,{dir:6,length:5,budget:5});
    const {allies,others} = threats(s,"B",plans);
    assert.equal(allies[0].after[0].ways,0);
    assert.match(allies[0].after[1].exposureReason,/Blocked/);
    assert.equal(others[1].rows[1].ways,6);
    s.allies[0].models[1].pos[1] += 6;
    s.foes[0].models[0].pos = [8,20];
    const changed = threats(s,"B",plans);
    assert.match(changed.others[0].rows[0].exposureReason,/outside/);
    assert.match(changed.allies[0].before.exposureReason,/coherency/);
    assert.equal(changed.allies[0].after[0].ways,undefined);
    assert.deepEqual(changed.allies[1],allies[1]);
  });
}

test("individual routes cannot mix source frames, identities, formations or unresolved steps", () => {
  const {s,plans} = multiple("40k");
  const empty = {others:[],allies:[]};
  assert.deepEqual(threats(s,"future",plans),empty);
  assert.deepEqual(threats({...s,foes:[null]},"B",plans),empty);
  assert.deepEqual(threats(s,"B",null),empty);
  for (const edit of [p => p.row.blocked = true,p => p.row.snapshot.step++,
    p => p.row.snapshot.models[0].id = "different",p => p.row.snapshot.models[0].pos[0] += .5,
    p => p.row.snapshot.models = null,p => p.row.unresolved = true]) {
    const changed = structuredClone(plans);
    edit(changed[1]);
    const {others,allies} = threats(s,"B",changed);
    assert.ok(others[0].rows[1].exposureReason);
    assert.ok(allies[0].after[1].exposureReason);
    assert.equal(others[0].rows[0].ways,15);
    assert.equal(allies[0].after[2].ways,10);
  }
  plans[2].response.snapshot.unitId = "C";
  s.allies[1].step++;
  s.foes[0].step++;
  const {others,allies} = threats(s,"B",plans);
  assert.ok(others[0].rows.every(r => r.exposureReason));
  assert.ok(allies[1].before.exposureReason);
  assert.ok(allies[0].after[2].exposureReason);
  assert.equal(allies[0].after[0].ways,10);
});
