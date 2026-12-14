/* Local synthetic patches, with no recording, remote service or rules data. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {match} = require("../../web/game_frame_match.js");

const start = [42,60], end = [186,92];
const norm = ([x,y]) => [x/240,y/144];
function board(pan=0) {
  const data = new Uint8ClampedArray(240*144*4);
  for (let y=0; y<144; y++) for (let x=0; x<240; x++) {
    const shade = (x+pan)%24 < 2 || y%24 < 2 ? 66 : ((x+pan)*3 + y*7)%6;
    data.set([54+shade,49+shade,47+shade,255],4*(240*y+x));
  }
  return {width:240,height:144,data};
}
function token(frame, [x,y], accent=[237,201,51,255]) {
  for (let dy=-6; dy<=6; dy++) for (let dx=-6; dx<=6; dx++) {
    if (dx*dx + dy*dy > 36 || x+dx<0 || x+dx>=frame.width) continue;
    const colour = Math.abs(dx-dy)<2 ? accent : [21,149,239,255];
    frame.data.set(colour,4*((y+dy)*frame.width+x+dx));
  }
  return frame;
}
function expectPoint(a,b,origin,target) {
  const result = match(a,b,norm(origin));
  assert.ok(result.point,result.reason);
  assert.ok(result.point.every((v,k) => Math.abs(v-norm(target)[k]) < 1e-6));
}
function expectUnknown(a,b,point=norm(start)) {
  const result = match(a,b,point);
  assert.equal(result.point,null);
  assert.ok(result.reason);
}

test("a distinctive mark moves, stays put, or returns without carrying hidden state", () => {
  const a = token(board(),start), b = token(board(),end);
  const before = structuredClone([a,b]);
  expectPoint(a,b,start,end);
  expectPoint(a,a,start,start);
  expectUnknown(a,board());
  expectPoint(b,a,end,start);
  assert.deepEqual([a,b],before);
});

test("minor colour variation and unrelated movement still use the marked appearance", () => {
  const a = token(board(),start), b = token(board(),end,[231,198,55,255]);
  token(b,[110,54],[249,251,255,255]);
  for (let i=0; i<b.data.length; i++) if (i%4!==3) b.data[i] += i%5;
  expectPoint(a,b,start,end);
});

test("duplicate appearances in either frame prevent a unique suggestion", () => {
  const a = token(board(),start), b = token(board(),end);
  const both = token(token(board(),start),end);
  expectUnknown(a,both);
  expectUnknown(both,b);
});

test("occlusion, clipping, camera motion, cuts and low contrast leave location unresolved", () => {
  const a = token(board(),start), b = token(board(),end);
  const obscured = structuredClone(b);
  for (let y=84; y<=92; y++) for (let x=176; x<196; x++)
    obscured.data.set([172,140,110,255],4*(240*y+x));
  expectUnknown(a,obscured);
  expectUnknown(a,token(board(),[239,92]));
  expectUnknown(token(board(),[2,39]),b,norm([2,39]));
  expectUnknown(a,token(board(5),end));
  const cut = board();
  for (let i=0; i<cut.data.length; i+=4) cut.data[i]+=95;
  expectUnknown(a,token(cut,end));
  const plain = board();
  plain.data.fill(255);
  expectUnknown(plain,plain);
});

test("incomplete, transparent, resized and oversized frames and invalid anchors fail closed", () => {
  const frame = token(board(),start);
  const transparent = structuredClone(frame);
  transparent.data[3]=0;
  for (const input of [null,{},transparent,{...frame,data:frame.data.subarray(4)},
    {...frame,width:144,height:240},{...frame,width:Infinity},{...frame,height:60.1},
    {width:640,height:360,data:new Uint8ClampedArray(640*360*4)}]) {
    expectUnknown(frame,input);
    expectUnknown(input,frame);
  }
  for (const point of [[],null,["0.2",0.5],[1.2,0.4],[NaN,0.1],[0.5,Infinity],Array(2)])
    expectUnknown(frame,frame,point);
});
