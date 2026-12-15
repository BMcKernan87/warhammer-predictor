/* Synthetic VTT snapshots, in inches. Unspecified bases are 1″ circles. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {prepare,offsets,compare} = require("../../web/game_detour.js");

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
    assert.ok(Math.abs(Math.hypot(...end)-8) < 1e-12);
    assert.ok(Math.abs(Math.hypot(...via)-5) < 1e-12);
    assert.ok(Math.abs(Math.hypot(end[0]-via[0],end[1]-via[1])-5) < 1e-12);
  }
  for (const args of [[0,8,0],[0,0,4],[0,13,4],[8,1,1],[-1,1,1],[1,1,-13],[1,NaN,1],[1,1,1.5]])
    assert.ok(offsets(...args).reason);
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
    const alt = require("../../web/game_detour.js").alternative(board,2,10);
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
    assert.equal(require("../../web/game_detour.js").alternative(prepare(s,["e0"],[ruin]),2,10).bend,3);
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
  assert.equal(require("../../web/game_detour.js").alternative(board,2,5),null);
});
