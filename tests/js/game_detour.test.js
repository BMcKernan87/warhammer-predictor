/* Synthetic VTT snapshots, in inches. Unspecified bases are 1″ circles. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {prepare,translation,offsets,compare,alternative,recommendation} = require("../../web/game_detour.js");

function scene(game,ours,...opponents) {
  const aos = game === "aos";
  function unit(bases,unitId,side) {
    return {game,step:4,unitId,side,version:1,unitName:side === "A" ?
      (aos ? "Brutes" : "Necron Warriors") : (aos ? "Grave Guard" : "Boyz"),
      rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
      domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",
      models:bases.map(([x,y,mm=25.4],i) => ({id:unitId+"-"+i,pos:[x,y],hp:1,maxHp:1,
        base:{shape:"round",widthMm:mm,heightMm:mm}}))};
  }
  return {own:unit(ours,"a","A"),foes:opponents.map((bases,i) => unit(bases,"e"+i,"B"))};
}

test("offsets use the board's orientation, perpendicular bends and a common destination", () => {
  assert.deepEqual(offsets(0,8,3),{end:[0,-8],via:[3,-4]});
  assert.deepEqual(offsets(2,8,-3),{end:[8,0],via:[4,-3]});
  for (let i=0;i<8;i++) {
    const {end,via} = offsets(i,8,-3);
    assert.deepEqual(translation(i,8),{end});
    assert.ok(Math.abs(Math.hypot(...end)-8) < 1e-12);
    assert.ok(Math.abs(Math.hypot(...via)-5) < 1e-12);
    assert.ok(Math.abs(Math.hypot(end[0]-via[0],end[1]-via[1])-5) < 1e-12);
  }
  for (const args of [[0,8,0],[0,0,4],[0,13,4],[8,1,1],[-1,1,1],[1,1,-13],[1,NaN,1],[1,1,1.5]])
    assert.ok(offsets(...args).reason);
  for (const args of [[-1,6],[8,6],[2,.5],[2,13],[undefined,1],["1",6]])
    assert.ok(translation(...args).reason);
});

const both = ["e0","e1"], column = [[10,20],[10,21]];
for (const [game,range] of [["40k",2],["aos",3]]) {
  test(game+" · the second base hits two overlapping screens and the whole formation can bend away", () => {
    const y = 21.5+range;
    const s = scene(game,column,[[14,y]],[[18,y]]);
    const saved = structuredClone(s);
    const board = prepare(s,both);
    const {direct,detour,engaged} = compare(board,[12,0],[6,-8]);
    assert.equal(engaged,false);
    assert.equal(direct.screened,true);
    assert.deepEqual(direct.hits,both);
    assert.equal(direct.closest.mover.n,2);
    assert.equal(direct.closest.gap,range-.5);
    assert.deepEqual(direct.closest.point,[14,21]);
    assert.equal(direct.length,12);
    assert.equal(detour.length,20);
    assert.deepEqual(detour.segments.map(s => s.length),[10,10]);
    assert.equal(detour.screened,false);
    assert.deepEqual(detour.hits,[]);
    assert.deepEqual(compare(prepare(s,["e1"]),[12,0],[6,-8]).direct.hits,["e1"]);
    assert.deepEqual(s,saved);
    s.own.models[1].hp = 0;
    assert.equal(compare(prepare(s,both),[12,0],[6,-8]).direct.screened,false);
  });

  test(game+" · a clear direct line can become a detour through a different opponent on each leg", () => {
    const s = scene(game,column,[[12,15.5]],[[20,15.5]]);
    const {direct,detour} = compare(prepare(s,both),[12,0],[6,-6]);
    assert.equal(direct.screened,false);
    assert.equal(detour.screened,true);
    assert.deepEqual(detour.hits,both);
    assert.deepEqual(detour.segments.map(s => s.hits),[["e0"],["e1"]]);
    assert.deepEqual(detour.segments[1].closest.point,[18.75,16.75]);
    assert.equal(detour.segments[1].closest.enemy.unitId,"e1");
    assert.equal(detour.segments[1].closest.mover.n,1);
  });

  test(game+" · a screen at the bend is counted once and a screen at the start still counts when leaving", () => {
    const s = scene(game,column,[[16,14]],[[10,23.5]]);
    const result = compare(prepare(s,both),[12,0],[6,-6]);
    assert.equal(result.engaged,true);
    assert.equal(result.start.enemy.unitId,"e1");
    assert.equal(result.start.mover.n,2);
    assert.deepEqual(result.direct.hits,["e1"]);
    assert.deepEqual(result.detour.hits,both);
    assert.deepEqual(result.detour.segments.map(s => s.hits),[both,["e0"]]);
    assert.equal(result.detour.closest.gap,-1);
  });

  test(game+" · disputed gaps for any selected screen withhold the comparison", () => {
    const grade = delta => compare(prepare(scene(game,[[10,20]],[[14,21]],[[18,21+range+delta]]),both),[12,0],[6,-6]);
    for (const delta of [-.00005,-.00001,0,.000001]) assert.match(grade(delta).reason,/boundary/);
    assert.deepEqual(grade(-.000051).direct.hits,both);
    assert.deepEqual(grade(.000002).direct.hits,["e0"]);
  });
}

test("the same line can be clear in 40K only, and wider bases can change that", () => {
  const trial = (game,mm) => compare(prepare(scene(game,[[10,20,mm]],[[14,23.5]]),["e0"]),[8,0],[4,-4]);
  assert.equal(trial("40k",25.4).direct.screened,false);
  assert.equal(trial("aos",25.4).direct.screened,true);
  assert.equal(trial("40k",60).direct.screened,true);
});

test("no grade when a bend or destination moves any living base off the board", () => {
  const board = prepare(scene("40k",column,[[40,20]]),["e0"]);
  assert.match(compare(board,[12,0],[6,22.6]).reason,/off the board/);
  assert.match(compare(board,[0,22.6],[4,11]).reason,/off the board/);
  assert.equal(compare(board,[12,0],[6,22.5]).detour.screened,false);
  for (const bad of [null,[NaN,2],[1,Infinity],[0,0],[1],[1,2,3],["1",2]]) {
    assert.ok(compare(board,bad,[6,2]).reason);
    assert.ok(compare(board,[6,2],bad).reason);
  }
  assert.ok(compare(board,[6,2],[6,2]).reason);
});

test("unknown, duplicate, cross-step and unsupported formations cannot silently drop out", () => {
  const fresh = () => scene("40k",column,[[15,21]],[[19,21]]);
  for (const ids of [[],null,["missing"],["e1","e1"]]) assert.ok(prepare(fresh(),ids).reason);
  for (const damage of [
    s => s.own.models[1].pos = [10,25], s => s.foes[0].step++,
    s => s.foes.push(s.foes[1]), s => s.foes[1].side = "A",
    s => s.foes[1].models[0].id = "e0-0", s => s.foes[1].models[0].pos = [15.9,21],
    s => s.foes[1].models[0].hp = 0, s => s.foes[0].domainVersion = "future",
    s => s.foes[0].models[0].base.shape = "oval"
  ]) {
    const s = fresh();
    damage(s);
    assert.ok(prepare(s,both).reason,String(damage));
  }
});

const ruin = {name:"Ruin",x:14,y:19,w:2,h:2};
for (const game of ["40k","aos"]) {
  test(game+" · the base edge clips a wall between clear endpoints, with an alternate bend", () => {
    const s = scene(game,[[10,18],[10,19.25]]);
    const initial = structuredClone(s);
    const board = prepare(s,[],[ruin]);
    const v = compare(board,[10,0],[5,2]);
    assert.equal(v.direct.blocked,true);
    assert.equal(v.direct.screened,false);
    assert.equal(v.direct.obstacle.mover.n,2);
    assert.deepEqual(v.direct.obstacle.point,[13.5,19.25]);
    assert.equal(v.direct.obstacle.distance,3.5);
    assert.equal(v.detour.blocked,true);
    const alt = alternative(board,2,10);
    assert.equal(alt.bend,-2);
    assert.equal(compare(board,[10,0],[5,alt.bend]).detour.blocked,false);
    assert.deepEqual(s,initial);
  });
  test(game+" · screen and footprint verdicts stay independent on the same route", () => {
    const s = scene(game,[[10,20]],[[15,15]]);
    const v = compare(prepare(s,["e0"],[ruin]),[10,0],[5,-5]);
    assert.ok(v.direct.obstacle);
    assert.equal(v.direct.screened,false);
    assert.equal(v.detour.obstacle,undefined);
    assert.equal(v.detour.screened,true);
    assert.ok(v.detour.blocked && v.direct.blocked);
    assert.equal(alternative(prepare(s,["e0"],[ruin]),2,10).bend,3);
  });
}

test("closed expanded rectangles include square corners, endpoints and a parallel tangent", () => {
  const trial = (x,y,end,via,mm=25.4) =>
    compare(prepare(scene("40k",[[x,y,mm]]),[],[ruin]),end,via);
  assert.equal(trial(10,18.5,[10,0],[5,-4]).direct.blocked,true);
  assert.equal(trial(10,18.49999,[10,0],[5,-4]).direct.blocked,false);
  assert.equal(trial(10,18,[3.5,.5],[2,-1]).direct.obstacle.fraction,1);
  assert.equal(trial(14,21.5,[0,5],[2,3]).direct.obstacle.distance,0);
  assert.equal(trial(15,10,[0,16],[5,6],50.8).direct.obstacle.distance,8);
  assert.match(trial(10,20,[10,0],[5,-20]).reason,/off the board/);
});

test("order by travel, retain duplicate labels, accumulate distance through the bend", () => {
  const walls = [ruin,{...ruin,x:12,y:19}];
  const v = compare(prepare(scene("aos",[[10,20]]),[],walls),[10,0],[3,0]);
  assert.equal(v.direct.obstacle.terrain.n,2);
  const w = compare(prepare(scene("aos",[[10,20]]),[],[ruin]),[10,0],[3,0]);
  assert.equal(w.detour.segments[1].obstacle.distance,.5);
  assert.equal(w.detour.obstacle.distance,3.5);
});

test("incomplete footprints and destroyed or unsupported models never earn a terrain pass", () => {
  const s = scene("40k",column);
  for (const bad of [[],{},[null],Array(25).fill(ruin),...[{x:-1},{y:43},{w:0},{name:""},{h:NaN}].map(x=>[ruin,{...ruin,...x}])])
    assert.ok(prepare(s,[],bad).reason);
  s.own.models[1].base.shape = "oval";
  assert.ok(prepare(s,[],[ruin]).reason);
  s.own.models[1].hp = 0;
  const board = prepare(s,[],[ruin]);
  assert.equal(board.friends.length,1);
  assert.equal(alternative(board,2,5),null);
});

for (const game of ["40k","aos"]) {
  test(game+" · only an explicit budget limits travel, once for the full route of each member", () => {
    const s = scene(game,column,[[50,25]]);
    s.own.profile = {movement:1};
    const saved = structuredClone(s);
    const board = prepare(s,["e0"]);
    const run = budget => compare(board,[8,0],[4,3],budget);
    for (const route of [run().direct,run(null).detour]) {
      assert.equal(route.remaining,null);
      assert.equal(route.overBudget,false);
      assert.equal(route.blocked,false);
    }
    const {direct,detour} = run(9.5);
    assert.equal(direct.remaining,1.5);
    assert.equal(direct.blocked,false);
    assert.equal(detour.remaining,-.5);
    assert.equal(detour.overBudget,true);
    assert.equal(detour.blocked,true);
    assert.equal(detour.screened,false);
    assert.deepEqual(detour.segments.map(leg => leg.blocked),[false,false]);
    assert.equal(run(10).detour.remaining,0);
    assert.equal(run(10).detour.blocked,false);
    assert.equal(run(7.5).direct.overBudget,true);
    assert.deepEqual(s,saved);
  });

  test(game+" · prefer the shortest clear path to the same point, then the furthest shorter point", () => {
    const board = prepare(scene(game,[[10,20]]),[],[ruin]);
    const d = 2*Math.hypot(5,3);
    assert.deepEqual(recommendation(board,2,10,12),{length:10,bend:-3,route:"detour",distance:d,remaining:12-d});
    const shorter = recommendation(board,2,10,11.5);
    assert.equal(shorter.length,9);
    assert.equal(shorter.bend,-3);
    assert.equal(shorter.route,"detour");
    assert.equal(shorter.remaining,11.5-shorter.distance);
    assert.deepEqual(recommendation(board,2,10,8),{length:3,bend:-1,route:"direct",distance:3,remaining:5});
    assert.equal(recommendation(prepare(scene(game,[[15,20]]),[],[ruin]),2,10,24),null);
  });
}

test("the 0.001 pixel allowance tolerance never rounds the signed distance shown to callers", () => {
  const board = prepare(scene("40k",column),[],null,[],8);
  for (const [extra,blocked] of [[-.00005,false],[.000049,false],[.00005,false],[.000051,true]]) {
    const x = 8+extra;
    const {direct,detour} = compare(board,[x,0],[x/2,0],8);
    for (const route of [direct,detour]) {
      assert.equal(route.overBudget,blocked);
      assert.equal(route.blocked,blocked);
      assert.equal(route.remaining,8-x);
    }
  }
});

test("no obstacles requires a budget and an empty opposing roster at this step", () => {
  const s = scene("aos",column), other = scene("aos",column,[[30,20]]);
  assert.ok(prepare(s,[]).reason);
  assert.ok(prepare(other,[],null,[],6).reason);
  for (let n=.5;n<=24;n+=.5) {
    const board = prepare(s,[],null,[],n);
    assert.equal(board.reason,undefined);
    assert.ok(compare(board,[8,0],[4,3]).reason);
    assert.equal(compare(board,[8,0],[4,3],n).direct.remaining,n-8);
  }
  const board = prepare(s,[],null,[],8);
  for (const budget of [-1,0,.1,.75,24.5,Infinity,NaN,"8",false,{}]) {
    assert.ok(prepare(other,["e0"],null,[],budget).reason);
    assert.ok(compare(board,[8,0],[4,3],budget).reason);
    assert.equal(recommendation(board,2,8,budget),null);
  }
  for (const args of [[2,8,null],[2,8,.5],[8,8,8],[-1,8,8],[1,1.5,8],[0,13,8],[0,0,8]])
    assert.equal(recommendation(board,...args),null);
  assert.equal(recommendation(board,2,8,6.5).length,6);
  assert.equal(recommendation(board,2,8,24).length,8);
});

test("recommendations always reopen a gradable pair, skipping off-board or disputed bends", () => {
  const edge = prepare(scene("40k",[[10,.5]]),[],null,[],10);
  assert.equal(recommendation(edge,2,10,10).bend,1);
  assert.equal(recommendation(edge,0,10,10),null);
  const tangent = prepare(scene("40k",[[10,20]],[[15,16]]),["e0"]);
  assert.match(compare(tangent,[10,0],[5,-1],10).reason,/boundary/);
  assert.equal(recommendation(tangent,2,10,10).bend,1);
  const start = prepare(scene("40k",[[10,20]],[[10,17]]),["e0"]);
  assert.equal(recommendation(start,2,10,10),null);
  const wall = prepare(scene("40k",[[10,20]]),[],[{name:"Wall",x:14.5,y:0,w:1,h:28.5}]);
  assert.deepEqual(alternative(wall,2,10),{bend:12,length:26});
  assert.ok(recommendation(wall,2,10,24).length < 10);
});

test("combined trials retain independent blockers and reject cross-side overlap or duplicate identities", () => {
  const s = scene("aos",[[10,20]],[[18,22.5]]);
  s.allies = [{...s.own,unitId:"b",models:[{...s.own.models[0],id:"b-0",pos:[13,20]}]}];
  const check = () => prepare(s,["e0"],[ruin],["b"],8);
  const {direct,detour} = compare(check(),[10,0],[5,-2],8);
  assert.equal(direct.traffic.ally.unitId,"b");
  assert.equal(direct.obstacle.terrain.name,"Ruin");
  assert.deepEqual(direct.hits,["e0"]);
  assert.equal(direct.overBudget,true);
  assert.equal(detour.traffic,null);
  // The AoS ground-move check rejects a direct pass through the ally
  // even when that line is within budget and other checks are off.
  const friendly = prepare(s,[],null,["b"]);
  const bypass = recommendation(friendly,2,6,8);
  assert.equal(bypass.length,6);
  assert.equal(bypass.route,"detour");
  assert.equal(bypass.bend,-2);
  assert.equal(recommendation(friendly,2,6,6).length,2);
  const ally = s.allies[0];
  ally.models[0].pos = [18,22];
  assert.match(check().reason,/overlap/);
  ally.models[0].pos = [13,20];
  ally.models.push({...ally.models[0],hp:0,id:"e0-0"});
  assert.ok(check().reason);
  ally.unitId = "e0";
  assert.ok(prepare(s,["e0"],[ruin],["e0"]).reason);
});
