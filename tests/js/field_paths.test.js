// Synthetic practice rectangles. All expectations use direct Euclidean lengths.
"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {prepare,advance}=require("../../web/field_paths.js");
const wall=(x,y,w,h)=>({x,y,w,h});
const table=(terrain=[],clearance=0)=>prepare({width:20,height:12,terrain,clearance});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" differs from "+b);
function checkPath(board,r){
  assert.ok(r);
  let sum=0;
  for(const [i,p] of r.points.entries()){
    assert.ok(board.valid(p));
    if(i===0)continue;
    const q=r.points[i-1];
    assert.equal(board.visible(q,p),true);
    sum+=Math.hypot(p[0]-q[0],p[1]-q[1]);
  }
  near(r.distance,sum);
}
test("free movement uses a straight line and stops at the destination",()=>{
  const b=table(),from=[0,0],to=[9,12],r=b.route(from,to);
  assert.deepEqual(r,{points:[from,to],distance:15});
  assert.deepEqual(advance(r,0),from);
  assert.deepEqual(advance(r,5),[3,4]);
  assert.deepEqual(advance(r,30),to);
  assert.deepEqual(advance(b.route(to,to),5),to);
  to[0]=2;
  assert.equal(r.points[1][0],9);
});
test("a solid blocks sight and forces the shorter two-corner detour",()=>{
  const block=wall(7,3,4,6),b=table([block]),a=[3,5],z=[14,5];
  assert.equal(b.visible(a,z),false);
  const r=b.route(a,z);
  assert.deepEqual(r.points,[a,[7,3],[11,3],z]);
  near(r.distance,Math.sqrt(20)+4+Math.sqrt(13));
  checkPath(b,r);
  assert.deepEqual(advance(r,Math.sqrt(20)+2),[9,3]);
  assert.deepEqual(advance(r,r.distance),z);
  const q=advance(r,9.8);
  near(b.route(q,z).distance,r.distance-9.8);
  near(b.route(z,a).distance,r.distance);
  // Cached target trees share neither mutable endpoints nor terrain.
  block.h=1;
  r.points[1][1]=99;
  assert.deepEqual(b.route(a,z).points[1],[7,3]);
});
test("exterior tangency is allowed, entering at a corner or clipping a thin wall is blocked",()=>{
  const b=table([wall(5,5,3,3)]);
  assert.equal(b.visible([1,5],[18,5]),true);
  assert.equal(b.visible([4,6],[6,4]),true);
  assert.equal(b.visible([5,5],[9,9]),false);
  assert.equal(b.visible([4,6],[6,4.001]),false);
  assert.equal(b.valid([6,6]),false);
  assert.equal(b.route([6,6],[18,6]),null);
  assert.equal(b.route([18,6],[6,6]),null);
  const thin=table([wall(3.412,0,.0001,12)]);
  assert.equal(thin.visible([1,5],[18,8]),false);
  assert.equal(thin.route([1,5],[18,8]),null);
});
test("board edges, touching corners and internal seams never form shortcuts",()=>{
  for(const walls of [
    [wall(8,0,2,12)],
    [wall(8,0,2,6),wall(10,6,2,6)],
    [wall(8,0,2,6),wall(8,6,2,6)],
    [wall(8,0,2,7),wall(10,4,2,8)],
    [wall(8,0,2,7),wall(9,4,2,8)]
  ]){
    const b=table(walls);
    for(const y of [0,6,12]){
      assert.equal(b.visible([2,y],[17,y]),false);
      assert.equal(b.route([2,y],[17,y]),null);
    }
  }
  const pinch=table([wall(0,0,10,6),wall(10,6,10,6)]);
  assert.equal(pinch.valid([10,6]),false);
  assert.equal(pinch.route([1,11],[19,1]),null);
  const seam=table([wall(0,0,10,12),wall(10,0,10,12)]);
  assert.equal(seam.valid([10,6]),false);
  assert.equal(seam.visible([10,0],[10,12]),false);
});
test("a continuous route rounds alternating obstacles and uses fractional movement",()=>{
  const b=table([wall(5,0,2,7),wall(12,4,2,8)]);
  const r=b.route([1,4],[18,7]);
  assert.deepEqual(r.points,[[1,4],[5,7],[7,7],[12,4],[14,4],[18,7]]);
  near(r.distance,14+Math.sqrt(34));
  checkPath(b,r);
  assert.deepEqual(advance(r,5.25),[5.25,7]);
  for(let d=0;d<r.distance;d+=.25)near(b.route(advance(r,d),[18,7]).distance,r.distance-d);
});
test("clearance changes routes and board bounds independently of line of sight",()=>{
  const walls=[wall(7,0,4,5),wall(7,7,4,5)],a=[3,6],z=[16,6];
  const narrow=table(walls,.99),wide=table(walls,1);
  near(narrow.route(a,z).distance,13);
  assert.equal(wide.route(a,z),null);
  assert.equal(wide.visible(a,z),true);
  assert.equal(wide.valid([.5,6]),false);
  assert.equal(wide.valid([6,3]),true);
  assert.equal(wide.valid([6.1,3]),false);
  const detour=table([wall(7,3,4,6)],.5);
  const r=detour.route([2,3],[16,3]);
  assert.deepEqual(r.points,[[2,3],[6.5,2.5],[11.5,2.5],[16,3]]);
  checkPath(detour,r);
});
test("bad dimensions, impossible routes and invalid coordinates fail closed",()=>{
  for(const terrain of [null,[{}],[wall(1,1,0,3)],[wall(-1,1,2,2)],[wall(19,0,2,2)],[wall(1,2,NaN,4)]])
    assert.throws(()=>table(terrain),RangeError);
  assert.throws(()=>table([],6),RangeError);
  assert.throws(()=>table([],-1),RangeError);
  const b=table();
  for(const p of [[NaN,2],[Infinity,0],[1,-1],[20.1,4],[1],null,"3,3"]){
    assert.equal(b.valid(p),false);
    assert.equal(b.visible(p,[3,3]),false);
    assert.equal(b.route([0,0],p),null);
  }
  assert.throws(()=>advance(null,3),RangeError);
  assert.throws(()=>advance(b.route([1,1],[4,4]),-1),RangeError);
});
