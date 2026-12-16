/* All scenes are invented. The camera can leave the board while two
 * visually identical squads remain at separate, explicitly marked slots. */
"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const {check,times,separated} = require("../../web/game_frame_identity.js");

const width = 240, height = 135, board = [.15,.08,.85,.92];
const at = (x,y) => [x/width,y/height];
function sequence(game,kind="single") {
  const left = game === "40k", x = left ? 64 : 176, otherX = width-x, y = 68;
  const uniform = left ? [23,155,215] : [153,38,112];
  const frames = Array.from({length:10},(_,n) => {
    const data = new Uint8ClampedArray(width*height*4);
    const back = n >= 6, away = n >= 3 && (n < 6 || kind==="no return" || (kind==="late" && n < 9));
    for (let v=0;v<height;v++) for (let u=0;u<width;u++) {
      // The margins stay unchanged through every cut. The wrong-board
      // example keeps both local patches but changes the surrounding table.
      const margin = u<36 || u>=204 || v<11 || v>=124;
      const noise = (u*17 + v*23 + u*v)%21 + n%4;
      const wall = (u+v*2)%47 < 9 || (u*3-v+height)%61 < 7;
      const shade = noise + (wall ? 80 : 0);
      const rgb = margin ? [27,17,66] :
        away ? [32+noise,44,164+noise] :
        back && kind==="wrong board" ? [29,158-noise,65] :
        [211-shade,161-shade,122-shade];
      data.set([...rgb,255],4*(v*width+u));
    }
    function slot(cx,ink) {
      for (let i=-12;i<=12;i++) for (let j=-12;j<=12;j++) {
        const shade = (i*i+j*j+n)%13;
        const cloth = [198+shade,146+shade,94+shade];
        const paint = ink && i*i+j*j<=36 ? (Math.abs(i-j)<2 ? [250,219,30] : ink) : cloth;
        data.set([...paint,255],4*((y+j)*width+cx+i));
      }
    }
    if (!away) {
      const changed = [241,60,37];
      slot(x,back && kind==="displaced" ? null : back && kind==="replacement" ? changed : uniform);
      if (back && kind==="displaced") slot(120,uniform);
      if (kind!=="single" && kind!=="displaced") {
        slot(otherX,back && kind==="missing twin" ? null : back && kind==="changed twin" ? changed : uniform);
      }
    }
    return {width,height,data};
  });
  return {frames,point:at(x,y),other:at(otherX,y)};
}

function reject(frames,point,bounds,other) {
  const result = check(frames,point,bounds,other);
  assert.equal(result.point,null,result.reason);
  assert.ok(result.reason);
}

test("sampling stays bounded, ordered and strictly inside both supported time limits", () => {
  for (const [a,b] of [[0,1.5],[6.75,21.87],[100.125,190.125]]) {
    const samples = times(a,b);
    assert.ok(samples.length>=2 && samples.length<=29);
    assert.ok(samples.every((t,i)=>Number.isFinite(t) && t > (i ? samples[i-1] : a) && t < b));
  }
  for (const [a,b] of [[0,1.49],[7,97.01],[-1,2],[8,7],[4,4],["1",4],[NaN,5],[2,Infinity],[1n,4]])
    assert.deepEqual(times(a,b),[]);
});

test("two marks must refer to separate areas in the reduced image", () => {
  assert.equal(separated(at(0,0),at(10,0),height),true);
  assert.equal(separated(at(0,0),at(0,10),height),true);
  assert.equal(separated(at(0,0),at(0,9),height),false);
  assert.equal(separated(at(0,0),at(5,5),height),false);
  for (const mark of [null,[0],[1,1,1],["0",0],[0,NaN],[-1,0],[0,1.1],Array(2)])
    assert.equal(separated(at(120,60),mark,height),false);
});

for (const game of ["40k","aos"]) {
  test(game+" · a small but visible exchange of squad markings invalidates both slots", () => {
    const {frames,point,other} = sequence(game,"twins");
    frames.forEach(({data},n) => {
      if (n>=3 && n<6) return;
      const x=n<3 ? 64 : 176;
      for (let i=-2;i<=2;i++) for (let j=-2;j<=2;j++)
        data.fill(122,4*((68+j)*width+x+i),4*((68+j)*width+x+i)+3);
      const opposite=width-x;
      for (let i=-2;i<=2;i++) for (let j=-2;j<=2;j++)
        data.fill(132,4*((68+j)*width+opposite+i),4*((68+j)*width+opposite+i)+3);
    });
    assert.match(check(frames,point,board,other).reason,/swapped/);
    reject(frames,other,board,point);
  });

  test(game+" · locate a stationary mark only after the same overhead view returns", () => {
    const {frames,point} = sequence(game);
    const original = structuredClone(frames);
    const result = check(frames,point);
    assert.deepEqual(result.point,point,result.reason);
    assert.equal(result.cut,true);
    assert.equal(result.away,3);
    assert.equal(result.returned,6);
    assert.deepEqual(frames,original);
  });

  test(game+" · identical patches need the second mark and remain tied to their own slots", () => {
    const {frames,point,other} = sequence(game,"twins");
    reject(frames,point,board);
    for (const [subject,reference] of [[point,other],[other,point]]) {
      const result = check(frames,subject,board,reference);
      assert.deepEqual(result.point,subject,result.reason);
      assert.equal(result.cut,true);
      assert.equal(result.returned,6);
    }
  });

  test(game+" · the same appearance at a different location cannot establish identity across a cut", () => {
    const {frames,point} = sequence(game,"displaced");
    reject(frames,point,board);
  });

  for (const kind of ["missing twin","changed twin","replacement","wrong board","late","no return"])
    test(game+" · no position after a cut with "+kind, () => {
      const {frames,point,other} = sequence(game,kind);
      reject(frames,point,board,other);
    });
}

test("invalid or off-board references, truncated intervals and bad interior frames cannot yield hints", () => {
  const {frames,point,other} = sequence("40k","twins");
  for (const bad of [null,[],[.3,.1,.9,.9],[.1,.1,.6,.9],[.6,.8,.3,.5],[0,NaN,1,1]])
    reject(frames,point,bad,other);
  for (const bad of [[NaN,0],[.2],[-1,.3],Array(2),at(1,70),point,at(69,68)])
    reject(frames,point,board,bad);
  for (const bad of [null,[],frames.slice(0,2),Array(32).fill(frames[0])])
    reject(bad,point,board,other);
  const corrupted = structuredClone(frames[4]);
  corrupted.data[4*(60*width+90)+3] = 0;
  for (const bad of [null,{},corrupted,{...frames[4],width:239},{...frames[4],data:frames[4].data.slice(4)}]) {
    const altered = frames.slice();
    altered[4] = bad;
    reject(altered,point,board,other);
  }
});
