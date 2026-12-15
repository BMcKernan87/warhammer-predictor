/* Synthetic, already revealed same-side formations on the practice board. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {prepare,compare,alternative,recommendation} = require("../../web/game_detour.js");

function scene(game,...allies) {
  const aos = game === "aos";
  function unit(unitId,positions,side="A") {
    return {game,step:4,side,unitId,unitName:aos ? "Brutes" : "Immortals",version:1,
      rulesVersion:aos ? "aos-4e-autonomous-practice-15" : "40k-11e-autonomous-practice-1",
      domainVersion:aos ? "aos-4e-practice-9" : "40k-11e-practice-4",
      models:positions.map(([x,y,mm=25.4,hp=1],i) => ({id:unitId+"-"+i,pos:[x,y],hp,maxHp:1,
        base:{shape:"round",widthMm:mm,heightMm:mm}}))};
  }
  return {own:unit("m",[[10,20]]),foes:[unit("enemy",[[48,20]],"B")],
    allies:allies.map((p,i) => unit("a"+i,p))};
}
const board = s => prepare(s,[],null,s.allies.map(u => u.unitId));
const trial = s => compare(board(s),[8,0],[4,-4]);

test("40K can cross friendly bases. AoS ground movement needs clearance throughout the leg", () => {
  for (const game of ["40k","aos"]) {
    const s = scene(game,[[14,20]]), saved = structuredClone(s);
    const {direct,detour} = trial(s);
    assert.equal(direct.blocked,game === "aos");
    assert.equal(direct.screened,false);
    assert.equal(detour.blocked,false);
    assert.equal(detour.traffic,null);
    if (game === "aos") {
      assert.equal(direct.traffic.gap,-1);
      assert.deepEqual(direct.traffic.point,[14,20]);
      assert.equal(alternative(board(s),2,8).bend,-2);
      assert.equal(recommendation(board(s),2,8,9).route,"detour");
      assert.ok(recommendation(board(s),2,8,8).length < 8);
    } else {
      assert.equal(direct.traffic,null);
      assert.equal(recommendation(board(s),2,8,8).route,"direct");
    }
    assert.deepEqual(s,saved);
  }
});

for (const game of ["40k","aos"]) {
  test(game+" · check the bend and the final endpoint, even with a clear following leg", () => {
    const {direct,detour} = trial(scene(game,[[14,16]]));
    assert.equal(direct.blocked,false);
    assert.equal(detour.blocked,true);
    assert.deepEqual(detour.traffic.point,[14,16]);
    assert.equal(detour.segments[0].traffic,detour.traffic);
    assert.equal(detour.segments[1].traffic,null);
    const atEnd = trial(scene(game,[[18,20]]));
    assert.ok(atEnd.direct.traffic && atEnd.detour.segments[1].traffic);
    assert.equal(atEnd.detour.segments[0].traffic,null);
    assert.equal(alternative(board(scene(game,[[18,20]])),2,8),null);
  });

  test(game+" · only selected living bases block, retaining original badges across losses", () => {
    const s = scene(game,[[18,20,25.4,0],[25,20]],[[30,10,25.4,0],[18,22.4,50.8]]);
    const m = structuredClone(s.own.models[0]);
    s.own.models.push({...m,id:"m-1",pos:[10,21]});
    s.allies[1].models[0].base.shape = "oval";
    assert.equal(compare(prepare(s,[],null,["a0"]),[8,0],[4,-4]).direct.blocked,false);
    const {traffic} = trial(s).direct;
    assert.equal(traffic.mover.n,2);
    assert.equal(traffic.ally.unitId,"a1");
    assert.equal(traffic.ally.n,2);
    assert.equal(traffic.ally.r,1);
    s.own.models[1].hp = 0;
    assert.equal(trial(s).direct.blocked,false);
  });
}

test("AoS second-leg sweep catches a friendly between the bend and the endpoint", () => {
  const {direct,detour} = trial(scene("aos",[[16,18]]));
  assert.equal(direct.blocked,false);
  assert.deepEqual(detour.segments.map(l => l.blocked),[false,true]);
  assert.deepEqual(detour.traffic.point,[16,18]);
});

test("the VTT endpoint margin uses inches and the AoS sweep margin uses pixels", () => {
  for (const [game,x,tolerance] of [["40k",18,.01],["aos",14,.01/20]]) {
    const check = overlap => trial(scene(game,[[x,21-overlap]]));
    assert.equal(check(0).direct.blocked,false);
    assert.equal(check(tolerance-.000001).direct.blocked,false);
    assert.match(check(tolerance).reason,/boundary/);
    assert.equal(check(tolerance+.000001).direct.blocked,true);
  }
});

test("terrain, screens and friendly collisions are independent. Older unselected boards still work", () => {
  const s = scene("aos",[[14,20]]);
  s.foes[0].models[0].pos = [14,22];
  const wall = {name:"Wall",x:16,y:20,w:1,h:2};
  const {direct} = compare(prepare(s,["enemy"],[wall],["a0"]),[8,0],[4,-4]);
  assert.ok(direct.obstacle && direct.screened && direct.traffic);
  delete s.allies;
  assert.equal(compare(prepare(s,["enemy"],[wall]),[8,0],[4,-4]).direct.traffic,null);
  assert.ok(prepare(s,[],null,["a0"]).reason);
});

test("reject unknown, stale, duplicated, unsupported or physically inconsistent selections", () => {
  const fresh = () => scene("aos",[[14,20]],[[22,20]]);
  for (const ids of [["a0","missing"],["m"],["a0","a0"],null]) assert.ok(prepare(fresh(),[],null,ids).reason);
  for (const damage of [
    s => s.allies[1].side = "B", s => s.allies[0].step++, s => s.allies[0].game = "40k",
    s => s.allies.push(s.allies[1]), s => s.allies.push(null), s => s.allies[0].domainVersion = "future",
    s => s.allies[1].models[0].hp = 0, s => s.allies[1].models[0].base.shape = "oval",
    s => s.allies[0].models[0].pos = [NaN,5], s => s.allies[0].models[0].pos = [0,21],
    s => s.allies[0].models[0].pos = [10,20], s => s.allies[1].models[0].pos = [14.9,20],
    s => s.allies[1].models[0].pos = [48,20], s => s.allies[1].models[0].id = "enemy-0",
    s => s.allies[1].models[0].id = "m-0", s => s.allies[1].models[0].id = "a0-0"
  ]) {
    const s = fresh();
    damage(s);
    assert.ok(prepare(s,["enemy"],null,["a0","a1"]).reason,String(damage));
  }
});
